# Internship tracker: working notes

This repo is public. Never commit a resume, contact details, application statuses or credentials.

## Goal
Show an ECE undergraduate (graduating spring 2028, U.S. citizen) every engineering internship
or co-op with a realistic chance of an interview, including ones curated boards miss. Filter only
clear mismatches and rank the rest; do not narrow it to one specialty.

## How it fits together
- `tracker/sources.py`: one collector per job system, plus the Simplify and Cornell lists.
- `tracker/classify.py`: filters, role areas, tiers, terms, locations. Tune results here.
- `tracker/main.py`: polls, compares with the last run, writes `docs/data/*.json`.
- `tracker/net.py`: requests, retries and the shared Workday pace.
- `companies.txt`: extra companies. Others are found automatically from Simplify links.
- `docs/index.html`: the page. `docs/big-names.txt`: companies behind the "Big names" filter.
- `.github/workflows/update.yml`: scheduled update, which commits `docs/data`.

## Commands
- Tests: `python -m unittest -q` (standard library only, nothing to install)
- Quick refresh without Workday, about 90 seconds:
  `python -m tracker.main --systems greenhouse,lever,ashby,smartrecruiters --workday-seconds 1`
- View locally: `python -m http.server 8765 --directory docs`
- Run on GitHub: `gh workflow run update-jobs`
- Run `git pull` before working: the scheduled job commits new data several times a day.

## Things learned the hard way
- Workday limits requests across all its customers' sites together and answers 429. Never raise
  concurrency there; `Pace` spaces requests and backs off. Boards not reached wait for a later run.
- On Windows, Python can pick expired root certificates from the system store. `net.py` uses Git's
  CA bundle instead. Do not turn verification off.
- Polling uses nearly all of `--workday-seconds`, and Workday allows about 100 requests a minute.
  Descriptions and closed-job checks therefore have their own `--detail-seconds`. If "unread" in the
  run log keeps growing, raise it, but keep both budgets together well under the workflow's timeout.
- Workday answers 403 with errorCode S22, not 404, for postings that were taken down. A job is marked
  closed on that answer only when its company's search no longer lists it, and reopens if it returns.
- LinkedIn bans scraping, so it is only a manual check: add the company's own careers link.
- Using `--systems` without the four fast systems lets stale Simplify entries in until the next full run.
- GitHub delays or skips scheduled runs, so expect a few updates a day, not exactly twelve.
- Cornell list jobs link only to LinkedIn or Indeed, so closure can't be checked. The page hides those
  over 60 days old by default (`STALE_DAYS` in `docs/index.html`); the data keeps them.
- Statuses live in each browser's local storage and do not sync.

## Open items
- Measure how many Workday boards GitHub's servers reach per run, then adjust `--workday-seconds`.
- Compare against 20 to 30 jobs found on LinkedIn and add the companies that were missed.
- Possible later: status syncing between devices, a daily email, more job systems (iCIMS, Oracle).
