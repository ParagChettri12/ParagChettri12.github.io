/* art.js: packs the pictures and handles moving between views.
 * Views: "#" the collections, "#cosmos" one collection, "#p-<id>" one picture. */
(function () {
"use strict";
const { art, branches, genres, works, img, src, edit } = window.ART;
const $ = id => document.getElementById(id), view = $("view"), viewer = $("viewer");
const byId = Object.fromEntries(works.map(w => [w.id, w]));
// An entry is one picture, or a series of them sharing one slider
const entries = [], entryOf = {};
for (const w of works) {
  const key = w.series && w.genre + "/" + w.series;
  let e = key && entries.find(e => e.key === key);
  if (!e) entries.push(e = { key, genre: w.genre, frames: [] });
  e.frames.push(w); entryOf[w.id] = e;
}
// A frame without its own words borrows the first ones written in its series
const words = (w, k) => w[k] || (entryOf[w.id].frames.find(f => f[k]) || {})[k] || "";
const DEFAULT = { speed: 64, turb: 1, scale: 1.1, orbit: 0 };
let here = null, items = [], lastFocus = null, inView = null;

const name = w => words(w, "title") || w.file || "Untitled";
function el(tag, cls, text) { const e = document.createElement(tag); if (cls) e.className = cls; if (text) e.textContent = text; return e; }
function rock(e) { e.dataset.rock = ""; return e; }

// Text with web addresses turned into links
function linked(e, text) {
  let at = 0;
  for (const m of text.matchAll(/https?:\/\/[^\s<>"]+/g)) {
    const u = m[0].replace(/[.,;:!?)\]'’”]+$/, ""), a = el("a", "", u);
    a.href = u; a.target = "_blank"; a.rel = "noopener";
    e.append(text.slice(at, m.index), a); at = m.index + u.length;
  }
  e.append(text.slice(at)); return e;
}

function image(w, eager, over) {
  const im = el("img", over ? "over" : ""); im.width = w.w; im.height = w.h; im.decoding = "async"; im.draggable = false;
  im.loading = eager ? "eager" : "lazy"; im.alt = name(w);
  if (src) im.src = src[w.id];
  else { im.sizes = "50vw"; im.srcset = w.sizes.map(([s, px]) => `${img}${w.id}-${s}.webp ${px}w`).join(", "); im.src = `${img}${w.id}-${w.sizes[0][0]}.webp`; }
  return im;
}
function sayCaption(c, w) {
  const t = words(w, "title"), y = words(w, "year"), d = words(w, "description");
  c.replaceChildren();
  if (t) { c.append(t); if (y) c.append(" ", el("i", "", y)); } else c.append(el("i", "", w.file || "Untitled"));
  if (d) c.append(linked(el("span", "desc"), d));
}

/* ---- a series: frames stacked in one place, blended by a slider ---- */
function stack(e, eager, start, changed) {
  const pic = el("span", "pic"), ims = e.frames.map((w, i) => image(w, eager, i > 0));
  pic.append(...ims);
  if (ims.length === 1) return { pic };
  const bar = el("span", "slide"), range = el("input"), n = ims.length;
  range.type = "range"; range.min = 0; range.max = n - 1; range.step = .01; range.value = start || 0;
  range.setAttribute("aria-label", "Move through the series");
  let shown = -1;
  const blend = () => {
    const v = +range.value, i = Math.min(Math.floor(v), n - 1), f = v - i, near = Math.round(v);
    ims.forEach((im, k) => { im.style.opacity = k === i ? Math.min(1, 2 - 2 * f) : k === i + 1 ? f : 0; });
    range.setAttribute("aria-valuetext", near + 1 + " of " + n);
    if (near !== shown) { shown = near; changed(e.frames[near]); }
  };
  const snap = () => { range.value = Math.round(range.value); blend(); };
  range.addEventListener("input", blend); range.addEventListener("change", snap);
  range.addEventListener("keydown", k => {
    const d = { ArrowRight: 1, ArrowUp: 1, ArrowLeft: -1, ArrowDown: -1 }[k.key];
    if (d) { k.preventDefault(); k.stopPropagation(); range.value = Math.round(range.value) + d; blend(); }
  });
  const marks = el("span", "marks"); ims.forEach(() => marks.append(el("i")));
  bar.append(marks, range);
  return { pic, bar, blend };
}
function piece(e, eager) {
  const box = rock(el("div", "piece")), a = el("a"), w = e.frames[0], cap = el("span", "cap"); sayCaption(cap, w);
  const s = stack(e, eager, 0, f => { a.href = "#p-" + f.id; a.setAttribute("aria-label", "Open " + name(f)); sayCaption(cap, f); });
  a.href = "#p-" + w.id; a.setAttribute("aria-label", "Open " + name(w));
  a.append(s.pic); box.append(a);
  if (s.bar) { box.append(s.bar); s.blend(); }
  box.append(cap); view.append(box);
  return { el: box, ar: w.w / w.h, size: w.size, side: w.side };
}

/* ---- packing ----
 * Pictures keep their order and fill each row from edge to edge. Every picture has a
 * height it would like; the row breaks are chosen so that, over the whole page, rows
 * come closest to those heights with the least empty space. To make everything bigger
 * or smaller, change BIG. To widen the streams between pictures, change GAP. */
const BIG = 1, GAP = .03;
let W, edge, gap, zoom = 1;
function put(e, x, y, w) {
  e.style.left = x + "px"; e.style.top = y + "px"; e.style.width = w ? w + "px" : "";
  if (w) for (const im of e.querySelectorAll("img")) im.sizes = Math.ceil(w) + "px";
  return y + e.offsetHeight;
}
function wish(it, L) {
  const n = parseFloat(it.size), h = BIG * zoom * Math.min(L * (L < W * .6 ? .85 : .6), innerHeight * .98, L * .72 / it.ar);
  return n ? L * n / 100 / it.ar : h * ({ small: .62, large: 1.4 }[it.size] || 1);
}
const alone = it => it.size === "full" || it.side === "center";
function rowOf(row, L) {
  const free = L - gap * (row.length - 1), sum = row.reduce((s, it) => s + it.ar, 0), want = row.map(it => wish(it, L));
  if (row.length === 1 && alone(row[0])) return { h: Math.min(L, row[0].size === "full" ? innerHeight * 1.15 * row[0].ar : want[0] * row[0].ar) / row[0].ar, cost: 0 };
  const h = Math.min(free / sum, Math.min(...want) * 1.5), empty = 1 - h * sum / free;
  return { h, cost: want.reduce((s, d, i) => s + Math.log(h / d) ** 2 * (h < d ? 1.6 : 1) * (row[i].size ? 25 : 1), 0) + 7 * empty };
}
function pack(list, x0, L, y) {
  const n = list.length, best = [{ cost: 0 }];
  for (let j = 1; j <= n; j++) {
    best[j] = { cost: Infinity };
    for (let i = j - 1; i >= Math.max(0, j - 8); i--) {
      const row = list.slice(i, j);
      if (row.length > 1 && row.some(alone)) break;
      const r = rowOf(row, L), cost = best[i].cost + r.cost;
      if (cost < best[j].cost) best[j] = { cost, from: i, h: r.h };
    }
  }
  const rows = [];
  for (let j = n; j > 0; j = best[j].from) rows.unshift([list.slice(best[j].from, j), best[j].h]);
  for (const [row, h] of rows) {
    const at = { left: 0, right: 2 }; row.sort((a, b) => (at[a.side] ?? 1) - (at[b.side] ?? 1));
    const spare = L - gap * (row.length - 1) - row.reduce((s, it) => s + it.ar * h, 0);
    let x = x0 + (row.length > 1 ? 0 : { left: 0, right: spare }[row[0].side] ?? spare / 2), end = y;
    for (const it of row) { end = Math.max(end, put(it.el, x, y, it.ar * h)); x += it.ar * h + gap + (row.length > 1 ? spare / (row.length - 1) : 0); }
    y = end + gap;
  }
  return y;
}
function layPhone(list, y) {
  for (const it of list) {
    const L = W - 2 * edge, w = Math.min(L * (it.size === "small" ? .7 : 1), innerHeight * 1.05 * it.ar);
    y = put(it.el, { left: edge, right: W - edge - w }[it.side] ?? (W - w) / 2, y, w) + 34;
  }
  return y;
}
function layDescent(list, y) {
  list.forEach((it, i) => {
    const right = it.side ? it.side === "right" : i % 2, L = W - 2 * edge, w = Math.min(L * .64, it.size ? wish(it, L) * it.ar : Math.min(L * .56, innerHeight * .96 * it.ar));
    const x = right ? W - edge - w : edge, end = put(it.el, x, y, w), room = L - w - gap, s = it.words;
    s.style.width = "max-content"; s.style.maxWidth = Math.min(room, 620) + "px";
    const top = y + Math.max(0, (w / it.ar - s.offsetHeight) / 2);
    s.style.top = top + "px"; s.style.left = (right ? x - gap - s.offsetWidth : x + w + gap) + "px";
    y = Math.max(end, top + s.offsetHeight) + gap;
  });
  return y;
}

function layout() {
  if (!here) return;
  W = view.clientWidth; edge = Math.max(16, Math.min(60, W * .035)); gap = Math.max(26, W * GAP);
  const phone = W < 760, L = W - 2 * edge; let y = 10;
  if (here.banner) {      // the picture beside the title takes all the room to its right
    const b = here.banner, x = phone ? edge : edge + here.head.offsetWidth + gap * 1.4, top = y;
    if (phone) y = put(here.head, edge, y) + gap * .7;
    const w = Math.min(W - edge - x, innerHeight * .55 * b.ar), tall = w / b.ar;
    const end = put(b.el, W - edge - w, y, w);
    y = Math.max(end, phone ? 0 : put(here.head, edge, top + Math.max(0, (tall - here.head.offsetHeight) / 2))) + gap * .7;
  } else y = put(here.head, edge, y) + gap * .7;
  if (here.intro) y = put(here.intro, edge, y, Math.min(L, 760)) + gap;
  if (here.kind === "index") {
    const half = L / 2 - gap * .9, top = y; let low = y;
    // Two halves of equal height: try each a little bigger and smaller, keep the closest match
    let zooms = [1, 1];
    if (!phone && here.halves.length > 1) {
      const tries = [1, 1.12, .9, 1.25, .8, 1.4, .7, 1.6, .6], H = here.halves.slice(0, 2).map(b => {
        const y0 = put(b.head, edge, 0, half);
        return tries.map(z => { zoom = z; const h = y0 + pack(b.items, edge, half, 0); zoom = 1; return h; });
      });
      let least = Infinity;
      tries.forEach((p, i) => tries.forEach((q, j) => {
        const c = Math.abs(H[0][i] - H[1][j]) / Math.max(H[0][i], H[1][j]) + .1 * (Math.abs(Math.log(p)) + Math.abs(Math.log(q)));
        if (c < least) { least = c; zooms = [p, q]; }
      }));
    }
    here.halves.slice(0, 2).forEach((b, i) => {
      zoom = zooms[i];
      const x = phone || !i ? edge : W - edge - half, w = phone ? L : half;
      let at = put(b.head, x, phone ? low : top, w) + gap * .8;
      at = phone ? layPhone(b.items, at) : pack(b.items, x, w, at);
      if (phone && !i) at = put(here.line, edge, at, L) + gap;
      low = phone ? at : Math.max(low, at);
    });
    here.line.style.height = "";
    if (!phone) { put(here.line, W / 2 - 1.5, top, 3); here.line.style.height = low - top - gap + "px"; }
    zoom = 1; y = low;
    for (const b of here.halves.slice(2)) {      // a third kind of work: full width, below the two halves
      y = put(b.head, edge, y + gap * .4, L) + gap * .8;
      const few = b.more && phone ? b.items.slice(0, 4) : b.items;
      b.items.forEach((it, i) => { it.el.hidden = i >= few.length; });
      zoom = b.more ? .7 : 1; y = phone ? layPhone(few, y) : pack(few, edge, L, y); zoom = 1;
      if (b.more) y = put(b.more, Math.max(edge, (W - b.more.offsetWidth) / 2), y) + gap;
    }
    for (const p of here.pending) y = put(p, edge, y + gap * .4, L) + gap;
  } else if (here.genre.layout === "descent" && !phone) y = layDescent(items, y);
  else { zoom = items.length > 40 ? .7 : 1; y = phone ? layPhone(items, y) : pack(items, edge, L, y); zoom = 1; }   // a big collection sits a little closer
  if (here.next) y = put(here.next, Math.max(edge, (W - here.next.offsetWidth) / 2), y + gap * .5) + 10;
  view.style.height = y + "px";
  River.refresh();
}

/* ---- views ---- */
const intro = text => linked(el("p", "intro"), text);
function open(genre) {
  view.replaceChildren(); items = [];
  if (!genre) {
    const h = rock(el("h1", "", "Art")); view.append(h);
    here = { kind: "index", head: h, line: rock(el("div", "line")), halves: [], pending: [] };
    const lead = byId[art.banner] && entryOf[art.banner];
    if (lead) here.banner = piece(lead, true);
    if (art.intro || edit) {
      here.intro = rock(el("div")); if (art.intro) here.intro.append(intro(art.intro));
      if (edit) here.intro.append(form("art", art, "Write the introduction to your art", [["intro", "Introduction", "long"],
        ["banner", "Picture beside the title", [["none", "none"], ...works.map(w => [w.id, name(w)])]]]));
      view.append(here.intro);
    }
    for (const b of branches) {
      const head = rock(el(b.pending ? "section" : "div", b.pending ? "pending" : "half"));
      head.append(el("h2", "", b.label));
      if (b.subtitle) head.append(el("p", "sub", b.subtitle));
      if (b.intro) head.append(intro(b.intro));
      if (b.pending) head.append(el("p", "status", b.pending));
      if (edit) head.append(form(b.id, b, "Write about " + b.label.toLowerCase(), [["label", "Name"], ["subtitle", "Subtitle"], ["intro", "Introduction", "long"]]));
      view.append(head);
      if (b.pending) { here.pending.push(head); continue; }
      const own = genres.filter(g => g.branch === b.id), all = entries.filter(e => own[0] && e.genre === own[0].id);
      if (here.halves.length > 1 && own.length === 1) {   // one collection, full width: show the pieces themselves
        const more = rock(el("a", "next")); more.href = "#" + own[0].id;
        more.append(el("h2", "", "See all " + all.length + " pieces"));
        here.halves.push({ head, more, items: all.filter(e => e !== lead).slice(0, 8).map(e => piece(e, false)) }); view.append(more); continue;
      }
      const list = own.map(g => {
        const w = byId[g.cover], box = rock(el("div", "piece genre")), n = entries.filter(x => x.genre === g.id).length;
        const a = el("a"), pic = el("span", "pic"); a.href = "#" + g.id;
        pic.append(image(w, true)); a.append(pic, el("h2", "", g.label)); box.append(a, el("span", "cap", n + (n === 1 ? " piece" : " pieces")));
        if (g.intro) box.append(linked(el("p", "desc"), g.intro));
        if (edit) box.append(genreForm(g));
        view.append(box); return { el: box, ar: w.w / w.h, size: g.size, side: g.side };
      });
      here.halves.push({ head, items: list });
    }
    view.append(here.line);
    document.title = document.title.replace(/^.*(Art by)/, "$1");
  } else {
    const h = rock(el("h1", genre.label.length > 11 ? "long" : "", genre.label)); view.append(h);
    here = { kind: "genre", genre, head: h };
    if (genre.intro || edit) {
      here.intro = rock(el("div")); if (genre.intro) here.intro.append(intro(genre.intro));
      if (edit) here.intro.append(genreForm(genre));
      view.append(here.intro);
    }
    entries.filter(e => e.genre === genre.id).forEach((e, i) => {
      const it = piece(e, i < 4), w = e.frames[0];
      if (genre.layout === "descent") {
        const d = e.frames.map(f => f.description).find(Boolean);
        it.words = rock(el("div", "side")); it.words.append(el("h2", "", name(w)));
        if (words(w, "year")) it.words.append(el("p", "", words(w, "year")));
        if (d) it.words.append(linked(el("p"), d));
        view.append(it.words); it.el.classList.add("named");
      }
      items.push(it);
    });
    const nx = genres[(genres.indexOf(genre) + 1) % genres.length], a = rock(el("a", "next"));
    a.href = "#" + nx.id; a.append(el("span", "cap", "Next, " + branches.find(b => b.id === nx.branch).label.toLowerCase()), el("h2", "", nx.label));
    view.append(a); here.next = a;
    document.title = genre.label + " | " + document.title.replace(/^.*(Art by)/, "$1");
  }
  River.set(genre ? genre.flow : DEFAULT);
  layout();
}

function showPiece(w) {
  if (!viewer.open) { lastFocus = document.activeElement; viewer.showModal(); document.documentElement.classList.add("viewing"); }
  inView = w;
  const e = entryOf[w.id], s = stack(e, true, e.frames.indexOf(w), f => { inView = f; history.replaceState(null, "", "#p-" + f.id); say(f); });
  for (const im of s.pic.children) im.sizes = `min(94vw, ${Math.round(94 * w.w / w.h)}vh)`;
  if (!src) s.pic.style.background = `#000 url(${img}${w.id}-${w.sizes[0][0]}.webp) center/100% 100%`;   // shows at once, then sharpens
  $("stage").replaceChildren(s.pic, ...(s.bar ? [s.bar] : [])); rock($("stage"));
  if (s.blend) s.blend(); else say(w);
  River.scope(viewer); River.set({ calm: 1, orbit: .6 });
}
function say(w) {
  const d = words(w, "description");
  viewer.classList.toggle("wordy", !!(d || edit));
  if (edit) return editor(w);
  $("big-title").textContent = name(w); $("big-year").textContent = words(w, "year");
  $("big-text").replaceChildren(); linked($("big-text"), d);
}

/* ---- typing words and choosing sizes, only with: python build.py --edit ---- */
let changed = false, moved = false, saving = null;
async function send(where, what, note) {
  note.textContent = "Saving";
  try {
    const r = await (saving = fetch(where, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(what) }));
    note.textContent = r.ok ? "Saved" : (await r.json()).error; return r.ok;
  } catch (e) { note.textContent = "Not saved: the build.py window was closed"; }
}
const SIZES = [["", "auto"], ["small", "small"], ["large", "large"], ["full", "full"]], SIDES = [["", "auto"], ["left", "left"], ["center", "center"], ["right", "right"]];
function field(label, value, kind, done) {
  const l = el("label", "", label), f = el(Array.isArray(kind) ? "select" : kind === "long" ? "textarea" : "input");
  if (Array.isArray(kind)) for (const [v, t] of kind.some(o => o[0] === value) ? kind : [...kind, [value, value]]) { const o = el("option", "", t); o.value = v; f.append(o); }
  if (kind === "long") f.rows = 7;
  f.value = value || ""; f.addEventListener("change", () => done(f.value.trim())); l.append(f); return l;
}
function form(id, target, title, fields) {
  const d = el("details", "form"), note = el("p", "status"); note.setAttribute("role", "status");
  d.append(el("summary", "", title));
  for (const [k, label, kind] of fields) d.append(field(label, target[k], kind, async v => {
    target[k] = v; if (await send("/section", { id, [k]: v }, note)) d.dataset.changed = k === "order" ? "order" : d.dataset.changed || "yes";
  }));
  const b = el("button", "", "Show changes"); b.type = "button";
  b.onclick = () => Promise.resolve(saving).finally(() => { spotted = scrollY; if (d.dataset.changed === "order") location.reload(); else { open(here.genre || null); scrollTo(0, spotted); } });
  d.append(b, note); d.addEventListener("toggle", layout); return d;
}
let spotted = 0;
function genreForm(g) {
  return form(g.id, g, "Edit " + g.label, [["label", "Name"], ["intro", "Introduction", "long"],
    ["cover", "Cover picture", works.filter(w => w.genre === g.id).map(w => [w.id, name(w)])], ["size", "Size on the art page", SIZES], ["side", "Side", SIDES], ["order", "Order"]]);
}
function editor(w) {
  const cap = viewer.querySelector("figcaption"), note = el("p", "status", w.file); note.setAttribute("role", "status");
  const lead = entryOf[w.id].frames[0], row = el("div", "row"), set = (t, k) => v => { t[k] = v; changed = true; if (k === "order" || k === "year") moved = true; send("/save", t, note); };
  row.append(field("Size", lead.size, SIZES, set(lead, "size")), field("Side", lead.side, SIDES, set(lead, "side")), field("Order", lead.order, "", set(lead, "order")));
  cap.replaceChildren(field("Title", w.title, "", set(w, "title")), field("Year", w.year, "", set(w, "year")), field("Description", w.description, "long", set(w, "description")), row, note);
}
function hidePiece() {
  if (document.activeElement && viewer.contains(document.activeElement)) document.activeElement.blur();
  if (moved) { moved = false; Promise.resolve(saving).finally(() => location.reload()); return; }   // new order comes from the file
  if (changed) { changed = false; const y = scrollY; open(here.genre || null); scrollTo(0, y); }
  inView = null; document.documentElement.classList.remove("viewing");
  if (viewer.open) viewer.close();
  River.scope(null); River.set({ calm: 0, ...(here.genre ? here.genre.flow : DEFAULT) });
  if (lastFocus && lastFocus.isConnected) lastFocus.focus({ preventScroll: true });
}
function turn(d) {
  if (viewer.contains(document.activeElement)) document.activeElement.blur();
  const set = entries.filter(e => e.genre === inView.genre);
  const w = set[(set.indexOf(entryOf[inView.id]) + d + set.length) % set.length].frames[0];
  history.replaceState(null, "", "#p-" + w.id); showPiece(w);
}
const spots = {};
function route() {
  const returning = back; back = false;
  const h = location.hash.slice(1), w = h.startsWith("p-") && byId[h.slice(2)];
  if (w) { if (!here) open(genres.find(g => g.id === w.genre)); showPiece(w); return; }
  const g = genres.find(g => g.id === h) || null;
  if (inView) hidePiece();
  if (here && (here.genre || null) === g) return;
  if (here) spots[here.genre ? here.genre.id : ""] = scrollY;
  const first = !here;
  open(g);
  scrollTo(0, returning ? spots[h] || 0 : 0);
  if (!first) view.focus({ preventScroll: true });
  River.jump();
}
let back = false;
addEventListener("popstate", () => { back = !clicked; clicked = false; });
let clicked = false;
document.addEventListener("click", e => { const a = e.target.closest("a[href^='#']"); if (a) { clicked = true; if (a.getAttribute("href") === "#") { e.preventDefault(); clicked = false; if (location.hash) history.pushState(null, "", location.pathname + location.search); route(); } } });
addEventListener("hashchange", route);

function shut() { location.hash = here.genre ? here.genre.id : ""; }
$("close").onclick = shut; $("prev").onclick = () => turn(-1); $("next").onclick = () => turn(1);
viewer.addEventListener("cancel", e => { e.preventDefault(); shut(); });
viewer.addEventListener("click", e => { if (e.target === viewer || e.target.tagName === "FIGURE") shut(); });
addEventListener("keydown", e => { if (/INPUT|TEXTAREA|SELECT/.test(e.target.tagName)) return; if (inView && e.key === "ArrowRight") turn(1); if (inView && e.key === "ArrowLeft") turn(-1); });
document.addEventListener("contextmenu", e => { if (e.target.tagName === "IMG") e.preventDefault(); });

if (River.still) $("pause").hidden = true;
$("pause").onclick = () => { River.pause(!River.paused); $("pause").textContent = River.paused ? "Let the river run" : "Pause the river"; };

let rw = innerWidth, timer;
addEventListener("resize", () => { if (innerWidth === rw) return; rw = innerWidth; clearTimeout(timer); timer = setTimeout(layout, 80); });
history.scrollRestoration = "manual";
route();
River.start($("river"));
if (document.fonts) document.fonts.ready.then(layout);
})();
