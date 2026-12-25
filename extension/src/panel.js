// The card in the corner of the page: what was corrected, what was filled, and what still needs the person.
(function () {
  let host, root, live, ui = null, closed = false, aside = "", last = null, drawn = "", send = () => {};
  const unfolded = new Set(), notes = {}; // which lists are open, and what a button last said
  const CORNERS = ["bottom-right", "bottom-left", "top-left", "top-right"];
  const STYLE = `
    :host { all: initial; }
    * { box-sizing: border-box; font: 13px/1.45 system-ui, -apple-system, "Segoe UI", sans-serif; }
    .card { --bg:#fff; --ink:#1c2126; --soft:#5d6873; --line:#dde2e7; --tint:#f4f6f8; --go:#17614b; --go-ink:#fff; --need:#8a4b00; --need-bg:#fff4e0; --fix:#1d4f91;
      position: fixed; width: 340px; max-width: calc(100vw - 32px); max-height: min(560px, calc(100vh - 32px)); display: flex; flex-direction: column;
      background: var(--bg); color: var(--ink); border: 1px solid var(--line); border-radius: 10px; box-shadow: 0 8px 28px rgb(20 30 40 / .18); overflow: hidden; z-index: 2147483647; }
    .bottom-right { right: 16px; bottom: 16px; } .bottom-left { left: 16px; bottom: 16px; } .top-left { left: 16px; top: 16px; } .top-right { right: 16px; top: 16px; }
    .small { width: auto; min-width: 200px; }
    @media (max-width: 600px) { .card { max-height: 45vh; } }
    @media (prefers-color-scheme: dark) { .card { --bg:#1d2226; --ink:#eef1f3; --soft:#a5b0ba; --line:#3a434b; --tint:#272e33; --go:#7fd1b4; --go-ink:#10251d; --need:#ffc67a; --need-bg:#3a2c14; --fix:#9cc3f5; } }
    header { display: flex; align-items: center; gap: 2px; padding: 8px 8px 8px 14px; cursor: grab; touch-action: none; user-select: none; flex: none; }
    .body { border-top: 1px solid var(--line); }
    header b { font-weight: 650; flex: 1; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; margin-right: 6px; }
    .icon { border: 0; background: none; color: var(--soft); width: 28px; height: 28px; border-radius: 6px; cursor: pointer; display: grid; place-items: center; flex: none; }
    .icon:hover { background: var(--tint); }
    .icon svg { width: 16px; height: 16px; fill: none; stroke: currentColor; stroke-width: 1.6; stroke-linecap: round; stroke-linejoin: round; }
    .body { overflow: auto; padding: 12px 14px; display: grid; gap: 12px; align-content: start; }
    p { margin: 0; overflow-wrap: anywhere; } .soft { color: var(--soft); }
    h2 { margin: 0 0 4px; font-weight: 650; } .need h2 { color: var(--need); } .fix h2 { color: var(--fix); }
    ul { list-style: none; margin: 0; padding: 0; display: grid; gap: 2px; }
    li button { width: 100%; text-align: left; border: 0; background: none; color: inherit; padding: 6px 8px; border-radius: 6px; cursor: pointer; }
    li button:hover { background: var(--tint); } .need li button { background: var(--need-bg); }
    li span { display: block; overflow-wrap: anywhere; } s { color: var(--soft); }
    .drawn::after { content: attr(data-t); } i { font-style: normal; }
    summary { cursor: pointer; font-weight: 650; }
    details ul { margin-top: 4px; }
    footer { display: flex; flex-wrap: wrap; gap: 6px; padding: 10px 14px; border-top: 1px solid var(--line); flex: none; }
    .btn { border: 1px solid var(--line); background: var(--bg); color: var(--ink); border-radius: 6px; padding: 5px 10px; cursor: pointer; }
    .btn:hover { background: var(--tint); }
    .btn.main { background: var(--go); border-color: var(--go); color: var(--go-ink); font-weight: 600; }
    .link { border: 0; background: none; color: var(--soft); padding: 2px 0; cursor: pointer; text-decoration: underline; text-align: left; overflow-wrap: anywhere; }
    button:focus-visible, summary:focus-visible { outline: 2px solid var(--fix); outline-offset: -2px; }
    .live { position: fixed; width: 1px; height: 1px; overflow: hidden; clip-path: inset(50%); }
  `;
  const ICONS = { small: "M3 8h10", big: "M3 10l5-5 5 5", move: "M2 5h11M10 2l3 3-3 3M14 11H3M6 8l-3 3 3 3", close: "M4 4l8 8M12 4l-8 8" };
  const el = (tag, props = {}, ...kids) => { const n = Object.assign(document.createElement(tag), props); n.append(...kids.filter((k) => k !== null && k !== undefined)); return n; };
  const short = (s, n = 110) => (s = String(s || ""), s.length > n ? s.slice(0, n - 1) + "…" : s);
  const keyed = (n, k) => { n.dataset.k = k; return n; }; // lets a redraw give the focus back

  // The page can read text in here by searching or selecting it (window.find, getSelection), even in a closed shadow root.
  // It cannot do that with text drawn by CSS, so everything about the person is drawn that way.
  const ink = (tag, text, cls = "") => { const n = el(tag, { className: `drawn ${cls}` }); n.dataset.t = text; return n; };

  // A page can fade this panel out or cover it and lure a click onto it. Consent counts only when its words and button could be seen.
  const clear = new Map();
  const sight = new IntersectionObserver((list) => { for (const e of list) if (clear.has(e.target)) clear.set(e.target, e.isVisible ? clear.get(e.target) || performance.now() : 0); }, { trackVisibility: true, delay: 100, threshold: [0, 1] });
  const watchSight = (...nodes) => { sight.disconnect(); clear.clear(); for (const n of nodes) { clear.set(n, 0); sight.observe(n); } };
  const inSight = () => [...clear.values()].every((since) => since && performance.now() - since > 300);

  function icon(shape, name, act) {
    const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg"), path = document.createElementNS("http://www.w3.org/2000/svg", "path");
    svg.setAttribute("viewBox", "0 0 16 16"); svg.setAttribute("aria-hidden", "true"); path.setAttribute("d", ICONS[shape]); svg.append(path);
    const b = keyed(el("button", { type: "button", className: "icon", title: name, onclick: act }, svg), `icon-${shape === "big" ? "small" : shape}`);
    b.setAttribute("aria-label", name);
    return b;
  }
  function row(item, text) {
    const b = keyed(el("button", { type: "button", title: "Show on the page" }, ink("span", short(item.label)), text), item.id);
    b.setAttribute("aria-label", [...b.querySelectorAll(".drawn")].map((n) => n.dataset.t).filter(Boolean).join(". "));
    b.onclick = async () => stepAside(await send({ do: "show", id: item.id }));
    return el("li", {}, b);
  }
  const section = (cls, title, items, text) => items.length ? el("section", { className: cls }, el("h2", { textContent: `${title} (${items.length})` }), el("ul", {}, ...items.map((i) => row(i, text(i))))) : null;
  function fold(title, items, text) {
    if (!items.length) return null;
    const d = el("details", { open: unfolded.has(title) }, keyed(el("summary", { textContent: `${title} (${items.length})` }), title), el("ul", {}, ...items.map((i) => row(i, text(i)))));
    d.ontoggle = () => { if (d.open) unfolded.add(title); else unfolded.delete(title); };
    return d;
  }
  const button = (label, act, main) => { const b = keyed(el("button", { type: "button", className: main ? "btn main" : "btn", textContent: notes[label] || label }), label); b.onclick = act; return b; };
  // Says what happened on the button itself for a moment, also if the card is redrawn meanwhile.
  function answer(label, text) {
    notes[label] = text; live.textContent = text; draw(true);
    setTimeout(() => { delete notes[label]; draw(true); }, 2500);
  }

  const tell = async (msg) => { try { return await chrome.runtime.sendMessage(msg); } catch { return null; } }; // throws once the extension has been reloaded
  function remember(change) { ui = { ...ui, ...change }; tell({ type: "ui", set: ui }); draw(true); }
  const corner = () => CORNERS.includes(ui.corner) ? ui.corner : CORNERS[0];

  const stops = (state) => (last?.phase === "done" && last.items || []).filter((i) => i.stop && i.state === state).length;
  const next = async () => stepAside(await send({ do: "next" }));

  const nextButton = () => stops("ask") ? [button("Next issue (Alt+N)", next, true)] : stops("check") ? [button("Next to check (Alt+N)", next)] : [];

  // Move for now if the card covers the field the person asked to see.
  function stepAside(field) {
    if (!field || closed || !root) return;
    if (aside === "small") { aside = ""; draw(true); } // folded up for the last field; this one may leave room
    const card = root.querySelector(".card"), gap = 6, size = card.classList.contains("small") ? "small " : "";
    const covers = () => { const c = card.getBoundingClientRect(); return c.left < field.right + gap && c.right > field.left - gap && c.top < field.bottom + gap && c.bottom > field.top - gap; };
    for (const place of [aside || corner(), ...CORNERS]) { card.className = `card ${size}${place}`; if (!covers()) { aside = place === corner() ? "" : place; return; } }
    // No corner is free, as on a narrow window: fold up in whichever corner is.
    aside = "small";
    draw(true);
    const folded = root.querySelector(".card");
    for (const place of CORNERS) { folded.className = `card small ${place}`; const c = folded.getBoundingClientRect(); if (c.top > field.bottom || c.bottom < field.top || c.left > field.right || c.right < field.left) return; }
  }

  function drag(head) {
    head.onpointerdown = (e) => {
      if (e.button || e.target.closest("button")) return;
      const card = head.parentElement, box = card.getBoundingClientRect(), x = e.clientX, y = e.clientY;
      head.setPointerCapture(e.pointerId);
      let moved = false;
      head.onpointermove = (m) => { if (Math.hypot(m.clientX - x, m.clientY - y) > 4) moved = true; if (moved) card.style.transform = `translate(${m.clientX - x}px, ${m.clientY - y}px)`; };
      head.onpointerup = head.onpointercancel = (u) => {
        head.onpointermove = null; card.style.transform = "";
        if (!moved) return;
        aside = "";
        const cx = box.left + box.width / 2 + u.clientX - x, cy = box.top + box.height / 2 + u.clientY - y;
        remember({ corner: `${cy < innerHeight / 2 ? "top" : "bottom"}-${cx < innerWidth / 2 ? "left" : "right"}` });
      };
    };
  }

  function draw(force) {
    const s = last;
    if (!s || closed || !ui) return;
    const same = JSON.stringify(s);
    if (!force && same === drawn && host?.isConnected) return;
    drawn = same;
    if (!root) {
      host = el("div", { id: "jaf-panel" });
      root = host.attachShadow({ mode: "closed" });
      live = el("div", { className: "live" });
      live.setAttribute("role", "status");
      root.append(el("style", { textContent: STYLE }), live);
      for (const t of ["keydown", "keyup", "keypress"]) host.addEventListener(t, (e) => e.stopPropagation()); // the page's shortcuts are not for this card
    }
    if (!host.isConnected) document.documentElement.append(host);
    const open = !ui.small && aside !== "small";
    const of = (state) => (s.items || []).filter((i) => i.state === state);
    const need = of("ask"), fixed = of("fixed"), check = of("check"), filled = of("filled"), blank = of("optional");
    const title = `Autofill: ${s.site}`;
    const top = el("header", {}, el("b", { textContent: open || !need.length ? title : `Autofill: ${need.length} left for you`, title }),
      icon("move", "Move to another corner", () => { const next = CORNERS[(CORNERS.indexOf(corner()) + 1) % 4]; aside = ""; remember({ corner: next }); }),
      icon(open ? "small" : "big", open ? "Minimize" : "Expand", () => { aside = ""; remember({ small: open }); }),
      icon("close", "Close. The toolbar icon brings it back", () => { closed = true; host.remove(); }));
    drag(top);
    const body = el("div", { className: "body" }), foot = el("footer");
    const off = () => keyed(el("button", { type: "button", className: "link", textContent: `Turn off on ${s.host}`, onclick: async () => { await send({ do: "off" }); last = null; host.remove(); } }), "off");
    let say = s.message || "", seenFrom = [];
    if (s.phase === "setup") {
      say = "Load your profile file once in the settings, and I can fill in applications like this one.";
      body.append(el("p", { textContent: say }));
      foot.append(button("Open settings", () => tell({ type: "options" }), true));
    } else if (s.phase === "offer") {
      say = s.framed ? `A form that ${s.host} placed inside this page looks like a job application. I have not filled in that site before.` : `This looks like a job application on ${s.host}, a site I have not filled in before.`;
      const words = el("p", { textContent: say });
      const more = el("p", { className: "soft", textContent: `Filling it in gives ${s.host} your resume and details${s.once ? "." : ". After this, I start by myself there."}` });
      const go = button("Fill this application", (e) => {
        if (!e.isTrusted) return;
        if (!inSight()) { more.textContent = "Something on this page covers this panel. Close it or scroll, then press again."; return; }
        send({ do: "fill", always: true });
      }, true);
      body.append(words, more, off());
      foot.append(go);
      seenFrom = [words, go];
    } else if (s.phase === "waiting") {
      say = "I found the application form. I start when you scroll to it.";
      body.append(el("p", { textContent: say }), off());
      foot.append(button("Fill now", () => send({ do: "fill" }), true));
    } else {
      body.append(el("p", { textContent: say }));
      const parts = [
        section("need", "Needs you", need, (i) => ink("span", i.why || "", "soft")),
        section("fix", "Corrected", fixed, (i) => el("span", {}, ink("s", short(i.was, 60)), " ", ink("i", short(i.now, 90)))),
        section("", "Please check", check, (i) => ink("span", short(i.now), "soft")),
        fold("Filled in", filled, (i) => ink("span", short(i.now), "soft")),
        fold("Optional, left blank", blank, (i) => ink("span", i.why || "", "soft")),
      ];
      body.append(...parts.filter(Boolean));
      if (s.phase === "done") {
        body.append(off());
        foot.append(...nextButton(), button("Fill again", () => send({ do: "fill" })),
          button("Remember my answers", async () => { const n = await send({ do: "remember" }); answer("Remember my answers", n ? `Saved ${n} ${n === 1 ? "answer" : "answers"}` : "Nothing new to save"); }),
          button("Copy report", async () => { const t = await send({ do: "report" }); try { await navigator.clipboard.writeText(t); answer("Copy report", "Copied"); } catch { answer("Copy report", "Copy failed"); } }));
      }
    }
    if (live.textContent !== say && !Object.keys(notes).length) live.textContent = say;
    const place = CORNERS.includes(aside) ? aside : corner();
    const card = el("div", { className: `card ${open ? "" : "small "}${place}` }, top, ...(open ? [body, ...(foot.childNodes.length ? [foot] : [])] : nextButton().length ? [el("footer", {}, ...nextButton())] : []));
    card.setAttribute("role", "region"); card.setAttribute("aria-label", "Application Autofill");
    const old = root.querySelector(".card"), scroll = old?.querySelector(".body")?.scrollTop || 0, focus = root.activeElement?.dataset.k;
    if (old) old.replaceWith(card); else root.append(card);
    watchSight(...seenFrom);
    if (open) body.scrollTop = scroll;
    if (focus) root.querySelector(`[data-k="${CSS.escape(focus)}"]`)?.focus({ preventScroll: true });
  }


  // A field inside a frame reports its place within that frame. Frames say hello with their id, which shows which one is which.
  const windows = new Map();
  window.addEventListener("message", (e) => { if (typeof e.data?.autofillFrame === "string" && windows.size < 50) windows.set(e.data.autofillFrame, e.source); });
  function shift(rect, status) {
    if (!rect || !status.frameId) return rect;
    const from = windows.get(status.frame), inner = from && JAF.dom.all("iframe, frame").find((f) => f.contentWindow === from);
    if (!inner) return null;
    const o = inner.getBoundingClientRect();
    return { left: rect.left + o.left, right: rect.right + o.left, top: rect.top + o.top, bottom: rect.bottom + o.top };
  }

  JAF.panel = {
    last: () => last,
    hide() { host?.remove(); last = null; },
    root: () => root,
    canNext: () => stops("ask") + stops("check") > 0,
    next,
    async show(status, sender) {
      if (status.phase === "left") { if (last?.frame === status.frame) this.hide(); return; }
      if (last && last.frame !== status.frame && (last.items?.length || 0) > (status.items?.length || 0) && last.phase !== "offer") return;
      // A form in a frame, such as an ad, must not take over the panel from the page's own form or one being filled in.
      if (last && last.frame !== status.frame && status.phase === "offer" && status.framed && (!last.framed || last.phase === "working" || last.items?.length)) return;
      last = status;
      send = async (c) => { const r = await sender(c); return c.do === "show" ? shift(r, status) : r; };
      ui ||= await tell({ type: "ui" }) || {};
      if (!last) return; // the form went away meanwhile
      draw();
    },
    // From the toolbar icon. False when there is nothing to show here.
    reopen() {
      if (!last) return false;
      closed = false; aside = "";
      if (ui?.small) remember({ small: false }); else draw(true);
      root?.querySelector("button")?.focus({ preventScroll: true });
      return true;
    },
  };
})();
