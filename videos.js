// =====================================================
// ENGLISH ACHIEVERS – VIDEO LESSONS
// Tips & tricks videos from YouTube, played inside the app.
// - Admin: paste YouTube links (one or many), choose category
//   and who can see them (everyone / IELTS / Spoken / batches)
// - Student: library by category, search, ✓ watched, NEW
// - Teacher: same library + how many of their students watched
// =====================================================

import {
  auth, db, doc, getDoc, getDocs, setDoc, updateDoc, deleteDoc, collection, query, where,
  serverTimestamp, onAuthStateChanged
} from "./firebase.js";
import { icon } from "./theme.js";

const $ = id => document.getElementById(id);
// Categories: the Admin can add, rename, reorder and remove them.
// Saved in videoCategories/list = { list: [{ key, name }] }
const PALETTE = [["#ECEEFB", "#283593"], ["#E5F4EC", "#17724B"], ["#FFF3DD", "#9A6200"], ["#FCE9F3", "#A3216B"],
  ["#FDE8EB", "#C8102E"], ["#E8F4FB", "#1D6A96"], ["#EFEAFB", "#5B3DB0"], ["#EAF6F1", "#1E7A57"]];
const DEFAULT_CATS = [
  { key: "listening", name: "Listening" }, { key: "reading", name: "Reading tips" }, { key: "writing", name: "Writing" },
  { key: "speaking", name: "Speaking test" }, { key: "tips", name: "Exam tips" }, { key: "vocabulary", name: "Vocabulary" },
  { key: "grammar", name: "Grammar" }, { key: "spoken", name: "Spoken English" }
];
let catList = DEFAULT_CATS.slice();
let CATS = {};
function setCats(list) {
  catList = list;
  CATS = {};
  list.forEach((c, i) => { const [bg, ink] = PALETTE[i % PALETTE.length]; CATS[c.key] = [c.name, bg, ink]; });
}
setCats(catList);
async function loadCats() {
  try {
    const s = await getDoc(doc(db, "videoCategories", "list"));
    if (s.exists() && Array.isArray(s.data().list) && s.data().list.length) setCats(s.data().list);
  } catch (e) { /* keep the defaults */ }
}
const AUD = { all: "Everyone", ielts: "IELTS students", spoken: "Spoken students", batches: "Selected batches" };

let me = null;
let lib = null;          // { videos:[], watched:Set }
let filter = { cat: "all", q: "" };

// ---------- helpers
function add(parent, tag, text, cls) {
  const el = document.createElement(tag);
  if (text != null) el.textContent = text;
  if (cls) el.className = cls;
  parent.appendChild(el);
  return el;
}
function ms(v) {
  if (!v) return 0;
  if (typeof v === "number") return v;
  if (typeof v.toMillis === "function") return v.toMillis();
  if (v.seconds) return v.seconds * 1000;
  const t = new Date(v).getTime();
  return isNaN(t) ? 0 : t;
}
export function youtubeId(url) {
  const s = String(url || "").trim();
  if (/^[A-Za-z0-9_-]{11}$/.test(s)) return s;
  const m = s.match(/(?:youtu\.be\/|youtube(?:-nocookie)?\.com\/(?:watch\?(?:.*&)?v=|embed\/|shorts\/|live\/|v\/))([A-Za-z0-9_-]{11})/);
  return m ? m[1] : "";
}
const thumb = id => "https://i.ytimg.com/vi/" + id + "/hqdefault.jpg";
async function titleOf(id) {
  const url = encodeURIComponent("https://www.youtube.com/watch?v=" + id);
  for (const api of ["https://www.youtube.com/oembed?format=json&url=", "https://noembed.com/embed?url="]) {
    try {
      const r = await fetch(api + url);
      if (!r.ok) continue;
      const j = await r.json();
      if (j && j.title) return j.title;
    } catch (e) { /* try the next one */ }
  }
  return "";
}
function showContent() {
  ["authSection", "pendingSection", "restrictedSection", "dashboardSection"].forEach(id => {
    const el = $(id);
    if (el) el.classList.add("hidden");
  });
  const c = $("contentSection");
  if (c) c.classList.remove("hidden");
  window.scrollTo(0, 0);
}
function toast(text, bad) {
  const t = document.createElement("div");
  t.textContent = text;
  t.style.cssText = "position:fixed;left:16px;right:16px;bottom:90px;z-index:9999;padding:12px 14px;border-radius:12px;" +
    "background:" + (bad ? "#C8102E" : "#17724B") + ";color:#fff;font-weight:bold;font-size:14px;text-align:center;" +
    "box-shadow:0 6px 18px rgba(0,0,0,.25);max-width:520px;margin:0 auto";
  document.body.appendChild(t);
  setTimeout(() => t.remove(), 2600);
}
function canSee(v, p) {
  if (!p || p.role !== "student") return true;
  const a = v.audience || "all";
  if (a === "all") return true;
  if (a === "spoken") return p.ieltsModule === "spoken";
  if (a === "ielts") return p.ieltsModule !== "spoken";
  if (a === "batches") return Array.isArray(v.batchIds) && v.batchIds.includes(p.batchId);
  return true;
}
const isNew = v => Date.now() - ms(v.createdAt) < 7 * 864e5;

// =====================================
// STYLE
// =====================================

function style() {
  if ($("vlCss")) return;
  const s = document.createElement("style");
  s.id = "vlCss";
  s.textContent = `
  .vl{color:#10173A}
  .vl *{box-sizing:border-box}
  .vl button{font-family:inherit;cursor:pointer;-webkit-tap-highlight-color:transparent}
  .vl h2.vl-title{margin:0 0 4px;font-size:22px}
  .vl .vl-sub{margin:0 0 12px;font-size:13px;color:#5A6482}
  .vl-tabs{display:flex;gap:6px;overflow-x:auto;margin:0 0 10px;padding-bottom:2px}
  .vl-tabs button{flex:none;border:1px solid #E5E8F2;background:#fff;border-radius:999px;padding:8px 13px;font-size:13px;color:#10173A}
  .vl-tabs button.on{background:#141C5E;border-color:#141C5E;color:#fff;font-weight:700}
  .vl input,.vl select,.vl textarea{width:100%;padding:11px 12px;margin:0 0 12px;font-size:15px;border:1px solid #D9DDEA;border-radius:12px;background:#fff;font-family:inherit}
  .vl label{font-size:12px;font-weight:700;color:#5A6482;display:block;margin-bottom:4px}
  .vl-grid{display:grid;grid-template-columns:repeat(auto-fill,minmax(220px,1fr));gap:12px}
  .vl-card{border:1px solid #E5E8F2;background:#fff;border-radius:16px;overflow:hidden;padding:0;text-align:left;color:#10173A;display:flex;flex-direction:column}
  .vl-th{position:relative;aspect-ratio:16/9;background:#10173A center/cover no-repeat}
  .vl-th .vl-play{position:absolute;inset:0;display:grid;place-items:center}
  .vl-th .vl-play i{width:48px;height:48px;border-radius:50%;background:rgba(200,16,46,.92);display:grid;place-items:center}
  .vl-th .vl-play i::after{content:"";border-left:16px solid #fff;border-top:10px solid transparent;border-bottom:10px solid transparent;margin-left:4px}
  .vl-th .vl-done{position:absolute;top:8px;right:8px;background:#17724B;color:#fff;font-size:12px;font-weight:800;padding:3px 8px;border-radius:8px}
  .vl-th .vl-new{position:absolute;top:8px;left:8px;background:#C8102E;color:#fff;font-size:12px;font-weight:800;padding:3px 7px;border-radius:6px}
  .vl-cb{padding:10px 12px 12px}
  .vl-cb b{display:block;font-size:14px;line-height:1.35;display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical;overflow:hidden}
  .vl-pill{display:inline-block;font-size:12px;font-weight:800;padding:3px 8px;border-radius:999px;margin-top:6px}
  .vl-player{position:relative;aspect-ratio:16/9;background:#000;border-radius:16px;overflow:hidden;margin:0 0 12px}
  .vl-player iframe{position:absolute;inset:0;width:100%;height:100%;border:0}
  .vl-btn{border:0;border-radius:12px;padding:12px 14px;font-weight:700;font-size:14px;background:#283593;color:#fff}
  .vl-grey{border:0;border-radius:10px;padding:9px 12px;font-weight:700;font-size:13px;background:#ECEEFB;color:#283593}
  .vl-red{background:#FDE8EB;color:#C8102E}
  .vl-box{background:#fff;border:1px solid #E5E8F2;border-radius:16px;padding:14px;margin:0 0 14px}
  .vl-prog{display:flex;align-items:center;gap:10px;margin:0 0 12px;font-size:13px;font-weight:700}
  .vl-prog div{flex:1;height:8px;border-radius:5px;background:#ECEEFB;overflow:hidden}
  .vl-prog i{display:block;height:100%;background:#17724B}
  .vl-row{display:flex;gap:10px;align-items:center;padding:10px 0;border-top:1px solid #EEF0F6}
  .vl-row:first-child{border-top:0}
  .vl-row img{width:96px;aspect-ratio:16/9;object-fit:cover;border-radius:8px;flex:none;background:#10173A}
  .vl-rt{flex:1;min-width:0}
  .vl-rt b{display:block;font-size:13.5px;line-height:1.3}
  .vl-rt small{display:block;font-size:12.5px;color:#5A6482;margin-top:2px}
  .vl-msg{font-size:13px;margin:6px 0 0}
  .vl-empty{text-align:center;color:#5A6482;font-size:14px;padding:24px 8px}
  `;
  document.head.appendChild(s);
}

// =====================================
// DATA
// =====================================

async function load() {
  const vs = await getDocs(collection(db, "videoLessons"));
  const videos = [];
  vs.forEach(d => videos.push({ id: d.id, ...d.data() }));
  videos.sort((a, b) => (a.order || 0) - (b.order || 0) || ms(b.createdAt) - ms(a.createdAt));
  const watched = new Set();
  try {
    const w = await getDocs(query(collection(db, "videoWatch"), where("uid", "==", me.uid)));
    w.forEach(d => watched.add(d.data().videoId));
  } catch (e) { /* ignore */ }
  return { videos: videos.filter(v => canSee(v, me)), watched };
}

async function markWatched(v) {
  if (!lib || lib.watched.has(v.id)) return;
  lib.watched.add(v.id);
  try {
    await setDoc(doc(db, "videoWatch", me.uid + "_" + v.id), { uid: me.uid, videoId: v.id, name: me.name || "", role: me.role,
      batchId: me.batchId || "", at: serverTimestamp() });
  } catch (e) { console.warn("Watched not saved:", e.message); }
}

// =====================================
// LIBRARY (everyone)
// =====================================

async function openLibrary() {
  style();
  showContent();
  const content = $("pageContent");
  content.innerHTML = "";
  const wrap = add(content, "div", null, "vl");
  add(wrap, "h2", "Video Lessons", "vl-title");
  add(wrap, "p", "Tips & tricks from English Achievers. Tap a video to watch it here.", "vl-sub");
  const body = add(wrap, "div");
  add(body, "p", "Loading videos…", "vl-empty");
  try { await loadCats(); lib = await load(); } catch (e) {
    body.innerHTML = "";
    add(body, "p", "Unable to load: " + e.message, "vl-empty");
    return;
  }
  drawLibrary(body);
  drawTile();
}

function drawLibrary(body) {
  body.innerHTML = "";
  const { videos, watched } = lib;
  if (me.role === "admin") {
    const mg = add(body, "button", "⚙️ Add & manage videos", "vl-btn");
    mg.type = "button";
    mg.style.cssText += ";width:100%;margin-bottom:12px";
    mg.addEventListener("click", openManage);
  }
  if (!videos.length) { add(body, "p", "No videos yet.", "vl-empty"); return; }
  if (me.role === "student") {
    const done = videos.filter(v => watched.has(v.id)).length;
    const p = add(body, "div", null, "vl-prog");
    add(p, "span", "Watched " + done + " of " + videos.length);
    add(add(p, "div"), "i").style.width = Math.round(done / videos.length * 100) + "%";
  }
  const tabs = add(body, "div", null, "vl-tabs");
  const used = Object.keys(CATS).filter(k => videos.some(v => v.category === k));
  [["all", "All · " + videos.length], ...used.map(k => [k, CATS[k][0] + " · " + videos.filter(v => v.category === k).length])].forEach(([k, t]) => {
    const b = add(tabs, "button", t, filter.cat === k ? "on" : "");
    b.type = "button";
    b.addEventListener("click", () => { filter.cat = k; drawLibrary(body); });
  });
  const search = document.createElement("input");
  search.type = "search";
  search.placeholder = "Search videos";
  search.value = filter.q;
  body.appendChild(search);
  const grid = add(body, "div", null, "vl-grid");
  const draw = () => {
    grid.innerHTML = "";
    const q = filter.q.trim().toLowerCase();
    const shown = videos.filter(v => (filter.cat === "all" || v.category === filter.cat) && (!q || String(v.title || "").toLowerCase().includes(q)));
    if (!shown.length) { add(grid, "p", "No video matches.", "vl-empty"); return; }
    shown.forEach(v => {
      const c = add(grid, "button", null, "vl-card");
      c.type = "button";
      const th = add(c, "div", null, "vl-th");
      th.style.backgroundImage = "url(" + thumb(v.youtubeId) + ")";
      add(add(th, "div", null, "vl-play"), "i");
      if (watched.has(v.id)) add(th, "span", "✓ Watched", "vl-done");
      else if (isNew(v)) add(th, "span", "NEW", "vl-new");
      const cb = add(c, "div", null, "vl-cb");
      add(cb, "b", v.title || "Video");
      const [cn, bg, ink] = CATS[v.category] || ["Video", "#F1F3F8", "#5A6482"];
      const p = add(cb, "span", cn, "vl-pill");
      p.style.background = bg; p.style.color = ink;
      c.addEventListener("click", () => openVideo(v));
    });
  };
  search.addEventListener("input", () => { filter.q = search.value; draw(); });
  draw();
}

let watchTimer = null;
function openVideo(v) {
  style();
  showContent();
  clearTimeout(watchTimer);
  const content = $("pageContent");
  content.innerHTML = "";
  const wrap = add(content, "div", null, "vl");
  const back = add(wrap, "button", "← All videos", "vl-grey");
  back.type = "button";
  back.style.marginBottom = "12px";
  back.addEventListener("click", () => { clearTimeout(watchTimer); openLibrary(); });
  const pl = add(wrap, "div", null, "vl-player");
  const f = document.createElement("iframe");
  f.src = "https://www.youtube-nocookie.com/embed/" + v.youtubeId + "?rel=0&modestbranding=1&playsinline=1";
  f.title = v.title || "Video";
  f.allow = "accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; fullscreen";
  f.allowFullscreen = true;
  f.referrerPolicy = "strict-origin-when-cross-origin";
  pl.appendChild(f);
  add(wrap, "h2", v.title || "Video", "vl-title").style.fontSize = "19px";
  const [cn, bg, ink] = CATS[v.category] || ["Video", "#F1F3F8", "#5A6482"];
  const p = add(wrap, "span", cn, "vl-pill");
  p.style.background = bg; p.style.color = ink;
  if (v.note) add(wrap, "p", v.note, "vl-sub").style.cssText = "margin:10px 0 0;white-space:pre-wrap;color:#3A4560;font-size:14px;line-height:1.55";
  const row = add(wrap, "div");
  row.style.cssText = "display:flex;gap:8px;flex-wrap:wrap;margin-top:14px";
  if (me.role === "student") {
    const done = lib && lib.watched.has(v.id);
    const mk = add(row, "button", done ? "✓ Watched" : "Mark as watched", done ? "vl-grey" : "vl-btn");
    mk.type = "button";
    mk.addEventListener("click", async () => { await markWatched(v); mk.textContent = "✓ Watched"; mk.className = "vl-grey"; drawTile(); });
    // counts as watched after 2 minutes on this page
    watchTimer = setTimeout(() => { if (f.isConnected) { markWatched(v); mk.textContent = "✓ Watched"; mk.className = "vl-grey"; drawTile(); } }, 120000);
  }
  const yt = add(row, "a", "Open in YouTube", "vl-grey");
  yt.href = "https://www.youtube.com/watch?v=" + v.youtubeId;
  yt.target = "_blank";
  yt.rel = "noopener";
  yt.style.textDecoration = "none";
  if (me.role === "teacher" || me.role === "admin") whoWatched(wrap, v);

  // next videos of the same category
  const more = (lib ? lib.videos : []).filter(x => x.id !== v.id && x.category === v.category).slice(0, 4);
  if (more.length) {
    const box = add(wrap, "div", null, "vl-box");
    box.style.marginTop = "16px";
    add(box, "b", "More " + cn + " videos").style.cssText = "display:block;margin-bottom:4px";
    more.forEach(x => {
      const r = add(box, "button", null, "vl-row");
      r.type = "button";
      r.style.cssText = "width:100%;border-left:0;border-right:0;border-bottom:0;background:none;text-align:left;color:#10173A";
      const im = add(r, "img"); im.src = thumb(x.youtubeId); im.alt = "";
      const tx = add(r, "div", null, "vl-rt");
      add(tx, "b", x.title || "Video");
      if (lib && lib.watched.has(x.id)) add(tx, "small", "✓ Watched");
      r.addEventListener("click", () => openVideo(x));
    });
  }
}

async function whoWatched(wrap, v) {
  const box = add(wrap, "div", null, "vl-box");
  box.style.marginTop = "14px";
  add(box, "b", "👀 Who watched").style.cssText = "display:block;margin-bottom:4px";
  const p = add(box, "p", "Loading…", "vl-sub");
  try {
    const w = await getDocs(query(collection(db, "videoWatch"), where("videoId", "==", v.id)));
    let list = [];
    w.forEach(d => { const x = d.data(); if (x.role === "student") list.push(x); });
    if (me.role === "teacher") {
      const ids = (Array.isArray(me.assignedBatches) ? me.assignedBatches : []).map(b => typeof b === "string" ? b : b && b.id);
      list = list.filter(x => ids.includes(x.batchId));
    }
    p.textContent = list.length ? list.length + (me.role === "teacher" ? " of your students" : " students") + ": " +
      list.map(x => x.name || "Student").join(", ") : "No student has watched it yet.";
  } catch (e) { p.textContent = "Could not load: " + e.message; }
}

// =====================================
// ADMIN – add & manage
// =====================================

async function openManage() {
  style();
  showContent();
  const content = $("pageContent");
  content.innerHTML = "";
  const wrap = add(content, "div", null, "vl");
  const back = add(wrap, "button", "← Video library", "vl-grey");
  back.type = "button";
  back.style.marginBottom = "12px";
  back.addEventListener("click", openLibrary);
  await loadCats();
  add(wrap, "h2", "Add & manage videos", "vl-title");
  add(wrap, "p", "Paste YouTube links. Unlisted videos work too. The title and picture come from YouTube.", "vl-sub");

  let batches = [];
  try {
    const b = await getDocs(collection(db, "batches"));
    b.forEach(d => { const x = { id: d.id, ...d.data() }; if (x.status !== "inactive" && x.status !== "archived") batches.push(x); });
    batches.sort((a, b) => (a.name || "").localeCompare(b.name || ""));
  } catch (e) { /* ignore */ }

  // ---------- add form
  const f = add(wrap, "div", null, "vl-box");
  add(f, "label", "YouTube link(s) – one per line");
  const links = document.createElement("textarea");
  links.rows = 4;
  links.placeholder = "https://youtu.be/…\nhttps://www.youtube.com/watch?v=…";
  f.appendChild(links);
  const found = add(f, "p", "", "vl-sub");
  found.style.margin = "-6px 0 10px";
  links.addEventListener("input", () => {
    const n = links.value.split(/\s+/).map(youtubeId).filter(Boolean).length;
    found.textContent = n ? n + " video" + (n === 1 ? "" : "s") + " found" : "";
  });
  add(f, "label", "Category");
  const cat = document.createElement("select");
  Object.entries(CATS).forEach(([k, [t]]) => { const o = add(cat, "option", t); o.value = k; });
  f.appendChild(cat);
  const aud = audiencePicker(f, batches, "all", []);
  add(f, "label", "Note for students (optional)");
  const note = document.createElement("textarea");
  note.rows = 2;
  note.placeholder = "e.g. Watch before Class 5";
  f.appendChild(note);
  const go = add(f, "button", "Add video(s)", "vl-btn");
  go.type = "button";
  go.style.width = "100%";
  const m = add(f, "p", "", "vl-msg");
  go.addEventListener("click", async () => {
    const ids = [...new Set(links.value.split(/\s+/).map(youtubeId).filter(Boolean))];
    m.style.color = "#C8102E";
    if (!ids.length) { m.textContent = "Paste at least one YouTube link."; return; }
    const a = aud.get();
    if (a.audience === "batches" && !a.batchIds.length) { m.textContent = "Tick at least one batch."; return; }
    go.disabled = true;
    let ok = 0;
    for (const id of ids) {
      m.style.color = "#5A6482";
      m.textContent = "Adding " + (ok + 1) + " of " + ids.length + "…";
      try {
        const title = await titleOf(id);
        await setDoc(doc(collection(db, "videoLessons")), { youtubeId: id, title: title || "Video " + id, category: cat.value,
          ...a, note: note.value.trim().slice(0, 1000), order: 0, createdBy: me.uid, createdAt: serverTimestamp() });
        ok++;
      } catch (e) { m.style.color = "#C8102E"; m.textContent = "Could not add: " + (e.code === "permission-denied" ? "the database rules need updating." : e.message); go.disabled = false; return; }
    }
    toast("✓ " + ok + " video" + (ok === 1 ? "" : "s") + " added");
    openManage();
  });

  // ---------- categories
  const cb = add(wrap, "div", null, "vl-box");
  const ch = add(cb, "div");
  ch.style.cssText = "display:flex;justify-content:space-between;align-items:center;gap:8px";
  add(ch, "b", "📂 Categories (" + catList.length + ")");
  const ce = add(ch, "button", "Edit", "vl-grey");
  ce.type = "button";
  const cl = add(cb, "p", catList.map(c => c.name).join(" · "), "vl-sub");
  cl.style.margin = "6px 0 0";
  const cf = add(cb, "div");
  cf.style.display = "none";
  ce.addEventListener("click", () => {
    cf.style.display = cf.style.display === "none" ? "block" : "none";
    if (cf.style.display === "block" && !cf.firstChild) catEditor(cf);
  });

  // ---------- list
  const list = add(wrap, "div", null, "vl-box");
  add(list, "b", "All videos").style.cssText = "display:block;margin-bottom:6px";
  let videos = [], counts = {};
  try {
    const [vs, ws] = await Promise.all([getDocs(collection(db, "videoLessons")), getDocs(collection(db, "videoWatch")).catch(() => null)]);
    vs.forEach(d => videos.push({ id: d.id, ...d.data() }));
    if (ws) ws.forEach(d => { const x = d.data(); if (x.role === "student") counts[x.videoId] = (counts[x.videoId] || 0) + 1; });
  } catch (e) { add(list, "p", "Unable to load: " + e.message, "vl-sub"); return; }
  videos.sort((a, b) => ms(b.createdAt) - ms(a.createdAt));
  if (!videos.length) add(list, "p", "No videos yet.", "vl-sub");
  videos.forEach(v => {
    const r = add(list, "div", null, "vl-row");
    r.style.flexWrap = "wrap";
    const im = add(r, "img"); im.src = thumb(v.youtubeId); im.alt = "";
    const tx = add(r, "div", null, "vl-rt");
    add(tx, "b", v.title || "Video");
    const audText = v.audience === "batches"
      ? (v.batchIds || []).map(id => (batches.find(b => b.id === id) || {}).name || "?").join(", ") : AUD[v.audience || "all"];
    add(tx, "small", (CATS[v.category] || ["Video"])[0] + " · " + audText + " · watched by " + (counts[v.id] || 0));
    const e = add(r, "button", "Edit", "vl-grey");
    e.type = "button";
    const box = add(r, "div");
    box.style.cssText = "flex-basis:100%;display:none;margin-top:10px;background:#F7F8FC;border-radius:12px;padding:12px";
    e.addEventListener("click", () => {
      box.style.display = box.style.display === "none" ? "block" : "none";
      if (box.style.display === "none" || box.firstChild) return;
      add(box, "label", "Title");
      const t = document.createElement("input"); t.value = v.title || ""; box.appendChild(t);
      add(box, "label", "Category");
      const c = document.createElement("select");
      Object.entries(CATS).forEach(([k, [n]]) => { const o = add(c, "option", n); o.value = k; });
      c.value = v.category || "tips";
      box.appendChild(c);
      const ap = audiencePicker(box, batches, v.audience || "all", v.batchIds || []);
      add(box, "label", "Note for students");
      const n = document.createElement("textarea"); n.rows = 2; n.value = v.note || ""; box.appendChild(n);
      add(box, "label", "Order (smaller number shows first)");
      const o = document.createElement("input"); o.type = "number"; o.value = String(v.order || 0); box.appendChild(o);
      const row = add(box, "div");
      row.style.cssText = "display:grid;grid-template-columns:2fr 1fr;gap:8px";
      const sv = add(row, "button", "Save", "vl-btn"); sv.type = "button";
      const del = add(row, "button", "Delete", "vl-grey vl-red"); del.type = "button";
      const em = add(box, "p", "", "vl-msg");
      sv.addEventListener("click", async () => {
        const a = ap.get();
        if (a.audience === "batches" && !a.batchIds.length) { em.style.color = "#C8102E"; em.textContent = "Tick at least one batch."; return; }
        try {
          await updateDoc(doc(db, "videoLessons", v.id), { title: t.value.trim() || v.title, category: c.value, ...a,
            note: n.value.trim().slice(0, 1000), order: Number(o.value) || 0 });
          toast("✓ Saved");
          openManage();
        } catch (err) { em.style.color = "#C8102E"; em.textContent = "Could not save: " + err.message; }
      });
      del.addEventListener("click", async () => {
        if (!(await eaConfirm("Delete “" + (v.title || "this video") + "” from the app? (It stays on YouTube.)"))) return;
        try { await deleteDoc(doc(db, "videoLessons", v.id)); toast("Video removed"); openManage(); }
        catch (err) { em.style.color = "#C8102E"; em.textContent = "Could not delete: " + err.message; }
      });
    });
  });
}

function catEditor(box) {
  add(box, "p", "One category per line, in the order students will see them. Changing a name keeps its videos.", "vl-sub")
    .style.margin = "10px 0 6px";
  const rows = add(box, "div");
  let items = catList.map(c => ({ ...c }));
  const draw = () => {
    rows.innerHTML = "";
    items.forEach((c, i) => {
      const r = add(rows, "div");
      r.style.cssText = "display:flex;gap:6px;align-items:center;margin-bottom:6px";
      const inp = document.createElement("input");
      inp.value = c.name;
      inp.style.margin = "0";
      inp.addEventListener("input", () => { c.name = inp.value; });
      r.appendChild(inp);
      const up = add(r, "button", "↑", "vl-grey"); up.type = "button"; up.disabled = i === 0;
      up.addEventListener("click", () => { [items[i - 1], items[i]] = [items[i], items[i - 1]]; draw(); });
      const rm = add(r, "button", "✕", "vl-grey vl-red"); rm.type = "button";
      rm.addEventListener("click", async () => {
        if (!(await eaConfirm("Remove “" + c.name + "”? Its videos will show under “Video” until you move them."))) return;
        items.splice(i, 1); draw();
      });
    });
  };
  draw();
  const nr = add(box, "div");
  nr.style.cssText = "display:flex;gap:6px;margin:8px 0";
  const ni = document.createElement("input");
  ni.placeholder = "New category, e.g. Writing Task 1";
  ni.style.margin = "0";
  nr.appendChild(ni);
  const na = add(nr, "button", "+ Add", "vl-grey"); na.type = "button";
  na.addEventListener("click", () => {
    const name = ni.value.trim();
    if (!name) return;
    let key = name.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 30) || "cat";
    while (items.some(x => x.key === key)) key += "-2";
    items.push({ key, name });
    ni.value = "";
    draw();
  });
  const sv = add(box, "button", "Save categories", "vl-btn");
  sv.type = "button";
  sv.style.width = "100%";
  const m = add(box, "p", "", "vl-msg");
  sv.addEventListener("click", async () => {
    const list = items.map(x => ({ key: x.key, name: x.name.trim().slice(0, 40) })).filter(x => x.name);
    if (!list.length) { m.style.color = "#C8102E"; m.textContent = "Keep at least one category."; return; }
    sv.disabled = true;
    try {
      await setDoc(doc(db, "videoCategories", "list"), { list, updatedAt: serverTimestamp() });
      setCats(list);
      toast("✓ Categories saved");
      openManage();
    } catch (e) {
      m.style.color = "#C8102E";
      m.textContent = "Could not save: " + (e.code === "permission-denied" ? "the database rules need updating." : e.message);
      sv.disabled = false;
    }
  });
}

function audiencePicker(parent, batches, value, selected) {
  add(parent, "label", "Who can see it?");
  const s = document.createElement("select");
  Object.entries(AUD).forEach(([k, t]) => { const o = add(s, "option", t); o.value = k; });
  s.value = value;
  parent.appendChild(s);
  const box = add(parent, "div");
  box.style.cssText = "background:#F7F8FC;border-radius:10px;padding:6px 10px;margin:-4px 0 12px";
  const checks = batches.map(b => {
    const l = add(box, "label");
    l.style.cssText = "display:flex;gap:10px;align-items:center;font-weight:500;color:#10173A;font-size:14px;margin:6px 0";
    const ch = document.createElement("input");
    ch.type = "checkbox"; ch.value = b.id; ch.checked = selected.includes(b.id);
    ch.style.cssText = "width:18px;height:18px;margin:0";
    l.appendChild(ch);
    add(l, "span", b.name || "Batch");
    return ch;
  });
  const sync = () => { box.style.display = s.value === "batches" ? "block" : "none"; };
  s.addEventListener("change", sync);
  sync();
  return { get: () => ({ audience: s.value, batchIds: s.value === "batches" ? checks.filter(c => c.checked).map(c => c.value) : [] }) };
}

// =====================================
// ENTRY POINTS: student "More" tile, teacher tool, admin tile
// =====================================

function drawTile() {
  if (!me) return;
  if (me.role === "student") {
    const list = document.querySelector("#studentDashboard .tools-list");
    if (!list) return;
    let t = list.querySelector('[data-page="videoLessons"]');
    if (!t) {
      style();
      t = document.createElement("button");
      t.className = "tool-item";
      t.type = "button";
      t.dataset.page = "videoLessons";
      t.dataset.eaTile = "1";
      const ic = add(t, "b", null, "ea-ic");
      ic.dataset.eaIc = "videoLessons";
      ic.innerHTML = icon("video", 24);
      add(t, "span", "Videos");
      t.style.position = "relative";
      list.prepend(t);
    }
    const n = lib ? lib.videos.filter(v => isNew(v) && !lib.watched.has(v.id)).length : 0;
    let dot = t.querySelector(".vl-dot");
    if (n && !dot) {
      dot = add(t, "span", null, "vl-dot");
      dot.style.cssText = "position:absolute;top:6px;right:calc(50% - 26px);min-width:18px;height:18px;border-radius:9px;background:#C8102E;color:#fff;font:800 10px/18px Arial,sans-serif;text-align:center;padding:0 4px";
    }
    if (dot) { if (!n) dot.remove(); else if (dot.textContent !== String(n)) dot.textContent = String(n); }
  }
  if (me.role === "teacher") {
    const list = document.querySelector("#teacherDashboard .tools-list");
    if (!list || list.querySelector('[data-page="videoLessons"]')) return;
    const t = document.createElement("button");
    t.className = "tool-item";
    t.type = "button";
    t.dataset.page = "videoLessons";
    t.innerHTML = "🎬 <span>Video Lessons</span> ›";
    list.appendChild(t);
  }
  if (me.role === "admin") {
    const box = $("eaPracticeTiles");
    if (!box || box.querySelector('[data-page="videoLessons"]')) return;
    const b = document.createElement("button");
    b.type = "button";
    b.className = "tool-item";
    b.dataset.page = "videoLessons";
    b.dataset.tile = "1";
    const ic = add(b, "span", null, "ea-tile-icon");
    ic.dataset.eaIc = "videoLessons";
    ic.innerHTML = icon("video", 22);
    add(b, "span", "Video Lessons", "ea-tile-label");
    add(b, "span", "Tips & tricks from YouTube", "ea-tile-sub");
    add(b, "span", "›", "ea-tile-arrow");
    box.appendChild(b);
  }
}

onAuthStateChanged(auth, async user => {
  me = null;
  lib = null;
  filter = { cat: "all", q: "" };
  if (!user) return;
  try {
    const snap = await getDoc(doc(db, "users", user.uid));
    const p = snap.exists() ? snap.data() : null;
    if (!p || p.status !== "active") return;
    me = { ...p, uid: user.uid };
    drawTile();
    if (p.role === "student") { try { lib = await load(); } catch (e) { /* ignore */ } drawTile(); }
  } catch (e) { console.error("Videos:", e); }
});

(function watch() {
  const s = $("studentDashboard"), t = $("teacherDashboard"), a = $("adminDashboard");
  if (!s || !t || !a) { setTimeout(watch, 500); return; }
  let busy = false;
  const again = () => {
    if (!me || busy) return;
    busy = true;
    requestAnimationFrame(() => { drawTile(); busy = false; });
  };
  [s, t, a].forEach(el => new MutationObserver(again).observe(el, { childList: true, subtree: true }));
})();

window.addEventListener("click", event => {
  if (!me) return;
  const b = event.target.closest('[data-page="videoLessons"]');
  if (!b) return;
  event.preventDefault();
  event.stopImmediatePropagation();
  openLibrary();
}, true);
