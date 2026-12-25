"""Taleo Enterprise: <company>.taleo.net/careersection/<section>/jobdetail.ftl?job=<number>.
The career site's own search answers JSON. It needs the site's portal number, which is on
the search page, and a time zone header. Business Edition is a separate product: taleo_be."""
import json
import re
from datetime import date, datetime, timedelta
from html import unescape
from urllib.parse import unquote

from ..classify import is_intern
from ..net import Gone, fetch, fetch_json

COMPLETE = False  # the search is by keyword
PAGES = 8
DEFAULT_PORTAL = "101430233"  # sites that kept the original section, or hide the number behind their own design
US = re.compile(r"\b(?:US|USA|United States|UNITED STATES)-[^,;]{2,60}")
LISTS = re.compile(r"'((?:[^'\\]|\\.)*)'")


def parse(host, parts, query, url):
    m = re.fullmatch(r"([\w-]+)\.taleo\.net", host)
    if not m or len(parts) < 2 or parts[0] != "careersection" or parts[1] == "rest":
        return None
    jid = query.get("job", [""])[0].strip()
    return f"{m[1]}/{parts[1].lower()}", f"{m[1]}/{jid}" if jid else None


def place(s):
    """'US-Louisiana-Slidell' -> 'Slidell, Louisiana, US'; 'OH-Fairfield' -> 'Fairfield, OH'."""
    s = s.strip()
    if not s or s.lower() in ("multiple locations", "various locations"):
        return ""
    cut = 2 if re.match(r"([A-Z]{2,3}|United States|UNITED STATES)-[^-]+-", s) else 1
    bits = [x.strip() for x in s.split("-", cut)][::-1]
    if len(bits) == 3 and bits[-1] == "CA":  # the country, since a state would come second
        bits[-1] = "Canada"
    return ", ".join(bits)


def posted(cells):
    """The first date that isn't in the future: some sites list the last day to apply instead."""
    for cell in cells:
        for form in ("%m/%d/%Y", "%b %d, %Y", "%d-%b-%y"):
            try:
                found = datetime.strptime(cell.strip(), form).date()
            except ValueError:
                continue
            if found <= date.today() + timedelta(days=1):
                return found.isoformat()
    return ""


def poll(board, name):
    firm, section = board.split("/")
    base = f"https://{firm}.taleo.net/careersection"
    m = re.search(r"portalNo:\s*'(\d+)", fetch(f"{base}/{section}/jobsearch.ftl?lang=en"))
    api = f"{base}/rest/jobboard/searchjobs?lang=en&portal={m[1] if m else DEFAULT_PORTAL}"
    seen, found = set(), {}
    for word in ("intern", "internship", "co-op"):  # whole words only, so "international" stays out
        for page in range(1, PAGES + 1):
            d = fetch_json(api, {"sortingSelection": {"sortBySelectionParam": "3", "ascendingSortingOrder": "false"},
                                 "fieldData": {"fields": {"KEYWORD": word}, "valid": True}, "pageNo": page}, headers={"tz": "GMT-06:00"})
            if d.get("careerSectionUnAvailable") or d.get("requisitionList") is None:
                raise RuntimeError("no public job search")
            for j in d["requisitionList"]:
                cells, number = j["column"], j["contestNo"]
                if not cells:
                    raise RuntimeError("search results carry no titles")
                seen.add(number)
                title = cells[j["linkedColumn"]].strip()
                if not is_intern(title):
                    continue
                locs = [place(x) for i in j.get("locationsColumns") or [] for x in json.loads(cells[i] or "[]")]
                jid = f"taleo:{firm}/{number}"
                url = f"{base}/{section}/jobdetail.ftl?job={number}"
                found[jid] = dict(id=jid, title=title, company=name or firm, loc=[x for x in locs if x], url=url, posted=posted(cells), detail=url)
            if page * d["pagingData"]["pageSize"] >= d["pagingData"]["totalCount"]:
                break
    return len(seen), list(found.values())


def read(job):
    """The page keeps its text as one encoded list. Closed jobs get a page that has only
    the 'unavailable requisition' form."""
    page = fetch(job["url"])
    m = re.search(r"fillList\('requisitionDescriptionInterface', 'descRequisition', \[(.*?)\]\);", page, re.S)
    if not m:
        box = re.search(r'id="description_box"[^>]*>(.*?)(?:<script|<[^>]*\bfooter\b|$)', page, re.S)
        if box:  # some employers put their own design over it
            locs = [unescape(x) for x in re.findall(r'/location-only\?[^>]*>\s*([^<]*[^<\s])\s*<', page)]
            return box[1], None if job["loc"] else list(dict.fromkeys(locs)) or None, ""
        if 'action="unavailablerequisition.ftl"' in page:
            raise Gone("no longer available")
        raise RuntimeError("no job data on the page")
    cells = [re.sub(r"\\(?=\W)", "", unquote(x)).removeprefix("!*!").strip() for x in LISTS.findall(m[1])]
    cells = [x for x in dict.fromkeys(cells) if (" " in x or "-" in x) and not x.startswith("Submission for")]  # each value is there twice
    locs = [place(y) for x in cells if US.match(x) and "<" not in x for y in US.findall(x)]
    return "\n".join(cells), None if job["loc"] else locs or None, ""
