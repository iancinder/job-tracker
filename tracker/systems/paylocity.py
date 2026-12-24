"""Paylocity. The board page lists every open job in one JSON block, so a board costs one request.
Job links do not say which company they belong to. resolve() reads that from the job's own page,
which only works while the job is open, so companies.txt should hold the board links."""
import json
import re

from ..classify import is_intern
from ..net import Gone, fetch
from ..util import day

SITE = "https://recruiting.paylocity.com/Recruiting/Jobs"
GUID = r"[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}"
CLOSED = "that job does not exist or is not currently active"


def parse(host, parts, query, url):
    if host != "recruiting.paylocity.com":
        return None
    path = "/".join(parts)
    m = re.match(rf"recruiting/jobs/all/({GUID})(?:/|$)", path, re.I)
    if m:
        return m[1].lower(), None
    m = re.match(r"recruiting/jobs/(?:details|apply)/(\d+)(?:/|$)", path, re.I)
    return (None, m[1]) if m else None


def resolve(job_id):
    """The board that an open job belongs to."""
    page = job_page(job_id)
    m = re.search(rf"/Jobs/All/({GUID})", page, re.I)
    if not m:
        raise ValueError("no board link on the job page")
    return m[1].lower()


def job_page(job_id):
    page = fetch(f"{SITE}/Details/{job_id}")
    if CLOSED in page:
        raise Gone("no longer active")
    return page


def place(j):
    a = j.get("JobLocation") or {}
    city = ", ".join(x.strip() for x in (a.get("City"), a.get("State"), a.get("Country")) if x and x.strip())
    if j.get("IsRemote"):
        return ["Remote" + (f", {a['Country']}" if a.get("Country") else "")]
    # Offices are sometimes entered as a name only, with the country filled in by default.
    if a.get("City") or a.get("State"):
        return [city]
    office, country = (j.get("LocationName") or "").strip(), (a.get("Country") or "").strip()
    if office and country in ("", "USA", "US"):
        return [office]
    return [x for x in [", ".join(x for x in (office, country) if x)] if x]


def poll(board, name):
    page = fetch(f"{SITE}/All/{board}")
    m = re.search(r"window\.pageData\s*=\s*", page)
    if not m:
        raise ValueError("no job list on the board page")
    jobs = json.JSONDecoder().raw_decode(page, m.end())[0]["Jobs"]
    out = []
    for j in jobs:
        if not j.get("IsInternal") and is_intern(j.get("JobTitle") or ""):
            out.append(dict(id=f"paylocity:{j['JobId']}", title=j["JobTitle"].strip(), company=name or board, loc=place(j),
                            url=f"{SITE}/Details/{j['JobId']}", posted=day(j.get("PublishedDate")), detail=True))
    return len(jobs), out


def read(job):
    page = job_page(job["id"].split(":", 1)[1])
    # The structured data block is often absent and leaves out the requirements section.
    m = re.search(r'<div class="job-listing-header">\s*Description\s*</div>(.*?)(?:<footer|<script|$)', page, re.S)
    if not m or not m[1].strip():
        raise ValueError("no description on the job page")
    return m[1], None, ""
