// The panel, the toolbar icon and the settings page, on an invented site at a host the extension has never seen.
// Run: node tests/panel.test.js
const assert = require("assert"), fs = require("fs"), os = require("os"), path = require("path");
const { launch, readStatus } = require("./harness.js");
const HOST = "https://jobs.example-widgets.com", INNER = "https://forms.example-widgets.net";
const QUESTIONS = ["What is your favorite sensor?", "Which lab tools can you use?", "What is your shirt size?", ...Array.from({ length: 14 }, (_, i) => `Extra question number ${i + 1}, worded at such length that it has to wrap over several lines in a narrow card`)];
const FORM = `<title>Apply: Widget intern</title><form style="max-width:760px" onsubmit="window.submits=1;return false"><h1>Application</h1>
  <label>First name<input id="first" required></label><br><label>Last name<input id="last" required></label><br><label>Email<input id="mail" type="email" required></label><br>
  <label>Phone<input type="tel" id="tel"></label><br><label>Resume<input type="file" id="cv" name="resume"></label><br><label>LinkedIn<input id="li"></label>
  ${QUESTIONS.map((q, i) => `<p style="margin:60px 0"><label>${q}<br><input id="q${i}" required style="width:740px"></label></p>`).join("")}<button>Submit application</button></form>`;

(async () => {
  const { context, worker, close } = await launch();
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "jaf-panel-"));
  try {
    await context.route(/^https:/, (r) => {
      const u = new URL(r.request().url());
      const body = u.origin === INNER ? FORM : u.pathname === "/framed" ? `<title>Careers</title><h1>Join us</h1><iframe src="${INNER}/apply" style="width:800px;height:3200px;margin-left:480px"></iframe>` : u.pathname === "/plain" ? "<title>About</title><p>Hello</p>" : FORM;
      return r.fulfill({ contentType: "text/html", body: `<!doctype html>${body}` });
    });
    const sites = () => worker.evaluate(async () => (await chrome.storage.local.get("sites")).sites || {});
    // Runs inside the extension's own world, where the closed panel can be reached as `r`.
    async function inPanel(page, expression) {
      const cdp = await context.newCDPSession(page), found = [];
      cdp.on("Runtime.executionContextCreated", (e) => { if (e.context.name === "Application Autofill") found.push(e.context.id); });
      await cdp.send("Runtime.enable");
      let value = null;
      for (const contextId of found) {
        const got = await cdp.send("Runtime.evaluate", { contextId, returnByValue: true, awaitPromise: true, expression: `(async () => { const r = JAF.panel?.last?.() && JAF.panel.root(); return r ? (${expression}) : null; })()` });
        assert(!got.exceptionDetails, got.exceptionDetails?.exception?.description);
        if (got.result.value !== null && got.result.value !== undefined) { value = got.result.value; break; }
      }
      await cdp.detach();
      return value;
    }
    const press = (page, name) => inPanel(page, `(() => { const b = [...r.querySelectorAll("button")].find((x) => (x.getAttribute("aria-label") || x.textContent).startsWith(${JSON.stringify(name)})); b?.click(); return Boolean(b); })()`);
    const look = (page) => inPanel(page, `({ card: r.querySelector(".card")?.className, on: r.host.isConnected, focus: r.activeElement?.dataset.k || "", text: r.querySelector(".card")?.innerText, live: r.querySelector("[role=status]").textContent, nameless: [...r.querySelectorAll("button")].filter((b) => !(b.getAttribute("aria-label") || b.textContent.trim())).length })`);
    const phase = async (page, want, ms = 40000) => { const end = Date.now() + ms; let s; do { s = await readStatus(page); if (s?.phase === want) return s; await page.waitForTimeout(300); } while (Date.now() < end); assert.fail(`expected phase ${want}, got ${s?.phase}`); };
    const until = async (test, what) => { for (let i = 0; i < 60; i++) { if (await test()) return; await new Promise((r) => setTimeout(r, 200)); } assert.fail(what); };
    const toolbar = (page) => worker.evaluate(async (url) => { const tab = (await chrome.tabs.query({})).at(-1); return chrome.tabs.sendMessage(tab.id, { type: "toolbar" }).catch(() => false); }, page.url());

    // Turn a site off from the offer: nothing is filled, and it stays off after a reload until the toolbar icon is used.
    const page = await context.newPage();
    await page.goto(`${HOST}/apply`);
    await phase(page, "offer", 15000);
    assert.match((await look(page)).text, /jobs\.example-widgets\.com/);
    assert(await press(page, "Turn off on"));
    await until(async () => (await sites())["jobs.example-widgets.com"] === false, "the site is saved as off");
    await page.reload();
    await page.waitForTimeout(4000);
    assert.strictEqual(await readStatus(page), null, "an off site shows nothing");
    assert.strictEqual(await toolbar(page), true, "the toolbar icon starts it anyway");
    let s = await phase(page, "done");
    assert.strictEqual(await page.inputValue("#first"), "Jordan");
    assert.strictEqual(s.items.filter((i) => i.state === "ask").length, QUESTIONS.length);

    // Every button has a name, the message is announced, and showing a field never leaves it under the card.
    let l = await look(page);
    assert.strictEqual(l.nameless, 0);
    assert.match(l.live, /^Done, except for/);
    for (const [width, height] of [[1300, 800], [800, 700], [420, 740]]) {
      await page.setViewportSize({ width, height });
      if (/small/.test((await look(page)).card)) await press(page, "Expand");
      assert(await press(page, QUESTIONS[1]));
      await page.waitForTimeout(200);
      const covered = await inPanel(page, `(() => { const c = r.querySelector(".card").getBoundingClientRect(), f = document.getElementById("q1").getBoundingClientRect(); return f.top < 0 || f.bottom > innerHeight || (c.left < f.right && c.right > f.left && c.top < f.bottom && c.bottom > f.top); })()`);
      assert.strictEqual(covered, false, `the field is in view and uncovered at ${width}px`);
      assert.strictEqual(await page.evaluate(() => document.activeElement.id), "q1");
    }
    await page.setViewportSize({ width: 1300, height: 800 });

    // Minimize, move, close: remembered, reachable by keyboard, and the toolbar icon brings it back.
    if (!(await look(page)).text.includes("Needs you")) await press(page, "Expand");
    await press(page, "Move to another corner");
    await inPanel(page, `(r.querySelector("[data-k=icon-small]").focus(), 1)`);
    await page.keyboard.press("Enter");
    l = await look(page);
    assert.match(l.card, /small .*bottom-left/);
    assert.strictEqual(l.focus, "icon-small", "focus survives the redraw");
    assert.match(l.text, /left for you/);
    await page.reload();
    await toolbar(page);
    await phase(page, "done");
    assert.match((await look(page)).card, /bottom-left/, "the corner is remembered");
    assert(await press(page, "Close"));
    assert.strictEqual((await look(page)).on, false);
    await toolbar(page);
    l = await look(page);
    assert(l.on && !/small/.test(l.card), "the toolbar icon reopens it");

    // The person's own answers: remembered on request, never overwritten by Fill again; a changed profile is picked up.
    await page.fill("#q0", "Hall effect");
    await page.fill("#li", "https://example.com/mine");
    await page.waitForTimeout(700);
    assert(!(await readStatus(page)).items.some((i) => i.label === QUESTIONS[0]), "an answered question leaves the list");
    await press(page, "Remember my answers");
    await until(() => worker.evaluate(async () => Object.values((await chrome.storage.local.get("profile")).profile.saved).includes("Hall effect")), "the answer is saved");
    await until(async () => /Saved 1 answer/.test((await look(page)).text), "the button says so");
    await worker.evaluate(async () => { const { profile } = await chrome.storage.local.get("profile"); profile.person.lastName = "Rivera-Stone"; await chrome.storage.local.set({ profile }); });
    await page.waitForTimeout(300);
    await press(page, "Fill again");
    await until(async () => await page.inputValue("#last") === "Rivera-Stone", "the new profile is used");
    await phase(page, "done");
    assert.strictEqual(await page.inputValue("#li"), "https://example.com/mine");
    assert.strictEqual(await page.evaluate(() => window.submits), undefined);
    await page.close();

    // The same inside a frame from another host.
    await worker.evaluate(() => chrome.storage.local.set({ ui: {}, sites: { "forms.example-widgets.net": true } }));
    const framed = await context.newPage();
    await framed.goto(`${HOST}/framed`);
    await phase(framed, "done");
    assert(await press(framed, QUESTIONS[2]));
    await framed.waitForTimeout(1500);
    const inner = framed.frames().find((f) => f.url().startsWith(INNER));
    const place = await inner.evaluate(() => { const b = document.getElementById("q2").getBoundingClientRect(); return { id: document.activeElement.id, left: b.left, right: b.right, top: b.top, bottom: b.bottom }; });
    assert.strictEqual(place.id, "q2");
    const hidden = await inPanel(framed, `(() => { const o = document.querySelector("iframe").getBoundingClientRect(), c = r.querySelector(".card").getBoundingClientRect(), f = { top: ${place.top} + o.top, bottom: ${place.bottom} + o.top, left: ${place.left} + o.left, right: ${place.right} + o.left }; return f.top < 0 || f.bottom > innerHeight || (c.left < f.right && c.right > f.left && c.top < f.bottom && c.bottom > f.top); })()`);
    assert.strictEqual(hidden, false, "a field in a frame is scrolled to and uncovered");
    await framed.close();
    const plain = await context.newPage();
    await plain.goto(`${HOST}/plain`);
    assert(!await toolbar(plain), "an ordinary page leaves the icon to open settings");
    await plain.close();

    // Settings: a new file keeps answers it leaves blank, sites can be changed, and only a PDF replaces the resume.
    const options = await context.newPage(), errors = [];
    options.on("pageerror", (e) => errors.push(e.message));
    options.on("dialog", (d) => d.accept());
    await options.goto(`chrome-extension://${new URL(worker.url()).hostname}/options/options.html`);
    await options.selectOption(".need select >> nth=1", "false"); // veteran
    await options.waitForTimeout(500);
    const file = path.join(__dirname, "fixtures/profile.json"), next = JSON.parse(fs.readFileSync(file, "utf8"));
    next.person.lastName = "Rivera-Stone"; next.person.zip = "78702";
    fs.writeFileSync(path.join(dir, "next.json"), JSON.stringify(next));
    await options.setInputFiles("#import", path.join(dir, "next.json"));
    await options.waitForFunction(() => /own answers kept/.test(document.getElementById("status").textContent));
    let kept = await worker.evaluate(async () => (await chrome.storage.local.get("profile")).profile);
    assert.strictEqual(kept.answers.veteran, false);
    assert.strictEqual(kept.person.zip, "78702");
    assert(Object.values(kept.saved).includes("Hall effect"));
    next.person.firstName = "Alex"; fs.writeFileSync(path.join(dir, "other.json"), JSON.stringify(next));
    await options.setInputFiles("#import", path.join(dir, "other.json"));
    await options.waitForFunction(() => /Alex/.test(document.getElementById("who").textContent));
    kept = await worker.evaluate(async () => (await chrome.storage.local.get("profile")).profile);
    assert.strictEqual(kept.answers.veteran, null, "someone else's file takes nothing over");
    await options.selectOption("#sites select", "false");
    await until(async () => (await sites())["forms.example-widgets.net"] === false, "settings turn a site off");
    fs.writeFileSync(path.join(dir, "fake.pdf"), "hello"); fs.writeFileSync(path.join(dir, "New_Resume.pdf"), "%PDF-1.4\n");
    await options.setInputFiles("#resume", path.join(dir, "fake.pdf"));
    await options.waitForFunction(() => /not a PDF/.test(document.getElementById("status").textContent));
    await options.setInputFiles("#resume", path.join(dir, "New_Resume.pdf"));
    await options.waitForFunction(() => /New_Resume/.test(document.getElementById("who").textContent));
    await until(() => worker.evaluate(async () => (await chrome.storage.local.get("profile")).profile.resume.name === "New_Resume.pdf"), "the new resume is saved");
    assert.deepStrictEqual(await options.evaluate(() => [...document.querySelectorAll("input:not([type=file]), select, textarea")].filter((e) => e.offsetParent && !e.labels?.length && !e.getAttribute("aria-label")).length), 0, "every setting has a name");
    assert.deepStrictEqual(errors, []);
    console.log("panel: ok");
  } finally { await close(); fs.rmSync(dir, { recursive: true, force: true }); }
})().catch((e) => { console.error(e); process.exit(1); });
