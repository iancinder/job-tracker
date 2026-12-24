import unittest
from datetime import date
from unittest.mock import patch

from tracker.classify import area_of, classify, graduation, is_intern, past, place, region, terms, title_screen
from tracker.main import same_firm
from tracker.sources import parse_link, read_detail, req_id

TODAY = date(2026, 12, 23)


def run(title, loc=("Austin, TX",), text="", company="Acme"):
    return classify(dict(title=title, loc=list(loc), company=company), text, TODAY)


class Titles(unittest.TestCase):
    def test_intern(self):
        for t in ("Firmware Intern", "EE Co-op", "2027 Internships", "Hardware Engineer Coop"):
            self.assertTrue(is_intern(t), t)
        for t in ("Internal Tools Engineer", "International Sales", "Intern Program Manager", "Senior Engineer"):
            self.assertFalse(is_intern(t), t)

    def test_tiers(self):
        for t, area, tier in [
            ("Embedded Software Engineer Intern", "Embedded / firmware", "strong"),
            ("Guidance, Navigation, & Control Engineer Intern", "Controls / GNC", "strong"),
            ("Power Systems Engineering Intern", "Power / energy", "strong"),
            ("Software Engineer Intern", "Software", "realistic"),
            ("ASIC Design Intern", "Chip design", "long"),
            ("Engineering Intern", "General engineering", "realistic"),
        ]:
            self.assertEqual(area_of(t), (area, tier), t)
        self.assertEqual(run("Software Engineer Intern", company="Palantir")["tier"], "long")

    def test_screen(self):
        bad = {"Marketing Intern": "Not an engineering role", "Hardware Sourcing Intern": "Not an engineering role",
               "Internal Controls Intern": "Not an engineering role", "PhD Research Intern": "Graduate students only",
               "Civil Engineering Intern": "Different discipline"}
        for t, why in bad.items():
            self.assertEqual(title_screen(t, ["Austin, TX"]), why, t)
        for t in ("Sales Engineer Intern", "HBM Platform Architecture Intern", "Electrical Engineering Intern, BS/MS",
                  "Undergraduate/Graduate Hardware Intern"):
            self.assertIsNone(title_screen(t, ["Austin, TX"]), t)


    def test_regressions(self):
        for t in ("Control Law Associate Intern", "Summer 2027 Internship/Co-op", "Internships (Summer 2027) - General Interest"):
            self.assertIsNone(title_screen(t, ["Austin, TX"]), t)
        self.assertNotEqual(area_of("Fire Protection Engineer Intern")[0], "Power / energy")
        self.assertIsNotNone(title_screen("Law Clerk Intern", ["Austin, TX"]))
        self.assertTrue(same_firm("ambiq", "ambiqmicro"))
        self.assertFalse(same_firm("apex", "ambiq"))


class Places(unittest.TestCase):
    def test_place(self):
        for s in ("Austin, TX", "Albuquerque, New Mexico", "Indianapolis, IN", "Dublin, OH", "Vancouver, WA",
                  "US, CA, Santa Clara", "Remote (United States)", "Paris, TX", "Wilmington, DE"):
            self.assertEqual(place(s), "us", s)
        for s in ("Toronto, CAN", "Bengaluru, IN", "Munich, DE", "Mexico City, Mexico", "Shanghai", "London, UK"):
            self.assertEqual(place(s), "foreign", s)
        self.assertEqual(place("Flexible - Any Site"), "unknown")
        self.assertEqual(region(["London, UK", "Austin, TX"]), "us")

    def test_real_strings(self):
        """Copied from collected jobs; the country was checked on the employer's page where there was doubt."""
        for s in ("CHN - WUHAN", "SGP - Woodlands", "Treviso,ITA", "Seneffe (BEL)", "GBR -Stansted", "CN Nantong",
                  "IT-FI-FLORENCE-VIA PERFETTI RICASOLI 78", "HK.Kowloon_Harbour City", "SG.50 Cuscaden Road.HPL House",
                  "Emmen, NL", "CH - Adliswil", "Sparwood, BC", "Rexdale, Ontario", "Ontario", "CA | BC | Victoria - 1515 Douglas Street",
                  "CA - Edmonton - Office", "IN - Bangalore", "IL - Petah Tikva", "DE-CELLE-BAKER-HUGHES-STRASSE 1",
                  "CO - MEDELLIN II GLOBAL BUSINESS SERVICES-GBS (COMEL)", "PA - Panama City, Panama", "AZ - Baku, Azerbaijan",
                  "MA - Casablanca, Morocco", "Tijuana, Baja California", "London OR Brussels", "Beirut, Lebanon", "Cardiff, Wales", "Luanda, Angola",
                  "800 RUE DE LA GAUCHETIÈRE O, SUITE 4021:MONTRÉAL", "United Kingdom, Edinburgh, SC, Freer", "Basel", "无锡"):
            self.assertEqual(place(s), "foreign", s)
        for s in ("IN - Lebanon", "PA - Lebanon", "FL - Lake Wales", "FL, Panama City", "OH-Dublin-Cardinal Place", "GA - Athens",
                  "CA-Ontario-Med Prod #4551", "IN - Alexandria", "MI - Holland", "FL - Melbourne", "London, NYC", "SF", "Minneapolis",
                  "Peachtree City", "HQ_Louisville", "CINCINNATI GENERAL OFFICES", "Flexible - Any SpaceX Site", "MA - Belmont",
                  "US-LA-BROUSSARD-1046 ALLIER ROAD", "US PA Lock Haven", "Hillsboro", "Waltham Office (POST)", "SC - Florence"):
            self.assertEqual(place(s), "us", s)
        # Same name in several countries, or no place at all: keep it until the posting gives a country.
        for s in ("Remote", "Moscow", "Belleville", "Newcastle - Bank", "Beaver Valley", "7 E Redwood St", ""):
            self.assertEqual(place(s), "unknown", s)

    def test_towns_after_a_foreign_main_location(self):
        self.assertEqual(region(["Kronberg, Germany", "Crailsheim", "Euskirchen"]), "foreign")
        self.assertEqual(region(["Kronberg, Germany", "Crailsheim", "Austin, TX"]), "us")
        self.assertEqual(region(["London, UK", "Remote"]), "unknown")
        self.assertEqual(region(["Batavia", "London, UK"]), "unknown")

    def test_city_shared_with_a_state(self):
        for s in ("Warsaw, IN", "Geneva, IL", "Dublin, CA", "Lebanon, NH", "Angola, IN", "Milan, MI", "Moscow, ID"):
            self.assertEqual(place(s), "us", s)

    def test_country_from_posting(self):
        def locs(country, first, *more):
            info = dict(jobPostingInfo=dict(country=dict(descriptor=country), location=first, additionalLocations=list(more)))
            with patch("tracker.sources.fetch_json", return_value=info):
                return read_detail(dict(detail="x", loc=[]))[1]
        self.assertEqual(region(locs("Russian Federation", "Moscow")), "foreign")
        self.assertEqual(region(locs("United States of America", "Beaver Valley")), "us")
        self.assertEqual(region(locs("United States of America", "Batavia", "Aurora")), "us")
        self.assertEqual(region(locs("Netherlands", "Son", "Austin, TX")), "us")


class Dates(unittest.TestCase):
    def test_terms(self):
        self.assertEqual(terms("Intern (Winter/Spring 2027)"), ["Winter 2027", "Spring 2027"])
        self.assertEqual(terms("2027 Summer Intern"), ["Summer 2027"])
        self.assertTrue(past("Summer 2026", TODAY))
        self.assertFalse(past("Winter 2027", TODAY))
        self.assertIn("Past term", run("Firmware Intern Summer 2026")["why"])
        self.assertNotIn("why", run("Firmware Intern Summer 2027"))

    def test_graduation(self):
        for s in ("Graduating between December 2027 and June 2028", "Expected graduation date of December 2027 or later",
                  "Must graduate after August 2027", "Graduating no later than 2029", "No year, graduating soon",
                  "Spring 2027 graduates are not eligible for this program", "High school graduation in 2025"):
            self.assertTrue(graduation(s)[0], s)
        for s in ("Must be graduating in 2027", "Graduating Fall 2026 or Spring 2027", "Graduation date of 2029 or later"):
            self.assertFalse(graduation(s)[0], s)

    def test_degree(self):
        self.assertIn("why", run("ML Research Intern", text="Currently pursuing a PhD in computer science"))
        self.assertNotIn("why", run("ML Intern", text="Currently pursuing a Bachelor's or Master's in CS"))


class Links(unittest.TestCase):
    def test_links(self):
        self.assertEqual(parse_link("https://boards.greenhouse.io/neuralink/jobs/123?gh_jid=123"), ("greenhouse", "neuralink", "123"))
        self.assertEqual(parse_link("https://careers.formlabs.com/job/8/apply/?gh_jid=8"), ("greenhouse", None, "8"))
        self.assertEqual(parse_link("https://jobs.ashbyhq.com/base-power/ab-c/application?embed=true"), ("ashby", "base-power", "ab-c"))
        self.assertEqual(parse_link("https://nvidia.wd5.myworkdayjobs.com/en-US/Ext/job/Austin/GPU_JR20-1"), ("workday", "nvidia/wd5/Ext", "nvidia/JR20"))
        self.assertIsNone(parse_link("https://www.linkedin.com/jobs/view/1"))
        self.assertEqual(req_id("GPU-Compiler-Intern_JR2029779"), "JR2029779")


if __name__ == "__main__":
    unittest.main()
