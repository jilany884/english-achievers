// =====================================================
// ENGLISH ACHIEVERS – ADMIN DASHBOARD (LMS)
// Search, bell and profile on top; welcome box (ea-welcome.js), Management, Monitoring and
// Live online users on the left; Quick actions, Recent activity and
// Notices on the right (one column on a phone).
// Side menu: always open on the left on a wide screen (1180px+), slides in from
// the ☰ button on a phone.
// =====================================================

import {
  auth, db, doc, getDoc, getDocs, updateDoc, collection, query, where, orderBy, limit,
  onAuthStateChanged, rtdb, rtdbRef, rtdbSet, onValue, rtdbServerTimestamp, recentWork,
  presenceLive, serverNow
} from "./firebase.js";
import { icon, iconFor } from "./theme.js";
import { comingClasses } from "./classes.js";
import { welcomeBox, welcomeOnline } from "./ea-welcome.js";

const $ = id => document.getElementById(id);
const DAY = 864e5;

let admin = null;
let data = null;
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
  if (!t) return "just now";             // saved a moment ago: the server time is not back yet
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
const AV = ["#2B3190", "#C41E30", "#6236A8", "#17724B", "#8A5A00", "#0C6B6B", "#A3376B"];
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
.ad-burger{border:0;background:#fff;width:44px;height:44px;border-radius:12px;display:grid;place-items:center;color:#141C5E;box-shadow:0 4px 12px rgba(26,34,112,.08);flex:none}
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
/* ===== new dashboard (Dec 2026): search on top, two columns, navy-headed panels ===== */
@media (min-width:600px){body.ea-admin-on:has(#dashboardSection:not(.hidden)) .topbar #ntBell{display:none!important}}
.adx-top{display:flex;align-items:center;gap:12px;margin:2px 0 18px;flex-wrap:wrap}
.adx-search{position:relative;flex:1 1 260px;max-width:520px;display:flex;align-items:center;gap:8px;background:#fff;border:1px solid #E2E6F0;
  border-radius:14px;padding:0 14px;height:46px;color:#7A84A0;box-shadow:0 4px 12px rgba(26,34,112,.05)}
.adx-search input{flex:1;min-width:0;border:0;outline:0;background:none;font:500 14px inherit;color:#10173A;height:44px;padding:0}
.adx-res{position:absolute;left:0;right:0;top:52px;z-index:50;background:#fff;border:1px solid #E2E6F0;border-radius:14px;padding:6px;
  box-shadow:0 14px 34px rgba(16,23,58,.16);max-height:380px;overflow:auto}
.adx-res button{width:100%;display:flex;align-items:center;gap:10px;border:0;background:none;border-radius:10px;padding:9px 10px;text-align:left;color:#283593}
.adx-res button:hover{background:#F2F4FB}
.adx-res b{display:block;font-size:14px;color:#10173A}
.adx-res small{display:block;font-size:12px;color:#6B7590}
.adx-none{font-size:13px;color:#6B7590;padding:10px}
.adx-me{margin-left:auto;display:flex;align-items:center;gap:10px}
.adx-bell{position:relative;width:46px;height:46px;border-radius:14px;border:1px solid #E2E6F0;background:#fff;color:#141C5E;display:grid;place-items:center;flex:none}
.adx-bell em{position:absolute;top:-5px;right:-5px;min-width:20px;height:20px;border-radius:10px;background:#C8102E;color:#fff;
  font:800 11px/20px Arial,sans-serif;font-style:normal;text-align:center;padding:0 5px}
.adx-prof{display:flex;align-items:center;gap:10px;border:1px solid #E2E6F0;background:#fff;border-radius:14px;padding:5px 14px 5px 6px;height:46px;text-align:left;color:#10173A}
.adx-prof b{display:block;font-size:13.5px;max-width:150px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.adx-prof small{display:block;font-size:11.5px;color:#6B7590}
.adx-face{width:34px;height:34px;border-radius:50%;display:grid;place-items:center;color:#fff;font:800 12px inherit;flex:none}
.adx-face.sm{width:28px;height:28px;font-size:10.5px;border:2px solid #fff;margin-left:-8px}
.adx-face.sm:first-child{margin-left:0}
.adx-face.more{background:#5A6482!important}
.adx-grid{display:grid;grid-template-columns:minmax(0,1fr);gap:16px;align-items:start}
.adx-l,.adx-r{display:grid;gap:16px;min-width:0}
/* ===== home (23 Dec 2026): welcome box + white cards ===== */
@font-face{font-family:"National Park";src:url(fonts/NationalPark-Regular.woff2) format("woff2");font-weight:400;font-display:swap}
@font-face{font-family:"National Park";src:url(fonts/NationalPark-Bold.woff2) format("woff2");font-weight:600 800;font-display:swap}
#adRoot,.ah-page{--bg:#fff;--ink:#141C5E;--mut:#56608A;--line:#E1E6F6;--soft:#E7EAFD;--blue:#2B3190;--red:#C41E30;--ok:#17724B;--bar:#B9C3F2;--trk:#E3E8F7;
  font-family:"National Park","Inter",system-ui,-apple-system,"Segoe UI",Roboto,Arial,sans-serif;color:var(--ink);letter-spacing:0}
html.ea-dark #adRoot,html.ea-dark .ah-page{--bg:#1A2142;--ink:#F1F3FF;--mut:#A8B1D8;--line:#2F3966;--soft:#2C366B;--blue:#A3ACFF;--red:#FF8FA0;--ok:#6CD6A2;--bar:#4A569C;--trk:#2F3966}
.ah-h{display:flex;justify-content:space-between;align-items:center;gap:10px;flex-wrap:wrap;min-height:44px;margin:6px 4px -6px}
.ah-h h2{margin:0!important;font-size:20px!important;font-weight:700;line-height:1.2;color:var(--ink)!important;letter-spacing:0}
.ah-h > button{border:0;background:none;color:var(--blue);font-weight:700;font-size:14px;min-height:44px;padding:0;display:flex;align-items:center;gap:3px}
.ah-c{background:var(--bg);border:0;border-radius:24px;color:var(--ink);text-align:left;min-width:0;font-size:14.5px;line-height:1.35}
.ah-c b{font-weight:700}
.ah-c small{display:block;font-size:13px;color:var(--mut)}
#adRoot small.warn,.ah-page small.warn{color:var(--red);font-weight:700}
#adRoot small.good{color:var(--ok);font-weight:700}
#adRoot button:focus-visible{outline:3px solid var(--blue);outline-offset:2px}
.ah-g2{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:12px}
.ah-g3{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:12px}
.ah-i{width:46px;height:46px;border-radius:50%;display:grid;place-items:center;flex:none}
.ah-i.sm{width:38px;height:38px}
.ah-i.blue{background:#E8EBFB;color:#2B3190}.ah-i.green{background:#E1F4EA;color:#17724B}.ah-i.gold{background:#FFF1D2;color:#8A5A00}
.ah-i.red{background:#FCE4E7;color:#C41E30}.ah-i.violet{background:#EFE7FB;color:#6236A8}.ah-i.teal{background:#DFF2F6;color:#0C6478}
html.ea-dark .ah-i.blue{background:#2A3366;color:#AEB6FF}html.ea-dark .ah-i.green{background:#173F33;color:#7BE0AF}html.ea-dark .ah-i.gold{background:#453716;color:#F5CD6D}
html.ea-dark .ah-i.red{background:#4A2030;color:#FF9AA8}html.ea-dark .ah-i.violet{background:#392A5E;color:#C9A9FF}html.ea-dark .ah-i.teal{background:#173C48;color:#7FD9EC}
.ah-tile{padding:16px;display:flex;flex-direction:column;justify-content:flex-start}
.ah-tt{display:flex;justify-content:space-between;align-items:center;gap:6px;margin-bottom:10px}
.ah-n{font-size:32px;font-weight:700;line-height:1;color:var(--ink)}
.ah-tile > b{display:block;font-size:16px}
.ah-list{padding:4px 16px}
.ah-row{width:100%;display:flex;align-items:center;gap:13px;padding:12px 0;border:0;background:none;color:inherit;text-align:left;font-size:14.5px;line-height:1.35}
.ah-list > .ah-row + .ah-row,.ah-ap + .ah-ap{border-top:1px solid var(--line)}
.ah-t{flex:1;min-width:0}
.ah-t b{display:block;font-size:15px;overflow-wrap:anywhere}
.ah-t b span{font-weight:400}
.ah-t:not(.wrap) small{white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.ah-tag{flex:none;font-size:12.5px;font-weight:700;color:var(--red)}
.ah-ap{padding:4px 0 14px}
.ah-ap .ah-t b{font-size:17px}
.ah-bts{display:flex;gap:10px}
.ah-btn{flex:1;min-height:46px;border:0;border-radius:12px;background:var(--soft);color:var(--ink);font-weight:700;font-size:15px;display:flex;align-items:center;justify-content:center;gap:8px;padding:0 10px}
.ah-btn.red{background:#C41E30;color:#fff}
.ah-btn:disabled{opacity:.6}
.ah-face{border-radius:50%;display:grid;place-items:center;color:#fff;font-weight:700;flex:none;position:relative;width:40px;height:40px;font-size:14px}
.ah-face.big{width:52px;height:52px;font-size:17px}
.ah-face.live::after{content:"";position:absolute;right:0;bottom:0;width:14px;height:14px;border-radius:50%;background:#1FA868;border:2.5px solid var(--bg)}
.ah-empty{color:var(--mut);font-size:14px;padding:12px 0}
.ah-upd{display:flex;align-items:center;gap:4px;font-size:13.5px;color:var(--mut)}
.ah-upd button{border:0;background:none;color:var(--ink);width:44px;height:44px;display:grid;place-items:center;margin-right:-10px}
.ah-hw{width:100%;display:grid;grid-template-columns:118px minmax(0,1fr);gap:18px;align-items:center;padding:18px 16px}
.ah-hw1{text-align:center}.ah-hw1 b{display:block;margin-top:6px}
.ah-hw2 > b{display:block;margin-top:10px}
.ah-ring{position:relative;display:block;width:104px;height:104px;margin:0 auto}
.ah-ring b{position:absolute;inset:0;display:grid;place-items:center;font-size:24px;margin:0}
.ah-bars{display:flex;gap:7px;align-items:flex-end;height:66px}
.ah-bars > span{flex:1;text-align:center;font-size:12px;line-height:1.2;color:var(--mut)}
.ah-bars i{display:block;border-radius:5px;background:var(--bar);margin-bottom:4px}
.ah-bars .on{color:var(--ink);font-weight:700}.ah-bars .on i{background:#C41E30}
.ah-cell{padding:15px 16px;display:flex;flex-direction:column;justify-content:flex-start;align-items:flex-start}
.ah-cell .ah-n{display:block;font-size:26px;line-height:1.15}.ah-n.warn{color:var(--red)}
.ah-cell b{display:block}
.ah-cnt{color:var(--ok);font-weight:700;font-size:14px}
.ah-lb{padding:16px}
.ah-seg{display:flex;gap:7px;flex-wrap:wrap}
.ah-seg button{border:0;min-height:42px;padding:0 16px;border-radius:21px;font-weight:700;font-size:14px;background:var(--soft);color:var(--mut)}
.ah-seg button.on{background:#1B2478;color:#fff}
html.ea-dark .ah-seg button.on{background:#fff;color:#141C5E}
.ah-people{display:grid;grid-template-columns:repeat(auto-fill,minmax(66px,1fr));gap:12px 4px;margin-top:16px}
.ah-people button{border:0;background:none;color:inherit;padding:4px 0;min-width:0;font-size:13px;line-height:1.3;border-radius:14px}
.ah-people button.on{background:var(--soft)}
.ah-people .ah-face{margin:0 auto 5px}
.ah-people b,.ah-people small{display:block;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;font-size:13px;padding:0 2px}
.ah-people small{font-size:12px}
.ah-pick{margin-top:12px;padding-top:12px;border-top:1px solid var(--line)}
.ah-q{text-align:center;font-weight:700;font-size:14px;padding:16px 4px 13px;display:block}
.ah-q .ah-i{width:50px;height:50px;margin:0 auto 8px}
.ah-sub{display:grid;grid-template-columns:1fr 1fr;gap:10px;padding:14px;margin-top:0}
.ah-sub[hidden]{display:none}
.ah-page{display:grid;gap:12px;max-width:760px;margin:0 auto}
.ah-page button{font-family:inherit;cursor:pointer}
.ah-days{flex:none;text-align:right;font-weight:700;font-size:15px}.ah-days.warn{color:var(--red)}
.ah-live{min-width:0}.ah-live .ah-h{margin-bottom:6px}
html.ea-dark #adRoot .adx-bell,html.ea-dark #adRoot .adx-prof,html.ea-dark #adRoot .ad-burger,html.ea-dark #adRoot .adx-res{background:var(--bg);border-color:var(--line);color:var(--ink)}
html.ea-dark #adRoot .adx-prof small,html.ea-dark #adRoot .adx-res small,html.ea-dark #adRoot .adx-none{color:var(--mut)}
html.ea-dark #adRoot .adx-res b{color:var(--ink)}html.ea-dark #adRoot .adx-res button{color:var(--blue)}
html.ea-dark #adRoot .adx-res button:hover{background:var(--soft)}
#adRoot .adx-l,#adRoot .adx-r{gap:12px}
#adRoot .adx-search{background:var(--bg);border:0;border-radius:16px;height:48px;color:var(--mut)}
#adRoot .adx-search input{color:var(--ink)!important;background:transparent!important;border:0!important;font-size:15px}
#adRoot .adx-search:focus-within{box-shadow:0 0 0 2px var(--blue)}
@media (min-width:900px) and (max-width:1199px),(min-width:1400px){.ah-wide4{grid-template-columns:repeat(4,minmax(0,1fr))}}
@media (min-width:1200px){.adx-r > .ah-h:first-child{margin-top:0}}
@media (max-width:640px){#adRoot .adx-top{margin-bottom:14px}}
@media (max-width:350px){.ah-hw{grid-template-columns:1fr}.ah-q{font-size:13px}}
body.ea-admin-on footer{display:flex;justify-content:space-between;align-items:center;gap:10px;flex-wrap:wrap;text-align:left;font-size:12px;color:#7A84A0;
  border-top:1px solid #E2E6F0;background:transparent;padding:14px 20px}
body.ea-admin-on footer strong{font-size:12px;font-weight:600;letter-spacing:0;color:#7A84A0}
@media (min-width:1200px){
  .adx-grid{grid-template-columns:minmax(0,1fr) 330px}
}
@media (max-width:640px){
  .adx-top{gap:8px}
  .adx-search{order:3;flex:1 1 100%;max-width:none}
  .adx-prof span{display:none}
  .adx-prof{padding:5px}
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
  ["PEOPLE", ["adminStudents", "adminProfiles", "adminTeachers", "adminTeacherProfiles", "adminStaff", "adminBatches", "adminPayments"]],
  ["LEARNING", ["adminCourses", "adminShortCourses", "adminClasses", "adminTests", "adminMock", "adminListening", "adminReading", "adminWriting", "adminSpeaking",
    "manageMaterials", "videoLessons", "adminHomework"]],
  ["MONITORING", ["adminTestResults", "adminAuditLogs", "adminBugs", "adminComplaints"]],
  ["REPORTS", ["adminAcademic", "adminBatchProgress", "adminReports", "leaderboard"]],
  ["MESSAGES", ["adminNotices", "adminPromos", "adminNotify", "adminPartner"]],
  ["SETTINGS", ["adminSettings", "adminBackup"]]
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
  const sig = JSON.stringify(pages) + "|" + (window.eaComplaintsNew || 0) + "|" + (window.eaPromoNew || 0);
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
  if (window.eaComplaintsSideCount) window.eaComplaintsSideCount();   // red count on Complain & Feedback
  if (window.eaPromoSideCount) window.eaPromoSideCount();             // red count on Pop-ups & offers (new requests)

  const foot = add(side, "div", null, "ad-foot");
  add(foot, "div", "Dream Big – It Will Come True");
  // the phone header has no ⓘ button, so About is here too
  if (window.eaNative && window.eaNative.openAbout) {
    const ab = add(foot, "button");
    ab.type = "button";
    ab.innerHTML = icon("help", 18);
    add(ab, "span", "About this app");
    ab.addEventListener("click", () => { closeSide(); window.eaNative.openAbout(); });
  }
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
  const midnight = new Date(); midnight.setHours(0, 0, 0, 0);
  const [users, batches, assigns, subs, attempts, items, mocks, logs, payWait, payDone, changes, notices, complaints] = await Promise.all([
    safe(getDocs(collection(db, "users"))),
    safe(getDocs(collection(db, "batches"))),
    safe(getDocs(collection(db, "assignments"))),
    safe(recentWork("submissions", 92)),          // waiting + last 92 days (charts show 90 at most)
    safe(recentWork("practiceAttempts", 92)),
    safe(getDocs(collection(db, "practiceItems"))),
    safe(getDocs(collection(db, "mockResults"))),
    safe(getDocs(query(collection(db, "activityLogs"), orderBy("createdAt", "desc"), limit(5)))),
    safe(getDocs(query(collection(db, "onlinePayments"), where("state", "==", "pending")))),
    safe(getDocs(query(collection(db, "onlinePayments"), where("decidedAt", ">=", midnight)))),
    safe(getDocs(collection(db, "classChanges"))),
    safe(getDocs(query(collection(db, "announcements"), where("active", "==", true)))),
    safe(getDocs(collection(db, "complaints")))      // Complain & Feedback (null until the rules are published)
  ]);
  const list = s => { const a = []; if (s) s.forEach(d => a.push({ id: d.id, ...d.data() })); return a; };
  const bs = list(batches);
  const classes = await comingClasses(bs.filter(b => b.status !== "inactive" && b.status !== "archived"), list(changes)).catch(() => []);
  return {
    users: list(users), batches: bs, assigns: list(assigns), subs: list(subs), attempts: list(attempts),
    items: list(items), mocks: list(mocks), logs: list(logs), classes, paid: list(payWait).concat(list(payDone)), notices: list(notices),
    complaints: complaints ? list(complaints) : null
  };
}


// =====================================
// DRAW
// =====================================

function open(page) {
  let b = document.querySelector('#adminDashboard .ea-tiles [data-page="' + page + '"]');
  if (b) { b.click(); return; }
  // No tile for this page (e.g. "View all" -> adminActivities): a hidden
  // button for one moment, so the module that owns the page opens it
  b = document.createElement("button");
  b.type = "button";
  b.hidden = true;
  b.dataset.page = page;
  ($("adminDashboard") || document.body).appendChild(b);
  b.click();
  b.remove();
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
// BOTTOM BAR (phone) – Home · Students · Tests · Reports · More
// =====================================
const MORE_SVG = '<svg width="22" height="22" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><circle cx="5" cy="12" r="2"/><circle cx="12" cy="12" r="2"/><circle cx="19" cy="12" r="2"/></svg>';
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
   ["adminTests", "Tests", icon("library", 22)],
   ["adminReports", "Reports", icon("chart", 22)],
   ["adMenu", "More", MORE_SVG]].forEach(([page, label, svg]) => {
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

// extra line icons (same style as theme.js)
const XI = {
  userPlus: '<path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2"/><circle cx="9" cy="7" r="4"/><path d="M19 8v6M22 11h-6"/>',
  card: '<rect x="2" y="5" width="20" height="14" rx="2"/><path d="M2 10h20"/>',
  zap: '<path d="M13 2 3 14h9l-1 8 10-12h-9z"/>',
  upload: '<path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><path d="m17 8-5-5-5 5"/><path d="M12 3v12"/>',
  msg: '<path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z"/>',
  bell: '<path d="M6 8a6 6 0 0 1 12 0c0 7 3 9 3 9H3s3-2 3-9"/><path d="M10.3 21a1.94 1.94 0 0 0 3.4 0"/>',
  wifi: '<path d="M5 12.6a10 10 0 0 1 14 0"/><path d="M8.5 16a5 5 0 0 1 7 0"/><path d="M2 9a15 15 0 0 1 20 0"/><path d="M12 20h.01"/>',
  trash: '<path d="M3 6h18"/><path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6"/><path d="M8 6V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2"/>',
  edit: '<path d="M12 20h9"/><path d="M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4Z"/>',
  login: '<path d="M15 3h4a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2h-4"/><path d="m10 17 5-5-5-5"/><path d="M15 12H3"/>',
  dots: '<circle cx="12" cy="5" r="1"/><circle cx="12" cy="12" r="1"/><circle cx="12" cy="19" r="1"/>'
};
function ic(name, size = 20) {
  if (!XI[name]) return icon(name, size);
  return '<svg xmlns="http://www.w3.org/2000/svg" width="' + size + '" height="' + size + '" viewBox="0 0 24 24" fill="none" stroke="currentColor" ' +
    'stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' + XI[name] + "</svg>";
}

// heading of one part of the home, with an optional link on the right
function section(parent, title, linkText, page) {
  const h = add(parent, "div", null, "ah-h");
  add(h, "h2", title);
  if (linkText) {
    const l = add(h, "button");
    l.type = "button";
    add(l, "span", linkText);
    l.insertAdjacentHTML("beforeend", icon("chev", 16));
    l.addEventListener("click", () => open(page));
  }
  return h;
}

const initials = s => String(s || "?").trim().split(/\s+/).map(w => w[0]).slice(0, 2).join("").toUpperCase() || "?";
function face(parent, u, cls) {
  const a = add(parent, "span", u.photo ? "" : initials(u.name || u.email), cls || "adx-face");
  let h = 0;
  String(u.name || u.email || "").split("").forEach(c => { h = (h + c.charCodeAt(0)) % AV.length; });
  a.style.background = AV[h];
  if (u.photo) { a.style.backgroundImage = "url(" + u.photo + ")"; a.style.backgroundSize = "cover"; a.style.backgroundPosition = "center"; }
  return a;
}

// ---------- "To check": every answer that waits for a mark, the oldest first.
// Marking is the teachers' work; here the Admin sees whose turn it is.
function waitingList() {
  const D = data, by = {};
  D.users.forEach(u => { by[u.id] = u; });
  const bName = {}, title = {}, hw = {};
  D.batches.forEach(b => { bName[b.id] = b.name || "Batch"; });
  D.items.forEach(i => { title[i.id] = i.title || ""; });
  D.assigns.forEach(a => { hw[a.id] = a.title || ""; });
  const row = (x, kind, name) => {
    const u = by[x.studentId] || {}, bid = x.batchId || u.batchId;
    const t = D.users.filter(v => v.role === "teacher" && v.status === "active" && batchIds(v).includes(bid)).map(v => v.name).filter(Boolean);
    return { kind, name, who: u.name || x.studentName || "Student", user: u, batch: bName[bid] || "", teacher: t.join(", "), at: ms(x.submittedAt) || ms(x.finishedAt) || ms(x.updatedAt) || ms(x.createdAt) };
  };
  const skill = k => D.attempts.filter(a => a.status === "submitted" && a.skill === k);
  return [...skill("writing").map(a => row(a, "Writing", a.practiceTitle || title[a.practiceId])), ...skill("speaking").map(a => row(a, "Speaking", a.practiceTitle || title[a.practiceId])),
    ...D.subs.filter(s => s.status === "submitted").map(s => row(s, "Homework", hw[s.assignmentId])),
    ...D.mocks.filter(m => m.stage === "done" && ((m.writing && m.writingBand == null) || m.speakingBand == null)).map(m => row(m, "Mock test", m.title || m.mockTitle))
  ].sort((a, b) => a.at - b.at);
}
let waitKind = "All";
function openWaiting() {
  const pc = $("pageContent");
  if (!pc || !data) return;
  ["authSection", "pendingSection", "restrictedSection", "dashboardSection"].forEach(id => { const el = $(id); if (el) el.classList.add("hidden"); });
  $("contentSection").classList.remove("hidden");
  window.scrollTo(0, 0);
  pc.innerHTML = "";
  const w = add(pc, "div", null, "ah-page");
  w.setAttribute("data-ea-nodark", "");
  const all = waitingList();
  section(w, "Waiting for a mark");
  const seg = add(w, "div", null, "ah-seg");
  const kinds = ["All", ...new Set(all.map(x => x.kind))];
  if (!kinds.includes(waitKind)) waitKind = "All";
  kinds.forEach(k => {
    const b = add(seg, "button", k + " " + (k === "All" ? all : all.filter(x => x.kind === k)).length, k === waitKind ? "on" : "");
    b.type = "button";
    b.addEventListener("click", () => { waitKind = k; openWaiting(); });
  });
  const box = add(w, "div", null, "ah-c ah-list");
  const list = all.filter(x => waitKind === "All" || x.kind === waitKind);
  if (!list.length) { add(box, "div", "Nothing is waiting. Every answer has a mark.", "ah-empty"); return; }
  list.slice(0, 200).forEach(x => {
    const r = add(box, "div", null, "ah-row");
    face(r, { ...x.user, name: x.who }, "ah-face");
    const t = add(r, "div", null, "ah-t wrap");
    add(t, "b", x.who);
    add(t, "small", x.kind + (x.name ? ": " + x.name : ""));
    add(t, "small", (x.batch || "No batch") + ", " + (x.teacher || "no teacher"), x.teacher ? "" : "warn");
    const d = x.at ? Math.floor((Date.now() - x.at) / DAY) : null;
    if (d != null) add(r, "span", d < 1 ? "Today" : d + (d === 1 ? " day" : " days"), "ah-days" + (d > 2 ? " warn" : ""));
  });
}
window.addEventListener("click", e => {
  const b = admin && e.target.closest('[data-page="adminTestResults"]');
  if (!b || !data) return;
  e.preventDefault();
  e.stopImmediatePropagation();
  closeSide();
  openWaiting();
}, true);

// ---------- search at the top: students, teachers, batches, tests
const TEST_PAGE = { listening: "adminListening", reading: "adminReading", writing: "adminWriting", speaking: "adminSpeaking" };
function openAndFind(page, text) {
  open(page);
  // put the name into the page's own search box, when it has one
  setTimeout(() => {
    const box = document.querySelector('#pageContent input[type="search"], #pageContent input[placeholder^="Search"]');
    if (!box || !text) return;
    box.value = text;
    box.dispatchEvent(new Event("input", { bubbles: true }));
  }, 450);
}
function search(q, res) {
  q = q.trim().toLowerCase();
  res.innerHTML = "";
  if (!q || !data) { res.hidden = true; return; }
  const hits = [];
  data.users.forEach(u => {
    if (u.role !== "student" && u.role !== "teacher") return;
    if (((u.name || "") + " " + (u.email || "") + " " + (u.phone || "")).toLowerCase().includes(q))
      hits.push([u.role === "student" ? "users" : "teacher", u.name || u.email || "User", u.role === "student" ? "Student" : "Teacher",
        u.role === "student" ? "adminStudents" : "adminTeachers", u.name || u.email]);
  });
  data.batches.forEach(b => {
    if ((b.name || "").toLowerCase().includes(q)) hits.push(["school", b.name, "Batch", "adminBatches", b.name]);
  });
  data.items.forEach(i => {
    if (!TEST_PAGE[i.skill] || !(i.title || "").toLowerCase().includes(q)) return;
    hits.push([iconName(i.skill), i.title, (i.forMock ? "Mock · " : "") + i.skill.replace(/^./, c => c.toUpperCase()), TEST_PAGE[i.skill], i.title]);
  });
  if (!hits.length) add(res, "div", "Nothing found for “" + q + "”.", "adx-none");
  hits.slice(0, 8).forEach(([icn, name, kind, page, text]) => {
    const b = add(res, "button");
    b.type = "button";
    b.innerHTML = ic(icn, 18);
    const t = add(b, "span");
    add(t, "b", name);
    add(t, "small", kind);
    b.addEventListener("click", () => { res.hidden = true; openAndFind(page, text); });
  });
  if (hits.length > 8) add(res, "div", "+ " + (hits.length - 8) + " more – type a little more", "adx-none");
  res.hidden = false;
}
const iconName = skill => ({ listening: "headphones", reading: "book", writing: "pen", speaking: "mic" }[skill] || "file");
document.addEventListener("click", e => {
  const r = $("adxRes");
  if (r && !r.hidden && !e.target.closest(".adx-search")) r.hidden = true;
});

// the header bell's red number, copied to the bell on the dashboard
function copyBell(b) {
  copyBellNow(b);
  const src = $("ntBell");
  if (src && !src.dataset.adx) {
    src.dataset.adx = "1";
    new MutationObserver(() => { const now = document.querySelector(".adx-bell"); if (now) copyBellNow(now); })
      .observe(src, { childList: true, subtree: true, characterData: true });
  }
}
function copyBellNow(b) {
  const em = ($("ntBell") || document.createElement("i")).querySelector("em");
  let mine = b.querySelector("em");
  if (!em) { if (mine) mine.remove(); return; }
  if (!mine) mine = add(b, "em");
  mine.textContent = em.textContent;
}

function ring(parent, pct) {
  const c = 2 * Math.PI * 46;
  const w = add(parent, "span", null, "ah-ring");
  w.innerHTML = '<svg width="104" height="104" viewBox="0 0 104 104" aria-hidden="true"><circle cx="52" cy="52" r="46" fill="none" style="stroke:var(--trk)" stroke-width="12"/>' +
    (pct ? '<circle cx="52" cy="52" r="46" fill="none" style="stroke:var(--blue)" stroke-width="12" stroke-linecap="round" stroke-dasharray="' +
    (c * pct / 100).toFixed(1) + " " + c.toFixed(1) + '" transform="rotate(-90 52 52)"/>' : "") + "</svg>";
  add(w, "b", pct == null ? "–" : pct + "%");
  return w;
}

function onlineList(byId) {
  // only entries refreshed in the last few minutes (an app left in the
  // background or closed without a goodbye no longer counts)
  return Object.entries(presence).filter(([id, p]) => presenceLive(p) && byId[id])
    .sort((a, b) => ms(b[1].last_changed) - ms(a[1].last_changed));
}
function drawOnlineBits(byId) {
  const on = onlineList(byId);
  welcomeOnline(on.map(([id]) => byId[id]), face);
  const card = $("adOnlineCard");
  if (card) {
    card.querySelector(".ah-n").textContent = String(on.length);
    card.querySelector("small").textContent = "Students " + on.filter(([id]) => byId[id].role === "student").length +
      ", Teachers " + on.filter(([id]) => byId[id].role === "teacher").length;
  }
}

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
    root.setAttribute("data-ea-nodark", "");       // has its own dark colours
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

  // ---------- top bar: search · bell · profile
  const top = add(root, "div", null, "adx-top");
  const burger = add(top, "button", null, "ad-burger");
  burger.type = "button";
  burger.setAttribute("aria-label", "Open menu");
  burger.innerHTML = '<svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" aria-hidden="true"><path d="M4 6h16M4 12h16M4 18h16"/></svg>';
  burger.addEventListener("click", openSide);
  const sw = add(top, "div", null, "adx-search");
  sw.innerHTML = ic("search", 18);
  const inp = add(sw, "input");
  inp.type = "search";
  inp.placeholder = "Search students, teachers, batches, tests…";
  inp.setAttribute("aria-label", "Search students, teachers, batches and tests");
  const res = add(sw, "div", null, "adx-res");
  res.id = "adxRes";
  res.hidden = true;
  inp.addEventListener("input", () => search(inp.value, res));
  inp.addEventListener("focus", () => { if (inp.value) search(inp.value, res); });
  inp.addEventListener("keydown", e => {
    if (e.key === "Escape") { inp.value = ""; res.hidden = true; }
    if (e.key === "Enter") { const first = res.querySelector("button"); if (first) first.click(); }
  });
  const me = add(top, "div", null, "adx-me");
  const bellB = add(me, "button", null, "adx-bell");
  bellB.type = "button";
  bellB.setAttribute("aria-label", "Notifications");
  bellB.innerHTML = ic("bell", 20);
  bellB.addEventListener("click", () => { const b = $("ntBell"); if (b) b.click(); });
  copyBell(bellB);
  const prof = add(me, "button", null, "adx-prof");
  prof.type = "button";
  face(prof, { name: admin.name || "Admin", photo: admin.photo }, "adx-face");
  const pt = add(prof, "span");
  add(pt, "b", admin.name || "Admin");
  add(pt, "small", "Admin");
  prof.addEventListener("click", () => { const p = document.querySelector('[data-page="profile"]'); if (p) p.click(); else openSide(); });

  const grid = add(root, "div", null, "adx-grid");
  const L = add(grid, "div", null, "adx-l");
  const R = add(grid, "div", null, "adx-r");

  // ---------- welcome box (ea-welcome.js): clock, jobs left, next class
  const first = (admin.name || "Admin").split(" ")[0];
  if (!D) {
    welcomeBox(L, { name: first, jobs: null, classes: null, open });
    add(L, "p", "Loading the dashboard…", "ah-empty");
    return;
  }
  const waitW = D.attempts.filter(a => a.status === "submitted" && a.skill === "writing");
  const waitS = D.attempts.filter(a => a.status === "submitted" && a.skill === "speaking");
  const waitH = D.subs.filter(s => s.status === "submitted");
  const waitM = D.mocks.filter(r => r.stage === "done" && ((r.writing && r.writingBand == null) || r.speakingBand == null));
  const waitN = waitW.length + waitS.length + waitH.length + waitM.length;
  const day0 = new Date(); day0.setHours(0, 0, 0, 0);
  const doneToday = D.attempts.concat(D.subs).filter(a => a.status !== "submitted" && ms(a.reviewedAt) >= day0.getTime()).length +
    D.paid.filter(o => o.state !== "pending" && ms(o.decidedAt) >= day0.getTime()).length + approvedToday();
  const payWait = D.paid.filter(o => o.state === "pending").length;
  welcomeBox(L, {
    name: first, open, doneToday,
    jobs: [{ n: pending.length, label: "to approve", page: "adminStudents" },
      { n: waitN, label: "to check", page: "adminTestResults" }]
      .concat(payWait ? [{ n: payWait, label: "to verify", page: "adminPayments" }] : []),
    classes: D.classes.map(c => ({ ...c, teacher: activeTeachers.filter(x => batchIds(x).includes(c.batchId)).map(x => (x.name || "").split(" ")[0]).filter(Boolean).join(" and ") }))
  });

  // ---------- MANAGEMENT
  section(L, "Management");
  const tl = add(L, "div", null, "ah-g2 ah-wide4");
  const activeBatches = D.batches.filter(b => b.status !== "inactive" && b.status !== "archived");
  const mix = {};
  const COURSE_SHORT = { academic: "Academic", general: "General", spoken: "Spoken", mixed: "Mixed" };
  activeBatches.forEach(b => { const c = COURSE_SHORT[b.ieltsModule] || "Other"; mix[c] = (mix[c] || 0) + 1; });
  const tests = D.items.filter(i => ["listening", "reading", "writing", "speaking"].includes(i.skill));
  const noBatch = activeTeachers.filter(x => !batchIds(x).length).length;
  const tile = (icn, tone, title, num, sub, warn, page) => {
    const b = add(tl, "button", null, "ah-c ah-tile");
    b.type = "button";
    const t = add(b, "span", null, "ah-tt");
    add(t, "span", null, "ah-i " + tone).innerHTML = ic(icn, 23);
    add(t, "span", num, "ah-n");
    add(b, "b", title);
    add(b, "small", sub, warn ? "warn" : "");
    b.addEventListener("click", () => open(page));
  };
  tile("users", "blue", "Students", String(students.filter(u => u.status !== "rejected").length),
    pending.length ? pending.length + " waiting" : "All approved", pending.length > 0, "adminStudents");
  tile("teacher", "green", "Teachers", String(activeTeachers.length),
    noBatch ? noBatch + " without a batch" : "All have batches", noBatch > 0, "adminTeachers");
  tile("school", "gold", "Batches", String(activeBatches.length),
    Object.entries(mix).map(([c, n]) => c + " " + n).join(", ") || "No batches yet", false, "adminBatches");
  tile("library", "violet", "IELTS and Mock", String(tests.length),
    tests.filter(i => !i.forMock).length + " practice, " + tests.filter(i => i.forMock).length + " mock", false, "adminTests");

  // students waiting for approval (only when someone waits)
  if (pending.length) {
    section(L, "Waiting for approval", "Open Students", "adminStudents");
    const box = add(L, "div", null, "ah-c ah-list");
    pending.slice(0, 4).forEach(u => {
      const r = add(box, "div", null, "ah-ap");
      const p = add(r, "div", null, "ah-row");
      face(p, u, "ah-face big");
      const tx = add(p, "div", null, "ah-t");
      add(tx, "b", u.name || u.email || "Student");
      add(tx, "small", ({ academic: "IELTS Academic", general: "IELTS General Training", spoken: "Spoken English" }[u.ieltsModule] || "Course not chosen") + ", " + ago(ms(u.createdAt)));
      add(tx, "small", u.emailVerified ? "Email verified" : "Email not verified yet", u.emailVerified ? "good" : "warn");
      const bts = add(r, "div", null, "ah-bts");
      const ok = add(bts, "button", "Approve", "ah-btn red");
      ok.type = "button";
      const no = add(bts, "button", "Reject", "ah-btn");
      no.type = "button";
      const set = async (status, btn) => {
        if (status === "rejected" && !(await eaConfirm("Reject " + (u.name || "this student") + "?"))) return;
        if (status === "active" && !u.emailVerified &&
          !(await eaConfirm((u.name || "This student") + " has not verified the email yet (" + (u.email || "") + ").\nApprove anyway?"))) return;
        btn.disabled = true;
        btn.textContent = "…";
        try {
          await updateDoc(doc(db, "users", u.id), { status });
          u.status = status;
          approvedToday(1);
          draw();
        } catch (e) { alert("Could not save: " + e.message); btn.disabled = false; btn.textContent = status === "active" ? "Approve" : "Reject"; }
      };
      ok.addEventListener("click", () => set("active", ok));
      no.addEventListener("click", () => set("rejected", no));
    });
    if (pending.length > 4) add(box, "div", (pending.length - 4) + " more in Students", "ah-empty");
  }

  // ---------- MONITORING
  const mh = section(L, "Monitoring");
  const upd = add(mh, "div", null, "ah-upd");
  const updT = add(upd, "span", updatedText());
  const rb = add(upd, "button");
  rb.type = "button";
  rb.setAttribute("aria-label", "Refresh");
  rb.innerHTML = ic("refresh", 18);
  rb.addEventListener("click", async () => { rb.disabled = true; updT.textContent = "Refreshing…"; await refresh(true); });
  clearInterval(window.__adUpdTimer);
  window.__adUpdTimer = setInterval(() => { if (updT.isConnected) updT.textContent = updatedText(); }, 30000);

  const waitAll = [...waitW.map(a => [a, "Writing", "adminTestResults"]), ...waitS.map(a => [a, "Speaking", "adminTestResults"]),
    ...waitH.map(a => [a, "Homework", "adminHomework"])].filter(([a]) => ms(a.submittedAt));
  waitAll.sort((a, b) => ms(a[0].submittedAt) - ms(b[0].submittedAt));
  const oldestItem = waitAll[0];
  const oldest = oldestItem ? Math.floor((now - ms(oldestItem[0].submittedAt)) / DAY) : 0;
  const weekStart = ymd(new Date(now - 7 * DAY));
  const studentsIn = id => students.filter(s => s.batchId === id && s.status === "active").length;
  const handedFor = id => new Set(D.subs.filter(s => s.assignmentId === id).map(s => s.studentId || s.id)).size;
  let expected = 0, handed = 0;
  D.assigns.filter(a => typeof a.dueDate === "string" && a.dueDate >= weekStart && a.dueDate <= t)
    .forEach(a => { expected += studentsIn(a.batchId); handed += handedFor(a.id); });
  const pct = expected ? Math.min(100, Math.round(handed / expected * 100)) : null;

  // homework: how much came in (ring) and how much is due each day of this week (bars)
  const hw = add(L, "button", null, "ah-c ah-hw");
  hw.type = "button";
  hw.addEventListener("click", () => open("adminHomework"));
  const h1 = add(hw, "span", null, "ah-hw1");
  ring(h1, pct);
  add(h1, "b", "Homework completion");
  add(h1, "small", expected ? handed + " of " + expected + " handed in" : "None due in the last 7 days");
  const mon = new Date(day0); mon.setDate(day0.getDate() - ((day0.getDay() + 6) % 7));
  const days = [...Array(7)].map((_, i) => { const d = new Date(mon); d.setDate(mon.getDate() + i); return ymd(d); });
  const perDay = days.map(d => D.assigns.filter(a => a.dueDate === d).length);
  const h2 = add(hw, "span", null, "ah-hw2");
  const bars = add(h2, "span", null, "ah-bars");
  const max = Math.max(1, ...perDay);
  perDay.forEach((n, i) => {
    const c = add(bars, "span", null, days[i] === t ? "on" : "");
    add(c, "i").style.height = Math.max(5, Math.round(n / max * 46)) + "px";
    add(c, "span", "MTWTFSS"[i]);
  });
  add(h2, "b", "Homework this week: " + perDay.reduce((s, x) => s + x, 0));
  add(h2, "small", "Due today: " + perDay[days.indexOf(t)]);

  const mc = add(L, "div", null, "ah-g2 ah-wide4");
  const cell = (label, num, sub, page, warn) => {
    const c = add(mc, page ? "button" : "div", null, "ah-c ah-cell");
    if (page) { c.type = "button"; c.addEventListener("click", () => open(page)); }
    add(c, "span", num, "ah-n" + (warn ? " warn" : ""));
    add(c, "b", label);
    add(c, "small", sub);
    return c;
  };
  cell("Waiting for feedback", String(waitN), "Writing " + waitW.length + ", Speaking " + waitS.length + ", Homework " + waitH.length + ", Mock " + waitM.length,
    "adminTestResults", waitN > 0);
  const who = oldestItem ? (userById[oldestItem[0].studentId] || {}).name || oldestItem[0].studentName || "A student" : "";
  cell("Oldest unanswered", oldestItem ? (oldest ? oldest + (oldest === 1 ? " day" : " days") : "Today") : "None",
    oldestItem ? oldestItem[1] + ", " + who + (oldest > 2 ? ". Over the 2-day target" : "") : "Nothing waiting", oldestItem ? oldestItem[2] : null, oldest > 2);
  cell("Online now", "0", "").id = "adOnlineCard";
  if (D.complaints) {                                 // complain & feedback (complaints.js)
    const cNew = D.complaints.filter(c => (c.status || "new") === "new");
    const rated = D.complaints.filter(c => c.kind === "feedback" && c.stars);
    cell("Complaints", String(cNew.length),
      (cNew.length ? cNew.filter(c => c.kind === "complain").length + " complain, " + cNew.filter(c => c.kind === "feedback").length + " feedback" : "Nothing new") +
      (rated.length ? ". Rating " + (rated.reduce((s, c) => s + c.stars, 0) / rated.length).toFixed(1) + " ★" : ""), "adminComplaints", cNew.length > 0);
    window.eaComplaintsNew = cNew.length;
    buildSide();
  }

  // ---------- LIVE ONLINE USERS
  const lu = add(L, "section", null, "ah-live");
  lu.id = "adLiveUsers";
  drawLive(lu, userById);
  drawOnlineBits(userById);

  // ---------- QUICK ACTIONS
  section(R, "Quick actions");
  const qg = add(R, "div", null, "ah-g3");
  const have = tiles();
  const sub = document.createElement("div");
  sub.className = "ah-c ah-sub";
  sub.hidden = true;
  [["school", "Create batch", "blue", () => open("adminBatches"), "adminBatches"],
   ["userPlus", "Add teacher", "green", () => open("adminTeachers"), "adminTeachers"],
   ["file", "New test", "gold", () => { sub.hidden = !sub.hidden; }, "adminTests"],
   ["calendar", "Mock day", "violet", () => open("adminMock"), "adminMock"],
   ["megaphone", "Post notice", "teal", () => open("adminNotices"), "adminNotices"],
   ["wallet", "Take payment", "red", () => open("adminPayments"), "adminPayments"]
  ].forEach(([icn, text, tone, fn, page]) => {
    if (!have[page] && page !== "adminTests") return;
    const b = add(qg, "button", null, "ah-c ah-q");
    b.type = "button";
    add(b, "span", null, "ah-i " + tone).innerHTML = ic(icn, 24);
    add(b, "span", text);
    b.addEventListener("click", fn);
  });
  R.appendChild(sub);
  [["adminListening", "Listening"], ["adminReading", "Reading"], ["adminWriting", "Writing"], ["adminSpeaking", "Speaking"]]
    .forEach(([page, text]) => {
      const b = add(sub, "button", null, "ah-btn");
      b.type = "button";
      b.innerHTML = iconFor(page, 17);
      add(b, "span", text);
      b.addEventListener("click", () => open(page));
    });

  // ---------- RECENT ACTIVITY
  section(R, "Recent activity", "View all", "adminActivities");
  const ra = add(R, "div", null, "ah-c ah-list");
  if (!D.logs.length) add(ra, "div", "No activity yet.", "ah-empty");
  const CAT = { session: ["login", "blue"], create: ["plus", "green"], update: ["edit", "gold"], delete: ["trash", "red"] };
  D.logs.forEach(l => {
    const r = add(ra, "div", null, "ah-row");
    const [icn, tone] = CAT[l.category] || ["activity", "blue"];
    add(r, "span", null, "ah-i sm " + tone).innerHTML = ic(icn, 18);
    const tx = add(r, "div", null, "ah-t wrap");
    add(tx, "b", (l.actorName || l.actorEmail || "Someone") + " ").append(add(document.createElement("i"), "span",
      String(l.action || "did something").replace(/^./, c => c.toLowerCase())));
    add(tx, "small", ago(ms(l.createdAt)));
  });

  // ---------- NOTICES
  section(R, "Notices", "View all", "adminNotices");
  const nt = add(R, "div", null, "ah-c ah-list");
  const LOOK = { urgent: ["Important", "red"], good: ["Good news", "green"], info: ["Notice", "blue"] };
  const notes = (D.notices || []).slice().sort((a, b) => (b.priority === "urgent") - (a.priority === "urgent") || ms(b.createdAt) - ms(a.createdAt));
  if (!notes.length) add(nt, "div", "No notices right now.", "ah-empty");
  notes.slice(0, 3).forEach(n => {
    const r = add(nt, "button", null, "ah-row");
    r.type = "button";
    const [label, tone] = LOOK[n.priority] || LOOK.info;
    add(r, "span", null, "ah-i sm " + tone).innerHTML = ic("megaphone", 18);
    const tx = add(r, "span", null, "ah-t");
    add(tx, "b", n.title || "Notice");
    add(tx, "small", n.message ? String(n.message).split("\n")[0] : label);
    if (n.priority === "urgent") add(r, "span", label, "ah-tag");
    r.addEventListener("click", () => open("adminNotices"));
  });
}

// how many students the Admin approved or rejected today on this device (for the ring)
function approvedToday(more) {
  const key = "ea-admin-approved";
  let x = null;
  try { x = JSON.parse(localStorage.getItem(key) || "null"); } catch (e) { /* ignore */ }
  let n = x && x.day === today() ? Number(x.n) || 0 : 0;
  if (more) { n += more; try { localStorage.setItem(key, JSON.stringify({ day: today(), n })); } catch (e) { /* ignore */ } }
  return n;
}

let livePick = "";             // the person tapped in "Live online users"
function drawLive(lu, userById) {
  lu.innerHTML = "";
  const h = section(lu, "Live online users");
  const onl = onlineList(userById);
  add(h, "span", onl.length + " online", "ah-cnt");
  const body = add(lu, "div", null, "ah-c ah-lb");
  const seg = add(body, "div", null, "ah-seg");
  [["all", "All"], ["student", "Students"], ["teacher", "Teachers"]].forEach(([k, text]) => {
    const b = add(seg, "button", text, liveFilter === k ? "on" : "");
    b.type = "button";
    b.setAttribute("aria-pressed", String(liveFilter === k));
    b.addEventListener("click", () => { liveFilter = k; drawLive(lu, userById); });
  });
  const shown = onl.filter(([id]) => liveFilter === "all" || userById[id].role === liveFilter);
  if (!shown.length) { add(body, "div", "Nobody is online right now.", "ah-empty"); return; }
  const doing = p => { const d = p.doing && p.doing.text; return d ? (d === "Dashboard" ? "Home page" : d) : "Online"; };
  const grid = add(body, "div", null, "ah-people");
  shown.forEach(([id, p]) => {
    const u = userById[id];
    const b = add(grid, "button", null, livePick === id ? "on" : "");
    b.type = "button";
    b.setAttribute("aria-label", (u.name || u.email || "User") + ", " + doing(p));
    face(b, u, "ah-face big live");
    add(b, "b", String(u.name || u.email || "User").split(/[\s@]/)[0]);
    add(b, "small", doing(p));
    b.addEventListener("click", () => { livePick = livePick === id ? "" : id; drawLive(lu, userById); });
  });
  const pick = shown.find(([id]) => id === livePick);
  if (pick) {
    const u = userById[pick[0]], ROLE = { teacher: "Teacher", admin: "Admin", staff: "Office staff", student: "Student" };
    const d = add(body, "div", null, "ah-pick");
    add(d, "b", u.name || u.email || "User");
    add(d, "small", (ROLE[u.role] || "User") + ". " + doing(pick[1]) + ", " + since(ms(pick[1].last_changed) - (serverNow() - Date.now())));
  }
}

// The dashboard keeps its numbers for 15 minutes, so going back and forth
// between pages does not read everything again (that was ~1,200 reads a
// visit). "↻ Refresh" reads now; a change the Admin makes also forces it.
const KEEP_MS = 15 * 60000;   // 15 minutes
let loadedAt = 0;
let stale = false;
const SHOWN = ["users", "batches", "assignments", "submissions", "practiceAttempts", "practiceItems", "mockResults", "classChanges", "onlinePayments", "complaints", "announcements"];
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

function redrawLive() {
  if (!data || !$("adLiveUsers")) return;
  const byId = {};
  data.users.forEach(u => { byId[u.id] = u; });
  drawLive($("adLiveUsers"), byId);
  drawOnlineBits(byId);
}
function startPresenceWatch() {
  if (presenceStop) return;
  try {
    const stop = onValue(rtdbRef(rtdb, "status"), snap => {
      presence = (snap && snap.val && snap.val()) || {};
      redrawLive();
    }, () => {});
    // entries that stop being refreshed drop out even when nothing changes
    const tick = setInterval(redrawLive, 30000);
    presenceStop = () => { clearInterval(tick); stop(); };
  } catch (e) { /* ignore */ }
}

onAuthStateChanged(auth, async user => {
  admin = null;
  data = null;
  document.body.classList.remove("ea-admin-on");
  if (window.eaTopbar) window.eaTopbar.clear();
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
    if (window.eaTopbar) window.eaTopbar.set({
      name: admin.name || "Admin", photo: admin.photo,
      menu: openSide,
      profile: () => { const pr = document.querySelector('[data-page="profile"]'); if (pr) pr.click(); else openSide(); }
    });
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

// "What am I doing" for the Live users list is now in ea-doing.js
// (it runs for every user, so it must not live in this Admin-only file).
