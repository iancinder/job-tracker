"""Eightfold career sites. Each site's public search is one of two kinds: "pcsx" on most,
the older "apply/v2" on the rest. The kind a site does not use answers 403."""
import re
import threading
import time
from datetime import datetime, timezone

from ..classify import is_intern
from ..net import fetch_json

# Sites on a company's own domain -> the same site on eightfold.ai, so that both kinds of link are one board.
ALIASES = {
    "apply.hp.com": "hp",
    "apply.slb.com": "slb",
    "careers.appliedmaterials.com": "appliedmaterials",
    "careers.deere.com": "johndeere",
    "careers.gf.com": "globalfoundries",
    "careers.lamresearch.com": "lamresearch",
    "careers.micron.com": "micron",
    "careers.qualcomm.com": "qualcomm",
    "jobs.arcadis.com": "arcadis",
    "jobs.dolby.com": "dolby",
    "jobs.ericsson.com": "ericsson",
    "jobs.ford.com": "ford",
    "jobs.infineon.com": "infineon",
    "jobs.northropgrumman.com": "ngc",
    "jobs.nvidia.com": "nvidia",
    "jobs.plexus.com": "plexus",
    "jobs.whirlpool.com": "whirlpool",
    "searchcareers.caci.com": "caci",
}
# Sites only on the company's own domain -> the "domain" their search expects. Elsewhere it is <name>.com.
DOMAINS = {"apply.careers.microsoft.com": "microsoft.com", "explore.jobs.netflix.net": "netflix.com"}
STUDENT = re.compile(r"\bpart[- ]time student\b", re.I)  # what John Deere calls its interns
GAP = 0.25  # seconds between requests to all Eightfold sites together
PAGES = 25  # per search, 10 jobs each

COMPLETE = False

_lock = threading.Lock()
_next = 0.0
_old = set()  # sites found to use apply/v2


def parse(host, parts, query, url):
    domain = (query.get("domain") or [""])[0].lower()
    if host == "app.eightfold.ai":  # shared by all companies, told apart by domain
        name = domain.removesuffix(".com")
        host = {d: h for h, d in DOMAINS.items()}.get(domain, f"{name}.eightfold.ai")
        if name == domain or not re.fullmatch(r"[\w-]+", name):
            return None
    elif host in ALIASES:
        host = f"{ALIASES[host]}.eightfold.ai"
    elif host not in DOMAINS and not re.fullmatch(r"(?!www\.|docs\.|static\.)[\w-]+\.eightfold\.ai", host):
        return None
    if parts[:1] != ["careers"]:
        return None
    jid = re.match(r"\d+", parts[2] if len(parts) > 2 and parts[1] == "job" else (query.get("pid") or [""])[0])
    return host, jid and jid[0]


def _get(host, new, old):
    """The answer from whichever kind of search this site uses."""
    global _next
    for path in [old] if host in _old else [new, old]:
        with _lock:
            at = max(_next, time.monotonic())
            _next = at + GAP
        time.sleep(max(0, at - time.monotonic()))
        try:
            d = fetch_json(f"https://{host}/api/{path}", tries=5)  # busy sites answer 429 now and then
        except RuntimeError as e:
            if path == new and str(e) == "HTTP 403":
                continue
            raise
        if path == new:
            return d["data"]
        _old.add(host)
        return d


def _domain(host):
    return DOMAINS.get(host) or host.split(".")[0] + ".com"


def _locs(j):
    return j.get("standardizedLocations") or j.get("locations") or [x for x in [j.get("location")] if x]


def _day(j):
    ts = j.get("postedTs") or j.get("t_create")
    return datetime.fromtimestamp(ts, timezone.utc).date().isoformat() if ts else ""


def poll(board, name):
    count, found = 0, {}
    for term in ("intern", "co-op", "student"):  # none of them finds all of the others' jobs
        for page in range(PAGES):
            # In the default order, ties move between pages and some jobs never show up.
            q = f"domain={_domain(board)}&query={term}&location=United%20States&sort_by=timestamp&start={page * 10}"
            d = _get(board, f"pcsx/search?{q}", f"apply/v2/jobs?{q}&num=10")
            for j in d["positions"]:
                if is_intern(j["name"], "intern" if STUDENT.search(j["name"]) else ""):
                    jid = f"eightfold:{j['id']}"
                    found[jid] = dict(id=jid, title=j["name"], company=name or board.split(".")[0], loc=_locs(j),
                                      url=f"https://{board}/careers/job/{j['id']}", posted=_day(j), detail=True)
            if not d["positions"] and page * 10 < d["count"]:
                raise RuntimeError("results cut short")
            if (page + 1) * 10 >= d["count"]:
                break
        count = max(count, d["count"])
    return count, list(found.values())


def read(job):
    board, jid = job["b"].split(":", 1)[1], job["id"].split(":", 1)[1]
    d = _get(board, f"pcsx/position_details?position_id={jid}&domain={_domain(board)}", f"apply/v2/jobs/{jid}?domain={_domain(board)}")
    return d.get("jobDescription") or d.get("job_description") or "", _locs(d) or None, _day(d)
