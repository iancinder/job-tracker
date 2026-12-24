import unittest
from unittest.mock import patch

from tracker import sources as S
from tracker.systems import bytedance as B


def post(jid, title, city, state, country):
    place = {"en_name": city, "parent": {"en_name": state, "parent": {"en_name": country, "parent": None}}}
    return dict(id=jid, title=title, description="Build storage", requirement="C++", recruit_type={"en_name": "Intern"}, city_info=place)


def answer(posts, count=None):
    return {"code": 0, "data": {"job_post_list": posts, "count": len(posts or []) if count is None else count}}


class ByteDance(unittest.TestCase):
    def test_links(self):
        want = ("bytedance", "main", "7667379221434796341")
        self.assertEqual(S.parse_link("https://jobs.bytedance.com/en/position/7667379221434796341/detail"), want)
        self.assertEqual(S.parse_link("https://joinbytedance.com/search/7667379221434796341?x=1"), want)
        self.assertEqual(S.parse_link("https://joinbytedance.com/search"), ("bytedance", "main", None))
        self.assertIsNone(S.parse_link("https://jobs.bytedance.com/campus/position/7667379221434796341/detail"))
        self.assertIsNone(S.parse_link("https://lifeattiktok.com/search/7670281449669790005"))

    def test_poll_keeps_us_internships(self):
        posts = [post("7667379221434796341", "Research Intern (AI Infra)", "San Jose", "California", "United States of America"),
                 post("7", "Backend Intern", "Singapore", "Singapore", "Singapore")]
        with patch.object(B, "search", return_value=answer(posts)):
            count, jobs = B.poll("main", "ByteDance")
        self.assertEqual((count, len(jobs)), (2, 1))
        self.assertEqual(jobs[0]["loc"], ["San Jose, California, United States of America"])
        self.assertEqual(f"bytedance:{S.parse_link(jobs[0]['url'])[2]}", jobs[0]["id"])
        self.assertIn("C++", jobs[0]["text"])

    def test_errors_are_not_an_empty_board(self):
        for bad in ({"code": 5, "message": "busy"}, answer([], 12), answer(None, 12)):
            with patch.object(B, "search", return_value=bad), self.assertRaises(ValueError):
                B.poll("main", "ByteDance")
        with patch.object(B, "search", return_value=answer(None)):
            self.assertEqual(B.poll("main", "ByteDance"), (0, []))


if __name__ == "__main__":
    unittest.main()
