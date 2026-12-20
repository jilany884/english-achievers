// =====================================================
// ENGLISH ACHIEVERS – PAYMENTS & FEES
// Admin (and Office staff with the Payments permission):
//   - set each student's course fee, discount and due date
//   - record a payment (cash, bKash, Nagad, Rocket, bank, card)
//   - print / save a money receipt
//   - see collected this month, total due, full history, CSV
// Student: "My Payments" – fee, paid, due, history and receipts
// Data: studentFees/{studentUid}, payments/{autoId}
// Institute details on the receipt: appSettings/institute
// =====================================================

import {
  auth, db, doc, getDoc, setDoc, deleteDoc, getDocs, collection, query, where,
  serverTimestamp, onAuthStateChanged, logActivity
} from "./firebase.js";
import { icon } from "./theme.js";
import { head, stats, search, table, row, pill, filterRows, btn } from "./ea-admin-ui.js";
import { emptyCard } from "./ea-premium.js";

const $ = id => document.getElementById(id);
let me = null;            // { uid, role, ... }

const METHODS = ["Cash", "bKash", "Nagad", "Rocket", "Bank transfer", "Card"];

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
export function money(n) {
  const v = Math.round(Number(n) || 0);
  return "৳" + v.toLocaleString("en-IN");
}
function day(t) {
  if (!t) return "—";
  return new Date(t).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" });
}
function isoDay(t) {
  const d = t ? new Date(t) : new Date();
  return d.getFullYear() + "-" + String(d.getMonth() + 1).padStart(2, "0") + "-" + String(d.getDate()).padStart(2, "0");
}
function clean(s, max) { return String(s || "").replace(/[<>]/g, "").trim().slice(0, max || 200); }
function showContent() {
  ["authSection", "pendingSection", "restrictedSection", "dashboardSection"].forEach(id => {
    const el = $(id);
    if (el) el.classList.add("hidden");
  });
  const c = $("contentSection");
  if (c) c.classList.remove("hidden");
  window.scrollTo(0, 0);
}
function canManage() {
  if (!me) return false;
  if (me.role === "admin") return true;
  return me.role === "staff" && Array.isArray(me.permissions) && me.permissions.includes("payments");
}
// paid on → milliseconds (the date typed by the admin, else the time saved)
function paidAt(p) {
  if (p.paidOn) { const t = new Date(p.paidOn + "T12:00:00").getTime(); if (!isNaN(t)) return t; }
  return ms(p.createdAt);
}

// ---------- style
function style() {
  if ($("payCss")) return;
  const s = document.createElement("style");
  s.id = "payCss";
  s.textContent = `
  .pay{color:#141C5E}
  .pay *{box-sizing:border-box}
  .pay-tabs{display:flex;gap:6px;margin:0 0 14px;overflow-x:auto}
  .pay-tabs button{flex:none;border:1px solid #DDE1F2;background:#fff;border-radius:999px;padding:9px 16px;font:600 13.5px inherit;color:#141C5E;cursor:pointer}
  .pay-tabs button.on{background:#141C5E;border-color:#141C5E;color:#fff}
  .pay-form{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:10px;margin:10px 0 4px}
  .pay-form label{display:block;font-size:12px;font-weight:700;color:#5A6482;margin:0 0 5px}
  .pay-form input,.pay-form select{width:100%;height:44px;padding:0 12px;border:1px solid #D9DEEE;border-radius:12px;background:#fff;font-size:15px;margin:0;color:#141C5E}
  .pay-form .full{grid-column:1/-1}
  @media(min-width:760px){.pay-form{grid-template-columns:repeat(4,minmax(0,1fr))}}
  .pay-msg{font-size:13px;margin:8px 0 0;min-height:18px}
  .pay-hist{margin:8px 0 0}
  .pay-h{display:flex;align-items:center;gap:10px;padding:10px 0;border-top:1px solid #EEF0F8}
  .pay-h:first-child{border-top:0}
  .pay-h b{font-size:15px}
  .pay-h small{display:block;font-size:12px;color:#5A6482}
  .pay-h .sp{flex:1;min-width:0}
  .pay-sum{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:10px;margin:0 0 14px}
  @media(min-width:760px){.pay-sum{grid-template-columns:repeat(4,minmax(0,1fr))}}
  .pay-sum div{background:#fff;border:1px solid #E3E6F3;border-radius:16px;padding:14px}
  .pay-sum small{display:block;font-size:12px;color:#5A6482;font-weight:700;letter-spacing:.3px}
  .pay-sum b{display:block;font-size:22px;margin-top:4px;color:#141C5E}
  .pay-sum .due b{color:#C8102E}
  .pay-sum .ok b{color:#17724B}
  .pay-bar{height:10px;border-radius:6px;background:#EEF0F8;overflow:hidden;margin:4px 0 14px}
  .pay-bar i{display:block;height:100%;background:linear-gradient(90deg,#17724B,#2FA36B);border-radius:6px}
  .pay-note{font-size:13px;color:#5A6482;margin:0 0 14px}
  .pay-mini{display:inline-flex;align-items:center;gap:6px;height:34px;padding:0 12px;border-radius:10px;border:1px solid #C9CEF0;background:#fff;color:#283593;font:700 13px inherit;cursor:pointer}
  .pay-mini.del{color:#C8102E;border-color:#F3C3CB}
  /* receipt */
  #payReceipt{position:fixed;inset:0;z-index:100000;background:rgba(16,23,58,.55);display:flex;align-items:flex-start;justify-content:center;overflow:auto;padding:20px 12px}
  #payReceipt .rc{background:#fff;color:#141C5E;width:100%;max-width:480px;border-radius:18px;padding:26px 24px;font-family:inherit}
  #payReceipt .rc-top{display:flex;align-items:center;gap:14px;border-bottom:2px solid #141C5E;padding-bottom:14px}
  #payReceipt .rc-top img{width:56px;height:56px;object-fit:contain}
  #payReceipt .rc-top b{display:block;font-size:18px}
  #payReceipt .rc-top small{display:block;font-size:12px;color:#5A6482}
  #payReceipt h3{margin:16px 0 4px;font-size:15px;letter-spacing:2px;text-align:center}
  #payReceipt .rc-no{text-align:center;font-size:12.5px;color:#5A6482;margin:0 0 14px}
  #payReceipt table{width:100%;border-collapse:collapse;font-size:14px}
  #payReceipt td{padding:8px 0;border-bottom:1px solid #EEF0F8;vertical-align:top}
  #payReceipt td:first-child{color:#5A6482;width:42%}
  #payReceipt .rc-amt{margin:16px 0;padding:14px;border-radius:12px;background:#F5F6FB;display:flex;justify-content:space-between;align-items:center;font-size:15px}
  #payReceipt .rc-amt b{font-size:24px}
  #payReceipt .rc-sign{display:flex;justify-content:space-between;margin-top:36px;font-size:12px;color:#5A6482}
  #payReceipt .rc-sign span{border-top:1px solid #8A93AE;padding-top:6px;min-width:150px;text-align:center}
  #payReceipt .rc-act{display:flex;gap:10px;justify-content:flex-end;margin-top:18px}
  #payReceipt .rc-act button{height:42px;padding:0 18px;border-radius:12px;border:1px solid #C9CEF0;background:#fff;color:#283593;font:700 14px inherit;cursor:pointer}
  #payReceipt .rc-act button.pri{background:#141C5E;border-color:#141C5E;color:#fff}
  #payReceipt .rc-amt{-webkit-print-color-adjust:exact;print-color-adjust:exact}
  #payReceipt tr.rc-due td{font-weight:700;color:#C8102E}
  #payReceipt tr.rc-clear td{font-weight:700;color:#17724B}
  #payReceipt .rc-seal{display:flex;justify-content:center;margin:22px 0 6px}
  #payReceipt .rc-seal div{transform:rotate(-10deg);border:4px double currentColor;border-radius:12px;padding:6px 22px 7px;text-align:center;
    line-height:1;opacity:.88;-webkit-print-color-adjust:exact;print-color-adjust:exact}
  #payReceipt .rc-seal b{display:block;font-size:38px;font-weight:900;letter-spacing:6px}
  #payReceipt .rc-seal small{display:block;font-size:11px;font-weight:700;letter-spacing:1.5px;margin-top:5px}
  #payReceipt .rc-seal.due{color:#C8102E}
  #payReceipt .rc-seal.paid{color:#17724B}
  @media print{
    html,body.pay-printing{height:auto!important;min-height:0!important;background:#fff!important;padding:0!important;margin:0!important;overflow:visible!important}
    body.pay-printing > *:not(#payReceipt){display:none!important}
    body.pay-printing #payReceipt{position:static;background:none;padding:0;overflow:visible;display:block}
    body.pay-printing #payReceipt .rc{max-width:none;width:auto;border-radius:0;padding:0;font-size:12px}
    body.pay-printing #payReceipt .rc-top{gap:10px;padding-bottom:10px}
    body.pay-printing #payReceipt .rc-top img{width:44px;height:44px}
    body.pay-printing #payReceipt .rc-top b{font-size:16px}
    body.pay-printing #payReceipt .rc-top small{font-size:10.5px}
    body.pay-printing #payReceipt h3{margin:12px 0 2px;font-size:13px}
    body.pay-printing #payReceipt .rc-no{font-size:10.5px;margin-bottom:10px}
    body.pay-printing #payReceipt table{font-size:12px}
    body.pay-printing #payReceipt td{padding:6px 0}
    body.pay-printing #payReceipt .rc-amt{margin:12px 0;padding:10px 12px;font-size:13px}
    body.pay-printing #payReceipt .rc-amt b{font-size:20px}
    body.pay-printing #payReceipt .rc-sign{margin-top:28px;font-size:10.5px}
    body.pay-printing #payReceipt .rc-seal{margin:16px 0 4px}
    body.pay-printing #payReceipt .rc-seal b{font-size:32px}
    body.pay-printing #payReceipt .rc-sign span{min-width:130px}
    body.pay-printing #payReceipt .rc-act{display:none}
  }
  html.ea-dark .pay-sum div,html.ea-dark .pay-tabs button:not(.on),html.ea-dark .pay-form input,html.ea-dark .pay-form select,html.ea-dark .pay-mini{background:#1B2150;border-color:#2E3670;color:#E4E7FF}
  html.ea-dark .pay,html.ea-dark .pay-sum b{color:#EEF0FF}
  `;
  document.head.appendChild(s);
}

// ---------- data
async function institute() {
  try {
    const s = await getDoc(doc(db, "appSettings", "institute"));
    if (s.exists()) return s.data();
  } catch (e) { /* ignore */ }
  return {};
}
async function loadAll() {
  const [users, fees, pays, batches] = await Promise.all([
    getDocs(query(collection(db, "users"), where("role", "==", "student"))),
    getDocs(collection(db, "studentFees")),
    getDocs(collection(db, "payments")),
    getDocs(collection(db, "batches")).catch(() => null)
  ]);
  const batchName = {}, batchCourse = {};
  if (batches) batches.forEach(d => { batchName[d.id] = d.data().name || d.data().batchName || ""; batchCourse[d.id] = d.data().ieltsModule || ""; });
  const fee = {};
  fees.forEach(d => { fee[d.id] = d.data(); });
  const payments = [];
  pays.forEach(d => payments.push({ id: d.id, ...d.data() }));
  payments.sort((a, b) => paidAt(b) - paidAt(a));
  const paidBy = {};
  payments.forEach(p => { paidBy[p.studentId] = (paidBy[p.studentId] || 0) + (Number(p.amount) || 0); });
  const students = [];
  users.forEach(d => {
    const u = d.data();
    if (u.status === "rejected") return;
    const f = fee[d.id] || null;
    const total = f ? Math.max(0, (Number(f.courseFee) || 0) - (Number(f.discount) || 0)) : 0;
    const paid = paidBy[d.id] || 0;
    students.push({
      uid: d.id, name: u.name || u.email || "Student", email: u.email || "", phone: u.phone || "",
      batch: u.batchName || batchName[u.batchId] || "", course: u.ieltsModule || batchCourse[u.batchId] || "", status: u.status,
      fee: f, total, paid, due: f ? Math.max(0, total - paid) : 0
    });
  });
  students.sort((a, b) => (b.due - a.due) || a.name.localeCompare(b.name));
  return { students, payments };
}
export async function feeTotals() {
  // used by the Admin dashboard
  const { students, payments } = await loadAll();
  const now = new Date();
  const start = new Date(now.getFullYear(), now.getMonth(), 1).getTime();
  const month = payments.filter(p => paidAt(p) >= start);
  return {
    collectedMonth: month.reduce((s, p) => s + (Number(p.amount) || 0), 0),
    paymentsMonth: month.length,
    due: students.reduce((s, x) => s + x.due, 0),
    dueStudents: students.filter(x => x.due > 0).length
  };
}

// For the office staff home (ea-shell.js layout)
export async function officeSummary() {
  const { students, payments } = await loadAll();
  const now = new Date();
  const dayStart = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
  const monthStart = new Date(now.getFullYear(), now.getMonth(), 1).getTime();
  const sum = list => list.reduce((s, p) => s + (Number(p.amount) || 0), 0);
  const byId = {};
  students.forEach(x => { byId[x.uid] = x; });
  const over = x => x.fee && x.fee.dueDate && new Date(x.fee.dueDate + "T23:59:59").getTime() < Date.now();
  const due = students.filter(x => x.due > 0).sort((a, b) => Number(over(b)) - Number(over(a)) || b.due - a.due);
  return {
    today: sum(payments.filter(p => paidAt(p) >= dayStart)),
    month: sum(payments.filter(p => paidAt(p) >= monthStart)),
    dueCount: due.length,
    students: students.filter(x => x.status === "active").length,
    due: due.slice(0, 5).map(x => ({ name: x.name, batch: x.batch, due: x.due, date: x.fee && x.fee.dueDate || "", over: !!over(x) })),
    recent: payments.slice(0, 5).map(p => ({ name: (byId[p.studentId] || {}).name || p.studentName || "Student", amount: Number(p.amount) || 0,
      method: p.method || "", t: paidAt(p) }))
  };
}

// course id (academic / general / spoken / custom) -> course name
const COURSE_NAMES = { academic: "IELTS Academic", general: "IELTS General Training", spoken: "Spoken English", mixed: "IELTS (AC + GT)" };
let courseList = null;
async function courseName(id) {
  if (!id) return "";
  if (!courseList) {
    courseList = [];
    try {
      const s = await getDoc(doc(db, "appSettings", "courses"));
      if (s.exists() && Array.isArray(s.data().list)) courseList = s.data().list;
    } catch (e) { /* ignore */ }
  }
  const c = courseList.find(x => x && x.id === id);
  return (c && c.name) || COURSE_NAMES[id] || id;
}

// Receipt prints on half A4 (A5, 148 x 210 mm) portrait. The page size is
// added only while a receipt is open, so other prints keep their own size.
function a5Page(on) {
  const old = $("payReceiptPage");
  if (old) old.remove();
  if (!on) return;
  const st = document.createElement("style");
  st.id = "payReceiptPage";
  st.textContent = "@media print{@page{size:A5 portrait;margin:10mm}}";
  document.head.appendChild(st);
}

function receiptNo() {
  const d = new Date();
  return "EA-" + String(d.getFullYear()).slice(2) + String(d.getMonth() + 1).padStart(2, "0") + String(d.getDate()).padStart(2, "0") +
    "-" + String(Math.floor(1000 + Math.random() * 9000));
}

// =====================================
// RECEIPT (print or save as PDF)
// =====================================
// Fee, paid and due as of this receipt: every payment of the student up to
// and including this one. Falls back to what the caller passed.
async function feeStatus(p, after) {
  if (!p || !p.studentId) return after || null;
  try {
    const [f, ps] = await Promise.all([
      getDoc(doc(db, "studentFees", p.studentId)),
      getDocs(query(collection(db, "payments"), where("studentId", "==", p.studentId)))
    ]);
    if (!f.exists()) return null;
    const fee = f.data();
    const total = Math.max(0, (Number(fee.courseFee) || 0) - (Number(fee.discount) || 0));
    const list = [];
    ps.forEach(d => list.push({ id: d.id, ...d.data() }));
    if (!list.some(x => x.id === p.id)) list.push(p);
    list.sort((a, b) => (paidAt(a) - paidAt(b)) || (ms(a.createdAt) - ms(b.createdAt)) || String(a.id).localeCompare(String(b.id)));
    let paid = 0;
    for (const x of list) { paid += Number(x.amount) || 0; if (x.id === p.id) break; }
    return { total, paid, due: Math.max(0, total - paid) };
  } catch (e) { return after || null; }
}

export async function showReceipt(p, student, after) {
  style();
  const inst = await institute();
  const fs = await feeStatus(p, after);
  const cName = p.course || (student ? await courseName(student.course) : "");
  const old = $("payReceipt");
  if (old) old.remove();
  const wrap = add(document.body, "div");
  wrap.id = "payReceipt";
  const rc = add(wrap, "div", null, "rc");
  const top = add(rc, "div", null, "rc-top");
  const img = add(top, "img");
  img.src = "icons/icon-192.png";
  img.alt = "";
  const tt = add(top, "div");
  add(tt, "b", inst.name || "English Achievers");
  add(tt, "small", inst.tagline || "An IELTS Coaching Centre");
  const contact = [inst.address, inst.phone, inst.email].filter(Boolean).join(" · ");
  if (contact) add(tt, "small", contact);
  add(rc, "h3", "MONEY RECEIPT");
  add(rc, "p", "Receipt no. " + (p.receiptNo || p.id) + "  ·  " + day(paidAt(p)), "rc-no");
  const tb = add(rc, "table");
  const line = (k, v) => { const tr = add(tb, "tr"); add(tr, "td", k); add(tr, "td", v || "—"); };
  line("Student", student ? student.name : p.studentName);
  line("Email", student ? student.email : p.studentEmail);
  if (student && student.phone) line("Phone", student.phone);
  line("Course", cName);
  line("Batch", student ? student.batch : p.batchName);
  line("Paid by", p.method);
  if (p.note) line("For", p.note);
  if (fs) {
    line("Course fee", money(fs.total));
    line("Total paid", money(fs.paid));
    line("Due", money(fs.due));
    tb.lastChild.className = fs.due > 0 ? "rc-due" : "rc-clear";
  }
  const amt = add(rc, "div", null, "rc-amt");
  add(amt, "span", "Amount received");
  add(amt, "b", money(p.amount));
  if (fs) {
    const seal = add(add(rc, "div", null, "rc-seal " + (fs.due > 0 ? "due" : "paid")), "div");
    add(seal, "b", fs.due > 0 ? "DUE" : "PAID");
    add(seal, "small", fs.due > 0 ? money(fs.due) + " DUE" : "IN FULL");
  }
  const sign = add(rc, "div", null, "rc-sign");
  add(sign, "span", "Received by: " + (p.byName || "Office"));
  add(sign, "span", "Student signature");
  if (inst.receiptNote) add(rc, "p", inst.receiptNote, "rc-no").style.marginTop = "14px";
  const act = add(rc, "div", null, "rc-act");
  const close = add(act, "button", "Close");
  close.type = "button";
  const shut = () => { wrap.remove(); a5Page(false); };
  close.addEventListener("click", shut);
  const pr = add(act, "button", "Print / Save PDF", "pri");
  pr.type = "button";
  pr.addEventListener("click", () => {
    document.body.classList.add("pay-printing");
    const done = () => { document.body.classList.remove("pay-printing"); window.removeEventListener("afterprint", done); };
    window.addEventListener("afterprint", done);
    window.print();
    setTimeout(done, 1500);
  });
  wrap.addEventListener("click", e => { if (e.target === wrap) shut(); });
  a5Page(true);
}

// =====================================
// ADMIN PAGE
// =====================================
let tab = "students";

async function openAdmin() {
  style();
  showContent();
  const pc = $("pageContent");
  pc.innerHTML = "";
  const root = add(pc, "div", null, "ea-adm pay");
  const h = head(root, {
    eyebrow: "MANAGEMENT", title: "Payments & Fees",
    sub: "Course fees, payments and money receipts.",
    actions: [{ id: "payCsv", label: "CSV", iconName: "download" }, { id: "payReload", iconName: "refresh", title: "Refresh" }]
  });
  const statBox = add(root, "div");
  const tabs = add(root, "div", null, "pay-tabs");
  const body = add(root, "div");
  add(body, "p", "Loading…", "ea-count");

  let D;
  try { D = await loadAll(); } catch (e) {
    body.innerHTML = "";
    emptyCard(body, { icon: "lock", title: "Payments could not load",
      text: "The new Firestore rules for payments may not be published yet. (" + e.message + ")" });
    return;
  }
  const now = new Date();
  const start = new Date(now.getFullYear(), now.getMonth(), 1).getTime();
  const month = D.payments.filter(p => paidAt(p) >= start);
  stats(statBox, [
    ["wallet", "Collected this month", money(month.reduce((s, p) => s + (Number(p.amount) || 0), 0)), "green"],
    ["receipt", "Payments this month", month.length],
    ["clock", "Total due", money(D.students.reduce((s, x) => s + x.due, 0)), "red"],
    ["users", "Students with due", D.students.filter(x => x.due > 0).length]
  ]);
  h.payReload.addEventListener("click", openAdmin);
  h.payCsv.addEventListener("click", () => csv(D));

  [["students", "Students"], ["history", "Payment history"]].forEach(([k, t]) => {
    const b = add(tabs, "button", t, tab === k ? "on" : "");
    b.type = "button";
    b.addEventListener("click", () => {
      tab = k;
      tabs.querySelectorAll("button").forEach(x => x.classList.toggle("on", x === b));
      draw();
    });
  });
  function draw() {
    body.innerHTML = "";
    if (tab === "students") drawStudents(body, D); else drawHistory(body, D);
  }
  draw();
}

function statusPill(s) {
  if (!s.fee) return pill("No fee set", "off");
  if (s.due <= 0) return pill("Paid", "ok");
  if (s.fee.dueDate && new Date(s.fee.dueDate + "T23:59:59").getTime() < Date.now()) return pill("Overdue", "warn");
  return pill("Due " + money(s.due), "warn");
}

function drawStudents(body, D) {
  const tools = add(body, "div", null, "ea-tools");
  let text = "", show = "all";
  const tb = table(body, "minmax(0,2.2fr) 1fr 1fr 1fr 1.1fr 30px", ["STUDENT", "FEE", "PAID", "DUE", "STATUS", ""]);
  search(tools, "Search name, email or batch", v => { text = v; apply(); });
  const sel = add(tools, "select");
  [["all", "All students"], ["due", "With due"], ["overdue", "Overdue"], ["paid", "Fully paid"], ["nofee", "No fee set"]].forEach(([v, t]) => {
    const o = add(sel, "option", t); o.value = v;
  });
  sel.addEventListener("change", () => { show = sel.value; apply(); });
  const count = add(body, "p", "", "ea-count");
  tb.before(count);

  if (!D.students.length) { add(tb, "div", "No students yet.", "ea-empty"); return; }
  D.students.forEach(s => {
    const r = row(tb, [
      { main: true, text: s.name, small: [s.batch, s.email].filter(Boolean).join(" · ") },
      { label: "FEE", text: s.fee ? money(s.total) : "—" },
      { label: "PAID", text: money(s.paid) },
      { label: "DUE", text: s.fee ? money(s.due) : "—" },
      { label: "", node: statusPill(s) }
    ], [s.name, s.email, s.batch, s.phone].join(" "));
    r.row.dataset.kind = !s.fee ? "nofee" : s.due <= 0 ? "paid" : "due";
    if (s.fee && s.due > 0 && s.fee.dueDate && new Date(s.fee.dueDate + "T23:59:59").getTime() < Date.now()) r.row.dataset.over = "1";
    let built = false;
    r.row.querySelector(".ea-rmain").addEventListener("click", () => {
      if (built) return;
      built = true;
      studentDetail(r.more, s, D);
    });
  });
  function apply() {
    let n = 0;
    tb.querySelectorAll(".ea-row").forEach(rw => {
      const k = rw.dataset.kind;
      const okShow = show === "all" || (show === "due" && k === "due") || (show === "paid" && k === "paid") ||
        (show === "nofee" && k === "nofee") || (show === "overdue" && rw.dataset.over === "1");
      const ok = okShow && (!text || rw.dataset.find.includes(text));
      rw.hidden = !ok;
      if (ok) n++;
    });
    count.textContent = n + (n === 1 ? " student" : " students");
  }
  apply();
}

function field(form, label, type, value, cls) {
  const w = add(form, "div", null, cls || "");
  const l = add(w, "label", label);
  const inp = add(w, type === "select" ? "select" : "input");
  if (type !== "select") inp.type = type;
  if (value != null && type !== "select") inp.value = value;
  const id = "pf" + Math.random().toString(36).slice(2, 8);
  inp.id = id;
  l.htmlFor = id;
  return inp;
}

function studentDetail(box, s, D) {
  box.innerHTML = "";
  // ---- fee
  add(box, "h4", "Course fee");
  const f1 = add(box, "div", null, "pay-form");
  const feeIn = field(f1, "Course fee (৳)", "number", s.fee ? s.fee.courseFee : "");
  const disIn = field(f1, "Discount (৳)", "number", s.fee ? (s.fee.discount || 0) : 0);
  const dueIn = field(f1, "Pay by (date)", "date", s.fee ? (s.fee.dueDate || "") : "");
  const noteIn = field(f1, "Note", "text", s.fee ? (s.fee.note || "") : "");
  noteIn.placeholder = "e.g. 2 instalments";
  const saveFee = btn(box, { label: "Save fee", iconName: "check", primary: true });
  const m1 = add(box, "p", "", "pay-msg");
  saveFee.addEventListener("click", async () => {
    const courseFee = Math.round(Number(feeIn.value));
    const discount = Math.round(Number(disIn.value) || 0);
    if (!(courseFee > 0) || courseFee > 10000000) { m1.style.color = "#C8102E"; m1.textContent = "Type the course fee."; return; }
    if (discount < 0 || discount > courseFee) { m1.style.color = "#C8102E"; m1.textContent = "The discount must be between 0 and the fee."; return; }
    saveFee.disabled = true;
    try {
      await setDoc(doc(db, "studentFees", s.uid), {
        studentId: s.uid, studentName: clean(s.name, 80), courseFee, discount,
        dueDate: dueIn.value || "", note: clean(noteIn.value, 120),
        updatedAt: serverTimestamp(), updatedBy: auth.currentUser.uid
      });
      logActivity("payments", "Set course fee " + money(courseFee - discount) + " for " + s.name, { collection: "studentFees", docId: s.uid });
      m1.style.color = "#17724B"; m1.textContent = "Saved.";
      setTimeout(openAdmin, 600);
    } catch (e) { m1.style.color = "#C8102E"; m1.textContent = "Not saved: " + e.message; saveFee.disabled = false; }
  });

  // ---- new payment
  add(box, "h4", "Add a payment");
  const f2 = add(box, "div", null, "pay-form");
  const amtIn = field(f2, "Amount (৳)", "number", s.due > 0 ? s.due : "");
  const mIn = field(f2, "Paid by", "select");
  METHODS.forEach(m => { const o = add(mIn, "option", m); o.value = m; });
  const dIn = field(f2, "Date", "date", isoDay());
  const forIn = field(f2, "For", "text", "");
  forIn.placeholder = "e.g. 1st instalment";
  const savePay = btn(box, { label: "Save payment and make receipt", iconName: "receipt", primary: true });
  const m2 = add(box, "p", "", "pay-msg");
  savePay.addEventListener("click", async () => {
    const amount = Math.round(Number(amtIn.value));
    if (!(amount > 0) || amount > 10000000) { m2.style.color = "#C8102E"; m2.textContent = "Type the amount."; return; }
    if (!dIn.value) { m2.style.color = "#C8102E"; m2.textContent = "Pick the date."; return; }
    savePay.disabled = true;
    const ref = doc(collection(db, "payments"));
    const cName = await courseName(s.course);
    const p = {
      studentId: s.uid, studentName: clean(s.name, 80), studentEmail: clean(s.email, 120), batchName: clean(s.batch, 80), course: clean(cName, 80),
      amount, method: mIn.value, paidOn: dIn.value, note: clean(forIn.value, 120), receiptNo: receiptNo(),
      by: auth.currentUser.uid, byName: clean(me.name || "Office", 60), createdAt: serverTimestamp()
    };
    try {
      await setDoc(ref, p);
      logActivity("payments", "Payment " + money(amount) + " (" + p.method + ") from " + s.name, { collection: "payments", docId: ref.id });
      const paid = s.paid + amount;
      showReceipt({ ...p, id: ref.id }, s, s.fee ? { total: s.total, paid, due: Math.max(0, s.total - paid) } : null);
      openAdmin();
    } catch (e) { m2.style.color = "#C8102E"; m2.textContent = "Not saved: " + e.message; savePay.disabled = false; }
  });

  // ---- history
  const mine = D.payments.filter(p => p.studentId === s.uid);
  add(box, "h4", "Payments (" + mine.length + ")");
  const hist = add(box, "div", null, "pay-hist");
  if (!mine.length) add(hist, "p", "No payments yet.", "pay-note");
  let running = 0;
  const totals = {};
  mine.slice().reverse().forEach(p => { running += Number(p.amount) || 0; totals[p.id] = running; });
  mine.forEach(p => {
    const r = add(hist, "div", null, "pay-h");
    const sp = add(r, "div", null, "sp");
    add(sp, "b", money(p.amount));
    add(sp, "small", day(paidAt(p)) + " · " + (p.method || "") + (p.note ? " · " + p.note : "") + " · " + (p.receiptNo || ""));
    const rb = add(r, "button", null, "pay-mini");
    rb.type = "button";
    rb.innerHTML = icon("receipt", 16);
    add(rb, "span", "Receipt");
    rb.addEventListener("click", () => {
      const paid = totals[p.id];
      showReceipt(p, s, s.fee ? { total: s.total, paid, due: Math.max(0, s.total - paid) } : null);
    });
    if (me.role === "admin") {
      const db2 = add(r, "button", null, "pay-mini del");
      db2.type = "button";
      db2.innerHTML = icon("stop", 16);
      db2.setAttribute("aria-label", "Delete payment");
      db2.title = "Delete payment";
      db2.addEventListener("click", async () => {
        const ok = window.eaConfirm
          ? await window.eaConfirm("Delete this payment of " + money(p.amount) + "? Its receipt will no longer be valid.", { ok: "Delete", danger: true, typeWord: "DELETE" })
          : confirm("Delete this payment?");
        if (!ok) return;
        try {
          await deleteDoc(doc(db, "payments", p.id));
          logActivity("payments", "Deleted payment " + money(p.amount) + " of " + s.name + " (" + (p.receiptNo || p.id) + ")", { collection: "payments", docId: p.id });
          openAdmin();
        } catch (e) { alert("Not deleted: " + e.message); }
      });
    }
  });
}

function drawHistory(body, D) {
  const tools = add(body, "div", null, "ea-tools");
  const tb = table(body, "1.1fr minmax(0,2fr) 1fr 1fr 1fr 30px", ["DATE", "STUDENT", "AMOUNT", "PAID BY", "RECEIPT", ""]);
  search(tools, "Search name or receipt no.", v => filterRows(tb, v));
  if (!D.payments.length) { add(tb, "div", "No payments yet. Open a student in the Students tab to add one.", "ea-empty"); return; }
  const byId = {};
  D.students.forEach(s => { byId[s.uid] = s; });
  D.payments.forEach(p => {
    const s = byId[p.studentId];
    const r = row(tb, [
      { label: "DATE", text: day(paidAt(p)) },
      { main: true, text: p.studentName || (s && s.name) || "Student", small: p.batchName || (s && s.batch) || "" },
      { label: "AMOUNT", text: money(p.amount) },
      { label: "PAID BY", text: p.method || "" },
      { label: "RECEIPT", text: p.receiptNo || "" }
    ], [p.studentName, p.receiptNo, p.method, p.batchName].join(" "));
    const b = add(r.more, "button", null, "pay-mini");
    b.type = "button";
    b.style.marginTop = "10px";
    b.innerHTML = icon("receipt", 16);
    add(b, "span", "Show receipt");
    b.addEventListener("click", () => showReceipt(p, s || null, null));
    if (p.note) add(r.more, "p", "For: " + p.note, "pay-note").style.margin = "10px 0 0";
  });
}

function csv(D) {
  const rows = [["Date", "Receipt", "Student", "Email", "Batch", "Amount", "Paid by", "For", "Received by"]];
  D.payments.forEach(p => rows.push([isoDay(paidAt(p)), p.receiptNo || "", p.studentName || "", p.studentEmail || "", p.batchName || "",
    String(p.amount || 0), p.method || "", p.note || "", p.byName || ""]));
  rows.push([]);
  rows.push(["Student", "Email", "Batch", "Course fee", "Paid", "Due", "Pay by"]);
  D.students.forEach(s => rows.push([s.name, s.email, s.batch, s.fee ? String(s.total) : "", String(s.paid), s.fee ? String(s.due) : "",
    s.fee ? (s.fee.dueDate || "") : ""]));
  const text = rows.map(r => r.map(c => {
    let v = String(c == null ? "" : c);
    if (/^[=+\-@]/.test(v)) v = "'" + v;      // keep spreadsheet formulas out
    return '"' + v.replace(/"/g, '""') + '"';
  }).join(",")).join("\r\n");
  const blob = new Blob(["\ufeff" + text], { type: "text/csv;charset=utf-8" });
  const a = document.createElement("a");
  a.href = URL.createObjectURL(blob);
  a.download = "payments-" + isoDay() + ".csv";
  document.body.appendChild(a);
  a.click();
  setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 500);
}

// =====================================
// STUDENT PAGE – My Payments
// =====================================
async function openStudent() {
  style();
  showContent();
  const pc = $("pageContent");
  pc.innerHTML = "";
  const root = add(pc, "div", null, "ea-adm pay");
  head(root, { eyebrow: "MY ACCOUNT", title: "My Payments", sub: "Your course fee, payments and receipts." });
  const body = add(root, "div");
  add(body, "p", "Loading…", "ea-count");
  let fee = null;
  const pays = [];
  try {
    const [f, p] = await Promise.all([
      getDoc(doc(db, "studentFees", me.uid)),
      getDocs(query(collection(db, "payments"), where("studentId", "==", me.uid)))
    ]);
    fee = f.exists() ? f.data() : null;
    p.forEach(d => pays.push({ id: d.id, ...d.data() }));
  } catch (e) {
    body.innerHTML = "";
    emptyCard(body, { icon: "wallet", title: "Payments could not load", text: e.message });
    return;
  }
  body.innerHTML = "";
  pays.sort((a, b) => paidAt(b) - paidAt(a));
  const paid = pays.reduce((s, p) => s + (Number(p.amount) || 0), 0);
  const total = fee ? Math.max(0, (Number(fee.courseFee) || 0) - (Number(fee.discount) || 0)) : 0;
  const due = fee ? Math.max(0, total - paid) : 0;
  const me2 = { name: me.name || "", email: me.email || auth.currentUser.email || "", phone: me.phone || "", batch: me.batchName || "", course: me.ieltsModule || "" };

  if (!fee && !pays.length) {
    emptyCard(body, { icon: "wallet", title: "No fee added yet", text: "The office will add your course fee here. Ask at the office if you have paid already." });
    return;
  }
  const sum = add(body, "div", null, "pay-sum");
  const box = (label, val, cls) => { const d = add(sum, "div", null, cls || ""); add(d, "small", label); add(d, "b", val); };
  box("Course fee", fee ? money(total) : "—");
  box("Paid", money(paid), "ok");
  box("Due", fee ? money(due) : "—", due > 0 ? "due" : "ok");
  box("Pay by", fee && fee.dueDate ? day(new Date(fee.dueDate + "T12:00:00").getTime()) : "—");
  if (fee && total > 0) {
    const bar = add(body, "div", null, "pay-bar");
    add(bar, "i").style.width = Math.min(100, Math.round(paid / total * 100)) + "%";
  }
  if (fee && fee.discount) add(body, "p", "Discount: " + money(fee.discount) + (fee.note ? " · " + fee.note : ""), "pay-note");
  if (due > 0) add(body, "p", "Please pay the due at the office or by the way the office tells you. Your receipt will show here.", "pay-note");

  const panel = add(body, "div", null, "ea-panel");
  add(panel, "h3", "Payment history");
  if (!pays.length) add(panel, "p", "No payments yet.");
  let running = 0;
  const totals = {};
  pays.slice().reverse().forEach(p => { running += Number(p.amount) || 0; totals[p.id] = running; });
  const hist = add(panel, "div", null, "pay-hist");
  pays.forEach(p => {
    const r = add(hist, "div", null, "pay-h");
    const sp = add(r, "div", null, "sp");
    add(sp, "b", money(p.amount));
    add(sp, "small", day(paidAt(p)) + " · " + (p.method || "") + (p.note ? " · " + p.note : ""));
    const rb = add(r, "button", null, "pay-mini");
    rb.type = "button";
    rb.innerHTML = icon("receipt", 16);
    add(rb, "span", "Receipt");
    rb.addEventListener("click", () => {
      const pd = totals[p.id];
      showReceipt(p, me2, fee ? { total, paid: pd, due: Math.max(0, total - pd) } : null);
    });
  });
}

// =====================================
// TILES + CLICKS
// =====================================
function adminTile() {
  const box = $("eaPeopleTiles");
  if (!box || box.querySelector('[data-page="adminPayments"]')) return;
  const b = document.createElement("button");
  b.className = "tool-item";
  b.type = "button";
  b.dataset.page = "adminPayments";
  add(b, "span", "Payments & Fees");
  box.appendChild(b);
}
function studentTile() {
  const list = document.querySelector("#studentDashboard .tools-list");
  if (!list || list.querySelector('[data-page="myPayments"]')) return;
  const b = document.createElement("button");
  b.className = "tool-item";
  b.type = "button";
  b.dataset.page = "myPayments";
  b.dataset.eaTile = "1";
  const ic = add(b, "b", null, "ea-ic");
  ic.dataset.eaIc = "myPayments";
  ic.innerHTML = icon("wallet", 24);
  add(b, "span", "Payments");
  list.appendChild(b);
}

onAuthStateChanged(auth, async user => {
  me = null;
  if (!user) return;
  try {
    const snap = await getDoc(doc(db, "users", user.uid));
    const p = snap.exists() ? snap.data() : null;
    if (!p || p.status !== "active") return;
    me = { ...p, uid: user.uid };
    if (canManage()) adminTile();
    if (p.role === "student") studentTile();
  } catch (e) { console.error("Payments:", e); }
});

(function watch() {
  const d = $("dashboardSection") || document.body;
  let busy = false;
  new MutationObserver(() => {
    if (!me || busy) return;
    busy = true;
    requestAnimationFrame(() => {
      busy = false;
      if (canManage()) adminTile();
      if (me.role === "student") studentTile();
    });
  }).observe(d, { childList: true, subtree: true });
})();

window.addEventListener("click", event => {
  if (!me) return;
  const b = event.target.closest("[data-page]");
  if (!b) return;
  const page = b.dataset.page;
  if (page === "adminPayments" && canManage()) {
    event.preventDefault();
    event.stopImmediatePropagation();
    tab = "students";
    openAdmin();
  } else if (page === "myPayments" && me.role === "student") {
    event.preventDefault();
    event.stopImmediatePropagation();
    openStudent();
  }
}, true);
