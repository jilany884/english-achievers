// =====================================================
// ENGLISH ACHIEVERS – ONLINE CLASSES
// - Admin: weekly routine for every batch (3 days a week,
//   start time, length, total classes) + "Class Routine" page
// - Teacher: cancel / move one class, add an extra class,
//   attendance, notes & recording, ask the Admin for a new routine
// - Student: "Class 12 of 32", Join button 10 minutes before,
//   own attendance, notes and recordings
// - Every class has a Jitsi link made from the batch
//   (or the batch's own link, e.g. Telegram / Google Meet)
// =====================================================

import { FEATURES } from "./ea-features.js";
import {
  auth, db, doc, getDoc, getDocs, setDoc, updateDoc, deleteDoc, collection, query, where,
  serverTimestamp, onAuthStateChanged
} from "./firebase.js";
import { icon } from "./theme.js";

const $ = id => document.getElementById(id);
const DAY_NAMES = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
const DAY_ORDER = [6, 0, 1, 2, 3, 4, 5];           // Saturday first (Bangladesh week)
const COURSE = { academic: "IELTS Academic", general: "IELTS General Training", spoken: "Spoken English", mixed: "IELTS (AC + GT)" };
const JOIN_EARLY = 10;                              // minutes before the start

let me = null;          // logged-in user profile (+uid)

// ---------- helpers
function add(parent, tag, text, cls) {
  const el = document.createElement(tag);
  if (text != null) el.textContent = text;
  if (cls) el.className = cls;
  parent.appendChild(el);
  return el;
}
function ymd(d) {
  return d.getFullYear() + "-" + String(d.getMonth() + 1).padStart(2, "0") + "-" + String(d.getDate()).padStart(2, "0");
}
const todayStr = () => ymd(new Date());
function at(date, time) {                           // "2026-12-07", "19:00" → ms (local time)
  const [h, m] = String(time || "00:00").split(":").map(Number);
  const d = new Date(date + "T00:00");
  d.setHours(h || 0, m || 0, 0, 0);
  return d.getTime();
}
function t12(time) {
  const [h, m] = String(time || "0:0").split(":").map(Number);
  return ((h % 12) || 12) + ":" + String(m || 0).padStart(2, "0") + " " + (h < 12 ? "AM" : "PM");
}
function addMin(time, min) {
  const [h, m] = String(time || "0:0").split(":").map(Number);
  const t = (h * 60 + m + min) % 1440;
  return String(Math.floor(t / 60)).padStart(2, "0") + ":" + String(t % 60).padStart(2, "0");
}
function niceDate(date, withDay = true) {
  const d = new Date(date + "T00:00");
  const t = todayStr();
  const tm = ymd(new Date(Date.now() + 864e5));
  if (date === t) return "Today";
  if (date === tm) return "Tomorrow";
  return d.toLocaleDateString("en-GB", withDay ? { weekday: "short", day: "numeric", month: "short" } : { day: "numeric", month: "short" });
}
function ms(v) {
  if (!v) return 0;
  if (typeof v === "number") return v;
  if (typeof v.toMillis === "function") return v.toMillis();
  if (v.seconds) return v.seconds * 1000;
  const t = new Date(v).getTime();
  return isNaN(t) ? 0 : t;
}
function ids(p) {
  return (Array.isArray(p && p.assignedBatches) ? p.assignedBatches : []).map(x => typeof x === "string" ? x : x && x.id).filter(Boolean);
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
  setTimeout(() => t.remove(), 2800);
}
function openLink(url) {
  const w = window.open(url, "_blank");
  if (!w) location.href = url;
}
export function classLink(batch) {
  const r = batch && batch.routine;
  if (r && r.link) return r.link;
  return "https://meet.jit.si/EnglishAchievers-" + String(batch && batch.id || "class").replace(/[^A-Za-z0-9]/g, "");
}
function defaultTotal(course) { return course === "spoken" ? 28 : 32; }

// =====================================
// SCHEDULE – every class of a batch, numbered
// =====================================

// changes: classChanges docs of this batch
// → [{ date, time, n, cancelled, moved, extra, reason }]
export function buildSchedule(batch, changes) {
  const r = batch && batch.routine;
  if (!r || !Array.isArray(r.days) || !r.days.length || !r.startDate || !r.start) return null;
  const total = Number(r.total) || defaultTotal(batch.ieltsModule);
  const byDate = {};
  const extras = [];
  const hols = (changes || []).filter(c => c.type === "holiday");
  (changes || []).forEach(c => {
    if (c.type === "holiday") return;
    if (c.type === "extra") extras.push({ date: c.date, time: c.time || r.start, extra: true, reason: c.reason || "", id: c.id });
    else byDate[c.date] = c;
  });
  const list = [];
  const d = new Date(r.startDate + "T00:00");
  for (let i = 0; i < 500 && list.filter(x => !x.cancelled).length < total + 40; i++) {
    if (r.days.includes(d.getDay())) {
      const date = ymd(d);
      const c = byDate[date], h = hols.find(x => x.from <= date && date <= x.to);
      if (h) list.push({ date, time: r.start, cancelled: true, holiday: h.name || "Holiday" });
      else if (c && c.type === "cancel") list.push({ date, time: r.start, cancelled: true, reason: c.reason || "", id: c.id });
      else if (c && c.type === "move") list.push({ date, time: c.time || r.start, moved: true, reason: c.reason || "", id: c.id });
      else list.push({ date, time: r.start });
    }
    d.setDate(d.getDate() + 1);
  }
  extras.filter(x => x.date >= r.startDate).forEach(x => list.push(x));
  list.sort((a, b) => (a.date + a.time).localeCompare(b.date + b.time));
  const out = [];
  let n = 0;
  for (const c of list) {
    if (n >= total) break;
    if (!c.cancelled) c.n = ++n;
    out.push(c);
  }
  const minutes = Number(r.minutes) || 90;
  out.forEach(c => { c.minutes = minutes; c.startMs = at(c.date, c.time); c.endMs = c.startMs + minutes * 60000; });
  return { classes: out, total, minutes, done: out.filter(c => !c.cancelled && c.endMs <= Date.now()).length,
    last: out.filter(c => !c.cancelled).slice(-1)[0] || null };
}

// Holidays of the Admin (ea-days.js), read once a minute at most. Without the
// new rules, or offline, there are simply no holidays.
let hol = [], holAt = 0, holRun = null;
export function loadHolidays(fresh) {
  if (!fresh && Date.now() - holAt < 60000) return Promise.resolve(hol);
  if (!fresh && holRun) return holRun;
  return holRun = getDocs(collection(db, "holidays")).then(s => {
    const a = [];
    s.forEach(d => a.push({ id: d.id, ...d.data() }));
    hol = a;
  }).catch(() => {}).then(() => { holAt = Date.now(); holRun = null; return hol; });
}
// as "changes" for buildSchedule
export const holidaysOf = (batchId, list) => (list || []).filter(h => h.from && h.to && (h.batchIds || ["ALL"]).some(x => x === "ALL" || x === batchId))
  .map(h => ({ type: "holiday", name: h.name, from: h.from, to: h.to }));

// =====================================
// SYLLABUS – one topic per class, per course
// syllabus/{course} = { lessons: ["Topic of class 1", ...] }
// Each line may have extra details after " | "
// =====================================

const SYL_COURSES = { academic: "IELTS Academic", general: "IELTS General Training", mixed: "IELTS (AC + GT)", spoken: "Spoken English" };
const sylCache = {};
async function loadSyllabus(course) {
  const key = SYL_COURSES[course] ? course : "academic";
  if (sylCache[key]) return sylCache[key];
  let lessons = [];
  try {
    const s = await getDoc(doc(db, "syllabus", key));
    if (s.exists() && Array.isArray(s.data().lessons)) lessons = s.data().lessons;
  } catch (e) { /* ignore */ }
  sylCache[key] = lessons;
  return lessons;
}
function splitLesson(line) {
  const [topic, ...rest] = String(line || "").split("|");
  return { topic: topic.trim(), details: rest.join("|").trim() };
}
// schedule + topics
async function schedFor(b, changes) {
  const s = buildSchedule(b, (changes || await loadChanges(b.id)).concat(holidaysOf(b.id, await loadHolidays())));
  if (!s) return null;
  const lessons = await loadSyllabus(b.ieltsModule);
  s.classes.forEach(c => {
    if (!c.n) return;
    const l = splitLesson(lessons[c.n - 1]);
    c.topic = l.topic;
    c.details = l.details;
    if (!c.topic && lessons.length && c.n > lessons.length) c.topic = "Revision & practice";
  });
  return s;
}

function stateOf(c) {
  const now = Date.now();
  if (c.cancelled) return "cancelled";
  if (now < c.startMs - JOIN_EARLY * 60000) return "upcoming";
  if (now <= c.endMs) return "live";
  return "done";
}

async function loadChanges(batchId) {
  try {
    const s = await getDocs(query(collection(db, "classChanges"), where("batchId", "==", batchId)));
    const a = [];
    s.forEach(d => a.push({ id: d.id, ...d.data() }));
    return a;
  } catch (e) { return []; }
}
async function loadBatch(id) {
  try {
    const b = await getDoc(doc(db, "batches", id));
    return b.exists() ? { id, ...b.data() } : null;
  } catch (e) { return null; }
}

// For the teacher's "Today's work" (teacher-app.js)
export async function todaysClasses(batchIdList) {
  const out = [];
  const t = todayStr();
  await Promise.all((batchIdList || []).map(async id => {
    const b = await loadBatch(id);
    if (!b || !b.routine) return;
    const s = await schedFor(b);
    if (!s) return;
    s.classes.filter(c => c.date === t).forEach(c => out.push({ batch: b, c, total: s.total }));
  }));
  out.sort((a, b) => a.c.startMs - b.c.startMs);
  return out;
}

// For the Admin home (ea-welcome.js): every class of today and the next days,
// with its number, total and topic. "changes" = all classChanges, read once.
export async function comingClasses(batches, changes, days = 8) {
  const from = at(todayStr(), "00:00"), to = from + days * 864e5;
  const out = [];
  await Promise.all((batches || []).filter(b => b.routine).map(async b => {
    const s = await schedFor(b, (changes || []).filter(c => c.batchId === b.id)).catch(() => null);
    if (!s) return;
    s.classes.filter(c => !c.cancelled && c.endMs > from && c.startMs < to).forEach(c => out.push({
      batchId: b.id, name: b.name || "Batch", date: c.date, startMs: c.startMs, endMs: c.endMs, n: c.n, total: s.total, topic: c.topic || ""
    }));
  }));
  return out.sort((a, b) => a.startMs - b.startMs || a.name.localeCompare(b.name));
}

// For the "Need help" list (ea-care.js)
export async function batchSchedule(batch) { return buildSchedule(batch, (await loadChanges(batch.id)).concat(holidaysOf(batch.id, await loadHolidays()))); }
// For the Teacher home: the same list, only for the teacher's own batches
export async function comingFor(ids, days) {
  const bs = (await Promise.all((ids || []).map(loadBatch))).filter(Boolean);
  const ch = (await Promise.all(bs.map(b => loadChanges(b.id)))).flat();
  return comingClasses(bs, ch, days);
}
// For the Student home (profile.js): the next class of the student's own batch
export async function myNextClass() {
  for (let i = 0; i < 20 && !me; i++) await new Promise(r => setTimeout(r, 150));
  if (!me || me.role !== "student") return null;
  if (!sData) sData = await loadStudent();
  if (!sData) return null;
  const { batch, sched } = sData, now = Date.now();
  const next = sched.classes.find(c => !c.cancelled && c.endMs >= now);
  const off = sched.classes.find(c => c.cancelled && c.date === todayStr());
  return { batch, next, total: sched.total, off, live: !!next && stateOf(next) === "live", join: () => joinClass(batch, next) };
}

// =====================================
// STYLE
// =====================================

function style() {
  if ($("clCss")) return;
  const s = document.createElement("style");
  s.id = "clCss";
  s.textContent = `
  .cl{color:#10173A}
  .cl *{box-sizing:border-box}
  .cl button{font-family:inherit;cursor:pointer;-webkit-tap-highlight-color:transparent}
  .cl h2.cl-title{margin:0 0 4px;font-size:22px}
  .cl .cl-sub{margin:0 0 14px;font-size:13px;color:#5A6482}
  .cl-card{background:#fff;border:1px solid #E5E8F2;border-radius:18px;padding:16px;margin:0 0 14px}
  .cl-card h3{margin:0 0 8px;font-size:16px}
  .cl-row{display:flex;align-items:center;gap:12px;padding:11px 0;border-top:1px solid #EEF0F6;width:100%;background:none;border-left:0;border-right:0;border-bottom:0;text-align:left;color:#10173A}
  .cl-row:first-of-type{border-top:0}
  .cl-rt{flex:1;min-width:0}
  .cl-rt b{display:block;font-size:14px}
  .cl-rt small{display:block;font-size:12px;color:#5A6482}
  .cl-pill{font-size:12px;font-weight:800;padding:4px 9px;border-radius:999px;white-space:nowrap;flex:none}
  .cl-btn{border:0;border-radius:12px;padding:12px 14px;font-weight:700;font-size:14px;background:#283593;color:#fff}
  .cl-red{background:#C8102E}
  .cl-grey{border:0;border-radius:10px;padding:9px 12px;font-weight:700;font-size:13px;background:#ECEEFB;color:#283593}
  .cl input,.cl select,.cl textarea{width:100%;padding:11px;margin:5px 0 12px;font-size:15px;border:1px solid #D9DDEA;border-radius:10px;font-family:inherit;background:#fff}
  .cl label{font-size:12px;font-weight:700;color:#5A6482}
  .cl-days{display:grid;grid-template-columns:repeat(7,1fr);gap:6px;margin:6px 0 12px}
  .cl-days button{border:1px solid #D9DDEA;background:#fff;border-radius:10px;padding:10px 0;font-size:13px;font-weight:700;color:#10173A}
  .cl-days button.on{background:#283593;border-color:#283593;color:#fff}
  .cl-two{display:grid;grid-template-columns:1fr 1fr;gap:10px}
  .cl-bar{height:8px;border-radius:5px;background:#ECEEFB;overflow:hidden;margin:6px 0}
  .cl-bar i{display:block;height:100%;background:#283593;border-radius:5px}
  .cl-msg{font-size:13px;margin:6px 0 0}
  .cl-tt > div{display:flex;gap:8px;align-items:flex-start;padding:8px 0;border-top:1px solid #EEF0F6}
  .cl-tt > div:first-child{border-top:0}
  .cl-tt h4{margin:6px 0 0;font-size:12px;color:#5A6482;width:34px;flex:none}
  .cl-tt .cl-chips{display:flex;flex-wrap:wrap;gap:6px;flex:1;min-width:0}
  .cl-tt span{display:block;background:#ECEEFB;color:#141C5E;border-radius:8px;padding:6px 8px;font-size:12px;line-height:1.35}
  .cl-tt em{font-style:normal;color:#8A92AD;font-size:12px;padding-top:6px}
  .cl-tt span.clash{background:#FDE8EB;color:#C8102E}
  .cl-home{margin:0 0 16px;border-radius:18px;padding:16px;background:#fff;border:1px solid #E5E8F2;color:#10173A}
  .cl-home.live{background:#1A2270;color:#fff;border-color:#1A2270}
  .cl-home .cl-eye{font-size:11px;letter-spacing:1.5px;font-weight:800;color:#C8102E}
  .cl-home.live .cl-eye{color:#FF9AA5}
  .cl-home h3{margin:4px 0 2px;font-size:18px}
  .cl-home p{margin:0;font-size:13px;color:#5A6482}
  .cl-home.live p{color:#C9CEF0}
  .cl-home .cl-btn{width:100%;margin-top:12px;font-size:16px;padding:14px}
  .cl-home.live .cl-btn{background:#C8102E}
  .cl-home .cl-bar{background:#E5E8F2}
  .cl-home.live .cl-bar{background:rgba(255,255,255,.18)}
  .cl-home.live .cl-bar i{background:#fff}
  .cl-link{border:0;background:none;padding:6px 0 0;font-size:13px;font-weight:700;text-decoration:underline;color:inherit}
  `;
  document.head.appendChild(s);
}

// =====================================================
// STUDENT
// =====================================================

let sData = null;   // { batch, sched, attended:Set(date) }

async function loadStudent() {
  if (!me.batchId) return null;
  const b = await loadBatch(me.batchId);
  if (!b || !b.routine) return null;
  const sched = await schedFor(b);
  if (!sched) return null;
  const attended = new Set(), leave = new Set();
  try {
    const l = !FEATURES.leave ? [] : await getDocs(query(collection(db, "leaveRequests"), where("uid", "==", me.uid)));
    l.forEach(d => { const x = d.data(); if (x.state === "approved") sched.classes.forEach(c => { if (x.from <= c.date && c.date <= x.to) leave.add(c.date); }); });
  } catch (e) { /* ignore */ }
  try {
    const s = await getDocs(query(collection(db, "classAttendance"), where("uid", "==", me.uid)));
    s.forEach(d => { const a = d.data(); if (a.batchId === b.id && a.present !== false) attended.add(a.date); });
  } catch (e) { /* ignore */ }
  return { batch: b, sched, attended, leave };
}

async function joinClass(batch, c) {
  const url = classLink(batch);
  openLink(url);                     // open first, so the phone does not block it
  try {
    await setDoc(doc(db, "classAttendance", batch.id + "_" + c.date + "_" + me.uid), {
      batchId: batch.id, date: c.date, n: c.n || 0, uid: me.uid, name: me.name || "", role: me.role,
      present: true, by: "join", joinedAt: serverTimestamp()
    }, { merge: true });
    if (sData && me.role === "student") { sData.attended.add(c.date); drawStudentHome(); }
  } catch (e) { console.warn("Attendance not saved:", e.message); }
}

function drawStudentHome() {
  const dash = $("studentDashboard");
  if (!dash || !me || me.role !== "student") return;
  let box = $("clHome");
  if (!sData) { if (box) box.remove(); return; }
  style();
  const hero = dash.querySelector(".hero-card");
  if (!hero) return;
  if (!box) { box = document.createElement("div"); box.id = "clHome"; }
  if (hero.nextElementSibling !== box) hero.after(box);

  const { batch, sched, attended } = sData;
  const now = Date.now();
  const next = sched.classes.find(c => !c.cancelled && c.endMs >= now);
  const cancelledToday = sched.classes.find(c => c.cancelled && c.date === todayStr());
  const live = next && stateOf(next) === "live";
  const sig = [next && next.date + next.time + (next.topic || ""), live, cancelledToday && 1, attended.size, sched.done].join("|");
  if (box.dataset.sig === sig) return;
  box.dataset.sig = sig;
  box.className = "cl-home" + (live ? " live" : "");
  box.innerHTML = "";

  if (!next) {
    add(box, "div", "ONLINE CLASS", "cl-eye");
    add(box, "h3", "🎉 Course completed");
    add(box, "p", "All " + sched.total + " classes of " + (batch.name || "your batch") + " are done. You attended " + attended.size + ".");
  } else {
    add(box, "div", live ? "● CLASS IS ON NOW" : "NEXT ONLINE CLASS", "cl-eye");
    add(box, "h3", "Class " + next.n + " of " + sched.total + " · " + niceDate(next.date));
    if (next.topic) { const tp = add(box, "p", "📘 " + next.topic); tp.style.cssText = "font-weight:700;margin:2px 0 4px;font-size:14px;color:inherit"; }
    add(box, "p", t12(next.time) + " – " + t12(addMin(next.time, next.minutes)) + (next.moved ? " (time changed)" : "") + (next.extra ? " · extra class" : ""));
    if (cancelledToday) {
      const c = add(box, "p", cancelledToday.holiday ? "No class today: " + cancelledToday.holiday + "." : "❌ Today's class is cancelled" + (cancelledToday.reason ? ": " + cancelledToday.reason : "") + ".");
      c.style.cssText = "margin-top:6px;color:#C8102E;font-weight:700";
    }
    if (live) {
      const j = add(box, "button", "Join class", "cl-btn");
      j.type = "button";
      j.addEventListener("click", () => joinClass(batch, next));
    } else {
      const mins = Math.round((next.startMs - now) / 60000);
      if (mins < 24 * 60) add(box, "p", "The Join button appears " + JOIN_EARLY + " minutes before the class.").style.marginTop = "6px";
    }
  }
  const bar = add(box, "div", null, "cl-bar");
  add(bar, "i").style.width = Math.round(sched.done / sched.total * 100) + "%";
  const pastClasses = sched.classes.filter(c => !c.cancelled && c.endMs < now).length;
  add(box, "p", sched.done + " of " + sched.total + " classes done · you attended " + attended.size + (pastClasses ? " of " + pastClasses : ""));
  const more = add(box, "button", "My classes, notes & recordings →", "cl-link");
  more.type = "button";
  more.addEventListener("click", openStudentClasses);
}

async function openStudentClasses() {
  style();
  showContent();
  const content = $("pageContent");
  content.innerHTML = "";
  const wrap = add(content, "div", null, "cl");
  add(wrap, "h2", "My Classes", "cl-title");
  const sub = add(wrap, "p", "Loading…", "cl-sub");
  try { sData = await loadStudent(); } catch (e) { /* ignore */ }
  if (!sData) { sub.textContent = "Your class routine is not ready yet."; return; }
  const { batch, sched, attended, leave } = sData;
  sub.textContent = (batch.name || "") + " · " + (COURSE[batch.ieltsModule] || "") + " · " + routineText(batch.routine);
  let notes = {};
  try {
    const s = await getDocs(query(collection(db, "classNotes"), where("batchId", "==", batch.id)));
    s.forEach(d => { notes[d.data().date] = d.data(); });
  } catch (e) { /* ignore */ }
  const card = add(wrap, "div", null, "cl-card");
  sched.classes.slice().reverse().forEach(c => {
    if (c.startMs > Date.now() + 14 * 864e5) return;     // only the next 2 weeks
    const r = add(card, "div", null, "cl-row");
    r.style.flexWrap = "wrap";
    const tx = add(r, "div", null, "cl-rt");
    add(tx, "b", c.holiday ? c.holiday + " · " + niceDate(c.date) : c.cancelled ? "Cancelled · " + niceDate(c.date) : "Class " + c.n + " · " + niceDate(c.date));
    add(tx, "small", t12(c.time) + (c.reason ? " · " + c.reason : "") + (c.extra ? " · extra class" : ""));
    if (c.topic) { const tp = add(tx, "small", "📘 " + c.topic); tp.style.cssText = "color:#283593;font-weight:600;white-space:normal"; }
    const st = stateOf(c);
    const [txt, bg, ink] = c.holiday ? ["Holiday", "#FFF3DD", "#8A5A00"] : c.cancelled ? ["Cancelled", "#FDE8EB", "#C8102E"] : st === "live" ? ["On now", "#C8102E", "#fff"]
      : leave.has(c.date) && !attended.has(c.date) ? ["On leave", "#ECEEFB", "#283593"] : st === "upcoming" ? ["Upcoming", "#ECEEFB", "#283593"] : attended.has(c.date) ? ["✓ Present", "#E5F4EC", "#17724B"] : ["Absent", "#F1F3F8", "#5A6482"];
    const p = add(r, "span", txt, "cl-pill");
    p.style.background = bg; p.style.color = ink;
    if (st === "live") {
      const j = add(r, "button", "Join", "cl-btn cl-red");
      j.type = "button"; j.style.padding = "8px 14px";
      j.addEventListener("click", () => joinClass(batch, c));
    }
    const n = notes[c.date];
    if (n && (n.notes || n.recording || n.file)) {
      const nb = add(r, "div");
      nb.style.cssText = "flex-basis:100%;background:#F7F8FC;border-radius:10px;padding:10px;font-size:13px;line-height:1.5;white-space:pre-wrap";
      if (n.notes) add(nb, "div", n.notes);
      [[n.recording, "▶ Watch recording"], [n.file, "📄 Open class file"]].forEach(([u, t]) => {
        if (!u) return;
        const a = add(nb, "a", t);
        a.href = u; a.target = "_blank"; a.rel = "noopener";
        a.style.cssText = "display:inline-block;margin:6px 12px 0 0;font-weight:700;color:#283593";
      });
    }
  });
}

function routineText(r) {
  if (!r) return "No routine";
  const days = DAY_ORDER.filter(d => (r.days || []).includes(d)).map(d => DAY_NAMES[d]).join(", ");
  return days + " · " + t12(r.start) + " – " + t12(addMin(r.start, Number(r.minutes) || 90));
}

// =====================================================
// TEACHER (and Admin) – one class: cancel / move / attendance / notes
// =====================================================

function canManage(batchId) {
  return me && (me.role === "admin" || (me.role === "teacher" && ids(me).includes(batchId)));
}

export async function openClass(batchId, date, back) {
  style();
  showContent();
  const content = $("pageContent");
  content.innerHTML = "";
  const wrap = add(content, "div", null, "cl");
  const b = await loadBatch(batchId);
  const changes = await loadChanges(batchId);
  const sched = b ? await schedFor(b, changes) : null;
  const c = sched && sched.classes.find(x => x.date === date && !x.extra) || sched && sched.classes.find(x => x.date === date);
  if (back) {
    const bk = add(wrap, "button", "← Back", "cl-grey");
    bk.type = "button"; bk.style.marginBottom = "12px";
    bk.addEventListener("click", back);
  }
  if (!b || !c) { add(wrap, "p", "This class was not found.", "cl-sub"); return; }
  const st = stateOf(c);
  add(wrap, "h2", (c.holiday || (c.cancelled ? "Cancelled class" : "Class " + c.n + " of " + sched.total)), "cl-title");
  add(wrap, "p", (b.name || "") + " · " + niceDate(c.date) + " · " + t12(c.time) + " – " + t12(addMin(c.time, c.minutes)) +
    (c.moved ? " (moved)" : "") + (c.extra ? " · extra class" : ""), "cl-sub");
  if (c.topic) {
    const tp = add(wrap, "div", null, "cl-card");
    tp.style.cssText = "background:#ECEEFB;border-color:#D4D9F5";
    add(tp, "b", "📘 Today's topic: " + c.topic).style.cssText = "display:block;font-size:15px";
    if (c.details) add(tp, "p", c.details, "cl-sub").style.cssText = "margin:6px 0 0;white-space:pre-wrap";
  }

  if (!c.cancelled && st !== "done") {
    const go = add(wrap, "button", st === "live" ? "▶ Start / join class" : "Class link (opens " + JOIN_EARLY + " min before)", "cl-btn" + (st === "live" ? " cl-red" : ""));
    go.type = "button";
    go.style.cssText += ";width:100%;margin-bottom:6px";
    go.addEventListener("click", () => joinClass(b, c));
    const l = add(wrap, "p", classLink(b), "cl-sub");
    l.style.cssText = "word-break:break-all;font-size:12.5px";
  }

  if (c.holiday) {
    add(add(wrap, "div", null, "cl-card"), "p", "There is no class on this day. The Admin set this holiday. The course ends one class later.", "cl-sub").style.margin = "0";
    return;
  }

  if (canManage(batchId)) {
    // ---------- change this one class
    const ch = add(wrap, "div", null, "cl-card");
    add(ch, "h3", "Change this class only");
    const reason = document.createElement("input");
    reason.placeholder = "Reason (students will see it), e.g. Teacher is sick";
    ch.appendChild(reason);
    const row = add(ch, "div", null, "cl-two");
    const msg = add(ch, "p", "", "cl-msg");
    const id = batchId + "_" + c.date + (c.extra ? "_x" + c.time.replace(":", "") : "");
    const save = async (data, text) => {
      try {
        await setDoc(doc(db, "classChanges", c.id || id), { batchId, date: c.date, reason: reason.value.trim(), by: me.uid,
          byName: me.name || "", createdAt: serverTimestamp(), ...data });
        toast(text);
        openClass(batchId, date, back);
      } catch (e) { msg.style.color = "#C8102E"; msg.textContent = "Could not save: " + (e.code === "permission-denied" ? "the database rules need updating." : e.message); }
    };
    if (c.cancelled) {
      const undo = add(row, "button", "↺ Bring this class back", "cl-btn");
      undo.type = "button";
      undo.style.gridColumn = "1 / -1";
      undo.addEventListener("click", async () => {
        try { await deleteDoc(doc(db, "classChanges", c.id || id)); toast("Class is back in the routine"); openClass(batchId, date, back); }
        catch (e) { msg.style.color = "#C8102E"; msg.textContent = "Could not save: " + e.message; }
      });
    } else if (st !== "done") {
      const cancel = add(row, "button", c.extra ? "Delete extra class" : "Cancel class", "cl-btn cl-red");
      cancel.type = "button";
      cancel.addEventListener("click", async () => {
        if (!(await eaConfirm(c.extra ? "Delete this extra class?" : "Cancel this class? It will not be counted, and the course ends one class later."))) return;
        if (c.extra) {
          try { await deleteDoc(doc(db, "classChanges", c.id)); toast("Extra class deleted"); if (back) back(); }
          catch (e) { msg.style.color = "#C8102E"; msg.textContent = "Could not delete: " + e.message; }
        } else save({ type: "cancel" }, "Class cancelled");
      });
      const time = document.createElement("input");
      time.type = "time";
      time.value = c.time;
      time.style.margin = "0";
      const mv = add(row, "button", "Move to another time", "cl-grey");
      mv.type = "button";
      const mvRow = add(ch, "div");
      mvRow.style.cssText = "display:none;gap:8px;align-items:center;margin-top:10px";
      mvRow.appendChild(time);
      const ok = add(mvRow, "button", "Save time", "cl-btn");
      ok.type = "button";
      mv.addEventListener("click", () => { mvRow.style.display = "flex"; });
      ok.addEventListener("click", () => {
        if (!time.value) return;
        if (c.extra) save({ type: "extra", time: time.value }, "Time changed");
        else save({ type: "move", time: time.value }, "Class moved to " + t12(time.value));
      });
    }

    // ---------- attendance
    const at = add(wrap, "div", null, "cl-card");
    add(at, "h3", "Attendance");
    const list = add(at, "div");
    add(list, "p", "Loading…", "cl-sub");
    loadAttendance(b, c, list);

    // ---------- notes & recording
    const nt = add(wrap, "div", null, "cl-card");
    add(nt, "h3", "Notes & recording");
    let old = {};
    try { const s = await getDoc(doc(db, "classNotes", batchId + "_" + c.date)); if (s.exists()) old = s.data(); } catch (e) { /* ignore */ }
    const lab = t => add(nt, "label", t);
    lab("What was taught (students can read this)");
    const notes = document.createElement("textarea");
    notes.rows = 3; notes.value = old.notes || ""; notes.placeholder = "e.g. Listening Part 1 – form completion. Homework: Test 2.";
    nt.appendChild(notes);
    lab("Recording link (YouTube / Google Drive)");
    const rec = document.createElement("input");
    rec.type = "url"; rec.value = old.recording || ""; rec.placeholder = "https://…";
    nt.appendChild(rec);
    lab("File link (slides / PDF)");
    const file = document.createElement("input");
    file.type = "url"; file.value = old.file || ""; file.placeholder = "https://…";
    nt.appendChild(file);
    const sv = add(nt, "button", "Save notes", "cl-btn");
    sv.type = "button";
    const nm = add(nt, "p", "", "cl-msg");
    sv.addEventListener("click", async () => {
      const bad = [rec.value, file.value].some(u => u && !/^https?:\/\//i.test(u.trim()));
      if (bad) { nm.style.color = "#C8102E"; nm.textContent = "Links must start with https://"; return; }
      sv.disabled = true;
      try {
        await setDoc(doc(db, "classNotes", batchId + "_" + c.date), { batchId, date: c.date, n: c.n || 0, notes: notes.value.trim().slice(0, 3000),
          recording: rec.value.trim(), file: file.value.trim(), by: me.uid, byName: me.name || "", updatedAt: serverTimestamp() });
        nm.style.color = "#17724B"; nm.textContent = "✓ Saved. Students can see it in My Classes.";
      } catch (e) { nm.style.color = "#C8102E"; nm.textContent = "Could not save: " + e.message; }
      sv.disabled = false;
    });
  }
}

async function loadAttendance(b, c, box) {
  let students = [], marks = {};
  const leave = new Set();
  try {
    const [s, a] = await Promise.all([
      getDocs(query(collection(db, "users"), where("role", "==", "student"), where("batchId", "==", b.id))),
      getDocs(query(collection(db, "classAttendance"), where("batchId", "==", b.id), where("date", "==", c.date)))
    ]);
    s.forEach(d => { if (d.data().status === "active") students.push({ uid: d.id, ...d.data() }); });
    a.forEach(d => { marks[d.data().uid] = { id: d.id, ...d.data() }; });
    // approved leave (ea-days.js)
    if (FEATURES.leave) await getDocs(query(collection(db, "leaveRequests"), where("batchId", "==", b.id), where("state", "==", "approved")))
      .then(l => l.forEach(d => { const x = d.data(); if (x.from <= c.date && c.date <= x.to) leave.add(x.uid); })).catch(() => {});
  } catch (e) { box.innerHTML = ""; add(box, "p", "Could not load: " + e.message, "cl-sub"); return; }
  students.sort((x, y) => (x.name || "").localeCompare(y.name || ""));
  function draw() {
    box.innerHTML = "";
    const present = students.filter(s => marks[s.uid] && marks[s.uid].present !== false).length;
    const late = students.filter(s => marks[s.uid] && marks[s.uid].present !== false && marks[s.uid].late === true).length;
    add(box, "p", present + " of " + students.length + " present" + (late ? " · " + late + " late" : "") + " · tap to change", "cl-sub").style.margin = "0 0 4px";
    if (!students.length) add(box, "p", "No students in this batch.", "cl-sub");
    students.forEach(s => {
      const m = marks[s.uid];
      const on = !!m && m.present !== false;
      const isLate = on && m.late === true;
      const r = add(box, "button", null, "cl-row");
      r.type = "button";
      const tx = add(r, "div", null, "cl-rt");
      add(tx, "b", s.name || "Student");
      add(tx, "small", m && m.by === "join" ? "Joined " + new Date(ms(m.joinedAt) || Date.now()).toLocaleTimeString("en-GB", { hour: "numeric", minute: "2-digit" }) : m ? "Marked by teacher" : leave.has(s.uid) ? "Leave is approved" : "Not joined");
      const away = !on && leave.has(s.uid);
      const p = add(r, "span", isLate ? "Late" : on ? "Present" : away ? "On leave" : "Absent", "cl-pill");
      p.style.background = isLate ? "#FFF4DB" : on ? "#E5F4EC" : away ? "#ECEEFB" : "#F1F3F8";
      p.style.color = isLate ? "#8A5A00" : on ? "#17724B" : away ? "#283593" : "#5A6482";
      r.title = "Tap: Absent → Present → Late → Absent";
      r.addEventListener("click", async () => {
        const ref = doc(db, "classAttendance", b.id + "_" + c.date + "_" + s.uid);
        // Absent -> Present -> Late -> Absent
        const nextPresent = !on || !isLate;
        const nextLate = on && !isLate;
        try {
          await setDoc(ref, { batchId: b.id, date: c.date, n: c.n || 0, uid: s.uid, name: s.name || "", role: "student",
            present: nextPresent, late: nextLate, by: (m && m.by === "join" && nextPresent) ? "join" : "teacher", markedBy: me.uid, markedAt: serverTimestamp() }, { merge: true });
          marks[s.uid] = { ...(m || {}), present: nextPresent, late: nextLate, by: m && m.by === "join" && nextPresent ? "join" : "teacher" };
          draw();
        } catch (e) { toast("Could not save: " + e.message, true); }
      });
    });
  }
  draw();
}

// ---------- Teacher: the routine of one batch (shown inside My Batches)
export async function drawBatchRoutine(box, batchId, back) {
  style();
  box.classList.add("cl");
  box.innerHTML = "";
  add(box, "h3", "🗓️ Class routine");
  const b = await loadBatch(batchId);
  if (!b || !b.routine) {
    add(box, "p", "The Admin has not set the routine for this batch yet.", "cl-sub");
    requestButton(box, b || { id: batchId });
    return;
  }
  const sched = await schedFor(b);
  add(box, "p", routineText(b.routine) + " · " + sched.total + " classes", "cl-sub").style.margin = "0";
  const bar = add(box, "div", null, "cl-bar");
  add(bar, "i").style.width = Math.round(sched.done / sched.total * 100) + "%";
  add(box, "p", sched.done + " of " + sched.total + " done · last class " + (sched.last ? niceDate(sched.last.date) : "–"), "cl-sub");
  const now = Date.now();
  const upcoming = sched.classes.filter(c => c.endMs >= now).slice(0, 4);
  const recent = sched.classes.filter(c => c.endMs < now).slice(-2).reverse();
  [...upcoming, ...recent].forEach(c => {
    const r = add(box, "button", null, "cl-row");
    r.type = "button";
    const tx = add(r, "div", null, "cl-rt");
    add(tx, "b", (c.holiday || (c.cancelled ? "Cancelled" : "Class " + c.n)) + " · " + niceDate(c.date));
    add(tx, "small", t12(c.time) + (c.moved ? " (moved)" : "") + (c.extra ? " · extra" : "") + (c.reason ? " · " + c.reason : ""));
    if (c.topic) { const tp = add(tx, "small", "📘 " + c.topic); tp.style.cssText = "color:#283593;font-weight:600"; }
    const st = stateOf(c);
    const [txt, bg, ink] = c.holiday ? ["Holiday", "#FFF3DD", "#8A5A00"] : c.cancelled ? ["Cancelled", "#FDE8EB", "#C8102E"] : st === "live" ? ["On now", "#C8102E", "#fff"]
      : st === "done" ? ["Done", "#E5F4EC", "#17724B"] : ["Upcoming", "#ECEEFB", "#283593"];
    const p = add(r, "span", txt, "cl-pill");
    p.style.background = bg; p.style.color = ink;
    r.addEventListener("click", () => openClass(batchId, c.date, back));
  });
  // extra class
  const ex = add(box, "button", "+ Add an extra class", "cl-grey");
  ex.type = "button";
  ex.style.cssText = "width:100%;margin-top:10px";
  const exBox = add(box, "div");
  exBox.style.cssText = "display:none;margin-top:10px";
  ex.addEventListener("click", () => { exBox.style.display = exBox.style.display === "none" ? "block" : "none"; });
  const d = document.createElement("input"); d.type = "date"; d.min = todayStr();
  const t = document.createElement("input"); t.type = "time"; t.value = b.routine.start;
  const why = document.createElement("input"); why.placeholder = "Reason, e.g. Exam practice";
  add(exBox, "label", "Date"); exBox.appendChild(d);
  add(exBox, "label", "Time"); exBox.appendChild(t);
  exBox.appendChild(why);
  const ok = add(exBox, "button", "Add extra class", "cl-btn");
  ok.type = "button";
  const m = add(exBox, "p", "", "cl-msg");
  ok.addEventListener("click", async () => {
    if (!d.value || !t.value) { m.style.color = "#C8102E"; m.textContent = "Choose the date and time."; return; }
    try {
      await setDoc(doc(db, "classChanges", batchId + "_" + d.value + "_x" + t.value.replace(":", "")), { batchId, date: d.value, time: t.value,
        type: "extra", reason: why.value.trim(), by: me.uid, byName: me.name || "", createdAt: serverTimestamp() });
      toast("Extra class added");
      drawBatchRoutine(box, batchId, back);
    } catch (e) { m.style.color = "#C8102E"; m.textContent = "Could not save: " + (e.code === "permission-denied" ? "the database rules need updating." : e.message); }
  });
  requestButton(box, b);
}

function requestButton(box, b) {
  if (!me || me.role !== "teacher") return;
  const rq = add(box, "button", "Ask the Admin to change the routine", "cl-link");
  rq.type = "button";
  rq.style.color = "#283593";
  const f = add(box, "div");
  f.style.display = "none";
  rq.addEventListener("click", () => { f.style.display = f.style.display === "none" ? "block" : "none"; });
  const ta = document.createElement("textarea");
  ta.rows = 2; ta.placeholder = "e.g. Please change to Sun, Tue, Thu at 8:00 PM from next week";
  f.appendChild(ta);
  const send = add(f, "button", "Send request", "cl-btn");
  send.type = "button";
  const m = add(f, "p", "", "cl-msg");
  send.addEventListener("click", async () => {
    if (ta.value.trim().length < 5) { m.style.color = "#C8102E"; m.textContent = "Please write what to change."; return; }
    try {
      await setDoc(doc(collection(db, "routineRequests")), { batchId: b.id, batchName: b.name || "", text: ta.value.trim().slice(0, 500),
        teacherId: me.uid, teacherName: me.name || "", status: "pending", createdAt: serverTimestamp() });
      ta.value = "";
      m.style.color = "#17724B"; m.textContent = "✓ Sent. The Admin will see it on the Class Routine page.";
    } catch (e) { m.style.color = "#C8102E"; m.textContent = "Could not send: " + e.message; }
  });
}

// =====================================================
// ADMIN – Class Routine page
// =====================================================

async function openAdminRoutine() {
  style();
  showContent();
  const content = $("pageContent");
  content.innerHTML = "";
  const wrap = add(content, "div", null, "cl");
  add(wrap, "h2", "Class Routine", "cl-title");
  const sub = add(wrap, "p", "Loading…", "cl-sub");
  let batches = [], teachers = [], reqs = [];
  try {
    const [b, t, r] = await Promise.all([
      getDocs(collection(db, "batches")),
      getDocs(query(collection(db, "users"), where("role", "==", "teacher"))),
      getDocs(query(collection(db, "routineRequests"), where("status", "==", "pending"))).catch(() => null)
    ]);
    b.forEach(d => { const x = { id: d.id, ...d.data() }; if (x.status !== "inactive" && x.status !== "archived") batches.push(x); });
    t.forEach(d => teachers.push({ uid: d.id, ...d.data() }));
    if (r) r.forEach(d => reqs.push({ id: d.id, ...d.data() }));
  } catch (e) { sub.textContent = "Unable to load: " + e.message; return; }
  batches.sort((a, b) => (a.name || "").localeCompare(b.name || ""));
  const teacherOf = id => teachers.filter(t => t.status === "active" && ids(t).includes(id));
  sub.textContent = "Set each batch's 3 class days, time and number of classes. The app counts the classes and the last date.";

  const changesBy = {};
  await Promise.all(batches.filter(b => b.routine).map(async b => { changesBy[b.id] = (await loadChanges(b.id)).concat(holidaysOf(b.id, await loadHolidays())); }));
  const scheds = {};
  batches.forEach(b => { scheds[b.id] = b.routine ? buildSchedule(b, changesBy[b.id]) : null; });

  // requests from teachers
  if (reqs.length) {
    const rc = add(wrap, "div", null, "cl-card");
    rc.style.borderColor = "#E8B64C";
    add(rc, "h3", "📨 Requests from teachers (" + reqs.length + ")");
    reqs.forEach(q => {
      const r = add(rc, "div", null, "cl-row");
      const tx = add(r, "div", null, "cl-rt");
      add(tx, "b", (q.batchName || "Batch") + " · " + (q.teacherName || "Teacher"));
      const s = add(tx, "small", q.text);
      s.style.whiteSpace = "normal";
      const done = add(r, "button", "Done", "cl-grey");
      done.type = "button";
      done.addEventListener("click", async () => {
        try { await updateDoc(doc(db, "routineRequests", q.id), { status: "done", doneBy: me.uid, doneAt: serverTimestamp() }); r.remove(); }
        catch (e) { toast("Could not save: " + e.message, true); }
      });
    });
  }

  // today
  const today = todayStr();
  const tc = add(wrap, "div", null, "cl-card");
  add(tc, "h3", "📅 Today's classes");
  const todays = [];
  batches.forEach(b => { const s = scheds[b.id]; if (s) s.classes.filter(c => c.date === today).forEach(c => todays.push({ b, c, s })); });
  todays.sort((x, y) => x.c.startMs - y.c.startMs);
  if (!todays.length) add(tc, "p", "No class today.", "cl-sub");
  todays.forEach(({ b, c, s }) => {
    const r = add(tc, "button", null, "cl-row");
    r.type = "button";
    const tx = add(r, "div", null, "cl-rt");
    add(tx, "b", t12(c.time) + " · " + (b.name || "Batch"));
    add(tx, "small", (c.holiday || (c.cancelled ? "Cancelled" : "Class " + c.n + " of " + s.total)) + " · " + (teacherOf(b.id).map(t => t.name).join(", ") || "No teacher") +
      (c.reason ? " · " + c.reason : ""));
    const st = stateOf(c);
    const [txt, bg, ink] = c.holiday ? ["Holiday", "#FFF3DD", "#8A5A00"] : c.cancelled ? ["Cancelled", "#FDE8EB", "#C8102E"] : st === "live" ? ["On now", "#C8102E", "#fff"]
      : st === "done" ? ["Done", "#E5F4EC", "#17724B"] : ["Later", "#ECEEFB", "#283593"];
    const p = add(r, "span", txt, "cl-pill");
    p.style.background = bg; p.style.color = ink;
    r.addEventListener("click", () => openClass(b.id, c.date, openAdminRoutine));
  });

  // syllabus
  const sy = add(wrap, "div", null, "cl-card");
  add(sy, "h3", "📚 Syllabus (topic of every class)");
  add(sy, "p", "Write it once per course. Every batch of that course shows the topic for each class number.", "cl-sub").style.margin = "0 0 6px";
  for (const [key, label] of Object.entries(SYL_COURSES)) {
    const lessons = await loadSyllabus(key);
    const r = add(sy, "div", null, "cl-row");
    r.style.flexWrap = "wrap";
    const tx = add(r, "div", null, "cl-rt");
    add(tx, "b", label);
    const n = add(tx, "small", lessons.length ? lessons.length + " classes written" : "Not written yet");
    if (!lessons.length) n.style.color = "#C8102E";
    const e = add(r, "button", lessons.length ? "Edit" : "Write", lessons.length ? "cl-grey" : "cl-btn");
    e.type = "button";
    if (!lessons.length) e.style.padding = "9px 12px";
    const f = add(r, "div");
    f.style.cssText = "flex-basis:100%;display:none";
    e.addEventListener("click", () => {
      f.style.display = f.style.display === "none" ? "block" : "none";
      if (f.style.display === "block" && !f.firstChild) syllabusForm(f, key, lessons, () => openAdminRoutine());
    });
  }

  // week timetable
  const wk = add(wrap, "div", null, "cl-card");
  add(wk, "h3", "🗓️ Weekly timetable");
  const tt = add(wk, "div", null, "cl-tt");
  DAY_ORDER.forEach(day => {
    const row = add(tt, "div");
    add(row, "h4", DAY_NAMES[day]);
    const col = add(row, "div", null, "cl-chips");
    const here = batches.filter(b => b.routine && (b.routine.days || []).includes(day)).sort((a, b) => a.routine.start.localeCompare(b.routine.start));
    if (!here.length) add(col, "em", "No class");
    here.forEach(b => {
      const clash = here.some(o => o !== b && overlap(b.routine, o.routine) && teacherOf(b.id).some(t => teacherOf(o.id).includes(t)));
      const s = add(col, "span", t12(b.routine.start) + " · " + (b.name || "Batch"), clash ? "clash" : "");
      if (clash) s.title = "Same teacher at the same time";
    });
  });

  // every batch
  const bl = add(wrap, "div", null, "cl-card");
  add(bl, "h3", "Batches");
  batches.forEach(b => {
    const s = scheds[b.id];
    const r = add(bl, "div", null, "cl-row");
    r.style.flexWrap = "wrap";
    const tx = add(r, "div", null, "cl-rt");
    add(tx, "b", b.name || "Batch");
    add(tx, "small", (COURSE[b.ieltsModule] || "Course not set") + " · " + (teacherOf(b.id).map(t => t.name).join(", ") || "No teacher"));
    if (s) {
      add(tx, "small", routineText(b.routine)).style.color = "#283593";
      const bar = add(tx, "div", null, "cl-bar");
      add(bar, "i").style.width = Math.round(s.done / s.total * 100) + "%";
      add(tx, "small", s.done + " of " + s.total + " done · last class " + (s.last ? niceDate(s.last.date) : "–") + (s.done >= s.total ? " · ✓ Course completed" : ""));
    } else {
      const n = add(tx, "small", "No routine yet");
      n.style.color = "#C8102E";
    }
    const e = add(r, "button", s ? "Edit" : "Set routine", s ? "cl-grey" : "cl-btn");
    e.type = "button";
    if (!s) e.style.padding = "9px 12px";
    const form = add(r, "div");
    form.style.cssText = "flex-basis:100%;display:none";
    e.addEventListener("click", () => {
      form.style.display = form.style.display === "none" ? "block" : "none";
      if (form.style.display === "block" && !form.firstChild) routineForm(form, b, batches, teacherOf);
    });
  });
}

function syllabusForm(box, key, lessons, done) {
  box.style.cssText += ";background:#F7F8FC;border-radius:14px;padding:14px;margin-top:10px";
  add(box, "p", "One line = one class, in order. Add details after a | sign if you want.", "cl-sub").style.margin = "0 0 6px";
  const ex = add(box, "p", "Example:\nListening – introduction & Part 1 | Form completion, spelling numbers\nReading – skimming & scanning\nWriting Task 1 – line graphs", "cl-sub");
  ex.style.cssText = "white-space:pre-line;font-size:12px;background:#fff;border-radius:10px;padding:8px 10px;margin:0 0 8px";
  const ta = document.createElement("textarea");
  ta.rows = 14;
  ta.value = lessons.join("\n");
  ta.placeholder = "Class 1 topic\nClass 2 topic\n…";
  box.appendChild(ta);
  const count = add(box, "p", "", "cl-sub");
  const upd = () => { count.textContent = ta.value.split("\n").filter(l => l.trim()).length + " classes"; };
  ta.addEventListener("input", upd);
  upd();
  const sv = add(box, "button", "Save syllabus", "cl-btn");
  sv.type = "button";
  sv.style.width = "100%";
  const m = add(box, "p", "", "cl-msg");
  sv.addEventListener("click", async () => {
    const lines = ta.value.split("\n").map(l => l.trim()).filter(Boolean).map(l => l.replace(/^(class\s*)?\d+\s*[:.)-]\s*/i, "").slice(0, 400));
    if (lines.length > 200) { m.style.color = "#C8102E"; m.textContent = "Too many lines (max 200)."; return; }
    sv.disabled = true;
    try {
      await setDoc(doc(db, "syllabus", key), { course: key, lessons: lines, updatedBy: me.uid, updatedAt: serverTimestamp() });
      sylCache[key] = lines;
      toast("✓ Syllabus saved");
      done();
    } catch (e) {
      m.style.color = "#C8102E";
      m.textContent = "Could not save: " + (e.code === "permission-denied" ? "the database rules need updating." : e.message);
      sv.disabled = false;
    }
  });
}

function overlap(a, b) {
  const s1 = toMin(a.start), e1 = s1 + (Number(a.minutes) || 90);
  const s2 = toMin(b.start), e2 = s2 + (Number(b.minutes) || 90);
  return s1 < e2 && s2 < e1;
}
function toMin(t) { const [h, m] = String(t || "0:0").split(":").map(Number); return h * 60 + (m || 0); }

function routineForm(box, b, batches, teacherOf) {
  const r = b.routine || {};
  let days = Array.isArray(r.days) ? r.days.slice() : [];
  box.style.cssText += ";background:#F7F8FC;border-radius:14px;padding:14px;margin-top:10px";
  add(box, "label", "Class days (choose 3)");
  const dd = add(box, "div", null, "cl-days");
  DAY_ORDER.forEach(d => {
    const btn = add(dd, "button", DAY_NAMES[d], days.includes(d) ? "on" : "");
    btn.type = "button";
    btn.addEventListener("click", () => {
      if (days.includes(d)) days = days.filter(x => x !== d); else days.push(d);
      btn.classList.toggle("on", days.includes(d));
    });
  });
  const quick = add(box, "div");
  quick.style.cssText = "display:flex;gap:6px;margin:-4px 0 12px;flex-wrap:wrap";
  [["Sat · Mon · Wed", [6, 1, 3]], ["Sun · Tue · Thu", [0, 2, 4]]].forEach(([t, set]) => {
    const q = add(quick, "button", t, "cl-grey");
    q.type = "button";
    q.addEventListener("click", () => {
      days = set.slice();
      dd.querySelectorAll("button").forEach((x, i) => x.classList.toggle("on", days.includes(DAY_ORDER[i])));
    });
  });
  const two = add(box, "div", null, "cl-two");
  const c1 = add(two, "div"), c2 = add(two, "div");
  add(c1, "label", "Start time");
  const start = document.createElement("input"); start.type = "time"; start.value = r.start || "19:00"; c1.appendChild(start);
  add(c2, "label", "Class length");
  const len = document.createElement("select");
  [[60, "1 hour"], [75, "1 h 15 min"], [90, "1 h 30 min"], [105, "1 h 45 min"], [120, "2 hours"]].forEach(([v, t]) => {
    const o = add(len, "option", t); o.value = String(v);
  });
  len.value = String(r.minutes || 90);
  c2.appendChild(len);
  const two2 = add(box, "div", null, "cl-two");
  const c3 = add(two2, "div"), c4 = add(two2, "div");
  add(c3, "label", "Total classes");
  const total = document.createElement("input"); total.type = "number"; total.min = "1"; total.max = "200";
  total.value = String(r.total || defaultTotal(b.ieltsModule)); c3.appendChild(total);
  add(c4, "label", "First class date");
  const sd = document.createElement("input"); sd.type = "date"; sd.value = r.startDate || todayStr(); c4.appendChild(sd);
  add(box, "label", "Class link (leave empty for an automatic Jitsi link)");
  const link = document.createElement("input"); link.type = "url"; link.value = r.link || "";
  link.placeholder = "Empty = Jitsi · or a Telegram / Google Meet link";
  box.appendChild(link);
  const end = add(box, "p", "", "cl-sub");
  const preview = () => {
    const s = buildSchedule({ ...b, routine: { days, start: start.value, minutes: Number(len.value), total: Number(total.value), startDate: sd.value } }, []);
    end.textContent = s && s.last ? "Ends " + t12(addMin(start.value, Number(len.value))) + " · last class about " + niceDate(s.last.date) +
      " (without cancellations)" : "Choose the days, time and date.";
  };
  [start, len, total, sd].forEach(x => x.addEventListener("input", preview));
  dd.addEventListener("click", preview);
  quick.addEventListener("click", preview);
  preview();
  const sv = add(box, "button", "Save routine", "cl-btn");
  sv.type = "button";
  sv.style.width = "100%";
  const m = add(box, "p", "", "cl-msg");
  sv.addEventListener("click", async () => {
    m.style.color = "#C8102E";
    if (!days.length) { m.textContent = "Choose the class days."; return; }
    if (days.length !== 3 && !(await eaConfirm("You chose " + days.length + " days, not 3. Save anyway?"))) return;
    if (!start.value || !sd.value) { m.textContent = "Choose the start time and first date."; return; }
    const tot = Number(total.value);
    if (!tot || tot < 1 || tot > 200) { m.textContent = "Total classes must be between 1 and 200."; return; }
    if (link.value && !/^https?:\/\//i.test(link.value.trim())) { m.textContent = "The link must start with https://"; return; }
    const routine = { days: days.slice().sort(), start: start.value, minutes: Number(len.value), total: tot, startDate: sd.value,
      link: link.value.trim(), updatedAt: Date.now(), updatedBy: me.uid };
    // same teacher, same time?
    const mine = teacherOf(b.id);
    const clash = batches.filter(o => o.id !== b.id && o.routine && o.routine.days.some(d => routine.days.includes(d)) && overlap(routine, o.routine) &&
      teacherOf(o.id).some(t => mine.includes(t)));
    if (clash.length && !(await eaConfirm("Same teacher, same time:\n" + clash.map(o => "• " + o.name + " – " + routineText(o.routine)).join("\n") + "\n\nSave anyway?"))) return;
    sv.disabled = true;
    try {
      await updateDoc(doc(db, "batches", b.id), { routine });
      toast("✓ Routine saved");
      openAdminRoutine();
    } catch (e) { m.textContent = "Could not save: " + e.message; sv.disabled = false; }
  });
}

// =====================================================
// ADMIN TILE + START
// =====================================================

function addAdminTile() {
  const box = $("eaPeopleTiles");
  if (!box || !me || me.role !== "admin" || box.querySelector('[data-page="adminClasses"]')) return;
  const b = document.createElement("button");
  b.type = "button";
  b.className = "tool-item";
  b.dataset.page = "adminClasses";
  b.dataset.tile = "1";
  const ic = add(b, "span", null, "ea-tile-icon");
  ic.dataset.eaIc = "adminClasses";
  ic.innerHTML = icon("calendar", 22);
  add(b, "span", "Class Routine", "ea-tile-label");
  add(b, "span", "Online classes & timetable", "ea-tile-sub");
  add(b, "span", "›", "ea-tile-arrow");
  const after = box.querySelector('[data-page="adminBatches"]');
  if (after) after.after(b); else box.appendChild(b);
}

onAuthStateChanged(auth, async user => {
  me = null;
  sData = null;
  const h = $("clHome");
  if (h) h.remove();
  if (!user) return;
  try {
    const snap = await getDoc(doc(db, "users", user.uid));
    const p = snap.exists() ? snap.data() : null;
    if (!p || p.status !== "active") return;
    me = { ...p, uid: user.uid };
    if (p.role === "admin") addAdminTile();
    if (p.role === "student") { sData = await loadStudent(); drawStudentHome(); }
  } catch (e) { console.error("Classes:", e); }
});

(function watch() {
  const s = $("studentDashboard"), a = $("adminDashboard");
  if (!s || !a) { setTimeout(watch, 500); return; }
  let busy = false;
  new MutationObserver(() => {
    if (!me || me.role !== "student" || !sData || busy) return;
    busy = true;
    requestAnimationFrame(() => { drawStudentHome(); busy = false; });
  }).observe(s, { childList: true });
  new MutationObserver(() => { if (me && me.role === "admin") addAdminTile(); }).observe(a, { childList: true, subtree: true });
})();

// keep the Join button on time
setInterval(() => { if (me && me.role === "student" && sData) { const b = $("clHome"); if (b) b.dataset.sig = ""; drawStudentHome(); } }, 60000);

window.addEventListener("click", event => {
  if (!me) return;
  const b = event.target.closest("[data-page]");
  if (b && b.dataset.page === "adminClasses" && me.role === "admin") {
    event.preventDefault();
    event.stopImmediatePropagation();
    openAdminRoutine();
    return;
  }
  if (me.role === "student" && (event.target.closest("#backBtn") || (b && b.dataset.page === "dashboard"))) {
    setTimeout(async () => { sData = await loadStudent(); const h = $("clHome"); if (h) h.dataset.sig = ""; drawStudentHome(); }, 300);
  }
}, true);
