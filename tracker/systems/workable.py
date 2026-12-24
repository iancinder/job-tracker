"""Workable: apply.workable.com/<account>/j/<shortcode>.

Uses the public embed feed: one request per company returns every open job with its description.
The site's own search API (v3) refuses bursts for hours at a time, so it is not used."""
import re
import threading
import time

from ..classify import is_intern
from ..net import Skipped, fetch_json
from ..util import day

GAP = 0.15  # every company shares one host
_lock = threading.Lock()
_state = {"next": 0.0, "refused": 0}


def parse(host, parts, query, url):
    if not host.endswith(".workable.com"):
        return None
    code = next((p for p in parts[parts.index("j") + 1:] if re.fullmatch(r"[A-Za-z0-9]{8,12}", p)), None) if "j" in parts else None
    if host != "apply.workable.com":
        account = host[:-len(".workable.com")]
        return None if account in ("www", "jobs", "help", "careers", "resources", "api") else (account, code and code.upper())
    if not parts or parts[0] == "api":
        return None
    return None if parts[0] == "j" else parts[0], code and code.upper()


def _get(url):
    """Refusals come and go, so one costs only its own company this run. After several in a row, stop asking."""
    with _lock:
        at = max(_state["next"], time.monotonic())
        _state["next"] = at + GAP
    time.sleep(max(0, at - time.monotonic()))
    if _state["refused"] >= 5:
        raise Skipped("Workable keeps refusing")
    try:
        d = fetch_json(url, tries=1)
    except RuntimeError as e:
        if "429" not in str(e):
            raise
        with _lock:
            _state["refused"] += 1
            _state["next"] = max(_state["next"], time.monotonic()) + 5
        raise Skipped("Workable refused") from None
    with _lock:
        _state["refused"] = 0
    return d


def _place(x, remote):
    parts = [x.get("city"), x.get("region") or x.get("state"), x.get("country")]
    parts = [p for p in parts if p]
    return ", ".join(["Remote"] * (remote and len(parts) < 2) + parts)


def poll(board, name):
    d = _get(f"https://apply.workable.com/api/v1/widget/accounts/{board}?details=true")
    out, codes = {}, set()
    for j in d["jobs"]:  # a job with several locations is listed once for each
        code = j["shortcode"].upper()
        codes.add(code)
        if not is_intern(j["title"], j.get("experience")):
            continue
        job = out.setdefault(code, dict(id=f"workable:{code}", title=j["title"].strip(), company=name or d.get("name") or board, loc=[],
                                        url=f"https://apply.workable.com/{board}/j/{code}/",
                                        posted=day(j.get("published_on")), text=j.get("description") or ""))
        for x in j.get("locations") or [j]:
            loc = _place(x, bool(j.get("telecommuting")))
            if loc and loc not in job["loc"]:
                job["loc"].append(loc)
    return len(codes), list(out.values())
