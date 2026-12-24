import unittest
from unittest.mock import patch

from tracker.systems import gem


class Gem(unittest.TestCase):
    def test_parse(self):
        self.assertEqual(gem.parse("jobs.gem.com", ["acme", "am9_-X", "application"], {}, ""), ("acme", "am9_-X"))
        self.assertEqual(gem.parse("jobs.gem.com", ["acme"], {}, ""), ("acme", None))
        self.assertIsNone(gem.parse("www.gem.com", ["jobs"], {}, ""))

    def test_poll(self):
        def job(jid, title, kind, offices):
            return dict(id=jid, title=title, employment_type=kind, content="<p>Hi</p>", absolute_url=f"https://jobs.gem.com/acme/{jid}",
                        first_published_at="2026-10-23T00:36:12Z", location={"name": "Austin, United States"},
                        offices=[{"location": {"name": o}} for o in offices])
        rows = [job("aB1", "\u200bFirmware Intern", "full_time", ["Austin, United States", "Reno, United States"]),
                job("aB2", "Hardware, Summer 2027", "internship", []),
                job("aB3", "International Sales", "full_time", [])]
        with patch.object(gem, "fetch_json", return_value=rows):
            count, jobs = gem.poll("acme", None)
        self.assertEqual((count, [j["id"] for j in jobs]), (3, ["gem:aB1", "gem:aB2"]))
        self.assertEqual(jobs[0], dict(id="gem:aB1", title="Firmware Intern", company="acme", posted="2026-10-23", text="<p>Hi</p>",
                                       loc=["Austin, United States", "Reno, United States"], url="https://jobs.gem.com/acme/aB1"))
        self.assertEqual(jobs[1]["loc"], ["Austin, United States"])


if __name__ == "__main__":
    unittest.main()
