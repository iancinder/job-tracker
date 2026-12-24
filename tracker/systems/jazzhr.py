"""JazzHR: <company>.applytojob.com/apply lists openings on one page.

Employers can leave an open posting off that page (Aramco does), so it is not complete."""
import html
import json
import re

from ..classify import is_intern
from ..net import Gone, fetch
from ..util import day

LINK = re.compile(r"""<a\s[^>]*href=["'][^"']*/apply/(\w{10})(?:/([^"'?#]*))?[^"']*["'][^>]*>(.*?)</a>""", re.S)
PLACE = re.compile(r"""(?:fa-map-marker["']>\s*</i>|resumator-job-location-column["']>)(.*?)</(?:li|td|div)>""", re.S)
TEAM = re.compile(r"""(?:fa-sitemap["']>\s*</i>|resumator-department-column["']>)(.*?)</(?:li|td)>""", re.S)
STUDENT_TEAM = re.compile(r"\b(interns?|internships?|co-?ops?)\b", re.I)  # not "International"
POSTING = re.compile(r"""<script type=["']application/ld\+json["']>(.*?)</script>""", re.S)
BODY = re.compile(r"""<div[^>]*id=["'](?:resumator-)?job-description["'][^>]*>(.*?)(?=<[^>]*(?:resumator-mobile-apply|job-application-form|resumator-application-form|resumator-submit-resume)|</main>|</body>)""", re.S)
COMPLETE = False


def plain(s):
    return " ".join(html.unescape(re.sub(r"<[^>]+>", " ", s)).split())


def parse(host, parts, query, url):
    m = re.fullmatch(r"([\w-]+)\.applytojob\.com", host)
    if not m or m[1] in ("www", "app"):
        return None
    jid = parts[1] if len(parts) > 1 and parts[0] == "apply" and re.fullmatch(r"\w{10}", parts[1]) else None
    return m[1], jid


def poll(board, name):
    page = fetch(f"https://{board}.applytojob.com/apply")
    if "This account is no longer active" in page:
        raise Gone("account closed")
    # Two templates: the standard list and an older table that companies restyle.
    start = max(page.find(mark) for mark in ("jobs-list'>", 'jobs-list">', 'id="resumator-job-listings"'))
    links = list(LINK.finditer(page, start)) if start >= 0 else []
    if not links and "no open positions" not in page:
        raise ValueError("job list not understood")
    seen, out = set(), []
    for m, after in zip(links, links[1:] + [None]):
        jid, slug, title = m[1], m[2], plain(m[3])
        if jid in seen or not title:
            continue
        seen.add(jid)
        row = page[m.end():after.start() if after else m.end() + 1500]
        place, team = PLACE.search(row), TEAM.search(row)
        if is_intern(title, "intern" if team and STUDENT_TEAM.search(plain(team[1])) else ""):
            url = f"https://{board}.applytojob.com/apply/{jid}" + (f"/{slug}" if slug else "")
            loc = plain(place[1]) if place else ""
            out.append(dict(id=f"jazzhr:{jid}", title=title, company=name or board, loc=[loc] if loc else [],
                            url=url, posted="", detail=url))
    return len(seen), out


def read(job):
    """A closed posting answers 410, which fetch() turns into Gone."""
    page = fetch(job["url"])
    for block in POSTING.findall(page):
        d = json.loads(block, strict=False)
        if d.get("@type") == "JobPosting":
            spot = (d.get("jobLocation") or {}).get("address") or {}
            loc = ", ".join(x for x in (spot.get(k) for k in ("addressLocality", "addressRegion", "addressCountry")) if x)
            text, posted = d.get("description") or "", day(d.get("datePosted"))
            break
    else:  # about a third of postings carry no structured data, and so no date
        body, place = BODY.search(page), PLACE.search(page)
        text, loc, posted = body[1] if body else "", plain(place[1]) if place else "", ""
    if not text:
        raise ValueError("no description on the page")
    return text, None if job.get("loc") or not loc else [loc], posted
