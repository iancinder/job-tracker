import unittest
from unittest.mock import patch

from tracker import sources as S

SHARED = "https://wd5.myworkdaysite.com"


class WorkdaySite(unittest.TestCase):
    """Workday's shared address leads to the same sites as <tenant>.wd5.myworkdayjobs.com."""

    def test_links(self):
        same = ("workday", "microchiphr/wd5/External", "microchiphr/R4824")
        job = "job/AZ---Chandler/Intern-Engineering--Product-Validation-_R4824-26"
        self.assertEqual(S.parse_link(f"{SHARED}/recruiting/microchiphr/External/{job}"), same)
        self.assertEqual(S.parse_link(f"{SHARED}/en-US/recruiting/microchiphr/External/{job}"), same)
        self.assertEqual(S.parse_link(f"https://microchiphr.wd5.myworkdayjobs.com/External/{job}"), same)
        self.assertEqual(S.parse_link(f"{SHARED}/recruiting/devonenergy/Careers"), ("workday", "devonenergy/wd5/Careers", None))
        self.assertEqual(S.parse_link(f"{SHARED}/recruiting/vhr_fhlbdm/careers")[1], "vhr-fhlbdm/wd5/careers")
        for link in ("", "/recruiting", "/recruiting/magna"):
            self.assertIsNone(S.parse_link(SHARED + link))

    def test_underscore_tenant(self):
        asked = []

        def fetch_json(url, body):
            asked.append(url)
            return dict(total=1, jobPostings=[dict(title="IT Intern", externalPath="/job/Des-Moines/IT-Intern_REQ7", locationsText="Des Moines", postedOn="Posted Today")])
        with patch.object(S, "fetch_json", fetch_json):
            _, [job] = S.workday("vhr-fhlbdm/wd5/careers", "FHLB")
        api = "https://vhr-fhlbdm.wd5.myworkdayjobs.com/wday/cxs/vhr_fhlbdm/careers"
        self.assertEqual(asked, [f"{api}/jobs"])
        self.assertEqual(job["detail"], f"{api}/job/Des-Moines/IT-Intern_REQ7")
        self.assertEqual(S.workday_detail({**job, "b": "workday:vhr-fhlbdm/wd5/careers"}), job["detail"])
        self.assertEqual("workday:" + S.parse_link(job["url"])[2], job["id"])

    def test_detail_from_the_shared_address(self):
        job = dict(b="workday:magna/wd3/Magna", url="https://wd3.myworkdaysite.com/en-US/recruiting/magna/Magna/job/Troy/Student_R1-1?x=1")
        self.assertEqual(S.workday_detail(job), "https://magna.wd3.myworkdayjobs.com/wday/cxs/magna/Magna/job/Troy/Student_R1-1")


if __name__ == "__main__":
    unittest.main()
