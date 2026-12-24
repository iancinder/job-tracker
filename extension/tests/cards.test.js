// Copies of SmartRecruiters, Paylocity, UKG and Dayforce forms with invented companies and misread resumes.
// Run: node tests/cards.test.js [name]
const assert = require("assert"), fs = require("fs"), path = require("path");
const { launch, readStatus, waitDone, show } = require("./harness.js");
const file = (n) => fs.readFileSync(path.join(__dirname, `fixtures/${n}.html`), "utf8");
const PAGES = {
  smartrecruiters: "https://jobs.smartrecruiters.com/oneclick-ui/company/BluefinControls/publication/1", paylocity: "https://recruiting.paylocity.com/Recruiting/Jobs/Apply/1",
  ukg: "https://recruiting.ultipro.com/GRA1000/JobBoard/1/OpportunityApply", dayforce: "https://jobs.dayforcehcm.com/en-US/harborlight/CANDIDATEPORTAL/apply/manualApplication",
};
const finish = async (page) => { let s; for (let i = 0; i < 2; i++) { s = await waitDone(page, 50000); await page.waitForTimeout(2000); } return await readStatus(page) || s; };
const item = (s, re) => s.items.find((i) => re.test(i.label));

const CHECKS = {
  async smartrecruiters(page) {
    const s = await finish(page);
    if (process.argv[2]) console.log(show(s));
    const got = await page.evaluate(() => ({ data: window.data, file: window.file, nexts: window.nexts, deleted: window.deleted, open: Boolean(document.querySelector("oc-edit-form")),
      info: Object.fromEntries([...document.querySelectorAll("oc-personal-information [input-id]")].map((e) => [e.getAttribute("input-id"), e.value])) }));
    assert.deepStrictEqual(got.info, { "first-name-input": "Jordan", "last-name-input": "Rivera", "email-input": "jordan.rivera@example.com", "confirm-email-input": "jordan.rivera@example.com", "location-autocomplete": "Austin, TX, US", "phone-number": "5125550142" });
    assert.strictEqual(got.file, "Jordan_Rivera_Resume.pdf");
    assert.deepStrictEqual(got.data.experience.map((d) => [d.title, d.org, d.from, d.current ? "now" : d.to]).sort(), [
      ["Embedded Engineer", "Longhorn Solar Racing", "08/2026", "now"], ["Undergraduate Researcher", "Power Systems Lab, Example State University", "01/2026", "05/2026"], ["Workshop Officer", "IEEE Student Branch, Example State University", "09/2025", "06/2026"]]);
    assert(got.data.experience.every((d) => d.desc.startsWith("•")), "descriptions are complete");
    const [edu, ...more] = got.data.education;
    assert.strictEqual(more.length, 0);
    assert.deepStrictEqual([edu.title, edu.major, edu.degree], ["University of Texas at Austin", "Electrical and Computer Engineering", "Bachelor of Science"]);
    assert(!got.open && !got.nexts, "every editor is saved and Next is left to the person");
  },
  async paylocity(page) {
    let s = await finish(page);
    if (process.argv[2]) console.log(show(s));
    const read = () => page.evaluate(() => Object.fromEntries([...document.querySelectorAll("#step [id]")].map((e) => [e.id, e.type === "checkbox" ? e.checked : e.value ?? e.querySelector(".rw-input")?.textContent])));
    const got = await read();
    assert.deepStrictEqual([0, 1, 2].map((i) => [got[`workHistory.position.${i}`], got[`workHistory.companyName.${i}`], got[`txt-workHistory-startDate-${i}`], got[`workHistory.currentlyWorkingHere.${i}`] ? "now" : got[`txt-workHistory-endDate-${i}`]]), [
      ["Embedded Engineer", "Longhorn Solar Racing", "08/2026", "now"], ["Undergraduate Researcher", "Power Systems Lab, Example State University", "01/2026", "05/2026"], ["Workshop Officer", "IEEE Student Branch, Example State University", "09/2025", "06/2026"]]);
    assert.strictEqual(got["educationHistory.name.0"], "The University of Texas at Austin");
    assert.strictEqual(got["educationHistory.didYouGraduate.0"], "No", "still studying");
    assert.strictEqual(got["educationHistory.type.0"], "College / University", "a right answer is left alone");
    for (const k of ["city", "state", "country"]) assert(!got[`educationHistory.${k}.0`], "a school's address is not the applicant's");
    assert(!("educationHistory.name.1" in got), "one degree, one block");
    assert.strictEqual(got["info.state"], "Texas");
    assert.strictEqual(got["info.cellPhone"], "(512) 555-0142");
    assert(!s.items.some((i) => i.state === "fixed" && /phone/i.test(i.label)), "the same number written another way is not a mistake");
    const tags = await page.$$eval(".react-tagsinput-tag", (t) => t.map((x) => x.textContent));
    for (const k of ["C", "Python", "MATLAB", "KiCad", "Linux", "Git"]) assert.strictEqual(tags.filter((t) => t === k).length, 1, `${k} once`);
    assert(item(s, /^Skills$/), "the box is named by its question, not by its tags");

    await page.click("#next");
    await page.waitForTimeout(4000); s = await finish(page);
    assert.strictEqual(await page.$eval("input[value=No]", (e) => e.checked), true);
    assert(item(s, /^Why do you want/)?.state === "ask");
    await page.click("#next");
    await page.waitForTimeout(4000); await finish(page);
    assert(Object.values(await read()).every((v) => !v), "references and emergency contacts are other people");
    assert.deepStrictEqual(await page.evaluate(() => [window.nexts, window.submits]), [2, 0]);
  },
  async ukg(page) {
    const s = await finish(page);
    if (process.argv[2]) console.log(show(s));
    const got = await page.evaluate(() => ({ data: window.data, submits: window.submits, other: window.otherEdits, open: document.querySelectorAll(".editor").length, first: FirstName.value }));
    const row = (d) => [d.t, d.o, `${d.sM} ${d.sY}`, d.c ? "now" : `${d.eM} ${d.eY}`];
    assert.deepStrictEqual(got.data.exp.map(row).sort(), [["Embedded Engineer", "Longhorn Solar Racing", "August 2026", "now"], ["Undergraduate Researcher", "Power Systems Lab, Example State University", "January 2026", "May 2026"], ["Workshop Officer", "IEEE Student Branch, Example State University", "September 2025", "June 2026"]]);
    assert.deepStrictEqual(got.data.edu.map((d) => [d.o, d.c, `${d.eM} ${d.eY}`]), [["Electrical and Computer Engineering", true, "May 2028"]]);
    assert.deepStrictEqual([got.submits, got.other, got.open, got.first], [0, 0, 0, "Jordan"]);
  },
  async dayforce(page) {
    const s = await finish(page);
    if (process.argv[2]) console.log(show(s));
    const got = await page.evaluate(() => Object.fromEntries([...document.querySelectorAll("#f input[id]")].map((e) => [e.id.replace("jobPostingApplication_", ""), e.type === "checkbox" ? e.checked : e.closest(".ant-select")?.querySelector(".ant-select-selection-item")?.textContent ?? e.value])));
    assert.deepStrictEqual([got.personalInfo_firstName, got.personalInfo_countryCode, got.personalInfo_stateCode, got.personalInfo_city], ["Jordan", "United States of America", "Texas", "Austin"]);
    assert.deepStrictEqual([got.workHistory_0_title, got.workHistory_0_companyName, got.workHistory_0_isCurrent], ["Embedded Engineer", "Longhorn Solar Racing", true]);
    assert.deepStrictEqual([got.educationHistory_0_schoolName, got.educationHistory_0_majorName, got.educationHistory_0_notCompleted], ["The University of Texas at Austin", "Electrical and Computer Engineering", true]);
    for (const k in got) if (/^reference|_0_(countryCode|city|supervisor|minorName)$|_0_effective/.test(k)) assert(!got[k], `${k} is left empty, got ${got[k]}`);
    assert.strictEqual(await page.evaluate(() => window.submits), 0);
  },
};

(async () => {
  const { context, close } = await launch();
  let bad = 0;
  try {
    await context.route("**/*", (r) => { const n = Object.keys(PAGES).find((k) => PAGES[k] === r.request().url()); return n ? r.fulfill({ contentType: "text/html", body: file(n) }) : r.abort(); });
    await Promise.all(Object.keys(CHECKS).filter((n) => !process.argv[2] || n === process.argv[2]).map(async (name) => {
      const page = await context.newPage();
      await page.goto(PAGES[name]);
      const t = Date.now();
      try { await CHECKS[name](page); console.log(`cards: ${name} passed (${Math.round((Date.now() - t) / 1000)}s)`); } catch (e) { bad++; console.log(`cards: ${name} FAILED\n${show(await readStatus(page))}\n${e.message}`); }
      await page.close();
    }));
  } finally { await close(); }
  process.exit(bad ? 1 : 0);
})();
