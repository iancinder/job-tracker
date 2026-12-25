"""ApplicantStack: <company>.applicantstack.com/x/openings lists every open job, 100 to a page.

A closed job's own page can stay up unchanged, so only the list says what is open. The list seldom has places;
job pages do. robots.txt allows both and asks for 5 seconds between requests."""
import json
import re
from html import unescape

from ..classify import is_intern
from ..net import GAPS, Gone, fetch
from ..util import day

NOT_BOARDS = {"www", "www2", "public", "app", "help", "support"}
# Two templates: the current table, and an older one that some employers still use.
HEAD = re.compile(r'<th class="sortable"[^>]*>(.*?)</th>|<td class="asheader"[^>]*>(.*?)</td>', re.S)
ROW = re.compile(r'<tr class="(?:(?:odd|even)row|asrow(?: asoddrow)?)">(.*?)</tr>', re.S)
CELL = re.compile(r"<td\b[^>]*>(.*?)</td>", re.S)
LINK = re.compile(r'<a href="[^"]*/x/detail/(\w+)[^"]*"[^>]*>')
SHOWN = re.compile(r"(?:Showing|Results) [\d,]+ - ([\d,]+) of ([\d,]+)")
POSTING = re.compile(r'<script type="application/ld\+json">(.*?)</script>', re.S)
PAGES = 20


def parse(host, parts, query, url):
    m = re.fullmatch(r"([\w-]+)\.applicantstack\.com", host)
    if not m or m[1] in NOT_BOARDS:
        return None
    jid = parts[2] if len(parts) > 2 and parts[0] == "x" and parts[1] in ("detail", "apply") else ""
    return m[1], jid if re.fullmatch(r"a2\w{10}", jid) else None


def get(board, path):
    host = f"{board}.applicantstack.com"
    GAPS.setdefault(host, 5)
    return fetch(f"https://{host}/x/{path}")


def plain(s):
    return " ".join(unescape(re.sub(r"<[^>]+>", " ", s)).split())


def poll(board, name):
    seen, out, shown, total = set(), [], 0, 0
    for n in range(1, PAGES + 1):
        page = get(board, "openings" + (f"?pge={n}" if n > 1 else ""))
        if n == 1 and "The job board you are looking for no longer exists" in page:
            raise Gone("job board closed")
        count = SHOWN.search(page)
        if not count:
            if n == 1 and "no current job openings" in page:
                break
            raise ValueError("job list not understood")
        heads = [plain("".join(h)).lower().rstrip(":") for h in HEAD.findall(page)]
        for row in ROW.findall(page):
            link, cells = LINK.search(row), dict(zip(heads, map(plain, CELL.findall(row))))
            if not link or link[1] in seen:
                continue
            seen.add(link[1])
            title = plain(row[link.end():row.find("</a>", link.end())])
            if is_intern(title, next((cells[h] for h in heads if "type" in h and h in cells), "")):
                url = f"https://{board}.applicantstack.com/x/detail/{link[1]}"
                place = next((cells[h] for h in heads if "location" in h and cells.get(h)), "")
                out.append(dict(id=f"applicantstack:{link[1]}", title=title, company=name or board,
                                loc=[place] if place else [], url=url, posted="", detail=url))
        shown, total = (int(x.replace(",", "")) for x in count.groups())
        if shown >= total:
            break
    if shown < total or len(seen) < total:
        raise ValueError("job list cut short")
    return len(seen), out


def read(job):
    """Closed jobs are found by their absence from the list. This raises Gone only for pages removed altogether (404)."""
    m = re.match(r"https://([\w-]+)\.applicantstack\.com/x/(detail/\w+)", job["url"])
    block = m and POSTING.search(get(m[1], m[2]))
    if not block:
        raise ValueError("no job details")
    d = json.loads(block[1], strict=False)
    if not d.get("description"):
        raise ValueError("no description")
    spots = d.get("jobLocation") or []
    locs = []
    for spot in spots if isinstance(spots, list) else [spots]:
        a = spot.get("address") or {}
        # Some employers leave the town out; "TN, United States" is still worth having.
        locs.append(", ".join(x for x in (a.get(k) for k in ("addressLocality", "addressRegion", "addressCountry")) if x))
    # Places from the list are tidier, so the page's are used only where the list has none.
    return d["description"], None if job.get("loc") else [x for x in dict.fromkeys(locs) if x] or None, day(d.get("datePosted"))
