// A dropdown that draws "Loading..." as if it were a choice until its server answers, as Greenhouse does for schools and degrees.
// Run: node tests/late-list.test.js
const assert = require("assert");
const { launch, waitDone, show } = require("./harness.js");

const PAGE = `<!doctype html><title>Job Application for Test Intern</title><form>
<label>First Name* <input id="first_name" required></label><label>Last Name* <input id="last_name" required></label><label>Email* <input id="email" required></label>
<label>Resume <input type="file" id="resume"></label>
<div class="select__container"><label id="s-label" for="s">State*</label><div class="select__control"><div class="select__value-container"><input id="s" class="select__input" role="combobox" aria-autocomplete="list" aria-expanded="false" aria-required="true"></div></div><div id="menu"></div></div></form>
<script>
const s = document.getElementById("s"), menu = document.getElementById("menu"), box = document.querySelector(".select__control"); let turn = 0;
const draw = (list, real) => { menu.innerHTML = '<div class="select__menu" role="listbox" id="s-list">' + list.map((t) => '<div class="select__option" role="option">' + t + "</div>").join("") + "</div>"; s.setAttribute("aria-expanded", "true"); s.setAttribute("aria-controls", "s-list");
  if (real) for (const o of menu.querySelectorAll("[role=option]")) o.onclick = () => { s.value = ""; const v = document.createElement("div"); v.className = "select__single-value"; v.textContent = o.textContent; box.firstElementChild.prepend(v); shut(); }; };
const shut = () => { turn++; menu.innerHTML = ""; s.setAttribute("aria-expanded", "false"); s.removeAttribute("aria-controls"); };
const load = () => { const mine = ++turn; draw(["Loading..."]); setTimeout(() => mine === turn && draw(["Ohio", "Texas", "Utah"].filter((t) => t.toLowerCase().includes(s.value.toLowerCase())), true), 3200); };
box.addEventListener("mousedown", () => menu.innerHTML ? shut() : load()); s.addEventListener("input", load); s.addEventListener("blur", () => { s.value = ""; shut(); });
</script>`;

(async () => {
  const { context, close } = await launch();
  try {
    await context.route("**/*", (r) => r.fulfill({ contentType: "text/html", body: PAGE }));
    const page = await context.newPage();
    await page.goto("https://job-boards.greenhouse.io/examplelabs/jobs/1");
    const s = await waitDone(page);
    assert.strictEqual(await page.evaluate(() => document.querySelector(".select__single-value")?.textContent), "Texas", show(s));
    console.log("late list ok");
  } finally { await close(); }
})().catch((e) => { console.error(e); process.exit(1); });
