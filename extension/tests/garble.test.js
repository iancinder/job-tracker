// Every misreading in garble.js must end as exactly the profile's own entries, with nothing left over.
// PROFILE=<file> runs the same table with another profile; ONLY=<text> picks cases.
const assert = require("assert"), fs = require("fs"), path = require("path");
const { launch, readStatus, show } = require("./harness.js");
const cases = require("./garble.js");
const html = fs.readFileSync(path.join(__dirname, "fixtures/workday.html"), "utf8");
const profile = JSON.parse(fs.readFileSync(process.env.PROFILE || path.join(__dirname, "fixtures/profile.json"), "utf8"));
const URL = "https://example.wd1.myworkdayjobs.com/en-US/Careers/job/Austin-TX/Embedded-Intern_R1/apply/autofillWithResume";

const done = async (page) => {
  let calm = 0, s;
  for (const end = Date.now() + 80000; Date.now() < end && calm < 3; await page.waitForTimeout(300)) { s = await readStatus(page); calm = s?.phase === "done" ? calm + 1 : 0; }
  assert(calm >= 3, `never finished: ${show(s)}`);
  return s;
};
const read = (page) => page.evaluate(() => {
  const m = window.model, d = (x) => x?.Year ? `${x.Year}-${String(x.Month || "").padStart(2, "0")}` : "";
  return {
    exp: m.exp.map((n) => { const g = (k) => m.values[`workExperience-${n}--${k}`], current = Boolean(m.checks[`workExperience-${n}--currentlyWorkHere`]); return { title: g("jobTitle"), org: g("companyName"), location: g("location") || "", start: d(g("startDate")), end: current ? "" : d(g("endDate")), current, desc: g("roleDescription") }; }),
    edu: m.edu.map((n) => { const q = `education-${n}--`; return { school: m.pills[q + "schoolName"]?.[0] || "", degree: m.values[q + "degree"] || "", start: m.values[q + "firstYearAttended"]?.Year || "", end: m.values[q + "lastYearAttended"]?.Year || "", gpa: m.values[q + "gradeAverage"] || "" }; }),
  };
});
const sorted = (list) => list.map((x) => JSON.stringify(x)).sort();
const job = (e) => ({ title: e.title, org: e.org, location: e.location || "", start: e.start, end: e.end, current: Boolean(e.current), desc: e.bullets.map((b) => `• ${b}`).join("\n") });

async function check(context, c, edit) {
  const page = await context.newPage();
  try {
    await page.addInitScript((p) => { window.PARSED = p; }, c);
    page.on("pageerror", (e) => { throw e; });
    await page.goto(URL);
    const s = await done(page);
    if (edit) return await edit(page, s);
    const got = await read(page);
    assert.deepEqual(sorted(got.exp), sorted(profile.experience.filter((e) => e.add !== false || c.keeps.includes(e.title)).map(job)), show(s));
    const [school, other] = profile.education;
    const want = [{ school: "University of Texas at Austin", degree: "Bachelor of Science", start: "", end: school.end.slice(0, 4), gpa: school.gpa || "" }];
    const extra = got.edu.filter((e) => e.school === other.school);
    if (c.both) { assert.equal(extra.length, 1); assert.equal(extra[0].start + extra[0].end + extra[0].gpa, other.start.slice(0, 4) + other.end.slice(0, 4) + other.gpa); assert(s.items.some((i) => i.state === "ask" && /Degree/.test(i.label)), "a degree the profile does not claim must be pointed out"); }
    assert.deepEqual(got.edu.filter((e) => !c.both || e.school !== other.school), want, show(s));
    assert.equal(await page.evaluate(() => window.submitted), false);
  } finally { await page.close(); }
}

(async () => {
  const { context, close } = await launch(() => profile);
  await context.route("https://example.wd1.myworkdayjobs.com/**", (r) => r.fulfill({ contentType: "text/html", body: html }));
  const jobs = cases(profile).filter((c) => !process.env.ONLY || c.name.includes(process.env.ONLY)).map((c) => [c.name, () => check(context, c)]);
  const first = profile.experience[0];
  if (!process.env.ONLY) jobs.push(["the person's own block and edits survive", () => check(context, { ...cases(profile).find((c) => c.name === "read perfectly"), exp: [{ jobTitle: "Barista", companyName: "Corner Coffee House", startDate: { Month: "6", Year: "2023" }, endDate: { Month: "8", Year: "2024" }, roleDescription: "Opened the shop on weekends" }, { jobTitle: first.org, companyName: first.title }] }, async (page) => {
    let got = await read(page);
    assert(got.exp.some((e) => e.title === "Barista" && e.org === "Corner Coffee House" && e.desc === "Opened the shop on weekends"), "a job that is not from the resume must stay as it was");
    const n = await page.evaluate((t) => window.model.exp.find((x) => window.model.values[`workExperience-${x}--jobTitle`] === t), first.title);
    await page.fill(`[id="workExperience-${n}--jobTitle"]`, "");
    await page.locator(`[id="workExperience-${n}--jobTitle"]`).pressSequentially("My own title");
    await page.click("[data-add=exp]"); // makes the page redraw and the extension look again
    await page.waitForTimeout(1500);
    await done(page);
    got = await read(page);
    assert(got.exp.some((e) => e.title === "My own title" && e.org === first.org));
    assert(!got.exp.some((e) => e.title === first.title), "an edited job must not be added again");
  })]);
  let failed = 0;
  const work = async () => { for (let j; (j = jobs.shift());) { const t = Date.now(); try { await j[1](); if (process.env.VERBOSE) console.log(`ok   ${j[0]} ${Date.now() - t} ms`); } catch (e) { failed++; console.log(`FAIL ${j[0]}\n${process.env.BRIEF ? e.message.slice(0, 1500) : e.message}`); } } };
  await Promise.all([work(), work(), work(), work()]);
  await close();
  console.log(failed ? `${failed} failed` : "garble: ok");
  process.exitCode = failed ? 1 : 0;
})();
