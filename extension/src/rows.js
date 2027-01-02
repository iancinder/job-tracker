// Work experience and education: the repeated blocks that sites most often misread.
// Matches each block the site produced to a real entry, rewrites what is wrong, adds what is missing,
// and removes leftovers, but only when their text came from the resume.
(function () {
  const D = JAF.dom, A = JAF.answers;
  const { all, visible, press, up, holds, buttonText, words, until, sleep, clean, norm, letters, userTouched } = D;

  // Questions about a job that a resume does not answer. They belong to the block around them, not to the person.
  const ABOUT = /^(company |employer |business |work |supervisor'?s? )?(phone|telephone|website|address|industry|supervisor|manager|city|town|state|province|region|zip|postal|county|country|street)\b|reason for leaving|may we contact|employment type|headline|^salary|starting (pay|salary)|ending (pay|salary)|hours per week|^(company|employer) /;
  const TRAILING = /reason for leaving|may we contact|supervisor|^(company|employer) (phone|website|address|url)/;

  const ID_KEYS = {
    jobtitle: "title", title: "title", companyname: "org", company: "org", location: "location", currentlyworkhere: "current", currentlyworkinghere: "current", iscurrent: "current", position: "title", employername: "org", employer: "org", responsibilities: "desc", effectivestart: "start", effectiveend: "end", areaofstudy: "field", majorname: "field", major: "field", degreename: "degree", institution: "school", didyougraduate: "graduated", notcompleted: "unfinished", gpa: "gpa", startdate: "start", enddate: "end", roledescription: "desc", description: "desc",
    schoolname: "school", school: "school", degree: "degree", fieldofstudy: "field", discipline: "field", "field-of-study": "field", gradeaverage: "gpa", firstyearattended: "start", lastyearattended: "end",
    "start-month": "startMonth", "start-year": "startYear", "end-month": "endMonth", "end-year": "endYear",
  };
  // Taleo names what each box holds in its id, whatever the employer calls it on screen.
  const TALEO = { employer: "org", otheremployer: "org", jobtitle: "title", begindate: "start", enddate: "end", currentemployer: "current", responsibility: "desc", institution: "school", program: "field", graduationdate: "end", gpa: "gpa" };
  const LABELS = [
    ["recent", /^this is my most recent (work experience|job|education|school)/],
    ["current", /^(i )?(am )?currently (work|employ|attend|enrol|stud)|^(this is my )?current (job|position|role|employer)\??$|^(i )?(am )?still (work|attend|a student|student)|^is (this )?(a |my |your |the )?current (position|job|role|employer)|^present( employer)?$/],
    ["startMonth", /^(start|from)( date)?:? ?month|^month started/], ["startYear", /^(start|from)( date)?:? ?year|^year started/],
    ["endMonth", /^(end|to)( date)?:? ?month/], ["endYear", /^(end|to)( date)?:? ?year/],
    ["start", /^(start|from|begin|date from|first year)\b/], ["end", /^(end|to|until|date to|last year)\b|^graduation (date|year)$|^expected graduation( date)?$|^(year|date) (received|awarded|conferred|completed|graduated)$/],
    ["title", /^(your |job |position |role )*(title|position|role)( title| held)?$/], ["org", /^(name of )?(company|employer|organi[sz]ation)( ?\/ ?(company|employer|organi[sz]ation))?( name)?$/],
    ["desc", /^(role |job |work |position )*(description|responsibilities|duties|summary)\b|responsibilities|^describe your (role|duties)/],
    ["school", /^(name of )?(school|university|college|institution)( ?(\/|or) ?(school|university|college|institution))*( name| attended)?$/],
    ["graduated", /^(did|have) you graduate/], ["degree", /^(type of )?degree( type| level| name| obtained| earned)?$|^level of education$|^qualification$/], ["field", /^(field|area) of study$|^major( area of study)?$|^discipline$|^(major|field) ?\/.*$|^concentration$/],
    ["gpa", /^(gpa|overall result|grade)\b/], ["location", /^((office|work|job|school|company) )?location$|^(city|state|country|city, state)$/],
  ];
  const WORK = new Set(["title", "org", "desc"]), STUDY = new Set(["school", "degree", "field", "gpa"]);

  const OWN = /(?:^|[_.\-[])((?:work|employment|job|education)(?:al)?(?:History|Experience|Background))\]?[_.\-[]+(?:(\d+)\]?[_.\-[]+([A-Za-z]+)|([A-Za-z]+)\]?[_.\-[]+(\d+))/i;
  // Two dropdowns under one "End Date" heading: tell the month from the year by what they offer.
  function keyOf(f) {
    const k = rawKey(f);
    // One "Start Month/Year" box holds the whole date.
    if (/^(start|end)(Month|Year)$/.test(k.key) && (f.inputType === "month" || /month ?(\/|and|&) ?year/i.test(f.label))) return { ...k, key: k.key.replace(/Month|Year/, "") };
    if (f.kind !== "select" || !/^(start|end)$/.test(k.key)) return k;
    const part = D.datePart(f.el);
    if (part) return { ...k, key: `${k.key}${part}` };
    return k;
  }
  const avature = new WeakMap();
  // Some Avature sites leave the section's name off, so tell it by what its boxes ask for.
  function datasetType(n) {
    const asks = all(`[id^="${n}-"]`).filter((el) => /-label$/.test(el.id)).map((el) => norm(words(el)));
    const has = (re) => asks.some((q) => re.test(q));
    return has(/^(company|employer)\b/) && has(/title/) ? "exp" : has(/^(university|school|college|institution)\b/) ? "edu" : null;
  }
  function rawKey(f) {
    const id = `${f.el.id || ""} ${f.box?.dataset?.fkitId || ""}`;
    const wd = /(workExperience|education)-(\d+)--([A-Za-z]+)/.exec(id);
    if (wd) return { type: wd[1] === "education" ? "edu" : "exp", group: wd[1] + wd[2], key: ID_KEYS[wd[3].toLowerCase()] };
    const gh = /^(school|degree|discipline|start-month|start-year|end-month|end-year|company-name|title|current-role)--(\d+)/.exec(f.el.id || "");
    if (gh && ID_KEYS[gh[1]] && !/^(title)$/.test(gh[1])) return { type: f.el.closest("[class*=employment]") ? "exp" : "edu", group: `gh${gh[2]}${f.el.closest("[class*=employment]") ? "x" : "e"}`, key: ID_KEYS[gh[1]] };
    const taleo = /^(.*)dv_cs_(experience|education)_([a-z]+)/i.exec(f.el.id || "");
    if (taleo) return { type: taleo[2] === "education" ? "edu" : "exp", group: taleo[1], key: TALEO[taleo[3].toLowerCase()] };
    const set = f.el.closest("[data-collection][data-index]"), about = set?.dataset.collection.split(".").pop() || ""; // iCIMS
    const type = /education|school/i.test(about) ? "edu" : /experience|employ|work|job/i.test(about) ? "exp" : "";
    if (type) return { type, group: `${about}${set.dataset.index}`, key: LABELS.find(([, re]) => re.test(norm(f.label)))?.[0] };
    // Sites that number their blocks in the id: workHistory.position.0, application_educationHistory_1_schoolName.
    const own = OWN.exec(f.el.id || "") || OWN.exec(f.el.name || "");
    if (own) {
      const type = /^edu/i.test(own[1]) ? "edu" : "exp", word = (own[3] || own[4]).toLowerCase();
      return { type, group: `${type}${own[2] || own[5]}`, key: word === "name" ? (type === "edu" ? "school" : "org") : ID_KEYS[word] };
    }
    const form = f.el.closest("[data-automation-id^=formField-]")?.dataset.automationId.slice(10).toLowerCase();
    // Older Workday pages number the block itself and name the box inside it.
    const block = f.el.closest("[data-automation-id^=workExperience-], [data-automation-id^=education-]")?.dataset.automationId;
    if (/-\d+$/.test(block)) return { type: block[0] === "e" ? "edu" : "exp", group: block, key: ID_KEYS[form] || ID_KEYS[(f.el.dataset.automationId || "").toLowerCase()] || LABELS.find(([, re]) => re.test(norm(f.label)))?.[0] };
    // Avature numbers its repeating rows dataset-field-row, and names the section on each row's remove link.
    const av = /^(\d+)-\d+-(\d+)$/.exec(f.el.id || f.source?.id || "");
    if (av) {
      if (!avature.has(f.el)) { const t = f.el.closest("[id^=multipleDatasetEntry_]")?.querySelector(".removeDatasetRow")?.getAttribute("aria-label") || ""; avature.set(f.el, SECTION.edu.test(t) ? "edu" : SECTION.exp.test(t) ? "exp" : datasetType(av[1]) || sectionOf(f.el)); }
      const type = avature.get(f.el), q = norm(f.label);
      if (type) return { type, group: `av${av[1]}-${av[2]}`, key: /^highest (level of education|degree)/.test(q) ? "level" : LABELS.find(([, re]) => re.test(q))?.[0] };
    }
    if (form && ID_KEYS[form]) return { key: ID_KEYS[form] };
    const q = norm(f.label);
    return { key: q.length < 60 ? LABELS.find(([, re]) => re.test(q))?.[0] : undefined };
  }

  // Walk the page in order and gather fields into blocks.
  function gather(fields) {
    const rows = [], byGroup = new Map();
    let open = null, pending = [];
    const outside = new Set(); // questions already asked about the person; a second "City" after a block is the block's
    const close = () => { for (const p of pending) { if (outside.has(norm(p.label))) open?.extra.push(p); else outside.add(norm(p.label)); } pending = []; open = null; };
    for (const f of fields) {
      const { type, group, key } = keyOf(f);
      if (group) {
        if (!byGroup.has(group)) { const r = { type, sure: true, fields: {}, extra: [] }; byGroup.set(group, r); rows.push(r); }
        const r = byGroup.get(group);
        if (key && !r.fields[key]) r.fields[key] = f; else r.extra.push(f);
        open = null;
        continue;
      }
      const q = norm(f.label);
      const kind = WORK.has(key) ? "exp" : STUDY.has(key) ? "edu" : key === "current" || key === "recent" ? (/work|employ|job|role|position/.test(q) ? "exp" : /attend|enrol|stud|education|school/.test(q) ? "edu" : null) : null;
      if (open && (!key || key === "location") && ABOUT.test(q)) { if (TRAILING.test(q)) open.extra.push(f); else pending.push(f); continue; }
      if (!key || (!open && key === "location")) { if (!open) outside.add(q); else if (f.kind !== "check") { close(); outside.add(q); } continue; }
      // A date on its own ("Expected graduation date") is a question, not the start of a block.
      if (!kind && (!open || open.fields[key] && key !== "location")) { close(); outside.add(q); continue; }
      // Address lines between a job's own questions are part of that job.
      if (open && !(open.fields[key] || (kind && open.type && kind !== open.type))) for (const p of pending) { if (!open.fields.location && keyOf(p).key === "location" && /^(location|city)/.test(norm(p.label))) open.fields.location = p; else open.extra.push(p); }
      else close();
      pending = [];
      if (!open || (kind && open.type && kind !== open.type) || (open.fields[key] && key !== "location")) { open = { type: kind, fields: {}, extra: [] }; rows.push(open); }
      open.type ||= kind;
      if (open.fields[key]) open.extra.push(f); else open.fields[key] = f;
    }
    close();
    return rows.filter((r) => {
      const has = (k) => Boolean(r.fields[k]), dated = ["start", "end", "startYear", "endYear", "current"].some(has);
      return r.type === "exp" ? has("title") && has("org") && (dated || has("desc")) : r.type === "edu" ? r.sure || has("school") && (dated || has("degree") || has("field")) : false;
    });
  }

  // Avature shows the school only once a degree is chosen, so its rows are known by their frame, not by a box in them.
  const FRAME = "[id^=multipleDatasetEntry_]";
  const anchor = (r) => { const el = (r.fields.title || r.fields.school || list(r)[0]).el; return el.closest(FRAME) || el; };
  const list = (r) => [...Object.values(r.fields), ...r.extra];
  const textOf = (r) => list(r).map((f) => f.get()).join(" ");
  const isTouched = (r) => list(r).some((f) => userTouched(f.el) || (f.els || []).some(userTouched));
  // The same block after a site redraws it.
  const sameEl = (a, b) => a === b || Boolean(a.id) && a.id === b.id;
  const wipe = async (f) => { D.state.busy++; try { await f.clear(); } finally { D.state.busy--; } };
  const typed = (r) => list(r).filter((f) => /^(text|textarea|prompt|combo)$/.test(f.kind)).map((f) => f.get()).join(" ");
  const bag = (s) => new Set(letters(s.normalize("NFKC")).split(" ").filter((w) => w.length > 2 && !/^(the|and|for|with|university|team|engineering|present)$/.test(w)));
  const squash = (s) => letters(s.normalize("NFKC")).replace(/ /g, "");

  const description = (e) => (e.bullets || []).map((b) => `• ${b}`).join("\n");
  const nameOf = (e) => `${e.title || e.school} ${e.org || ""}`;
  // How much of an entry a block holds. Words that several entries share, such as a university, count for less,
  // and words the reader ran together or split apart still count.
  function likeness(row, e, entries, text = textOf(row)) {
    const mine = bag(text), run = squash(text);
    const names = entries.map((x) => bag(nameOf(x)));
    const share = (set, weight) => { let got = 0, sum = 0; for (const w of set) { const k = weight(w); sum += k; if (mine.has(w) || w.length > 3 && run.includes(w)) got += k; } return sum ? got / sum : 0; };
    const title = share(bag(nameOf(e)), (w) => 1 / names.filter((n) => n.has(w)).length);
    // Something the profile would not add by itself must be clearly there to be kept.
    if (e.add === false && title < 0.6) return 0;
    const start = row.fields.start?.get(), d = A.monthYear(e.start);
    const dated = start && d && start.endsWith(d.year) && (!d.month || !start.includes("/") || Number(start.split("/")[0]) === d.month);
    return title * 2 + share(bag(description(e)), () => 1) + (dated ? 0.4 : 0) + (e.add === false ? 0 : 0.1);
  }

  function container(row, others) {
    let box = anchor(row).matches(FRAME) ? anchor(row) : up(anchor(row));
    const mine = list(row).map((f) => f.el);
    while (box && !mine.every((el) => holds(box, el))) box = up(box);
    while (box && up(box) && !others.some((o) => o !== row && holds(up(box), anchor(o))) && up(box) !== document.body && !findIn(box, /^(delete|remove)/i)) {
      if (all("input, textarea, select", up(box)).filter(visible).length > mine.length + 4) break;
      box = up(box);
    }
    return box;
  }
  const findIn = (box, re) => all("button, a[role=button], [role=button]", box).find((b) => visible(b) && (re.test(buttonText(b)) || (re.source.includes("delete") && b.dataset.automationId === "panel-set-delete-button")));

  // A Delete or Save button counts as this block's own only if nothing else sits between them: "Remove resume",
  // "Delete my account" and the page's own Save are the person's to press.
  const OTHERS = /account|application|profile|resume|résumé|\bcv\b|file|document|draft|letter|\ball\b|skill|job alert/i;
  function ownButton(box, row, re, from, profile) {
    if (!box) return null;
    const mine = list(row).flatMap((f) => [f.el, ...(f.els || [])]);
    const personal = JAF.fields.collect(from).filter((f) => !mine.includes(f.el) && /^(\w+Name|email|phone|linkedin|github|website|address\w*|zip|authorized|sponsorship)$/.test(A.answerFor(f.label, profile, { kind: f.kind }).key)).map((f) => f.el);
    const hits = all("button, a[role=button], [role=button]", box).filter((b) => {
      if (!visible(b) || OTHERS.test(buttonText(b)) || !(re.test(buttonText(b)) || (re.source.includes("delete") && b.dataset.automationId === "panel-set-delete-button"))) return false;
      let near = up(b);
      while (near && !holds(near, mine[0])) near = up(near);
      return near && !personal.some((x) => holds(near, x)) && !all("input[type=file]", near).length;
    });
    return hits.length === 1 ? hits[0] : null;
  }

  const SECTION = { exp: /experience|employment|work history|job history/i, edu: /education|school|academic/i };
  function addButton(type, from) {
    const other = type === "exp" ? "edu" : "exp";
    for (const b of all("button, a[role=button], [role=button], a[href='#']", from).filter(visible)) {
      const t = buttonText(b);
      if (!/^[+\s]*(add|new)\b/i.test(t) || t.length > 60 || /file|attach|skill|language|website|link|certif|upload/i.test(t)) continue;
      if (SECTION[type].test(t)) return b;
      if (SECTION[other].test(t)) continue;
      const n = /^addRowFor_(\d+)$/.exec(b.id)?.[1];
      if ((n && datasetType(n) || sectionOf(b)) === type) return b;
    }
    return null;
  }
  // Which section a button belongs to, by the nearest heading or name around it.
  function sectionOf(b) {
    let box = up(b);
    for (let i = 0; i < 8 && box && box !== document.body && box.localName !== "form"; i++, box = up(box)) {
      const name = `${box.id} ${box.getAttribute("class") || ""} ${box.localName.includes("-") ? box.localName : ""} ${box.dataset.test || ""}`; // some sections have no heading, only a name
      const by = `${(box.getAttribute("aria-labelledby") || "").replace(/-/g, " ")} ${SECTION.exp.test(name) || SECTION.edu.test(name) ? name : ""}`, head = [...box.querySelectorAll("h1,h2,h3,h4,h5,legend")].filter((h) => { const a = h.closest("article, li"); return !a || a.contains(b); }).map((h) => words(h) || clean(h.textContent)).join(" | ");
      const about = `${by} ${box.getAttribute("role") === "region" && box.getAttribute("aria-label") || ""} ${head}`;
      if (!about.trim()) continue;
      return SECTION.exp.test(about) === SECTION.edu.test(about) ? null : SECTION.exp.test(about) ? "exp" : "edu";
    }
    return null;
  }

  // Once a person has typed in a section of cards, its cards are theirs.
  const hands = new Set();
  document.addEventListener("input", (e) => { if (e.isTrusted && !D.state.busy) { const t = sectionOf(e.composedPath()[0]); if (t) hands.add(t); } }, true);

  // Sections drawn closed (SuccessFactors) hide their fields until their title is pressed.
  const opened = new WeakSet();
  async function expand(from) {
    for (const b of all("button[aria-expanded=false]:not([aria-haspopup]):not([role=combobox])", from)) {
      const box = D.byId(b, b.getAttribute("aria-controls") || "") || b.closest(".rcmFormSection, .accordion-item, [class*=accordion-item]");
      if (opened.has(b) || !visible(b) || b.closest("header, nav, footer") || !box) continue;
      const inside = [...box.querySelectorAll("input:not([type=hidden]), select, textarea, .addRowButton")];
      if (!inside.length || inside.some(visible)) continue;
      opened.add(b);
      if (press(b)) await until(() => inside.some(visible), 1500);
    }
  }

  // Some sites fold each job they read into a card that shows only a summary. Its Edit button opens the real fields.
  function cards(type, from) {
    const out = [];
    for (const b of all("button, a, [role=button]", from)) {
      if (!visible(b) || !/^edit\b/i.test(buttonText(b)) || sectionOf(b) !== type) continue;
      let box = up(b);
      // The card is the largest box around this Edit button that holds no other one.
      while (box && up(box) && all("button, a, [role=button]", up(box)).filter((x) => /^edit\b/i.test(buttonText(x))).length === 1 && !/^(section|form|body)$/.test(up(box).localName) && !findIn(up(box), /^[+\s]*add\b/i) && !up(box).querySelector(":scope > h1, :scope > h2, :scope > h3")) box = up(box);
      out.push({ edit: b, box, text: clean(box.innerText) });
    }
    return out;
  }

  // The newest entry: a current one first, then the latest end, then the latest start.
  const newest = (entries) => entries.slice().sort((a, b) => `${b.current ? 1 : 0}${b.end || ""}|${b.start || ""}`.localeCompare(`${a.current ? 1 : 0}${a.end || ""}|${a.start || ""}`))[0];

  function wanted(type, e, entries) {
    return { ...answersFor(type, e), recent: { key: "recent", yes: newest(entries) === e } };
  }
  function answersFor(type, e) {
    const date = (iso) => iso ? { key: "date", iso, text: iso } : null;
    const parts = (iso, name) => { const d = A.monthYear(iso); return d ? { [`${name}Month`]: d.month ? { key: "month", text: A.MONTHS[d.month - 1], aliases: [A.MONTHS[d.month - 1].slice(0, 3), String(d.month).padStart(2, "0"), String(d.month)] } : null, [`${name}Year`]: { key: "year", text: d.year } } : {}; };
    if (type === "exp") return {
      title: { key: "title", text: e.title, exact: true }, org: { key: "org", text: e.org, exact: true }, location: e.location ? { key: "place", text: e.location } : null,
      current: { key: "current", yes: Boolean(e.current) }, start: date(e.start), ...parts(e.start, "start"), ...(e.current ? {} : { end: date(e.end), ...parts(e.end, "end") }),
      desc: e.bullets?.length ? { key: "desc", text: description(e) } : null,
    };
    return {
      graduated: e.current || e.level ? { key: "graduated", yes: !e.current } : null, unfinished: { key: "unfinished", yes: Boolean(e.current) },
      school: { key: "school", text: e.school, aliases: e.schoolAliases, search: e.schoolSearch }, degree: e.level ? { key: "degree", text: e.degree, prefer: A.DEGREES[e.level], search: ["Bachelor"] } : null,
      level: e.level ? { key: "degree", text: e.degree, prefer: A.DEGREES[e.level], search: ["Bachelor"] } : null,
      field: e.field ? { key: "major", text: e.field, aliases: A.majors(e) } : null, gpa: e.gpa ? { key: "gpa", text: e.gpa } : null,
      current: { key: "current", yes: Boolean(e.current) }, start: date(e.start), ...parts(e.start, "start"), end: date(e.end), ...parts(e.end, "end"),
    };
  }

  const ORDER = ["title", "org", "level", "school", "degree", "graduated", "unfinished", "field", "current", "recent", "startYear", "startMonth", "startDay", "start", "endYear", "endMonth", "endDay", "end", "location", "gpa", "desc"];

  // Runs both kinds of block. `use` is the caller's fill-one-field function, which also reports.
  async function fillRows({ from, profile, use, note, fromResume, done }) {
    const read = (type) => gather(JAF.fields.collect(from)).filter((r) => r.type === type);
    const handled = new Set();
    done.at ||= new Map(); // which entry went into which block, for later passes
    const same = (el) => el.id || el; // adding a block can rebuild the others
    for (const type of ["exp", "edu"]) {
      const entries = (type === "exp" ? profile.experience : profile.education) || [];
      const write = async (at, e) => {
        done.at.set(at.id || at, e);
        const mine = () => { const now = read(type); return now.find((r) => anchor(r) === at) || now.find((r) => sameEl(anchor(r), at)); };
        const first = mine()?.fields || {}, blank = new Set(Object.keys(first).filter((k) => !first[k].get()));
        for (const k of ORDER) {
          const row = mine();
          const f = row?.fields[k];
          if (!f) continue;
          list(row).forEach((x) => handled.add(x.el));
          const a = wanted(type, e, entries)[k], label = `${e.title || e.school}: ${f.label.replace(/^[*✱]\s*/, "")}`, key = done.opened?.has(type) ? `${type}:${e.title || e.school}:${k}` : undefined; // a card's boxes are gone once it is saved
          if (a) { await use({ ...f, label, key }, blank.has(k) ? { ...a, fresh: true } : a); if (k === "level") await until(() => mine()?.fields.school, 1200); }
          else if (/^end/.test(k) && e.current && type === "exp" && f.get() && f.clear && !f.required && !f.el.disabled && !userTouched(f.el)) { const was = f.get(); await wipe(f); note.fixed({ ...f, label, key }, was, "Cleared: you still work here"); }
          else if (k === "location" && f.kind === "text" && f.get() && !f.required) { const was = f.get(); if (!userTouched(f.el) && fromResume(was)) { await wipe(f); note.fixed({ ...f, label, key }, was, "Cleared: your resume gives no location here"); } }
          else if (/^(gpa|start|startYear|startMonth)$/.test(k) && f.get() && !blank.has(k) && f.clear && !userTouched(f.el)) { // read from some other line of the resume
            const was = f.get();
            await wipe(f);
            if (f.required) note.ask({ ...f, label, key }, `The site read "${was}", which your profile does not say here`); else note.fixed({ ...f, label, key }, was, "Cleared: your profile does not say this here");
          } else if (/^(degree|field)$/.test(k) && f.get() && !userTouched(f.el)) note.ask({ ...f, label, key, required: true }, `The site read "${f.get()}", which your profile does not say here. Please correct it.`);
          // A missing date is worth a mention even when the form does not insist; its month and year count as one.
          else if (!f.get() && (f.required || /^start(Year)?$/.test(k) || k === "startMonth" && !row.fields.startYear)) note.ask({ ...f, label, key }, "Not on your resume");
        }
        const row = read(type).find((r) => sameEl(anchor(r), at));
        for (const f of row?.extra || []) if (f.required && !f.get()) note.ask({ ...f, label: `${e.title || e.school}: ${f.label}` }, "Not on your resume");
        done.add(e);
      };

      const save = async (at) => {
        const row = read(type).find((r) => same(anchor(r)) === same(at));
        const b = row && !anchor(row).closest(".rcmFormSection") && ownButton(container(row, read(type)), row, /^(save|update|done|add)$/i, from, profile); // SuccessFactors' Save is for the whole application
        if (!b || b === addButton(type, from)) return true;
        press(b);
        return Boolean(await until(() => !read(type).some((r) => same(anchor(r)) === same(at)), 2500));
      };
      if (entries.length && !done.opened?.has(type) && !entries.some((e) => done.has(e))) {
        const found = cards(type, from);
        if (found.length) (done.opened ||= new Set()).add(type);
        const pick = new Map(), used = new Set();
        for (const [, c, e] of found.flatMap((c) => entries.map((e) => [likeness({ fields: {} }, e, entries, c.text), c, e])).filter(([n]) => n >= 0.7).sort((a, b) => b[0] - a[0])) if (!pick.has(c) && !used.has(e)) { pick.set(c, e); used.add(e); }
        const lacking = entries.filter((e) => !used.has(e) && e.add !== false);
        for (const c of found) if (!pick.has(c) && lacking.length && fromResume(c.text)) pick.set(c, lacking.shift());
        if (hands.has(type)) { used.forEach((e) => done.add(e)); found.length = 0; }
        // Work from the bottom up, so that removing or redrawing a card does not move the ones still to do.
        for (let i = found.length - 1; i >= 0; i--) {
          const e = pick.get(found[i]), now = cards(type, from)[i];
          if (!now) { if (e) { done.add(e); note.info(`I could not open ${e.title || e.school} to check it. Please check it by hand.`); } continue; }
          if (!e) {
            const hit = fromResume(now.text) && findIn(now.box, /^(delete|remove)/i), bin = hit && !OTHERS.test(buttonText(hit)) ? hit : null;
            if (!bin) { note.info(`Please check this entry, which I do not recognise: ${now.text.slice(0, 60)}`); continue; }
            press(bin);
            const gone = () => cards(type, from).length <= i || cards(type, from)[i]?.text !== now.text;
            // Oracle asks first, in a small dialog about this one entry.
            const sure = await until(() => gone() || all("[role=dialog] button, [role=alertdialog] button, dialog button").find((b) => visible(b) && /^(yes|ok|delete|remove)\b/i.test(buttonText(b)) && !OTHERS.test(b.closest("[role=dialog], [role=alertdialog], dialog").textContent)), 1500);
            if (sure && sure !== true) press(sure);
            if (await until(gone, 2000)) note.fixed({ label: type === "exp" ? "Work experience" : "Education", el: null }, now.text.slice(0, 80), "Removed a leftover the site created");
            continue;
          }
          const old = new Set(read(type).map((r) => same(anchor(r))));
          press(now.edit);
          const row = await until(() => read(type).find((r) => !old.has(same(anchor(r)))), 3000);
          if (!row) { done.add(e); note.info(`I could not open ${e.title || e.school} to check it. Please check it by hand.`); continue; }
          await sleep(80);
          await write(anchor(row), e);
          if (await save(anchor(row))) continue;
          note.ask({ ...(row.fields.title || row.fields.school), label: e.title || e.school, required: true }, "The site did not save this entry yet. Finish the marked boxes, then press Save.");
          // Where only one card opens at a time, the others have to wait for the person.
          if (i && !cards(type, from).length || all("[aria-invalid=true]", container(row, read(type)) || from).some(visible)) { (done.stuck ||= new Set()).add(type); note.info("Once it is saved, press Fill again and I will do the rest."); break; }
        }
      }
      let rows = read(type);
      const adder = () => done.stuck?.has(type) ? null : addButton(type, from);
      if (done.stuck?.has(type) && done.opened?.has(type)) { for (const r of rows) list(r).forEach((x) => handled.add(x.el)); continue; } // the open card is with the person now
      if (!rows.length && !adder()) continue;
      if (!entries.length) continue;

      // Pair each block with the entry it most resembles, best pairs first.
      const pairs = rows.flatMap((r) => entries.map((e) => [likeness(r, e, entries), r, e])).filter(([s]) => s >= 0.7).sort((a, b) => b[0] - a[0]);
      const plan = new Map(), taken = new Set();
      for (const r of rows) { const e = done.at.get(anchor(r).id || anchor(r)); if (e && !taken.has(e)) { plan.set(r, e); taken.add(e); } }
      for (const [, r, e] of pairs) if (!plan.has(r) && !taken.has(e)) { plan.set(r, e); taken.add(e); }
      const missing = entries.filter((e) => !taken.has(e) && e.add !== false && !done.has(e));
      const spare = rows.filter((r) => !plan.has(r) && !isTouched(r));
      const single = !adder() && rows.length <= 1; // one fixed block: it wants the most relevant entry
      for (const r of spare.slice()) {
        const t = typed(r);
        const mine = !letters(t) || fromResume(t);
        if (missing.length && (mine || single)) { plan.set(r, missing.shift()); spare.splice(spare.indexOf(r), 1); }
        else if (!mine) { spare.splice(spare.indexOf(r), 1); note.ask({ ...(r.fields.title || r.fields.school || list(r)[0]), required: true }, "I could not match this one to your resume, so I left it alone. Please check it."); }
      }
      for (const old of spare) { // leftovers split off from another entry
        rows = read(type);
        const r = rows.find((x) => sameEl(anchor(x), anchor(old)));
        if (!r) continue;
        const box = container(r, rows), t = textOf(r).slice(0, 80), bin = !done.stay?.has(anchor(r).id || anchor(r)) && ownButton(box, r, /^\W*(delete|remove)\b/i, from, profile);
        const gone = bin && press(bin, { reloads: true }) && await until(() => !read(type).some((x) => sameEl(anchor(x), anchor(r))), 2000);
        if (bin && !gone) (done.stay ||= new Set()).add(anchor(r).id || anchor(r)); // it asked to confirm, or did something else: never press it twice
        if (!clean(t)) continue;
        if (gone) note.fixed({ label: type === "exp" ? "Work experience" : "Education", el: null }, t, "Removed a leftover the site created");
        else note.ask({ ...(r.fields.title || r.fields.school || list(r)[0]), required: true }, "This looks like a leftover from the resume. Please remove it.");
      }

      for (const [r, e] of plan) await write(anchor(r), e);

      for (const e of missing) {
        const b = adder();
        if (!b) break;
        const old = new Set(read(type).map((r) => same(anchor(r))));
        press(b, { reloads: true });
        const fresh = await until(() => read(type).find((r) => !old.has(same(anchor(r)))), 2500);
        if (!fresh) { (done.stuck ||= new Set()).add(type); note.info(`I could not add ${e.title || e.school}. Please add it by hand.`); break; }
        await sleep(60);
        await write(anchor(fresh), e);
        if (!await save(anchor(fresh))) { note.ask({ ...(fresh.fields.title || fresh.fields.school), label: e.title || e.school, required: true }, "The site did not save this entry yet. Finish the marked boxes, then press Save."); break; }
        await sleep(200);
      }
      for (const r of read(type)) list(r).forEach((x) => handled.add(x.el));
    }
    return handled;
  }

  // Fields a site numbers as part of a block belong here even if the page redraws them mid-way.
  JAF.rows = { folded: () => ["exp", "edu"].flatMap((t) => cards(t, document).map((c) => c.text)), gather, fillRows, expand, inBlock: (f) => Boolean(keyOf(f).group) };
})();
