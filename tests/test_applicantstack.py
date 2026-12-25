import unittest
from unittest.mock import patch

from tracker.net import Gone
from tracker.systems import applicantstack

URL = "https://dashiell.applicantstack.com/x/detail/"
HEADS = "".join(f'<th class="sortable" onclick="dosort({n})">{h}</th>' for n, h in enumerate(("Title", "Department", "Location")))


def page(rows, shown):
    body = "".join(f'<tr class="oddrow"><td class=""><a href="{URL}{i}">{t}</a></td><td class="">Engineering</td><td class="">{p}</td></tr>'
                   for i, t, p in rows)
    return f'<table id="data-table"><thead><tr>{HEADS}</tr></thead><tbody>{body}</tbody></table><div class="tablepager">Showing {shown} | <b>1</b></div>'


ONE = page([("a2jsjjnimp8z", "Electrical Engineering Intern", "Houston, TX"), ("a2jsjjn3wctj", "Internal Auditor", "Houston, TX")], "1 - 2 of 3")
TWO = page([("a2jsjjncqi8a", "R&amp;D Co-op", "")], "3 - 3 of 3")
OLD = """<div class="aspagination"">Results 1 - 2 of 2</div><table><tr><td class="asheader"><a href="javascript:dosort(1)">TITLE</a></td>
<td class="asheader"><a href="javascript:dosort(2)">LOCATION</a></td></tr>
<tr class="asrow asoddrow"><td><a href="https://ws.applicantstack.com/x/detail/a2xw2ed85al5">2027 Summer Internship</a></td><td>Olive Branch, MS</td></tr>
<tr class="asrow"><td><a href="https://ws.applicantstack.com/x/detail/a2xw2ed36shg">Warehouse Lead</a></td><td>Dayton, NJ</td></tr></table>"""
DETAIL = r"""<script type="application/ld+json">
{"@type":"JobPosting","datePosted":"2026-08-12T14:16:45-04:00","description":"<p>Relay settings<\/p>","jobLocation":{"@type":"Place",
"address":{"addressCountry":"United States","addressRegion":"TN","addressLocality":"Knoxville"}},"title":"Electrical Engineering Intern"}
</script>"""


class ApplicantStack(unittest.TestCase):
    def test_parse(self):
        def parse(host, *parts):
            return applicantstack.parse(host, list(parts), {}, "")
        self.assertEqual(parse("dashiell.applicantstack.com", "x", "detail", "a2jsjjnimp8z"), ("dashiell", "a2jsjjnimp8z"))
        self.assertEqual(parse("amewas.applicantstack.com", "x", "detail", "a2hcrhcy0s2t", "aa1g"), ("amewas", "a2hcrhcy0s2t"))
        self.assertEqual(parse("dashiell.applicantstack.com", "x", "openings"), ("dashiell", None))
        self.assertIsNone(parse("www.applicantstack.com", "x"))
        self.assertIsNone(parse("applicantstack.com"))

    def poll(self, *pages):
        with patch.object(applicantstack, "fetch", side_effect=pages) as fetch, patch.dict(applicantstack.GAPS):
            result = applicantstack.poll("dashiell", "Dashiell")
            self.assertEqual(applicantstack.GAPS["dashiell.applicantstack.com"], 5)
        return result, [c[0][0] for c in fetch.call_args_list]

    def test_poll_reads_every_page(self):
        (count, jobs), urls = self.poll(ONE, TWO)
        self.assertEqual(urls, ["https://dashiell.applicantstack.com/x/openings", "https://dashiell.applicantstack.com/x/openings?pge=2"])
        self.assertEqual(count, 3)
        self.assertEqual(jobs[0], dict(id="applicantstack:a2jsjjnimp8z", title="Electrical Engineering Intern", company="Dashiell",
                                       loc=["Houston, TX"], url=URL + "a2jsjjnimp8z", posted="", detail=URL + "a2jsjjnimp8z"))
        self.assertEqual((jobs[1]["title"], jobs[1]["loc"]), ("R&D Co-op", []))

    def test_poll_older_template(self):
        (count, jobs), _ = self.poll(OLD)
        self.assertEqual((count, [(j["title"], j["loc"]) for j in jobs]), (2, [("2027 Summer Internship", ["Olive Branch, MS"])]))

    def test_poll_empty_closed_short_or_strange(self):
        self.assertEqual(self.poll("<td>Sorry, but there are no current job openings at this time.</td>")[0], (0, []))
        for text, error in (("The job board you are looking for no longer exists.", Gone), ("<h1>Welcome</h1>", ValueError),
                            (ONE.replace("of 3", "of 2").replace("a2jsjjn3wctj", "a2jsjjnimp8z"), ValueError)):
            with self.assertRaises(error):
                self.poll(text)

    def test_read(self):
        job = dict(id="applicantstack:a2jsjjnimp8z", url=URL + "a2jsjjnimp8z", loc=[])
        with patch.dict(applicantstack.GAPS):
            with patch.object(applicantstack, "fetch", return_value=DETAIL):
                self.assertEqual(applicantstack.read(job), ("<p>Relay settings</p>", ["Knoxville, TN, United States"], "2026-08-12"))
                self.assertIsNone(applicantstack.read({**job, "loc": ["Houston, TX"]})[1])
            with patch.object(applicantstack, "fetch", return_value="<h1>Hello</h1>"):
                self.assertRaises(ValueError, applicantstack.read, job)
            with patch.object(applicantstack, "fetch", side_effect=Gone("HTTP 404")):
                self.assertRaises(Gone, applicantstack.read, job)


if __name__ == "__main__":
    unittest.main()
