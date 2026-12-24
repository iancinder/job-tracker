import json
import unittest
from unittest.mock import patch
from urllib.parse import parse_qs, urlsplit

from tracker.net import Gone
from tracker.systems import amazon


def place(city, state, country="United States"):
    return json.dumps({"normalizedCityName": city, "normalizedStateName": state, "normalizedCountryName": country})


def posting(jid, title, **kw):
    return {"id_icims": jid, "title": title, "posted_date": "September  4, 2026", "description": "Build robots.<br/>",
            "basic_qualifications": "- Enrolled", "preferred_qualifications": None,
            "locations": [place("Austin", "Texas"), place("Austin", "Texas"), place("Westborough", "Massachusetts")], **kw}


FLAGGED = posting("1", "Hardware Engineer Intern,  2027"), posting("2", "Jr. Software Development Engineer")
WORDS = posting("1", "Hardware Engineer Intern,  2027"), posting("3", "ASIC Engineer Intern"), posting("4", "Manager, Internal Tools")


def server(url, body=None, **kw):
    q = parse_qs(urlsplit(url).query)
    jobs = FLAGGED if "is_intern[]" in q else WORDS
    if "job_id_icims[]" in q:
        jobs = [j for j in FLAGGED if j["id_icims"] == q["job_id_icims[]"][0]]
    return {"error": None, "hits": len(jobs), "jobs": list(jobs)}


class Amazon(unittest.TestCase):
    def parse(self, url):
        u = urlsplit(url)
        return amazon.parse(u.netloc, [p for p in u.path.split("/") if p], parse_qs(u.query), url)

    def test_parse(self):
        for url in ("https://amazon.jobs/en/jobs/105/hardware-intern", "https://www.amazon.jobs/jobs/105",
                    "https://account.amazon.jobs/jobs/105/apply", "https://atoz.amazon/en-us/jobs/job/105",
                    "https://atoz.amazon/jobs/job/105"):
            self.assertEqual(self.parse(url), ("main", "105"), url)
        self.assertEqual(self.parse("https://www.amazon.jobs/en/"), ("main", None))
        self.assertEqual(self.parse("https://atoz.amazon/en-us/jobs/search"), ("main", None))
        for url in ("https://atoz.amazon/en-us/discover", "https://notamazon.jobs/en/jobs/105", "https://www.amazon.com/jobs/105"):
            self.assertIsNone(self.parse(url), url)

    @patch.object(amazon, "fetch_json", side_effect=server)
    def test_poll(self, _):
        seen, jobs = amazon.poll("main", "Amazon")
        self.assertEqual(seen, 4)
        self.assertEqual([j["id"] for j in jobs], ["amazon:1", "amazon:2", "amazon:3"])
        self.assertEqual(jobs[0]["title"], "Hardware Engineer Intern, 2027")
        self.assertEqual(jobs[0]["loc"], ["Austin, Texas, United States", "Westborough, Massachusetts, United States"])
        self.assertEqual(jobs[0]["posted"], "2026-09-04")
        self.assertIn("Enrolled", jobs[0]["text"])
        self.assertEqual(self.parse(jobs[0]["url"]), ("main", "1"))

    def test_poll_reads_every_page(self):
        def paged(url, body=None, **kw):
            at = int(parse_qs(urlsplit(url).query)["offset"][0])
            return {"hits": 150, "jobs": [posting(str(i), "Intern") for i in range(at, min(at + 100, 150))]}
        with patch.object(amazon, "fetch_json", side_effect=paged) as calls:
            self.assertEqual(len(amazon.poll("main", "Amazon")[1]), 150)
        self.assertEqual(calls.call_count, 4)

    def test_poll_never_accepts_an_empty_or_odd_answer(self):
        for answer in ({"hits": 0, "jobs": []}, {"error": "down", "hits": 0, "jobs": []}, {}):
            with patch.object(amazon, "fetch_json", return_value=answer), self.assertRaises(RuntimeError):
                amazon.poll("main", "Amazon")

    @patch.object(amazon, "fetch_json", side_effect=server)
    def test_read(self, _):
        text, locs, day = amazon.read({"id": "amazon:1"})
        self.assertIn("Build robots", text)
        self.assertEqual((len(locs), day), (2, "2026-09-04"))
        with self.assertRaises(Gone):
            amazon.read({"id": "amazon:9"})

    def test_read_error_is_not_gone(self):
        for answer in ({"error": "down", "hits": 0, "jobs": []}, {"hits": 1, "jobs": [posting("7", "Other")]}):
            with patch.object(amazon, "fetch_json", return_value=answer), self.assertRaises(RuntimeError):
                amazon.read({"id": "amazon:1"})


if __name__ == "__main__":
    unittest.main()
