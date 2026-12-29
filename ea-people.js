// =====================================================
// ENGLISH ACHIEVERS – PEOPLE: NEW STUDENT, EDIT, OFFICE STAFF, PERMISSIONS
// - Admin > Students: "New student" (account made by the office, already
//   approved) and "Edit details" (name, phone, address) on every student
// - Admin > Office staff: accounts for office people with only the jobs
//   the Admin ticks (Payments, Students)
// - Admin > Teachers: extra permissions per teacher
//   (Make tests, Upload study files)
// - Office staff home: only the jobs they are allowed
// Accounts are made with the second Firebase app, so the Admin stays
// logged in (same way as teacher accounts).
// =====================================================

import { FEATURES } from "./ea-features.js";
import {
  auth, db, doc, getDoc, setDoc, updateDoc, getDocs, collection, query, where,
  serverTimestamp, onAuthStateChanged, logActivity,
  teacherAuth, createUserWithEmailAndPassword, signOut
} from "./firebase.js";
import { icon } from "./theme.js";
import { head, table, row, pill, search, filterRows, btn } from "./ea-admin-ui.js";

const $ = id => document.getElementById(id);
let me = null;

export const STAFF_JOBS = [
  ["payments", "Payments & Fees", "Fees, payments and receipts"],
  ["students", "Students", "See students, add new students, edit name and phone"]
];
export const TEACHER_PERMS = [
  ["tests", "Make tests", "Create and edit Reading, Writing and Speaking tests"],
  ["files", "Add study files", "Add PDF and picture files to Study Materials"]
];
const COURSES = { academic: "IELTS Academic", general: "IELTS General Training", spoken: "Spoken English" };

function add(parent, tag, text, cls) {
  const el = document.createElement(tag);
  if (text != null) el.textContent = text;
  if (cls) el.className = cls;
  if (parent) parent.appendChild(el);
  return el;
}
const clean = (s, n) => String(s || "").replace(/[<>]/g, "").trim().slice(0, n || 80);
function showContent() {
  ["authSection", "pendingSection", "restrictedSection", "dashboardSection"].forEach(id => {
    const el = $(id);
    if (el) el.classList.add("hidden");
  });
  const c = $("contentSection");
  if (c) c.classList.remove("hidden");
  window.scrollTo(0, 0);
}
const isAdmin = () => me && me.role === "admin";
const staffCan = job => me && me.role === "staff" && Array.isArray(me.permissions) && me.permissions.includes(job);

function style() {
  if ($("ppCss")) return;
  const s = document.createElement("style");
  s.id = "ppCss";
  s.textContent = `
  .pp-panel{background:#fff;border:1px solid #E3E6F3;border-radius:18px;padding:16px;margin:0 0 16px}
  .pp-panel h3{margin:0 0 4px;font-size:17px;color:#141C5E}
  .pp-panel > p{margin:0 0 6px;color:#5A6482;font-size:13.5px}
  .pp-grid{display:grid;grid-template-columns:1fr;gap:10px;margin:10px 0}
  @media(min-width:760px){.pp-grid{grid-template-columns:repeat(3,minmax(0,1fr))}}
  .pp-grid label{display:block;font-size:12px;font-weight:700;color:#5A6482;margin:0 0 5px}
  .pp-grid input,.pp-grid select{width:100%;box-sizing:border-box;height:44px;padding:0 12px;border:1px solid #D9DEEE;border-radius:12px;background:#fff;font-size:15px;margin:0;color:#141C5E}
  .pp-msg{font-size:13px;margin:8px 0 0;min-height:18px}
  .pp-checks{display:grid;gap:8px;margin:8px 0}
  .pp-check{display:flex;gap:10px;align-items:flex-start;padding:10px 12px;border:1px solid #E3E6F3;border-radius:12px;cursor:pointer;margin:0;background:#fff}
  .pp-check input{width:20px;height:20px;margin:2px 0 0;accent-color:#283593;flex:none}
  .pp-check b{display:block;font-size:14px;color:#141C5E}
  .pp-check small{display:block;font-size:12.5px;color:#5A6482;font-weight:400}
  .pp-edit{margin-top:12px;display:inline-flex;align-items:center;gap:7px;height:38px;padding:0 14px;border-radius:10px;border:1px solid #C9CEF0;background:#fff;color:#283593;font:700 13.5px inherit;cursor:pointer}
  .pp-editbox{margin-top:10px;padding:12px;border-radius:12px;background:#fff;border:1px solid #E3E6F3}
  .pp-perm{margin-top:12px;padding:12px;border-radius:12px;background:#F7F8FD;border:1px solid #E3E6F3}
  .pp-perm h4{margin:0 0 6px;font-size:13px;color:#283593}
  #staffDashboard .st-hero{background:#141C5E;color:#fff;border-radius:22px;padding:22px;margin:0 0 16px}
  #staffDashboard .st-hero small{display:block;font-size:11.5px;letter-spacing:1.6px;font-weight:800;color:#F2A93B}
  #staffDashboard .st-hero h2{margin:6px 0 2px;font-size:24px}
  #staffDashboard .st-hero p{margin:0;color:#C9CEF0;font-size:14px}
  #staffDashboard .st-tiles{display:grid;grid-template-columns:repeat(auto-fill,minmax(220px,1fr));gap:12px}
  #staffDashboard .st-tile{display:flex;gap:14px;align-items:center;padding:16px;border-radius:18px;border:1px solid #E3E6F3;background:#fff;color:#141C5E;text-align:left;cursor:pointer;font:inherit;width:100%;margin:0}
  #staffDashboard .st-tile i{width:46px;height:46px;border-radius:14px;display:grid;place-items:center;background:#ECEEFB;color:#283593;flex:none;font-style:normal}
  #staffDashboard .st-tile b{display:block;font-size:16px}
  #staffDashboard .st-tile small{display:block;font-size:12.5px;color:#5A6482;margin-top:2px}
  html.ea-dark .pp-panel,html.ea-dark .pp-check,html.ea-dark .pp-editbox,html.ea-dark .pp-perm,html.ea-dark .pp-grid input,html.ea-dark .pp-grid select,html.ea-dark #staffDashboard .st-tile{background:#1B2150;border-color:#2E3670;color:#E4E7FF}
  html.ea-dark .pp-panel h3,html.ea-dark .pp-check b,html.ea-dark #staffDashboard .st-tile b{color:#EEF0FF}
  `;
  document.head.appendChild(s);
}

function input(grid, label, type, value, extra) {
  const w = add(grid, "div");
  const id = "pp" + Math.random().toString(36).slice(2, 8);
  const l = add(w, "label", label);
  l.htmlFor = id;
  const el = add(w, type === "select" ? "select" : "input");
  el.id = id;
  if (type !== "select") el.type = type;
  if (value != null && type !== "select") el.value = value;
  if (extra) Object.assign(el, extra);
  return el;
}

async function activeBatches() {
  try {
    const snap = await getDocs(query(collection(db, "batches"), where("status", "==", "active")));
    const out = [];
    snap.forEach(d => out.push({ id: d.id, name: d.data().name || "Batch", mockOnly: d.data().mockOnly === true }));
    return out.sort((a, b) => a.name.localeCompare(b.name));
  } catch (e) { return []; }
}

// Makes a Firebase login with the second app, then signs it out again.
async function makeLogin(email, password) {
  try {
    const r = await createUserWithEmailAndPassword(teacherAuth, email, password);
    return r.user.uid;
  } finally {
    try { if (teacherAuth.currentUser) await signOut(teacherAuth); } catch (e) { /* ignore */ }
  }
}
function niceError(e) {
  const c = e && e.code || "";
  if (c === "auth/email-already-in-use") return "This email already has an account.";
  if (c === "auth/invalid-email") return "This email is not valid.";
  if (c === "auth/weak-password") return "The password must have at least 6 characters.";
  return (e && e.message) || "Something went wrong.";
}

// =====================================
// NEW STUDENT (Admin, or Office staff with Students)
// =====================================
async function newStudentForm(parent, done) {
  style();
  const panel = add(parent, "div", null, "pp-panel");
  add(panel, "h3", "New student");
  add(panel, "p", "The account is approved at once. Give the student the email and password; they can change the password with “Forgot password”.");
  const g = add(panel, "div", null, "pp-grid");
  const name = input(g, "Full name", "text", "", { maxLength: 60, autocomplete: "off" });
  const email = input(g, "Email", "email", "", { autocomplete: "off" });
  const phone = input(g, "Phone", "tel", "", { maxLength: 20 });
  const course = input(g, "Course", "select");
  Object.entries(COURSES).forEach(([v, t]) => { const o = add(course, "option", t); o.value = v; });
  const batch = input(g, "Batch", "select");
  add(batch, "option", "No batch yet").value = "";
  // Admin: every batch. Office staff: only walk-in ("Mock test only") batches; the Admin gives the rest
  const batchList = (await activeBatches()).filter(b => isAdmin() || b.mockOnly);
  batchList.forEach(b => { const o = add(batch, "option", b.name + (b.mockOnly ? " (Mock only)" : "")); o.value = b.id; });
  if (!batchList.length) batch.parentElement.hidden = true;
  // walk-in package: how many tests of each kind the student paid for
  // (0 = that page stays hidden; Speaking = live, on a Speaking-only mock day)
  const PACK = [["mock", "Full mocks"], ["listening", "Listening"], ["reading", "Reading"], ["writing", "Writing"], ["speaking", "Speaking (live)"]];
  const packBox = add(g, "div");
  packBox.style.gridColumn = "1 / -1";
  add(packBox, "label", "Walk-in package (tests bought)");
  const packGrid = add(packBox, "div", "", "pp-pack");
  packGrid.style.cssText = "display:grid;grid-template-columns:1fr 1fr;gap:8px;margin-top:6px";
  const packIn = {};
  PACK.forEach(([k, t]) => { packIn[k] = input(packGrid, t, "number", k === "mock" ? "1" : "0", { min: 0, max: 50, step: 1 }); });
  // Cambridge IELTS tests (in the skills bought): free any time, or hidden
  const cam = input(packGrid, "Cambridge tests", "select");
  [["hidden", "Hidden"], ["free", "Free (any time, not counted)"]].forEach(([v, t]) => { const o = add(cam, "option", t); o.value = v; });
  const showCredits = () => {
    const b = batchList.find(x => x.id === batch.value);
    packBox.hidden = !(b && b.mockOnly);
  };
  batch.addEventListener("change", showCredits);
  showCredits();
  const pass = input(g, "Password (at least 6 letters)", "text", "EA" + Math.floor(100000 + Math.random() * 900000), { autocomplete: "off" });
  const go = btn(panel, { label: "Create student", iconName: "plus", primary: true });
  const msg = add(panel, "p", "", "pp-msg");
  go.addEventListener("click", async () => {
    const n = clean(name.value, 60), e = email.value.trim().toLowerCase(), p = pass.value;
    msg.style.color = "#C8102E";
    if (n.length < 2) { msg.textContent = "Type the student's full name."; return; }
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(e)) { msg.textContent = "Type a valid email."; return; }
    if (p.length < 6) { msg.textContent = "The password must have at least 6 characters."; return; }
    const walkIn = !packBox.hidden;
    const pack = {};
    let bad = "";
    PACK.forEach(([k, t]) => {
      const v = packIn[k].value === "" ? 0 : Number(packIn[k].value);
      if (!(Number.isInteger(v) && v >= 0 && v <= 50)) bad = t;
      pack[k] = v;
    });
    if (walkIn && bad) { msg.textContent = bad + ": a whole number from 0 to 50."; return; }
    if (walkIn && !Object.values(pack).some(v => v > 0)) { msg.textContent = "Type how many tests the student bought."; return; }
    const nCredits = pack.mock;
    go.disabled = true;
    msg.style.color = "#5A6482";
    msg.textContent = "Creating…";
    try {
      const uid = await makeLogin(e, p);
      const picked = batchList.find(x => x.id === batch.value);
      const b = picked ? { batchId: picked.id, batchName: picked.name } : { batchId: null, batchName: null };
      await setDoc(doc(db, "users", uid), {
        name: n, email: e, phone: clean(phone.value, 20), role: "student", status: "active",
        ieltsModule: course.value, ...b, ...(walkIn ? { mockCredits: nCredits, walkPack: { listening: pack.listening, reading: pack.reading, writing: pack.writing, speaking: pack.speaking, cambridge: cam.value } } : {}), emailVerified: false,
        createdAt: serverTimestamp(), createdBy: auth.currentUser.uid, addedByOffice: true
      });
      logActivity("account", "Added student " + n + " (" + e + ")", { collection: "users", docId: uid });
      msg.style.color = "#17724B";
      msg.style.whiteSpace = "pre-line";
      msg.textContent = "Created. Login: " + e + " · Password: " + p +
        (walkIn ? "\nReady now: " + PACK.filter(([k]) => pack[k] > 0).map(([k, t]) => pack[k] + " " + t).join(", ") +
          (cam.value === "free" ? " · Cambridge free" : "") : "");
      name.value = ""; email.value = ""; phone.value = "";
      pass.value = "EA" + Math.floor(100000 + Math.random() * 900000);
      if (done) done();
    } catch (err) {
      msg.style.color = "#C8102E";
      msg.textContent = "Not created: " + niceError(err);
    }
    go.disabled = false;
  });
  return panel;
}

// "Edit details" box (name, phone, address) for one student
function editBox(card, uid) {
  style();
  let box = card.querySelector(".pp-editbox");
  if (box) { box.remove(); return; }
  box = add(card, "div", null, "pp-editbox");
  add(box, "p", "Loading…", "pp-msg");
  getDoc(doc(db, "users", uid)).then(snap => {
    box.innerHTML = "";
    const u = snap.exists() ? snap.data() : {};
    const g = add(box, "div", null, "pp-grid");
    const name = input(g, "Full name", "text", u.name || "", { maxLength: 60 });
    const phone = input(g, "Phone", "tel", u.phone || "", { maxLength: 20 });
    const addr = input(g, "Address", "text", u.address || "", { maxLength: 200 });
    const save = btn(box, { label: "Save details", iconName: "check", primary: true });
    const msg = add(box, "p", "", "pp-msg");
    save.addEventListener("click", async () => {
      const n = clean(name.value, 60);
      if (n.length < 2) { msg.style.color = "#C8102E"; msg.textContent = "Type the full name."; return; }
      save.disabled = true;
      try {
        await updateDoc(doc(db, "users", uid), { name: n, phone: clean(phone.value, 20), address: clean(addr.value, 200) });
        logActivity("account", "Edited details of " + n, { collection: "users", docId: uid });
        msg.style.color = "#17724B";
        msg.textContent = "Saved.";
        const h = card.querySelector("h3");
        if (h) h.textContent = n;
      } catch (e) { msg.style.color = "#C8102E"; msg.textContent = "Not saved: " + e.message; }
      save.disabled = false;
    });
  }).catch(e => { box.textContent = "Could not load: " + e.message; });
}

// Admin > Students: add the button + edit buttons to the old page
function decorateAdminStudents() {
  if (!isAdmin()) return;
  const tools = $("studentTools");
  if (tools && !$("ppNewStudent")) {
    const holder = document.createElement("div");
    holder.id = "ppNewStudent";
    tools.before(holder);
    const b = btn(holder, { label: "New student", iconName: "plus", primary: true });
    b.style.marginBottom = "12px";
    let form = null;
    b.addEventListener("click", async () => {
      if (form) { form.remove(); form = null; return; }
      form = await newStudentForm(holder, () => { const r = $("refreshStudents"); if (r) setTimeout(() => r.click(), 1500); });
    });
  }
  const list = $("studentsList");
  if (list) list.querySelectorAll("[data-uid]").forEach(card => {
    if (card.querySelector(".pp-edit")) return;
    const e = add(card, "button", null, "pp-edit");
    e.type = "button";
    e.innerHTML = icon("pen", 16);
    add(e, "span", "Edit name & phone");
    e.addEventListener("click", () => editBox(card, card.dataset.uid));
  });
}

// =====================================
// TEACHER PERMISSIONS (Admin > Teachers)
// =====================================
function decorateTeachers() {
  if (!isAdmin()) return;
  document.querySelectorAll("[data-teacher-uid]").forEach(card => {
    if (card.querySelector(".pp-perm")) return;
    const uid = card.dataset.teacherUid;
    style();
    const box = add(card, "div", null, "pp-perm");
    add(box, "h4", "Extra permissions");
    const checks = add(box, "div", null, "pp-checks");
    const msg = add(box, "p", "", "pp-msg");
    getDoc(doc(db, "users", uid)).then(snap => {
      const have = snap.exists() && Array.isArray(snap.data().permissions) ? snap.data().permissions : [];
      TEACHER_PERMS.forEach(([k, t, sub]) => {
        const l = add(checks, "label", null, "pp-check");
        const c = add(l, "input");
        c.type = "checkbox";
        c.checked = have.includes(k);
        const tx = add(l, "span");
        add(tx, "b", t);
        add(tx, "small", sub);
        c.addEventListener("change", async () => {
          const now = [...checks.querySelectorAll("input")].map((x, i) => x.checked ? TEACHER_PERMS[i][0] : null).filter(Boolean);
          try {
            await updateDoc(doc(db, "users", uid), { permissions: now });
            logActivity("account", "Teacher permissions: " + (now.join(", ") || "none"), { collection: "users", docId: uid });
            msg.style.color = "#17724B"; msg.textContent = "Saved. The teacher sees it after opening the app again.";
          } catch (e) { msg.style.color = "#C8102E"; msg.textContent = "Not saved: " + e.message; c.checked = !c.checked; }
        });
      });
    }).catch(() => { box.remove(); });
  });
}

// =====================================
// OFFICE STAFF (Admin)
// =====================================
async function openStaff() {
  style();
  showContent();
  const pc = $("pageContent");
  pc.innerHTML = "";
  const root = add(pc, "div", null, "ea-adm");
  const h = head(root, {
    eyebrow: "MANAGEMENT", title: "Office staff",
    sub: "Accounts for office people. Each one sees only the jobs you tick.",
    actions: [{ id: "ppNewStaff", label: "New staff", iconName: "plus", primary: true }]
  });
  const formBox = add(root, "div");
  formBox.hidden = true;
  h.ppNewStaff.addEventListener("click", () => { formBox.hidden = !formBox.hidden; });

  // form
  const panel = add(formBox, "div", null, "pp-panel");
  add(panel, "h3", "New office staff");
  const g = add(panel, "div", null, "pp-grid");
  const name = input(g, "Full name", "text", "", { maxLength: 60, autocomplete: "off" });
  const email = input(g, "Email", "email", "", { autocomplete: "off" });
  const pass = input(g, "Password (at least 6 letters)", "text", "", { autocomplete: "off" });
  const checks = add(panel, "div", null, "pp-checks");
  STAFF_JOBS.forEach(([k, t, sub]) => {
    const l = add(checks, "label", null, "pp-check");
    const c = add(l, "input"); c.type = "checkbox"; c.value = k; c.checked = k === "payments";
    const tx = add(l, "span"); add(tx, "b", t); add(tx, "small", sub);
  });
  const go = btn(panel, { label: "Create account", iconName: "plus", primary: true });
  const msg = add(panel, "p", "", "pp-msg");
  go.addEventListener("click", async () => {
    const n = clean(name.value, 60), e = email.value.trim().toLowerCase(), p = pass.value;
    const perms = [...checks.querySelectorAll("input:checked")].map(x => x.value);
    msg.style.color = "#C8102E";
    if (n.length < 2) { msg.textContent = "Type the full name."; return; }
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(e)) { msg.textContent = "Type a valid email."; return; }
    if (p.length < 6) { msg.textContent = "The password must have at least 6 characters."; return; }
    if (!perms.length) { msg.textContent = "Tick at least one job."; return; }
    go.disabled = true;
    msg.style.color = "#5A6482"; msg.textContent = "Creating…";
    try {
      const uid = await makeLogin(e, p);
      await setDoc(doc(db, "users", uid), {
        name: n, email: e, role: "staff", status: "active", permissions: perms,
        createdAt: serverTimestamp(), createdBy: auth.currentUser.uid
      });
      logActivity("account", "Added office staff " + n + " (" + perms.join(", ") + ")", { collection: "users", docId: uid });
      openStaff();
    } catch (err) { msg.style.color = "#C8102E"; msg.textContent = "Not created: " + niceError(err); go.disabled = false; }
  });

  // list
  const tools = add(root, "div", null, "ea-tools");
  const tb = table(root, "minmax(0,2fr) minmax(0,2fr) 1fr 30px", ["NAME", "JOBS", "STATUS", ""]);
  search(tools, "Search staff", v => filterRows(tb, v));
  let snap;
  try { snap = await getDocs(query(collection(db, "users"), where("role", "==", "staff"))); } catch (e) {
    add(tb, "div", "Could not load: " + e.message, "ea-empty"); return;
  }
  if (snap.empty) { add(tb, "div", "No office staff yet. Press “New staff”.", "ea-empty"); return; }
  snap.forEach(d => {
    const u = d.data();
    const jobs = (u.permissions || []).map(k => (STAFF_JOBS.find(j => j[0] === k) || [k, k])[1]).join(", ") || "None";
    const r = row(tb, [
      { main: true, text: u.name || "Staff", small: u.email || "" },
      { label: "JOBS", text: jobs },
      { label: "", node: pill(u.status === "active" ? "Active" : "Blocked", u.status === "active" ? "ok" : "warn") }
    ], [u.name, u.email, jobs].join(" "));
    const ch = add(r.more, "div", null, "pp-checks");
    STAFF_JOBS.forEach(([k, t, sub]) => {
      const l = add(ch, "label", null, "pp-check");
      const c = add(l, "input"); c.type = "checkbox"; c.value = k; c.checked = (u.permissions || []).includes(k);
      const tx = add(l, "span"); add(tx, "b", t); add(tx, "small", sub);
    });
    const m = add(r.more, "p", "", "pp-msg");
    const save = btn(r.more, { label: "Save jobs", iconName: "check", primary: true });
    save.addEventListener("click", async () => {
      const perms = [...ch.querySelectorAll("input:checked")].map(x => x.value);
      try {
        await updateDoc(doc(db, "users", d.id), { permissions: perms });
        logActivity("account", "Office staff jobs of " + (u.name || "") + ": " + (perms.join(", ") || "none"), { collection: "users", docId: d.id });
        m.style.color = "#17724B"; m.textContent = "Saved.";
      } catch (e) { m.style.color = "#C8102E"; m.textContent = "Not saved: " + e.message; }
    });
    const block = btn(r.more, { label: u.status === "active" ? "Block" : "Unblock", iconName: u.status === "active" ? "stop" : "check" });
    block.style.marginLeft = "8px";
    block.addEventListener("click", async () => {
      const next = u.status === "active" ? "blocked" : "active";
      try {
        await updateDoc(doc(db, "users", d.id), { status: next, statusChangedAt: serverTimestamp() });
        logActivity("account", (next === "active" ? "Unblocked" : "Blocked") + " office staff " + (u.name || ""), { collection: "users", docId: d.id });
        openStaff();
      } catch (e) { m.style.color = "#C8102E"; m.textContent = "Not saved: " + e.message; }
    });
  });
}

// =====================================
// OFFICE STAFF: their home + Students page
// =====================================
function staffHome() {
  const dash = $("staffDashboard");
  if (!dash || !me || me.role !== "staff") return;
  style();
  if (dash.dataset.drawn === JSON.stringify(me.permissions || [])) return;
  dash.dataset.drawn = JSON.stringify(me.permissions || []);
  dash.innerHTML = "";
  const hero = add(dash, "div", null, "st-hero");
  add(hero, "small", "OFFICE");
  add(hero, "h2", "Hello, " + String(me.name || "").split(" ")[0]);
  add(hero, "p", "Your jobs at English Achievers.");
  const tiles = add(dash, "div", null, "st-tiles");
  const list = [];
  if (staffCan("payments")) list.push(["adminPayments", "wallet", "Payments & Fees", "Fees, payments and receipts"]);
  if (staffCan("payments") && FEATURES.expenses) list.push(["staffExpenses", "receipt", "Expenses", "Add what the office spent"]);
  if (staffCan("students")) list.push(["staffStudents", "users", "Students", "Find, add and edit students"]);
  if (!list.length) add(dash, "p", "The Admin has not given you any job yet.");
  list.forEach(([page, ic, t, sub]) => {
    const b = add(tiles, "button", null, "st-tile");
    b.type = "button";
    b.dataset.page = page;
    const i = add(b, "i"); i.innerHTML = icon(ic, 22);
    const tx = add(b, "span"); add(tx, "b", t); add(tx, "small", sub);
  });
}

async function openStaffStudents() {
  style();
  showContent();
  const pc = $("pageContent");
  pc.innerHTML = "";
  const root = add(pc, "div", null, "ea-adm");
  const h = head(root, { eyebrow: "OFFICE", title: "Students", sub: "Find a student, add a new one or fix a name or phone.",
    actions: [{ id: "ppNew", label: "New student", iconName: "plus", primary: true }] });
  const formBox = add(root, "div");
  let form = null;
  h.ppNew.addEventListener("click", async () => {
    if (form) { form.remove(); form = null; return; }
    form = await newStudentForm(formBox, () => setTimeout(openStaffStudents, 1500));
  });
  const tools = add(root, "div", null, "ea-tools");
  const tb = table(root, "minmax(0,2fr) 1.4fr 1fr 1fr 30px", ["STUDENT", "BATCH", "PHONE", "STATUS", ""]);
  search(tools, "Search name, email or phone", v => filterRows(tb, v));
  let snap;
  try { snap = await getDocs(query(collection(db, "users"), where("role", "==", "student"))); } catch (e) {
    add(tb, "div", "Could not load: " + e.message, "ea-empty"); return;
  }
  const list = [];
  snap.forEach(d => list.push({ uid: d.id, ...d.data() }));
  list.sort((a, b) => (a.name || "").localeCompare(b.name || ""));
  if (!list.length) add(tb, "div", "No students yet.", "ea-empty");
  list.forEach(u => {
    const st = u.status === "active" ? ["Active", "ok"] : u.status === "pending" ? ["Waiting", "warn"] : [u.status || "—", "off"];
    const r = row(tb, [
      { main: true, text: u.name || "Student", small: u.email || "" },
      { label: "BATCH", text: u.batchName || "—" },
      { label: "PHONE", text: u.phone || "—" },
      { label: "", node: pill(st[0], st[1]) }
    ], [u.name, u.email, u.phone, u.batchName].join(" "));
    r.more.dataset.uid = u.uid;
    const e = add(r.more, "button", null, "pp-edit");
    e.type = "button";
    e.innerHTML = icon("pen", 16);
    add(e, "span", "Edit name & phone");
    e.addEventListener("click", () => editBox(r.more, u.uid));
  });
}

// Teacher with "Make tests": three buttons on the teacher home
function teacherTiles() {
  if (!me || me.role !== "teacher" || !Array.isArray(me.permissions) || !me.permissions.includes("tests")) return;
  const list = document.querySelector("#teacherDashboard .tools-list");
  if (!list || list.querySelector('[data-page="adminReading"]')) return;
  [["adminReading", "book", "Make Reading tests"], ["adminWriting", "pen", "Make Writing tests"], ["adminSpeaking", "mic", "Make Speaking tests"]]
    .forEach(([page, ic, text]) => {
      const b = document.createElement("button");
      b.className = "tool-item";
      b.type = "button";
      b.dataset.page = page;
      b.innerHTML = icon(ic, 20) + " ";
      add(b, "span", text);
      b.append(" ›");
      list.appendChild(b);
    });
}

// =====================================
// START
// =====================================
function adminTile() {
  const box = $("eaPeopleTiles");
  if (!box) return;
  const was = box.querySelector('[data-page="adminStaff"]');
  // keep "Office staff" as the last People tile (this file now loads in its
  // own time, so other tiles can arrive after it)
  if (was) { if (box.lastElementChild !== was) box.appendChild(was); return; }
  const b = document.createElement("button");
  b.className = "tool-item";
  b.type = "button";
  b.dataset.page = "adminStaff";
  add(b, "span", "Office staff");
  box.appendChild(b);
}

onAuthStateChanged(auth, async user => {
  me = null;
  if (!user) return;
  try {
    const snap = await getDoc(doc(db, "users", user.uid));
    const p = snap.exists() ? snap.data() : null;
    if (!p || p.status !== "active") return;
    me = { ...p, uid: user.uid };
    if (isAdmin()) adminTile();
    if (p.role === "staff") staffHome();
    teacherTiles();
  } catch (e) { console.error("People:", e); }
});

(function watch() {
  let busy = false;
  new MutationObserver(() => {
    if (!me || busy) return;
    busy = true;
    requestAnimationFrame(() => {
      busy = false;
      if (isAdmin()) { adminTile(); decorateAdminStudents(); decorateTeachers(); }
      if (me.role === "staff") staffHome();
      teacherTiles();
    });
  }).observe(document.body, { childList: true, subtree: true });
})();

window.addEventListener("click", event => {
  if (!me) return;
  const b = event.target.closest("[data-page]");
  if (!b) return;
  const page = b.dataset.page;
  if (page === "adminStaff" && isAdmin()) {
    event.preventDefault(); event.stopImmediatePropagation(); openStaff();
  } else if (page === "staffStudents" && staffCan("students")) {
    event.preventDefault(); event.stopImmediatePropagation(); openStaffStudents();
  } else if (me.role === "staff" && page === "dashboard") {
    event.preventDefault(); event.stopImmediatePropagation();
    const c = $("contentSection"); if (c) c.classList.add("hidden");
    const d = $("dashboardSection"); if (d) d.classList.remove("hidden");
  }
}, true);


// =====================================
// NEW OFFICE HOME (same layout as the Admin dashboard) – frame in ea-shell.js
// =====================================
(window.eaShellHomes = window.eaShellHomes || {}).staff = async ({ L, R }) => {
  const S = await import("./ea-shell.js");
  if (!me) return;
  const pay = staffCan("payments"), stu = staffCan("students");
  let o = null;
  if (pay) { try { o = await (await import("./ea-payments.js")).officeSummary(); } catch (e) { o = null; } }
  const P = await import("./ea-payments.js").catch(() => null);
  const money = n => P ? P.money(n) : "৳" + Math.round(n || 0);

  S.banner(L, me.name, o ? [
    { value: money(o.today), label: "Collected today", page: "adminPayments" },
    { value: money(o.month), label: "This month", page: "adminPayments" },
    { value: String(o.dueCount), label: "Fees due", warn: o.dueCount > 0, page: "adminPayments" },
    { value: String(o.students), label: "Active students", page: stu ? "staffStudents" : "adminPayments" }
  ] : [{ value: String((me.permissions || []).length), label: "Jobs given to you" }]);

  const wp = S.panel(L, "layers", "Office work");
  const list = [];
  if (pay) list.push({ icon: "wallet", title: "Payments & Fees", sub: "Take a payment, print a receipt", color: S.C.blue, page: "adminPayments" });
  if (pay && FEATURES.expenses) list.push({ icon: "receipt", title: "Expenses", sub: "Add what the office spent", color: S.C.red, page: "staffExpenses" });
  if (stu) list.push({ icon: "users", title: "Students", sub: "Find, add and edit students", color: S.C.green, page: "staffStudents" });
  if (list.length) S.tiles(wp, list); else S.add(wp, "p", "The Admin has not given you any job yet.", "hx-empty");

  if (o) {
    S.rows(S.panel(L, "clock", "Fees due", { all: "adminPayments" }), o.due.map(x => ({
      title: x.name + " · " + money(x.due), sub: (x.batch ? x.batch + " · " : "") + (x.date ? (x.over ? "overdue since " : "due ") + x.date : "no date"),
      color: x.over ? "#C8102E" : "#9A5B00", onClick: () => S.go("adminPayments")
    })), "Nobody owes a fee. 🎉");
  }

  const qa = [];
  if (pay) qa.push({ icon: "wallet", title: "Take payment", color: S.C.red, page: "adminPayments" });
  if (stu) qa.push({ icon: "plus", title: "Add student", color: S.C.green, page: "staffStudents" });
  if (pay) qa.push({ icon: "receipt", title: "Receipts", color: S.C.blue, page: "adminPayments" });
  if (qa.length) S.actions(S.panel(R, "sparkles", "Quick actions"), qa);
  if (o) {
    S.rows(S.panel(R, "clock", "Recent payments", { all: "adminPayments" }), o.recent.map(x => ({
      title: x.name + " · " + money(x.amount), sub: (x.method ? x.method + " · " : "") + (x.t ? new Date(x.t).toLocaleString("en-GB", { day: "numeric", month: "short", hour: "numeric", minute: "2-digit" }) : ""),
      color: "#17724B"
    })), "No payments yet.");
  }
  const notices = window.eaMyNotices ? window.eaMyNotices().slice(0, 3) : [];
  if (notices.length) S.rows(S.panel(R, "megaphone", "Notices"), notices.map(n => ({
    title: n.title || "Notice", sub: n.createdByName ? "From " + n.createdByName : "English Achievers", icon: "megaphone", tone: "red",
    onClick: () => window.eaOpenNotice && window.eaOpenNotice(n)
  })));
};
