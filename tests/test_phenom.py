import json
import unittest
from unittest.mock import patch

from tracker.net import Gone
from tracker.sources import parse_link
from tracker.systems import phenom as P

HOST = "careers.atimaterials.com"


def post(jid, title, **more):
    return dict(jobId=jid, title=title, type=None, multi_location=["Corning, New York, United States"], postedDate="2026-12-03T00:00:00.000+0000") | more


def page(detail):
    return f'<script>var phApp = phApp || {{}}; phApp.ddo = {json.dumps(dict(siteConfig={}, jobDetail=detail))}; phApp.x = {{"a":1}};</script>'


class Phenom(unittest.TestCase):
    def test_links(self):
        self.assertEqual(parse_link(f"https://{HOST}/us/en/job/R123/Optics-Intern?utm_source=x"), ("phenom", HOST, f"{HOST}/R123"))
        self.assertEqual(parse_link(f"https://{HOST}/us/en"), ("phenom", HOST, None))
        self.assertIsNone(parse_link("https://careers.example.com/us/en/job/R123"))

    def poll(self, results):
        self.asked = []

        def fetch_json(url, body):
            self.asked.append((url, body["keywords"], body["from"]))
            total, jobs = results.get(body["keywords"], (0, []))
            return {"refineSearch": dict(status=200, totalHits=total, data=dict(jobs=jobs[body["from"]:body["from"] + body["size"]]))}
        with patch.object(P, "fetch_json", fetch_json):
            return P.poll(HOST, "ATI")

    def test_poll(self):
        n, jobs = self.poll({"intern": (2, [post("1", "Optics Intern"), post("2", "International Sales Manager")]),
                             "internship": (2, [post("1", "Optics Intern"), post("3", "Summer Program", type="Internship")]),
                             "co-op": (1, [post("4", "Controls Co-op", multi_location=None, cityStateCountry="Austin, Texas, United States")])})
        self.assertEqual(n, 4)
        self.assertEqual([j["id"] for j in jobs], [f"phenom:{HOST}/{n}" for n in (1, 3, 4)])
        self.assertEqual(jobs[0], dict(id=f"phenom:{HOST}/1", title="Optics Intern", company="ATI", loc=["Corning, New York, United States"],
                                       url=f"https://{HOST}/us/en/job/1", posted="2026-12-03", detail=f"https://{HOST}/us/en/job/1"))
        self.assertEqual(jobs[2]["loc"], ["Austin, Texas, United States"])
        self.assertEqual(parse_link(jobs[0]["url"])[2], f"{HOST}/1")
        self.assertEqual(len(self.asked), 3)

    def test_second_page_only_when_needed(self):
        many = [post(str(n), "Internal Auditor") for n in range(600)] + [post("x", "Test Intern")]
        n, jobs = self.poll({"intern": (601, many)})
        self.assertEqual((n, [j["id"] for j in jobs]), (601, [f"phenom:{HOST}/x"]))
        self.assertEqual([a[2] for a in self.asked if a[1] == "intern"], [0, 500])

    def test_unknown_answer_is_an_error(self):
        with patch.object(P, "fetch_json", lambda *a: {"refineSearch": {"status": 500}}), self.assertRaises(RuntimeError):
            P.poll(HOST, "ATI")

    def read(self, text):
        with patch.object(P, "fetch", lambda url: text):
            return P.read(dict(id=f"phenom:{HOST}/1", url=f"https://{HOST}/us/en/job/1", b=f"phenom:{HOST}"))

    def test_read(self):
        found = dict(status=200, totalHits=1, data=dict(job=dict(description="<p>Lasers</p>", postedDate="2026-12-03T00:00:00.000+0000")))
        self.assertEqual(self.read(page(found)), ("<p>Lasers</p>", None, "2026-12-03"))

    def test_gone_only_when_clear(self):
        with self.assertRaises(Gone):
            self.read(page(dict(status=200, totalHits=0, data={})))
        for text in ("<html>Checking your browser</html>", page(dict(status=500))):
            with self.assertRaises(RuntimeError) as e:
                self.read(text)
            self.assertNotIsInstance(e.exception, Gone)


if __name__ == "__main__":
    unittest.main()
