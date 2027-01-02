// Ties it together in each frame: notice an application, attach the resume, let the site read it,
// correct what it got wrong, fill in the rest, and report. It never submits.
(async function () {
  const D = JAF.dom, A = JAF.answers;
  const { all, visible, reachable, until, sleep, norm, letters, clean, press, userTouched, state } = D;
  const isTop = window === window.top;
  const frame = Math.random().toString(36).slice(2);
  // After the extension is updated or reloaded, this copy can no longer reach it and must go quiet.
  let gone = false;
  function ask(msg) {
    if (gone) return Promise.resolve(null);
    if (!chrome.runtime?.id) { retire(); return Promise.resolve(null); }
    try { return chrome.runtime.sendMessage(msg).catch(() => { if (!chrome.runtime?.id) retire(); return null; }); } catch { retire(); return Promise.resolve(null); }
  }
  function retire() { gone = true; observer.disconnect(); clearTimeout(timer); if (isTop) JAF.panel.hide(); }

  let site = null, profile = null, stale = false, running = false, started = false, attached = false, phase = "", message = "", once = false, approved = false;
  let items = new Map(), seen = new WeakMap(), rowsDone = new Set(), step = "", ids = 0;

  // The site tried to send the form or change page because of something filled in, and was stopped.
  let stopped = false;
  state.stopped = () => {
    if (stopped) return;
    stopped = true;
    put({ label: "This site tried to move on by itself", el: null }, "ask", { why: "I stopped it. Check everything, then press the site's own button." });
    report();
  };

  // Older sites (Taleo) reload the page when a block is added or a file attached. These notes, kept for this tab only,
  // let the work carry on after the reload instead of starting over. Some frames have no storage.
  const memo = { set: (k) => { try { sessionStorage.setItem(`jaf-${k}`, Date.now()); } catch { /* no storage here */ } }, drop: (k) => { try { sessionStorage.removeItem(`jaf-${k}`); } catch { /* same */ } },
    recent: (k, ms) => { try { return Number(sessionStorage.getItem(`jaf-${k}`)) > Date.now() - ms; } catch { return false; } } };

  // Which application this tab is in the middle of, so that its next page is recognised, also after a reload.
  // It only says that a page belongs to an application. Whether a site may be filled is never read from here, since the page could write it.
  let flow = null;
  try { flow = JSON.parse(sessionStorage.getItem("jaf-flow")); } catch { /* none, or no storage */ }
  const continuing = () => Boolean(Array.isArray(flow?.paths) && flow.at > Date.now() - 45 * 60000 && flow.paths.some((p) => JAF.sites.sameFlow(String(p), location.pathname)));
  function onIt() {
    flow = { at: Date.now(), paths: [continuing() ? flow.paths[0] : location.pathname, location.pathname], own: continuing() && Array.isArray(flow.own) ? flow.own : [] };
    keepFlow();
  }
  const keepFlow = () => { try { sessionStorage.setItem("jaf-flow", JSON.stringify(flow)); } catch { /* no storage here */ } };

  // Going back to an earlier page draws its boxes anew, so the person's own answers are also known by question and value.
  // Only a short number is kept, never the answer.
  const sum = (f) => { let h = 7; for (const c of `${letters(f.label)}|${f.get()}`) h = (h * 31 + c.codePointAt(0)) | 0; return h; };
  let edited = false;
  function keepEdits() {
    if (!edited || !flow || !site || state.busy) return;
    edited = false;
    for (const f of JAF.fields.collect(JAF.fields.scope(site.known))) if (touchedField(f) && f.get() && !flow.own.includes(sum(f))) flow.own.push(sum(f));
    flow.own = flow.own.slice(-200);
    keepFlow();
  }

  // A frame can be ready before the page around it is listening, so repeat the latest news until it is heard.
  let news = 0;
  async function tellTop(status) {
    const mine = ++news;
    for (let i = 0; i < 10 && mine === news && !gone; i++) { if (await ask(status)) return; await sleep(400); }
  }

  function report() {
    if (site?.known) memo[phase === "working" ? "set" : "drop"]("working");
    const status = { type: "status", frame, site: site?.name || "", host: location.hostname, framed: !isTop, once, phase, message, items: [...items.values()].map((i) => { const { id, label, state, was, now, why } = i; return { id, label, state, was, now, why, stop: canStop(i) }; }) };
    if (isTop) JAF.panel.show(status, async (c) => command(c));
    else { window.top.postMessage({ autofillFrame: frame }, "*"); tellTop(status); } // the hello tells the panel which frame this is
  }

  async function command(c) {
    if (!chrome.runtime?.id) { retire(); return null; }
    if (c.do === "fill") {
      if (!(site ||= JAF.sites.detect(continuing()))) return false;
      if (c.always) await ask({ type: "site", on: true });
      seen = new WeakMap(); rowsDone = new Set(); started = true;
      // Corrections still in place stay on the list; everything else is looked at afresh.
      for (const [k, i] of items) if (i.state !== "fixed" || !i.field.el?.isConnected || userTouched(i.field.el)) { mark(i.field, ""); items.delete(k); }
      run();
      return true;
    }
    if (c.do === "off") {
      await ask({ type: "site", on: false });
      for (const i of items.values()) mark(i.field, "");
      items.clear(); started = false; phase = "off";
      return true;
    }
    if (c.do === "next") return next();
    if (c.do === "show") return show([...items.values()].find((x) => x.id === c.id));
    if (c.do === "remember") return remember();
    if (c.do === "report") return diagnostics();
  }

  // Bring one item into view with the cursor in it. Returns where it is, so the panel can get out of the way.
  let flash = 0;
  function show(item) {
    const f = item?.field, el = f?.box;
    if (!el?.isConnected) return null;
    el.scrollIntoView({ block: "center", behavior: "instant" });
    window.focus();
    f.el.focus?.({ preventScroll: true });
    last = place(el);
    // A thicker outline for a moment, to catch the eye.
    if (COLORS[item.state]) { clearTimeout(flash); el.style.setProperty("outline-width", "5px", "important"); flash = setTimeout(() => el.style.outline && el.style.setProperty("outline-width", "2px", "important"), 1200); }
    const { left, top, right, bottom } = el.getBoundingClientRect();
    return { left, top, right, bottom };
  }

  // Go through what is left for the person in the order of the page, starting after the last one shown, and round again.
  // Once nothing is left, go through what they should check.
  let last = -1;
  const place = (el) => all("*").indexOf(el);
  const canStop = (i) => /^(ask|check)$/.test(i.state) && !i.waits && Boolean(i.field.el) && inSight(i.field);
  function next() {
    recheck(); // the one just answered may still be listed
    const open = [...items.values()].filter(canStop), left = open.filter((i) => i.state === "ask");
    const order = new Map(all("*").map((el, n) => [el, n]));
    const stops = (left.length ? left : open).map((i) => [order.get(i.field.box) ?? -1, i]).sort((a, b) => a[0] - b[0]);
    return show((stops.find(([n]) => n > last) || stops[0])?.[1]);
  }

  chrome.runtime.onMessage.addListener((msg, sender, reply) => {
    if (sender.id !== chrome.runtime.id) return;
    if (msg.type === "status" && isTop) { JAF.panel.show(msg, (c) => ask({ type: "command", frameId: msg.frameId, frame: msg.frame, ...c })); reply(true); }
    if (msg.type === "profile-changed") { stale = true; if (phase === "setup") { phase = ""; schedule(50); } }
    if (msg.type === "toolbar") {
      if (isTop && JAF.panel.reopen()) return reply(true);
      // The icon reaches every frame, and the person cannot tell from it which sites those are. An unknown one, such as an ad, still has to ask.
      if (site && !isTop && !site.known && !approved && !started) { reply(true); phase = "offer"; report(); }
      else if (site && !started) { reply(true); command({ do: "fill" }); }
      else if (site) { reply(true); report(); }
      return;
    }
    if (msg.type === "next" && isTop) JAF.panel.next();
    // The frame may have moved to another site since the panel drew the button the person pressed.
    if (msg.type === "command" && msg.frame === frame) { command(msg).then(reply); return true; }
  });

  // Outlines on the page match the groups in the panel.
  const COLORS = { filled: "#2f9e78", fixed: "#2f6fc4", check: "#c98a1b", ask: "#d9730d" };
  function mark(f, kind) {
    const el = f?.box;
    if (!el?.style) return;
    if (!COLORS[kind]) { el.style.removeProperty("outline"); return; }
    el.style.setProperty("outline", `2px solid ${COLORS[kind]}`, "important");
    el.style.setProperty("outline-offset", "1px", "important");
  }
  // The id survives a site rebuilding the same box. Ashby repeats ids in a second school, so there the box itself counts.
  const keyFor = (el) => { const k = el?.id && `#${el.id}`, held = k && items.get(k)?.field.el; return !k || held && held !== el && held.isConnected ? el : k; };
  // A page of legal text ends in the actual question; show that part.
  const brief = (label) => label.length > 200 && label.split(/(?<=[.:;!?])\s+(?=[A-Z])/).filter((x) => /\?/.test(x) && x.length > 12).pop() || label;
  function put(field, stateName, extra = {}) {
    const key = field.key || keyFor(field.el) || `x${++ids}`;
    const old = items.get(key);
    if (old) old.field = field;
    // A later pass that finds our own value in place must not hide that it was corrected earlier.
    if (old?.was && stateName === "filled" && old.state === "ask") { stateName = "fixed"; extra = { ...extra, was: old.was }; } // took a second try
    if (old && stateName === "filled" && old.state !== "ask" && old.state !== "optional") { mark(field, old.state); return; }
    items.set(key, { id: old?.id || `f${++ids}`, field, label: brief(clean(field.label)).replace(/^[*✱]\s*|\s*[*✱]+\s*(required)?\s*$/gi, ""), kind: field.kind, state: stateName, had: stateName === "ask" ? field.get?.() : "", ...extra });
    mark(field, stateName);
  }
  const note = {
    ask: (f, why) => put(f, f.required === false ? "optional" : "ask", { why }),
    fixed: (f, was, now) => put(f, "fixed", { was, now }),
    info: (text) => put({ label: text, el: null }, "ask", { why: "" }),
  };

  const touchedField = (f) => userTouched(f.el) || (f.els || []).some(userTouched);
  const byHand = (f) => touchedField(f) || Boolean(flow?.own?.length && f.get() && flow.own.includes(sum(f)));

  const bareUrl = (s) => clean(s).toLowerCase().replace(/^https?:\/\/(www\.)?/, "").replace(/\/$/, "");
  function already(f, a, now) {
    if (!now) return false;
    if (f.kind === "dateparts") return a.key === "today" ? now === a.text : a.iso ? (/\//.test(now) ? now === `${a.iso.slice(5, 7)}/${a.iso.slice(0, 4)}` : now === a.iso.slice(0, 4)) : false;
    if (f.kind === "check") return a.yes === true;
    if (/^(text|textarea|date)$/.test(f.kind)) {
      // A box that wants a whole date: the right month and year is all the resume can confirm.
      const day = a.iso && (/^(\d\d)\/\d\d\/(\d{4})$/.exec(now) || /^(\d{4})-(\d\d)-\d\d$/.exec(now));
      if (day) return [`${day[2]}-${day[1]}`, `${day[1]}-${day[2]}`].includes(a.iso);
      const want = JAF.fields.asText(a);
      return D.same(now, want, a.key === "phone" ? "tel" : f.inputType) || /linkedin|github|website/.test(a.key) && bareUrl(now) === bareUrl(want) || Boolean(a.iso) && [a.iso, a.iso.split("-").reverse().join("/"), a.iso.replace(/^(\d+)-(\d+)-(\d+)$/, "$2/$3/$1"), a.text].includes(now);
    }
    if (a.place && letters(now).startsWith(letters(a.text).split(" ")[0])) return true;
    return A.pick(a, [now]) === 0;
  }

  // Put one answer in one field, and record what happened.
  async function use(f, a) {
    if (byHand(f)) return;
    const now = f.get(), past = seen.get(f.el);
    const was = a.fresh || f.inputType === "tel" && /^\+?\d{0,3}$/.test(now) ? "" : now; // a lone country code is not an answer, nor is a month the site picked when we set the year
    if (!was && past?.failed) return; // already tried, and nothing fitted
    if (already(f, a, was)) { put(f, "filled", { now: was }); seen.set(f.el, { want: was, tries: past?.tries || 0, a }); return; }
    if (was && a.check) return; // an interpretation never replaces something already there
    if (f.kind === "check" && a.yes === false && !was) return;
    await D.quiet();
    state.busy++;
    let r;
    if (gone) { state.busy--; return; }
    try { r = await f.set(a); } catch (e) { r = { ok: false, why: "The site did not accept the value" }; console.debug("[autofill]", f.label, e); } finally { state.busy--; }
    if (!f.el.isConnected) { rebuilt = true; return; } // the site redrew this box; the new one gets its own turn
    if (r.ok) {
      const loose = /^(major|school)$/.test(a.key) && ![a.text, ...(a.key === "school" ? a.aliases || [] : [])].some((x) => `${letters(r.shown)} `.startsWith(`${letters(x)} `));
      put(f, was ? "fixed" : a.check || loose ? "check" : "filled", { was, now: r.shown });
      seen.set(f.el, { want: f.get(), tries: (seen.get(f.el)?.tries || 0) + 1, a });
    } else {
      put(f, f.required || was ? "ask" : "optional", { was, why: r.why, options: r.options });
      seen.set(f.el, { want: null, tries: 9, failed: true });
    }
  }

  // Whether text on the page came from the resume, even when the site ran words together, split them or broke characters.
  function fromResume(text, whole = false) {
    const mine = letters(`${profile.resumeText || ""} ${JSON.stringify([profile.person, profile.experience, profile.education, profile.skills])}`.normalize("NFKC"));
    const have = new Set(mine.split(" ")), run = mine.replace(/ /g, "");
    let known = 0, sum = 0;
    for (const w of letters(text.normalize("NFKC")).split(" ")) {
      if (w.length < 3) continue;
      sum += w.length;
      if (have.has(w) || !whole && w.length > 3 && run.includes(w)) known += w.length;
    }
    return sum > 0 && known / sum >= 0.7;
  }

  function resumeInput() {
    const files = all("input[type=file]").filter((el) => !el.disabled && (!el.accept || /pdf|\*|application/i.test(el.accept)));
    if (site.name === "Workday") {
      if (document.querySelector("[data-automation-id=file-upload-item], [data-automation-id=file-upload-successful], [data-automation-id=delete-file]")) return null;
      return files.find((el) => el.matches("[data-automation-id=file-upload-input-ref]")) || files[0];
    }
    const scored = files.filter(JAF.sites.isResumeInput).map((el) => {
      const own = norm(`${el.id} ${el.name} ${D.labelOf(el)}`);
      return [(/resume|\bcv\b/.test(own) ? 2 : 0) + (el.required || el.getAttribute("aria-required") === "true" ? 2 : 0) + (/autofill|parse/.test(norm(el.closest("[class*=autofill]")?.className || own)) ? -3 : 0), el];
    }).sort((a, b) => b[0] - a[0]);
    return scored[0]?.[1] || (site.known && files.find(JAF.sites.underResume));
  }
  const hasFile = (el) => el.files?.length > 0 || /[\w)-]{2,}\.(pdf|docx?)\b/i.test(el.closest("fieldset, [class*=field], [class*=upload], .application-question")?.innerText || "");

  const attachButton = (input) => { if (!site.known) return null; let up = input.parentElement; for (let i = 0; up && up !== document.body && i < 3; i++, up = up.parentElement) { const b = all("input[type=button], input[type=submit]", up).find((x) => visible(x) && /^(attach|upload)( (file|resume))?$/i.test(clean(x.value))); if (b) return b; } return null; };

  async function attach() {
    if (attached || !profile.resume?.data) return false;
    const input = resumeInput();
    if (!input) return false;
    attached = true;
    const stem = profile.resume.name.replace(/\.\w+$/, "").slice(0, 18).toLowerCase(), named = () => document.body.innerText.toLowerCase().includes(stem);
    const sent = `resume ${location.pathname}`;
    if (hasFile(input) || memo.recent(sent, 180000)) return false;
    if (attachButton(input) && named()) return false; // the page came back after taking the file
    message = "Attaching your resume…"; report();
    let bytes;
    try { bytes = Uint8Array.from(atob(profile.resume.data), (c) => c.charCodeAt(0)); } catch { put({ el: input, box: input.parentElement, label: "Resume", kind: "file" }, "ask", { why: "The resume in your profile is damaged. Load it again in settings." }); return false; }
    const dt = new DataTransfer();
    dt.items.add(new File([bytes], profile.resume.name, { type: profile.resume.type || "application/pdf" }));
    const label = clean(D.labelOf(input)) || "Resume", box = input.closest("[class*=upload], [class*=field], [data-automation-id], .application-question") || input.parentElement;
    const before = new Set(spinners());
    state.busy++;
    try {
      D.acted(input, true);
      input.files = dt.files;
      input.dispatchEvent(new Event("input", { bubbles: true, composed: true }));
      input.dispatchEvent(new Event("change", { bubbles: true, composed: true }));
    } finally { state.busy--; }
    // Older forms (Taleo) take the file only when their own Attach button is pressed, and may then reload.
    const button = attachButton(input);
    if (button && !await until(named, 1500)) { memo.set(sent); put({ el: input, box, label: "Resume", kind: "file" }, "filled", { now: profile.resume.name }); press(button, { reloads: true }); }
    const shown = await until(() => !input.isConnected || input.files.length === 0 && false || named() || input.files.length > 0 && document.querySelector("[data-automation-id=file-upload-successful]"), 9000, 150);
    put({ el: input, box, label: "Resume", kind: "file" }, shown || input.files?.length ? "filled" : "ask", { now: profile.resume.name, why: "I could not tell whether the site took your resume. Please check." });
    message = "Waiting for the site to read your resume…"; report();
    await settle(site.name === "Greenhouse" ? 2000 : 20000, before); // Greenhouse stores the resume without reading it
    if (/(failed to upload|upload failed|could(n't| not) upload|error uploading)/i.test(document.body.innerText)) put({ el: input, box, label: "Resume", kind: "file" }, "ask", { why: "The site said the upload failed. Please attach your resume by hand." });
    return true;
  }

  // Wait until the site has stopped changing field values, which is when its resume reader is finished.
  // A spinner that was already turning belongs to something else, such as a sign-in button that never loaded.
  const spinners = () => all("[class*=spinner], [class*=loading], [class*=parsing], [role=progressbar], .resume-upload-working").filter((e) => visible(e) && !/progressBar/i.test(e.dataset.automationId || ""));
  async function settle(limit = 20000, before = new Set()) {
    const snap = () => JAF.fields.collect(JAF.fields.scope(site.known)).map((f) => f.get()).concat(JAF.rows.folded()).join("|");
    const working = () => spinners().some((e) => !before.has(e)) || /(analy[sz]ing|parsing|processing|uploading|reading)( your)? (resume|cv|file)\b|autofill(ing)? in progress/i.test(document.body.innerText);
    const end = Date.now() + limit;
    let last = snap(), still = Date.now();
    while (Date.now() < end) {
      await sleep(300);
      const now = snap();
      if (now !== last || working()) { last = now; still = Date.now(); }
      if (Date.now() - still > 1500) return;
    }
  }

  async function skills(f) {
    const want = profile.skills || [];
    if (!want.length) return;
    if (/\b(press|hit|then|and|with|use|using|by)\b.{0,12}\benter\b|\benter (to|after|key)\b|↵|⏎/i.test(f.el.placeholder || "")) { // tags: each skill is typed, then Enter. "Enter your skills" is a plain box
      state.busy++;
      const box = f.el.parentElement?.parentElement || f.el, has = (s) => [...box.querySelectorAll("*")].some((n) => letters([...n.childNodes].filter((c) => c.nodeType === 3).map((c) => c.textContent).join("")) === letters(s));
      let n = 0;
      try { for (const s of want.slice(0, 20)) { if (has(s)) continue; D.focus(f.el); D.rawSet(f.el, s); await sleep(60); D.key(f.el, "Enter"); D.key(f.el, "Enter", "keyup"); await sleep(120); if (f.el.value) { D.rawSet(f.el, ""); break; } n++; } } finally { state.busy--; }
      return put(f, n || has(want[0]) ? "filled" : "optional", { now: want.join(", "), why: "The site did not accept your skills" });
    }
    if (f.kind !== "prompt") return use(f, { key: "skills", text: want.join(", ") });
    state.busy++;
    try {
      const removed = [], mine = (t) => want.some((s) => [letters(s), letters(`${s} programming language`)].includes(letters(t)));
      for (const p of f.pills()) { const t = JAF.fields.pillText(p); if (!mine(t) && !fromResume(t, true)) { await f.remove(p); removed.push(t); } }
      const have = () => f.pills().map((p) => letters(JAF.fields.pillText(p)));
      let added = 0;
      for (const s of want.slice(0, 20)) if (!have().some((h) => h === letters(s) || h === letters(`${s} programming language`)) && await f.add(s)) added++;
      if (removed.length) put(f, "fixed", { was: removed.join(", "), now: f.get() }); else if (added || f.get()) put(f, "filled", { now: f.get() }); else put(f, f.required ? "ask" : "optional", { why: "None of your skills are in this site's list" });
    } finally { state.busy--; }
    seen.set(f.el, { want: f.get(), tries: 9 });
  }

  // References and emergency contacts ask for somebody else's name and phone, never the applicant's.
  const OTHERS = /(^|[_.\-[])(references?|emergency\w*|next_?of_?kin|recommenders?|guardian)([_.\-\]\d]|$)/i;
  function aboutOther(f) {
    if (OTHERS.test(f.el.id) || OTHERS.test(f.el.name)) return true;
    const box = f.el.closest("section, fieldset, form, [role=group]"), head = box && [...box.querySelectorAll("legend, h1, h2, h3, h4, h5")].filter((h) => h.compareDocumentPosition(f.el) & Node.DOCUMENT_POSITION_FOLLOWING).pop();
    return Boolean(head && /^(professional |personal |your |add )*(references?|emergency contacts?)( \d+| information)?$/i.test(clean(head.textContent)));
  }
  // The federal disability form asks only "Please check one of the boxes below"; its choices say what it is about.
  const topic = (f) => f.els && !/disabilit/i.test(f.label) && f.els.some((e) => /have a disability/i.test([...(e.labels || [])].map((l) => l.textContent).join())) ? "Disability status" : f.label;
  // A name typed under "I certify..." is a signature, whatever the box is called.
  function signs(f) {
    if (!/^(text|date)$/.test(f.kind)) return false;
    for (let up = f.el.parentElement, i = 0; up && up !== document.body && up.localName !== "form" && i < 6; up = up.parentElement, i++) {
      if (all("input:not([type=hidden]), select, textarea", up).filter((x) => visible(x) && x !== f.el).length > 2) return false;
      if (/signature|electronically sign|\be-?sign|sign (here|below)|\bi (hereby )?(certify|attest|affirm|declare|swear|acknowledge)\b|perjury|typ(e|ing) (my|your) (full |legal )*name/i.test(up.innerText)) return true;
    }
    return false;
  }
  function answer(f) {
    if (aboutOther(f)) return { ask: "About someone else, so I leave it to you" };
    const a = answered(f);
    return /^(fullName|firstName|lastName|preferredName|date)$/.test(a.key) && signs(f) ? { ask: "This is a signature, so I leave it to you" } : a;
  }
  function answered(f) { return A.answerFor(topic(f), profile, { kind: f.kind, inputType: f.inputType, required: f.required, alone, disabilityForm: inDisabilityForm(f.el) }); }
  // The federal disability form ends with a name and a date, headed only "Name" and "Date".
  function inDisabilityForm(el) {
    if (/disabilit/i.test(`${el.name} ${el.id}`)) return true;
    for (let up = el.parentElement, i = 0; up && up !== document.body && i < 5; up = up.parentElement, i++) if (/CC-?305|self-identification of disability/i.test(up.textContent)) return true;
    return false;
  }

  let rebuilt = false;
  let alone = false; // the form asks for an address but never for a city
  async function pass() {
    newStep(); // the next step can arrive while the last one is still finishing
    const from = JAF.fields.scope(site.known);
    await JAF.rows.expand(from);
    const handled = await JAF.rows.fillRows({ from, profile, use, note, fromResume, done: rowsDone });
    let count = 0;
    const signed = [];
    const fields = JAF.fields.collect(from);
    alone = !fields.some((f) => /\b(city|zip|postal)\b/i.test(f.label));
    for (const f of fields) {
      if (!f.el.isConnected || handled.has(f.el) || JAF.rows.inBlock(f)) { if (!seen.has(f.el)) seen.set(f.el, { want: null, tries: 9 }); continue; }
      const past = seen.get(f.el);
      if (past) { // the site's resume reader can finish late and overwrite an answer
        if (past.a && past.want && f.get() !== past.want && past.tries < 3 && !byHand(f)) { await use(f, past.a); count++; }
        continue;
      }
      count++;
      if (/^((what )?(technical |key |relevant )*skills?\b)/.test(norm(f.label)) && norm(f.label).length < 40 || f.el.closest("[data-automation-id=formField-skills]")) { await skills(f); report(); continue; }
      const a = f.el.closest("[data-automation-id=formField-dateSignedOn]") ? { key: "today" } : answer(f), now = f.get();
      seen.set(f.el, { want: null, tries: 0 });
      if (byHand(f)) continue;
      if (a.key === "today") { if (!now) signed.push(f); continue; }
      if (a.skip || a.ask) {
        if (!now && f.required) put(f, "ask", { why: a.why || a.ask || "Only if it applies to you" });
        else if (!now && a.ask && f.kind !== "check") put(f, "optional", { why: a.ask });
        continue;
      }
      await use(f, a);
      report();
    }
    // A date beside a signature goes with a finished form, so it waits until nothing else is open.
    for (const f of signed) {
      if (unanswered(f)) { put(f, f.required ? "ask" : "optional", { why: "I add today's date once you have answered the rest of this page", waits: true }); continue; }
      const t = new Date(), two = (n) => String(n).padStart(2, "0"), y = t.getFullYear(), m = two(t.getMonth() + 1), d = two(t.getDate());
      await use(f, { key: "today", iso: `${y}-${m}-${d}`, text: `${m}/${d}/${y}`, check: true });
    }
    for (const el of all("input[type=file]")) {
      if (seen.has(el) || items.has(keyFor(el)) || hasFile(el)) continue;
      const label = D.labelOf(el);
      if (D.requiredOf(el, label) && !/file-input|^resume$/i.test(label) && !JAF.sites.isResumeInput(el)) { put({ el, box: el.parentElement, label, kind: "file", required: true }, "ask", { why: "This form also wants another file" }); seen.set(el, {}); }
    }
    return count;
  }

  const unanswered = (but) => [...items.values()].some((i) => i.field !== but && !i.waits && (i.state === "ask" || i.state === "optional" && i.kind === "checks"));

  // What the site itself complains about after Save and Continue. Returns how many complaints there are.
  function complaint(f) {
    const box = f.el.closest("[data-automation-id^=formField]");
    const said = box && [...box.querySelectorAll("[data-automation-id=inputAlert], [data-automation-id*=error i], [role=alert]")].filter(visible).map((n) => clean(n.innerText)).find(Boolean);
    return said || ((f.els || [f.el]).some((e) => e.getAttribute("aria-invalid") === "true") ? "The site did not accept this" : "");
  }
  const refused = (i) => i.site && i.field.el?.isConnected && complaint(i.field) && (!i.field.get() || i.field.get() === i.at);
  const complained = new Map(); // what a box held when the site objected, so an old message does not outlive a new answer
  function complaints(fields = JAF.fields.collect(JAF.fields.scope(site.known))) {
    if (site?.name !== "Workday") return 0;
    let n = 0;
    for (const f of fields) {
      const said = complaint(f), k = keyFor(f.el), now = f.get();
      if (!said || now && complained.has(k) && complained.get(k) !== now) continue;
      n++;
      complained.set(k, now);
      if (!items.get(k)?.site) put(f, "ask", { why: said, site: true, at: now });
    }
    return n;
  }

  // Workday draws each step into the same page, sometimes well after the address changes.
  const stepName = () => location.pathname + clean(document.querySelector("[data-automation-id=progressBarActiveStep]")?.textContent) +
    ["autofillWithResume", "signInContent", "file-upload-input-ref"].filter((id) => document.querySelector(`[data-automation-id=${id}]`)).join();

  // Some sites keep every step on the page and show one at a time.
  const inSight = (f) => f.el?.isConnected && (visible(f.el) || visible(f.box));
  function turned() {
    if (site.name === "Workday") return false; // it names its steps, and redraws its boxes all the time
    const on = [...items.values()].map((i) => i.field).filter((f) => f.el);
    if (!on.length || on.some(inSight)) return false;
    const now = JAF.fields.collect(JAF.fields.scope(site.known)); // the same questions drawn anew are the same page
    return now.length > 0 && !on.some((f) => now.some((n) => f.el.id && f.el.id === n.el.id && letters(f.label).endsWith(letters(n.label)) || letters(f.label) === letters(n.label)));
  }

  function newStep() {
    if (stepName() === step && !turned()) return;
    if (turned()) seen = new WeakMap();
    state.arrived?.(); // pressing Continue on the last step was not a go-ahead for this one
    last = -1;
    step = stepName(); for (const [k, i] of items) if (site.name === "Workday" || !inSight(i.field)) items.delete(k); rowsDone = new Set(); attached = attached && site.name !== "Workday";
  }

  function summary() {
    const n = [...items.values()].filter((i) => i.state === "ask").length;
    if (!items.size) return site.name === "Workday" ? "Nothing to fill in on this step." : "Nothing to fill in here.";
    const bad = [...items.values()].filter((i) => i.site).length;
    if (bad) return `Workday did not accept this page yet. See ${bad === 1 ? "the item" : `the ${bad} items`} it marked under Needs you.`;
    const then = document.querySelector("[data-automation-id=pageFooterNextButton], [data-automation-id=bottom-navigation-next-button]") ? "press Save and Continue. I fill in the next page too." :
      /^(next|continue|proceed|save)/i.test(JAF.sites.onward() || "") ? `press ${JAF.sites.onward()}. I fill in the next page too.` : "submit it yourself.";
    return n ? `Done, except for ${n} ${n === 1 ? "item" : "items"} below. Check it over, then ${then}` : `Done. Check it over, then ${then}`;
  }

  async function run() {
    if (running || gone) return;
    running = true;
    try {
      if (!profile || stale) { profile = await ask({ type: "profile" }); stale = false; }
      if (!profile) { phase = "setup"; report(); return; }
      newStep(); onIt();
      phase = "working"; message = "Filling in the application…"; report();
      if (site.name === "Workday") {
        const link = document.querySelector("a[data-automation-id=autofillWithResume]");
        if (link && visible(link)) { message = "Opening the resume option…"; report(); press(link, { leaves: true }); return; }
        if (document.querySelector("[data-automation-id=signInContent], [data-automation-id=createAccountSubmitButton]")) {
          const email = document.querySelector("input[data-automation-id=email]");
          if (email && !email.value) { state.busy++; await D.setText(email, profile.person.email); state.busy--; }
          phase = "done"; message = "Sign in or create your Workday account for this company. I take over on the next page."; report(); return;
        }
      }
      // A form that fades in is hidden only for a moment.
      const boxes = () => all("input, textarea").filter((el) => /^(text|email|tel|textarea)$/.test(el.type) && visible(el));
      await until(() => { const b = boxes(); return !b.length || b.some((el) => !D.concealed(el)); }, 3000, 150);
      const sent = await attach();
      message = sent ? "Checking what the site read from your resume…" : "Filling in the application…"; report();
      for (let i = 0; i < 6; i++) { rebuilt = false; if (!await pass() && !rebuilt || gone) break; await sleep(150); } // answers can reveal more questions
      if (!gone) complaints();
      phase = "done";
      message = site.name === "Workday" && sent && items.size <= 1 ? "Resume attached. Press Continue, and I will check the next page." : summary();
      report();
      if (sent) setTimeout(() => running || gone || !site || pass().then((n) => { if (n) { message = summary(); report(); } }), 5000);
    } catch (e) {
      console.debug("[autofill]", e);
      phase = "done"; message = "Something went wrong part way. Check every field, or press Fill again."; report();
    } finally { running = false; }
    schedule(); // anything drawn meanwhile was not watched
  }

  // Drop an item from "Needs you" once the person has answered it.
  function recheck() {
    let changed = false;
    for (const [k, i] of items) {
      if (i.site) { if (!refused(i)) { items.delete(k); mark(i.field, ""); changed = true; } continue; }
      if ((i.state === "ask" || i.state === "optional") && i.field?.get && i.field.el?.isConnected && i.field.get() && i.field.get() !== i.had) { items.delete(k); mark(i.field, ""); changed = true; }
    }
    const waiting = [...items.values()].find((i) => i.waits);
    if (waiting && !unanswered(waiting.field) && !running) { items.delete(keyFor(waiting.field.el)); seen.delete(waiting.field.el); schedule(300); }
    if (changed && phase === "done") { message = summary(); report(); }
  }

  async function remember() {
    if (!profile) return 0;
    const answers = {};
    for (const f of JAF.fields.collect(JAF.fields.scope(site.known))) {
      const now = f.get();
      if (!now || now.length > 120 || f.kind === "textarea" || f.kind === "check" || !(userTouched(f.el) || (f.els || []).some(userTouched) || userTouched(f.el.closest(D.BLOCK) || f.el))) continue;
      const a = answer(f);
      if (!a.ask && !a.skip && a.key !== "saved" || !A.reusable(topic(f)) || /^\d{3}-?\d{2}-?\d{4}$|^(\d[ -]?){13,19}$/.test(now)) continue; // looks like a Social Security or card number
      answers[letters(topic(f))] = now;
    }
    if (!Object.keys(answers).length) return 0;
    profile.saved = { ...profile.saved, ...answers };
    return ask({ type: "remember", answers });
  }

  // For fixing problems: the questions and what happened to each, without any of the person's answers.
  function diagnostics() {
    const p = profile?.person || {}, esc = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    const mine = ["firstName", "middleName", "lastName", "preferredName", "email", "schoolEmail", "phone", "address1", "city", "zip", "county", "linkedin", "github", "website"].map((k) => p[k]);
    // Some sites put the current answer in a control's name ("State Texas Required") or greet the person.
    const hide = (text, ...more) => [...mine, ...more].filter((v) => typeof v === "string" && v.length > 1).sort((a, b) => b.length - a.length)
      .reduce((t, v) => t.replace(new RegExp(`(?<![\\p{L}\\d])${esc(v)}(?![\\p{L}\\d])`, "giu"), "[hidden]"), text || "");
    const fields = JAF.fields.collect(JAF.fields.scope(site.known)).map((f) => { const i = items.get(keyFor(f.el)); const now = f.kind === "check" ? "" : f.get(); return { label: hide(f.label, now).slice(0, 160), kind: f.kind, required: f.required, id: hide(f.el.closest("[data-automation-id^=formField]")?.dataset.automationId || f.el.id || f.el.name || "").slice(0, 60), state: i?.state || "none", why: i?.why, options: i?.state === "ask" ? i.options?.slice(0, 15).map((o) => hide(o)) : undefined }; });
    return JSON.stringify({ version: chrome.runtime.getManifest().version, site: site.name, host: location.hostname, step: clean(document.querySelector("[data-automation-id=progressBarActiveStep]")?.textContent), fields }, null, 1);
  }

  // Notice the form, including on pages that build it after loading or change steps without reloading.
  // One change arms one look: watching stops until then, so a page that never stops changing costs next to nothing.
  let timer = 0, cost = 0, deaf = 0, job = "";
  function schedule(ms = 600) { observer.disconnect(); clearTimeout(timer); timer = setTimeout(wake, ms); }
  const observer = new MutationObserver(() => schedule(site ? Math.max(600, cost * 10) : Math.max(1500, cost * 50)));
  const observe = () => { if (!gone) observer.observe(document.documentElement, { childList: true, subtree: true }); };
  async function wake() {
    if (gone || running) return; // the run looks again when it ends
    if (!chrome.runtime?.id) return retire();
    if (document.hidden && !started) { document.addEventListener("visibilitychange", () => schedule(50), { once: true }); return; }
    observe();
    await look();
  }

  // Changes inside web components, and steps shown by a style, tell the observer nothing. So also check now and then for
  // boxes that were not showing before: once filling has begun, or where an application is expected.
  let showing = new Set();
  async function beat() {
    if (gone) return;
    const began = performance.now();
    if (!document.hidden && !running && (started || JAF.sites.known || continuing())) {
      const now = new Set(all("input, select, textarea, [role=radio], [role=combobox], [aria-haspopup=listbox]").filter((el) => el.type !== "hidden" && visible(el)));
      if ([...now].some((el) => !showing.has(el))) schedule(200);
      showing = now;
    }
    setTimeout(beat, Math.max(1200, (performance.now() - began) * 30));
  }

  // The same page can go from one job to another without reloading. Nothing carries over between them.
  const jobPath = () => location.pathname.replace(/\/(apply|application|autofillWithResume|applyManually)?\/?$/, "");
  function left() {
    if (site && phase) { if (isTop) JAF.panel.hide(); else { news++; ask({ type: "status", frame, phase: "left" }); } }
    site = null;
  }
  function arrive() {
    if (job && job !== jobPath() && !continuing()) { D.forget(); items.clear(); seen = new WeakMap(); rowsDone = new Set(); attached = started = false; phase = step = ""; watching = null; }
    else if (started && phase) report();
    job = jobPath();
  }

  async function look() {
    const began = performance.now();
    const found = JAF.sites.detect(continuing());
    cost = performance.now() - began;
    if (!found) { left(); return; }
    const fresh = !site;
    site = found;
    if (fresh) arrive();
    if (!started) {
      const s = await ask({ type: "settings" });
      if (!s && deaf++ < 3) schedule(1500); // the extension may still be waking up
      if (!s) return;
      once = s.once; approved = s.auto;
      if (s.paused || s.off || started || !site) return;
      // Ads and trackers sit in small frames; an application never does.
      if (!isTop && !site.known && !s.auto && (innerWidth < 240 || innerHeight < 150)) return;
      if (!s.ready) { phase = "setup"; report(); return; }
      if (!site.known && !s.auto) { if (phase !== "offer") { phase = "offer"; report(); } return; }
      const resumed = continuing() || site.known && memo.recent("working", 20000);
      const boxes = resumed ? [] : all("input, select, textarea").filter((el) => el.type !== "hidden" && reachable(el)), first = boxes.find((el) => !D.concealed(el)) || boxes[0];
      if (site.name !== "Workday" && first && !await inView(first)) { if (phase !== "waiting") { phase = "waiting"; report(); } watch(first); return; }
      started = true;
      run();
      return;
    }
    const fields = JAF.fields.collect(JAF.fields.scope(site.known));
    cost = performance.now() - began;
    if (fresh || stepName() !== step || turned() || fields.some((f) => !seen.has(f.el))) return void ((await ask({ type: "settings" }))?.paused || run());
    const before = [...items.values()].filter((i) => i.site).length;
    complaints();
    if ([...items.values()].filter((i) => i.site).length !== before) { message = summary(); report(); }
  }
  const inView = (el) => new Promise((r) => { const o = new IntersectionObserver((e) => { o.disconnect(); r(e[0].isIntersecting); }); o.observe(visible(el) ? el : el.parentElement); });
  let watching = null;
  function watch(el) {
    if (watching === el) return;
    watching = el;
    const o = new IntersectionObserver((e) => { if (e.some((x) => x.isIntersecting)) { o.disconnect(); if (!started) { started = true; run(); } } });
    o.observe(visible(el) ? el : el.parentElement);
  }

  // Pressing Save and Continue can leave the same page up with complaints on it.
  document.addEventListener("click", (e) => { if (e.isTrusted && started && e.composedPath()[0].closest?.("[data-automation-id=pageFooterNextButton], [data-automation-id=bottom-navigation-next-button]")) { complained.clear(); schedule(1200); } }, true);
  // Alt+N, wherever on the page the cursor is.
  document.addEventListener("keydown", (e) => {
    if (!e.isTrusted || !e.altKey || e.ctrlKey || e.metaKey || e.shiftKey || e.code !== "KeyN" || !(isTop ? JAF.panel.canNext() : started)) return;
    e.preventDefault(); e.stopImmediatePropagation();
    if (isTop) JAF.panel.next(); else ask({ type: "next" });
  }, true);
  let check = 0;
  for (const t of ["input", "change", "click"]) document.addEventListener(t, (e) => { if (e.isTrusted && items.size) { clearTimeout(check); check = setTimeout(recheck, 500); if (t === "click" && started) schedule(900); } }, true); // a click can open a folded section
  // The next click may be Next, after which this page's boxes are gone, so note edits before the site hears of it.
  for (const t of ["input", "change", "click"]) document.addEventListener(t, (e) => {
    if (!e.isTrusted || state.busy) return;
    if (t === "click") keepEdits();
    if (t !== "click" || e.composedPath().some((n) => n.matches?.("[role=radio], [role=option], label, button[aria-pressed]"))) edited = true;
  }, true);
  addEventListener("pagehide", keepEdits);
  if (!isTop) addEventListener("resize", () => { if (!started) schedule(); });
  if (!isTop) addEventListener("pagehide", left); // a form in a frame can be taken away with the frame
  wake();
  setTimeout(beat, 1200);
  // A form can also appear with no change to the page's own elements, such as inside a component or by a style.
  for (const ms of [1500, 4000]) setTimeout(() => site || running || schedule(0), ms);
})();
