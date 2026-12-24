"""Taleo Business Edition: <pod>.tbe.taleo.net/<pod>NN/ats/careers/v2/viewRequisition?org=X&cws=N&rid=N.
Each career site has one public feed that holds every open job with its description."""
import re
from email.utils import parsedate_to_datetime
from html import unescape

from ..classify import is_intern
from ..net import fetch


def parse(host, parts, query, url):
    org, cws, rid = (query.get(k, [""])[0] for k in ("org", "cws", "rid"))
    if not host.endswith(".tbe.taleo.net") or not parts or not re.fullmatch(r"[a-z]{3}\d\d", parts[0]) or not org or not cws.isdigit():
        return None
    return f"{parts[0]}/{org.upper()}/{cws}", f"{org.upper()}/{rid}" if rid.isdigit() else None


def poll(board, name):
    pod, org, cws = board.split("/")
    base = f"https://{pod[:3]}.tbe.taleo.net/{pod}/ats"
    feed = fetch(f"{base}/servlet/Rss?org={org}&cws={cws}")
    if "<rss" not in feed[:1000]:
        raise RuntimeError("no job feed")  # moved or closed sites answer with an ordinary page
    items = re.findall(r"<item>(.*?)</item>", feed, re.S)
    if len(items) != feed.count("<item>"):
        raise RuntimeError("feed cut short")
    out = []
    for item in items:
        def field(tag):
            m = re.search(rf"<{tag}>(.*?)</{tag}>", item, re.S)
            return unescape(m[1]).strip() if m else ""
        title, rid = field("title"), re.search(r"rid=(\d+)", field("link"))
        if not rid or not is_intern(title):
            continue
        rid = rid[1]
        try:
            posted = parsedate_to_datetime(field("pubDate")).date().isoformat()
        except (TypeError, ValueError):
            posted = ""
        # The place name can be a street, so the state and country are added when they say more.
        loc = [field("taleo:location")]
        state = field("taleo:locationState")
        if not re.search(r",\s*[A-Z]{2}\b", loc[0]):
            loc.append(field("taleo:locationCity"))
            loc.append(re.sub(r"^[A-Z]{2}-", "", state))
        loc.append(field("taleo:locationCountry"))
        out.append(dict(id=f"taleo_be:{org}/{rid}", title=title, company=name or org, loc=[", ".join(dict.fromkeys(x for x in loc if x))] if any(loc) else [],
                        url=f"{base}/careers/v2/viewRequisition?org={org}&cws={cws}&rid={rid}",
                        posted=posted,
                        text=field("taleo:html-description") or field("description")))
    return len(items), out
