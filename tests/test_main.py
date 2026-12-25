import gzip
import json
import tempfile
import unittest
from contextlib import redirect_stdout
from io import BytesIO, StringIO
from pathlib import Path
from unittest.mock import patch
from urllib.error import HTTPError

from tracker import main as M, net
from tracker.classify import RULES
from tracker.net import Gone, Pace, fetch, workday_pace

BOARD = "workday:acme/wd1/Jobs"
SITE = "https://acme.wd1.myworkdayjobs.com"


def job(n, **more):
    return dict(id=f"workday:acme/JR{n}", title="Firmware Intern", company="Acme", loc=["Austin, TX"], url=f"{SITE}/Jobs/job/Austin/X_JR{n}",
                posted="2026-12-01", b=BOARD, term=[], area="Embedded / firmware", tier="strong", seen="2026-12-01T00:00Z", v=RULES) | more


class Descriptions(unittest.TestCase):
    def update(self, saved, listed, pages, *args, simplify=()):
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
                patch.object(M.S, "simplify", lambda: [listing, *simplify]), patch.object(M.S, "cornell_jobs", lambda: []), \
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

    def test_closing_date_passes_between_runs(self):
        listed = [dict(job(1), detail="JR1"), dict(job(2), detail="JR2")]
        saved = [job(1, closes="2020-01-01"), job(2, closes="2999-01-01")]
        out = self.update(saved, listed, {"1": "", "2": ""})
        self.assertEqual([out[n].get("why") for n in "12"], ["Closing date has passed", None])
        # Still listed, so its page is read again in case the date was moved.
        out = self.update([out["1"]], listed[:1], {"1": "Firmware for robots. Application deadline: 1 January 2099"})
        self.assertEqual((out["1"].get("why"), out["1"]["closes"]), (None, "2099-01-01"))

    def test_dead_links_on_student_lists(self):
        def listing(n, host="acme.com"):
            return dict(url=f"https://{host}/jobs/{n}", company_name=f"Acme{n}", title="Firmware Intern", locations=["Austin, TX"], active=True,
                        date_posted=1796083200, terms=["Summer 2027"], degrees=[])
        def saved(n, **more):
            return dict(id=f"url:acme.com/jobs/{n}", title="Firmware Intern", company=f"Acme{n}", loc=["Austin, TX"], url=f"https://acme.com/jobs/{n}", src="Simplify",
                        posted="2026-12-01", term=["Summer 2027"], area="Embedded / firmware", tier="strong", seen="2026-12-01T00:00Z", v=RULES) | more
        def page(url, **kw):
            return {"1": "<p>This position has been filled.</p>", "2": "<p>Apply until the role is filled.</p>", "3": "<p>Firmware</p>",
                    "4": "<p>Job not found</p>"}[url[-1]]
        with patch.object(M.S, "fetch", page), patch.object(M.random, "random", lambda: 0):
            out = self.update([saved(1), saved(3, closed="2026-12-20")], [], {}, simplify=[listing(n) for n in (1, 2, 3, 4)] + [listing(5, "www.linkedin.com")])
        self.assertEqual({n: "closed" in j for n, j in out.items()}, {"1": True, "2": False, "3": False, "5": False})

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
            zipped = HTTPError(SITE, 403, "Forbidden", {"Content-Encoding": "gzip"}, BytesIO(gzip.compress(b'{"errorCode":"S22"}')))
            with patch("urllib.request.urlopen", side_effect=zipped), self.assertRaises(Gone):
                fetch(SITE)
            with answer(b"<html>Blocked</html>"), self.assertRaises(RuntimeError):
                fetch(SITE)

    def test_many_waiting_threads_still_back_off(self):
        clock = [100.0]
        with patch("tracker.net.time.monotonic", lambda: clock[0]), patch("tracker.net.time.sleep", lambda s: clock.__setitem__(0, clock[0] + s)):
            pace = Pace(gap=0.6, budget=600)
            pace.wait()
            for _ in range(64):  # one burst counts once
                pace.refuse()
            self.assertAlmostEqual(pace.gap, 0.9)
            pace.wait()
        self.assertGreaterEqual(clock[0], 120)

    def simplify(self, **more):
        return [dict(url=f"{SITE}/en-US/Jobs/job/Austin/X_JR1/apply?utm_source=Simplify", company_name="Acme", active=True, title="Firmware Internship",
                     locations=["Austin, TX"], terms=["Summer 2026"], date_posted=1796000000, degrees=["Master's"]) | more]

    def test_simplify_copy_of_a_board_job(self):
        # Unread: it is read, and the list's guesses about term and degree give way to the description.
        out = self.update([job(1, nodesc=1)], [], {"1": "Graduating in May 2028"}, simplify=self.simplify())
        self.assertEqual((out["1"]["b"], out["1"]["title"], out["1"].get("why")), (BOARD, "Firmware Intern", None))
        self.assertNotIn("nodesc", out["1"])
        # Read earlier: it keeps what was learned, and is still asked whether it is open.
        for why in (None, "Graduation date doesn't fit"):
            out = self.update([job(1, h="x", v=M.RULES) | ({"why": why} if why else {})], [], {"1": ""}, simplify=self.simplify())
            self.assertEqual((out["1"].get("why"), self.asked), (why, ["1"]))
        self.assertIn("closed", self.update([job(1, h="x")], [], {}, simplify=self.simplify())["1"])
        self.assertIn("closed", self.update([job(1, closed="2026-12-20")], [], {}, simplify=self.simplify())["1"])
        self.assertEqual(self.update([], [], {}, simplify=self.simplify()), {})  # new to us, but already gone

    def test_closed_hidden_job_is_remembered_while_listed(self):
        hidden = job(1, why="Graduation date doesn't fit", h="x", v=M.RULES)
        out = self.update([hidden], [], {}, simplify=self.simplify())
        self.assertEqual((out["1"]["why"], "closed" in out["1"]), ("Graduation date doesn't fit", True))
        self.assertEqual(self.update([hidden], [], {}), {})

    def test_unhidden_job_gets_read(self):
        hidden = job(2, title="Firmware Intern", why="Not an engineering role")
        out = self.update([hidden], [], {"2": "Must be graduating in 2027"})
        self.assertEqual(out["2"].get("nodesc"), 1)


class Turns(unittest.TestCase):
    def test_busy_hosts_are_spaced_out(self):
        host, waits = "boards-api.greenhouse.io", []
        with patch.dict(net._due, clear=True), patch.object(net.time, "monotonic", lambda: 100.0), patch.object(net.time, "sleep", waits.append):
            for h in (host, "example.com", host, host):
                net.take_turn(h)
        self.assertEqual([round(w, 2) for w in waits], [0, 0.15, 0.3])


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


class Boards(unittest.TestCase):
    """Runs a whole update with one Oracle board standing in for every system whose list can be cut short.
    A second, empty board always answers, because nothing is saved when most boards fail."""
    URL = "https://acme.fa.us2.oraclecloud.com/hcmUI/CandidateExperience/en/sites/CX_1/job/"

    def listed(self, n, **more):
        return dict(id=f"oracle:acme/{n}", title="Firmware Intern", company="Acme", loc=["Austin, TX"], url=self.URL + str(n), posted="2026-12-01", detail=True) | more

    def saved(self, i, n, **more):
        return job(n, id=i, url=self.URL + str(n)) | more

    def update(self, saved, listed, read=None, simplify=(), health=None):
        def poll(board, name):
            if isinstance(listed, Exception):
                raise listed
            return len(listed), [dict(j) for j in listed]
        listing = dict(url=self.URL + "0", company_name="Acme", active=False)
        other = dict(url="https://jobs.lever.co/other/1", company_name="Other", active=False)
        module = M.S.SYSTEMS["oracle"]
        with tempfile.TemporaryDirectory() as d, patch.object(M, "DATA", Path(d)), patch.object(M, "COMPANIES", Path(d) / "none"), \
                patch.object(M.S, "simplify", lambda: [listing, other, *simplify]), patch.object(M.S, "cornell_jobs", lambda: []), \
                patch.dict(M.S.BOARDS, oracle=poll, lever=lambda *a: (0, [])), patch.object(module, "read", read or (lambda j: ("Work", None, ""))), \
                patch("sys.argv", ["main"]), redirect_stdout(StringIO()):
            M.dump("jobs.json", saved)
            (Path(d) / "health.json").write_text(json.dumps({"boards": health or {}}))
            self.assertEqual(M.main(), 0)
            return {j["id"]: j for name in ("jobs.json", "filtered.json") for j in M.load(name, [])}

    def board(self):
        return "oracle:" + M.S.parse_link(self.URL + "1")[1]

    def test_link_ids_match(self):
        self.assertEqual("oracle:" + M.S.parse_link(self.URL + "1")[2], self.listed(1)["id"])

    def test_a_job_keeps_the_id_it_was_saved_under(self):
        i = "url:" + (self.URL + "1").removeprefix("https://")
        first = self.update([self.saved(i, 1, b=None, src="Simplify")], [self.listed(1)])
        self.assertEqual(list(first), [i])
        self.assertEqual((first[i]["b"], first[i]["seen"]), (self.board(), "2026-12-01T00:00Z"))
        again = self.update(list(first.values()), [self.listed(1)])
        self.assertEqual((list(again), again[i].get("closed"), again[i]["seen"]), ([i], None, "2026-12-01T00:00Z"))

    def test_company_copy_takes_over_a_list_row(self):
        i, link = "url:linkedin.com/jobs/view/5", "https://www.linkedin.com/jobs/view/5"
        row = dict(url=link, company_name="Acme", title="Firmware Intern", active=True, terms=["Summer 2027"], locations=["Austin, TX"], date_posted=1796000000)
        out = self.update([self.saved(i, 5, b=None, src="Simplify", url=link)], [self.listed(1)], simplify=[row])
        self.assertEqual((list(out), out[i].get("closed"), out[i]["url"]), ([i], None, self.URL + "1"))
        again = self.update(list(out.values()), [self.listed(1)], simplify=[row])
        self.assertEqual((list(again), again[i].get("closed")), ([i], None))

    def test_missing_job_closes_only_when_its_page_says_so(self):
        def read(j):
            if j["id"].endswith("2"):
                raise Gone("taken down")
            if j["id"].endswith("3"):
                raise RuntimeError("HTTP 500")
            return "", None, ""
        out = self.update([self.saved(f"oracle:acme/{n}", n, b=self.board(), tx=9) for n in (1, 2, 3)], [self.listed(4)], read)
        self.assertEqual({i[-1]: "closed" in j for i, j in out.items()}, {"1": False, "2": True, "3": False, "4": False})
        self.assertEqual(out["oracle:acme/1"]["tx"], 9)

    def test_page_supplies_a_date_the_list_lacks(self):
        def reader(day):
            return lambda j: asked.append(1) or ("Page", None, day)
        saved, asked = self.saved("oracle:acme/1", 1, b=self.board(), posted="", tx=9), []
        for day, marks in (("2026-12-03", {}), ("", {"undated": 1})):
            for old, new in (([saved], self.listed(1, posted="")), ([], self.listed(1, posted="", text="From the list"))):
                asked.clear()
                out = self.update(old, [new], reader(day))
                self.assertEqual((out["oracle:acme/1"]["posted"], len(asked)), (day, 1))
                self.assertEqual({k: v for k, v in out["oracle:acme/1"].items() if k == "undated"}, marks)
                self.update(list(out.values()), [new], reader(day))
                self.assertEqual(len(asked), 1)  # not asked again
            self.assertEqual(self.update([saved], [self.listed(1, posted="")], reader(day))["oracle:acme/1"]["tx"], 9)

    def test_jobs_close_when_the_whole_board_stays_gone(self):
        saved = [self.saved("oracle:acme/1", 1, b=self.board())]
        for fails, closed in ((0, False), (2, True)):
            out = self.update([dict(saved[0])], Gone("HTTP 404"), health={self.board(): dict(name="Acme", n=5, fails=fails, at=1)})
            self.assertEqual("closed" in out["oracle:acme/1"], closed)


if __name__ == "__main__":
    unittest.main()
