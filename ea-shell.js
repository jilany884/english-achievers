// =====================================================
// ONE LOOK FOR EVERY HOME (Teacher, Student, Office staff)
// The same layout as the Admin dashboard: dark side menu with the
// logo, bell + profile on top, a blue welcome banner with numbers,
// cards with a navy title bar and coloured Quick actions.
// Each role draws its own home (teacher-app.js, profile.js,
// ea-people.js) into the root this file makes; this file only
// gives the frame, the menu and the building blocks.
// Every menu item keeps its old job: it opens the same page as before.
// =====================================================

import { FEATURES } from "./ea-features.js";
import { auth, db, doc, getDoc, onAuthStateChanged } from "./firebase.js";
import { icon, iconFor } from "./theme.js";

const $ = id => document.getElementById(id);
const ROLES = ["teacher", "student", "staff"];
const DASH = { teacher: "teacherDashboard", student: "studentDashboard", staff: "staffDashboard" };
const ROLE_NAME = { teacher: "Teacher", student: "Student", staff: "Office" };

// menu: [group, [[page, label], ...]]
const MENU = {
  student: [
    ["", [["dashboard", "Overview"]]],
    ["PRACTICE", [["listening", "Listening"], ["reading", "Reading"], ["writing", "Writing"], ["speaking", "Speaking"], ["mock", "Mock tests"]]],
    ["LEARN", [["videoLessons", "Videos"], ["vocabulary", "Vocab & Grammar"], ["cambridge", "Cambridge IELTS"], ["speakingPartner", "Speaking Partner"],
      ["studyFiles", "Study files"], ["myCourses", "My course"], ["shortCourses", "Crash courses"]]],
    ["MY WORK", [["assignments", "Homework"], ["results", "Results"], ["myMistakes", "My mistakes"], ["myBadges", "My badges"],
      ["leaderboard", "Leaderboard"], ["myPayments", "Payments"]]],
    ["HELP", [["askTeacher", "Ask my teacher"], ...(FEATURES.leave ? [["myLeave", "Ask for leave"]] : []), ["studyPlan", "My study plan"]]],
    ["ACCOUNT", [["profile", "My profile"]]]
  ],
  teacher: [
    ["", [["dashboard", "Overview"]]],
    ["TEACHING", [["teacherBatches", "My batches"], ["teacherScore", "Score answers"], ["teacherAssignments", "Homework"],
      ["teacherSubmissions", "Submissions"], ["teacherMock", "Mock tests"], ["teacherNotices", "Notices"]]],
    ["STUDENTS", [["teacherStudents", "Students"], ["teacherProfiles", "Student profiles"], ["teacherProgress", "Progress"], ["teacherCare", "Need help"], ["teacherAnswers", "Questions"], ...(FEATURES.leave ? [["teacherLeave", "Leave requests"]] : [])]],
    ["RESULTS", [["teacherListening", "Listening"], ["teacherReading", "Reading"], ["teacherWriting", "Writing"], ["teacherSpeaking", "Speaking"]]],
    ["MATERIALS", [["modelAnswers", "Model answers"], ["manageMaterials", "Vocab & Grammar"], ["videoLessons", "Videos"], ["studyFiles", "Study files"], ["leaderboard", "Leaderboard"]]],
    ["ACCOUNT", [["profile", "My profile"]]]
  ],
  staff: [
    ["", [["dashboard", "Overview"]]],
    ["OFFICE", [["adminPayments", "Payments & Fees"], ...(FEATURES.expenses ? [["staffExpenses", "Expenses"]] : []), ["staffStudents", "Students"]]]
  ]
};
const ALWAYS = new Set(["dashboard", "profile", "teacherScore", "teacherBatches", "teacherCare", "modelAnswers", "askTeacher", "studyPlan", "teacherAnswers", "myLeave", "teacherLeave"]);
const ICON_EXTRA = { teacherCare: "help", modelAnswers: "award", askTeacher: "help", studyPlan: "target", teacherAnswers: "help", myLeave: "calendar", teacherLeave: "calendar", staffExpenses: "receipt", teacherScore: "check", cambridge: "sparkles", myMistakes: "repeat", speakingPartner: "users", videoLessons: "video",
  staffStudents: "users" };
const pageIcon = (p, s) => ICON_EXTRA[p] ? icon(ICON_EXTRA[p], s) : iconFor(p, s);

let me = null;          // { uid, name, role, status, permissions, ... }
let active = "dashboard";
const homes = window.eaShellHomes = window.eaShellHomes || {};   // role -> async draw(root)

// ---------- small helpers (also used by the homes)
export function add(parent, tag, text, cls) {
  const el = document.createElement(tag);
  if (text != null) el.textContent = text;
  if (cls) el.className = cls;
  if (parent) parent.appendChild(el);
  return el;
}
export function firstName(n) { return String(n || "").trim().split(/\s+/)[0] || ""; }
export function initials(n) { return String(n || "?").trim().split(/\s+/).slice(0, 2).map(w => w[0] || "").join("").toUpperCase() || "?"; }

// Open a page exactly like the old buttons did
export function go(page) {
  closeSide();
  setActive(page);
  const ex = [...document.querySelectorAll('[data-page="' + page + '"]')].find(e => !e.closest("#hxSide") && !e.closest(".hx-root"));
  if (ex) { ex.click(); return; }
  const b = document.createElement("button");
  b.type = "button";
  b.dataset.page = page;
  b.style.display = "none";
  document.body.appendChild(b);
  b.click();
  b.remove();
}

// ---------- building blocks
export function banner(root, name, chips, after) {
  const b = add(root, "div", null, "hx-ban");
  add(b, "div", new Date().toLocaleDateString("en-GB", { weekday: "long", day: "numeric", month: "long" }).replace(",", ""), "hx-eye");
  const h = add(b, "h2", "Welcome back, ");
  add(h, "span", firstName(name));
  const row = add(b, "div", null, "hx-chips");
  chips.forEach(c => {
    const el = add(row, c.page ? "button" : "div", null, "hx-chip" + (c.warn ? " warn" : ""));
    if (c.page) { el.type = "button"; el.addEventListener("click", () => go(c.page)); }
    add(el, "b", c.value);
    add(el, "small", c.label);
  });
  if (after) after(b);
  return b;
}
export function panel(parent, iconName, title, opts = {}) {
  const p = add(parent, "div", null, "hx-p");
  const h = add(p, "div", null, "hx-ph");
  const t = add(h, "h3");
  t.innerHTML = icon(iconName, 18);
  add(t, "span", title);
  if (opts.count) add(h, "span", opts.count, "hx-cnt");
  if (opts.all) {
    const a = add(h, "button", null, "hx-all");
    a.type = "button";
    a.innerHTML = "View all " + icon("arrow", 14);
    a.addEventListener("click", typeof opts.all === "function" ? opts.all : () => go(opts.all));
  }
  return add(p, "div", null, "hx-pb");
}
// colour sets: [background, colour]
export const C = { blue: "blue", green: "green", gold: "gold", red: "red", purple: "violet", teal: "teal" };
export const chip = (parent, name, tone, cls) => { const i = add(parent, "span", null, (cls || "ah-i") + " " + (tone || "blue")); i.innerHTML = icon(name, /sm/.test(cls || "") ? 20 : 23); return i; };
export function tiles(parent, list) {
  const g = add(parent, "div", null, "hx-tiles");
  list.forEach(x => {
    const b = add(g, "button", null, "hx-tile");
    b.type = "button";
    chip(b, x.icon, x.color).style.marginBottom = "10px";
    const t = add(b, "span", null, "hx-tt");
    const top = add(t, "b", x.title);
    if (x.num != null && x.num !== "") add(top, "em", String(x.num));
    if (x.sub) add(t, "small", x.sub);
    b.addEventListener("click", x.onClick || (() => go(x.page)));
  });
  return g;
}
export function actions(parent, list) {
  const g = add(parent, "div", null, "hx-qa");
  list.forEach(x => {
    const b = add(g, "button");
    b.type = "button";
    chip(b, x.icon, x.color);
    add(b, "span", x.title);
    b.addEventListener("click", x.onClick || (() => go(x.page)));
  });
  return g;
}
export function counters(parent, list) {
  const g = add(parent, "div", null, "hx-mons");
  list.forEach(x => {
    const m = add(g, x.page || x.onClick ? "button" : "div", null, "hx-mon");
    if (m.tagName === "BUTTON") { m.type = "button"; m.addEventListener("click", x.onClick || (() => go(x.page))); }
    const h = add(m, "div", null, "hx-mh");
    chip(h, x.icon, x.color).style.marginBottom = "10px";
    add(h, "span", x.title);
    add(m, "div", String(x.num), "hx-num");
    if (x.detail) add(m, "div", x.detail, "hx-det" + (x.warn ? " warn" : ""));
  });
  return g;
}
export function rows(parent, list, empty) {
  if (!list.length) { add(parent, "p", empty || "Nothing yet.", "hx-empty"); return; }
  list.forEach(x => {
    const r = add(parent, x.onClick ? "button" : "div", null, "hx-row");
    if (x.onClick) { r.type = "button"; r.addEventListener("click", x.onClick); }
    if (x.icon) chip(r, x.icon, x.tone, "ah-i sm");
    else add(r, "span", x.badge || initials(x.title), "hx-face").style.background = x.color || "#2B3190";
    const t = add(r, "span", null, "hx-rt");
    add(t, "b", x.title);
    if (x.sub) add(t, "small", x.sub);
    if (x.onClick) r.insertAdjacentHTML("beforeend", icon("chev", 18));
  });
}
export function bar(parent, label, right, pct, color) {
  const w = add(parent, "div", null, "hx-bar");
  const top = add(w, "div");
  add(top, "span", label);
  const r = add(top, "span", right);
  if (color) r.style.color = color;
  const t = add(w, "i");
  const f = add(t, "i");
  f.style.width = Math.max(0, Math.min(100, pct || 0)) + "%";
  return w;
}

// ---------- the frame
const CSS = `
body.ea-hx-on #dashboardSection > .dashboard-heading{display:none!important}
body.ea-hx-on #studentDashboard > :not(.hx-root),body.ea-hx-on #teacherDashboard > :not(.hx-root),
body.ea-hx-on #staffDashboard > :not(.hx-root){display:none!important}
@media (min-width:600px){body.ea-hx-on:has(#dashboardSection:not(.hidden)) .topbar #ntBell{display:none!important}}
body.ea-hx-on #studentDashboard,body.ea-hx-on #teacherDashboard,body.ea-hx-on #staffDashboard{display:block!important;max-width:none!important}
body.ea-hx-on #studentDashboard.hidden,body.ea-hx-on #teacherDashboard.hidden,body.ea-hx-on #staffDashboard.hidden{display:none!important}
.hx-root{font-family:"National Park","Inter",system-ui,-apple-system,"Segoe UI",Roboto,Arial,sans-serif;color:var(--ink);letter-spacing:0;line-height:1.4;padding:2px 0 10px}
.hx-root button{font-family:inherit;cursor:pointer}
.hx-top{display:flex;align-items:center;gap:12px;margin:2px 0 16px}
.hx-burger{display:grid;place-items:center;width:46px;height:46px;border-radius:14px;border:1px solid #E2E6F0;background:#fff;color:#141C5E;flex:none}
.hx-title b{display:block;font-size:20px;font-weight:800;color:#10173A;line-height:1.2}
.hx-title small{display:block;font-size:12.5px;color:#6B7590}
.hx-me{margin-left:auto;display:flex;align-items:center;gap:10px}
.hx-bell{position:relative;width:46px;height:46px;border-radius:14px;border:1px solid #E2E6F0;background:#fff;color:#141C5E;display:grid;place-items:center;flex:none}
.hx-bell em{position:absolute;top:-5px;right:-5px;min-width:20px;height:20px;border-radius:10px;background:#C8102E;color:#fff;font-style:normal;
  font-size:11px;font-weight:800;line-height:20px;padding:0 5px;box-sizing:border-box}
.hx-prof{display:flex;align-items:center;gap:10px;border:1px solid #E2E6F0;background:#fff;border-radius:14px;padding:5px 14px 5px 6px;height:46px;text-align:left;color:#10173A}
.hx-prof b{display:block;font-size:13.5px;max-width:160px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.hx-prof small{display:block;font-size:11.5px;color:#6B7590;max-width:160px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.hx-face{width:34px;height:34px;border-radius:50%;display:grid;place-items:center;color:#fff;font-weight:800;font-size:12px;flex:none;background:#1A2270}
.hx-grid{display:grid;grid-template-columns:minmax(0,1fr);gap:10px 18px;align-items:start}
.hx-l,.hx-r{display:grid;gap:10px;min-width:0}
.hx-ban{position:relative;overflow:hidden;border-radius:22px;padding:22px 24px;color:#fff;background:linear-gradient(135deg,#1A2270 0%,#24318F 60%,#3949AB 100%);
  box-shadow:0 14px 30px rgba(12,18,56,.22)}
.hx-ban::before{content:"";position:absolute;width:260px;height:260px;border-radius:50%;right:-80px;top:-110px;background:rgba(255,255,255,.07)}
.hx-ban > *{position:relative}
.hx-eye{font-size:14.5px;font-weight:700;color:#F7CD6B}
.hx-ban h2{margin:6px 0 16px;font-size:27px;color:#fff;line-height:1.2}
.hx-ban h2 span{color:#F2C45A}
.hx-chips{display:flex;flex-wrap:wrap;gap:10px}
.hx-chip{min-width:96px;text-align:left;border:1px solid rgba(255,255,255,.2);background:rgba(255,255,255,.08);color:#fff;border-radius:12px;padding:8px 12px}
.hx-chip b{display:block;font-size:19px;line-height:1.2;color:#fff}
.hx-chip small{display:block;font-size:11.5px;color:#C9CEF0}
.hx-chip.warn b{color:#FFB3BC}
.hx-gold{margin-top:14px;border:0;border-radius:12px;padding:9px 14px;font-weight:800;font-size:14px;color:#3A2600;
  background:linear-gradient(135deg,#F7D774,#E0A93A);box-shadow:0 2px 0 #B9862A}
.hx-p{min-width:0}
.hx-ph{display:flex;align-items:center;gap:10px;min-height:44px;margin:0 4px}
.hx-ph h3{margin:0;font-size:20px;font-weight:700;line-height:1.2;color:var(--ink)!important}
.hx-ph h3 svg{display:none}
.hx-all{margin-left:auto;border:0;background:none;color:var(--blue);font-weight:700;font-size:14px;display:flex;align-items:center;gap:4px;min-height:44px;padding:0}
.hx-cnt{margin-left:auto;color:var(--mut);font-size:14px}
.hx-pb{background:var(--bg);border-radius:24px;padding:16px}
.hx-pb:has(> .hx-tiles),.hx-pb:has(> .hx-qa),.hx-pb:has(> .hx-mons){background:none;border-radius:0;padding:0}
.hx-pb:has(> .hx-row){padding:4px 16px}
.hx-empty{margin:0;font-size:14px;color:var(--mut)}
.hx-tiles,.hx-mons{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:12px}
.hx-tile,.hx-mon{display:flex;flex-direction:column;align-items:stretch;gap:0;border:0;border-radius:24px;background:var(--bg)!important;padding:16px;text-align:left;color:var(--ink);min-width:0}
.hx-tt{min-width:0}
.hx-tt b{display:flex;align-items:baseline;justify-content:space-between;gap:6px;font-size:16px;font-weight:700}
.hx-tt em{font-style:normal;font-size:20px;font-weight:700}
.hx-tt small,.hx-det{display:block;font-size:13px;color:var(--mut);line-height:1.35}
.hx-qa{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:12px}
.hx-qa button{border:0;border-radius:24px;background:var(--bg)!important;color:var(--ink);padding:16px 4px 13px;display:flex;flex-direction:column;align-items:center;gap:8px;font-weight:700;font-size:14px;text-align:center;line-height:1.2}
.hx-mon{position:relative;display:grid;grid-template-columns:46px minmax(0,1fr);align-items:center}
.hx-mh{display:contents;font-size:16px;font-weight:700;color:var(--ink)}
.hx-mh > span:last-child{grid-column:1/-1;grid-row:2}
.hx-num{grid-column:2;grid-row:1;justify-self:end;font-size:32px;font-weight:700;line-height:1;margin-bottom:10px;color:var(--ink)}
.hx-det{grid-column:1/-1}
.hx-det.warn{color:var(--red);font-weight:700}
.hx-row{display:flex;align-items:center;gap:13px;width:100%;padding:12px 0;border:0;border-top:1px solid var(--line);background:none;text-align:left;color:inherit}
.hx-pb > .hx-row:first-child{border-top:0}
.hx-row .hx-face{width:40px;height:40px;font-size:13px}
.hx-root #eaMyTests > button .ea-ic-tile{border-radius:50%!important;width:38px!important;height:38px!important}
.hx-row > svg{flex:none;color:var(--mut)}
.hx-rt{flex:1;min-width:0}
.hx-rt b{display:block;font-size:15px;font-weight:700;color:var(--ink);overflow-wrap:anywhere}
.hx-rt small{display:block;font-size:13px;color:var(--mut)}
.hx-bar{margin:0 0 14px}
.hx-bar:last-child{margin-bottom:0}
.hx-bar > div{display:flex;justify-content:space-between;gap:8px;font-size:14.5px;font-weight:700}
.hx-bar > div span:last-child{color:var(--mut)!important;font-weight:400}
.hx-bar > i{display:block;height:10px;border-radius:6px;background:var(--trk);margin-top:6px;overflow:hidden}
.hx-bar > i > i{display:block;height:100%;border-radius:6px;background:var(--blue)}
/* pieces moved in from the old home */
html body.ea-v2 .hx-root #eaMyTests,.hx-root #eaMyTests{margin:0!important;border:0!important;box-shadow:none!important;padding:0!important;background:none!important}
.hx-root #eaMyTests > div:first-child{display:none!important}
.hx-root #eaMyTests > button{background:none!important;border-radius:0!important;margin:0!important;padding:12px 0!important;border-top:1px solid var(--line)!important;color:var(--ink)!important}
.hx-root #eaMyTests > button:nth-of-type(1){border-top:0!important}
.hx-root .ea-goal{margin:0!important;border:0!important;box-shadow:none!important;padding:0!important;background:none!important}
.hx-root #tpTodayX h3{display:none}
/* side menu */
.hx-side{position:fixed;top:0;bottom:0;left:0;width:250px;z-index:9500;background:#141C5E;color:#fff;display:flex;flex-direction:column;
  transform:translateX(-105%);transition:transform .25s ease;box-shadow:8px 0 30px rgba(0,0,0,.25);font-family:"Inter",system-ui,Arial,sans-serif}
.hx-side.open{transform:none}
.hx-shade{position:fixed;inset:0;z-index:9400;background:rgba(10,15,40,.3);display:none}
.hx-shade.open{display:block}
.hx-brand{padding:16px 16px 14px;border-bottom:1px solid rgba(255,255,255,.1)}
.hx-logo{background:#fff;border-radius:12px;padding:8px 10px}
.hx-logo img{display:block;width:100%;height:auto}
.hx-brand small{display:block;color:#FF9AA5;font-weight:700;font-size:12.5px;margin-top:8px;text-align:center;letter-spacing:.3px}
.hx-nav{flex:1;overflow:auto;padding:10px}
.hx-nav h4{margin:14px 10px 4px;font-size:10.5px;letter-spacing:1.6px;color:#FF9AA5;font-weight:800}
.hx-nav button{width:100%;display:flex;align-items:center;gap:12px;border:0;background:none;color:#D9DDF5;padding:9px 12px;border-radius:12px;font-size:14px;text-align:left;cursor:pointer;font-family:inherit}
.hx-nav button:hover{background:rgba(255,255,255,.08);color:#fff}
.hx-nav button.on{background:#C8102E;color:#fff;font-weight:700}
.hx-foot{padding:12px;border-top:1px solid rgba(255,255,255,.1)}
.hx-foot div{border:1px solid rgba(255,255,255,.16);border-radius:14px;padding:10px;text-align:center;font-weight:700;color:#FFB3BC;font-size:13px;margin-bottom:6px}
.hx-foot button{width:100%;display:flex;align-items:center;gap:10px;border:0;background:none;color:#FF9AA5;padding:9px 12px;border-radius:12px;font-size:14px;cursor:pointer;font-family:inherit}
/* wide screen: menu always open on the left, like the Admin */
@media (min-width:1180px){
  html body.ea-hx-on{padding-left:250px!important}
  html body.ea-hx-on #bottomNav{display:none!important}
  body.ea-hx-on .hx-side{transform:none;box-shadow:none;z-index:900}
  body.ea-hx-on .hx-shade{display:none!important}
  body.ea-hx-on .hx-burger{display:none}
  body.ea-hx-on .container{max-width:1280px!important}
  .hx-grid{grid-template-columns:minmax(0,1fr) 340px}
}
@media (min-width:900px) and (max-width:1179px){ .hx-grid{grid-template-columns:minmax(0,1fr) 300px} }
@media (max-width:600px){
  .hx-ban{padding:18px}
  .hx-ban h2{font-size:23px}
  .hx-chip{min-width:0;flex:1 1 40%}
  .hx-prof span:last-child{display:none}
  .hx-prof{padding:5px}
  .hx-title b{font-size:17px}
}
html.ea-dark .hx-prof,html.ea-dark .hx-bell,html.ea-dark .hx-burger{background:#1A2142!important;border-color:#2F3966!important;color:#F1F3FF!important}
html.ea-dark .hx-title b{color:#F1F3FF!important}
`;
function style() {
  if ($("hxCss")) return;
  const s = document.createElement("style");
  s.id = "hxCss";
  s.textContent = CSS;
  document.head.appendChild(s);
}

// ---------- side menu
function setActive(page) {
  active = page;
  const nav = document.querySelector("#hxSide .hx-nav");
  if (nav) nav.querySelectorAll("button").forEach(b => b.classList.toggle("on", b.dataset.hxPage === page));
}
function closeSide() {
  const s = $("hxSide"), sh = $("hxShade");
  if (s) s.classList.remove("open");
  if (sh) sh.classList.remove("open");
}
function openSide() {
  if (document.body.classList.contains("ea-mock-only")) return;   // walk-in: Mock Test only
  buildSide();
  $("hxSide").classList.add("open");
  $("hxShade").classList.add("open");
}
const has = page => ALWAYS.has(page) || !!document.querySelector('[data-page="' + page + '"]');
function buildSide() {
  if (!me) return;
  let side = $("hxSide");
  if (!side) {
    side = add(document.body, "aside", null, "hx-side");
    side.id = "hxSide";
    const shade = add(document.body, "div", null, "hx-shade");
    shade.id = "hxShade";
    shade.addEventListener("click", closeSide);
  }
  const groups = MENU[me.role] || [];
  const sig = me.role + "|" + groups.map(([, l]) => l.filter(([p]) => has(p)).map(([p]) => p).join(",")).join("|");
  if (side.dataset.sig === sig) { setActive(active); return; }
  side.dataset.sig = sig;
  side.innerHTML = "";
  const brand = add(side, "div", null, "hx-brand");
  const logo = add(brand, "div", null, "hx-logo");
  const img = add(logo, "img");
  img.src = "icons/logo-full.png";
  img.alt = "English Achievers – An IELTS Coaching Centre";
  add(brand, "small", "IELTS Learning Platform · " + ROLE_NAME[me.role]);
  const nav = add(side, "nav", null, "hx-nav");
  groups.forEach(([title, list]) => {
    const ok = list.filter(([p]) => has(p));
    if (!ok.length) return;
    if (title) add(nav, "h4", title);
    ok.forEach(([p, label]) => {
      const b = add(nav, "button");
      b.type = "button";
      b.dataset.hxPage = p;
      b.innerHTML = pageIcon(p, 18);
      add(b, "span", label);
      b.addEventListener("click", () => go(p));
    });
  });
  const foot = add(side, "div", null, "hx-foot");
  add(foot, "div", "Dream Big – It Will Come True");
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
  setActive(active);
}

// the header bell's red number, copied to the bell on the home
function copyBell(b) {
  const em = ($("ntBell") || document.createElement("i")).querySelector("em");
  let mine = b.querySelector("em");
  if (!em) { if (mine) mine.remove(); return; }
  if (!mine) mine = add(b, "em");
  mine.textContent = em.textContent;
}
function topRow(root) {
  const t = add(root, "div", null, "hx-top");
  const burger = add(t, "button", null, "hx-burger");
  burger.type = "button";
  burger.setAttribute("aria-label", "Open menu");
  burger.innerHTML = '<svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><path d="M4 6h16M4 12h16M4 18h16"/></svg>';
  burger.addEventListener("click", openSide);
  const tt = add(t, "div", null, "hx-title");
  add(tt, "b", ROLE_NAME[me.role] === "Office" ? "Office" : ROLE_NAME[me.role] + " Dashboard");
  add(tt, "small", "English Achievers");
  const right = add(t, "div", null, "hx-me");
  const bell = add(right, "button", null, "hx-bell");
  bell.type = "button";
  bell.setAttribute("aria-label", "Notifications");
  bell.innerHTML = '<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M6 8a6 6 0 0 1 12 0c0 7 3 8 3 8H3s3-1 3-8"/><path d="M10 21h4"/></svg>';
  bell.addEventListener("click", () => { const b = $("ntBell"); if (b) b.click(); });
  copyBell(bell);
  const src = $("ntBell");
  if (src && !src.dataset.hx) {
    src.dataset.hx = "1";
    new MutationObserver(() => { const now = document.querySelector(".hx-bell"); if (now) copyBell(now); })
      .observe(src, { childList: true, subtree: true, characterData: true });
  }
  const prof = add(right, "button", null, "hx-prof");
  prof.type = "button";
  const face = add(prof, "span", initials(me.name), "hx-face");
  if (me.photo) { face.textContent = ""; face.style.background = "#1A2270 url('" + String(me.photo).replace(/'/g, "") + "') center/cover"; }
  const pt = add(prof, "span");
  add(pt, "b", me.name || "");
  add(pt, "small", me.role === "student" ? "Student" + (me.batchName ? " · " + me.batchName : "") : me.role === "teacher" ? "Teacher" : "Office staff");
  prof.addEventListener("click", () => { if (me.role !== "staff") go("profile"); });
}

// ---------- drawing the home
let drawing = false, drawnAt = 0, drawnFor = "";
export async function drawHome(force) {
  if (!me || !ROLES.includes(me.role) || me.status !== "active") return;
  const dash = $(DASH[me.role]);
  const section = $("dashboardSection");
  if (!dash || !section || section.classList.contains("hidden") || dash.classList.contains("hidden")) return;
  if (document.body.classList.contains("ea-mock-only")) return;
  style();
  document.body.classList.add("ea-hx-on");
  buildSide();
  setActive("dashboard");
  let root = dash.querySelector(":scope > .hx-root");
  const fresh = !root;
  if (!root) { root = document.createElement("div"); root.className = "hx-root"; dash.prepend(root); }
  if (!force && !fresh && drawnFor === me.uid && Date.now() - drawnAt < 60000) return;
  if (drawing || !homes[me.role]) return;
  drawing = true;
  try {
    const box = document.createElement("div");
    topRow(box);
    const grid = add(box, "div", null, "hx-grid");
    const L = add(grid, "div", null, "hx-l");
    const R = add(grid, "div", null, "hx-r");
    await homes[me.role]({ me, L, R, root: box });
    // keep the pieces moved in last time (daily goal, My tests)
    root.querySelectorAll("[data-hx-slot]").forEach(sl => [...sl.children].forEach(c => dash.appendChild(c)));
    root.replaceChildren(...box.childNodes);
    drawnAt = Date.now();
    drawnFor = me.uid;
    adopt();
  } catch (e) {
    console.error("Home:", e);
  } finally {
    drawing = false;
  }
}

// Pieces the old home keeps drawing (daily goal, My tests): move them
// into the slots of the new home, where they keep working as before.
function adopt() {
  const dash = me && $(DASH[me.role]);
  if (!dash) return;
  dash.querySelectorAll("[data-hx-slot]").forEach(slot => {
    const el = dash.querySelector(slot.dataset.hxSlot);
    if (el && !slot.contains(el)) slot.appendChild(el);
  });
}

function off() {
  document.body.classList.remove("ea-hx-on");
  closeSide();
  if (window.eaTopbar) window.eaTopbar.clear();
}
// phone header (ea-topbar.js): menu button and your picture
function topbar() {
  if (!window.eaTopbar || !me || me.status !== "active") return;
  window.eaTopbar.set({
    name: me.name, photo: me.photo,
    menu: openSide,
    profile: me.role === "staff" ? openSide : () => go("profile")
  });
}

onAuthStateChanged(auth, async user => {
  me = null;
  drawnFor = "";
  off();
  if (!user) return;
  try {
    const s = await getDoc(doc(db, "users", user.uid));
    const p = s.exists() ? s.data() : {};
    if (auth.currentUser && auth.currentUser.uid === user.uid && ROLES.includes(p.role)) {
      me = { ...p, uid: user.uid };
      topbar();
      setTimeout(() => drawHome(true), 300);
    }
  } catch (e) { /* not important */ }
});

// redraw when the home is shown again; keep moved pieces in place
(function watch() {
  const section = $("dashboardSection");
  if (!section) { setTimeout(watch, 500); return; }
  new MutationObserver(() => {
    if (!me) return;
    if (!section.classList.contains("hidden")) { drawHome(false); adopt(); }
  }).observe(section, { attributes: true, attributeFilter: ["class"], subtree: true, childList: true });
})();
document.addEventListener("click", e => {
  const b = e.target.closest && e.target.closest("[data-page]");
  if (b && me) {
    setActive(b.dataset.page);
    if (b.dataset.page === "dashboard") setTimeout(() => drawHome(true), 400);
  }
}, true);
window.addEventListener("ea-wrote", () => { drawnAt = 0; });
window.eaShell = { go, drawHome };
