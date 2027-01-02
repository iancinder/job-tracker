# Internship tracker: working notes

This repo is public. Never commit a resume, contact details, application statuses or credentials.

## Goal
Show an ECE undergraduate (graduating spring 2028, U.S. citizen) every engineering internship
or co-op with a realistic chance of an interview, including ones curated boards miss. Filter only
clear mismatches and rank the rest; do not narrow it to one specialty.

## How it fits together
- `tracker/sources.py`: the five main job systems, plus the Simplify and Cornell lists.
- `tracker/systems/`: every further job system, one module each (Oracle, SuccessFactors, Eightfold and others).
  `__init__.py` says what a module must have, and lists the sites that are off limits.
- `tracker/classify.py`: filters, role areas, terms, locations. Tune what is hidden here.
- `tracker/fit.py`: the 0 to 100 `fit` points and the tiers cut from them. Tune the order here.
- `tracker/main.py`: polls, compares with the last run, writes `docs/data/*.json`.
- `tracker/net.py`: requests, retries and the shared Workday pace.
- `companies.txt`: extra companies. Others are found automatically from Simplify links.
- `docs/index.html`: the page. `docs/big-names.txt`: companies behind the "Big names" filter.
- `extension/`: Chrome extension that fills in applications, separate from the tracker. See its README; tests are `node extension/tests/*.test.js`, one at a time.
- `.github/workflows/update.yml`: scheduled update, which commits `docs/data`.

## Commands
- Tests: `python -m unittest -q` (standard library only, nothing to install)
- Quick refresh of the four original fast systems, about 90 seconds:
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
- Check a site's robots.txt and terms before adding it. Left out for those reasons or because they block us: Amazon,
  Apple, Meta, TikTok, Tesla, Garmin, BambooHR, Jobvite, UKG/UltiPro, Dayforce, ADP, Paycom, Paycor, ApplicantPro, most Radancy sites, and the hosts in
  `OFF_LIMITS`. Student lists still bring in some of their jobs.
- A job first saved from a student list keeps its `url:...` id after its site gets a collector, or its company copy
  turns up, because saved statuses hang on ids (`canonical` in `main.py`).
- iCIMS has been offline since Dec 17, 2026, by press reports. It is the biggest system still missing.
- LinkedIn bans scraping, so it is only a manual check: add the company's own careers link.
- Using `--systems` without all systems except Workday lets stale Simplify entries in until the next full run.
- GitHub delays or skips scheduled runs, so expect a few updates a day, not exactly twelve.
- Cornell list jobs link only to LinkedIn or Indeed, so closure can't be checked. The page hides those
  over 60 days old by default (`STALE_DAYS` in `docs/index.html`); the data keeps them.
- A Workday job that search misses but Simplify lists keeps its board (`b`), so it is still read and checked.
  Simplify's term and degree labels are only used while the description is unread.
- Statuses live in each browser's local storage and do not sync. The comment above `isObj` in `docs/index.html` lists
  every key. Never change what an existing key or backup field means; add optional ones. Older copies of the page
  rewrite `jt.status` entries, so extras (applied date, notes, follow-up) live in `jt.track`.
- "Mark these as seen" moves `jt.seen` forward and keeps jobs the filters hid in `jt.left`, so they stay new.
- The page folds postings alike in title, company, term, tier, role and flags into one row. Each keeps its own status.
- The page reuses unchanged rows between draws. Anything new a row shows must go into its signature in `group()`.
- `within()` and `kept()` in the page keep filtered lists between clicks. Whatever a list depends on must be in its sign,
  or counts go stale.
- Ids starting `own:` are jobs typed in by hand. They are in no data file, so their saved copy is the only one.
- Check page changes in Firefox and Safari's engine too. Safari ignores `float` on a legend, has no select `showPicker`
  in some versions, and phones keep `:hover` after a tap.

- Points in `fit.py` were fitted to 2,500 postings read and graded one by one, then checked on 1,800 others: about 63% of
  strong fits were graded "apply first" and 3 to 7% weak. Rechecked after the 17 newer systems were added; it held up on them.
  Points above 80 are squeezed (`rank` in `classify.py`) so the best jobs do not all tie at 100. Recheck after big edits.
- Descriptions are not saved, only what they were worth (`tx`). After changing a rule that reads descriptions, raise
  `RULES` in `classify.py`: saved jobs are then read again, over a few runs for Workday, and keep old results until then.
- `term` comes from the title, then a season with its year in the description, then start dates, then a plain "summer internship"
  (taken as the next summer after posting). Winter means a January start. A guessed year never hides a job.
- `closes` is the last day to apply, saved only when the posting commits to one. Past it the job is hidden, but its page is
  read again each run while it is still listed, in case the date moved.
- An open-ended title ("Intern") is hidden only when its description talks business and nothing technical.
- Links that only a student list has are opened now and then, and closed when the page says so. `UNCHECKED` in `sources.py`
  lists the sites left out.
- To fix a wrong company name, add its board to `companies.txt` with the right one. That wins over the student lists.
- Workday answers 422 at a company's old address after moving it to another server (`wd3` to `wd116`, say). Find the new
  address on the company's careers page and add it to `companies.txt`. Ids hold the tenant only, so statuses survive.
- Workday lists one opening several times. Rows merge only when title, place and description (`h`) all match.
- Simplify's "Winter 2026" on a job posted in autumn 2026 means January 2027.

## Open items
- Measure how many Workday boards GitHub's servers reach per run, then adjust `--workday-seconds`.
- Possible later: status syncing between devices, a daily email, iCIMS, USAJOBS (needs an API key).
