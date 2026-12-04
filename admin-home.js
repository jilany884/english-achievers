// =====================================================
// ENGLISH ACHIEVERS – ADMIN DASHBOARD (new design)
// - Side menu: always on the left on a computer, slides in
//   from the ☰ button on a phone. It lists every admin page.
// - Welcome banner, 4 number cards, Platform Analytics
//   (last 30 days), Today's Overview, Quick Actions,
//   Recent Activities and Student Performance.
// Colours come from the logo (theme.js).
// =====================================================

import {
  auth, db, doc, getDoc, getDocs, collection, query, where, orderBy, limit, onAuthStateChanged
} from "./firebase.js";
import { icon, iconFor } from "./theme.js";

const $ = id => document.getElementById(id);
const DAY = 864e5;
// Series colours (checked for colour-blind safety): blue, amber, red
const C_STUDENTS = "#3949AB", C_ASSIGN = "#E8A317", C_SUBMIT = "#C8102E";

let admin = null;
let data = null;

function add(parent, tag, text, cls) {
  const el = document.createElement(tag);
  if (text != null) el.textContent = text;
  if (cls) el.className = cls;
  parent.appendChild(el);
  return el;
}
function ms(v) {
  if (!v) return 0;
  if (typeof v.toMillis === "function") return v.toMillis();
  if (v.seconds) return v.seconds * 1000;
  const t = new Date(v).getTime();
  return isNaN(t) ? 0 : t;
}
function today() {
  const d = new Date();
  return d.getFullYear() + "-" + String(d.getMonth() + 1).padStart(2, "0") + "-" + String(d.getDate()).padStart(2, "0");
}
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
function time12(hhmm) {
  if (!hhmm) return "";
  const [h, m] = hhmm.split(":").map(Number);
  return (h % 12 || 12) + ":" + String(m).padStart(2, "0") + " " + (h < 12 ? "AM" : "PM");
}
const BANDS = {
  listening: [[39, 9], [37, 8.5], [35, 8], [32, 7.5], [30, 7], [26, 6.5], [23, 6], [18, 5.5], [16, 5], [13, 4.5], [10, 4], [8, 3.5], [6, 3], [4, 2.5]],
  reading: [[39, 9], [37, 8.5], [35, 8], [33, 7.5], [30, 7], [27, 6.5], [23, 6], [19, 5.5], [15, 5], [13, 4.5], [10, 4], [8, 3.5], [6, 3], [4, 2.5]]
};
function band(correct, total, table) {
  if (!total) return null;
  const raw = Math.round(correct / total * 40);
  const r = BANDS[table].find(([min]) => raw >= min);
  return r ? r[1] : 2;
}
const half = v => Math.round(v * 2) / 2;

// =====================================
// STYLE
// =====================================

const CSS = `
body.ea-admin-on #adminDashboard > .ea-hero,
body.ea-admin-on #adminDashboard > .ea-group{display:none!important}
body.ea-admin-on #dashboardSection > .dashboard-heading{display:none}
.ad{color:#10173A}
.ad *{box-sizing:border-box}
.ad button{-webkit-tap-highlight-color:transparent;font-family:inherit}
.ad-top{display:flex;align-items:center;gap:12px;margin:2px 0 14px}
.ad-burger{border:0;background:#fff;width:44px;height:44px;border-radius:12px;display:grid;place-items:center;color:#1A2270;
  box-shadow:0 4px 12px rgba(26,34,112,.08);flex:none}
.ad-top h1{margin:0;font-size:20px;line-height:1.2}
.ad-top p{margin:2px 0 0;font-size:12px;color:#6B7690}
.ad-bell{position:relative;margin-left:auto;border:0;background:#fff;width:44px;height:44px;border-radius:50%;display:grid;
  place-items:center;color:#1A2270;box-shadow:0 4px 12px rgba(26,34,112,.08);flex:none}
.ad-bell em{position:absolute;top:-3px;right:-3px;min-width:20px;height:20px;border-radius:10px;background:#C8102E;color:#fff;
  font:700 11px/20px Arial,sans-serif;font-style:normal;text-align:center;padding:0 5px;border:2px solid #F5F6FB}
.ad-banner{position:relative;overflow:hidden;border-radius:22px;padding:24px 20px;color:#fff;margin-bottom:16px;
  background:radial-gradient(circle at 85% 30%,rgba(200,16,46,.55),transparent 40%),linear-gradient(120deg,#141C5E,#1A2270 45%,#283593);
  box-shadow:0 14px 30px rgba(26,34,112,.25)}
.ad-banner h2{margin:0;font-size:26px;line-height:1.15;color:#fff;position:relative;z-index:2}
.ad-banner h2 span{color:#FFB3BC}
.ad-banner .ad-tag{margin:8px 0 4px;font-size:18px;font-weight:700;position:relative;z-index:2}
.ad-banner .ad-tag i{font-style:normal;color:#FF8A97;padding:0 4px}
.ad-banner p{margin:0;font-size:13px;color:#C9CEF0;position:relative;z-index:2;max-width:60%}
.ad-banner svg.ad-art{position:absolute;right:-6px;bottom:-8px;width:44%;max-width:300px;opacity:.95}
.ad-cards{display:grid;grid-template-columns:1fr 1fr;gap:12px;margin-bottom:16px}
.ad-card{position:relative;overflow:hidden;background:#fff;border:1px solid #E7E9F4;border-radius:18px;padding:14px;
  box-shadow:0 6px 16px rgba(26,34,112,.06);display:flex;gap:12px;align-items:center}
.ad-card .ad-ci{width:48px;height:48px;border-radius:50%;display:grid;place-items:center;color:#fff;flex:none}
.ad-card .ad-cl{font-size:12px;font-weight:700;color:#3A4560}
.ad-card .ad-cn{font-size:26px;font-weight:800;line-height:1.1}
.ad-card .ad-ct{font-size:11px;font-weight:700;color:#1E7A55}
.ad-card .ad-cs{font-size:11px;color:#8992A5}
.ad-card svg.ad-wave{position:absolute;right:0;bottom:0;width:60%;height:50%;opacity:.16;pointer-events:none}
.ad-grid{display:grid;grid-template-columns:1fr;gap:14px;margin-bottom:14px}
.ad-box{background:#fff;border:1px solid #E7E9F4;border-radius:18px;overflow:hidden;box-shadow:0 6px 16px rgba(26,34,112,.06);min-width:0}
.ad-bh{display:flex;align-items:center;gap:8px;padding:12px 14px;background:linear-gradient(120deg,#1A2270,#283593);color:#fff}
.ad-bh h3{margin:0;font-size:15px;color:#fff;flex:1}
.ad-bh .ad-chip{font-size:11px;font-weight:700;padding:5px 10px;border-radius:12px;border:1px solid rgba(255,255,255,.3);color:#fff;background:none}
.ad-bb{padding:12px 14px}
.ad-legend{display:flex;gap:14px;justify-content:center;flex-wrap:wrap;font-size:12px;color:#3A4560;margin-bottom:4px}
.ad-legend span{display:inline-flex;align-items:center;gap:5px}
.ad-legend b{width:10px;height:10px;border-radius:50%;display:inline-block}
.ad-chart{position:relative}
.ad-chart svg{width:100%;height:auto;display:block}
.ad-tip{position:absolute;pointer-events:none;background:#10173A;color:#fff;border-radius:10px;padding:8px 10px;font-size:11px;
  line-height:1.6;white-space:nowrap;display:none;box-shadow:0 6px 16px rgba(0,0,0,.25)}
.ad-row{display:flex;align-items:center;gap:12px;padding:10px 0;border-top:1px solid #F0F2F7}
.ad-row:first-child{border-top:0}
.ad-ri{width:40px;height:40px;border-radius:12px;display:grid;place-items:center;flex:none}
.ad-rt{flex:1;min-width:0}
.ad-rt b{display:block;font-size:13px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.ad-rt small{display:block;font-size:11px;color:#8992A5;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.ad-pill{font-size:11px;font-weight:700;padding:5px 9px;border-radius:10px;flex:none}
.ad-empty{color:#8992A5;font-size:13px;padding:8px 0}
.ad-qa{display:grid;gap:9px}
.ad-qa button{border:0;border-radius:12px;padding:12px 14px;color:#fff;font-weight:700;font-size:14px;display:flex;align-items:center;gap:10px;text-align:left}
.ad-qa button:active,.ad-card:active{transform:scale(.98)}
.ad-rings{display:grid;grid-template-columns:repeat(4,1fr);gap:6px;text-align:center}
.ad-rings svg{width:100%;max-width:84px;height:auto}
.ad-rings span{display:block;font-size:12px;font-weight:700;color:#3A4560;margin-top:4px}
.ad-avg{margin-top:12px;padding:12px;border-radius:12px;background:#ECEEFB;text-align:center;font-weight:800;font-size:15px;color:#1A2270}
#adminOnlinePanel{margin:0!important}

@media (max-width:759px){.ad-card{flex-direction:column;align-items:flex-start;gap:8px}.ad-card .ad-ci{width:42px;height:42px}}

/* Side menu */
.ad-side{position:fixed;top:0;bottom:0;left:0;width:250px;z-index:9500;background:linear-gradient(180deg,#141C5E,#1A2270 60%,#202A85);
  color:#fff;display:flex;flex-direction:column;transform:translateX(-105%);transition:transform .25s ease;box-shadow:8px 0 30px rgba(0,0,0,.25)}
.ad-side.open{transform:none}
.ad-shade{position:fixed;inset:0;z-index:9400;background:rgba(10,15,40,.35);display:none}
.ad-shade.open{display:block}
.ad-brand{display:flex;flex-direction:column;align-items:center;gap:6px;padding:20px 14px 14px;border-bottom:1px solid rgba(255,255,255,.12)}
.ad-brand img{width:56px;height:56px;border-radius:14px;background:#fff}
.ad-brand b{font-size:18px}
.ad-brand small{color:#FF9AA5;font-weight:700;font-size:12px}
.ad-nav{flex:1;overflow:auto;padding:10px 10px}
.ad-nav h4{margin:12px 8px 4px;font-size:10px;letter-spacing:1.4px;color:#9AA3D6;text-transform:uppercase}
.ad-nav button{width:100%;display:flex;align-items:center;gap:12px;border:0;background:none;color:#E4E7FA;padding:10px 12px;
  border-radius:12px;font-size:14px;text-align:left}
.ad-nav button:hover{background:rgba(255,255,255,.08)}
.ad-nav button.on{background:#C8102E;color:#fff;font-weight:700}
.ad-foot{padding:12px;border-top:1px solid rgba(255,255,255,.12)}
.ad-foot .ad-dream{border:1px solid rgba(255,255,255,.18);border-radius:14px;padding:12px;text-align:center;font-weight:700;color:#FFB3BC;margin-bottom:8px}
.ad-foot button{width:100%;display:flex;align-items:center;gap:10px;border:0;background:none;color:#FF9AA5;padding:10px 12px;border-radius:12px;font-size:14px}

@media (min-width:760px){
  .ad-grid.three{grid-template-columns:1fr 1fr}
  .ad-grid.three > .ad-wide{grid-column:1 / -1}
}
@media (min-width:1100px){
  body.ea-admin-on{padding-left:250px}
  body.ea-admin-on .container{max-width:1280px}
  .ad-cards{grid-template-columns:repeat(4,1fr)}
  body.ea-admin-on .ad-side{transform:none;box-shadow:none}
  body.ea-admin-on .ad-shade{display:none!important}
  body.ea-admin-on .ad-burger{display:none}
  body.ea-admin-on #bottomNav{display:none!important}
  .ad-grid.three{grid-template-columns:1.6fr 1.1fr 1fr}
  .ad-grid.three > .ad-wide{grid-column:auto}
  .ad-grid.bottom{grid-template-columns:1fr 1.3fr 1fr}
}
`;

function style() {
  if ($("adCss")) return;
  const s = document.createElement("style");
  s.id = "adCss";
  s.textContent = CSS;
  document.head.appendChild(s);
}

// =====================================
// SIDE MENU
// =====================================

function closeSide() {
  const s = $("adSide"), sh = $("adShade");
  if (s) s.classList.remove("open");
  if (sh) sh.classList.remove("open");
}
function openSide() {
  buildSide();
  $("adSide").classList.add("open");
  $("adShade").classList.add("open");
}

function goHome() {
  closeSide();
  const content = $("contentSection");
  if (content && !content.classList.contains("hidden")) {
    const back = $("backBtn");
    if (back) back.click();
  }
}

function buildSide() {
  let side = $("adSide");
  if (!side) {
    const shade = add(document.body, "div", null, "ad-shade");
    shade.id = "adShade";
    shade.addEventListener("click", closeSide);
    side = add(document.body, "aside", null, "ad-side");
    side.id = "adSide";
  }
  // Every admin page, read from the dashboard groups (also ones modules add later)
  const groups = [...document.querySelectorAll("#adminDashboard .ea-group")].map(g => ({
    title: (g.querySelector(".ea-group-head h3") || {}).textContent || "",
    items: [...g.querySelectorAll(".ea-tiles .tool-item[data-page]")].filter(b => !b.hidden).map(b => ({
      page: b.dataset.page,
      label: ((b.querySelector(".ea-tile-label") || b.querySelector("span") || b).textContent || "").trim()
    }))
  })).filter(g => g.items.length);
  const sig = JSON.stringify(groups);
  if (side.dataset.sig === sig) return;
  side.dataset.sig = sig;

  side.innerHTML = "";
  const brand = add(side, "div", null, "ad-brand");
  const img = add(brand, "img");
  img.src = "icons/icon-192.png";
  img.alt = "";
  add(brand, "b", "English Achievers");
  add(brand, "small", "IELTS Platform");

  const nav = add(side, "nav", null, "ad-nav");
  const item = (ic, label, onClick, cls) => {
    const b = add(nav, "button", null, cls || "");
    b.type = "button";
    b.innerHTML = icon(ic, 20);
    add(b, "span", label);
    b.addEventListener("click", onClick);
    return b;
  };
  item("home", "Dashboard", goHome, "on");
  groups.forEach(g => {
    add(nav, "h4", g.title);
    g.items.forEach(it => {
      const b = add(nav, "button");
      b.type = "button";
      b.dataset.page = it.page;          // the page opens through its own module
      b.innerHTML = iconFor(it.page, 20);
      add(b, "span", it.label);
    });
  });

  const foot = add(side, "div", null, "ad-foot");
  add(foot, "div", "Dream Big – It Will Come True", "ad-dream");
  const out = add(foot, "button");
  out.type = "button";
  out.innerHTML = icon("arrow", 18);
  add(out, "span", "Logout");
  out.addEventListener("click", () => { closeSide(); const l = $("logoutBtn"); if (l) l.click(); });
}

// =====================================
// DATA
// =====================================

async function load() {
  const now = Date.now();
  const t = today();
  const safe = p => p.catch(() => null);
  const [users, batches, assigns, attempts, sessions, speaking, logs] = await Promise.all([
    safe(getDocs(collection(db, "users"))),
    safe(getDocs(collection(db, "batches"))),
    safe(getDocs(collection(db, "assignments"))),
    safe(getDocs(collection(db, "practiceAttempts"))),
    safe(getDocs(collection(db, "mockSessions"))),
    safe(getDocs(query(collection(db, "mockResults"), where("speakingDate", "==", t)))),
    safe(getDocs(query(collection(db, "activityLogs"), orderBy("createdAt", "desc"), limit(6))))
  ]);
  const out = {
    students: 0, newStudents: 0, pending: 0, teachers: 0, batches: 0, newBatches: 0, assignments: 0, newAssign: 0,
    series: [], today: [], logs: [], skills: { listening: [], reading: [], writing: [], speaking: [] }
  };
  // 10 buckets of 3 days = last 30 days
  const B = 10, span = 3 * DAY, start = now - B * span;
  const bucket = () => Array.from({ length: B }, () => 0);
  const sNew = bucket(), aNew = bucket(), subs = bucket();
  const put = (arr, tm) => { if (tm >= start) arr[Math.min(B - 1, Math.floor((tm - start) / span))]++; };

  if (users) users.forEach(d => {
    const u = d.data();
    if (u.role === "student") {
      out.students++;
      if (u.status === "pending") out.pending++;
      const tm = ms(u.createdAt);
      if (tm >= now - 30 * DAY) out.newStudents++;
      put(sNew, tm);
    } else if (u.role === "teacher" && u.status === "active") out.teachers++;
  });
  if (batches) batches.forEach(d => {
    const b = d.data();
    if (b.status !== "inactive" && b.status !== "archived") out.batches++;
    if (ms(b.createdAt) >= now - 30 * DAY) out.newBatches++;
  });
  if (assigns) assigns.forEach(d => {
    const a = d.data();
    out.assignments++;
    const tm = ms(a.createdAt);
    if (tm >= now - 30 * DAY) out.newAssign++;
    put(aNew, tm);
    if (a.dueDate === t) out.today.push({ icon: "clipboard", tint: "#FDE8EB", ink: "#C8102E", title: "Homework deadline: " + (a.title || "Homework"),
      sub: a.batchName || "", pill: "11:59 PM", pillBg: "#FDE8EB", pillInk: "#C8102E", sort: "23:59" });
  });
  if (attempts) attempts.forEach(d => {
    const a = d.data();
    const tm = ms(a.submittedAt);
    put(subs, tm);
    if (tm < now - 30 * DAY) return;
    let b = null;
    if (a.skill === "listening" || a.skill === "reading") {
      try { const j = JSON.parse(a.answerText || "{}"); b = band(Number(j.correct) || 0, Number(j.total) || 0, a.skill); } catch (e) { b = null; }
    } else if (a.status === "reviewed" && typeof a.score === "number") b = a.score;
    if (b != null && out.skills[a.skill]) out.skills[a.skill].push(b);
  });
  if (sessions) sessions.forEach(d => {
    const s = d.data();
    if (s.examDate === t) out.today.push({ icon: "award", tint: "#ECEEFB", ink: "#283593", title: "Mock Test: " + (s.title || "Mock"),
      sub: "Listening · Reading · Writing", pill: time12(s.startTime), pillBg: "#ECEEFB", pillInk: "#283593", sort: s.startTime || "" });
  });
  if (speaking) {
    const list = [];
    speaking.forEach(d => list.push(d.data()));
    list.sort((a, b) => (a.slotTime || "").localeCompare(b.slotTime || ""));
    if (list.length) out.today.push({ icon: "video", tint: "#E4F5EC", ink: "#1E7A55",
      title: list.length + " Mock Speaking interview" + (list.length > 1 ? "s" : ""),
      sub: "First: " + (list[0].studentName || "") + " with " + (list[0].speakingExaminerName || "examiner"),
      pill: time12(list[0].slotTime), pillBg: "#E4F5EC", pillInk: "#1E7A55", sort: list[0].slotTime || "" });
  }
  if (out.pending) out.today.unshift({ icon: "hourglass", tint: "#FFF4E0", ink: "#9A6A00", title: out.pending + " student" + (out.pending > 1 ? "s" : "") + " waiting for approval",
    sub: "Approve or reject in Students", pill: "Review", pillBg: "#FFF4E0", pillInk: "#9A6A00", sort: "", page: "adminStudents" });
  out.today.sort((a, b) => (a.page ? -1 : 0) || a.sort.localeCompare(b.sort));

  if (logs) logs.forEach(d => out.logs.push(d.data()));
  out.series = [
    { name: "New students", color: C_STUDENTS, values: sNew },
    { name: "Assignments", color: C_ASSIGN, values: aNew },
    { name: "Submissions", color: C_SUBMIT, values: subs }
  ];
  out.labels = Array.from({ length: B }, (_, i) =>
    new Date(start + (i + 1) * span - 1).toLocaleDateString("en-GB", { day: "numeric", month: "short" }));
  return out;
}

// =====================================
// DRAW
// =====================================

function svg(tag, attrs, parent) {
  const el = document.createElementNS("http://www.w3.org/2000/svg", tag);
  Object.entries(attrs || {}).forEach(([k, v]) => el.setAttribute(k, v));
  if (parent) parent.appendChild(el);
  return el;
}

function wave(color) {
  return '<svg class="ad-wave" viewBox="0 0 100 50" preserveAspectRatio="none"><path d="M0 50 L0 38 C15 30 25 40 40 28 C55 16 65 26 80 12 C88 6 94 8 100 2 L100 50Z" fill="' + color + '"/></svg>';
}

function drawChart(box) {
  const legend = add(box, "div", null, "ad-legend");
  data.series.forEach(s => {
    const l = add(legend, "span");
    const dot = add(l, "b");
    dot.style.background = s.color;
    add(l, "span", s.name);
  });
  const wrap = add(box, "div", null, "ad-chart");
  const W = 600, H = 240, L = 34, R = 12, T = 12, Bt = 28;
  const max = Math.max(4, ...data.series.flatMap(s => s.values));
  const nice = Math.ceil(max / 4) * 4;
  const n = data.labels.length;
  const x = i => L + (W - L - R) * i / (n - 1);
  const y = v => T + (H - T - Bt) * (1 - v / nice);
  const s = svg("svg", { viewBox: "0 0 " + W + " " + H, role: "img", "aria-label": "New students, assignments and submissions in the last 30 days" }, wrap);
  for (let k = 0; k <= 4; k++) {
    const v = nice * k / 4;
    svg("line", { x1: L, x2: W - R, y1: y(v), y2: y(v), stroke: "#EDEFF6", "stroke-width": 1 }, s);
    const tx = svg("text", { x: L - 6, y: y(v) + 4, "text-anchor": "end", "font-size": 11, fill: "#8992A5" }, s);
    tx.textContent = String(v);
  }
  data.labels.forEach((lab, i) => {
    if (i % 3 !== 0 && i !== n - 1) return;
    const tx = svg("text", { x: x(i), y: H - 8, "text-anchor": "middle", "font-size": 11, fill: "#8992A5" }, s);
    tx.textContent = lab;
  });
  data.series.forEach(se => {
    const pts = se.values.map((v, i) => x(i) + "," + y(v)).join(" ");
    svg("polygon", { points: L + "," + y(0) + " " + pts + " " + x(n - 1) + "," + y(0), fill: se.color, opacity: .07 }, s);
    svg("polyline", { points: pts, fill: "none", stroke: se.color, "stroke-width": 2, "stroke-linejoin": "round", "stroke-linecap": "round" }, s);
    se.values.forEach((v, i) => svg("circle", { cx: x(i), cy: y(v), r: 3.5, fill: se.color, stroke: "#fff", "stroke-width": 2 }, s));
  });
  // Hover: crosshair + tooltip
  const cross = svg("line", { y1: T, y2: H - Bt, stroke: "#B6BCD3", "stroke-width": 1, "stroke-dasharray": "3 3", visibility: "hidden" }, s);
  const tip = add(wrap, "div", null, "ad-tip");
  const show = ev => {
    const r = s.getBoundingClientRect();
    const px = (ev.clientX - r.left) / r.width * W;
    const i = Math.max(0, Math.min(n - 1, Math.round((px - L) / (W - L - R) * (n - 1))));
    cross.setAttribute("x1", x(i)); cross.setAttribute("x2", x(i)); cross.setAttribute("visibility", "visible");
    tip.innerHTML = "<b>Up to " + data.labels[i] + "</b><br>" + data.series.map(se =>
      '<span style="color:' + se.color + '">●</span> ' + se.name + ": " + se.values[i]).join("<br>");
    tip.style.display = "block";
    const left = x(i) / W * r.width;
    tip.style.left = Math.min(r.width - tip.offsetWidth - 4, Math.max(4, left + 10)) + "px";
    tip.style.top = "10px";
  };
  s.addEventListener("pointermove", show);
  s.addEventListener("pointerdown", show);
  s.addEventListener("pointerleave", () => { tip.style.display = "none"; cross.setAttribute("visibility", "hidden"); });
}

function ring(parent, value, color, label) {
  const cell = add(parent, "div");
  const s = svg("svg", { viewBox: "0 0 84 84" }, cell);
  const r = 34, c = 2 * Math.PI * r;
  svg("circle", { cx: 42, cy: 42, r, fill: "none", stroke: "#EEF0F8", "stroke-width": 8 }, s);
  if (value != null) {
    svg("circle", { cx: 42, cy: 42, r, fill: "none", stroke: color, "stroke-width": 8, "stroke-linecap": "round",
      "stroke-dasharray": (c * value / 9) + " " + c, transform: "rotate(-90 42 42)" }, s);
  }
  const t = svg("text", { x: 42, y: 48, "text-anchor": "middle", "font-size": 18, "font-weight": 800, fill: "#10173A" }, s);
  t.textContent = value != null ? value.toFixed(1) : "–";
  add(cell, "span", label);
}

function box(parent, ic, title, chipText, onChip, extraCls) {
  const b = add(parent, "div", null, "ad-box" + (extraCls ? " " + extraCls : ""));
  const h = add(b, "div", null, "ad-bh");
  const i = add(h, "span");
  i.innerHTML = icon(ic, 18);
  i.style.lineHeight = "0";
  add(h, "h3", title);
  if (chipText) {
    const c = add(h, "button", chipText, "ad-chip");
    c.type = "button";
    if (onChip) c.addEventListener("click", onChip);
  }
  return add(b, "div", null, "ad-bb");
}

function open(page) {
  const b = document.querySelector('#adminDashboard .ea-tiles [data-page="' + page + '"]');
  if (b) b.click();
}

function draw() {
  const dash = $("adminDashboard");
  if (!dash || !admin) return;
  style();
  document.body.classList.add("ea-admin-on");
  buildSide();

  let root = $("adRoot");
  if (!root) {
    root = document.createElement("div");
    root.id = "adRoot";
    root.className = "ad";
    dash.prepend(root);
  }
  root.innerHTML = "";

  // ---------- title row
  const top = add(root, "div", null, "ad-top");
  const burger = add(top, "button", null, "ad-burger");
  burger.type = "button";
  burger.setAttribute("aria-label", "Menu");
  burger.innerHTML = '<svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"><path d="M4 6h16M4 12h16M4 18h16"/></svg>';
  burger.addEventListener("click", openSide);
  const tt = add(top, "div");
  add(tt, "h1", "Admin Dashboard");
  add(tt, "p", "Platform Management & Academic Monitoring");
  const bell = add(top, "button", null, "ad-bell");
  bell.type = "button";
  bell.title = "Students waiting for approval";
  bell.innerHTML = '<svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M6 8a6 6 0 0 1 12 0c0 7 3 9 3 9H3s3-2 3-9"/><path d="M10.3 21a1.9 1.9 0 0 0 3.4 0"/></svg>';
  if (data && data.pending) add(bell, "em", String(data.pending));
  bell.addEventListener("click", () => open("adminStudents"));

  // ---------- banner
  const ban = add(root, "div", null, "ad-banner");
  const h2 = add(ban, "h2", "Welcome back, ");
  add(h2, "span", (admin.name || "Admin").split(" ")[0] + "!");
  const tag = add(ban, "div", null, "ad-tag");
  tag.innerHTML = "Manage<i>•</i>Monitor<i>•</i>Grow";
  add(ban, "p", "Together for better IELTS success.");
  ban.insertAdjacentHTML("beforeend",
    '<svg class="ad-art" viewBox="0 0 300 170" aria-hidden="true">' +
    '<rect x="70" y="128" width="170" height="18" rx="4" fill="#C8102E"/><rect x="80" y="112" width="150" height="18" rx="4" fill="#fff" opacity=".9"/>' +
    '<rect x="64" y="146" width="182" height="16" rx="4" fill="#3949AB"/>' +
    '<path d="M60 62 155 28 250 62 155 96Z" fill="#0B1033"/><path d="M100 76v26c0 10 25 18 55 18s55-8 55-18V76l-55 20Z" fill="#141C5E"/>' +
    '<path d="M155 62 228 74v40" stroke="#E8A317" stroke-width="4" fill="none"/><circle cx="228" cy="118" r="7" fill="#E8A317"/>' +
    '<circle cx="155" cy="62" r="5" fill="#E8A317"/></svg>');

  // ---------- number cards
  const cards = add(root, "div", null, "ad-cards");
  const v = k => data ? String(data[k]) : "…";
  [["users", C_STUDENTS, "Total Students", v("students"), data ? "+" + data.newStudents + " in 30 days" : "", "Registered students", "adminStudents"],
   ["teacher", "#1E9E57", "Active Teachers", v("teachers"), "", "Teaching staff", "adminTeachers"],
   ["school", "#E8A317", "Total Batches", v("batches"), data && data.newBatches ? "+" + data.newBatches + " in 30 days" : "", "Current & upcoming", "adminBatches"],
   ["clipboard", "#C8102E", "Assignments", v("assignments"), data ? "+" + data.newAssign + " in 30 days" : "", "Created by teachers", "adminHomework"]]
    .forEach(([ic, col, label, num, trend, sub, page]) => {
      const c = add(cards, "button", null, "ad-card");
      c.type = "button";
      c.style.textAlign = "left";
      c.insertAdjacentHTML("beforeend", wave(col));
      const i = add(c, "div", null, "ad-ci");
      i.style.background = col;
      i.innerHTML = icon(ic, 24);
      const t = add(c, "div");
      t.style.position = "relative";
      add(t, "div", label, "ad-cl");
      add(t, "div", num, "ad-cn");
      if (trend) add(t, "div", "↑ " + trend, "ad-ct");
      add(t, "div", sub, "ad-cs");
      c.addEventListener("click", () => open(page));
    });

  // ---------- analytics · today · quick actions
  const g1 = add(root, "div", null, "ad-grid three");
  const chartBox = box(g1, "bars", "Platform Analytics", "Last 30 days", null, "ad-wide");
  if (data) drawChart(chartBox); else add(chartBox, "div", "Loading...", "ad-empty");

  const d = new Date().toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" });
  const todayBox = box(g1, "calendar", "Today's Overview", d);
  if (!data) add(todayBox, "div", "Loading...", "ad-empty");
  else if (!data.today.length) add(todayBox, "div", "Nothing scheduled for today. 🎉", "ad-empty");
  else data.today.slice(0, 5).forEach(it => {
    const r = add(todayBox, "div", null, "ad-row");
    const i = add(r, "div", null, "ad-ri");
    i.style.background = it.tint; i.style.color = it.ink;
    i.innerHTML = icon(it.icon, 20);
    const t = add(r, "div", null, "ad-rt");
    add(t, "b", it.title);
    add(t, "small", it.sub);
    const p = add(r, "span", it.pill, "ad-pill");
    p.style.background = it.pillBg; p.style.color = it.pillInk;
    if (it.page) { r.style.cursor = "pointer"; r.addEventListener("click", () => open(it.page)); }
  });

  const qa = add(box(g1, "sparkles", "Quick Actions"), "div", null, "ad-qa");
  [["users", "Manage Students", "#283593", "adminStudents"], ["teacher", "Manage Teachers", "#1E7A55", "adminTeachers"],
   ["school", "Create Batch", "#B77800", "adminBatches"], ["award", "Mock Tests", "#4B3FB5", "adminMock"],
   ["megaphone", "Post a Notice", "#C8102E", "adminNotices"]].forEach(([ic, text, col, page]) => {
    const b = add(qa, "button");
    b.type = "button";
    b.style.background = col;
    b.innerHTML = icon(ic, 20);
    add(b, "span", text);
    b.addEventListener("click", () => open(page));
  });

  // ---------- activities · performance · online users
  const g2 = add(root, "div", null, "ad-grid three bottom");
  const act = box(g2, "activity", "Recent Activities", "View all", () => open("adminActivities"));
  if (!data) add(act, "div", "Loading...", "ad-empty");
  else if (!data.logs.length) add(act, "div", "No activity yet.", "ad-empty");
  else data.logs.forEach(l => {
    const r = add(act, "div", null, "ad-row");
    const i = add(r, "div", null, "ad-ri");
    const CAT = { session: ["user", "#ECEEFB", "#283593"], create: ["plus", "#E4F5EC", "#1E7A55"], update: ["pen", "#FFF4E0", "#9A6A00"],
      delete: ["bug", "#FDE8EB", "#C8102E"] };
    const [ic, bg, ink] = CAT[l.category] || ["activity", "#ECEEFB", "#283593"];
    i.style.background = bg; i.style.color = ink;
    i.innerHTML = icon(ic, 18);
    const t = add(r, "div", null, "ad-rt");
    add(t, "b", l.action || "Activity");
    add(t, "small", "by " + (l.actorName || l.actorEmail || "someone") + " · " + ago(ms(l.createdAt)));
  });

  const perf = box(g2, "chart", "Student Performance", "30 days");
  if (!data) add(perf, "div", "Loading...", "ad-empty");
  else {
    const rings = add(perf, "div", null, "ad-rings");
    const avg = k => data.skills[k].length ? half(data.skills[k].reduce((s, b) => s + b, 0) / data.skills[k].length) : null;
    const vals = [["listening", "Listening", "#3949AB"], ["reading", "Reading", "#1E9E57"], ["writing", "Writing", "#E8A317"], ["speaking", "Speaking", "#C8102E"]]
      .map(([k, n, c]) => { const a = avg(k); ring(rings, a, c, n); return a; });
    const got = vals.filter(x => x != null);
    add(perf, "div", got.length ? "🏆 Average overall band: " + half(got.reduce((s, b) => s + b, 0) / got.length).toFixed(1) : "No scored practice yet", "ad-avg");
  }

  // Live Online Users panel (made by script.js) sits in the third column
  const panel = $("adminOnlinePanel");
  if (panel) g2.appendChild(panel);
}

async function refresh() {
  if (!admin) return;
  try { data = await load(); } catch (e) { console.error("Admin dashboard:", e); }
  draw();
}

onAuthStateChanged(auth, async user => {
  admin = null;
  data = null;
  document.body.classList.remove("ea-admin-on");
  closeSide();
  const side = $("adSide");
  if (side) side.style.display = "none";
  if (!user) return;
  try {
    const snap = await getDoc(doc(db, "users", user.uid));
    const p = snap.exists() ? snap.data() : null;
    if (!p || p.role !== "admin") return;
    admin = { ...p, uid: user.uid };
    if (side) side.style.display = "";
    draw();
    refresh();
  } catch (e) {
    console.error("Admin dashboard:", e);
  }
});

// Keep the side menu up to date when modules add pages; close it after a choice
const obs = new MutationObserver(() => { if (admin && $("adSide")) buildSide(); });
function watch() {
  const d = $("adminDashboard");
  if (d) obs.observe(d, { childList: true, subtree: true });
  else setTimeout(watch, 500);
}
watch();

document.addEventListener("click", e => {
  if (e.target.closest("#adSide [data-page]")) setTimeout(closeSide, 0);
  if (admin && (e.target.closest("#backBtn") || e.target.closest('#bottomNav [data-page="dashboard"]'))) setTimeout(refresh, 300);
}, true);
document.addEventListener("pointerup", e => {
  if (e.target.closest("#adSide [data-page]")) setTimeout(closeSide, 120);
}, true);
