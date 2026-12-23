// =====================================================
// ENGLISH ACHIEVERS – THEME FROM THE LOGO
// Colours: logo blue (#283593), deep blue (#1A2270) and
// logo red (#C8102E) on white.
// - Clean line icons (SVG) instead of emoji on every home
//   screen: student, teacher and admin
// - Header, hero cards, tiles and bottom bar in the new colours
// Other files use: import { icon, iconFor } from "./theme.js"
// =====================================================

import { auth, onAuthStateChanged } from "./firebase.js";

export const THEME = {
  blue: "#283593", deep: "#1A2270", ink: "#10173A", red: "#C8102E",
  redSoft: "#FDE8EB", blueSoft: "#ECEEFB", bg: "#F5F6FB"
};

const P = {
  home: '<path d="M3 10.5 12 3l9 7.5"/><path d="M5 9.5V21h14V9.5"/><path d="M10 21v-6h4v6"/>',
  users: '<path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2"/><circle cx="9" cy="7" r="4"/><path d="M22 21v-2a4 4 0 0 0-3-3.87"/><path d="M16 3.13a4 4 0 0 1 0 7.75"/>',
  user: '<circle cx="12" cy="8" r="4"/><path d="M4 21v-1a6 6 0 0 1 6-6h4a6 6 0 0 1 6 6v1"/>',
  teacher: '<circle cx="9" cy="7" r="4"/><path d="M3 21v-1a6 6 0 0 1 9-5.2"/><path d="M14 13h8v6h-8z"/><path d="M16 19v2M20 19v2"/>',
  school: '<path d="M3 21h18"/><path d="M5 21V9l7-5 7 5v12"/><path d="M9 21v-6h6v6"/><path d="M12 9.5h.01"/>',
  headphones: '<path d="M3 14h3a2 2 0 0 1 2 2v3a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-7a9 9 0 0 1 18 0v7a2 2 0 0 1-2 2h-1a2 2 0 0 1-2-2v-3a2 2 0 0 1 2-2h3"/>',
  book: '<path d="M2 4h6a4 4 0 0 1 4 4v13a3 3 0 0 0-3-3H2z"/><path d="M22 4h-6a4 4 0 0 0-4 4v13a3 3 0 0 1 3-3h7z"/>',
  pen: '<path d="M12 20h9"/><path d="M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4Z"/>',
  mic: '<rect x="9" y="2" width="6" height="12" rx="3"/><path d="M19 10v1a7 7 0 0 1-14 0v-1"/><path d="M12 18v4"/>',
  clipboard: '<rect x="8" y="2" width="8" height="4" rx="1"/><path d="M16 4h2a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2h2"/><path d="M9 12h6M9 16h4"/>',
  check: '<circle cx="12" cy="12" r="10"/><path d="m8 12 3 3 5-6"/>',
  megaphone: '<path d="m3 11 18-5v12L3 14z"/><path d="M11.6 16.8a3 3 0 1 1-5.8-1.6"/>',
  chart: '<path d="M3 3v18h18"/><path d="m7 15 4-4 3 3 5-6"/>',
  bars: '<path d="M12 20V10M18 20V4M6 20v-4"/>',
  flame: '<path d="M8.5 14.5A2.5 2.5 0 0 0 11 12c0-1.38-.5-2-1-3-1.07-2.14-.22-4.05 2-6 .5 2.5 2 4.9 4 6.5 2 1.6 3 3.5 3 5.5a7 7 0 1 1-14 0c0-1.15.43-2.29 1-3a2.5 2.5 0 0 0 2.5 2.5z"/>',
  calendar: '<rect x="3" y="4" width="18" height="18" rx="2"/><path d="M16 2v4M8 2v4M3 10h18"/>',
  clock: '<circle cx="12" cy="12" r="10"/><path d="M12 6v6l4 2"/>',
  target: '<circle cx="12" cy="12" r="10"/><circle cx="12" cy="12" r="6"/><circle cx="12" cy="12" r="2"/>',
  award: '<circle cx="12" cy="8" r="6"/><path d="M15.5 13 17 22l-5-3-5 3 1.5-9"/>',
  library: '<path d="M4 19.5v-15A2.5 2.5 0 0 1 6.5 2H20v20H6.5a2.5 2.5 0 0 1 0-5H20"/><path d="M8 7h8"/>',
  grammar: '<path d="M4 7V4h16v3"/><path d="M9 20h6"/><path d="M12 4v16"/>',
  file: '<path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/><path d="M14 2v6h6"/><path d="M9 14l2 2 4-4"/>',
  folder: '<path d="M4 20h16a2 2 0 0 0 2-2V8a2 2 0 0 0-2-2h-7.9a2 2 0 0 1-1.7-.9L9.6 3.9A2 2 0 0 0 7.9 3H4a2 2 0 0 0-2 2v13c0 1.1.9 2 2 2Z"/>',
  activity: '<path d="M22 12h-4l-3 9L9 3l-3 9H2"/>',
  download: '<path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><path d="m7 10 5 5 5-5"/><path d="M12 15V3"/>',
  bug: '<rect x="8" y="6" width="8" height="14" rx="4"/><path d="M12 20v-9M3 13h5M16 13h5M4 7l4 2M20 7l-4 2M4 19l4-2M20 19l-4-2M9 3l1.5 2.5M15 3l-1.5 2.5"/>',
  history: '<path d="M3 12a9 9 0 1 0 3-6.7L3 8"/><path d="M3 3v5h5"/><path d="M12 7v5l4 2"/>',
  shield: '<path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z"/><path d="m9 12 2 2 4-4"/>',
  video: '<path d="m22 8-6 4 6 4V8Z"/><rect x="2" y="6" width="14" height="12" rx="2"/>',
  calc: '<rect x="4" y="2" width="16" height="20" rx="2"/><path d="M8 6h8"/><path d="M8 11h.01M12 11h.01M16 11h.01M8 15h.01M12 15h.01M16 15h.01M8 19h.01M12 19h4"/>',
  sparkles: '<path d="M12 3l1.9 4.6L18.5 9.5l-4.6 1.9L12 16l-1.9-4.6L5.5 9.5l4.6-1.9z"/><path d="M19 15l.9 2.1L22 18l-2.1.9L19 21l-.9-2.1L16 18l2.1-.9z"/>',
  refresh: '<path d="M21 12a9 9 0 1 1-3-6.7L21 8"/><path d="M21 3v5h-5"/>',
  online: '<circle cx="12" cy="12" r="4"/><path d="M4.9 4.9a10 10 0 0 0 0 14.2M19.1 4.9a10 10 0 0 1 0 14.2"/>',
  hourglass: '<path d="M5 22h14M5 2h14"/><path d="M17 22v-4.2a2 2 0 0 0-.6-1.4L12 12l-4.4 4.4a2 2 0 0 0-.6 1.4V22"/><path d="M7 2v4.2a2 2 0 0 0 .6 1.4L12 12l4.4-4.4a2 2 0 0 0 .6-1.4V2"/>',
  arrow: '<path d="m9 18 6-6-6-6"/>',
  list: '<path d="M8 6h13M8 12h13M8 18h13"/><path d="M3 6h.01M3 12h.01M3 18h.01"/>',
  repeat: '<path d="m17 2 4 4-4 4"/><path d="M3 11v-1a4 4 0 0 1 4-4h14"/><path d="m7 22-4-4 4-4"/><path d="M21 13v1a4 4 0 0 1-4 4H3"/>',
  lock: '<rect x="4" y="11" width="16" height="10" rx="2"/><path d="M8 11V7a4 4 0 0 1 8 0v4"/>',
  trophy: '<path d="M8 21h8M12 17v4"/><path d="M7 4h10v5a5 5 0 0 1-10 0z"/><path d="M17 5h3v2a3 3 0 0 1-3 3M7 5H4v2a3 3 0 0 0 3 3"/>',
  go: '<path d="M5 12h14"/><path d="m13 6 6 6-6 6"/>',
  done: '<path d="M20 6 9 17l-5-5"/>',
  search: '<circle cx="11" cy="11" r="7"/><path d="m20 20-3.6-3.6"/>',
  chev: '<path d="m9 6 6 6-6 6"/>',
  stop: '<circle cx="12" cy="12" r="9"/><path d="m5.7 5.7 12.6 12.6"/>',
  volume: '<path d="M11 5 6 9H3v6h3l5 4z"/><path d="M15.5 8.5a5 5 0 0 1 0 7"/><path d="M18.5 5.5a9 9 0 0 1 0 13"/>',
  play: '<path d="M7 5v14l12-7z"/>',
  back: '<path d="m15 18-6-6 6-6"/>',
  keyboard: '<rect x="3" y="6" width="18" height="12" rx="2"/><path d="M7 10h.01M11 10h.01M15 10h.01M7 14h10"/>',
  phone: '<path d="M22 16.9v3a2 2 0 0 1-2.2 2 19.8 19.8 0 0 1-8.6-3.1 19.5 19.5 0 0 1-6-6A19.8 19.8 0 0 1 2.1 4.2 2 2 0 0 1 4.1 2h3a2 2 0 0 1 2 1.7c.1 1 .4 1.9.7 2.8a2 2 0 0 1-.5 2.1L8 9.9a16 16 0 0 0 6 6l1.3-1.3a2 2 0 0 1 2.1-.4c.9.3 1.8.6 2.8.7a2 2 0 0 1 1.7 2z"/>',
  pin: '<path d="M20 10c0 6-8 12-8 12s-8-6-8-12a8 8 0 0 1 16 0Z"/><circle cx="12" cy="10" r="3"/>',
  plus: '<path d="M12 5v14M5 12h14"/>',
  help: '<circle cx="12" cy="12" r="9"/><path d="M9.6 9.3a2.5 2.5 0 0 1 4.8.9c0 1.7-2.4 2.2-2.4 3.6"/><path d="M12 17h.01"/>',
  moon: '<path d="M21 12.8A9 9 0 1 1 11.2 3a7 7 0 0 0 9.8 9.8z"/>',
  wallet: '<path d="M20 7V5a2 2 0 0 0-2-2H5a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h13a2 2 0 0 0 2-2v-2"/><path d="M21 7H14a3 3 0 0 0 0 6h7z"/><path d="M15.5 10h.01"/>',
  trash: '<path d="M3 6h18M8 6V4h8v2M6 6l1 15h10l1-15M10 11v6M14 11v6"/>',
  receipt: '<path d="M5 2h14v20l-3-2-2 2-2-2-2 2-2-2-3 2z"/><path d="M9 7h6M9 11h6M9 15h4"/>',
  settings: '<circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.8-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1.1-1.5 1.7 1.7 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.8 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.5-1.1 1.7 1.7 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.8.3H9a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.8V9a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1z"/>',
  layers: '<path d="m12 2 10 5-10 5L2 7z"/><path d="m2 17 10 5 10-5"/><path d="m2 12 10 5 10-5"/>',
  medal: '<circle cx="12" cy="15" r="6"/><path d="M8.2 10.4 5 2h5l2 5 2-5h5l-3.2 8.4"/><path d="m12 12.5.9 1.8 2 .3-1.4 1.4.3 2-1.8-1-1.8 1 .3-2-1.4-1.4 2-.3z"/>',
  key: '<circle cx="7.5" cy="15.5" r="4.5"/><path d="m10.7 12.3 9.8-9.8M17 6l3 3M14.5 8.5l2 2"/>',
  database: '<ellipse cx="12" cy="5" rx="8" ry="3"/><path d="M4 5v14c0 1.7 3.6 3 8 3s8-1.3 8-3V5"/><path d="M4 12c0 1.7 3.6 3 8 3s8-1.3 8-3"/>'
};

export function icon(name, size = 22, stroke = 2) {
  const d = P[name] || P.sparkles;
  return '<svg xmlns="http://www.w3.org/2000/svg" width="' + size + '" height="' + size + '" viewBox="0 0 24 24" fill="none" ' +
    'stroke="currentColor" stroke-width="' + stroke + '" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' + d + "</svg>";
}

const PAGE_ICON = {
  // student
  bandCalc: "calc",
  dashboard: "home", listening: "headphones", reading: "book", writing: "pen", speaking: "mic", mock: "award",
  vocabulary: "library", grammar: "grammar", assignments: "clipboard", results: "bars", profile: "user",
  // teacher
  teacherBatches: "school", teacherStudents: "users", teacherProgress: "chart", teacherSubmissions: "file",
  teacherWriting: "pen", teacherSpeaking: "mic", teacherMock: "award", teacherListening: "headphones",
  teacherReading: "book", teacherAssignments: "clipboard", teacherManage: "folder", manageMaterials: "library",
  teacherNotices: "megaphone", teacherProfiles: "user", adminProfiles: "user",
  // admin
  adminStudents: "users", adminTeachers: "teacher", adminBatches: "school", adminNotices: "megaphone",
  adminMock: "award", adminListening: "headphones", adminReading: "book", adminWriting: "pen", adminSpeaking: "mic",
  adminAcademic: "chart", adminHomework: "clipboard", adminActivities: "activity", adminAuditLogs: "shield",
  adminTeacherActivities: "history", adminStudentActivities: "history", adminEnrollmentHistory: "calendar",
  adminAccountHistory: "user", adminBatchProgress: "chart", adminReports: "download", adminBugs: "bug", adminComplaints: "megaphone", adminPromos: "sparkles",
  adminFiles: "folder", adminMonitor: "activity", adminTestResults: "bars",
  // LMS additions
  adminPayments: "wallet", adminEnquiries: "phone", adminExpenses: "receipt", adminHolidays: "calendar", adminLeave: "calendar", adminCare: "help", adminAnswers: "help", modelAnswers: "award", myPayments: "wallet", adminCourses: "layers", myCourses: "layers", adminShortCourses: "flame", shortCourses: "flame",
  adminSettings: "settings", adminStaff: "key", adminBackup: "database", leaderboard: "trophy", myBadges: "medal",
  studyFiles: "folder"
};

export function iconFor(page, size, stroke) {
  return icon(PAGE_ICON[page] || "sparkles", size, stroke);
}

// =====================================
// STYLE
// =====================================

const CSS = `
:root{--navy:#1A2270;--navy-light:#283593;--gold:#D7263D;--blue:#283593;--bg:#F5F6FB;
  --ea-blue:#283593;--ea-deep:#1A2270;--ea-red:#C8102E;--ea-red-soft:#FDE8EB;--ea-blue-soft:#ECEEFB;--ea-ink:#10173A}
body{background:#F5F6FB}
.topbar{background:linear-gradient(120deg,#1A2270,#283593)!important;box-shadow:0 3px 0 #C8102E}
.brand-icon{background:#fff url(icons/icon-192.png) center/88% no-repeat!important;color:transparent!important;
  border:0!important;border-radius:12px!important}
.logout-btn{background:rgba(255,255,255,.12)!important;border:1px solid rgba(255,255,255,.22)!important;color:#fff!important}
.eyebrow,.dashboard-heading .eyebrow{color:#C8102E!important}
.dashboard-heading h1 span#userName{color:#283593!important}
.batch-label{color:#283593!important}
.avatar{background-color:#ECEEFB!important;color:#283593}
.back-btn{background:#1A2270!important}

/* Bottom bar – keep the footer above it */
footer{padding-bottom:104px!important}
#bottomNav button{-webkit-tap-highlight-color:transparent;color:#8A92AD}
#bottomNav button .ea-nav-ic{display:block;margin:0 auto 2px;line-height:0}
#bottomNav button.ea-active{color:#283593}
#bottomNav button.ea-active small{color:#283593;font-weight:bold}

/* Student hero + skill cards */
#studentDashboard .hero-card,#teacherDashboard .hero-card{
  background:radial-gradient(circle at 100% 0,rgba(200,16,46,.55),transparent 42%),linear-gradient(135deg,#1A2270,#283593 65%,#3644B5)!important;
  box-shadow:0 14px 30px rgba(26,34,112,.28)}
#studentDashboard .hero-card .hero-tag,#teacherDashboard .hero-card .hero-tag{color:#FF9AA5!important}
#eaBetaBadge{background:#fff!important;color:#C8102E!important}
#studentDashboard .skill-card{border:1px solid #E7E9F4!important;box-shadow:0 6px 16px rgba(26,34,112,.06);border-radius:18px!important}
#studentDashboard .skill-card > span:first-child{width:46px;height:46px;border-radius:14px;display:grid;place-items:center;
  background:#ECEEFB;color:#283593;font-size:0!important;line-height:0}
#studentDashboard .skill-card[data-page="reading"] > span:first-child,
#studentDashboard .skill-card[data-page="speaking"] > span:first-child{background:#FDE8EB;color:#C8102E}
#studentDashboard .skill-card .ea-band{background:#283593!important;color:#fff!important}
.section-heading span{color:#C8102E!important}

/* "More" grid: round icons, app style */
#studentDashboard .tools-list.ea-more .tool-item{background:transparent!important;border:0!important;box-shadow:none!important;min-height:0!important;padding:4px!important}
#studentDashboard .tools-list.ea-more .tool-item .ea-ic{width:56px;height:56px;border-radius:50%;display:grid;place-items:center;
  background:#fff;color:#283593;box-shadow:0 6px 16px rgba(26,34,112,.10);font-size:0!important;line-height:0}
#studentDashboard .tools-list.ea-more .tool-item:nth-child(even) .ea-ic{color:#C8102E}
#studentDashboard .tools-list.ea-more .tool-item span{color:#10173A}

/* Hero numbers strip (student + teacher) */
.ux-strip{position:relative;z-index:2;display:grid;grid-template-columns:repeat(4,1fr);margin-top:16px;
  background:rgba(255,255,255,.10);border:1px solid rgba(255,255,255,.18);border-radius:16px;overflow:hidden}
.ux-strip > div{padding:11px 4px 10px;text-align:center;border-left:1px solid rgba(255,255,255,.14);min-width:0}
.ux-strip > div:first-child{border-left:0}
.ux-strip b{display:block;font-size:20px;line-height:1.15;color:#fff;white-space:nowrap}
.ux-strip small{display:block;margin-top:3px;font-size:11px;font-weight:bold;color:#C9CEF0;letter-spacing:.3px}
.ux-hero-btn{position:relative;z-index:2;margin-top:12px;display:inline-flex;align-items:center;gap:4px;border:0;
  border-radius:20px;padding:8px 12px 8px 14px;background:#fff;color:#1A2270;font-weight:bold;font-size:12px}
#studentDashboard .hero-card > p{display:none}
#studentDashboard .hero-card{min-height:0!important;padding:20px 18px 18px!important}
#studentDashboard .hero-card h2{font-size:21px!important;margin:8px 0 0!important}
#studentDashboard .hero-card .hero-score{display:none}

/* Round quick actions */
.ux-quick{display:grid;grid-template-columns:repeat(4,1fr);gap:6px;margin:2px 0 20px}
.ux-q{border:0;background:none;display:flex;flex-direction:column;align-items:center;gap:7px;padding:2px;
  font-size:12.5px;font-weight:bold;color:#10173A;-webkit-tap-highlight-color:transparent}
.ux-q i{position:relative;width:58px;height:58px;border-radius:50%;background:#fff;color:#283593;display:grid;place-items:center;
  line-height:0;box-shadow:0 6px 16px rgba(26,34,112,.10);border:1px solid #EEF0F8}
.ux-q:nth-child(even) i{color:#C8102E}
.ux-q i em{position:absolute;top:-2px;right:-2px;min-width:20px;height:20px;padding:0 5px;border-radius:10px;
  background:#C8102E;color:#fff;font-style:normal;font-size:11px;line-height:20px;box-sizing:border-box;border:2px solid #F5F6FB}
.ux-q:active i{transform:scale(.94)}

/* Admin */
.ea-admin{--navy:#1A2270!important;--navy2:#283593!important;--gold:#FF8A97!important;--gold2:#FFB3BC!important;--ink:#10173A!important}
.ea-admin .ea-hero{background:radial-gradient(circle at 100% 0,rgba(200,16,46,.5),transparent 45%),linear-gradient(135deg,#1A2270,#283593 65%,#3644B5)!important;
  box-shadow:0 14px 30px rgba(26,34,112,.28)!important}
.ea-admin .ea-hero-glow{display:none}
.ea-admin .ea-stat span{line-height:0!important;color:#FFB3BC}
.ea-admin .ea-group-head span{color:#C8102E!important}
.ea-admin .ea-tile-icon{color:var(--accent);font-size:0!important;line-height:0}
.ea-admin .ea-blue{--accent:#283593!important;--accent-soft:#ECEEFB!important}
.ea-admin .ea-gold{--accent:#C8102E!important;--accent-soft:#FDE8EB!important}
.ea-admin .ea-green{--accent:#1E7A55!important;--accent-soft:#E4F5EC!important}
.ea-admin .ea-purple{--accent:#4B3FB5!important;--accent-soft:#EEEAFE!important}
.ea-admin .ea-rose{--accent:#C8102E!important;--accent-soft:#FDE8EB!important}
`;

function injectCss() {
  if (document.getElementById("eaThemeCss")) return;
  const s = document.createElement("style");
  s.id = "eaThemeCss";
  s.textContent = CSS;
  document.head.appendChild(s);
  const meta = document.querySelector('meta[name="theme-color"]');
  if (meta) meta.setAttribute("content", "#1A2270");
}

// =====================================
// REPLACE EMOJI WITH LINE ICONS
// =====================================

const ADMIN_STAT_ICON = {
  adminTotalStudents: "users", adminPendingStudents: "hourglass", adminActiveStudents: "check",
  adminTotalTeachers: "teacher", adminTotalBatches: "school", adminActiveUsers: "online"
};
const NAV = { dashboard: "home", mock: "award", assignments: "clipboard", profile: "user" };

function decorate() {
  // bottom bar
  document.querySelectorAll("#bottomNav button[data-page]").forEach(b => {
    if (b.dataset.eaIc) return;
    b.dataset.eaIc = "1";
    const small = b.querySelector("small");
    [...b.childNodes].forEach(n => { if (n.nodeType === 3) n.textContent = ""; });
    const s = document.createElement("span");
    s.className = "ea-nav-ic";
    s.innerHTML = icon(NAV[b.dataset.page] || "sparkles", 22);
    b.insertBefore(s, small || null);
  });

  // student skill cards
  document.querySelectorAll("#studentDashboard .skill-card[data-page]").forEach(c => {
    const sp = c.querySelector(":scope > span:first-child");
    if (!sp || sp.dataset.eaIc === c.dataset.page) return;
    sp.dataset.eaIc = c.dataset.page;
    sp.innerHTML = iconFor(c.dataset.page, 24);
  });

  // student "More" round icons (made by profile.js)
  document.querySelectorAll("#studentDashboard .tools-list.ea-more .tool-item[data-page] .ea-ic").forEach(ic => {
    const page = ic.parentElement.dataset.page;
    if (ic.dataset.eaIc === page) return;
    ic.dataset.eaIc = page;
    ic.innerHTML = iconFor(page, 24);
  });

  // admin tiles + hero numbers
  document.querySelectorAll("#adminDashboard .ea-tiles .tool-item[data-page] .ea-tile-icon").forEach(ic => {
    const page = ic.closest("[data-page]").dataset.page;
    if (ic.dataset.eaIc === page) return;
    ic.dataset.eaIc = page;
    ic.innerHTML = iconFor(page, 22);
  });
  Object.entries(ADMIN_STAT_ICON).forEach(([id, name]) => {
    const n = document.getElementById(id);
    const sp = n && n.parentElement && n.parentElement.querySelector("span");
    if (!sp || sp.dataset.eaIc) return;
    sp.dataset.eaIc = "1";
    sp.innerHTML = icon(name, 20);
  });
  const refresh = document.getElementById("adminRefreshOverview");
  if (refresh && !refresh.dataset.eaIc) {
    refresh.dataset.eaIc = "1";
    refresh.innerHTML = icon("refresh", 20);
    refresh.style.display = "grid";
    refresh.style.placeItems = "center";
  }
}

function markNav(page) {
  document.querySelectorAll("#bottomNav button[data-page]").forEach(b =>
    b.classList.toggle("ea-active", b.dataset.page === page));
}

injectCss();
let busy = false;
const obs = new MutationObserver(() => {
  if (busy) return;
  busy = true;
  requestAnimationFrame(() => { decorate(); busy = false; });
});
function start() {
  decorate();
  markNav("dashboard");
  obs.observe(document.body, { childList: true, subtree: true });
}
if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", start);
else start();

document.addEventListener("click", e => {
  const b = e.target.closest("#bottomNav button[data-page]");
  if (b) markNav(b.dataset.page);
  if (e.target.closest("#backBtn")) markNav("dashboard");
}, true);


// =====================================================
// START SCREEN
// When the page is opened or refreshed, Firebase needs a
// moment to remember who is logged in. Instead of showing
// the login form (which looks like being logged out), show
// the logo until we know.
// =====================================================

(function splash() {
  if (document.getElementById("eaSplash")) return;
  const el = document.createElement("div");
  el.id = "eaSplash";
  el.style.cssText = "position:fixed;inset:0;z-index:20000;background:#fff;display:flex;flex-direction:column;" +
    "align-items:center;justify-content:center;gap:14px;transition:opacity .25s";
  el.innerHTML =
    '<img src="icons/icon-192.png" alt="" style="width:92px;height:92px;border-radius:24px;box-shadow:0 10px 30px rgba(26,34,112,.18)">' +
    '<div style="font:700 20px Arial,sans-serif;color:#1A2270">English Achievers</div>' +
    '<div style="width:34px;height:34px;border-radius:50%;border:3px solid #ECEEFB;border-top-color:#C8102E;' +
    'animation:eaSpin .8s linear infinite"></div>' +
    '<style>@keyframes eaSpin{to{transform:rotate(360deg)}}</style>';
  document.body.appendChild(el);

  let done = false;
  function hide() {
    if (done) return;
    done = true;
    el.style.opacity = "0";
    setTimeout(() => el.remove(), 260);
  }
  const shown = id => { const s = document.getElementById(id); return s && !s.classList.contains("hidden"); };

  let first = true;
  onAuthStateChanged(auth, user => {
    if (!first) return;
    first = false;
    if (!user) { hide(); return; }
    // Logged in: wait until a page other than the login form is on screen
    const started = Date.now();
    const timer = setInterval(() => {
      if (["dashboardSection", "pendingSection", "restrictedSection", "contentSection"].some(shown) ||
          Date.now() - started > 12000) {
        clearInterval(timer);
        hide();
      }
    }, 150);
  });
  setTimeout(hide, 15000);   // never stay forever
})();

// =====================================================
// COLOUR SYSTEM – one red & blue palette for the whole app
// Primary  : Achievers Blue  #283593 (dark #1A2270, ink #141C5E)
// Accent   : Achievers Red   #C8102E (dark #A30D25)
// Text     : #10173A · muted #5A6482 · lines #E5E8F2 · page #F5F6FB
// Status   : success green #17724B, warning amber #9A6200 (only for states)
// Older pages used other blues, navy, gold and reds. The code below
// maps those old colours to this palette everywhere – in style.css
// and in the colours that older pages set inside their HTML.
// =====================================================
export const PALETTE = {
  blue: "#283593", blueDark: "#1A2270", ink: "#141C5E", blueMid: "#3949AB", blueSoft: "#ECEEFB",
  red: "#C8102E", redDark: "#A30D25", redSoft: "#FDE8EB", redOnDark: "#FF9AA5",
  text: "#10173A", muted: "#5A6482", line: "#E5E8F2", page: "#F5F6FB", white: "#FFFFFF",
  green: "#17724B", greenSoft: "#E5F4EC", amber: "#9A6200", amberSoft: "#FFF3DD"
};

(function colourSystem() {
  const C = PALETTE;
  // old colour → new colour ("GOLD" = decide by the background behind it)
  const MAP = {
    "#1746A2": C.blue, "#344A9A": C.blue, "#526BEE": C.blue, "#8059DF": C.blueMid, "#2C4378": C.blue, "#30466E": C.blue,
    "#111A30": C.ink, "#0E1630": C.ink, "#17233B": C.blueDark, "#1B2B52": C.blueDark, "#202D49": C.blueDark, "#202941": C.text,
    "#E8EDFF": C.blueSoft, "#E6EEFF": C.blueSoft,
    "#C9A45C": "GOLD", "#B18A42": "GOLD", "#E8C77E": "GOLD", "#FFD27A": "GOLD", "#7A5A12": C.redDark,
    "#FFF6E3": C.redSoft,
    "#C0392B": C.red, "#D34A4A": C.red, "#B0421F": C.red, "#E74C3C": C.red,
    "#FDECEC": C.redSoft, "#FDE8E8": C.redSoft, "#FFF1EB": C.redSoft,
    "#16865B": C.green, "#E7F8EF": C.greenSoft, "#E3F7EC": C.greenSoft,
    "#9A6A00": C.amber, "#FFF3DC": C.amberSoft,
    "#65718A": C.muted, "#8992A5": C.muted, "#45506A": C.muted,
    "#E1E6EF": C.line, "#E6EAF2": C.line, "#E6EAF3": C.line, "#D5DCE8": C.line, "#D0D7E7": C.line, "#E3E7EF": C.line,
    "#F5F7FB": C.page, "#EEF1F7": C.page, "#F0F2F6": C.page, "#F4F6FA": C.page,
    "#C8D0E4": "#C9CEF0", "#AEB8D0": "#C9CEF0"
  };
  const hex2rgb = h => "rgb(" + [1, 3, 5].map(i => parseInt(h.slice(i, i + 2), 16)).join(", ") + ")";
  const RGB = {};
  Object.entries(MAP).forEach(([k, v]) => { RGB[hex2rgb(k)] = v; });
  const isDark = rgb => {
    const m = String(rgb).match(/\d+/g);
    if (!m) return false;
    const [r, g, b] = m.map(Number);
    return (0.2126 * r + 0.7152 * g + 0.0722 * b) < 120;
  };
  function bgBehind(el) {
    for (let e = el; e && e !== document.documentElement; e = e.parentElement) {
      const cs = getComputedStyle(e);
      const bg = cs.backgroundColor;
      const alpha = /rgba/.test(bg) ? parseFloat(bg.split(",")[3]) : 1;
      if (bg && bg !== "transparent" && alpha >= 0.5) return bg;     // see-through boxes: look further back
      const img = cs.backgroundImage;                       // gradient backgrounds
      if (img && img !== "none") { const m = img.match(/rgba?\([^)]*\)/); if (m) return m[0]; }
    }
    return "rgb(245, 246, 251)";
  }
  const pick = (v, el, prop) => {
    if (v !== "GOLD") return v;
    if (prop === "color") return isDark(bgBehind(el.parentElement || el)) ? C.redOnDark : C.red;
    return C.red;                      // gold backgrounds / borders become red
  };
  function swap(text, el, prop) {
    let out = String(text);
    out = out.replace(/rgb\(\s*\d+,\s*\d+,\s*\d+\s*\)/g, m => RGB[m.replace(/\s+/g, " ").replace(/\(\s*/, "(")] ? pick(RGB[m.replace(/\s+/g, " ").replace(/\(\s*/, "(")], el, prop) : m);
    out = out.replace(/#[0-9a-fA-F]{6}\b/g, m => MAP[m.toUpperCase()] ? pick(MAP[m.toUpperCase()], el, prop) : m);
    return out;
  }
  const PROPS = ["color", "background-color", "background-image", "background", "border-color", "border-top-color",
    "border-bottom-color", "border-left-color", "border-right-color", "outline-color", "fill", "stroke", "box-shadow", "text-decoration-color"];

  // 1. the main stylesheet (style.css)
  function fixSheets() {
    [...document.styleSheets].forEach(sheet => {
      let rules;
      try { rules = sheet.cssRules; } catch (e) { return; }      // other websites' sheets
      if (!rules || sheet.ownerNode && sheet.ownerNode.dataset && sheet.ownerNode.dataset.eaFixed) return;
      const walk = list => [...list].forEach(r => {
        if (r.cssRules) walk(r.cssRules);
        if (!r.style) return;
        for (let i = 0; i < r.style.length; i++) {
          const p = r.style[i];
          const v = r.style.getPropertyValue(p);
          if (!v || !/#|rgb/.test(v)) continue;
          const nv = swap(v, document.body, p === "color" ? "color" : "bg");
          if (nv !== v) r.style.setProperty(p, nv, r.style.getPropertyPriority(p));
        }
      });
      walk(rules);
      if (sheet.ownerNode && sheet.ownerNode.dataset) sheet.ownerNode.dataset.eaFixed = "1";
    });
    const root = document.documentElement.style;
    [["--navy", C.ink], ["--navy-light", C.blue], ["--gold", C.red], ["--blue", C.blue], ["--purple", C.blueMid],
     ["--text", C.text], ["--muted", C.muted], ["--bg", C.page], ["--ea-blue", C.blue], ["--ea-red", C.red], ["--ea-ink", C.ink]]
      .forEach(([k, v]) => root.setProperty(k, v));
  }

  // 2. colours written inside the HTML of older pages
  function fixEl(el) {
    if (!el.getAttribute) return;
    const st = el.getAttribute("style");
    if (st && /#[0-9a-fA-F]{6}|rgb\(/.test(st)) {
      PROPS.forEach(p => {
        const v = el.style.getPropertyValue(p);
        if (!v) return;
        const nv = swap(v, el, p === "color" ? "color" : "bg");
        if (nv !== v) el.style.setProperty(p, nv, el.style.getPropertyPriority(p));
      });
      // dark text on a (former gold, now red) button → white text
      const bg = el.style.backgroundColor;
      if (bg && hex2rgb(C.red) === bg.replace(/\s+/g, " ") && el.style.color && isDark(el.style.color)) el.style.color = "#fff";
    }
    ["fill", "stroke"].forEach(a => {
      const v = el.getAttribute(a);
      if (v && MAP[v.toUpperCase()]) el.setAttribute(a, pick(MAP[v.toUpperCase()], el, "bg"));
    });
  }
  // red text that ended up on a dark (blue) background → light red, so it can be read
  const RED_RGB = hex2rgb(C.red);
  function fixContrast(root) {
    const els = [root, ...root.querySelectorAll("*")].slice(0, 2000);
    const cache = new Map();
    els.forEach(el => {
      if (!el.firstChild || el.firstChild.nodeType !== 3 && !el.childNodes.length) return;
      const cs = getComputedStyle(el);
      if (cs.color.replace(/\s+/g, " ") !== RED_RGB) return;
      const parent = el.parentElement || el;
      let dark = cache.get(parent);
      if (dark === undefined) { dark = isDark(bgBehind(el)); cache.set(parent, dark); }
      if (dark) el.style.setProperty("color", C.redOnDark, "important");
    });
  }
  function fixTree(root) {
    if (!root || root.nodeType !== 1) return;
    fixEl(root);
    root.querySelectorAll("[style],[fill],[stroke]").forEach(fixEl);
    fixContrast(root);
  }

  let pending = new Set(), queued = false;
  const flush = () => {
    queued = false;
    const list = [...pending];
    pending.clear();
    list.forEach(fixTree);
  };
  function start() {
    fixSheets();
    fixTree(document.body);
    new MutationObserver(muts => {
      muts.forEach(m => {
        if (m.type === "attributes") pending.add(m.target);
        else m.addedNodes.forEach(n => { if (n.nodeType === 1) pending.add(n); });
      });
      if (!queued) { queued = true; requestAnimationFrame(flush); }
    }).observe(document.body, { childList: true, subtree: true, attributes: true, attributeFilter: ["style"] });
    // style sheets added later (other modules)
    new MutationObserver(() => fixSheets()).observe(document.head, { childList: true });
  }
  if (document.body) start(); else document.addEventListener("DOMContentLoaded", start);
})();

// =====================================================
// HEADER LOGO – the full "English Achievers – An IELTS
// Coaching Centre" logo on every home page (student,
// teacher, admin). The A✓ mark stays only as the app icon.
// =====================================================
(function headerLogo() {
  function build() {
    const brand = document.querySelector(".topbar .brand");
    if (!brand) { setTimeout(build, 300); return; }
    if (brand.dataset.eaLogo) return;
    brand.dataset.eaLogo = "1";
    if (!document.getElementById("eaHeadLogoCss")) {
      const s = document.createElement("style");
      s.id = "eaHeadLogoCss";
      s.textContent = `
      .topbar .brand{display:flex;align-items:center;gap:10px;min-width:0}
      .topbar .brand-icon{display:none!important}
      .ea-head-logo{background:#fff;border-radius:14px;width:48px;height:48px;display:flex;align-items:center;justify-content:center;flex:none;
        box-shadow:0 4px 12px rgba(0,0,0,.2)}
      .ea-head-logo img{width:38px;height:38px;display:block}
      .ea-head-name{display:flex;flex-direction:column;justify-content:center;min-width:0;line-height:1.15}
      .ea-head-name b{color:#fff;font-size:20px;font-weight:800;letter-spacing:.2px;white-space:nowrap}
      /* one line; the WEB / APP mark drops out of sight when there is no room for it */
      .ea-head-name span{color:#C9CEF0;font-size:12.5px;line-height:1.5;height:1.5em;overflow:hidden;font-weight:600;margin-top:2px;display:flex;flex-wrap:wrap;column-gap:6px}
      .ea-head-name span i{font-style:normal;padding:0 8px;border-radius:999px;background:#C8102E;color:#fff;font-size:11px;font-weight:800;letter-spacing:.4px}
      /* Logout and About are in the menu / Profile page, not in the top bar */
      html body .topbar #logoutBtn,html body .topbar #logoutBtn.nt-small{display:none!important}
      .topbar .brand h2{font-size:0!important;line-height:0;margin:0}
      .topbar .brand small{display:none!important}
      #eaBetaBadge{margin-left:0!important;background:#C8102E!important;color:#fff!important;font-size:12px!important;line-height:1.6}
      @media (max-width:520px){.ea-head-logo{width:42px;height:42px;border-radius:12px}.ea-head-logo img{width:33px;height:33px}
        .ea-head-name b{font-size:16.5px}.ea-head-name span{font-size:11px}}
      @media (max-width:350px){.ea-head-name span{display:none}}
      `;
      document.head.appendChild(s);
    }
    const box = document.createElement("div");
    box.className = "ea-head-logo";
    const img = document.createElement("img");
    img.src = "icons/icon-192.png";
    img.alt = "";
    box.appendChild(img);
    const name = document.createElement("div");
    name.className = "ea-head-name";
    const native = !!(window.Capacitor && window.Capacitor.isNativePlatform && window.Capacitor.isNativePlatform());
    const b = document.createElement("b");
    b.textContent = "English Achievers";
    const sub = document.createElement("span");
    sub.textContent = "IELTS Learning Platform";
    const tag = document.createElement("i");
    tag.textContent = native ? "APP" : "WEB";
    sub.appendChild(tag);
    name.append(b, sub);
    brand.prepend(box, name);
  }
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", build); else build();
})();
