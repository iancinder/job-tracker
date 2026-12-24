"""Breezy HR, <company>.breezy.hr. /json lists every open job, without descriptions."""
import re

from ..classify import is_intern
from ..net import Gone, fetch, fetch_json
from ..util import day


def parse(host, parts, query, url):
    m = re.fullmatch(r"([\w-]+)\.breezy\.hr", host)
    if m and m[1] not in ("www", "app", "api", "help"):
        jid = re.match(r"[0-9a-f]{12,}", parts[1]) if parts[:1] == ["p"] and len(parts) > 1 else None
        return m[1], jid and jid[0]


def place(x):
    names = [x.get("city"), (x.get("state") or {}).get("name"), (x.get("country") or {}).get("name")]
    return ", ".join(n for n in names if n) or x.get("name") or ""


def poll(board, name):
    d = fetch_json(f"https://{board}.breezy.hr/json")
    out = []
    for j in d:
        if is_intern(j["name"], (j.get("type") or {}).get("name")):
            locs = j.get("locations") or [j.get("location") or {}]
            out.append(dict(id=f"breezy:{j['id']}", title=j["name"], company=name or board,
                            loc=[x for x in dict.fromkeys(map(place, locs)) if x],
                            url=j["url"], posted=day(j.get("published_date")), detail=j["url"]))
    return len(d), out


def read(job):
    m = re.search(r'<div class="description">(.*?)(?:<div class="|<footer|<script|$)', fetch(job["url"]), re.S)
    if m:
        return m[1], None, ""
    # A closed job redirects to the company's list, so check that the list really lacks it.
    board, jid = job["url"].split("//")[1].split(".")[0], job["id"].split(":")[1]
    if all(j["id"] != jid for j in fetch_json(f"https://{board}.breezy.hr/json")):
        raise Gone("not on the company's list")
    raise ValueError("description not found")
