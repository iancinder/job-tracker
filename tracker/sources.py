"""One collector per job source. Each returns raw jobs:
{id, title, company, loc[], url, posted 'YYYY-MM-DD', text?, detail?}
"""
import re
from datetime import date, timedelta
from urllib.parse import parse_qs, unquote, urlsplit

from .classify import is_intern
from .net import fetch, fetch_json

SIMPLIFY = "https://raw.githubusercontent.com/SimplifyJobs/Summer2027-Internships/dev/.github/scripts/listings.json"
CORNELL = "https://raw.githubusercontent.com/IEEEAtCornell/2026-ECE-Internships/main/README.md"


def parse_link(url):
    """Turn any job or careers link into (system, board, job id). Unknown -> None."""
    u = urlsplit(url.strip())
    host, parts = u.netloc.lower(), [unquote(p) for p in u.path.split("/") if p]
    q = parse_qs(u.query)
    if host.endswith("greenhouse.io"):
        if parts[:1] == ["embed"]:
            board, jid = q.get("for", [None])[0], q.get("token", [None])[0]
        else:
            board = parts[0] if parts else None
            jid = parts[2] if len(parts) > 2 and parts[1] == "jobs" else None
        return "greenhouse", board and board.lower(), jid
    if "gh_jid" in q:
        return "greenhouse", None, q["gh_jid"][0]
    if host.endswith("lever.co") and parts:
        if "eu." in host:
            return None
        return "lever", parts[0], parts[1] if len(parts) > 1 else None
    if host == "jobs.ashbyhq.com" and parts:
        return "ashby", parts[0], parts[1] if len(parts) > 1 else None
    if host.endswith("smartrecruiters.com") and parts and host.startswith(("jobs.", "careers.")):
        jid = re.match(r"\d+", parts[1]) if len(parts) > 1 else None
        return "smartrecruiters", parts[0], jid and jid[0]
    m = re.match(r"([\w-]+)\.(wd\d+)\.myworkdayjobs\.com$", host)
    if m and parts:
        if re.fullmatch(r"[a-z]{2}(-[A-Za-z]{2})?", parts[0]):
            parts = parts[1:]
        if not parts:
            return None
        jid = f"{m[1]}/{req_id(parts[-1])}" if "job" in parts[1:] else None
        return "workday", f"{m[1]}/{m[2]}/{parts[0]}", jid
    return None


def req_id(slug):
    """'GPU-Compiler-Intern_JR2029779-1' -> 'JR2029779' (the suffix marks reposts)."""
    tail = slug.rsplit("_", 1)[-1] if "_" in slug else slug
    return re.sub(r"-\d{1,2}$", "", tail)


def day(v):
    return v[:10] if isinstance(v, str) and re.match(r"\d{4}-\d\d-\d\d", v) else ""


def split_locs(s):
    return [x.strip() for x in re.split(r"[;|•]", s or "") if x.strip()]


# --- Company job systems -----------------------------------------------------
def greenhouse(board, name):
    d = fetch_json(f"https://boards-api.greenhouse.io/v1/boards/{board}/jobs")
    out = []
    for j in d["jobs"]:
        kind = " ".join(str(m.get("value") or "") for m in j.get("metadata") or [] if "employ" in (m.get("name") or "").lower())
        if is_intern(j["title"], kind):
            out.append(dict(id=f"greenhouse:{j['id']}", title=j["title"], company=name or j.get("company_name") or board,
                            loc=split_locs((j.get("location") or {}).get("name")), url=j["absolute_url"],
                            posted=day(j.get("first_published")),
                            detail=f"https://boards-api.greenhouse.io/v1/boards/{board}/jobs/{j['id']}"))
    return len(d["jobs"]), out


def lever(board, name):
    d = fetch_json(f"https://api.lever.co/v0/postings/{board}?mode=json")
    out = []
    for j in d:
        c = j.get("categories") or {}
        if is_intern(j["text"], c.get("commitment")):
            text = "\n".join([j.get("description") or ""] + [f"{x.get('text')}\n{x.get('content')}" for x in j.get("lists") or []] + [j.get("additional") or ""])
            out.append(dict(id=f"lever:{j['id']}", title=j["text"], company=name or board,
                            loc=c.get("allLocations") or split_locs(c.get("location")), url=j["hostedUrl"],
                            posted=date.fromtimestamp(j["createdAt"] / 1000).isoformat() if j.get("createdAt") else "", text=text))
    return len(d), out


def ashby(board, name):
    d = fetch_json(f"https://api.ashbyhq.com/posting-api/job-board/{board.replace(' ', '%20')}")
    out = []
    for j in d["jobs"]:
        if j.get("isListed", True) and is_intern(j["title"], j.get("employmentType")):
            loc = [j.get("location")] + [x.get("location") for x in j.get("secondaryLocations") or []]
            country = (((j.get("address") or {}).get("postalAddress") or {}).get("addressCountry") or "")
            if country and loc[0] and country.lower() not in loc[0].lower():
                loc[0] = f"{loc[0]}, {country}"
            out.append(dict(id=f"ashby:{j['id']}", title=j["title"], company=name or board, loc=[x for x in loc if x],
                            url=j["jobUrl"], posted=day(j.get("publishedAt")), text=j.get("descriptionHtml") or ""))
    return len(d["jobs"]), out


def smartrecruiters(board, name):
    out, offset, total = [], 0, 1
    while offset < total and offset < 500:
        d = fetch_json(f"https://api.smartrecruiters.com/v1/companies/{board}/postings?q=intern&country=us&limit=100&offset={offset}")
        total = d["totalFound"]
        for j in d["content"]:
            kind = (j.get("typeOfEmployment") or {}).get("label", "")
            if is_intern(j["name"], kind):
                loc = (j.get("location") or {}).get("fullLocation") or ""
                out.append(dict(id=f"smartrecruiters:{j['id']}", title=j["name"], company=name or board, loc=[loc],
                                url=f"https://jobs.smartrecruiters.com/{board}/{j['id']}", posted=day(j.get("releasedDate")),
                                detail=f"https://api.smartrecruiters.com/v1/companies/{board}/postings/{j['id']}"))
        offset += 100
    return total, out


def workday_posted(s):
    s = (s or "").lower()
    n = 0 if "today" in s else 1 if "yesterday" in s else None
    m = re.search(r"(\d+)(\+?) day", s)
    if m:
        n = int(m[1])
    return (date.today() - timedelta(days=n)).isoformat() if n is not None else ""


def workday(board, name, term="intern"):
    tenant, wd, site = board.split("/")
    base = f"https://{tenant}.{wd}.myworkdayjobs.com"
    api = f"{base}/wday/cxs/{tenant}/{site}"
    found, count = {}, 0
    for term in (term,):
        total = None
        for page in range(25):
            d = fetch_json(f"{api}/jobs", {"appliedFacets": {}, "limit": 20, "offset": page * 20, "searchText": term})
            posts = d.get("jobPostings") or []
            total = total or d.get("total") or 0
            hits = 0
            for j in posts:
                if not j.get("title") or not j.get("externalPath") or not is_intern(j["title"]):
                    continue
                hits += 1
                path = j["externalPath"]
                loc = j.get("locationsText") or ""
                jid = f"workday:{tenant}/{req_id(path.rsplit('/', 1)[-1])}"
                found[jid] = dict(id=jid, title=j["title"], company=name or tenant,
                                  loc=[] if re.match(r"\d+ Locations", loc) else [loc],
                                  url=f"{base}/{site}{path}", posted=workday_posted(j.get("postedOn")), detail=api + path)
            # Results are ranked by relevance: stop once intern titles run dry.
            if len(posts) < 20 or (page + 1) * 20 >= total or (page >= 1 and not hits):
                break
        count += total or 0
    return count, list(found.values())


def workday_detail(job):
    """Description address for a Workday job saved by an earlier run."""
    tenant = job["b"].split(":", 1)[1].split("/")[0]
    base, path = job["url"].split("myworkdayjobs.com", 1)
    return f"{base}myworkdayjobs.com/wday/cxs/{tenant}{path}"


BOARDS = dict(greenhouse=greenhouse, lever=lever, ashby=ashby, smartrecruiters=smartrecruiters, workday=workday)


def read_detail(job):
    """Fetch the description for sources whose list view lacks it."""
    d = fetch_json(job["detail"])
    if "jobPostingInfo" in d:
        i = d["jobPostingInfo"]
        locs = [i.get("location")] + (i.get("additionalLocations") or [])
        country = (i.get("country") or {}).get("descriptor") or ""
        locs = [x for x in locs if x]
        if country and locs and len(locs) == 1:
            locs[0] = locs[0] if country.lower() in locs[0].lower() else f"{locs[0]}, {country}"
        return i.get("jobDescription") or "", locs, day(i.get("startDate"))
    if "jobAd" in d:
        return "\n".join((s or {}).get("text") or "" for s in d["jobAd"].get("sections", {}).values()), None, ""
    offices = [o.get("location") or o.get("name") for o in d.get("offices") or []]
    return d.get("content") or "", None if job["loc"] else [o for o in offices if o], ""


# --- Student lists -----------------------------------------------------------
def simplify():
    return fetch_json(SIMPLIFY)


def simplify_jobs(listings):
    out = []
    for x in listings:
        if not x["active"] or not x.get("is_visible", True):
            continue
        ts = [t for t in x.get("terms") or [] if re.match(r"(Spring|Summer|Fall|Winter) 20\d\d$", t)]
        if not ts and not is_intern(x["title"]):
            continue
        degrees = x.get("degrees") or []
        title = x["title"]
        out.append(dict(title=title, company=x["company_name"], loc=x["locations"], url=x["url"].split("?utm_")[0],
                        posted=date.fromtimestamp(x["date_posted"]).isoformat(), list_terms=ts, src="Simplify",
                        grad_only=bool(degrees) and not {"Bachelor's", "Associate's"} & set(degrees)))
    return out


ROW = re.compile(r"^\|\s*\[([^\]]+)\]\([^)]*\)\s*\|\s*([^|]+?)\s*\|\s*([^|]+?)\s*\|\s*\[!\[[^\]]*\]\([^)]*\)\]\(([^)]+)\)\s*\|\s*([^|]+?)\s*\|\s*$", re.M)


def cornell_jobs():
    from datetime import datetime
    out = []
    for c, role, loc, url, posted in ROW.findall(fetch(CORNELL)):
        if not is_intern(role):
            continue
        try:
            when = datetime.strptime(posted, "%b %d %Y").date().isoformat()
        except ValueError:
            when = ""
        out.append(dict(title=role, company=c, loc=split_locs(loc), url=url, posted=when, src="Cornell ECE"))
    return out
