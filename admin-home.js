// =====================================================
// ENGLISH ACHIEVERS – ADMIN DASHBOARD (LMS)
// Search, bell and profile on top; banner, Management, Monitoring and
// Live online users on the left; Quick actions, Recent activity and
// Notices on the right (one column on a phone).
// Side menu: always open on the left on a wide screen (1180px+), slides in from
// the ☰ button on a phone.
// Also: every logged-in user tells the Live users list what
// they are doing ("Doing: Reading Practice").
// =====================================================

import {
  auth, db, doc, getDoc, getDocs, updateDoc, collection, query, where, orderBy, limit,
  onAuthStateChanged, rtdb, rtdbRef, rtdbSet, onValue, rtdbServerTimestamp, recentWork,
  presenceLive, serverNow
} from "./firebase.js";
import { icon, iconFor } from "./theme.js";
import { feeTotals, money } from "./ea-payments.js";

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
.adx-ban{position:relative;overflow:hidden;display:block!important;margin:0!important;border-radius:22px!important;padding:22px 24px!important;
  background:radial-gradient(circle at 100% 0,rgba(255,255,255,.09) 0 34%,transparent 35%),linear-gradient(135deg,#141C5E,#1F2B85 60%,#2A3AA8)!important}
.adx-eye{font-size:11.5px;letter-spacing:1.6px;font-weight:800;color:#F2C45A}
.adx-ban h2{margin:6px 0 16px!important;font-size:27px!important;color:#fff;line-height:1.2}
.adx-ban h2 span{color:#F2C45A}
.adx-chips{display:flex;flex-wrap:wrap;gap:10px}
.adx-chip{min-width:96px;text-align:left;border:1px solid rgba(255,255,255,.2);background:rgba(255,255,255,.08);color:#fff;border-radius:12px;padding:8px 12px}
.adx-chip b{display:block;font-size:19px;line-height:1.2;color:#fff}
.adx-chip small{display:block;font-size:11.5px;color:#C9CEF0}
.adx-chip.warn b{color:#FFB3BC}
.adx-p{background:#fff;border:1px solid #E2E6F0;border-radius:18px;overflow:hidden;box-shadow:0 6px 18px rgba(16,23,58,.05);min-width:0}
.adx-ph{display:flex;align-items:center;gap:10px;flex-wrap:wrap;padding:12px 16px;background:linear-gradient(120deg,#141C5E,#24318F);color:#fff}
.adx-ph h3{margin:0;display:flex;align-items:center;gap:9px;font-size:16px;color:#fff}
.adx-ph h3 svg{color:#F2C45A}
.adx-all{margin-left:auto;border:0;background:none;color:#F2C45A;font:700 13px inherit;display:flex;align-items:center;gap:4px;padding:4px 0}
.adx-cnt{margin-left:auto;color:#F2C45A;font-weight:800;font-size:13px}
.adx-upd{display:flex;align-items:center;gap:6px;font-size:12.5px;color:#C9CEF0;margin-left:6px}
.adx-upd button{border:0;background:rgba(255,255,255,.1);color:#fff;width:28px;height:28px;border-radius:8px;display:grid;place-items:center}
.adx-pb{padding:14px 16px}
.adx-tiles{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:10px}
.adx-tile{display:flex;align-items:center;gap:12px;border:0;border-radius:14px;padding:14px;text-align:left;color:#10173A;min-width:0}
.adx-ti{width:40px;height:40px;border-radius:12px;background:#fff;display:grid;place-items:center;flex:none;box-shadow:0 2px 6px rgba(16,23,58,.06)}
.adx-tt{min-width:0;flex:1}
.adx-tt b{display:flex;align-items:baseline;justify-content:space-between;gap:6px;font-size:14px}
.adx-tt em{font-style:normal;font-size:20px;font-weight:800}
.adx-tt small{display:block;font-size:12px;color:#5A6482;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.adx-tt small.warn{color:#C8102E;font-weight:700}
.adx-mons{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:10px}
.adx-mons > :last-child:nth-child(odd){grid-column:1 / -1}
.adx-mon{position:relative;border:1px solid #E7EAF2;border-radius:14px;padding:16px 14px 14px;background:#fff;min-width:0;display:flex;flex-direction:column;gap:6px}
.adx-mon::before{content:"";position:absolute;left:0;right:0;top:0;height:4px;border-radius:14px 14px 0 0;background:var(--c)}
.adx-mon.go{cursor:pointer}
.adx-mh{display:flex;align-items:center;gap:9px;font-size:13px;font-weight:700;color:#3A4560;line-height:1.25}
.adx-mi{width:34px;height:34px;border-radius:10px;display:grid;place-items:center;flex:none}
.adx-num{font-size:30px;font-weight:800;line-height:1.1;color:var(--c)}
.adx-num small{font-size:15px;font-weight:700}
.adx-det{font-size:12px;color:#5A6482;line-height:1.4}
.adx-det.warn{color:#C8102E;font-weight:700}
.adx-act{align-self:flex-start;margin-top:auto;border:0;border-radius:999px;padding:6px 11px;font:700 12.5px inherit;display:flex;align-items:center;gap:4px}
.adx-rw{display:flex;align-items:center;gap:10px;flex-wrap:wrap}
.adx-ring{position:relative;width:64px;height:64px;flex:none}
.adx-ring svg{display:block}
.adx-ring b{position:absolute;inset:0;display:grid;place-items:center;font-size:14px;color:#17724B}
.adx-stack{display:flex;align-items:center;min-height:28px}
.adx-bars svg{display:block;width:100%;max-width:140px;height:30px}
.adx-live{display:grid;grid-template-columns:repeat(auto-fill,minmax(210px,1fr));gap:10px}
.adx-lu{display:flex;align-items:center;gap:10px;border:1px solid #E7EAF2;border-radius:14px;padding:10px 12px;min-width:0}
.adx-lu > div{flex:1;min-width:0}
.adx-lu b{display:block;font-size:13.5px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.adx-lu small{display:block;font-size:12px;color:#6B7590;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.adx-lu .adx-since{flex:none;font-size:11.5px}
.adx-dot{width:9px;height:9px;border-radius:50%;background:#1E9E57;flex:none}
.adx-qa{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:8px}
.adx-q{display:flex;flex-direction:column;align-items:center;gap:6px;border:0;border-radius:14px;padding:14px 6px;font:700 12.5px inherit;text-align:center}
.adx-qsub{display:grid;grid-template-columns:1fr 1fr;gap:8px;margin-top:8px}
.adx-qsub[hidden]{display:none}
.adx-qsub button{border:1px solid #E5E8F2;background:#F7F8FC;border-radius:10px;padding:10px;font-weight:700;font-size:13px;color:#283593;display:flex;gap:6px;align-items:center}
.adx-log{display:flex;gap:10px;align-items:flex-start;padding:10px 0;border-top:1px solid #EEF0F6}
.adx-log:first-child{border-top:0;padding-top:0}
.adx-li{width:32px;height:32px;border-radius:50%;display:grid;place-items:center;flex:none}
.adx-log b{display:block;font-size:13.5px;font-weight:500;line-height:1.4}
.adx-log strong{font-weight:800}
.adx-log small{display:block;font-size:12px;color:#6B7590;margin-top:2px}
.adx-note{width:100%;display:flex;gap:12px;align-items:flex-start;border:0;background:#F6F7FB;border-radius:14px;padding:12px;text-align:left;color:#10173A;margin-top:8px}
.adx-note:first-of-type{margin-top:0}
.adx-ni{width:38px;height:38px;border-radius:50%;display:grid;place-items:center;color:#fff;flex:none}
.adx-note > span:last-child{min-width:0;flex:1}
.adx-note b{display:block;font-size:14px}
.adx-note small{display:block;font-size:12.5px;color:#5A6482;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;margin:2px 0 6px}
.adx-note em{display:inline-block;font-style:normal;font-size:11.5px;font-weight:800;padding:3px 9px;border-radius:999px}
body.ea-admin-on footer{display:flex;justify-content:space-between;align-items:center;gap:10px;flex-wrap:wrap;text-align:left;font-size:12px;color:#7A84A0;
  border-top:1px solid #E2E6F0;background:transparent;padding:14px 20px}
body.ea-admin-on footer strong{font-size:12px;font-weight:600;letter-spacing:0;color:#7A84A0}
@media (min-width:700px){
  .adx-mons{grid-template-columns:repeat(3,minmax(0,1fr))}
  .adx-mons > :last-child:nth-child(odd){grid-column:auto}
}
@media (min-width:1200px){
  .adx-grid{grid-template-columns:minmax(0,1fr) 330px}
}
@media (min-width:1300px){
  .adx-tiles{grid-template-columns:repeat(4,minmax(0,1fr))}
  .adx-mons{grid-template-columns:repeat(5,minmax(0,1fr))}
  .adx-mons:has(> :nth-child(6)){grid-template-columns:repeat(3,minmax(0,1fr))}
}
@media (max-width:640px){
  .adx-top{gap:8px}
  .adx-search{order:3;flex:1 1 100%;max-width:none}
  .adx-prof span{display:none}
  .adx-prof{padding:5px}
  .adx-ban h2{font-size:23px!important}
  .adx-chip{min-width:0;flex:1 1 40%}
  .adx-tile{flex-direction:column;align-items:flex-start;gap:8px;padding:12px}
  .adx-num{font-size:26px}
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
  const [users, batches, assigns, subs, attempts, items, mocks, logs, fees, notices, complaints] = await Promise.all([
    safe(getDocs(collection(db, "users"))),
    safe(getDocs(collection(db, "batches"))),
    safe(getDocs(collection(db, "assignments"))),
    safe(recentWork("submissions", 92)),          // waiting + last 92 days (charts show 90 at most)
    safe(recentWork("practiceAttempts", 92)),
    safe(getDocs(collection(db, "practiceItems"))),
    safe(getDocs(collection(db, "mockResults"))),
    safe(getDocs(query(collection(db, "activityLogs"), orderBy("createdAt", "desc"), limit(5)))),
    safe(feeTotals()),                             // Payments & Fees (null until the rules are published)
    safe(getDocs(query(collection(db, "announcements"), where("active", "==", true)))),
    safe(getDocs(collection(db, "complaints")))      // Complain & Feedback (null until the rules are published)
  ]);
  const list = s => { const a = []; if (s) s.forEach(d => a.push({ id: d.id, ...d.data() })); return a; };
  return {
    users: list(users), batches: list(batches), assigns: list(assigns), subs: list(subs), attempts: list(attempts),
    items: list(items), mocks: list(mocks), logs: list(logs), fees, notices: list(notices),
    complaints: complaints ? list(complaints) : null
  };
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

// a white panel with a navy heading bar
function panel(parent, ico, title, linkText, page) {
  const p = add(parent, "section", null, "adx-p");
  const h = add(p, "div", null, "adx-ph");
  const t = add(h, "h3");
  t.innerHTML = ic(ico, 20);
  add(t, "span", title);
  if (linkText) {
    const l = add(h, "button", null, "adx-all");
    l.type = "button";
    add(l, "span", linkText);
    l.insertAdjacentHTML("beforeend", ic("go", 15));
    l.addEventListener("click", () => open(page));
  }
  const b = add(p, "div", null, "adx-pb");
  return { p, h, b };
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

function ring(parent, pct, color) {
  const r = 26, c = 2 * Math.PI * r;
  const w = add(parent, "div", null, "adx-ring");
  w.innerHTML = '<svg width="64" height="64" viewBox="0 0 64 64" aria-hidden="true"><circle cx="32" cy="32" r="' + r + '" fill="none" stroke="#E6F2EC" stroke-width="7"/>' +
    '<circle cx="32" cy="32" r="' + r + '" fill="none" stroke="' + color + '" stroke-width="7" stroke-linecap="round" stroke-dasharray="' +
    (c * pct / 100).toFixed(1) + " " + c.toFixed(1) + '" transform="rotate(-90 32 32)"/></svg>';
  add(w, "b", pct == null ? "—" : pct + "%");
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
  const chip = $("adOnlineChip");
  if (chip) chip.querySelector("b").textContent = String(on.length);
  const card = $("adOnlineCard");
  if (card) {
    card.querySelector(".adx-num").textContent = String(on.length);
    const st = card.querySelector(".adx-stack");
    st.innerHTML = "";
    on.slice(0, 4).forEach(([id]) => face(st, byId[id], "adx-face sm"));
    if (on.length > 4) add(st, "span", "+" + (on.length - 4), "adx-face sm more");
    card.querySelector(".adx-det").textContent = "Students " + on.filter(([id]) => byId[id].role === "student").length +
      " · Teachers " + on.filter(([id]) => byId[id].role === "teacher").length;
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

  // ---------- welcome banner
  const ban = add(L, "div", null, "ad-banner adx-ban");
  add(ban, "div", new Date().toLocaleDateString("en-GB", { weekday: "long", day: "numeric", month: "long" }).toUpperCase(), "adx-eye");
  const h2 = add(ban, "h2", "Welcome back, ");
  add(h2, "span", (admin.name || "Admin").split(" ")[0]);
  const chips = add(ban, "div", null, "adx-chips");
  const chip = (num, label, page, cls) => {
    const c = add(chips, page ? "button" : "div", null, "adx-chip" + (cls ? " " + cls : ""));
    if (page) { c.type = "button"; c.addEventListener("click", () => open(page)); }
    add(c, "b", num);
    add(c, "small", label);
    return c;
  };

  if (!D) { add(L, "p", "Loading the dashboard…", "ad-empty"); return; }

  const online = onlineList(userById);
  chip(String(online.length), "Online now").id = "adOnlineChip";
  chip(String(pending.length), "Waiting approval", "adminStudents", pending.length ? "warn" : "");
  if (D.fees) {
    chip(money(D.fees.collectedMonth), "Fees this month", "adminPayments");
    if (D.fees.due > 0) chip(money(D.fees.due), "Fees due", "adminPayments", "warn");
  }

  // ---------- MANAGEMENT
  const mg = panel(L, "settings", "Management");
  const tl = add(mg.b, "div", null, "adx-tiles");
  const activeBatches = D.batches.filter(b => b.status !== "inactive" && b.status !== "archived");
  const mix = {};
  const COURSE_SHORT = { academic: "Academic", general: "GT", spoken: "Spoken", mixed: "Mixed" };
  activeBatches.forEach(b => { const c = COURSE_SHORT[b.ieltsModule] || "Other"; mix[c] = (mix[c] || 0) + 1; });
  const tests = D.items.filter(i => ["listening", "reading", "writing", "speaking"].includes(i.skill));
  const noBatch = activeTeachers.filter(x => !batchIds(x).length).length;
  const tile = (icn, bg, ink, title, num, sub, warn, page) => {
    const b = add(tl, "button", null, "adx-tile");
    b.type = "button";
    b.style.background = bg;
    const i = add(b, "span", null, "adx-ti");
    i.style.color = ink;
    i.innerHTML = ic(icn, 22);
    const tx = add(b, "span", null, "adx-tt");
    const top2 = add(tx, "b");
    add(top2, "span", title);
    const n = add(top2, "em", num);
    n.style.color = ink;
    const s = add(tx, "small", sub);
    if (warn) s.classList.add("warn");
    b.addEventListener("click", () => open(page));
  };
  tile("users", "#EEF0FB", "#283593", "Students", String(students.filter(u => u.status !== "rejected").length),
    pending.length ? pending.length + " waiting" : "All approved", pending.length > 0, "adminStudents");
  tile("teacher", "#E9F5EF", "#17724B", "Teachers", String(activeTeachers.length),
    noBatch ? noBatch + " without a batch" : "All have batches", noBatch > 0, "adminTeachers");
  tile("school", "#FFF6E5", "#9A6200", "Batches", String(activeBatches.length),
    Object.entries(mix).map(([c, n]) => c + " " + n).join(" · ") || "No batches yet", false, "adminBatches");
  tile("book", "#F3EEFB", "#6B3FA0", "IELTS & Mock", String(tests.length),
    tests.filter(i => !i.forMock).length + " practice · " + tests.filter(i => i.forMock).length + " mock", false, "adminTests");

  // students waiting for approval (only when someone waits)
  if (pending.length) {
    const ap = panel(L, "userPlus", "Waiting for approval", "Open Students", "adminStudents");
    pending.slice(0, 4).forEach(u => {
      const r = add(ap.b, "div", null, "ad-row");
      avatar(r, u.name, u.photo);
      const tx = add(r, "div", null, "ad-rt");
      add(tx, "b", u.name || u.email || "Student");
      add(tx, "small", ({ academic: "IELTS Academic", general: "IELTS General Training", spoken: "Spoken English" }[u.ieltsModule] || "Course not chosen") + " · " + ago(ms(u.createdAt)));
      const ev = add(tx, "small", u.emailVerified ? "Email verified" : "Email not verified yet");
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
    if (pending.length > 4) add(ap.b, "div", "+ " + (pending.length - 4) + " more in Students", "ad-empty");
  }

  // ---------- MONITORING
  const mo = panel(L, "activity", "Monitoring");
  const upd = add(mo.h, "div", null, "adx-upd");
  const updT = add(upd, "span", updatedText());
  const rb = add(upd, "button");
  rb.type = "button";
  rb.setAttribute("aria-label", "Refresh");
  rb.innerHTML = ic("refresh", 15);
  rb.addEventListener("click", async () => { rb.disabled = true; updT.textContent = "Refreshing…"; await refresh(true); });
  clearInterval(window.__adUpdTimer);
  window.__adUpdTimer = setInterval(() => { if (updT.isConnected) updT.textContent = updatedText(); }, 30000);

  const waitW = D.attempts.filter(a => a.status === "submitted" && a.skill === "writing");
  const waitS = D.attempts.filter(a => a.status === "submitted" && a.skill === "speaking");
  const waitH = D.subs.filter(s => s.status === "submitted");
  const waitM = D.mocks.filter(r => r.stage === "done" && ((r.writing && r.writingBand == null) || r.speakingBand == null));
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

  const mc = add(mo.b, "div", null, "adx-mons");
  const mcard = (color, soft, icn, label, page) => {
    const c = add(mc, "div", null, "adx-mon");
    c.style.setProperty("--c", color);
    const h = add(c, "div", null, "adx-mh");
    const i = add(h, "span", null, "adx-mi");
    i.style.background = soft;
    i.style.color = color;
    i.innerHTML = ic(icn, 18);
    add(h, "span", label);
    if (page) { c.classList.add("go"); c.addEventListener("click", e => { if (!e.target.closest("button")) open(page); }); }
    return c;
  };
  const act = (c, text, page, bg, ink) => {
    const b = add(c, "button", null, "adx-act");
    b.type = "button";
    b.style.background = bg; b.style.color = ink;
    add(b, "span", text);
    b.insertAdjacentHTML("beforeend", ic("go", 14));
    b.addEventListener("click", () => open(page));
  };

  // 1 waiting for feedback
  const waitN = waitW.length + waitS.length + waitH.length + waitM.length;
  const c1 = mcard("#C8102E", "#FDE8EB", "edit", "Waiting for feedback", "adminTestResults");
  add(c1, "div", String(waitN), "adx-num");
  add(c1, "div", ["Writing " + waitW.length, "Speaking " + waitS.length, "Homework " + waitH.length, "Mock " + waitM.length].join(" · "), "adx-det");
  if (waitN) act(c1, "Give feedback", "adminTestResults", "#FDE8EB", "#C8102E");

  // 2 oldest answer without feedback
  const c2 = mcard("#B7791F", "#FFF3DD", "clock", "Oldest unanswered", oldestItem ? oldestItem[2] : null);
  const n2 = add(c2, "div", oldestItem ? String(oldest) : "—", "adx-num");
  if (oldestItem) add(n2, "small", oldest === 1 ? " day" : " days");
  if (oldestItem) {
    const who = userById[oldestItem[0].studentId] || {};
    add(c2, "div", (who.name || oldestItem[0].studentName || "A student") + " · " + oldestItem[1] +
      (oldest > 2 ? " · over the 2-day target" : ""), "adx-det" + (oldest > 2 ? " warn" : ""));
    act(c2, "Open it", oldestItem[2], "#FFF3DD", "#8A5A00");
  } else add(c2, "div", "Nothing waiting", "adx-det");

  // 3 homework completion
  const c3 = mcard("#17724B", "#E5F4EC", "check", "Homework completion", "adminHomework");
  const pct = expected ? Math.min(100, Math.round(handed / expected * 100)) : null;
  const rw = add(c3, "div", null, "adx-rw");
  ring(rw, pct, "#17724B");
  add(rw, "div", expected ? handed + " of " + expected + " handed in" : "No homework due in the last 7 days", "adx-det");

  // 4 online now
  const c4 = mcard("#283593", "#ECEEFB", "wifi", "Online now");
  c4.id = "adOnlineCard";
  add(c4, "div", "0", "adx-num");
  add(c4, "div", null, "adx-stack");
  add(c4, "div", "", "adx-det");

  // 5 homework this week (Monday to Sunday)
  const c5 = mcard("#6B3FA0", "#F3EEFB", "calendar", "Homework this week", "adminHomework");
  const d0 = new Date(); d0.setHours(0, 0, 0, 0);
  const mon = new Date(d0); mon.setDate(d0.getDate() - ((d0.getDay() + 6) % 7));
  const days = [...Array(7)].map((_, i) => { const d = new Date(mon); d.setDate(mon.getDate() + i); return ymd(d); });
  const perDay = days.map(d => D.assigns.filter(a => a.dueDate === d).length);
  add(c5, "div", String(perDay.reduce((s, x) => s + x, 0)), "adx-num");
  const max = Math.max(1, ...perDay);
  let bars = '<svg width="112" height="30" viewBox="0 0 112 30" preserveAspectRatio="none" aria-hidden="true">';
  perDay.forEach((n, i) => {
    const hgt = Math.max(3, Math.round(n / max * 28));
    bars += '<rect x="' + (i * 16 + 1) + '" y="' + (30 - hgt) + '" width="12" height="' + hgt + '" rx="2" fill="' + (days[i] === t ? "#6B3FA0" : "#D9CCEF") + '"/>';
  });
  add(c5, "div", null, "adx-bars").innerHTML = bars + "</svg>";
  add(c5, "div", "Due today: " + perDay[days.indexOf(t)], "adx-det");

  // 6 complain & feedback (complaints.js)
  if (D.complaints) {
    const cNew = D.complaints.filter(c => (c.status || "new") === "new");
    const rated = D.complaints.filter(c => c.kind === "feedback" && c.stars);
    const c6 = mcard("#C8102E", "#FDE8EB", "megaphone", "Complaints", "adminComplaints");
    add(c6, "div", cNew.length ? cNew.length + " new" : "0", "adx-num");
    add(c6, "div", (rated.length ? "★ " + (rated.reduce((s, c) => s + c.stars, 0) / rated.length).toFixed(1) + " feedback · " : "") +
      (cNew.length ? cNew.filter(c => c.kind === "complain").length + " complain, " + cNew.filter(c => c.kind === "feedback").length + " feedback" : "Nothing new"), "adx-det");
    if (cNew.length) act(c6, "Read them", "adminComplaints", "#FDE8EB", "#C8102E");
    window.eaComplaintsNew = cNew.length;
    buildSide();
  }

  drawOnlineBits(userById);

  // ---------- LIVE ONLINE USERS
  const lu = add(L, "section", null, "adx-p");
  lu.id = "adLiveUsers";
  drawLive(lu, userById);

  // ---------- QUICK ACTIONS (right)
  const qa = panel(R, "zap", "Quick actions");
  const qg = add(qa.b, "div", null, "adx-qa");
  const have = tiles();
  const sub = document.createElement("div");
  sub.className = "adx-qsub";
  sub.hidden = true;
  [["school", "Create batch", "#EEF0FB", "#283593", () => open("adminBatches"), "adminBatches"],
   ["userPlus", "Add teacher", "#E9F5EF", "#17724B", () => open("adminTeachers"), "adminTeachers"],
   ["file", "New test", "#FFF6E5", "#8A5A00", () => { sub.hidden = !sub.hidden; }, "adminTests"],
   ["calendar", "Mock day", "#F3EEFB", "#6B3FA0", () => open("adminMock"), "adminMock"],
   ["megaphone", "Post notice", "#E8F3F6", "#1F6E86", () => open("adminNotices"), "adminNotices"],
   ["card", "Take payment", "#FDEEF0", "#C8102E", () => open("adminPayments"), "adminPayments"]
  ].forEach(([icn, text, bg, ink, fn, page]) => {
    if (!have[page] && page !== "adminTests") return;
    const b = add(qg, "button", null, "adx-q");
    b.type = "button";
    b.style.background = bg; b.style.color = ink;
    b.innerHTML = ic(icn, 22);
    add(b, "span", text);
    b.addEventListener("click", fn);
  });
  qa.b.appendChild(sub);
  [["adminListening", "Listening"], ["adminReading", "Reading"], ["adminWriting", "Writing"], ["adminSpeaking", "Speaking"]]
    .forEach(([page, text]) => {
      const b = add(sub, "button");
      b.type = "button";
      b.innerHTML = iconFor(page, 16);
      add(b, "span", text);
      b.addEventListener("click", () => open(page));
    });

  // ---------- RECENT ACTIVITY (right)
  const ra = panel(R, "clock", "Recent activity", "View all", "adminActivities");
  if (!D.logs.length) add(ra.b, "div", "No activity yet.", "ad-empty");
  const CAT = { session: ["login", "#ECEEFB", "#283593"], create: ["plus", "#E5F4EC", "#17724B"], update: ["edit", "#FFF3DD", "#9A6200"], delete: ["trash", "#FDE8EB", "#C8102E"] };
  D.logs.forEach(l => {
    const r = add(ra.b, "div", null, "adx-log");
    const [icn, bg, ink] = CAT[l.category] || ["activity", "#ECEEFB", "#283593"];
    const i = add(r, "span", null, "adx-li");
    i.style.background = bg; i.style.color = ink;
    i.innerHTML = ic(icn, 16);
    const tx = add(r, "div");
    const b = add(tx, "b");
    add(b, "strong", (l.actorName || l.actorEmail || "Someone") + " ");
    b.appendChild(document.createTextNode(String(l.action || "did something").replace(/^./, c => c.toLowerCase())));
    add(tx, "small", ago(ms(l.createdAt)));
  });

  // ---------- NOTICES (right)
  const nt = panel(R, "megaphone", "Notices", "View all", "adminNotices");
  const LOOK = { urgent: ["Important", "#FDE8EB", "#C8102E"], good: ["Good news", "#E5F4EC", "#17724B"], info: ["Notice", "#ECEEFB", "#283593"] };
  const notes = (D.notices || []).slice().sort((a, b) => (b.priority === "urgent") - (a.priority === "urgent") || ms(b.createdAt) - ms(a.createdAt));
  if (!notes.length) add(nt.b, "div", "No notices right now.", "ad-empty");
  notes.slice(0, 3).forEach(n => {
    const r = add(nt.b, "button", null, "adx-note");
    r.type = "button";
    const [label, bg, ink] = LOOK[n.priority] || LOOK.info;
    const i = add(r, "span", null, "adx-ni");
    i.style.background = ink;
    i.innerHTML = ic("megaphone", 18);
    const tx = add(r, "span");
    add(tx, "b", n.title || "Notice");
    if (n.message) add(tx, "small", String(n.message).split("\n")[0]);
    const pl = add(tx, "em", label);
    pl.style.background = bg; pl.style.color = ink;
    r.addEventListener("click", () => open("adminNotices"));
  });
}

function drawLive(lu, userById) {
  lu.innerHTML = "";
  const h = add(lu, "div", null, "adx-ph");
  const tt = add(h, "h3");
  tt.innerHTML = ic("wifi", 20);
  add(tt, "span", "Live online users");
  const onl = onlineList(userById);
  add(h, "span", onl.length + " online", "adx-cnt");
  const body = add(lu, "div", null, "adx-pb");
  const seg = add(body, "div", null, "ad-seg");
  seg.style.marginBottom = "12px";
  [["all", "All"], ["student", "Students"], ["teacher", "Teachers"]].forEach(([k, text]) => {
    const b = add(seg, "button", text, liveFilter === k ? "on" : "");
    b.type = "button";
    b.addEventListener("click", () => { liveFilter = k; drawLive(lu, userById); });
  });
  const shown = onl.filter(([id]) => liveFilter === "all" || userById[id].role === liveFilter);
  if (!shown.length) { add(body, "div", "Nobody is online right now.", "ad-empty"); return; }
  const grid = add(body, "div", null, "adx-live");
  const ROLE = { teacher: " (Teacher)", admin: " (Admin)" };
  shown.forEach(([id, p]) => {
    const u = userById[id];
    const r = add(grid, "div", null, "adx-lu");
    add(r, "i", null, "adx-dot");
    face(r, u);
    const tx = add(r, "div");
    add(tx, "b", (u.name || u.email || "User") + (ROLE[u.role] || ""));
    const doing = p.doing && p.doing.text;
    add(tx, "small", doing ? (doing === "Dashboard" ? "Home page" : doing) : "Online");
    add(r, "small", since(ms(p.last_changed) - (serverNow() - Date.now())), "adx-since");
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
    if (document.hidden) return;
    const text = current();
    if (text === last && !force) return;
    last = text;
    try {
      await rtdbSet(rtdbRef(rtdb, "status/" + user.uid + "/doing"), { text, at: rtdbServerTimestamp() });
    } catch (e) {
      // the database may not allow "doing" – then refresh the online mark
      // itself, so the Admin list still knows this app is open
      try { await rtdbSet(rtdbRef(rtdb, "status/" + user.uid), { state: "online", last_changed: rtdbServerTimestamp() }); } catch (e2) { /* ignore */ }
    }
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
  // the online status is rewritten on reconnect / coming back to the app
  window.addEventListener("ea-presence-online", () => setTimeout(() => send(true), 600));
  // heartbeat: every minute while the app is on the screen
  setInterval(() => send(true), 60000);
})();
