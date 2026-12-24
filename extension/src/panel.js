// The card in the corner of the page: what was corrected, what was filled, and what still needs the person.
(function () {
  let host, root, open = true, closed = false, last = null, send = () => {};
  const CSS = `
    :host { all: initial; }
    * { box-sizing: border-box; font: 13px/1.45 system-ui, -apple-system, "Segoe UI", sans-serif; }
    .card { --bg:#fff; --ink:#1c2126; --soft:#5d6873; --line:#dde2e7; --tint:#f4f6f8; --go:#17614b; --go-ink:#fff; --need:#8a4b00; --need-bg:#fff4e0; --fix:#1d4f91;
      position: fixed; right: 16px; bottom: 16px; width: 340px; max-width: calc(100vw - 32px); max-height: min(560px, calc(100vh - 32px)); display: flex; flex-direction: column;
      background: var(--bg); color: var(--ink); border: 1px solid var(--line); border-radius: 10px; box-shadow: 0 8px 28px rgb(20 30 40 / .18); overflow: hidden; z-index: 2147483647; }
    @media (prefers-color-scheme: dark) { .card { --bg:#1d2226; --ink:#eef1f3; --soft:#a5b0ba; --line:#3a434b; --tint:#272e33; --go:#7fd1b4; --go-ink:#10251d; --need:#ffc67a; --need-bg:#3a2c14; --fix:#9cc3f5; } }
    header { display: flex; align-items: center; gap: 8px; padding: 10px 8px 10px 14px; border-bottom: 1px solid var(--line); }
    header b { font-weight: 650; flex: 1; }
    .icon { border: 0; background: none; color: var(--soft); width: 28px; height: 28px; border-radius: 6px; cursor: pointer; font-size: 16px; line-height: 1; }
    .icon:hover { background: var(--tint); }
    .body { overflow: auto; padding: 12px 14px; display: grid; gap: 12px; }
    p { margin: 0; } .soft { color: var(--soft); }
    h2 { margin: 0 0 4px; font-weight: 650; } .need h2 { color: var(--need); } .fix h2 { color: var(--fix); }
    ul { list-style: none; margin: 0; padding: 0; display: grid; gap: 2px; }
    li button { width: 100%; text-align: left; border: 0; background: none; color: inherit; padding: 6px 8px; border-radius: 6px; cursor: pointer; }
    li button:hover { background: var(--tint); } .need li button { background: var(--need-bg); }
    li span { display: block; overflow-wrap: anywhere; } s { color: var(--soft); }
    .drawn::after { content: attr(data-t); } i { font-style: normal; }
    summary { cursor: pointer; font-weight: 650; }
    details ul { margin-top: 4px; }
    footer { display: flex; flex-wrap: wrap; gap: 6px; padding: 10px 14px; border-top: 1px solid var(--line); }
    .btn { border: 1px solid var(--line); background: var(--bg); color: var(--ink); border-radius: 6px; padding: 5px 10px; cursor: pointer; }
    .btn.main { background: var(--go); border-color: var(--go); color: var(--go-ink); font-weight: 600; }
    button:focus-visible, summary:focus-visible { outline: 2px solid var(--fix); outline-offset: 1px; }
    label { display: flex; gap: 6px; align-items: center; }
  `;
  const el = (tag, props = {}, ...kids) => { const n = Object.assign(document.createElement(tag), props); n.append(...kids.filter((k) => k !== null && k !== undefined)); return n; };
  const short = (s, n = 110) => (s = String(s || ""), s.length > n ? s.slice(0, n - 1) + "…" : s);

  // The page can read text in here by searching or selecting it (window.find, getSelection), even in a closed shadow root.
  // It cannot do that with text drawn by CSS, so everything about the person is drawn that way.
  const drawn = (tag, text, cls = "") => { const n = el(tag, { className: `drawn ${cls}` }); n.dataset.t = text; return n; };

  // A page can fade this panel out or cover it and lure a click onto it. Consent counts only when its words and button could be seen.
  const clear = new Map();
  const sight = new IntersectionObserver((list) => { for (const e of list) if (clear.has(e.target)) clear.set(e.target, e.isVisible ? clear.get(e.target) || performance.now() : 0); }, { trackVisibility: true, delay: 100, threshold: [0, 1] });
  const watchSight = (...nodes) => { sight.disconnect(); clear.clear(); for (const n of nodes) { clear.set(n, 0); sight.observe(n); } };
  const inSight = () => [...clear.values()].every((since) => since && performance.now() - since > 300);

  function row(item, text) {
    const b = el("button", { type: "button", title: "Show on the page" }, drawn("span", short(item.label)), text);
    b.onclick = () => send({ do: "show", id: item.id });
    return el("li", {}, b);
  }
  const section = (cls, title, items, text) => items.length ? el("section", { className: cls }, el("h2", { textContent: `${title} (${items.length})` }), el("ul", {}, ...items.map((i) => row(i, text(i))))) : null;
  const fold = (title, items, text) => items.length ? el("details", {}, el("summary", { textContent: `${title} (${items.length})` }), el("ul", {}, ...items.map((i) => row(i, text(i))))) : null;
  const button = (label, act, main) => { const b = el("button", { type: "button", className: main ? "btn main" : "btn", textContent: label }); b.onclick = act; return b; };

  function draw() {
    const s = last;
    if (!host?.isConnected) {
      host = el("div", { id: "jaf-panel" });
      root = host.attachShadow({ mode: "closed" });
      document.documentElement.append(host);
    }
    const of = (state) => (s.items || []).filter((i) => i.state === state);
    const need = of("ask"), fixed = of("fixed"), check = of("check"), filled = of("filled"), blank = of("optional");
    const top = el("header", {}, el("b", { textContent: `Autofill: ${s.site}` }),
      Object.assign(el("button", { type: "button", className: "icon", textContent: open ? "–" : "+" }), { ariaLabel: open ? "Minimize" : "Expand", onclick: () => { open = !open; draw(); } }),
      Object.assign(el("button", { type: "button", className: "icon", textContent: "×" }), { ariaLabel: "Close", onclick: () => { closed = true; host.remove(); } }));
    const body = el("div", { className: "body" }), foot = el("footer");
    if (s.phase === "setup") {
      body.append(el("p", { textContent: "Load your profile file once, and I can fill in applications like this one." }));
      foot.append(button("Open settings", () => chrome.runtime.sendMessage({ type: "options" }), true));
    } else if (s.phase === "offer") {
      const words = el("p", { textContent: s.framed ? `A form that ${s.host} placed inside this page looks like a job application. I have not filled in that site before.` : `This looks like a job application on ${s.host}, a site I have not filled in before.` });
      const more = el("p", { className: "soft", textContent: `Filling it in gives ${s.host} your resume and details${s.once ? "." : ", and I start by myself there next time. You can undo that in settings."}` });
      const go = button("Fill this application", (e) => {
        if (!e.isTrusted) return;
        if (!inSight()) { more.textContent = "Something on this page covers this panel. Close it or scroll, then press again."; return; }
        send({ do: "fill", always: true });
      }, true);
      body.append(words, more);
      foot.append(go);
      watchSight(words, go);
    } else if (s.phase === "waiting") {
      body.append(el("p", { textContent: "I found the application form. I start when you scroll to it." }));
      foot.append(button("Fill now", () => send({ do: "fill" }), true));
    } else {
      body.append(el("p", { role: "status", textContent: s.message || "" }));
      const parts = [
        section("need", "Needs you", need, (i) => drawn("span", i.why || "", "soft")),
        section("fix", "Corrected", fixed, (i) => el("span", {}, drawn("s", short(i.was, 60)), " ", drawn("i", short(i.now, 90)))),
        section("", "Please check", check, (i) => drawn("span", short(i.now), "soft")),
        fold("Filled in", filled, (i) => drawn("span", short(i.now), "soft")),
        fold("Optional, left blank", blank, (i) => drawn("span", i.why || "", "soft")),
      ];
      body.append(...parts.filter(Boolean));
      if (s.phase === "done") {
        foot.append(button("Fill again", () => send({ do: "fill" })));
        const keep = button("Remember my answers", async () => { const n = await send({ do: "remember" }); keep.textContent = n ? `Saved ${n}` : "Nothing new to save"; });
        const copy = button("Copy report", async () => { const t = await send({ do: "report" }); try { await navigator.clipboard.writeText(t); copy.textContent = "Copied"; } catch { copy.textContent = "Copy failed"; } });
        foot.append(keep, copy);
      }
    }
    const card = el("div", { className: "card" }, top, ...(open ? [body, ...(foot.childNodes.length ? [foot] : [])] : []));
    card.setAttribute("role", "region"); card.setAttribute("aria-label", "Application Autofill");
    const scroll = root.querySelector(".body")?.scrollTop || 0;
    root.replaceChildren(el("style", { textContent: CSS }), card);
    if (open) body.scrollTop = scroll;
  }

  JAF.panel = {
    last: () => last,
    show(status, sender) {
      if (closed) return;
      if (last && last.frame !== status.frame && (last.items?.length || 0) > (status.items?.length || 0) && last.phase !== "offer") return;
      // A form in a frame, such as an ad, must not take over the panel from the page's own form or one being filled in.
      if (last && last.frame !== status.frame && status.phase === "offer" && status.framed && (!last.framed || last.phase === "working" || last.items?.length)) return;
      last = status; send = sender; draw();
    },
  };
})();
