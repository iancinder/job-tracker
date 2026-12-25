"""Teamtailor: <company>.teamtailor.com, or <company>.na.teamtailor.com for sites kept in North America.
Each site publishes a feed, /jobs.rss, with every open job and its description. The two regions number their jobs
separately, so the second's job ids start with "na-"."""
import re
from email.utils import parsedate_to_datetime
from xml.etree import ElementTree

from ..classify import is_intern
from ..net import fetch

NOT_BOARDS = {"www", "app", "api", "docs", "support", "help", "partner", "status", "na"}
TT = "{https://teamtailor.com/locations}"
BAD = re.compile(r"[\x00-\x08\x0b\x0c\x0e-\x1f\ufffe\uffff]")  # not allowed in XML, yet pasted into some descriptions
SIZE, PAGES = 100, 20


def parse(host, parts, query, url):
    m = re.fullmatch(r"([\w-]+)((?:\.na)?)\.teamtailor\.com", host)
    if not m or m[1] in NOT_BOARDS:
        return None
    at = parts.index("jobs") if "jobs" in parts[:2] else len(parts)  # a language can come first
    number = re.match(r"\d+", parts[at + 1]) if len(parts) > at + 1 else None
    return m[1] + m[2], number and job_id(m[1] + m[2], number[0])


def job_id(board, number):
    return f"{'na-' if board.endswith('.na') else ''}{number}"


def place(spot):
    def field(k):
        return (spot.findtext(TT + k) or "").strip()
    # The feed has no states. An office is often named after its town, or after town and state: "Austin, TX".
    name, city, country = field("name"), field("city"), field("country")
    town = name if city and re.fullmatch(rf"{re.escape(city)},? [A-Z]{{2}}", name) else city
    return ", ".join(x for x in (town, country) if x) or name


def poll(board, name):
    seen, out = set(), []
    for n in range(PAGES):
        page = fetch(f"https://{board}.teamtailor.com/jobs.rss?per_page={SIZE}&offset={n * SIZE}")
        if "<rss" not in page[:300]:  # a site with a single job can send every address to that job's page
            raise ValueError("no feed")
        feed = ElementTree.fromstring(BAD.sub("", page).encode())
        items = feed.findall("channel/item")
        for j in items:
            url = j.findtext("link") or ""  # on the company's own address, if it has one
            number = re.search(r"/jobs/(\d+)", url)
            if not number:
                raise ValueError("feed not understood")
            if number[1] in seen:
                continue
            seen.add(number[1])
            title = " ".join((j.findtext("title") or "").split())
            if not is_intern(title):
                continue
            loc = [x for x in dict.fromkeys(map(place, j.iter(TT + "location"))) if x]
            if j.findtext("remoteStatus") == "fully":
                loc = [f"Remote, {x}" for x in loc] or ["Remote"]
            posted = j.findtext("pubDate")
            out.append(dict(id=f"teamtailor:{job_id(board, number[1])}", title=title, company=name or board, loc=loc, url=url,
                            posted=parsedate_to_datetime(posted).date().isoformat() if posted else "",
                            text=j.findtext("description") or ""))
        if len(items) < SIZE:
            return len(seen), out
    raise ValueError("job list cut short")
