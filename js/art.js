/* art.js: packs the pictures and handles moving between views.
 * Views: "#" the three kinds of work, "#blender" the albums of one kind,
 * "#cosmos" one album, "#p-<id>" one picture. */
(function () {
"use strict";
const { art, branches, genres, works, img, vid, src, edit } = window.ART;
const $ = id => document.getElementById(id), view = $("view"), viewer = $("viewer");
const byId = Object.fromEntries(works.map(w => [w.id, w]));
// An entry is one picture, or a series of them sharing one slider
const entries = [], entryOf = {};
for (const w of works) {
  const key = w.series && w.genre + "/" + w.series.toLowerCase();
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

const file = (w, s) => `${img}${w.id}-${s}.webp${w.still ? "?" + w.still : ""}`;
function image(w, eager, over) {
  const im = el("img", over ? "over" : ""); im.width = w.w; im.height = w.h; im.decoding = "async"; im.draggable = false;
  im.loading = eager ? "eager" : "lazy"; im.alt = name(w);
  if (src) im.src = src[w.id];
  else { im.sizes = "50vw"; im.srcset = w.sizes.map(([s, px]) => `${file(w, s)} ${px}w`).join(", "); im.src = file(w, w.sizes[0][0]); }
  return im;
}
function sayCaption(c, w) {
  const t = words(w, "title"), y = words(w, "year"), d = words(w, "description");
  c.replaceChildren();
  if (t) { c.append(t); if (y) c.append(" ", el("i", "", y)); } else c.append(el("i", "", w.file || "Untitled"));
  if (d) c.append(linked(el("span", "desc"), d));
}

/* ---- animations: a silent loop in the album while it is on screen, the whole thing when opened ---- */
const clock = s => Math.floor(Math.round(s) / 60) + ":" + String(Math.round(s) % 60).padStart(2, "0");
const seen = new Set();
const eye = new IntersectionObserver(list => { for (const o of list) o.isIntersecting ? seen.add(o.target) : seen.delete(o.target); loops(); }, { threshold: .35 });
function loops() {
  for (const v of view.querySelectorAll("video")) {
    if (seen.has(v) && !inView && !River.still && !River.paused) { if (!v.src) v.src = vid + v.dataset.id + "-loop.mp4" + v.dataset.still; v.play().catch(() => {}); }
    else v.pause();
  }
}
function film(w, attrs) {
  const v = el("video"); v.playsInline = true; v.width = w.w; v.height = w.h; v.disablePictureInPicture = true;
  v.setAttribute("controlslist", "nodownload"); return Object.assign(v, attrs);
}
function preview(w) {
  const v = film(w, { muted: true, loop: true, preload: "none", className: "over" });
  v.dataset.id = w.id; v.dataset.still = w.still ? "?" + w.still : ""; v.tabIndex = -1; v.setAttribute("aria-hidden", "true");
  v.addEventListener("playing", () => v.classList.add("on")); eye.observe(v); return v;
}
function player(w) {
  const pic = el("span", "pic"), v = film(w, { controls: true, loop: !w.sound, poster: src ? src[w.id] : file(w, w.sizes[w.sizes.length - 1][0]) });
  v.setAttribute("aria-label", name(w)); v.src = vid + w.id + ".mp4"; v.style.setProperty("--ar", w.w / w.h);
  pic.append(v); v.play().catch(() => {});   // if the browser wants a tap first, the controls are there
  return { pic };
}

/* ---- a series: frames stacked in one place, blended by a slider ---- */
function stack(e, eager, start, changed) {
  const pic = el("span", "pic"), ims = e.frames.map((w, i) => image(w, eager, i > 0));
  pic.append(...ims);
  if (e.frames[0].video) pic.append(preview(e.frames[0]), el("span", "play", clock(e.frames[0].video)));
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
  a.href = "#p-" + w.id; a.setAttribute("aria-label", (w.video ? "Play " : "Open ") + name(w));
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
// The album pictures under each heading on the art page: full rows, edge to edge
function strip(list, rows, L, y) {
  const g = rows > 1 ? 14 : gap, total = list.reduce((s, it) => s + it.ar, 0);
  let cut = list.length;
  if (rows > 1 && list.length > 2) {
    let sum = 0, least = Infinity;
    list.slice(0, -1).forEach((it, i) => { sum += it.ar; const c = Math.abs(sum - total / 2); if (c < least) { least = c; cut = i + 1; } });
  }
  for (const row of [list.slice(0, cut), list.slice(cut)]) if (row.length) {
    const h = Math.min((L - g * (row.length - 1)) / row.reduce((s, it) => s + it.ar, 0), innerHeight * .7);
    let x = edge, end = y;
    for (const it of row) { end = Math.max(end, put(it.el, x, y, it.ar * h)); x += it.ar * h + g; }
    y = end + g;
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
  if (here.back) y = put(here.back, edge, y) + 14;
  if (here.banner) {      // the picture beside the title takes all the room to its right
    const b = here.banner, x = phone ? edge : edge + here.head.offsetWidth + gap * 1.4, top = y;
    if (phone) y = put(here.head, edge, y) + gap * .7;
    const w = Math.min(W - edge - x, innerHeight * .55 * b.ar), tall = w / b.ar;
    const end = put(b.el, W - edge - w, y, w);
    y = Math.max(end, phone ? 0 : put(here.head, edge, top + Math.max(0, (tall - here.head.offsetHeight) / 2))) + gap * .7;
  } else y = put(here.head, edge, y) + gap * .7;
  if (here.intro) y = put(here.intro, edge, y, Math.min(L, 760)) + gap;
  if (here.doors) for (const d of here.doors) {      // the art page: one door for each kind of work
    y = put(d.head, edge, y + gap * .5, d.items.length ? 0 : L) + gap * .7;
    y = strip(d.items, phone ? 2 : 1, L, y);
  } else if (here.at.layout === "descent" && !phone) y = layDescent(items, y);
  else { zoom = items.length > 40 ? .7 : 1; y = phone ? layPhone(items, y) : pack(items, edge, L, y); zoom = 1; }   // a big collection sits a little closer
  if (here.next) y = put(here.next, Math.max(edge, (W - here.next.offsetWidth) / 2), y + gap * .5) + 10;
  view.style.height = y + "px";
  River.refresh();
}

/* ---- views ---- */
const intro = text => linked(el("p", "intro"), text);
const albums = b => genres.filter(g => g.branch === b.id), countOf = g => entries.filter(e => e.genre === g.id).length;
const many = (n, one) => n + " " + one + (n === 1 ? "" : "s");
function branchForm(b) { return form(b.id, b, "Write about " + b.label.toLowerCase(), [["label", "Name"], ["subtitle", "Subtitle"], ["intro", "Introduction", "long"]]); }
function introBox(text, f) {
  if (!text && !edit) return;
  here.intro = rock(el("div")); if (text) here.intro.append(intro(text));
  if (edit) here.intro.append(f()); view.append(here.intro);
}
function title(text) { const h = rock(el("h1", text.length > 11 ? "long" : "", text)); view.append(h); return h; }
function link(cls, id, small, big) {
  const a = rock(el("a", cls)); a.href = "#" + id;
  if (small) a.append(el("span", "cap", small)); if (big) a.append(el("h2", "", big));
  view.append(a); return a;
}
function open(at) {
  eye.disconnect(); seen.clear(); view.replaceChildren(); items = [];
  const site = document.title.replace(/^.*(Art by)/, "$1");
  if (!at) {
    here = { at, head: title("Art"), doors: [] };
    const lead = byId[art.banner] && entryOf[art.banner];
    if (lead) here.banner = piece(lead, true);
    introBox(art.intro, () => form("art", art, "Write the introduction to your art", [["intro", "Introduction", "long"],
      ["banner", "Picture beside the title", [["none", "none"], ...works.map(w => [w.id, name(w)])]]]));
    for (const b of branches) {
      const own = albums(b); if (!own.length && !b.pending) continue;
      const head = own.length ? link("door", b.id, "", b.label) : rock(el("section", "pending"));
      if (!own.length) { head.append(el("h2", "", b.label), el("p", "status", b.pending)); view.append(head); }
      if (b.subtitle) head.append(el("span", "sub", b.subtitle));
      if (own.length) head.append(el("span", "cap", many(own.length, "album") + ", " + many(own.reduce((n, g) => n + countOf(g), 0), "piece")));
      here.doors.push({ head, items: own.map(g => {
        const w = byId[g.cover], a = rock(el("a", "piece")), pic = el("span", "pic");
        a.href = "#" + b.id; a.tabIndex = -1; a.setAttribute("aria-hidden", "true");   // the heading above is the same link
        pic.append(image(w, false)); a.append(pic); view.append(a); return { el: a, ar: w.w / w.h };
      }) });
    }
    document.title = site;
  } else if (branches.includes(at)) {
    here = { at, back: link("back", "", "Back to Art"), head: title(at.label) };
    if (at.subtitle) here.head.append(el("span", "sub", at.subtitle));
    introBox(at.intro, () => branchForm(at));
    items = albums(at).map(g => {
      const w = byId[g.cover], box = rock(el("div", "piece genre"));
      const a = el("a"), pic = el("span", "pic"); a.href = "#" + g.id;
      pic.append(image(w, true)); a.append(pic, el("h2", "", g.label)); box.append(a, el("span", "cap", many(countOf(g), works.every(w => w.genre !== g.id || w.video) ? "animation" : "piece")));
      if (g.intro) box.append(linked(el("p", "desc"), g.intro));
      if (edit) box.append(genreForm(g));
      view.append(box); return { el: box, ar: w.w / w.h, size: g.size, side: g.side };
    });
    const open = branches.filter(b => albums(b).length), nx = open[(open.indexOf(at) + 1) % open.length];
    if (nx !== at) here.next = link("next", nx.id, "Next", nx.label);
    document.title = at.label + " | " + site;
  } else {
    const home = branches.find(b => b.id === at.branch), own = albums(home), after = own[own.indexOf(at) + 1];
    here = { at, back: link("back", home.id, "Back to " + home.label), head: title(at.label) };
    introBox(at.intro, () => genreForm(at));
    entries.filter(e => e.genre === at.id).forEach((e, i) => {
      const it = piece(e, i < 4), w = e.frames[0];
      if (at.layout === "descent") {
        const d = e.frames.map(f => f.description).find(Boolean);
        it.words = rock(el("div", "side")); it.words.append(el("h2", "", name(w)));
        if (words(w, "year")) it.words.append(el("p", "", words(w, "year")));
        if (d) it.words.append(linked(el("p"), d));
        view.append(it.words); it.el.classList.add("named");
      }
      items.push(it);
    });
    if (after) here.next = link("next", after.id, "Next in " + home.label, after.label);
    else {
      const open = branches.filter(b => albums(b).length), nx = open[(open.indexOf(home) + 1) % open.length];
      here.next = link("next", nx.id, "Next", nx.label);
    }
    document.title = at.label + " | " + site;
  }
  River.set(flowOf(at));
  layout();
}
const flowOf = at => at && at.flow || DEFAULT;

function showPiece(w) {
  if (!viewer.open) { lastFocus = document.activeElement; viewer.showModal(); document.documentElement.classList.add("viewing"); }
  inView = w;
  const e = entryOf[w.id], s = w.video ? player(w) : stack(e, true, e.frames.indexOf(w), f => { inView = f; history.replaceState(null, "", "#p-" + f.id); say(f); });
  for (const im of s.pic.children) im.sizes = `min(94vw, ${Math.round(94 * w.w / w.h)}vh)`;
  if (!src && !w.video) s.pic.style.background = `#000 url(${file(w, w.sizes[0][0])}) center/100% 100%`;   // shows at once, then sharpens
  $("stage").replaceChildren(s.pic, ...(s.bar ? [s.bar] : [])); rock($("stage"));
  if (s.blend) s.blend(); else say(w);
  loops(); River.scope(viewer); River.set({ calm: 1, orbit: .6 });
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
  b.onclick = () => Promise.resolve(saving).finally(() => { spotted = scrollY; if (d.dataset.changed === "order") location.reload(); else { open(here.at); scrollTo(0, spotted); } });
  d.append(b, note); d.addEventListener("toggle", layout); return d;
}
let spotted = 0;
function genreForm(g) {
  return form(g.id, g, "Edit " + g.label, [["label", "Name"], ["intro", "Introduction", "long"],
    ["cover", "Cover picture", works.filter(w => w.genre === g.id).map(w => [w.id, name(w)])], ["size", "Size among the albums", SIZES], ["side", "Side", SIDES], ["order", "Order"]]);
}
// Pictures in one album that share a slider name become one slider, as many as you like
function slider(w, done) {
  const f = field("Slider name (same name, same slider)", w.series, "", done), list = el("datalist"); list.id = "sliders";
  for (const s of new Set(works.filter(x => x.genre === w.genre && x.series).map(x => x.series))) { const o = el("option"); o.value = s; list.append(o); }
  f.querySelector("input").setAttribute("list", "sliders"); f.append(list); return f;
}
function editor(w) {
  const cap = viewer.querySelector("figcaption"), note = el("p", "status", w.file); note.setAttribute("role", "status");
  const lead = entryOf[w.id].frames[0], row = el("div", "row"), set = (t, k) => v => { t[k] = v; changed = true; if (k === "order" || k === "year" || k === "series") moved = true; send("/save", t, note); };
  row.append(field("Size", lead.size, SIZES, set(lead, "size")), field("Side", lead.side, SIDES, set(lead, "side")), field("Order", lead.order, "", set(lead, "order")));
  if (w.video) {
    const b = el("button", "", "Use this moment as the still picture"); b.type = "button"; b.className = "moment";
    b.onclick = () => { const v = $("stage").querySelector("video"); v.pause(); set(w, "still")(v.currentTime.toFixed(2)); };
    row.append(b);
  }
  cap.replaceChildren(field("Title", w.title, "", set(w, "title")), field("Year", w.year, "", set(w, "year")), field("Description", w.description, "long", set(w, "description")), row, ...(w.video ? [] : [slider(w, set(w, "series"))]), note);
}
function hidePiece() {
  if (document.activeElement && viewer.contains(document.activeElement)) document.activeElement.blur();
  if (moved) { moved = false; Promise.resolve(saving).finally(() => location.reload()); return; }   // new order comes from the file
  if (changed) { changed = false; const y = scrollY; open(here.at); scrollTo(0, y); }
  inView = null; document.documentElement.classList.remove("viewing");
  if (viewer.open) viewer.close();
  $("stage").replaceChildren(); loops();
  River.scope(null); River.set({ calm: 0, ...flowOf(here.at) });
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
  const g = branches.find(b => b.id === h && albums(b).length) || genres.find(g => g.id === h) || null;
  if (inView) hidePiece();
  if (here && here.at === g) return;
  if (here) spots[here.at ? here.at.id : ""] = scrollY;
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

function shut() { location.hash = here.at ? here.at.id : ""; }
$("close").onclick = shut; $("prev").onclick = () => turn(-1); $("next").onclick = () => turn(1);
viewer.addEventListener("cancel", e => { e.preventDefault(); shut(); });
viewer.addEventListener("click", e => { if (e.target === viewer || e.target.tagName === "FIGURE") shut(); });
addEventListener("keydown", e => { if (/INPUT|TEXTAREA|SELECT|VIDEO/.test(e.target.tagName)) return; if (inView && e.key === "ArrowRight") turn(1); if (inView && e.key === "ArrowLeft") turn(-1); });
document.addEventListener("contextmenu", e => { if (/IMG|VIDEO/.test(e.target.tagName)) e.preventDefault(); });

if (River.still) $("pause").hidden = true;
$("pause").onclick = () => { River.pause(!River.paused); $("pause").textContent = River.paused ? "Let the river run" : "Pause the river"; loops(); };

let rw = innerWidth, timer;
addEventListener("resize", () => { if (innerWidth === rw) return; rw = innerWidth; clearTimeout(timer); timer = setTimeout(layout, 80); });
history.scrollRestoration = "manual";
route();
River.start($("river"));
if (document.fonts) document.fonts.ready.then(layout);
})();
