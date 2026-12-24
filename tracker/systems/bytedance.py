"""ByteDance careers (joinbytedance.com, formerly jobs.bytedance.com/en), through its public search.
TikTok's own site, lifeattiktok.com, is left out: its terms forbid automated collection."""
import json
import time
import urllib.error
import urllib.request

from ..classify import is_intern
from ..net import HEADERS, TLS

SEARCH = "https://jobs.bytedance.com/api/v1/public/supplier/search/job/posts"
INTERN = "202"  # the site's "Intern" job type
LIMIT = 1000


def parse(host, parts, query, url):
    if host in ("joinbytedance.com", "www.joinbytedance.com"):
        jid = parts[1] if len(parts) > 1 and parts[0] == "search" else ""
    elif host == "jobs.bytedance.com" and parts[:1] == ["en"]:  # other paths are the site for jobs in China
        jid = parts[2] if len(parts) > 2 and parts[1] == "position" else ""
    else:
        return None
    return "main", jid if jid.isdigit() else None


def search(body):
    """Like net.fetch_json, plus the header that names which of ByteDance's sites to search."""
    headers = {**HEADERS, "Accept-Encoding": "identity", "Content-Type": "application/json", "website-path": "en"}
    for attempt in range(2):
        try:
            req = urllib.request.Request(SEARCH, data=json.dumps(body).encode(), headers=headers)
            with urllib.request.urlopen(req, timeout=40, context=TLS) as r:
                return json.load(r)
        except urllib.error.HTTPError as e:
            if e.code < 500 or attempt:
                raise RuntimeError(f"HTTP {e.code}") from None
        except OSError as e:
            if attempt:
                raise RuntimeError(str(getattr(e, "reason", "") or type(e).__name__)[:90]) from None
        time.sleep(2)


def place(city):
    """'San Jose, California, United States of America', from nested city, state and country."""
    names = []
    while city:
        names.append(city["en_name"].strip())
        city = city.get("parent")
    return ", ".join(names)


def poll(board, name):
    d = search({"keyword": "", "limit": LIMIT, "offset": 0, "recruitment_id_list": [INTERN],
                "job_category_id_list": [], "location_code_list": [], "subject_id_list": []})
    if d.get("code") != 0:
        raise ValueError(f"search answered {d.get('code')} {d.get('message') or ''}".strip())
    posts, count = d["data"]["job_post_list"] or [], d["data"]["count"]
    if len(posts) < min(count, LIMIT) or count > LIMIT:
        raise ValueError(f"only {len(posts)} of {count} jobs returned")
    out = []
    for j in posts:
        loc = place(j.get("city_info"))
        if is_intern(j["title"], (j.get("recruit_type") or {}).get("en_name")) and (not loc or "United States" in loc):
            out.append(dict(id=f"bytedance:{j['id']}", title=j["title"], company=name or "ByteDance", loc=[loc] if loc else [],
                            url=f"https://joinbytedance.com/search/{j['id']}", posted="",
                            text=f"{j.get('description') or ''}\n{j.get('requirement') or ''}"))
    return count, out
