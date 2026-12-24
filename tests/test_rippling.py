import unittest
from unittest.mock import patch

from tracker.sources import parse_link
from tracker.systems import rippling as R

ID = "37dd9f44-cdb1-4e2e-98c5-800b9b8cb40e"


class Rippling(unittest.TestCase):
    def test_links(self):
        base = "https://ats.rippling.com"
        self.assertEqual(parse_link(f"{base}/acme-ai/jobs/{ID}?src=x"), ("rippling", "acme-ai", ID))
        self.assertEqual(parse_link(f"{base}/en-US/acme-ai/jobs/{ID}/apply"), ("rippling", "acme-ai", ID))
        self.assertEqual(parse_link(f"{base}/acme-ai/jobs?rr_message=job_not_found"), ("rippling", "acme-ai", None))
        self.assertIsNone(parse_link("https://www.rippling.com/careers"))

    def test_poll_and_read(self):
        def row(jid, name, place):
            return dict(uuid=jid, name=name, workLocation={"label": place})
        rows = [row(ID, "2027 Intern - Software ", "Durham, NC"), row(ID, "2027 Intern - Software ", "Arlington, VA"),
                row(ID.replace("3", "4"), "International Sales Lead", "Remote")]
        with patch.object(R, "fetch_json", return_value=rows):
            count, [job] = R.poll("acme-ai", "Acme")
        self.assertEqual((count, job["title"], job["loc"]), (2, "2027 Intern - Software", ["Durham, NC", "Arlington, VA"]))
        self.assertEqual(f"rippling:{parse_link(job['url'])[2]}", job["id"])
        page = dict(description=dict(company="<p>About</p>", role="<p>Role</p>"), workLocations=["Durham, NC"], createdOn="2026-10-06T12:06:22-07:00")
        with patch.object(R, "fetch_json", return_value=page) as get:
            self.assertEqual(R.read(job), ("<p>Role</p>\n<p>About</p>", ["Durham, NC"], "2026-10-06"))
        self.assertTrue(get.call_args[0][0].endswith(f"/board/acme-ai/jobs/{ID}"))

    def test_unknown_format_is_an_error(self):
        with patch.object(R, "fetch_json", return_value={"error_code": "X"}):
            self.assertRaises(TypeError, R.poll, "a", "")
