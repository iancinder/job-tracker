// The Workday steps after the resume: questions, disclosures and the disability form, with common answers set to no, to yes, and left blank.
const assert = require("assert"), fs = require("fs"), path = require("path");
const { launch, readStatus, show } = require("./harness.js");
const file = (n) => fs.readFileSync(path.join(__dirname, "fixtures", n), "utf8");
const html = file("workday.html").replace("</script></body>", () => `</script><script>${file("workday-questions.js")}</script></body>`);
const URL = "https://example.wd1.myworkdayjobs.com/en-US/Careers/job/Austin-TX/Embedded-Intern_R1/apply/autofillWithResume";
const aid = (s) => `[data-automation-id="${s}"]`;
const t = new Date(), today = { Month: t.getMonth() + 1, Day: t.getDate(), Year: t.getFullYear() };

async function open(answers) {
  const { context, close } = await launch((p) => ({ ...p, answers: { ...p.answers, ...answers } }));
  await context.route("https://example.wd1.myworkdayjobs.com/**", (r) => r.fulfill({ contentType: "text/html", body: html }));
  const page = await context.newPage();
  page.on("pageerror", (e) => { console.error("page error:", e.message); process.exitCode = 1; });
  await page.goto(URL);
  const w = {
    page, close,
    at: async (step) => { await page.evaluate((n) => { m.file = "r.pdf"; m.step = n; draw(); }, step); },
    model: () => page.evaluate(() => window.model),
    status: () => readStatus(page),
    async settled(name) {
      await page.waitForFunction((n) => document.querySelector("[data-automation-id=progressBarActiveStep]")?.textContent.includes(n), name, { timeout: 15000 });
      await page.waitForTimeout(1300);
      let calm = 0, s;
      for (const end = Date.now() + 45000; Date.now() < end && calm < 3; await page.waitForTimeout(300)) { s = await readStatus(page); calm = s?.phase === "done" ? calm + 1 : 0; }
      assert(calm >= 3, `never finished "${name}": ${show(s)}`);
      if (process.env.VERBOSE) console.log(`\n== ${name}\n${show(s)}`);
      return s;
    },
    next: () => page.click(aid("pageFooterNextButton")), back: () => page.click(aid("pageFooterBackButton")),
    async choose(id, text) { await page.click(`[id="${id}"]`); await page.locator(`[id="${id}-list"]`).getByText(text, { exact: true }).click(); },
    // Waits for a condition on the panel or the page's data.
    async until(test, what) { for (const end = Date.now() + 15000; Date.now() < end; await page.waitForTimeout(300)) if (test(await readStatus(page), await w.model())) return; assert.fail(`${what}\n${show(await readStatus(page))}`); },
  };
  return w;
}
const by = (s, label) => s.items.find((i) => i.label.includes(label)) || {};
const values = (m, prefix, want) => { for (const [k, v] of Object.entries(want)) assert.equal(m.values[prefix + k], v, k); };

async function no() {
  const w = await open({ heardAbout: "Career Fair", previousEmployee: false, over18: true, relocate: true, onsite: false, hispanic: false, veteran: false, disability: false });
  try {
    await w.page.evaluate(() => { m.values["country--country"] = "Canada"; m.pills["phoneNumber--countryPhoneCode"] = ["Canada (+1)"]; });
    await w.at(2);
    let s = await w.settled("My Information"), m = await w.model();
    assert.deepEqual(m.pills["source--source"], ["Career Fair"], "a choice inside a group of the source list");
    assert.equal(m.radios.candidateIsPreviousWorker, "No");
    values(m, "", { "country--country": "United States of America", "address--countryRegion": "Texas", "phoneNumber--phoneType": "Mobile" });
    assert.deepEqual(m.pills["phoneNumber--countryPhoneCode"], ["United States of America (+1)"]);
    assert.equal(by(s, "Country").state, "fixed");

    await w.at(4);
    s = await w.settled("Application Questions"); m = await w.model();
    values(m, "q-", { auth: "Yes", spon: "No", 18: "Yes", move: "Yes", export: "Yes" });
    assert.equal(by(s, "U.S. person").label.slice(0, 7), "Are you", "a long legal question is shown by its question");
    assert(!m.values["q-kin"] && !m.values["q-why"]);
    // The person changes one of our answers, and answers one that brings up another question.
    await w.choose("q-move", "No");
    await w.choose("q-kin", "Yes");
    await w.until((s, m) => m.values["q-site"], "the question that appeared was not answered");
    assert.equal((await w.model()).values["q-site"], "No");
    await w.settled("Application Questions");
    assert.equal((await w.model()).values["q-move"], "No", "a choice by the person was overwritten");
    // Pressing Save and Continue too early.
    await w.next();
    await w.until((s) => /required/.test(by(s, "Why do you want").why) && /did not accept/.test(s.message), "the site's complaint is not in the panel");
    s = await w.status();
    assert.deepEqual(s.items.filter((i) => i.state === "ask").map((i) => i.label), ["Why do you want to work here?"]);
    await w.page.fill('[id="q-why"]', "I like embedded work.");
    await w.page.click("h3");
    await w.until((s) => !by(s, "Why do you want").state && /^Done/.test(s.message), "a fixed complaint stays listed");
    await w.page.waitForTimeout(1500);
    assert(!by(await w.status(), "Why do you want").state, "an old complaint came back");
    await w.next();

    s = await w.settled("Voluntary Disclosures"); m = await w.model();
    values(m, "personalInfoUS--", { gender: "Male", hispanicOrLatino: "No", ethnicity: "White (United States of America)", veteranStatus: "I am not a veteran" });
    assert.equal(by(s, "consent").state, "ask");
    assert(!m.checks.terms, "a promise is the person's to make");
    await w.next();
    await w.until((s) => /required/.test(by(s, "consent").why), "the unticked box is not reported");
    await w.page.click('label[for="terms"]');
    await w.until((s) => !by(s, "consent").state, "the ticked box stays listed");
    await w.next();

    s = await w.settled("Self Identify"); m = await w.model();
    const d = m.values["selfIdentifiedDisabilityData--dateSignedOn"];
    assert.deepEqual([Number(d.Month), Number(d.Day), Number(d.Year)], [today.Month, today.Day, today.Year]);
    assert.equal(by(s, "Date").state, "check");
    values(m, "selfIdentifiedDisabilityData--", { name: "Jordan Rivera", disabilityForm: "English" });
    assert(!m.values["selfIdentifiedDisabilityData--employeeId"]);
    assert.deepEqual([0, 1, 2].map((i) => Boolean(m.checks[`dis-${i}`])), [false, true, false]);

    // Back twice and forward again: everything is as it was left.
    const before = JSON.stringify(m.values);
    await w.back(); await w.settled("Voluntary Disclosures");
    await w.back(); await w.settled("Application Questions");
    assert.equal((await w.model()).values["q-move"], "No", "going back overwrote the person's choice");
    await w.next(); await w.settled("Voluntary Disclosures");
    await w.next(); await w.settled("Self Identify");
    m = await w.model();
    assert.equal(JSON.stringify(m.values), before);
    assert.deepEqual([0, 1, 2].map((i) => Boolean(m.checks[`dis-${i}`])), [false, true, false]);
    await w.next(); await w.settled("Review");
    assert.equal(await w.page.evaluate(() => window.submitted), false);
  } finally { await w.close(); }
}

async function yes() {
  const w = await open({ heardAbout: "Carrier pigeon", previousEmployee: true, over18: false, onsite: true, hispanic: true, veteran: true });
  try {
    await w.at(2);
    let s = await w.settled("My Information"), m = await w.model();
    assert.equal((m.pills["source--source"] || []).length, 0, "a source that is not listed must not be guessed");
    assert.equal(by(s, "How Did You Hear").state, "ask");
    // A saved yes cannot hold for every company, so the person answers it.
    assert(!m.radios.candidateIsPreviousWorker);
    assert(s.items.some((i) => i.state === "ask" && /previously/i.test(i.label)), "the previous worker question must be reported");
    await w.at(4);
    s = await w.settled("Application Questions"); m = await w.model();
    values(m, "q-", { 18: "No" });
    assert(!m.values["q-move"], "relocation is blank in this profile");
    await w.at(5);
    s = await w.settled("Voluntary Disclosures"); m = await w.model();
    values(m, "personalInfoUS--", { hispanicOrLatino: "Yes", veteranStatus: "I identify as one or more of the classifications of protected veterans listed above" });
    assert.equal(by(s, "Race").state, "ask");
    // The date waits for the disability answer, which only the person has.
    await w.at(6);
    s = await w.settled("Self Identify"); m = await w.model();
    assert(!m.values["selfIdentifiedDisabilityData--dateSignedOn"]?.Year, "an unanswered form must not be dated");
    assert.equal(by(s, "Date").state, "ask");
    await w.page.click('label[for="dis-2"]');
    await w.until((s, m) => Number(m.values["selfIdentifiedDisabilityData--dateSignedOn"]?.Day) === today.Day, "the date was not added after the last answer");
    await w.settled("Self Identify");
    m = await w.model();
    assert.deepEqual([0, 1, 2].map((i) => Boolean(m.checks[`dis-${i}`])), [false, false, true]);
    assert.equal(by(await w.status(), "Date").state, "check");
    assert.equal(await w.page.evaluate(() => window.submitted), false);
  } finally { await w.close(); }
}

Promise.all([no(), yes()]).then(() => console.log("workday questions: ok"), (e) => { console.error(e.message); process.exit(1); });
