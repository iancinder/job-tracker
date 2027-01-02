// Ways real resume readers get a resume wrong, built from whatever profile is given.
// Each case is what the site shows before the extension looks: { name, exp, edu, skills, keeps }.
// `keeps` names entries the profile would not add by itself but the site did find, so they are corrected and kept.
const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const part = (iso) => iso ? { Month: String(Number(iso.slice(5, 7))), Year: iso.slice(0, 4) } : {};
const said = (iso) => iso ? `${MONTHS[Number(iso.slice(5, 7)) - 1]} ${iso.slice(0, 4)}` : "Present";

module.exports = function cases(profile) {
  const all = profile.experience, jobs = all.filter((e) => e.add !== false), extra = all.find((e) => e.add === false);
  const [school, other] = profile.education, text = (e) => e.bullets.join(" ");
  const good = (e) => ({ jobTitle: e.title, companyName: e.org, startDate: part(e.start), endDate: part(e.end), current: Boolean(e.current), roleDescription: text(e) });
  const header = (e) => `${e.title}, ${e.org} ${said(e.start)} – ${said(e.end)}`;
  const uni = { school: "University of Texas at Austin", degree: "Bachelor of Science", field: "Electrical Engineering", lastYearAttended: { Year: "2028" } };
  const old = { school: other.school, degree: "Bachelor of Science", field: "Engineering", firstYearAttended: { Year: other.start.slice(0, 4) }, lastYearAttended: { Year: other.end.slice(0, 4) }, gradeAverage: other.gpa };
  const glue = (s) => s.replace(/(\w{3,}) (\w{3,})/g, "$1$2"), split = (s) => s.replace(/\b(\w{4})(\w{3,})\b/g, "$1 $2");
  const ligature = (s) => s.replace(/fi/g, "ﬁ").replace(/fl/g, "ﬂ");
  const base = { edu: [uni], skills: [] };
  return [
    { name: "nothing read at all", exp: [], edu: [] },
    { name: "read perfectly", exp: jobs.map(good) },
    { name: "every job in one block", exp: [{ jobTitle: jobs[0].title, companyName: jobs[0].org, startDate: part(jobs.at(-1).start), endDate: part(jobs[0].start), roleDescription: jobs.map((e) => `${header(e)} ${text(e)}`).join(" ") }] },
    { name: "one block per bullet", exp: jobs.flatMap((e) => e.bullets.map((b) => ({ jobTitle: b.slice(0, 60), companyName: b.slice(60, 100), roleDescription: b.slice(100) }))) },
    { name: "whole header line as the title", exp: jobs.map((e) => ({ jobTitle: header(e), roleDescription: text(e) })) },
    { name: "dates inside title and company", exp: jobs.map((e) => ({ ...good(e), jobTitle: `${e.title} ${said(e.start)}`, companyName: `${e.org} ${said(e.end)}`, startDate: {}, endDate: {}, current: false })) },
    { name: "title and company swapped", exp: jobs.map((e) => ({ ...good(e), jobTitle: e.org, companyName: e.title })) },
    { name: "company empty and location garbage", exp: jobs.map((e) => ({ ...good(e), companyName: "", location: e.org.slice(-20) })) },
    { name: "project read as a job", exp: [...jobs, extra].map(good), keeps: [extra.title] },
    { name: "section headings read as jobs", exp: [{ jobTitle: "EXPERIENCE", companyName: "" }, ...jobs.map(good), { jobTitle: "SKILLS", companyName: profile.skills.slice(0, 4).join(", ") }, { jobTitle: "EDUCATION", companyName: "" }] },
    { name: "schools read as jobs", exp: [{ jobTitle: "B.S. Electrical and Computer Engineering", companyName: school.school, endDate: part(school.end) }, { jobTitle: "Engineering coursework", companyName: other.school, startDate: part(other.start), endDate: part(other.end) }, ...jobs.map(good)] },
    { name: "schools merged", exp: jobs.map(good), edu: [{ ...uni, field: "Engineering", firstYearAttended: { Year: other.start.slice(0, 4) }, lastYearAttended: { Year: other.end.slice(0, 4) }, gradeAverage: other.gpa }] },
    { name: "only the earlier school read", exp: jobs.map(good), edu: [old], both: true },
    { name: "future end dates dropped", exp: jobs.map(good), edu: [{ ...uni, lastYearAttended: {} }] },
    { name: "Present read as a date", exp: jobs.map((e) => ({ ...good(e), current: false, endDate: e.current ? { Month: "12", Year: "2026" } : part(e.end) })) },
    { name: "past jobs marked as current", exp: jobs.map((e) => ({ ...good(e), current: true, endDate: {} })) },
    { name: "bullets and ligatures mangled", exp: jobs.map((e) => ({ ...good(e), jobTitle: ligature(e.title), companyName: ligature(e.org), roleDescription: e.bullets.map((b) => `â€¢ ${ligature(b)}`).join(" ï‚· ") })) },
    { name: "words run together", exp: jobs.map((e) => ({ ...good(e), jobTitle: glue(e.title), companyName: glue(e.org), roleDescription: glue(text(e)) })) },
    { name: "words split apart", exp: jobs.map((e) => ({ ...good(e), jobTitle: split(e.title), companyName: split(e.org), roleDescription: split(text(e)), startDate: {} })) },
    { name: "every job twice", exp: [...jobs, ...jobs].map(good) },
    { name: "order reversed, descriptions shifted by one", exp: jobs.map((e, i) => ({ ...good(e), roleDescription: text(jobs[(i + 1) % jobs.length]) })).reverse() },
    { name: "a dozen scraps", exp: Array.from({ length: 12 }, (_, i) => { const w = jobs.map((e) => `${header(e)} ${text(e)}`).join(" ").split(" "); const n = Math.floor(w.length / 12); return { jobTitle: w.slice(i * n, i * n + 5).join(" "), companyName: w.slice(i * n + 5, i * n + 8).join(" "), roleDescription: w.slice(i * n + 8, i * n + n).join(" ") }; }) },
  ].map((c) => ({ ...base, keeps: [], ...c, schools: [other.school] }));
};
