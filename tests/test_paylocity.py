import json
import unittest
from unittest.mock import patch

from tracker.net import Gone
from tracker.systems import paylocity as P

BOARD = "03d28297-d3eb-4490-a5a8-e525e673a55a"


def link(path, host="recruiting.paylocity.com"):
    return P.parse(host, path.split("/"), {}, "")


def job(n, title, **kw):
    return {"JobId": n, "JobTitle": title, "LocationName": "HQ", "PublishedDate": "2026-12-23T11:57:17-06:00", "IsInternal": False,
            "JobLocation": {"City": "Bohemia", "State": "NY", "Country": "USA"}, "IsRemote": False, **kw}


def board(jobs):
    return f'<script>\n    window.pageData = {json.dumps({"Departments": [], "Jobs": jobs})};\n  </script>'


class Paylocity(unittest.TestCase):
    def test_links(self):
        self.assertEqual(link(f"recruiting/jobs/All/{BOARD.upper()}/Some-Company"), (BOARD, None))
        self.assertEqual(link(f"Recruiting/Jobs/all/{BOARD}"), (BOARD, None))
        for path in ("Recruiting/Jobs/Details/4501054", "recruiting/jobs/Details/4501054/Some-Company/Intern", "Recruiting/Jobs/Apply/4501054"):
            self.assertEqual(link(path), (None, "4501054"))
        self.assertIsNone(link("Recruiting/PrivacyPolicy/List"))
        self.assertIsNone(link("Recruiting/Jobs/Details/1", "www.paylocity.com"))

    def test_poll(self):
        jobs = [job(1, "Intern - Electrical Engineer"), job(2, "Internal Auditor"), job(3, "Hardware Co-op", IsRemote=True),
                job(4, "Test Intern", JobLocation=None), job(5, "Software Intern", IsInternal=True)]
        with patch.object(P, "fetch", return_value=board(jobs)) as f:
            count, out = P.poll(BOARD, "Acme")
        f.assert_called_once()
        self.assertEqual(count, 5)
        self.assertEqual([(j["id"], j["loc"]) for j in out],
                         [("paylocity:1", ["Bohemia, NY, USA"]), ("paylocity:3", ["Remote, USA"]), ("paylocity:4", ["HQ"])])
        self.assertEqual((out[0]["company"], out[0]["posted"]), ("Acme", "2026-12-23"))
        self.assertEqual(link(out[0]["url"].split("/", 3)[3]), (None, "1"))

    def test_poll_empty_or_unknown_page(self):
        with patch.object(P, "fetch", return_value=board([])):
            self.assertEqual(P.poll(BOARD, "Acme"), (0, []))
        with patch.object(P, "fetch", return_value="<html>Something else</html>"), self.assertRaises(ValueError):
            P.poll(BOARD, "Acme")

    def test_read(self):
        page = ('<div class="job-listing-header">Job Type</div><div>Internship</div><div class="job-listing-header">Description</div>'
                '<div><p>Design boards.</p></div><div class="job-listing-header">Requirements</div><div>Junior standing</div><footer>x</footer>')
        with patch.object(P, "fetch", return_value=page):
            text, locs, posted = P.read({"id": "paylocity:1"})
        self.assertIn("Design boards.", text)
        self.assertIn("Junior standing", text)
        self.assertNotIn("footer", text)
        self.assertEqual((locs, posted), (None, ""))
        with patch.object(P, "fetch", return_value="We're sorry, that job does not exist or is not currently active."), self.assertRaises(Gone):
            P.read({"id": "paylocity:1"})
        with patch.object(P, "fetch", return_value="<html>Please wait</html>"), self.assertRaises(ValueError):
            P.read({"id": "paylocity:1"})

    def test_resolve(self):
        with patch.object(P, "fetch", return_value=f'<a href="/Recruiting/Jobs/All/{BOARD}">View All Jobs</a>'):
            self.assertEqual(P.resolve("1"), BOARD)


if __name__ == "__main__":
    unittest.main()
