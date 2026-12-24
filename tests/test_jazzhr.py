import unittest
from unittest.mock import patch

from tracker import sources as S
from tracker.net import Gone
from tracker.systems import jazzhr as J


def item(jid, slug, title, loc, team):
    return f"""<li class="list-group-item"><h3 class='list-group-item-heading'>
        <a href="https://acme.applytojob.com/apply/{jid}/{slug}">
            {title} </a></h3><ul class='list-inline list-group-item-text'>
        <li><i class='fa fa-map-marker'></i>{loc}</li><li><i class='fa fa-sitemap'></i>{team}</li></ul></li>"""


LIST = f"""<a href="http://acme.applytojob.com/apply/">Home</a><div class='col col-xs-7 jobs-list'><ul class='list-group'>
{item("AAAAAAAAA1", "Electrical-Intern", "Electrical &amp; Controls Intern", "Austin, TX", "Engineering")}
{item("AAAAAAAAA2", "Buyer", "Senior Buyer", "Austin, TX", "ORVT - International")}
{item("AAAAAAAAA3", "Student-Assistant", "Student Engineering Assistant", "Logan, UT", "Co-ops &amp; Internships")}</ul></div>"""
TABLE = """<div id="resumator-job-listings"><table><tr><td class="resumator-job-title-column">
<a href="https://acme.applytojob.com/apply/BBBBBBBBB1/Servo-Intern" class="resumator-job-title-link">Servo Intern</a></td>
<td class="resumator-department-column">HDD R&amp;D</td><td class="resumator-job-location-column">San Jose, CA</td></tr></table></div>"""
EMPTY = "<div class='col col-xs-7 jobs-list'><h2 class='page-title'>There are no open positions at this time.</h2></div>"
CLOSED = "<h1>This account is no longer active. <a href='https://info.jazzhr.com/job-seekers.html'>Learn more</a></h1>"
POSTING = """<script type="application/ld+json">{"@type": "Organization"}</script><script type="application/ld+json">
{"@type": "JobPosting", "description": "<p>Build\tboards<\\/p>", "datePosted": "2026-12-10",
 "jobLocation": {"address": {"addressLocality": "Austin", "addressRegion": "TX", "postalCode": ""}}}</script>"""
PLAIN = """<div title="Location"><i class='fa fa-map-marker'></i>Houston, TX</div>
<div class='col description' id="job-description"><div>Wire <b>panels</b></div></div>
<div class="resumator-mobile-apply-wrapper mobile">Apply</div>"""


def with_page(page, call, *args):
    with patch.object(J, "fetch", return_value=page):
        return call(*args)


class JazzHR(unittest.TestCase):
    def test_links(self):
        self.assertEqual(S.parse_link("http://acme.applytojob.com/apply/AAAAAAAAA1/Electrical-Intern?source=x"), ("jazzhr", "acme", "AAAAAAAAA1"))
        self.assertEqual(S.parse_link("https://acme.applytojob.com/apply"), ("jazzhr", "acme", None))
        self.assertEqual(S.parse_link("https://acme.applytojob.com/apply/jobs"), ("jazzhr", "acme", None))
        self.assertIsNone(S.parse_link("https://www.applytojob.com/"))

    def test_standard_list(self):
        count, jobs = with_page(LIST, J.poll, "acme", "Acme")
        self.assertEqual(count, 3)
        self.assertEqual([j["title"] for j in jobs], ["Electrical & Controls Intern", "Student Engineering Assistant"])
        self.assertEqual([j["loc"] for j in jobs], [["Austin, TX"], ["Logan, UT"]])
        for j in jobs:
            self.assertEqual(j["id"], "jazzhr:" + S.parse_link(j["url"])[2])

    def test_older_table(self):
        count, jobs = with_page(TABLE, J.poll, "acme", "Acme")
        self.assertEqual((count, jobs[0]["id"], jobs[0]["loc"]), (1, "jazzhr:BBBBBBBBB1", ["San Jose, CA"]))

    def test_no_jobs(self):
        self.assertEqual(with_page(EMPTY, J.poll, "acme", "Acme"), (0, []))
        with self.assertRaises(Gone):
            with_page(CLOSED, J.poll, "acme", "Acme")
        with self.assertRaises(ValueError):
            with_page("<html>Please verify you are human</html>", J.poll, "acme", "Acme")

    def test_read(self):
        job = dict(url="https://acme.applytojob.com/apply/AAAAAAAAA1/x", loc=[])
        self.assertEqual(with_page(POSTING, J.read, job), ("<p>Build\tboards</p>", ["Austin, TX"], "2026-12-10"))
        text, loc, posted = with_page(PLAIN, J.read, job)
        self.assertIn("panels", text)
        self.assertNotIn("Apply", text)
        self.assertEqual((loc, posted), (["Houston, TX"], ""))
        with self.assertRaises(ValueError):
            with_page("<html>Please verify you are human</html>", J.read, job)


if __name__ == "__main__":
    unittest.main()
