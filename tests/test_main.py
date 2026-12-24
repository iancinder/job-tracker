import json
import tempfile
import unittest
from contextlib import redirect_stdout
from io import BytesIO, StringIO
from pathlib import Path
from unittest.mock import patch
from urllib.error import HTTPError

from tracker import main as M
from tracker.classify import RULES
from tracker.net import Gone, fetch, workday_pace

BOARD = "workday:acme/wd1/Jobs"
SITE = "https://acme.wd1.myworkdayjobs.com"


def job(n, **more):
    return dict(id=f"workday:acme/JR{n}", title="Firmware Intern", company="Acme", loc=["Austin, TX"], url=f"{SITE}/Jobs/job/Austin/X_JR{n}",
                posted="2026-12-01", b=BOARD, term=[], area="Embedded / firmware", tier="strong", seen="2026-12-01T00:00Z", v=RULES) | more


class Descriptions(unittest.TestCase):
    def update(self, saved, listed, pages, *args):
        """Run a whole update against fake Workday pages; returns {id: job}."""
        def fetch_json(url, body=None, **kw):
            n = url.rsplit("JR", 1)[-1]
            self.asked.append(n)
            if n not in pages:
                raise Gone("HTTP 404")
            return {"jobPostingInfo": {"location": "Austin, TX", "jobDescription": pages[n]}}
        self.asked = []
        listing = dict(url=f"{SITE}/Jobs/job/Austin/X_JR0", company_name="Acme", active=False)
        with tempfile.TemporaryDirectory() as d, patch.object(M, "DATA", Path(d)), patch.object(M, "COMPANIES", Path(d) / "none"), \
                patch.object(M.S, "simplify", lambda: [listing]), patch.object(M.S, "cornell_jobs", lambda: []), \
                patch.object(M.S, "workday", lambda *a: (len(listed), [dict(j) for j in listed])), \
                patch.object(M.S, "fetch_json", fetch_json), patch.object(workday_pace, "deadline", 0), \
                patch("sys.argv", ["main", *args]), redirect_stdout(StringIO()):
            M.dump("jobs.json", saved)
            self.assertEqual(M.main(), 0)
            self.left = workday_pace.deadline - M.time.monotonic()
            return {j["id"][-1]: j for name in ("jobs.json", "filtered.json") for j in M.load(name, [])}

    def test_unread_jobs_are_read_even_when_search_misses_them(self):
        listed = [{k: v for k, v in job(1).items() if k in ("id", "title", "company", "loc", "url", "posted")}
                  | {"detail": f"{SITE}/wday/cxs/acme/Jobs/job/Austin/X_JR1"}]
        out = self.update([job(1, nodesc=1), job(2, nodesc=1), job(3, nodesc=1), job(4)], listed,
                          {"1": "Graduating in May 2028", "2": "Must be graduating in 2027", "4": "Must be graduating in 2027"})
        self.assertIn("2028", out["1"]["grad"])
        self.assertEqual(out["2"]["why"], "Graduation date doesn't fit")
        self.assertIn("closed", out["3"])
        self.assertNotIn("why", out["4"])  # only checked for being open
        for j in out.values():
            self.assertFalse({"text", "detail"} & set(j))
            self.assertNotIn("nodesc", {} if j.get("closed") else j)

    def test_read_jobs_are_not_read_again(self):
        listed = [dict(job(1), detail="JR1")]
        self.update([job(1)], listed, {"1": ""})
        self.assertEqual(self.asked, [])

    def test_new_rules_read_jobs_again(self):
        listed = [dict(job(1), detail="JR1")]
        out = self.update([job(1, v=0)], listed, {"1": "Must be graduating in 2027"})
        self.assertEqual(out["1"]["why"], "Graduation date doesn't fit")
        # When it can't be read now, what an earlier run learned stays, and the next run tries again.
        for saved in (job(1, v=0, grad="Graduating in May 2028", tx=9), job(1, v=0, why="Graduate students only")):
            out = self.update([saved], listed, {})
            self.assertEqual({k: out["1"].get(k) for k in ("v", "grad", "tx", "why")}, {"v": 0, "grad": saved.get("grad"), "tx": saved.get("tx"), "why": saved.get("why")})
            self.assertNotIn("nodesc", out["1"])

    def test_descriptions_have_their_own_time(self):
        self.update([], [], {}, "--workday-seconds", "5", "--detail-seconds", "900")
        self.assertGreater(self.left, 800)
        self.update([], [], {}, "--workday-seconds", "1")
        self.assertLess(self.left, 2)

    def test_workday_refusals(self):
        def answer(body):
            error = HTTPError(SITE, 403, "Forbidden", {}, BytesIO(body))
            return patch("urllib.request.urlopen", side_effect=error)
        with patch.object(workday_pace, "wait"):
            with answer(b'{"errorCode":"S22","httpStatus":403}'), self.assertRaises(Gone):
                fetch(SITE)
            with answer(b"<html>Blocked</html>"), self.assertRaises(RuntimeError):
                fetch(SITE)


class Repeats(unittest.TestCase):
    def ids(self, *jobs):
        return sorted(j["id"][-1] for j in M.drop_repeats(jobs))

    def test_same_opening_listed_twice(self):
        self.assertEqual(self.ids(job(1, h="a"), job(2, h="a", loc=["Austin, TX, United States of America"])), ["1"])

    def test_different_openings_stay(self):
        for other in (dict(h="b"), dict(h="a", loc=["Dallas, TX"]), dict(h="a", title="Firmware Intern, Radios"), dict(h="a", closed="2026-12-02")):
            self.assertEqual(self.ids(job(1, h="a"), job(2, **other)), ["1", "2"], other)
        self.assertEqual(self.ids(job(1), job(2)), ["1", "2"])  # no description, so no way to tell

    def test_company_page_beats_a_list(self):
        listed = job(2, src="Cornell ECE", b=None, company="Acme, Inc.")
        self.assertEqual(self.ids(job(1), listed), ["1"])
        self.assertEqual(self.ids(job(1, closed="2026-12-02"), listed), ["1"])  # the list just hasn't noticed
        self.assertEqual(self.ids(job(1, closed="2026-12-02"), listed | {"loc": ["Dallas, TX"]}), ["1", "2"])
        self.assertEqual(self.ids(job(1), listed | {"title": "Power Intern"}), ["1", "2"])


if __name__ == "__main__":
    unittest.main()
