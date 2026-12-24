"""Oracle Recruiting Cloud: <pod>.fa.<region>.oraclecloud.com/hcmUI/CandidateExperience/en/sites/<site>/job/<id>.
A board is "<host without .oraclecloud.com>/<site>". Job numbers repeat across companies, so ids are "<pod>/<number>"."""
import re
from urllib.parse import quote

from ..classify import is_intern
from ..net import Gone, fetch_json
from ..util import day

# Search results can lag behind the job pages, and some employers unlist a job but keep its page
# and Apply button working. Only an empty job page answer means closed.
COMPLETE = False
PAGE, PAGES = 200, 6  # 200 is the most the server returns at once
POD = re.compile(r"((?:fa-)?([a-z0-9]+)(?:-saasfaprod\d+)?\.fa(?:\.[a-z0-9]+)*)\.oraclecloud\.com(?::443)?$")
# Company addresses that show an Oracle site, whose own pages name the pod behind them.
VANITY = {
    "careers.honeywell.com": "ibqbjb.fa.ocs",
    "careers.nokia.com": "fa-evmr-saasfaprod1.fa.ocs",
    "careers.oracle.com": "eeho.fa.us2",
    "careers.ti.com": "edbz.fa.us2",
    "higher.gs.com": "hdpc.fa.us2",
    "jobs.navyfederal.org": "fa-etbx-saasfaprod1.fa.ocs",
    "jobs.nokia.com": "fa-evmr-saasfaprod1.fa.ocs",
}


def pod_id(host):
    """'fa-evmr-saasfaprod1.fa.ocs' and 'evmr.fa.us2' are the same company on new and old servers."""
    return POD.match(host + ".oraclecloud.com")[2]


def parse(host, parts, query, url):
    m = POD.match(host)
    pod = m[1] if m else VANITY.get(host)
    if not pod:
        return None
    if host == "higher.gs.com":  # Goldman's own page, with Oracle's job numbers
        jid = parts[1] if parts[:1] == ["roles"] and len(parts) > 1 else None
        return f"{pod}/LateralHiring", jid and f"{pod_id(pod)}/{jid}"
    if m and parts[:2] != ["hcmUI", "CandidateExperience"]:
        return None
    # .../job/<id>, .../job/<id>/apply/email, .../requisitions/preview/<id>, .../jobs/preview/<id>
    jid = next((b for a, b in zip(parts, parts[1:]) if a in ("job", "preview") and re.search(r"\d", b)), None)
    jid = jid and f"{pod_id(pod)}/{jid}"
    site = parts[parts.index("sites") + 1] if "sites" in parts[:-1] else None
    if not (site or jid):
        return None
    return site and f"{pod}/{site}", jid


def api(host, resource, expand, finder, **values):
    values = ",".join(f"{k}={quote(str(v), safe='')}" for k, v in values.items())
    return fetch_json(f"https://{host}.oraclecloud.com/hcmRestApi/resources/latest/{resource}"
                      f"?onlyData=true&expand={expand}&finder={finder};{values}")["items"]


def poll(board, name):
    """'intern' also finds every 'internal' and 'international', but ranking by relevance puts
    titles first, so read until a page's second half has no internships left."""
    host, site = board.split("/", 1)
    pod, found, total = pod_id(host), {}, 0
    for term in ("intern", "co-op", "summer"):  # banks title theirs "Summer Analyst"
        for page in range(PAGES):
            d = api(host, "recruitingCEJobRequisitions", "requisitionList.secondaryLocations", "findReqs",
                    siteNumber=site, facetsList="NONE", keyword=term, limit=PAGE, offset=page * PAGE, sortBy="RELEVANCY")[0]
            rows, count = d["requisitionList"], d["TotalJobsCount"]
            total, last = max(total, count), -1
            for i, j in enumerate(rows):
                if not is_intern(j["Title"], j.get("JobType")):
                    continue
                last = i
                more = j.get("secondaryLocations") or []
                countries = {j.get("PrimaryLocationCountry")} | {x.get("CountryCode") for x in more}
                if countries & {"US", "PR", None}:
                    jid = f"oracle:{pod}/{j['Id']}"
                    found[jid] = dict(id=jid, title=j["Title"], company=name or pod, loc=places(j),
                                      url=f"https://{host}.oraclecloud.com/hcmUI/CandidateExperience/en/sites/{quote(site)}/job/{quote(j['Id'])}",
                                      posted=day(j.get("PostedDate")), detail=1)
            if (page + 1) * PAGE >= count or last < len(rows) / 2:
                break
    return total, list(found.values())


def places(j):
    return list(dict.fromkeys(x for x in [j.get("PrimaryLocation")] + [s.get("Name") for s in j.get("secondaryLocations") or []] if x))


def read(job):
    host, site = job["b"].split(":", 1)[1].split("/", 1)
    number = job["id"].split("/", 1)[1]
    items = api(host, "recruitingCEJobRequisitionDetails", "secondaryLocations", "ById", Id=f'"{number}"', siteNumber=site)
    if not items:
        raise Gone("no longer posted")
    j = items[0]
    text = [j.get(f"{k}Str") for k in ("ExternalDescription", "ExternalResponsibilities", "ExternalQualifications", "CorporateDescription", "OrganizationDescription")]
    return "\n".join(x for x in text if x), places(j), day(j.get("ExternalPostedStartDate"))
