// Applications spread over several pages, on copies: each later page is filled too, the person's own edits survive going
// back and forward, and Next is never pressed.
// Run: node tests/steps.test.js [smartrecruiters|toggle|reload]
const assert = require("assert"), fs = require("fs"), path = require("path");
const { launch, readStatus, show } = require("./harness.js");
const only = process.argv[2];

const SITES = {
  smartrecruiters: "https://jobs.smartrecruiters.com/oneclick-ui/company/Bluefin/publication/11112222-aaaa-bbbb-cccc-333344445555",
  toggle: "https://toggle.bluefin.example/apply",
  reload: "https://reload.bluefin.example/apply/1",
};
{ // which addresses belong to one application
  global.JAF = { dom: {} }; global.location = { hostname: "x.example", pathname: "/" };
  require("../src/sites.js");
  const same = JAF.sites.sameFlow;
  for (const [a, b] of [["/company/x/publication/1234", "/company/x/publication/1234/screening"], ["/apply/1", "/apply/2"], ["/job/17/apply/section/1", "/job/17/apply/section/2"], ["/Apply/Personal.aspx", "/Apply/Questions.aspx"]]) assert(same(a, b), `${a} -> ${b}`);
  for (const [a, b] of [["/jobs/123", "/jobs/456"], ["/job/17/apply", "/job/18/apply"], ["/careers/apply", "/careers/search"], ["/", "/news"], ["/apply/1", "/about"]]) assert(!same(a, b), `${a} -/-> ${b}`);
  delete global.JAF; delete global.location;
}

async function settled(page, test, what) {
  const end = Date.now() + 25000;
  let s;
  while (Date.now() < end) { s = await readStatus(page); if (s?.phase === "done" && test(s)) { await page.waitForTimeout(1500); return readStatus(page); } await page.waitForTimeout(300); }
  assert.fail(`${what}\n${show(s)}`);
}
const has = (re, state) => (s) => s.items.some((i) => re.test(i.label) && (!state || i.state === state));
const state = (s, re) => s.items.find((i) => re.test(i.label))?.state;

const CHECKS = {
  async smartrecruiters(page) {
    let s = await settled(page, has(/First name/), "page one");
    assert.strictEqual(await page.inputValue("#first"), "Jordan");
    assert(/press Next\. I fill in the next page too/.test(s.message), s.message);
    assert.strictEqual(await page.evaluate(() => nexts), 0);
    await page.fill("#first", "Jo"); // the person's own wording
    await page.click("[data-test=footer-next]");
    s = await settled(page, has(/State or Province/), "page two");
    if (process.env.SHOW) { console.log(show(s)); await page.screenshot({ path: "/tmp/steps.png", fullPage: true }); }
    const kept = () => page.evaluate(() => ({ ...window.kept }));
    let k = await kept();
    assert.deepStrictEqual([k.auth, k.visa, k.state, k.other, k.period], ["Yes", "No", "Texas", undefined, undefined]);
    assert.strictEqual(state(s, /available to work/), "ask");
    assert(!s.items.some((i) => /First name/.test(i.label)), "page one's items are gone from the panel");
    await page.click("spl-radio-group[name=visa] spl-radio[label=Yes]"); // whatever the person picks stays
    await page.click("[data-test=back]");
    await settled(page, has(/Last name/), "back on page one");
    assert.strictEqual(await page.inputValue("#first"), "Jo", "an edit is not undone by going back");
    await page.click("[data-test=footer-next]");
    await settled(page, has(/State or Province/), "page two again");
    k = await kept();
    assert.deepStrictEqual([k.visa, k.state, k.first], ["Yes", "Texas", "Jo"], "nor by going forward");
    await page.reload(); // straight onto page two
    await settled(page, has(/State or Province/, "filled"), "page two after a reload");
    assert.strictEqual((await kept()).state, "Texas");
    assert.strictEqual(await page.evaluate(() => submits + nexts), 0);
  },
  async toggle(page) {
    await settled(page, has(/First name/), "step one");
    await page.click("#next");
    let s = await settled(page, has(/sponsorship/), "step two");
    assert.deepStrictEqual(await page.evaluate(() => [document.querySelector("[name=visa]:checked")?.value, document.getElementById("state").value, document.getElementById("tools").value]), ["n", "Texas", ""]);
    assert.strictEqual(state(s, /lab tools/), "ask");
    assert(!s.items.some((i) => /First name/.test(i.label)));
    await page.fill("#tools", "Oscilloscope"); await page.focus("#state"); await page.keyboard.type("Ohio");
    await page.click("#back"); await settled(page, has(/First name/), "back");
    await page.click("#next"); await settled(page, has(/sponsorship/), "forward");
    assert.deepStrictEqual(await page.evaluate(() => [document.getElementById("state").value, document.getElementById("tools").value]), ["Ohio", "Oscilloscope"]);
    assert.deepStrictEqual(await page.evaluate(() => [nexts, submits]), [2, 0], "only the test pressed Next");
  },
  async reload(page) {
    await settled(page, has(/First name/), "page one");
    await page.fill("#first", "Jo");
    await page.click("#next"); await page.waitForURL("**/apply/2");
    await settled(page, has(/sponsorship/), "page two");
    assert.deepStrictEqual(await page.evaluate(() => [document.querySelector("[name=visa]:checked")?.value, document.getElementById("state").value]), ["n", "Texas"]);
    await page.click("#back"); await page.waitForURL("**/apply/1");
    await settled(page, has(/Last name/), "back");
    assert.strictEqual(await page.inputValue("#first"), "Jo");
    assert(!/Jo\b|jordan/i.test(await page.evaluate(() => sessionStorage.getItem("jaf-flow"))), "no answers are left where the site can read them");
    await page.click("#next"); await page.waitForURL("**/apply/2");
    await page.click("#next"); await page.waitForURL("**/apply/done");
    await page.waitForTimeout(5000);
    assert.strictEqual(await page.inputValue("#news"), "", "the page after the application is left alone");
  },
};

(async () => {
  const { context, worker, close } = await launch();
  try {
    await context.route("**/*", (r) => r.fulfill({ contentType: "text/html", body: fs.readFileSync(path.join(__dirname, "fixtures/steps.html"), "utf8") }));
    await worker.evaluate((sites) => chrome.storage.local.set({ sites }), { "toggle.bluefin.example": true, "reload.bluefin.example": true });
    for (const name of Object.keys(SITES).filter((n) => !only || n === only)) {
      const page = await context.newPage();
      page.on("pageerror", (e) => console.log("page error:", e.message));
      page.on("console", (m) => { if (/autofill/.test(m.text())) console.log(m.text()); });
      await page.goto(SITES[name]);
      await CHECKS[name](page);
      console.log(`${name} ok`);
      await page.close();
    }
    if (!only) { // on a site nobody agreed to, a half-finished application is no permission
      const page = await context.newPage();
      await page.goto("https://stranger.bluefin.example/apply/2");
      await page.evaluate(() => sessionStorage.setItem("jaf-flow", JSON.stringify({ at: Date.now(), paths: ["/apply/1"], own: [] })));
      await page.reload();
      await page.waitForTimeout(4000);
      assert.strictEqual((await readStatus(page))?.phase, "offer");
      assert.strictEqual(await page.inputValue("#state"), "");
      console.log("consent ok");
    }
  } finally { await close(); }
})().catch((e) => { console.error(e); process.exit(1); });
