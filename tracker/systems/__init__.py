"""Further job systems, one module each. The module's name is the system's name. Each has:

parse(host, parts, query, url)  (board, job id or None) for this system's links, else None.
                                host is lower case, parts is the unquoted path, query is a parse_qs dict.
                                board must be enough for poll() on its own.
poll(board, name)               (number of open jobs seen, [intern jobs]), raw jobs as in sources.py.
                                Job ids are "<system>:<job id>", with the same job id parse() returns.
read(job)                       optional: (description, corrected locations or None, posted day or "").
                                Raises net.Gone once the posting is taken down. Used when job["detail"] is set.
COMPLETE = False                when poll() can miss open jobs. A job that disappears then counts as closed
                                only once read(job) raises Gone, so read() must work from id, url and b alone.
"""
from importlib import import_module
from pkgutil import iter_modules

SYSTEMS = {m.name: import_module(f"{__name__}.{m.name}") for m in iter_modules(__path__)}


# Sites whose terms, or their parent site's, forbid automated reading. Their jobs still arrive through the student
# lists. The same goes for Apple, Meta, TikTok, Garmin and Amazon, and for all of BambooHR, Jobvite, UKG,
# Dayforce, ADP, Paycom, Paycor and ApplicantPro (isolved).
OFF_LIMITS = {
    "johndeere.eightfold.ai", "careers.deere.com", "netflix.eightfold.ai", "explore.jobs.netflix.net",
    "bechtel.jobs.hr.cloud.sap", "jobs.bechtel.com", "jobs.cargill.com", "careers.cargill.com", "jobs.aa.com",
    "jobs.halliburton.com", "careers.halliburton.com", "jobs.newmont.com", "jobs.battelle.org",
}


def complete(system):
    return getattr(SYSTEMS.get(system), "COMPLETE", True)
