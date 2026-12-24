"""Writes tests/fixtures/profile.json: a made-up person and a one-page PDF resume. Standard library only."""
import base64, json, pathlib

PERSON = {"firstName": "Jordan", "lastName": "Rivera", "preferredName": "", "email": "jordan.rivera@example.com", "phone": "5125550142", "address1": "100 Example Street", "city": "Austin", "state": "Texas", "stateCode": "TX", "zip": "78701", "county": "Travis", "country": "United States", "linkedin": "https://linkedin.com/in/jordan-rivera-example", "github": "https://github.com/jordan-rivera-example", "website": ""}
EXPERIENCE = [
    {"title": "Embedded Engineer", "org": "Longhorn Solar Racing", "start": "2026-08", "end": "", "current": True, "bullets": ["Wrote CAN bus firmware in C for a battery management board, cutting fault response from 80 ms to 6 ms.", "Built a hardware-in-the-loop bench that replays 40 recorded drive cycles."]},
    {"title": "Undergraduate Researcher", "org": "Power Systems Lab, Example State University", "start": "2026-01", "end": "2026-05", "bullets": ["Trained a regression model on 12,000 feeder simulations to predict voltage sag.", "Presented results at the spring research fair."]},
    {"title": "Workshop Officer", "org": "IEEE Student Branch, Example State University", "start": "2025-09", "end": "2026-06", "bullets": ["Led soldering and embedded C workshops for 30 students."]},
    {"title": "2nd Place, Hardware Track", "org": "Example Hacks 2026", "start": "2026-02", "end": "2026-02", "kind": "project", "add": False, "bullets": ["Built an ESP32 trail wearable with GPS and an OLED display."]},
]
EDUCATION = [
    {"school": "The University of Texas at Austin", "schoolAliases": ["University of Texas at Austin", "University of Texas - Austin", "University of Texas Austin", "UT Austin"], "level": "bachelor", "degree": "Bachelor of Science", "field": "Electrical and Computer Engineering", "fieldAliases": ["Electrical & Computer Engineering", "Electrical Engineering", "Computer Engineering"], "start": "", "end": "2028-05", "endApprox": True, "current": True, "gpa": ""},
    {"school": "Example State University", "schoolAliases": [], "level": "", "degree": "", "field": "Engineering", "fieldAliases": [], "start": "2025-08", "end": "2026-05", "current": False, "gpa": "3.90", "add": False},
]
SKILLS = ["C", "Python", "MATLAB", "KiCad", "Linux", "Git"]


def lines():
    out = [PERSON["firstName"] + " " + PERSON["lastName"], "Austin, TX | 512-555-0142 | jordan.rivera@example.com", "EDUCATION", "The University of Texas at Austin - B.S. Electrical and Computer Engineering   Expected Spring 2028", "Example State University - Engineering coursework; GPA: 3.90   Aug 2025 - May 2026", "EXPERIENCE"]
    for e in EXPERIENCE:
        out.append(f"{e['title']}, {e['org']}   {e['start']} - {e['end'] or 'Present'}")
        out += ["  - " + b for b in e["bullets"]]
    return out + ["SKILLS", ", ".join(SKILLS)]


def pdf(text):
    body = "BT /F1 9 Tf 40 750 Td 13 TL " + " ".join("(%s) Tj T*" % s.replace("\\", "\\\\").replace("(", "\\(").replace(")", "\\)") for s in text) + " ET"
    objects = ["<< /Type /Catalog /Pages 2 0 R >>", "<< /Type /Pages /Kids [3 0 R] /Count 1 >>", "<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Contents 4 0 R /Resources << /Font << /F1 5 0 R >> >> >>", f"<< /Length {len(body)} >>\nstream\n{body}\nendstream", "<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>"]
    out, at = "%PDF-1.4\n", []
    for i, o in enumerate(objects, 1):
        at.append(len(out)); out += f"{i} 0 obj\n{o}\nendobj\n"
    start = len(out)
    return (out + f"xref\n0 {len(objects) + 1}\n0000000000 65535 f \n" + "".join(f"{n:010} 00000 n \n" for n in at) + f"trailer << /Size {len(objects) + 1} /Root 1 0 R >>\nstartxref\n{start}\n%%EOF").encode("latin-1")


if __name__ == "__main__":
    text = lines()
    profile = {"version": 1, "person": PERSON, "answers": {"usCitizen": True, "workAuthorizedUS": True, "needsSponsorship": False, "gender": "Male", "race": "White", "hispanic": None, "veteran": None, "disability": None, "over18": None, "previousEmployee": None, "relocate": None, "onsite": None, "sms": None, "heardAbout": "", "clearance": "", "pronouns": "", "salary": "", "startDate": ""},
               "education": EDUCATION, "experience": EXPERIENCE, "skills": SKILLS, "saved": {}, "resumeText": "\n".join(text), "resume": {"name": "Jordan_Rivera_Resume.pdf", "type": "application/pdf", "data": base64.b64encode(pdf(text)).decode()}}
    path = pathlib.Path(__file__).parent / "fixtures" / "profile.json"
    path.write_text(json.dumps(profile, indent=1) + "\n")
