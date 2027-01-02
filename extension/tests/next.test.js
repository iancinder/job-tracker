// Next issue, by button and by Alt+N: page order, skips what is answered, goes round, and works from inside a frame.
// Run: node tests/next.test.js
const assert = require("assert");
const { launch, waitDone, readStatus } = require("./harness.js");
const gap = '<div style="height:1100px"></div>';
const FORM = `<!doctype html><title>Job application</title><form>
<label>First name* <input id="first" required></label><label>Last name* <input id="last" required></label><label>Email* <input id="mail" required></label><label>Resume <input type="file" id="cv"></label>
${gap}<label>Which lab tools have you used?* <input id="tools" required></label>
${gap}<fieldset id="night"><legend>Can you work night shifts?*</legend><label><input type="radio" name="n" id="ny" required>Yes</label><label><input type="radio" name="n">No</label></fieldset>
${gap}<label>What is your favorite sensor?* <input id="sensor" required></label>
${gap}<label>Race <select id="race"><option value="">Select</option><option>Asian</option><option>White</option></select></label></form>`;

(async () => {
  const { context, close } = await launch();
  try {
    await context.route("**/*", (r) => r.fulfill({ contentType: "text/html", body: new URL(r.request().url()).host === "outer.example" ? `<title>Careers</title><h1>Careers</h1><iframe src="https://job-boards.greenhouse.io/embed/job_app?for=x&token=1" width="900" height="6000"></iframe>` : FORM }));
    // The panel is closed to the page, so press its button from the extension's own world.
    async function press(page, name) {
      const cdp = await context.newCDPSession(page), ids = [];
      cdp.on("Runtime.executionContextCreated", (e) => { if (e.context.name === "Application Autofill") ids.push(e.context.id); });
      await cdp.send("Runtime.enable");
      let done = false;
      for (const contextId of ids) done ||= (await cdp.send("Runtime.evaluate", { contextId, returnByValue: true, expression: `(() => { const b = [...(JAF.panel.root()?.querySelectorAll("button") || [])].find((x) => (x.getAttribute("aria-label") || x.textContent).startsWith(${JSON.stringify(name)})); b?.click(); return Boolean(b); })()` })).result.value;
      await cdp.detach();
      await page.waitForTimeout(250);
      return done;
    }
    async function card(page) {
      const cdp = await context.newCDPSession(page), ids = [];
      cdp.on("Runtime.executionContextCreated", (e) => { if (e.context.name === "Application Autofill") ids.push(e.context.id); });
      await cdp.send("Runtime.enable");
      const r = await cdp.send("Runtime.evaluate", { contextId: ids[0], returnByValue: true, expression: `(() => { const c = JAF.panel.root().querySelector(".card"), b = c.getBoundingClientRect(); return [b.top >= 0 && b.left >= 0 && b.bottom <= innerHeight && b.right <= innerWidth, c.classList.contains("small")]; })()` });
      await cdp.detach();
      return r.result.value;
    }
    const at = (frame) => frame.evaluate(() => { const r = document.activeElement.getBoundingClientRect(); return [document.activeElement.id, r.top >= 0 && r.bottom <= innerHeight]; });
    const key = async (page) => { await page.keyboard.press("Alt+KeyN"); await page.waitForTimeout(250); };

    const page = await context.newPage();
    await page.goto("https://job-boards.greenhouse.io/x/jobs/1");
    await waitDone(page); await page.waitForTimeout(1500);
    assert(await press(page, "Next issue"));
    assert.deepStrictEqual(await at(page), ["tools", true]);
    await key(page); assert.deepStrictEqual(await at(page), ["ny", true]);
    await key(page); assert.deepStrictEqual(await at(page), ["sensor", true]);
    await page.keyboard.type("Hall effect");
    await key(page); assert.deepStrictEqual(await at(page), ["tools", true], "round again");
    await page.keyboard.type("Oscilloscope");
    await key(page); assert.deepStrictEqual(await at(page), ["ny", true]);
    assert.strictEqual(await page.inputValue("#tools"), "Oscilloscope", "the shortcut types nothing");
    await page.keyboard.press("Space"); await page.waitForTimeout(900);
    assert((await readStatus(page)).items.every((i) => i.state !== "ask"));
    await key(page); assert.deepStrictEqual(await at(page), ["race", true], "then what to check");
    assert(await press(page, "Next to check"));
    // Night shifts spans the page, so the panel folded up for it. It must come back in full and stay on screen.
    assert.deepStrictEqual(await card(page), [true, false]);

    const again = await context.newPage();
    await again.goto("https://job-boards.greenhouse.io/x/jobs/2");
    await waitDone(again); await again.waitForTimeout(1500);
    assert(await press(again, "Minimize"));
    assert(await press(again, "Next issue"), "the button stays when the panel is minimized");
    assert.deepStrictEqual(await at(again), ["tools", true]);

    const outer = await context.newPage();
    await outer.goto("https://outer.example/");
    await waitDone(outer); await outer.waitForTimeout(1500);
    await key(outer); // pressed on the page around the form
    const frame = outer.frames()[1];
    assert.strictEqual((await at(frame))[0], "tools");
    await key(outer); // the cursor is now inside the frame
    assert.strictEqual((await at(frame))[0], "ny");
    console.log("next ok");
  } finally { await close(); }
})().catch((e) => { console.error(e); process.exit(1); });
