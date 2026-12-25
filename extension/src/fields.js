// Finds every question on the page and gives each one the same shape:
//   { kind, el, box, label, required, get(), set(answer) }
// set() returns { ok, shown, exact, why }. It never guesses: no matching choice means ok is false.
(function () {
  const D = JAF.dom, shown = (el) => D.visible(el) && !D.concealed(el), { pick, monthYear, MONTHS } = JAF.answers;
  const { all, visible, reachable, words, labelOf, requiredOf, press, key, setText, setChecked, openOptions, optionText, until, sleep, clean, norm } = D;

  const TEXT = /^(text|email|tel|url|number|month|date|)$/;
  const JUNK = /honey|hpcsaf|beecatcher|captcha|^q$|keyword/i;
  const CHROME = "header, nav, footer, [role=search], [role=navigation], #onetrust-consent-sdk, [id*=cookie i], .iti__dropdown-content, .iti__country-list, #jaf-panel";
  const inChrome = (el) => Boolean(el.closest(CHROME)) && !el.closest("form [class*=application], [data-automation-id=applyFlowPage]");

  const asText = (a) => typeof a.yes === "boolean" && !a.text ? (a.yes ? "Yes" : "No") : a.text;
  const fail = (why) => ({ ok: false, why });
  const boxOf = (el) => el.closest(".select__control, [class*='-control'], [data-automation-id=multiSelectContainer], .ant-select-selector, [aria-haspopup=listbox]:not(input)") || el;

  // The form that holds the application, so a site search or newsletter box is left alone.
  function scope(known) {
    if (known) return document;
    const forms = all("form").map((f) => [f, all("input, select, textarea", f).filter((e) => e.type !== "hidden").length]).sort((a, b) => b[1] - a[1]);
    const withResume = forms.find(([f]) => all("input[type=file]", f).some(JAF.sites.isResumeInput) && forms[0] && all("input", f).length > 3);
    const total = all("input, select, textarea").filter((e) => e.type !== "hidden").length;
    if (withResume) return withResume[0];
    return forms[0] && forms[0][1] >= total * 0.6 ? forms[0][0] : document;
  }

  // A calendar box takes a whole date, so a month and year typed into it would not be kept.
  const wantsDay = (el) => el.type === "date" || Boolean(el.closest("[class*=datepicker]")) || /(pick|select|choose) (a )?date/i.test(el.placeholder);

  function dateText(iso, hint) {
    const d = monthYear(iso);
    if (!d) return "";
    const mm = String(d.month).padStart(2, "0"), dd = iso.slice(8, 10);
    if (dd && /d/i.test(hint)) return /yyyy[-/.]mm/i.test(hint) ? iso : /dd[-/.]mm/i.test(hint) ? `${dd}/${mm}/${d.year}` : `${mm}/${dd}/${d.year}`;
    if (/yyyy[-/.]mm(?![-/.]?d)/i.test(hint)) return `${d.year}-${mm}`;
    if (/d{1,2}[-/.]|[-/.]d{1,2}/i.test(hint)) return null; // wants a day the profile does not have
    if (/^yyyy$|^year$/i.test(hint.trim())) return d.year;
    if (/month,? yyyy|month year/i.test(hint)) return `${MONTHS[d.month - 1]} ${d.year}`;
    return `${mm}/${d.year}`;
  }

  // Some date boxes ignore typing and only take a click in a small month calendar (react-datepicker).
  async function pickMonth(el, iso) {
    const { year, month } = monthYear(iso);
    D.focus(el);
    D.tap(el);
    const near = () => el.closest(".react-datepicker-wrapper")?.parentElement?.querySelector(".react-datepicker") || document.querySelector(".react-datepicker");
    if (!month || !await until(() => near()?.querySelector(".react-datepicker__monthPicker"), 600)) return false;
    for (let i = 0; i < 30; i++) {
      const shown = Number(/\d{4}/.exec(near()?.querySelector(".react-datepicker-year-header, .react-datepicker__header")?.textContent)?.[0]);
      if (!shown) return false;
      if (shown === Number(year)) break;
      const arrow = near().querySelector(`.react-datepicker__navigation--${shown > year ? "previous" : "next"}`);
      if (arrow) { D.acted(arrow); arrow.click(); } // named "Next Month", which press() would refuse
      await sleep(40);
    }
    const cell = near()?.querySelector(`.react-datepicker__month-${month - 1}`);
    if (cell) D.tap(cell);
    await sleep(80);
    const now = clean(el.value);
    el.blur();
    return now.includes(year) && (now.includes(String(month)) || now.toLowerCase().includes(MONTHS[month - 1].slice(0, 3).toLowerCase()));
  }

  function textField(el) {
    const label = labelOf(el);
    return {
      kind: el.localName === "textarea" ? "textarea" : el.type === "date" ? "date" : "text", inputType: el.type, el, box: el, label, required: requiredOf(el, label),
      get: () => clean(el.value),
      set: async (a) => {
        let v = asText(a);
        if (a.iso) {
          if (el.type === "month") v = a.iso.slice(0, 7);
          else if (el.type === "date" && a.iso.length === 10) v = a.iso;
          else if (a.iso.length === 10) v = wantsDay(el) || /d{1,2}[-/.]|[-/.]d{1,2}/i.test(el.placeholder) ? dateText(a.iso, /d/i.test(el.placeholder) && /y{4}/i.test(el.placeholder) ? el.placeholder : "mm/dd/yyyy") : v;
          else if (wantsDay(el)) v = null;
          else if ((a.key === "gradDate" || a.key === "date") && /\byear$/i.test(clean(label).replace(/\W+$/, "")) && !/month/i.test(label)) v = monthYear(a.iso)?.year || "";
          else if (a.key === "gradDate" || a.key === "date") v = dateText(a.iso, `${el.placeholder} ${/\(?(mm\/yyyy|mm\/dd\/yyyy)\)?/i.exec(label)?.[1] || ""}`);
          if (v === null) return fail("The form wants an exact day");
        }
        if (el.type === "number" && !/^\d+(\.\d+)?$/.test(v)) return fail("The form wants a number");
        if (a.key === "phone" && /^\+1$/.test(clean(el.value))) v = `+1${v}`;
        if (!v) return fail("Not in your profile yet");
        if (wantsDay(el) && !/^\d{1,2}\/\d{1,2}\/\d{4}$|^\d{4}-\d\d-\d\d$/.test(v)) return fail("The form wants an exact day");
        if (el.maxLength > 0 && v.length > el.maxLength) {
          if (a.key !== "desc") return fail("Too long for this box");
          v = v.split("\n").reduce((out, line) => (out + "\n" + line).trim().length <= el.maxLength ? (out + "\n" + line).trim() : out, "") || v.slice(0, el.maxLength);
        }
        if (await setText(el, v)) {
          // flatpickr reads typed text only on Enter, and drops what it cannot read.
          if (el.matches(".flatpickr-input")) { key(el, "Enter"); await sleep(40); if (!el.value) return fail("The site did not accept the date"); }
          return { ok: true, shown: v };
        }
        if (a.iso && await pickMonth(el, a.iso)) return { ok: true, shown: clean(el.value) };
        return fail("The site did not accept the value");
      },
      clear: () => setText(el, ""),
    };
  }

  // Boxes that suggest places or schools as you type: typed text alone does not count as an answer there.
  const isTypeahead = (el) => el.getAttribute("role") === "combobox" || /list|both/.test(el.getAttribute("aria-autocomplete") || "") || el.id === "location-input";

  function comboField(el) {
    const label = labelOf(el), box = boxOf(el);
    // Some boxes keep the real choice in a hidden field next to the typed text.
    const hidden = [...(el.parentElement?.querySelectorAll("input[type=hidden]") || [])].find((h) => /^selected/i.test(h.name || h.id) || el.type === "search" && h.id && !h.value === !el.value && el.id.startsWith(h.id.replace(/-hidden$/, "")));
    const get = () => {
      if (hidden && !hidden.value) return "";
      // SuccessFactors can keep the choice in the tooltip and leave the box itself empty.
      if (el.classList.contains("rcmpaginatedselectinput")) { const t = clean(el.value) || clean(el.title); return /^(no selection|select|choose)\b/i.test(t) || t === clean(el.placeholder) || norm(t) === norm(label) ? "" : t; }
      const chosen = box.querySelector("[class*='single-value'], [class*='singleValue'], .ant-select-selection-item");
      const many = [...box.querySelectorAll("[class*='multi-value__label'], [class*='multiValue']")].map(words);
      if (chosen && /^(select|choose)\b/i.test(words(chosen))) return clean(el.value);
      if (chosen || many.length) return chosen ? words(chosen) : many.join(", ");
      if (box === el || el.value) return clean(el.value);
      return box.matches("[aria-haspopup=listbox]") && !/^(select|choose|search|please)\b/i.test(clean(box.textContent)) ? clean(box.textContent) : "";
    };
    return {
      kind: "combo", el, box, label, required: requiredOf(el, label), get,
      set: async (a) => {
        const shut = async () => { if (el.value && box !== el) D.rawSet(el, ""); key(el, "Escape"); el.dispatchEvent(new FocusEvent("focusout", { bubbles: true })); el.blur(); await sleep(60); };
        const take = async (options) => {
          const texts = options.map(optionText), i = pick(a, texts);
          if (i < 0) return null;
          press(options[i]);
          await until(() => get(), 1200);
          return { ok: Boolean(get()), shown: texts[i], options: texts };
        };
        const nothing = () => all("[class*='no-options'], [class*='noOptions'], [class*='no-results']").some(visible);
        // Job titles and employers are only suggested: take an exact match, or leave the words as typed.
        if (a.exact && box === el && !hidden) {
          D.focus(el);
          D.rawSet(el, a.text);
          key(el, a.text.at(-1), "keyup");
          await until(() => openOptions(el).length, 600);
          const hit = await take(openOptions(el));
          if (hit?.ok) return hit;
          if (await setText(el, a.text)) { await sleep(150); if (get() === clean(a.text)) return { ok: true, shown: a.text }; }
        }
        D.focus(el);
        let options = await D.unfold(el, box) || [];
        let seen = options.map(optionText);
        let done = options.length && await take(options);
        for (const term of [...new Set([asText(a), ...(a.search || []), ...(a.aliases || [])].filter(Boolean))].slice(0, 5)) {
          if (done) break;
          if (typeof a.yes === "boolean" && !a.text) break;
          const before = openOptions(el).map(optionText).join("|");
          const typed = Date.now(); // a list from a server says "no options" until it has asked
          key(el, term.at(-1));
          D.rawSet(el, term);
          key(el, term.at(-1), "keyup"); // some boxes search on key presses, not on input
          const changed = () => { const o = openOptions(el); return o.length ? o.map(optionText).join("|") !== before : Date.now() - typed > 900 && nothing(); };
          await until(changed, 2500);
          if (D.loading(el)) await until(() => !D.loading(el), 5000);
          await sleep(250); // let a late server answer replace the first list
          options = openOptions(el);
          done = options.length ? await take(options) : null;
        }
        if (done?.ok) { el.dispatchEvent(new FocusEvent("focusout", { bubbles: true })); el.blur(); return done; }
        await shut();
        if (/^address/.test(a.key) && box === el && await setText(el, a.text)) return { ok: true, shown: a.text }; // address suggestions are only a help
        // A school need not be in the list either, if the box keeps what is typed.
        if (/^(school)$/.test(a.key) && box === el && !hidden && await setText(el, a.text)) { await sleep(200); if (get() === clean(a.text)) return { ok: true, shown: a.text }; }
        if (box === el && el.value) D.rawSet(el, "");
        return { ...fail("None of the choices clearly matches"), options: seen };
      },
    };
  }

  // Workday and similar: a button that opens a list.
  function listField(el) {
    const label = labelOf(el.closest(".select2-container")?.previousElementSibling?.labels?.length ? el.closest(".select2-container").previousElementSibling : el);
    const get = () => { const face = (el.querySelector("[data-placeholder], .select2-selection__rendered") || el).cloneNode(true); face.querySelectorAll(".select2-selection__clear").forEach((x) => x.remove()); const t = clean(face.textContent); return /^[-–—\s]*(select( (one|an option|a \w+))?|choose( one)?|please select|(please )?make a selection|not specified)?[-–—.…\s]*$/i.test(t) ? "" : t; };
    return {
      kind: "list", el, box: el, label: label.replace(/\s*[-–—]*\s*select( one| an option)?[-–—]*\s*(required)?$/i, "") || label, required: requiredOf(el, label) || /required/i.test(el.getAttribute("aria-label") || ""), get,
      set: async (a) => {
        let options = await D.unfold(el);
        if (!options) return fail("The list did not open");
        let texts = options.map(optionText), i = pick(a, texts);
        const offered = texts; // what a search narrows the list to would give away what was searched for
        // Long lists come with their own search box.
        const search = i < 0 && a.text && all("input", el.parentElement).concat(all("input", options[0].closest(".select2-dropdown") || options[0].closest("[role=listbox], ul, [id]")?.parentElement || el)).find((x) => x.type !== "hidden" && visible(x) && x !== el);
        for (const term of search ? [a.text, ...(a.search || []), ...(a.aliases || [])].slice(0, 5) : []) {
          key(search, "a"); D.rawSet(search, term); key(search, "a", "keyup");
          await sleep(450);
          const look = () => { options = openOptions(el); texts = options.map(optionText); return (i = pick(a, texts)) >= 0; };
          await until(look, el.closest(".select2-container") ? 2200 : 0); // select2 usually asks a server
          if (i >= 0) break;
        }
        if (i < 0) { key(el, "Escape"); if (el.getAttribute("aria-expanded") === "true") press(el); await sleep(80); return { ...fail("None of the choices clearly matches"), options: offered }; }
        press(options[i]);
        await until(() => get() && norm(get()).startsWith(norm(texts[i]).slice(0, 20)), 1500);
        return { ok: Boolean(get()), shown: texts[i], options: texts };
      },
    };
  }

  // A pill's own words, without its remove icon.
  const pillText = (p) => { const copy = p.cloneNode(true); copy.querySelectorAll("[data-automation-id=DELETE_charm], .select2-selection__choice__remove").forEach((x) => x.remove()); return clean(copy.textContent); };

  // Workday's search box with pills: school, field of study, skills, how did you hear.
  function promptField(box) {
    const el = box.querySelector("input:not([type=hidden])") || box;
    const wrap = box.closest("[data-automation-id^=formField]") || box;
    const label = labelOf(el) || words(wrap.querySelector("label"));
    const pills = () => D.all("[data-automation-id=selectedItem]", wrap);
    const get = () => pills().map(pillText).join(", ");
    async function choose(a, term) {
      const count = pills().length;
      D.focus(el);
      press(el);
      D.rawSet(el, term);
      key(el, "Enter"); key(el, "Enter", "keyup");
      const tried = new Set(), asked = Date.now();
      // "No Items" is the final word once the search has had time to run.
      const none = () => Date.now() - asked > 700 && all("[data-automation-id=activeListContainer], [data-automation-activepopup=true]").some((p) => visible(p) && /^no (items|results|matches)\b/i.test(clean(p.textContent)));
      const ready = () => { if (pills().length > count || none()) return []; const o = openOptions(el).filter((x) => !/^(no items|search results|loading)/i.test(optionText(x))); return o.length ? o : null; };
      const options = await until(ready, 3500);
      if (pills().length > count) return { ok: true, shown: pillText(pills().at(-1)) };
      await sleep(200);
      for (let level = 0; level < 3; level++) {
        const now = openOptions(el), texts = now.map(optionText), i = now.length ? pick(a, texts) : -1;
        if (i < 0 || tried.has(texts[i] + level)) break;
        tried.add(texts[i] + level);
        press(now[i].querySelector("input[type=checkbox], input[type=radio]") || now[i]);
        if (await until(() => pills().length > count, 1500)) return { ok: true, shown: texts[i], options: texts };
      }
      return { ok: false, options: (options || []).map(optionText) };
    }
    const shut = async () => { if (el.value) D.rawSet(el, ""); key(el, "Escape"); document.body.click(); el.blur(); await sleep(80); };
    // Some lists cannot be searched, only opened group by group ("Job Board", then "LinkedIn").
    async function browse(a) {
      const count = pills().length, isGroup = (o) => !o.querySelector("input[type=checkbox], input[type=radio]") && !o.matches("[data-automation-id=promptLeafNode]");
      const open = async () => { await shut(); el.focus({ preventScroll: true }); press(el); D.rawSet(el, ""); key(el, "Enter"); key(el, "Enter", "keyup"); return await until(() => { const o = openOptions(el); return o.length ? o : null; }, 2000) || []; };
      const top = await open(), groups = top.filter(isGroup).map(optionText).slice(0, 15);
      if (groups.length < top.length) return { ok: false }; // a plain list, already searched
      for (const g of groups) {
        const options = g === groups[0] ? top : await open(), at = options.find((o) => optionText(o) === g);
        if (!at) continue;
        press(at);
        const inner = await until(() => { if (pills().length > count) return []; const o = openOptions(el); return o.length && optionText(o[0]) !== groups[0] ? o : null; }, 1500);
        if (pills().length > count) { await remove(pills().at(-1)); return { ok: false }; } // it was a choice, not a group
        const texts = (inner || []).map(optionText), i = texts.length ? pick(a, texts) : -1;
        if (i < 0) continue;
        press(inner[i].querySelector("input[type=checkbox], input[type=radio]") || inner[i]);
        if (await until(() => pills().length > count, 1500)) return { ok: true, shown: texts[i], options: texts };
      }
      return { ok: false };
    }
    const remove = async (p) => { D.tap(p.querySelector("[data-automation-id=DELETE_charm]") || p); await sleep(80); };
    return {
      kind: "prompt", el, box, label, required: requiredOf(el, label), get, pills,
      set: async (a) => {
        for (const p of pills()) { const x = p.querySelector("[data-automation-id=DELETE_charm]") || p; D.tap(x); await sleep(80); }
        for (const term of [...new Set([asText(a), ...(a.search || []), ...(a.aliases || [])].filter(Boolean))].slice(0, 5)) {
          const r = await choose(a, term);
          await shut();
          if (r.ok) return r;
        }
        if (a.key === "heardAbout") { const r = await browse(a); await shut(); if (r.ok) return r; }
        return fail("None of the choices clearly matches");
      },
      add: async (text) => { const r = await choose({ key: "skill", text, aliases: [`${text} (Programming Language)`] }, text); await shut(); return r.ok; },
      remove,
    };
  }

  // TinyMCE: the words live in a small page of their own, and a hidden box takes a copy when the form is sent.
  const watched = new WeakSet();
  function richField(frame, el) {
    const label = labelOf(el) || clean(frame.getAttribute("aria-label")?.replace(/^rich text area\.?( press \S+ for help\.?)?/i, ""));
    const page = () => { try { return frame.contentDocument?.body; } catch { return null; } };
    if (page() && !watched.has(page())) { watched.add(page()); page().addEventListener("input", (e) => { if (e.isTrusted && !D.state.busy) D.touch(el); }); }
    const get = () => clean(page()?.innerText);
    const write = async (v) => {
      const body = page();
      if (!body?.isContentEditable) return false;
      body.replaceChildren(...v.split("\n").map((line) => { const p = body.ownerDocument.createElement("p"); if (line) p.textContent = line; else p.append(body.ownerDocument.createElement("br")); return p; }));
      body.dispatchEvent(new InputEvent("input", { bubbles: true, inputType: "insertText" }));
      body.dispatchEvent(new Event("change", { bubbles: true }));
      await sleep(40);
      return get() === clean(v);
    };
    return { kind: "textarea", el, box: frame.closest(".tox-tinymce") || frame, label, required: requiredOf(el, label) || D.starred(label), get,
      set: async (a) => { const v = asText(a); return !v ? fail("Not in your profile yet") : await write(v) ? { ok: true, shown: v } : fail("The site did not accept the value"); }, clear: () => write("") };
  }

  // select2 with several choices, each drawn as a tag: skills, languages.
  function tagsField(select, wrap) {
    const el = wrap.querySelector("input.select2-search__field") || wrap, label = labelOf(select);
    const pills = () => [...wrap.querySelectorAll(".select2-selection__choice")];
    const get = () => pills().map(pillText).join(", ");
    async function choose(a, term) {
      const count = pills().length;
      const input = () => wrap.querySelector("input.select2-search__field") || document.querySelector(".select2-container--open input.select2-search__field");
      if (el.getAttribute("aria-expanded") !== "true") press(wrap.querySelector(".select2-selection"));
      const box = await until(input, 800);
      if (box) { box.focus({ preventScroll: true }); key(box, term.at(-1)); D.rawSet(box, term); key(box, term.at(-1), "keyup"); } // a key press first: select2 ignores typing after a cancelled key
      let texts = [], i = -1;
      await until(() => { texts = openOptions(el).map(optionText); i = pick(a, texts); return i >= 0; }, 2500);
      if (i >= 0) { const o = openOptions(el)[i]; if (o.getAttribute("aria-selected") !== "true") press(o); }
      return { ok: i >= 0 && Boolean(await until(() => pills().length > count, 1000)), shown: texts[i], options: texts };
    }
    const shut = async () => { const box = wrap.querySelector("input.select2-search__field"); if (box) { if (box.value) D.rawSet(box, ""); key(box, "Escape"); box.blur(); } await sleep(60); };
    return {
      kind: "prompt", el, source: select, box: wrap, label, required: requiredOf(select, label), get, pills,
      set: async (a) => { for (const t of [asText(a), ...(a.search || []), ...(a.aliases || [])].filter(Boolean).slice(0, 5)) { const r = await choose(a, t); await shut(); if (r.ok) return r; } return fail("None of the choices clearly matches"); },
      add: async (text) => { const r = await choose({ key: "skill", text }, text); await shut(); return r.ok; },
      remove: async (p) => { press(p.querySelector(".select2-selection__choice__remove") || p); await sleep(80); await shut(); },
    };
  }

  // Oracle draws choices as pills: buttons that act as radios, with no real radio behind them.
  function pillsField(box, pills) {
    const label = labelOf(box, true) || clean(box.getAttribute("aria-label"));
    const inner = (b) => D.shadow(b)?.querySelector("input[type=radio]");
    const on = (b) => b.getAttribute("aria-checked") === "true" || b.getAttribute("aria-pressed") === "true" || b.matches("[role=radio][checked]:not([checked=false])") || Boolean(inner(b)?.checked);
    const text = (b) => clean(b.innerText || b.textContent) || clean(b.getAttribute("aria-label")) || clean(b.getAttribute("label")) || words(D.shadow(b)?.querySelector("label"));
    return {
      kind: "radio", el: pills[0], els: pills, box, label, required: requiredOf(box, label), get: () => pills.filter(on).map(text).join(", "),
      set: async (a) => {
        const texts = pills.map(text), i = pick(a, texts);
        if (i < 0) return { ...fail("None of the choices clearly matches"), options: texts };
        if (!on(pills[i])) press(pills[i]); // pressing a chosen pill clears it
        // A component can listen on something inside itself instead of on itself.
        const within = inner(pills[i]) || D.shadow(pills[i])?.querySelector("label, div, span");
        if (within && !await until(() => on(pills[i]), 500)) press(within);
        const ok = Boolean(await until(() => on(pills[i]), 800));
        return { ok, why: ok ? "" : "I could not tell whether the site took this choice", shown: texts[i], options: texts };
      },
    };
  }

  function selectField(el) {
    const label = labelOf(el);
    return {
      kind: "select", el, box: visible(el) ? el : el.parentElement, label, required: requiredOf(el, label),
      get: () => el.selectedIndex > 0 || (el.value && el.selectedOptions[0] && !/^(select|choose|please|-|not specified$|(please )?make a selection)/i.test(clean(el.selectedOptions[0].text))) ? clean(el.selectedOptions[0]?.text) : "",
      set: async (a) => {
        if (el.options.length < 2) await until(() => el.options.length > 1, 2500); // states arrive once a country is chosen
        const texts = [...el.options].map((o) => clean(o.text)), i = pick(a, texts);
        if (i < 0) return { ...fail("None of the choices clearly matches"), options: texts };
        D.acted(el);
        el.selectedIndex = i;
        el.dispatchEvent(new Event("input", { bubbles: true }));
        el.dispatchEvent(new Event("change", { bubbles: true }));
        await sleep(30);
        return { ok: el.selectedIndex === i, shown: texts[i], options: texts };
      },
    };
  }

  // Lever wraps a whole question in a label, which then also counts as the first choice's own.
  const choiceText = (el) => clean(D.labelsFor(el).filter((l, _, all) => !all.some((x) => x !== l && l.contains(x))).map(words).join(" ")) || clean(el.getAttribute("aria-label")) || words(el.parentElement) || el.value;
  function groupField(els, multi) {
    const el = els[0];
    let box = el.closest("fieldset, [role=radiogroup], [role=group]");
    if (!box || !els.every((e) => box.contains(e)) || all("input", box).some((e) => e.type === el.type && !els.includes(e))) { box = el.parentElement; while (box && !els.every((e) => box.contains(e))) box = box.parentElement; }
    const label = labelOf(box === el.parentElement ? el : box, true) || labelOf(el, true);
    return {
      kind: multi ? "checks" : "radio", el, els, box: box || el, label, required: els.some((e) => requiredOf(e, label)),
      get: () => els.filter((e) => e.checked).map(choiceText).filter((t) => !/^no selection$/i.test(t)).join(", "),
      set: async (a) => {
        const texts = els.map(choiceText), i = pick(a, texts);
        if (i < 0) return { ...fail("None of the choices clearly matches"), options: texts };
        return { ok: await setChecked(els[i], true), shown: texts[i], options: texts };
      },
    };
  }

  // Ashby draws yes/no questions as two buttons.
  function buttonsField(yes, no) {
    const box = yes.parentElement, label = labelOf(box, true);
    const on = (b) => /_active|selected|checked/i.test(b.className) || b.getAttribute("aria-pressed") === "true" || b.getAttribute("aria-checked") === "true";
    return {
      kind: "buttons", el: yes, box, label, required: requiredOf(box, label), get: () => on(yes) ? "Yes" : on(no) ? "No" : "",
      set: async (a) => {
        const i = pick(a, ["Yes", "No"]);
        if (i < 0) return fail("None of the choices clearly matches");
        press([yes, no][i]);
        await sleep(80);
        return { ok: on([yes, no][i]), shown: ["Yes", "No"][i] };
      },
    };
  }

  // Workday splits a date into month and year boxes.
  function datePartsField(wrap) {
    const part = (n) => wrap.querySelector(`[data-automation-id=dateSection${n}-input], input[id$='dateSection${n}-input'], input[aria-label='${n}']`);
    const el = part("Month") || part("Year");
    // Its own heading, before anything a surrounding section says.
    const own = [...wrap.querySelectorAll("legend, label")].map(words).find((t) => t && !/^(month|year|day)$/i.test(t));
    const label = own || labelOf(wrap.querySelector("[data-automation-id=dateInputWrapper]") || el, true);
    const two = (n) => part(n) && (part(n).value ? part(n).value.padStart(2, "0") : "");
    const get = () => { const parts = [two("Month"), two("Day"), part("Year")?.value].filter((x) => x !== null && x !== undefined); return parts.every(Boolean) ? parts.join("/") : ""; };
    async function type(name, value) {
      const box = part(name);
      if (!box || Number(box.value) === Number(value)) return;
      D.focus(box);
      D.rawSet(box, String(value));
      box.dispatchEvent(new Event("change", { bubbles: true }));
      await sleep(40);
      if (Number(part(name).value) !== Number(value)) { // some versions listen for each digit instead
        const b = part(name);
        D.focus(b); b.select?.();
        for (const c of String(value)) { key(b, c); if (!b.value.endsWith(c)) document.execCommand("insertText", false, c); key(b, c, "keyup"); }
        await sleep(40);
      }
      part(name).dispatchEvent(new FocusEvent("focusout", { bubbles: true }));
      part(name).blur();
      await sleep(60);
    }
    return {
      kind: "dateparts", el, els: ["Month", "Day", "Year"].map(part).filter(Boolean), box: wrap, label, required: requiredOf(el, label), get,
      set: async (a) => {
        const d = monthYear(a.iso);
        if (!d) return fail("Not in your profile yet");
        const day = /^\d{4}-\d\d-(\d\d)$/.exec(a.iso)?.[1];
        if (part("Day") && !day) return fail("The form wants an exact day");
        // Year first: setting the month first is wiped when the page redraws.
        await type("Year", d.year);
        if (part("Month")) await type("Month", d.month);
        if (part("Day")) await type("Day", Number(day));
        const want = part("Month") ? [String(d.month).padStart(2, "0"), part("Day") && day, d.year].filter(Boolean).join("/") : d.year;
        return get() === want ? { ok: true, shown: want } : fail("The site did not accept the date");
      },
      clear: async () => { await type("Year", ""); if (part("Month")) await type("Month", ""); },
    };
  }

  // One box to tick. A box that says only "Yes" is about the heading above it.
  function tick(el) {
    const own = choiceText(el), above = /^(yes|no|i (agree|accept|acknowledge|understand|confirm|consent)|agree|accept|acknowledge(\/accept)?|confirm(ed)?|true)[.!]?$/i.test(own) ? clean(labelOf(el, true)) : "";
    const label = above && above !== own ? `${above} (${own})` : own;
    return { kind: "check", el, box: el.labels?.[0] || el.parentElement, label, required: requiredOf(el, label), get: () => el.checked ? "Yes" : "", set: async (a) => typeof a.yes === "boolean" ? { ok: await setChecked(el, a.yes), shown: a.yes ? "Checked" : "Not checked" } : fail("Not in your profile yet") };
  }

  function collect(from) {
    const out = [], used = new Set();
    const add = (f, ...els) => { els.forEach((e) => used.add(e)); if (!inChrome(f.el) && !/leave (this|it) (field |box )?(blank|empty)/i.test(f.label)) out.push(f); };
    for (const w of all("[data-automation-id=dateInputWrapper]", from)) {
      const wrap = w.closest("[data-automation-id^=formField]") || w;
      if (shown(w)) add(datePartsField(wrap), ...wrap.querySelectorAll("input"));
    }
    for (const m of all("[data-automation-id=multiSelectContainer], [data-automation-id=multiselectInputContainer]", from)) {
      if (m.parentElement?.closest("[data-automation-id=multiSelectContainer]") || !shown(m)) continue;
      add(promptField(m), ...m.querySelectorAll("input, button"));
    }
    for (const box of all("[role=radiogroup], .cx-select-pills-container", from)) {
      const pills = all("button[role=radio], button[aria-pressed]", box).filter(visible);
      if (pills.length > 1 && !box.querySelector("input:not([type=hidden])")) add(pillsField(box, pills), ...pills);
    }
    // Radios drawn as components or plain elements. Those built around a real radio are read through that.
    const drawn = new Map();
    for (const el of all("[role=radio]:not(input):not(button)", from)) {
      if (used.has(el) || !shown(el) || el.getAttribute("aria-disabled") === "true" || el.querySelector("input[type=radio]")) continue;
      let box = D.up(el);
      while (box && !box.matches("[role=radiogroup], fieldset") && !/radio-?group$/.test(box.localName)) box = D.up(box);
      box ||= el.parentElement || D.up(el);
      drawn.set(box, [...(drawn.get(box) || []), el]);
    }
    for (const [box, els] of drawn) if (els.length > 1) add(pillsField(box, els), ...els, ...els.map((e) => D.shadow(e)?.querySelector("input[type=radio]")).filter(Boolean));
    for (const frame of all("iframe.tox-edit-area__iframe", from)) {
      const el = D.byId(frame, frame.id.replace(/_ifr$/, ""));
      if (el && visible(frame)) add(richField(frame, el), el);
    }
    // select2 hides the real dropdown. One that already holds its choices is set directly; one that asks a server is worked through its list.
    for (const select of all("select.select2-hidden-accessible", from)) {
      const wrap = select.nextElementSibling;
      if (!wrap?.matches(".select2-container") || !visible(wrap) || select.disabled) continue;
      const face = wrap.querySelector(".select2-selection"), inside = wrap.querySelectorAll("input, [role=combobox]");
      if (select.multiple) add(tagsField(select, wrap), select, ...inside);
      else if ([...select.options].filter((o) => clean(o.text)).length > 1) used.add(face);
      else if (face) add({ ...listField(face), source: select }, select, ...inside);
    }
    const controls = all("input, select, textarea, button, [role=button][aria-controls][aria-expanded], [role=combobox]:not(input):not(select), div[aria-haspopup=listbox], span[aria-haspopup=listbox]", from);
    const groups = new Map();
    for (const el of controls) {
      if (used.has(el) || el.disabled || JUNK.test(el.name) || JUNK.test(el.id)) continue;
      if (!/^(input|select|textarea|button)$/.test(el.localName)) {
        // A dropdown drawn from plain elements. One that holds a visible text box is handled through that box.
        const list = D.byId(el, el.getAttribute("aria-controls") || "");
        const isList = el.matches("[role=combobox], [aria-haspopup=listbox]") || (list && /dropdown|select/i.test(`${el.className} ${list.className} ${el.parentElement?.className}`));
        const hidden = el.closest("[class*=select2]") && el.closest("[class*=select2]").previousElementSibling?.localName === "select";
        if (isList && !hidden && shown(el) && !all("input", el).some((x) => x.type !== "hidden" && visible(x))) add(listField(el), el);
        continue;
      }
      if (el.localName === "button") {
        if (el.getAttribute("aria-haspopup") === "listbox" && shown(el) && !el.closest(".iti") && (!/utility|settings|language/i.test(el.dataset.automationId || "") || el.closest("[data-automation-id^=formField]"))) add(listField(el), el);
        else if (/^yes$/i.test(clean(el.textContent)) && shown(el)) {
          const no = el.nextElementSibling;
          if (no?.localName === "button" && /^no$/i.test(clean(no.textContent))) add(buttonsField(el, no), el, no, ...el.parentElement.querySelectorAll("input"));
        }
        continue;
      }
      if (/^(radio|checkbox)$/.test(el.type)) {
        if (!reachable(el) || D.concealed(D.face(el)) || el.closest("[role=option], [role=listbox]")) continue;
        const wrap = el.closest("fieldset, [role=radiogroup], [role=group], [class*=fieldEntry], [data-automation-id^=formField], .application-question") ;
        // The same box again, as in a second school's "Still a student?", is a question of its own.
        const twin = el.type === "checkbox" && wrap && (groups.get(wrap) || []).some((x) => choiceText(x) === choiceText(el));
        const id = twin ? el : el.type === "radio" && el.name ? `r:${el.name}` : wrap && el.type === "checkbox" ? wrap : el.name ? `c:${el.name}` : el;
        if (!groups.has(id)) { groups.set(id, []); out.push({ slot: id }); }
        groups.get(id).push(el);
        continue;
      }
      // Once a choice is made, react-select hides its text box but the question is still there.
      const chosen = isTypeahead(el) && boxOf(el) !== el && shown(boxOf(el));
      if ((!visible(el) && !chosen) || el.type === "password") { if (!(el.localName === "select" && reachable(el))) continue; }
      if (el.localName === "select" && D.concealed(D.face(el))) continue;
      if (el.localName !== "select" && (!chosen && D.trap(el) || (/^search\b/i.test(el.placeholder) && !el.labels?.length && !isTypeahead(el)))) continue;
      // A list the page hides and redraws as its own box is one question, not two.
      if (el.localName === "select" && !visible(el) && all("[role=combobox]", el.parentElement).some((c) => visible(c) && (c.previousElementSibling === el || el.id && c.id.startsWith(el.id)))) continue;
      if (el.localName === "select") add(selectField(el), el);
      else if (el.localName === "textarea") add(textField(el), el);
      else if ((TEXT.test(el.type) || el.type === "search" && isTypeahead(el) && el.closest("form, .ant-select")) && el.getAttribute("role") !== "searchbox") {
        if (isTypeahead(el)) add(comboField(el), el);
        else if (!el.closest(".select__control, [class*='select__']") && el.getAttribute("aria-hidden") !== "true" && !(el.tabIndex === -1 && el.closest("[class*=select]"))) add(textField(el), el);
      }
    }
    const list = out.map((f) => {
      if (!f.slot) return f;
      const els = groups.get(f.slot);
      if (inChrome(els[0])) return null;
      return els[0].type === "radio" ? groupField(els, false) : els.length > 1 ? groupField(els, true) : tick(els[0]);
    }).filter(Boolean);
    // Positions from our own walk: the browser cannot compare boxes inside two different web components.
    const order = new Map(all("input, select, textarea, button, div, span, [role]", from).map((el, i) => [el, i]));
    return list.sort((a, b) => (order.get(a.el) ?? 0) - (order.get(b.el) ?? 0));
  }

  JAF.fields = { collect, scope, asText, pillText };
})();
