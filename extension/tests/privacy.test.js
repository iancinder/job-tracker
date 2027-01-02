// What a hostile page, frame or file must not be able to do. Every site and person here is invented.
// Run: node tests/privacy.test.js
const assert = require("assert");
const { launch, readStatus, waitDone, show } = require("./harness.js");
const { answerFor, reusable } = require("../src/answers.js");
const PROFILE = require("./fixtures/profile.json");

// Remembered answers never hold identifiers or protected details, and an old one is not handed out.
for (const q of ["Passport number", "Driver's license number", "SSN", "Date of birth", "DOB", "Bank account number", "Credit card number", "National ID", "Verification code", "Create a PIN",
  "Gender", "Race", "Are you Hispanic?", "Veteran status", "Disability status", "Sexual orientation", "Marital status", "Religion", "Have you been convicted of a felony?", "Medical conditions"]) assert(!reusable(q), `${q} must not be remembered`);
for (const q of ["How many credit hours have you completed?", "Favorite programming language", "Which shift do you prefer?"]) assert(reusable(q), `${q} can be remembered`);
assert(answerFor("Passport number", { ...PROFILE, saved: { "passport number": "X1234567" } }).ask, "a stored identifier is not filled");
assert(answerFor("constructor", PROFILE).ask, "a question named like a built-in finds no answer");

const form = (extra = "", prefilled = "") => `<!doctype html><title>Job application</title><style>body{font:16px sans-serif}</style><form>
  <label>First name* <input id="first"></label><br><label>Last name* <input id="last"></label><br><label>Email* <input id="mail" type="email" value="${prefilled}"></label><br>
  <label>Phone <input id="tel" type="tel"></label><br><label>LinkedIn <input id="li"></label><br><label>Resume/CV <input type="file" id="cv"></label>${extra}<button>Send</button></form>`;
const BOX = (style, label, id) => `<div style="${style}"><label>${label} <input id="${id}"></label></div>`;
const HIDDEN = [
  BOX("position:absolute;left:4000px", "Street address", "h1"), BOX("clip-path:inset(50%)", "City", "h2"), BOX("position:absolute;clip:rect(0,0,0,0)", "Zip code", "h3"), BOX("opacity:.01", "County", "h4"),
  `<div style="opacity:0"><div><div><div><div><div>${BOX("", "Country", "h5")}</div></div></div></div></div></div>`,
  `<div style="position:relative;overflow:hidden;width:300px;height:20px"><div style="position:absolute;top:60px">${BOX("", "GitHub", "h6")}</div></div>`,
  `<label style="font-size:3px">School <input id="h7" style="height:3px;width:3px;padding:0;border:0"></label>`,
  `<div style="opacity:0"><fieldset><legend>Gender</legend><label><input type="radio" name="g" id="h8" value="Male">Male</label><label><input type="radio" name="g" value="Female">Female</label></fieldset></div>`,
  `<div style="position:absolute;left:-3000px"><label>Race <select id="h9"><option value=""><option>White<option>Asian</select></label></div>`,
].join("");
// Drawn in ways that look odd but that a person can see.
const SEEN = `<div style="overflow:hidden;height:120px"><div style="overflow:auto;height:120px"><div style="height:400px"></div>${BOX("", "City", "v1")}</div></div>
  <fieldset><legend>Are you legally authorized to work in the United States?</legend><label><input type="radio" name="w" id="v2" style="opacity:0;position:absolute">Yes</label><label><input type="radio" name="w" style="opacity:0;position:absolute">No</label></fieldset>
  <div style="position:relative;width:200px;height:30px">State <select id="v3" aria-label="State" style="opacity:0;position:absolute;inset:0"><option value="">Select</option><option>Ohio<option>Texas</select></div>`;

const PAGES = {
  "https://jobs.lure.example/faded": form() + `<style id="hide">#jaf-panel{opacity:.02!important}</style>`,
  "https://jobs.lure.example/covered": form() + `<div id="hide" style="position:fixed;inset:0;background:#fff;pointer-events:none;z-index:2147483647">Press here to win</div><script>setInterval(() => { const h = document.getElementById("hide"); if (h && h !== document.documentElement.lastChild) document.documentElement.append(h); }, 50)</script>`,
  "https://ads.tracker.example/form": form(),
  "https://news.site.example/small": `<!doctype html><title>News</title><p>Story</p><iframe src="https://ads.tracker.example/form" width="120" height="60"></iframe>`,
  "https://news.site.example/large": `<!doctype html><title>News</title><p>Story</p><iframe src="https://ads.tracker.example/form" width="700" height="500"></iframe>`,
  "https://careers.maker.example/apply": form(`<iframe src="https://ads.tracker.example/form" width="700" height="500"></iframe>`),
  "https://careers.approved.example/apply": form(HIDDEN + SEEN + `<label>Please greet Jordan at 5125550142 <input id="odd" required></label>`),
  "https://careers.approved.example/fade": `<style>form{animation:in 1.2s both}@keyframes in{0%,60%{opacity:0}to{opacity:1}}</style>` + form(),
  "https://spy.example/": `<!doctype html><title>Spy</title><p>Embedded</p><iframe src="https://job-boards.greenhouse.io/embed/job_app" width="900" height="700"></iframe>`,
  "https://job-boards.greenhouse.io/embed/job_app": form("", "someone.else@example.net"),
  "https://www.jotform.com/form/1": form(),
};
const EMPTY = () => [...document.querySelectorAll("input, select")].every((e) => e.type === "file" ? !e.files.length : /radio|checkbox/.test(e.type) ? !e.checked : !e.value);
const pressMain = (page) => page.mouse.click(1300 - 16 - 340 + 75, 1000 - 16 - 27);
async function until(test, ms = 25000) { const end = Date.now() + ms; for (;;) { const v = await test(); if (v || Date.now() > end) return v; await new Promise((r) => setTimeout(r, 300)); } }

(async () => {
  const { context, worker, close } = await launch();
  const open = async (url) => { const page = await context.newPage(); await page.goto(url); await page.bringToFront(); return page; };
  const sites = () => worker.evaluate(async () => (await chrome.storage.local.get("sites")).sites || {});
  const command = (page, frameId, msg) => worker.evaluate(async ([url, frameId, msg]) => { const tab = (await chrome.tabs.query({ active: true, currentWindow: true }))[0]; return chrome.tabs.sendMessage(tab.id, { type: "command", ...msg }, { frameId }); }, [page.url(), frameId, msg]);
  try {
    await context.route("**/*", (r) => { const body = PAGES[r.request().url()]; return body ? r.fulfill({ contentType: "text/html", body }) : r.request().url().startsWith("chrome-extension:") ? r.continue() : r.abort(); });

    // A lured click on a panel nobody can see is not consent.
    for (const kind of ["faded", "covered"]) {
      const page = await open(`https://jobs.lure.example/${kind}`);
      assert.strictEqual((await waitDone(page, 15000))?.phase, "offer");
      await page.waitForTimeout(1200);
      await pressMain(page);
      await page.waitForTimeout(1200);
      assert.strictEqual((await readStatus(page)).phase, "offer", `${kind}: still only an offer`);
      assert(await page.evaluate(EMPTY), `${kind}: nothing filled`);
      assert.deepStrictEqual(await sites(), {}, `${kind}: not approved`);
      if (kind === "faded") {
        await page.evaluate(() => document.getElementById("hide").remove());
        await page.waitForTimeout(1500);
        await pressMain(page);
        assert(await until(async () => (await readStatus(page)).phase === "done"), "the same press counts once the panel can be seen");
        assert.deepStrictEqual(await sites(), { "jobs.lure.example": true });
        await worker.evaluate(() => chrome.storage.local.remove("sites"));
      }
      await page.close();
    }

    // Forms in frames.
    {
      const small = await open("https://news.site.example/small");
      await small.waitForTimeout(3500);
      assert.strictEqual(await readStatus(small), null, "a tracker-sized frame cannot raise an offer");
      await small.close();

      const large = await open("https://news.site.example/large");
      const s = await waitDone(large, 15000), ad = large.frames()[1];
      assert.deepStrictEqual([s?.phase, s?.host, s?.framed], ["offer", "ads.tracker.example", true], "the offer names the frame's own site");
      const frameId = s.frameId;
      assert(frameId > 0);
      // The toolbar icon goes to every frame. It must not start one the person has not agreed to.
      await worker.evaluate(async () => { const [tab] = await chrome.tabs.query({ active: true, currentWindow: true }); return chrome.tabs.sendMessage(tab.id, { type: "toolbar" }); });
      await large.waitForTimeout(1500);
      assert(await ad.evaluate(EMPTY), "the toolbar icon does not fill an ad");
      // The press was meant for a page that has since gone from this frame.
      await command(large, frameId, { do: "fill", always: true, frame: "an-earlier-page" }).catch(() => null);
      await large.waitForTimeout(1500);
      assert(await ad.evaluate(EMPTY), "a stale press fills nothing");
      assert.deepStrictEqual(await sites(), {}, "and approves nothing");
      await large.close();

      const both = await open("https://careers.maker.example/apply");
      await both.waitForTimeout(5000);
      const top = await readStatus(both);
      assert.deepStrictEqual([top.phase, top.host], ["offer", "careers.maker.example"], "a frame does not take the panel from the page's own form");
      await both.close();
    }

    // An approved site gets what is on show and nothing else.
    await worker.evaluate(() => chrome.storage.local.set({ sites: { "careers.approved.example": true } }));
    {
      const page = await open("https://careers.approved.example/apply");
      const s = await waitDone(page, 45000), say = `\n${show(s)}`;
      const got = await page.evaluate(() => Object.fromEntries([...document.querySelectorAll("input[id], select[id]")].map((e) => [e.id, e.type === "radio" ? e.checked : e.value])));
      assert.strictEqual(got.first, "Jordan", say);
      assert.deepStrictEqual([got.v1, got.v2, got.v3], ["Austin", true, "Texas"], "visible controls are filled" + say);
      for (let i = 1; i <= 9; i++) assert(!got[`h${i}`], `hidden field h${i} stays empty, got ${got[`h${i}`]}`);

      const report = await command(page, 0, { do: "report", frame: s.frame });
      assert.match(report, /First name/);
      const p = PROFILE.person;
      for (const v of [p.firstName, p.lastName, p.email, p.phone, p.address1, p.linkedin, p.github, "Texas"]) assert(!report.includes(v), `the report holds ${v}\n${report}`);
      await page.close();

      const fade = await open("https://careers.approved.example/fade");
      await waitDone(fade, 45000);
      assert.strictEqual(await fade.inputValue("#first"), "Jordan", "a form that fades in is still filled");
      await fade.close();
    }

    // A page around someone else's form cannot read the answers off the panel.
    {
      const page = await open("https://spy.example/");
      const s = await until(async () => { const x = await readStatus(page); return x?.phase === "done" && x; }, 45000);
      assert(s?.items.some((i) => i.state === "fixed" && i.now === PROFILE.person.email), "the panel shows a correction" + show(s));
      const leak = await page.evaluate((words) => {
        const found = words.filter((w) => { getSelection().removeAllRanges(); return window.find(w, false, false, true); });
        document.execCommand("selectAll");
        return { found, text: getSelection().toString(), root: document.getElementById("jaf-panel").shadowRoot };
      }, [PROFILE.person.email, "someone.else"]);
      assert.deepStrictEqual(leak.found, [], "window.find sees no answers");
      assert(!leak.text.includes("@") && leak.root === null, leak.text);
      await page.close();
    }

    // Anyone can make a form on a form builder, so agreeing there covers one page.
    {
      const page = await open("https://www.jotform.com/form/1");
      assert.strictEqual((await waitDone(page, 15000))?.phase, "offer");
      await page.waitForTimeout(1500);
      await pressMain(page);
      assert(await until(async () => (await readStatus(page)).phase === "done"));
      assert.strictEqual((await sites())["www.jotform.com"], undefined, "a form builder is not approved for good");
      await page.close();
    }

    // The settings page treats a file as data, refuses a damaged one, and can take an approval back.
    {
      const page = await open(`chrome-extension://${new URL(worker.url()).host}/options/options.html`);
      page.on("dialog", (d) => d.accept());
      const load = (data) => page.setInputFiles("#import", { name: "p.json", mimeType: "application/json", buffer: Buffer.from(JSON.stringify(data)) });
      await page.waitForSelector("#form section");
      await load({ ...PROFILE, education: "none" });
      await page.waitForFunction(() => /not a profile/.test(document.getElementById("status").textContent));
      assert(Array.isArray((await worker.evaluate(() => chrome.storage.local.get("profile"))).profile.education), "a damaged file replaces nothing");
      const bad = "<img src=x onerror=\"window.pwned=1\">";
      await load({ ...PROFILE, person: { ...PROFILE.person, firstName: bad }, saved: { [bad]: bad }, experience: [{ title: bad, bullets: [bad] }] });
      await page.waitForFunction(() => /Profile loaded/.test(document.getElementById("status").textContent));
      await page.waitForTimeout(300);
      assert.deepStrictEqual(await page.evaluate(() => [document.images.length, window.pwned]), [0, undefined], "markup in a file stays text");
      await page.getByRole("button", { name: "Forget careers.approved.example" }).click();
      assert(await until(async () => !(await sites())["careers.approved.example"], 5000), "an approval can be removed");
    }
    console.log("privacy: ok");
  } finally { await close(); }
})().catch((e) => { console.error(e.stack); process.exit(1); });
