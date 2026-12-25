const $ = (id) => document.getElementById(id);
const store = chrome.storage.local;
let profile = null, sites = {}, timer = 0;

const el = (tag, props = {}, ...kids) => { const n = Object.assign(document.createElement(tag), props); n.append(...kids.filter(Boolean)); return n; };

const YES_NO = [["", "Leave for me"], ["true", "Yes"], ["false", "No"]];
// Forms ask these all the time and a resume does not answer them. Blank ones are left for the person.
const ANSWERS = [
  ["hispanic", "Are you Hispanic or Latino?", YES_NO], ["veteran", "Are you a protected veteran?", YES_NO], ["disability", "Do you have a disability?", YES_NO],
  ["over18", "Are you 18 or older?", YES_NO], ["previousEmployee", "Have you worked for the company before?", YES_NO], ["relocate", "Are you willing to relocate?", YES_NO],
  ["onsite", "Can you work on site?", YES_NO], ["sms", "Do you agree to text messages about your application?", YES_NO],
  ["heardAbout", "How did you hear about us?"], ["clearance", "Security clearance (write None if you have none)"], ["startDate", "Earliest start date"], ["salary", "Desired pay"], ["pronouns", "Pronouns"],
];
const FACTS = [["usCitizen", "U.S. citizen", YES_NO], ["workAuthorizedUS", "Authorized to work in the U.S.", YES_NO], ["needsSponsorship", "Needs visa sponsorship", YES_NO], ["gender", "Gender"], ["race", "Race"]];
const PERSON = [["firstName", "First name"], ["middleName", "Middle name"], ["lastName", "Last name"], ["preferredName", "Preferred first name, if different"], ["email", "Email"], ["schoolEmail", "School email"], ["phone", "Phone"], ["address1", "Street address"], ["city", "City"], ["state", "State"], ["stateCode", "State code"], ["zip", "ZIP code"], ["county", "County"], ["country", "Country"], ["linkedin", "LinkedIn"], ["github", "GitHub"], ["website", "Website or portfolio"]];
const JOB = [["title", "Title"], ["org", "Organization"], ["start", "Start (YYYY-MM)"], ["end", "End (YYYY-MM)"], ["location", "Location"], ["current", "I currently work here", "check"], ["add", "Add this even when the site misses it", "check-on"], ["bullets", "Description, one point per line", "lines"]];
const LEVELS = [["", "None"], ["highschool", "High school"], ["associate", "Associate"], ["bachelor", "Bachelor's"], ["master", "Master's"], ["doctor", "Doctorate"]];
const SCHOOL = [["school", "School"], ["level", "Degree level", LEVELS], ["degree", "Degree name"], ["field", "Major"], ["start", "Start (YYYY-MM)"], ["end", "End or expected end (YYYY-MM)"], ["gpa", "GPA"], ["current", "I currently attend", "check"], ["add", "Add this even when the site misses it", "check-on"], ["schoolAliases", "Other spellings, one per line", "lines"], ["fieldAliases", "Close majors to accept, one per line", "lines"]];

function save() {
  $("saved").textContent = "Saving…";
  clearTimeout(timer);
  timer = setTimeout(async () => { timer = 0; await store.set({ profile }); $("saved").textContent = "All changes saved"; }, 300);
}

const blank = (v) => v === null || v === undefined || v === "";
const same = (a, b) => String(a || "").trim().toLowerCase() === String(b || "").trim().toLowerCase();
// A new file for the same person must not wipe what they typed here: their value stays wherever the file is blank.
function keep(next, old) {
  if (!old || !same(next.person.firstName, old.person?.firstName) || !same(next.person.lastName, old.person?.lastName)) return 0;
  let kept = 0;
  const fill = (to, from) => { for (const [k, v] of Object.entries(from || {})) if (blank(to[k]) && !blank(v)) { to[k] = v; kept++; } };
  fill(next.person, old.person);
  fill(next.answers ??= {}, old.answers);
  fill(next.saved ??= {}, old.saved);
  for (const e of next.education || []) fill(e, (old.education || []).find((o) => same(o.school, e.school)));
  if (!next.resume?.data && old.resume) next.resume = old.resume;
  return kept;
}

function drawSites() {
  const rows = Object.entries(sites).sort(([a], [b]) => a.localeCompare(b)).map(([host, on]) => {
    const pick = el("select", {}, el("option", { value: "true", textContent: "Fill in without asking" }), el("option", { value: "false", textContent: "Off" }));
    pick.value = String(on); pick.setAttribute("aria-label", `What to do on ${host}`);
    pick.onchange = () => { sites[host] = pick.value === "true"; store.set({ sites }); };
    const forget = el("button", { type: "button", className: "btn", textContent: "Forget" });
    forget.setAttribute("aria-label", `Forget ${host}`);
    forget.onclick = () => { delete sites[host]; store.set({ sites }); drawSites(); };
    return el("div", { className: "saved" }, el("span", { textContent: host, style: "flex: 1 1 200px; min-width: 0" }), pick, forget);
  });
  $("sites").replaceChildren(...(rows.length ? rows : [el("p", { className: "hint", textContent: "None yet." })]));
}

function field(object, [key, label, type]) {
  const value = object[key];
  let input;
  if (Array.isArray(type)) {
    input = el("select", {}, ...type.map(([v, t]) => el("option", { value: v, textContent: t })));
    input.value = value === null || value === undefined ? "" : String(value);
    input.onchange = () => { object[key] = type === YES_NO ? (input.value === "" ? null : input.value === "true") : input.value; input.classList.toggle("blank", !input.value); save(); };
  } else if (type === "check" || type === "check-on") {
    input = el("input", { type: "checkbox", checked: type === "check-on" ? value !== false : Boolean(value) });
    input.onchange = () => { object[key] = input.checked; save(); };
    return el("label", { className: "check" }, input, el("span", { textContent: label }));
  } else if (type === "lines") {
    input = el("textarea", { value: (value || []).join("\n") });
    input.oninput = () => { object[key] = input.value.split("\n").map((s) => s.trim()).filter(Boolean); save(); };
  } else {
    input = el("input", { type: "text", value: value ?? "" });
    input.oninput = () => { object[key] = input.value.trim(); input.classList.toggle("blank", !input.value); save(); };
  }
  input.classList.toggle("blank", !input.value);
  return el("label", { className: `field${type === "lines" ? " wide" : ""}` }, el("span", { textContent: label }), input);
}
const grid = (object, defs) => el("div", { className: "grid" }, ...defs.map((d) => field(object, d)));

function entries(title, list, defs, name, blank) {
  const section = el("section", {}, el("h2", { textContent: title }));
  list.forEach((entry, i) => {
    const remove = el("button", { type: "button", className: "btn", textContent: "Remove" });
    remove.setAttribute("aria-label", `Remove ${entry[name] || "this entry"}`);
    remove.onclick = () => { if (confirm(`Remove ${entry[name] || "this entry"}?`)) { list.splice(i, 1); save(); draw(); } };
    section.append(el("div", { className: "entry" }, el("header", {}, el("h3", { textContent: entry[name] || "New entry" }), remove), grid(entry, defs)));
  });
  const add = el("button", { type: "button", className: "btn", textContent: "Add another" });
  add.onclick = () => { list.push({ ...blank }); save(); draw(); };
  section.append(add);
  return section;
}

function draw() {
  for (const n of document.querySelectorAll(".needs-profile")) n.hidden = !profile;
  $("first").hidden = Boolean(profile);
  if (!profile) return;
  for (const [k, empty] of [["person", {}], ["answers", {}], ["education", []], ["experience", []], ["skills", []], ["saved", {}]]) profile[k] ??= empty;
  $("who").textContent = `Loaded for ${profile.person.firstName || ""} ${profile.person.lastName || ""}. Resume: ${profile.resume?.name || "none yet"}.`;
  const skills = field(profile, ["skills", "One skill per line", "lines"]);
  const saved = el("section", {}, el("h2", { textContent: "Remembered answers" }), el("p", { className: "hint", textContent: "Press Remember my answers on a filled application to keep answers here. They are reused only for a question with the same wording." }));
  for (const [q, a] of Object.entries(profile.saved)) {
    const forget = el("button", { type: "button", className: "btn", textContent: "Forget" });
    forget.setAttribute("aria-label", `Forget ${q}`);
    forget.onclick = () => { delete profile.saved[q]; save(); draw(); };
    saved.append(el("div", { className: "saved" }, el("span", { textContent: `${q}: ${a}` }), forget));
  }
  $("form").replaceChildren(
    el("section", { className: "need" }, el("h2", { textContent: "Common questions" }), el("p", { className: "hint", textContent: "Your resume does not answer these. Anything left blank is left for you on each form." }), grid(profile.answers, ANSWERS)),
    el("section", {}, el("h2", { textContent: "Contact details" }), grid(profile.person, PERSON)),
    el("section", {}, el("h2", { textContent: "Work authorization and demographics" }), grid(profile.answers, FACTS)),
    entries("Education", profile.education, SCHOOL, "school", { school: "", start: "", end: "" }),
    entries("Experience", profile.experience, JOB, "title", { title: "", org: "", start: "", end: "", bullets: [] }),
    el("section", {}, el("h2", { textContent: "Skills" }), skills),
    saved,
  );
}

// Checked before it is stored: a damaged file would otherwise stop this page from opening again.
const plain = (v) => v !== null && typeof v === "object" && !Array.isArray(v);
const rows = (v) => Array.isArray(v) && v.every(plain) && v.every((r) => ["bullets", "schoolAliases", "fieldAliases"].every((k) => r[k] == null || Array.isArray(r[k])));
const valid = (p) => plain(p) && plain(p.person) && rows(p.experience) && (p.education == null || rows(p.education)) && ["answers", "saved"].every((k) => p[k] == null || plain(p[k])) &&
  (p.skills == null || Array.isArray(p.skills)) && (p.resume == null || plain(p.resume) && typeof p.resume.name === "string" && /^[A-Za-z0-9+/]*={0,2}$/.test(p.resume.data));

$("import").onchange = async (e) => {
  const file = e.target.files[0];
  if (!file) return;
  try {
    const next = JSON.parse(await file.text());
    if (!valid(next)) throw new Error("not a profile");
    if (profile && !confirm("Replace the profile that is loaded now? Answers you typed stay where the new file is blank.")) return;
    clearTimeout(timer); timer = 0;
    const kept = keep(next, profile);
    profile = next;
    await store.set({ profile });
    $("status").textContent = `Profile loaded${kept ? `, and ${kept} of your own answers kept` : ""}. Fill in the common questions below, then open any application.`;
    draw();
  } catch { $("status").textContent = "That file is not a profile. Choose the .json profile file."; }
  e.target.value = "";
};
$("resume").onchange = async (e) => {
  const file = e.target.files[0];
  if (!file) return;
  if (await file.slice(0, 5).text() !== "%PDF-") { $("status").textContent = "That file is not a PDF, so I kept the old resume."; e.target.value = ""; return; }
  const data = await new Promise((r) => { const f = new FileReader(); f.onload = () => r(f.result.split(",")[1]); f.readAsDataURL(file); });
  profile.resume = { name: file.name, type: "application/pdf", data };
  save(); draw();
  $("status").textContent = "Resume replaced. If its content changed, update the education, experience and skills below too: corrections come from those.";
  e.target.value = "";
};
$("export").onclick = () => {
  const url = URL.createObjectURL(new Blob([JSON.stringify(profile, null, 1)], { type: "application/json" }));
  el("a", { href: url, download: "autofill-profile.json" }).click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
};
$("paused").onchange = (e) => store.set({ paused: e.target.checked });
$("form").onsubmit = (e) => e.preventDefault();

// Answers remembered on a page while this tab is open must not be overwritten by the copy held here.
chrome.storage.onChanged.addListener((c) => {
  if (c.sites) { sites = c.sites.newValue || {}; drawSites(); }
  const next = c.profile?.newValue;
  if (!next || JSON.stringify(next) === JSON.stringify(profile)) return;
  if (timer) profile.saved = { ...next.saved, ...profile.saved }; else { profile = next; draw(); }
});

store.get(["profile", "paused", "sites"]).then((s) => { profile = s.profile || null; sites = s.sites || {}; drawSites(); $("paused").checked = Boolean(s.paused); draw(); });
