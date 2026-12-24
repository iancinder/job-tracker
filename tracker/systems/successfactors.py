"""SAP SuccessFactors career sites (formerly jobs2web), which run on each company's own domain.

Each site publishes a feed of every open job with title, location and description, so one
request covers a company. robots.txt closes /services/, where the search API and the RSS
feed live, so those are not used.
"""
import re
import threading
from datetime import datetime
from html import unescape

from ..classify import ABBR, is_intern
from ..net import Gone, fetch

MOVED = {"careers.gulfstream.com", "careers.dovercorporation.com"}  # old links, now on other systems
STATES = set(ABBR.split("|"))
# Country codes that are also states. Without a region in front, "Montgomery, AL" is still Alabama.
BOTH = {"AR", "AZ", "CA", "CO", "DE", "ID", "IL", "IN", "LA", "MA", "MN", "PA", "TN"}
HOME = {"US": "United States", "PR": "Puerto Rico", "GU": "Guam", "VI": "U.S. Virgin Islands"}
# Feeds reach 60 MB unpacked, so only a few may be in memory at once.
_room = threading.BoundedSemaphore(8)


def parse(host, parts, q, url):
    """/job/<title>/<number>/, sometimes after a brand name. Careers links: /search/?createNewAlert=...
    (what these sites link to themselves), /go/<category>/<number>/, or the feed itself."""
    if host in MOVED:
        return None
    if len(parts) > 2 and parts[-3] in ("job", "go") and re.fullmatch(r"\d{5,}", parts[-1]):
        # Shorter numbers after /job/ belong to other systems.
        if parts[-3] == "go" or len(parts[-1]) >= 8:
            return host, parts[-1] if parts[-3] == "job" else None
    if len(parts) > 2 and parts[-3] == "job" and re.fullmatch(r"\d+-[a-z]{2}_[A-Z]{2}", parts[-1]):
        return host, None  # numbered by requisition, which the feed does not give
    if parts == ["googlefeed.xml"] or parts[-1:] == ["search"] and "createNewAlert" in q:
        return host, None
    return None


def place(loc, bare=False):
    """'Austin, TX, US, 78701' -> 'Austin, TX, United States'; None when it is abroad.
    bare: the site leaves the country out, so "Boston, MA" is not in Morocco."""
    loc = re.sub(r"\bUS (?=\d{5}\b)", "US, ", loc)
    bits = [b.strip() for b in loc.split(",") if b.strip() not in ("", "Other/Not Applicable")]
    for code, name in HOME.items():
        if code in bits:
            before = bits[:bits.index(code)] or bits[bits.index(code) + 1:]
            return ", ".join([b for b in before if not re.fullmatch(r"[\d\s-]+", b)] + [name])
    while len(bits) > 1 and re.search(r"\d", bits[-1]) and not re.match(r"[A-Z]{2} ", bits[-1]):
        bits.pop()
    for i in range(len(bits) - 1, -1, -1):
        code = re.fullmatch(r"([A-Z]{2})( .*\d.*)?", bits[i])  # "GB OX5 1RE"
        if code:
            as_country = i > 0 and (i == len(bits) - 1 or i > 1 and len(bits[i - 1]) <= 3)
            if code[1] not in STATES or code[1] in BOTH and as_country and not bare:
                return None
            break
    return ", ".join(bits)


def tag(name, item):
    m = re.search(rf"<{name}>(.*?)</{name}>", item, re.S)
    return unescape(m[1]).strip() if m else ""


def items(feed):
    at = feed.find("<item>")
    while at >= 0:
        end = feed.index("</item>", at)
        yield feed[at + 6:end]
        at = feed.find("<item>", end)


def poll(board, name):
    with _room:
        feed = fetch(f"https://{board}/googlefeed.xml", timeout=60)
        if "http://base.google.com/ns/1.0" not in feed[:2000] or not feed.rstrip().endswith("</rss>"):
            raise RuntimeError("no complete SuccessFactors job feed")
        places = re.findall(r"<g:location>(.*?)</g:location>", feed)
        bare = (not any(re.search(r"\bUS\b", x) for x in places)
                and any(m and m[1] in STATES - BOTH for m in (re.search(r", ([A-Z]{2})(?:, [\d-]+)?$", x) for x in places)))
        total, out = 0, []
        for item in items(feed):
            total += 1
            head, _, rest = item.partition("<description>")
            text, _, rest = rest.rpartition("</description>")
            loc, kind = tag("g:location", rest), tag("g:job_function", rest)
            title = tag("title", head).removesuffix(f"({loc})").strip()
            if not re.search(r"\bintern(ship)?s?\b", kind, re.I) or re.search(r"graduate", kind, re.I):
                kind = ""  # "Internal Audit", or a category shared with full-time programs
            if not is_intern(title, kind):
                continue
            where, jid, url = place(loc, bare), tag("g:id", rest), tag("link", rest)
            if where is None:
                continue
            if not jid.isdigit() or not title:
                raise RuntimeError("SuccessFactors job feed has changed")
            text = unescape(text.strip().removeprefix("<![CDATA[").removesuffix("]]>"))
            out.append(dict(id=f"successfactors:{jid}", title=title, company=name or tag("g:employer", rest) or board,
                            loc=[where] if where else [], url=url, posted="", text=text, detail=url))
        if not total and "<item" in feed:
            raise RuntimeError("SuccessFactors job feed has changed")
        return total, out


CLOSED = re.compile(r"no longer|has been filled|been filled or|is filled|not (currently )?available|unposted|has expired"
                    r"|closed to new|déjà pourvu|can't view this job", re.I)


def posted_day(page):
    for pattern, form in ((r'itemprop="datePosted" content="\w{3} (\w{3} \d\d) [\d:]+ \w+ (\d{4})', "%b %d %Y"),
                          (r"Posting (?:Start )?Date:\s*(?:<[^>]*>\s*)*(\d+/\d+/)(?:20)?(\d\d)\b", "%m/%d/ %y")):
        m = re.search(pattern, page)
        if m:
            try:
                return datetime.strptime(f"{m[1]} {m[2]}", form).date().isoformat()
            except ValueError:  # some sites write the day first
                pass
    return ""


def read(job):
    page = fetch(job["url"])
    start = page.find("schema.org/JobPosting")
    if start < 0:  # only open jobs have this; closed ones answer 200 with a sentence instead
        shown = page.rfind('class="jobDisplay"')
        body = re.sub(r"(?s)<(script|style)\b.*?</\1>|<[^>]+>", " ", page[shown:].split('id="footer', 1)[0])
        if shown >= 0 and CLOSED.search(unescape(body)):
            raise Gone("posting taken down")
        raise RuntimeError("no job on the page")
    body = page[start:].split('id="footer', 1)[0]
    body = re.sub(r"(?s)<(script|style)\b.*?</\1>", " ", body)
    locs = [place(unescape(x)) for x in re.findall(r'class="jobGeoLocation">([^<]+)', body) if x.strip()]
    return body[body.find(">") + 1:], [x for x in dict.fromkeys(locs) if x] or None, posted_day(body)
