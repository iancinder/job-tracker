// Opens pages in Chromium with the extension and the made-up profile loaded.
// Usage: node tests/harness.js <url> [screenshot.png]     prints what the extension did. Never submits.
const path = require("path"), fs = require("fs"), os = require("os");
const { chromium } = require("playwright");
const EXT = path.resolve(__dirname, "..");

async function launch(change = (p) => p) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "jaf-"));
  const context = await chromium.launchPersistentContext(dir, { channel: "chromium", headless: true, viewport: { width: 1300, height: 1000 }, args: [`--disable-extensions-except=${EXT}`, `--load-extension=${EXT}`] });
  const worker = context.serviceWorkers()[0] || await context.waitForEvent("serviceworker");
  const profile = change(JSON.parse(fs.readFileSync(path.join(__dirname, "fixtures/profile.json"), "utf8")));
  await worker.evaluate((p) => chrome.storage.local.set({ profile: p }), profile);
  return { context, worker, close: async () => { await context.close(); fs.rmSync(dir, { recursive: true, force: true }); } };
}

// The panel is a closed shadow root, so read it through the content script's own world.
async function readStatus(page) {
  const cdp = await page.context().newCDPSession(page);
  const contexts = [];
  cdp.on("Runtime.executionContextCreated", (e) => contexts.push(e.context));
  await cdp.send("Runtime.enable");
  const ctx = contexts.filter((c) => c.name === "Application Autofill");
  let best = null;
  for (const c of ctx) {
    const r = await cdp.send("Runtime.evaluate", { contextId: c.id, returnByValue: true, expression: "globalThis.JAF?.panel?.last?.() || null" }).catch(() => null);
    if (r?.result?.value) best = r.result.value;
  }
  await cdp.detach();
  return best;
}

async function waitDone(page, ms = 60000) {
  const end = Date.now() + ms;
  let s;
  while (Date.now() < end) { s = await readStatus(page); if (s && ["done", "offer", "setup"].includes(s.phase)) return s; await page.waitForTimeout(500); }
  return s;
}
const show = (s) => !s ? "no panel" : `${s.site} [${s.phase}] ${s.message}\n` + (s.items || []).map((i) => `  ${i.state.padEnd(8)} ${i.label.slice(0, 90)} | ${i.was ? `${i.was.slice(0, 60)} => ` : ""}${(i.now || i.why || "").slice(0, 100).replace(/\n/g, "\\n")}`).join("\n");

module.exports = { launch, readStatus, waitDone, show, EXT };

if (require.main === module) (async () => {
  const [url, shot] = process.argv.slice(2);
  const { context, worker, close } = await launch();
  const page = await context.newPage();
  page.on("console", (m) => { if (/autofill/i.test(m.text())) console.log("console:", m.text()); });
  await worker.evaluate((h) => chrome.storage.local.set({ sites: { [h]: true } }), new URL(url).hostname);
  await page.goto(url, { waitUntil: "domcontentloaded" });
  await page.waitForTimeout(3000);
  if ((await readStatus(page))?.phase === "waiting") await page.evaluate(() => { const f = [...document.querySelectorAll("input,textarea")].find((e) => e.type !== "hidden" && e.getBoundingClientRect().width > 5); f?.scrollIntoView(); });
  const s = await waitDone(page);
  await page.waitForTimeout(6000);
  console.log(show(await readStatus(page) || s));
  if (shot) await page.screenshot({ path: shot, fullPage: true });
  await close();
})();
