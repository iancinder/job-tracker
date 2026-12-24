"""Small helpers shared by the collectors."""
import re


def day(v):
    return v[:10] if isinstance(v, str) and re.match(r"\d{4}-\d\d-\d\d", v) else ""


def split_locs(s):
    return [x.strip() for x in re.split(r"[;|•]", s or "") if x.strip()]
