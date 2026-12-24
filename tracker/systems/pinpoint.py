"""Pinpoint: <company>.pinpointhq.com/en/postings/<id>. One feed holds every open job with its
description. Each company sets its own robots.txt, and some opt out, so that is read first."""
import json
import re
from urllib.robotparser import RobotFileParser

from ..classify import is_intern, place
from ..net import Gone, fetch, fetch_json
from ..util import day

TEXT = ("description", "key_responsibilities", "skills_knowledge_expertise", "benefits")
UUID = re.compile(r"[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}", re.I)


def parse(host, parts, query, url):
    if not host.endswith(".pinpointhq.com") or host.startswith(("www.", "app.", "developers.", "help.")):
        return None
    jid = next((p for p in parts if UUID.fullmatch(p)), None) if "postings" in parts else None
    return host[:-len(".pinpointhq.com")], jid and jid.lower()


def _place(x):
    x = {k: (x.get(k) or "").strip() for k in ("name", "city", "province")}
    if ("," in x["name"] or " - " in x["name"]) and place(x["name"]) != "unknown":  # "Mount Laurel, NJ", "US - Indiana - Fort Wayne"
        return x["name"]
    return ", ".join(dict.fromkeys(v for v in x.values() if v))


def poll(board, name):
    base = f"https://{board}.pinpointhq.com"
    robots = RobotFileParser()
    try:
        robots.parse(fetch(f"{base}/robots.txt").splitlines())
    except Gone:
        robots.parse([])
    if not robots.can_fetch("job-tracker", f"{base}/postings.json"):
        raise RuntimeError("robots.txt disallows this board")
    jobs, out = fetch_json(f"{base}/postings.json")["data"], []
    for j in jobs:
        jid = UUID.search(j["path"])[0].lower()
        if not is_intern(j["title"], j.get("employment_type")) or not robots.can_fetch("job-tracker", f"{base}/postings/{jid}"):
            continue
        text = "\n".join(f"{j.get(k + '_header') or ''}\n{j.get(k) or ''}" for k in TEXT)
        loc = _place(j.get("location") or {})
        out.append(dict(id=f"pinpoint:{jid}", title=j["title"].strip(), company=name or board, loc=[loc] if loc else [],
                        url=f"{base}/en/postings/{jid}", posted="", text=text, detail=f"{base}/en/postings/{jid}"))
    return len(jobs), out


def read(job):
    """The feed has no dates, so the posting's page supplies the posted day."""
    page = fetch(job["url"])
    for block in re.findall(r'<script type="application/ld\+json">(.*?)</script>', page, re.S):
        d = json.loads(block)
        if isinstance(d, dict) and d.get("@type") == "JobPosting":
            return job.get("text") or d["description"], None, day(d.get("datePosted"))
    raise RuntimeError("no job data on the page")  # closed postings redirect to the front page
