import unittest
from unittest.mock import patch

from tracker.sources import parse_link
from tracker.systems import recruitee as R


def offer(slug, title, kind="fulltime", **kw):
    return dict(slug=slug, title=title, employment_type_code=kind, published_at="2026-12-22 19:45:01 UTC", description="<p>Do</p>", requirements="<p>Know</p>",
                location="Omaha, Nebraska, United States",
                locations=[dict(city="Omaha ", state="Nebraska", country="United States"), dict(city="Austin", state="Texas", country="United States")]) | kw


class Recruitee(unittest.TestCase):
    def test_links(self):
        base = "https://acme.recruitee.com"
        self.assertEqual(parse_link(f"{base}/o/software-intern-1/c/new"), ("recruitee", "acme", "acme/software-intern-1"))
        self.assertEqual(parse_link(f"{base}/l/en/o/software-intern-1?lang=en"), ("recruitee", "acme", "acme/software-intern-1"))
        self.assertEqual(parse_link(base), ("recruitee", "acme", None))
        self.assertIsNone(parse_link("https://www.recruitee.com/pricing"))

    def test_poll(self):
        rows = [offer("a", "Hardware Intern"), offer("b", "Lab Helper", "internship", locations=[]), offer("c", "Internal Auditor")]
        with patch.object(R, "fetch_json", return_value={"offers": rows}):
            count, jobs = R.poll("acme", "Acme")
        self.assertEqual((count, [j["title"] for j in jobs]), (3, ["Hardware Intern", "Lab Helper"]))
        self.assertEqual(jobs[0]["loc"], ["Omaha, Nebraska, United States", "Austin, Texas, United States"])
        self.assertEqual(jobs[1]["loc"], ["Omaha, Nebraska, United States"])
        self.assertEqual((jobs[0]["posted"], jobs[0]["text"]), ("2026-12-22", "<p>Do</p>\n<p>Know</p>"))
        self.assertEqual("recruitee:" + parse_link(jobs[0]["url"])[2], jobs[0]["id"])

    def test_unknown_format_is_an_error(self):
        with patch.object(R, "fetch_json", return_value={"error": "x"}):
            self.assertRaises(KeyError, R.poll, "a", "")
