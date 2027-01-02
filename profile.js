// =====================================================
// ENGLISH ACHIEVERS – STUDENT PROFILE + CLEANER STUDENT HOME
//
// My Profile (bottom bar "Profile", or the "Profile" tile):
//   - photo, name, phone, address (student can change)
//   - course, batch, teacher (read only)
//   - band progress: Listening / Reading / Writing / Speaking,
//     target band, Mock Test results
//   - change password
//
// Student home:
//   - the big card shows the student's estimated band and target
//   - each skill card shows the latest band
//   - "Learning Tools" becomes a small "More" grid of icons
// =====================================================

import { FEATURES } from "./ea-features.js";
import {
  auth, db, doc, getDoc, getDocs, updateDoc,
  collection, query, where, serverTimestamp, onAuthStateChanged, batchWork
} from "./firebase.js";
import { icon, iconFor } from "./theme.js";
import "./student-feedback.js";
import "./classes.js";
import "./videos.js";
import "./verify.js";
import "./partner.js";
import "./page-skin.js";
import "./report-card.js";
import "./notify.js";
import "./certificate.js";
import "./account-tools.js";
import "./copy-guard.js";

// Admin and Teacher parts: skipped for students (ea-role.js). For everyone
// else they still run before the rest of this file, in the same order as before.
async function staffPart(path) {
  for (let i = 0; ; i++) {
    try { return await import(i ? path + "?retry=" + i + "-" + Date.now() : path); }
    catch (error) {
      if (i >= 3) { console.error("Could not load " + path, error); return null; }
      await new Promise(r => setTimeout(r, 1200 * (i + 1)));
    }
  }
}
if (!window.eaStudentOnly) {
  await staffPart("./admin-home.js");
  await staffPart("./teacher-app.js");
  await staffPart("./tests-admin.js");
}

const AUTH_CDN = "https://www.gstatic.com/firebasejs/13.5.1/firebase-auth.js";
const STORE_CDN = "https://www.gstatic.com/firebasejs/13.5.1/firebase-firestore.js";

const $ = id => document.getElementById(id);
const CARD = "padding:16px;border:1px solid #E6EAF2;border-radius:16px;margin:12px 0;background:#fff;color:#17233B";
const INPUT = "width:100%;box-sizing:border-box;padding:12px;margin:6px 0 12px;font-size:15px";
const BTN = "padding:12px 14px;background:#1746a2;color:white;border:0;border-radius:10px;font-weight:bold";
const GREY_BTN = "padding:10px 12px;background:#E8EDFF;color:#344A9A;border:0;border-radius:10px;font-weight:bold";
const MUTED = "color:#65718A;font-size:13px";

const COURSE_TEXT = {
  academic: "IELTS Academic", general: "IELTS General Training",
  spoken: "Spoken English", mixed: "IELTS (AC + GT)"
};
const SKILLS = [
  ["listening", "🎧", "Listening"],
  ["reading", "📖", "Reading"],
  ["writing", "✍️", "Writing"],
  ["speaking", "🎙️", "Speaking"]
];

// Official raw-score tables (same as Listening / Reading pages)
const BANDS = {
  listening: [[39, 9], [37, 8.5], [35, 8], [32, 7.5], [30, 7], [26, 6.5], [23, 6], [18, 5.5], [16, 5], [13, 4.5], [10, 4], [8, 3.5], [6, 3], [4, 2.5]],
  academic: [[39, 9], [37, 8.5], [35, 8], [33, 7.5], [30, 7], [27, 6.5], [23, 6], [19, 5.5], [15, 5], [13, 4.5], [10, 4], [8, 3.5], [6, 3], [4, 2.5]],
  general: [[40, 9], [39, 8.5], [37, 8], [36, 7.5], [34, 7], [32, 6.5], [30, 6], [27, 5.5], [23, 5], [19, 4.5], [15, 4], [12, 3.5], [9, 3], [6, 2.5]]
};

let me = null;          // the logged-in student's profile
let course = "";        // academic / general / spoken
let progress = null;    // cached band data
let progressFor = "";

// =====================================
// HELPERS
// =====================================

function add(parent, tag, text, style = "") {
  const el = document.createElement(tag);
  el.textContent = text ?? "";
  if (style) el.style.cssText = style;
  parent.appendChild(el);
  return el;
}

function label(parent, text) {
  return add(parent, "label", text, "display:block;font-size:13px;font-weight:bold;color:#3A4560;margin-top:4px");
}

function toMillis(v) {
  if (!v) return 0;
  if (typeof v.toMillis === "function") return v.toMillis();
  if (v.seconds) return v.seconds * 1000;
  const t = new Date(v).getTime();
  return isNaN(t) ? 0 : t;
}

function round(v) { return Math.round(v * 2) / 2; }
// Today's date on this phone (YYYY-MM-DD), not the UTC date
function localToday() {
  const d = new Date();
  return d.getFullYear() + "-" + String(d.getMonth() + 1).padStart(2, "0") + "-" + String(d.getDate()).padStart(2, "0");
}
function fmt(b) { return b == null ? "–" : Number(b).toFixed(1); }
function dayKey(t) {
  const d = new Date(t);
  return d.getFullYear() + "-" + String(d.getMonth() + 1).padStart(2, "0") + "-" + String(d.getDate()).padStart(2, "0");
}

function bandFrom(correct, total, table) {
  if (!total) return null;
  const raw = Math.round((correct / total) * 40);
  const row = BANDS[table].find(([min]) => raw >= min);
  return row ? row[1] : 2;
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

async function withTimeout(promise, ms = 20000) {
  let t;
  const timer = new Promise((_, reject) => { t = setTimeout(() => reject(new Error("The internet is slow. Please try again.")), ms); });
  try { return await Promise.race([promise, timer]); } finally { clearTimeout(t); }
}

// Raw update, so the activity log does not copy the photo
let rawStore = null;
async function updateRaw(ref, data) {
  try {
    if (!rawStore) rawStore = await import(STORE_CDN);
    await rawStore.updateDoc(ref, data);
  } catch (error) {
    if (error && error.code === "permission-denied") throw error;
    await updateDoc(ref, data);
  }
}

// =====================================
// DATA
// =====================================

async function loadMe() {
  const user = auth.currentUser;
  if (!user) throw new Error("Please login again.");
  const snap = await getDoc(doc(db, "users", user.uid));
  if (!snap.exists()) throw new Error("Profile not found.");
  me = { ...snap.data(), uid: user.uid };

  course = COURSE_TEXT[me.ieltsModule] && me.ieltsModule !== "mixed" ? me.ieltsModule : "";
  if (!course && me.batchId) {
    try {
      const b = await getDoc(doc(db, "batches", me.batchId));
      const c = b.exists() ? b.data().ieltsModule : "";
      course = c === "spoken" || c === "general" ? c : "academic";
    } catch (e) { course = "academic"; }
  }
  if (!course) course = "academic";
  return me;
}

// Bands on the student home are kept 10 minutes. Coming back to Home
// used to read them again every time; now only after 10 minutes, or
// straight away when the student handed in something new.
let progressAt = 0, progressStale = false;
window.addEventListener("ea-wrote", e => {
  if (["practiceAttempts", "mockResults", "submissions"].includes(e.detail && e.detail.col)) progressStale = true;
});
async function loadProgress(force = false) {
  if (!me) await loadMe();
  if (force === true && progress && progressFor === me.uid && !progressStale && Date.now() - progressAt < 10 * 60000) force = false;
  if (progress && progressFor === me.uid && !force) return progress;
  progressStale = false;
  progressAt = Date.now();
  progress = await progressOf(me.uid, course, null);
  progressFor = me.uid;
  return progress;
}

// Band data for one student. A teacher must also give the batch
// (Firestore only lets teachers read their own batches' answers).
async function progressOf(uid, course, batchId) {
  const out = { listening: [], reading: [], writing: [], speaking: [], mocks: [], counts: {}, week: 0, today: {} };
  const q = name => batchId
    ? query(collection(db, name), where("studentId", "==", uid), where("batchId", "==", batchId))
    : query(collection(db, name), where("studentId", "==", uid));
  const [attempts, mocks] = await Promise.all([
    getDocs(q("practiceAttempts")).catch(() => null),
    getDocs(q("mockResults")).catch(() => null)
  ]);

  if (attempts) attempts.forEach(d => {
    const a = d.data();
    const skill = a.skill;
    if (!out[skill]) return;
    out.counts[skill] = (out.counts[skill] || 0) + 1;
    const t = toMillis(a.submittedAt);
    if (t) (out.days || (out.days = new Set())).add(dayKey(t));   // days with practice (daily goal)
    if (t && dayKey(t) === dayKey(Date.now())) out.today[skill] = (out.today[skill] || 0) + 1;     // study plan (ea-plan.js)
    if (t >= Date.now() - 7 * 864e5) out.week = (out.week || 0) + 1;
    let band = null;
    if (skill === "listening" || skill === "reading") {
      try {
        const j = JSON.parse(a.answerText || "{}");
        band = j.correct === null ? null : bandFrom(Number(j.correct) || 0, Number(j.total) || 0,
          skill === "listening" ? "listening" : (course === "general" ? "general" : "academic"));
      } catch (e) { band = null; }
    } else if (a.status === "reviewed" && typeof a.score === "number") {
      band = a.score;
    }
    if (band != null) out[skill].push({ t, band, from: "practice" });
  });

  if (mocks) mocks.forEach(d => {
    const r = d.data();
    const t = toMillis(r.scoredAt) || toMillis(r.updatedAt) || toMillis(r.createdAt);
    const L = r.listening && r.listening.band, R = r.reading && r.reading.band;
    if (L != null) out.listening.push({ t, band: L, from: "mock" });
    if (R != null) out.reading.push({ t, band: R, from: "mock" });
    if (r.writingBand != null) out.writing.push({ t, band: r.writingBand, from: "mock" });
    if (r.speakingBand != null) out.speaking.push({ t, band: r.speakingBand, from: "mock" });
    out.mocks.push({
      title: r.sessionTitle || "Mock Test", date: r.examDate || "", stage: r.stage,
      L, R, W: r.writingBand, S: r.speakingBand, overall: r.overall, t
    });
  });

  SKILLS.forEach(([k]) => out[k].sort((a, b) => a.t - b.t));
  out.mocks.sort((a, b) => b.t - a.t);
  return out;
}

window.eaProgressOf = (uid, crs, batchId) => progressOf(uid, crs, batchId);   // for report-card.js

function latest(list) { return list && list.length ? list[list.length - 1].band : null; }
function best(list) { return list && list.length ? Math.max(...list.map(x => x.band)) : null; }

function estimate(p) {
  const bands = SKILLS.map(([k]) => latest(p[k])).filter(b => b != null);
  if (!bands.length) return { band: null, complete: false };
  return { band: round(bands.reduce((s, b) => s + b, 0) / bands.length), complete: bands.length === 4 };
}

// =====================================
// PHOTO ON THE DASHBOARD
// =====================================

function showAvatar() {
  const a = $("userAvatar");
  if (!a) return;
  if (me && me.role === "student" && me.photo) {
    a.style.backgroundImage = "url(" + me.photo + ")";
    a.style.backgroundSize = "cover";
    a.style.backgroundPosition = "center";
    a.style.color = "transparent";
  } else {
    a.style.backgroundImage = "";
    a.style.color = "";
  }
  a.style.cursor = "pointer";
  if (!a.dataset.profileLink) {
    a.dataset.profileLink = "1";
    a.addEventListener("click", () => { if (me && me.role === "student") openProfile(); });
  }
}

// =====================================
// CLEANER STUDENT HOME
// =====================================

const SHORT = {
  mock: ["📝", "Mock Tests"], vocabulary: ["📚", "Vocabulary"], grammar: ["📘", "Grammar"],
  assignments: ["📋", "Homework"], results: ["📊", "Results"], profile: ["👤", "Profile"]
};

function injectStyle() {
  if ($("eaHomeStyle")) return;
  const s = document.createElement("style");
  s.id = "eaHomeStyle";
  s.textContent = `
  #studentDashboard .tools-list.ea-more{display:grid;grid-template-columns:repeat(3,1fr);gap:10px}
  #studentDashboard .tools-list.ea-more .tool-item{flex-direction:column;justify-content:flex-start;align-items:center;
    gap:6px;padding:14px 6px;text-align:center;border-radius:14px;min-height:86px}
  #studentDashboard .tools-list.ea-more .tool-item .ea-ic{font-size:24px;line-height:1}
  #studentDashboard .tools-list.ea-more .tool-item span{flex:none;font-size:12px;line-height:1.3}
  #studentDashboard .skill-card{position:relative}
  #studentDashboard .skill-card .ea-band{position:absolute;top:12px;right:12px;padding:3px 8px;border-radius:10px;
    background:#EEF3FF;color:#1746A2;font-size:12px;font-weight:bold}
  `;
  document.head.appendChild(s);
}

// Learning Tools → small "More" grid (also catches tiles other modules add later)
function tidyMore() {
  const dash = $("studentDashboard");
  if (!dash) return;
  const list = dash.querySelector(".tools-list");
  if (!list) return;
  list.classList.add("ea-more");

  // The heading above it
  let h = list.previousElementSibling;
  while (h && !h.classList.contains("section-heading")) h = h.previousElementSibling;
  if (h && !h.dataset.eaMore) {
    h.dataset.eaMore = "1";
    const t = h.querySelector("h2");
    if (t) t.textContent = "More";
  }

  // Already in the bottom bar, or shown as a tab inside another page → not in the grid
  ["mock", "assignments", "profile", "grammar", "myFeedback", "myCertificates"].forEach(p => {
    list.querySelectorAll('[data-page="' + p + '"]').forEach(b => { if (b.style.display !== "none") b.style.display = "none"; });
  });
  const shown = [...list.querySelectorAll(".tool-item")].filter(b => b.style.display !== "none").length;
  const cols = shown === 4 ? "repeat(4,1fr)" : "";
  if (list.style.gridTemplateColumns !== cols) list.style.gridTemplateColumns = cols;
  const nav = $("bottomNav");
  if (nav) {
    [["mock", "Mock Tests"], ["assignments", "Homework"]].forEach(([p, t]) => {
      const sm = nav.querySelector('[data-page="' + p + '"] small');
      if (sm && sm.textContent !== t) sm.textContent = t;
    });
  }

  list.querySelectorAll(".tool-item").forEach(btn => {
    if (btn.dataset.eaTile) return;
    btn.dataset.eaTile = "1";
    const page = btn.dataset.page;
    let icon = "";
    for (const node of btn.childNodes) {
      if (node.nodeType === 3 && node.textContent.trim()) { icon = node.textContent.trim(); break; }
    }
    if (icon === "›") icon = "";
    const span = btn.querySelector("span");
    let text = SHORT[page] ? SHORT[page][1] : (span ? span.textContent.trim() : page);
    if (page === "vocabulary") text = "Vocab & Grammar";
    const ic = SHORT[page] ? SHORT[page][0] : (icon || "•");
    btn.textContent = "";
    add(btn, "b", ic).className = "ea-ic";
    add(btn, "span", text);
  });
}

function drawHome() {
  const dash = $("studentDashboard");
  if (!dash || !me || me.role !== "student") return;
  injectStyle();
  tidyMore();
  showAvatar();

  const spoken = course === "spoken";
  const hero = dash.querySelector(".hero-card");
  if (!hero || !progress) return;

  const est = estimate(progress);
  const score = hero.querySelector(".hero-score");
  if (score && !spoken) score.textContent = est.band != null ? fmt(est.band) : "";

  let strip = hero.querySelector(".ux-strip");
  if (!strip) {
    strip = document.createElement("div");
    strip.className = "ux-strip";
    hero.appendChild(strip);
  }
  strip.innerHTML = "";
  const cell = (val, name) => { const c = add(strip, "div", ""); add(c, "b", val); add(c, "small", name); };
  if (!spoken) {
    cell(est.band != null ? fmt(est.band) + (est.complete ? "" : "*") : "–", "Now");
    cell(me.targetBand ? fmt(me.targetBand) : "–", "Target");
    cell(String(progress.week || 0), "This week");
    const next = progress.mocks.find(m => m.stage !== "done" && m.date && m.date >= localToday());
    cell(next ? new Date(next.date + "T00:00").toLocaleDateString("en-GB", { day: "numeric", month: "short" }) : "–", "Next mock");
  } else {
    const done = Object.values(progress.counts).reduce((x, n) => x + n, 0);
    cell(String(done), "Practice");
    cell(String(progress.week || 0), "This week");
    cell(String(progress.counts.speaking || 0), "Speaking");
    cell(progress.speaking.length ? fmt(latest(progress.speaking)) : "–", "Score");
  }
  let go = hero.querySelector(".ux-hero-btn");
  if (!go) {
    go = document.createElement("button");
    go.type = "button";
    go.className = "ux-hero-btn";
    go.innerHTML = "My progress " + icon("arrow", 16, 2.5);
    go.addEventListener("click", openProfile);
    hero.appendChild(go);
  }

  drawGoal(dash, hero, spoken);
  maybeTour(spoken);

  // Latest band on each skill card
  if (!spoken) {
    SKILLS.forEach(([k]) => {
      const card = dash.querySelector('.skill-card[data-page="' + k + '"]');
      if (!card) return;
      let b = card.querySelector(".ea-band");
      const v = latest(progress[k]);
      if (v == null) { if (b) b.remove(); return; }
      if (!b) { b = document.createElement("em"); b.className = "ea-band"; b.style.fontStyle = "normal"; card.appendChild(b); }
      b.textContent = "Band " + fmt(v);
    });
  }
}

// Today's goal on the student home: 1 practice a day, the last 7 days
// and how many days in a row. Any Listening, Reading, Writing or
// Speaking practice handed in counts for that day.
function drawGoal(dash, hero, spoken) {
  let box = dash.querySelector(".ea-goal");
  if (!box) {
    box = document.createElement("div");
    box.className = "ea-goal";
    hero.insertAdjacentElement("afterend", box);
  }
  const days = progress.days || new Set();
  const today = new Date(); today.setHours(12, 0, 0, 0);
  const key = n => dayKey(today.getTime() - n * 864e5);
  const doneToday = days.has(key(0));
  let streak = 0;
  for (let n = doneToday ? 0 : 1; n < 400 && days.has(key(n)); n++) streak++;

  // opens the skill practised least so far
  const skills = spoken ? ["speaking"] : ["listening", "reading", "writing", "speaking"];
  const pick = skills.slice().sort((a, b) => (progress.counts[a] || 0) - (progress.counts[b] || 0))[0];
  const Name = pick[0].toUpperCase() + pick.slice(1);
  const [name, tone] = { listening: ["headphones", "blue"], reading: ["book", "green"], writing: ["pen", "red"], speaking: ["mic", "violet"] }[pick];
  box.innerHTML = "";
  const top = add(box, "div", "", "");
  top.className = "ea-goal-top";
  const ic = add(top, "span", "", "");
  ic.className = "ah-i " + (doneToday ? "green" : tone);
  ic.innerHTML = icon(doneToday ? "check" : name, 23);
  const left = add(top, "div", "", "");
  add(left, "b", doneToday ? "Done for today" : "One " + Name + " practice");
  add(left, "small", doneToday ? "Come back tomorrow for the next one" : spoken ? "One a day is enough" : "You have practised this skill the least");
  if (!doneToday) {
    const go = add(box, "button", "Start " + Name + " practice", "");
    go.type = "button";
    go.className = "ah-btn red";
    go.addEventListener("click", () => {
      const card = dash.querySelector('.skill-card[data-page="' + pick + '"]');
      if (card) card.click();
    });
  }
  const week = add(box, "div", "", "");
  week.className = "ea-goal-week";
  for (let n = 6; n >= 0; n--) {
    const t = today.getTime() - n * 864e5;
    const did = days.has(dayKey(t));
    const d = add(week, "div", "", "");
    const dot = add(d, "span", "", "");
    dot.className = did ? "on" : "";
    dot.innerHTML = did ? TICK : '<svg width="8" height="8" aria-hidden="true"><circle cx="4" cy="4" r="4" fill="currentColor"/></svg>';
    const sm = add(d, "small", new Date(t).toLocaleDateString("en-GB", { weekday: "short" }));
    if (!n) sm.className = "now";
  }
  const wk = progress.week || 0;
  add(box, "p", (streak > 1 ? streak + " days in a row. " : "") + (wk ? wk + (wk === 1 ? " test" : " tests") + " done this week." : "No test done this week yet."), "");
}
const TICK = '<svg width="26" height="24" viewBox="0 0 26 24" aria-hidden="true"><path fill="currentColor" d="M1 12.5C4 13 6.5 14.5 8.5 16.5 12.5 10 18 5 25 2 19 7 13.5 14 9.5 22.5 7 18.5 4 15 1 12.5Z"/></svg>';

// Welcome tour: 3 short pages for a new student (no practice yet).
// Shown once on this phone; "App tour" in Profile shows it again.
function maybeTour(spoken) {
  if (!me || !me.uid || !progress) return;
  const done = Object.values(progress.counts || {}).reduce((x, n) => x + (n || 0), 0);
  const key = "ea-tour-" + me.uid;
  let seen = false;
  try { seen = !!localStorage.getItem(key); } catch (e) { seen = true; }
  if (done || seen) return;
  try { localStorage.setItem(key, "1"); } catch (e) { /* blocked */ }
  showTour(spoken);
}

function showTour(spoken) {
  if (document.querySelector(".ea-tour-shade")) return;
  const first = String((me && me.name) || "").trim().split(/\s+/)[0] || "";
  const pages = [
    {
      icons: spoken ? ["mic", "grammar", "library"] : ["headphones", "book", "pen", "mic"],
      title: "Welcome" + (first ? ", " + first : "") + "!",
      text: spoken
        ? "Practise speaking, grammar and vocabulary here. Tap a card on the home page to start."
        : "Practise all four IELTS skills here. Tap a skill card to start. Your teacher checks your Writing."
    },
    {
      icons: ["flame", "calendar"],
      title: "Your daily goal",
      text: "Do one practice a day. The card at the top of the home page shows your week " +
        "and how many days in a row you have practised."
    },
    {
      icons: ["chart", "award"],
      title: "Your results",
      text: "After each test you see your score and the right answers. " +
        "Your progress over time is in Profile."
    }
  ];

  const shade = document.createElement("div");
  shade.className = "ea-tour-shade";
  const box = add(shade, "div", "", "");
  box.className = "ea-tour";
  box.setAttribute("role", "dialog");
  box.setAttribute("aria-label", "Welcome");
  const skip = add(box, "button", "Skip", "");
  skip.type = "button";
  skip.className = "skip";
  const icons = add(box, "div", "", "");
  icons.className = "icons";
  const h = add(box, "h3", "", "");
  const t = add(box, "p", "", "");
  const dots = add(box, "div", "", "");
  dots.className = "dots";
  const marks = pages.map(() => add(dots, "i", "", ""));
  const next = add(box, "button", "", "");
  next.type = "button";
  next.className = "next";

  let n = 0;
  const close = () => { shade.remove(); document.removeEventListener("keydown", esc); };
  const esc = e => { if (e.key === "Escape") close(); };
  const draw = () => {
    const pg = pages[n];
    icons.innerHTML = pg.icons.map(name => "<span>" + icon(name, 24, 2) + "</span>").join("");
    h.textContent = pg.title;
    t.textContent = pg.text;
    marks.forEach((m, k) => { m.className = k === n ? "on" : ""; });
    next.textContent = n < pages.length - 1 ? "Next" : "Let's start";
  };
  skip.addEventListener("click", close);
  next.addEventListener("click", () => { if (n < pages.length - 1) { n++; draw(); } else close(); });
  shade.addEventListener("click", e => { if (e.target === shade) close(); });
  document.addEventListener("keydown", esc);
  draw();
  document.body.appendChild(shade);
  next.focus({ preventScroll: true });
}

// =====================================
// PROFILE PAGE
// =====================================

function sparkline(parent, list) {
  const pts = list.slice(-8).map(x => x.band);
  if (pts.length < 2) return;
  const w = 120, h = 34, min = 3, max = 9;
  const xy = pts.map((b, i) => [Math.round(i * w / (pts.length - 1)), Math.round(h - (b - min) / (max - min) * h)]);
  const ns = "http://www.w3.org/2000/svg";
  const svg = document.createElementNS(ns, "svg");
  svg.setAttribute("viewBox", "-3 -3 " + (w + 6) + " " + (h + 6));
  svg.setAttribute("width", "100%");
  svg.setAttribute("height", "40");
  const pl = document.createElementNS(ns, "polyline");
  pl.setAttribute("points", xy.map(p => p.join(",")).join(" "));
  pl.setAttribute("fill", "none");
  pl.setAttribute("stroke", "#1746A2");
  pl.setAttribute("stroke-width", "2.5");
  pl.setAttribute("stroke-linejoin", "round");
  svg.appendChild(pl);
  const last = xy[xy.length - 1];
  const c = document.createElementNS(ns, "circle");
  c.setAttribute("cx", last[0]); c.setAttribute("cy", last[1]); c.setAttribute("r", "3.5"); c.setAttribute("fill", "#C9A45C");
  svg.appendChild(c);
  parent.appendChild(svg);
}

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
  // Square crop from the centre, 320 × 320
  const side = Math.min(img.width, img.height);
  const c = document.createElement("canvas");
  c.width = c.height = 320;
  c.getContext("2d").drawImage(img, (img.width - side) / 2, (img.height - side) / 2, side, side, 0, 0, 320, 320);
  let q = 0.8, out = c.toDataURL("image/jpeg", q);
  while (out.length > 120000 && q > 0.3) { q -= 0.1; out = c.toDataURL("image/jpeg", q); }
  return out;
}

window.eaStudentProfile = () => openProfile();   // "‹ Profile" in complaints.js
async function openProfile() {
  showContent();
  const content = $("pageContent");
  content.innerHTML = "";
  const wrap = add(content, "div", "", "padding:5px");
  add(wrap, "p", "Loading your profile...", MUTED);
  try {
    await loadMe();
    await loadProgress(true);
    drawProfile(wrap);
  } catch (e) {
    wrap.innerHTML = "";
    add(wrap, "p", "Unable to load: " + e.message, "color:#C0392B");
  }
}

function flash(parent, text) {
  const t = document.createElement("div");
  t.textContent = text;
  t.style.cssText = "position:fixed;left:16px;right:16px;bottom:90px;z-index:9999;padding:12px 14px;border-radius:12px;" +
    "background:#16865B;color:#fff;font-weight:bold;font-size:14px;text-align:center;box-shadow:0 6px 18px rgba(0,0,0,.25)";
  document.body.appendChild(t);
  setTimeout(() => t.remove(), 2500);
}

function drawProfile(wrap) {
  wrap.innerHTML = "";
  const spoken = course === "spoken";

  // ---------- header
  const head = add(wrap, "div", "", "");
  head.className = "sh-prof";
  head.setAttribute("data-ea-nodark", "");
  homeCss();
  const pic = add(head, "div", "", "cursor:pointer");
  pic.className = "sh-pic";
  const paint = () => {
    if (me.photo) { pic.style.backgroundImage = "url(" + me.photo + ")"; pic.textContent = ""; }
    else { pic.style.backgroundImage = ""; pic.textContent = String(me.name || "S").trim().split(/\s+/).slice(0, 2).map(w => w[0] || "").join("").toUpperCase(); }
  };
  paint();
  const info = add(head, "div", "", "min-width:0");
  add(info, "strong", me.name || "Student", "");
  add(info, "p", [spoken ? "Spoken English" : course === "general" ? "IELTS General Training" : "IELTS Academic", me.batchName].filter(Boolean).join(", "), "");
  add(info, "p", me.email || "", "");
  if (me.status !== "active") add(info, "p", me.status || "pending", "");

  const file = document.createElement("input");
  file.type = "file";
  file.accept = "image/*";
  file.style.display = "none";
  wrap.appendChild(file);
  const photoRow = add(wrap, "div", "", "display:flex;gap:8px;margin:10px 0 0");
  const change = add(photoRow, "button", "📷 Change photo", GREY_BTN + ";flex:1");
  change.type = "button";
  let removeBtn = null;
  if (me.photo) {
    removeBtn = add(photoRow, "button", "Remove", GREY_BTN);
    removeBtn.type = "button";
  }
  const photoMsg = add(wrap, "p", "", "font-size:12px;margin:6px 0 0");
  const rep = add(wrap, "button", "📄 My report card", "display:flex;align-items:center;justify-content:center;gap:8px;width:100%;margin:10px 0 0;padding:13px;border:0;border-radius:14px;" +
    "background:linear-gradient(135deg,#C8102E,#A30D25);color:#fff;font-weight:800;font-size:15px;box-shadow:0 8px 18px rgba(200,16,46,.25)");
  rep.type = "button";
  rep.addEventListener("click", () => window.eaOpenReport && window.eaOpenReport(me, { role: "student" }));
  pic.addEventListener("click", () => file.click());
  change.addEventListener("click", () => file.click());
  file.addEventListener("change", async () => {
    const f = file.files && file.files[0];
    file.value = "";
    if (!f) return;
    photoMsg.style.color = "#65718A";
    photoMsg.textContent = "Saving photo...";
    try {
      const photo = await shrinkPhoto(f);
      await withTimeout(updateRaw(doc(db, "users", me.uid), { photo, profileUpdatedAt: serverTimestamp() }));
      me.photo = photo;
      paint();
      showAvatar();
      drawProfile(wrap);
    } catch (e) {
      photoMsg.style.color = "#C0392B";
      photoMsg.textContent = "Could not save the photo: " + e.message;
    }
  });
  if (removeBtn) removeBtn.addEventListener("click", async () => {
    if (!(await eaConfirm("Remove your photo?"))) return;
    try {
      await withTimeout(updateRaw(doc(db, "users", me.uid), { photo: "", profileUpdatedAt: serverTimestamp() }));
      me.photo = "";
      showAvatar();
      drawProfile(wrap);
    } catch (e) { alert(e.message); }
  });

  // ---------- my details (shown at the top; tap Edit to change)
  const det = add(wrap, "div", "", CARD);
  const dHead = add(det, "div", "", "display:flex;justify-content:space-between;align-items:center;margin-bottom:4px");
  add(dHead, "h3", "📝 My details", "margin:0");
  const editBtn = add(dHead, "button", "✏️ Edit", GREY_BTN + ";padding:7px 12px;font-size:13px");
  editBtn.type = "button";
  const view = add(det, "div");
  const vRow = (icon, k, v) => {
    const r = add(view, "div", "", "display:flex;gap:10px;padding:9px 0;border-top:1px solid #EEF1F6;font-size:14px");
    add(r, "span", icon, "width:22px;flex:none");
    const c = add(r, "div", "", "min-width:0");
    add(c, "div", k, "font-size:12px;color:#65718A");
    add(c, "div", v || "Not added yet", "font-weight:bold;word-break:break-word;color:" + (v ? "#17233B" : "#A0A8BA"));
  };
  vRow("👤", "Full name", me.name);
  vRow("📞", "Phone", me.phone);
  vRow("📍", "Address", me.address);
  vRow("✉️", "Email", me.email);

  const form = add(det, "div", "", "display:none;margin-top:8px");
  label(form, "Full name");
  const name = document.createElement("input");
  name.type = "text"; name.maxLength = 60; name.value = me.name || ""; name.style.cssText = INPUT;
  form.appendChild(name);
  label(form, "Phone number");
  const phone = document.createElement("input");
  phone.type = "tel"; phone.maxLength = 20; phone.value = me.phone || ""; phone.placeholder = "01XXXXXXXXX"; phone.style.cssText = INPUT;
  form.appendChild(phone);
  label(form, "Address");
  const address = document.createElement("input");
  address.type = "text"; address.maxLength = 200; address.value = me.address || ""; address.style.cssText = INPUT;
  form.appendChild(address);
  const fRow = add(form, "div", "", "display:flex;gap:8px");
  const cancel = add(fRow, "button", "Cancel", GREY_BTN + ";flex:1");
  cancel.type = "button";
  const save = add(fRow, "button", "Save", BTN + ";flex:2");
  save.type = "button";
  const dMsg = add(det, "p", "", "font-size:13px;margin:8px 0 0");

  editBtn.addEventListener("click", () => {
    view.style.display = "none"; form.style.display = "block"; editBtn.style.display = "none";
    name.focus();
  });
  cancel.addEventListener("click", () => {
    view.style.display = ""; form.style.display = "none"; editBtn.style.display = ""; dMsg.textContent = "";
  });
  save.addEventListener("click", async () => {
    dMsg.style.color = "#C0392B";
    const clean = v => String(v || "").replace(/[<>]/g, "").trim();   // < and > are not allowed (security)
    name.value = clean(name.value); phone.value = clean(phone.value); address.value = clean(address.value);
    const n = name.value.trim();
    if (n.length < 2) { dMsg.textContent = "Please write your name."; return; }
    if (phone.value.trim() && !/^[0-9+\-\s]{6,20}$/.test(phone.value.trim())) { dMsg.textContent = "Please check the phone number."; return; }
    save.disabled = true;
    save.textContent = "Saving...";
    try {
      await withTimeout(updateDoc(doc(db, "users", me.uid), {
        name: n, phone: phone.value.trim(), address: address.value.trim(), profileUpdatedAt: serverTimestamp()
      }));
      Object.assign(me, { name: n, phone: phone.value.trim(), address: address.value.trim() });
      const un = $("userName");
      if (un) un.textContent = n;
      const y = window.scrollY;
      drawProfile(wrap);                      // header and details show the new values
      window.scrollTo(0, y);
      flash(wrap, "✓ Your details were saved");
    } catch (e) {
      dMsg.textContent = "Could not save: " + e.message;
      save.disabled = false;
      save.textContent = "Save";
    }
  });

  // ---------- band progress (IELTS)
  if (!spoken) {
    const card = add(wrap, "div", "", CARD);
    add(card, "h3", "📈 My band progress", "margin:0 0 4px");
    add(card, "p", "From your practice tests and Mock Tests. Writing and Speaking count after your teacher scores them.",
      MUTED + ";margin:0 0 12px;font-size:12px;line-height:1.5");

    const est = estimate(progress);
    const target = Number(me.targetBand) || null;
    const top = add(card, "div", "", "display:flex;gap:10px;margin-bottom:12px");
    const box = (title, value, colour) => {
      const b = add(top, "div", "", "flex:1;padding:12px;border-radius:14px;background:" + colour + ";text-align:center");
      add(b, "div", value, "font-size:28px;font-weight:bold;color:#111A30");
      add(b, "div", title, "font-size:12px;font-weight:bold;color:#3A4560");
      return b;
    };
    box("Estimated now" + (est.band != null && !est.complete ? "*" : ""), fmt(est.band), "#EEF3FF");
    box("My target", target ? fmt(target) : "–", "#FFF5E2");

    if (est.band != null && target) {
      const gap = round(target - est.band);
      add(card, "p", gap <= 0 ? "🎉 You have reached your target! Keep it up."
        : "You need about " + fmt(gap) + " more band to reach your target.",
        "margin:0 0 10px;font-size:13px;font-weight:bold;color:" + (gap <= 0 ? "#16865B" : "#9A6A00"));
    }
    if (est.band != null && !est.complete) {
      add(card, "p", "* Estimated from the skills you have done so far.", MUTED + ";font-size:12px;margin:0 0 10px");
    }

    // target select
    const tRow = add(card, "div", "", "display:flex;gap:8px;align-items:center;margin-bottom:14px");
    add(tRow, "span", "🎯 Target band:", "font-size:13px;font-weight:bold");
    const sel = document.createElement("select");
    sel.style.cssText = "flex:1;padding:10px";
    const blank = document.createElement("option");
    blank.value = ""; blank.textContent = "Choose";
    sel.appendChild(blank);
    for (let b = 5; b <= 9; b += 0.5) {
      const o = document.createElement("option");
      o.value = String(b); o.textContent = b.toFixed(1);
      sel.appendChild(o);
    }
    sel.value = target ? String(target) : "";
    tRow.appendChild(sel);
    sel.addEventListener("change", async () => {
      try {
        await withTimeout(updateDoc(doc(db, "users", me.uid), {
          targetBand: sel.value ? Number(sel.value) : null, profileUpdatedAt: serverTimestamp()
        }));
        me.targetBand = sel.value ? Number(sel.value) : null;
        drawProfile(wrap);
        drawHome();
      } catch (e) { alert("Could not save: " + e.message); }
    });

    const grid = add(card, "div", "", "display:grid;grid-template-columns:1fr 1fr;gap:10px");
    SKILLS.forEach(([k, icon, name]) => {
      const list = progress[k];
      const tile = add(grid, "div", "", "padding:12px;border:1px solid #E6EAF2;border-radius:14px");
      const row = add(tile, "div", "", "display:flex;justify-content:space-between;align-items:center");
      add(row, "span", icon + " " + name, "font-size:13px;font-weight:bold");
      add(row, "strong", fmt(latest(list)), "font-size:20px;color:#1746A2");
      sparkline(tile, list);
      add(tile, "div", (list.length ? "Best " + fmt(best(list)) + " · " : "") +
        (progress.counts[k] || 0) + " practice", "font-size:12px;color:#65718A;margin-top:4px");
    });

    // Mock results
    const mc = add(wrap, "div", "", CARD);
    add(mc, "h3", "📝 My Mock Tests", "margin:0 0 8px");
    if (!progress.mocks.length) {
      add(mc, "p", "No Mock Test yet. Register from Mock Tests.", MUTED);
    } else {
      progress.mocks.forEach(m => {
        const r = add(mc, "div", "", "padding:10px 0;border-top:1px solid #EEF1F6");
        const top2 = add(r, "div", "", "display:flex;justify-content:space-between;gap:8px");
        add(top2, "strong", m.title, "font-size:14px");
        add(top2, "span", m.overall != null ? "Overall " + fmt(m.overall) : (m.stage === "done" ? "Waiting for scores" : "Registered"),
          "font-size:12px;font-weight:bold;color:" + (m.overall != null ? "#16865B" : "#9A6A00"));
        add(r, "div", (m.date ? "🗓 " + m.date + " · " : "") + "L " + fmt(m.L) + " · R " + fmt(m.R) +
          " · W " + fmt(m.W) + " · S " + fmt(m.S), MUTED + ";font-size:12px;margin-top:4px");
      });
    }
  } else {
    const card = add(wrap, "div", "", CARD);
    add(card, "h3", "✅ My practice", "margin:0 0 8px");
    const sp = progress.counts.speaking || 0;
    add(card, "p", "🎙️ Communication practice done: " + sp, "margin:4px 0;font-size:14px");
    if (progress.speaking.length) add(card, "p", "Latest teacher score: " + fmt(latest(progress.speaking)), "margin:4px 0;font-size:14px");
  }

  // ---------- my class
  const cls = add(wrap, "div", "", CARD);
  add(cls, "h3", "🏫 My class", "margin:0 0 8px");
  const line = (k, v) => {
    const r = add(cls, "div", "", "display:flex;justify-content:space-between;gap:10px;padding:8px 0;border-top:1px solid #EEF1F6;font-size:14px");
    add(r, "span", k, "color:#65718A");
    return add(r, "strong", v, "text-align:right");
  };
  line("Course", COURSE_TEXT[course] || "–");
  line("Batch", me.batchName || "Not assigned yet");
  const teacherCell = line("Teacher", me.batchId ? "Loading..." : "–");
  if (me.joinedAt || me.createdAt) {
    const t = toMillis(me.createdAt);
    if (t) line("Joined", new Date(t).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" }));
  }
  if (me.batchId) {
    getDocs(query(collection(db, "users"), where("role", "==", "teacher"),
      where("assignedBatches", "array-contains", me.batchId)))
      .then(snap => {
        const names = [];
        snap.forEach(d => { const t = d.data(); if (t.status !== "blocked") names.push(t.name || "Teacher"); });
        if (!names.length) throw new Error("none");
        teacherCell.textContent = names.join(", ");
      })
      .catch(async () => {
        // Second way: the teacher names the Admin's app keeps on the batch
        try {
          const b = await getDoc(doc(db, "batches", me.batchId));
          const t = b.exists() ? b.data().teacherNames : null;
          const names = t ? Object.values(t).filter(Boolean) : [];
          teacherCell.textContent = names.length ? names.join(", ") : "Not assigned yet";
        } catch (e) { teacherCell.textContent = "Not assigned yet"; }
      });
  }

  // ---------- dark mode (kept on this device)
  if (window.eaDark) {
    const dm = add(wrap, "div", "", CARD + ";display:flex;justify-content:space-between;align-items:center;gap:12px");
    const dmText = add(dm, "div");
    const dmHead = add(dmText, "h3", "", "margin:0 0 4px;display:flex;align-items:center;gap:8px");
    const moon = add(dmHead, "span", "", "display:inline-flex;color:#283593");
    moon.innerHTML = icon("moon", 18, 2);
    add(dmHead, "span", "Dark mode");
    add(dmText, "p", "Easier on the eyes at night.", MUTED + ";margin:0;font-size:13px");
    const sw = add(dm, "button", "", "flex:none;position:relative;width:52px;height:30px;border-radius:15px;border:0;padding:0;cursor:pointer");
    sw.type = "button";
    sw.setAttribute("role", "switch");
    sw.setAttribute("data-ea-nodark", "");   // keep the switch colours as they are
    sw.setAttribute("aria-label", "Dark mode");
    const knob = add(sw, "span", "", "position:absolute;top:3px;width:24px;height:24px;border-radius:50%;background:#FDFDFF;transition:left .2s");
    const show = () => {
      const on = window.eaDark.on();
      sw.setAttribute("aria-checked", on ? "true" : "false");
      sw.style.background = on ? "#C8102E" : "#C9CEDB";
      knob.style.left = on ? "25px" : "3px";
    };
    sw.addEventListener("click", () => { window.eaDark.set(!window.eaDark.on()); show(); });
    show();
  }

  // ---------- welcome tour again (students)
  if (me.role === "student") {
    const tr = add(wrap, "div", "", CARD + ";display:flex;justify-content:space-between;align-items:center;gap:12px");
    const trText = add(tr, "div");
    add(trText, "h3", "👋 App tour", "margin:0 0 4px");
    add(trText, "p", "See the short welcome again.", MUTED + ";margin:0;font-size:13px");
    const trBtn = add(tr, "button", "Show", "flex:none;padding:9px 16px;border-radius:10px;border:0;" +
      "background:#ECEEFB;color:#283593;font-weight:bold;font-size:14px");
    trBtn.type = "button";
    trBtn.addEventListener("click", () => showTour(course === "spoken"));
  }

  // ---------- help & report a problem (beta.js)
  if (window.eaReportProblem) {
    const hp = add(wrap, "div", "", CARD + ";display:flex;justify-content:space-between;align-items:center;gap:12px");
    const hpText = add(hp, "div");
    const hpHead = add(hpText, "h3", "", "margin:0 0 4px;display:flex;align-items:center;gap:8px");
    const hpIc = add(hpHead, "span", "", "display:inline-flex;color:#283593");
    hpIc.innerHTML = icon("help", 18, 2);
    add(hpHead, "span", "Help & report a problem");
    add(hpText, "p", "Something not working? Tell us. " + (window.eaAppVersion || ""), MUTED + ";margin:0;font-size:13px");
    const hpBtn = add(hp, "button", "Report", "flex:none;padding:9px 16px;border-radius:10px;border:0;" +
      "background:#ECEEFB;color:#283593;font-weight:bold;font-size:14px");
    hpBtn.type = "button";
    hpBtn.addEventListener("click", () => window.eaReportProblem());
  }

  // ---------- complain & feedback (complaints.js)
  if (window.eaComplaintCard) window.eaComplaintCard(wrap, "", CARD);

  // ---------- password
  const pw = add(wrap, "div", "", CARD);
  add(pw, "h3", "🔒 Change password", "margin:0 0 8px");
  const mk = (ph) => {
    const i = document.createElement("input");
    i.type = "password"; i.placeholder = ph; i.autocomplete = "new-password"; i.style.cssText = INPUT;
    pw.appendChild(i);
    return i;
  };
  const cur = mk("Current password");
  cur.autocomplete = "current-password";
  const n1 = mk("New password (at least 6 characters)");
  const n2 = mk("Type the new password again");
  const pBtn = add(pw, "button", "Change password", BTN + ";width:100%");
  pBtn.type = "button";
  const pMsg = add(pw, "p", "", "font-size:13px;margin:8px 0 0");
  const forgot = add(pw, "button", "Forgot your current password? Send a reset email", "margin-top:8px;border:0;background:none;color:#1746A2;font-size:12px;text-decoration:underline;padding:0");
  forgot.type = "button";

  pBtn.addEventListener("click", async () => {
    pMsg.style.color = "#C0392B";
    if (!cur.value) { pMsg.textContent = "Type your current password."; return; }
    if (n1.value.length < 6) { pMsg.textContent = "The new password must have at least 6 characters."; return; }
    if (n1.value !== n2.value) { pMsg.textContent = "The two new passwords are not the same."; return; }
    pBtn.disabled = true;
    pBtn.textContent = "Changing...";
    try {
      const A = await import(AUTH_CDN);
      const cred = A.EmailAuthProvider.credential(auth.currentUser.email, cur.value);
      await A.reauthenticateWithCredential(auth.currentUser, cred);
      await A.updatePassword(auth.currentUser, n1.value);
      cur.value = n1.value = n2.value = "";
      pMsg.style.color = "#16865B";
      pMsg.textContent = "✓ Password changed. Use the new password next time you log in.";
    } catch (e) {
      const code = e && e.code || "";
      pMsg.textContent = /wrong-password|invalid-credential/.test(code) ? "The current password is wrong."
        : /too-many-requests/.test(code) ? "Too many tries. Please wait a few minutes."
        : /weak-password/.test(code) ? "Please choose a stronger password."
        : "Could not change the password: " + (e.message || code);
    }
    pBtn.disabled = false;
    pBtn.textContent = "Change password";
  });

  forgot.addEventListener("click", async () => {
    try {
      const A = await import(AUTH_CDN);
      await A.sendPasswordResetEmail(auth, auth.currentUser.email);
      pMsg.style.color = "#16865B";
      pMsg.textContent = "✓ A reset link was sent to " + auth.currentUser.email + ". Check your inbox (and Spam).";
    } catch (e) {
      pMsg.style.color = "#C0392B";
      pMsg.textContent = "Could not send: " + e.message;
    }
  });

  // About this app + Logout (native.js)
  if (window.eaNative && window.eaNative.accountCard) window.eaNative.accountCard(wrap);
}

// =====================================
// START
// =====================================

// Remove the last person's photo (e.g. student logs out, teacher logs in)
function clearAvatar() {
  const a = $("userAvatar");
  if (!a) return;
  a.style.backgroundImage = "";
  a.style.color = "";
}

onAuthStateChanged(auth, async user => {
  me = null;
  progress = null;
  clearAvatar();
  if (!user) return;
  try {
    await loadMe();
    if (me.role !== "student") { me = null; clearAvatar(); return; }
    showAvatar();
    if (me.status === "active") {
      await loadProgress();
      drawHome();
    }
  } catch (e) {
    console.error("Profile load error:", e);
  }
});

// Modules add tiles later; keep the "More" grid tidy
const dashObserver = new MutationObserver(() => {
  if (me && me.role === "student") { tidyMore(); showAvatar(); }
});
function watchDash() {
  const d = $("studentDashboard");
  if (d) dashObserver.observe(d, { childList: true, subtree: true });
  else setTimeout(watchDash, 500);
}
watchDash();

// Bottom bar "Profile" and the Profile tile open the new page;
// coming back to Home refreshes the bands.
document.addEventListener("click", event => {
  const button = event.target.closest("[data-page]");
  if (!button) return;
  const page = button.dataset.page;
  if (page === "dashboard" && me && me.role === "student" && me.status === "active") {
    loadProgress(true).then(drawHome).catch(() => {});
    return;
  }
  if (page !== "profile") return;
  if (!me || me.role !== "student") return;
  event.preventDefault();
  event.stopImmediatePropagation();
  openProfile();
}, true);

const back = $("backBtn");
if (back) back.addEventListener("click", () => {
  if (me && me.role === "student" && me.status === "active") loadProgress(true).then(drawHome).catch(() => {});
});
// =====================================================
// TEACHER HOME
// - Greeting by time of day
// - "Today" card: answers to score, today's Mock Speaking,
//   homework due today – each with a button
// - 4 small numbers: students, to score, average band,
//   practice this week
// - Tools grouped into 4 coloured menus
// =====================================================

const T_GROUPS = [
  { id: "students", icon: "👥", title: "My Students", sub: "Batches, students, progress", tint: "#EEF3FF", ink: "#1746A2",
    pages: ["teacherBatches", "teacherStudents", "teacherProfiles", "teacherProgress"] },
  { id: "score", icon: "✅", title: "Score & Review", sub: "Writing, Speaking, Mock", tint: "#E9F8F0", ink: "#16865B",
    pages: ["teacherSubmissions", "teacherWriting", "teacherSpeaking", "teacherMock", "teacherListening", "teacherReading"] },
  { id: "teach", icon: "📋", title: "Homework & Lessons", sub: "Assignments, vocabulary, grammar", tint: "#FFF4E5", ink: "#B26A00",
    pages: ["teacherAssignments", "teacherManage", "manageMaterials"] },
  { id: "notices", icon: "📢", title: "Notices", sub: "Post to my batches", tint: "#F3ECFF", ink: "#6A3DB8",
    pages: ["teacherNotices"] }
];

const G_ICON = { students: "users", score: "check", teach: "clipboard", notices: "megaphone", more: "plus" };
let teacher = null;
let tData = null;      // numbers for the Today card and stats

function teacherStyle() {
  if ($("eaTeacherStyle")) return;
  const s = document.createElement("style");
  s.id = "eaTeacherStyle";
  s.textContent = `
  #teacherDashboard .hero-card{min-height:0;padding:20px 18px 18px}
  #teacherDashboard .hero-card > p{display:none}
  #teacherDashboard .hero-card > h2{font-size:21px;margin:8px 0 0}
  #teacherDashboard .tools-list.ea-hidden{display:none}
  #teacherDashboard button{-webkit-tap-highlight-color:transparent}
  .ea-two{display:grid;grid-template-columns:1fr;gap:14px;margin:0 0 16px}
  .ea-box{background:#fff;border:1px solid #ECEFF5;border-radius:16px;padding:14px;min-width:0;overflow:hidden}
  .ea-box-h{display:flex;justify-content:space-between;align-items:center;margin-bottom:4px}
  .ea-box-h h3{margin:0;font-size:15px;color:#111A30}
  .ea-box-h button{border:0;background:none;color:#283593;font-size:12px;font-weight:bold;padding:4px}
  .ea-row{display:flex;align-items:center;gap:10px;padding:10px 0;border-top:1px solid #F0F2F7;width:100%;background:none;
    border-left:0;border-right:0;border-bottom:0;text-align:left;color:#17233B}
  .ea-row:first-of-type{border-top:0}
  .ea-av{width:38px;height:38px;border-radius:50%;flex:none;display:grid;place-items:center;font-weight:bold;color:#fff;
    background-size:cover;background-position:center;font-size:15px}
  .ea-rt{flex:1;min-width:0}
  .ea-rt b{display:block;font-size:13px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
  .ea-rt small{display:block;font-size:12px;color:#8992A5;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
  .ea-rr{text-align:right;flex:none}
  .ea-pill{display:inline-block;font-size:12px;font-weight:bold}
  .ea-rr small{display:block;font-size:12px;color:#A0A8BA;margin-top:2px}
  .ea-time{width:52px;flex:none;text-align:center;border-left:3px solid #C8102E;background:#ECEEFB;border-radius:8px;padding:6px 0;
    font-size:12px;font-weight:bold;color:#283593;line-height:1.3}
  .ea-tag{padding:4px 8px;border-radius:8px;background:#ECEEFB;color:#283593;font-size:12px;font-weight:bold;flex:none}
  .ea-empty{color:#8992A5;font-size:13px;padding:10px 0}
  @media (min-width:760px){
    .ea-two{grid-template-columns:1fr 1fr}
  }
  .ea-tgrid{display:grid;grid-template-columns:1fr 1fr;gap:12px}
  .ea-tcard{position:relative;text-align:left;border:1px solid #E7E9F4!important;background:#fff!important;border-radius:18px;
    padding:16px 14px;display:flex;flex-direction:column;gap:6px;min-height:118px;color:#10173A;box-shadow:0 6px 16px rgba(26,34,112,.06)}
  .ea-tcard .ea-ti{width:44px;height:44px;border-radius:14px;display:grid;place-items:center;line-height:0;margin-bottom:4px}
  .ea-tcard .ea-tgo{position:absolute;right:12px;top:14px;color:#B6BCD3;line-height:0}
  .ea-tcard strong{font-size:14px}
  .ea-tcard small{font-size:12px;color:#5D6780;line-height:1.4}
  .ea-tcard .ea-tbadge{position:absolute;top:12px;right:12px;min-width:22px;padding:3px 8px;border-radius:12px;
    background:#C0392B;color:#fff;font-size:12px;font-weight:bold;text-align:center}
  .ea-tcard,.ea-tsheet .tool-item,#studentDashboard .tool-item,#studentDashboard .skill-card{-webkit-tap-highlight-color:transparent;outline:none}
  .ea-tsheet{position:fixed;inset:0;z-index:9000;background:rgba(17,26,48,.12);display:flex;align-items:flex-end;
    justify-content:center;animation:eaFade .18s ease-out}
  .ea-tsheet .ea-tpanel{width:100%;max-width:560px;max-height:80vh;overflow:auto;background:#fff;border-radius:24px 24px 0 0;
    padding:10px 16px 96px;box-sizing:border-box;box-shadow:0 -12px 40px rgba(17,26,48,.18);animation:eaUp .22s ease-out}
  .ea-tsheet .ea-grab{width:42px;height:5px;border-radius:3px;background:#D7DCE6;margin:0 auto 12px}
  .ea-tsheet .tool-item{margin:8px 0;background:#F6F8FC;border:0}
  @keyframes eaUp{from{transform:translateY(100%)}to{transform:none}}
  @keyframes eaFade{from{background:rgba(17,26,48,0)}to{background:rgba(17,26,48,.12)}}
  `;
  document.head.appendChild(s);
}

function greeting() {
  const h = new Date().getHours();
  return h < 12 ? "Good morning" : h < 17 ? "Good afternoon" : "Good evening";
}

// "Hello, Name!" → "Good morning, Name 👋"
function setGreeting() {
  const name = $("userName");
  const h1 = name && name.parentElement;
  if (!h1 || h1.dataset.eaGreet) return;
  h1.dataset.eaGreet = "1";
  const first = h1.firstChild;
  if (first && first.nodeType === 3) first.textContent = greeting() + ", ";
  const last = h1.lastChild;
  if (last && last.nodeType === 3 && last.textContent.trim() === "!") last.textContent = "";
}

function closeSheet() {
  const s = $("eaTeacherSheet");
  if (s) s.remove();
}

function teacherList() {
  const dash = $("teacherDashboard");
  return dash ? dash.querySelector(".tools-list") : null;
}

function groupButtons(list) {
  const out = {};
  list.querySelectorAll(".tool-item[data-page]").forEach(b => {
    if (b.style.display === "none") return;
    const g = T_GROUPS.find(x => x.pages.includes(b.dataset.page));
    const id = g ? g.id : "more";
    (out[id] = out[id] || []).push(b);
  });
  T_GROUPS.forEach(g => {
    if (out[g.id]) out[g.id].sort((a, b) => g.pages.indexOf(a.dataset.page) - g.pages.indexOf(b.dataset.page));
  });
  return out;
}

function openPage(page) {
  const list = teacherList();
  const b = list && list.querySelector('[data-page="' + page + '"]');
  if (b) b.click();
}

function openGroup(group) {
  const dash = $("teacherDashboard");
  const list = teacherList();
  if (!list) return;
  const buttons = groupButtons(list)[group.id] || [];
  if (buttons.length === 1) { buttons[0].click(); return; }

  closeSheet();
  const sheet = document.createElement("div");
  sheet.id = "eaTeacherSheet";
  sheet.className = "ea-tsheet";
  const panel = add(sheet, "div", "");
  panel.className = "ea-tpanel";
  add(panel, "div", "").className = "ea-grab";
  const top = add(panel, "div", "", "display:flex;justify-content:space-between;align-items:center;margin-bottom:6px");
  add(top, "h3", group.title, "margin:0;color:#10173A");
  const x = add(top, "button", "✕", "border:0;background:#F1F3F8;color:#3A4560;border-radius:50%;width:36px;height:36px;font-size:16px");
  x.type = "button";
  x.addEventListener("click", closeSheet);
  buttons.forEach(b => {
    const c = b.cloneNode(true);       // pages open by data-page, so a copy works the same
    c.style.display = "";
    panel.appendChild(c);
  });
  sheet.addEventListener("click", e => { if (e.target === sheet) closeSheet(); });
  // Other pages stop the click, so close on finger-up instead
  panel.addEventListener("pointerup", e => {
    if (e.target.closest("[data-page]")) setTimeout(closeSheet, 120);
  });
  dash.appendChild(sheet);
}

const AV_COLOURS = ["#283593", "#C8102E", "#1A2270", "#3644B5", "#A30D25", "#4A57C9"];

function ago(t) {
  if (!t) return "";
  const m = Math.round((Date.now() - t) / 60000);
  if (m < 1) return "just now";
  if (m < 60) return m + " min ago";
  const h = Math.round(m / 60);
  if (h < 24) return h + " h ago";
  const d = Math.round(h / 24);
  return d === 1 ? "yesterday" : d + " days ago";
}

function avatar(parent, name, photo) {
  const a = add(parent, "div", photo ? "" : (name || "S").charAt(0).toUpperCase());
  a.className = "ea-av";
  if (photo) a.style.backgroundImage = "url(" + photo + ")";
  else a.style.background = AV_COLOURS[(name || "S").charCodeAt(0) % AV_COLOURS.length];
  return a;
}

function section(dash, cls, before) {
  let el = dash.querySelector("." + cls);
  if (!el) {
    el = document.createElement("div");
    el.className = cls;
    before.before(el);
  }
  el.innerHTML = "";
  return el;
}

function drawTeacherHero(dash) {
  const hero = dash.querySelector(".hero-card");
  if (!hero) return;
  const tag = hero.querySelector(".hero-tag");
  const d = new Date().toLocaleDateString("en-GB", { weekday: "short", day: "numeric", month: "short" }).toUpperCase();
  if (tag && tag.textContent !== "TODAY · " + d) tag.textContent = "TODAY · " + d;
  const h2 = hero.querySelector("h2");
  if (h2 && h2.textContent !== "Your classes at a glance") h2.textContent = "Your classes at a glance";
  let strip = hero.querySelector(".ux-strip");
  if (!strip) { strip = document.createElement("div"); strip.className = "ux-strip"; hero.appendChild(strip); }
  strip.innerHTML = "";
  const toScore = tData ? tData.writing + tData.speaking + tData.mockWriting : null;
  [[teacherBatchIds().length, "Batches"], [tData ? tData.students : "…", "Students"],
   [tData ? toScore : "…", "To score"], [tData ? tData.week : "…", "This week"]].forEach(([v, n]) => {
    const c = add(strip, "div", "");
    add(c, "b", String(v));
    add(c, "small", n);
  });
}

// The round icons ARE the menu. Batches and the score queue live in the bottom bar,
// so the round icons go straight to the pages that are not there.
const T_TABS = [
  [["teacherSubmissions", "All submissions"], ["teacherWriting", "Writing"], ["teacherSpeaking", "Speaking"],
   ["teacherMock", "Mock tests"], ["teacherListening", "Listening"], ["teacherReading", "Reading"]],
  [["teacherAssignments", "Create"], ["teacherManage", "My assignments"], ["manageMaterials", "Vocabulary & Grammar"]]
];
function firstPage(ids) {
  const list = teacherList();
  return ids.find(p => list && list.querySelector('[data-page="' + p + '"]')) || null;
}
function drawQuick(dash, before, groups, all) {
  const box = section(dash, "ux-quick", before);
  const items = [];
  const go = (label, ic, page, badge) => { if (page) items.push({ label, ic, run: () => openPage(page), badge }); };
  const toScore = tData ? tData.writing + tData.speaking + tData.mockWriting : 0;
  go("Progress", "chart", firstPage(["teacherProgress"]));
  go("Results", "bars", firstPage(T_TABS[0].map(x => x[0])), toScore);
  go("Homework", "clipboard", firstPage(T_TABS[1].map(x => x[0])));
  go("Notice", "megaphone", firstPage(["teacherNotices"]));
  const more = groups.more || [];
  if (more.length === 1) {
    const pg = more[0].dataset.page;
    go(pg === "videoLessons" ? "Videos" : (more[0].textContent.replace(/[›]/g, "").trim().split(" ").slice(-1)[0] || "More"),
      pg === "videoLessons" ? "video" : "plus", pg);
  } else if (more.length > 1) {
    const g = all.find(x => x.id === "more");
    items.push({ label: "More", ic: "plus", run: () => openGroup(g) });
  }
  box.style.gridTemplateColumns = "repeat(" + Math.min(5, items.length) + ",1fr)";
  items.forEach(it => {
    const b = add(box, "button", "");
    b.type = "button";
    b.className = "ux-q";
    const i = add(b, "i", "");
    i.innerHTML = icon(it.ic, 24);
    if (it.badge) add(i, "em", String(it.badge));
    add(b, "span", it.label);
    b.addEventListener("click", it.run);
  });
}

// Tabs on top of pages that belong together
// Teacher: Results, Homework · Student: Results + Feedback, Vocabulary + Grammar
const S_TABS = [
  [["results", "Results"], ["myFeedback", "Teacher feedback"], ["myCertificates", "Certificates"]],
  [["vocabulary", "Vocabulary"], ["grammar", "Grammar"]]
];
const isStudent = () => !!(me && me.role === "student");
function tabSets() { return teacher ? T_TABS : isStudent() ? S_TABS : null; }
function hasPage(p) {
  if (teacher) return !!firstPage([p]);
  const d = $("studentDashboard");
  return !!(d && d.querySelector('[data-page="' + p + '"]'));
}
function tpTabs(page) {
  if (!$("tpTabsCss")) {
    const st = document.createElement("style");
    st.id = "tpTabsCss";
    st.textContent = `
.tp-tabs{display:flex;gap:8px;overflow-x:auto;margin:0 0 14px;padding:4px;background:#ECEEFB;border-radius:14px;scrollbar-width:none}
.tp-tabs::-webkit-scrollbar{display:none}
.tp-tabs button{flex:none;border:0;background:none;color:#283593;font-weight:700;font-size:14px;padding:10px 14px;border-radius:10px;cursor:pointer;white-space:nowrap}
.tp-tabs button.on{background:#283593;color:#fff;box-shadow:0 4px 12px rgba(26,34,112,.2)}`;
    document.head.appendChild(st);
  }
  const pc = $("pageContent");
  let bar = $("tpTabs");
  const sets = tabSets();
  const set = sets && page ? sets.find(t => t.some(([p]) => p === page)) : null;
  const list = set ? set.filter(([p]) => hasPage(p)) : [];
  if (list.length < 2 || !pc) { if (bar) bar.style.display = "none"; return; }
  if (!bar) { bar = document.createElement("div"); bar.id = "tpTabs"; bar.className = "tp-tabs"; }
  if (bar.nextElementSibling !== pc) pc.before(bar);
  bar.style.display = "";
  const key = list.map(x => x[0]).join(",");
  if (bar.dataset.key !== key) {         // build once; a rebuild mid-tap would lose the click
    bar.dataset.key = key;
    bar.innerHTML = "";
    list.forEach(([p, label]) => {
      const b = add(bar, "button", label);
      b.type = "button";
      b.dataset.page = p;
    });
  }
  bar.querySelectorAll("button").forEach(b => b.classList.toggle("on", b.dataset.page === page));
  const on = bar.querySelector(".on");
  if (on) on.scrollIntoView({ block: "nearest", inline: "center" });
}
// Leaving a page: any tap on the dashboard, the bottom bar or Back hides the tabs
window.addEventListener("pointerdown", e => {
  if (!tabSets()) return;
  if (e.target.closest("#teacherDashboard, #studentDashboard, #bottomNav, #backBtn")) tpTabs(null);
  // some pages stop their click, so set the tabs on finger-down too
  const b = e.target.closest("[data-page]");
  if (b && tabSets().some(t => t.some(([p]) => p === b.dataset.page))) tpTabs(b.dataset.page);
}, true);
window.addEventListener("click", e => {
  if (!tabSets()) return;
  const b = e.target.closest("[data-page]");
  if (b) { const page = b.dataset.page; setTimeout(() => tpTabs(page), 0); }
  else if (e.target.closest("#backBtn")) tpTabs(null);
}, true);

function drawActivity(two) {
  const box = add(two, "div", "");
  box.className = "ea-box";
  const h = add(box, "div", "");
  h.className = "ea-box-h";
  add(h, "h3", "Recent Activity");
  const all = add(h, "button", "View all");
  all.type = "button";
  all.addEventListener("click", () => openPage("teacherSubmissions"));
  if (!tData) { add(box, "div", "Loading...").className = "ea-empty"; return; }
  if (!tData.recent.length) { add(box, "div", "No student activity yet.").className = "ea-empty"; return; }
  const NAMES = { listening: "Listening", reading: "Reading", writing: "Writing", speaking: "Speaking" };
  const PAGES = { listening: "teacherListening", reading: "teacherReading", writing: "teacherWriting", speaking: "teacherSpeaking" };
  tData.recent.forEach(a => {
    const r = add(box, "button", "");
    r.type = "button";
    r.className = "ea-row";
    avatar(r, a.studentName, tData.photos[a.studentId]);
    const t = add(r, "div", "");
    t.className = "ea-rt";
    const verb = a.skill === "writing" || a.skill === "speaking" ? " submitted " : " finished ";
    add(t, "b", (a.studentName || "Student").split(" ")[0] + verb + (NAMES[a.skill] || "practice"));
    add(t, "small", a.practiceTitle || (NAMES[a.skill] || "") + " practice");
    const rr = add(r, "div", "");
    rr.className = "ea-rr";
    let text, colour;
    if (a.band != null && (a.skill === "listening" || a.skill === "reading")) { text = "● Band " + fmt(a.band); colour = "#2B7BD3"; }
    else if (a.status === "reviewed") { text = "● Scored " + fmt(a.score); colour = "#16865B"; }
    else { text = "● Waiting"; colour = "#D98C00"; }
    const pill = add(rr, "span", text);
    pill.className = "ea-pill";
    pill.style.color = colour;
    add(rr, "small", ago(a.t));
    r.addEventListener("click", () => openPage(PAGES[a.skill] || "teacherSubmissions"));
  });
}

function drawUpcoming(two) {
  const box = add(two, "div", "");
  box.className = "ea-box";
  const h = add(box, "div", "");
  h.className = "ea-box-h";
  add(h, "h3", "Upcoming");
  const all = add(h, "button", "Mock Tests");
  all.type = "button";
  all.addEventListener("click", () => openPage("teacherMock"));
  if (!tData) { add(box, "div", "Loading...").className = "ea-empty"; return; }
  if (!tData.upcoming.length) { add(box, "div", "Nothing planned for the next 7 days.").className = "ea-empty"; return; }
  tData.upcoming.slice(0, 6).forEach(u => {
    const r = add(box, "button", "");
    r.type = "button";
    r.className = "ea-row";
    const tb = add(r, "div", "");
    tb.className = "ea-time";
    tb.textContent = u.top;
    tb.appendChild(document.createElement("br"));
    tb.appendChild(document.createTextNode(u.bottom));
    const t = add(r, "div", "");
    t.className = "ea-rt";
    add(t, "b", u.title);
    add(t, "small", u.sub);
    add(r, "span", u.when).className = "ea-tag";
    r.addEventListener("click", () => openPage(u.page));
  });
}

function drawTeacherHome() {
  const dash = $("teacherDashboard");
  if (!dash || !teacher) return;
  teacherStyle();
  setGreeting();
  const list = teacherList();
  if (!list) return;
  if (!list.classList.contains("ea-hidden")) list.classList.add("ea-hidden");

  let head = list.previousElementSibling;
  while (head && !head.classList.contains("section-heading")) head = head.previousElementSibling;

  let grid = dash.querySelector(".ea-tgrid");
  if (!grid) {
    grid = document.createElement("div");
    grid.className = "ea-tgrid";
    list.before(grid);
  }
  const groups = groupButtons(list);
  const all = T_GROUPS.slice();
  if (groups.more && groups.more.length) {
    all.push({ id: "more", icon: "➕", title: "More", sub: "Other tools", tint: "#F1F3F8", ink: "#3A4560" });
  }
  const toScore = tData ? tData.writing + tData.speaking + tData.mockWriting : 0;
  const sig = all.map(g => g.id + ":" + (groups[g.id] || []).length).join(",") + "|" + (tData ? tData.stamp : "");
  if (grid.dataset.sig === sig) return;
  grid.dataset.sig = sig;

  // Hero, round menu, then activity + upcoming. The old menu cards are hidden.
  const anchor = head || grid;
  if (head) head.style.display = "none";
  grid.style.display = "none";
  drawTeacherHero(dash);
  drawQuick(dash, anchor, groups, all);
  const two = section(dash, "ea-two", anchor);
  drawActivity(two);
  drawUpcoming(two);
}

function teacherBatchIds() {
  return (Array.isArray(teacher.assignedBatches) ? teacher.assignedBatches : [])
    .map(x => typeof x === "string" ? x : x && x.id).filter(Boolean);
}

async function loadTeacherData() {
  const ids = teacherBatchIds();
  const today = localToday();
  const weekAgo = Date.now() - 7 * 864e5;
  const monthAgo = Date.now() - 30 * 864e5;
  const out = { students: 0, newStudents: 0, writing: 0, speaking: 0, mockWriting: 0, week: 0, avgBand: null,
    recent: [], upcoming: [], photos: {}, stamp: Date.now() };
  const bands = [];
  const attempts = [];
  const batchName = {};

  const moduleOf = {};      // student → "general" / "academic" (for the Reading band table)
  await Promise.all(ids.map(async id => {
    let batchModule = "";
    try {
      const b = await getDoc(doc(db, "batches", id));
      if (b.exists()) { batchName[id] = b.data().name || ""; batchModule = b.data().ieltsModule || ""; }
    } catch (e) { /* ignore */ }
    try {
      const s = await getDocs(query(collection(db, "users"), where("role", "==", "student"), where("batchId", "==", id)));
      s.forEach(d => {
        const u = d.data();
        if (u.status !== "active") return;
        out.students++;
        moduleOf[d.id] = u.ieltsModule === "general" || u.ieltsModule === "academic" ? u.ieltsModule : batchModule;
        if (toMillis(u.createdAt) >= weekAgo) out.newStudents++;
        if (u.photo) out.photos[d.id] = u.photo;
      });
    } catch (e) { /* ignore */ }
    try {
      const s = await batchWork("practiceAttempts", id);    // waiting + last 31 days only
      s.forEach(d => {
        const a = d.data();
        const t = toMillis(a.submittedAt);
        if (t >= weekAgo) out.week++;
        if (a.status === "submitted" && a.skill === "writing") out.writing++;
        if (a.status === "submitted" && a.skill === "speaking") out.speaking++;
        let band = null;
        if (a.skill === "listening" || a.skill === "reading") {
          try {
            const j = JSON.parse(a.answerText || "{}");
            band = j.correct === null ? null : bandFrom(Number(j.correct) || 0, Number(j.total) || 0,
              a.skill === "listening" ? "listening" : (moduleOf[a.studentId] === "general" ? "general" : "academic"));
          } catch (e) { band = null; }
        }
        attempts.push({ t, band, skill: a.skill, status: a.status, score: a.score, studentId: a.studentId,
          studentName: a.studentName, practiceTitle: a.practiceTitle });
        if (t < monthAgo) return;
        if (a.status === "reviewed" && typeof a.score === "number") bands.push(a.score);
        else if (band != null) bands.push(band);
      });
    } catch (e) { /* ignore */ }
    try {
      const m = await getDocs(query(collection(db, "mockResults"), where("batchId", "==", id)));
      m.forEach(d => { const r = d.data(); if (r.stage === "done" && r.writing && r.writingBand == null) out.mockWriting++; });
    } catch (e) { /* ignore */ }
    try {
      const a = await getDocs(query(collection(db, "assignments"), where("batchId", "==", id)));
      a.forEach(d => {
        const x = d.data();
        if (typeof x.dueDate !== "string" || x.dueDate < today) return;
        const days = Math.round((new Date(x.dueDate + "T00:00") - new Date(today + "T00:00")) / 864e5);
        if (days > 7) return;
        const dt = new Date(x.dueDate + "T00:00");
        out.upcoming.push({
          sort: x.dueDate + " 23:59", top: String(dt.getDate()),
          bottom: dt.toLocaleDateString("en-GB", { month: "short" }).toUpperCase(),
          title: "Homework due: " + (x.title || "Homework"), sub: batchName[id] || "My batch",
          when: days === 0 ? "Due today" : days === 1 ? "Tomorrow" : "In " + days + " days", page: "teacherManage"
        });
      });
    } catch (e) { /* ignore */ }
  }));

  try {
    const sp = await getDocs(query(collection(db, "mockResults"), where("speakingExaminerId", "==", teacher.uid)));
    sp.forEach(d => {
      const r = d.data();
      if (!r.speakingDate || r.speakingDate < today || r.speakingBand != null) return;
      const days = Math.round((new Date(r.speakingDate + "T00:00") - new Date(today + "T00:00")) / 864e5);
      if (days > 7) return;
      let when = days === 0 ? "Today" : days === 1 ? "Tomorrow" : "In " + days + " days";
      if (days === 0 && r.slotTime) {
        const mins = Math.round((new Date(r.speakingDate + "T" + r.slotTime) - Date.now()) / 60000);
        when = mins > 0 ? (mins < 60 ? "In " + mins + " min" : "In " + Math.round(mins / 60) + " h") : (mins > -45 ? "Now" : "Today");
      }
      const [hh, mm] = (r.slotTime || "00:00").split(":").map(Number);
      out.upcoming.push({
        sort: r.speakingDate + " " + (r.slotTime || "00:00"),
        top: String(hh % 12 || 12).padStart(2, "0") + ":" + String(mm).padStart(2, "0"), bottom: hh < 12 ? "AM" : "PM",
        title: "Mock Speaking – " + (r.studentName || "Student"),
        sub: (r.sessionTitle || "Mock Test") + (days ? " · " + r.speakingDate : ""), when, page: "teacherMock"
      });
    });
  } catch (e) { /* ignore */ }

  out.upcoming.sort((a, b) => a.sort.localeCompare(b.sort));
  attempts.sort((a, b) => b.t - a.t);
  out.recent = attempts.slice(0, 5);
  out.avgBand = bands.length ? round(bands.reduce((s, b) => s + b, 0) / bands.length) : null;
  return out;
}

const teacherObserver = new MutationObserver(() => {
  if (teacher) drawTeacherHome();
});

// teacher home numbers are kept 10 minutes (a mark or homework change reads again)
let tStale = false;
window.addEventListener("ea-wrote", e => {
  if (["practiceAttempts", "submissions", "mockResults", "users", "assignments"].includes(e.detail && e.detail.col)) tStale = true;
});
async function refreshTeacher() {
  if (!teacher) return;
  if (tData && !tStale && Date.now() - tData.stamp < 10 * 60000) { drawTeacherHome(); return; }
  tStale = false;
  try {
    tData = await loadTeacherData();
  } catch (e) {
    console.error("Teacher data error:", e);
  }
  drawTeacherHome();
}

onAuthStateChanged(auth, async user => {
  teacher = null;
  tData = null;
  closeSheet();
  if (!user) return;
  try {
    const snap = await getDoc(doc(db, "users", user.uid));
    const p = snap.exists() ? snap.data() : null;
    if (!p || p.role !== "teacher" || p.status !== "active") return;
    teacher = { ...p, uid: user.uid };
    const dash = $("teacherDashboard");
    if (dash) teacherObserver.observe(dash, { childList: true, subtree: true });
    drawTeacherHome();
    refreshTeacher();
  } catch (e) {
    console.error("Teacher home error:", e);
  }
});

// Opening a tool from the menu sheet closes the sheet;
// coming back Home refreshes the numbers.
document.addEventListener("click", event => {
  if (event.target.closest("#eaTeacherSheet [data-page]")) setTimeout(closeSheet, 0);
  if (teacher && (event.target.closest("#backBtn") || event.target.closest('[data-page="dashboard"]'))) {
    setTimeout(refreshTeacher, 300);
  }
}, true);


// =====================================================
// ADMIN: keep each batch's teacher names up to date
// (students see their teacher's name in My Profile)
// =====================================================
async function syncTeacherNames() {
  try {
    const [teachers, batches] = await Promise.all([
      getDocs(query(collection(db, "users"), where("role", "==", "teacher"))),
      getDocs(collection(db, "batches"))
    ]);
    const map = {};
    teachers.forEach(d => {
      const t = d.data();
      if (t.status === "blocked" || t.status === "inactive") return;
      (Array.isArray(t.assignedBatches) ? t.assignedBatches : []).forEach(x => {
        const id = typeof x === "string" ? x : x && x.id;
        if (!id) return;
        (map[id] = map[id] || {})[d.id] = t.name || t.email || "Teacher";
      });
    });
    const jobs = [];
    batches.forEach(d => {
      const want = map[d.id] || {};
      const have = d.data().teacherNames || {};
      if (JSON.stringify(want) !== JSON.stringify(have)) {
        jobs.push(updateRaw(doc(db, "batches", d.id), { teacherNames: want }));
      }
    });
    await Promise.all(jobs);
  } catch (e) {
    console.warn("Teacher name sync:", e);
  }
}

onAuthStateChanged(auth, async user => {
  if (!user) return;
  try {
    const snap = await getDoc(doc(db, "users", user.uid));
    const p = snap.exists() ? snap.data() : null;
    if (p && p.role === "admin") syncTeacherNames();
  } catch (e) { /* ignore */ }
});

// After the Admin saves a teacher's batches, sync again
document.addEventListener("click", event => {
  const b = event.target.closest("button");
  if (b && /Save Batch Assignments/i.test(b.textContent || "")) setTimeout(syncTeacherNames, 2500);
}, true);

// =====================================================
// PHONE BACK BUTTON
// - Back on a page (Listening, Profile, …) returns to the
//   dashboard instead of closing the app / Chrome tab.
// - Back while a menu sheet or pop-up is open closes it.
// - Back during a running test asks first.
// - On the dashboard: "Press back again to exit".
// =====================================================

(function () {
  const content = () => $("contentSection");
  const onPage = () => { const c = content(); return !!c && !c.classList.contains("hidden"); };
  const loggedIn = () => !!auth.currentUser;
  let skipNext = false;
  let exitArmed = 0;

  function push(tag) {
    try { history.pushState({ ea: tag }, ""); } catch (e) { /* ignore */ }
  }

  // Keep one "page" step in the history while a page is open
  function sync() {
    const st = history.state && history.state.ea;
    if (onPage() && st !== "page") push("page");
    else if (!onPage() && st === "page") { skipNext = true; history.back(); }
  }

  function toast(text) {
    const t = document.createElement("div");
    t.textContent = text;
    t.style.cssText = "position:fixed;left:50%;bottom:96px;transform:translateX(-50%);z-index:10001;padding:10px 16px;" +
      "border-radius:20px;background:#111A30;color:#fff;font-size:13px;font-weight:bold;box-shadow:0 6px 18px rgba(0,0,0,.3)";
    document.body.appendChild(t);
    setTimeout(() => t.remove(), 1800);
  }

  // Pop-ups that Back should close (menu sheet, notice, report form…)
  function closeTopLayer() {
    if (document.querySelector("[data-ea-lock]")) return true;     // a pop-up that must stay (forced app update)
    const sheet = $("eaTeacherSheet");
    if (sheet) { sheet.remove(); return true; }
    const side = $("eamSide");
    if (side && side.classList.contains("open")) {
      side.classList.remove("open");
      const shade = $("eamShade");
      if (shade) shade.classList.remove("open");
      return true;
    }
    const layers = [...document.body.children].filter(el => {
      if (el.id === "eaBugBtn" || el.id === "eamSide" || el.id === "eamShade" || el.id === "eaSplash" || el.id === "eaWatermark") return false;
      const cs = getComputedStyle(el);
      return cs.position === "fixed" && Number(cs.zIndex) >= 9000 && el.offsetWidth > window.innerWidth * 0.8 &&
        el.offsetHeight > window.innerHeight * 0.5;
    });
    const top = layers[layers.length - 1];
    if (top) { top.remove(); return true; }
    return false;
  }

  // Pages opened one after another (tabs like All tests → Mock tests →
  // Listening): Back goes to the one before, not straight to the dashboard.
  let curPage = "";
  let trail = [];
  let replaying = false;
  window.addEventListener("click", e => {
    const b = e.target.closest && e.target.closest("[data-page]");
    if (!b) return;
    const pg = b.dataset.page;
    if (pg === "eamMenu") return;                       // opens the side menu, not a page
    if (!pg || pg === "dashboard") { trail = []; curPage = ""; return; }
    if (replaying) { curPage = pg; return; }
    if (onPage() && curPage && curPage !== pg) {
      trail.push(curPage);
      if (trail.length > 30) trail.shift();
    } else if (!onPage()) trail = [];
    curPage = pg;
  }, true);
  window.addEventListener("click", e => {
    if (e.target.closest && e.target.closest("#backBtn")) { trail = []; curPage = ""; }
  }, true);
  function pageBack() {
    while (trail.length) {
      const pg = trail.pop();
      const all = [...document.querySelectorAll('[data-page="' + pg + '"]')];
      const btn = all.find(b => b.offsetParent !== null) || all[0];
      if (!btn) continue;
      replaying = true;
      try { btn.click(); } finally { replaying = false; }
      return true;
    }
    return false;
  }

  // visible "← Back…" / "← All videos" style button inside the open page
  function innerBack() {
    const page = $("pageContent");
    if (!page) return null;
    const list = [...page.querySelectorAll("button, a")].filter(b => {
      const t = (b.textContent || "").trim();
      if (!/^(←|⬅)/.test(t) || /^(←|⬅)\s*prev/i.test(t)) return false;
      if (b.disabled || b.id === "backBtn") return false;
      return b.offsetParent !== null || getComputedStyle(b).position === "fixed";
    });
    return list[0] || null;
  }

  function testRunning() {
    const page = $("pageContent");
    if (!page) return false;
    return /⏱\s*\d+:\d\d/.test(page.textContent || "");
  }

  window.addEventListener("popstate", () => {
    if (skipNext) { skipNext = false; return; }
    if (!loggedIn()) return;

    // an open "Are you sure?" box of the app closes first (as Cancel)
    if (window.eaDialogClose && window.eaDialogClose()) { push(onPage() ? "page" : "home"); return; }
    if (closeTopLayer()) { push(onPage() ? "page" : "home"); return; }

    if (onPage()) {
      if (testRunning()) {
        // ask first; stay on the test page while the box is open
        push("page");
        const ask = window.eaConfirm
          ? window.eaConfirm("Leave this test? The timer keeps running and your answers stay saved on this phone.")
          : Promise.resolve(confirm("Leave this test? The timer keeps running and your answers stay saved on this phone."));
        ask.then(ok => {
          if (!ok || !onPage()) return;
          const skip = on => { if (window.eaConfirmSkipOnce) window.eaConfirmSkipOnce(on); };
          skip(true);                     // the test's own Back button must not ask a second time
          try {
            const inner = innerBack();
            if (inner) inner.click();
            else if (!pageBack()) {
              const back = $("backBtn");
              if (back) back.click();
            }
          } finally { skip(false); }
        });
        return;
      }
      // a "← Back to …" button on the page goes one step back first
      // (test → test list); only then the whole page closes
      const inner = innerBack();
      if (inner) { inner.click(); push("page"); return; }
      if (pageBack()) { push("page"); return; }
      const back = $("backBtn");
      if (back) back.click();
      return;
    }

    // On the dashboard
    if (Date.now() - exitArmed < 2000) {                                // second Back → leave
      if (window.eaNative && window.eaNative.exitApp) window.eaNative.exitApp();
      else history.back();
      return;
    }
    exitArmed = Date.now();
    toast("Press back again to exit");
    push("home");
  });

  // Start with a "home" step so the first Back stays in the app
  function arm() {
    if (!loggedIn()) return;
    const st = history.state && history.state.ea;
    if (!st) push("home");
  }

  const obs = new MutationObserver(() => { if (loggedIn()) sync(); });
  function watch() {
    const c = content();
    if (c) obs.observe(c, { attributes: true, attributeFilter: ["class"] });
    else setTimeout(watch, 500);
  }
  watch();
  onAuthStateChanged(auth, user => { if (user) setTimeout(arm, 300); });
})();

// =====================================================
// STUDENT PROFILES FOR TEACHERS AND ADMIN (read only)
// - Teacher: students of their own batches
// - Admin: every student
// Photo, contact (with Call / WhatsApp), class, band
// progress and Mock Test results.
// =====================================================

let viewer = null;          // the teacher or admin who is looking
let batchCache = null;

async function loadViewer() {
  const user = auth.currentUser;
  if (!user) throw new Error("Please login again.");
  const snap = await getDoc(doc(db, "users", user.uid));
  const p = snap.exists() ? snap.data() : null;
  if (!p || (p.role !== "teacher" && p.role !== "admin")) throw new Error("Only teachers and admin can see this.");
  viewer = { ...p, uid: user.uid };
  return viewer;
}

async function allBatches() {
  if (batchCache) return batchCache;
  const out = {};
  try {
    const s = await getDocs(collection(db, "batches"));
    s.forEach(d => { out[d.id] = { id: d.id, ...d.data() }; });
  } catch (e) { /* ignore */ }
  batchCache = out;
  return out;
}

function courseOf(st, batches) {
  if (st.ieltsModule === "academic" || st.ieltsModule === "general" || st.ieltsModule === "spoken") return st.ieltsModule;
  const b = st.batchId && batches[st.batchId];
  const c = b ? b.ieltsModule : "";
  return c === "spoken" || c === "general" ? c : "academic";
}

function bdPhone(phone) {
  let d = String(phone || "").replace(/[^0-9]/g, "");
  if (d.startsWith("0")) d = "88" + d;          // 017… → 88017…
  return d;
}

async function openStudentList(filterText = "") {
  showContent();
  const content = $("pageContent");
  content.innerHTML = "";
  const wrap = add(content, "div", "", "padding:5px");
  add(wrap, "h2", "Student Profiles", "margin:0 0 4px;color:#10173A");
  const note = add(wrap, "p", "Loading students...", MUTED);

  let students = [];
  let batches = {};
  try {
    await loadViewer();
    batches = await allBatches();
    if (viewer.role === "admin") {
      const s = await getDocs(query(collection(db, "users"), where("role", "==", "student")));
      s.forEach(d => students.push({ uid: d.id, ...d.data() }));
    } else {
      const ids = (Array.isArray(viewer.assignedBatches) ? viewer.assignedBatches : [])
        .map(x => typeof x === "string" ? x : x && x.id).filter(Boolean);
      await Promise.all(ids.map(async id => {
        const s = await getDocs(query(collection(db, "users"), where("role", "==", "student"), where("batchId", "==", id)));
        s.forEach(d => students.push({ uid: d.id, ...d.data() }));
      }));
    }
  } catch (e) {
    note.textContent = "Unable to load: " + e.message;
    note.style.color = "#C0392B";
    return;
  }
  students.sort((a, b) => (a.name || "").localeCompare(b.name || ""));
  note.textContent = viewer.role === "admin"
    ? "All students. Tap a name to see the profile."
    : "Students of your batches. Tap a name to see the profile.";

  const bar = add(wrap, "div", "", "display:flex;gap:8px;margin:10px 0");
  const search = document.createElement("input");
  search.type = "search";
  search.placeholder = "Search name, email or phone";
  search.value = filterText;
  search.style.cssText = "flex:1;padding:12px;border:1px solid #DDE1EE;border-radius:12px;font-size:14px;min-width:0";
  bar.appendChild(search);
  const pick = document.createElement("select");
  pick.style.cssText = "max-width:42%;padding:10px;border:1px solid #DDE1EE;border-radius:12px";
  const optAll = document.createElement("option");
  optAll.value = ""; optAll.textContent = "All batches";
  pick.appendChild(optAll);
  [...new Set(students.map(s => s.batchId).filter(Boolean))].forEach(id => {
    const o = document.createElement("option");
    o.value = id; o.textContent = (batches[id] && batches[id].name) || "Batch";
    pick.appendChild(o);
  });
  bar.appendChild(pick);

  const count = add(wrap, "p", "", MUTED + ";margin:0 0 6px");
  const list = add(wrap, "div", "", "background:#fff;border:1px solid #E7E9F4;border-radius:16px;padding:4px 12px");

  const STATUS = { active: ["Active", "#1E7A55"], pending: ["Pending", "#B26A00"], rejected: ["Rejected", "#C8102E"], blocked: ["Blocked", "#C8102E"] };
  function draw() {
    const t = search.value.trim().toLowerCase();
    const shown = students.filter(s => (!pick.value || s.batchId === pick.value) &&
      (!t || [s.name, s.email, s.phone].some(v => String(v || "").toLowerCase().includes(t))));
    count.textContent = shown.length + " student" + (shown.length === 1 ? "" : "s");
    list.innerHTML = "";
    if (!shown.length) { add(list, "p", "No students found.", MUTED + ";padding:12px 0"); return; }
    shown.forEach(st => {
      const r = add(list, "button", "", "display:flex;align-items:center;gap:12px;width:100%;padding:11px 0;border:0;" +
        "border-top:1px solid #F0F2F7;background:none;text-align:left;color:#10173A;-webkit-tap-highlight-color:transparent");
      const av = add(r, "div", st.photo ? "" : (st.name || "S").charAt(0).toUpperCase(),
        "width:44px;height:44px;border-radius:50%;flex:none;display:grid;place-items:center;color:#fff;font-weight:bold;" +
        "background-size:cover;background-position:center");
      if (st.photo) av.style.backgroundImage = "url(" + st.photo + ")";
      else av.style.background = ["#283593", "#C8102E", "#1A2270", "#3644B5"][(st.name || "S").charCodeAt(0) % 4];
      const tx = add(r, "div", "", "flex:1;min-width:0");
      add(tx, "div", st.name || "Student", "font-weight:bold;font-size:14px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis");
      add(tx, "div", ((batches[st.batchId] && batches[st.batchId].name) || st.batchName || "No batch") + " · " +
        (COURSE_TEXT[courseOf(st, batches)] || ""), "font-size:12px;color:#8992A5;white-space:nowrap;overflow:hidden;text-overflow:ellipsis");
      const stt = STATUS[st.status] || [st.status || "", "#8992A5"];
      add(r, "span", stt[0], "font-size:12px;font-weight:bold;color:" + stt[1]);
      const arrow = add(r, "span", "", "color:#B6BCD3;line-height:0");
      arrow.innerHTML = icon("arrow", 18);
      r.addEventListener("click", () => openStudentView(st, batches, search.value));
    });
    if (list.firstElementChild) list.firstElementChild.style.borderTop = "0";
  }
  search.addEventListener("input", draw);
  pick.addEventListener("change", draw);
  draw();
}

// Also used by My Batches (teacher-app.js) with its own Back button
window.eaOpenStudentView = async (st, batches, onBack, backText) => {
  if (!viewer) await loadViewer();
  return openStudentView(st, batches, "", onBack, backText);
};

async function openStudentView(st, batches, backFilter, onBack, backText) {
  showContent();
  const content = $("pageContent");
  content.innerHTML = "";
  window.scrollTo(0, 0);
  const wrap = add(content, "div", "", "padding:5px");
  const back = add(wrap, "button", "", "display:inline-flex;align-items:center;gap:4px;border:0;background:#ECEEFB;color:#283593;" +
    "padding:9px 14px 9px 10px;border-radius:20px;font-weight:bold;font-size:13px;margin-bottom:12px");
  back.type = "button";
  back.innerHTML = '<span style="display:inline-block;transform:rotate(180deg);line-height:0">' + icon("arrow", 16, 2.5) + "</span> ";
  back.appendChild(document.createTextNode(backText || "All students"));
  back.addEventListener("click", () => onBack ? onBack() : openStudentList(backFilter || ""));

  const crs = courseOf(st, batches);
  const spoken = crs === "spoken";

  // ---------- header
  const head = add(wrap, "div", "",
    "padding:20px 16px;border-radius:20px;color:#fff;display:flex;gap:14px;align-items:center;" +
    "background:radial-gradient(circle at 100% 0,rgba(200,16,46,.5),transparent 45%),linear-gradient(135deg,#1A2270,#283593 65%,#3644B5)");
  const pic = add(head, "div", st.photo ? "" : (st.name || "S").charAt(0).toUpperCase(),
    "width:78px;height:78px;border-radius:50%;flex:none;background:#ECEEFB;color:#283593;display:grid;place-items:center;" +
    "font-size:30px;font-weight:bold;background-size:cover;background-position:center;border:3px solid #fff");
  if (st.photo) pic.style.backgroundImage = "url(" + st.photo + ")";
  const info = add(head, "div", "", "min-width:0");
  add(info, "h2", st.name || "Student", "margin:0 0 4px;font-size:20px;color:#fff");
  add(info, "p", st.email || "", "margin:0 0 4px;font-size:12px;color:#C9CEF0;word-break:break-all");
  add(info, "span", st.status === "active" ? "Active student" : (st.status || "pending"),
    "display:inline-block;margin-top:4px;padding:4px 10px;border-radius:12px;background:rgba(255,255,255,.16);font-size:12px;font-weight:bold");

  const rep = add(wrap, "button", "📄 Report card", "display:flex;align-items:center;justify-content:center;gap:8px;width:100%;margin:10px 0 0;padding:13px;border:0;border-radius:14px;" +
    "background:linear-gradient(135deg,#C8102E,#A30D25);color:#fff;font-weight:800;font-size:15px;box-shadow:0 8px 18px rgba(200,16,46,.25);margin:12px 0 0");
  rep.type = "button";
  rep.addEventListener("click", () => window.eaOpenReport && window.eaOpenReport(st, { role: viewer && viewer.role === "teacher" ? "teacher" : "admin" }));
  if (viewer && viewer.role === "admin" && window.eaAccountTools) window.eaAccountTools(wrap, st);   // Block / Delete

  // ---------- contact
  const ct = add(wrap, "div", "", CARD);
  add(ct, "h3", "Contact", "margin:0 0 6px");
  const row = (ic, k, v) => {
    const r = add(ct, "div", "", "display:flex;gap:10px;align-items:center;padding:9px 0;border-top:1px solid #EEF1F6;font-size:14px");
    const i = add(r, "span", "", "color:#283593;line-height:0;flex:none");
    i.innerHTML = icon(ic, 18);
    const c = add(r, "div", "", "min-width:0");
    add(c, "div", k, "font-size:12px;color:#65718A");
    add(c, "div", v || "Not added yet", "font-weight:bold;word-break:break-word;color:" + (v ? "#10173A" : "#A0A8BA"));
  };
  row("phone", "Phone", st.phone);
  row("pin", "Address", st.address);
  if (st.phone) {
    const btns = add(ct, "div", "", "display:flex;gap:8px;margin-top:8px");
    const call = add(btns, "a", "📞 Call", "flex:1;text-align:center;padding:11px;border-radius:12px;background:#283593;color:#fff;font-weight:bold;text-decoration:none");
    call.href = "tel:" + st.phone.replace(/\s/g, "");
    const wa = add(btns, "a", "💬 WhatsApp", "flex:1;text-align:center;padding:11px;border-radius:12px;background:#1E9E57;color:#fff;font-weight:bold;text-decoration:none");
    wa.href = "https://wa.me/" + bdPhone(st.phone);
    wa.target = "_blank";
    wa.rel = "noopener";
  }

  // ---------- class
  const cls = add(wrap, "div", "", CARD);
  add(cls, "h3", "Class", "margin:0 0 6px");
  const line = (k, v) => {
    const r = add(cls, "div", "", "display:flex;justify-content:space-between;gap:10px;padding:8px 0;border-top:1px solid #EEF1F6;font-size:14px");
    add(r, "span", k, "color:#65718A");
    add(r, "strong", v, "text-align:right");
  };
  line("Course", COURSE_TEXT[crs] || "–");
  const b = st.batchId && batches[st.batchId];
  line("Batch", (b && b.name) || st.batchName || "Not assigned");
  const tn = b && b.teacherNames ? Object.values(b.teacherNames).filter(Boolean) : [];
  line("Teacher", tn.length ? tn.join(", ") : "–");
  const joined = toMillis(st.createdAt);
  if (joined) line("Joined", new Date(joined).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" }));
  if (st.targetBand) line("Target band", fmt(st.targetBand));

  // ---------- progress
  const pc = add(wrap, "div", "", CARD);
  add(pc, "h3", spoken ? "Practice" : "Band progress", "margin:0 0 6px");
  const wait = add(pc, "p", "Loading...", MUTED);
  let prog;
  try {
    prog = await progressOf(st.uid, crs, viewer && viewer.role === "teacher" ? st.batchId : null);
  } catch (e) {
    wait.textContent = "Unable to load: " + e.message;
    return;
  }
  wait.remove();

  if (spoken) {
    add(pc, "p", "Communication practice done: " + (prog.counts.speaking || 0), "margin:4px 0;font-size:14px");
    add(pc, "p", "Practice this week: " + (prog.week || 0), "margin:4px 0;font-size:14px");
    if (prog.speaking.length) add(pc, "p", "Latest teacher score: " + fmt(latest(prog.speaking)), "margin:4px 0;font-size:14px");
    return;
  }

  const est = estimate(prog);
  const top = add(pc, "div", "", "display:flex;gap:10px;margin-bottom:12px");
  [[fmt(est.band) + (est.band != null && !est.complete ? "*" : ""), "Estimated now", "#ECEEFB"],
   [st.targetBand ? fmt(st.targetBand) : "–", "Target", "#FDE8EB"],
   [String(prog.week || 0), "This week", "#F1F3F8"]].forEach(([v, k, bg]) => {
    const x = add(top, "div", "", "flex:1;padding:12px 6px;border-radius:14px;text-align:center;background:" + bg);
    add(x, "div", v, "font-size:24px;font-weight:bold;color:#10173A");
    add(x, "div", k, "font-size:12px;font-weight:bold;color:#3A4560");
  });

  const grid = add(pc, "div", "", "display:grid;grid-template-columns:1fr 1fr;gap:10px");
  SKILLS.forEach(([k, , name]) => {
    const list = prog[k];
    const tile = add(grid, "div", "", "padding:12px;border:1px solid #E7E9F4;border-radius:14px");
    const r = add(tile, "div", "", "display:flex;justify-content:space-between;align-items:center");
    const nm = add(r, "span", "", "display:flex;align-items:center;gap:6px;font-size:13px;font-weight:bold;color:#283593");
    nm.innerHTML = iconFor(k, 16);
    add(nm, "span", name, "color:#10173A");
    add(r, "strong", fmt(latest(list)), "font-size:20px;color:#283593");
    sparkline(tile, list);
    add(tile, "div", (list.length ? "Best " + fmt(best(list)) + " · " : "") + (prog.counts[k] || 0) + " practice",
      "font-size:12px;color:#65718A;margin-top:4px");
  });

  const mc = add(wrap, "div", "", CARD);
  add(mc, "h3", "Mock Tests", "margin:0 0 6px");
  if (!prog.mocks.length) add(mc, "p", "No Mock Test yet.", MUTED);
  prog.mocks.forEach(m => {
    const r = add(mc, "div", "", "padding:10px 0;border-top:1px solid #EEF1F6");
    const t2 = add(r, "div", "", "display:flex;justify-content:space-between;gap:8px");
    add(t2, "strong", m.title, "font-size:14px");
    add(t2, "span", m.overall != null ? "Overall " + fmt(m.overall) : (m.stage === "done" ? "Waiting for scores" : "Registered"),
      "font-size:12px;font-weight:bold;color:" + (m.overall != null ? "#1E7A55" : "#B26A00"));
    add(r, "div", (m.date ? m.date + " · " : "") + "L " + fmt(m.L) + " · R " + fmt(m.R) + " · W " + fmt(m.W) + " · S " + fmt(m.S),
      MUTED + ";font-size:12px;margin-top:4px");
  });
}

// Buttons: Teacher → "My Students" menu, Admin → "People" tiles
function addProfileButtons() {
  const tList = document.querySelector("#teacherDashboard .tools-list");
  if (tList && !tList.querySelector('[data-page="teacherProfiles"]')) {
    const b = document.createElement("button");
    b.className = "tool-item";
    b.dataset.page = "teacherProfiles";
    b.innerHTML = "🪪 <span>Student Profiles</span> ›";
    tList.appendChild(b);
  }
  const people = document.getElementById("eaPeopleTiles");
  if (people && !document.querySelector('[data-page="adminProfiles"]')) {
    const b = document.createElement("button");
    b.className = "tool-item";
    b.dataset.page = "adminProfiles";
    b.innerHTML = "🪪 <span>Student Profiles</span> ›";
    const students = people.querySelector('[data-page="adminStudents"]');
    if (students) students.after(b); else people.appendChild(b);
  }
}
addProfileButtons();
onAuthStateChanged(auth, user => { batchCache = null; viewer = null; if (user) addProfileButtons(); });

document.addEventListener("click", event => {
  const b = event.target.closest('[data-page="teacherProfiles"],[data-page="adminProfiles"]');
  if (!b) return;
  event.preventDefault();
  event.stopImmediatePropagation();
  openStudentList();
}, true);


// =====================================
// NEW STUDENT HOME (same layout as the Admin dashboard) – frame in ea-shell.js
// The daily goal and "My tests" are still drawn by their own code and
// moved into this layout (data-hx-slot), so they keep working.
// =====================================
function dial(band, target) {
  const at = (v, r) => { const a = Math.PI * (1 - Math.min(9, v) / 9); return [(175 + r * Math.cos(a)).toFixed(1), (158 - r * Math.sin(a)).toFixed(1)]; };
  let g = '<svg viewBox="0 0 350 164" aria-hidden="true"><path d="M45 158A130 130 0 0 1 305 158" fill="none" stroke="#3B469F" stroke-width="18" stroke-linecap="round"/>';
  if (band) { const [x, y] = at(band, 130); g += '<path d="M45 158A130 130 0 0 1 ' + x + " " + y + '" fill="none" stroke="#F7CD6B" stroke-width="18" stroke-linecap="round"/>'; }
  if (target) {
    const [a, b] = at(target, 114), [c, d] = at(target, 148), [e, f] = at(target, 163);
    g += '<path d="M' + a + " " + b + "L" + c + " " + d + '" stroke="#fff" stroke-width="4" stroke-linecap="round"/>' +
      '<text x="' + e + '" y="' + (Number(f) + 4) + '" text-anchor="' + (target >= 5 ? "start" : "end") + '" fill="#fff" font-size="15" font-weight="700">' + fmt(target) + "</text>";
  }
  return g + '<text x="175" y="126" text-anchor="middle" fill="#fff" font-size="66" font-weight="700">' + (band != null ? fmt(band) : "–") +
    '</text><text x="175" y="152" text-anchor="middle" fill="#D3D9FB" font-size="15">estimated band</text></svg>';
}
function ringSvg(v, low) {
  const len = 2 * Math.PI * 28.5;
  return '<svg width="64" height="64" viewBox="0 0 64 64" aria-hidden="true"><circle cx="32" cy="32" r="28.5" fill="none" style="stroke:var(--trk)" stroke-width="7"/>' +
    (v ? '<circle cx="32" cy="32" r="28.5" fill="none" style="stroke:' + (low ? "#D8374B" : "var(--blue)") + '" stroke-width="7" stroke-linecap="round" transform="rotate(-90 32 32)" stroke-dasharray="' +
      (len * v / 9).toFixed(1) + " " + len.toFixed(1) + '"/>' : "") +
    '<text x="32" y="38" text-anchor="middle" font-size="18.5" font-weight="700" fill="currentColor">' + (v != null ? fmt(v) : "–") + "</text></svg>";
}
function homeCss() {
  if (document.getElementById("shCss")) return;
  const s = document.createElement("style");
  s.id = "shCss";
  s.textContent = `
.sh-hero{background:radial-gradient(300px 230px at 100% 0,#4051D2,transparent 75%),#1B2478;color:#fff;border-radius:28px;padding:20px 16px 92px;text-align:center}
.sh-hero.sp{padding-bottom:22px}.sh-hero.sp .ah-btn{margin:14px auto 0;max-width:260px;width:100%}
.sh-hi{display:block;font-size:21px;font-weight:700;line-height:1.25}
.sh-hero p{margin:8px 0 0;font-size:14.5px;color:#D3D9FB}
.sh-hero p:empty{display:none}
.hx-root .sh-dial{display:block;width:100%;max-width:370px;margin:8px auto 0;padding:0;border:0;background:none;color:#fff;font-family:inherit}
.sh-dial svg{display:block;width:100%;height:auto;overflow:visible}
.sh-rings{display:flex;justify-content:space-between;gap:2px;margin:-90px 10px 0;padding:16px 8px;border-radius:24px;background:var(--bg);box-shadow:0 12px 28px rgba(20,28,94,.14);position:relative}
.hx-root .sh-rings button{flex:1;min-width:0;border:0;background:none;color:var(--ink);padding:0;text-align:center;font-family:inherit}
.sh-rings svg{display:block;margin:0 auto 5px;max-width:100%}
.sh-rings b{display:block;font-size:14px;font-weight:700}
.sh-rings small{display:block;font-size:13px;color:var(--mut)}
.hx-pb:has(> .sh-class){padding:12px}
.sh-class{display:flex;align-items:center;gap:13px;flex-wrap:wrap}
.sh-time{flex:none;width:70px;min-height:58px;border-radius:14px;background:#141C5E;color:#fff;display:grid;place-content:center;text-align:center;line-height:1.1}
.sh-class.live .sh-time{background:#17724B}
html.ea-dark .sh-time{background:#2B3AA0}
.sh-time b{font-size:20px}.sh-time span{font-size:13px;font-weight:700;color:#F7CD6B}
.sh-class .hx-rt{flex:1 1 0}
.sh-class .ah-btn{flex:none;padding:0 20px;font-family:inherit}
.sh-fee{padding:8px 16px 16px;margin-top:6px}.sh-fee .ah-btn{width:100%;font-family:inherit}.sh-fee .ah-t b{font-size:17px}
.sh-off{flex-basis:100%;margin:0;font-size:14px;font-weight:700;color:var(--red)}
.hx-root .ea-goal,html:not(.ea-dark) body.ea-v2 .hx-root .ea-goal{background:none!important;color:var(--ink);box-shadow:none!important;border:0!important}
.hx-root .ea-goal .ea-goal-top{display:flex;justify-content:flex-start;gap:13px;align-items:center;margin:0 0 14px}
.hx-root .ea-goal-top b{display:block;font-size:17px;color:var(--ink)}
.hx-root .ea-goal .ea-goal-top small{display:block;font-weight:400;font-size:13px;color:var(--mut)!important;letter-spacing:0;text-transform:none}
.hx-root .ea-goal button.ah-btn{width:100%;margin:0;border-radius:14px;min-height:50px;font-size:16px;font-family:inherit;background:#C41E30!important;color:#fff!important;box-shadow:none!important}
.hx-root .ea-goal .ea-goal-week{display:flex;gap:0;margin:14px 0 0}
.hx-root .ea-goal-week > div{flex:1;text-align:center}
html body .hx-root .ea-goal .ea-goal-week span,html body .hx-root .ea-goal .ea-goal-week span.on{display:grid;place-items:center;width:auto;height:34px;margin:0;background:none!important;border:0!important;color:var(--line)!important}
html body .hx-root .ea-goal .ea-goal-week span.on{color:var(--blue)!important}
.hx-root .ea-goal-week small{font-size:13px;color:var(--mut)!important}
.hx-root .ea-goal-week small.now{color:var(--ink)!important;font-weight:700}
.hx-root .ea-goal > p{margin:10px 0 0;font-size:14px;color:var(--mut)!important}
.sh-prof{background:radial-gradient(300px 230px at 100% 0,#4051D2,transparent 75%),#1B2478;color:#fff;border-radius:28px;padding:22px 16px;text-align:center}
.sh-pic{width:92px;height:92px;margin:0 auto 10px;border-radius:50%;border:4px solid #fff;background:#17724B center/cover;color:#fff;display:grid;place-items:center;font-size:32px;font-weight:700}
.sh-prof strong{display:block;font-size:23px;line-height:1.2;color:#fff}
.sh-prof p{margin:3px 0 0;font-size:14.5px;color:#D3D9FB;overflow-wrap:anywhere}
@media (min-width:900px){.sh-hero{padding-bottom:96px}.sh-rings{margin-left:auto;margin-right:auto;width:min(520px,94%)}}
`;
  document.head.appendChild(s);
}
(window.eaShellHomes = window.eaShellHomes || {}).student = async ({ L, R }) => {
  const S = await import("./ea-shell.js");
  await loadMe();
  await loadProgress(false).catch(() => null);
  try { drawHome(); } catch (e) { console.warn('old home:', e); }
  try {
    const dash = $("studentDashboard"), hero = dash && dash.querySelector(".hero-card");
    if (dash && hero && progress) drawGoal(dash, hero, course === "spoken");
    else console.warn("goal:", !!dash, !!hero, !!progress);
  } catch (e) { console.warn("goal:", e); }
  const spoken = course === "spoken";
  const p = progress || { listening: [], reading: [], writing: [], speaking: [], mocks: [], counts: {}, week: 0 };
  const est = estimate(p);
  const exists = page => !!document.querySelector('[data-page="' + page + '"]');

  homeCss();
  const next = (p.mocks || []).find(m => m.stage !== "done" && m.date && m.date >= localToday());
  const [left, cls, fee] = await Promise.all([
    import("./test-history.js").then(m => m.testsLeft()).catch(() => ({})),
    import("./classes.js").then(m => m.myNextClass()).catch(() => null),
    import("./ea-payments.js").then(m => m.myDue(me.uid)).catch(() => null)
  ]);
  const leftOf = k => left[k] && left[k].left != null ? left[k].left + " left" : ((p.counts || {})[k] || 0) + " done";

  // the band dial and one ring for each skill
  const hero = S.add(L, "section", null, "sh-hero");
  hero.setAttribute("data-ea-nodark", "");
  const first = S.firstName(me.name);
  const target = Number(me.targetBand) || 0;
  if (!spoken) {
    const gap = est.band != null && target ? target - est.band : null;
    S.add(hero, "b", "Hi " + first + (gap == null ? "" : gap <= 0 ? ", you are at your target" : gap === 0.5 ? ", half a band to go" : gap === 1 ? ", one more band to go" : ", " + fmt(gap) + " bands to go"), "sh-hi");
    const d = S.add(hero, "button", null, "sh-dial");
    d.type = "button";
    d.setAttribute("aria-label", "Estimated band " + (est.band != null ? fmt(est.band) : "not known yet") + ". Open my progress");
    d.innerHTML = dial(est.band, target);
    d.addEventListener("click", openProfile);
    S.add(hero, "p", (est.band == null ? "Take a test to see your band. " : est.complete ? "" : "From the skills you have done so far. ") +
      (target ? "" : "Set your target in Profile. ") +
      (next ? "Next mock test on " + new Date(next.date + "T00:00").toLocaleDateString("en-GB", { weekday: "long", day: "numeric", month: "long" }).replace(",", "") : ""));
    const rings = S.add(L, "div", null, "sh-rings");
    const low = Math.min(...SKILLS.map(([k]) => latest(p[k])).filter(v => v != null));
    const all = SKILLS.filter(([k]) => exists(k));
    all.forEach(([k]) => {
      const v = latest(p[k]);
      const b = S.add(rings, "button");
      b.type = "button";
      b.innerHTML = ringSvg(v, v != null && v === low && all.some(([j]) => latest(p[j]) > v));
      S.add(b, "b", k[0].toUpperCase() + k.slice(1));
      S.add(b, "small", leftOf(k));
      b.addEventListener("click", () => S.go(k));
    });
  } else {
    hero.classList.add("sp");
    S.add(hero, "b", "Hi " + first, "sh-hi");
    S.add(hero, "p", ((p.counts || {}).speaking || 0) + " speaking practices done" + (p.speaking.length ? ", last score " + fmt(latest(p.speaking)) : "") + ".");
    const g = S.add(hero, "button", "Start speaking", "ah-btn red");
    g.type = "button";
    g.addEventListener("click", () => S.go("speaking"));
  }

  // fee: 3 days before the Pay by date, until it is paid
  if (fee) {
    const c = S.add(L, "section", null, "ah-c sh-fee");
    const r = S.add(c, "div", null, "ah-row");
    S.chip(r, "wallet", "red");
    const x = S.add(r, "div", null, "ah-t wrap");
    const sum = "৳" + fee.due.toLocaleString("en-IN"), n = Math.abs(fee.days), day = n + (n === 1 ? " day" : " days");
    S.add(x, "b", fee.days < 0 ? sum + ", late by " + day : fee.days === 0 ? sum + " to pay today" : sum + " to pay in " + day);
    S.add(x, "small", "Pay by " + new Date(fee.date + "T00:00").toLocaleDateString("en-GB", { weekday: "long", day: "numeric", month: "long" }).replace(",", ""));
    const pay = S.add(c, "button", "Pay or see my payments", "ah-btn red");
    pay.type = "button";
    pay.addEventListener("click", () => S.go("myPayments"));
  }

  // next online class
  if (cls && (cls.next || cls.off)) {
    const c = S.add(S.panel(L, "calendar", cls.live ? "Class is on now" : "Next class"), "div", null, "sh-class" + (cls.live ? " live" : ""));
    if (cls.next) {
      const at = new Date(cls.next.startMs), h = at.getHours();
      const t = S.add(c, "span", null, "sh-time");
      S.add(t, "b", ((h % 12) || 12) + ":" + String(at.getMinutes()).padStart(2, "0"));
      S.add(t, "span", h < 12 ? "am" : "pm");
      const x = S.add(c, "div", null, "hx-rt");
      const n = Math.round((new Date(cls.next.date + "T00:00") - new Date(localToday() + "T00:00")) / 864e5);
      S.add(x, "b", cls.next.topic || cls.batch.name || "Class " + cls.next.n);
      S.add(x, "small", (n === 0 ? "Today" : n === 1 ? "Tomorrow" : at.toLocaleDateString("en-GB", { weekday: "long", day: "numeric", month: "long" }).replace(",", "")) + ", class " + cls.next.n + " of " + cls.total);
      if (cls.live) {
        const j = S.add(c, "button", "Join", "ah-btn red");
        j.type = "button";
        j.addEventListener("click", cls.join);
      }
    }
    if (cls.off) S.add(c, "p", cls.off.holiday ? "No class today: " + cls.off.holiday + "." : "Today's class is cancelled" + (cls.off.reason ? ": " + cls.off.reason : "") + ".", "sh-off");
  }

  // crash / intensive course the student is in (ea-crash.js)
  if (window.eaShortCourseHome) await window.eaShortCourseHome(L);

  // today's goal (drawn by drawGoal above, moved in here)
  let plan = false;
  if (!spoken) {
    try {
      const bands = {};
      SKILLS.forEach(([k]) => { bands[k] = latest(p[k]); });
      plan = await import("./ea-plan.js").then(m => m.planHome({ S, L, bands, left, exists,
        done: { ...(p.today || {}), mock: (p.mocks || []).some(m => m.stage === "done" && m.date === localToday()) ? 1 : 0 } }));
    } catch (e) { console.warn("study plan:", e); }
  }
  const gs = S.add(S.panel(L, "flame", plan ? "My week" : "Today"), "div");
  if (plan) gs.className = "sh-planon";
  gs.dataset.hxSlot = ".ea-goal";

  // homework
  const hp = S.panel(L, "clipboard", "Homework", exists("assignments") ? { all: "assignments" } : {});
  let hw = [];
  if (me.batchId) {
    try {
      const a = await getDocs(query(collection(db, "assignments"), where("batchId", "==", me.batchId)));
      const today = localToday();
      a.forEach(d => { const x = d.data(); if (typeof x.dueDate === "string" && x.dueDate >= today) hw.push({ id: d.id, ...x }); });
      hw.sort((a, b) => a.dueDate.localeCompare(b.dueDate));
    } catch (e) { /* ignore */ }
  }
  S.rows(hp, hw.slice(0, 4).map(x => {
    const days = Math.round((new Date(x.dueDate + "T00:00") - new Date(localToday() + "T00:00")) / 864e5);
    return { title: x.title || "Homework", sub: days === 0 ? "Due today" : days === 1 ? "Due tomorrow" : "Due in " + days + " days",
      icon: "clipboard", tone: days <= 1 ? "red" : "gold", onClick: () => S.go("assignments") };
  }), "No homework due.");

  const big = [];
  if (exists("mock") && !spoken) big.push({ icon: "award", title: "Full mock test", sub: left.mock && left.mock.limit != null ? left.mock.left + " of " + left.mock.limit + " left" : "Full IELTS test", color: S.C.purple, page: "mock" });
  if (exists("cambridge")) big.push({ icon: "library", title: "Cambridge IELTS", sub: "Real past papers", color: S.C.gold, page: "cambridge" });
  if (big.length) S.tiles(S.panel(L, "award", big.length > 1 ? "Mock tests and past papers" : "Practice"), big);

  // right side (below on a phone)
  const qa = [
    ["video", "Videos", S.C.blue, "videoLessons"], ["library", "Vocab", S.C.green, "vocabulary"], ["repeat", "My mistakes", S.C.gold, "myMistakes"],
    ["bars", "Results", S.C.purple, "results"], ["medal", "My badges", S.C.teal, "myBadges"], ["wallet", "Payments", S.C.red, "myPayments"],
    ["trophy", "Leaderboard", S.C.gold, "leaderboard"], ["users", "Partner", S.C.green, "speakingPartner"], ["award", "Mock test", S.C.red, "mock"]
  ].filter(x => exists(x[3])).slice(0, 6).map(([icon, title, color, page]) => ({ icon, title, color, page }));
  if (qa.length) S.actions(S.panel(R, "sparkles", "Quick actions"), qa);
  if (me.batchId) S.rows(S.panel(R, "help", "Ask my teacher"), [{ icon: "help", tone: "gold", title: "Ask a question", sub: "Your teacher answers here in the app", onClick: () => S.go("askTeacher") },
    ...(!FEATURES.leave ? [] : [{ icon: "calendar", tone: "blue", title: "Ask for leave", sub: "When you cannot come to class", onClick: () => S.go("myLeave") }])]);
  const notices = window.eaMyNotices ? window.eaMyNotices().slice(0, 3) : [];
  S.rows(S.panel(R, "megaphone", "Notices"), notices.map(n => ({
    title: n.title || "Notice", sub: n.createdByName ? "From " + n.createdByName : "English Achievers", icon: "megaphone", tone: "red",
    onClick: () => window.eaOpenNotice && window.eaOpenNotice(n)
  })), "No notices right now.");

  const ms = S.add(S.panel(R, "clipboard", "Tests used and left"), "div");
  ms.dataset.hxSlot = "#eaMyTests";
};
