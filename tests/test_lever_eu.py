import unittest
from unittest.mock import patch

from tracker.systems import lever_eu


class LeverEu(unittest.TestCase):
    def test_parse(self):
        self.assertEqual(lever_eu.parse("jobs.eu.lever.co", ["cirrus", "ab-1", "apply"], {}, ""), ("cirrus", "ab-1"))
        self.assertEqual(lever_eu.parse("jobs.eu.lever.co", ["cirrus"], {}, ""), ("cirrus", None))
        self.assertIsNone(lever_eu.parse("jobs.lever.co", ["cirrus"], {}, ""))

    def test_poll(self):
        def job(jid, text, commitment, country, locs):
            return dict(id=jid, text=text, country=country, hostedUrl=f"https://jobs.eu.lever.co/x/{jid}", createdAt=1794261980782,
                        categories=dict(commitment=commitment, location=locs[0], allLocations=locs), description="<p>Hi</p>",
                        lists=[dict(text="Needs", content="<li>C</li>")])
        rows = [job("1", "2027 Internship - Test", "Intern/Co-op", "US", ["Austin, Texas", "Chandler, Arizona"]),
                job("2", "Validation Student Intern", None, "IL", ["Jerusalem"]),
                job("3", "Internal Tools Engineer", "Full Time", "US", ["Austin, Texas"])]
        with patch.object(lever_eu, "fetch_json", return_value=rows):
            count, jobs = lever_eu.poll("x", "X Co")
        self.assertEqual((count, [j["id"] for j in jobs]), (3, ["lever_eu:1", "lever_eu:2"]))
        self.assertEqual(jobs[0]["loc"], ["Austin, Texas, United States", "Chandler, Arizona"])
        self.assertEqual(jobs[1]["loc"], ["Jerusalem, Israel"])
        self.assertIn("<li>C</li>", jobs[0]["text"])
        self.assertTrue(jobs[0]["posted"].startswith("2026-11-"))


if __name__ == "__main__":
    unittest.main()
