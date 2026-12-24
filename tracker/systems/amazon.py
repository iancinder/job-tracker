"""Amazon (amazon.jobs, now shown at atoz.amazon), through amazon.jobs' public search JSON."""
import json
import re
from datetime import datetime
from urllib.parse import urlencode

from ..classify import is_intern
from ..net import Gone, fetch_json

COMPLETE = False
SEARCH = "https://www.amazon.jobs/en/search.json?"
# Amazon's own internship flag finds roles whose title hides it, but misses a few that say intern.
QUERIES = {"is_intern[]": 1}, {"base_query": "intern"}


def parse(host, parts, query, url):
    path = "/".join(parts)
    if host == "amazon.jobs" or host.endswith(".amazon.jobs"):
        jid = re.search(r"(?:^|/)jobs/(\d+)(?:/|$)", path)
    elif host.removeprefix("www.") == "atoz.amazon" and re.match(r"([a-z]{2}-[a-z]{2}/)?jobs(/|$)", path):
        jid = re.search(r"(?:^|/)jobs/job/(\d+)(?:/|$)", path)
    else:
        return None
    return "main", jid and jid[1]


def search(**params):
    d = fetch_json(SEARCH + urlencode(params))
    if d.get("error") or not isinstance(d.get("hits"), int) or not isinstance(d.get("jobs"), list):
        raise RuntimeError(f"unexpected answer: {d.get('error')}"[:90])
    return d["hits"], d["jobs"]


def places(j):
    out = []
    for x in j.get("locations") or []:
        x = json.loads(x)
        parts = x.get("normalizedCityName"), x.get("normalizedStateName"), x.get("normalizedCountryName")
        out.append(", ".join(p for p in parts if p) or x.get("location"))
    return list(dict.fromkeys(p for p in out if p)) or [j.get("normalized_location") or j.get("location") or ""]


def posted(j):
    try:
        return datetime.strptime(" ".join(j["posted_date"].split()), "%B %d, %Y").date().isoformat()
    except (KeyError, AttributeError, ValueError):
        return ""


def describe(j):
    return "\n".join(f"{head}\n{j[k]}" for head, k in (("", "description"), ("Basic qualifications", "basic_qualifications"),
                                                       ("Preferred qualifications", "preferred_qualifications")) if j.get(k))


def poll(board, name):
    seen, out = set(), {}
    for query in QUERIES:
        offset, total = 0, 1
        while offset < total and offset < 500:
            total, jobs = search(**query, **{"normalized_country_code[]": "USA"}, sort="recent", result_limit=100, offset=offset)
            if not total:  # hundreds are normal, so a filter has stopped working
                raise RuntimeError(f"no results for {query}")
            for j in jobs:
                jid = j["id_icims"]
                seen.add(jid)
                if jid not in out and is_intern(j["title"], "intern" if "is_intern[]" in query else ""):
                    out[jid] = dict(id=f"amazon:{jid}", title=" ".join(j["title"].split()), company=name or "Amazon", loc=places(j),
                                    url=f"https://atoz.amazon/en-us/jobs/job/{jid}", posted=posted(j), text=describe(j))
            offset += 100
    return len(seen), list(out.values())


def read(job):
    jid = job["id"].split(":")[1]
    total, jobs = search(**{"job_id_icims[]": jid})
    if not total:
        raise Gone("no longer in Amazon's search")
    j = next((j for j in jobs if j["id_icims"] == jid), None)
    if not j:
        raise RuntimeError("search ignored the job id")
    return describe(j), places(j), posted(j)
