"""Google careers. The results page carries the full postings as JSON inside its HTML.

robots.txt allows the results page and its filters but not `page=`, so only the first 20 results of
a search can be read. That covers every U.S. internship most of the year; when there are more, the
newest and the most relevant are read, and read() settles whether a job that dropped out is closed.
"""
import json
import re
from datetime import datetime, timezone

from ..classify import is_intern
from ..net import Gone, fetch

RESULTS = "https://www.google.com/about/careers/applications/jobs/results"
SEARCH = RESULTS + "?employment_type=INTERN&location=United%20States"
COMPLETE = False


def parse(host, parts, query, url):
    path = parts[2:] if host == "www.google.com" and parts[:2] == ["about", "careers"] else parts if host == "careers.google.com" else None
    if path is None:
        return None
    jid = re.match(r"\d{10,}", path[path.index("results") + 1]) if "results" in path[:-1] else None
    return "main", jid and jid[0]


def embedded(page, key):
    m = re.search(rf"AF_initDataCallback\(\{{key: '{key}'.*?data:(.*?), sideChannel", page, re.S)
    if not m:
        raise ValueError(f"no {key} data in the page")
    return json.loads(m[1])


def describe(j):
    parts = [j[i] for i in (10, 3, 4, 18, 15) if len(j) > i]  # about, responsibilities, qualifications, notes
    return "\n".join(p[1] for p in parts if p and p[1])


def places(j):
    return [x[0] for x in j[9] or []]


def published(j):
    return datetime.fromtimestamp(j[12][0], timezone.utc).date().isoformat() if j[12] else ""


def poll(board, name):
    jobs = {}
    for order in ("&sort_by=date", ""):
        found, _, total, size = embedded(fetch(SEARCH + order), "ds:1")[:4]
        if total and not found:
            raise ValueError("results missing from the page")
        for j in found or []:
            if is_intern(j[1], "Intern"):
                jid = f"google:{j[0]}"
                jobs[jid] = dict(id=jid, title=j[1], company=j[7] or name or "Google", loc=places(j),
                                 url=f"{RESULTS}/{j[0]}", posted=published(j), text=describe(j))
        if (total or 0) <= size:
            break
    return total or 0, list(jobs.values())


def read(job):
    d = embedded(fetch(f"{RESULTS}/{job['id'].split(':', 1)[1]}"), "ds:0")
    if d == []:  # a posting that was taken down shows the plain search page instead
        raise Gone("no longer posted")
    return describe(d[0]), places(d[0]), published(d[0])
