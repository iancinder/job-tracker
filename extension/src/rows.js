// Work experience and education: the repeated blocks that sites most often misread.
// Matches each block the site produced to a real entry, rewrites what is wrong, adds what is missing,
// and removes leftovers, but only when their text came from the resume.
(function () {
  const D = JAF.dom, A = JAF.answers;
  const { all, visible, press, words, until, sleep, clean, norm, letters, userTouched } = D;

  // Questions about a job that a resume does not answer. They belong to the block around them, not to the person.
  const ABOUT = /^(company |employer |business |work |supervisor'?s? )?(phone|telephone|website|address|industry|supervisor|manager|city|town|state|province|region|zip|postal|county|country|street)\b|reason for leaving|may we contact|employment type|headline|^salary|starting (pay|salary)|ending (pay|salary)|hours per week|^(company|employer) /;
  const TRAILING = /reason for leaving|may we contact|supervisor|^(company|employer) (phone|website|address|url)/;

  const ID_KEYS = {
    jobtitle: "title", title: "title", companyname: "org", company: "org", location: "location", currentlyworkhere: "current", startdate: "start", enddate: "end", roledescription: "desc", description: "desc",
    schoolname: "school", school: "school", degree: "degree", fieldofstudy: "field", discipline: "field", gradeaverage: "gpa", gpa: "gpa", "field-of-study": "field", firstyearattended: "start", lastyearattended: "end",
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
    ["degree", /^(type of )?degree( type| level| name| obtained| earned)?$|^level of education$|^qualification$/], ["field", /^(field|area) of study$|^major( area of study)?$|^discipline$|^(major|field) ?\/.*$|^concentration$/],
    ["gpa", /^(gpa|overall result|grade)\b/], ["location", /^(location|city|state|country|city, state)$/],
  ];
  const WORK = new Set(["title", "org", "desc"]), STUDY = new Set(["school", "degree", "field", "gpa"]);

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
    const form = f.el.closest("[data-automation-id^=formField-]")?.dataset.automationId.slice(10).toLowerCase();
    // Older Workday pages number the block itself and name the box inside it.
    const block = f.el.closest("[data-automation-id^=workExperience-], [data-automation-id^=education-]")?.dataset.automationId;
    if (/-\d+$/.test(block)) return { type: block[0] === "e" ? "edu" : "exp", group: block, key: ID_KEYS[form] || ID_KEYS[(f.el.dataset.automationId || "").toLowerCase()] || LABELS.find(([, re]) => re.test(norm(f.label)))?.[0] };
    // Avature numbers its repeating rows dataset-field-row, and names the section on each row's remove link.
    const av = /^(\d+)-\d+-(\d+)$/.exec(f.el.id || f.source?.id || "");
    if (av) {
      if (!avature.has(f.el)) { const t = f.el.closest("[id^=multipleDatasetEntry_]")?.querySelector(".removeDatasetRow")?.getAttribute("aria-label") || ""; avature.set(f.el, SECTION.edu.test(t) ? "edu" : SECTION.exp.test(t) ? "exp" : sectionOf(f.el)); }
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
  function likeness(row, e, entries) {
    const text = textOf(row), mine = bag(text), run = squash(text);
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
    let box = anchor(row).matches(FRAME) ? anchor(row) : anchor(row).parentElement;
    const mine = list(row).map((f) => f.el);
    while (box && !mine.every((el) => box.contains(el))) box = box.parentElement;
    while (box?.parentElement && !others.some((o) => o !== row && box.parentElement.contains(anchor(o))) && box.parentElement !== document.body && !findIn(box, /^(delete|remove)/i)) {
      if (all("input, textarea, select", box.parentElement).filter(visible).length > mine.length + 4) break;
      box = box.parentElement;
    }
    return box;
  }
  const buttonText = (b) => clean(b.getAttribute("aria-label") || b.textContent || b.title);
  const tap = (b) => press(b, { reloads: true });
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
      let up = b.parentElement;
      while (up && !up.contains(mine[0])) up = up.parentElement;
      return up && !personal.some((x) => up.contains(x)) && !all("input[type=file]", up).length;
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
      let up = b.parentElement;
      for (let i = 0; i < 9 && up && up !== document.body && up.localName !== "form"; i++, up = up.parentElement) {
        const name = `${up.id} ${up.getAttribute("class") || ""}`; // some sections have no heading, only a class name
        const by = `${(up.getAttribute("aria-labelledby") || "").replace(/-/g, " ")} ${SECTION.exp.test(name) || SECTION.edu.test(name) ? name : ""}`, head = [...up.querySelectorAll("h1,h2,h3,h4,h5,legend")].map((h) => words(h) || clean(h.textContent)).join(" | ");
        const about = `${by} ${head}`;
        if (!about.trim()) continue;
        if (SECTION[type].test(about) && !SECTION[other].test(about)) return b;
        break;
      }
    }
    return null;
  }

  // Sections drawn closed (SuccessFactors) hide their fields until their title is pressed.
  const opened = new WeakSet();
  async function expand(from) {
    for (const b of all("button[aria-expanded=false]:not([aria-haspopup]):not([role=combobox])", from)) {
      const box = D.byId(b, b.getAttribute("aria-controls") || "") || b.closest(".rcmFormSection, .accordion-item, [class*=accordion-item]");
      if (opened.has(b) || !visible(b) || b.closest("header, nav, footer") || !box) continue;
      const inside = [...box.querySelectorAll("input:not([type=hidden]), select, textarea, .addRowButton")];
      if (!inside.length || inside.some(visible)) continue;
      opened.add(b);
      if (tap(b)) await until(() => inside.some(visible), 1500);
    }
  }

  // Which section an element is in, by the nearest region or heading that says so.
  function sectionOf(el) {
    for (let up = el.parentElement; up && up !== document.body; up = up.parentElement) {
      const about = `${up.getAttribute("aria-label") || ""} ${[...up.querySelectorAll("h1,h2,h3,h4,h5,legend")].filter((h) => { const a = h.closest("article, li"); return !a || a.contains(el); }).map((h) => words(h) || clean(h.textContent)).join(" | ")}`;
      const exp = SECTION.exp.test(about), edu = SECTION.edu.test(about);
      if (exp !== edu) return exp ? "exp" : "edu";
      if (exp) return null;
    }
    return null;
  }
  // Oracle shows each saved entry as a closed card with Edit and Delete, and opens one at a time.
  function cardsOf(type, from) {
    const out = [];
    for (const edit of all("button, a[role=button], [role=button]", from).filter((b) => visible(b) && /^edit\b/i.test(buttonText(b)))) {
      let el = edit.parentElement;
      for (let i = 0; i < 5 && el && !findIn(el, /^(delete|remove)\b/i); i++) el = el.parentElement;
      if (!el || !findIn(el, /^(delete|remove)\b/i) || all("input, select, textarea", el).some(visible) || out.some((c) => c.el === el) || sectionOf(el) !== type) continue;
      const lines = el.cloneNode(true);
      lines.querySelectorAll("button, [role=button], svg").forEach((n) => n.remove());
      out.push({ el, edit, text: clean([...lines.querySelectorAll("*")].filter((n) => !n.children.length).map((n) => n.textContent).join(" ") || lines.textContent) });
    }
    return out;
  }
  // Once a person has typed in a section of cards, its cards are theirs.
  const hands = new Set();
  document.addEventListener("input", (e) => { if (e.isTrusted && !D.state.busy) { const t = sectionOf(e.composedPath()[0]); if (t) hands.add(t); } }, true);

  // The newest entry: a current one first, then the latest end, then the latest start.
  const newest = (entries) => entries.slice().sort((a, b) => `${b.current ? 1 : 0}${b.end || ""}|${b.start || ""}`.localeCompare(`${a.current ? 1 : 0}${a.end || ""}|${a.start || ""}`))[0];

  function wanted(type, e, entries) {
    return { ...answersFor(type, e), recent: { key: "recent", yes: newest(entries) === e } };
  }
  function answersFor(type, e) {
    const date = (iso) => iso ? { key: "date", iso, text: iso } : null;
    const parts = (iso, name) => { const d = A.monthYear(iso); return d ? { [`${name}Month`]: d.month ? { key: "month", text: A.MONTHS[d.month - 1], aliases: [A.MONTHS[d.month - 1].slice(0, 3), String(d.month).padStart(2, "0"), String(d.month)] } : null, [`${name}Year`]: { key: "year", text: d.year } } : {}; };
    if (type === "exp") return {
      title: { key: "title", text: e.title }, org: { key: "org", text: e.org }, location: e.location ? { key: "place", text: e.location } : null,
      current: { key: "current", yes: Boolean(e.current) }, start: date(e.start), ...parts(e.start, "start"), ...(e.current ? {} : { end: date(e.end), ...parts(e.end, "end") }),
      desc: e.bullets?.length ? { key: "desc", text: description(e) } : null,
    };
    return {
      school: { key: "school", text: e.school, aliases: e.schoolAliases, search: e.schoolSearch }, degree: e.level ? { key: "degree", text: e.degree, prefer: A.DEGREES[e.level], search: ["Bachelor"] } : null,
      field: e.field ? { key: "major", text: e.field, aliases: A.majors(e) } : null, level: e.level ? { key: "degree", text: e.degree, prefer: A.DEGREES[e.level], search: ["Bachelor"] } : null, gpa: e.gpa ? { key: "gpa", text: e.gpa } : null,
      current: { key: "current", yes: Boolean(e.current) }, start: date(e.start), ...parts(e.start, "start"), end: date(e.end), ...parts(e.end, "end"),
    };
  }

  const ORDER = ["title", "org", "level", "school", "degree", "field", "current", "recent", "startYear", "startMonth", "startDay", "start", "endYear", "endMonth", "endDay", "end", "location", "gpa", "desc"];

  // Runs both kinds of block. `use` is the caller's fill-one-field function, which also reports.
  async function fillRows({ from, profile, use, note, fromResume, done }) {
    const read = (type) => gather(JAF.fields.collect(from)).filter((r) => r.type === type);
    const handled = new Set();
    for (const type of ["exp", "edu"]) {
      const entries = (type === "exp" ? profile.experience : profile.education) || [];
      let rows = read(type), cards = entries.length && !rows.length && !done.carded?.has(type) ? cardsOf(type, from) : [];
      const adder = () => done.stuck?.has(type) ? null : addButton(type, from);
      if (!rows.length && !cards.length && !adder()) continue;
      if (!entries.length) continue;

      const write = async (at, e) => {
        (done.at ||= new Map()).set(at.id || at, e);
        const mine = () => { const now = read(type); return now.find((r) => anchor(r) === at) || now.find((r) => sameEl(anchor(r), at)); };
        const first = mine()?.fields || {}, blank = new Set(Object.keys(first).filter((k) => !first[k].get()));
        for (const k of ORDER) {
          const row = mine();
          const f = row?.fields[k];
          if (!f) continue;
          list(row).forEach((x) => handled.add(x.el));
          const a = wanted(type, e, entries)[k], label = `${e.title || e.school}: ${f.label.replace(/^[*✱]\s*/, "")}`, key = cards.length || done.carded?.has(type) ? `${type}:${e.title || e.school}:${k}` : undefined; // a card's boxes are gone once it is saved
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
      // Press the block's own Save. False when the site keeps it open, which means it wants something more.
      const save = async (at) => {
        const now = read(type), row = now.find((r) => sameEl(anchor(r), at));
        const b = row && !anchor(row).closest(".rcmFormSection") && ownButton(container(row, now), row, /^(save|update|done|add)$/i, from, profile); // SuccessFactors' Save is for the whole application
        if (!b || b === adder()) return true;
        tap(b);
        if (await until(() => !read(type).some((r) => sameEl(anchor(r), at)), done.carded?.has(type) ? 4000 : 1200)) return true;
        return !done.carded?.has(type) && !all("[aria-invalid=true]", container(row, now)).some(visible);
      };
      const stuck = (e) => { (done.stuck ||= new Set()).add(type); note.info(`The site would not save ${e.title || e.school} yet. Please finish it, press Save, then press Fill again for the rest.`); };

      if (cards.length) {
        (done.carded ||= new Set()).add(type);
        const pairs = cards.flatMap((c) => entries.map((e) => [likeness({ fields: {}, extra: [{ get: () => c.text }] }, e, entries), c, e])).filter(([n]) => n >= 0.7).sort((a, b) => b[0] - a[0]);
        const plan = new Map(), taken = new Set();
        for (const [, c, e] of pairs) if (!plan.has(c) && !taken.has(e)) { plan.set(c, e); taken.add(e); }
        for (const e of taken) if (hands.has(type)) done.add(e);
        if (!hands.has(type)) {
          const lacking = entries.filter((e) => !taken.has(e) && e.add !== false);
          for (const c of cards.filter((x) => !plan.has(x) && fromResume(x.text))) if (lacking.length) plan.set(c, lacking.shift());
          const find = (c) => c.el.isConnected && visible(c.edit) ? c : cardsOf(type, from).find((x) => x.text === c.text); // saving one can redraw the others
          for (const c of cards.filter((x) => !plan.has(x))) {
            const label = type === "exp" ? "Work experience" : "Education", count = cardsOf(type, from).length;
            if (c.text && !fromResume(c.text)) { note.ask({ label: `${label}: ${c.text.slice(0, 60)}`, el: null, required: true }, "I could not match this one to your resume, so I left it alone. Please check it."); continue; }
            const at = find(c);
            if (at) tap(findIn(at.el, /^(delete|remove)\b/i));
            const less = () => cardsOf(type, from).length < count;
            const sure = await until(() => less() ? "gone" : all("[role=dialog] button, [role=alertdialog] button, dialog button").find((b) => visible(b) && !OTHERS.test(b.closest("[role=dialog], [role=alertdialog], dialog").textContent) && /^(yes|ok|delete|remove|confirm)\b/i.test(buttonText(b))), 1500);
            if (sure && sure !== "gone") tap(sure);
            if (await until(less, 2000)) note.fixed({ label, el: null }, c.text.slice(0, 80), "Removed a leftover the site created");
            else note.ask({ label: `${label}: ${c.text.slice(0, 60)}`, el: null, required: true }, "This looks like a leftover from the resume. Please remove it.");
          }
          for (const [c, e] of plan) {
            const at = find(c);
            if (at) tap(at.edit);
            const row = at && await until(() => read(type)[0], 3000);
            if (!row) { note.info(`I could not open ${e.title || e.school}. Please check it by hand.`); done.add(e); continue; }
            await sleep(60);
            await write(anchor(row), e);
            if (!await save(anchor(row))) { stuck(e); break; }
          }
        }
        rows = read(type);
      }

      if (done.stuck?.has(type) && done.carded?.has(type)) { for (const r of read(type)) list(r).forEach((x) => handled.add(x.el)); continue; } // the open card is with the person now
      // Pair each block with the entry it most resembles, best pairs first.
      const pairs = rows.flatMap((r) => entries.map((e) => [likeness(r, e, entries), r, e])).filter(([s]) => s >= 0.7).sort((a, b) => b[0] - a[0]);
      const plan = new Map(), taken = new Set();
      done.at ||= new Map(); // which entry went into which block, for later passes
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
        const same = (el) => el.id || el; // adding a block can rebuild the others
        const old = new Set(read(type).map((r) => same(anchor(r))));
        tap(b);
        const fresh = await until(() => read(type).find((r) => !old.has(same(anchor(r)))), 2500);
        if (!fresh) { (done.stuck ||= new Set()).add(type); note.info(`I could not add ${e.title || e.school}. Please add it by hand.`); break; }
        await sleep(60);
        await write(anchor(fresh), e);
        if (!await save(anchor(fresh))) { stuck(e); break; }
      }
      if (!cards.length && done.has(entries[0]) && cardsOf(type, from).length) (done.carded ||= new Set()).add(type); // the cards are the ones just added
      for (const r of read(type)) list(r).forEach((x) => handled.add(x.el));
    }
    return handled;
  }

  // Fields a site numbers as part of a block belong here even if the page redraws them mid-way.
  JAF.rows = { gather, fillRows, expand, inBlock: (f) => Boolean(keyOf(f).group) };
})();
