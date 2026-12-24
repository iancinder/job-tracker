"""Collect -> filter -> compare with last run -> write docs/data/*.json.

    python -m tracker.main                 normal run
    python -m tracker.main --limit 50      quick partial run, writes nothing
"""
import argparse
import hashlib
import json
import re
import sys
import time
from collections import Counter, defaultdict
from concurrent.futures import ThreadPoolExecutor
from datetime import date, datetime, timedelta, timezone
from pathlib import Path

from . import sources as S
from .classify import RULES, classify, rank, strip_html, title_screen
from .net import Gone, Skipped, workday_pace
from .systems import complete

ROOT = Path(__file__).resolve().parent.parent
DATA = ROOT / "docs" / "data"
COMPANIES = ROOT / "companies.txt"
WORKERS = 64
KEEP_CLOSED_DAYS = 45


def load(name, default):
    p = DATA / name
    return json.loads(p.read_text("utf-8")) if p.exists() else default


def dump(name, rows):
    """One record per line, so each update is a small git diff."""
    body = ",\n".join(json.dumps(r, ensure_ascii=False, separators=(",", ":")) for r in rows)
    (DATA / name).write_text(f"[\n{body}\n]\n", "utf-8", newline="\n")


def norm(s):
    s = re.sub(r"\(.*?\)|\[.*?\]|\b(20\d\d|spring|summer|fall|winter|internships?|interns?|co-?ops?|inc|llc|corp(oration)?|technologies|the)\b", " ", s.lower())
    return re.sub(r"[^a-z0-9]+", "", s)


def same_firm(a, b):
    """'Ambiq' and 'Ambiq Micro, Inc.'"""
    return a == b or (min(len(a), len(b)) >= 4 and (a.startswith(b) or b.startswith(a)))


FACTS = ("term", "area", "tier", "fit", "tx", "grad", "flags", "why", "v")
FROM_TEXT = ("Graduation date doesn't fit", "Graduate students only", "Not open to all students")


def rescreen(j, prev, today):
    """Keep what the description told us, but re-apply title rules every run
    so edits to classify.py and fit.py also reach jobs that were already collected."""
    kept = {k: prev[k] for k in FACTS if k in prev}
    fresh = classify({k: j.get(k) for k in ("title", "company", "loc", "posted", "list_terms")}, "", today)
    if fresh["area"] != "General engineering" or "area" not in kept:
        kept["area"] = fresh["area"]
    from_text = kept.get("why") if kept.get("why") in FROM_TEXT else None
    kept["why"] = fresh.get("why") or from_text
    for k in FACTS:
        j.pop(k, None)
    j.update({k: v for k, v in kept.items() if v is not None})
    j.setdefault("term", fresh["term"])
    rank(j)


def place_words(j):
    return frozenset(re.findall(r"[a-z]{4,}", re.sub(r"united states( of america)?", "", " ".join(j["loc"]).lower())))


def drop_repeats(jobs):
    """One row per opening. A student list's copy goes when the company's own page has the job, or has closed it. Of openings that a
    company lists more than once with the same title, place and description, the first found stays."""
    own, seen, out = defaultdict(list), {}, []
    for j in jobs:
        if not j.get("src"):
            own[j["title"].lower().strip()].append(j)
    for j in sorted(jobs, key=lambda j: (j["seen"], j["id"])):
        if j.get("closed"):
            out.append(j)
            continue
        if j.get("src") and any(same_firm(norm(j["company"]), norm(x["company"])) and (not x.get("closed") or place_words(x) & place_words(j))
                                for x in own[j["title"].lower().strip()]):
            continue
        # Without a description there is no telling two openings apart, so those stay.
        key = j.get("h") and (j["b"], j["title"].lower().strip(), j["h"], place_words(j))
        if key and key in seen:
            continue
        seen[key] = 1
        out.append(j)
    return out


def digest(j, text, today):
    """Classify from the full posting, and note which rules read it and a short hash to spot repeats."""
    classify(j, text, today)
    if text or not j.get("detail"):  # a job hidden by its title is read only if a later rule lets it in
        j["v"] = RULES
    if text and j.get("b"):
        j["h"] = hashlib.sha1(re.sub(r"\W+", "", strip_html(text)).lower().encode()).hexdigest()[:8]


def read_description(j):
    """Description text; also corrects the location and date, which lists often cut short."""
    text, locs, posted = S.read_detail(j)
    j["loc"] = locs or j["loc"]
    j["posted"] = posted or j["posted"]
    return text


def canonical(old):
    """Jobs first saved from a student list keep that id for good, since saved statuses hang on it, even
    after their site gets a collector. During a run they go by the collector's id.
    Returns the jobs by that id, and {collector's id: saved id}."""
    jobs, saved = dict(old), {}
    for i in old:
        if i.startswith("url:"):
            link = S.parse_link("https://" + i[4:]) or S.parse_link("https://www." + i[4:])
            jid = link and link[2] and f"{link[0]}:{link[2]}"
            if jid and jid not in jobs:
                jobs[jid] = {**jobs.pop(i), "id": jid}
                saved[jid] = i
    return jobs, saved


def find_boards(listings):
    """Company boards from companies.txt plus every one ever seen on Simplify."""
    boards, bad = {}, []
    if COMPANIES.exists():
        for line in COMPANIES.read_text("utf-8").splitlines():
            line = line.split("#")[0].strip()
            if not line:
                continue
            name, _, url = line.rpartition("|")
            link = S.parse_link(url)
            if link and link[1]:
                boards[(link[0], link[1].lower())] = (link[0], link[1], name.strip())
            else:
                bad.append(line)
    votes = {}
    for x in listings:
        link = S.parse_link(x["url"])
        if link and link[1] and link[0] in S.BOARDS:
            key = (link[0], link[1].lower())
            votes.setdefault(key, (link[1], Counter()))[1][x["company_name"]] += 1
    for key, (board, names) in votes.items():
        boards.setdefault(key, (key[0], board, names.most_common(1)[0][0]))
    return boards, bad


def collect(boards, known, active):
    """Poll every board. Workday boards go in order of how overdue they are, with
    boards that have current internships counted as four times as urgent."""
    def urgency(item):
        (system, _), (_, real, _) = item
        h = known.get(f"{system}:{real}", {})
        hours = (time.time() - h.get("at", 0)) / 3600 if h.get("at") else 1e6
        return -hours * (4 if h.get("hits") or item[0] in active else 1)

    def one(item):
        key, (system, board, name) = item
        try:
            if system == "workday":
                polls = known.get(f"{system}:{board}", {}).get("polls", 0)
                count, jobs = S.workday(board, name, "co-op" if polls % 3 == 1 else "intern")
            else:
                count, jobs = S.BOARDS[system](board, name)
            return key, count, jobs, None
        except Skipped:
            return key, 0, [], "skipped"
        except Gone as e:
            return key, 0, [], f"gone: {e}"
        except Exception as e:
            return key, 0, [], f"{type(e).__name__}: {e}"[:120]
    slow = sorted((b for b in boards.items() if b[0][0] == "workday"), key=urgency)
    fast = [b for b in boards.items() if b[0][0] != "workday"]
    with ThreadPoolExecutor(WORKERS) as pool, ThreadPoolExecutor(8) as paced:
        a, b = paced.map(one, slow), pool.map(one, fast)
        return list(b) + list(a)


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--limit", type=int, help="only poll the first N boards; writes nothing")
    ap.add_argument("--systems", help="only poll these, e.g. greenhouse,lever; others keep old data")
    ap.add_argument("--workday-seconds", type=int, default=600, help="time budget for Workday boards")
    ap.add_argument("--detail-seconds", type=int, help="time budget for Workday descriptions, after the boards (default: up to 180)")
    args = ap.parse_args()
    t0, today = time.time(), date.today()
    now = datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%MZ")
    DATA.mkdir(parents=True, exist_ok=True)
    old = {j["id"]: j for name in ("jobs.json", "filtered.json") for j in load(name, [])}
    old, saved_ids = canonical(old)
    health = load("health.json", {"boards": {}})
    first_run, warnings = not old, []

    try:
        listings = S.simplify()
        lists_ok = True
    except Exception as e:
        listings, lists_ok = [], False
        warnings.append(f"Simplify list failed ({e})")
    boards, bad = find_boards(listings)
    # If Simplify is down, keep polling the boards we already know.
    for k, h in health["boards"].items():
        system, _, board = k.partition(":")
        if not lists_ok:
            boards.setdefault((system, board.lower()), (system, board, h.get("name", "")))
    warnings += [f"Unrecognized line in companies.txt: {b[:80]}" for b in bad]
    if args.limit:
        boards = dict(list(boards.items())[:args.limit])
    if args.systems:
        boards = {k: v for k, v in boards.items() if k[0] in args.systems.split(",")}
    active = set()
    for x in listings:
        link = S.parse_link(x["url"]) if x["active"] else None
        if link and link[1]:
            active.add((link[0], link[1].lower()))
    workday_pace.deadline = time.monotonic() + args.workday_seconds
    print(f"polling {len(boards)} boards")

    found, okay, debut = {}, set(), set()
    status = {k: v for k, v in health["boards"].items() if (k.split(":")[0], k.split(":", 1)[1].lower()) not in boards}
    for (system, board), count, jobs, err in collect(boards, health["boards"], active):
        real, name = boards[(system, board)][1:]
        k = f"{system}:{real}"
        prev = health["boards"].get(k, {})
        if not err and count == 0 and prev.get("n", 0) >= 10:
            err = "returned nothing"
        if err == "skipped":
            if prev:
                status[k] = prev
            continue
        if err:
            status[k] = dict(name=name, n=prev.get("n", 0), fails=prev.get("fails", 0) + 1, err=err, at=prev.get("at", 0))
        else:
            okay.add((system, board))
            status[k] = dict(name=name, n=count, fails=0, at=int(time.time()), hits=len(jobs), polls=prev.get("polls", 0) + 1)
            if not prev.get("at"):
                debut.add(k)
        for j in jobs:
            j["b"] = k
            found.setdefault(j["id"], j)
    broken = [h["name"] or k for k, h in status.items() if h["fails"] >= 3 and h["n"] > 0]
    if broken:
        warnings.append(f"{len(broken)} company boards stopped responding: {', '.join(broken[:8])}")
    print(f"  workday: {workday_pace.sent} requests, {workday_pace.refused} refused")
    # Descriptions get their own time, since polling the boards can use up all of theirs.
    detail_seconds = min(180, args.workday_seconds) if args.detail_seconds is None else args.detail_seconds
    workday_pace.deadline = time.monotonic() + detail_seconds
    print(f"  {len(okay)} ok, {len(boards) - len(okay)} failed or waiting, {len(found)} intern postings, {time.time() - t0:.0f}s")

    # Student lists fill in companies we cannot poll directly.
    have = defaultdict(list)
    for j in found.values():
        have[norm(j["title"])].append(norm(j["company"]))
    extra = S.simplify_jobs(listings)
    try:
        cornell = S.cornell_jobs()
        if not cornell:
            warnings.append("Cornell list returned no rows")
        extra += cornell
    except Exception as e:
        cornell = []
        warnings.append(f"Cornell list failed ({e})")
    src_ok = {"Simplify": lists_ok, "Cornell ECE": bool(cornell)}
    for j in extra:
        link = S.parse_link(j["url"])
        jid = f"{link[0]}:{link[2]}" if link and link[2] else "url:" + re.sub(r"^https?://(www\.)?", "", j["url"]).rstrip("/")
        if jid in found or (link and link[1] and (link[0], link[1].lower()) in okay and link[0] != "workday" and complete(link[0])):
            continue  # already have it, or the company's own board no longer lists it
        firm, role = norm(j["company"]), norm(j["title"])
        if any(same_firm(firm, x) for x in have[role]):
            continue
        have[role].append(firm)
        found[jid] = {**j, "id": jid}

    # Read descriptions once per posting, only for those that pass the title check.
    def enrich(j):
        prev = old.get(j["id"])
        known = prev and prev["title"] == j["title"] and not prev.get("nodesc") and not prev.get("closed") and (prev.get("b") or not j.get("b"))
        if known and prev.get("v") == RULES:
            return j, None
        text = j.get("text") or ""
        if j.get("detail") and not title_screen(j["title"], j["loc"], j["company"]):
            try:
                text = read_description(j)
            except Exception:
                if known:  # keep what an earlier run read, and try again next time
                    return j, None
                j["nodesc"] = 1
        return j, text
    with ThreadPoolExecutor(WORKERS) as pool:
        # Time can run out, so jobs never read before go first.
        ready = list(pool.map(enrich, sorted(found.values(), key=lambda j: j["id"] in old and not old[j["id"]].get("nodesc"))))

    out = {}
    fortnight = (today - timedelta(days=14)).isoformat()
    week_ago = (today - timedelta(days=8)).isoformat()
    for j, text in ready:
        prev = old.get(j["id"])
        if text is None:
            j["loc"] = prev["loc"]
            j["posted"] = prev.get("posted") or j["posted"]
            if prev.get("h"):
                j["h"] = prev["h"]
            rescreen(j, prev, today)
        else:
            digest(j, text, today)
        if j.pop("grad_only", False) and "why" not in j:
            j["why"] = "Graduate students only"
        # On the very first run, use the posted date so old jobs don't all look new.
        # A company polled for the first time brings its backlog too, so only its recent jobs count.
        backlog = first_run or (j.get("b") in debut and j["posted"] and j["posted"] < fortnight)
        j["seen"] = prev["seen"] if prev else (j["posted"] or week_ago) + "T00:00Z" if backlog else now
        for k in ("text", "detail", "list_terms", "grad_only"):
            j.pop(k, None)
        out[j["id"]] = j

    # Jobs that vanished: closed only if their source answered properly this run.
    def gone(j):
        system, _, board = (j.get("b") or "").partition(":")
        if j.get("b"):
            if (system, board.lower()) not in okay:
                return False
            if system == "workday":  # search results can be cut short, so ask directly
                try:
                    j["detail"] = S.workday_detail(j)
                    if j.get("nodesc") or j.get("v") != RULES and not j.get("why"):  # not read yet, or not by the current rules
                        j["text"] = read_description(j)
                    else:
                        S.fetch_json(j["detail"])
                    return False
                except Gone:
                    return True
                except Exception:
                    return False
            if not complete(system):
                try:
                    S.read_detail(j)
                    return False
                except Gone:
                    return True
                except Exception:
                    return False
            return True
        return src_ok.get(j.get("src"), False)
    # Time can run out, so unread jobs go first and already filtered ones last.
    missing = sorted((j for i, j in old.items() if i not in out), key=lambda j: (not j.get("nodesc"), bool(j.get("why")), j.get("v") == RULES))
    with ThreadPoolExecutor(WORKERS) as pool:
        verdicts = list(pool.map(lambda j: bool(j.get("closed")) or gone(j), missing))
    cutoff = (today - timedelta(days=KEEP_CLOSED_DAYS)).isoformat()
    for j, is_gone in zip(missing, verdicts):
        j.pop("detail", None)
        text = j.pop("text", None)
        if is_gone:
            j.setdefault("closed", today.isoformat())
            if j["closed"] < cutoff or j.get("why"):
                continue
        elif text is not None:
            for k in ("nodesc", *FACTS):
                j.pop(k, None)
            digest(j, text, today)
        elif not j.get("closed"):
            rescreen(j, dict(j), today)
        out[j["id"]] = j

    for j in out.values():
        j["id"] = saved_ids.get(j["id"], j["id"])
    rows = sorted(out.values(), key=lambda j: j["id"])
    drop = [j for j in rows if j.get("why")]
    keep = sorted(drop_repeats([j for j in rows if not j.get("why")]), key=lambda j: j["id"])
    print(f"repeats dropped {len(rows) - len(keep) - len(drop)}")
    live = [j for j in keep if not j.get("closed")]
    print(f"open {len(live)}  new {sum(j['seen'] == now for j in live)}  filtered {len(drop)}  unread {sum(bool(j.get('nodesc')) for j in live)}  {time.time() - t0:.0f}s")
    print("tiers", dict(Counter(j["tier"] for j in live)))
    print("areas", dict(Counter(j["area"] for j in live).most_common()))
    print("filtered", dict(Counter(re.sub(r" \(.*", "", j["why"]) for j in drop).most_common()))
    print("warnings", warnings)
    if args.limit:
        return 0
    quick = [k for k in boards if k[0] != "workday"]
    if quick and sum(k in okay for k in quick) < len(quick) * 0.5:
        print("Most boards failed; keeping the previous data.", file=sys.stderr)
        return 1
    dump("jobs.json", keep)
    dump("filtered.json", drop)
    (DATA / "health.json").write_text(json.dumps(
        dict(updated=now, ok=sum(1 for h in status.values() if h.get("at", 0) > time.time() - 2 * 86400), warnings=warnings, boards=dict(sorted(status.items()))),
        ensure_ascii=False, indent=0) + "\n", "utf-8", newline="\n")
    return 0


if __name__ == "__main__":
    sys.exit(main())
