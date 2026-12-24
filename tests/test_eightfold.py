import unittest
from unittest import mock
from urllib.parse import parse_qs, unquote, urlsplit

from tracker.net import Gone
from tracker.systems import eightfold as E


def parse(url):
    u = urlsplit(url)
    return E.parse(u.netloc, [unquote(p) for p in u.path.split("/") if p], parse_qs(u.query), url)


def job(i, name, **kw):
    return {"id": i, "name": name, "standardizedLocations": ["Austin, TX, US"], "postedTs": 1797638400, **kw}


class Eightfold(unittest.TestCase):
    def setUp(self):
        E._old.clear()
        p = mock.patch.object(E, "GAP", 0)
        p.start()
        self.addCleanup(p.stop)

    def test_parse(self):
        q = "qualcomm.eightfold.ai"
        for url, want in {
            f"https://{q}/careers/job/446721846554": (q, "446721846554"),
            f"https://{q}/careers/job/446721846554-soc-intern-austin?domain=qualcomm.com": (q, "446721846554"),
            f"https://{q}/careers?pid=446721846554&sort_by=timestamp": (q, "446721846554"),
            f"https://{q}/careers": (q, None),
            "https://careers.qualcomm.com/careers/job/446721846554": (q, "446721846554"),
            "https://app.eightfold.ai/careers/job/446721846554?domain=qualcomm.com": (q, "446721846554"),
            "https://apply.careers.microsoft.com/careers/job/197": ("apply.careers.microsoft.com", "197"),
            "https://app.eightfold.ai/careers/job/197?domain=microsoft.com": ("apply.careers.microsoft.com", "197"),
            "https://app.eightfold.ai/careers/job/68761445130": None,
            f"https://{q}/events/candidate?plannedEventId=x": None,
            "https://www.eightfold.ai/careers": None,
            "https://example.com/careers/job/446721846554": None,
        }.items():
            self.assertEqual(parse(url), want, url)

    def test_poll_reads_every_page(self):
        sent = []

        def fetch(url, **kw):
            sent.append(url)
            q = parse_qs(urlsplit(url).query)
            rows = {"intern": [job(i, f"Hardware Intern {i}") for i in range(11)] + [job(50, "Internal Auditor")],
                    "co-op": [job(3, "Hardware Intern 3"), job(60, "Test Co-Op")],
                    "student": [job(70, "Part-Time Student - Controls"), job(71, "Student Recruiter")]}[q["query"][0]]
            at = int(q["start"][0])
            return {"data": {"count": len(rows), "positions": rows[at:at + 10]}}
        with mock.patch.object(E, "fetch_json", fetch):
            count, jobs = E.poll("qualcomm.eightfold.ai", "Qualcomm")
        self.assertEqual((count, len(sent)), (12, 4))
        self.assertEqual({j["id"] for j in jobs}, {f"eightfold:{i}" for i in [*range(11), 60, 70]})
        self.assertEqual(jobs[0], dict(id="eightfold:0", title="Hardware Intern 0", company="Qualcomm", loc=["Austin, TX, US"],
                                       url="https://qualcomm.eightfold.ai/careers/job/0", posted="2026-12-19", detail=True))
        self.assertEqual(parse(jobs[0]["url"]), ("qualcomm.eightfold.ai", "0"))

    def test_older_search(self):
        sent = []

        def fetch(url, **kw):
            sent.append(url)
            if "/pcsx/" in url:
                raise RuntimeError("HTTP 403")
            if "/jobs/9" in url:
                return {"id": 9, "job_description": "<p>Text</p>", "locations": ["Houston, Texas"], "t_create": 1797638400}
            return {"count": 1, "positions": [{"id": 9, "name": "Controls Intern", "location": "Houston, Texas", "t_create": 1797638400}]}
        with mock.patch.object(E, "fetch_json", fetch):
            _, (j,) = E.poll("fluor.eightfold.ai", "Fluor")
            text = E.read({**j, "b": "eightfold:fluor.eightfold.ai"})
        self.assertEqual((j["loc"], j["posted"]), (["Houston, Texas"], "2026-12-19"))
        self.assertEqual(text, ("<p>Text</p>", ["Houston, Texas"], "2026-12-19"))
        self.assertEqual(sum("/pcsx/" in u for u in sent), 1)  # asked once, then remembered

    def test_failures(self):
        saved = {"id": "eightfold:9", "url": "https://eaton.eightfold.ai/careers/job/9", "b": "eightfold:eaton.eightfold.ai"}
        for error in (Gone("HTTP 404"), RuntimeError("HTTP 403"), RuntimeError("HTTP 429")):
            with mock.patch.object(E, "fetch_json", side_effect=error):
                with self.assertRaises(type(error)):
                    E.read(saved)
                with self.assertRaises(type(error)):
                    E.poll("eaton.eightfold.ai", "Eaton")
        with mock.patch.object(E, "fetch_json", return_value={"data": {}}), self.assertRaises(KeyError):
            E.poll("eaton.eightfold.ai", "Eaton")


if __name__ == "__main__":
    unittest.main()
