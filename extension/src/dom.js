// Reading and setting form controls. Every click goes through press(), which refuses anything that could submit.
(function () {
  const { clean, norm, letters } = JAF.answers;
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

  async function until(test, ms = 2000, every = 60) {
    const end = Date.now() + ms;
    for (;;) {
      const v = test();
      if (v) return v;
      if (Date.now() > end) return null;
      await sleep(every);
    }
  }

  const shadow = (el) => { try { return chrome.dom?.openOrClosedShadowRoot?.(el) || el.shadowRoot; } catch { return el.shadowRoot; } };

  // Most pages have no web components, so remember that instead of walking every element on each search.
  let parts = { size: -1, at: 0, any: false };
  function hasParts() {
    const every = document.getElementsByTagName("*"), size = every.length;
    if (size !== parts.size || Date.now() - parts.at > 1000) {
      let any = false;
      for (const el of document.querySelectorAll("*")) if (el.localName.includes("-") && shadow(el)) { any = true; break; }
      parts = { size, at: Date.now(), any };
    }
    return parts.any;
  }

  // querySelectorAll that also looks inside web components, in document order.
  function all(selector, from = document) {
    if (from.getRootNode() === document && !hasParts()) return [...from.querySelectorAll(selector)];
    const out = [];
    const visit = (node) => {
      for (const el of node.querySelectorAll("*")) {
        if (el.matches(selector)) out.push(el);
        if (el.localName.includes("-")) { const s = shadow(el); if (s) visit(s); }
      }
    };
    visit(from);
    return out;
  }

  function visible(el) {
    if (!el?.isConnected) return false;
    const r = el.getBoundingClientRect();
    if (r.width < 2 || r.height < 2) return false;
    const s = getComputedStyle(el);
    return s.visibility !== "hidden" && s.display !== "none";
  }
  // Styled radios and checkboxes often hide the real input, so accept a visible label or parent.
  const reachable = (el) => visible(el) || [...(el.labels || [])].some(visible) || visible(el.parentElement);

  // A window in the background moves focus without telling the page, so tell it: dropdowns open on that event.
  function focus(el) {
    const had = el.getRootNode().activeElement === el;
    el.focus({ preventScroll: true });
    if (had || document.hasFocus()) return;
    el.dispatchEvent(new FocusEvent("focus", { composed: true }));
    el.dispatchEvent(new FocusEvent("focusin", { bubbles: true, composed: true }));
  }

  const root = (el) => el.getRootNode();
  const byId = (el, id) => { try { return root(el).getElementById?.(id) || document.getElementById(id); } catch { return null; } };
  const words = (el) => {
    if (!el) return "";
    const copy = el.cloneNode(true);
    copy.querySelectorAll("input,select,textarea,button,script,style,svg,[aria-haspopup=listbox],[role=listbox],[role=option],[aria-live],[role=tooltip],[class*=tooltip i],[class*=dropdown],[class*=option-description]").forEach((n) => n.remove());
    return clean(copy.textContent);
  };
  const ariaLabel = (el) => clean((el.getAttribute("aria-labelledby") || "").split(/\s+/).filter(Boolean).map((id) => words(byId(el, id))).join(" ")) || clean(el.getAttribute("aria-label"));

  const BLOCK = "[data-automation-id^='formField'], fieldset, .field-wrapper, .application-question, [class*='fieldEntry'], [data-ui], .form-group, .form-field, [class*='form-item'], [class*='formField'], [class*='question']";
  const GENERIC = /^(select( one|\.\.\.| an option)?|search|type here|start typing|choose|month|year|day|mm|yyyy|attach|upload( file)?|choose file|yes|no)[.… ]*$/i;

  // The heading of the question block a control sits in: the last title before it that is not an option's own label.
  const TITLE = "[class*='question-title'], .application-label, legend, label";
  // Choices that follow another question's box in the same block have a heading of their own (consent to texts, under Phone).
  function titleOf(el) {
    const block = el.matches("fieldset, [class*='fieldEntry'], .application-question") ? el : el.closest("[class*='fieldEntry'], .application-question, fieldset");
    if (!block) return null;
    const first = block === el ? block.querySelector("input:not([type=hidden]), select, textarea, button") : el;
    const isOption = (n) => /option/.test(n.className) || [n.control, n.querySelector("input")].some((c) => c && /^(radio|checkbox)$/.test(c.type) && !/title/.test(n.className));
    const title = [...block.querySelectorAll(TITLE)].filter((n) => first && !n.contains(first) && !isOption(n) && (n.compareDocumentPosition(first) & Node.DOCUMENT_POSITION_FOLLOWING) && words(n)).pop();
    const choice = /^(radio|checkbox)$/.test(el.type) || !/^(input|select|textarea)$/.test(el.localName);
    if (!title || !(choice || block.localName === "fieldset") || !taken(title, el, block)) return title || null;
    return choice && block.localName !== "fieldset" ? false : null;
  }
  // A heading above several boxes names only the first of them.
  const FREE = "input:not([type=hidden]):not([type=file]), select, textarea";
  const taken = (label, el, within) => [...within.querySelectorAll(FREE)].some((x) => x !== el && !el.contains(x) && x.name !== (el.name || el.querySelector?.("input")?.name || null) &&
    (label.compareDocumentPosition(x) & Node.DOCUMENT_POSITION_FOLLOWING) && (x.compareDocumentPosition(el) & Node.DOCUMENT_POSITION_FOLLOWING) && visible(x));
  // True when a section holds other questions besides this group of choices.
  const shared = (box, el) => { const names = new Set([el.name, ...[...el.querySelectorAll?.("input") || []].map((x) => x.name)]); return [...box.querySelectorAll(FREE)].some((x) => x !== el && !names.has(x.name) && !(x.type === "checkbox" && el.type === "checkbox") && visible(x)); };

  // Ashby gives a second school the same ids as the first, so a label "for" that id has to be the one nearby.
  function labelsFor(el) {
    if (el.id && root(el).querySelectorAll?.(`#${CSS.escape(el.id)}`).length > 1) for (let up = el.parentElement; up; up = up.parentElement) {
      const near = [...up.querySelectorAll("label")].filter((l) => l.htmlFor === el.id || l.contains(el));
      if (near.length) return near;
    }
    return [...(el.labels || [])];
  }

  // Some web components carry the question on the component itself, as an attribute or a slotted element.
  function component(el, group = false) {
    const others = (n) => all(FREE).some((x) => x !== el && !holds(el, x) && !(group && /^(radio|checkbox)$/.test(x.type)) && holds(n, x) && visible(x));
    for (let n = el, i = 0; n && n !== document.body && i < 12; n = up(n), i++) {
      if (!n.localName.includes("-") || /(radio|checkbox|option|button)$/.test(n.localName)) continue;
      const text = clean(n.getAttribute("label")) || words([...n.children].find((c) => /^label(-content)?$/.test(c.slot)));
      if (text && (GENERIC.test(text) || others(n))) return null;
      if (text) return { text, required: n.hasAttribute("required") && n.getAttribute("required") !== "false" || n.getAttribute("aria-required") === "true" };
    }
    return null;
  }

  // The wording a person would read as this control's question.
  function labelOf(el, group = false) {
    const good = (t) => t && t.length < 5000 && !GENERIC.test(t) ? t : "";
    // Month, day and year boxes side by side share the first one's label.
    const lead = el.localName === "select" && !el.labels?.length && !good(ariaLabel(el)) && el.parentElement?.querySelector("select");
    if (lead && lead !== el && visible(lead) && datePart(el) && datePart(lead) && [...el.parentElement.children].every((n) => !n.matches("input:not([type=hidden]), textarea"))) return labelOf(lead, group);
    if (!group) {
      for (const l of labelsFor(el)) {
        const heading = l.contains(el) ? titleOf(el) : null; // a label wrapped round the whole block, notes and all
        const t = good(words(heading && l.contains(heading) ? heading : l));
        if (t && /^(number|type)$/i.test(t) && /phone/i.test(el.id + el.name)) return `Phone ${t.toLowerCase()}`; // iCIMS says "Number" under a "Phones" heading
        if (t) return t;
      }
      const t = good(ariaLabel(el)) || good(clean(root(el).host?.getAttribute("accessible-name"))); // SAP's own date boxes
      if (t) return t;
    }
    const part = el.getRootNode().host || el.localName.includes("-") ? component(el, group) : null;
    if (part) return good(ariaLabel(el)) || part.text;
    const own = el.closest("[role=radiogroup],[role=group],fieldset");
    if (own) {
      const t = good(ariaLabel(own)) || good(words(own.querySelector("legend")));
      if (t && (group ? !shared(own, el) : own.querySelectorAll("input,select,textarea").length < 4 && !taken(own.querySelector("legend") || own, el, own))) return t;
    }
    const title = titleOf(el);
    if (title) return words(title);
    // The nearest wrapper that holds only this control and starts with some text.
    let box = el;
    for (let i = 0; i < 7 && box; i++) {
      const up = box.parentElement || root(box).host;
      if (!up || up === document.body) break;
      const label = [...up.querySelectorAll("label, legend, [class*='label' i], [class*='question' i], [class*='title' i], h3, h4, h5, p")]
        .find((n) => !n.contains(el) && !(group && n.querySelector("input")) && !(n.localName === "label" && n.htmlFor && n.control && n.control !== el && n.control.type !== "hidden") &&
          (n.compareDocumentPosition(el) & Node.DOCUMENT_POSITION_FOLLOWING) && good(words(n)) && !taken(n, el, up));
      if (label) return words(label);
      const nodes = [...up.childNodes], prior = up.querySelector(FREE);
      if (prior && prior !== el && !el.contains(prior) && prior.name !== el.name && (prior.compareDocumentPosition(el) & Node.DOCUMENT_POSITION_FOLLOWING) && visible(prior)) break;
      // Tags already in the box are answers, not the question.
      const before = nodes.slice(0, nodes.findIndex((n) => n === box || n.contains?.(box))).filter((n) => !n.matches?.("[class*='tagsinput-tag']")).map((n) => n.nodeType === 3 ? n.textContent : n.matches?.("select, input, textarea, button") ? "" : words(n)).join(" ");
      if (good(clean(before))) return clean(before);
      if (up.matches(BLOCK)) break;
      box = up;
    }
    return good(clean(el.placeholder)) || clean((el.name || el.id || "").replace(/[_\-[\].]+/g, " ").replace(/([a-z])([A-Z])/g, "$1 $2"));
  }

  // "Month", "Day" or "Year", told by what the dropdown offers.
  function datePart(el) {
    const texts = [...el.options || []].map((o) => clean(o.text)), n = (re) => texts.filter((t) => re.test(t)).length;
    if (n(/^jan(uary)?$/i) || /^month/i.test(texts[0])) return "Month";
    if (n(/^(19|20)\d\d$/) > 3 || /^year/i.test(texts[0])) return "Year";
    if (/^day/i.test(texts[0]) || n(/^\d{1,2}$/) >= 28 && n(/^\d{1,2}$/) <= 31) return "Day";
    return "";
  }

  const starred = (t) => /[*✱]\s*(required)?\s*$|^\s*[*✱]|[*✱]\s*required\b|\(required\)/i.test(t || "");
  function requiredOf(el, label) {
    if (el.required || el.getAttribute("aria-required") === "true") return true;
    // Older systems mark it with an image in the label, a star next to the label, or on the hidden list behind a drawn one.
    const twin = el.previousElementSibling?.localName === "select" ? el.previousElementSibling : el;
    if (twin.getAttribute("i_required") === "true") return true;
    const said = [...(twin.labels || []), ...(el.getAttribute("aria-labelledby") || "").split(/\s+/).map((id) => id && byId(el, id))].filter((l) => l && !/^(radio|checkbox)$/.test(l.control?.type));
    if (said.some((l) => l.querySelector("img[alt*=mandatory i], img[alt*=required i]") || [l.previousElementSibling, l.nextElementSibling].some((n) => n && /required/i.test(n.className) && /^[*✱]/.test(clean(n.textContent))))) return true;
    if (el.getRootNode().host && component(el)?.required) return true;
    if (el.getAttribute("aria-required") === "false" || /\(optional\)/i.test(label)) return false;
    const title = titleOf(el);
    if (title === false) return starred(label); // the heading, and its star, are another question's
    if (title) return /_required_|\brequired\b/.test(title.className) || starred(title.textContent) || Boolean(title.querySelector("[class*=required], abbr[title*=equired]"));
    let block = el.closest(BLOCK);
    // A wrapper around several questions says nothing about this one.
    if (block && !/^(radio|checkbox)$/.test(el.type) && all("input:not([type=hidden]):not([type=radio]):not([type=checkbox]), select, textarea", block).filter((x) => x !== el && visible(x)).length > 1) block = null;
    return starred(label) || Boolean(block && (block.querySelector("[aria-required=true], [required], abbr[title*=equired]") || /_required_|\brequired\b/.test([...block.querySelectorAll("label")].map((l) => l.className).join(" ")) || starred(words(block.querySelector("label, legend")))));
  }

  // Set while the extension is typing, so its own events are not mistaken for the person's.
  const state = { busy: 0 };
  const touched = new WeakSet(), touchedIds = new Set(); // ids too, because some sites rebuild a box after an edit
  for (const type of ["input", "change"]) {
    document.addEventListener(type, (e) => {
      if (e.isTrusted && !state.busy) { const t = e.composedPath()[0]; touched.add(t); if (t.id) touchedIds.add(t.id); const b = t.closest?.(BLOCK); if (b) touched.add(b); }
    }, true);
  }
  // A drawn radio is no input, so choosing one sends no change event.
  document.addEventListener("click", (e) => { if (e.isTrusted && !state.busy) claim(e.composedPath().find((n) => n.matches?.("[role=radio]"))); }, true);
  const claim = (el) => { if (!el) return; touched.add(el); if (el.id) touchedIds.add(el.id); };
  // Picking from a drawn dropdown changes no input, so remember which dropdown was opened and claim it when a choice is pressed.
  let opened = null;
  const dropdown = (t) => { const c = t.closest?.("[aria-haspopup=listbox], [role=combobox], [data-automation-id=multiSelectContainer], .select__control"); return c && (c.matches("button, input") ? c : c.querySelector("input:not([type=hidden])") || c); };
  document.addEventListener("pointerdown", (e) => {
    const t = e.composedPath()[0];
    if (!e.isTrusted || state.busy || !t.closest) return;
    const pill = t.closest("[data-automation-id=selectedItem], [data-automation-id=DELETE_charm]");
    if (pill) claim(dropdown(pill) || pill.closest(BLOCK)?.querySelector("input"));
    else if (t.closest(OPTION)) claim(opened);
    else opened = dropdown(t) || opened;
  }, true);
  document.addEventListener("keydown", (e) => {
    const t = e.composedPath()[0];
    if (!e.isTrusted || state.busy || !t.closest || !/^(Enter| |ArrowDown|ArrowUp)$/.test(e.key)) return;
    const own = dropdown(t);
    if (/^(Enter| )$/.test(e.key) && opened && (t.closest(OPTION) || own === opened && openOptions(opened).length)) claim(opened);
    if (own) opened = own;
  }, true);
  let lastKey = 0;
  document.addEventListener("keydown", (e) => { if (e.isTrusted && !state.busy) lastKey = Date.now(); }, true);
  const quiet = () => until(() => Date.now() - lastKey > 1200, 20000, 200); // do not move the cursor while the person types
  const forget = () => touchedIds.clear(); // another job's form can use the same ids
  const userTouched = (el) => touched.has(el) || Boolean(el.id) && touchedIds.has(el.id);

  // The element around this one, stepping out of web components.
  const up = (el) => el.parentElement || el.getRootNode().host || null;
  const holds = (box, el) => { for (let n = el; n; n = up(n)) if (n === box) return true; return false; };
  // A web component's inner button is often empty: its wording sits on the component around it.
  const buttonText = (b) => clean(b.getAttribute("aria-label")) || clean(b.textContent) || clean(b.title) || clean(root(b).host?.getAttribute("aria-label") || root(b).host?.textContent);

  // Buttons that move an application along, in the languages career sites commonly use. The person presses these.
  const NEVER = /\b(submit|send application|(easy|quick|1-click|one-click) apply|apply (now|with|for)|finish|complete application|(save|add) (and|&) \w+|continue|proceed|next|sign (in|up)|log ?in|create account|withdraw|i (agree|accept)|accept|enviar|continuar|siguiente|solicitar|postularme|soumettre|envoyer|postuler|continuer|suivant|absenden|senden|einreichen|bewerben|weiter|invia|candidati|avanti|verzenden|solliciteren|volgende|próximo|candidatar)\b|^\s*(apply|send|done|confirm|review|sign)\s*$|^[\s→➔➜➤➡›»▶►✓✔]+$|提交|送信|応募|次へ|申请|申請|下一步|제출|지원하기|다음|отправить|далее/iu;
  const nameOf = (c) => clean([c.getAttribute("aria-label"), c.title, c.localName === "input" && /^(submit|button|image)$/.test(c.type) ? c.value || c.alt : "", c.textContent, c.querySelector?.("img[alt]")?.alt, c.dataset.automationId].filter(Boolean).join(" "));
  const BUTTON = "button, a, input[type=submit], input[type=button], input[type=image], [role=button]";
  // True for anything that could send the application or leave the page. A link with a real address leaves it.
  function forbidden(c) {
    if (!c.matches(BUTTON)) return false;
    // A dropdown shows its value and is often labelled with the whole question ("...in the next year?"), so only short text is a name.
    if (c.matches("[aria-haspopup=listbox], [role=combobox], [aria-expanded][aria-controls]")) { const t = clean(c.textContent); return t.split(" ").length < 5 && NEVER.test(t); }
    if (c.getRootNode().host && !clean(c.textContent) && NEVER.test(buttonText(c))) return true;
    return [nameOf(c), c.getAttribute("aria-label") || "", clean(c.textContent)].some((t) => NEVER.test(t)) || c.localName === "input" && /^(submit|image)$/.test(c.type) && !/^\W*(add|new|delete|remove|save|attach|upload)\b/i.test(nameOf(c));
  }

  // Pages can submit by themselves when a value changes, at once or a moment later. After the extension has acted,
  // a submit or a move to another page only goes through once the person has clicked something or pressed a key.
  let mine = false, actedAt = 0, goAt = -1e9, openTo = 0, reloadTo = 0, pressed = null;
  const guarded = new WeakSet([window]);
  // These send the page to the server and back to add a block or take a file, long before anything is submitted.
  const RELOADS = /^(Taleo|iCIMS|BrassRing|SuccessFactors|Avature)$/;
  function acted(el, reloads = false) {
    mine = true; actedAt = performance.now();
    reloadTo = reloads && RELOADS.test(JAF.sites?.known) ? actedAt + 9000 : 0; // over as soon as anything else is done
    // Submit events do not leave a web component, so listen inside each one that is used.
    for (let r = el?.getRootNode?.(); r?.host; r = r.host.getRootNode()) if (!guarded.has(r)) { guarded.add(r); r.addEventListener("submit", stopSubmit, true); }
  }
  const alone = () => mine && performance.now() - goAt > 8000;
  state.arrived = () => { goAt = -1e9; };
  function stopSubmit(e) {
    if (!alone() || performance.now() < reloadTo) return;
    e.preventDefault(); e.stopImmediatePropagation();
    if (!e.submitter || e.submitter !== pressed) state.stopped?.(); // an Add button that is technically a submit button is no news
  }
  window.addEventListener("submit", stopSubmit, true);
  // form.submit() and location changes send no submit event, but the browser announces the navigation.
  window.navigation?.addEventListener("navigate", (e) => {
    if (!e.cancelable || e.navigationType === "traverse" || e.navigationType === "reload" && !e.formData || e.destination.sameDocument || e.hashChange || e.downloadRequest !== null && e.downloadRequest !== undefined) return;
    if (!alone() || !e.formData && (performance.now() < openTo || performance.now() - actedAt > 15000)) return;
    if (performance.now() < reloadTo && new URL(e.destination.url).origin === location.origin) return;
    e.preventDefault();
    state.stopped?.();
  });
  // Clicking into a text box is not a decision to go anywhere.
  const gesture = (e) => {
    if (!e.isTrusted || e.type === "keydown" && !/^(Enter| )$/.test(e.key)) return;
    const t = e.composedPath()[0];
    if (t?.id === "jaf-panel") return;
    if (e.type === "keydown" ? e.key === " " && t?.matches?.("input, textarea") : t?.matches?.("textarea, input:not([type=submit]):not([type=button]):not([type=image]):not([type=radio]):not([type=checkbox])")) return;
    mine = false;
    const c = t?.closest?.(BUTTON);
    if (c && forbidden(c)) goAt = performance.now(); // the site may check the form for a while before it sends
  };
  for (const type of ["pointerdown", "click", "keydown"]) window.addEventListener(type, gesture, true);

  // Every click the extension makes ends here.
  function tap(el, reloads = false) {
    const c = el.closest(BUTTON);
    const choice = el.closest("[role=option], li, label, input[type=radio], input[type=checkbox]");
    if (c && !(choice && c.contains(choice)) && forbidden(c)) return false;
    acted(el, reloads);
    pressed = c;
    try { el.click(); } finally { pressed = null; }
    return true;
  }
  function press(el, { leaves = false, reloads = false } = {}) {
    if (!el) return false;
    const control = el.closest(BUTTON) || el;
    if (!el.matches("[role=option], [role=radio], .cx-select__list-item, li, option, label, input[type=radio], input[type=checkbox]") && forbidden(control)) return false;
    acted(el);
    if (leaves) openTo = performance.now() + 5000;
    el.scrollIntoView?.({ block: "nearest" });
    const init = { bubbles: true, cancelable: true, composed: true, button: 0, view: window };
    el.dispatchEvent(new PointerEvent("pointerdown", { ...init, pointerId: 1, isPrimary: true }));
    el.dispatchEvent(new MouseEvent("mousedown", init));
    el.dispatchEvent(new PointerEvent("pointerup", { ...init, pointerId: 1, isPrimary: true }));
    el.dispatchEvent(new MouseEvent("mouseup", init));
    return tap(el, reloads);
  }

  // Open a dropdown. Libraries differ in what opens one, so try a click, then the keyboard, then a bare click.
  async function unfold(el, target = el) {
    const before = new Set(openOptions(el)); // another dropdown may still be closing
    const mine = byId(el, el.getAttribute("aria-controls") || ""); // some lists open as soon as the box has focus
    if (before.size && (el.getAttribute("aria-expanded") === "true" || mine && [...before].every((o) => mine.contains(o)))) return [...before];
    const list = () => { const o = openOptions(el); return o.some((x) => !before.has(x)) || o.length && el.getAttribute("aria-expanded") === "true" ? o : null; };
    const tries = [() => press(target), () => { focus(el); key(el, "ArrowDown"); }, () => tap(target), () => { if (!el.matches("input, textarea")) key(el, " "); }]; // not Enter: pages submit on it
    for (const t of tries) { t(); const o = await until(list, 700) || loading(el) && await until(() => !loading(el) && list(), 5000); if (o) return o; }
    return null;
  }

  function key(el, name, type = "keydown") {
    const codes = { Enter: 13, Escape: 27, ArrowDown: 40, Tab: 9, " ": 32 };
    const code = codes[name] ?? name.toUpperCase().charCodeAt(0); // a lower-case letter's own number is a function key's (s is F4)
    // Workday reads keyCode. It must go in here: a property defined on the event would be visible only to the extension.
    const e = new KeyboardEvent(type, { key: name, code: name === " " ? "Space" : codes[name] ? name : `${/\d/.test(name) ? "Digit" : "Key"}${name.toUpperCase()}`, keyCode: code, which: code, bubbles: true, cancelable: true, composed: true });
    acted(el);
    el.dispatchEvent(e);
  }

  function rawSet(el, value) {
    const proto = el.localName === "textarea" ? HTMLTextAreaElement : el.localName === "select" ? HTMLSelectElement : HTMLInputElement;
    acted(el);
    Object.getOwnPropertyDescriptor(proto.prototype, "value").set.call(el, value);
    el.dispatchEvent(new InputEvent("input", { bubbles: true, composed: true, inputType: "insertText", data: value }));
  }
  const digits = (s) => String(s).replace(/\D/g, "");
  const same = (a, b, type) => type === "tel" ? digits(a).slice(-10) === digits(b).slice(-10) && digits(b) !== "" : clean(a) === clean(b);

  async function setText(el, value) {
    if (el.disabled || el.readOnly) return false;
    focus(el);
    rawSet(el, value);
    el.dispatchEvent(new Event("change", { bubbles: true }));
    await sleep(20);
    if (!same(el.value, value, el.type)) { // some masked inputs only accept typing
      focus(el);
      el.select?.();
      document.execCommand("insertText", false, value);
      el.dispatchEvent(new Event("change", { bubbles: true }));
      await sleep(20);
    }
    el.dispatchEvent(new FocusEvent("focusout", { bubbles: true, composed: true }));
    el.blur();
    await sleep(20);
    return same(el.value, value, el.type);
  }

  async function setChecked(el, on) {
    if (el.checked === on) return true;
    const label = [...(el.labels || [])].find(visible);
    if (visible(el) || !label) tap(el); else tap(label);
    await sleep(40);
    if (el.checked !== on) { tap(el); await sleep(40); }
    return el.checked === on;
  }

  // True for something drawn so that nobody can see it: faded out, clipped away or parked off the page.
  // Otherwise a page could show two boxes and collect ten answers.
  const looks = new Map(); // forms ask about the same ancestors again and again
  function look(el) {
    if (!looks.size) setTimeout(() => looks.clear());
    let l = looks.get(el);
    if (!l) {
      const s = getComputedStyle(el), away = /^(inset\((49|[5-9]\d|100)(\.\d+)?%|(circle|ellipse)\(0)/.test(s.clipPath) || /absolute|fixed/.test(s.position) && /^rect\((\d)(px)?[, ]+\1(px)?[, ]+\1(px)?[, ]+\1(px)?\)$/.test(s.clip);
      looks.set(el, l = { opacity: Number(s.opacity) * (/opacity\(0(\.0\d*)?\)/.test(s.filter) ? 0 : 1), away, position: s.position, clips: /hidden|clip/.test(s.overflowX + s.overflowY), scrolls: /auto|scroll/.test(s.overflowX + s.overflowY) });
    }
    return l;
  }
  function concealed(el) {
    let r = el.getBoundingClientRect(), opacity = 1, free = null;
    if (r.right + scrollX < 0 || r.bottom + scrollY < 0 || r.left + scrollX > innerWidth * 1.5) return true;
    for (let n = el; n && n !== document.body && n !== document.documentElement; n = n.assignedSlot || n.parentElement || root(n).host) {
      const l = look(n);
      opacity *= l.opacity;
      if (opacity < 0.1 || l.away) return true;
      // An absolutely placed box is not cut off by an ancestor that does not place it.
      const cuts = n !== el && free !== "fixed" && !(free === "absolute" && l.position === "static");
      if (cuts && (l.clips || l.scrolls)) {
        const b = n.getBoundingClientRect();
        if (l.scrolls) r = b; // the person can scroll to it, so from here on the scrolling box is what counts
        else if (b.width < 3 || b.height < 3 || r.right <= b.left || r.left >= b.right || r.bottom <= b.top || r.top >= b.bottom) return true;
      }
      if (l.position === "fixed") free = "fixed"; else if (l.position !== "static" && free !== "fixed") free = l.position === "absolute" ? "absolute" : null;
    }
    return false;
  }
  // Styled choices and dropdowns often fade out the real control, so judge the part that is drawn.
  const face = (el) => [...(el.labels || [])].find(visible) || el.parentElement || el;

  // Boxes people cannot see or reach are traps for bots; filling one can get an application thrown out.
  function trap(el) {
    if (el.closest("[aria-hidden=true]")) return true;
    if (el.tabIndex === -1 && !el.closest("[role=combobox], [class*=select], [aria-haspopup]")) return true;
    if (concealed(el) || el.getBoundingClientRect().height < 6) return true;
    for (let n = el, i = 0; n && i < 4; n = n.parentElement, i++) { const s = getComputedStyle(n); if (s.opacity === "0" || (s.overflow !== "visible" && n.offsetHeight < 3)) return true; }
    return false;
  }

  // Lists that belong to a dropdown, across the job sites and the common widget libraries.
  const OPTION = "[role=option], [data-automation-id=promptOption], [data-automation-id=promptLeafNode], .select__option, .select2-results__option, .cx-select__list-item, .dropdown-results > div, .dropdown-location, .chosen-results li, .ui-menu-item, .pac-item, .ant-select-item-option, .rw-list-option, spl-select-option, [class*='MenuItem']";
  // "Searching…" and "could not be loaded" are drawn as if they were choices.
  const NOTICE = ".select2-results__message, .loading-results, .cx-select__no-results";
  const pending = (o) => /^(loading|searching)( (options|results|more|more results))?[.…]*$/i.test(optionText(o));
  const openOptions = (el) => optionsOf(el).filter((o) => !o.matches(NOTICE) && !pending(o));
  const loading = (el) => optionsOf(el).some(pending); // the list is open, and its choices are still on their way
  function optionsOf(el) {
    const outer = el.closest("[aria-owns], [aria-haspopup=listbox]");
    const ids = [el.getAttribute("aria-controls"), outer?.getAttribute("aria-owns"), outer?.getAttribute("aria-controls"), el.getAttribute("aria-owns"), el.querySelector?.("input")?.getAttribute("aria-controls")].filter(Boolean).join(" ").split(/\s+/);
    for (const id of ids) {
      const list = id && byId(el, id);
      if (list && visible(list)) { const o = [...list.querySelectorAll(OPTION)].filter(visible); if (o.length) return innermost(o); const items = [...list.querySelectorAll("li, [data-value], [data-option]")].filter(visible); if (items.length) return innermost(items);
        const leaves = [...list.querySelectorAll("*")].filter((n) => !n.children.length && clean(n.textContent) && !n.matches("input, button, style") && visible(n)); if (leaves.length) return leaves.filter((n) => !/^no (results|options|matches)/i.test(clean(n.textContent))); }
    }
    return innermost(all(OPTION).filter((o) => visible(o) && !o.closest("[data-automation-id=selectedItemList], [data-automation-id=selectedItem], .iti__country-list")));
  }
  const innermost = (list) => list.filter((o) => !list.some((p) => p !== o && o.contains(p)));
  const optionText = (o) => clean(o.getAttribute("aria-label") && !clean(o.textContent) ? o.getAttribute("aria-label") : o.innerText || o.textContent);

  JAF.dom = { touch: (el) => touched.add(el), sleep, until, all, visible, reachable, words, labelOf, labelsFor, requiredOf, starred, BLOCK, datePart, state, quiet, focus, forget, userTouched, trap, concealed, face, unfold, press, tap, acted, key, rawSet, setText, setChecked, same, openOptions, loading, optionText, shadow, byId, up, holds, buttonText, letters, norm, clean };
})();
