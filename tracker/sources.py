"""One collector per job source. Each returns raw jobs:
{id, title, company, loc[], url, posted 'YYYY-MM-DD', text?, detail?}
"""
import html
import re
from datetime import date, timedelta
from urllib.parse import parse_qs, unquote, urlsplit

from .classify import is_intern
from .net import Gone, fetch, fetch_json
from .systems import OFF_LIMITS, SYSTEMS
from .util import day, split_locs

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
    if host.endswith("lever.co") and "eu." not in host and parts:
        return "lever", parts[0].strip(), parts[1] if len(parts) > 1 else None
    if host == "jobs.ashbyhq.com" and parts:
        return "ashby", parts[0], parts[1] if len(parts) > 1 else None
    if host.endswith("smartrecruiters.com") and parts and host.startswith(("jobs.", "careers.")):
        jid = re.match(r"\d+", parts[1]) if len(parts) > 1 else None
        return "smartrecruiters", parts[0], jid and jid[0]
    if re.fullmatch(r"wd\d+\.myworkdaysite\.com", host) and "recruiting" in parts[:2] and len(parts) > parts.index("recruiting") + 2:
        # wd1.myworkdaysite.com/recruiting/<tenant>/<site> is the same site as <tenant>.wd1.myworkdayjobs.com/<site>
        at = parts.index("recruiting")
        host, parts = f"{parts[at + 1].lower().replace('_', '-')}.{host.split('.')[0]}.myworkdayjobs.com", parts[at + 2:]
    m = re.match(r"([\w-]+)\.(wd\d+)\.myworkdayjobs\.com$", host)
    if m and parts:
        if re.fullmatch(r"[a-z]{2}(-[A-Za-z]{2})?", parts[0]) and parts[1:2] not in (["job"], ["details"]):
            parts = parts[1:]  # a language, unless it is itself the site, as in gh.wd1.myworkdayjobs.com/gh/job/...
        if "apply" in parts[3:]:
            parts = parts[:parts.index("apply", 3)]
        if not parts:
            return None
        jid = f"{m[1]}/{req_id(parts[-1])}" if "job" in parts[1:] else None
        return "workday", f"{m[1]}/{m[2]}/{parts[0]}", jid
    if host in OFF_LIMITS:
        return None
    for system, module in SYSTEMS.items():
        link = module.parse(host, parts, q, url)
        if link:
            return system, *link
    return None


def req_id(slug):
    """'GPU-Compiler-Intern_JR2029779-1' -> 'JR2029779' (the suffix marks reposts)."""
    tail = slug.rsplit("_", 1)[-1] if "_" in slug else slug
    return re.sub(r"-\d{1,2}$", "", tail)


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


INTERN_KIND = re.compile(r"(?<!non-)(?<!non )\bintern(ship)?s?\b|\bco-?ops?\b|\bstudents?\b", re.I)


def intern_filter(facets):
    """The site's own 'Intern' job type or category as (search filter, job count).
    Prefers whichever filter covers the most jobs; ({}, 0) when there is none."""
    found = {}

    def walk(f, param):
        for v in f.get("values") or []:
            if "values" in v:
                walk(v, v.get("facetParameter") or param)
            elif v.get("id") and INTERN_KIND.search(v.get("descriptor") or ""):
                found.setdefault(param, []).append(v)
    for f in facets or []:
        walk(f, f.get("facetParameter") or "")
    found = {p: vs for p, vs in found.items() if p and not re.search(r"locat|requisition", p, re.I)}
    size = {p: sum(v.get("count") or 0 for v in vs) for p, vs in found.items()}
    if not size:
        return {}, 0
    best = max(size, key=size.get)
    return {best: [v["id"] for v in found[best]]}, size[best]


def workday(board, name, term="intern"):
    """Workday's search also matches 'internal' and 'international', which can bury every
    internship at a large company. So use the site's own intern filter where it has one,
    and otherwise narrow the search to next summer when the first page has no internships."""
    tenant, wd, site = board.split("/")
    base = f"https://{tenant}.{wd}.myworkdayjobs.com"
    api = f"{base}/wday/cxs/{tenant.replace('-', '_')}/{site}"  # host names can't hold a tenant's underscore
    found = {}

    def page_of(text, facets, page):
        return fetch_json(f"{api}/jobs", {"appliedFacets": facets, "limit": 20, "offset": page * 20, "searchText": text})

    def take(posts):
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
        return hits

    def read(text, facets, d=None):
        """Read result pages until they end or, when ranked by relevance, intern titles run dry."""
        total = None
        for page in range(25):
            d = d or page_of(text, facets, page)
            posts = d.get("jobPostings") or []
            total = total or d.get("total") or 0
            hits = take(posts)
            if len(posts) < 20 or (page + 1) * 20 >= total or (not facets and not hits):
                break
            d = None

    first = page_of(term, {}, 0)
    count = first.get("total") or 0
    read(term, {}, first)
    if count > 20:
        facets, size = intern_filter(first.get("facets"))
        if size > len(found):  # otherwise the search already did as well
            read("", facets)
        elif not found:
            today = date.today()
            read(f"{term} summer {today.year + (today.month >= 7)}", {})
    return count, list(found.values())


def workday_detail(job):
    """Description address for a Workday job saved by an earlier run."""
    tenant = job["b"].split(":", 1)[1].split("/")[0]
    # wd1.myworkdaysite.com/[en-US/]recruiting/<tenant>/<site>/job/... is the same page at a second address
    url = re.sub(r"//(wd\d+)\.myworkdaysite\.com(/[\w-]+)?/recruiting/[^/]+", rf"//{tenant}.\1.myworkdayjobs.com", job["url"].split("?")[0])
    base, path = url.split("myworkdayjobs.com", 1)
    path = re.sub(r"^/[a-z]{2}(-[A-Za-z]{2})?/(?!job/|details/)|/apply(/.*)?$", lambda m: "/" if m.start() == 0 else "", path)  # student lists' links vary
    return f"{base}myworkdayjobs.com/wday/cxs/{tenant.replace('-', '_')}{path}"


BOARDS = dict(greenhouse=greenhouse, lever=lever, ashby=ashby, smartrecruiters=smartrecruiters, workday=workday,
              **{system: module.poll for system, module in SYSTEMS.items()})


def read_detail(job):
    """Fetch the description for sources whose list view lacks it."""
    module = SYSTEMS.get((job.get("b") or "").split(":")[0])
    if module:
        return module.read(job)
    d = fetch_json(job["detail"])
    if "jobPostingInfo" in d:
        i = d["jobPostingInfo"]
        locs = [i.get("location")] + (i.get("additionalLocations") or [])
        country = (i.get("country") or {}).get("descriptor") or ""
        locs = [x for x in locs if x]
        if country and locs:  # it describes the first, main location
            locs[0] = locs[0] if country.lower() in locs[0].lower() else f"{locs[0]}, {country}"
        return i.get("jobDescription") or "", locs, day(i.get("startDate"))
    if "jobAd" in d:
        return "\n".join((s or {}).get("text") or "" for s in d["jobAd"].get("sections", {}).values()), None, ""
    offices = [o.get("location") or o.get("name") for o in d.get("offices") or []]
    return d.get("content") or "", None if job["loc"] else [o for o in offices if o], ""


# Sites that a student list's link is not checked on: those that forbid automated reading, answer only browsers,
# or need a login. Hosts in OFF_LIMITS count too.
UNCHECKED = re.compile(r"(^|\.)(linkedin|indeed|lifeattiktok|tiktok|joinbytedance|metacareers|tesla|amazon|apple|garmin|bamboohr|jobvite|ultipro|ukg|dayforcehcm|icims"
                       r"|battelle|deere|handshake|joinhandshake|simplify)\.\w+$|^jobs\.jobvite")
TAKEN_DOWN = re.compile(r"(?<!until )(?<!when )(?<!once )(?<!after )(?<!if )(?<!unless )\b(this|the) (job|position|posting|role|requisition)( posting)? (is|has been|has) (no longer (available|accepting|open|active|posted)|filled|closed|expired)|\bjob not found\b", re.I)


def check_link(url):
    """Raise net.Gone when a job's own page says it was taken down."""
    page = re.sub(r"(?is)<(script|style|template|noscript)\b.*?</\1>", " ", fetch(url, timeout=15, tries=1, headers={"Accept": "text/html"}))
    text = " ".join(html.unescape(re.sub(r"<[^>]+>", " ", page)).split())
    if len(text) < 20000 and TAKEN_DOWN.search(text):
        raise Gone("the page says so")


def checkable(url):
    host = urlsplit(url).netloc.lower()
    return host not in OFF_LIMITS and not UNCHECKED.search(host)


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
