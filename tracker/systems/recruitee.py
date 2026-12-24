"""Recruitee: <company>.recruitee.com/o/<slug>. One feed holds every open job with its description."""
from ..classify import is_intern
from ..net import fetch_json
from ..util import day


def parse(host, parts, query, url):
    if not host.endswith(".recruitee.com") or host.startswith(("www.", "app.", "api.", "docs.", "support.")):
        return None
    board = host[:-len(".recruitee.com")]
    slug = parts[parts.index("o") + 1:][:1] if "o" in parts else []
    return board, f"{board}/{slug[0]}" if slug else None  # slugs repeat between companies


def poll(board, name):
    jobs, out = fetch_json(f"https://{board}.recruitee.com/api/offers/")["offers"], []
    for j in jobs:
        if not is_intern(j["title"], j.get("employment_type_code")):
            continue
        loc = [", ".join(p.strip() for p in (x.get("city"), x.get("state"), x.get("country")) if p) for x in j.get("locations") or []]
        out.append(dict(id=f"recruitee:{board}/{j['slug']}", title=j["title"].strip(), company=name or j.get("company_name") or board,
                        loc=[x for x in dict.fromkeys(loc) if x] or [x for x in [j.get("location")] if x],
                        url=f"https://{board}.recruitee.com/o/{j['slug']}", posted=day(j.get("published_at")),
                        text="\n".join(j.get(k) or "" for k in ("description", "requirements"))))
    return len(jobs), out
