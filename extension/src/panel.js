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

  function row(item, text) {
    const b = el("button", { type: "button", title: "Show on the page" }, el("span", { textContent: short(item.label) }), text);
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
      foot.append(button("Open settings", () => send({ do: "options" }), true));
    } else if (s.phase === "offer") {
      body.append(el("p", { textContent: "This looks like a job application on a site I have not filled in before." }), el("p", { className: "soft", textContent: "Filling it in sends your resume and details to this page." }));
      foot.append(button("Fill this application", () => send({ do: "fill", always: true }), true));
    } else if (s.phase === "waiting") {
      body.append(el("p", { textContent: "I found the application form. I start when you scroll to it." }));
      foot.append(button("Fill now", () => send({ do: "fill" }), true));
    } else {
      body.append(el("p", { role: "status", textContent: s.message || "" }));
      const parts = [
        section("need", "Needs you", need, (i) => el("span", { className: "soft", textContent: i.why || "" })),
        section("fix", "Corrected", fixed, (i) => el("span", {}, el("s", { textContent: short(i.was, 60) }), ` ${short(i.now, 90)}`)),
        section("", "Please check", check, (i) => el("span", { className: "soft", textContent: short(i.now) })),
        fold("Filled in", filled, (i) => el("span", { className: "soft", textContent: short(i.now) })),
        fold("Optional, left blank", blank, (i) => el("span", { className: "soft", textContent: i.why || "" })),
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
    hide() { host?.remove(); last = null; },
    show(status, sender) {
      if (status.phase === "left") { if (last?.frame === status.frame) this.hide(); return; }
      if (closed) return;
      if (last && last.frame !== status.frame && (last.items?.length || 0) > (status.items?.length || 0) && last.phase !== "offer") return;
      last = status; send = sender; draw();
    },
  };
})();
