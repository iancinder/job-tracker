import unittest
from unittest.mock import patch

from tracker.net import Skipped
from tracker.sources import parse_link
from tracker.systems import workable as W


def row(code, title, city, **kw):
    return dict(shortcode=code, title=title, experience="", telecommuting=False, published_on="2026-12-15", description="<p>Build</p>",
                locations=[dict(country="United States", city=city, region="Colorado")]) | kw


class Workable(unittest.TestCase):
    def setUp(self):
        W._state.update(next=0.0, refused=0)

    def test_links(self):
        for url, want in {
            "https://apply.workable.com/acme/j/46D1F60503/apply": ("acme", "46D1F60503"),
            "https://apply.workable.com/acme/jobs/view/870E20AA9A.md": ("acme", None),
            "https://apply.workable.com/acme/?lng=en": ("acme", None),
            "https://apply.workable.com/j/46d1f60503": (None, "46D1F60503"),
            "https://acme.workable.com/j/46D1F60503": ("acme", "46D1F60503"),
        }.items():
            self.assertEqual(parse_link(url), ("workable", *want))
        self.assertIsNone(parse_link("https://www.workable.com/pricing"))
        self.assertIsNone(parse_link("https://jobs.workable.com/view/abc"))

    def test_poll_merges_locations(self):
        feed = {"name": "Acme", "jobs": [
            row("AAAAAAAAA1", "Embedded Intern", "Boulder"), row("AAAAAAAAA1", "Embedded Intern", "Denver"),
            row("AAAAAAAAA2", "Internal Tools Engineer", "Boulder"),
            row("AAAAAAAAA3", "Space Cadet", "", experience="Internship", telecommuting=True, locations=[dict(country="United States", city="", region=None)])]}
        with patch.object(W, "fetch_json", return_value=feed) as get:
            count, jobs = W.poll("acme", "")
        self.assertEqual((count, get.call_count), (3, 1))
        self.assertEqual([j["loc"] for j in jobs], [["Boulder, Colorado, United States", "Denver, Colorado, United States"], ["Remote, United States"]])
        self.assertEqual((jobs[0]["company"], jobs[0]["posted"], jobs[0]["text"]), ("Acme", "2026-12-15", "<p>Build</p>"))
        for j in jobs:
            self.assertEqual("workable:" + parse_link(j["url"])[2], j["id"])

    def test_a_refusal_stops_the_rest(self):
        with patch.object(W.time, "sleep"), patch.object(W, "fetch_json", side_effect=RuntimeError("HTTP 429")) as get:
            for board in "abcdefg":
                self.assertRaises(Skipped, W.poll, board, "")
        self.assertEqual(get.call_count, 5)

    def test_unknown_format_is_an_error(self):
        with patch.object(W, "fetch_json", return_value={"error": "x"}):
            self.assertRaises(KeyError, W.poll, "a", "")
