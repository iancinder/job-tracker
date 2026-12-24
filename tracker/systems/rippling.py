"""Rippling: ats.rippling.com/<board>/jobs/<id>, read through its public job board API.
The list has no employment type, so an internship without the word in its title is missed."""
import re

from ..classify import is_intern
from ..net import fetch_json
from ..util import day
from .lever_eu import COUNTRY

API = "https://api.rippling.com/platform/api/ats/v1/board"
UUID = re.compile(r"[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}", re.I)
COMPLETE = False


def parse(host, parts, query, url):
    if host != "ats.rippling.com":
        return None
    if parts and re.fullmatch(r"[a-z]{2}-[A-Z]{2}", parts[0]):
        parts = parts[1:]
    if not parts or parts[0] in ("api", "internal"):
        return None
    jid = UUID.match(parts[2]) if len(parts) > 2 and parts[1] == "jobs" else None
    return parts[0], jid and jid[0].lower()


def place(label):
    """'Hybrid (Burlington, Ontario, CA)' ends in a country code, which would read as California."""
    return re.sub(r", ?([A-Z]{2})\)$", lambda m: f", {COUNTRY.get(m[1], m[1])})", (label or "").strip())


def poll(board, name):
    out, ids = {}, set()
    for j in fetch_json(f"{API}/{board}/jobs"):  # a job with several locations is listed once for each
        jid = j["uuid"].lower()
        ids.add(jid)
        if not is_intern(j["name"]):
            continue
        job = out.setdefault(jid, dict(id=f"rippling:{jid}", title=j["name"].strip(), company=name or board, loc=[],
                                       url=f"https://ats.rippling.com/{board}/jobs/{jid}", posted="",
                                       detail=f"{API}/{board}/jobs/{jid}"))
        loc = place((j.get("workLocation") or {}).get("label"))
        if loc and loc not in job["loc"]:
            job["loc"].append(loc)
    return len(ids), list(out.values())


def read(job):
    board, jid = re.search(r"rippling\.com/([^/]+)/jobs/([^/?]+)", job["url"]).groups()
    d = fetch_json(f"{API}/{board}/jobs/{jid}")
    text = d["description"]
    if isinstance(text, dict):
        text = "\n".join(text.get(k) or "" for k in ("role", "company"))
    return text, [place(x) for x in d.get("workLocations") or [] if x] or None, day(d.get("createdOn"))
