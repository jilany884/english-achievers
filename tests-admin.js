// =====================================================
// ENGLISH ACHIEVERS – MANAGE IELTS TESTS (Admin)
// One page with every Listening, Reading, Writing and
// Speaking test:
// - search and filter (skill, Practice / Mock / Hidden)
// - who can see it (all batches, some batches, hidden, Mock only)
// - how many students did it and their average band
// - copy, delete, and a shortcut to edit the questions
// =====================================================

import {
  auth, db, doc, getDoc, getDocs, setDoc, updateDoc, deleteDoc, collection,
  serverTimestamp, onAuthStateChanged
} from "./firebase.js";
import { icon } from "./theme.js";
import { withStaffKeys, saveTest, protectCard } from "./answer-keys.js";

const $ = id => document.getElementById(id);
let me = null;
let state = { skill: "all", type: "all", q: "" };
let cache = null;   // { items, batches, attempts }

const SKILL = {
  listening: ["Listening", "headphones", "#ECEEFB", "#283593", "adminListening"],
  reading: ["Reading", "book", "#E5F4EC", "#17724B", "adminReading"],
  writing: ["Writing", "pen", "#FFF3DD", "#9A6200", "adminWriting"],
  speaking: ["Speaking", "mic", "#FDE8EB", "#C8102E", "adminSpeaking"]
};
const TASK = { "task1-academic": "Task 1 · Academic", "task1-general": "Task 1 · General Training", task2: "Task 2" };
const MODULE = { academic: "Academic", general: "General Training", both: "AC + GT" };
const BANDS = {
  listening: [[39, 9], [37, 8.5], [35, 8], [32, 7.5], [30, 7], [26, 6.5], [23, 6], [18, 5.5], [16, 5], [13, 4.5], [10, 4], [8, 3.5], [6, 3], [4, 2.5]],
  reading: [[39, 9], [37, 8.5], [35, 8], [33, 7.5], [30, 7], [27, 6.5], [23, 6], [19, 5.5], [15, 5], [13, 4.5], [10, 4], [8, 3.5], [6, 3], [4, 2.5]]
};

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
function when(t) {
  if (!t) return "";
  const d = Math.floor((Date.now() - t) / 864e5);
  if (d < 1) return "today";
  if (d === 1) return "yesterday";
  if (d < 30) return d + " days ago";
  return new Date(t).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" });
}
function bandOf(a) {
  if (a.skill === "listening" || a.skill === "reading") {
    try {
      const j = JSON.parse(a.answerText || "{}");
      const total = Number(j.total) || 0;
      if (!total || j.correct === null) return null;
      const raw = Math.round((Number(j.correct) || 0) / total * 40);
      const r = BANDS[a.skill].find(([min]) => raw >= min);
      return r ? r[1] : 2;
    } catch (e) { return null; }
  }
  return a.status === "reviewed" && typeof a.score === "number" ? a.score : null;
}
function questionsOf(item) {
  if (typeof item.questionCount === "number") return item.questionCount;
  const secs = Array.isArray(item.sections) ? item.sections : [];
  const n = secs.reduce((s, x) => s + (Array.isArray(x.questions) ? x.questions.length : 0), 0);
  return n || (Array.isArray(item.questions) ? item.questions.length : 0);
}
function typeOf(item) {
  if (item.forMock) return "mock";
  const ids = Array.isArray(item.batchIds) ? item.batchIds : [];
  if (!ids.length) return "hidden";
  return "practice";
}
function audience(item, batches) {
  if (item.forMock) return ["🎯 Mock only", "#FDE8EB", "#C8102E"];
  const ids = Array.isArray(item.batchIds) ? item.batchIds : [];
  if (ids.includes("ALL")) return ["All batches", "#E5F4EC", "#17724B"];
  if (!ids.length) return ["Hidden (draft)", "#F1F3F8", "#5A6482"];
  const names = ids.map(id => (batches.find(b => b.id === id) || {}).name || "?");
  return [names.length > 2 ? names.length + " batches" : names.join(", "), "#ECEEFB", "#283593"];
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
function showContent() {
  ["authSection", "pendingSection", "restrictedSection", "dashboardSection"].forEach(id => {
    const el = $(id);
    if (el) el.classList.add("hidden");
  });
  const c = $("contentSection");
  if (c) c.classList.remove("hidden");
}
function openTool(page) {
  const b = document.querySelector('#adminDashboard .ea-tiles [data-page="' + page + '"]');
  if (b) b.click();
  else alert("This page is still loading. Please try again in a moment.");
}

// =====================================
// STYLE
// =====================================

function style() {
  if ($("taCss")) return;
  const s = document.createElement("style");
  s.id = "taCss";
  s.textContent = `
  .ta{color:#10173A}
  .ta *{box-sizing:border-box}
  .ta button{font-family:inherit;cursor:pointer;-webkit-tap-highlight-color:transparent}
  .ta h2.ta-title{margin:0 0 4px;font-size:22px}
  .ta .ta-sub{margin:0 0 14px;font-size:13px;color:#5A6482}
  .ta-sum{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:8px;margin:0 0 14px}
  .ta-sum button{border:1px solid #E5E8F2;background:#fff;border-radius:14px;padding:10px 4px;text-align:center;color:#10173A}
  .ta-sum b{display:block;font-size:22px}
  .ta-sum small{display:block;font-size:12px;color:#5A6482;font-weight:600}
  .ta-sum button.on{background:#141C5E;border-color:#141C5E;color:#fff}
  .ta-sum button.on small{color:#C9CEF0}
  .ta-tabs{display:flex;gap:6px;overflow-x:auto;margin:0 0 10px;padding-bottom:2px}
  .ta-tabs button{flex:none;border:1px solid #E5E8F2;background:#fff;border-radius:999px;padding:8px 13px;font-size:13px;color:#10173A}
  .ta-tabs button.on{background:#283593;border-color:#283593;color:#fff;font-weight:700}
  .ta input[type=search]{width:100%;padding:11px 12px;margin:0 0 12px;font-size:15px;border:1px solid #D9DDEA;border-radius:12px;background:#fff}
  .ta-new{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:8px;margin:0 0 16px}
  .ta-new button{border:0;border-radius:12px;padding:10px 4px;font-size:12px;font-weight:700;display:flex;flex-direction:column;align-items:center;gap:4px}
  .ta-card{background:#fff;border:1px solid #E5E8F2;border-radius:16px;padding:14px;margin:0 0 10px}
  .ta-top{display:flex;gap:12px;align-items:flex-start;width:100%;border:0;background:none;padding:0;text-align:left;color:#10173A}
  .ta-ic{width:42px;height:42px;border-radius:12px;display:grid;place-items:center;flex:none}
  .ta-tt{flex:1;min-width:0}
  .ta-tt b{display:block;font-size:15px;line-height:1.3}
  .ta-tt small{display:block;font-size:12px;color:#5A6482;margin-top:2px}
  .ta-pill{font-size:12px;font-weight:800;padding:4px 9px;border-radius:999px;white-space:nowrap;display:inline-block}
  .ta-stats{display:flex;gap:14px;flex-wrap:wrap;margin-top:10px;font-size:12px;color:#5A6482}
  .ta-stats b{color:#10173A;font-size:13px}
  .ta-more{margin-top:12px;padding-top:12px;border-top:1px solid #EEF0F6}
  .ta-more label{font-size:12px;font-weight:700;color:#5A6482;display:block;margin-bottom:4px}
  .ta-more select{width:100%;padding:10px;font-size:14px;border:1px solid #D9DDEA;border-radius:10px;margin:0 0 10px;background:#fff}
  .ta-checks{background:#F7F8FC;border-radius:10px;padding:8px 10px;margin:0 0 10px}
  .ta-checks label{display:flex;align-items:center;gap:10px;font-weight:500;color:#10173A;font-size:14px;margin:6px 0}
  .ta-checks input{width:18px;height:18px;margin:0}
  .ta-acts{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:8px}
  .ta-btn{border:0;border-radius:10px;padding:10px;font-weight:700;font-size:13px;background:#ECEEFB;color:#283593}
  .ta-main{background:#283593;color:#fff}
  .ta-del{background:#FDE8EB;color:#C8102E}
  .ta-empty{text-align:center;color:#5A6482;font-size:14px;padding:24px 8px}
  .ta-msg{font-size:12.5px;margin:8px 0 0}
  `;
  document.head.appendChild(s);
}

// =====================================
// DATA
// =====================================

async function load() {
  const [it, bt, at] = await Promise.all([
    getDocs(collection(db, "practiceItems")),
    getDocs(collection(db, "batches")),
    getDocs(collection(db, "practiceAttempts")).catch(() => null)
  ]);
  const items = [], batches = [], attempts = [];
  it.forEach(d => { const x = { id: d.id, ...d.data() }; if (SKILL[x.skill]) items.push(x); });
  bt.forEach(d => { const x = { id: d.id, ...d.data() }; if (x.status !== "inactive" && x.status !== "archived") batches.push(x); });
  if (at) at.forEach(d => attempts.push(d.data()));
  batches.sort((a, b) => (a.name || "").localeCompare(b.name || ""));
  items.sort((a, b) => ms(b.createdAt) - ms(a.createdAt));
  const stats = {};
  attempts.forEach(a => {
    if (!a.practiceId) return;
    const s = stats[a.practiceId] || (stats[a.practiceId] = { n: 0, students: new Set(), bands: [], last: 0, waiting: 0 });
    s.n++;
    if (a.studentId) s.students.add(a.studentId);
    const b = bandOf(a);
    if (b != null) s.bands.push(b);
    s.last = Math.max(s.last, ms(a.submittedAt));
    if (a.status === "submitted" && (a.skill === "writing" || a.skill === "speaking")) s.waiting++;
  });
  return { items, batches, stats };
}

// =====================================
// PAGE
// =====================================

async function openTests() {
  style();
  showContent();
  window.scrollTo(0, 0);
  const content = $("pageContent");
  content.innerHTML = "";
  const wrap = add(content, "div", null, "ta");
  add(wrap, "h2", "Manage IELTS Tests", "ta-title");
  add(wrap, "p", "All Listening, Reading, Writing and Speaking tests in one place.", "ta-sub");
  protectCard(add(wrap, "div"));
  const body = add(wrap, "div");
  add(body, "p", "Loading tests…", "ta-empty");
  try { cache = await load(); } catch (e) {
    body.innerHTML = "";
    add(body, "p", "Unable to load: " + e.message, "ta-empty");
    return;
  }
  draw(body);
}

function draw(body) {
  body.innerHTML = "";
  const { items, batches, stats } = cache;

  // new test
  const nw = add(body, "div", null, "ta-new");
  Object.entries(SKILL).forEach(([k, [name, ic, bg, ink, page]]) => {
    const b = add(nw, "button");
    b.type = "button";
    b.style.background = bg; b.style.color = ink;
    b.innerHTML = icon(ic, 20);
    add(b, "span", "+ " + name);
    b.addEventListener("click", () => openTool(page));
  });

  // summary = type filter
  const bySkill = items.filter(i => state.skill === "all" || i.skill === state.skill);
  const sum = add(body, "div", null, "ta-sum");
  [["all", "All"], ["practice", "Practice"], ["mock", "Mock only"], ["hidden", "Hidden"]].forEach(([k, t]) => {
    const b = add(sum, "button", null, state.type === k ? "on" : "");
    b.type = "button";
    add(b, "b", String(bySkill.filter(i => k === "all" || typeOf(i) === k).length));
    add(b, "small", t);
    b.addEventListener("click", () => { state.type = k; draw(body); });
  });

  // skill tabs
  const tabs = add(body, "div", null, "ta-tabs");
  [["all", "All skills"], ...Object.entries(SKILL).map(([k, v]) => [k, v[0]])].forEach(([k, t]) => {
    const n = items.filter(i => (k === "all" || i.skill === k) && (state.type === "all" || typeOf(i) === state.type)).length;
    const b = add(tabs, "button", t + " · " + n, state.skill === k ? "on" : "");
    b.type = "button";
    b.addEventListener("click", () => { state.skill = k; draw(body); });
  });

  const search = document.createElement("input");
  search.type = "search";
  search.placeholder = "Search test name";
  search.value = state.q;
  body.appendChild(search);
  const list = add(body, "div");
  const drawList = () => {
    list.innerHTML = "";
    const q = state.q.trim().toLowerCase();
    const shown = items.filter(i => (state.skill === "all" || i.skill === state.skill) &&
      (state.type === "all" || typeOf(i) === state.type) && (!q || String(i.title || "").toLowerCase().includes(q)));
    if (!shown.length) { add(list, "p", items.length ? "No test matches." : "No tests yet. Create one with the buttons above.", "ta-empty"); return; }
    shown.forEach(i => card(list, i, batches, stats[i.id], body));
  };
  search.addEventListener("input", () => { state.q = search.value; drawList(); });
  drawList();
}

function card(list, item, batches, st, body) {
  const [name, ic, bg, ink, page] = SKILL[item.skill];
  const c = add(list, "div", null, "ta-card");
  const top = add(c, "button", null, "ta-top");
  top.type = "button";
  const i = add(top, "div", null, "ta-ic");
  i.style.background = bg; i.style.color = ink;
  i.innerHTML = icon(ic, 20);
  const tt = add(top, "div", null, "ta-tt");
  add(tt, "b", item.title || name + " test");
  const bits = [name];
  if (item.skill === "writing") bits.push(TASK[item.task] || item.task || "");
  if (item.skill === "reading" && item.module) bits.push(MODULE[item.module] || item.module);
  const q = questionsOf(item);
  if (q) bits.push(q + " questions");
  if (item.minutes) bits.push(item.minutes + " min");
  if (Array.isArray(item.sections) && item.sections.length > 1) bits.push(item.sections.length + " parts");
  add(tt, "small", bits.filter(Boolean).join(" · "));
  const [aud, abg, aink] = audience(item, batches);
  const p = add(tt, "span", aud, "ta-pill");
  p.style.cssText += ";margin-top:6px;background:" + abg + ";color:" + aink;
  const ar = add(top, "span");
  ar.style.cssText = "color:#B6BCD3;line-height:0;flex:none;margin-top:10px;transition:transform .2s";
  ar.innerHTML = icon("arrow", 18);

  const s = add(c, "div", null, "ta-stats");
  const avgB = st && st.bands.length ? Math.round(st.bands.reduce((a, b) => a + b, 0) / st.bands.length * 2) / 2 : null;
  const stat = (k, v) => { const x = add(s, "span", k + " "); add(x, "b", v); };
  stat("Done by", st ? st.students.size + (st.students.size === 1 ? " student" : " students") : "0 students");
  stat("Avg band", avgB == null ? "–" : avgB.toFixed(1));
  if (st && st.waiting) stat("To score", String(st.waiting));
  stat(st && st.last ? "Last used" : "Added", st && st.last ? when(st.last) : when(ms(item.createdAt)) || "–");

  const more = add(c, "div", null, "ta-more");
  more.style.display = "none";
  top.addEventListener("click", () => {
    const open = more.style.display === "none";
    more.style.display = open ? "block" : "none";
    ar.style.transform = open ? "rotate(90deg)" : "";
    if (open && !more.firstChild) actions(more, item, batches, st, body);
  });
}

function actions(box, item, batches, st, body) {
  const used = st ? st.n : 0;
  // ---------- who can see it
  add(box, "label", "Who can see this test?");
  const mode = document.createElement("select");
  [["ALL", "All batches (practice)"], ["SOME", "Selected batches only"], ["NONE", "Hidden (draft)"], ["MOCK", "🎯 Mock Test only"]].forEach(([v, t]) => {
    const o = add(mode, "option", t); o.value = v;
  });
  const ids = Array.isArray(item.batchIds) ? item.batchIds : [];
  mode.value = item.forMock ? "MOCK" : ids.includes("ALL") ? "ALL" : ids.length ? "SOME" : "NONE";
  box.appendChild(mode);
  const checks = add(box, "div", null, "ta-checks");
  const boxes = batches.map(b => {
    const l = add(checks, "label");
    const ch = document.createElement("input");
    ch.type = "checkbox"; ch.value = b.id; ch.checked = ids.includes(b.id);
    l.appendChild(ch);
    add(l, "span", b.name || "Batch");
    return ch;
  });
  if (!batches.length) add(checks, "span", "No batches yet.");
  const sync = () => { checks.style.display = mode.value === "SOME" ? "block" : "none"; };
  mode.addEventListener("change", sync);
  sync();
  const save = add(box, "button", "Save who can see it", "ta-btn ta-main");
  save.type = "button";
  save.style.cssText = "width:100%;margin-bottom:10px";
  const msg = add(box, "p", "", "ta-msg");
  save.addEventListener("click", async () => {
    let batchIds, forMock = false;
    if (mode.value === "ALL") batchIds = ["ALL"];
    else if (mode.value === "NONE") batchIds = [];
    else if (mode.value === "MOCK") { batchIds = []; forMock = true; }
    else {
      batchIds = boxes.filter(b => b.checked).map(b => b.value);
      if (!batchIds.length) { msg.style.color = "#C8102E"; msg.textContent = "Tick at least one batch."; return; }
    }
    save.disabled = true;
    try {
      await updateDoc(doc(db, "practiceItems", item.id), { batchIds, forMock });
      item.batchIds = batchIds;
      item.forMock = forMock;
      toast("✓ Saved");
      draw(body);
    } catch (e) { msg.style.color = "#C8102E"; msg.textContent = "Could not save: " + e.message; save.disabled = false; }
  });

  // ---------- other actions
  const acts = add(box, "div", null, "ta-acts");
  const edit = add(acts, "button", "✏️ Edit questions", "ta-btn");
  edit.type = "button";
  edit.addEventListener("click", () => {
    toast("Find “" + (item.title || "the test") + "” in the list and tap ✏️ Edit");
    openTool(SKILL[item.skill][4]);
  });
  const copy = add(acts, "button", "📄 Make a copy", "ta-btn");
  copy.type = "button";
  copy.addEventListener("click", async () => {
    if (!(await eaConfirm("Make a copy of “" + (item.title || "this test") + "”? The copy is hidden until you choose who can see it."))) return;
    copy.disabled = true;
    try {
      const data = { ...item };
      delete data.id;
      const fresh = { ...data, title: (item.title || "Test") + " (copy)", batchIds: [], forMock: false,
        createdBy: me.uid, createdByName: me.name || "Admin", createdAt: serverTimestamp() };
      let newId;
      if (item.skill === "listening" || item.skill === "reading") {
        // answers live in practiceKeys: copy them too
        await withStaffKeys([data]);
        newId = await saveTest(null, fresh, item.skill);
      } else {
        const ref = doc(collection(db, "practiceItems"));
        await setDoc(ref, fresh);
        newId = ref.id;
      }
      const ref = { id: newId };
      cache.items.unshift({ ...data, id: ref.id, title: (item.title || "Test") + " (copy)", batchIds: [], forMock: false, createdAt: Date.now() });
      toast("✓ Copy made (hidden)");
      state.type = "all";
      draw(body);
    } catch (e) { toast("Could not copy: " + e.message, true); copy.disabled = false; }
  });
  const del = add(acts, "button", "🗑 Delete", "ta-btn ta-del");
  del.type = "button";
  del.style.gridColumn = "1 / -1";
  if (used) {
    del.textContent = "🗑 Cannot delete – " + used + " attempt" + (used === 1 ? "" : "s");
    del.disabled = true;
    del.style.opacity = ".6";
    add(box, "p", "Students already did this test, so it stays for their results. Choose “Hidden (draft)” to remove it from practice.", "ta-msg")
      .style.color = "#5A6482";
  }
  del.addEventListener("click", async () => {
    if (used) return;
    if (!(await eaConfirm("Delete “" + (item.title || "this test") + "” for ever? Mock days already created keep their own copy."))) return;
    del.disabled = true;
    try {
      await deleteDoc(doc(db, "practiceItems", item.id));
      if (item.skill === "listening" || item.skill === "reading") {
        await deleteDoc(doc(db, "practiceKeys", item.id)).catch(() => {});
      }
      cache.items = cache.items.filter(x => x.id !== item.id);
      toast("Test deleted");
      draw(body);
    } catch (e) { toast("Could not delete: " + e.message, true); del.disabled = false; }
  });
}

// =====================================
// TILE + START
// =====================================

function addTile() {
  const box = $("eaPracticeTiles");
  if (!box || !me || box.querySelector('[data-page="adminTests"]')) return;
  const b = document.createElement("button");
  b.type = "button";
  b.className = "tool-item";
  b.dataset.page = "adminTests";
  b.dataset.tile = "1";
  const ic = add(b, "span", null, "ea-tile-icon");
  ic.dataset.eaIc = "adminTests";
  ic.innerHTML = icon("library", 22);
  add(b, "span", "Manage IELTS Tests", "ea-tile-label");
  add(b, "span", "All tests · who sees them · results", "ea-tile-sub");
  add(b, "span", "›", "ea-tile-arrow");
  box.prepend(b);
}

onAuthStateChanged(auth, async user => {
  me = null;
  cache = null;
  if (!user) return;
  try {
    const snap = await getDoc(doc(db, "users", user.uid));
    const p = snap.exists() ? snap.data() : null;
    if (p && p.role === "admin") { me = { ...p, uid: user.uid }; addTile(); }
  } catch (e) { /* ignore */ }
});
(function watch() {
  const a = $("adminDashboard");
  if (!a) { setTimeout(watch, 500); return; }
  new MutationObserver(() => { if (me) addTile(); }).observe(a, { childList: true, subtree: true });
})();
window.addEventListener("click", event => {
  if (!me) return;
  if (!event.target.closest('[data-page="adminTests"]')) return;
  event.preventDefault();
  event.stopImmediatePropagation();
  openTests();
}, true);
