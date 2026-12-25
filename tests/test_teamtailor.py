import unittest
from unittest.mock import patch

from tracker.systems import teamtailor


def item(number, title, name, city, country, remote="none"):
    return f"""<item><title>{title}</title><description>&lt;p&gt;Firmware in C\x0b&lt;/p&gt;</description>
<pubDate>Fri, 11 Dec 2026 02:11:16 -0700</pubDate><link>https://jobs.acme.com/jobs/{number}-x</link><remoteStatus>{remote}</remoteStatus>
<tt:locations><tt:location><tt:name>{name}</tt:name><tt:city>{city}</tt:city><tt:country>{country}</tt:country></tt:location></tt:locations></item>"""


def feed(*items):
    return ('<?xml version="1.0" encoding="UTF-8"?>\n<rss version="2.0" xmlns:tt="https://teamtailor.com/locations"><channel><title>Acme</title>'
            + "".join(items) + "</channel></rss>")


INTERN = item(8871193, "Embedded System Engineer Intern", "Salt Lake City", "Holladay", "United States")
OTHER = item(8147892, "Controls Engineer", "HQ", "Austin", "United States")


class Teamtailor(unittest.TestCase):
    def test_parse(self):
        def parse(host, *parts):
            return teamtailor.parse(host, list(parts), {}, "")
        self.assertEqual(parse("passivelogic.teamtailor.com", "jobs", "8871193-embedded"), ("passivelogic", "8871193"))
        self.assertEqual(parse("passivelogic.teamtailor.com", "en-US", "jobs", "8871193-embedded"), ("passivelogic", "8871193"))
        self.assertEqual(parse("tpc.na.teamtailor.com", "jobs", "714970-ee-co-op"), ("tpc.na", "na-714970"))
        self.assertEqual(parse("tpc.na.teamtailor.com", "jobs"), ("tpc.na", None))
        self.assertEqual(parse("passivelogic.teamtailor.com"), ("passivelogic", None))
        self.assertIsNone(parse("www.teamtailor.com", "en"))
        self.assertIsNone(parse("teamtailor.com"))

    def test_poll(self):
        with patch.object(teamtailor, "fetch", return_value=feed(INTERN, OTHER)):
            count, jobs = teamtailor.poll("acme", "Acme")
        self.assertEqual((count, len(jobs)), (2, 1))
        self.assertEqual(jobs[0], dict(id="teamtailor:8871193", title="Embedded System Engineer Intern", company="Acme", posted="2026-12-11",
                                       loc=["Holladay, United States"], url="https://jobs.acme.com/jobs/8871193-x", text="<p>Firmware in C</p>"))

    def test_poll_places_pages_and_region(self):
        first = feed(item(1, "EE Co-Op", "Austin, TX", "Austin", "United States"), item(2, "Intern", "", "", "", "fully"))
        with patch.object(teamtailor, "SIZE", 2), patch.object(teamtailor, "fetch", side_effect=[first, feed(INTERN)]) as fetch:
            count, jobs = teamtailor.poll("acme.na", "Acme")
        self.assertIn("offset=2", fetch.call_args[0][0])
        self.assertEqual((count, [j["id"] for j in jobs]), (3, ["teamtailor:na-1", "teamtailor:na-2", "teamtailor:na-8871193"]))
        self.assertEqual([j["loc"] for j in jobs[:2]], [["Austin, TX, United States"], ["Remote"]])

    def test_poll_empty_or_not_a_feed(self):
        with patch.object(teamtailor, "fetch", return_value=feed()):
            self.assertEqual(teamtailor.poll("acme", "Acme"), (0, []))
        with patch.object(teamtailor, "fetch", return_value="<!DOCTYPE html><html></html>"):
            self.assertRaises(ValueError, teamtailor.poll, "acme", "Acme")


if __name__ == "__main__":
    unittest.main()
