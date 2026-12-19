// =====================================================
// ENGLISH ACHIEVERS – ADMIN DASHBOARD (LMS)
// Built around three jobs:
//   01 Management – students, teachers, batches and tests
//   02 Monitoring – assignments, submissions, feedback, live users
//   03 Analytics  – teacher activity and batch comparison
// Side menu: always open on the left on a wide screen (1180px+), slides in from
// the ☰ button on a phone.
// Also: every logged-in user tells the Live users list what
// they are doing ("Doing: Reading Practice").
// =====================================================

import {
  auth, db, doc, getDoc, getDocs, updateDoc, collection, query, orderBy, limit,
  onAuthStateChanged, rtdb, rtdbRef, rtdbSet, onValue, rtdbServerTimestamp, recentWork
} from "./firebase.js";
import { icon, iconFor } from "./theme.js";
import { feeTotals, money } from "./ea-payments.js";

const $ = id => document.getElementById(id);
const DAY = 864e5;

let admin = null;
let data = null;
let period = 30;               // Analytics: 7, 30 or 90 days
let presence = {};             // live: uid → {state, last_changed, doing}
let presenceStop = null;
let liveFilter = "all";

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
function ymd(d) {
  return d.getFullYear() + "-" + String(d.getMonth() + 1).padStart(2, "0") + "-" + String(d.getDate()).padStart(2, "0");
}
const today = () => ymd(new Date());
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
function since(t) {
  if (!t) return "";
  const m = Math.max(1, Math.round((Date.now() - t) / 60000));
  return m < 60 ? m + " min" : Math.round(m / 60) + " h";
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
const avg = list => list.length ? list.reduce((s, x) => s + x, 0) / list.length : null;
const COURSE = { academic: "AC", general: "GT", spoken: "Spoken", mixed: "Mixed" };
const AV = ["#283593", "#C8102E", "#3949AB", "#17724B", "#9A6200", "#141C5E"];
function avatar(parent, name, photo) {
  const a = add(parent, "div", photo ? "" : (name || "?").charAt(0).toUpperCase(), "ad-av");
  if (photo) a.style.backgroundImage = "url(" + photo + ")";
  else a.style.background = AV[(name || "?").charCodeAt(0) % AV.length];
  return a;
}
const batchIds = t => (Array.isArray(t.assignedBatches) ? t.assignedBatches : []).map(b => typeof b === "string" ? b : b && b.id).filter(Boolean);

// =====================================
// STYLE
// =====================================

const CSS = `
body.ea-admin-on #adminDashboard > .ea-hero,
body.ea-admin-on #adminDashboard > .ea-group,
body.ea-admin-on #adminOnlinePanel{display:none!important}
body.ea-admin-on #dashboardSection > .dashboard-heading{display:none}
.ad{color:#10173A}
.ad *{box-sizing:border-box}
.ad button{-webkit-tap-highlight-color:transparent;font-family:inherit;cursor:pointer}
.ad-top{display:flex;align-items:center;gap:12px;margin:2px 0 16px;flex-wrap:wrap}
.ad-burger{border:0;background:#fff;width:44px;height:44px;border-radius:12px;display:grid;place-items:center;color:#141C5E;box-shadow:0 4px 12px rgba(26,34,112,.08);flex:none}
.ad-top h1{margin:0;font-size:24px;line-height:1.2}
.ad-top p{margin:3px 0 0;font-size:13px;color:#5A6482}
.ad-me{margin-left:auto;display:flex;align-items:center;gap:10px}
.ad-bell{position:relative;border:1px solid #E5E8F2;background:#fff;width:44px;height:44px;border-radius:50%;display:grid;place-items:center;color:#141C5E;flex:none}
.ad-bell em{position:absolute;top:-4px;right:-4px;min-width:20px;height:20px;border-radius:10px;background:#C8102E;color:#fff;font:800 11px/20px Arial,sans-serif;font-style:normal;text-align:center;padding:0 5px}
.ad-me-av{width:44px;height:44px;border-radius:50%;background:#283593;color:#fff;display:grid;place-items:center;font-weight:800;background-size:cover;background-position:center}
.ad-upd{display:flex;align-items:center;justify-content:space-between;gap:10px;margin:-6px 0 14px;font-size:12.5px;color:#5A6482}
.ad-upd button{border:0;border-radius:999px;padding:7px 14px;background:#ECEEFB;color:#1A2270;font:700 12.5px inherit;cursor:pointer}
.ad-banner{border-radius:24px;padding:24px;color:#fff;background:#1A2270;display:flex;flex-wrap:wrap;gap:20px;align-items:center;margin-bottom:26px}
.ad-banner .ad-eye{font-size:11px;letter-spacing:2px;font-weight:800;color:#FF9AA5}
.ad-banner h2{margin:8px 0 6px;font-size:28px;color:#fff}
.ad-banner p{margin:0;color:#C9CEF0;font-size:14px}
.ad-pillars{flex:2 1 460px;display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:10px}
.ad-pillars button{text-align:left;border:1px solid rgba(255,255,255,.16);background:rgba(255,255,255,.08);color:#fff;border-radius:16px;padding:14px}
.ad-pillars small{display:block;font-size:12px;font-weight:800;color:#FF9AA5}
.ad-pillars b{display:block;font-size:16px;margin:4px 0}
.ad-pillars span{display:block;font-size:12px;color:#C9CEF0;line-height:1.4}
.ad-sec{margin-bottom:30px;scroll-margin-top:16px}
.ad-sh{display:flex;align-items:baseline;gap:10px;flex-wrap:wrap;margin-bottom:14px}
.ad-sh i{font-style:normal;font-weight:800;color:#C8102E;font-size:14px}
.ad-sh h2{margin:0;font-size:21px}
.ad-sh span{color:#5A6482;font-size:13px}
.ad-kpis{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:12px;margin-bottom:14px}
.ad-kpi{background:#fff;border:1px solid #E5E8F2;border-radius:18px;padding:16px;display:flex;gap:12px;align-items:center;min-width:0;text-align:left;color:#10173A}
.ad-kpi .ad-ki{width:46px;height:46px;border-radius:14px;display:grid;place-items:center;flex:none}
.ad-kpi .ad-kl{font-size:12px;color:#5A6482;font-weight:600}
.ad-kpi .ad-kn{font-size:26px;font-weight:800;line-height:1.15}
.ad-kpi .ad-ks{font-size:12.5px;font-weight:700;line-height:1.4}
.ad-kpi > div:last-child{min-width:0;flex:1}
.ad-board-eye{display:none}
.ad-two{display:grid;grid-template-columns:1fr;gap:14px;margin-bottom:14px}
.ad-card{background:#fff;border:1px solid #E5E8F2;border-radius:18px;padding:18px;min-width:0}
.ad-ch{display:flex;justify-content:space-between;align-items:center;gap:10px;flex-wrap:wrap;margin-bottom:6px}
.ad-ch h3{margin:0;font-size:16px}
.ad-link{border:0;background:none;color:#283593;font-weight:700;font-size:13px;padding:4px 0;text-decoration:underline}
.ad-row{display:flex;align-items:center;gap:12px;padding:11px 0;border-top:1px solid #EEF0F6}
.ad-row:first-of-type{border-top:0}
.ad-av{width:40px;height:40px;border-radius:50%;flex:none;display:grid;place-items:center;color:#fff;font-weight:800;background-size:cover;background-position:center}
.ad-rt{flex:1;min-width:0}
.ad-rt b{display:block;font-size:14px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.ad-rt small{display:block;font-size:12px;color:#5A6482;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.ad-btn{border:0;font-weight:700;font-size:13px;padding:8px 12px;border-radius:10px}
.ad-pill{font-size:12.5px;font-weight:700;padding:4px 10px;border-radius:999px;white-space:nowrap}
.ad-empty{color:#5A6482;font-size:13px;padding:8px 0}
.ad-qm{display:grid;gap:9px}
.ad-qm > button{display:flex;align-items:center;gap:10px;border:0;border-radius:12px;padding:12px 14px;color:#fff;font-weight:700;font-size:14px;text-align:left}
.ad-sub{display:grid;grid-template-columns:1fr 1fr;gap:8px}
.ad-sub button{border:1px solid #E5E8F2;background:#F7F8FC;border-radius:10px;padding:10px;font-weight:700;font-size:13px;color:#283593;display:flex;gap:6px;align-items:center}
.ad-tw{overflow-x:auto}
.ad-tw table{width:100%;border-collapse:collapse;min-width:560px}
.ad-tw th{font-size:12px;font-weight:700;color:#5A6482;text-align:left;padding:9px 8px;border-bottom:1px solid #E5E8F2}
.ad-tw td{font-size:13.5px;padding:11px 8px;border-bottom:1px solid #F0F2F7}
.ad-dot{width:10px;height:10px;border-radius:50%;flex:none}
.ad-live{display:grid;grid-template-columns:1fr;column-gap:28px}
.ad-on{position:relative;flex:none}
.ad-on::after{content:"";position:absolute;right:-1px;bottom:-1px;width:12px;height:12px;border-radius:50%;background:#1E9E57;border:2px solid #fff}
.ad-seg{display:flex;gap:6px}
.ad-seg button{border:1px solid #E5E8F2;background:#fff;border-radius:10px;padding:7px 12px;font-size:13px;color:#10173A}
.ad-seg button.on{background:#141C5E;color:#fff;border-color:#141C5E;font-weight:700}
.ad-bar{height:10px;background:#ECEEFB;border-radius:6px;margin-top:4px}
.ad-bar i{display:block;height:10px;background:#283593;border-radius:6px}
@media (min-width:641px){
  /* as many cards per row as fit (4 on a wide screen, 2 on a narrow window) */
  .ad-kpis{grid-template-columns:repeat(auto-fit,minmax(220px,1fr))}
}
@media (min-width:760px){
  .ad-live{grid-template-columns:1fr 1fr}
}
@media (min-width:1000px){
  .ad-two{grid-template-columns:2fr 1fr}
}
@media (max-width:640px){
  .ad-pillars{grid-template-columns:1fr}
  .ad-kpi{flex-direction:column;align-items:flex-start;gap:8px}
  .ad-kpi .ad-kn{font-size:22px}
  /* phone: main numbers on a navy board, the rest as small white cards */
  .ad-kpis{gap:8px}
  html:not(.ea-x) body .ad-kpis .ad-kpi{padding:10px 12px;border-radius:14px!important;gap:2px;box-shadow:0 4px 12px rgba(15,26,61,.05)!important}
  .ad-kpis .ad-kpi .ad-ki{display:none}
  .ad-kpis .ad-kpi .ad-kl{font-size:11.5px}
  .ad-kpis .ad-kpi .ad-kn{font-size:20px;margin:1px 0}
  .ad-kpis .ad-kpi .ad-ks{font-size:11px;line-height:1.35}
  .ad-kpis.ad-board{position:relative;background:linear-gradient(135deg,#1B2667,#0E1540);border-radius:18px;padding:32px 12px 12px;gap:8px}
  .ad-kpis.ad-board .ad-board-eye{display:block;position:absolute;top:12px;left:15px;color:#F2C45A;font-size:10.5px;font-weight:800;letter-spacing:1.2px}
  html:not(.ea-x) body .ad-kpis.ad-board .ad-kpi{background:rgba(255,255,255,.07)!important;border:1px solid rgba(255,255,255,.13)!important;
    border-bottom:1px solid rgba(255,255,255,.13)!important;box-shadow:none!important;border-radius:12px!important;flex-direction:row;align-items:center;gap:9px;padding:9px 10px}
  html:not(.ea-x) body .ad-kpis.ad-board .ad-kpi .ad-ki{display:grid;width:24px;height:24px;background:transparent!important;color:#F2C45A!important}
  html:not(.ea-x) body .ad-kpis.ad-board .ad-kpi .ad-kl{color:#C9D0F2!important}
  html:not(.ea-x) body .ad-kpis.ad-board .ad-kpi .ad-kn{color:#fff!important;font-size:19px}
  html:not(.ea-x) body .ad-kpis.ad-board .ad-kpi .ad-ks{color:#9FD8B5!important}
  html:not(.ea-x) body .ad-kpis.ad-board .ad-kpi[data-warn] .ad-ks{color:#FFB3BC!important}
}

/* Side menu */
.ad-side{position:fixed;top:0;bottom:0;left:0;width:250px;z-index:9500;background:#141C5E;color:#fff;display:flex;flex-direction:column;
  transform:translateX(-105%);transition:transform .25s ease;box-shadow:8px 0 30px rgba(0,0,0,.25)}
.ad-side.open{transform:none}
.ad-shade{position:fixed;inset:0;z-index:9400;background:rgba(10,15,40,.3);display:none}
.ad-shade.open{display:block}
.ad-brand{padding:16px 16px 14px;border-bottom:1px solid rgba(255,255,255,.1)}
.ad-logo{background:#fff;border-radius:12px;padding:8px 10px}
.ad-logo img{display:block;width:100%;height:auto}
.ad-brand small{display:block;color:#FF9AA5;font-weight:700;font-size:12.5px;margin-top:8px;text-align:center;letter-spacing:.3px}
.ad-nav{flex:1;overflow:auto;padding:10px}
.ad-nav h4{margin:14px 10px 4px;font-size:10.5px;letter-spacing:1.6px;color:#FF9AA5;font-weight:800}
.ad-nav button{width:100%;display:flex;align-items:center;gap:12px;border:0;background:none;color:#D9DDF5;padding:9px 12px;border-radius:12px;font-size:14px;text-align:left;cursor:pointer}
.ad-nav button:hover{background:rgba(255,255,255,.08);color:#fff}
.ad-nav button.on{background:#C8102E;color:#fff;font-weight:700}
.ad-foot{padding:12px;border-top:1px solid rgba(255,255,255,.1)}
.ad-foot div{border:1px solid rgba(255,255,255,.16);border-radius:14px;padding:10px;text-align:center;font-weight:700;color:#FFB3BC;font-size:13px;margin-bottom:6px}
.ad-foot button{width:100%;display:flex;align-items:center;gap:10px;border:0;background:none;color:#FF9AA5;padding:9px 12px;border-radius:12px;font-size:14px;cursor:pointer}
.ad-tabs{display:flex;gap:8px;overflow-x:auto;margin:0 0 14px;padding:4px;background:#ECEEFB;border-radius:14px;scrollbar-width:none}
.ad-tabs::-webkit-scrollbar{display:none}
.ad-tabs button{flex:none;border:0;background:none;color:#283593;font-weight:700;font-size:14px;padding:10px 14px;border-radius:10px;cursor:pointer;white-space:nowrap}
.ad-tabs button.on{background:#283593;color:#fff;box-shadow:0 4px 12px rgba(26,34,112,.2)}
body.ea-admin-on #bottomNav > button[data-page]:not([data-page="dashboard"]):not(.ad-nb){display:none!important}
#bottomNav .ad-nb{position:relative}
#bottomNav .ad-nb em{position:absolute;top:2px;left:calc(50% + 6px);min-width:18px;height:18px;border-radius:9px;background:#C8102E;color:#fff;font-size:11px;font-style:normal;font-weight:800;line-height:18px;padding:0 5px;box-sizing:border-box}
/* menu button in the header (computer); on phones the bottom bar has "Menu" */
.ad-topmenu{display:none;flex:none;margin-left:auto;margin-right:8px;height:44px;padding:0 14px;border-radius:12px;border:1px solid rgba(255,255,255,.22);
  background:rgba(255,255,255,.1);color:#fff;align-items:center;gap:8px;font-weight:700;font-size:14px;cursor:pointer}
.ad-topmenu + #ntBell{margin-left:0}
@media (min-width:1100px){
  body.ea-admin-on .container{max-width:1280px}
  body.ea-admin-on #bottomNav{display:none!important}
  body.ea-admin-on .ad-topmenu{display:flex}
  body.ea-admin-on .ad-burger{display:none}
}
/* wide screen: the side menu stays open on the left */
@media (min-width:1180px){
  body.ea-admin-on{padding-left:250px}
  body.ea-admin-on .ad-side{transform:none;box-shadow:none;z-index:900}
  body.ea-admin-on .ad-shade{display:none!important}
  body.ea-admin-on .ad-topmenu{display:none!important}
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
// SIDE MENU – grouped by the three jobs
// =====================================

// Pages that belong together show as ONE menu item; inside, tabs switch between them.
const GROUPS = [
  { name: "Students", ic: "users", pages: [["adminStudents", "Manage & approve"], ["adminProfiles", "Profiles"]] },
  { name: "Teachers", ic: "teacher", pages: [["adminTeachers", "Manage"], ["adminTeacherProfiles", "Profiles"]] },
  { name: "IELTS Tests & Practice", ic: "library", pages: [["adminTests", "All tests"], ["adminMock", "Mock tests"], ["adminMockCert", "Certificates"], ["adminListening", "Listening"],
    ["adminReading", "Reading"], ["adminWriting", "Writing"], ["adminSpeaking", "Speaking"]] }
];
const groupOf = page => GROUPS.find(g => g.pages.some(([p]) => p === page));

const MENU = [
  ["01 · MANAGEMENT", ["adminStudents", "adminProfiles", "adminTeachers", "adminTeacherProfiles", "adminStaff", "adminBatches", "adminCourses", "adminPayments", "adminClasses", "adminTests", "adminMock", "adminListening",
    "adminReading", "adminWriting", "adminSpeaking", "manageMaterials", "videoLessons", "adminNotices", "adminNotify", "adminPartner"]],
  ["02 · MONITORING", ["adminHomework", "adminTestResults", "adminAuditLogs", "adminBugs"]],
  ["03 · ANALYTICS", ["adminAcademic", "adminBatchProgress", "adminReports", "leaderboard"]],
  ["04 · SETTINGS", ["adminSettings", "adminBackup"]]
];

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
// light up the menu item of the page that is open (Overview when none)
function markSide(page) {
  const side = $("adSide");
  if (!side) return;
  const g = page ? groupOf(page) : null;
  const pages = g ? g.pages.map(([p]) => p) : [page];
  side.querySelectorAll(".ad-nav button").forEach(b => {
    b.classList.toggle("on", page ? pages.includes(b.dataset.page) : !b.dataset.page);
  });
}
function goHome() {
  markSide(null);
  closeSide();
  const content = $("contentSection");
  if (content && !content.classList.contains("hidden")) {
    const back = $("backBtn");
    if (back) back.click();
  }
  window.scrollTo({ top: 0, behavior: "smooth" });
}

function tiles() {
  // every admin page, read from the dashboard tiles (modules add theirs later)
  const out = {};
  document.querySelectorAll("#adminDashboard .ea-tiles .tool-item[data-page]").forEach(b => {
    if (b.hidden) return;
    out[b.dataset.page] = ((b.querySelector(".ea-tile-label") || b.querySelector("span") || b).textContent || "").trim();
  });
  return out;
}

function buildSide() {
  let side = $("adSide");
  if (!side) {
    const shade = add(document.body, "div", null, "ad-shade");
    shade.id = "adShade";
    shade.addEventListener("click", closeSide);
    side = add(document.body, "aside", null, "ad-side");
    side.id = "adSide";
    side.setAttribute("aria-label", "Admin menu");
  }
  const pages = tiles();
  const sig = JSON.stringify(pages);
  if (side.dataset.sig === sig) return;
  side.dataset.sig = sig;

  side.innerHTML = "";
  const brand = add(side, "div", null, "ad-brand");
  const logo = add(brand, "div", null, "ad-logo");
  const img = add(logo, "img");
  img.src = "icons/logo-full.png";
  img.alt = "English Achievers – An IELTS Coaching Centre";
  add(brand, "small", "IELTS Learning Management");

  const nav = add(side, "nav", null, "ad-nav");
  const home = add(nav, "button", null, "on");
  home.type = "button";
  home.innerHTML = icon("home", 20);
  add(home, "span", "Overview");
  home.addEventListener("click", goHome);

  const used = new Set();
  const item = page => {
    if (!pages[page] || used.has(page)) return;
    const g = groupOf(page);
    if (g) {
      // one entry for the whole group: opens its first page, the rest are tabs
      const first = g.pages.map(([p]) => p).find(p => pages[p]);
      g.pages.forEach(([p]) => used.add(p));
      const b = add(nav, "button");
      b.type = "button";
      b.dataset.page = first;
      b.innerHTML = icon(g.ic, 20);
      add(b, "span", g.name);
      return;
    }
    used.add(page);
    const b = add(nav, "button");
    b.type = "button";
    b.dataset.page = page;             // opens through its own module
    b.innerHTML = page === "adminTeacherProfiles" ? icon("teacher", 20) : page === "adminClasses" ? icon("calendar", 20) : page === "adminTests" ? icon("library", 20) : page === "videoLessons" ? icon("video", 20) : iconFor(page, 20);
    add(b, "span", pages[page]);
  };
  MENU.forEach(([title, list]) => {
    if (!list.some(p => pages[p])) return;
    add(nav, "h4", title);
    list.forEach(item);
  });
  const rest = Object.keys(pages).filter(p => !used.has(p));
  if (rest.length) { add(nav, "h4", "MORE"); rest.forEach(item); }

  const foot = add(side, "div", null, "ad-foot");
  add(foot, "div", "Dream Big – It Will Come True");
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
  const safe = p => p.catch(() => null);
  const [users, batches, assigns, subs, attempts, items, mocks, logs, fees] = await Promise.all([
    safe(getDocs(collection(db, "users"))),
    safe(getDocs(collection(db, "batches"))),
    safe(getDocs(collection(db, "assignments"))),
    safe(recentWork("submissions", 92)),          // waiting + last 92 days (charts show 90 at most)
    safe(recentWork("practiceAttempts", 92)),
    safe(getDocs(collection(db, "practiceItems"))),
    safe(getDocs(collection(db, "mockResults"))),
    safe(getDocs(query(collection(db, "activityLogs"), orderBy("createdAt", "desc"), limit(5)))),
    safe(feeTotals())                              // Payments & Fees (null until the rules are published)
  ]);
  const list = s => { const a = []; if (s) s.forEach(d => a.push({ id: d.id, ...d.data() })); return a; };
  return {
    users: list(users), batches: list(batches), assigns: list(assigns), subs: list(subs), attempts: list(attempts),
    items: list(items), mocks: list(mocks), logs: list(logs), fees
  };
}

function attemptBand(a) {
  if (a.skill === "listening" || a.skill === "reading") {
    try { const j = JSON.parse(a.answerText || "{}"); if (j.correct === null) return null; return band(Number(j.correct) || 0, Number(j.total) || 0, a.skill); } catch (e) { return null; }
  }
  return a.status === "reviewed" && typeof a.score === "number" ? a.score : null;
}

// =====================================
// DRAW
// =====================================

function open(page) {
  const b = document.querySelector('#adminDashboard .ea-tiles [data-page="' + page + '"]');
  if (b) b.click();
}

function card(parent, title, linkText, page) {
  const c = add(parent, "div", null, "ad-card");
  const h = add(c, "div", null, "ad-ch");
  add(h, "h3", title);
  if (linkText) {
    const l = add(h, "button", linkText + " →", "ad-link");
    l.type = "button";
    l.addEventListener("click", () => open(page));
  }
  return c;
}

function kpi(parent, ic, bg, ink, label, num, sub, subInk, page) {
  const k = add(parent, page ? "button" : "div", null, "ad-kpi");
  if (page) k.type = "button";
  const i = add(k, "div", null, "ad-ki");
  i.style.background = bg; i.style.color = ink;
  i.innerHTML = icon(ic, 22);
  const t = add(k, "div");
  t.style.minWidth = "0";
  add(t, "div", label, "ad-kl");
  add(t, "div", num, "ad-kn");
  const s = add(t, "div", sub, "ad-ks");
  s.style.color = subInk || ink;
  if ((subInk || ink) === "#C8102E" && page !== "adminTests") k.dataset.warn = "1";   // a problem: light red on the phone's navy board
  if (page) k.addEventListener("click", () => open(page));
  return k;
}

function sectionHead(parent, id, n, title, sub) {
  const s = add(parent, "section", null, "ad-sec");
  s.id = id;
  const h = add(s, "div", null, "ad-sh");
  add(h, "i", n);
  add(h, "h2", title);
  add(h, "span", sub);
  return s;
}

// =====================================
// TABS inside a grouped page (Students / Teachers / IELTS Tests)
// =====================================
function showTabs(page) {
  const sec = $("contentSection"), pc = $("pageContent");
  if (!sec || !pc) return;
  let bar = $("adTabs");
  const g = admin ? groupOf(page) : null;
  if (!g) { if (bar) bar.style.display = "none"; return; }
  const pages = tiles();
  const list = g.pages.filter(([p]) => pages[p]);
  if (list.length < 2) { if (bar) bar.style.display = "none"; return; }
  if (!bar) { bar = document.createElement("div"); bar.id = "adTabs"; bar.className = "ad-tabs"; }
  if (bar.nextElementSibling !== pc) pc.before(bar);
  bar.style.display = "";
  bar.innerHTML = "";
  list.forEach(([p, label]) => {
    const b = add(bar, "button", label, p === page ? "on" : "");
    b.type = "button";
    b.dataset.page = p;                // opens through its own module
  });
  const on = bar.querySelector(".on");
  if (on) on.scrollIntoView({ block: "nearest", inline: "center" });
}
window.addEventListener("click", e => {
  if (!admin) return;
  if (e.target.closest("#backBtn") || e.target.closest('#bottomNav [data-page="dashboard"]')) { showTabs(null); markSide(null); return; }
  const b = e.target.closest("[data-page]");
  if (!b || b.dataset.page === "adMenu") return;
  const page = b.dataset.page;
  setTimeout(() => { showTabs(page); markSide(page === "dashboard" ? null : page); }, 0);
}, true);

// =====================================
// BOTTOM BAR (phone) – Home · Students · Classes · Menu
// =====================================
const MENU_SVG = '<svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><path d="M4 6h16M4 12h16M4 18h16"/></svg>';
function topMenu() {
  const bar = document.querySelector(".topbar");
  let b = $("adTopMenu");
  if (!admin) { if (b) b.remove(); return; }
  if (!bar || b) return;
  b = document.createElement("button");
  b.id = "adTopMenu";
  b.type = "button";
  b.className = "ad-topmenu";
  b.setAttribute("aria-label", "Open menu");
  b.innerHTML = '<svg width="20" height="20" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><circle cx="12" cy="5" r="2"/><circle cx="12" cy="12" r="2"/><circle cx="12" cy="19" r="2"/></svg><span>Menu</span>';
  const before = $("ntBell") || $("logoutBtn");
  if (before) before.before(b); else bar.appendChild(b);
  b.addEventListener("click", openSide);
}

function adminNav() {
  topMenu();
  const nav = $("bottomNav");
  if (!nav) return;
  if (!admin) { nav.querySelectorAll(".ad-nb").forEach(b => b.remove()); return; }
  if (nav.querySelector(".ad-nb")) { navBadge(); return; }
  const home = nav.querySelector('[data-page="dashboard"]');
  if (!home) return;
  let after = home;
  [["adminStudents", "Students", icon("users", 22)],
   ["adminClasses", "Classes", icon("calendar", 22)],
   ["adMenu", "Menu", MENU_SVG]].forEach(([page, label, svg]) => {
    const b = document.createElement("button");
    b.type = "button";
    b.dataset.page = page;
    b.dataset.eaIc = "1";
    b.className = "ad-nb";
    const sp = add(b, "span", null, "ea-nav-ic");
    sp.innerHTML = svg;
    add(b, "small", label);
    after.after(b);
    after = b;
  });
  navBadge();
}
function navBadge() {
  const b = document.querySelector('#bottomNav [data-page="adminStudents"]');
  if (!b) return;
  const n = data ? data.users.filter(u => u.role === "student" && u.status === "pending").length : 0;
  let em = b.querySelector("em");
  if (!n) { if (em) em.remove(); return; }
  if (!em) em = add(b, "em");
  em.textContent = n > 99 ? "99+" : String(n);
}
(function watchNav() {
  const nav = $("bottomNav");
  if (nav) new MutationObserver(() => { if (admin && !nav.querySelector(".ad-nb")) adminNav(); }).observe(nav, { childList: true });
  else setTimeout(watchNav, 500);
})();
window.addEventListener("click", e => {
  if (!admin) return;
  const b = e.target.closest("#bottomNav .ad-nb");
  if (!b) return;
  if (b.dataset.page === "adMenu") {
    e.preventDefault();
    e.stopImmediatePropagation();
    openSide();
    return;
  }
  closeSide();                         // Students / Classes open through their own modules, like the side menu
}, true);

function draw() {
  const dash = $("adminDashboard");
  if (!dash || !admin) return;
  style();
  document.body.classList.add("ea-admin-on");
  buildSide();
  adminNav();

  let root = $("adRoot");
  if (!root) {
    root = document.createElement("div");
    root.id = "adRoot";
    root.className = "ad";
    dash.prepend(root);
  }
  root.innerHTML = "";
  const D = data;
  const now = Date.now();
  const t = today();
  const students = D ? D.users.filter(u => u.role === "student") : [];
  const teachers = D ? D.users.filter(u => u.role === "teacher") : [];
  const activeTeachers = teachers.filter(x => x.status !== "inactive" && x.status !== "rejected");
  const pending = students.filter(u => u.status === "pending").sort((a, b) => ms(b.createdAt) - ms(a.createdAt));
  const userById = {};
  if (D) D.users.forEach(u => { userById[u.id] = u; });

  // ---------- top bar
  const top = add(root, "div", null, "ad-top");
  const burger = add(top, "button", null, "ad-burger");
  burger.type = "button";
  burger.setAttribute("aria-label", "Open menu");
  burger.innerHTML = '<svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" aria-hidden="true"><path d="M4 6h16M4 12h16M4 18h16"/></svg>';
  burger.addEventListener("click", openSide);
  const tt = add(top, "div");
  add(tt, "h1", "Admin Dashboard");
  add(tt, "p", "Management · Monitoring · Analytics");
  const me = add(top, "div", null, "ad-me");
  // (the bell is now in the header for everyone – notify.js; waiting students show on the Students button)
  const av = add(me, "div", admin.photo ? "" : (admin.name || "A").split(" ").map(w => w[0]).slice(0, 2).join("").toUpperCase(), "ad-me-av");
  if (admin.photo) av.style.backgroundImage = "url(" + admin.photo + ")";

  // ---------- when the numbers were read + Refresh
  const upd = add(root, "div", null, "ad-upd");
  const updT = add(upd, "span", updatedText());
  const rb = add(upd, "button", "↻ Refresh");
  rb.type = "button";
  rb.addEventListener("click", async () => { rb.disabled = true; rb.textContent = "Refreshing…"; await refresh(true); });
  clearInterval(window.__adUpdTimer);
  window.__adUpdTimer = setInterval(() => { if (updT.isConnected) updT.textContent = updatedText(); }, 30000);

  // ---------- banner
  const ban = add(root, "div", null, "ad-banner");
  const bl = add(ban, "div");
  bl.style.flex = "1 1 300px";
  add(bl, "div", "IELTS LEARNING MANAGEMENT SYSTEM", "ad-eye");
  add(bl, "h2", "Welcome back, " + (admin.name || "Admin").split(" ")[0]);
  add(bl, "p", "Run the institute, watch the learning, and measure the results.");

  if (!D) { add(root, "p", "Loading the dashboard…", "ad-empty"); return; }

  // =========================== 01 MANAGEMENT
  const m = sectionHead(root, "adSecM", "01", "Management", "Students, teachers, batches and tests");
  const k1 = add(m, "div", null, "ad-kpis ad-board");
  add(k1, "div", "AT A GLANCE", "ad-board-eye");   // shown on phones only
  const activeBatches = D.batches.filter(b => b.status !== "inactive" && b.status !== "archived");
  const mix = {};
  const COURSE_FULL = { academic: "Academic", general: "General Training", spoken: "Spoken English", mixed: "Mixed" };
  activeBatches.forEach(b => { const c = COURSE_FULL[b.ieltsModule] || "Other"; mix[c] = (mix[c] || 0) + 1; });
  const tests = D.items.filter(i => ["listening", "reading", "writing", "speaking"].includes(i.skill));
  kpi(k1, "users", "#ECEEFB", "#283593", "Students", String(students.filter(u => u.status !== "rejected").length),
    pending.length ? pending.length + " waiting for approval" : "All approved", pending.length ? "#C8102E" : "#17724B", "adminStudents");
  const noBatch = activeTeachers.filter(x => !batchIds(x).length).length;
  kpi(k1, "teacher", "#E5F4EC", "#17724B", "Teachers", String(activeTeachers.length),
    noBatch ? noBatch + " without a batch" : "All have batches", noBatch ? "#C8102E" : "#17724B", "adminTeachers");
  kpi(k1, "school", "#FFF3DD", "#9A6200", "Batches", String(activeBatches.length),
    Object.entries(mix).map(([c, n]) => c + " " + n).join(" · ") || "No batches yet", "#9A6200", "adminBatches");
  kpi(k1, "book", "#FDE8EB", "#C8102E", "IELTS & Mock Tests", String(tests.length),
    "Practice " + tests.filter(i => !i.forMock).length + " · Mock " + tests.filter(i => i.forMock).length, "#C8102E", "adminTests");

  if (D.fees) {
    const kf = add(m, "div", null, "ad-kpis");
    kpi(kf, "wallet", "#E5F4EC", "#17724B", "Fees this month", money(D.fees.collectedMonth),
      D.fees.paymentsMonth + (D.fees.paymentsMonth === 1 ? " payment" : " payments"), "#17724B", "adminPayments");
    kpi(kf, "clock", "#FDE8EB", "#C8102E", "Fees due", money(D.fees.due),
      D.fees.dueStudents ? D.fees.dueStudents + (D.fees.dueStudents === 1 ? " student" : " students") + " still to pay" : "Nobody owes",
      D.fees.dueStudents ? "#C8102E" : "#17724B", "adminPayments");
  }

  const m2 = add(m, "div", null, "ad-two");
  const ap = card(m2, "Students waiting for approval", "Open Students", "adminStudents");
  if (!pending.length) add(ap, "div", "🎉 No one is waiting. New registrations will appear here.", "ad-empty");
  pending.slice(0, 4).forEach(u => {
    const r = add(ap, "div", null, "ad-row");
    avatar(r, u.name, u.photo);
    const tx = add(r, "div", null, "ad-rt");
    add(tx, "b", u.name || u.email || "Student");
    add(tx, "small", ({ academic: "IELTS Academic", general: "IELTS General Training", spoken: "Spoken English" }[u.ieltsModule] || "Course not chosen") + " · " + ago(ms(u.createdAt)));
    const ev = add(tx, "small", u.emailVerified ? "✓ Email verified" : "✗ Email not verified yet");
    ev.style.cssText = "font-weight:700;color:" + (u.emailVerified ? "#17724B" : "#C8102E");
    const ok = add(r, "button", "Approve", "ad-btn");
    ok.type = "button"; ok.style.background = "#E5F4EC"; ok.style.color = "#17724B";
    const no = add(r, "button", "Reject", "ad-btn");
    no.type = "button"; no.style.background = "#FDE8EB"; no.style.color = "#C8102E";
    const set = async (status, btn) => {
      if (status === "rejected" && !(await eaConfirm("Reject " + (u.name || "this student") + "?"))) return;
      if (status === "active" && !u.emailVerified &&
        !(await eaConfirm((u.name || "This student") + " has not verified the email yet (" + (u.email || "") + ").\nApprove anyway?"))) return;
      btn.disabled = true;
      btn.textContent = "…";
      try {
        await updateDoc(doc(db, "users", u.id), { status });
        u.status = status;
        draw();
      } catch (e) { alert("Could not save: " + e.message); btn.disabled = false; btn.textContent = status === "active" ? "Approve" : "Reject"; }
    };
    ok.addEventListener("click", () => set("active", ok));
    no.addEventListener("click", () => set("rejected", no));
  });
  if (pending.length > 4) add(ap, "div", "+ " + (pending.length - 4) + " more in Students", "ad-empty");

  const qm = card(m2, "Quick management");
  const q = add(qm, "div", null, "ad-qm");
  const qb = (ic, text, bg, fn) => {
    const b = add(q, "button");
    b.type = "button"; b.style.background = bg;
    b.innerHTML = icon(ic, 20);
    add(b, "span", text);
    b.addEventListener("click", fn);
    return b;
  };
  qb("school", "Create a batch", "#283593", () => open("adminBatches"));
  qb("teacher", "Add a teacher", "#17724B", () => open("adminTeachers"));
  const sub = document.createElement("div");
  sub.className = "ad-sub";
  sub.style.display = "none";
  qb("book", "Create an IELTS test", "#9A6200", () => { sub.style.display = sub.style.display === "none" ? "grid" : "none"; });
  q.appendChild(sub);
  [["adminListening", "Listening"], ["adminReading", "Reading"], ["adminWriting", "Writing"], ["adminSpeaking", "Speaking"]]
    .forEach(([page, text]) => {
      const b = add(sub, "button");
      b.type = "button";
      b.innerHTML = iconFor(page, 16);
      add(b, "span", text);
      b.addEventListener("click", () => open(page));
    });
  qb("award", "Schedule a Mock day", "#C8102E", () => open("adminMock"));
  qb("megaphone", "Post a notice", "#141C5E", () => open("adminNotices"));

  // =========================== 02 MONITORING
  const mo = sectionHead(root, "adSecMo", "02", "Monitoring", "Assignments, submissions, feedback and academic activity");
  const waitW = D.attempts.filter(a => a.status === "submitted" && a.skill === "writing");
  const waitS = D.attempts.filter(a => a.status === "submitted" && a.skill === "speaking");
  const waitH = D.subs.filter(s => s.status === "submitted");
  const waitM = D.mocks.filter(r => r.stage === "done" && ((r.writing && r.writingBand == null) || r.speakingBand == null));
  const waiting = [...waitW, ...waitS, ...waitH].map(a => ms(a.submittedAt)).filter(Boolean);
  const oldest = waiting.length ? Math.floor((now - Math.min(...waiting)) / DAY) : 0;
  const weekStart = ymd(new Date(now - 7 * DAY)), weekEnd = ymd(new Date(now + 7 * DAY));
  const weekAssigns = D.assigns.filter(a => typeof a.dueDate === "string" && a.dueDate >= weekStart && a.dueDate <= weekEnd);
  const studentsIn = id => students.filter(s => s.batchId === id && s.status === "active").length;
  const handedFor = id => new Set(D.subs.filter(s => s.assignmentId === id).map(s => s.studentId || s.id)).size;
  let expected = 0, handed = 0;
  weekAssigns.filter(a => a.dueDate <= t).forEach(a => { expected += studentsIn(a.batchId); handed += handedFor(a.id); });
  const online = Object.entries(presence).filter(([id, p]) => p && p.state === "online" && userById[id]);
  const k2 = add(mo, "div", null, "ad-kpis");
  kpi(k2, "check", "#FFF3DD", "#9A6200", "Waiting for feedback", String(waitW.length + waitS.length + waitH.length + waitM.length),
    "Writing " + waitW.length + " · Speaking " + waitS.length + " · Homework " + waitH.length + " · Mock " + waitM.length, "#5A6482", "adminTestResults");
  kpi(k2, "clock", "#FDE8EB", "#C8102E", "Oldest unscored answer", waiting.length ? oldest + (oldest === 1 ? " day" : " days") : "—",
    waiting.length ? (oldest > 2 ? "Over the 2-day target" : "Within the 2-day target") : "Nothing waiting", oldest > 2 ? "#C8102E" : "#17724B");
  kpi(k2, "clipboard", "#ECEEFB", "#283593", "Homework handed in", expected ? Math.min(100, Math.round(handed / expected * 100)) + "%" : "—",
    expected ? handed + " of " + expected + " this week" : "No homework due this week", "#5A6482", "adminHomework");
  const onK = kpi(k2, "online", "#E5F4EC", "#17724B", "Online now", String(online.length),
    "Students " + online.filter(([id]) => userById[id].role === "student").length + " · Teachers " +
    online.filter(([id]) => userById[id].role === "teacher").length, "#5A6482");
  onK.id = "adOnlineKpi";

  const mo2 = add(mo, "div", null, "ad-two");
  const at = card(mo2, "Assignments this week", "Homework Monitoring", "adminHomework");
  if (!weekAssigns.length) add(at, "div", "No homework due in the last or next 7 days.", "ad-empty");
  else {
    const tw = add(at, "div", null, "ad-tw");
    const tbl = add(tw, "table");
    const hr = add(add(tbl, "thead"), "tr");
    ["Assignment", "Batch", "Teacher", "Handed in", "Due", "Status"].forEach(h => add(hr, "th", h));
    const tbody = add(tbl, "tbody");
    weekAssigns.sort((a, b) => a.dueDate.localeCompare(b.dueDate)).slice(0, 8).forEach(a => {
      const tr = add(tbody, "tr");
      const n = handedFor(a.id), of = studentsIn(a.batchId);
      const b = D.batches.find(x => x.id === a.batchId);
      add(tr, "td", a.title || "Homework").style.fontWeight = "700";
      add(tr, "td", a.batchName || (b && b.name) || "–");
      add(tr, "td", a.teacherName || (userById[a.teacherId] || {}).name || "–");
      add(tr, "td", n + " / " + of);
      add(tr, "td", new Date(a.dueDate + "T00:00").toLocaleDateString("en-GB", { day: "numeric", month: "short" }));
      const st = add(tr, "td");
      const [txt, bg, ink] = of && n >= of ? ["Complete", "#E5F4EC", "#17724B"] : a.dueDate === t ? ["Due today", "#FFF3DD", "#9A6200"]
        : a.dueDate < t ? ["Overdue", "#FDE8EB", "#C8102E"] : ["Open", "#ECEEFB", "#283593"];
      const p = add(st, "span", txt, "ad-pill");
      p.style.background = bg; p.style.color = ink;
    });
  }
  const la = card(mo2, "Live activity", "View all", "adminActivities");
  if (!D.logs.length) add(la, "div", "No activity yet.", "ad-empty");
  const CAT = { session: "#283593", create: "#17724B", update: "#9A6200", delete: "#C8102E" };
  D.logs.forEach(l => {
    const r = add(la, "div", null, "ad-row");
    const dot = add(r, "span", null, "ad-dot");
    dot.style.background = CAT[l.category] || "#3949AB";
    const tx = add(r, "div", null, "ad-rt");
    const b = add(tx, "b", "");
    b.style.whiteSpace = "normal";
    b.style.fontWeight = "500";
    const nm = add(b, "strong", (l.actorName || l.actorEmail || "Someone") + " ");
    nm.style.fontWeight = "800";
    b.appendChild(document.createTextNode(String(l.action || "did something").replace(/^./, c => c.toLowerCase())));
    add(tx, "small", ago(ms(l.createdAt)));
  });

  // Live online users
  const lu = add(mo, "div", null, "ad-card");
  lu.id = "adLiveUsers";
  drawLive(lu, userById);

  // =========================== 03 ANALYTICS
  const an = sectionHead(root, "adSecA", "03", "Analytics", "Teacher activity and batch comparison");
  const seg = add(an.querySelector(".ad-sh"), "div", null, "ad-seg");
  seg.style.marginLeft = "auto";
  [[7, "7 days"], [30, "30 days"], [90, "This term"]].forEach(([d, text]) => {
    const b = add(seg, "button", text, d === period ? "on" : "");
    b.type = "button";
    b.addEventListener("click", () => { period = d; draw(); const s = $("adSecA"); if (s) s.scrollIntoView(); });
  });
  const from = now - period * DAY;
  const inP = a => ms(a.submittedAt) >= from;
  const an2 = add(an, "div", null, "ad-two");
  const ta = card(an2, "Teacher activity", "Teacher Activities", "adminTeacherActivities");
  if (!activeTeachers.length) add(ta, "div", "No teachers yet.", "ad-empty");
  else {
    const tw = add(ta, "div", null, "ad-tw");
    const tbl = add(tw, "table");
    const hr = add(add(tbl, "thead"), "tr");
    ["Teacher", "Batches", "Answers scored", "Avg. feedback time", "Homework set", "Students' avg band"].forEach(h => add(hr, "th", h));
    const tbody = add(tbl, "tbody");
    activeTeachers.forEach(x => {
      const ids = batchIds(x);
      const scored = [...D.attempts, ...D.subs].filter(a => a.reviewedBy === x.id && ms(a.reviewedAt || a.submittedAt) >= from);
      const mockScored = D.mocks.filter(r => ([x.id, x.name].includes(r.writingBy) || [x.id, x.name].includes(r.speakingBy)) && ms(r.scoredAt || r.updatedAt) >= from).length;
      const times = scored.map(a => (ms(a.reviewedAt) - ms(a.submittedAt)) / DAY).filter(d => d >= 0 && isFinite(d) && d < 365);
      const fb = avg(times);
      const hw = D.assigns.filter(a => a.teacherId === x.id && ms(a.createdAt) >= from).length;
      const bands = D.attempts.filter(a => ids.includes(a.batchId) && inP(a)).map(attemptBand).filter(b => b != null);
      const tr = add(tbody, "tr");
      add(tr, "td", x.name || x.email || "Teacher").style.fontWeight = "700";
      add(tr, "td", String(ids.length));
      add(tr, "td", String(scored.length + mockScored));
      const ft = add(tr, "td");
      if (fb == null) ft.textContent = "–";
      else {
        const p = add(ft, "span", (fb < 1 ? Math.max(1, Math.round(fb * 24)) + " h" : fb.toFixed(1) + " days"), "ad-pill");
        p.style.background = fb <= 2 ? "#E5F4EC" : "#FFF3DD"; p.style.color = fb <= 2 ? "#17724B" : "#9A6200";
      }
      add(tr, "td", String(hw));
      const ab = avg(bands);
      add(tr, "td", ab == null ? "–" : half(ab).toFixed(1));
    });
  }
  const bc = card(an2, "Batch comparison – avg band", "Reports", "adminReports");
  const rows = activeBatches.map(b => {
    const bands = D.attempts.filter(a => a.batchId === b.id && inP(a)).map(attemptBand).filter(x => x != null);
    return { name: b.name || "Batch", v: avg(bands), n: bands.length };
  }).filter(r => r.v != null).sort((a, b) => b.v - a.v);
  if (!rows.length) add(bc, "div", "No scored practice in this period yet.", "ad-empty");
  rows.slice(0, 8).forEach(r => {
    const w = add(bc, "div");
    w.style.margin = "10px 0";
    w.title = r.name + ": band " + half(r.v).toFixed(1) + " from " + r.n + " answers";
    const top2 = add(w, "div");
    top2.style.cssText = "display:flex;justify-content:space-between;font-size:13px;gap:8px";
    add(top2, "span", r.name);
    add(top2, "b", half(r.v).toFixed(1));
    const bar = add(w, "div", null, "ad-bar");
    const fill = add(bar, "i");
    fill.style.width = Math.round(r.v / 9 * 100) + "%";
    add(w, "small", r.n + " scored answers").style.cssText = "font-size:12px;color:#5A6482";
  });
}

function drawLive(lu, userById) {
  lu.innerHTML = "";
  const h = add(lu, "div", null, "ad-ch");
  const left = add(h, "div");
  left.style.cssText = "display:flex;align-items:center;gap:10px;flex-wrap:wrap";
  add(left, "h3", "Live online users");
  const onl = Object.entries(presence).filter(([id, p]) => p && p.state === "online" && userById[id]);
  const pill = add(left, "span", "● " + onl.length + " online now", "ad-pill");
  pill.style.background = "#E5F4EC"; pill.style.color = "#17724B";
  const seg = add(h, "div", null, "ad-seg");
  [["all", "All"], ["student", "Students"], ["teacher", "Teachers"]].forEach(([k, text]) => {
    const b = add(seg, "button", text, liveFilter === k ? "on" : "");
    b.type = "button";
    b.addEventListener("click", () => { liveFilter = k; drawLive(lu, userById); });
  });
  const shown = onl.filter(([id]) => liveFilter === "all" || userById[id].role === liveFilter)
    .sort((a, b) => ms(b[1].last_changed) - ms(a[1].last_changed));
  if (!shown.length) { add(lu, "div", "Nobody is online right now.", "ad-empty"); return; }
  const grid = add(lu, "div", null, "ad-live");
  const ROLE = { student: ["Student", "#ECEEFB", "#283593"], teacher: ["Teacher", "#E5F4EC", "#17724B"], admin: ["Admin", "#FDE8EB", "#C8102E"] };
  shown.forEach(([id, p]) => {
    const u = userById[id];
    const r = add(grid, "div", null, "ad-row");
    r.style.borderTop = "1px solid #EEF0F6";
    const wrap = add(r, "div", null, "ad-on");
    avatar(wrap, u.name, u.photo);
    const tx = add(r, "div", null, "ad-rt");
    add(tx, "b", u.name || u.email || "User");
    const doing = p.doing && p.doing.text;
    add(tx, "small", doing ? (doing === "Dashboard" ? "On the dashboard" : "Doing: " + doing) : "Online");
    const [rt, bg, ink] = ROLE[u.role] || ["User", "#F1F3F8", "#3A4560"];
    const rp = add(r, "span", rt, "ad-pill");
    rp.style.background = bg; rp.style.color = ink;
    add(r, "small", since(ms(p.last_changed))).style.cssText = "font-size:12px;color:#5A6482;min-width:46px;text-align:right";
  });
}

// The dashboard keeps its numbers for 15 minutes, so going back and forth
// between pages does not read everything again (that was ~1,200 reads a
// visit). "↻ Refresh" reads now; a change the Admin makes also forces it.
const KEEP_MS = 15 * 60000;   // 15 minutes
let loadedAt = 0;
let stale = false;
const SHOWN = ["users", "batches", "assignments", "submissions", "practiceAttempts", "practiceItems", "mockResults"];
window.addEventListener("ea-wrote", e => { if (SHOWN.includes(e.detail && e.detail.col)) stale = true; });
async function refresh(force) {
  if (!admin) return;
  if (!force && !stale && data && Date.now() - loadedAt < KEEP_MS) { draw(); return; }
  try { data = await load(); loadedAt = Date.now(); stale = false; } catch (e) { console.error("Admin dashboard:", e); }
  draw();
}
function updatedText() {
  if (!loadedAt) return "Loading…";
  const m = Math.floor((Date.now() - loadedAt) / 60000);
  return "Updated " + (m < 1 ? "just now" : m + " min ago");
}

function startPresenceWatch() {
  if (presenceStop) return;
  try {
    presenceStop = onValue(rtdbRef(rtdb, "status"), snap => {
      presence = (snap && snap.val && snap.val()) || {};
      if (!data || !$("adLiveUsers")) return;
      const byId = {};
      data.users.forEach(u => { byId[u.id] = u; });
      drawLive($("adLiveUsers"), byId);
      const k = $("adOnlineKpi");
      if (k) {
        const on = Object.entries(presence).filter(([id, p]) => p && p.state === "online" && byId[id]);
        k.querySelector(".ad-kn").textContent = String(on.length);
        k.querySelector(".ad-ks").textContent = "Students " + on.filter(([id]) => byId[id].role === "student").length +
          " · Teachers " + on.filter(([id]) => byId[id].role === "teacher").length;
      }
    }, () => {});
  } catch (e) { /* ignore */ }
}

onAuthStateChanged(auth, async user => {
  admin = null;
  data = null;
  document.body.classList.remove("ea-admin-on");
  adminNav();
  showTabs(null);
  closeSide();
  if (typeof presenceStop === "function") { try { presenceStop(); } catch (e) { /* ignore */ } }
  presenceStop = null;
  presence = {};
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
    startPresenceWatch();
    refresh();
  } catch (e) {
    console.error("Admin dashboard:", e);
  }
});

// Keep the side menu up to date when modules add pages; close it after a choice
const obs = new MutationObserver(() => { if (admin && $("adSide")) buildSide(); });
(function watch() {
  const d = $("adminDashboard");
  if (d) obs.observe(d, { childList: true, subtree: true });
  else setTimeout(watch, 500);
})();
document.addEventListener("click", e => {
  if (e.target.closest("#adSide [data-page]")) setTimeout(closeSide, 0);
  if (admin && (e.target.closest("#backBtn") || e.target.closest('#bottomNav [data-page="dashboard"]'))) setTimeout(refresh, 300);
}, true);
document.addEventListener("pointerup", e => {
  if (e.target.closest("#adSide [data-page]")) setTimeout(closeSide, 120);
}, true);

// =====================================================
// "WHAT AM I DOING" – for the Live online users list
// Every user writes the page they are on next to their
// online status (status/<uid>/doing).
// =====================================================
(function trackDoing() {
  let last = "";
  function current() {
    const content = $("contentSection");
    if (!content || content.classList.contains("hidden")) return "Dashboard";
    const h = document.querySelector("#pageContent h2, #pageContent h1, #pageContent h3");
    return h && h.textContent.trim() ? h.textContent.trim().slice(0, 60) : "Using the app";
  }
  async function send(force) {
    const user = auth.currentUser;
    if (!user) { last = ""; return; }
    const text = current();
    if (text === last && !force) return;
    last = text;
    try {
      await rtdbSet(rtdbRef(rtdb, "status/" + user.uid + "/doing"), { text, at: rtdbServerTimestamp() });
    } catch (e) { /* the database may not allow it – then the list just says "Online" */ }
  }
  let timer = null;
  const later = () => { clearTimeout(timer); timer = setTimeout(() => send(false), 800); };
  const mo = new MutationObserver(later);
  (function watch() {
    const c = $("contentSection"), p = $("pageContent");
    if (c && p) {
      mo.observe(c, { attributes: true, attributeFilter: ["class"] });
      mo.observe(p, { childList: true });
    } else setTimeout(watch, 500);
  })();
  onAuthStateChanged(auth, user => { last = ""; if (user) setTimeout(() => send(true), 2500); });
  // the online status is rewritten on reconnect, so repeat now and then
  setInterval(() => send(true), 120000);
})();
