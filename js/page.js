/* page.js: Research, About and Contact. Every block in <main> becomes a rock in the river. */
(function () {
"use strict";
for (const e of document.querySelectorAll("main.page > :not(.photos):not(.figs):not(.pair):not(.doors), .pair > *, .doors > *, .photos > *, .figs > *")) e.dataset.rock = "";
if (window.ABOUT !== undefined) {                       // only with: python build.py --edit
  const d = document.createElement("details"), t = document.createElement("textarea"), s = document.createElement("summary"), b = document.createElement("button"), n = document.createElement("p");
  d.className = "form wide"; d.dataset.rock = ""; d.style.maxWidth = "820px"; d.open = !window.ABOUT.trim();
  s.textContent = "Edit this page"; t.rows = 16; t.value = window.ABOUT; t.setAttribute("aria-label", "Text of the page"); b.type = "button"; b.textContent = "Save"; n.className = "status";
  const lines = Object.entries(window.INVITES).map(([k, v]) => { const l = document.createElement("label"), i = document.createElement("input"); l.textContent = "Message under " + k; i.value = v; i.dataset.k = k; l.append(i); return l; });
  t.placeholder = "Leave a blank line between paragraphs.\n\n# A heading starts a new box\n\n[photo.jpg] Caption for a picture in your About folder\n\n[cv.pdf] My CV\n\nWeb addresses become links.";
  b.onclick = async () => {
    n.textContent = "Saving";
    try {
      const r = await fetch("/about", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ text: t.value, invites: Object.fromEntries(lines.map(l => [l.lastChild.dataset.k, l.lastChild.value])) }) });
      if (r.ok) location.reload(); else n.textContent = (await r.json()).error;
    } catch (e) { n.textContent = "Not saved: the build.py window was closed"; }
  };
  d.append(s, t, ...lines, b, n); document.querySelector("main h1").after(d);
}
if (window.PAGE) inPlace();                             // only with: python build.py --edit

// Click any text and type. Saves by itself when you click away.
function inPlace() {
  const main = document.querySelector("main"), bar = document.createElement("div"), note = document.createElement("span"), add = document.createElement("button");
  bar.className = "editbar"; note.setAttribute("role", "status"); note.textContent = "Click any text to edit it. It saves when you click away.";
  add.type = "button"; add.textContent = "Add a box"; bar.append(note, add); document.body.append(bar);
  const KEEP = { P: 1, H2: 1, A: 1, I: 1, EM: 1, B: 1, STRONG: 1, SUB: 1, SUP: 1, UL: 1, OL: 1, LI: 1, BR: 1, DL: 1, DT: 1, DD: 1 }, BLOCK = /^(P|H2|UL|OL|LI|DL|DT|DD)$/;
  const esc = t => t.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
  const link = t => esc(t).replace(/https?:\/\/[^\s<]*[^\s<.,;:!?)]/g, u => `<a href="${u.replace(/"/g, "%22")}">${u}</a>`);
  function clean(node, inLink) {
    let out = "";
    for (const c of node.childNodes) {
      if (c.nodeType === 3) out += inLink ? esc(c.data) : link(c.data);
      if (c.nodeType !== 1) continue;
      const tag = c.tagName === "DIV" ? "P" : c.tagName, inner = clean(c, inLink || tag === "A");
      if (!KEEP[tag]) { out += inner; continue; }
      if (tag === "BR") { out += "<br>"; continue; }
      if (!inner.replace(/<br>|&nbsp;|\s/g, "")) continue;
      const at = (tag === "A" ? ` href="${esc(c.getAttribute("href") || "").replace(/"/g, "&quot;")}"` : "") + (c.classList.contains("meta") ? ' class="meta"' : "");
      out += (BLOCK.test(tag) ? "\n  " : "") + `<${tag.toLowerCase()}${at}>${inner.trim() === inner || !BLOCK.test(tag) ? inner : inner.trim()}</${tag.toLowerCase()}>`;
    }
    return out;
  }
  let spot = 0;                                          // the box that new pictures go beside
  const change = async (what, said) => {
    await save(); note.textContent = "Saving";
    try {
      const r = await fetch("/page", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ page: window.PAGE, ...what }) });
      if (r.ok) { sessionStorage.setItem("at", scrollY); location.reload(); } else note.textContent = (await r.json()).error;
    } catch (e) { note.textContent = "Not saved: the black window was closed. Open Edit site again."; }
  };
  if (window.PAGE === "research") {
    const pick = document.createElement("select"); pick.setAttribute("aria-label", "Add a picture beside the box you last clicked");
    for (const t of [window.SPARE.length ? "Add a picture" : "No new pictures in Research", ...window.SPARE]) pick.add(new Option(t, t));
    pick.onchange = () => { if (pick.selectedIndex) change({ add: { name: pick.value, after: spot } }); };
    bar.append(pick);
    for (const f of main.querySelectorAll("figure[data-fig]")) {
      const x = document.createElement("button"); x.type = "button"; x.className = "unfig"; x.textContent = "Remove picture"; x.onclick = () => change({ remove: f.dataset.fig }); f.append(x);
    }
  }
  const back = sessionStorage.getItem("at"); if (back) { sessionStorage.removeItem("at"); setTimeout(() => scrollTo(0, +back), 60); }
  const boxes = [...main.querySelectorAll(":scope > section")], dirty = new Set();
  async function save() {
    if (!dirty.size) return;
    const sections = {}, captions = {};
    for (const e of dirty) if (e.tagName === "FIGCAPTION") captions[e.parentNode.dataset.fig] = e.textContent; else sections[boxes.indexOf(e)] = clean(e);
    dirty.clear(); note.textContent = "Saving";
    try {
      const r = await fetch("/page", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ page: window.PAGE, sections, captions }) });
      note.textContent = r.ok ? "Saved" : (await r.json()).error;
    } catch (e) { note.textContent = "Not saved: the black window was closed. Open Edit site again."; }
  }
  function ready(e) {
    e.contentEditable = "true"; e.spellcheck = true; e.classList.add("editable");
    e.addEventListener("input", () => { dirty.add(e); note.textContent = "Not saved yet"; });
    e.addEventListener("blur", save);
    e.addEventListener("focus", () => { const i = boxes.indexOf(e); if (i >= 0) spot = i; });
    e.addEventListener("paste", v => { v.preventDefault(); document.execCommand("insertText", false, v.clipboardData.getData("text/plain")); });
  }
  document.execCommand("defaultParagraphSeparator", false, "p");
  boxes.forEach(ready); main.querySelectorAll("figcaption").forEach(ready);
  main.addEventListener("click", v => { if (v.target.closest("a")) v.preventDefault(); });
  addEventListener("keydown", v => { if ((v.ctrlKey || v.metaKey) && v.key === "s") { v.preventDefault(); save(); } });
  addEventListener("beforeunload", v => { if (dirty.size) v.preventDefault(); });
  add.onclick = () => {
    const s = document.createElement("section"); s.innerHTML = "<h2>New title</h2><p>Write here. To remove this box, delete all its text.</p>"; s.dataset.rock = "";
    main.append(s); boxes.push(s); ready(s); dirty.add(s); s.scrollIntoView({ block: "center" }); s.focus(); save();
  };
}
// A picture beside text: scale it, uncropped, until it is exactly as tall as the text box
function level() {
  for (const p of document.querySelectorAll(".pair")) {
    const [text, fig] = p.children, ar = parseFloat(fig.style.getPropertyValue("--ar"));
    text.style.width = fig.style.width = "";
    if (innerWidth < 761) continue;
    const L = Math.min(p.clientWidth, 1180), gap = 40;
    let w = 160;
    for (; w < L * .55; w += 2) { text.style.width = L - gap - w + "px"; if (w / ar >= text.offsetHeight) break; }
    fig.style.width = Math.min(w, text.offsetHeight * ar) + "px";
  }
  River.refresh();
}
level(); addEventListener("resize", level); if (document.fonts) document.fonts.ready.then(level);
const b = document.getElementById("pause");
if (River.still) b.hidden = true;
b.onclick = () => { River.pause(!River.paused); b.textContent = River.paused ? "Let the river run" : "Pause the river"; };
River.set({ speed: 44, turb: .7, scale: 1.3, orbit: 0, calm: .35 });   // quieter water behind reading
River.start(document.getElementById("river"));
})();
