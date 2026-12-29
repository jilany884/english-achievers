// =====================================================
// ENGLISH ACHIEVERS – LMS PAGES
//   studyFiles     Study files (PDF / picture / link) for a batch or all
//   adminCourses   Course management (name, fee, length, about, hide)
//   myCourses      Student: my course, batch and classes attended
//   adminSettings  Institute details (used on receipts)
//   leaderboard    Points table per batch (admin/teacher publish, student sees)
//   myBadges       Student badges
//   adminBackup    Backup download + monthly report
// Data: studyFiles/{id}, appSettings/courses, appSettings/institute,
//       leaderboards/{batchId}
// =====================================================

import {
  auth, db, doc, getDoc, setDoc, deleteDoc, getDocs, collection, query, where,
  serverTimestamp, onAuthStateChanged, logActivity
} from "./firebase.js";
import { icon } from "./theme.js";
import { head, stats, search, table, row, pill, filterRows } from "./ea-admin-ui.js";
import { emptyCard } from "./ea-premium.js";

const $ = id => document.getElementById(id);
let me = null;

// ---------- helpers
function add(parent, tag, text, cls) {
  const el = document.createElement(tag);
  if (text != null) el.textContent = text;
  if (cls) el.className = cls;
  if (parent) parent.appendChild(el);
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
function day(t) {
  if (!t) return "—";
  return new Date(t).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" });
}
function clean(s, max) { return String(s || "").replace(/[<>]/g, "").trim().slice(0, max || 200); }
function money(n) { return "৳" + Math.round(Number(n) || 0).toLocaleString("en-IN"); }
function monthKey(t) {
  const d = t ? new Date(t) : new Date();
  return d.getFullYear() + "-" + String(d.getMonth() + 1).padStart(2, "0");
}
function safeUrl(u) {
  u = String(u || "").trim();
  return /^https:\/\/[^\s<>"']+$/i.test(u) && u.length <= 1000 ? u : "";
}
function shortName(n) {
  const p = String(n || "Student").trim().split(/\s+/);
  return p.length > 1 ? p[0] + " " + p[p.length - 1][0] + "." : p[0];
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
  const root = add(pc, "div", null, "ea-adm lms");
  const h = head(root, opts);
  return { root, h };
}
function field(parent, label, el, full) {
  const w = add(parent, "div", null, full ? "full" : "");
  add(w, "label", label);
  w.appendChild(el);
  return el;
}
function input(type, value, ph, max) {
  const i = document.createElement(type === "textarea" ? "textarea" : "input");
  if (type !== "textarea") i.type = type;
  i.value = value == null ? "" : value;
  if (ph) i.placeholder = ph;
  if (max) i.maxLength = max;
  return i;
}
function select(options, value) {
  const s = document.createElement("select");
  options.forEach(([v, t]) => {
    const o = document.createElement("option");
    o.value = v; o.textContent = t;
    s.appendChild(o);
  });
  if (value != null) s.value = value;
  return s;
}
function button(parent, text, ic, cls) {
  const b = add(parent, "button", null, "lms-btn" + (cls ? " " + cls : ""));
  b.type = "button";
  if (ic) b.innerHTML = icon(ic, 17);
  add(b, "span", text);
  return b;
}
function msg(el, text, ok) { el.textContent = text; el.style.color = ok ? "#17724B" : "#C8102E"; }
function isAdmin() { return me && me.role === "admin"; }
function isTeacher() { return me && me.role === "teacher"; }
function teacherCan(p) { return isTeacher() && Array.isArray(me.permissions) && me.permissions.includes(p); }
function myBatchIds() {
  return (Array.isArray(me.assignedBatches) ? me.assignedBatches : [])
    .map(b => typeof b === "string" ? b : b && b.id).filter(Boolean);
}
async function batchList() {
  const s = await getDocs(collection(db, "batches"));
  let list = [];
  s.forEach(d => list.push({ id: d.id, ...d.data() }));
  if (!isAdmin()) { const mine = myBatchIds(); list = list.filter(b => mine.includes(b.id)); }
  list = list.filter(b => b.status !== "deleted" && b.archived !== true);
  return list.sort((a, b) => String(a.name || "").localeCompare(String(b.name || "")));
}

// ---------- style
function style() {
  if ($("lmsCss")) return;
  const s = document.createElement("style");
  s.id = "lmsCss";
  s.textContent = `
  .lms{color:#141C5E}
  .lms *{box-sizing:border-box}
  .lms-card{background:#fff;border:1px solid #E3E6F3;border-radius:18px;padding:16px;margin:0 0 14px}
  .lms-card h3{margin:0 0 4px;font-size:16px}
  .lms-card p.sub{margin:0 0 10px;font-size:13px;color:#5A6482}
  .lms-form{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:10px}
  .lms-form label{display:block;font-size:12px;font-weight:700;color:#5A6482;margin:0 0 5px}
  .lms-form input,.lms-form select,.lms-form textarea{width:100%;min-height:44px;padding:10px 12px;border:1px solid #D9DEEE;border-radius:12px;background:#fff;font:15px inherit;margin:0;color:#141C5E}
  .lms-form textarea{min-height:90px;resize:vertical}
  .lms-form .full{grid-column:1/-1}
  @media(max-width:520px){.lms-form{grid-template-columns:1fr}}
  .lms-act{display:flex;gap:8px;flex-wrap:wrap;margin:12px 0 0}
  .lms-btn{display:inline-flex;align-items:center;gap:7px;height:42px;padding:0 16px;border-radius:12px;border:1px solid #C9CEF0;background:#fff;color:#283593;font:700 14px inherit;cursor:pointer}
  .lms-btn.pri{background:#141C5E;border-color:#141C5E;color:#fff}
  .lms-btn.del{color:#C8102E;border-color:#F3C3CB}
  .lms-btn.sm{height:34px;padding:0 12px;font-size:13px;border-radius:10px}
  .lms-msg{font-size:13px;margin:8px 0 0;min-height:18px}
  .lms-files{display:grid;gap:10px}
  @media(min-width:760px){.lms-files{grid-template-columns:repeat(2,minmax(0,1fr))}}
  .lms-file{display:flex;align-items:center;gap:12px;background:#fff;border:1px solid #E3E6F3;border-radius:16px;padding:12px 14px}
  .lms-file .fi{flex:none;width:44px;height:44px;border-radius:12px;display:grid;place-items:center;background:#EEF0FB;color:#283593}
  .lms-file .fi.pdf{background:#FDECEE;color:#C8102E}
  .lms-file .fi.image{background:#E5F4EC;color:#17724B}
  .lms-file .ft{flex:1;min-width:0}
  .lms-file .ft b{display:block;font-size:15px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
  .lms-file .ft small{display:block;font-size:12px;color:#5A6482}
  .lms-file a.open{display:inline-flex;align-items:center;gap:6px;height:36px;padding:0 14px;border-radius:10px;background:#141C5E;color:#fff;text-decoration:none;font:700 13px inherit}
  .lms-chips{display:flex;gap:6px;margin:0 0 12px;overflow-x:auto}
  .lms-chips button{flex:none;border:1px solid #DDE1F2;background:#fff;border-radius:999px;padding:8px 14px;font:600 13px inherit;color:#141C5E;cursor:pointer}
  .lms-chips button.on{background:#141C5E;border-color:#141C5E;color:#fff}
  .lms-course{display:grid;gap:12px}
  @media(min-width:760px){.lms-course{grid-template-columns:repeat(2,minmax(0,1fr))}}
  .lms-cc{background:#fff;border:1px solid #E3E6F3;border-radius:18px;padding:18px;position:relative;overflow:hidden}
  .lms-cc::before{content:"";position:absolute;left:0;top:0;bottom:0;width:5px;background:#C9A227}
  .lms-cc h3{margin:0 0 4px;font-size:18px}
  .lms-cc p{margin:6px 0 0;font-size:14px;color:#3A4366;white-space:pre-wrap}
  .lms-facts{display:flex;flex-wrap:wrap;gap:8px;margin:10px 0 0}
  .lms-facts span{display:inline-flex;align-items:center;gap:6px;background:#F5F6FB;border-radius:999px;padding:6px 12px;font-size:13px;font-weight:600}
  .lms-bar{height:10px;border-radius:6px;background:#EEF0F8;overflow:hidden;margin:10px 0 4px}
  .lms-bar i{display:block;height:100%;background:linear-gradient(90deg,#141C5E,#3949AB);border-radius:6px}
  .lms-lb{display:grid;gap:8px}
  .lms-lr{display:flex;align-items:center;gap:12px;background:#fff;border:1px solid #E3E6F3;border-radius:14px;padding:10px 14px}
  .lms-lr.me{border-color:#C9A227;box-shadow:0 0 0 2px rgba(201,162,39,.25)}
  .lms-lr .rk{flex:none;width:34px;height:34px;border-radius:50%;display:grid;place-items:center;font-weight:800;background:#EEF0FB;color:#283593}
  .lms-lr .rk.g1{background:#C9A227;color:#141C5E}.lms-lr .rk.g2{background:#C9CED8;color:#141C5E}.lms-lr .rk.g3{background:#D9A47A;color:#141C5E}
  .lms-lr .nm{flex:1;min-width:0}
  .lms-lr .nm b{display:block;font-size:15px}
  .lms-lr .nm small{font-size:12px;color:#5A6482}
  .lms-lr .pt{font-weight:800;font-size:17px}
  .lms-badges{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:10px}
  @media(min-width:640px){.lms-badges{grid-template-columns:repeat(3,minmax(0,1fr))}}
  @media(min-width:980px){.lms-badges{grid-template-columns:repeat(4,minmax(0,1fr))}}
  .lms-bd{background:#fff;border:1px solid #E3E6F3;border-radius:18px;padding:16px 12px;text-align:center}
  .lms-bd .bi{width:58px;height:58px;margin:0 auto 8px;border-radius:50%;display:grid;place-items:center;background:#141C5E;color:#C9A227;box-shadow:inset 0 0 0 3px #C9A227}
  .lms-bd b{display:block;font-size:14px}
  .lms-bd small{display:block;font-size:12px;color:#5A6482;margin-top:3px}
  .lms-bd.off{opacity:.55}
  .lms-bd.off .bi{background:#EEF0F8;color:#8A93AE;box-shadow:none}
  .lms-rep{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:10px}
  @media(min-width:760px){.lms-rep{grid-template-columns:repeat(4,minmax(0,1fr))}}
  .lms-rep div{background:#fff;border:1px solid #E3E6F3;border-radius:16px;padding:14px}
  .lms-rep small{display:block;font-size:12px;color:#5A6482;font-weight:700}
  .lms-rep b{display:block;font-size:22px;margin-top:4px}
  @media print{
    body.lms-printing #contentSection .back-btn,body.lms-printing .lms-noprint,body.lms-printing nav,body.lms-printing header{display:none!important}
  }
  html.ea-dark .lms,html.ea-dark .lms-cc h3,html.ea-dark .lms-rep b{color:#EEF0FF}
  html.ea-dark .lms-card,html.ea-dark .lms-file,html.ea-dark .lms-cc,html.ea-dark .lms-lr,html.ea-dark .lms-bd,html.ea-dark .lms-rep div,
  html.ea-dark .lms-form input,html.ea-dark .lms-form select,html.ea-dark .lms-form textarea,html.ea-dark .lms-btn:not(.pri),html.ea-dark .lms-chips button:not(.on){background:#1B2150;border-color:#2E3670;color:#E4E7FF}
  html.ea-dark .lms-cc p{color:#C9CDEB}
  `;
  document.head.appendChild(s);
}

// =====================================================
// STUDY FILES
// =====================================================
const KIND = { pdf: ["PDF", "file"], image: ["Picture", "sparkles"], link: ["Link", "arrow"] };
function canAddFiles() { return isAdmin() || teacherCan("files"); }

async function openFiles() {
  const manager = isAdmin() || isTeacher();
  const { root } = page({
    eyebrow: manager ? "MATERIALS" : "MY STUDY", title: "Study files",
    sub: manager ? "PDF books, pictures and links for a batch." : "Books, sheets and links from your teachers."
  });
  if (canAddFiles()) await addFileForm(root);
  else if (isTeacher()) add(root, "p", "Ask the Admin to turn on “Upload study files” for you to add files.", "lms-msg");

  const listCard = add(root, "div");
  const chips = add(listCard, "div", null, "lms-chips");
  const out = add(listCard, "div");
  add(out, "p", "Loading…", "ea-count");

  let items = [];
  try {
    if (manager) {
      const s = await getDocs(collection(db, "studyFiles"));
      s.forEach(d => items.push({ id: d.id, ...d.data() }));
      if (!isAdmin()) { const mine = myBatchIds(); items = items.filter(f => f.batchId === "all" || mine.includes(f.batchId)); }
    } else {
      const qs = [getDocs(query(collection(db, "studyFiles"), where("batchId", "==", "all")))];
      if (me.batchId) qs.push(getDocs(query(collection(db, "studyFiles"), where("batchId", "==", me.batchId))));
      (await Promise.all(qs)).forEach(s => s.forEach(d => items.push({ id: d.id, ...d.data() })));
    }
  } catch (e) {
    out.innerHTML = "";
    emptyCard(out, { icon: "lock", title: "Study files could not load", text: "The new Firestore rules may not be published yet. (" + e.message + ")" });
    return;
  }
  items.sort((a, b) => ms(b.createdAt) - ms(a.createdAt));

  let kind = "";
  function draw() {
    chips.innerHTML = "";
    [["", "All"], ["pdf", "PDF"], ["image", "Pictures"], ["link", "Links"]].forEach(([k, t]) => {
      const b = add(chips, "button", t + " (" + (k ? items.filter(f => f.kind === k).length : items.length) + ")", kind === k ? "on" : "");
      b.type = "button";
      b.addEventListener("click", () => { kind = k; draw(); });
    });
    out.innerHTML = "";
    const shown = items.filter(f => !kind || f.kind === kind);
    if (!shown.length) {
      emptyCard(out, { icon: "folder", title: "No study files yet",
        text: manager ? "Add a PDF, picture or link above." : "Your teachers have not added files yet." });
      return;
    }
    const grid = add(out, "div", null, "lms-files");
    shown.forEach(f => {
      const url = safeUrl(f.url);
      const k = KIND[f.kind] ? f.kind : "link";
      const card = add(grid, "div", null, "lms-file");
      const fi = add(card, "div", null, "fi " + k);
      fi.innerHTML = icon(KIND[k][1], 22);
      const ft = add(card, "div", null, "ft");
      add(ft, "b", f.title || "File");
      add(ft, "small", KIND[k][0] + " · " + (f.batchId === "all" ? "All batches" : (f.batchName || "Batch")) + " · " + day(ms(f.createdAt)));
      if (f.note) add(ft, "small", f.note);
      if (url) {
        const a = add(card, "a", null, "open");
        a.href = url; a.target = "_blank"; a.rel = "noopener noreferrer";
        a.innerHTML = icon("download", 16);
        add(a, "span", "Open");
      }
      if (isAdmin() || (isTeacher() && f.createdBy === me.uid)) {
        const del = button(card, "", "stop", "sm del");
        del.title = "Delete";
        del.setAttribute("aria-label", "Delete " + (f.title || "file"));
        del.addEventListener("click", async () => {
          const ok = window.eaConfirm ? await window.eaConfirm("Delete “" + (f.title || "this file") + "”? Students will not see it any more.", { ok: "Delete", danger: true }) : confirm("Delete this file?");
          if (!ok) return;
          try {
            await deleteDoc(doc(db, "studyFiles", f.id));
            items = items.filter(x => x.id !== f.id);
            draw();
          } catch (e) { alert("Could not delete: " + e.message); }
        });
      }
    });
  }
  draw();
}

async function addFileForm(root) {
  const card = add(root, "div", null, "lms-card");
  add(card, "h3", "Add a study file");
  add(card, "p", "Put the PDF or picture in Google Drive, set “Anyone with the link can view”, then paste the link here.", "sub");
  const f = add(card, "div", null, "lms-form");
  const title = field(f, "Title", input("text", "", "Cambridge 18 – Test 1", 150), true);
  let batches = [];
  try { batches = await batchList(); } catch (e) { /* ignore */ }
  const opts = (isAdmin() ? [["all", "All batches"]] : []).concat(batches.map(b => [b.id, b.name || b.id]));
  if (!opts.length) opts.push(["", "No batches yet"]);
  const batch = field(f, "Batch", select(opts));
  const kind = field(f, "Type", select([["pdf", "PDF"], ["image", "Picture"], ["link", "Link"]]));
  const url = field(f, "Link (https://…)", input("url", "", "https://drive.google.com/…", 1000), true);
  const note = field(f, "Note (optional)", input("text", "", "Read pages 10–20", 200), true);
  const act = add(card, "div", null, "lms-act");
  const save = button(act, "Add file", "plus", "pri");
  const m = add(card, "p", null, "lms-msg");
  save.addEventListener("click", async () => {
    const u = safeUrl(url.value);
    if (!clean(title.value)) return msg(m, "Please write a title.");
    if (!batch.value) return msg(m, "Please choose a batch.");
    if (!u) return msg(m, "Please paste a link that starts with https://");
    save.disabled = true;
    try {
      const b = batches.find(x => x.id === batch.value);
      await setDoc(doc(collection(db, "studyFiles")), {
        title: clean(title.value, 150), note: clean(note.value, 200) || null,
        url: u, kind: kind.value, batchId: batch.value,
        batchName: batch.value === "all" ? "All batches" : (b && b.name) || "",
        createdBy: me.uid, createdByName: clean(me.name, 80) || (isAdmin() ? "Admin" : "Teacher"),
        createdByRole: me.role, createdAt: serverTimestamp()
      });
      try { logActivity("materials", "Added study file: " + clean(title.value, 80), { collection: "studyFiles" }); } catch (e) { /* ignore */ }
      openFiles();
    } catch (e) { msg(m, "Could not save: " + e.message); save.disabled = false; }
  });
}

// =====================================================
// COURSES
// =====================================================
const DEFAULT_COURSES = [
  { id: "academic", name: "IELTS Academic", type: "ielts", fee: 0, months: 3, classes: 36, about: "", active: true },
  { id: "general", name: "IELTS General Training", type: "ielts", fee: 0, months: 3, classes: 36, about: "", active: true },
  { id: "spoken", name: "Spoken English", type: "spoken", fee: 0, months: 3, classes: 36, about: "", active: true }
];
export async function loadCourses() {
  try {
    const s = await getDoc(doc(db, "appSettings", "courses"));
    const list = s.exists() && Array.isArray(s.data().list) ? s.data().list : null;
    if (list && list.length) return list;
  } catch (e) { /* ignore */ }
  return DEFAULT_COURSES.map(c => ({ ...c }));
}

async function openCourses() {
  const { root, h } = page({
    eyebrow: "MANAGEMENT", title: "Courses",
    sub: "Course name, fee, length and details. Students see their course in My Courses.",
    actions: [{ id: "lmsAddCourse", label: "New course", iconName: "plus", primary: true }]
  });
  let list = await loadCourses();
  const statBox = add(root, "div");
  const body = add(root, "div");
  const formBox = add(root, "div");

  let counts = {};
  try {
    const s = await getDocs(query(collection(db, "users"), where("role", "==", "student")));
    s.forEach(d => { const k = d.data().ieltsModule || "—"; counts[k] = (counts[k] || 0) + 1; });
  } catch (e) { /* ignore */ }

  async function saveAll(m) {
    try {
      await setDoc(doc(db, "appSettings", "courses"), { list, updatedAt: serverTimestamp(), updatedBy: me.uid });
      if (m) msg(m, "Saved.", true);
      return true;
    } catch (e) { if (m) msg(m, "Could not save: " + e.message); return false; }
  }

  function draw() {
    stats(statBox, [
      ["layers", "Courses", list.length],
      ["check", "Open", list.filter(c => c.active !== false).length, "green"],
      ["users", "Students", Object.values(counts).reduce((a, b) => a + b, 0)]
    ]);
    body.innerHTML = "";
    const t = table(body, "2fr 1fr 1fr 1fr 1fr", ["Course", "Fee", "Length", "Students", "Status"]);
    list.forEach((c, i) => {
      const r = row(t, [
        { main: true, text: c.name, small: c.id },
        { label: "Fee", text: c.fee ? money(c.fee) : "—" },
        { label: "Length", text: (c.months || "—") + " months · " + (c.classes || "—") + " classes" },
        { label: "Students", text: String(counts[c.id] || 0) },
        { label: "Status", node: pill(c.active === false ? "Hidden" : "Open", c.active === false ? "off" : "ok") }
      ], c.name + " " + c.id);
      const a = add(r.more, "div", null, "lms-act");
      button(a, "Edit", "pen", "sm").addEventListener("click", () => editForm(c, i));
      button(a, c.active === false ? "Show" : "Hide", "stop", "sm").addEventListener("click", async () => {
        c.active = c.active === false; await saveAll(); draw();
      });
    });
  }
  function editForm(c, i) {
    formBox.innerHTML = "";
    const card = add(formBox, "div", null, "lms-card");
    add(card, "h3", c ? "Edit course" : "New course");
    const f = add(card, "div", null, "lms-form");
    const name = field(f, "Course name", input("text", c ? c.name : "", "IELTS Academic", 80), true);
    const fee = field(f, "Course fee (৳)", input("number", c ? c.fee : "", "12000"));
    const months = field(f, "Length (months)", input("number", c ? c.months : "", "3"));
    const classes = field(f, "Number of classes", input("number", c ? c.classes : "", "36"));
    const type = field(f, "Type", select([["ielts", "IELTS"], ["spoken", "Spoken English"], ["other", "Other"]], c ? c.type : "ielts"));
    const about = field(f, "About the course", input("textarea", c ? c.about : "", "What students learn, books, mock tests…", 1500), true);
    const act = add(card, "div", null, "lms-act");
    const save = button(act, "Save course", "check", "pri");
    button(act, "Cancel", null).addEventListener("click", () => { formBox.innerHTML = ""; });
    const m = add(card, "p", null, "lms-msg");
    save.addEventListener("click", async () => {
      const n = clean(name.value, 80);
      if (!n) return msg(m, "Please write the course name.");
      const item = {
        id: c ? c.id : (n.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 30) || "course") + "-" + Date.now().toString(36).slice(-4),
        name: n, type: type.value, fee: Math.max(0, Number(fee.value) || 0),
        months: Math.max(0, Number(months.value) || 0), classes: Math.max(0, Number(classes.value) || 0),
        about: clean(about.value, 1500), active: c ? c.active !== false : true
      };
      if (c) list[i] = item; else list.push(item);
      save.disabled = true;
      if (await saveAll(m)) { formBox.innerHTML = ""; draw(); }
      save.disabled = false;
    });
    card.scrollIntoView({ behavior: "smooth", block: "start" });
  }
  h.lmsAddCourse.addEventListener("click", () => editForm(null, -1));
  draw();
}

async function openMyCourses() {
  const { root } = page({ eyebrow: "MY STUDY", title: "My course", sub: "Your course, batch and classes." });
  const list = await loadCourses();
  const mine = list.find(c => c.id === me.ieltsModule) || null;
  let batch = null, attended = 0;
  try {
    if (me.batchId) { const b = await getDoc(doc(db, "batches", me.batchId)); if (b.exists()) batch = b.data(); }
    const a = await getDocs(query(collection(db, "classAttendance"), where("uid", "==", me.uid)));
    a.forEach(d => { if (d.data().present !== false && (!me.batchId || d.data().batchId === me.batchId)) attended++; });
  } catch (e) { /* ignore */ }
  if (!mine && !batch) {
    emptyCard(root, { icon: "layers", title: "No course yet", text: "The office will put you in a course and batch." });
    return;
  }
  const grid = add(root, "div", null, "lms-course");
  const cc = add(grid, "div", null, "lms-cc");
  add(cc, "small", "COURSE").style.cssText = "font-size:11px;font-weight:800;letter-spacing:1.5px;color:#C8102E";
  add(cc, "h3", mine ? mine.name : (me.ieltsModule || "Course"));
  const facts = add(cc, "div", null, "lms-facts");
  const fact = (ic, t) => { const s = add(facts, "span"); s.innerHTML = icon(ic, 15); add(s, "span", t); };
  if (mine && mine.months) fact("calendar", mine.months + " months");
  if (mine && mine.classes) fact("video", mine.classes + " classes");
  if (mine && mine.about) add(cc, "p", mine.about);

  const bc = add(grid, "div", null, "lms-cc");
  add(bc, "small", "BATCH").style.cssText = "font-size:11px;font-weight:800;letter-spacing:1.5px;color:#C8102E";
  add(bc, "h3", batch ? (batch.name || me.batchName || "Batch") : "No batch yet");
  const total = mine && mine.classes ? mine.classes : 0;
  add(bc, "p", attended + (total ? " of " + total : "") + " classes attended");
  if (total) { const bar = add(bc, "div", null, "lms-bar"); add(bar, "i").style.width = Math.min(100, Math.round(attended / total * 100)) + "%"; }
  const act = add(bc, "div", null, "lms-act");
  [["studyFiles", "Study files", "folder"], ["myBadges", "My badges", "medal"], ["leaderboard", "Leaderboard", "trophy"]].forEach(([p, t, ic]) => {
    const b = button(act, t, ic, "sm");
    b.dataset.page = p;
  });
}

// =====================================================
// INSTITUTE SETTINGS
// =====================================================
async function openSettings() {
  const { root } = page({ eyebrow: "SETTINGS", title: "Institute settings", sub: "Shown on money receipts and reports." });
  let s = {};
  try { const d = await getDoc(doc(db, "appSettings", "institute")); if (d.exists()) s = d.data(); } catch (e) { /* ignore */ }
  const card = add(root, "div", null, "lms-card");
  const f = add(card, "div", null, "lms-form");
  const F = {
    name: field(f, "Institute name", input("text", s.name || "English Achievers", "", 80), true),
    tagline: field(f, "Tagline", input("text", s.tagline || "", "IELTS & Spoken English", 120), true),
    phone: field(f, "Phone", input("tel", s.phone || "", "01…", 40)),
    email: field(f, "Email", input("email", s.email || "", "office@…", 80)),
    address: field(f, "Address", input("textarea", s.address || "", "", 300), true),
    website: field(f, "Website", input("url", s.website || "", "https://…", 120)),
    hours: field(f, "Office hours", input("text", s.hours || "", "Sat–Thu, 10 AM – 8 PM", 80)),
    receiptNote: field(f, "Note at the end of receipts", input("text", s.receiptNote || "", "Fees are not refundable.", 200), true)
  };
  const act = add(card, "div", null, "lms-act");
  const save = button(act, "Save settings", "check", "pri");
  const m = add(card, "p", null, "lms-msg");
  save.addEventListener("click", async () => {
    if (!clean(F.name.value)) return msg(m, "Please write the institute name.");
    const web = F.website.value.trim();
    if (web && !safeUrl(web)) return msg(m, "Website must start with https://");
    const data = {};
    Object.entries(F).forEach(([k, el]) => { data[k] = clean(el.value, k === "address" ? 300 : 200); });
    data.updatedAt = serverTimestamp();
    data.updatedBy = me.uid;
    save.disabled = true;
    try { await setDoc(doc(db, "appSettings", "institute"), data, { merge: true }); msg(m, "Saved. New receipts will use these details.", true); }
    catch (e) { msg(m, "Could not save: " + e.message); }
    save.disabled = false;
  });
}

// =====================================================
// LEADERBOARD + BADGES
// =====================================================
// Points: test sent 10, each right answer (Reading/Listening) 1,
// Writing/Speaking band x5 once marked, class attended 5.
function pointsOf(attempts, attendance) {
  const by = {};
  const get = (uid, name) => (by[uid] = by[uid] || { uid, name: shortName(name), points: 0, tests: 0, classes: 0 });
  attempts.forEach(a => {
    if (!a.studentId) return;
    const p = get(a.studentId, a.studentName);
    p.tests++; p.points += 10;
    if ((a.skill === "reading" || a.skill === "listening") && Number(a.wordCount) > 0) p.points += Math.min(40, Number(a.wordCount));
    if ((a.skill === "writing" || a.skill === "speaking") && a.status === "reviewed" && typeof a.score === "number") p.points += Math.round(a.score * 5);
  });
  attendance.forEach(c => {
    if (!c.uid || c.present === false || c.role === "teacher") return;
    const p = get(c.uid, c.name);
    p.classes++; p.points += 5;
  });
  return Object.values(by).sort((a, b) => b.points - a.points);
}

async function computeBoard(batchId) {
  const mk = monthKey();
  const [as, cs] = await Promise.all([
    getDocs(query(collection(db, "practiceAttempts"), where("batchId", "==", batchId))),
    getDocs(query(collection(db, "classAttendance"), where("batchId", "==", batchId)))
  ]);
  const at = [], cl = [];
  as.forEach(d => { const a = d.data(); if (monthKey(ms(a.submittedAt)) === mk) at.push(a); });
  cs.forEach(d => { const c = d.data(); if (String(c.date || "").slice(0, 7) === mk) cl.push(c); });
  return { month: mk, rows: pointsOf(at, cl).slice(0, 30) };
}

function drawBoard(box, board) {
  box.innerHTML = "";
  if (!board || !board.rows || !board.rows.length) {
    emptyCard(box, { icon: "trophy", title: "No points yet this month", text: "Take tests and join classes to get on the board." });
    return;
  }
  const lb = add(box, "div", null, "lms-lb");
  board.rows.forEach((r, i) => {
    const d = add(lb, "div", null, "lms-lr" + (me && r.uid === me.uid ? " me" : ""));
    add(d, "div", String(i + 1), "rk" + (i < 3 ? " g" + (i + 1) : ""));
    const nm = add(d, "div", null, "nm");
    add(nm, "b", r.name + (me && r.uid === me.uid ? " (you)" : ""));
    add(nm, "small", r.tests + " tests · " + r.classes + " classes");
    add(d, "div", r.points + " pts", "pt");
  });
}

async function openLeaderboard() {
  const manager = isAdmin() || isTeacher();
  const monthName = new Date().toLocaleDateString("en-GB", { month: "long", year: "numeric" });
  const { root } = page({ eyebrow: "ANALYTICS", title: "Leaderboard", sub: monthName + " · tests 10 pts, right answers 1 pt, band ×5, class 5 pts" });
  if (!manager) {
    const box = add(root, "div");
    if (!me.batchId) { emptyCard(box, { icon: "trophy", title: "No batch yet", text: "You will see your batch's board after you join a batch." }); return; }
    try {
      const d = await getDoc(doc(db, "leaderboards", me.batchId));
      const b = d.exists() ? d.data() : null;
      if (b && b.month !== monthKey()) { emptyCard(box, { icon: "trophy", title: "New month started", text: "Your teacher will update the board soon." }); return; }
      drawBoard(box, b);
      if (b && b.updatedAt) add(root, "p", "Updated " + day(ms(b.updatedAt)), "lms-msg");
    } catch (e) { emptyCard(box, { icon: "lock", title: "Could not load", text: e.message }); }
    return;
  }
  let batches = [];
  try { batches = await batchList(); } catch (e) { /* ignore */ }
  if (!batches.length) { emptyCard(root, { icon: "trophy", title: "No batches", text: "Make a batch first." }); return; }
  const bar = add(root, "div", null, "lms-act lms-noprint");
  const pick = select(batches.map(b => [b.id, b.name || b.id]));
  pick.style.cssText = "height:42px;border:1px solid #D9DEEE;border-radius:12px;padding:0 12px;font:15px inherit;min-width:200px";
  bar.appendChild(pick);
  const upd = button(bar, "Update & show students", "refresh", "pri");
  const m = add(root, "p", null, "lms-msg");
  const box = add(root, "div");
  async function load(publish) {
    box.innerHTML = "";
    add(box, "p", "Counting…", "ea-count");
    try {
      const b = await computeBoard(pick.value);
      drawBoard(box, b);
      if (publish) {
        await setDoc(doc(db, "leaderboards", pick.value), { ...b, batchId: pick.value, updatedAt: serverTimestamp(), updatedBy: me.uid });
        msg(m, "Students of this batch can now see this board.", true);
      } else msg(m, "Students see the board after you press Update.", true);
    } catch (e) { box.innerHTML = ""; msg(m, "Could not count: " + e.message); }
  }
  pick.addEventListener("change", () => load(false));
  upd.addEventListener("click", () => load(true));
  load(false);
}

const BADGES = [
  ["first", "First step", "Send your first test", "sparkles"],
  ["ten", "Getting going", "Send 10 tests", "target"],
  ["twentyfive", "Hard worker", "Send 25 tests", "flame"],
  ["four", "All-rounder", "One test in all 4 skills", "award"],
  ["reading30", "Reading star", "30+ right in a Reading test", "book"],
  ["listening30", "Sharp ears", "30+ right in a Listening test", "headphones"],
  ["writing7", "Writer", "Band 7 in Writing", "pen"],
  ["speaking7", "Speaker", "Band 7 in Speaking", "mic"],
  ["classes10", "Class regular", "Join 10 classes", "calendar"],
  ["top3", "Top 3", "Top 3 in your batch this month", "trophy"]
];
async function openBadges() {
  const { root } = page({ eyebrow: "MY STUDY", title: "My badges", sub: "Earn badges as you practise." });
  const box = add(root, "div");
  add(box, "p", "Loading…", "ea-count");
  let at = [], classes = 0, top3 = false;
  try {
    const [a, c] = await Promise.all([
      getDocs(query(collection(db, "practiceAttempts"), where("studentId", "==", me.uid))),
      getDocs(query(collection(db, "classAttendance"), where("uid", "==", me.uid)))
    ]);
    a.forEach(d => at.push(d.data()));
    c.forEach(d => { if (d.data().present !== false) classes++; });
    if (me.batchId) {
      const lb = await getDoc(doc(db, "leaderboards", me.batchId)).catch(() => null);
      if (lb && lb.exists() && lb.data().month === monthKey()) top3 = (lb.data().rows || []).slice(0, 3).some(r => r.uid === me.uid);
    }
  } catch (e) { /* show what we have */ }
  const skills = new Set(at.map(x => x.skill));
  const right = sk => at.some(x => x.skill === sk && Number(x.wordCount) >= 30);
  const band = sk => at.some(x => x.skill === sk && x.status === "reviewed" && Number(x.score) >= 7);
  const got = {
    first: at.length >= 1, ten: at.length >= 10, twentyfive: at.length >= 25,
    four: ["listening", "reading", "writing", "speaking"].every(s => skills.has(s)),
    reading30: right("reading"), listening30: right("listening"),
    writing7: band("writing"), speaking7: band("speaking"),
    classes10: classes >= 10, top3
  };
  box.innerHTML = "";
  const n = BADGES.filter(b => got[b[0]]).length;
  add(box, "p", n + " of " + BADGES.length + " badges", "ea-count");
  const grid = add(box, "div", null, "lms-badges");
  BADGES.forEach(([id, name, how, ic]) => {
    const d = add(grid, "div", null, "lms-bd" + (got[id] ? "" : " off"));
    const bi = add(d, "div", null, "bi");
    bi.innerHTML = icon(got[id] ? ic : "lock", 26);
    add(d, "b", name);
    add(d, "small", got[id] ? "Earned" : how);
  });
}

// =====================================================
// BACKUP + MONTHLY REPORT
// =====================================================
const BACKUP = ["users", "batches", "studentFees", "payments", "assignments", "submissions", "materials",
  "studyFiles", "practiceItems", "practiceAttempts", "classAttendance", "classNotes", "syllabus",
  "announcements", "mockSessions", "mockResults", "videoLessons", "appSettings", "leaderboards",
  "classChanges", "holidays", "leaveRequests", "expenses", "enquiries", "questions", "modelAnswers", "writingMarks", "studyPlans"];

function plain(v) {
  if (v && typeof v.toMillis === "function") return new Date(v.toMillis()).toISOString();
  if (Array.isArray(v)) return v.map(plain);
  if (v && typeof v === "object") { const o = {}; Object.keys(v).forEach(k => { o[k] = plain(v[k]); }); return o; }
  return v;
}

async function openBackup() {
  const { root } = page({ eyebrow: "SETTINGS", title: "Backup & reports", sub: "Download all data, and see this month's numbers." });

  const rc = add(root, "div", null, "lms-card");
  add(rc, "h3", "Monthly report");
  const bar = add(rc, "div", null, "lms-act lms-noprint");
  const mi = input("month", monthKey());
  mi.style.cssText = "height:42px;border:1px solid #D9DEEE;border-radius:12px;padding:0 12px;font:15px inherit";
  bar.appendChild(mi);
  const pr = button(bar, "Print / PDF", "download");
  const rep = add(rc, "div");
  pr.addEventListener("click", () => {
    document.body.classList.add("lms-printing");
    setTimeout(() => { window.print(); document.body.classList.remove("lms-printing"); }, 50);
  });
  async function report() {
    const mk = mi.value || monthKey();
    rep.innerHTML = "";
    add(rep, "p", "Counting…", "ea-count");
    const n = { students: 0, fees: 0, pays: 0, tests: 0, classes: 0 };
    const tasks = [
      getDocs(query(collection(db, "users"), where("role", "==", "student"))).then(s => s.forEach(d => { if (monthKey(ms(d.data().createdAt)) === mk) n.students++; })),
      getDocs(collection(db, "payments")).then(s => s.forEach(d => { const p = d.data(); if (String(p.paidOn || "").slice(0, 7) === mk) { n.fees += Number(p.amount) || 0; n.pays++; } })),
      getDocs(collection(db, "practiceAttempts")).then(s => s.forEach(d => { if (monthKey(ms(d.data().submittedAt)) === mk) n.tests++; })),
      getDocs(collection(db, "classAttendance")).then(s => s.forEach(d => { const c = d.data(); if (String(c.date || "").slice(0, 7) === mk && c.present !== false && c.role !== "teacher") n.classes++; }))
    ];
    await Promise.all(tasks.map(t => t.catch(() => null)));
    rep.innerHTML = "";
    const g = add(rep, "div", null, "lms-rep");
    const box = (l, v) => { const d = add(g, "div"); add(d, "small", l); add(d, "b", String(v)); };
    box("New students", n.students);
    box("Fees collected", money(n.fees));
    box("Tests sent", n.tests);
    box("Class joins", n.classes);
    add(rep, "p", n.pays + " payments in " + new Date(mk + "-15").toLocaleDateString("en-GB", { month: "long", year: "numeric" }) + ".", "lms-msg").style.color = "#5A6482";
  }
  mi.addEventListener("change", report);
  report();

  const bc = add(root, "div", null, "lms-card lms-noprint");
  add(bc, "h3", "Backup");
  add(bc, "p", "Saves all app data as one file on this device. Keep it somewhere safe: it has students' details. Do it once a week.", "sub");
  const act = add(bc, "div", null, "lms-act");
  const go = button(act, "Download backup", "database", "pri");
  const m = add(bc, "p", null, "lms-msg");
  let last = null;
  try { const d = await getDoc(doc(db, "appSettings", "backup")); if (d.exists()) last = ms(d.data().lastAt); } catch (e) { /* ignore */ }
  if (last) msg(m, "Last backup: " + day(last) + (Date.now() - last > 7 * 864e5 ? " — more than a week ago." : ""), Date.now() - last <= 7 * 864e5);
  go.addEventListener("click", async () => {
    go.disabled = true;
    const out = { app: "English Achievers", madeAt: new Date().toISOString(), collections: {} };
    const skipped = [];
    let count = 0;
    for (const name of BACKUP) {
      msg(m, "Reading " + name + "…", true);
      try {
        const s = await getDocs(collection(db, name));
        out.collections[name] = {};
        s.forEach(d => { out.collections[name][d.id] = plain(d.data()); count++; });
      } catch (e) { skipped.push(name); }
    }
    const blob = new Blob([JSON.stringify(out, null, 1)], { type: "application/json" });
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = "english-achievers-backup-" + new Date().toISOString().slice(0, 10) + ".json";
    document.body.appendChild(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(a.href), 4000);
    try { await setDoc(doc(db, "appSettings", "backup"), { lastAt: serverTimestamp(), by: me.uid, records: count }, { merge: true }); } catch (e) { /* ignore */ }
    msg(m, "Backup saved: " + count + " records." + (skipped.length ? " Not included: " + skipped.join(", ") + "." : ""), true);
    go.disabled = false;
  });
}

// =====================================================
// TILES + CLICKS
// =====================================================
function tile(list, page, text, ic, student) {
  if (!list || list.querySelector('[data-page="' + page + '"]')) return;
  const b = document.createElement("button");
  b.className = "tool-item";
  b.type = "button";
  b.dataset.page = page;
  if (student) {
    b.dataset.eaTile = "1";
    const i = add(b, "b", null, "ea-ic");
    i.dataset.eaIc = page;
    i.innerHTML = icon(ic, 24);
  } else if (ic) {
    b.innerHTML = icon(ic, 20) + " ";
  }
  add(b, "span", text);
  if (!student && ic) b.append(" ›");
  list.appendChild(b);
}
function tiles() {
  if (!me) return;
  if (me.role === "student") {
    const l = document.querySelector("#studentDashboard .tools-list");
    tile(l, "myCourses", "My course", "layers", true);
    tile(l, "studyFiles", "Study files", "folder", true);
    tile(l, "leaderboard", "Leaderboard", "trophy", true);
    tile(l, "myBadges", "My badges", "medal", true);
  } else if (me.role === "teacher") {
    const l = document.querySelector("#teacherDashboard .tools-list");
    tile(l, "studyFiles", "Study files", "folder");
    tile(l, "leaderboard", "Leaderboard", "trophy");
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
    tiles();
  } catch (e) { console.error("LMS:", e); }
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
  studyFiles: [() => true, openFiles],
  adminCourses: [isAdmin, openCourses],
  myCourses: [() => me.role === "student", openMyCourses],
  adminSettings: [isAdmin, openSettings],
  leaderboard: [() => ["admin", "teacher", "student"].includes(me.role), openLeaderboard],
  myBadges: [() => me.role === "student", openBadges],
  adminBackup: [isAdmin, openBackup]
};
window.addEventListener("click", event => {
  if (!me) return;
  const b = event.target.closest("[data-page]");
  if (!b) return;
  const p = PAGES[b.dataset.page];
  if (!p || !p[0]()) return;
  event.preventDefault();
  event.stopImmediatePropagation();
  p[1]().catch(e => console.error("LMS page:", e));
}, true);
