// =====================================================
// ENGLISH ACHIEVERS – SHORT COURSES (IELTS Crash course / Intensive care)
//   adminShortCourses  Admin: make a short course with a day-by-day plan,
//                      see enroll requests and approve them
//   shortCourses       Student: list of short courses + "Your course" card
//   (detail page)      Student: modules, day-by-day plan, fee, Request to enroll
//   (progress page)    Student: Day X of N, today's tasks, exam countdown
// Data: shortCourses/{id}
//       shortCourseRequests/{courseId_uid}   status pending | approved | declined
//       shortCourseProgress/{courseId_uid}   ticked tasks + exam date
// =====================================================

import {
  auth, db, doc, getDoc, setDoc, deleteDoc, getDocs, collection, query, where,
  serverTimestamp, onAuthStateChanged, writeBatch, increment, logActivity
} from "./firebase.js";
import { icon } from "./theme.js";
import { head, stats } from "./ea-admin-ui.js";
import { emptyCard } from "./ea-premium.js";

const $ = id => document.getElementById(id);
let me = null;
let gotMe = null;
const meReady = new Promise(r => { gotMe = r; });

const TYPES = { crash: "Crash course", intensive: "Intensive care", other: "Short course" };
const SKILLS = {
  listening: { name: "Listening", ic: "headphones", bg: "#EEF0FB", c: "#283593", page: "listening" },
  reading: { name: "Reading", ic: "book", bg: "#E5F4EC", c: "#17724B", page: "reading" },
  writing: { name: "Writing", ic: "pen", bg: "#FDF3E3", c: "#A15C07", page: "writing" },
  speaking: { name: "Speaking", ic: "mic", bg: "#F3EEFB", c: "#6A3FB5", page: "speaking" },
  mock: { name: "Mock test", ic: "award", bg: "#FDECEE", c: "#C8102E", page: "mock" },
  other: { name: "Other", ic: "clipboard", bg: "#F5F6FB", c: "#3A4366", page: "" }
};
// days without class, in this order (Friday first, then Saturday …)
const OFF_ORDER = [5, 6, 4, 3, 2, 1, 0];

// ---------- helpers
function add(parent, tag, text, cls) {
  const el = document.createElement(tag);
  if (text != null) el.textContent = text;
  if (cls) el.className = cls;
  if (parent) parent.appendChild(el);
  return el;
}
function clean(s, max) { return String(s || "").replace(/[<>]/g, "").trim().slice(0, max || 200); }
function money(n) { return "৳" + Math.round(Number(n) || 0).toLocaleString("en-IN"); }
function num(v, min, max, def) {
  const n = Math.round(Number(v));
  if (!isFinite(n) || isNaN(n)) return def;
  return Math.min(max, Math.max(min, n));
}
function ymd(d) {
  return d.getFullYear() + "-" + String(d.getMonth() + 1).padStart(2, "0") + "-" + String(d.getDate()).padStart(2, "0");
}
function today() { return ymd(new Date()); }
function dateOf(s) { return new Date(String(s) + "T00:00"); }
function nice(s, withDay) {
  if (!s) return "—";
  return dateOf(s).toLocaleDateString("en-GB", withDay ? { weekday: "short", day: "numeric", month: "short" } : { day: "numeric", month: "short", year: "numeric" });
}
function daysBetween(a, b) { return Math.round((dateOf(b) - dateOf(a)) / 864e5); }
function msg(el, text, ok) { el.textContent = text; el.style.color = ok ? "#17724B" : "#C8102E"; }
function isAdmin() { return me && me.role === "admin"; }
function isStudent() { return me && me.role === "student" && !document.body.classList.contains("ea-mock-only") && me.mockOnly !== true; }
function button(parent, text, ic, cls) {
  const b = add(parent, "button", null, "scx-btn" + (cls ? " " + cls : ""));
  b.type = "button";
  if (ic) b.innerHTML = icon(ic, 17);
  add(b, "span", text);
  return b;
}
function fact(box, ic, text) {
  const s = add(box, "span");
  s.innerHTML = icon(ic, 15);
  add(s, "span", text);
  return s;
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
function page(opts) {
  style();
  showContent();
  const pc = $("pageContent");
  pc.innerHTML = "";
  const root = add(pc, "div", null, "ea-adm scx");
  const h = opts ? head(root, opts) : {};
  return { root, h };
}
function openPage(name) {
  // open an app page the same way its own button does
  const b = document.createElement("button");
  b.type = "button";
  b.dataset.page = name;
  b.style.display = "none";
  document.body.appendChild(b);
  b.click();
  b.remove();
}

// ---------- the course calendar
// Class dates from the start date, skipping the days off.
function classDates(c) {
  const dpw = num(c.daysPerWeek, 1, 7, 6);
  const off = OFF_ORDER.slice(0, 7 - dpw);
  const total = totalDays(c);
  const out = [];
  if (!c.startDate) return out;
  const d = dateOf(c.startDate);
  let guard = 0;
  while (out.length < total && guard++ < 800) {
    if (!off.includes(d.getDay())) out.push(ymd(d));
    d.setDate(d.getDate() + 1);
  }
  return out;
}
function totalDays(c) {
  if (Array.isArray(c.plan) && c.plan.length) return c.plan.length;
  return num(c.weeks, 1, 26, 4) * num(c.daysPerWeek, 1, 7, 6);
}
// { state: "soon"|"on"|"off"|"done", day (1-based, last class day reached), next, dates }
function whereNow(c) {
  const dates = classDates(c);
  const t = today();
  if (!dates.length) return { state: "soon", day: 0, dates, next: null };
  if (t < dates[0]) return { state: "soon", day: 0, dates, next: dates[0] };
  const passed = dates.filter(d => d <= t).length;
  if (passed >= dates.length && t > dates[dates.length - 1]) return { state: "done", day: dates.length, dates, next: null };
  const isClass = dates.includes(t);
  return { state: isClass ? "on" : "off", day: passed, dates, next: dates.find(d => d > t) || null };
}
function skillCounts(c) {
  const out = {};
  (c.plan || []).forEach(d => (d.tasks || []).forEach(t => { out[t.s] = (out[t.s] || 0) + 1; }));
  return out;
}
function mockDays(c) { return (c.plan || []).map((d, i) => d.mock ? i + 1 : 0).filter(Boolean); }

// ---------- data
async function loadCourses(all) {
  const s = await getDocs(collection(db, "shortCourses"));
  const list = [];
  s.forEach(d => list.push({ id: d.id, ...d.data() }));
  return list.filter(c => all || c.active !== false).sort((a, b) => String(a.startDate || "").localeCompare(String(b.startDate || "")));
}
async function myRequests() {
  const s = await getDocs(query(collection(db, "shortCourseRequests"), where("uid", "==", me.uid)));
  const out = {};
  s.forEach(d => { out[d.data().courseId] = { id: d.id, ...d.data() }; });
  return out;
}
async function myProgress(courseId) {
  try {
    const s = await getDoc(doc(db, "shortCourseProgress", courseId + "_" + me.uid));
    return s.exists() ? s.data() : null;
  } catch (e) { return null; }
}
async function myCourse() {
  // the newest short course this student is enrolled in
  const reqs = await myRequests();
  const ok = Object.values(reqs).filter(r => r.status === "approved");
  if (!ok.length) return null;
  const courses = await loadCourses(true);
  const mine = ok.map(r => courses.find(c => c.id === r.courseId)).filter(Boolean)
    .sort((a, b) => String(b.startDate || "").localeCompare(String(a.startDate || "")));
  const running = mine.find(c => whereNow(c).state !== "done");
  return running || mine[0] || null;
}

// ---------- style
function style() {
  if ($("scxCss")) return;
  const s = document.createElement("style");
  s.id = "scxCss";
  s.textContent = `
  .scx{color:#141C5E}
  .scx *{box-sizing:border-box}
  .scx-card{background:#fff;border:1px solid #E3E6F3;border-radius:18px;padding:16px;margin:0 0 12px;position:relative;overflow:hidden}
  .scx-card.gold::before{content:"";position:absolute;left:0;top:0;bottom:0;width:5px;background:#C9A227}
  .scx-card h3{margin:0 0 4px;font-size:17px}
  .scx-sub{margin:0;font-size:13px;color:#5A6482}
  .scx-badge{display:inline-flex;align-items:center;gap:5px;font-size:11px;font-weight:800;letter-spacing:.6px;padding:4px 9px;border-radius:999px;text-transform:uppercase;white-space:nowrap}
  .scx-badge.crash{background:#FDECEE;color:#C8102E}.scx-badge.intensive{background:#FBF3DC;color:#8A6A10}
  .scx-badge.other,.scx-badge.blue{background:#EEF0FB;color:#283593}.scx-badge.green{background:#E5F4EC;color:#17724B}
  .scx-facts{display:flex;flex-wrap:wrap;gap:6px;margin:10px 0 0}
  .scx-facts>span{display:inline-flex;align-items:center;gap:6px;background:#F5F6FB;border-radius:999px;padding:6px 11px;font-size:12.5px;font-weight:600;color:#141C5E;white-space:nowrap}
  .scx-act{display:flex;gap:8px;flex-wrap:wrap;margin:12px 0 0}
  .scx-btn{display:inline-flex;align-items:center;justify-content:center;gap:7px;min-height:42px;padding:0 16px;border-radius:12px;border:1px solid #C9CEF0;background:#fff;color:#283593;font:700 14px inherit;cursor:pointer}
  .scx-btn.pri{background:#141C5E;border-color:#141C5E;color:#fff}
  .scx-btn.gold{background:#C9A227;border-color:#C9A227;color:#141C5E}
  .scx-btn.del{color:#C8102E;border-color:#F3C3CB}
  .scx-btn.sm{min-height:34px;padding:0 12px;font-size:13px;border-radius:10px}
  .scx-btn.full{width:100%}
  .scx-btn:disabled{opacity:.55;cursor:default}
  .scx-hero{background:linear-gradient(135deg,#1A2270,#283593 60%,#3949AB);color:#fff;border-radius:22px;padding:18px;margin:0 0 12px;position:relative;overflow:hidden}
  .scx-hero .k{color:#E9C46A;font-size:11.5px;font-weight:800;letter-spacing:2px}
  .scx-hero h2{margin:6px 0 2px;font-size:21px;color:#fff}
  .scx-hero p{margin:0;font-size:13px;opacity:.88}
  .scx-hero .scx-facts>span{background:rgba(255,255,255,.92)}
  .scx-bar{height:10px;border-radius:6px;background:#EEF0F8;overflow:hidden;margin:10px 0 4px}
  .scx-bar i{display:block;height:100%;background:linear-gradient(90deg,#141C5E,#3949AB);border-radius:6px}
  .scx-hero .scx-bar{background:rgba(255,255,255,.18)}
  .scx-hero .scx-bar i{background:linear-gradient(90deg,#E9C46A,#C9A227)}
  .scx-big{display:flex;align-items:center;gap:12px;margin-top:8px}
  .scx-big .d{flex:1;font-size:30px;font-weight:800;line-height:1.1}
  .scx-big .d small{font-size:16px;opacity:.75}
  .scx-cd{text-align:center;background:rgba(255,255,255,.1);border:1px solid rgba(255,255,255,.22);border-radius:14px;padding:8px 12px;min-width:84px;color:#fff;font:inherit;cursor:pointer}
  .scx-cd b{display:block;font-size:24px;color:#E9C46A}
  .scx-cd small{font-size:11px}
  .scx-sec{font-size:13px;font-weight:800;color:#5A6482;letter-spacing:.8px;text-transform:uppercase;margin:16px 0 8px}
  .scx-head{display:flex;align-items:center;gap:8px;margin:0 0 6px}
  .scx-head h3{flex:1;margin:0}
  .scx-mod{display:flex;align-items:center;gap:12px;margin:10px 0 0}
  .scx-fi{flex:none;width:40px;height:40px;border-radius:12px;display:grid;place-items:center}
  .scx-mod>span:last-child{flex:1;min-width:0}
  .scx-mod b{display:block;font-size:15px}
  .scx-mod small{display:block;font-size:12px;color:#5A6482}
  .scx-day{padding:11px 0;border-top:1px solid #EEF0F8;font-size:13.5px;display:flex;gap:10px;align-items:flex-start}
  .scx-day>b{flex:none;width:52px;font-size:14px}
  .scx-day>span{flex:1;min-width:0}
  .scx-day.now>b{color:#C9A227}
  .scx-tag{display:inline-block;font-size:11px;font-weight:700;border-radius:8px;padding:3px 8px;margin:0 4px 0 0;white-space:nowrap}
  .scx-weeks{display:flex;gap:6px;overflow-x:auto;margin:8px 0 4px}
  .scx-weeks button{flex:none;border:1px solid #DDE1F2;background:#fff;border-radius:999px;padding:7px 13px;font:600 13px inherit;color:#141C5E;cursor:pointer}
  .scx-weeks button.on{background:#141C5E;border-color:#141C5E;color:#fff}
  .scx-task{display:flex;align-items:center;gap:12px;padding:11px 0;border-top:1px solid #EEF0F8}
  .scx-task .t{flex:1;min-width:0}
  .scx-task .t b{display:block;font-size:14.5px}
  .scx-task .t small{display:block;font-size:12px;color:#5A6482}
  .scx-task.done .t b{text-decoration:line-through;color:#8992A5}
  .scx-task .go{border:0;background:none;color:#283593;font:700 12px inherit;padding:4px 0;cursor:pointer;display:inline-flex;align-items:center;gap:3px}
  .scx-chk{flex:none;width:30px;height:30px;border-radius:9px;border:2px solid #C9CEF0;background:#fff;display:grid;place-items:center;cursor:pointer;padding:0;color:#fff}
  .scx-chk.on{background:#17724B;border-color:#17724B}
  .scx-grid{display:flex;flex-wrap:wrap;gap:6px}
  .scx-grid span{width:40px;height:32px;border-radius:9px;display:grid;place-items:center;font-size:12px;font-weight:700;background:#E3E6F3;color:#5A6482}
  .scx-grid span.done{background:#17724B;color:#fff}
  .scx-grid span.part{background:#9CCFB4;color:#fff}
  .scx-grid span.now{background:#C9A227;color:#141C5E}
  .scx-grid span.mock{box-shadow:inset 0 0 0 2px #C8102E}
  .scx-form{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:10px}
  .scx-form label{display:block;font-size:12px;font-weight:700;color:#5A6482;margin:0 0 5px}
  .scx-form input,.scx-form select,.scx-form textarea,.scx-dayed input,.scx-dayed select{width:100%;min-height:44px;padding:10px 12px;border:1px solid #D9DEEE;border-radius:12px;background:#fff;font:15px inherit;margin:0;color:#141C5E}
  .scx-form textarea{min-height:80px;resize:vertical}
  .scx-form .full{grid-column:1/-1}
  .scx-seg{display:flex;gap:6px;flex-wrap:wrap}
  .scx-seg button{border:1px solid #C9CEF0;background:#fff;border-radius:12px;padding:9px 14px;font:700 13px inherit;color:#283593;cursor:pointer}
  .scx-seg button.on{background:#141C5E;border-color:#141C5E;color:#fff}
  .scx-dayed{border:1px solid #E3E6F3;border-radius:14px;padding:12px;margin:8px 0 0}
  .scx-dayed.mock{border-color:#F3C3CB;background:#FFF8F9}
  .scx-dtop{display:flex;align-items:center;gap:8px}
  .scx-dtop b{flex:none;width:56px}
  .scx-dtop input{flex:1}
  .scx-trow{display:grid;grid-template-columns:120px minmax(0,1fr) 64px 34px;gap:6px;margin:6px 0 0;align-items:center}
  .scx-trow .x{border:0;background:#FDECEE;color:#C8102E;border-radius:10px;height:34px;cursor:pointer;font-weight:800}
  .scx-mk{display:inline-flex;align-items:center;gap:6px;font-size:13px;font-weight:700;color:#C8102E;margin:8px 10px 0 0;cursor:pointer}
  .scx-mk input{width:18px;height:18px;min-height:0}
  .scx-msg{font-size:13px;margin:8px 0 0;min-height:18px}
  .scx-req{display:flex;flex-wrap:wrap;align-items:center;gap:8px 10px;padding:10px 0;border-top:1px solid #EEF0F8}
  .scx-req .t{flex:1 1 170px;min-width:0}
  .scx-req .t b{display:block}
  .scx-req .t small{display:block;font-size:12px;color:#5A6482}
  @media(max-width:520px){
    .scx-form{grid-template-columns:1fr 1fr}
    .scx-trow{grid-template-columns:1fr 64px 34px}
    .scx-trow select{grid-column:1/-1}
  }
  `;
  document.head.appendChild(s);
}

// =====================================================
// STUDENT – list of short courses
// =====================================================
async function openList() {
  const { root } = page({ eyebrow: "SHORT COURSES", title: "Crash & intensive courses", sub: "Fast IELTS courses with a plan for every day." });
  let courses = [], reqs = {};
  try { [courses, reqs] = await Promise.all([loadCourses(true), myRequests()]); }
  catch (e) { emptyCard(root, { icon: "layers", title: "Could not load", text: e.message }); return; }

  // my running course on top
  const mineList = Object.values(reqs).filter(r => r.status === "approved")
    .map(r => courses.find(c => c.id === r.courseId)).filter(Boolean);
  const mine = mineList.find(c => whereNow(c).state !== "done") || mineList[0];
  if (mine) {
    const p = await myProgress(mine.id);
    heroCard(root, mine, p, true);
  }

  const open = courses.filter(c => c.active !== false && (!mine || c.id !== mine.id));
  if (!open.length && !mine) {
    emptyCard(root, { icon: "layers", title: "No short course right now", text: "The office will add crash and intensive courses here." });
    return;
  }
  if (open.length) add(root, "div", "Short courses", "scx-sec");
  open.forEach(c => courseCard(root, c, reqs[c.id]));
}

// the "Your course" card (list page and student home)
function heroCard(parent, c, p, withButton) {
  const w = whereNow(c);
  const n = totalDays(c);
  const box = add(parent, "div", null, "scx-hero");
  add(box, "div", "YOUR COURSE", "k");
  add(box, "h2", c.name);
  const line = [];
  if (w.state === "soon") line.push("Starts " + nice(w.next, true));
  else if (w.state === "done") line.push("Course finished");
  else line.push("Day " + w.day + " of " + n);
  if (p && p.examDate && p.examDate >= today()) line.push("Exam in " + daysBetween(today(), p.examDate) + " days");
  add(box, "p", line.join(" · "));
  const doneDays = daysDone(c, p);
  const bar = add(box, "div", null, "scx-bar");
  add(bar, "i").style.width = Math.round(Math.min(n, w.day) / n * 100) + "%";
  if (w.state === "on" || w.state === "off") {
    const dayNo = w.state === "on" ? w.day : w.day;
    const tasks = ((c.plan || [])[dayNo - 1] || {}).tasks || [];
    const ticked = ((p && p.done && p.done[dayNo]) || []).length;
    add(box, "p", w.state === "on" ? "Today: " + Math.min(ticked, tasks.length) + " of " + tasks.length + " tasks done" :
      "No class today" + (w.next ? " · next " + nice(w.next, true) : "")).style.marginTop = "2px";
  } else {
    add(box, "p", doneDays + " of " + n + " days completed").style.marginTop = "2px";
  }
  if (withButton) {
    const a = add(box, "div", null, "scx-act");
    button(a, w.state === "soon" ? "See the plan" : "Continue today's plan", "go", "gold").addEventListener("click", () => openProgress(c.id));
  }
  return box;
}
function daysDone(c, p) {
  if (!p || !p.done) return 0;
  return (c.plan || []).filter((d, i) => {
    const t = (d.tasks || []).length;
    const got = (p.done[i + 1] || []).length;
    return t ? got >= t : got > 0;
  }).length;
}

function courseCard(parent, c, req) {
  const card = add(parent, "div", null, "scx-card gold");
  const top = add(card, "div");
  const b = add(top, "span", null, "scx-badge " + (TYPES[c.type] ? c.type : "other"));
  b.innerHTML = icon(c.type === "intensive" ? "target" : c.type === "crash" ? "flame" : "layers", 13);
  add(b, "span", TYPES[c.type] || TYPES.other);
  if (req) {
    const st = add(top, "span", null, "scx-badge " + (req.status === "approved" ? "green" : "blue"));
    st.style.marginLeft = "6px";
    st.textContent = req.status === "approved" ? "Enrolled" : req.status === "declined" ? "Not approved" : "Request sent";
  }
  add(card, "h3", c.name).style.marginTop = "8px";
  if (c.tagline) add(card, "p", c.tagline, "scx-sub");
  const f = add(card, "div", null, "scx-facts");
  fact(f, "calendar", num(c.weeks, 1, 26, 4) + " weeks");
  if (c.hours) fact(f, "clock", c.hours + " hrs daily");
  const mocks = mockDays(c).length;
  if (mocks) fact(f, "clipboard", mocks + " mock tests");
  if (c.teacher) fact(f, "user", c.teacher);
  fact(f, "wallet", c.fee ? "Fee " + money(c.fee) : "Fee: ask the office");
  if (c.startDate) fact(f, "users", "Starts " + nice(c.startDate, true));
  const a = add(card, "div", null, "scx-act");
  button(a, "View details", null, "pri").addEventListener("click", () => openDetail(c.id));
}

// =====================================================
// STUDENT – course detail
// =====================================================
async function openDetail(id) {
  const { root } = page(null);
  const back = add(root, "button", null, "scx-btn sm");
  back.type = "button";
  back.style.margin = "0 0 10px";
  back.innerHTML = icon("back", 16);
  add(back, "span", "Short courses");
  back.addEventListener("click", () => openList());

  let c = null, req = null;
  try {
    const s = await getDoc(doc(db, "shortCourses", id));
    if (s.exists()) c = { id: s.id, ...s.data() };
    const r = await getDoc(doc(db, "shortCourseRequests", id + "_" + me.uid)).catch(() => null);
    if (r && r.exists()) req = r.data();
  } catch (e) { /* ignore */ }
  if (!c) { emptyCard(root, { icon: "layers", title: "Course not found", text: "It may have been removed." }); return; }

  const hero = add(root, "div", null, "scx-hero");
  const b = add(hero, "span", null, "scx-badge");
  b.style.cssText = "background:rgba(233,196,106,.2);color:#E9C46A";
  b.textContent = (TYPES[c.type] || TYPES.other).toUpperCase();
  add(hero, "h2", c.name);
  if (c.about || c.tagline) add(hero, "p", c.about || c.tagline).style.whiteSpace = "pre-wrap";
  const f = add(hero, "div", null, "scx-facts");
  fact(f, "calendar", num(c.weeks, 1, 26, 4) + " weeks · " + totalDays(c) + " days");
  if (c.hours) fact(f, "clock", c.hours + " hrs daily");
  if (c.startDate) fact(f, "users", "Starts " + nice(c.startDate, true));
  if (c.teacher) fact(f, "user", c.teacher);

  // modules
  const counts = skillCounts(c);
  const mocks = mockDays(c);
  const mods = add(root, "div", null, "scx-card");
  add(mods, "h3", "Modules");
  const keys = ["listening", "reading", "writing", "speaking"].filter(k => counts[k]);
  if (!keys.length && !mocks.length) add(mods, "p", "The daily plan will show here soon.", "scx-sub");
  keys.forEach(k => {
    const m = add(mods, "div", null, "scx-mod");
    const i = add(m, "span", null, "scx-fi");
    i.style.cssText = "background:" + SKILLS[k].bg + ";color:" + SKILLS[k].c;
    i.innerHTML = icon(SKILLS[k].ic, 20);
    const t = add(m, "span");
    add(t, "b", SKILLS[k].name);
    add(t, "small", counts[k] + (counts[k] === 1 ? " task" : " tasks") + " in the plan");
  });
  if (mocks.length) {
    const m = add(mods, "div", null, "scx-mod");
    const i = add(m, "span", null, "scx-fi");
    i.style.cssText = "background:#FDECEE;color:#C8102E";
    i.innerHTML = icon("award", 20);
    const t = add(m, "span");
    add(t, "b", mocks.length + (mocks.length === 1 ? " full mock test" : " full mock tests"));
    add(t, "small", "On day " + mocks.join(", "));
  }

  // plan
  planCard(root, c, whereNow(c).day, null);

  // fee + request
  const fc = add(root, "div", null, "scx-card");
  const top = add(fc, "div", null, "scx-head");
  const ft = add(top, "div");
  ft.style.flex = "1";
  add(ft, "div", "Course fee", "scx-sub");
  add(ft, "div", c.fee ? money(c.fee) : "Ask the office").style.cssText = "font-size:22px;font-weight:800";
  const seats = num(c.seats, 0, 999, 0);
  const left = seats ? Math.max(0, seats - num(c.taken, 0, 999, 0)) : null;
  if (left != null) {
    const s = add(top, "span", left ? left + (left === 1 ? " seat left" : " seats left") : "Full", "scx-badge " + (left ? "green" : "crash"));
    s.style.flex = "none";
  }
  const m = add(fc, "p", null, "scx-msg");
  const act = add(fc, "div", null, "scx-act");
  const w = whereNow(c);
  if (req && req.status === "approved") {
    button(act, "Open my daily plan", "go", "pri full").addEventListener("click", () => openProgress(c.id));
  } else if (req && req.status === "pending") {
    const bt = button(act, "Request sent", "check", "full");
    bt.disabled = true;
    add(fc, "p", "The office will call you and confirm after payment.", "scx-sub").style.textAlign = "center";
    const cancel = button(act, "Cancel request", null, "del sm");
    cancel.addEventListener("click", async () => {
      cancel.disabled = true;
      try { await deleteDoc(doc(db, "shortCourseRequests", c.id + "_" + me.uid)); openDetail(c.id); }
      catch (e) { msg(m, "Could not cancel: " + e.message); cancel.disabled = false; }
    });
  } else if (c.active === false || w.state === "done" || left === 0) {
    const bt = button(act, w.state === "done" ? "Course finished" : left === 0 ? "No seat left" : "Closed", null, "full");
    bt.disabled = true;
  } else {
    if (req && req.status === "declined") add(fc, "p", "Your last request was not approved. You can ask again.", "scx-sub");
    const go = button(act, "Request to enroll", null, "pri full");
    add(fc, "p", "The office confirms after payment.", "scx-sub").style.cssText = "text-align:center;margin-top:8px";
    go.addEventListener("click", async () => {
      go.disabled = true;
      try {
        await setDoc(doc(db, "shortCourseRequests", c.id + "_" + me.uid), {
          courseId: c.id, courseName: clean(c.name, 80), uid: me.uid,
          name: clean(me.name || "Student", 80), phone: clean(me.phone || me.mobile || "", 30),
          batchName: clean(me.batchName || "", 80), status: "pending", createdAt: serverTimestamp()
        });
        logActivity("shortCourses", "Asked to join " + clean(c.name, 80)).catch(() => {});
        openDetail(c.id);
      } catch (e) { msg(m, "Could not send: " + e.message); go.disabled = false; }
    });
  }
}

// day-by-day plan with week tabs
function planCard(parent, c, nowDay, progress) {
  const plan = c.plan || [];
  const card = add(parent, "div", null, "scx-card");
  const hd = add(card, "div", null, "scx-head");
  add(hd, "h3", "Day-by-day plan");
  if (!plan.length) { add(card, "p", "The office has not added the daily plan yet.", "scx-sub"); return card; }
  const dpw = num(c.daysPerWeek, 1, 7, 6);
  const weeks = Math.ceil(plan.length / dpw);
  const dates = classDates(c);
  const tabs = add(card, "div", null, "scx-weeks");
  const list = add(card, "div");
  let wk = Math.min(weeks - 1, Math.max(0, Math.floor(((nowDay || 1) - 1) / dpw)));
  function draw() {
    tabs.innerHTML = "";
    for (let i = 0; i < weeks; i++) {
      const t = add(tabs, "button", "Week " + (i + 1), i === wk ? "on" : "");
      t.type = "button";
      t.addEventListener("click", () => { wk = i; draw(); });
    }
    list.innerHTML = "";
    plan.slice(wk * dpw, wk * dpw + dpw).forEach((d, k) => {
      const n = wk * dpw + k + 1;
      const r = add(list, "div", null, "scx-day" + (n === nowDay ? " now" : ""));
      add(r, "b", "Day " + n);
      const t = add(r, "span");
      add(t, "span", d.title || (d.tasks || []).map(x => x.t).filter(Boolean)[0] || "—");
      const tags = add(t, "div");
      tags.style.marginTop = "4px";
      const seen = new Set();
      (d.tasks || []).forEach(x => {
        if (seen.has(x.s) || !SKILLS[x.s] || x.s === "other" || x.s === "mock") return;
        seen.add(x.s);
        const g = add(tags, "span", SKILLS[x.s].name, "scx-tag");
        g.style.cssText = "background:" + SKILLS[x.s].bg + ";color:" + SKILLS[x.s].c;
      });
      if (d.mock) { const g = add(tags, "span", "MOCK", "scx-tag"); g.style.cssText = "background:#FDECEE;color:#C8102E"; }
      if (dates[n - 1]) add(t, "small", nice(dates[n - 1], true)).style.cssText = "display:block;font-size:11.5px;color:#8992A5;margin-top:3px";
    });
  }
  draw();
  return card;
}

// =====================================================
// STUDENT – my daily progress
// =====================================================
async function openProgress(id) {
  const { root } = page(null);
  let c = null, p = null;
  try {
    const s = await getDoc(doc(db, "shortCourses", id));
    if (s.exists()) c = { id: s.id, ...s.data() };
    p = await myProgress(id);
  } catch (e) { /* ignore */ }
  if (!c) { emptyCard(root, { icon: "layers", title: "Course not found", text: "It may have been removed." }); return; }
  p = p || { done: {}, examDate: "" };
  p.done = p.done || {};
  const pid = id + "_" + me.uid;
  const n = totalDays(c);
  const w = whereNow(c);
  const plan = c.plan || [];

  async function save(m) {
    try {
      await setDoc(doc(db, "shortCourseProgress", pid), {
        courseId: id, uid: me.uid, done: p.done, examDate: p.examDate || "", updatedAt: serverTimestamp()
      });
      return true;
    } catch (e) { if (m) msg(m, "Could not save: " + e.message); return false; }
  }

  // hero
  const hero = add(root, "div", null, "scx-hero");
  add(hero, "div", c.name.toUpperCase(), "k");
  const big = add(hero, "div", null, "scx-big");
  const d = add(big, "div", null, "d");
  if (w.state === "soon") {
    d.textContent = "Starts " + nice(w.next, true);
    d.style.fontSize = "22px";
  } else if (w.state === "done") {
    d.textContent = "Finished";
  } else {
    d.textContent = "Day " + w.day + " ";
    add(d, "small", "of " + n);
  }
  const cd = add(big, "button", null, "scx-cd");
  cd.type = "button";
  const left = p.examDate && p.examDate >= today() ? daysBetween(today(), p.examDate) : null;
  add(cd, "b", left != null ? String(left) : "+");
  add(cd, "small", left != null ? (left === 1 ? "day to exam" : "days to exam") : "Set exam date");
  const pct = Math.round(Math.min(n, w.day) / n * 100);
  add(hero, "p", pct + "% of course done");
  const bar = add(hero, "div", null, "scx-bar");
  add(bar, "i").style.width = pct + "%";
  add(hero, "p", (p.examDate ? "Exam date: " + nice(p.examDate) : "Tap + to add your exam date") + " · " + daysDone(c, p) + " days completed");

  // exam date editor
  const ed = add(root, "div", null, "scx-card");
  ed.hidden = true;
  add(ed, "h3", "My IELTS exam date");
  const f = add(ed, "div", null, "scx-form");
  const wrap = add(f, "div", null, "full");
  const inp = add(wrap, "input");
  inp.type = "date";
  inp.value = p.examDate || "";
  inp.min = today();
  const ea = add(ed, "div", null, "scx-act");
  const sv = button(ea, "Save date", "check", "pri sm");
  const em = add(ed, "p", null, "scx-msg");
  cd.addEventListener("click", () => { ed.hidden = !ed.hidden; });
  sv.addEventListener("click", async () => {
    if (inp.value && !/^\d{4}-\d{2}-\d{2}$/.test(inp.value)) return msg(em, "Please pick a date.");
    p.examDate = inp.value || "";
    sv.disabled = true;
    if (await save(em)) openProgress(id);
    sv.disabled = false;
  });

  // today's tasks (or the next class day)
  const dayNo = w.state === "on" ? w.day : w.state === "soon" ? 1 : w.state === "off" ? Math.min(n, w.day + 1) : n;
  const day = plan[dayNo - 1];
  const tc = add(root, "div", null, "scx-card");
  const th = add(tc, "div", null, "scx-head");
  add(th, "h3", w.state === "on" ? "Today's tasks" : w.state === "done" ? "Last day" : "Day " + dayNo + " · " + nice(w.dates[dayNo - 1], true));
  const tm = add(tc, "p", null, "scx-msg");
  if (!day || !(day.tasks || []).length) {
    add(tc, "p", day && day.title ? day.title : "No tasks for this day.", "scx-sub");
  } else {
    if (day.title) add(tc, "p", day.title, "scx-sub");
    const can = w.state === "on" || w.state === "done";   // tick only on the day itself or later
    const ticked = () => (p.done[dayNo] || []);
    const badge = add(th, "span", null, "scx-badge blue");
    const setBadge = () => { badge.textContent = Math.min(ticked().length, day.tasks.length) + " / " + day.tasks.length + " done"; };
    setBadge();
    day.tasks.forEach((t, k) => {
      const sk = SKILLS[t.s] || SKILLS.other;
      const r = add(tc, "div", null, "scx-task");
      const i = add(r, "span", null, "scx-fi");
      i.style.cssText = "background:" + sk.bg + ";color:" + sk.c;
      i.innerHTML = icon(sk.ic, 19);
      const tx = add(r, "div", null, "t");
      add(tx, "b", t.t || sk.name);
      add(tx, "small", sk.name + (t.min ? " · " + t.min + " min" : ""));
      if (sk.page && document.querySelector('[data-page="' + sk.page + '"]')) {
        const g = add(tx, "button", null, "go");
        g.type = "button";
        add(g, "span", "Open " + sk.name);
        g.insertAdjacentHTML("beforeend", icon("arrow", 13));
        g.addEventListener("click", () => openPage(sk.page));
      }
      const chk = add(r, "button", null, "scx-chk");
      chk.type = "button";
      chk.setAttribute("aria-label", "Done");
      const paint = () => {
        const on = ticked().includes(k);
        r.classList.toggle("done", on);
        chk.classList.toggle("on", on);
        chk.innerHTML = on ? icon("done", 16, 3) : "";
      };
      paint();
      if (!can) { chk.disabled = true; chk.style.opacity = ".45"; }
      chk.addEventListener("click", async () => {
        if (!can) return;
        const list = ticked().slice();
        const at = list.indexOf(k);
        if (at >= 0) list.splice(at, 1); else list.push(k);
        const old = p.done[dayNo];
        p.done[dayNo] = list.sort((a, b) => a - b);
        paint(); setBadge();
        chk.disabled = true;
        if (!await save(tm)) { p.done[dayNo] = old; paint(); setBadge(); }
        chk.disabled = false;
      });
    });
    if (!can) add(tc, "p", "You can tick these on the day of the class.", "scx-sub").style.marginTop = "8px";
  }

  // whole course grid
  const gc = add(root, "div", null, "scx-card");
  const gh = add(gc, "div", null, "scx-head");
  add(gh, "h3", n + "-day plan");
  const lg = add(gh, "span", null, "scx-sub");
  lg.style.whiteSpace = "nowrap";
  lg.innerHTML = '<span style="display:inline-block;width:11px;height:11px;border-radius:3px;box-shadow:inset 0 0 0 2px #C8102E;vertical-align:-1px"></span> mock test';
  const grid = add(gc, "div", null, "scx-grid");
  for (let i = 1; i <= n; i++) {
    const dd = plan[i - 1] || {};
    const tot = (dd.tasks || []).length;
    const got = (p.done[i] || []).length;
    let cls = "";
    if (i === w.day && w.state === "on") cls = "now";
    else if (tot ? got >= tot : got > 0) cls = "done";
    else if (got) cls = "part";
    if (dd.mock) cls += " mock";
    const s = add(grid, "span", String(i), cls.trim());
    if (w.dates[i - 1]) s.title = nice(w.dates[i - 1], true);
  }
  const nextMock = mockDays(c).find(x => x > w.day);
  if (nextMock && w.dates[nextMock - 1]) add(gc, "p", "Next mock test: Day " + nextMock + " (" + nice(w.dates[nextMock - 1], true) + ")", "scx-sub").style.marginTop = "10px";

  planCard(root, c, w.day, p);
}

// student home: small "Your course" card at the top (only when enrolled)
window.eaShortCourseHome = async parent => {
  if (!me) await Promise.race([meReady, new Promise(r => setTimeout(r, 4000))]);
  if (!isStudent()) return;
  try {
    const c = await myCourse();
    if (!c) return;
    style();
    const p = await myProgress(c.id);
    const box = add(parent, "div", null, "scx");
    heroCard(box, c, p, true);
  } catch (e) { console.warn("short course home:", e); }
};

// =====================================================
// ADMIN – short courses, daily plan and requests
// =====================================================
async function openAdmin() {
  const { root, h } = page({
    eyebrow: "LEARNING", title: "Crash & intensive courses",
    sub: "Short courses with a day-by-day plan. Students ask to join; you approve.",
    actions: [{ id: "scxNew", label: "New short course", iconName: "plus", primary: true }]
  });
  const statBox = add(root, "div");
  const reqBox = add(root, "div");
  const listBox = add(root, "div");
  let courses = [], reqs = [];
  async function load() {
    courses = await loadCourses(true);
    reqs = [];
    const s = await getDocs(collection(db, "shortCourseRequests"));
    s.forEach(d => reqs.push({ id: d.id, ...d.data() }));
  }
  try { await load(); } catch (e) { emptyCard(root, { icon: "layers", title: "Could not load", text: e.message }); return; }

  function draw() {
    const pending = reqs.filter(r => r.status === "pending");
    stats(statBox, [
      ["layers", "Short courses", courses.length],
      ["check", "Open", courses.filter(c => c.active !== false).length, "green"],
      ["users", "Enrolled", reqs.filter(r => r.status === "approved").length],
      ["clock", "Requests", pending.length, pending.length ? "red" : ""]
    ]);
    // requests
    reqBox.innerHTML = "";
    if (pending.length) {
      const rc = add(reqBox, "div", null, "scx-card");
      add(rc, "h3", "Enroll requests");
      add(rc, "p", "Approve after the student pays at the office.", "scx-sub");
      pending.sort((a, b) => ((a.createdAt && a.createdAt.seconds) || 0) - ((b.createdAt && b.createdAt.seconds) || 0)).forEach(r => {
        const row = add(rc, "div", null, "scx-req");
        const t = add(row, "div", null, "t");
        add(t, "b", r.name || "Student");
        add(t, "small", (r.courseName || "") + (r.phone ? " · " + r.phone : "") + (r.batchName ? " · " + r.batchName : ""));
        const ok = button(row, "Approve", "check", "pri sm");
        const no = button(row, "Decline", null, "del sm");
        ok.addEventListener("click", () => decide(r, "approved", ok));
        no.addEventListener("click", () => decide(r, "declined", no));
      });
    }
    // courses
    listBox.innerHTML = "";
    if (!courses.length) {
      emptyCard(listBox, { icon: "layers", title: "No short course yet", text: "Make an IELTS Crash course or Intensive care course with a plan for every day.",
        button: "New short course", onClick: () => editor(null) });
      return;
    }
    courses.forEach(c => {
      const card = add(listBox, "div", null, "scx-card gold");
      const top = add(card, "div");
      add(top, "span", TYPES[c.type] || TYPES.other, "scx-badge " + (TYPES[c.type] ? c.type : "other"));
      if (c.active === false) { const hd = add(top, "span", "Hidden", "scx-badge blue"); hd.style.marginLeft = "6px"; }
      add(card, "h3", c.name).style.marginTop = "8px";
      const w = whereNow(c);
      add(card, "p", (c.startDate ? "Starts " + nice(c.startDate) : "No start date") + " · " +
        (w.state === "on" || w.state === "off" ? "running, day " + w.day + " of " + totalDays(c) : w.state === "done" ? "finished" : "not started"), "scx-sub");
      const f = add(card, "div", null, "scx-facts");
      fact(f, "calendar", num(c.weeks, 1, 26, 4) + " weeks · " + totalDays(c) + " days");
      fact(f, "wallet", c.fee ? money(c.fee) : "Fee not set");
      const en = reqs.filter(r => r.courseId === c.id && r.status === "approved");
      fact(f, "users", en.length + (c.seats ? " / " + c.seats : "") + " students");
      const a = add(card, "div", null, "scx-act");
      button(a, "Edit", "pen", "sm").addEventListener("click", () => editor(c));
      button(a, "Students", "users", "sm").addEventListener("click", () => students(c, card));
      button(a, c.active === false ? "Show" : "Hide", "stop", "sm").addEventListener("click", async () => {
        try { await setDoc(doc(db, "shortCourses", c.id), { active: c.active === false, updatedAt: serverTimestamp() }, { merge: true }); c.active = c.active === false; draw(); }
        catch (e) { alert("Could not save: " + e.message); }
      });
      button(a, "Delete", null, "del sm").addEventListener("click", async () => {
        if (!confirm("Delete " + c.name + "? Students will no longer see it.")) return;
        try { await deleteDoc(doc(db, "shortCourses", c.id)); courses = courses.filter(x => x.id !== c.id); draw(); }
        catch (e) { alert("Could not delete: " + e.message); }
      });
    });
  }

  async function decide(r, status, btn) {
    btn.disabled = true;
    try {
      const b = writeBatch(db);
      b.set(doc(db, "shortCourseRequests", r.id), { status, decidedAt: serverTimestamp(), decidedBy: me.uid }, { merge: true });
      if (status === "approved") b.set(doc(db, "shortCourses", r.courseId), { taken: increment(1) }, { merge: true });
      await b.commit();
      r.status = status;
      const c = courses.find(x => x.id === r.courseId);
      if (c && status === "approved") c.taken = (Number(c.taken) || 0) + 1;
      draw();
    } catch (e) { alert("Could not save: " + e.message); btn.disabled = false; }
  }

  async function students(c, card) {
    let box = card.querySelector(".scx-stu");
    if (box) { box.remove(); return; }
    box = add(card, "div", "Loading…", "scx-stu");
    box.style.marginTop = "10px";
    const en = reqs.filter(r => r.courseId === c.id && r.status === "approved");
    box.textContent = "";
    if (!en.length) { add(box, "p", "No student enrolled yet.", "scx-sub"); return; }
    for (const r of en) {
      let p = null;
      try { const s = await getDoc(doc(db, "shortCourseProgress", c.id + "_" + r.uid)); if (s.exists()) p = s.data(); } catch (e) { /* ignore */ }
      const row = add(box, "div", null, "scx-req");
      const t = add(row, "div", null, "t");
      add(t, "b", r.name || "Student");
      add(t, "small", daysDone(c, p) + " of " + totalDays(c) + " days done" + (p && p.examDate ? " · exam " + nice(p.examDate) : "") + (r.phone ? " · " + r.phone : ""));
      const rm = button(row, "Remove", null, "del sm");
      rm.addEventListener("click", async () => {
        if (!confirm("Remove " + (r.name || "this student") + " from " + c.name + "?")) return;
        rm.disabled = true;
        try {
          const b = writeBatch(db);
          b.set(doc(db, "shortCourseRequests", r.id), { status: "declined", decidedAt: serverTimestamp(), decidedBy: me.uid }, { merge: true });
          b.set(doc(db, "shortCourses", c.id), { taken: increment(-1) }, { merge: true });
          await b.commit();
          r.status = "declined";
          c.taken = Math.max(0, (Number(c.taken) || 0) - 1);
          draw();
        } catch (e) { alert("Could not save: " + e.message); rm.disabled = false; }
      });
    }
  }

  function editor(c) {
    listBox.innerHTML = "";
    reqBox.innerHTML = "";
    const data = c ? JSON.parse(JSON.stringify(c)) : { type: "crash", weeks: 4, daysPerWeek: 6, hours: 2, plan: [], active: true };
    const card = add(listBox, "div", null, "scx-card");
    add(card, "h3", c ? "Edit short course" : "New short course");
    const f = add(card, "div", null, "scx-form");
    const fld = (label, el, full) => { const w = add(f, "div", null, full ? "full" : ""); add(w, "label", label); w.appendChild(el); return el; };
    const inp = (type, v, ph, max) => { const i = document.createElement(type === "textarea" ? "textarea" : "input"); if (type !== "textarea") i.type = type; i.value = v == null ? "" : v; if (ph) i.placeholder = ph; if (max) i.maxLength = max; return i; };
    const name = fld("Course name", inp("text", data.name, "IELTS Crash Course", 80), true);
    const segW = add(f, "div", null, "full");
    add(segW, "label", "Course type");
    const seg = add(segW, "div", null, "scx-seg");
    Object.entries(TYPES).forEach(([k, t]) => {
      const b = add(seg, "button", t, data.type === k ? "on" : "");
      b.type = "button";
      b.addEventListener("click", () => { data.type = k; seg.querySelectorAll("button").forEach(x => x.classList.toggle("on", x === b)); });
    });
    const weeks = fld("Length (weeks)", inp("number", data.weeks, "4"));
    const dpw = fld("Class days / week", inp("number", data.daysPerWeek, "6"));
    const start = fld("Start date", inp("date", data.startDate || ""));
    const hours = fld("Daily hours", inp("number", data.hours, "2"));
    const fee = fld("Fee (৳)", inp("number", data.fee || "", "Not set yet"));
    const seats = fld("Seats", inp("number", data.seats || "", "20"));
    const teacher = fld("Batch / teacher (optional)", inp("text", data.teacher, "Crash Batch A · Teacher name", 80), true);
    const tagline = fld("One line on the card", inp("text", data.tagline, "Fast prep for students with an exam date soon", 120), true);
    const about = fld("About the course", inp("textarea", data.about, "What students do, books, mock tests…", 1500), true);
    [weeks, dpw, hours, fee, seats].forEach(i => { i.min = "0"; i.inputMode = "numeric"; });
    add(card, "p", "Days off: with 6 class days the course skips Fridays, with 5 it skips Friday and Saturday.", "scx-sub").style.marginTop = "8px";

    // daily plan
    const pc = add(listBox, "div", null, "scx-card");
    const ph = add(pc, "div", null, "scx-head");
    add(ph, "h3", "Daily plan");
    const cnt = add(ph, "span", null, "scx-sub");
    add(pc, "p", "Each day: a short title and the tasks. Tick “Mock test day” for full mock days.", "scx-sub");
    const days = add(pc, "div");
    const pa = add(pc, "div", null, "scx-act");
    const copyBtn = button(pa, "Copy week 1 to all weeks", "repeat", "sm");

    function want() { return num(weeks.value, 1, 26, 4) * num(dpw.value, 1, 7, 6); }
    function fit() {
      const n = want();
      while (data.plan.length < n) data.plan.push({ title: "", mock: false, tasks: [] });
      if (data.plan.length > n) data.plan.length = n;
    }
    function drawDays() {
      fit();
      cnt.textContent = data.plan.length + " days";
      days.innerHTML = "";
      data.plan.forEach((d, i) => {
        const box = add(days, "div", null, "scx-dayed" + (d.mock ? " mock" : ""));
        const top = add(box, "div", null, "scx-dtop");
        add(top, "b", "Day " + (i + 1));
        const tt = add(top, "input");
        tt.type = "text"; tt.maxLength = 100; tt.placeholder = "Title, e.g. Listening Section 1"; tt.value = d.title || "";
        tt.addEventListener("input", () => { d.title = tt.value; });
        const tl = add(box, "div");
        function drawTasks() {
          tl.innerHTML = "";
          (d.tasks || []).forEach((t, k) => {
            const r = add(tl, "div", null, "scx-trow");
            const s = add(r, "select");
            Object.entries(SKILLS).forEach(([v, x]) => { const o = add(s, "option", x.name); o.value = v; });
            s.value = SKILLS[t.s] ? t.s : "other";
            s.addEventListener("change", () => { t.s = s.value; });
            const tx = add(r, "input");
            tx.type = "text"; tx.maxLength = 100; tx.placeholder = "Task, e.g. Section 3 practice test"; tx.value = t.t || "";
            tx.addEventListener("input", () => { t.t = tx.value; });
            const mn = add(r, "input");
            mn.type = "number"; mn.min = "0"; mn.placeholder = "min"; mn.value = t.min || "";
            mn.addEventListener("input", () => { t.min = mn.value; });
            const x = add(r, "button", "×", "x");
            x.type = "button";
            x.setAttribute("aria-label", "Remove task");
            x.addEventListener("click", () => { d.tasks.splice(k, 1); drawTasks(); });
          });
        }
        drawTasks();
        const bot = add(box, "div");
        const mk = add(bot, "label", null, "scx-mk");
        const cb = add(mk, "input");
        cb.type = "checkbox"; cb.checked = !!d.mock;
        add(mk, "span", "Mock test day");
        cb.addEventListener("change", () => { d.mock = cb.checked; box.classList.toggle("mock", d.mock); });
        const at = button(bot, "Add task", "plus", "sm");
        at.style.marginTop = "8px";
        at.addEventListener("click", () => {
          d.tasks = d.tasks || [];
          if (d.tasks.length >= 8) return;
          d.tasks.push({ s: "listening", t: "", min: "" });
          drawTasks();
        });
      });
    }
    [weeks, dpw].forEach(i => i.addEventListener("change", drawDays));
    copyBtn.addEventListener("click", () => {
      fit();
      const per = num(dpw.value, 1, 7, 6);
      const w1 = data.plan.slice(0, per);
      if (!w1.some(d => d.title || (d.tasks || []).length)) return alert("Fill week 1 first.");
      if (!confirm("Copy week 1 into every other week? Days you already filled after week 1 will be replaced.")) return;
      for (let i = per; i < data.plan.length; i++) data.plan[i] = JSON.parse(JSON.stringify(w1[i % per]));
      drawDays();
    });
    drawDays();

    const fa = add(listBox, "div", null, "scx-act");
    const draft = button(fa, "Save as hidden", null);
    const pub = button(fa, c && c.active !== false ? "Save course" : "Publish course", "check", "pri");
    button(fa, "Cancel", null).addEventListener("click", draw);
    const m = add(listBox, "p", null, "scx-msg");

    async function save(active, btn) {
      const n = clean(name.value, 80);
      if (!n) return msg(m, "Please write the course name.");
      if (!start.value) return msg(m, "Please pick the start date.");
      fit();
      const plan = data.plan.map(d => ({
        title: clean(d.title, 100), mock: !!d.mock,
        tasks: (d.tasks || []).map(t => ({ s: SKILLS[t.s] ? t.s : "other", t: clean(t.t, 100), min: num(t.min, 0, 600, 0) }))
          .filter(t => t.t || t.s !== "other").slice(0, 8)
      }));
      const id = c ? c.id : (n.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 30) || "course") + "-" + Date.now().toString(36).slice(-5);
      const item = {
        name: n, type: data.type in TYPES ? data.type : "other",
        weeks: num(weeks.value, 1, 26, 4), daysPerWeek: num(dpw.value, 1, 7, 6),
        hours: Math.max(0, Math.min(12, Number(hours.value) || 0)),
        startDate: start.value, fee: num(fee.value, 0, 10000000, 0), seats: num(seats.value, 0, 999, 0),
        teacher: clean(teacher.value, 80), tagline: clean(tagline.value, 120), about: clean(about.value, 1500),
        plan, active, updatedAt: serverTimestamp(), updatedBy: me.uid
      };
      if (!c) { item.createdAt = serverTimestamp(); item.taken = 0; }
      btn.disabled = true;
      try {
        await setDoc(doc(db, "shortCourses", id), item, { merge: true });
        await load();
        draw();
        window.scrollTo(0, 0);
      } catch (e) { msg(m, "Could not save: " + e.message); }
      btn.disabled = false;
    }
    draft.addEventListener("click", () => save(false, draft));
    pub.addEventListener("click", () => save(true, pub));
    card.scrollIntoView({ behavior: "smooth", block: "start" });
  }

  h.scxNew.addEventListener("click", () => editor(null));
  draw();
}

// =====================================================
// TILES + CLICKS
// =====================================================
function tiles() {
  if (!me) return;
  if (isStudent()) {
    const l = document.querySelector("#studentDashboard .tools-list");
    if (!l || l.querySelector('[data-page="shortCourses"]')) return;
    const b = document.createElement("button");
    b.className = "tool-item";
    b.type = "button";
    b.dataset.page = "shortCourses";
    b.dataset.eaTile = "1";
    const i = add(b, "b", null, "ea-ic");
    i.dataset.eaIc = "shortCourses";
    i.innerHTML = icon("flame", 24);
    add(b, "span", "Crash courses");
    l.appendChild(b);
  }
}

onAuthStateChanged(auth, async user => {
  me = null;
  if (!user) return;
  try {
    const snap = await getDoc(doc(db, "users", user.uid));
    const p = snap.exists() ? snap.data() : null;
    if (!p || p.status !== "active") return;
    me = { ...p, uid: user.uid };
    gotMe();
    tiles();
  } catch (e) { console.error("Short courses:", e); }
});

(function watch() {
  const d = $("dashboardSection") || document.body;
  let busy = false;
  new MutationObserver(() => {
    if (!me || busy) return;
    busy = true;
    requestAnimationFrame(() => { busy = false; tiles(); });
  }).observe(d, { childList: true, subtree: true });
})();

const PAGES = {
  adminShortCourses: [isAdmin, openAdmin],
  shortCourses: [isStudent, openList]
};
window.addEventListener("click", event => {
  if (!me) return;
  const b = event.target.closest("[data-page]");
  if (!b) return;
  const p = PAGES[b.dataset.page];
  if (!p || !p[0]()) return;
  event.preventDefault();
  event.stopImmediatePropagation();
  p[1]().catch(e => console.error("Short courses page:", e));
}, true);
