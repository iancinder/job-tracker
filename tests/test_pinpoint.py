import json
import unittest
from unittest.mock import patch

from tracker.net import Gone
from tracker.sources import parse_link
from tracker.systems import pinpoint as P

ID, HIDDEN = "2b03cd5d-4a58-48a0-81f4-ea8c8c7bcd2a", "99f73ceb-ca60-4d2f-aac8-c7aef7e85ca6"


def row(jid, title, kind="internship", **loc):
    return dict(title=title, employment_type=kind, path=f"/en/postings/{jid}", description="<p>Do</p>", benefits=None,
                skills_knowledge_expertise="<li>Python</li>", skills_knowledge_expertise_header="Skills", location=loc)


class Pinpoint(unittest.TestCase):
    def poll(self, robots, rows):
        with patch.object(P, "fetch", **robots), patch.object(P, "fetch_json", return_value={"data": rows}):
            return P.poll("acme", "Acme")

    def test_links(self):
        base = "https://acme.pinpointhq.com"
        self.assertEqual(parse_link(f"{base}/en/postings/{ID}?ats=pinpointhq"), ("pinpoint", "acme", ID))
        self.assertEqual(parse_link(f"{base}/postings/{ID}/applications/new"), ("pinpoint", "acme", ID))
        self.assertEqual(parse_link(base), ("pinpoint", "acme", None))
        self.assertIsNone(parse_link("https://www.pinpointhq.com/pricing"))

    def test_poll(self):
        rows = [row(ID, "RF Intern ", name="Redondo Beach ", city="Redondo Beach", province="California"), row(HIDDEN, "Test Intern"),
                row(ID.replace("2", "3"), "Internal Auditor", "full_time")]
        count, [job] = self.poll(dict(return_value=f"User-Agent: *\nDisallow: /admin\nDisallow: /postings/{HIDDEN}\n"), rows)
        self.assertEqual((count, job["title"], job["loc"]), (3, "RF Intern", ["Redondo Beach, California"]))
        self.assertIn("Skills\n<li>Python</li>", job["text"])
        self.assertEqual(f"pinpoint:{parse_link(job['url'])[2]}", job["id"])

    def test_robots(self):
        with self.assertRaisesRegex(RuntimeError, "robots"):
            self.poll(dict(return_value="User-Agent: *\nDisallow: /\n"), [])
        self.assertEqual(self.poll(dict(side_effect=Gone("HTTP 404")), []), (0, []))

    def test_places(self):
        self.assertEqual(P._place(dict(name="Mount Laurel, NJ", city="Mount Laurel", province="New Jersey")), "Mount Laurel, NJ")
        self.assertEqual(P._place(dict(name="Mexico - García", city="Parque", province="Nuevo León")), "Mexico - García")
        self.assertEqual(P._place(dict(name="HQ", city="Austin", province="Texas")), "HQ, Austin, Texas")

    def test_read(self):
        ld = json.dumps({"@type": "JobPosting", "datePosted": "2026-08-26T23:53:51+01:00", "description": "<p>Page</p>"})
        with patch.object(P, "fetch", return_value=f'<script type="application/ld+json">{ld}</script>'):
            self.assertEqual(P.read(dict(url="u", text="Feed")), ("Feed", None, "2026-08-26"))
            self.assertEqual(P.read(dict(url="u"))[0], "<p>Page</p>")
        with patch.object(P, "fetch", return_value="<html>Jobs at Acme</html>"):
            self.assertRaises(RuntimeError, P.read, dict(url="u"))
