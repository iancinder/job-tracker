"""Lever's European data centre, jobs.eu.lever.co: same shape as Lever, separate boards."""
from datetime import date

from ..classify import is_intern
from ..net import fetch_json
from ..util import split_locs

# Codes that would otherwise read as a U.S. state, or need spelling out.
COUNTRY = {"US": "United States", "GB": "United Kingdom", "CA": "Canada", "CO": "Colombia", "DE": "Germany",
           "IL": "Israel", "IN": "India", "ID": "Indonesia", "MA": "Morocco", "AR": "Argentina", "AL": "Albania",
           "PA": "Panama", "MT": "Malta", "MD": "Moldova"}


def parse(host, parts, query, url):
    if host == "jobs.eu.lever.co" and parts:
        return parts[0], parts[1] if len(parts) > 1 else None


def poll(board, name):
    d = fetch_json(f"https://api.eu.lever.co/v0/postings/{board}?mode=json", timeout=60)
    out = []
    for j in d:
        c = j.get("categories") or {}
        if not is_intern(j["text"], c.get("commitment")):
            continue
        locs = c.get("allLocations") or split_locs(c.get("location"))
        country = COUNTRY.get(j.get("country"), j.get("country"))
        if country:  # it describes the main location
            locs = [f"{x}, {country}" if x == c.get("location") and country.lower() not in x.lower() else x for x in locs]
        text = "\n".join([j.get("description") or ""] + [f"{x.get('text')}\n{x.get('content')}" for x in j.get("lists") or []]
                         + [j.get("additional") or ""])
        out.append(dict(id=f"lever_eu:{j['id']}", title=j["text"], company=name or board, loc=locs, url=j["hostedUrl"],
                        posted=date.fromtimestamp(j["createdAt"] / 1000).isoformat() if j.get("createdAt") else "", text=text))
    return len(d), out
