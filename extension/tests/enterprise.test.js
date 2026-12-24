// Copies of the three big-company systems, holding what a bad resume reader leaves: Oracle, SuccessFactors, Avature.
// Run: node tests/enterprise.test.js [oracle|successfactors|avature]
const assert = require("assert"), fs = require("fs"), path = require("path");
const { launch, readStatus, waitDone, show } = require("./harness.js");
const only = process.argv[2];

const SITES = {
  oracle: "https://kestrel.fa.us2.oraclecloud.com/hcmUI/CandidateExperience/en/sites/CX/job/17/apply/section/2",
  successfactors: "https://career4.successfactors.com/career?company=marlow&career_ns=job_application",
  avature: "https://careers.halcyon-photonics.example/careers/Register?jobId=8",
};
{ // the only "Bachelor" a search turned up is not this person's degree
  const { pick, DEGREES } = require("../src/answers.js");
  const degree = { key: "degree", text: "Bachelor of Science", prefer: DEGREES.bachelor };
  assert.strictEqual(pick(degree, ["Bachelor of Medicine, Bachelor of Surgery (MBBS)"]), -1);
  assert.strictEqual(pick(degree, ["High school", "Bachelor's Degree"]), 1);
}
const state = (s, re) => s.items.find((i) => re.test(i.label))?.state;

const CHECKS = {
  async oracle(page, s) {
    const got = await page.evaluate(() => ({ ...store, first: document.getElementById("firstName-2").value, last: document.getElementById("lastName-1").value, pot: document.getElementById("honey-pot-4").value, editors: document.querySelectorAll(".profile-item-content--form").length, submits,
      pills: [...document.querySelectorAll("[role=radiogroup]")].map((g) => g.querySelector("[aria-checked=true]")?.textContent || "") }));
    assert.deepStrictEqual([got.first, got.last, got.pot], ["Jordan", "Rivera", ""]);
    assert.deepStrictEqual(got.pills, ["Yes", "No", ""], "answers known, one already right, one left");
    assert.strictEqual(state(s, /night shifts/), "ask");
    const jobs = got.exp.map((e) => [e.jobTitle, e.employerName, e.sm, e.sy, e.em || "", e.ey || "", Boolean(e.currentJobFlag)]).sort();
    assert.deepStrictEqual(jobs, [
      ["Embedded Engineer", "Longhorn Solar Racing", "August", "2026", "", "", true],
      ["Undergraduate Researcher", "Power Systems Lab, Example State University", "January", "2026", "May", "2026", false],
      ["Workshop Officer", "IEEE Student Branch, Example State University", "September", "2025", "June", "2026", false]], "every card is corrected and the scrap is reused or gone");
    assert(got.exp.every((e) => e.responsibilities.startsWith("• ")), "descriptions are rewritten");
    assert.deepStrictEqual(got.edu, [{ educationalEstablishment: "The University of Texas at Austin", contentItemId: "Bachelor's Degree", major: "Electrical and Computer Engineering", em: "May", ey: "2028" }]);
    assert.deepStrictEqual([got.editors, got.submits], [0, 0], "every editor is saved, nothing is submitted");
    assert(s.items.some((i) => i.state === "fixed" && /Embedded Engineer: Employer Name/.test(i.label) && /Embedded Engineer Longhorn/.test(i.was)), "corrections stay listed after the card closes");
    assert(s.items.some((i) => i.state === "fixed" && /Presented results/.test(i.was) && /leftover/.test(i.now)), "the spare card is deleted through its dialog");
  },
  async successfactors(page, s) {
    const got = await page.evaluate(() => ({ me: values(document.querySelector(".rcmFormSection")), exp: [...rows(1)].map(values), edu: [...rows(2)].map(values), submits, drafts }));
    assert.deepStrictEqual(got.me, { first: "Jordan", last: "Rivera", mail: "jordan.rivera@example.com", country: "United States", shift: "" });
    assert.strictEqual(state(s, /Preferred Shift/), "ask");
    assert.deepStrictEqual(got.exp.map((e) => [e.title, e.company, e.start]).sort(), [
      ["Embedded Engineer", "Longhorn Solar Racing", "08/01/2026"],
      ["Undergraduate Researcher", "Power Systems Lab, Example State University", ""],
      ["Workshop Officer", "IEEE Student Branch, Example State University", ""]], "rows corrected and added; a day nobody gave is not made up");
    assert(state(s, /^Embedded Engineer: Start Date/) === "filled" && state(s, /^Undergraduate Researcher: Start Date/) === "optional" && !s.items.some((i) => /^(Start|End) Date/.test(i.label)), "each date box belongs to the row it is drawn in");
    assert(got.edu.some((e) => e.school === "The University of Texas at Austin" && e.degree === "Bachelor's Degree"), JSON.stringify(got.edu));
    assert.deepStrictEqual([got.submits, got.drafts], [0, 0], "neither Save nor Apply is pressed");
  },
  async avature(page, s) {
    const got = await page.evaluate(() => ({ exp: rowsOf(172), edu: rowsOf(174), auth: document.getElementById("11").selectedOptions[0]?.text, skills: [...document.getElementById("12").selectedOptions].map((o) => o.text), photon: document.getElementById("13").value, pass: document.getElementById("4").value, sample: document.getElementById("172-1-sample").value, submits }));
    assert.deepStrictEqual(got.exp.map((e) => [e[2], e[1], e[3], e[4], e[5]]).sort(), [
      ["Embedded Engineer", "Longhorn Solar Racing", "Yes", "2026-08", ""],
      ["Undergraduate Researcher", "Power Systems Lab, Example State University", "No", "2026-01", "2026-05"],
      ["Workshop Officer", "IEEE Student Branch, Example State University", "No", "2025-09", "2026-06"]]);
    assert(got.exp.every((e) => /^• (Wrote CAN|Trained|Led soldering)/.test(e[6])), "descriptions go into the rich text boxes");
    assert.deepStrictEqual(got.edu, [{ 1: "Electrical and Computer Engineering", 2: "Bachelor's degree", 3: "The University of Texas at Austin", 4: "2028" }]);
    assert.deepStrictEqual([got.auth, got.skills.sort(), got.photon], ["Yes", ["C", "Git", "Python"], ""]);
    assert.strictEqual(s.items.filter((i) => /authorized to work/.test(i.label)).length, 1, "one line per question");
    assert.strictEqual(state(s, /Favorite photon/), "ask");
    assert.deepStrictEqual([got.pass, got.sample, got.submits], ["", "", 0]);
  },
};

(async () => {
  const { context, worker, close } = await launch();
  try {
    await context.route("**/*", (r) => { const n = Object.keys(SITES).find((k) => new URL(SITES[k]).host === new URL(r.request().url()).host); return n ? r.fulfill({ contentType: "text/html", body: fs.readFileSync(path.join(__dirname, `fixtures/${n}.html`), "utf8") }) : r.abort(); });
    for (const name of Object.keys(SITES).filter((n) => !only || n === only)) {
      const page = await context.newPage();
      page.on("pageerror", (e) => console.log("page error:", e.message));
      await page.goto(SITES[name]);
      if (name === "avature") { // a company's own address is offered first, never filled unasked
        const s = await waitDone(page, 15000);
        assert.deepStrictEqual([s?.site, s?.phase], ["Avature", "offer"]);
        await worker.evaluate((h) => chrome.storage.local.set({ sites: { [h]: true } }), new URL(SITES[name]).hostname);
        await page.reload();
      }
      const began = Date.now();
      let s = await waitDone(page, 60000);
      await page.waitForTimeout(1500);
      s = await readStatus(page);
      if (process.env.SHOW) { console.log(show(s)); await page.screenshot({ path: `/tmp/${name}.png`, fullPage: true }); }
      assert.strictEqual(s?.phase, "done", `${name} finishes`);
      await CHECKS[name](page, s);
      console.log(`${name} ok (${Math.round((Date.now() - began) / 1000)} s)`);
      await page.close();
    }
    if (!only || only === "oracle") { // Oracle refuses to save: leave the card open, say so, and do not touch the others
      const page = await context.newPage();
      await page.addInitScript(() => { window.refuse = true; });
      await page.goto(SITES.oracle);
      const s = await waitDone(page, 60000);
      const got = await page.evaluate(() => ({ editors: document.querySelectorAll("[data-type=exp] .profile-item-content--form").length, exp: store.exp.length, saves, submits }));
      assert.deepStrictEqual(got, { editors: 1, exp: 3, saves: 0, submits: 0 });
      assert(s.items.some((i) => i.state === "ask" && /did not save/.test(i.why)), show(s));
      console.log("oracle refusal ok");
    }
  } finally { await close(); }
})().catch((e) => { console.error(e); process.exit(1); });
