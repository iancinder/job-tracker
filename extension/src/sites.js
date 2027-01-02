// Decides whether this frame shows a job application, and which system it belongs to.
(function () {
  const { all, reachable, visible, labelOf, norm } = JAF.dom;
  const here = location.hostname, path = location.pathname;

  const SYSTEMS = [
    ["Workday", /\.myworkday(jobs|site)\.com$/, () => /\/apply(\/|$)/.test(location.pathname)],
    ["Greenhouse", /(^|\.)greenhouse\.io$/],
    ["Lever", /(^|\.)lever\.co$/, () => /\/apply/.test(location.pathname)],
    ["Ashby", /(^|\.)ashbyhq\.com$/],
    ["SmartRecruiters", /(^|\.)(smartrecruiters\.com|smartr\.me)$/], ["Workable", /(^|\.)workable\.com$/], ["iCIMS", /(^|\.)icims\.com$/],
    ["Jobvite", /(^|\.)jobvite\.com$/], ["Oracle", /(^|\.)oraclecloud\.com$/], ["SuccessFactors", /(^|\.)(successfactors|sapsf)\.(com|eu)$/],
    ["UKG", /(^|\.)(ultipro|ukg)\.(com|net)$/], ["Paylocity", /(^|\.)paylocity\.com$/], ["Rippling", /(^|\.)rippling\.com$/],
    ["Dayforce", /(^|\.)dayforcehcm\.com$/], ["Taleo", /(^|\.)taleo\.net$/], ["BambooHR", /(^|\.)bamboohr\.com$/],
    ["Eightfold", /(^|\.)eightfold\.ai$/], ["Avature", /(^|\.)avature\.net$/], ["BrassRing", /(^|\.)brassring\.com$/],
    ["ADP", /(^|\.)adp\.com$/], ["Teamtailor", /(^|\.)teamtailor\.com$/], ["Pinpoint", /(^|\.)pinpointhq\.com$/],
    ["JazzHR", /(^|\.)applytojob\.com$/], ["Breezy", /(^|\.)breezy\.hr$/], ["Recruitee", /(^|\.)recruitee\.com$/], ["Personio", /(^|\.)personio\.(com|de)$/],
  ];
  const known = SYSTEMS.find(([, host]) => host.test(here));
  // The same systems on a company's own address. Named and noticed, but still offered first like any unknown site.
  const MARKUP = [["Avature", ".WizardFieldInputContainer, .WizardFieldInput"], ["SuccessFactors", ".rcmFormSection, .rcmpaginatedselectinput"], ["Oracle", ".apply-flow-block, .apply-flow-profile-item-tile"]];

  const isResumeInput = (el) => {
    const near = norm([el.id, el.name, el.getAttribute("data-qa"), el.getAttribute("aria-label"), labelOf(el), el.closest("fieldset, [class*=field], [class*=upload], [data-automation-id], section, div[id]")?.textContent?.slice(0, 300)].join(" "));
    if (/cover.?letter|transcript|photo|avatar|portfolio|writing sample|reference|certificat/.test(norm([el.id, el.name, labelOf(el)].join(" ")))) return false;
    return /resume|résumé|\bcv\b|curriculum/.test(near);
  };

  // Some forms say "Resume" only on a heading or button a few levels up.
  const underResume = (el) => {
    for (let up = el.parentElement, i = 0; up && up !== document.body && i < 10; up = up.parentElement, i++) { const m = /resume|résumé|\bcv\b|cover letter/i.exec(up.innerText || ""); if (m) return !/cover/i.test(m[0]); }
    return false;
  };

  // What a site adds to the address as an application moves from step to step.
  const STEP = /(\/[\w.-]{0,12}(apply|application|autofillwithresume|step|screening|question|section|page|personal|profile|experience|education|eeo|disclos|voluntary|review|additional|information|resume|contact|preliminary|details)[\w.-]{0,16}(\/\d{1,2})?)+\/?$/i;
  const without = (p) => p.replace(STEP, "");
  const sameFlow = (from, to) => from === to || from.length > 1 && to.startsWith(`${from.replace(/\/$/, "")}/`) || without(from) !== from && without(to) !== to && without(from) === without(to);

  // The button that moves an application on, if this page shows one. Only for wording and noticing: it is never pressed.
  const onward = () => all("button, a, input[type=submit], input[type=button], [role=button]").filter(visible).map((b) => (b.localName === "input" ? b.value : JAF.dom.buttonText(b)).trim())
    .find((t) => t.length < 40 && /^((save|agree) (and|&) )?(next|continue|proceed|review|submit|send|finish)\b/i.test(t));

  // A later page often holds only a few plain questions, too little to tell by itself.
  function laterPage() {
    const shown = all("input, select, textarea, [role=radio], [role=combobox]").filter((el) => el.type !== "hidden" && reachable(el) && !el.closest("header, nav, footer, [role=search], #onetrust-consent-sdk, [id*=cookie i]"));
    if (shown.some((el) => el.type === "password") || /thank you for (applying|your application|your interest)|application (has been |was )?(successfully )?(submitted|received)/i.test(document.body.innerText)) return false;
    const asks = shown.filter((el) => el.type !== "search" && !/search|keyword|filter/i.test(`${el.name || ""} ${el.id} ${el.placeholder || ""} ${labelOf(el)}`));
    return asks.length > 2 || asks.length > 0 && Boolean(onward());
  }

  // continuing: an application was being filled here a moment ago, and this is a page of the same one.
  function detect(continuing = false) {
    const found = first();
    if (found || !continuing || known?.[2] && !known[2]() || !laterPage()) return found;
    return { name: known?.[0] || here.replace(/^www\./, ""), known: Boolean(known) };
  }

  function first() {
    const drawn = known ? null : MARKUP.find(([, css]) => document.querySelector(css));
    const name = known?.[0] || drawn?.[0] || "";
    if (known?.[2] && !known[2]()) return null;
    if (name === "Workday") return { name, known: true };
    // The order matters: this runs on every page, so the cheapest reason to stop comes first.
    const fields = all("input, select, textarea").filter((el) => el.type !== "hidden");
    if (!fields.length) return null;
    if (name === "SuccessFactors" && document.querySelector(".rcmFormSection input")) return { name, known: Boolean(known) }; // its sections start closed, so nothing shows yet
    const files = fields.filter((el) => el.type === "file");
    const shown = fields.filter((el) => el.type !== "file" && reachable(el));
    if (!known && !drawn && !files.length && shown.length < 3) return null;
    if (shown.some((el) => el.type === "password") && !files.length && !known && !drawn) return null;
    const labels = shown.slice(0, 120).map((el) => norm(labelOf(el)));
    const has = (re) => labels.some((l) => re.test(l));
    let score = 0;
    if (files.some((el) => isResumeInput(el) || known && underResume(el))) score += 3;
    if (has(/(first|last|full|legal) ?name|^name$/)) score += 1;
    if (has(/e-?mail/)) score += 1;
    if (has(/phone/)) score += 1;
    if (has(/linked ?in|authorized to work|sponsor|veteran|graduation|notice period/)) score += 2;
    if (has(/(job|position) title/) && has(/company|employer/)) score += 2;
    if (/appl(y|ication)|career|job|recruit|hiring|gh_jid/i.test(here + path + location.search)) score += 1;
    if (/\b(apply|application|careers?)\b/i.test(document.title)) score += 1;
    return score >= (known || drawn ? 3 : 5) ? { name: name || here.replace(/^www\./, ""), known: Boolean(known) } : null;
  }

  JAF.sites = { detect, sameFlow, onward, isResumeInput, underResume, known: known?.[0] || "", visible };
})();
