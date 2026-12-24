// Added to workday.html by workday-questions.test.js: the steps after the resume, with the site's own checking switched on.
const LEGAL = "Certain positions require access to information that is controlled for export. ".repeat(24);
PAGES[4] = () => `<h3>Application Questions</h3>${list("q-auth", "a1", "Are you legally authorized to work in the United States?", ["Yes", "No"], true)}${list("q-spon", "a2", "Will you now or in the future require sponsorship for employment visa status?", ["Yes", "No"], true)}${list("q-18", "a3", "Are you at least 18 years of age?", ["Yes", "No"], true)}${list("q-move", "a5", "Are you willing to relocate?", ["Yes", "No"], true)}
  ${wrap("a6", `<label for="q-export"><div data-automation-id="richText"><p>${LEGAL}</p><p><b>Are you a U.S. person?</b>*</p></div></label><button type="button" id="q-export" aria-haspopup="listbox" aria-expanded="false" aria-label="Select One Required" data-list='["Yes","No"]'>${esc(m.values["q-export"] || "Select One")}</button>`, true)}
  ${list("q-kin", "a7", "Do you have a relative who works at Example Corp?", ["Yes", "No"], true)}<div id="more"></div>${text("q-why", "a4", "Why do you want to work here?", true, "textarea")}${footer()}`;
// An answer can bring up another question.
setInterval(() => {
  const more = document.getElementById("more");
  if (more && !more.innerHTML && m.values["q-kin"] === "Yes") { more.innerHTML = list("q-site", "a8", "Are you able to work on site at this location?", ["Yes", "No"], true); wire(); }
}, 150);
const basic5 = PAGES[5];
PAGES[5] = () => basic5().replace("&quot;I am not a veteran&quot;,&quot;I identify as a veteran&quot;", "&quot;I identify as a veteran, just not a protected veteran&quot;,&quot;I identify as one or more of the classifications of protected veterans listed above&quot;,&quot;I am not a veteran&quot;,&quot;I do not wish to self-identify&quot;")
  .replace('id="terms"', `id="terms" ${m.checks.terms ? "checked" : ""}`);
const DIS = ["Yes, I have a disability, or have had one in the past", "No, I do not have a disability and have not had one in the past", "I do not want to answer"];
PAGES[6] = () => `<h3>Voluntary Self-Identification of Disability</h3><p>Form CC-305</p>${list("selfIdentifiedDisabilityData--disabilityForm", "disabilityForm", "Language", ["English", "Spanish"], true)}${text("selfIdentifiedDisabilityData--name", "name", "Name", true)}${text("selfIdentifiedDisabilityData--employeeId", "employeeId", "Employee ID (if applicable)")}${date("selfIdentifiedDisabilityData--dateSignedOn", "dateSignedOn", "Date", ["Month", "Day", "Year"], true)}
  ${wrap("disabilityStatus", `<fieldset><legend>Please check one of the boxes below:*</legend>${DIS.map((o, i) => `<div><input type="checkbox" id="dis-${i}" data-check="dis-${i}" ${m.checks["dis-" + i] ? "checked" : ""}><label for="dis-${i}">${o}</label></div>`).join("")}</fieldset>`, true)}${footer()}`;
m.values["selfIdentifiedDisabilityData--disabilityForm"] = "English";

// This company's source list cannot be searched, only opened group by group.
document.addEventListener("keydown", (e) => { if (e.target.id === "source--source" && e.keyCode === 13 && e.target.value) { e.stopImmediatePropagation(); promptPopup(e.target, []); } }, true);

function empty(box) {
  const id = (s) => box.querySelector(s)?.id;
  if (box.querySelector("[data-list]")) return !m.values[id("[data-list]")];
  if (box.querySelector("[data-prompt]")) return !(m.pills[id("[data-prompt]")] || []).length;
  if (box.querySelector("[data-date]")) return [...box.querySelectorAll("[data-date] input")].some((x) => !x.value);
  if (box.querySelector("[type=radio], [type=checkbox]")) return ![...box.querySelectorAll("input")].some((x) => x.checked);
  return !box.querySelector("[data-model]")?.value;
}
const basicWire = wire;
wire = function () {
  basicWire();
  const go = document.querySelector("[data-automation-id=pageFooterNextButton]"), on = go?.onclick;
  if (go) {
    go.onclick = () => {
      document.querySelectorAll("[data-automation-id=inputAlert], [data-automation-id=errorBanner]").forEach((x) => x.remove());
      const bad = [...document.querySelectorAll("[data-req], [data-automation-id=formField-acceptTermsAndAgreements]")].filter(empty);
      for (const b of bad) { b.insertAdjacentHTML("beforeend", `<div data-automation-id="inputAlert">Error: This field is required and must have a value.</div>`); b.querySelector("input, textarea, button").setAttribute("aria-invalid", "true"); }
      if (bad.length) document.querySelector("[data-automation-id=applyFlowPage]").insertAdjacentHTML("afterbegin", `<div data-automation-id="errorBanner" role="alert">Errors Found (${bad.length})</div>`);
      else { window.log.push("left " + m.step); on(); }
    };
  }
  const back = document.querySelector("[data-automation-id=pageFooterBackButton]");
  if (back) back.onclick = () => { m.step--; app.innerHTML = "<p>Loading</p>"; setTimeout(draw, 200); };
};
