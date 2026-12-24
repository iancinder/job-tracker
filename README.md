# Internship tracker

Collects engineering internships from company job systems (Greenhouse, Lever, Ashby,
Workday, SmartRecruiters) and student lists, filters out clear mismatches, and ranks
the rest on a web page.

- **Page:** `docs/index.html`, served by GitHub Pages. Statuses stay in your browser.
- **Follow another company:** add its careers link to `companies.txt`.
- **Change which companies count as big names:** edit `docs/big-names.txt`.
- **Change filters or tiers:** edit `tracker/classify.py`.
- **Fill in applications:** the Chrome extension in `extension/`, described in its own README.
- **Run it by hand:** Actions tab, "update-jobs", Run workflow. Locally: `python -m tracker.main`.

Workday limits how many requests it accepts, so its boards rotate across runs. Boards
with current internships are checked most often.
