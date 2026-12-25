import time
import unittest
from datetime import date
from unittest.mock import patch

from tracker.classify import area_of, classify, graduate_only, graduation, is_intern, past, place, region, terms, title_screen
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

    def test_areas(self):
        for t, area in [
            ("Embedded Software Engineer Intern", "Embedded / firmware"),
            ("Guidance, Navigation, & Control Engineer Intern", "Controls / GNC"),
            ("Power Systems Engineering Intern", "Power / energy"),
            ("Software Engineer Intern", "Software"),
            ("ASIC Design Intern", "Chip design"),
            ("Engineering Intern", "General engineering"),
        ]:
            self.assertEqual(area_of(t), area, t)

    def test_ranking(self):
        """Tiers as postings with these titles were graded."""
        for tier, titles in dict(
                strong=("Embedded Software Engineer Intern", "Controls Engineering Intern", "Power Systems Engineering Intern",
                        "Electrical Engineering Intern", "Robotics Controls Intern"),
                realistic=("Hardware Engineering Intern", "Systems Engineer Intern", "Product Test Engineering Intern"),
                long=("ASIC Design Intern", "RF Power Amplifier Design Intern", "Electrical Technician Intern", "Mechanical Engineering Intern",
                      "Energy Storage Product Management Intern", "Robotic Process Automation Intern")).items():
            for t in titles:
                self.assertEqual((t, run(t)["tier"]), (t, tier))
        self.assertLess(run("Firmware Intern", company="Tesla")["fit"], run("Firmware Intern")["fit"])
        fits = "Pursuing a BS in electrical engineering. Embedded C, PID control, I2C and an oscilloscope."
        self.assertGreater(run("Engineering Intern", text=fits)["fit"], run("Engineering Intern", text="Pursuing a BS in civil engineering.")["fit"])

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


    def test_wrongly_hidden_before(self):
        for t in ("Application Development Intern", "RFIC Design Intern", "Digital Twin Development Intern", "DERMS Co-Op/Intern", "Failure Analysis Intern",
                  "Air Traffic Control Systems Intern", "Environmental Test & Validation Intern", "Engneering Co-op", "Intern - Multiple Teams"):
            self.assertIsNone(title_screen(t, ["Austin, TX"]), t)
        self.assertIsNone(title_screen("Electrical Engineer Intern - Canton, MS", ["Canton, MS"]))
        self.assertIsNone(title_screen("2027 Summer Intern - Bland, VA", ["Bland, VA, United States"]))
        self.assertIsNotNone(title_screen("Electrical Engineer Intern, MS", ["Austin, TX"]))
        self.assertIsNotNone(title_screen("2027 Summer Intern - Payroll", ["Bland, VA"]))

    def test_wrongly_hidden_by_word(self):
        for t in ("Logic Design Intern, Summer 2027", "Intern - Wafer Thin Film Development", "Spectrum Dominance Intern", "AI Algorithm Design Intern for 6G",
                  "Internship - Humanoid Dexterous Manipulation", "I & E Technician Intern", "Plant Intern - PWR", "MBSE Co-Op", "UI Programmer Intern",
                  "Early Talent Internship: Technology", "Security Vulnerability Intern", "Enterprise Data Intern", "Co-Op Student - Fall 2027", "CO OP",
                  "Research Scientist Intern - Spatial Reasoning & Localization", "Nuclear Safety Engineering Intern"):
            self.assertIsNone(title_screen(t, ["Austin, TX"]), t)
        for t in ("Data Entry Intern", "Talent Acquisition Intern", "Film Production Intern", "Safety Intern - Field", "Liquidity Optimization Intern",
                  "Corporate Security Intern", "Localization Production Intern", "Digital Marketing Intern"):
            self.assertIsNotNone(title_screen(t, ["Austin, TX"]), t)

    def test_open_ended_needs_something_technical(self):
        sales = "You will learn sales and customer service in every part of our business. " * 10
        self.assertEqual(run("Intern", text=sales).get("why"), "Not an engineering role")
        for text in (sales + "Engineering students welcome.", sales + "Open to all majors.", "Sales.", ""):
            self.assertNotIn("why", run("Intern", text=text))

    def test_fake_companies(self):
        title, where = "Embedded Systems Intern", ["Malvern, PA"]
        self.assertEqual(title_screen(title, where, "Smart Apply Test Company"), "Fake listing")
        for real in ("Rajant Corporation", "Test Equity", "Smart Apply"):
            self.assertIsNone(title_screen(title, where, real), real)

    def test_closed_to_others(self):
        for t in ("Avionics Internship - SkillBridge", "Drexel University Co-op: Embedded Software", "Embedded Intern at UIUC Research Park"):
            self.assertEqual(title_screen(t, ["Austin, TX"]), "Not open to all students", t)
        for s in ("This position is for current/former HNTB interns only.", "Enrolled at the University of Dayton, pursuing a degree",
                  "Must be enrolled in a co-op program through Kettering University"):
            self.assertEqual(run("Electrical Intern", text=s).get("why"), "Not open to all students", s)
        for s in ("Enrolled at an accredited college or university", "Enrolled full time at The University of Texas at Austin", "Enrolled at a U.S. University"):
            self.assertNotIn("why", run("Electrical Intern", text=s), s)

    def test_wrongly_hidden_second_check(self):
        for t in ("Intern/Co-op-Product Eng", "Logic Design Intern", "Intern - Wafer Thin Film Development", "Engineering (Roadway Equipment) Summer Intern",
                  "MBSE Co-Op", "Roscoe Wind Farm Internship", "Intern (Bachelor's) - Fall Co-Op", "2027 Summer Intern pays $25/ hour",
                  "Cooperative Education Opportunity", "Project Engineer Co-op (Mechanical or Civil)", "Operations Intern Engineer - Taylorsville, MS (2027)"):
            self.assertIsNone(title_screen(t, ["Austin, TX"]), t)
        for t in ("Film Production Intern", "Business Process Intern", "Construction Intern"):
            self.assertIsNotNone(title_screen(t, ["Austin, TX"]), t)
        self.assertEqual(title_screen("Electrical Engineer Intern - Returning to Davenport Works", ["Davenport, IA"]), "Not open to all students")

    def test_graduation_second_check(self):
        fine = ("Must be a current student and not graduate before September 2026", "Graduation date should not be prior to September 2027",
                "Graduate Electrical Engineer (Available 2027)", "Enrolled in an undergraduate degree (or graduated between December 2026 and June 2027)",
                "Graduating between May 202 8 and May 2029", "At least one year of coursework, and graduating in May or December 2028", "2029 or 2030 graduation year preferred",
                "Must be available for a Co-Op term of 6 months prior to graduation within June 2027 to December 2027")
        for s in fine:
            self.assertNotIn("why", run("Electrical Intern", text=s), s)
        for s in ("Must graduate between Fall 2028 and Spring 2030", "Graduation dates of December 2028 to May of 2029", "Graduating in or before 2027"):
            self.assertEqual(run("Electrical Intern", text=s).get("why"), "Graduation date doesn't fit", s)

    def test_graduate_only_second_check(self):
        program = "Our Internship Program is designed for college students currently enrolled in an accredited Bachelor's, Master's, or PhD program.\n"
        for s in (program + "Currently pursuing an MS or PhD in Electrical Engineering", "Currently pursuing a Master's or Ph.D. (Preferred) degree in Robotics",
                  "MS or PhD in Electrical Engineering", "Currently enrolled in a Master or PhD program.\nundergraduate/graduate field of study completed"):
            self.assertEqual(run("Electrical Intern", text=s).get("why"), "Graduate students only", s)
        for s in ("Proficiency with MS Office (Excel & Word) is required.", program, "Pursuing a BS, MS or PhD in Electrical Engineering",
                  "Seeking a college/graduate student for a summer internship", "Bachelor's in: Electrical Engineering\nMaster's in: Electrical Engineering, required"):
            self.assertNotIn("why", run("Electrical Intern", text=s), s)

    def test_description_points(self):
        base = "Pursuing a BS in electrical engineering. "
        fit = lambda s: run("Engineering Intern", text=base + s)["fit"]
        self.assertGreater(fit("Substation design, load flow and protective relays."), fit(""))
        self.assertLess(fit("Local candidates only."), fit(""))
        self.assertLess(run("Embedded Controls Engineer Intern", text=base + "Firmware, RTOS, I2C, PLC, PID and SCADA.")["fit"], 100)

    def test_leftovers_of_the_listing_check(self):
        dated = lambda s: run("Electrical Intern", text=s)["term"]
        self.assertEqual(dated("Start in January 2027 or June 2027."), ["Winter 2027", "Summer 2027"])
        self.assertEqual(dated("Start in June 2027 with an end date in December 2027."), ["Summer 2027", "Fall 2027"])
        self.assertEqual(run("EE Intern - Summer2027")["term"], ["Summer 2027"])
        self.assertEqual(title_screen("Software Engineer Intern (2027) - London, UK", ["In-Office"]), "Outside the US")
        self.assertIsNone(title_screen("Software Engineer Intern (2027) - Austin, TX", ["In-Office"]))
        for s in ("Some positions may require U.S. citizenship.", "Verified with U.S. Citizenship and Immigration Services"):
            self.assertNotIn("flags", run("Electrical Intern", text=s), s)
        self.assertNotIn("why", run("Electrical Intern", text="Working towards a Master's or PhD is a plus, but not required"))

    def test_winter_in_a_title(self):
        with_date = lambda t: classify(dict(title=t, company="X", loc=["Austin, TX"], posted="2026-11-01"), "", TODAY)
        self.assertNotIn("why", with_date("GNC Intern (Winter 2026 - 27)"))
        self.assertIn("why", with_date("GNC Intern (Fall 2026)"))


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
                  "MA - Casablanca, Morocco", "Tijuana, Baja California", "London OR Brussels", "Beirut, Lebanon", "Zhuhai, Guangdong", "Salzgitter, Niedersachsen (DE)", "Hawkesbury, Ontario (CA)", "Crailsheim, BW (DE)", "Cardiff, Wales", "Luanda, Angola",
                  "800 RUE DE LA GAUCHETIÈRE O, SUITE 4021:MONTRÉAL", "United Kingdom, Edinburgh, SC, Freer", "Basel", "无锡"):
            self.assertEqual(place(s), "foreign", s)
        for s in ("IN - Lebanon", "PA - Lebanon", "FL - Lake Wales", "FL, Panama City", "OH-Dublin-Cardinal Place", "GA - Athens",
                  "CA-Ontario-Med Prod #4551", "IN - Alexandria", "MI - Holland", "FL - Melbourne", "London, NYC", "SF", "Minneapolis",
                  "Peachtree City", "HQ_Louisville", "CINCINNATI GENERAL OFFICES", "Flexible - Any SpaceX Site", "MA - Belmont",
                  "US-LA-BROUSSARD-1046 ALLIER ROAD", "US PA Lock Haven", "Hillsboro", "Upper School - 150 Amsterdam Ave, NY", "Waltham Office (POST)", "SC - Florence"):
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

    def test_terms_in_text(self):
        self.assertEqual(run("Controls Intern", text="Must be graduating between Spring 2027 and Summer 2028")["term"], [])
        self.assertEqual(terms("Co-op January - June 2027"), ["Winter 2027"])
        self.assertEqual(terms("Co-op (Jun-Dec '27)"), ["Summer 2027", "Fall 2027"])

    def test_terms_from_titles(self):
        for t, want in {"Summer Internship 2027 - Controls": ["Summer 2027"], "2027 January Co-Op": ["Winter 2027"], "Spring/Fall Co-op 2027": ["Spring 2027", "Fall 2027"],
                        "EE Co-Op (June '27 - December '27)": ["Summer 2027", "Fall 2027"], "ML Intern (Summer 27)": ["Summer 2027"], "Electrical Summer Intern": ["Summer 2027"],
                        "Mechanical Intern (Winter 2026 - 2027)": ["Winter 2027"], "Electrical Intern, Fall/Winter 2026": ["Winter 2027"], "2027 Electrical Intern": ["2027"]}.items():
            j = run(t)
            self.assertEqual((t, j["term"], j.get("why")), (t, want, None))
        old = classify(dict(title="Electrical Summer Intern", loc=["Austin, TX"], company="Acme", posted="2026-01-05"), "", TODAY)
        self.assertEqual((old["term"], old.get("why")), ([], None))  # no year, so not proof that it is over

    def test_terms_from_dates_in_text(self):
        for text, want in {"Runs full-time from May 10, 2027 to August 13, 2027.": ["Summer 2027"], "Anticipated start date of May 2027": ["Summer 2027"],
                           "Sessions starting with the following dates: 6/2/2027 or 6/14/2027": ["Summer 2027"], "Start Date: January 2027": ["Winter 2027"],
                           "This position will take place from May-December 2027.": ["Summer 2027", "Fall 2027"], "From June 1st , 2027, until August 6th, 2027": ["Summer 2027"],
                           "Our internship program typically runs May thru August": ["Summer 2027"], "Be part of our summer internship program": ["Summer 2027"],
                           "When: May-August 2027": ["Summer 2027"], "For the Spring 2027 semester, an undergraduate intern": ["Spring 2027"],
                           "Internships in fall, spring or summer. The summer program is ten weeks.": [],
                           "Must be enrolled in Fall 2027 classes": [], "Eligible for full-time employment by Summer 2029": [], "Pay rates effective January 2027": [],
                           "Applications close January 31, 2027": [], "It may take 2027 hours": []}.items():
            self.assertEqual((text, run("Controls Intern", text=text)["term"]), (text, want))

    def test_closing_date(self):
        for text, day in {"Advert Closing Date: 18th December 2026": "2026-12-18", "Application window closes 11/7/26": "2026-11-07",
                          "November 30, 2026 – Application Window Closes": "2026-11-30"}.items():
            j = run("Controls Intern", text=text)
            self.assertEqual((j["closes"], j["why"]), (day, "Closing date has passed"))
        self.assertNotIn("why", run("Controls Intern", text="Application Deadline: January 5, 2027"))
        for text in ("Applications are expected to close on or about December 1, 2026", "Deadline: December 1, 2026 or until filled"):
            self.assertNotIn("closes", run("Controls Intern", text=text), text)

    def test_flags(self):
        for text, want in {"Active Secret clearance required": ["Clearance"], "Must be able to obtain a security clearance": ["US person"], "U.S. citizenship required": ["US person"],
                           "Preferred Qualifications\nActive Secret clearance": None, "Must be a U.S. citizen or have authorization to work in the U.S.": None,
                           "US citizenship is not required for most positions": None}.items():
            self.assertEqual((text, run("Controls Intern", text=text).get("flags")), (text, want))

    def test_terms_from_lists(self):
        def listed(term, posted):
            return classify(dict(title="Firmware Intern", loc=["Austin, TX"], company="Acme", posted=posted, list_terms=[term]), "", TODAY)
        self.assertEqual(listed("Winter 2026", "2026-10-01")["term"], ["Winter 2027"])
        self.assertNotIn("why", listed("Summer 2026", "2026-10-01"))  # posted after it began, so a mistake
        self.assertIn("Past term", listed("Summer 2026", "2026-02-01")["why"])

    def test_graduation(self):
        for s in ("Graduating between December 2027 and June 2028", "Expected graduation date of December 2027 or later",
                  "Must graduate after August 2027", "Graduating no later than 2029", "No year, graduating soon",
                  "Spring 2027 graduates are not eligible for this program", "High school graduation in 2025",
                  "Rising seniors only; seniors graduating in May 2027 are welcome", "An undergraduate or graduate student for a summer 2027 internship",
                  "Graduation Year 2029 or sooner", "Graduation date is no sooner than December 2027",
                  "Candidates who expect to graduate before Fall 2027 or who have already graduated are encouraged to apply to our full-time position",
                  "Be currently enrolled or recently (2027) graduated with a Bachelor's Degree", "2027 - Internship or Graduate, FPGA Engineering",
                  "Pursuing an undergraduate or graduate degree and enrolled full-time in Fall 2027",
                  "Graduate Electrical Engineer (Available 2027)", "Co-op of 6 months prior to graduation, June 2027 - December 2027", "2030 graduation year preferred",
                  "Must be a current student and not graduate before September 2026", "Candidates who graduated in May 2026 will also be considered",
                  "Full-time opportunities may be available to Spring 2027 graduates",
                  "For the master's rate, provide proof of your undergraduate degree and date of graduation for fall 2027"):
            self.assertTrue(graduation(s)[0], s)
        for s in ("Must be graduating in 2027", "Graduating Fall 2026 or Spring 2027", "Graduation date of 2029 or later", "Graduation date no later than end 2025",
                  "Senior undergraduate student on track to graduate in 2027",
                  "Enrolled in a Bachelor's or Graduate degree program, with an expected graduation date of Spring 2027"):
            self.assertFalse(graduation(s)[0], s)

    def test_degree(self):
        self.assertIn("why", run("ML Research Intern", text="Currently pursuing a PhD in computer science"))
        for s in ("Minimum Education Level: PhD\nEnrolled in a four year program", "Currently enrolled in a Master's or Ph.D. program",
                  "Master\u2019s degree or PhD in electrical engineering required", "Pursuing MS or PhD in Statistics, or equivalent field",
                  "Pursuing a Master's in Statistics\nEnrolled at an accredited college or university throughout", "Currently pursing a Masters degree in EE",
                  "College or university student pursuing a graduate degree in Computer Science", "Currently working on a PhD in Optics",
                  "Currently pursuing an M.Sc. or Ph.D. in AI", "Must be currently enrolled in a graduate program", "Preferred Qualifications\nPython\nRequired Qualifications\nPursuing a PhD in Physics"):
            self.assertEqual(run("Power Intern", text=s).get("why"), "Graduate students only", s)
        for s in ("Currently pursuing a Bachelor's or Master's in CS", "Junior standing required. Pursuing an MS is a plus.",
                  "Students work with PhD researchers", "Pursuing a B.S. or M.S. in Electrical Engineering", "Pay: $21 for students, $32 for graduate students",
                  "Preferred Qualifications:\nPython\nCurrently enrolled in a Ph.D. program in Physics", "A Ph.D. is not required; we care what you built",
                  "Proficiency with MS Office required", "At ms consultants, students work on bridges", "Seeking a college/graduate student for a summer internship",
                  "Enrolled in an undergraduate program in robotics\nEnrolled in a graduate program in robotics", "Rising juniors, seniors, or Master's candidates",
                  "Pursuing an M.S. or Ph.D. in CS. Exceptional undergraduates are welcome to apply.", "You must possess the velocity to master complex fields",
                  "For Master's and undergraduate students, although PhD students are also welcome to apply",
                  "Enrolled in a STEM field (e.g. Health Informatics) at the Bachelor's or Master's level\nMaster's students are encouraged to apply"):
            self.assertNotIn("why", run("ML Intern", text=s), s)
        for t in ("2027 - Internship or Graduate, FPGA Engineering", "Silicon Packaging Engineer - Intern & New Grad"):
            self.assertIsNone(title_screen(t, ["New York"]), t)
        for t in ("Graduate Engineer Intern", "Software Engineering - Intern, Graduate", "Intern or Graduate Student, FPGA"):
            self.assertEqual(title_screen(t, ["New York"]), "Graduate students only", t)

    def test_long_text_is_fast(self):
        start = time.perf_counter()
        for s in ("\n", "\n ", "graduate "):
            run("Robotics Intern", text=s * 20000)
        self.assertLess(time.perf_counter() - start, 5)


class WronglyHidden(unittest.TestCase):
    """Real postings an audit of filtered.json found on the wrong side."""

    def test_titles_brought_back(self):
        for t in ("Intern - Logic Design", "Advanced Packaging Intern - Bachelor's Degree", "Clock Design Intern",
                  "Math Libraries Intern", "Thin Film Intern", "Thermostructures Undergraduate Intern",
                  "Product Applications Intern", "AME Intern", "Biomedical Engineer Intern"):
            self.assertIsNone(title_screen(t, ["Austin, TX"]), t)

    def test_titles_now_hidden(self):
        for t in ("Operations Manager Intern (Starting Summer 2027) Regional Distribution Center",
                  "Distribution Loss Prevention Internship (Summer 2027)", "Summer Student - Institutional Distribution",
                  "Model Risk/Validation Intern", "Materials Planning Intern", "Post-Production Intern"):
            self.assertEqual(title_screen(t, ["Austin, TX"]), "Not an engineering role", t)
        for t in ("Power Distribution Engineering Intern", "Controls Engineer Intern - Distribution Center",
                  "Materials Engineering Intern", "Risk Control Intern"):
            self.assertIsNone(title_screen(t, ["Austin, TX"]), t)

    def test_foreign_places(self):
        for w in ("Zhuhai, Guangdong", "Waldkirch (near Freiburg)", "Monterrey, Nuevo León"):
            self.assertEqual(title_screen("Software Engineer Intern", [w]), "Outside the US", w)

    def test_graduation(self):
        for t in ("Must be a current student and not graduate before September 2027.",
                  "Cannot graduate prior to September 2027.",
                  "Graduate Electrical Engineer (Available 2027)",
                  "Enrolled in an undergraduate degree (or graduated with a undergraduate degree between December 2026 and May 2027).",
                  "Must be available for a 6 month co-op prior to graduation in January 2027.",
                  "Pursuing a degree in Engineering graduating between May 202 8 and May 2029."):
            self.assertTrue(graduation(t)[0], t)
        for t in ("Must be planning on graduating in 2027.", "On track to graduate in May 2027 with a degree in EECS.",
                  "Expected graduation between December 2026 and December 2027.", "Expected graduation date of May 2029."):
            self.assertFalse(graduation(t)[0], t)

    def test_graduate_only(self):
        for t in ("Proficient in MS Office.", "Strong skills with MS Word and Excel.",
                  "Enrolled in a baccalaureate or master's program."):
            self.assertFalse(graduate_only(t), t)
        for t in ("Currently pursuing an MS or PhD in Electrical Engineering.",
                  "Must be enrolled in a master's degree program in engineering."):
            self.assertTrue(graduate_only(t), t)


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
