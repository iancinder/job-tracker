import unittest
from unittest.mock import patch

from tracker.net import Gone
from tracker.sources import parse_link
from tracker.systems import oracle

UI = "/hcmUI/CandidateExperience"


def job(n, title, country="US", more=()):
    return dict(Id=str(n), Title=title, PostedDate="2026-12-01", PrimaryLocation=f"Austin, TX, {country}", PrimaryLocationCountry=country,
                secondaryLocations=[dict(Name=x, CountryCode=c) for x, c in more])


class Links(unittest.TestCase):
    def test_link_forms(self):
        new = "https://fa-evmr-saasfaprod1.fa.ocs.oraclecloud.com" + UI
        old = "https://egup.fa.us2.oraclecloud.com" + UI
        for url, want in {
            f"{new}/en/sites/CX_1/job/42824": ("fa-evmr-saasfaprod1.fa.ocs/CX_1", "evmr/42824"),
            f"{old}/fr-CA/sites/CX/job/20279288/apply/email?utm=x": ("egup.fa.us2/CX", "egup/20279288"),
            f"{old}/en/sites/CX/requisitions/preview/39": ("egup.fa.us2/CX", "egup/39"),
            f"{old}/en/sites/CX/jobs?keyword=intern": ("egup.fa.us2/CX", None),
            f"{old}/en/job/39": (None, "egup/39"),
            f"https://jpmc.fa.oraclecloud.com{UI}/en/sites/CX_1001/job/21": ("jpmc.fa/CX_1001", "jpmc/21"),
            f"https://emit.fa.ca3.oraclecloud.com{UI}/en/sites/CX_2001/job/TRCR_2026-27043": ("emit.fa.ca3/CX_2001", "emit/TRCR_2026-27043"),
            "https://careers.ti.com/en/sites/CX/job/25016014/": ("edbz.fa.us2/CX", "edbz/25016014"),
            "https://higher.gs.com/roles/189373?type=students": ("hdpc.fa.us2/LateralHiring", "hdpc/189373"),
        }.items():
            self.assertEqual(parse_link(url), ("oracle", *want), url)

    def test_other_pages(self):
        for url in ("https://careers.ti.com/", "https://egup.fa.us2.oraclecloud.com/fscmUI/faces/x", "https://example.com/en/sites/CX/job/1"):
            self.assertIsNone(parse_link(url), url)


class Poll(unittest.TestCase):
    def poll(self, pages):
        """pages: {(term, offset): rows}; every search claims 1000 results."""
        self.urls = []

        def answer(url):
            self.urls.append(url)
            for (term, offset), rows in pages.items():
                if f"keyword={term}," in url and f"offset={offset}," in url:
                    return {"items": [dict(TotalJobsCount=1000, requisitionList=rows)]}
            return {"items": [dict(TotalJobsCount=0, requisitionList=[])]}
        with patch.object(oracle, "fetch_json", answer):
            return oracle.poll("egup.fa.us2/CX", "Vertiv")

    def test_reads_on_only_while_interns_last(self):
        full = [job(i, "Test Intern") for i in range(200)]
        thin = [job(200, "Late Intern")] + [job(300 + i, "Internal Auditor") for i in range(199)]
        count, jobs = self.poll({("intern", 0): full, ("intern", 200): thin, ("intern", 400): full, ("summer", 0): [job(900, "2027 | Summer Analyst")]})
        self.assertEqual((count, len(jobs)), (1000, 202))
        self.assertFalse(any("offset=400" in u for u in self.urls))
        self.assertEqual(jobs[0]["id"], "oracle:egup/0")
        self.assertEqual(parse_link(jobs[0]["url"]), ("oracle", "egup.fa.us2/CX", "egup/0"))

    def test_foreign_jobs_are_left_out_unless_also_here(self):
        rows = [job(1, "Intern", "GB"), job(2, "Intern", "GB", [("Ohio, United States", "US")]), job(3, "Intern", None), job(4, "Intern", "PR")]
        self.assertEqual([j["id"][-1] for j in self.poll({("intern", 0): rows})[1]], ["2", "3", "4"])

    def test_unknown_answer_is_an_error(self):
        for bad in ({"items": []}, {"items": [{}]}):
            with patch.object(oracle, "fetch_json", return_value=bad), self.assertRaises(Exception):
                oracle.poll("egup.fa.us2/CX", "Vertiv")


class Read(unittest.TestCase):
    JOB = dict(id="oracle:egup/7", b="oracle:egup.fa.us2/CX")

    def test_read(self):
        item = job(7, "Intern", more=[("Ohio, United States", "US")]) | dict(ExternalDescriptionStr="<p>Hi</p>", CorporateDescriptionStr=None, ExternalPostedStartDate="2026-09-08T13:41:13+00:00")
        with patch.object(oracle, "fetch_json", return_value={"items": [item]}) as f:
            self.assertEqual(oracle.read(self.JOB), ("<p>Hi</p>", ["Austin, TX, US", "Ohio, United States"], "2026-09-08"))
        self.assertIn("https://egup.fa.us2.oraclecloud.com/", f.call_args[0][0])
        self.assertIn("ById;Id=%227%22,siteNumber=CX", f.call_args[0][0])

    def test_gone_only_on_an_empty_answer(self):
        with patch.object(oracle, "fetch_json", return_value={"items": []}), self.assertRaises(Gone):
            oracle.read(self.JOB)
        with patch.object(oracle, "fetch_json", return_value={"error": 1}), self.assertRaises(KeyError):
            oracle.read(self.JOB)


if __name__ == "__main__":
    unittest.main()
