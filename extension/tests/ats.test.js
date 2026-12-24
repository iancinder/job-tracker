// Lever-like and Ashby-like pages with invented companies, served to the real hosts' addresses without touching them.
// Run: node tests/ats.test.js
const assert = require("assert");
const { launch, waitDone, readStatus, show } = require("./harness");

const LEVER = `<!doctype html><title>Example Rockets - Avionics Intern</title><body><h1>Avionics Intern</h1>
<form id="f" method="post" action="/examplerockets/1/apply">
<div class="application-question"><label><div class="application-label">Resume/CV <span class="required">✱</span></div><div class="application-field"><input type="file" id="resume-upload-input" name="resume"><span class="done"></span></div></label></div>
<div class="application-question"><label><div class="application-label">Full name<span class="required">✱</span></div><div class="application-field"><input type="text" name="name" required></div></label></div>
<div class="application-question"><label><div class="application-label">Email<span class="required">✱</span></div><div class="application-field"><input type="email" name="email" required></div></label></div>
<div class="application-question"><label><div class="application-label">Phone</div><div class="application-field"><input type="text" name="phone"></div></label></div>
<div class="application-question"><label><div class="application-label">Current location <span class="required">✱</span></div><div class="application-field">
  <input class="location-input" id="location-input" type="text" name="location" required><input id="selected-location" type="hidden" name="selectedLocation">
  <div class="dropdown-container" style="display:none"><div class="dropdown-results"></div><div class="dropdown-no-results">No location found. Try entering a different location</div></div></div></label></div>
<div class="application-question"><label><div class="application-label">Current company</div><div class="application-field"><input type="text" name="org"></div></label></div>
<div class="application-question"><label><div class="application-label">Race<a title="details"><svg></svg></a></div><div class="application-field"><select name="eeo[race]"><option value="">Select ...</option><option>Hispanic or Latino</option><option>White (Not Hispanic or Latino)</option><option>Asian (Not Hispanic or Latino)</option></select>
  <div class="eeo-notes">Hispanic or Latino A person of Cuban, Mexican or Puerto Rican culture</div></div></label></div>
<div id="more"></div><button type="submit" id="btn-submit">Submit application</button></form>
<footer>We may use tools for reviewing applications, analyzing resumes, or assessing responses.</footer>
<script>
window.submits = 0; f.addEventListener("submit", (e) => { e.preventDefault(); submits++; });
const set = (n, v) => { document.querySelector('[name="' + n + '"]').value = v; };
document.querySelector("#resume-upload-input").addEventListener("change", (e) => {
  document.querySelector(".done").textContent = "Uploading..."; const name = e.target.files[0].name;
  setTimeout(() => { document.querySelector(".done").textContent = name; set("name", "Embedded Engineer"); set("org", "Aug 2026 - Present"); set("location", "Example State University"); }, 1200);
  setTimeout(() => { set("org", "Longhorn"); window.late = true; }, 6500);
});
const loc = document.querySelector("#location-input"), box = document.querySelector(".dropdown-container"), res = document.querySelector(".dropdown-results"); let t;
loc.addEventListener("keydown", () => { clearTimeout(t); t = setTimeout(() => { box.style.display = "block"; res.innerHTML = /austin/i.test(loc.value) ? '<div class="dropdown-location">Austin, MN, USA</div><div class="dropdown-location">Austin, TX, USA</div>' : ""; }, 300); });
res.addEventListener("mousedown", (e) => { loc.value = e.target.textContent; document.querySelector("#selected-location").value = JSON.stringify({ name: loc.value }); box.style.display = "none"; });
loc.addEventListener("blur", () => { if (box.style.display !== "none") { box.style.display = "none"; loc.value = ""; } });
</script>`;

const entry = (title, inner, req, tag = "div") => `<${tag} class="_fieldEntry_x ashby-application-form-field-entry"><label class="_heading_x ${req ? "_required_x" : ""} ashby-application-form-question-title">${title}</label>${inner}</${tag}>`;
const radios = (n, opts, type = "radio") => opts.map((o, i) => `<div class="_option_x"><span><input type="${type}" id="${n}${i}" name="${type === "radio" ? n : o}"></span><label for="${n}${i}" class="_label_x">${o}</label></div>`).join("");
const options = (first, list) => `<select><option value="">${first}</option>${list.map((o) => `<option>${o}</option>`).join("")}</select>`;
const months = ["January", "February", "March", "April", "May", "June"], years = ["2024", "2025", "2026", "2027", "2028", "2029"];
const ASHBY = `<!doctype html><title>Firmware Intern @ Example Labs</title><body>
<div class="section"><h2>Apply</h2><p>Thanks for your interest in joining Example Labs! Are you a robot? Please read our privacy policy first.</p>
${entry("Name", '<input type="text" name="_systemfield_name" id="_systemfield_name" required>', true)}
${entry("Email", '<input type="email" name="_systemfield_email" required>', true)}
${entry("Resume", '<input type="file" id="_systemfield_resume">', true)}
${entry("Are you authorized to work in the United States?", radios("auth", ["Yes", "No", "I require sponsorship"]), true, "fieldset")}
${entry("Will you require sponsorship now or in the future?", '<div class="_yesno_x"><button type="button">Yes</button><button type="button">No</button><input type="checkbox" tabindex="-1" style="display:none"></div>', true)}
${entry("Which term(s) are you available to intern?", radios("term", ["Fall 2026", "Summer 2027"], "checkbox"), true, "fieldset")}
${entry("Expected Graduation Date", '<div class="react-datepicker-wrapper"><input type="text" placeholder="Pick date..."></div>', true)}
${entry("Education History", `<div>
 <div><label class="ashby-application-form-question-title _required_x">School</label><div><input class="ashby-application-form-input-autocomplete" placeholder="Search schools..." aria-autocomplete="list" role="combobox" id="school"></div></div>
 <div><label class="ashby-application-form-question-title" for="maj">Field of Study</label><input id="maj" type="text"></div>
 <div><label class="ashby-application-form-question-title">End Date</label><div>${options("Month...", months)}${options("Year...", years)}</div></div></div>`, true)}
<button type="submit" id="go">Submit Application</button></div>
<div id="pop" role="listbox" style="display:none"></div>
<script>
window.submits = 0; go.onclick = () => submits++;
for (const b of document.querySelectorAll("._yesno_x button")) b.onclick = () => { for (const x of b.parentElement.children) x.className = ""; b.className = "_active_x"; };
school.addEventListener("input", () => setTimeout(() => { pop.style.display = "block"; pop.innerHTML = /texas/i.test(school.value) ? ["System", "at Tyler", "at Austin"].map((s) => '<div role="option"><div>The University of Texas ' + s + '</div><div>United States</div></div>').join("") : ""; }, 200));
pop.addEventListener("click", (e) => { school.value = e.target.closest("[role=option]").firstChild.textContent; pop.style.display = "none"; });
</script>`;

(async () => {
  const { context, close } = await launch();
  const posts = [];
  await context.route("**/*", (r) => {
    const q = r.request(), u = new URL(q.url());
    if (q.method() !== "GET") { posts.push(q.url()); return r.abort(); }
    if (q.resourceType() !== "document") return r.abort();
    return r.fulfill({ contentType: "text/html; charset=utf-8", body: u.hostname === "jobs.lever.co" ? LEVER : ASHBY });
  });
  const item = (s, label) => s.items.find((i) => i.label.startsWith(label)) || {};
  async function lever() {
    const page = await context.newPage();
    const started = Date.now();
    await page.goto("https://jobs.lever.co/examplerockets/1/apply");
    let s = await waitDone(page);
    assert.equal(s.phase, "done", show(s));
    assert(Date.now() - started < 15000, "footer text about resumes must not look like a resume being read");
    const val = (n) => page.inputValue(`[name="${n}"]`);
    assert.equal(await val("name"), "Jordan Rivera");
    assert.equal(await val("location"), "Austin, TX, USA");
    assert.match(await val("selectedLocation"), /Austin, TX/);
    assert.equal(await val("eeo[race]"), "White (Not Hispanic or Latino)");
    assert.equal(item(s, "Race").label, "Race");
    assert.equal(item(s, "Full name").state, "fixed", show(s));
    assert.equal(item(s, "Full name").was, "Embedded Engineer");

    await page.click('[name="phone"]', { clickCount: 3 });
    await page.keyboard.type("5125559999");
    await page.waitForFunction(() => window.late, null, { timeout: 15000 });
    // A question that appears later triggers another pass, which also repairs the late overwrite.
    await page.evaluate(() => { more.innerHTML = '<div class="application-question"><label><div class="application-label">LinkedIn URL</div><input type="text" name="li"></label></div>'; });
    await page.waitForFunction(() => document.querySelector('[name="li"]').value && document.querySelector('[name="org"]').value === "Longhorn Solar Racing", null, { timeout: 15000 });
    assert.equal(await val("phone"), "5125559999", "the person's own edit survives");
    assert.equal(await page.evaluate(() => window.submits), 0);
  }
  async function ashby() {
    const page = await context.newPage();
    await page.goto("https://jobs.ashbyhq.com/examplelabs/00000000-0000-4000-8000-000000000000/application");
    const s = await waitDone(page);
    assert.equal(s.phase, "done", show(s));
    assert.equal(await page.isChecked("#auth0"), true, show(s));
    assert.equal(item(s, "Are you authorized").state, "filled", "label comes from the question, not the introduction");
    assert.equal(await page.textContent("._active_x"), "No");
    assert.equal(item(s, "Which term").state, "ask");
    assert.equal(item(s, "Expected Graduation").why, "The form wants an exact day");
    assert.equal(await page.inputValue("#school"), "The University of Texas at Austin");
    assert.deepEqual(await page.$$eval("select", (l) => l.map((e) => e.value)), ["May", "2028"]);
    assert.equal(await page.evaluate(() => window.submits), 0);
  }
  try {
    const done = await Promise.allSettled([lever(), ashby()]);
    for (const d of done) if (d.status === "rejected") throw d.reason;
    assert.deepEqual(posts, []);
    console.log("ats: ok");
  } finally { await close(); }
})().catch((e) => { console.error(e); process.exit(1); });
