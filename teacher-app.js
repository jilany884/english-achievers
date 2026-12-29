// =====================================================
// ENGLISH ACHIEVERS – TEACHER APP
// 1. Teacher's own bottom bar: Home · Students · Score · Profile
// 2. "Score" – one list of everything waiting for a mark:
//    Writing, Speaking, Homework and Mock Tests (oldest first)
// 3. Teacher profile – photo, details, my batches, password
// =====================================================

import { FEATURES } from "./ea-features.js";
import {
  auth, db, doc, getDoc, getDocs, updateDoc, collection, query, where,
  serverTimestamp, onAuthStateChanged, batchWork
} from "./firebase.js";
import { icon } from "./theme.js";
import { emptyCard } from "./ea-premium.js";
import { todaysClasses, openClass, drawBatchRoutine, comingFor } from "./classes.js";
import { welcomeBox } from "./ea-welcome.js";

const AUTH_CDN = "https://www.gstatic.com/firebasejs/13.5.1/firebase-auth.js";
const STORE_CDN = "https://www.gstatic.com/firebasejs/13.5.1/firebase-firestore.js";
const $ = id => document.getElementById(id);
const DAY = 864e5;

let teacher = null;      // logged-in teacher
let queueCache = null;   // last loaded Score list
let filter = "all";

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
function localToday() {
  const d = new Date();
  return d.getFullYear() + "-" + String(d.getMonth() + 1).padStart(2, "0") + "-" + String(d.getDate()).padStart(2, "0");
}
function waited(t) {
  if (!t) return "";
  const m = Math.round((Date.now() - t) / 60000);
  if (m < 60) return Math.max(1, m) + " min";
  const h = Math.round(m / 60);
  if (h < 24) return h + " h";
  const d = Math.floor(h / 24);
  return d + (d === 1 ? " day" : " days");
}
async function withTimeout(promise, msLimit = 20000) {
  let t;
  const timer = new Promise((_, reject) => { t = setTimeout(() => reject(new Error("The internet is slow. Please try again.")), msLimit); });
  try { return await Promise.race([promise, timer]); } finally { clearTimeout(t); }
}
let rawStore = null;
async function updateRaw(ref, data) {     // so the activity log does not copy the photo
  try {
    if (!rawStore) rawStore = await import(STORE_CDN);
    await rawStore.updateDoc(ref, data);
  } catch (e) {
    if (e && e.code === "permission-denied") throw e;
    await updateDoc(ref, data);
  }
}
function batchIds() {
  return (Array.isArray(teacher && teacher.assignedBatches) ? teacher.assignedBatches : [])
    .map(x => typeof x === "string" ? x : x && x.id).filter(Boolean);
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
function openTool(page) {
  // the real tool buttons live (hidden) on the teacher dashboard
  const b = document.querySelector('#teacherDashboard .tools-list [data-page="' + page + '"]');
  if (b) b.click();
  else alert("This tool is still loading. Please try again in a moment.");
}
const AV = ["#283593", "#C8102E", "#1A2270", "#3644B5", "#A30D25", "#4A57C9"];
function avatar(parent, name, photo, size) {
  const a = add(parent, "div", photo ? "" : (name || "?").charAt(0).toUpperCase(), "tp-av");
  if (size) { a.style.width = a.style.height = size + "px"; a.style.fontSize = Math.round(size / 2.6) + "px"; }
  if (photo) a.style.backgroundImage = "url(" + photo + ")";
  else a.style.background = AV[(name || "?").charCodeAt(0) % AV.length];
  return a;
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

// =====================================
// STYLE
// =====================================

function style() {
  if ($("tpCss")) return;
  const s = document.createElement("style");
  s.id = "tpCss";
  s.textContent = `
  body.ea-teacher-on #bottomNav [data-page="mock"],
  body.ea-teacher-on #bottomNav [data-page="assignments"]{display:none!important}
  #bottomNav .tp-nav{position:relative}
  #bottomNav .tp-nav em{position:absolute;top:2px;left:calc(50% + 6px);min-width:18px;height:18px;border-radius:9px;background:#C8102E;
    color:#fff;font:800 10px/18px Arial,sans-serif;font-style:normal;text-align:center;padding:0 4px}
  .tp{color:#10173A}
  .tp *{box-sizing:border-box}
  .tp button{font-family:inherit;cursor:pointer;-webkit-tap-highlight-color:transparent}
  .tp h2.tp-title{margin:0 0 4px;font-size:22px;color:#10173A}
  .tp .tp-sub{margin:0 0 14px;font-size:13px;color:#5A6482}
  .tp-card{background:#fff;border:1px solid #E5E8F2;border-radius:18px;padding:16px;margin:0 0 14px}
  .tp-card h3{margin:0 0 8px;font-size:16px;display:flex;align-items:center;gap:8px}
  .tp-av{width:42px;height:42px;border-radius:50%;flex:none;display:grid;place-items:center;color:#fff;font-weight:800;
    background-size:cover;background-position:center}
  .tp-sum{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:8px;margin:0 0 14px}
  .tp-sum button{border:1px solid #E5E8F2;background:#fff;border-radius:14px;padding:10px 6px;text-align:center;color:#10173A}
  .tp-sum button b{display:block;font-size:20px}
  .tp-sum button small{display:block;font-size:12px;color:#5A6482;font-weight:600}
  .tp-sum button.on{background:#141C5E;border-color:#141C5E;color:#fff}
  .tp-sum button.on small{color:#C9CEF0}
  .tp-row{display:flex;align-items:center;gap:12px;width:100%;padding:12px 0;border:0;border-top:1px solid #EEF0F6;background:none;
    text-align:left;color:#10173A}
  .tp-row:first-child{border-top:0}
  .tp-rt{flex:1;min-width:0}
  .tp-rt b{display:block;font-size:14px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
  .tp-rt small{display:block;font-size:12px;color:#5A6482;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
  .tp-pill{font-size:12px;font-weight:800;padding:4px 9px;border-radius:999px;white-space:nowrap;flex:none}
  .tp-wait{font-size:12px;font-weight:700;white-space:nowrap;text-align:right;flex:none;min-width:56px}
  .tp-empty{color:#5A6482;font-size:14px;padding:16px 4px;text-align:center}
  .tp-head{border-radius:22px;padding:20px 18px;background:#1A2270;color:#fff;display:flex;gap:14px;align-items:center;margin:0 0 12px}
  .tp-head h2{margin:0 0 4px;font-size:20px;color:#fff}
  .tp-head p{margin:0 0 3px;font-size:12.5px;color:#C9CEF0;word-break:break-word}
  .tp-head .tp-av{border:3px solid #fff;cursor:pointer}
  .tp-badge{display:inline-block;margin-top:6px;padding:4px 10px;border-radius:12px;background:#C8102E;font-size:12px;font-weight:800}
  .tp-btn{border:0;border-radius:12px;padding:12px 14px;font-weight:700;font-size:14px;background:#283593;color:#fff}
  .tp-grey{border:0;border-radius:10px;padding:9px 12px;font-weight:700;font-size:13px;background:#ECEEFB;color:#283593}
  .tp input,.tp textarea{width:100%;padding:12px;margin:5px 0 12px;font-size:15px;border:1px solid #D9DDEA;border-radius:10px;font-family:inherit}
  .tp label{font-size:12px;font-weight:700;color:#5A6482}
  .tp-kv{display:flex;gap:10px;padding:9px 0;border-top:1px solid #F0F2F7;font-size:14px}
  .tp-kv:first-of-type{border-top:0}
  .tp-kv span{color:#5A6482;min-width:78px}
  .tp-msg{font-size:13px;margin:6px 0 0}
  .tp-stats{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:8px;margin:0 0 14px}
  .tp-stats div{background:#fff;border:1px solid #E5E8F2;border-radius:14px;padding:10px;text-align:center}
  .tp-stats b{display:block;font-size:20px}
  .tp-stats small{font-size:12px;color:#5A6482;font-weight:600}
  `;
  document.head.appendChild(s);
}

// =====================================
// 1. BOTTOM BAR
// =====================================

function navButton(page, label, ic, after) {
  const nav = $("bottomNav");
  if (!nav || nav.querySelector('[data-page="' + page + '"]')) return;
  const b = document.createElement("button");
  b.type = "button";
  b.dataset.page = page;
  b.dataset.eaIc = "1";          // theme.js: icon already added
  b.className = "tp-nav";
  const s = add(b, "span", null, "ea-nav-ic");
  s.innerHTML = icon(ic, 22);
  add(b, "small", label);
  after.after(b);
}

function setNav() {
  const nav = $("bottomNav");
  if (!nav) return;
  if (!teacher) {
    document.body.classList.remove("ea-teacher-on");
    nav.querySelectorAll(".tp-nav").forEach(b => b.remove());
    return;
  }
  style();
  document.body.classList.add("ea-teacher-on");
  const home = nav.querySelector('[data-page="dashboard"]');
  if (!home) return;
  navButton("teacherScore", "Score", "check", home);
  navButton("teacherBatches", "Batches", "school", home);    // My Batches → batch → students
  hideOldTools();
  badge();
}

function badge() {
  const b = document.querySelector('#bottomNav [data-page="teacherScore"]');
  if (!b) return;
  let em = b.querySelector("em");
  const n = queueCache ? queueCache.length : 0;
  if (!n) { if (em) em.remove(); return; }
  if (!em) em = add(b, "em");
  em.textContent = n > 99 ? "99+" : String(n);
}

// =====================================
// 2. SCORE – everything waiting for a mark
// =====================================

const KIND = {
  writing: ["Writing", "#ECEEFB", "#283593", "teacherWriting"],
  speaking: ["Speaking", "#E5F4EC", "#17724B", "teacherSpeaking"],
  homework: ["Homework", "#FFF3DD", "#9A6200", "teacherSubmissions"],
  mock: ["Mock Test", "#FDE8EB", "#C8102E", "teacherMock"]
};


// =====================================================
// SHARED BATCH DATA (read once, kept 5 minutes)
// The Score list, "Today's work" and My Batches all need the same
// answers, homework and mock results of each batch. They used to read
// them separately every time the teacher came back home (~740 reads).
// Now one read is shared and kept for 10 minutes; when the teacher gives
// a mark or changes homework, it is read again straight away.
// =====================================================
const KEEP_MS = 10 * 60000;   // 10 minutes
const batchCache = {};
const WATCHED = ["practiceAttempts", "submissions", "mockResults", "assignments", "users", "batches"];
window.addEventListener("ea-wrote", e => {
  if (WATCHED.includes(e.detail && e.detail.col)) Object.keys(batchCache).forEach(k => delete batchCache[k]);
});
function cached(key, read) {
  const c = batchCache[key];
  if (c && Date.now() - c.t < KEEP_MS) return c.p;
  const p = read().catch(() => null);
  batchCache[key] = { t: Date.now(), p };
  return p;
}
// only work still waiting for a mark + the last 31 days (firebase.js batchWork)
const attemptsOf = id => cached("att:" + id, () => batchWork("practiceAttempts", id));
const submissionsOf = id => cached("sub:" + id, () => batchWork("submissions", id));
const mocksOf = id => cached("mock:" + id, () => getDocs(query(collection(db, "mockResults"), where("batchId", "==", id))));
const studentsOf = id => cached("st:" + id, () => getDocs(query(collection(db, "users"), where("role", "==", "student"), where("batchId", "==", id))));
const batchDoc = id => cached("b:" + id, () => getDoc(doc(db, "batches", id)));

async function loadQueue() {
  const ids = batchIds();
  const today = localToday();
  const out = [];
  const safe = p => p.catch(() => null);
  const names = {};
  const lists = await Promise.all(ids.map(id => Promise.all([
    batchDoc(id), attemptsOf(id), submissionsOf(id), mocksOf(id)
  ])));
  const spk = await safe(getDocs(query(collection(db, "mockResults"), where("speakingExaminerId", "==", teacher.uid))));

  lists.forEach(([b], i) => { names[ids[i]] = b && b.exists() ? (b.data().name || "") : ""; });
  lists.forEach(([, att, subs, mocks], i) => {
    const batch = names[ids[i]] || "My batch";
    if (att) att.forEach(d => {
      const a = d.data();
      if (a.status !== "submitted" || (a.skill !== "writing" && a.skill !== "speaking")) return;
      out.push({ kind: a.skill, name: a.studentName || "Student", sid: a.studentId, title: a.practiceTitle || (a.skill === "writing" ? "Writing answer" : "Speaking answer"),
        batch, t: ms(a.submittedAt) });
    });
    if (subs) subs.forEach(d => {
      const s = d.data();
      if (s.status !== "submitted") return;
      out.push({ kind: "homework", name: s.studentName || "Student", sid: s.studentId, title: s.assignmentTitle || "Homework", batch, t: ms(s.submittedAt) });
    });
    if (mocks) mocks.forEach(d => {
      const r = d.data();
      if (r.stage !== "done" || !r.writing || typeof r.writingBand === "number") return;
      out.push({ kind: "writing", mock: true, name: r.studentName || "Student", sid: r.studentId, title: "Mock Writing – " + (r.sessionTitle || "Mock Test"),
        batch, t: ms(r.updatedAt || r.createdAt) });
    });
  });
  if (spk) spk.forEach(d => {
    const r = d.data();
    if (typeof r.speakingBand === "number" || !r.speakingDate || r.speakingDate > today) return;
    out.push({ kind: "speaking", mock: true, name: r.studentName || "Student", sid: r.studentId, title: "Mock Speaking – " + (r.sessionTitle || "Mock Test"),
      batch: names[r.batchId] || r.batchName || "", t: ms(r.speakingDate + "T" + (r.slotTime || "09:00")) });
  });
  out.sort((a, b) => (a.t || 9e15) - (b.t || 9e15));     // oldest first
  return out;
}

async function refreshQueue() {
  if (!teacher) return;
  try { queueCache = await loadQueue(); } catch (e) { console.error("Score list:", e); }
  badge();
  refreshToday();
}

async function openScore() {
  style();
  showContent();
  const content = $("pageContent");
  content.innerHTML = "";
  const wrap = add(content, "div", null, "tp");
  add(wrap, "h2", "Score & Review", "tp-title");
  add(wrap, "p", "Everything your students handed in that still needs a mark. Oldest first.", "tp-sub");
  const body = add(wrap, "div");
  if (!queueCache) add(body, "p", "Loading…", "tp-empty");
  else drawScore(body);
  await refreshQueue();
  if (body.isConnected) drawScore(body);
}

function drawScore(body) {
  body.innerHTML = "";
  const list = queueCache || [];
  const count = k => list.filter(x => k === "all" || x.kind === k).length;

  const sum = add(body, "div", null, "tp-sum");
  sum.style.gridTemplateColumns = "repeat(4,minmax(0,1fr))";
  [["all", "All"], ["writing", "Writing"], ["speaking", "Speaking"], ["homework", "Homework"]].forEach(([k, text]) => {
    const b = add(sum, "button", null, filter === k ? "on" : "");
    b.type = "button";
    add(b, "b", String(count(k)));
    add(b, "small", text);
    b.addEventListener("click", () => { filter = k; drawScore(body); });
  });

  const shown = list.filter(x => filter === "all" || x.kind === filter);
  const card = add(body, "div", null, "tp-card");
  if (!shown.length) {
    const names = { writing: "writing", speaking: "speaking", homework: "homework" };
    emptyCard(card, {
      icon: "check", ok: true, small: true,
      title: filter === "all" ? "Nothing is waiting. Well done!" : "No " + names[filter] + " is waiting",
      text: "New work will show here as soon as a student hands it in."
    });
  }
  shown.forEach(x => {
    const [kName, , , page] = KIND[x.mock ? "mock" : x.kind];   // a mock answer opens the Mock page
    const r = add(card, "button", null, "tp-row");
    r.type = "button";
    avatar(r, x.name, null, 40);
    const tx = add(r, "div", null, "tp-rt");
    add(tx, "b", x.name);
    add(tx, "small", (x.mock ? "" : kName + ": ") + x.title + (x.batch ? ", " + x.batch : ""));
    const days = x.t ? (Date.now() - x.t) / DAY : 0;
    const w = add(r, "span", x.t ? waited(x.t) : "", "tp-wait");
    w.style.color = days > 2 ? "#C8102E" : days > 1 ? "#9A6200" : "#5A6482";
    r.title = "Open " + kName + " to score";
    r.addEventListener("click", () => openTool(page));
  });
  if (shown.length) {
    const n = add(body, "p", "Tap a row to open that page and give the mark. Red = waiting more than 2 days.", "tp-sub");
    n.style.textAlign = "center";
  }

  // shortcuts to the full tools
  const tools = add(body, "div", null, "tp-card");
  add(tools, "h3", "All scoring tools");
  const g = add(tools, "div");
  g.style.cssText = "display:grid;grid-template-columns:1fr 1fr;gap:8px";
  Object.values(KIND).forEach(([kName, , , page]) => {
    if (!document.querySelector('#teacherDashboard .tools-list [data-page="' + page + '"]')) return;
    const b = add(g, "button", kName, "tp-grey");
    b.type = "button";
    b.addEventListener("click", () => openTool(page));
  });
}

// =====================================
// 3. TEACHER PROFILE
// =====================================

async function shrinkPhoto(file) {
  if (!file || !/^image\//.test(file.type)) throw new Error("Please choose a photo.");
  const url = await new Promise((resolve, reject) => {
    const r = new FileReader();
    r.onload = () => resolve(String(r.result));
    r.onerror = () => reject(new Error("Could not read the photo."));
    r.readAsDataURL(file);
  });
  const img = await new Promise((resolve, reject) => {
    const i = new Image();
    i.onload = () => resolve(i);
    i.onerror = () => reject(new Error("This photo could not be opened."));
    i.src = url;
  });
  const side = Math.min(img.width, img.height);
  const c = document.createElement("canvas");
  c.width = c.height = 320;
  c.getContext("2d").drawImage(img, (img.width - side) / 2, (img.height - side) / 2, side, side, 0, 0, 320, 320);
  let q = 0.8, out = c.toDataURL("image/jpeg", q);
  while (out.length > 120000 && q > 0.3) { q -= 0.1; out = c.toDataURL("image/jpeg", q); }
  return out;
}

function paintAvatar() {
  const a = $("userAvatar");
  if (!a || !teacher) return;
  if (teacher.photo) {
    a.style.backgroundImage = "url(" + teacher.photo + ")";
    a.style.backgroundSize = "cover";
    a.style.backgroundPosition = "center";
    a.style.color = "transparent";
  } else {
    a.style.backgroundImage = "";
    a.style.color = "";
  }
  a.style.cursor = "pointer";
}

window.eaTeacherProfile = () => openTeacherProfile();   // "‹ Profile" in complaints.js
async function openTeacherProfile() {
  style();
  showContent();
  const content = $("pageContent");
  content.innerHTML = "";
  const wrap = add(content, "div", null, "tp");
  add(wrap, "p", "Loading your profile…", "tp-empty");
  try {
    const snap = await getDoc(doc(db, "users", teacher.uid));
    if (snap.exists()) teacher = { ...snap.data(), uid: teacher.uid };
    const ids = batchIds();
    const batches = await Promise.all(ids.map(async id => {
      const out = { id, name: "Batch", course: "", students: 0 };
      try {
        const b = await getDoc(doc(db, "batches", id));
        if (b.exists()) { out.name = b.data().name || "Batch"; out.course = b.data().ieltsModule || ""; out.time = b.data().classTime || b.data().schedule || ""; }
      } catch (e) { /* ignore */ }
      try {
        const s = await getDocs(query(collection(db, "users"), where("role", "==", "student"), where("batchId", "==", id)));
        s.forEach(d => { if (d.data().status === "active") out.students++; });
      } catch (e) { /* ignore */ }
      return out;
    }));
    drawTeacherProfile(wrap, batches, false);
  } catch (e) {
    wrap.innerHTML = "";
    add(wrap, "p", "Unable to load: " + e.message, "tp-empty").style.color = "#C8102E";
  }
}

const COURSE = { academic: "IELTS Academic", general: "IELTS General Training", spoken: "Spoken English", mixed: "IELTS (AC + GT)" };

function drawTeacherProfile(wrap, batches, editing) {
  wrap.innerHTML = "";
  const me = teacher;

  // ---------- header
  const head = add(wrap, "div", null, "tp-head");
  const pic = avatar(head, me.name || "T", me.photo, 78);
  pic.title = "Change photo";
  const info = add(head, "div");
  info.style.minWidth = "0";
  add(info, "h2", me.name || "Teacher");
  add(info, "p", me.email || "");
  if (me.phone) add(info, "p", "📞 " + me.phone);
  if (me.address) add(info, "p", "📍 " + me.address);
  add(info, "span", "Teacher", "tp-badge");

  // ---------- photo
  const file = document.createElement("input");
  file.type = "file";
  file.accept = "image/*";
  file.style.display = "none";
  wrap.appendChild(file);
  const pr = add(wrap, "div");
  pr.style.cssText = "display:flex;gap:8px;margin:0 0 6px";
  const change = add(pr, "button", "📷 Change photo", "tp-grey");
  change.type = "button";
  change.style.flex = "1";
  if (me.photo) {
    const rm = add(pr, "button", "Remove", "tp-grey");
    rm.type = "button";
    rm.addEventListener("click", async () => {
      if (!(await eaConfirm("Remove your photo?"))) return;
      try {
        await withTimeout(updateRaw(doc(db, "users", me.uid), { photo: "", profileUpdatedAt: serverTimestamp() }));
        teacher.photo = "";
        paintAvatar();
        drawTeacherProfile(wrap, batches, false);
      } catch (e) { toast("Could not remove: " + e.message, true); }
    });
  }
  const pMsg = add(wrap, "p", "", "tp-msg");
  pic.addEventListener("click", () => file.click());
  change.addEventListener("click", () => file.click());
  file.addEventListener("change", async () => {
    const f = file.files && file.files[0];
    file.value = "";
    if (!f) return;
    pMsg.style.color = "#5A6482";
    pMsg.textContent = "Saving photo…";
    try {
      const photo = await shrinkPhoto(f);
      await withTimeout(updateRaw(doc(db, "users", me.uid), { photo, profileUpdatedAt: serverTimestamp() }));
      teacher.photo = photo;
      paintAvatar();
      drawTeacherProfile(wrap, batches, false);
      toast("✓ Photo saved");
    } catch (e) {
      pMsg.style.color = "#C8102E";
      pMsg.textContent = "Could not save the photo: " + (e.code === "permission-denied" ? "the database rules need updating (ask the admin)." : e.message);
    }
  });

  // ---------- numbers
  const st = add(wrap, "div", null, "tp-stats");
  const total = batches.reduce((s, b) => s + b.students, 0);
  const waiting = queueCache ? queueCache.length : "…";
  [[batches.length, "Batches"], [total, "Students"], [waiting, "To score"]].forEach(([v, n]) => {
    const d = add(st, "div");
    add(d, "b", String(v));
    add(d, "small", n);
  });

  // ---------- my details
  const det = add(wrap, "div", null, "tp-card");
  const dh = add(det, "div");
  dh.style.cssText = "display:flex;justify-content:space-between;align-items:center;margin-bottom:6px";
  add(dh, "h3", "📝 My details").style.margin = "0";
  if (!editing) {
    const eb = add(dh, "button", "✏️ Edit", "tp-grey");
    eb.type = "button";
    eb.addEventListener("click", () => drawTeacherProfile(wrap, batches, true));
    [["Name", me.name], ["Email", me.email], ["Phone", me.phone], ["Address", me.address]].forEach(([k, v]) => {
      const r = add(det, "div", null, "tp-kv");
      add(r, "span", k);
      const b = add(r, "b", v || "Not added");
      b.style.fontWeight = v ? "700" : "500";
      b.style.color = v ? "#10173A" : "#8A92AD";
      b.style.wordBreak = "break-word";
    });
  } else {
    const field = (lab, val, ph, tag) => {
      add(det, "label", lab);
      const i = document.createElement(tag || "input");
      i.value = val || "";
      i.placeholder = ph;
      det.appendChild(i);
      return i;
    };
    const nm = field("Full name", me.name, "Your name");
    const ph = field("Phone", me.phone, "01XXXXXXXXX");
    ph.type = "tel";
    const ad = field("Address", me.address, "Area, city", "textarea");
    ad.rows = 2;
    const row = add(det, "div");
    row.style.cssText = "display:flex;gap:8px";
    const save = add(row, "button", "Save", "tp-btn");
    save.type = "button";
    save.style.flex = "1";
    const cancel = add(row, "button", "Cancel", "tp-grey");
    cancel.type = "button";
    const msg = add(det, "p", "", "tp-msg");
    cancel.addEventListener("click", () => drawTeacherProfile(wrap, batches, false));
    save.addEventListener("click", async () => {
      const name = nm.value.trim(), phone = ph.value.trim(), address = ad.value.trim();
      msg.style.color = "#C8102E";
      if (name.length < 2) { msg.textContent = "Please type your name."; return; }
      if (phone && !/^[+0-9 -]{6,20}$/.test(phone)) { msg.textContent = "The phone number looks wrong."; return; }
      if (address.length > 200) { msg.textContent = "The address is too long."; return; }
      save.disabled = true;
      save.textContent = "Saving…";
      try {
        await withTimeout(updateDoc(doc(db, "users", me.uid), { name, phone, address, profileUpdatedAt: serverTimestamp() }));
        Object.assign(teacher, { name, phone, address });
        const un = $("userName");
        if (un) un.textContent = name;
        drawTeacherProfile(wrap, batches, false);
        toast("✓ Details saved");
      } catch (e) {
        msg.textContent = e.code === "permission-denied"
          ? "Could not save: the database rules need updating (ask the admin)."
          : "Could not save: " + e.message;
        save.disabled = false;
        save.textContent = "Save";
      }
    });
  }

  // ---------- my batches
  const bc = add(wrap, "div", null, "tp-card");
  add(bc, "h3", "🏫 My batches");
  if (!batches.length) {
    emptyCard(bc, {
      icon: "school", small: true, title: "No batch yet",
      text: "The admin will add you to a batch. Your students and their work will then show here."
    });
  }
  batches.forEach(b => {
    const r = add(bc, "div", null, "tp-row");
    const ic = add(r, "div", null, "tp-av");
    ic.style.background = "#ECEEFB";
    ic.style.color = "#283593";
    ic.innerHTML = icon("school", 20);
    const tx = add(r, "div", null, "tp-rt");
    add(tx, "b", b.name);
    add(tx, "small", (COURSE[b.course] || "Course not set") + (b.time ? " · " + b.time : ""));
    const p = add(r, "span", b.students + (b.students === 1 ? " student" : " students"), "tp-pill");
    p.style.background = "#E5F4EC"; p.style.color = "#17724B";
  });
  if (batches.length) {
    const sb = add(bc, "button", "Open My Batches →", "tp-grey");
    sb.type = "button";
    sb.style.cssText = "width:100%;margin-top:8px";
    sb.addEventListener("click", () => { openBatches(); markNav("teacherBatches"); });
  }

  // ---------- help & report a problem (beta.js)
  if (window.eaReportProblem) {
    const hp = add(wrap, "div", null, "tp-card");
    hp.style.cssText = "display:flex;justify-content:space-between;align-items:center;gap:12px";
    const hpText = add(hp, "div");
    const hpHead = add(hpText, "h3", "", null);
    hpHead.style.cssText = "margin:0 0 4px;display:flex;align-items:center;gap:8px";
    const hpIc = add(hpHead, "span", "", null);
    hpIc.style.cssText = "display:inline-flex;color:#283593";
    hpIc.innerHTML = icon("help", 18, 2);
    add(hpHead, "span", "Help & report a problem");
    const hpNote = add(hpText, "p", "Something not working? Tell us. " + (window.eaAppVersion || ""), null);
    hpNote.style.cssText = "margin:0;font-size:13px;color:#65718A";
    const hpBtn = add(hp, "button", "Report", "tp-grey");
    hpBtn.type = "button";
    hpBtn.style.flex = "none";
    hpBtn.addEventListener("click", () => window.eaReportProblem());
  }

  // ---------- complain & feedback (complaints.js)
  if (window.eaComplaintCard) window.eaComplaintCard(wrap, "tp-card");

  // ---------- password
  const pw = add(wrap, "div", null, "tp-card");
  add(pw, "h3", "🔒 Change password");
  const mk = ph => {
    const i = document.createElement("input");
    i.type = "password"; i.placeholder = ph; i.autocomplete = "new-password";
    pw.appendChild(i);
    return i;
  };
  const cur = mk("Current password");
  cur.autocomplete = "current-password";
  const n1 = mk("New password (at least 6 characters)");
  const n2 = mk("Type the new password again");
  const pb = add(pw, "button", "Change password", "tp-btn");
  pb.type = "button";
  pb.style.width = "100%";
  const pm = add(pw, "p", "", "tp-msg");
  const forgot = add(pw, "button", "Forgot your current password? Send a reset email");
  forgot.type = "button";
  forgot.style.cssText = "margin-top:8px;border:0;background:none;color:#283593;font-size:12px;text-decoration:underline;padding:0";
  pb.addEventListener("click", async () => {
    pm.style.color = "#C8102E";
    if (!cur.value) { pm.textContent = "Type your current password."; return; }
    if (n1.value.length < 6) { pm.textContent = "The new password must have at least 6 characters."; return; }
    if (n1.value !== n2.value) { pm.textContent = "The two new passwords are not the same."; return; }
    pb.disabled = true;
    pb.textContent = "Changing…";
    try {
      const A = await import(AUTH_CDN);
      const cred = A.EmailAuthProvider.credential(auth.currentUser.email, cur.value);
      await A.reauthenticateWithCredential(auth.currentUser, cred);
      await A.updatePassword(auth.currentUser, n1.value);
      cur.value = n1.value = n2.value = "";
      pm.style.color = "#17724B";
      pm.textContent = "✓ Password changed. Use the new password next time you log in.";
    } catch (e) {
      const code = (e && e.code) || "";
      pm.textContent = /wrong-password|invalid-credential/.test(code) ? "The current password is wrong."
        : /too-many-requests/.test(code) ? "Too many tries. Please wait a few minutes."
        : /weak-password/.test(code) ? "Please choose a stronger password."
        : "Could not change the password: " + (e.message || code);
    }
    pb.disabled = false;
    pb.textContent = "Change password";
  });
  forgot.addEventListener("click", async () => {
    try {
      const A = await import(AUTH_CDN);
      await A.sendPasswordResetEmail(auth, auth.currentUser.email);
      pm.style.color = "#17724B";
      pm.textContent = "✓ A reset link was sent to " + auth.currentUser.email + ". Check your inbox (and Spam).";
    } catch (e) {
      pm.style.color = "#C8102E";
      pm.textContent = "Could not send: " + e.message;
    }
  });

  // About this app + Logout (native.js)
  if (window.eaNative && window.eaNative.accountCard) window.eaNative.accountCard(wrap);
}

// =====================================
// START
// =====================================

onAuthStateChanged(auth, async user => {
  teacher = null;
  queueCache = null;
  filter = "all";
  setNav();
  if (!user) return;
  try {
    const snap = await getDoc(doc(db, "users", user.uid));
    const p = snap.exists() ? snap.data() : null;
    if (!p || p.role !== "teacher" || p.status !== "active") return;
    teacher = { ...p, uid: user.uid };
    setNav();
    paintAvatar();
    setTimeout(paintAvatar, 1500);   // the student code clears the photo first
    refreshQueue();
  } catch (e) {
    console.error("Teacher app:", e);
  }
});

// The bottom bar is drawn again sometimes; keep the teacher buttons
(function watchNav() {
  const nav = $("bottomNav");
  if (nav) new MutationObserver(() => { if (teacher && !nav.querySelector(".tp-nav")) setNav(); }).observe(nav, { childList: true });
  else setTimeout(watchNav, 500);
})();

window.addEventListener("click", event => {
  if (!teacher) return;
  const b = event.target.closest("[data-page]");
  if (b) {
    const page = b.dataset.page;
    if (page === "teacherScore" || page === "profile" || page === "teacherBatches" || page === "teacherStudents") {
      event.preventDefault();
      event.stopImmediatePropagation();
      if (page === "teacherScore") openScore();
      else if (page === "profile") openTeacherProfile();
      else openBatches();
      markNav(page);
      return;
    }
    if (page === "dashboard") setTimeout(refreshQueue, 300);
  }
  if (event.target.closest("#userAvatar")) {
    event.preventDefault();
    event.stopImmediatePropagation();
    openTeacherProfile();
    markNav("profile");
  }
  if (event.target.closest("#backBtn")) setTimeout(refreshQueue, 300);
}, true);

function markNav(page) {
  document.querySelectorAll("#bottomNav button[data-page]").forEach(x => x.classList.toggle("ea-active", x.dataset.page === page));
}

// =====================================================
// 4. TEACHER PROFILES – for the Admin
// Photo, contact (Call / WhatsApp), batches, students,
// and how active the teacher is (last 30 days).
// =====================================================

let adminViewer = false;

function bdPhone(phone) {
  let d = String(phone || "").replace(/[^0-9]/g, "");
  if (d.startsWith("0")) d = "88" + d;
  return d;
}

function addTeacherTile() {
  const people = document.getElementById("eaPeopleTiles");
  if (!people || !adminViewer || people.querySelector('[data-page="adminTeacherProfiles"]')) return;
  const b = document.createElement("button");
  b.type = "button";
  b.className = "tool-item";
  b.dataset.page = "adminTeacherProfiles";
  b.dataset.tile = "1";                       // already built – the organiser leaves it alone
  const ic = add(b, "span", null, "ea-tile-icon");
  ic.dataset.eaIc = "adminTeacherProfiles";
  ic.innerHTML = icon("teacher", 22);
  add(b, "span", "Teacher Profiles", "ea-tile-label");
  add(b, "span", "Photo, contact & batches", "ea-tile-sub");
  add(b, "span", "›", "ea-tile-arrow");
  const t = people.querySelector('[data-page="adminTeachers"]');
  if (t) t.after(b); else people.appendChild(b);
}

async function openTeacherList(filterText) {
  style();
  showContent();
  const content = $("pageContent");
  content.innerHTML = "";
  const wrap = add(content, "div", null, "tp");
  add(wrap, "h2", "Teacher Profiles", "tp-title");
  const note = add(wrap, "p", "Loading teachers…", "tp-sub");
  let teachers = [], batches = {}, students = [];
  try {
    const [t, b, s] = await Promise.all([
      getDocs(query(collection(db, "users"), where("role", "==", "teacher"))),
      getDocs(collection(db, "batches")),
      getDocs(query(collection(db, "users"), where("role", "==", "student")))
    ]);
    t.forEach(d => teachers.push({ uid: d.id, ...d.data() }));
    b.forEach(d => { batches[d.id] = { id: d.id, ...d.data() }; });
    s.forEach(d => students.push({ uid: d.id, ...d.data() }));
  } catch (e) {
    note.textContent = "Unable to load: " + e.message;
    note.style.color = "#C8102E";
    return;
  }
  teachers.sort((a, b) => (a.name || "").localeCompare(b.name || ""));
  note.textContent = "All teachers. Tap a name to see the profile.";
  const ids = t => (Array.isArray(t.assignedBatches) ? t.assignedBatches : []).map(x => typeof x === "string" ? x : x && x.id).filter(Boolean);

  const search = document.createElement("input");
  search.type = "search";
  search.placeholder = "Search name, email or phone";
  search.value = filterText || "";
  wrap.appendChild(search);
  const list = add(wrap, "div", null, "tp-card");
  list.style.padding = "4px 14px";
  function draw() {
    const q = search.value.trim().toLowerCase();
    list.innerHTML = "";
    const shown = teachers.filter(x => !q || [x.name, x.email, x.phone].some(v => String(v || "").toLowerCase().includes(q)));
    if (!shown.length) { add(list, "div", "No teachers found.", "tp-empty"); return; }
    shown.forEach(x => {
      const r = add(list, "button", null, "tp-row");
      r.type = "button";
      avatar(r, x.name, x.photo, 46);
      const tx = add(r, "div", null, "tp-rt");
      add(tx, "b", x.name || x.email || "Teacher");
      const myIds = ids(x);
      const n = students.filter(s => myIds.includes(s.batchId) && s.status === "active").length;
      add(tx, "small", myIds.length + (myIds.length === 1 ? " batch" : " batches") + " · " + n + " students" + (x.phone ? " · " + x.phone : ""));
      const st = add(r, "span", x.status === "active" ? "Active" : (x.status || "–"), "tp-pill");
      st.style.background = x.status === "active" ? "#E5F4EC" : "#F1F3F8";
      st.style.color = x.status === "active" ? "#17724B" : "#5A6482";
      r.addEventListener("click", () => openTeacherView(x, batches, students, search.value));
    });
  }
  search.addEventListener("input", draw);
  draw();
}

async function openTeacherView(x, batches, students, backFilter) {
  style();
  showContent();
  const content = $("pageContent");
  content.innerHTML = "";
  const wrap = add(content, "div", null, "tp");
  const back = add(wrap, "button", "← All teachers", "tp-grey");
  back.type = "button";
  back.style.marginBottom = "12px";
  back.addEventListener("click", () => openTeacherList(backFilter));

  const head = add(wrap, "div", null, "tp-head");
  avatar(head, x.name || "T", x.photo, 78);
  const info = add(head, "div");
  info.style.minWidth = "0";
  add(info, "h2", x.name || "Teacher");
  add(info, "p", x.email || "");
  if (x.phone) add(info, "p", "📞 " + x.phone);
  if (x.address) add(info, "p", "📍 " + x.address);
  add(info, "span", x.status === "active" ? "Active teacher" : "Teacher · " + (x.status || ""), "tp-badge");

  if (x.phone) {
    const row = add(wrap, "div");
    row.style.cssText = "display:grid;grid-template-columns:1fr 1fr;gap:8px;margin:0 0 12px";
    const call = add(row, "a", "📞 Call", "tp-btn");
    call.href = "tel:" + x.phone.replace(/[^0-9+]/g, "");
    const wa = add(row, "a", "💬 WhatsApp", "tp-btn");
    wa.href = "https://wa.me/" + bdPhone(x.phone);
    wa.target = "_blank";
    wa.rel = "noopener";
    wa.style.background = "#17724B";
    [call, wa].forEach(a => { a.style.textAlign = "center"; a.style.textDecoration = "none"; });
  } else {
    add(wrap, "p", "No phone number added yet.", "tp-sub");
  }

  if (window.eaAccountTools) window.eaAccountTools(wrap, { ...x, role: "teacher" });   // admin: Block / Delete

  const myIds = (Array.isArray(x.assignedBatches) ? x.assignedBatches : []).map(b => typeof b === "string" ? b : b && b.id).filter(Boolean);
  const mine = students.filter(s => myIds.includes(s.batchId) && s.status === "active");

  // activity, last 30 days
  const stats = add(wrap, "div", null, "tp-stats");
  const cells = [[myIds.length, "Batches"], [mine.length, "Students"], ["…", "Scored (30 days)"]];
  const boxes = cells.map(([v, n]) => { const d = add(stats, "div"); const b = add(d, "b", String(v)); add(d, "small", n); return b; });
  const extra = add(wrap, "div", null, "tp-card");
  add(extra, "h3", "📊 Last 30 days");
  const ex = add(extra, "div");
  add(ex, "p", "Loading…", "tp-sub");

  // today's work
  const tw = add(wrap, "div", null, "tp-card");
  add(tw, "p", "Loading today's work…", "tp-sub");
  computeToday({ uid: x.uid, name: x.name, assignedBatches: x.assignedBatches })
    .then(t => drawToday(tw, t, false))
    .catch(() => { tw.innerHTML = ""; add(tw, "p", "Could not load today's work.", "tp-sub"); });

  // batches
  const bc = add(wrap, "div", null, "tp-card");
  add(bc, "h3", "🏫 Batches");
  if (!myIds.length) emptyCard(bc, { icon: "school", small: true, title: "No batch yet", text: "This teacher is not in any batch." });
  myIds.forEach(id => {
    const b = batches[id] || {};
    const r = add(bc, "div", null, "tp-row");
    const tx = add(r, "div", null, "tp-rt");
    add(tx, "b", b.name || "Batch");
    add(tx, "small", COURSE[b.ieltsModule] || "Course not set");
    const n = mine.filter(s => s.batchId === id).length;
    const p = add(r, "span", n + (n === 1 ? " student" : " students"), "tp-pill");
    p.style.background = "#ECEEFB"; p.style.color = "#283593";
  });

  // students
  const sc = add(wrap, "div", null, "tp-card");
  add(sc, "h3", "👥 Students (" + mine.length + ")");
  if (!mine.length) emptyCard(sc, { icon: "users", small: true, title: "No students yet", text: "Students show here when their batch is given to this teacher." });
  mine.sort((a, b) => (a.name || "").localeCompare(b.name || "")).forEach(s => {
    const r = add(sc, "div", null, "tp-row");
    avatar(r, s.name, s.photo, 36);
    const tx = add(r, "div", null, "tp-rt");
    add(tx, "b", s.name || "Student");
    add(tx, "small", (batches[s.batchId] && batches[s.batchId].name) || "");
  });

  // load activity
  try {
    const from = Date.now() - 30 * DAY;
    const safe = p => p.catch(() => null);
    const [att, subs, asg, mocks] = await Promise.all([
      safe(getDocs(query(collection(db, "practiceAttempts"), where("reviewedBy", "==", x.uid)))),
      safe(getDocs(query(collection(db, "submissions"), where("reviewedBy", "==", x.uid)))),
      safe(getDocs(query(collection(db, "assignments"), where("teacherId", "==", x.uid)))),
      safe(getDocs(collection(db, "mockResults")))
    ]);
    const scored = [];
    [att, subs].forEach(s => s && s.forEach(d => { const a = d.data(); if (ms(a.reviewedAt) >= from) scored.push(a); }));
    let mockN = 0;
    if (mocks) mocks.forEach(d => {
      const r = d.data();
      if (ms(r.scoredAt) < from) return;
      if ([x.uid, x.name].includes(r.writingBy)) mockN++;
      if ([x.uid, x.name].includes(r.speakingBy)) mockN++;
    });
    let hw = 0;
    if (asg) asg.forEach(d => { if (ms(d.data().createdAt) >= from) hw++; });
    const times = scored.map(a => (ms(a.reviewedAt) - ms(a.submittedAt)) / DAY).filter(v => v >= 0 && v < 365);
    const avgT = times.length ? times.reduce((s, v) => s + v, 0) / times.length : null;
    boxes[2].textContent = String(scored.length + mockN);
    ex.innerHTML = "";
    [["Practice & homework scored", scored.length], ["Mock Tests scored", mockN], ["Homework set", hw],
     ["Average time to give feedback", avgT == null ? "–" : avgT < 1 ? Math.max(1, Math.round(avgT * 24)) + " hours" : avgT.toFixed(1) + " days"]]
      .forEach(([k, v]) => {
        const r = add(ex, "div", null, "tp-kv");
        add(r, "span", k).style.minWidth = "60%";
        add(r, "b", String(v));
      });
  } catch (e) {
    ex.innerHTML = "";
    add(ex, "p", "Could not load: " + e.message, "tp-sub");
  }
}

onAuthStateChanged(auth, async user => {
  adminViewer = false;
  if (!user) return;
  try {
    const snap = await getDoc(doc(db, "users", user.uid));
    if (snap.exists() && snap.data().role === "admin") { adminViewer = true; addTeacherTile(); }
  } catch (e) { /* ignore */ }
});
(function watchTiles() {
  const d = $("adminDashboard");
  if (!d) { setTimeout(watchTiles, 500); return; }
  new MutationObserver(() => { if (adminViewer) addTeacherTile(); }).observe(d, { childList: true, subtree: true });
})();
window.addEventListener("click", event => {
  if (!adminViewer) return;
  if (!event.target.closest('[data-page="adminTeacherProfiles"]')) return;
  event.preventDefault();
  event.stopImmediatePropagation();
  openTeacherList("");
}, true);


// =====================================================
// 5. MY BATCHES (teacher) – one place for batches and students
// Batch list → tap a batch → its students → tap a student
// for the full profile. New students without a batch can be
// added to a batch from here (this used to be "My Students").
// =====================================================

function hideOldTools() {
  // "My Students" and "Student Profiles" now live inside My Batches
  document.querySelectorAll('#teacherDashboard .tools-list [data-page="teacherStudents"], #teacherDashboard .tools-list [data-page="teacherProfiles"]')
    .forEach(b => { if (b.style.display !== "none") b.style.display = "none"; });
}
(function watchTools() {
  const d = $("teacherDashboard");
  if (!d) { setTimeout(watchTools, 500); return; }
  new MutationObserver(() => { if (teacher) hideOldTools(); }).observe(d, { childList: true, subtree: true });
})();

let bData = null;   // { batches: {id: batch}, mine: [ids], students: [], free: [], waiting: {id:n}, homework: {id:n} }

async function loadBatches() {
  const snap = await getDoc(doc(db, "users", teacher.uid));
  if (snap.exists()) teacher = { ...snap.data(), uid: teacher.uid };
  const ids = batchIds();
  const safe = p => p.catch(() => null);
  const batches = {};
  const students = [];
  const waiting = {}, homework = {};
  await Promise.all(ids.map(async id => {
    const [b, st, att, subs, asg] = await Promise.all([
      batchDoc(id), studentsOf(id), attemptsOf(id), submissionsOf(id),
      safe(getDocs(query(collection(db, "assignments"), where("teacherId", "==", teacher.uid), where("batchId", "==", id))))
    ]);
    batches[id] = b && b.exists() ? { id, ...b.data() } : { id, name: "Batch" };
    if (st) st.forEach(d => students.push({ uid: d.id, ...d.data() }));
    let w = 0;
    if (att) att.forEach(d => { const a = d.data(); if (a.status === "submitted" && (a.skill === "writing" || a.skill === "speaking")) w++; });
    if (subs) subs.forEach(d => { if (d.data().status === "submitted") w++; });
    waiting[id] = w;
    let h = 0;
    if (asg) asg.forEach(d => { if (d.data().status !== "closed" && d.data().status !== "archived") h++; });
    homework[id] = h;
  }));
  const free = [];
  const fs = await safe(getDocs(query(collection(db, "users"), where("role", "==", "student"), where("batchId", "==", null))));
  if (fs) fs.forEach(d => { const x = d.data(); if (x.status !== "rejected") free.push({ uid: d.id, ...x }); });
  students.sort((a, b) => (a.name || "").localeCompare(b.name || ""));
  free.sort((a, b) => (a.name || "").localeCompare(b.name || ""));
  bData = { batches, mine: ids.filter(id => batches[id]), students, free, waiting, homework };
  return bData;
}

const STATUS = { active: ["Active", "#E5F4EC", "#17724B"], pending: ["Pending", "#FFF3DD", "#9A6200"],
  rejected: ["Rejected", "#FDE8EB", "#C8102E"], blocked: ["Blocked", "#FDE8EB", "#C8102E"] };

function studentRow(parent, st, onClick) {
  const r = add(parent, "button", null, "tp-row");
  r.type = "button";
  avatar(r, st.name, st.photo, 44);
  const tx = add(r, "div", null, "tp-rt");
  add(tx, "b", st.name || st.email || "Student");
  add(tx, "small", (COURSE[st.ieltsModule] || "Course not chosen") + (st.phone ? " · " + st.phone : ""));
  const [t, bg, ink] = STATUS[st.status] || [st.status || "–", "#F1F3F8", "#5A6482"];
  const p = add(r, "span", t, "tp-pill");
  p.style.background = bg; p.style.color = ink;
  const ar = add(r, "span");
  ar.style.cssText = "color:#B6BCD3;line-height:0;flex:none";
  ar.innerHTML = icon("arrow", 18);
  r.addEventListener("click", onClick);
  return r;
}

async function openBatches() {
  style();
  showContent();
  const content = $("pageContent");
  content.innerHTML = "";
  const wrap = add(content, "div", null, "tp");
  add(wrap, "h2", "My Batches", "tp-title");
  add(wrap, "p", "Tap a batch to see its students.", "tp-sub");
  const body = add(wrap, "div");
  add(body, "p", "Loading…", "tp-empty");
  try { await loadBatches(); } catch (e) {
    body.innerHTML = "";
    add(body, "p", "Unable to load: " + e.message, "tp-empty").style.color = "#C8102E";
    return;
  }
  body.innerHTML = "";
  const { batches, mine, students, free, waiting, homework } = bData;

  const total = students.filter(s => s.status === "active").length;
  const st = add(body, "div", null, "tp-stats");
  [[mine.length, "Batches"], [total, "Students"], [Object.values(waiting).reduce((a, b) => a + b, 0), "To score"]].forEach(([v, n]) => {
    const d = add(st, "div"); add(d, "b", String(v)); add(d, "small", n);
  });

  if (!mine.length) {
    emptyCard(body, {
      icon: "school", title: "You have no batch yet",
      text: "Please ask the admin to add you to a batch. Your students will then show here."
    });
  }
  mine.forEach(id => {
    const b = batches[id];
    const kids = students.filter(s => s.batchId === id);
    const c = add(body, "button", null, "tp-card");
    c.type = "button";
    c.style.cssText = "display:block;width:100%;text-align:left;color:#10173A;cursor:pointer";
    const top = add(c, "div");
    top.style.cssText = "display:flex;align-items:center;gap:12px";
    const ic = add(top, "div", null, "tp-av");
    ic.style.cssText = "background:#ECEEFB;color:#283593;border-radius:14px;width:46px;height:46px";
    ic.innerHTML = icon("school", 22);
    const tx = add(top, "div", null, "tp-rt");
    add(tx, "b", b.name || "Batch").style.fontSize = "16px";
    add(tx, "small", (COURSE[b.ieltsModule] || "Course not set") + (b.classTime || b.schedule ? " · " + (b.classTime || b.schedule) : ""));
    const s2 = add(top, "span", b.status === "inactive" ? "Inactive" : "Active", "tp-pill");
    s2.style.background = b.status === "inactive" ? "#F1F3F8" : "#E5F4EC";
    s2.style.color = b.status === "inactive" ? "#5A6482" : "#17724B";

    // faces of the first students
    const row = add(c, "div");
    row.style.cssText = "display:flex;align-items:center;gap:10px;margin-top:12px;flex-wrap:wrap";
    const faces = add(row, "div");
    faces.style.cssText = "display:flex";
    kids.slice(0, 5).forEach((k, i) => {
      const a = avatar(faces, k.name, k.photo, 30);
      a.style.border = "2px solid #fff";
      a.style.marginLeft = i ? "-8px" : "0";
      a.style.fontSize = "12px";
    });
    add(row, "span", kids.length + (kids.length === 1 ? " student" : " students")).style.cssText = "font-size:13px;font-weight:700";
    const meta = add(row, "span", "📋 " + homework[id] + " homework · ✅ " + waiting[id] + " to score");
    meta.style.cssText = "font-size:12px;color:" + (waiting[id] ? "#9A6200" : "#5A6482") + ";margin-left:auto";
    c.addEventListener("click", () => openBatch(id));
  });

  if (free.length && mine.length) {
    const f = add(body, "div", null, "tp-card");
    f.style.borderColor = "#E8B64C";
    add(f, "h3", "🆕 New students without a batch (" + free.length + ")");
    add(f, "p", "Open a batch and tap “Add students” to put them in your batch.", "tp-sub").style.margin = "0";
  }
}

async function openBatch(id, msg) {
  style();
  showContent();
  if (!bData || !bData.batches[id]) {
    try { await loadBatches(); } catch (e) { /* ignore */ }
  }
  if (!bData || !bData.batches[id]) { openBatches(); return; }
  const { batches, students, free, waiting, homework } = bData;
  const b = batches[id];
  const kids = students.filter(s => s.batchId === id);
  const content = $("pageContent");
  content.innerHTML = "";
  window.scrollTo(0, 0);
  const wrap = add(content, "div", null, "tp");
  const back = add(wrap, "button", "← My Batches", "tp-grey");
  back.type = "button";
  back.style.marginBottom = "12px";
  back.addEventListener("click", openBatches);

  const head = add(wrap, "div", null, "tp-head");
  const ic = add(head, "div", null, "tp-av");
  ic.style.cssText = "width:64px;height:64px;border-radius:18px;background:#fff;color:#283593";
  ic.innerHTML = icon("school", 30);
  const info = add(head, "div");
  info.style.minWidth = "0";
  add(info, "h2", b.name || "Batch");
  add(info, "p", COURSE[b.ieltsModule] || "Course not set");
  if (b.classTime || b.schedule) add(info, "p", "🕘 " + (b.classTime || b.schedule));
  add(info, "span", b.status === "inactive" ? "Inactive" : "Active batch", "tp-badge");

  const active = kids.filter(s => s.status === "active").length;
  const st = add(wrap, "div", null, "tp-stats");
  [[active, "Students"], [homework[id], "Homework"], [waiting[id], "To score"]].forEach(([v, n]) => {
    const d = add(st, "div"); add(d, "b", String(v)); add(d, "small", n);
  });
  if (msg) { const m = add(wrap, "p", msg, "tp-msg"); m.style.cssText = "color:#17724B;font-weight:700;margin:0 0 10px"; }

  // class routine (classes.js)
  const rc = add(wrap, "div", null, "tp-card");
  drawBatchRoutine(rc, id, () => openBatch(id)).catch(() => { rc.textContent = "Could not load the routine."; });

  // students
  const card = add(wrap, "div", null, "tp-card");
  const h = add(card, "div");
  h.style.cssText = "display:flex;justify-content:space-between;align-items:center;gap:8px;margin-bottom:4px";
  add(h, "h3", "👥 Students (" + kids.length + ")").style.margin = "0";
  const addBtn = add(h, "button", "+ Add students" + (free.length ? " (" + free.length + ")" : ""), "tp-grey");
  addBtn.type = "button";
  let search = null;
  if (kids.length > 6) {
    search = document.createElement("input");
    search.type = "search";
    search.placeholder = "Search name, email or phone";
    card.appendChild(search);
  }
  const list = add(card, "div");
  const drawList = () => {
    list.innerHTML = "";
    const q = search ? search.value.trim().toLowerCase() : "";
    const shown = kids.filter(s => !q || [s.name, s.email, s.phone].some(v => String(v || "").toLowerCase().includes(q)));
    if (!shown.length) {
      if (kids.length) {
        emptyCard(list, { icon: "users", small: true, title: "No student found", text: "Try another name, email or phone number." });
      } else {
        emptyCard(list, {
          icon: "users", small: true, title: "No students in this batch yet",
          text: free.length ? "Add students who are not in a batch yet." : "Approved students can be added to this batch.",
          button: free.length ? "Add students" : undefined,
          onClick: free.length ? () => addBtn.click() : undefined
        });
      }
      return;
    }
    shown.forEach(s => studentRow(list, s, () => {
      if (window.eaOpenStudentView) window.eaOpenStudentView(s, batches, () => openBatch(id), b.name || "Back to batch");
    }));
  };
  if (search) search.addEventListener("input", drawList);
  drawList();
  if (kids.length) add(card, "p", "Tap a student to see photo, contact, band progress and Mock results.", "tp-sub").style.margin = "8px 0 0";

  // add students without a batch
  const addBox = add(wrap, "div", null, "tp-card");
  addBox.style.display = "none";
  addBox.style.borderColor = "#E8B64C";
  addBtn.addEventListener("click", () => {
    addBox.style.display = addBox.style.display === "none" ? "block" : "none";
    if (addBox.style.display === "block") addBox.scrollIntoView({ behavior: "smooth", block: "start" });
  });
  add(addBox, "h3", "🆕 Students without a batch");
  if (!free.length) add(addBox, "div", "Everyone already has a batch. New registrations will appear here.", "tp-empty");
  else add(addBox, "p", "Tap “Add” to put a student in " + (b.name || "this batch") + ". Only the Admin can move a student later.", "tp-sub");
  free.forEach(s => {
    const r = add(addBox, "div", null, "tp-row");
    avatar(r, s.name, s.photo, 40);
    const tx = add(r, "div", null, "tp-rt");
    add(tx, "b", s.name || "Student");
    add(tx, "small", (s.email || "") + (COURSE[s.ieltsModule] ? " · " + COURSE[s.ieltsModule] : ""));
    if (s.status !== "active") {
      // only the Admin can approve; a teacher adds a student after approval
      const p = add(r, "span", "Waiting for Admin approval", "tp-pill");
      p.style.background = "#FFF3DD"; p.style.color = "#9A6200"; p.style.whiteSpace = "normal"; p.style.maxWidth = "110px"; p.style.textAlign = "center";
      return;
    }
    const go = add(r, "button", "Add", "tp-btn");
    go.type = "button";
    go.style.padding = "8px 14px";
    go.addEventListener("click", async () => {
      if (!(await eaConfirm("Add " + (s.name || "this student") + " to " + (b.name || "this batch") + "?"))) return;
      go.disabled = true;
      go.textContent = "…";
      try {
        await withTimeout(updateDoc(doc(db, "users", s.uid), { batchId: id, batchName: b.name || "" }));
        s.batchId = id;
        s.batchName = b.name || "";
        bData.free = bData.free.filter(x => x.uid !== s.uid);
        bData.students.push(s);
        bData.students.sort((x, y) => (x.name || "").localeCompare(y.name || ""));
        openBatch(id, "✓ " + (s.name || "Student") + " added to " + (b.name || "the batch") + ".");
      } catch (e) {
        go.disabled = false;
        go.textContent = "Add";
        toast("Could not add: " + e.message, true);
      }
    });
  });
}


// =====================================================
// 6. TODAY'S WORK – what the teacher finished today and
// what is still left. Worked out from the app's data, so
// nobody has to tick anything by hand.
// Shown on the teacher home and in the Admin's Teacher Profile.
// =====================================================

let todayCache = null;

async function computeToday(t) {
  const today = localToday();
  const isToday = v => { const m = ms(v); if (!m) return false; const d = new Date(m);
    return d.getFullYear() + "-" + String(d.getMonth() + 1).padStart(2, "0") + "-" + String(d.getDate()).padStart(2, "0") === today; };
  const me = [t.uid, t.name].filter(Boolean);
  const ids = (Array.isArray(t.assignedBatches) ? t.assignedBatches : []).map(x => typeof x === "string" ? x : x && x.id).filter(Boolean);
  const safe = p => p.catch(() => null);
  const list = s => { const a = []; if (s) s.forEach(d => a.push({ id: d.id, ...d.data() })); return a; };

  const per = await Promise.all(ids.map(id => Promise.all([
    attemptsOf(id), submissionsOf(id), mocksOf(id), studentsOf(id), batchDoc(id)
  ])));
  const [asgS, spkS, freeS] = await Promise.all([
    safe(getDocs(query(collection(db, "assignments"), where("teacherId", "==", t.uid)))),
    safe(getDocs(query(collection(db, "mockResults"), where("speakingExaminerId", "==", t.uid)))),
    safe(getDocs(query(collection(db, "users"), where("role", "==", "student"), where("batchId", "==", null))))
  ]);
  const att = [], subs = [], mocks = [], studentsBy = {}, names = {};
  per.forEach(([a, s, m, st, b], i) => {
    att.push(...list(a)); subs.push(...list(s)); mocks.push(...list(m));
    studentsBy[ids[i]] = list(st).filter(x => x.status === "active").length;
    names[ids[i]] = b && b.exists() ? (b.data().name || "Batch") : "Batch";
  });
  const asg = list(asgS), spk = list(spkS), free = list(freeS).filter(x => x.status !== "rejected");
  const items = [];

  // 1. Marks
  const waitA = att.filter(a => a.status === "submitted" && (a.skill === "writing" || a.skill === "speaking"));
  const waitH = subs.filter(x => x.status === "submitted");
  const waitM = mocks.filter(r => r.stage === "done" && r.writing && typeof r.writingBand !== "number");
  const waiting = waitA.length + waitH.length + waitM.length;
  const old = [...waitA, ...waitH].filter(x => ms(x.submittedAt) && Date.now() - ms(x.submittedAt) > 2 * 864e5).length;
  const marked = [...att, ...subs].filter(x => me.includes(x.reviewedBy) && isToday(x.reviewedAt)).length +
    [...new Map(mocks.concat(spk).map(r => [r.id, r])).values()].filter(r => isToday(r.scoredAt) && (me.includes(r.writingBy) || me.includes(r.speakingBy))).length;
  items.push({ key: "score", done: waiting === 0, title: waiting ? "Give marks to " + waiting + " waiting answer" + (waiting === 1 ? "" : "s") : "All answers marked",
    detail: (marked ? marked + " marked today" : "None marked today yet") + (old ? " · " + old + " waiting over 2 days" : ""), warn: old > 0, page: "teacherScore" });

  // 2. Mock speaking today
  const slots = spk.filter(r => r.speakingDate === today);
  if (slots.length) {
    const doneS = slots.filter(r => typeof r.speakingBand === "number").length;
    items.push({ key: "mock", done: doneS === slots.length, title: "Mock Speaking tests today", detail: doneS + " of " + slots.length + " done",
      page: "teacherMock" });
  }

  // 3. Homework due today
  asg.filter(a => a.dueDate === today && ids.includes(a.batchId)).forEach(a => {
    const got = subs.filter(x => x.assignmentId === a.id);
    const toMark = got.filter(x => x.status === "submitted").length;
    const of = studentsBy[a.batchId] || 0;
    items.push({ key: "hw" + a.id, done: got.length > 0 && toMark === 0 && got.length >= of,
      title: "Homework due today: " + (a.title || "Homework"), detail: names[a.batchId] + " · " + got.length + " of " + of + " handed in" +
        (toMark ? " · " + toMark + " to mark" : ""), page: toMark ? "teacherSubmissions" : "teacherAssignments" });
  });

  // 4. Homework this week for every batch
  if (ids.length) {
    const week = Date.now() - 7 * 864e5;
    const withHw = ids.filter(id => asg.some(a => a.batchId === id && ms(a.createdAt) >= week));
    const missing = ids.filter(id => !withHw.includes(id)).map(id => names[id]);
    items.push({ key: "week", done: !missing.length, title: "Homework set this week", detail: withHw.length + " of " + ids.length + " batches" +
      (missing.length ? " · still needed: " + missing.slice(0, 3).join(", ") + (missing.length > 3 ? "…" : "") : ""), page: "teacherAssignments" });
  }

  // 0. Today's online classes (classes.js)
  try {
    const cls = await todaysClasses(ids);
    for (const { batch, c, total } of cls) {
      const when = (() => { const [h, m] = c.time.split(":").map(Number); return ((h % 12) || 12) + ":" + String(m).padStart(2, "0") + (h < 12 ? " AM" : " PM"); })();
      if (c.cancelled) {
        items.push({ key: "cl" + batch.id, done: true, title: "Class cancelled: " + (batch.name || "Batch") + " · " + when,
          detail: c.reason || "Not counted", page: "class", batchId: batch.id, date: c.date });
        continue;
      }
      let started = false;
      try { started = (await getDoc(doc(db, "classAttendance", batch.id + "_" + c.date + "_" + t.uid))).exists(); } catch (e) { /* ignore */ }
      const now = Date.now();
      const live = now >= c.startMs - 10 * 60000 && now <= c.endMs;
      const over = now > c.endMs;
      items.unshift({ key: "cl" + batch.id + c.time, done: started, warn: over && !started,
        title: (live && !started ? "▶ Start class: " : "Take class: ") + (batch.name || "Batch") + " · " + when,
        detail: "Class " + c.n + " of " + total + (c.topic ? ", " + c.topic : "") + (started ? " · started from the app" : over ? " · not started from the app" : live ? " · on now" : ""),
        page: "class", batchId: batch.id, date: c.date });
    }
  } catch (e) { /* ignore */ }

  // 5. New students without a batch
  if (free.length && ids.length) {
    items.push({ key: "free", done: false, title: "Add " + free.length + " new student" + (free.length === 1 ? "" : "s") + " to a batch",
      detail: "Open a batch and tap “Add students”", page: "teacherBatches" });
  }

  return { items, done: items.filter(i => i.done).length, marked, date: today,
    ids, names, studentsBy, att, subs, asg };   // the rest is for the new home (ea-shell.js)
}

function drawToday(box, t, clickable) {
  box.innerHTML = "";
  const head = add(box, "div");
  head.style.cssText = "display:flex;justify-content:space-between;align-items:baseline;gap:8px";
  add(head, "h3", "🗓️ Today's work").style.margin = "0";
  add(head, "span", new Date().toLocaleDateString("en-GB", { weekday: "short", day: "numeric", month: "short" })).style.cssText = "font-size:12px;color:#5A6482";
  const total = t.items.length;
  const pct = total ? Math.round(t.done / total * 100) : 100;
  const pr = add(box, "div");
  pr.style.cssText = "display:flex;align-items:center;gap:10px;margin:10px 0 4px";
  const bar = add(pr, "div");
  bar.style.cssText = "flex:1;height:10px;border-radius:6px;background:#ECEEFB;overflow:hidden";
  const fill = add(bar, "div");
  fill.style.cssText = "height:100%;border-radius:6px;width:" + pct + "%;background:" + (pct === 100 ? "#17724B" : "#283593");
  add(pr, "b", t.done + " of " + total + " done").style.cssText = "font-size:13px;white-space:nowrap";

  const ordered = t.items.slice().sort((a, b) => Number(a.done) - Number(b.done));
  ordered.forEach(it => {
    const r = add(box, clickable ? "button" : "div", null, "tp-row");
    if (clickable) r.type = "button";
    const c = add(r, "span");
    c.style.cssText = "width:28px;height:28px;border-radius:50%;flex:none;display:grid;place-items:center;font-weight:800;font-size:15px;" +
      (it.done ? "background:#17724B;color:#fff" : "border:2px solid " + (it.warn ? "#C8102E" : "#B6BCD3") + ";color:transparent");
    c.textContent = it.done ? "✓" : "";
    const tx = add(r, "div", null, "tp-rt");
    const b = add(tx, "b", it.title);
    b.style.whiteSpace = "normal";
    if (it.done) { b.style.color = "#5A6482"; b.style.textDecoration = "line-through"; }
    const sm = add(tx, "small", it.detail);
    sm.style.whiteSpace = "normal";
    if (it.warn && !it.done) sm.style.color = "#C8102E";
    if (clickable) {
      const ar = add(r, "span");
      ar.style.cssText = "color:#B6BCD3;line-height:0;flex:none";
      ar.innerHTML = icon("arrow", 18);
      r.addEventListener("click", () => {
        if (it.page === "class") { openClass(it.batchId, it.date); }
        else if (it.page === "teacherScore") { openScore(); markNav("teacherScore"); }
        else if (it.page === "teacherBatches") { openBatches(); markNav("teacherBatches"); }
        else openTool(it.page);
      });
    }
  });
  if (total && t.done === total) add(box, "p", "🎉 Everything for today is done. Great work!", "tp-sub").style.cssText = "margin:10px 0 0;color:#17724B;font-weight:700;font-size:13px";
}

function placeToday() {
  const dash = $("teacherDashboard");
  if (!dash || !teacher || !todayCache) return;
  style();
  let box = $("tpToday");
  if (!box) {
    box = document.createElement("div");
    box.id = "tpToday";
    box.className = "tp tp-card";
    box.style.marginTop = "16px";
  }
  const anchor = dash.querySelector(".ux-quick") || dash.querySelector(".hero-card");
  if (!anchor) return;
  if (anchor.nextElementSibling !== box) anchor.after(box);
  const sig = JSON.stringify(todayCache.items) + todayCache.done;
  if (box.dataset.sig === sig) return;
  box.dataset.sig = sig;
  drawToday(box, todayCache, true);
}

async function refreshToday() {
  if (!teacher) return;
  try { todayCache = await computeToday(teacher); } catch (e) { console.error("Today:", e); return; }
  placeToday();
}

(function watchHome() {
  const d = $("teacherDashboard");
  if (!d) { setTimeout(watchHome, 500); return; }
  let busy = false;
  new MutationObserver(() => {
    if (!teacher || !todayCache || busy) return;
    busy = true;
    requestAnimationFrame(() => { placeToday(); busy = false; });
  }).observe(d, { childList: true });
})();
onAuthStateChanged(auth, user => { todayCache = null; const b = $("tpToday"); if (b) b.remove(); });


// =====================================
// NEW HOME (same layout as the Admin dashboard) – frame in ea-shell.js
// =====================================
function openAny(page) {
  if (page === "teacherScore") { openScore(); markNav(page); }
  else if (page === "teacherBatches") { openBatches(); markNav(page); }
  else window.eaShell.go(page);
}
(window.eaShellHomes = window.eaShellHomes || {}).teacher = async ({ me, L, R }) => {
  const S = await import("./ea-shell.js");
  if (!teacher || teacher.uid !== me.uid) teacher = { ...me };
  const [t, queue] = await Promise.all([computeToday(teacher).catch(() => null), loadQueue().catch(() => [])]);
  if (t) todayCache = t;
  const T = t || { items: [], done: 0, ids: [], names: {}, studentsBy: {}, att: [], subs: [], asg: [] };
  const studentsTotal = Object.values(T.studentsBy).reduce((x, n) => x + n, 0);
  const today = localToday();
  const in7 = new Date(Date.now() + 7 * 864e5).toISOString().slice(0, 10);
  const hwDue = T.asg.filter(a => a.dueDate && a.dueDate >= today && a.dueDate <= in7 && T.ids.includes(a.batchId)).length;

  // welcome box: clock, answers to mark, next class (ea-welcome.js)
  const classes = await comingFor(T.ids).catch(() => []);
  const day = new Date().toDateString();
  const nToday = classes.filter(c => new Date(c.startMs).toDateString() === day).length;
  const many = (n, w) => n + " " + w + (n === 1 ? "" : w === "class" ? "es" : "s");
  welcomeBox(L, {
    name: S.firstName(teacher.name), open: openAny, routine: "teacherBatches", noClass: "The Admin sets the class days and time",
    jobs: [{ n: queue.length }], word: "to mark", doneToday: T.marked || 0,
    line: many(nToday, "class").replace(/^0 classes$/, "No class") + " today", classes,
    foot: [{ n: queue.length, label: "to mark", page: "teacherScore" }, { n: studentsTotal, label: studentsTotal === 1 ? "student" : "students", page: "teacherStudents" },
      { n: hwDue, label: "homework due", page: "teacherAssignments" }]
  });

  // waiting for marks
  const score = () => { filter = "all"; openScore(); markNav("teacherScore"); };
  const wait = (k, none) => {
    const l = queue.filter(x => x.kind === k), old = Math.min(...l.map(x => x.t || Infinity));
    const days = isFinite(old) ? Math.floor((Date.now() - old) / DAY) : 0;
    const m = l.filter(x => x.mock).length;     // mock answers are in the same box
    return { num: l.length, detail: !l.length ? none : (days ? "Oldest is " + many(days, "day") + " old" : "From today") + (m ? " · " + m + " mock" : ""),
      warn: days >= 2, onClick: () => { filter = k; openScore(); markNav("teacherScore"); } };
  };
  // mock days this teacher runs: today and later
  const rooms = await getDocs(query(collection(db, "mockSessions"), where("invigilatorIds", "array-contains", teacher.uid))).then(q => {
    const l = [];
    q.forEach(x => {
      const m = x.data(), t = ms((m.examDate || "") + "T" + (m.startTime || "00:00"));
      if (t && t > Date.now() - 5 * 36e5) l.push({ t, on: !!ms(m.startedAt) });
    });
    return l.sort((a, b) => a.t - b.t);
  }).catch(() => []);
  const roomText = () => {
    if (!rooms.length) return "No mock test for you";
    const d = new Date(rooms[0].t), at = d.toLocaleTimeString([], { hour: "numeric", minute: "2-digit" });
    if (rooms.some(x => x.on)) return "Started – open the room";
    return (d.toDateString() === day ? "Today" : d.toLocaleDateString("en-GB", { day: "numeric", month: "short" })) + ", " + at;
  };
  S.counters(S.panel(L, "check", "Waiting for your marks", { all: score }), [
    { icon: "pen", title: "Writing", color: S.C.gold, ...wait("writing", "Nothing waiting") },
    { icon: "mic", title: "Speaking", color: S.C.purple, ...wait("speaking", "Nothing waiting") },
    { icon: "clipboard", title: "Homework", color: S.C.blue, ...wait("homework", "Nothing waiting") },
    { icon: "award", title: "Exam room", color: S.C.red, num: rooms.length, detail: roomText(), page: "teacherMock" }
  ]);

  // today's work (the same list as before)
  const tb = S.panel(L, "calendar", "Today's work");
  const box = S.add(tb, "div");
  box.id = "tpTodayX";
  if (t) drawToday(box, t, true); else S.add(box, "p", "Could not load today's work.", "hx-empty");

  // my batches, with the practice tests of the last 7 days
  const wk = Date.now() - 7 * 864e5;
  S.rows(S.panel(L, "school", "My batches", { all: "teacherBatches" }), T.ids.map(id => {
    const n = T.att.filter(a => a.batchId === id && ms(a.submittedAt) >= wk).length;
    return { icon: "school", tone: "gold", title: T.names[id] || "Batch", sub: many(T.studentsBy[id] || 0, "student") + ", " + many(n, "practice test") + " this week",
      onClick: () => { openBatch(id); markNav("teacherBatches"); } };
  }), "No batch yet. The Admin adds you to a batch.");

  // right side
  const away = FEATURES.leave && await import("./ea-days.js").then(m => m.openLeaves(T.ids)).catch(() => 0);
  const asked = await import("./ea-ask.js").then(m => m.openQuestions(T.ids)).catch(() => 0);
  S.rows(S.panel(L, "users", "Help my students"), [{ icon: "help", tone: "gold", title: "Questions from students", sub: asked ? many(asked, "question") + " to answer" : "No question is waiting",
    onClick: () => window.eaShell.go("teacherAnswers") },
    ...(!FEATURES.leave ? [] : [{ icon: "calendar", tone: "blue", title: "Leave requests", sub: away ? many(away, "request") + " to answer" : "No request is waiting", onClick: () => window.eaShell.go("teacherLeave") }]), { icon: "users", tone: "red", title: "Students who need help", sub: "Missed classes, homework or a lower band",
    onClick: () => window.eaShell.go("teacherCare") }]);
  S.actions(S.panel(R, "sparkles", "Quick actions"), [
    { icon: "check", title: "Score answers", color: S.C.green, onClick: score },
    { icon: "clipboard", title: "Set homework", color: S.C.blue, page: "teacherAssignments" },
    { icon: "megaphone", title: "Post notice", color: S.C.teal, page: "teacherNotices" },
    { icon: "chart", title: "Progress", color: S.C.purple, page: "teacherProgress" },
    { icon: "users", title: "Students", color: S.C.gold, page: "teacherStudents" },
    { icon: "book", title: "Study files", color: S.C.red, page: "studyFiles" }
  ]);
  const recent = [...T.att.map(a => ({ who: a.studentName, what: (a.skill ? a.skill[0].toUpperCase() + a.skill.slice(1) : "Test") + (a.practiceTitle ? " – " + a.practiceTitle : ""), t: ms(a.submittedAt), b: a.batchId })),
    ...T.subs.map(x => ({ who: x.studentName, what: "Homework" + (x.assignmentTitle ? " – " + x.assignmentTitle : ""), t: ms(x.submittedAt), b: x.batchId }))]
    .filter(x => x.t).sort((a, b) => b.t - a.t).slice(0, 5);
  S.rows(S.panel(R, "clock", "Recent activity"), recent.map((x, i) => ({
    title: (x.who || "Student") + " handed in " + x.what, sub: (T.names[x.b] || "") + " · " + waited(x.t) + " ago",
    badge: S.initials(x.who || "S"), color: ["#2B3190", "#17724B", "#C41E30", "#8A5A00", "#6236A8"][i % 5]
  })), "No student activity yet.");
  const notices = window.eaMyNotices ? window.eaMyNotices().slice(0, 3) : [];
  S.rows(S.panel(R, "megaphone", "Notices", { all: "teacherNotices" }), notices.map(n => ({
    title: n.title || "Notice", sub: (n.createdByName ? "From " + n.createdByName : "Notice"), icon: "megaphone", tone: "red",
    onClick: () => window.eaOpenNotice && window.eaOpenNotice(n)
  })), "No notices right now.");
};
