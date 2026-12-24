// Pages that misbehave: constant changes, forms rebuilt while filling, moving between jobs without a reload,
// unfocused windows, damaged profiles, and the extension stopping or reloading underneath an open page.
// Run: node tests/robust.test.js
const assert = require("assert");
const { launch, waitDone, readStatus, show } = require("./harness");

const FIELDS = `<label for="first_name">First Name*</label><input id="first_name" required><label for="last_name">Last Name*</label><input id="last_name" required>
<label for="email">Email*</label><input id="email" type="email" required><label for="phone">Phone</label><input id="phone" type="tel">
<label for="resume">Resume/CV*</label><input id="resume" type="file" required>`;
const FORM = `<h1>Example Robotics intern</h1><form onsubmit="submits++; return false">${FIELDS}<div id="more"></div><button type="submit">Submit application</button></form>`;
const page = (body, script = "") => `<!doctype html><title>Job Application</title><body><div id="app">${body}</div><script>window.submits = 0;${script}</script>`;
const PAGES = {
  form: page(FORM),
  // Two jobs and a list in one page, the way single page job boards move around.
  jobs: page("", `const FORM = ${JSON.stringify(FORM)}; window.go = (where) => { history.pushState({}, "", where); app.innerHTML = where.includes("jobs/") ? FORM : "<h1>All jobs</h1>"; }; go("/example/jobs/1");`),
  // Redraws the whole form, values kept, whenever the first two boxes are filled.
  rebuild: page(FORM, `let n = 0; document.addEventListener("input", (e) => { if (n++ < 3) { const keep = [...document.querySelectorAll("input:not([type=file])")].map((x) => [x.id, x.value]); more.parentElement.outerHTML = more.parentElement.outerHTML; for (const [id, v] of keep) document.getElementById(id).value = v; } });`),
  churn: page(FORM + '<div id="log"></div>', `setInterval(() => { const p = document.createElement("p"); p.textContent = Date.now(); log.append(p); if (log.children.length > 30) log.firstChild.remove(); }, 40);
    setTimeout(() => { more.innerHTML = '<label for="li">LinkedIn Profile*</label><input id="li" required>'; }, 9000);`),
  // Opens its list only when the page hears the box gain focus, as react-select does.
  focus: page(FORM.replace('<div id="more"></div>', `<label for="auth">Are you legally authorized to work in the United States?*</label><div class="select__control"><div class="select__value"></div><input id="auth" role="combobox" aria-required="true" aria-controls="menu"></div><div id="menu" role="listbox" hidden><div role="option">Yes</div><div role="option">No</div></div>`),
    `auth.addEventListener("focusin", () => { menu.hidden = false; }); menu.addEventListener("click", (e) => { document.querySelector(".select__value").innerHTML = '<div class="select__single-value">' + e.target.textContent + "</div>"; menu.hidden = true; });`),
  busy: `<!doctype html><title>Dashboard</title><input type="search">${"<table><tr><td>1</td><td><a href='#'>x</a></td></tr></table>".repeat(4000)}<div id="log"></div><script>setInterval(() => { log.textContent = ""; log.append(document.createElement("p")); }, 30);</script>`,
};

(async () => {
  const { context, worker, close } = await launch();
  let live = worker;
  await context.route("**/*", (r) => {
    const u = new URL(r.request().url());
    if (r.request().resourceType() !== "document") return r.abort();
    return r.fulfill({ contentType: "text/html; charset=utf-8", body: PAGES[u.searchParams.get("p")] || PAGES.form });
  });
  const errors = [];
  async function open(p, host = "job-boards.greenhouse.io") {
    const tab = await context.newPage();
    tab.on("pageerror", (e) => errors.push(`${p}: ${e.message}`));
    await tab.goto(`https://${host}/example/jobs/1?p=${p}`);
    return tab;
  }
  const values = (tab) => tab.$$eval("#first_name, #last_name, #email, #phone", (l) => l.map((e) => e.value));
  const filled = ["Jordan", "Rivera", "jordan.rivera@example.com", "5125550142"];
  const files = (tab) => tab.$eval("#resume", (e) => e.files.length);
  const panel = (tab) => tab.evaluate(() => Boolean(document.querySelector("#jaf-panel")));

  const cases = {
    async "moving between jobs without a reload"() {
      const tab = await open("jobs");
      await waitDone(tab);
      assert.deepEqual(await values(tab), filled);
      await tab.fill("#phone", "5125559999");
      await tab.evaluate(() => go("/example"));
      await tab.waitForFunction(() => !document.querySelector("#jaf-panel"), null, { timeout: 10000 });
      await tab.evaluate(() => go("/example/jobs/2"));
      await tab.waitForFunction(() => document.querySelector("#phone").value === "5125550142" && document.querySelector("#resume").files.length === 1, null, { timeout: 20000 });
      const s = await waitDone(tab);
      assert.deepEqual(await values(tab), filled, "an edit made for the first job does not follow to the second");
      assert(s.items.length >= 5, show(s));
    },
    async "a form rebuilt while it is being filled"() {
      const tab = await open("rebuild");
      const s = await waitDone(tab);
      await tab.waitForTimeout(3000);
      assert.deepEqual(await values(tab), filled, show(s));
    },
    async "a page that never stops changing"() {
      const tab = await open("churn");
      await waitDone(tab);
      assert.deepEqual(await values(tab), filled);
      await tab.waitForFunction(() => document.querySelector("#li")?.value.includes("linkedin.com"), null, { timeout: 25000 });
    },
    async "two unfocused windows at once"() {
      const tabs = await Promise.all([open("focus"), open("focus")]);
      for (const tab of tabs) await (await context.newCDPSession(tab)).send("Emulation.setFocusEmulationEnabled", { enabled: false });
      for (const tab of tabs) {
        const s = await waitDone(tab);
        assert.deepEqual(await values(tab), filled);
        assert.equal(await tab.textContent(".select__value"), "Yes", show(s));
      }
    },
    async "little work on a busy page with no form"() {
      const tab = await open("busy", "dashboard.example.com");
      const cdp = await context.newCDPSession(tab);
      await cdp.send("Performance.enable");
      const spent = async () => (await cdp.send("Performance.getMetrics")).metrics.find((m) => m.name === "ScriptDuration").value;
      await tab.waitForTimeout(2000);
      const before = await spent();
      await tab.waitForTimeout(8000);
      const used = await spent() - before;
      assert(used < 0.8, `used ${used.toFixed(2)}s of script time in 8s`);
      assert.equal(await panel(tab), false);
    },
  };

  // These change the extension's own state, so they run one after another.
  const shared = {
    async "the worker was asleep"() {
      const browser = await context.newCDPSession(await context.newPage());
      const { targetInfos } = await browser.send("Target.getTargets");
      const sw = targetInfos.find((t) => t.type === "service_worker" && t.url.startsWith("chrome-extension"));
      const again = context.waitForEvent("serviceworker", { timeout: 15000 });
      if (sw) await browser.send("Target.closeTarget", { targetId: sw.targetId }).catch(() => {});
      const tab = await open("form");
      await waitDone(tab);
      assert.deepEqual(await values(tab), filled);
      live = await again.catch(() => live);
    },
    async "a profile with missing parts and a damaged resume"() {
      await live.evaluate(() => chrome.storage.local.set({ profile: { person: { firstName: "Jordan", lastName: "Rivera", email: "jordan.rivera@example.com", phone: "5125550142" }, experience: null, education: [null], resume: { name: "r.pdf", data: "%%%" } } }));
      const tab = await open("form");
      const s = await waitDone(tab);
      assert.equal(s.phase, "done", show(s));
      assert.deepEqual(await values(tab), filled);
      assert.match(s.items.find((i) => i.label === "Resume").why, /damaged/);
    },
    async "a profile that cannot be used"() {
      for (const bad of ["oops", { person: null }, undefined]) {
        await live.evaluate((p) => p === undefined ? chrome.storage.local.clear() : chrome.storage.local.set({ profile: p }), bad);
        const tab = await open("form");
        assert.equal((await waitDone(tab, 15000)).phase, "setup");
        assert.deepEqual(await values(tab), ["", "", "", ""]);
        await tab.close();
      }
    },
    async "the extension reloaded under an open page"() {
      const tab = await open("form");
      await waitDone(tab, 15000);
      assert.equal(await panel(tab), true);
      await live.evaluate(() => setTimeout(() => chrome.runtime.reload(), 50)).catch(() => {});
      await tab.waitForTimeout(1500);
      await tab.evaluate(() => { more.innerHTML = '<input id="extra">'; });
      await tab.waitForFunction(() => !document.querySelector("#jaf-panel"), null, { timeout: 10000 });
      assert.deepEqual(await values(tab), ["", "", "", ""]);
    },
  };

  let failed = 0;
  const attempt = async ([name, test]) => { try { await test(); console.log(`ok   ${name}`); } catch (e) { failed++; console.log(`FAIL ${name}\n  ${String(e.message).slice(0, 900)}`); } };
  try {
    const list = Object.entries(cases);
    await Promise.all([list.slice(0, 2), list.slice(2, 4)].map(async (l) => { for (const c of l) await attempt(c); }));
    await attempt(list[4]);
    for (const tab of context.pages()) { assert.equal(await tab.evaluate(() => window.submits || 0), 0, "nothing was submitted"); }
    for (const c of Object.entries(shared)) await attempt(c);
    assert.deepEqual(errors, []);
  } finally { await close(); }
  console.log(failed ? `robust: ${failed} failed` : "robust: ok");
  process.exit(failed ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });
