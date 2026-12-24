// An invented company's own careers site at a host the extension has never seen.
// Run: node tests/portal.test.js
const assert = require("assert"), fs = require("fs"), path = require("path");
const { launch, readStatus, waitDone, show } = require("./harness.js");

// DACA as the question is a No for a citizen; DACA as an example of a valid status must not turn "eligible to work" into No.
{
  const { answerFor } = require("../src/answers.js");
  const profile = require("./fixtures/profile.json");
  const say = (q) => answerFor(q, profile, { kind: "radio", required: true });
  assert.strictEqual(say("Are you a current recipient of Deferred Action for Childhood Arrivals (DACA)?").yes, false);
  assert.strictEqual(say("Are you legally eligible to work in the United States? (You are eligible if you are a U.S. citizen or have a valid work authorization, including under the DACA program.)").yes, true);
}
const PAGE = fs.readFileSync(path.join(__dirname, "fixtures/portal.html"), "utf8");
const HOST = "https://careers.northwind-robotics.example";

const ORDINARY = {
  "/login": ["Sign in", `<form><label>Email<input type="email"></label><label>Password<input type="password"></label><button>Sign in</button></form>`],
  "/contact": ["Contact us", `<form><label>Name<input></label><label>Email<input type="email"></label><label>Phone<input type="tel"></label><label>Message<textarea></textarea></label><button>Send</button></form>`],
  "/news": ["Newsletter", `<form><label>First name<input></label><label>Email<input type="email"></label><button>Subscribe</button></form>`],
};

(async () => {
  const { context, close } = await launch();
  try {
    await context.route("**/*", (r) => {
      const url = new URL(r.request().url());
      if (url.origin !== HOST) return r.abort();
      const simple = ORDINARY[url.pathname];
      return r.fulfill({ contentType: "text/html", body: simple ? `<!doctype html><title>${simple[0]}</title>${simple[1]}` : PAGE });
    });

    await Promise.all(Object.keys(ORDINARY).map(async (p) => {
      const page = await context.newPage();
      await page.goto(HOST + p);
      await page.waitForTimeout(4500);
      assert.strictEqual(await readStatus(page), null, `${p} is not an application`);
      await page.close();
    }));

    const page = await context.newPage();
    await page.goto(`${HOST}/jobs/hardware-intern/apply`);
    const offer = await waitDone(page, 10000);
    assert.strictEqual(offer?.phase, "offer", "an unknown site gets an offer first");
    await page.waitForTimeout(1500);
    const before = await page.evaluate(() => [...document.querySelectorAll("input, textarea")].map((e) => e.type === "file" ? e.files.length : e.type === "checkbox" ? e.checked : e.value));
    assert(before.every((v) => !v), "nothing is filled or attached before consent");

    // Accept the offer the way the panel's button does.
    await page.bringToFront();
    const box = await page.evaluate(() => ({ w: innerWidth, h: innerHeight }));
    await page.mouse.click(box.w - 16 - 340 + 75, box.h - 16 - 27);
    const until = Date.now() + 40000;
    let s;
    do { await page.waitForTimeout(400); s = await readStatus(page); } while (s?.phase !== "done" && Date.now() < until);
    assert.strictEqual(s.phase, "done", "it finishes after consent");
    const got = await page.evaluate(() => ({
      file: document.getElementById("cv").files[0]?.name, full: full.value, mail: mail.value, tel: tel.value, linkedin: document.querySelector("x-field").shadowRoot.querySelector("input").value,
      nick: nick.value, state: document.getElementById("state-shown").textContent, auth: auth.textContent, why: why.value, agree: agree.checked,
      search: document.querySelector("[name=q]").value, news: document.getElementById("news-mail").value, submits: window.submits,
      jobs: [...document.querySelectorAll(".job")].map((j) => { const v = (k) => j.querySelector(`[id^=${k}]`); return { title: v("t").value, org: v("o").value, city: v("c").value, phone: v("p").value, start: v("s").value, end: v("e").value, now: v("w").checked, text: v("d").value }; }),
    }));
    const say = `\n${show(s)}\n${JSON.stringify(got, null, 1)}`;
    assert.strictEqual(got.file, "Jordan_Rivera_Resume.pdf", say);
    assert.strictEqual(got.full, "Jordan Rivera", say);
    assert.strictEqual(got.mail, "jordan.rivera@example.com", say);
    assert.strictEqual(got.tel, "5125550142", say);
    assert.strictEqual(got.linkedin, "https://linkedin.com/in/jordan-rivera-example", say);
    assert.strictEqual(got.state, "Texas", say);
    assert.strictEqual(got.auth, "Yes", say);
    assert.deepStrictEqual([got.nick, got.search, got.news], ["", "", ""], "trap, search and newsletter stay empty" + say);
    assert.deepStrictEqual([got.why, got.agree], ["", false], "written answers and promises are left alone" + say);
    const jobs = Object.fromEntries(got.jobs.map((j) => [j.title, j]));
    assert.deepStrictEqual(Object.keys(jobs).sort(), ["Embedded Engineer", "Undergraduate Researcher", "Workshop Officer"], say);
    assert.strictEqual(got.jobs.length, 3, say);
    const a = jobs["Embedded Engineer"], b = jobs["Undergraduate Researcher"], c = jobs["Workshop Officer"];
    assert.deepStrictEqual([a.org, a.city, a.phone, a.start, a.end, a.now], ["Longhorn Solar Racing", "", "", "08/2026", "", true], say);
    assert.match(a.text, /^• Wrote CAN bus firmware .* fault response from 80 ms to 6 ms\.\n• Built a hardware-in-the-loop/, say);
    assert.deepStrictEqual([b.org, b.phone, b.start, b.end, b.now], ["Power Systems Lab, Example State University", "", "01/2026", "05/2026", false], say);
    assert.deepStrictEqual([c.org, c.start, c.end], ["IEEE Student Branch, Example State University", "09/2025", "06/2026"], say);
    assert(s.items.some((i) => i.state === "ask" && /Why do you want/.test(i.label)), "the written question is flagged" + say);
    assert(s.items.some((i) => i.state === "fixed" && /Job title/.test(i.label)), "corrections are reported" + say);
    assert.strictEqual(got.submits, 0, "it never submits" + say);

    // Agreeing once is enough for this site.
    await page.reload();
    await page.waitForTimeout(3000);
    assert.notStrictEqual((await readStatus(page))?.phase, "offer", "the site is remembered");
    console.log("portal: ok");
  } finally { await close(); }
})().catch((e) => { console.error(e.message); process.exit(1); });
