// Older Workday markup and the one-page Quick Apply, side by side.
const assert = require("assert"), fs = require("fs"), path = require("path");
const { launch, readStatus, show } = require("./harness.js");
const html = fs.readFileSync(path.join(__dirname, "fixtures/workday-variants.html"), "utf8");
const profile = JSON.parse(fs.readFileSync(path.join(__dirname, "fixtures/profile.json"), "utf8"));
const jobs = profile.experience.filter((e) => e.add !== false);

async function settled(page, name) {
  let calm = 0, s;
  await page.waitForTimeout(1200);
  for (const end = Date.now() + 60000; Date.now() < end && calm < 4; await page.waitForTimeout(400)) { s = await readStatus(page); calm = s?.phase === "done" ? calm + 1 : 0; }
  assert(calm >= 4, `never finished ${name}: ${show(s)}`);
  if (process.env.VERBOSE) console.log(`\n== ${name}\n${show(s)}`);
  return s;
}
const read = (page) => page.evaluate(() => {
  const v = (el) => !el ? null : el.localName === "button" ? el.textContent : el.type === "checkbox" ? el.checked : el.value;
  const q = (id, from = document) => v(from.querySelector(`[data-automation-id="${id}"]`));
  const date = (box, name) => { const w = box.querySelector(`.x-${name}`); if (!w || w.classList.contains("hidden")) return ""; return [...w.querySelectorAll("input")].map((i) => i.value && i.value.padStart(2, "0")).join("/"); };
  const blocks = (id) => [...document.querySelectorAll(`[data-automation-id^="${id}-"]`)].filter((b) => /-\d+$/.test(b.dataset.automationId));
  const info = {};
  for (const el of document.querySelectorAll("[data-automation-id^=legalNameSection_], [data-automation-id^=addressSection_], [data-automation-id^=phone-], [data-automation-id=countryDropdown], [data-automation-id=country-phone-code], [data-automation-id=email], [data-automation-id=sourceDropdown]")) info[el.dataset.automationId] = v(el);
  return { info, submitted: window.submitted, log: window.log, file: document.querySelector("[data-automation-id=file-upload-item]")?.textContent || "",
    exp: blocks("workExperience").map((b) => ({ title: q("jobTitle", b), org: q("company", b), location: q("location", b), current: q("currentlyWorkHere", b), start: date(b, "startDate"), end: date(b, "endDate"), desc: q("description", b) })),
    edu: blocks("education").map((b) => ({ school: q("school", b), degree: q("degree", b), field: q("field-of-study", b), gpa: q("gpa", b), start: date(b, "startDate"), end: date(b, "endDate") })),
    lang: blocks("language").map((b) => [...b.querySelectorAll("button[data-opts], input")].map(v)), web: blocks("websitePanelSet").length };
});
const us = (iso) => iso ? iso.split("-").reverse().join("/") : "";

function checkInfo(s, info) {
  const want = { countryDropdown: "United States of America", legalNameSection_firstName: "Jordan", legalNameSection_middleName: "", legalNameSection_lastName: "Rivera", legalNameSection_social: "select one", addressSection_addressLine1: "100 Example Street", addressSection_addressLine2: "", addressSection_city: "Austin", addressSection_countryRegion: "Texas", addressSection_postalCode: "78701", "phone-device-type": "Mobile", "country-phone-code": "United States of America (+1)", "phone-number": "5125550142", "phone-extension": "", sourceDropdown: "select one" };
  for (const [k, v] of Object.entries(want)) assert.equal(info[k], v, k);
  assert.equal(s.items.find((i) => /How Did You Hear/.test(i.label))?.state, "ask");
  assert.equal(s.items.find((i) => /employed by Example Corp/.test(i.label))?.state, "ask");
}
function checkBlocks(s, r) {
  assert.equal(r.exp.length, jobs.length, JSON.stringify(r.exp, null, 1));
  for (const j of jobs) {
    const got = r.exp.find((x) => x.title === j.title);
    assert(got, `missing ${j.title}: ${JSON.stringify(r.exp)}`);
    assert.deepEqual({ ...got, desc: got.desc.replace(/\s+/g, " ") }, { title: j.title, org: j.org, location: "", current: Boolean(j.current), start: us(j.start), end: us(j.end), desc: j.bullets.map((b) => `• ${b}`).join(" ") });
  }
  assert.equal(r.edu.length, 1);
  assert.deepEqual(r.edu[0], { school: profile.education[0].school, degree: r.edu[0].degree, field: profile.education[0].field, gpa: "", start: "", end: "2028" });
  assert.match(r.edu[0].degree, /^(BS|Bachelor's Degree)$/);
  assert.equal(s.items.find((i) => /GPA/.test(i.label))?.state, "ask", "a required GPA is the person's to give");
  assert.equal(s.items.filter((i) => i.state === "fixed").length > 3, true, show(s));
  assert.equal(r.web, 0, "websites are left alone");
  assert.equal(r.submitted, false);
  assert.equal(r.log.filter((l) => /web|lang/.test(l)).length, 0, r.log.join());
}

(async () => {
  const { context, close } = await launch();
  try {
    await context.route("https://example.wd5.myworkdayjobs.com/**", (r) => r.fulfill({ contentType: "text/html", body: html }));
    const open = async (v) => { const p = await context.newPage(); p.on("pageerror", (e) => { console.error("page error:", e.message); process.exitCode = 1; }); await p.goto(`https://example.wd5.myworkdayjobs.com/Careers/job/Austin/Intern_R2/apply${v === "quick" ? "" : "/autofillWithResume"}?v=${v}`); return p; };

    const classic = await open("classic");
    let s = await settled(classic, "classic: My Information");
    checkInfo(s, (await read(classic)).info);
    assert(/Save and Continue/.test(s.message), s.message);
    await classic.click("[data-automation-id=bottom-navigation-next-button]");
    await classic.waitForSelector("[data-automation-id=workExperienceSection]");
    s = await settled(classic, "classic: My Experience");
    let r = await read(classic);
    checkBlocks(s, r);
    assert.deepEqual(r.lang, [["select one", false, "select one", "select one", "select one"]], "languages are left alone");
    assert.equal(s.items.filter((i) => /^(Language|Comprehension|Overall|Reading)$/.test(i.label) && i.state === "ask").length, 4, "and reported");
    assert(s.items.some((i) => i.label === "Embedded Engineer: From" && i.state === "fixed"), "dates carry their own label");
    await classic.close();

    const quick = await open("quick");
    s = await settled(quick, "quick");
    await quick.waitForTimeout(5500);
    s = await settled(quick, "quick, second look");
    r = await read(quick);
    assert.match(r.file, /Jordan_Rivera_Resume\.pdf/);
    checkInfo(s, r.info);
    assert.equal(r.info.email, "jordan.rivera@example.com");
    checkBlocks(s, r);
    console.log("workday variants: ok");
  } finally { await close(); }
})().catch((e) => { console.error(e); process.exit(1); });
