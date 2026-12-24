"""Avature: <tenant>.avature.net, or the same portal on the company's own host.
Its RSS feed ignores the search and lists the oldest jobs, so this reads the HTML search pages,
whose size (5 to 20 jobs) each company fixes. robots.txt allows the career portals."""
import re
from datetime import datetime
from html import unescape
from urllib.parse import quote

from ..classify import is_intern
from ..net import fetch

COMPLETE = False  # keyword search, and stops once intern titles run dry

# Only employers whose robots.txt and terms of use were read and allow this (December 2026).
# Left out: Two Sigma, Siemens, Bloomberg, Booz Allen, TQL and Lenovo forbid automated access in their terms;
# Delta, IBM and Jacobs answer with a bot check; robots.txt closes uop and jackhenry; the terms of
# MetLife and Mettler Toledo are unclear.
TENANTS = {"synopsys", "koch", "mantech", "ea", "omterra", "deloitteus", "broadinstitute"}
HOSTS = {
    "jobs.ea.com": "ea", "careers.mantech.com": "mantech", "jobs.mantech.com": "mantech", "apply.deloitte.com": "deloitteus",
    "jobs.omterra.com": "omterra", "jobs.siemens-energy.com": "omterra", "siemensenergy.avature.net": "omterra",
}
SEARCH = {"omterra": "Jobs"}  # elsewhere "SearchJobs"
JOB = re.compile(r"(Job|Folder)Detail$")
# Quotes stop "intern" from matching "internal".
TERMS = '"intern" OR "internship" OR "co-op"'
PAGES = 40


def parse(host, parts, query, url):
    tenant = HOSTS.get(host) or (host.removesuffix(".avature.net") if host.endswith(".avature.net") else None)
    if tenant not in TENANTS:
        return None
    if parts and re.fullmatch(r"[a-z]{2}_[A-Z]{2}", parts[0]):
        parts = parts[1:]
    if not parts:
        return None
    jid = None
    if len(parts) > 1 and JOB.match(parts[1]):
        num = parts[-1] if parts[-1].isdigit() else query.get("jobId", [""])[0]
        jid = f"{tenant}/{num}" if num.isdigit() else None
    return f"{tenant}/{parts[0]}", jid


def clean(html):
    return re.sub(r"\s+", " ", unescape(unescape(re.sub(r"<[^>]+>", " ", html)))).strip()  # some titles are escaped twice


def place(s):
    """'MD-Lexington Park' and 'United States - NY New York' -> city first."""
    s = re.sub(r"^Locations?\s*:\s*", "", s).strip(" ,")
    s = re.sub(r"^United States\s*-\s*(.+)", r"\1, United States", s)
    s = re.sub(r"^([A-Z]{2})[- ]([A-Z][^,]*)", r"\2, \1", s)
    return re.sub(r"\s+-\s+", ", ", s)


def places(s):
    return [place(x) for x in re.split(r"[;|•]|,\s*(?=[A-Z]{2}-[A-Z])", s) if x.strip(" ,")]


def when(s):
    for form in ("%d-%b-%Y", "%m/%d/%Y", "%A, %B %d, %Y", "%B %d, %Y"):
        try:
            return datetime.strptime(s.strip(), form).date().isoformat()
        except ValueError:
            pass
    return ""


LINK = re.compile(r'<h\d[^>]*>\s*<a\b[^>]*href="([^"]*/(?:Job|Folder)Detail[^"]*)"[^>]*>(.*?)</a>', re.S)


def results(page):
    """[(job number, title, address, [location], posted)] on one page of search results."""
    links, out = list(LINK.finditer(page)), []
    for n, m in enumerate(links):
        url = unescape(m[1])
        num = re.search(r"[?&]jobId=(\d+)|/(\d+)/?(?:\?|$)", url)
        if not num:
            continue
        rest = page[m.end():links[n + 1].start() if n + 1 < len(links) else m.end() + 6000]
        spot = re.search(r'class="[^"]*(?:list-item-location|__location)[^"]*"[^>]*>(.*?)(?:</p>|&#8226;|</div>)', rest, re.S)
        if not spot:
            spot = re.search(r'class="paragraph_inner-span">(.*?)</span>', rest, re.S)
        date = re.search(r"Posted(?: Date)?:?\s*(?:</strong>)?\s*([\w/-]+)", rest)
        out.append((num[1] or num[2], clean(m[2]), url.split("?")[0] if not num[1] else url,
                    places(clean(spot[1])) if spot else [], when(date[1]) if date else ""))
    return out


def poll(board, name):
    tenant, portal = board.split("/")
    base = f"https://{tenant}.avature.net/{portal}/{SEARCH.get(tenant, 'SearchJobs')}/{quote(TERMS)}"
    seen, out, dry, kind = set(), [], 0, "job"
    for _ in range(PAGES):
        page = fetch(f"{base}?{kind}Offset={len(seen)}" if seen else base)
        rows = results(page)
        if not seen:
            if not page.strip():
                raise RuntimeError("bot check")
            if not rows and not re.search(r"no (\w+ ){0,3}(results|jobs|positions|openings|matches)|0 results|did not match|couldn.t find", clean(page), re.I):
                raise RuntimeError("search page not understood")
            kind = "folder" if "folderOffset=" in page else "job"
        fresh = [r for r in rows if r[0] not in seen]
        seen.update(r[0] for r in fresh)
        hits = [r for r in fresh if is_intern(r[1])]
        out += [dict(id=f"avature:{tenant}/{num}", title=title, company=name or tenant, loc=loc, url=url, posted=posted, detail=url)
                for num, title, url, loc, posted in hits]
        dry = 0 if hits else dry + 1
        if not fresh or dry == 2 or f"{kind}Offset={len(seen)}" not in page:
            break
    return len(seen), out


FIELD = re.compile(r'__label[^"]*"[^>]*>(.*?)</div>\s*<div[^>]*__value[^"]*"[^>]*>(.*?)</div>', re.S)


def read(job):
    page = fetch(job["url"])
    page = re.sub(r"<(script|style|head|nav|header|footer)\b.*?</\1>|<!--.*?-->", "", page, flags=re.S)
    fields = {}
    for k, v in FIELD.findall(page):
        fields.setdefault(clean(k).rstrip(":").lower(), v)
    text = page[max(page.find("<main"), 0):]
    if len(clean(text)) < 200:
        raise RuntimeError("job page not understood")

    def field(*names):
        return next((clean(fields[n]) for n in names if clean(fields.get(n, ""))), "")
    locs = [", ".join(x for x in (field("city"), field("state/province", "state"), field("country", "country/region")) if x)]
    if not field("city"):
        raw = next((fields[n] for n in ("location(s)", "locations", "location") if n in fields), "")
        items = re.findall(r"<li\b[^>]*>(.*?)</li>", raw, re.S) or [raw]
        locs = [p for x in items for p in places(clean(x))]
    posted = when(field("date posted", "posted since", "posting date", "posted date", "date"))
    return text, [x for x in locs if x] or None, posted
