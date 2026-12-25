import unittest
from unittest.mock import patch

from tracker.classify import region
from tracker.net import Gone
from tracker.sources import parse_link
from tracker.systems import taleo, taleo_be

COLUMNS = {  # each site orders its columns its own way
    "acme": (0, [1], ["Electrical Engineering Intern (Summer 2027)", '["US-Maryland-Hunt Valley", "Multiple Locations"]', "12/07/2026"]),
    "lab": (1, [], ["108050", "Mechanical Engineering Co-op", "Dec 18, 2026"]),
}


def search(site, pages=1, **extra):
    at, places, cells = COLUMNS[site]
    asked = []

    def fetch_json(url, body, headers):
        asked.append((url, body["fieldData"]["fields"]["KEYWORD"], body["pageNo"], headers))
        rows = [dict(contestNo="260007U1", column=cells, linkedColumn=at, locationsColumns=places),
                dict(contestNo="9", column=[x.replace("Intern", "Internal").replace("Co-op", "Lead") for x in cells], linkedColumn=at, locationsColumns=places)]
        return dict(requisitionList=rows, pagingData=dict(pageSize=25, totalCount=25 * pages)) | extra
    return asked, fetch_json


class Taleo(unittest.TestCase):
    def poll(self, site, page="portalNo: '814',", **kw):
        self.asked, fake = search(site, **kw)
        with patch.object(taleo, "fetch", return_value=page), patch.object(taleo, "fetch_json", fake):
            return taleo.poll(f"{site}/ext", "Acme")

    def test_links(self):
        self.assertEqual(parse_link("https://textron.taleo.net/careersection/Textron/jobdetail.ftl?job=346597&lang=en"), ("taleo", "textron/textron", "textron/346597"))
        self.assertEqual(parse_link("https://lbl.taleo.net/careersection/5/jobsearch.ftl?lang=en"), ("taleo", "lbl/5", None))
        self.assertIsNone(parse_link("https://lbl.taleo.net/"))

    def test_poll(self):
        count, jobs = self.poll("acme")
        self.assertEqual((count, len(jobs), len(self.asked)), (2, 1, 3))
        self.assertEqual(jobs[0]["loc"], ["Hunt Valley, Maryland, US"])
        self.assertEqual(jobs[0]["posted"], "2026-12-07")
        self.assertEqual("taleo:" + parse_link(jobs[0]["url"])[2], jobs[0]["id"])
        self.assertIn("portal=814", self.asked[0][0])
        self.assertEqual(self.asked[0][3], {"tz": "GMT-06:00"})
        _, jobs = self.poll("lab", page="custom design", pages=9)
        self.assertEqual((jobs[0]["title"], jobs[0]["loc"], jobs[0]["posted"]), ("Mechanical Engineering Co-op", [], "2026-12-18"))
        self.assertIn(f"portal={taleo.DEFAULT_PORTAL}", self.asked[0][0])
        self.assertEqual(len(self.asked), 3 * taleo.PAGES)

    def test_no_public_search(self):
        for extra in (dict(careerSectionUnAvailable=True), dict(requisitionList=None),
                      dict(requisitionList=[dict(contestNo="1", column=[], linkedColumn=0, locationsColumns=[])])):
            with self.assertRaises(RuntimeError):
                self.poll("acme", **extra)

    def test_places(self):
        for raw, want, where in (("CA-Quebec-Mirabel", "Mirabel, Quebec, Canada", "foreign"), ("CA-Los Angeles", "Los Angeles, CA", "us"),
                                 ("OH-Fairfield", "Fairfield, OH", "us"), ("United States-Austin", "Austin, United States", "us"),
                                 ("USA-LA-Baton Rouge", "Baton Rouge, LA, USA", "us"), ("US-North Carolina-Winston-Salem", "Winston-Salem, North Carolina, US", "us"),
                                 ("United Kingdom-Southampton", "Southampton, United Kingdom", "foreign")):
            self.assertEqual(taleo.place(raw), want)
            self.assertEqual(region([want]), where, want)

    def test_read(self):
        page = ("api.fillList('requisitionDescriptionInterface', 'descRequisition', ['1','true','!*!%3Cp%3EIt\\'s 100%25 paid%5C: design circuits%3C/p%3E',"
                "'!*!%3Cp%3EIt\\'s 100%25 paid%5C: design circuits%3C/p%3E','US-Texas-Austin']);")
        job = dict(url="u", loc=[])
        with patch.object(taleo, "fetch", return_value=page):
            text, loc, _ = taleo.read(job)
            self.assertEqual(text, "<p>It's 100% paid: design circuits</p>\nUS-Texas-Austin")
            self.assertEqual(loc, ["Austin, Texas, US"])
            self.assertIsNone(taleo.read(dict(url="u", loc=["Dallas, TX"]))[1])
        page = '<a href="/x/location-only?location_id=1">\n Seattle, Washington, United States\n</a><div id="description_box" class="b"><p>Design power systems</p></div><div class="footer">x'
        with patch.object(taleo, "fetch", return_value=page):
            self.assertEqual(taleo.read(job)[:2], ("<p>Design power systems</p></div>", ["Seattle, Washington, United States"]))
        with patch.object(taleo, "fetch", return_value='<form action="unavailablerequisition.ftl">'), self.assertRaises(Gone):
            taleo.read(job)
        with patch.object(taleo, "fetch", return_value="Come back soon"), self.assertRaises(RuntimeError):
            taleo.read(job)


ITEM = """<item><title>%s</title><link>https://phg.tbe.taleo.net/phg04/ats/careers/requisition.jsp?org=ACME&amp;cws=43&amp;rid=%d</link>
<description>plain</description><pubDate>Thu, 17 Dec 2026 14:38:52 GMT</pubDate><taleo:location>%s</taleo:location>
<taleo:locationCountry>US</taleo:locationCountry><taleo:locationState>US-WV</taleo:locationState><taleo:locationCity>Bridgeport</taleo:locationCity>
<taleo:html-description>&lt;p&gt;Radar &amp;amp; RF&lt;/p&gt;</taleo:html-description></item>"""


class BusinessEdition(unittest.TestCase):
    def test_links(self):
        link = "https://phf.tbe.taleo.net/phf02/ats/careers/v2/viewRequisition?org=COSTCO&amp=&cws=41&rid=11053"
        self.assertEqual(parse_link(link), ("taleo_be", "phf02/COSTCO/41", "COSTCO/11053"))
        self.assertEqual(parse_link(link.rsplit("&", 1)[0])[2], None)
        self.assertIsNone(parse_link("https://tbe.taleo.net/login/index.html"))

    def test_poll(self):
        feed = '<?xml version="1.0"?><rss>' + ITEM % ("R&amp;D Intern", 7, "Bridgeport, WV") + ITEM % ("Student Intern", 8, "51 Inman Street") + ITEM % ("Internal Auditor", 9, "")
        with patch.object(taleo_be, "fetch", return_value=feed):
            count, jobs = taleo_be.poll("phg04/ACME/43", "Acme")
        self.assertEqual((count, len(jobs)), (3, 2))
        self.assertEqual((jobs[0]["title"], jobs[0]["loc"], jobs[0]["posted"], jobs[0]["text"]), ("R&D Intern", ["Bridgeport, WV, US"], "2026-12-17", "<p>Radar &amp; RF</p>"))
        self.assertEqual(jobs[1]["loc"], ["51 Inman Street, Bridgeport, WV, US"])
        self.assertEqual("taleo_be:" + parse_link(jobs[0]["url"])[2], jobs[0]["id"])

    def test_closed_site_is_an_error(self):
        for page in ("<!DOCTYPE HTML><title>Come Back Soon", "<rss><item><title>Intern"):
            with patch.object(taleo_be, "fetch", return_value=page), self.assertRaises(RuntimeError):
                taleo_be.poll("phg04/ACME/43", "Acme")

    def test_last_day_to_apply_is_not_a_posting_date(self):
        self.assertEqual(taleo.posted(["Chicago", "01/08/2199"]), "")
        self.assertEqual(taleo.posted(["01/08/2199", "12/07/2026"]), "2026-12-07")


if __name__ == "__main__":
    unittest.main()
