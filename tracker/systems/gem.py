"""Gem job boards, jobs.gem.com/<board>. One request returns every job with its description."""
from ..classify import is_intern
from ..net import fetch_json
from ..util import day, split_locs


def parse(host, parts, query, url):
    if host == "jobs.gem.com" and parts:
        return parts[0], parts[1] if len(parts) > 1 else None


def poll(board, name):
    d = fetch_json(f"https://api.gem.com/job_board/v0/{board}/job_posts/")
    out = []
    for j in d:
        if not is_intern(j["title"], (j.get("employment_type") or "").replace("_", " ")):
            continue
        # Offices are more complete: the location names only the first of several.
        locs = [(o.get("location") or {}).get("name") for o in j.get("offices") or []]
        locs = [x for x in dict.fromkeys(locs) if x] or split_locs((j.get("location") or {}).get("name"))
        out.append(dict(id=f"gem:{j['id']}", title=j["title"].strip("\u200b "), company=name or board, loc=locs, url=j["absolute_url"],
                        posted=day(j.get("first_published_at") or j.get("created_at")), text=j.get("content") or ""))
    return len(d), out
