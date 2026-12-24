"""Phenom People career sites, which run on each employer's own domain."""
import json

from ..classify import is_intern
from ..net import Gone, fetch, fetch_json
from ..util import day

# Checked by hand; the value is the region in the site's own links (/us/en/...).
# Most Phenom sites only front a Workday board. Those belong in companies.txt by their Workday link.
# Corning and BNSF are read through their SuccessFactors sites, which hold the same jobs.
# Left out because their terms forbid automated access: Bechtel, Disney, Honda, MITRE, Quest Global, Zimmer Biomet.
HOSTS = {
    "careers.atimaterials.com": "us",
    "careers.bcg.com": "global",
    "careers.southwestair.com": "us",
    "careers.steris.com": "us",
    "jobs.baesystems.com": "global",
    "jobs.battelle.org": "us",
    "jobs.newmont.com": "us",
}
TERMS = "intern", "internship", "co-op"  # on some sites "intern" does not match "internship"
SIZE = 500
COMPLETE = False


def parse(host, parts, query, url):
    if host not in HOSTS:
        return None
    at = parts.index("job") + 1 if "job" in parts else len(parts)
    return host, f"{host}/{parts[at]}" if at < len(parts) else None  # numbers alone repeat between employers


def search(board, term, start):
    region = HOSTS[board]
    d = fetch_json(f"https://{board}/widgets", {
        "ddoKey": "refineSearch", "pageName": "search-results", "siteType": "external", "deviceType": "desktop",
        "lang": f"en_{region}", "country": region, "keywords": term, "from": start, "size": SIZE,
        "jobs": True, "counts": True, "global": True, "all_fields": [], "selected_fields": {}})["refineSearch"]
    if d.get("status") != 200:
        raise RuntimeError(f"search status {d.get('status')}")
    return d["totalHits"], d["data"]["jobs"]


def poll(board, name):
    seen, out = set(), {}
    for term in TERMS:
        for start in (0, SIZE):
            total, jobs = search(board, term, start)
            for j in jobs:
                jid = j["jobId"]
                seen.add(jid)
                if not is_intern(j["title"], j.get("type")):
                    continue
                url = f"https://{board}/{HOSTS[board]}/en/job/{jid}"
                out[jid] = dict(id=f"phenom:{board}/{jid}", title=j["title"], company=name or board,
                                loc=j.get("multi_location") or [x for x in [j.get("cityStateCountry") or j.get("location")] if x],
                                url=url, posted=day(j.get("postedDate")), detail=url)
            if start + SIZE >= total:
                break
    return len(seen), list(out.values())


def read(job):
    page = fetch(job["url"])  # answers 410 once the posting is taken down
    at = page.find("phApp.ddo")
    if at < 0:
        raise RuntimeError("no job data in page")
    d = json.JSONDecoder().raw_decode(page, page.index("{", at))[0]["jobDetail"]
    j = (d.get("data") or {}).get("job")
    if not j:
        if d.get("status") == 200 and d.get("totalHits") == 0:
            raise Gone("not listed")
        raise RuntimeError("no job data in page")
    return j.get("description") or "", None, day(j.get("postedDate"))
