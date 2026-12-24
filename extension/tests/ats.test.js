// Lever-like and Ashby-like pages with invented companies, served to the real hosts' addresses without touching them.
// Run: node tests/ats.test.js
const assert = require("assert");
const { launch, waitDone, readStatus, show } = require("./harness");

const LEVER = `<!doctype html><title>Example Rockets - Avionics Intern</title><body><h1>Avionics Intern</h1>
<button type="button"><span class="loading">Apply with another site</span></button>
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
<fieldset><p>Voluntary Self-Identification of Disability, Form CC-305</p>
<div class="application-question"><label><div class="application-label">Disability status</div><div class="application-field"><select name="eeo[disability]"><option value="">Select ...</option><option>Yes, I have a disability, or have had one in the past</option><option>No, I do not have a disability and have not had one in the past</option></select></div></label></div>
<div class="application-question"><label><div class="application-label">Name</div><div class="application-field"><input type="text" name="eeo[disabilitySignature]" placeholder="Enter your full name"></div></label></div>
<div class="application-question"><label><div class="application-label">Date</div><div class="application-field"><input type="text" name="eeo[disabilitySignatureDate]" placeholder="MM/DD/YYYY"></div></label></div></fieldset>
<div class="application-question"><label><div class="application-label multiple-choice">Which office can you commute to on-site?</div><div class="application-field"><ul><li><label><input type="radio" name="office" value="y"><span>Yes, any of them</span></label></li><li><label><input type="radio" name="office" value="n"><span>No, none</span></label></li></ul></div></label></div>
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
const months = ["January", "February", "March", "April", "May", "June", "August"], years = ["2024", "2025", "2026", "2027", "2028", "2029"];
const ASHBY = `<!doctype html><title>Firmware Intern @ Example Labs</title><body>
<div class="section"><h2>Apply</h2><p>Thanks for your interest in joining Example Labs! Are you a robot? Please read our privacy policy first.</p>
${entry("Name", '<input type="text" name="_systemfield_name" id="_systemfield_name" required>', true)}
${entry("Email", '<input type="email" name="_systemfield_email" required>', true)}
${entry("Resume", '<input type="file" id="_systemfield_resume">', true)}
${entry("Are you authorized to work in the United States?", radios("auth", ["Yes", "No", "I require sponsorship"]), true, "fieldset")}
${entry("Will you require sponsorship now or in the future?", '<div class="_yesno_x"><button type="button">Yes</button><button type="button">No</button><input type="checkbox" tabindex="-1" style="display:none"></div>', true)}
${entry("Which term(s) are you available to intern?", radios("term", ["Fall 2026", "Summer 2027"], "checkbox"), true, "fieldset")}
${entry("Expected Graduation Date", '<div class="react-datepicker-wrapper"><input type="text" placeholder="Pick date..."></div>', true)}
${entry("Phone", `<input type="tel" name="phone" required><div><p>Check <strong>Yes</strong> or <strong>No</strong> to agree to messages from Example Labs.</p>
 <ul>${["SMS", "WhatsApp"].map((n) => `<li><p class="_consentRadioGroupItemLabel_x">${n}</p><div>${["Yes", "No"].map((v) => `<label><input type="radio" name="${n}" value="${v}"><div><p>${v} - I ${v === "No" ? "do not " : ""}consent</p></div></label>`).join("")}</div></li>`).join("")}</ul></div>`, true)}
${entry("I certify that everything here is true", '<div><label><input type="checkbox" name="cert">Yes</label></div>', true)}
${entry("Start Date", '<div class="react-datepicker-wrapper"><input type="text" id="from" placeholder="Pick date..."></div>', true)}
${entry("Education History", '<div id="schools"></div><button type="button" id="addSchool">+ Add Education</button>', true)}
<button type="submit" id="go">Submit Application</button></div>
<template id="tpl"><div class="edu"><div><label class="ashby-application-form-question-title _required_x">School</label><div><input class="ashby-application-form-input-autocomplete" placeholder="Search schools..." aria-autocomplete="list" role="combobox" id="schoolNN"></div></div>
 <div><label class="ashby-application-form-question-title" for="maj">Field of Study</label><input id="maj" type="text"></div>
 <div><label class="ashby-application-form-question-title">Start Date</label><div>MONTHSYEARS</div></div>
 <div><label class="ashby-application-form-question-title">End Date</label><div>MONTHSYEARS</div></div>
 <label class="ashby-application-form-question-title" for="cur"><div><span><input type="checkbox" id="cur"></span>Still Student?</div></label></div></template>
<div id="pop" role="listbox" style="display:none"></div>
<script>
window.submits = 0; go.onclick = () => submits++;
for (const b of document.querySelectorAll("._yesno_x button")) b.onclick = () => { for (const x of b.parentElement.children) x.className = ""; b.className = "_active_x"; };
let active; const wire = () => { const n = schools.children.length; schools.insertAdjacentHTML("beforeend", tpl.innerHTML.replaceAll("NN", n)); const el = document.querySelector("#school" + n); el.addEventListener("input", () => { active = el; suggest(el); }); };
wire(); addSchool.onclick = wire;
schools.addEventListener("change", (e) => { const m = e.target.previousElementSibling; if (/^20/.test(e.target.value) && !m.value) m.value = "June"; }); // as Ashby does
const suggest = (school) => setTimeout(() => { pop.style.display = "block"; pop.innerHTML = /texas/i.test(school.value) ? ["System", "at Tyler", "at Austin"].map((s) => '<div role="option"><div>The University of Texas ' + s + '</div><div>United States</div></div>').join("") : /example/i.test(school.value) ? '<div role="option"><div>Example State University</div></div>' : ""; }, 200);
pop.addEventListener("click", (e) => { active.value = e.target.closest("[role=option]").firstChild.textContent; pop.style.display = "none"; });
</script>`.replaceAll("MONTHSYEARS", options("Month...", months) + options("Year...", years));

(async () => {
  const { context, close } = await launch((p) => {
    Object.assign(p.answers, { disability: false, onsite: true, sms: true, startDate: "May 17, 2027" });
    p.education[1].add = true; // a second school, which the form has no block for yet
    return p;
  });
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
    assert(Date.now() - started < 20000, "footer text about resumes and a button's own spinner must not look like a resume being read");
    const val = (n) => page.inputValue(`[name="${n}"]`);
    assert.equal(await val("name"), "Jordan Rivera");
    assert.equal(await val("location"), "Austin, TX, USA");
    assert.match(await val("selectedLocation"), /Austin, TX/);
    assert.equal(await val("eeo[race]"), "White (Not Hispanic or Latino)");
    assert.equal(item(s, "Race").label, "Race");
    assert.equal(await page.isChecked('[name=office][value=y]'), true, "the question's own label is not part of its first choice");
    assert.equal(await val("eeo[disabilitySignature]"), "Jordan Rivera");
    const now = new Date(), two = (n) => String(n).padStart(2, "0");
    assert.equal(await val("eeo[disabilitySignatureDate]"), `${two(now.getMonth() + 1)}/${two(now.getDate())}/${now.getFullYear()}`);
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
    assert.equal(await page.inputValue("#school0"), "The University of Texas at Austin");
    assert.deepEqual(await page.$$eval("select", (l) => l.map((e) => e.value)), ["", "", "May", "2028", "August", "2025", "May", "2026"], show(s));
    assert.equal(await page.inputValue("#school1"), "Example State University");
    assert.equal(await page.$$eval("#cur", (l) => l.map((e) => e.checked).join()), "true,false");
    assert.deepEqual(s.items.filter((i) => /Field of Study/.test(i.label)).map((i) => i.now), ["Electrical and Computer Engineering", "Engineering"], "both schools are reported, though Ashby repeats the ids");
    assert.equal(s.items.some((i) => i.label === "Education History"), false, show(s));
    assert.deepEqual(s.items.filter((i) => i.state === "fixed" && /Date/.test(i.label)), [], "a month the site picked itself was not a mistake we corrected");
    assert.equal(item(s, "I certify").state, "ask", "a box that says only Yes is named after its heading");
    const start = s.items.filter((i) => /: Start Date/.test(i.label) && !i.now);
    assert.deepEqual(start.map((i) => [i.state, i.why]), [["optional", "Not on your resume"]], "a missing start date is mentioned once");
    assert.equal(await page.inputValue("#from"), "05/17/2027");
    assert.equal(await page.isChecked('[name=SMS][value=Yes]'), true, show(s));
    assert.equal(await page.isChecked('[name=WhatsApp]'), false);
    assert.equal(item(s, "WhatsApp").state, "optional", "consent under Phone is its own question");
    assert.equal(await page.evaluate(() => window.submits), 0);
  }
  try {
    const done = await Promise.allSettled([lever(), ashby()]);
    for (const d of done) if (d.status === "rejected") throw d.reason;
    assert.deepEqual(posts, []);
    console.log("ats: ok");
  } finally { await close(); }
})().catch((e) => { console.error(e); process.exit(1); });
