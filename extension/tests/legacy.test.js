// iCIMS, Taleo and BrassRing: copies of their candidate forms with an invented company's name.
// Each starts with a misread resume; the extension must repair it, leave promises alone and never submit.
const assert = require("assert"), fs = require("fs"), path = require("path");
const { launch, waitDone, readStatus, show } = require("./harness.js");
const JOBS = ["Embedded Engineer|Longhorn Solar Racing", "Undergraduate Researcher|Power Systems Lab, Example State University", "Workshop Officer|IEEE Student Branch, Example State University"];

async function open(context, name, url) {
  const html = fs.readFileSync(path.join(__dirname, `fixtures/${name}.html`), "utf8");
  await context.route(`${new URL(url).origin}/**`, (r) => r.fulfill({ contentType: "text/html; charset=utf-8", body: html }));
  const page = await context.newPage();
  await page.goto(url);
  return page;
}
// A page that reloads itself is finished once it stays finished.
async function settled(page, ms = 80000) {
  const end = Date.now() + ms;
  let s, since = 0;
  while (Date.now() < end) {
    s = await readStatus(page).catch(() => null);
    if (s?.phase === "done") { since ||= Date.now(); if (Date.now() - since > 3000) return s; } else since = 0;
    await page.waitForTimeout(400);
  }
  return s;
}

async function icims(context) {
  const page = await open(context, "icims", "https://careers-example.icims.com/jobs/123/hardware-intern/candidate");
  const s = await settled(page);
  const frame = page.frames().find((f) => /in_iframe/.test(f.url()));
  const got = await frame.evaluate(() => {
    const v = (id) => document.getElementById(id)?.value, t = (id) => document.getElementById(`${id}_dd`).textContent;
    return { file: v("PortalProfileFields.Resume_File"), first: v("PersonProfileFields.FirstName"), last: v("PersonProfileFields.LastName"), phone: v("-1_PersonProfileFields.PhoneNumber"), street: v("-1_PersonProfileFields.AddressStreet1"), city: v("-1_PersonProfileFields.AddressCity"),
      country: t("-1_PersonProfileFields.AddressCountry"), state: t("-1_PersonProfileFields.AddressState"), school: t("-1_CandProfileFields.School"), degree: t("-1_CandProfileFields.Degree"), major: v("-1_CandProfileFields.Major"), graduated: t("-1_CandProfileFields.Graduated"),
      grad: v("-1_CandProfileFields.GraduationDate_Month") + v("-1_CandProfileFields.GraduationDate_Year"), auth: t("rcf3048"), visa: t("rcf3049"), submits: window.submits,
      jobs: [...document.querySelectorAll(".job")].map((j) => { const q = (k) => j.querySelector(`:is(input,select,textarea)[id$="Fields.${k}"]`).value; return { id: `${q("Title")}|${q("Employer")}`, city: q("WorkCity"), phone: q("WorkPhone"), start: q("StartDate_Month") + q("StartDate_Date") + q("StartDate_Year"), end: q("EndDate_Month") + q("EndDate_Year"), desc: q("Desc") }; }) };
  });
  const say = `\n${show(s)}\n${JSON.stringify(got, null, 1)}`;
  assert(/Jordan_Rivera_Resume.pdf$/.test(got.file), say);
  assert.deepStrictEqual([got.first, got.last, got.phone, got.street, got.city, got.country, got.state], ["Jordan", "Rivera", "5125550142", "100 Example Street", "Austin", "United States", "Texas"], say);
  assert.deepStrictEqual([got.school, got.degree, got.major, got.grad], ["University of Texas - Austin", "Bachelor's Degree", "Electrical and Computer Engineering", "May2028"], say);
  assert.strictEqual(got.graduated, "No", "the profile says the degree is still under way" + say);
  assert.deepStrictEqual([got.auth, got.visa], ["Yes", "No"], say);
  const jobs = Object.fromEntries(got.jobs.map((j) => [j.id, j]));
  assert.deepStrictEqual(Object.keys(jobs).sort(), JOBS, say);
  assert.strictEqual(got.jobs.length, 3, say);
  assert.deepStrictEqual([jobs[JOBS[0]].start, jobs[JOBS[0]].end, jobs[JOBS[1]].start, jobs[JOBS[1]].end], ["Aug2026", "", "Jan2026", "May2026"], "no day is made up" + say);
  assert(jobs[JOBS[0]].city === "" && got.jobs.every((j) => !j.phone && j.desc.startsWith("• ")), say);
  assert.strictEqual(got.submits, 0, say);
}

async function taleo(context) {
  const page = await open(context, "taleo", "https://example.taleo.net/careersection/2/application.jss?type=1");
  let s = await settled(page);
  assert.strictEqual(await page.evaluate(() => S.file), "Jordan_Rivera_Resume.pdf", "the file is attached with the page's own button\n" + show(s));
  assert.strictEqual(await page.evaluate(() => S.step), "resume", "the person moves to the next step");
  await page.click("#go");
  await page.waitForTimeout(1500);
  s = await settled(page);
  const got = await page.evaluate(() => {
    const v = (k) => document.querySelector(`[id$="${k}"]`)?.value, t = (k) => document.querySelector(`[id$="${k}"]`)?.selectedOptions[0]?.text;
    return { first: v("info_FirstName"), zip: v("ZipCode"), street: v("info_Address"), country: t("cpi-country"), state: t("cpi-state"), mail: v("EmailAddress"), phone: v("HomePhone"), school: v("Institution"), program: v("Program"), level: t("StudyLevel"), gm: t("graduationDate.month"), gy: t("graduationDate.year"), submits: S.submits,
      jobs: [...document.querySelectorAll(".job")].map((j) => { const q = (k) => j.querySelector(`[id$="experience_${k}"]`), x = (k) => q(k).selectedOptions[0].text; return { id: `${q("JobTitle").value}|${q("Employer").value}`, now: q("CurrentEmployer").checked, start: `${x("BeginDate.month")} ${x("BeginDate.year")}`, end: `${x("EndDate.month")} ${x("EndDate.year")}`.trim(), desc: q("Responsibility").value }; }) };
  });
  const say = `\n${show(s)}\n${JSON.stringify(got, null, 1)}`;
  assert.deepStrictEqual([got.first, got.zip, got.street, got.country, got.state, got.mail, got.phone], ["Jordan", "78701", "100 Example Street", "United States", "Texas", "jordan.rivera@example.com", "5125550142"], say);
  assert.deepStrictEqual([got.school, got.program, got.gm, got.gy], ["The University of Texas at Austin", "Electrical and Computer Engineering", "May", "2028"], say);
  assert.strictEqual(got.level, "Not Specified", "a degree in progress is not an achieved one" + say);
  assert.deepStrictEqual(got.jobs.map((j) => j.id).sort(), JOBS, say);
  const at = (i) => got.jobs.find((j) => j.id === JOBS[i]);
  assert.deepStrictEqual([at(0).now, at(0).start, at(0).end, at(1).now, at(1).start, at(1).end], [true, "August 2026", "", false, "January 2026", "May 2026"], say);
  assert(got.jobs.every((j) => j.desc.startsWith("• ")), say);
  assert.strictEqual(got.submits, 0, say);
}

async function brassring(context) {
  const page = await open(context, "brassring", "https://sjobs.brassring.com/TGnewUI/Search/home/HomeWithPreLoad?PageType=Apply&jobid=1");
  const s = await settled(page);
  const got = await page.evaluate(() => {
    const v = (id) => document.getElementById(id).value;
    return { first: v("firstname"), last: v("lastname"), mail: v("email"), phone: v("phone"), school: v("education_0_0_schoolname_slt_0-hidden"), degree: v("education_0_0_degree_slt_0-hidden"), major: v("edumajor0"), grad: v("gradyear0"), recent: chkrecent0.checked, submits: window.submits,
      jobs: [...document.querySelectorAll(".job")].map((j) => { const q = (k) => j.querySelector(`input[id^=${k}]`); return { id: `${q("jobtitle").value}|${q("empname").value}`, start: q("monthstart").value, end: q("monthend").value, now: q("chkexprecent").checked, desc: j.querySelector("textarea").value, why: j.querySelectorAll("textarea")[1].value }; }) };
  });
  const say = `\n${show(s)}\n${JSON.stringify(got, null, 1)}`;
  assert.deepStrictEqual([got.first, got.last, got.mail, got.phone], ["Jordan", "Rivera", "jordan.rivera@example.com", "5125550142"], say);
  assert.deepStrictEqual([got.school, got.degree, got.major, got.grad, got.recent], ["University of Texas at Austin", "Bachelor's Degree", "Electrical and Computer Engineering", "2028", true], say);
  assert.deepStrictEqual(got.jobs.map((j) => j.id).sort(), JOBS, say);
  const at = (i) => got.jobs.find((j) => j.id === JOBS[i]);
  assert.deepStrictEqual([at(0).now, at(0).start, at(0).end, at(1).now, at(1).start, at(1).end], [true, "08/2026", "", false, "01/2026", "05/2026"], say);
  assert(got.jobs.every((j) => j.desc.startsWith("• ") && !j.why), say);
  assert.strictEqual(got.submits, 0, say);
}

(async () => {
  const only = process.argv[2], { context, close } = await launch();
  let bad = 0;
  await Promise.all(Object.entries({ icims, taleo, brassring }).filter(([n]) => !only || n === only).map(async ([name, test]) => {
    try { await test(context); console.log(`${name}: ok`); } catch (e) { bad++; console.log(`${name}: FAILED\n${String(e.message).slice(0, 6000)}`); }
  }));
  await close();
  process.exitCode = bad ? 1 : 0;
})();
