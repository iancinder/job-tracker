import unittest
from unittest.mock import patch

from tracker import sources as S
from tracker.net import Gone
from tracker.systems import successfactors as M

HEAD = '<?xml version="1.0"?><rss version="2.0" xmlns:g="http://base.google.com/ns/1.0"><channel><title>Jobs</title>'


def item(jid, title, loc, kind="Engineering"):
    return (f"<item><title>{title} ({loc})</title><description><![CDATA[&lt;p&gt;Pursuing a BS in {title}&lt;/p&gt;]]></description>"
            f"<link>https://jobs.acme.com/job/X-{jid}/{jid}/</link><g:id>{jid}</g:id><g:employer>Acme Inc</g:employer>"
            f"<g:job_function>{kind}</g:job_function><g:location>{loc}</g:location></item>")


def poll(*items, end="</channel></rss>"):
    with patch.object(M, "fetch", return_value=HEAD + "".join(items) + end):
        return M.poll("jobs.acme.com", "Acme")


class Links(unittest.TestCase):
    def test_job_links(self):
        for path in ("job/Austin-R&D-Intern-TX/1421670100/?ats=successfactors", "Brand/job/Austin-R%26D-Intern-TX/1421670100"):
            self.assertEqual(S.parse_link(f"https://jobs.acme.com/{path}"), ("successfactors", "jobs.acme.com", "1421670100"))

    def test_company_links(self):
        for path in ("search/?createNewAlert=false&q=intern", "go/Students/8511400/", "googlefeed.xml", "job/Co-op-(JUNE)/154820-en_US/"):
            self.assertEqual(S.parse_link(f"https://jobs.acme.com/{path}"), ("successfactors", "jobs.acme.com", None))

    def test_other_systems(self):
        for url in ("https://jobs.acme.com/search/?q=intern", "https://acme.com/jobs/1421670100/", "https://acme.com/job/austin/intern/185/90000001",
                    "https://acme.com/job/intern/12345", "https://careers.gulfstream.com/job/Savannah-Intern-GA/1417869000/"):
            self.assertIsNone(S.parse_link(url), url)


class Poll(unittest.TestCase):
    def test_jobs(self):
        n, jobs = poll(item(1, "R&amp;D Intern", "Austin, TX, US, 78701"), item(2, "Internal Auditor", "Austin, TX, US", "Internal Audit"),
                       item(3, "Software - Summer 2027", "McKinney, TX, US", "Internship"), item(4, "Design Co-Op", "Thornhill, ON, CA, L3T 7W8"))
        self.assertEqual((n, [j["id"] for j in jobs]), (4, ["successfactors:1", "successfactors:3"]))
        self.assertEqual((jobs[0]["title"], jobs[0]["loc"], jobs[0]["text"]),
                         ("R&D Intern", ["Austin, TX, United States"], "<p>Pursuing a BS in R&D Intern</p>"))

    def test_empty_board_is_fine_but_anything_else_is_an_error(self):
        self.assertEqual(poll(), (0, []))
        for end in ("", "<item><title>cut"):
            with self.assertRaises(RuntimeError):
                poll(item(1, "Intern", "Austin, TX, US"), end=end)
        with patch.object(M, "fetch", return_value="<html>Are you human?</html>"), self.assertRaises(RuntimeError):
            M.poll("jobs.acme.com", "")

    def test_places(self):
        for loc, want in {"Pune, IN": None, "Bloomington, IN, US": "Bloomington, IN, United States", "Montgomery, AL": "Montgomery, AL",
                          "Rockford, IL, Rockford, 61104": "Rockford, IL, Rockford", "Osaka, 27, JP, 559-0026": None, "Leeds, GB LS16 6QY": None,
                          "US, Remote": "Remote, United States", "Houston, Texas, United States, 77002": "Houston, Texas, United States",
                          "Fort McMurray, AB, CA, -": None, "SG": None, "Austin, TX": "Austin, TX", "": ""}.items():
            self.assertEqual(M.place(loc), want, loc)


class Read(unittest.TestCase):
    def read(self, page):
        with patch.object(M, "fetch", return_value=page):
            return M.read(dict(url="https://jobs.acme.com/job/X/1421670100/"))

    def test_open(self):
        text, locs, day = self.read('<div itemtype="http://schema.org/JobPosting"><meta itemprop="datePosted" content="Fri Dec 18 08:00:00 UTC 2026">'
                                    '<div class="jobDisplay"><span class="jobGeoLocation">Austin, TX, US, 78701 </span><script>x()</script>Build radios'
                                    '</div></div><div id="footer">Privacy</div>')
        self.assertEqual((locs, day), (["Austin, TX, United States"], "2026-12-18"))
        self.assertIn("Build radios", text)
        self.assertNotRegex(text, "Privacy|x\\(\\)")

    def test_newer_layout(self):
        page = 'schema.org/JobPosting"><span class="l">Posting Start Date: </span> <span>{}</span>'
        self.assertEqual(self.read(page.format("9/23/26"))[1:], (None, "2026-09-23"))
        self.assertEqual(self.read(page.format("18/11/2026"))[2], "")

    def test_closed(self):
        for words in ("Sorry, this position has been filled.", "You can&#39;t view this job because it's not available at this time.",
                      "This job is currently unposted."):
            with self.assertRaises(Gone):
                self.read(f'<div class="jobDisplay">{words}</div><div id="footer">')

    def test_unclear_is_not_closed(self):
        for page in ("<h1>Access denied: no longer allowed</h1>", '<div class="jobDisplay">This page is for employees. Please login.</div>',
                     '<div class="jobDisplay">Please login.</div><div id="footer">no longer</div>'):
            with self.assertRaises(RuntimeError):
                self.read(page)


if __name__ == "__main__":
    unittest.main()
