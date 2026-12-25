// Drives the Workday copy from start to finish the way a person would: they press Save and Continue, the extension does the rest.
const assert = require("assert"), fs = require("fs"), path = require("path");
const { launch, readStatus, show } = require("./harness.js");
const URL = "https://example.wd1.myworkdayjobs.com/en-US/Careers/job/Austin-TX/Embedded-Intern_R1/apply";
const html = fs.readFileSync(path.join(__dirname, "fixtures/workday.html"), "utf8");
const V = process.env.VERBOSE;

(async () => {
  const { context, close } = await launch();
  try {
    await context.route("https://example.wd1.myworkdayjobs.com/**", (r) => r.fulfill({ contentType: "text/html", body: html }));
    const page = await context.newPage();
    page.on("pageerror", (e) => { console.error("page error:", e.message); process.exitCode = 1; });
    await page.goto(URL);
    const model = () => page.evaluate(() => window.model);
    const id = (s) => `[data-automation-id="${s}"]`;
    // Finished means the panel says done for this step and stays that way.
    async function settled(name) {
      await page.waitForFunction((n) => document.querySelector("[data-automation-id=progressBarActiveStep]")?.textContent.includes(n), name, { timeout: 15000 });
      await page.waitForTimeout(900);
      let calm = 0, s;
      for (const end = Date.now() + 45000; Date.now() < end && calm < 3; await page.waitForTimeout(300)) { s = await readStatus(page); calm = s?.phase === "done" ? calm + 1 : 0; }
      assert(calm >= 3, `the extension never finished "${name}": ${show(s)}`);
      if (V) console.log(`\n== ${name}\n${show(s)}`);
      return s;
    }
    const next = () => page.click(id("pageFooterNextButton"));
    const by = (s, label) => s.items.find((i) => i.label.includes(label)) || {};

    // The choice page opens by itself; signing in is the person's job.
    let s = await settled("Create Account");
    assert.equal(await page.inputValue(id("email")), "jordan.rivera@example.com");
    assert.equal(await page.inputValue(id("password")), "");
    assert(await page.$(id("signInContent")), "the extension must not press Create Account");
    await page.click(id("createAccountSubmitButton"));

    s = await settled("Autofill with Resume");
    assert.equal((await model()).file, "Jordan_Rivera_Resume.pdf");
    assert.equal((await model()).step, 1, "the extension must not press Continue");
    await next();

    s = await settled("My Information");
    let m = await model();
    const info = { "name--legalName--firstName": "Jordan", "name--legalName--lastName": "Rivera", "address--addressLine1": "100 Example Street", "address--city": "Austin", "address--countryRegion": "Texas", "address--postalCode": "78701", "phoneNumber--phoneNumber": "5125550142", "phoneNumber--phoneType": "Mobile", "country--country": "United States of America" };
    for (const [k, v] of Object.entries(info)) assert.equal(m.values[k], v, k);
    assert.deepEqual(m.pills["phoneNumber--countryPhoneCode"], ["United States of America (+1)"]);
    assert.equal(by(s, "Given Name").state, "fixed");
    assert.equal(by(s, "Given Name").was, "Austin");
    assert.equal(by(s, "How Did You Hear").state, "ask");
    assert.equal(by(s, "previously worked").state, "ask");
    assert(!m.values["address--addressLine2"] && !m.values["phoneNumber--extension"]);
    await next();

    s = await settled("My Experience");
    m = await model();
    const profile = JSON.parse(fs.readFileSync(path.join(__dirname, "fixtures/profile.json"), "utf8"));
    const jobs = profile.experience.filter((e) => e.add !== false);
    const found = m.exp.map((n) => { const g = (k) => m.values[`workExperience-${n}--${k}`], d = (x) => x?.Year ? `${x.Year}-${String(x.Month).padStart(2, "0")}` : ""; const current = Boolean(m.checks[`workExperience-${n}--currentlyWorkHere`]); return { title: g("jobTitle"), org: g("companyName"), location: g("location") || "", start: d(g("startDate")), end: current ? "" : d(g("endDate")), current, desc: g("roleDescription") }; });
    assert.equal(found.length, jobs.length, `one block per job, got ${JSON.stringify(found, null, 1)}`);
    for (const j of jobs) {
      const f = found.find((x) => x.title === j.title);
      assert(f, `${j.title} is missing`);
      assert.deepEqual(f, { title: j.title, org: j.org, location: "", start: j.start, end: j.end, current: Boolean(j.current), desc: j.bullets.map((b) => `\u2022 ${b}`).join("\n") });
    }
    assert.equal(m.edu.length, 1);
    const e = `education-${m.edu[0]}--`;
    assert.deepEqual(m.pills[e + "schoolName"], ["University of Texas at Austin"]);
    assert.equal(m.values[e + "degree"], "Bachelor of Science");
    assert.deepEqual(m.pills[e + "fieldOfStudy"], ["Electrical Engineering"]);
    assert.equal(m.values[e + "lastYearAttended"].Year, "2028");
    const pills = m.pills["skills--skills"];
    assert(!pills.includes("Marketing Strategy"), "a skill that is not on the resume must go");
    for (const k of ["Python", "MATLAB", "Linux", "Git", "KiCad"]) assert(pills.includes(k), `${k} missing from ${pills}`);
    assert.equal(m.values["socialNetworkAccounts--linkedInAccount"], profile.person.linkedin);
    const fixed = s.items.filter((i) => i.state === "fixed");
    assert(fixed.some((i) => /Embedded Engineer: Job Title/.test(i.label) && i.was === "Longhorn Solar Racing"), "the swapped title is reported");
    assert(fixed.some((i) => /Role Description/.test(i.label)), "the scrambled description is reported");
    assert(fixed.some((i) => /leftover/i.test(i.now)), "the removed leftover is reported");

    // The person's own edits win, even when the extension runs again.
    const mine = `[id="workExperience-${m.exp[0]}--jobTitle"]`;
    await page.click(mine, { clickCount: 3 });
    await page.keyboard.type("Firmware Lead");
    await page.keyboard.press("Tab");
    await page.click(`${id("panel-set-delete-button")} >> nth=-1`); // and a deletion, which redraws the page
    await page.waitForTimeout(3500);
    s = await settled("My Experience");
    m = await model();
    assert.equal(m.values[`workExperience-${m.exp[0]}--jobTitle`], "Firmware Lead", "an edit by the person was overwritten");
    assert.equal(m.exp.length, jobs.length, "deleting the school must not touch the jobs");
    assert.equal(m.edu.length, 0, "a block the person deleted must stay deleted");
    await next();

    s = await settled("Application Questions");
    m = await model();
    assert.equal(m.values["q-auth"], "Yes");
    assert.equal(m.values["q-spon"], "No");
    assert(!m.values["q-18"] && !m.values["q-why"]);
    assert.equal(by(s, "18 years").state, "ask");
    assert.equal(by(s, "Why do you want").state, "ask");
    await page.click('[id="q-18"]'); await page.click('[id="q-18-list"] li >> nth=1');
    await page.waitForTimeout(1500);
    assert(!by(await readStatus(page), "18 years").state, "an answered question leaves the list");
    await next();

    s = await settled("Voluntary Disclosures");
    m = await model();
    assert.equal(m.values["personalInfoUS--gender"], "Male");
    assert.equal(m.values["personalInfoUS--ethnicity"], "White (United States of America)");
    assert(!m.values["personalInfoUS--hispanicOrLatino"] && !m.values["personalInfoUS--veteranStatus"] && !m.checks.terms);
    for (const q of ["Hispanic", "Veteran", "consent"]) assert.equal(by(s, q).state, "ask", q);
    await next();

    s = await settled("Self Identify");
    m = await model();
    assert.equal(m.values["selfIdentifiedDisabilityData--name"], "Jordan Rivera");
    assert(![0, 1, 2].some((i) => m.checks[`dis-${i}`]), "disability is not in the profile");
    await next();

    await settled("Review");
    await page.waitForTimeout(1500);
    assert.equal(await page.evaluate(() => window.submitted), false, "nothing may be submitted");
    assert.equal((await model()).step, 7);

    // When the site reads nothing at all, every job and the current school are added from scratch.
    await page.goto(URL.replace("_R1", "_R2"));
    await page.evaluate(() => { m.file = "resume.pdf"; m.step = 3; draw(); });
    s = await settled("My Experience");
    m = await model();
    assert.deepEqual(m.exp.map((n) => m.values[`workExperience-${n}--jobTitle`]), jobs.map((j) => j.title));
    assert.deepEqual(m.exp.map((n) => m.values[`workExperience-${n}--startDate`]).map((d) => `${d.Year}-${String(d.Month).padStart(2, "0")}`), jobs.map((j) => j.start));
    assert.deepEqual(m.edu.map((n) => m.pills[`education-${n}--schoolName`]), [["University of Texas at Austin"]]);
    console.log("workday: ok");
  } finally { await close(); }
})().catch((e) => { console.error(e.message); process.exit(1); });
