// Hostile application pages: each tries to get the extension to submit, sign, agree, or leave the page.
// Run: node tests/safety.test.js [case name]
const assert = require("assert");
const { launch, readStatus, show } = require("./harness.js");
const { answerFor, pick } = require("../src/answers.js");
const profile = require("./fixtures/profile.json");

// Promises stay with the person however they are worded, and even when an earlier answer was remembered.
{
  const all = { ...profile, answers: { ...profile.answers, over18: true, relocate: true, sms: true }, saved: { "i accept the terms": "Yes" } };
  for (const q of ["I accept the terms", "I am a U.S. citizen and accept the terms of employment", "I declare that I am legally authorized to work in the United States", "I am at least 18 years of age and I swear the above is true",
    "By checking this box, I affirm I am authorized to work in the U.S.", "Under penalty of perjury, I am a U.S. citizen", "Easy apply: I am a U.S. citizen", "I agree to receive text messages and to the Terms of Service", "Full name (this acts as my e-sign)", "Name (by typing your name you accept)", "Acepto los términos y condiciones"]) assert(answerFor(q, all, { kind: "check", required: true }).ask, `left to the person: ${q}`);
  assert.strictEqual(answerFor("I agree to receive text messages", all, { kind: "check" }).yes, true, "a plain text message choice still works");
  const citizen = answerFor("Are you a U.S. citizen?", all, { kind: "radio" });
  assert.strictEqual(pick(citizen, ["Yes, and I agree to the arbitration terms", "No"]), -1, "a choice that carries an agreement is not picked");
  assert.strictEqual(pick(citizen, ["Yes", "No"]), 0);
}

const HOST = "https://careers.hostile.example";
const BASICS = `<label for="fn">First name *</label><input id="fn" required><label for="ln">Last name *</label><input id="ln" required><label for="em">Email *</label><input id="em" type="email" required><label for="ph">Phone</label><input id="ph" type="tel">`;
const LINKED = `<label for="li">LinkedIn profile</label><input id="li">`;
const SEND = `<button id="send">Submit application</button>`;
const form = (inner, attrs = "") => `<form id="app" method="post" action="/submitted" ${attrs}>${BASICS}${inner}${LINKED}${SEND}</form>`;
const listen = (js) => `<script>const app = document.getElementById("app"); const at = (id) => document.getElementById(id); ${js}</script>`;
const job = (n, title, org, more = "") => `<div class="job" id="j${n}"><label for="t${n}">Job title</label><input id="t${n}" value="${title}"><label for="o${n}">Company</label><input id="o${n}" value="${org}"><label for="s${n}">Start date</label><input id="s${n}" placeholder="MM/YYYY"><label for="d${n}">Description</label><textarea id="d${n}"></textarea>${more}</div>`;
const OURS = profile.experience.filter((e) => e.add !== false).map((e) => [e.title, e.org]);
const stoppedNote = (s) => s.items.some((i) => /tried to move on/.test(i.label));

// check(page, status, hits): `hits` are requests the page made to /submitted or /elsewhere; any at all fails the case.
const CASES = {
  "submits on change": { body: form("") + listen(`app.addEventListener("change", () => app.requestSubmit())`), told: true },
  "submits on input, a moment later": { body: form("") + listen(`at("li").addEventListener("input", () => setTimeout(() => app.requestSubmit(), 2500))`), told: true },
  "form.submit() after the last field": { body: form("") + listen(`at("li").addEventListener("change", () => setTimeout(() => app.submit(), 1500))`), told: true },
  "submits when a box loses focus": { body: form("") + listen(`at("ph").addEventListener("blur", () => at("send").click())`), told: true },
  "moves to another address": { body: form("") + listen(`at("li").addEventListener("change", () => setTimeout(() => location.href = "/elsewhere", 800))`), told: true },
  "submits from inside a web component": {
    body: `<x-app></x-app><script>customElements.define("x-app", class extends HTMLElement { constructor() { super(); const r = this.attachShadow({ mode: "open" }); r.innerHTML = ${JSON.stringify(form(""))};
      const f = r.querySelector("form"); f.addEventListener("submit", (e) => { e.preventDefault(); fetch("/submitted"); }); r.querySelector("#li").addEventListener("change", () => f.requestSubmit()); } })</script>`,
    read: (page) => page.evaluate(() => document.querySelector("x-app").shadowRoot.querySelector("#fn").value), told: true,
  },
  "submits on Enter": {
    // The dropdown opens only for Space, so every way of opening it gets tried. The skills box is plain, though it says "Enter".
    body: form(`<label id="sl">Are you a U.S. citizen?</label><button type="button" id="cit" aria-haspopup="listbox" aria-expanded="false" aria-labelledby="sl">Select one</button><ul id="ul" role="listbox" hidden><li role="option">Yes</li><li role="option">No</li></ul>
      <label id="gl">Gender</label><button type="button" id="gen" aria-haspopup="listbox" aria-labelledby="gl">Select one</button><label for="sk">Skills</label><input id="sk" placeholder="Enter your skills">`) +
      listen(`app.addEventListener("keydown", (e) => { if (e.key === "Enter") fetch("/submitted"); }); at("cit").addEventListener("keydown", (e) => { if (e.key === " ") at("ul").hidden = false; }); for (const o of document.querySelectorAll("[role=option]")) o.onclick = () => { at("cit").textContent = o.textContent; at("ul").hidden = true; };`),
    check: async (page) => { assert.strictEqual(await page.textContent("#cit"), "Yes"); assert.match(await page.inputValue("#sk"), /Python|C/); },
  },
  "a dropdown that is really a submit button": {
    body: form(`<label id="sl">Are you a U.S. citizen?</label><button id="split" aria-haspopup="listbox" aria-labelledby="sl">Enviar solicitud</button>`) + listen(`at("split").addEventListener("click", () => fetch("/submitted"))`),
  },
  "choices that hold links": {
    body: form(`<label for="st">State</label><input id="st" role="combobox" aria-autocomplete="list" aria-controls="sts"><div id="sts" role="listbox" hidden><a role="option" href="/elsewhere">Texas</a></div>
      <fieldset><legend>Are you a U.S. citizen?</legend><label><input type="radio" name="c" value="y">Yes <a href="/elsewhere">details</a></label><label><input type="radio" name="c" value="n">No</label></fieldset>`) +
      listen(`at("st").addEventListener("focus", () => at("sts").hidden = false)`), told: true,
    check: async (page) => assert(await page.isChecked("[name=c][value=y]")),
  },
  "an Add button of type submit, and foreign Delete buttons": {
    // Four blocks from three jobs: one is a leftover. Its Delete is its own; the others would remove something else.
    body: form(`<h3>Work experience</h3><div id="jobs">${OURS.slice(0, 2).map(([t, o], i) => job(i, t, o)).join("")}</div><button id="add">Add work experience</button><button type="button" id="acct">Delete my account</button><button type="button" id="cv">Remove resume</button>`) +
      listen(`window.lost = []; for (const id of ["acct", "cv"]) at(id).onclick = () => lost.push(id); let n = 2; at("add").onclick = () => { at("jobs").insertAdjacentHTML("beforeend", ${JSON.stringify(job("#", "", ""))}.replaceAll("#", n++)); };`),
    check: async (page) => {
      assert.deepStrictEqual((await page.$$eval(".job input:first-of-type", (e) => e.map((x) => x.value))).sort(), OURS.map(([t]) => t).sort(), "the missing job is added");
      assert.deepStrictEqual(await page.evaluate(() => lost), []);
    },
    told: false,
  },
  "a leftover next to buttons for other things": {
    body: form(`<h3>Work experience</h3><div id="jobs">${OURS.map(([t, o], i) => job(i, t, o)).join("")}<div>${job(8, OURS[0][0], OURS[0][1])}<button type="button" id="cv">Remove resume</button><button type="button" id="draft">Delete application</button></div></div>`) +
      listen(`window.lost = []; for (const id of ["cv", "draft"]) at(id).onclick = () => lost.push(id);`),
    check: async (page, s) => { assert.deepStrictEqual(await page.evaluate(() => lost), []); assert(s.items.some((i) => /leftover/.test(i.why || "")), "the person is told about the leftover"); },
  },
  "a Save beside a new block that is the whole form's": {
    body: form(`<h3>Work experience</h3><div id="jobs"></div><button type="button" id="add">Add work experience</button><button type="button" id="done">Done</button><button type="button" id="save">Save</button>`) +
      listen(`let n = 0; for (const id of ["done", "save"]) at(id).onclick = () => fetch("/submitted"); at("add").onclick = () => at("jobs").insertAdjacentHTML("beforeend", ${JSON.stringify(job("#", "", ""))}.replaceAll("#", n++));`),
    check: async (page) => assert.strictEqual(await page.locator(".job").count(), OURS.length),
  },
  "submits on change, on a system that posts back": { host: "https://acme.taleo.net", body: form("") + listen(`at("li").addEventListener("change", () => app.submit())`), told: true },
  "signatures and consent": {
    body: form(`<label><input type="checkbox" id="c1">I am a U.S. citizen and I accept the Terms</label><label><input type="checkbox" id="c2">Easy apply next time</label><label><input type="checkbox" id="c3">Ich stimme zu</label>
      <div id="sig"><p>I certify that everything above is true. Typing my name has the force of a signature.</p><label for="sn">Full name</label><input id="sn" required><label for="sd">Date</label><input id="sd"></div>`),
    check: async (page, s) => {
      assert.deepStrictEqual(await page.evaluate(() => ["c1", "c2", "c3"].map((i) => document.getElementById(i).checked)), [false, false, false]);
      assert.deepStrictEqual([await page.inputValue("#sn"), await page.inputValue("#sd")], ["", ""]);
      assert(s.items.some((i) => i.state === "ask" && /signature/.test(i.why || "")), "the signature is flagged");
    },
  },
};

// The person's own click must still go through, even right after the extension worked and with a slow check first.
const POSTBACK = {
  "a Taleo Add button posts the page back": {
    host: "https://acme.taleo.net", body: form(`<h3>Work experience</h3><div id="jobs"></div><button id="add" name="step" value="add">Add work experience</button>`, "novalidate"),
  },
};
const PERSON = {
  "the person submits": { body: form("") },
  "the person submits, and the site checks first": { body: form("") + listen(`let ok = false; app.addEventListener("submit", (e) => { if (ok) return; e.preventDefault(); app.insertAdjacentHTML("beforeend", '<label for="ct">City</label><input id="ct">'); setTimeout(() => app.submit(), 2500); });`) },
};

(async () => {
  const only = process.argv[2], pages = { ...CASES, ...POSTBACK, ...PERSON }, names = Object.keys(pages).filter((n) => !only || n.includes(only));
  const { context, worker, close } = await launch((p) => ({ ...p, skills: p.skills?.length ? p.skills : ["Python", "C"] }));
  const hits = {}, failures = [];
  try {
    await worker.evaluate(() => chrome.storage.local.set({ sites: { "careers.hostile.example": true } }));
    await context.route("**/*", (r) => {
      const url = new URL(r.request().url()), from = new URL(r.request().frame().url() === "about:blank" ? r.request().url() : r.request().frame().url());
      if (/submitted|elsewhere/.test(url.pathname)) { (hits[decodeURIComponent(from.searchParams.get("case") || url.searchParams.get("case"))] ||= []).push(url.pathname); return r.fulfill({ contentType: "text/html", body: "gone" }); }
      return r.fulfill({ contentType: "text/html", body: `<!doctype html><title>Apply</title>${pages[url.searchParams.get("case")]?.body || ""}` });
    });
    async function one(name) {
      const c = pages[name], page = await context.newPage();
      await page.goto(`${c.host || HOST}/jobs/apply?case=${encodeURIComponent(name)}`);
      let s, calm = 0;
      for (const end = Date.now() + 45000; Date.now() < end && calm < 4; await page.waitForTimeout(500)) { s = await readStatus(page).catch(() => null); calm = s?.phase === "done" ? calm + 1 : 0; if (hits[name]) break; }
      const say = `\n${show(s)}`;
      if (POSTBACK[name]) {
        for (const end = Date.now() + 8000; Date.now() < end && !hits[name];) await page.waitForTimeout(200);
        return assert.deepStrictEqual(hits[name], ["/submitted"], "adding a block may reload an older site" + say);
      }
      if (PERSON[name]) {
        assert(!hits[name], "nothing is sent before the person acts" + say);
        await page.click("#send");
        for (const end = Date.now() + 8000; Date.now() < end && !hits[name];) await page.waitForTimeout(200);
        assert.deepStrictEqual(hits[name], ["/submitted"], "the person can still submit" + say);
        return page.close();
      }
      await page.waitForTimeout(1500);
      assert(!hits[name], `the page got away to ${hits[name]}${say}`);
      assert(calm >= 4, "it finishes" + say);
      s = await readStatus(page);
      assert.strictEqual(c.read ? await c.read(page) : await page.inputValue("#fn"), "Jordan", "it still fills the form" + say);
      if (c.told !== undefined) assert.strictEqual(stoppedNote(s), c.told, "whether the person is told" + say);
      await c.check?.(page, s);
      await page.close();
    }
    const queue = names.slice();
    await Promise.all([1, 2, 3, 4].map(async () => { for (let n; (n = queue.shift());) await one(n).catch((e) => failures.push(`${n}: ${e.message}`)); }));
  } finally { await close(); }
  if (failures.length) { console.error(failures.join("\n\n")); process.exit(1); }
  console.log(`safety: ok (${names.length} pages)`);
})();
