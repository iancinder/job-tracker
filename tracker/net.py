"""Small HTTP helper: gzip, retries, and a per-host connection limit."""
import gzip
import json
import os
import shutil
import ssl
import threading
import time
import urllib.error
import urllib.request
from collections import defaultdict
from pathlib import Path
from urllib.parse import urlsplit

HEADERS = {
    "User-Agent": "Mozilla/5.0 (compatible; job-tracker/1.0)",
    "Accept": "application/json, text/plain, */*",
    "Accept-Encoding": "gzip",
}
PER_HOST = 8
# Seconds between requests to hosts that serve hundreds of companies and answer 429 to a burst.
GAPS = {"boards-api.greenhouse.io": 0.15, "recruiting.paylocity.com": 0.5}


def _tls():
    """Normal verification. On Windows, Python can pick expired roots out of the
    system store and reject valid sites, so prefer Git's up-to-date CA bundle."""
    if os.name == "nt" and shutil.which("git"):
        for up in Path(shutil.which("git")).resolve().parents:
            bundle = up / "mingw64/etc/ssl/certs/ca-bundle.crt"
            if bundle.exists():
                return ssl.create_default_context(cafile=str(bundle))
    return ssl.create_default_context()


TLS = _tls()
_lock = threading.Lock()
_slots = defaultdict(lambda: threading.BoundedSemaphore(PER_HOST))


_due = defaultdict(float)


def take_turn(host):
    if host in GAPS:
        with _lock:
            at = max(_due[host], time.monotonic())
            _due[host] = at + GAPS[host]
        time.sleep(max(0, at - time.monotonic()))


class Skipped(Exception):
    """Not attempted this run: the shared Workday time budget is used up."""


class Pace:
    """One shared speed limit for every Workday site. Workday counts requests across
    all its customers' sites, so a per-host limit is not enough. Each refusal (429)
    pauses everything and slows the pace; steady success slowly speeds it back up."""

    def __init__(self, gap=0.6, budget=600):
        self.gap, self.floor, self.deadline = gap, gap, time.monotonic() + budget
        self.next, self.refused, self.sent, self.paused = 0.0, 0, 0, 0.0
        self.lock = threading.Lock()

    def wait(self):
        # Take a turn only when it is due. Turns reserved ahead by many threads would ignore a pause.
        while True:
            with self.lock:
                now = time.monotonic()
                at = max(self.next, self.paused, now)
                if at > self.deadline:
                    raise Skipped("time budget used")
                if at <= now:
                    self.next = now + self.gap
                    self.sent += 1
                    return
            time.sleep(min(at - now, 1))

    def ok(self):
        with self.lock:
            self.gap = max(self.floor, self.gap * 0.99)

    def refuse(self):
        with self.lock:
            self.refused += 1
            now = time.monotonic()
            if now >= self.paused:  # one pause per burst, not one per refusal
                self.gap = min(5, self.gap * 1.5)
                self.paused = now + 20


workday_pace = Pace()
stage_end = float("inf")  # when requests to every other site stop; main.py sets it for each stage


def read_all(r, seconds):
    """The socket timeout restarts with every byte, so limit the whole body too."""
    end, parts = time.monotonic() + seconds, []
    while part := r.read1(65536):
        parts.append(part)
        if time.monotonic() > end:
            raise TimeoutError
    return b"".join(parts)


def unpack(raw, headers):
    return gzip.decompress(raw) if headers.get("Content-Encoding") == "gzip" else raw


class Gone(Exception):
    """The server clearly says this does not exist (404/410, or Workday's S22 for a
    posting that was taken down)."""


def fetch(url, body=None, timeout=40, tries=3, headers=None):
    headers = {**HEADERS, **(headers or {})}
    data = None
    if body is not None:
        data = json.dumps(body).encode()
        headers["Content-Type"] = "application/json"
    paced = urlsplit(url).netloc.endswith(".myworkdayjobs.com")
    if paced:
        timeout, tries = 20, 2
    with _lock:
        slot = _slots[urlsplit(url).netloc]
    for attempt in range(tries):
        wait = 2 * (attempt + 1)
        take_turn(urlsplit(url).netloc)
        try:
            with slot:
                if paced:
                    workday_pace.wait()  # after the slot, so a request is sent as soon as it is allowed
                elif time.monotonic() > stage_end:
                    raise Skipped("time budget used")
                req = urllib.request.Request(url, data=data, headers=headers)
                with urllib.request.urlopen(req, timeout=timeout, context=TLS) as r:
                    raw = read_all(r, 2 * timeout)
                    if paced:
                        workday_pace.ok()
                    return unpack(raw, r.headers).decode("utf-8", errors="replace")
        except Skipped:
            raise
        except urllib.error.HTTPError as e:
            if paced and e.code == 429:
                workday_pace.refuse()
            if e.code in (404, 410):
                raise Gone(f"HTTP {e.code}") from None
            if paced and e.code == 403 and b'"S22"' in unpack(e.read(), e.headers):
                raise Gone("HTTP 403 S22") from None
            if e.code not in (429, 500, 502, 503, 504) or attempt == tries - 1:
                raise RuntimeError(f"HTTP {e.code}") from None
            retry_after = e.headers.get("Retry-After", "")
            if retry_after.isdigit():
                wait = min(int(retry_after), 30)
        except Exception as e:
            if attempt == tries - 1:
                raise RuntimeError(str(getattr(e, "reason", "") or type(e).__name__)[:90]) from None
        time.sleep(wait)


def fetch_json(url, body=None, **kw):
    return json.loads(fetch(url, body, **kw))
