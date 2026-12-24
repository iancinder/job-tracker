import json
import unittest
from unittest.mock import patch

from tracker import sources as S
from tracker.net import Gone
from tracker.systems import google as G


def posting(jid, title):
    j = [None] * 21
    j[0], j[1], j[7], j[12] = jid, title, "Google", [1789391904, 0]
    j[3], j[4], j[10] = [None, "<ul><li>Build chips</li></ul>"], [None, "<h3>Minimum qualifications:</h3>"], [None, "<p>About</p>"]
    j[9] = [["Austin, TX, USA", ["Austin, TX, USA"], "Austin", None, "TX", "US"], ["Madison, WI, USA"]]
    return j


def page(**data):
    return "<html>" + "".join(f"<script>AF_initDataCallback({{key: '{k.replace('_', ':')}', hash: '1', data:{json.dumps(v)}, sideChannel: {{}}}});</script>"
                              for k, v in data.items())


class Google(unittest.TestCase):
    def test_links(self):
        base = "https://www.google.com/about/careers/applications/jobs/results"
        self.assertEqual(S.parse_link(f"{base}/136529930677560006-silicon-engineering-intern?q=x"), ("google", "main", "136529930677560006"))
        self.assertEqual(S.parse_link(base), ("google", "main", None))
        self.assertIsNone(S.parse_link("https://www.google.com/search?q=intern"))

    def test_poll(self):
        body = page(ds_0=[["company"]], ds_1=[[posting("136529930677560006", "Silicon Engineering Intern"), posting("131518356678156998", "Student Researcher, BS/MS")], None, 2, 20])
        with patch.object(G, "fetch", return_value=body) as f:
            count, jobs = G.poll("main", "Google")
        self.assertEqual((count, f.call_count, len(jobs)), (2, 1, 2))
        self.assertEqual(jobs[0]["id"], "google:136529930677560006")
        self.assertEqual(S.parse_link(jobs[0]["url"])[2], "136529930677560006")
        self.assertEqual(jobs[0]["loc"], ["Austin, TX, USA", "Madison, WI, USA"])
        self.assertEqual(jobs[0]["posted"], "2026-09-14")
        self.assertIn("Build chips", jobs[0]["text"])

    def test_more_than_one_page_reads_a_second_order_and_never_pages(self):
        pages = [page(ds_1=[[posting("1" * 17, "Intern A")], None, 30, 20]), page(ds_1=[[posting("2" * 17, "Intern B")], None, 30, 20])]
        with patch.object(G, "fetch", side_effect=pages) as f:
            count, jobs = G.poll("main", "Google")
        self.assertEqual((count, len(jobs)), (30, 2))
        self.assertFalse(any("page=" in c.args[0] for c in f.call_args_list))

    def test_no_results_and_unknown_pages(self):
        with patch.object(G, "fetch", return_value=page(ds_1=[None, None, 0, 20])):
            self.assertEqual(G.poll("main", "Google"), (0, []))
        for bad in ("<html>unusual traffic", page(ds_1=[None, None, 5, 20])):
            with patch.object(G, "fetch", return_value=bad), self.assertRaises(ValueError):
                G.poll("main", "Google")

    def test_read(self):
        job = {"id": "google:136529930677560006", "url": "", "b": "google:main"}
        with patch.object(G, "fetch", return_value=page(ds_0=[posting("136529930677560006", "Intern")])):
            text, locs, posted = G.read(job)
        self.assertIn("Minimum qualifications", text)
        self.assertEqual((len(locs), posted), (2, "2026-09-14"))
        with patch.object(G, "fetch", return_value=page(ds_0=[], ds_1=[[], None, 0, 20])), self.assertRaises(Gone):
            G.read(job)
        with patch.object(G, "fetch", return_value="<html>"), self.assertRaises(ValueError):
            G.read(job)


if __name__ == "__main__":
    unittest.main()
