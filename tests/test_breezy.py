import unittest
from unittest.mock import patch

from tracker.net import Gone
from tracker.systems import breezy

US = {"id": "US", "name": "United States"}
ROWS = [dict(id="85be8c78a2ba", name="Data Science Intern", url="https://acme.breezy.hr/p/85be8c78a2ba-data-science-intern",
             published_date="2026-12-15T10:00:00Z", type={"name": "Temporary"},
             locations=[dict(city="Chicago", state={"id": "IL", "name": "Illinois"}, country=US, name="Chicago, IL"),
                        dict(city="", state=None, country=US, name="United States")]),
        dict(id="6eb4151310bf", name="Internal Auditor", url="https://acme.breezy.hr/p/6eb4151310bf-x", type={"name": "Full-Time"},
             location=dict(city="Chicago", country=US))]
JOB = dict(id="breezy:85be8c78a2ba", url=ROWS[0]["url"], b="breezy:acme")


class Breezy(unittest.TestCase):
    def test_parse(self):
        self.assertEqual(breezy.parse("acme.breezy.hr", ["p", "a4010fdb3a7001-full-stack-intern", "apply"], {}, ""), ("acme", "a4010fdb3a7001"))
        self.assertEqual(breezy.parse("acme.breezy.hr", ["p", "85be8c78a2ba"], {}, ""), ("acme", "85be8c78a2ba"))
        self.assertEqual(breezy.parse("acme.breezy.hr", [], {}, ""), ("acme", None))
        self.assertIsNone(breezy.parse("app.breezy.hr", ["signin"], {}, ""))
        self.assertIsNone(breezy.parse("breezy.hr", [], {}, ""))

    def test_poll(self):
        with patch.object(breezy, "fetch_json", return_value=ROWS):
            count, jobs = breezy.poll("acme", "Acme")
        self.assertEqual((count, len(jobs)), (2, 1))
        self.assertEqual(jobs[0], dict(id=JOB["id"], title="Data Science Intern", company="Acme", posted="2026-12-15", url=JOB["url"],
                                       detail=JOB["url"], loc=["Chicago, Illinois, United States", "United States"]))

    def test_read(self):
        page = '<div class="description"><p>Python</p><div>inner</div></div><div class="apply-container">Apply</div>'
        with patch.object(breezy, "fetch", return_value=page):
            text = breezy.read(JOB)[0]
        self.assertIn("inner", text)
        self.assertNotIn("Apply", text)

    def test_read_closed_only_when_the_list_lacks_it(self):
        with patch.object(breezy, "fetch", return_value="<h1>Openings</h1>"):
            with patch.object(breezy, "fetch_json", return_value=ROWS[1:]), self.assertRaises(Gone):
                breezy.read(JOB)
            with patch.object(breezy, "fetch_json", return_value=ROWS), self.assertRaises(ValueError):
                breezy.read(JOB)


if __name__ == "__main__":
    unittest.main()
