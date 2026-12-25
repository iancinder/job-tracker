import unittest
from unittest.mock import patch

from tracker import sources as S


def post(title, n):
    return dict(title=title, externalPath=f"/job/Austin/{title.replace(' ', '-')}_R{n}", locationsText="Austin, TX", postedOn="Posted Today")


NOISE = [post("International Sales Engineer", n) for n in range(20)]
INTERNS = [post("Electrical Engineer Intern", 100 + n) for n in range(25)]
JOB_TYPE = dict(facetParameter="workerSubType", values=[
    dict(id="reg", descriptor="Regular", count=900),
    dict(id="non", descriptor="Fixed Term Employee (Non-Intern)", count=100),
    dict(id="int", descriptor="Intern/Co-op (Fixed Term)", count=25)])


class Site:
    """Stands in for a Workday site whose plain search is full of near misses."""

    def __init__(self, facets, total=500, first=NOISE):
        self.facets, self.total, self.first, self.asked = facets, total, first, []

    def __call__(self, url, body):
        self.asked.append(body)
        at = body["offset"]
        if body["appliedFacets"]:
            return dict(total=len(INTERNS), jobPostings=INTERNS[at:at + 20])
        if "summer" in body["searchText"]:
            return dict(total=2, jobPostings=INTERNS[:2])
        return dict(total=self.total, jobPostings=self.first if at == 0 else NOISE, facets=self.facets)


def poll(site):
    with patch.object(S, "fetch_json", site):
        return S.workday("acme/wd1/Careers", "Acme")


class Workday(unittest.TestCase):
    def test_uses_the_sites_intern_filter(self):
        site = Site([JOB_TYPE])
        count, jobs = poll(site)
        self.assertEqual((count, len(jobs)), (500, 25))
        self.assertEqual(site.asked[-1]["appliedFacets"], {"workerSubType": ["int"]})
        self.assertEqual(len(site.asked), 3)

    def test_narrows_the_search_without_a_filter(self):
        site = Site([])
        self.assertEqual(len(poll(site)[1]), 2)
        self.assertRegex(site.asked[-1]["searchText"], r"^intern summer 20\d\d$")
        self.assertEqual(len(site.asked), 2)

    def test_small_site_takes_one_request(self):
        site = Site([JOB_TYPE], total=3, first=INTERNS[:3])
        self.assertEqual(len(poll(site)[1]), 3)
        self.assertEqual(len(site.asked), 1)

    def test_two_letter_sites_are_not_languages(self):
        for link in ("/gh/job/Remote/Intern_R1", "/en-US/gh/job/Remote/Intern_R1", "/en/gh/job/Remote/Intern_R1"):
            self.assertEqual(S.parse_link("https://gh.wd1.myworkdayjobs.com" + link), ("workday", "gh/wd1/gh", "gh/R1"))
        job = dict(b="workday:gh/wd1/gh", url="https://gh.wd1.myworkdayjobs.com/en-US/gh/job/Remote/Intern_R1")
        want = "https://gh.wd1.myworkdayjobs.com/wday/cxs/gh/gh/job/Remote/Intern_R1"
        self.assertEqual(S.workday_detail(job), want)
        self.assertEqual(S.workday_detail({**job, "url": job["url"].replace("/en-US", "")}), want)

    def test_filter_choice(self):
        nested = dict(facetParameter="locationMainGroup", values=[
            dict(facetParameter="locations", values=[dict(id="x", descriptor="Student Union", count=99)])])
        self.assertEqual(S.intern_filter([nested]), ({}, 0))
        self.assertEqual(S.intern_filter([dict(facetParameter="jobFamily", values=[dict(id="a", descriptor="International", count=5)])]), ({}, 0))
        family = dict(facetParameter="jobFamily", values=[dict(id="f", descriptor="Internships", count=3)])
        self.assertEqual(S.intern_filter([nested, family, JOB_TYPE]), ({"workerSubType": ["int"]}, 25))
        self.assertEqual(S.intern_filter(None), ({}, 0))


if __name__ == "__main__":
    unittest.main()
