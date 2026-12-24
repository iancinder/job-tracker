import unittest
from unittest.mock import patch

from tracker import sources as S
from tracker.net import Gone
from tracker.systems import avature as A


def card(num, title, extra=""):
    return f'<h3 class="article__title"><a class="link" href="https://koch.avature.net/en_US/careers/JobDetail/Some-Job/{num}">\n {title} </a></h3>{extra}'


def spot(text):
    return f'<span class="list-item-location">{text}</span></div>'


NEXT = '<a href="https://koch.avature.net/en_US/careers/SearchJobs/x?jobOffset=2">Next</a>'
ONE = card(11, "Electrical &amp;amp; Controls Intern", spot("MD-Lexington Park, TX-San Antonio") + "Posted 14-Sep-2026") + card(12, "Internal Auditor") + NEXT
TWO = card(13, "Firmware Co-op", spot("Austin, Texas, United States"))
POSTING = """<html><head><title>x</title></head><main>
<div class="a__label">City</div> <div class="a__value">Brewton</div>
<div class="a__label">State/Province</div> <div class="a__value">Alabama</div>
<div class="a__label">Date Posted</div> <div class="a__value">11/23/2026</div>
<p>""" + "Wire <b>control panels</b> with the plant team. " * 8 + "</p></main>"


def with_pages(pages, call, *args):
    with patch.object(A, "fetch", side_effect=pages) as f:
        return call(*args), [c.args[0] for c in f.call_args_list]


class Avature(unittest.TestCase):
    def test_links(self):
        for url, want in {
            "https://koch.avature.net/en_US/careers/JobDetail/198114": ("koch/careers", "koch/198114"),
            "https://koch.avature.net/en_US/CollegeRecruiting": ("koch/CollegeRecruiting", None),
            "https://synopsys.avature.net/careers/JobDetail/AI-Intern/20153?src=x": ("synopsys/careers", "synopsys/20153"),
            "https://mantech.avature.net/en_US/careers/JobDetail?jobId=66031": ("mantech/careers", "mantech/66031"),
            "https://jobs.ea.com/en_US/careers/JobDetail/Software-Intern/216192": ("ea/careers", "ea/216192"),
            "https://jobs.omterra.com/en_US/jobs/FolderDetail/Data-Intern/309249": ("omterra/jobs", "omterra/309249"),
        }.items():
            self.assertEqual(S.parse_link(url), ("avature", *want))

    def test_employers_that_do_not_allow_it(self):
        for url in ("https://twosigma.avature.net/careers/JobDetail/14289", "https://careers.twosigma.com/careers/JobDetail/14289",
                    "https://siemens.avature.net/en_US/externaljobs/JobDetail/533027", "https://delta.avature.net/en_US/careers/JobDetail?jobId=32774",
                    "https://bloomberg.avature.net/careers", "https://uop.avature.net/careers/JobDetail/26122", "https://koch.avature.net/"):
            self.assertIsNone(S.parse_link(url))

    def test_poll(self):
        (count, jobs), urls = with_pages([ONE, TWO], A.poll, "koch/careers", "Koch")
        self.assertEqual(count, 3)
        self.assertEqual([j["title"] for j in jobs], ["Electrical & Controls Intern", "Firmware Co-op"])
        self.assertEqual([j["loc"] for j in jobs], [["Lexington Park, MD", "San Antonio, TX"], ["Austin, Texas, United States"]])
        self.assertEqual([j["posted"] for j in jobs], ["2026-09-14", ""])
        self.assertTrue(urls[1].endswith("?jobOffset=2"))
        for j in jobs:
            self.assertEqual(j["id"], "avature:" + S.parse_link(j["url"])[2])

    def test_stops_after_two_pages_without_interns(self):
        def page(n):
            return card(n, "Buyer") + f"?jobOffset={n}"
        (count, jobs), urls = with_pages([page(n) for n in range(1, 9)], A.poll, "koch/careers", "Koch")
        self.assertEqual((count, jobs, len(urls)), (2, [], 2))

    def test_folders(self):
        page = '<h3><a href="https://jobs.omterra.com/en_US/jobs/FolderDetail/Grid-Intern/7">Grid Intern</a></h3>'
        (_, jobs), urls = with_pages([page + "?folderOffset=1", ""], A.poll, "omterra/jobs", "Omterra")
        self.assertEqual(jobs[0]["id"], "avature:omterra/7")
        self.assertIn("/jobs/Jobs/", urls[0])
        self.assertTrue(urls[1].endswith("?folderOffset=1"))

    def test_empty_and_unknown_pages(self):
        self.assertEqual(with_pages(["<p>No jobs found</p>"], A.poll, "koch/careers", "Koch")[0], (0, []))
        for page in ("", "<h1>Welcome</h1>"):
            with self.assertRaises(RuntimeError):
                with_pages([page], A.poll, "koch/careers", "Koch")

    def test_read(self):
        job = dict(url="https://koch.avature.net/en_US/careers/JobDetail/11")
        (text, loc, posted), _ = with_pages([POSTING], A.read, job)
        self.assertIn("control panels", text)
        self.assertEqual((loc, posted), (["Brewton, Alabama"], "2026-11-23"))
        with self.assertRaises(RuntimeError):
            with_pages(["<p>Checking your browser</p>"], A.read, job)
        with self.assertRaises(Gone):
            with_pages(Gone("HTTP 404"), A.read, job)


if __name__ == "__main__":
    unittest.main()
