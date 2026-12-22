// =====================================================
// ENGLISH ACHIEVERS – PAYMENTS & FEES
// Admin (and Office staff with the Payments permission):
//   - set each student's course fee, discount and due date
//   - record a payment (cash, bKash, Nagad, Rocket, bank, card)
//   - print / save a money receipt
//   - see collected this month, total due, full history, CSV
// Student: "My Payments" – fee, paid, due, history and receipts
//   - Pay online: send money by bKash / Nagad / Rocket / mCash, then the TrxID;
//     Admin or Payments staff check and approve it (see ONLINE PAYMENT below)
// Data: studentFees/{studentUid}, payments/{autoId}
// Institute details on the receipt: appSettings/institute
// =====================================================

import {
  auth, db, doc, getDoc, setDoc, updateDoc, deleteDoc, getDocs, collection, query, where,
  serverTimestamp, writeBatch, onAuthStateChanged, logActivity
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
  .pay-tabs{display:flex;gap:6px;margin:0 0 14px;overflow-x:auto;scrollbar-width:none}
  .pay-tabs::-webkit-scrollbar{display:none}
  .pay-found{background:#fff;border:1px solid #E3E6F3;border-radius:16px;padding:4px 14px;margin:0 0 16px}
  .pay-found .pay-h small{overflow-wrap:anywhere}
  .pay-found .pay-mini{height:40px;flex:none}
  .pay-found .pay-more{display:block;width:100%;border:0;border-top:1px solid #EEF0F8;background:none;color:#283593;font:700 13.5px inherit;padding:12px 0;cursor:pointer}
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
  .pay-one > small,.pay-two small{display:block;font-size:14px;color:#56608A}
  .pay-one > b{display:block;font-size:38px;line-height:1.15;font-weight:700}
  .pay-one .due{color:#C41E30}.pay-one .ok{color:#17724B}
  .pay-one .pay-bar{height:12px;margin:12px 0 9px}
  .pay-two{display:flex;justify-content:space-between;gap:10px;flex-wrap:wrap;font-weight:700}
  .pay-line{order:3;flex-basis:100%}.pay-line .pay-bar{height:8px;margin:0 0 6px}.pay-line small{font-size:13px;color:#56608A}
  @media(max-width:899px){.pay-short .ea-rc[data-l=FEE],.pay-short .ea-rc[data-l=PAID],.pay-short .ea-rc[data-l=DUE]{display:none}}
  html.ea-dark .pay-one > small,html.ea-dark .pay-two small,html.ea-dark .pay-line small{color:#A8B1D8}
  html.ea-dark .pay-one .due{color:#FF8FA0}html.ea-dark .pay-one .ok{color:#6CD6A2}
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

// For the Student home (profile.js): what is left to pay, when the Pay by
// date is near or over. null = show nothing.
export async function myDue(uid) {
  const f = await getDoc(doc(db, "studentFees", uid));
  if (!f.exists() || !f.data().dueDate) return null;
  const d = f.data(), date = d.dueDate;
  const midnight = new Date(); midnight.setHours(0, 0, 0, 0);
  const days = Math.round((new Date(date + "T00:00") - midnight) / 864e5);
  if (days > 3) return null;
  let paid = 0;
  (await getDocs(query(collection(db, "payments"), where("studentId", "==", uid)))).forEach(p => { paid += Number(p.data().amount) || 0; });
  const due = (Number(d.courseFee) || 0) - (Number(d.discount) || 0) - paid;
  return due > 0 ? { due, date, days } : null;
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
// The course fee after discount, read at the moment a payment is saved. It is
// kept in the payment, so changing the fee later never changes old receipts.
async function feeNow(uid, s) {
  try {
    const f = await getDoc(doc(db, "studentFees", uid));
    if (!f.exists()) return {};
    return { feeTotal: Math.max(0, (Number(f.data().courseFee) || 0) - (Number(f.data().discount) || 0)) };
  } catch (e) { return s && s.fee ? { feeTotal: s.total } : {}; }
}

// Fee, paid and due as of this receipt: every payment of the student up to
// and including this one. Falls back to what the caller passed.
async function feeStatus(p, after) {
  if (!p || !p.studentId) return after || null;
  try {
    const [f, ps] = await Promise.all([
      getDoc(doc(db, "studentFees", p.studentId)),
      getDocs(query(collection(db, "payments"), where("studentId", "==", p.studentId)))
    ]);
    const kept = typeof p.feeTotal === "number";      // payments saved before this was added use today's fee
    if (!kept && !f.exists()) return null;
    const fee = f.exists() ? f.data() : {};
    const total = kept ? p.feeTotal : Math.max(0, (Number(fee.courseFee) || 0) - (Number(fee.discount) || 0));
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
  if (p.trxId) line("TrxID", p.trxId);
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
  try {
    const [all, ol] = await Promise.all([
      loadAll(),
      getDocs(collection(db, "onlinePayments")).catch(() => null)   // null until the new rules are published
    ]);
    D = all;
    D.online = null;
    if (ol) {
      D.online = [];
      ol.forEach(d => D.online.push({ id: d.id, ...d.data() }));
      D.online.sort((a, b) => ms(b.createdAt) - ms(a.createdAt));
    }
  } catch (e) {
    body.innerHTML = "";
    emptyCard(body, { icon: "lock", title: "Payments could not load",
      text: "The new Firestore rules for payments may not be published yet. (" + e.message + ")" });
    return;
  }
  const now = new Date();
  const start = new Date(now.getFullYear(), now.getMonth(), 1).getTime();
  const month = D.payments.filter(p => paidAt(p) >= start);
  const got = month.reduce((n, p) => n + (Number(p.amount) || 0), 0), owe = D.students.reduce((n, x) => n + x.due, 0), owing = D.students.filter(x => x.due > 0).length;
  statBox.className = "ea-panel pay-one";
  add(statBox, "small", "Collected in " + now.toLocaleDateString("en-GB", { month: "long" }));
  add(statBox, "b", money(got));
  add(add(statBox, "div", null, "pay-bar"), "i").style.width = (got + owe ? Math.round(got / (got + owe) * 100) : 0) + "%";
  const two = add(statBox, "div", null, "pay-two");
  add(two, "span", owe ? money(owe) + " still due" : "Nothing is due", owe ? "due" : "ok");
  add(two, "small", month.length + (month.length === 1 ? " payment, " : " payments, ") + owing + (owing === 1 ? " student" : " students") + " with due");
  h.payReload.addEventListener("click", openAdmin);
  h.payCsv.addEventListener("click", () => csv(D));

  const waitN = D.online ? D.online.filter(o => o.state === "pending").length : 0;
  [["students", "Students"], ["online", "Online payments"], ["history", "Payment history"], ["remind", "Reminders"]].forEach(([k, t]) => {
    const b = add(tabs, "button", t, tab === k ? "on" : "");
    if (k === "online" && waitN) add(b, "span", String(waitN), "pay-badge");
    b.type = "button";
    b.addEventListener("click", () => {
      tab = k;
      tabs.querySelectorAll("button").forEach(x => x.classList.toggle("on", x === b));
      draw();
    });
  });
  function draw() {
    body.innerHTML = "";
    if (tab === "students") drawStudents(body, D);
    else if (tab === "online") drawOnline(body, D);
    else if (tab === "remind") import("./ea-office.js").then(m => { if (tab === "remind") m.drawReminders(body, D.students); });
    else drawHistory(body, D);
  }
  draw();
}

function statusPill(s) {
  if (!s.fee) return pill("No fee set", "off");
  if (s.due <= 0) return pill("Paid", "ok");
  if (s.fee.dueDate && new Date(s.fee.dueDate + "T23:59:59").getTime() < Date.now()) return pill("Overdue", "warn");
  return pill("Due " + money(s.due), "warn");
}

// Receipt numbers are found however they are typed: "EA-261222-1383", "ea 261222 1383" or just "1383"
const bare = v => String(v || "").toLowerCase().replace(/[^a-z0-9]/g, "");
function receiptHit(p, text) {
  const t = bare(text);
  return t.length >= 3 && (bare(p.receiptNo || p.id).includes(t) || (!!p.trxId && bare(p.trxId).includes(t)));
}

function drawStudents(body, D) {
  const tools = add(body, "div", null, "ea-tools");
  let text = "", show = "all", all = false;
  const found = add(body, "div");      // receipts that match the search
  const byId = {};
  D.students.forEach(s => { byId[s.uid] = s; });
  const tb = table(body, "minmax(0,2.2fr) 1fr 1fr 1fr 1.1fr 30px", ["STUDENT", "FEE", "PAID", "DUE", "STATUS", ""]);
  search(tools, "Name, email, batch or receipt no.", v => { text = v; all = false; apply(); });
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
    r.row.dataset.uid = s.uid;
    // phone: how much is paid, as a line
    if (s.fee && s.total > 0) {
      const pc = Math.min(100, Math.round(s.paid / s.total * 100));
      const ln = add(r.row.querySelector(".ea-rmain"), "div", null, "pay-line ea-only-phone");
      const i = add(add(ln, "div", null, "pay-bar"), "i");
      i.style.width = pc + "%";
      i.style.background = pc >= 100 ? "#17724B" : pc < 30 ? "#D8374B" : "#C98A12";
      add(ln, "small", money(s.paid) + " paid of " + money(s.total));
      r.row.classList.add("pay-short");
    }
    r.row.dataset.kind = !s.fee ? "nofee" : s.due <= 0 ? "paid" : "due";
    if (s.fee && s.due > 0 && s.fee.dueDate && new Date(s.fee.dueDate + "T23:59:59").getTime() < Date.now()) r.row.dataset.over = "1";
    let built = false;
    r.row.querySelector(".ea-rmain").addEventListener("click", () => {
      if (built) return;
      built = true;
      studentDetail(r.more, s, D);
    });
  });
  function drawFound(list) {
    found.innerHTML = "";
    if (!list.length) return;
    add(found, "p", list.length + (list.length === 1 ? " receipt" : " receipts"), "ea-count");
    const box = add(found, "div", null, "pay-found");
    (all ? list : list.slice(0, 5)).forEach(p => {
      const s = byId[p.studentId];
      const r = add(box, "div", null, "pay-h");
      const sp = add(r, "div", null, "sp");
      add(sp, "b", (s && s.name) || p.studentName || "Student");
      add(sp, "small", money(p.amount) + " · " + day(paidAt(p)) + (p.method ? " · " + p.method : ""));
      add(sp, "small", p.receiptNo || p.id);
      const b = add(r, "button", null, "pay-mini");
      b.type = "button";
      b.innerHTML = icon("receipt", 16);
      add(b, "span", "Receipt");
      b.addEventListener("click", () => showReceipt(p, s || null, null));
    });
    if (!all && list.length > 5) {
      const m = add(box, "button", "Show all " + list.length + " receipts", "pay-more");
      m.type = "button";
      m.addEventListener("click", () => { all = true; drawFound(list); });
    }
  }
  function apply() {
    let n = 0;
    // by receipt no. (or TrxID), or every receipt of the students the search finds
    const hits = text ? D.payments.filter(p => receiptHit(p, text)) : [];
    const hitStudents = new Set(hits.map(p => p.studentId));
    const words = text.length >= 2 ? D.payments.filter(p => {
      const s = byId[p.studentId];
      return [p.studentName, p.studentEmail, s && s.name, s && s.email, s && s.phone, s && s.batch].join(" ").toLowerCase().includes(text);
    }) : [];
    drawFound(hits.concat(words.filter(p => !hits.includes(p))));
    tb.querySelectorAll(".ea-row").forEach(rw => {
      const k = rw.dataset.kind;
      const okShow = show === "all" || (show === "due" && k === "due") || (show === "paid" && k === "paid") ||
        (show === "nofee" && k === "nofee") || (show === "overdue" && rw.dataset.over === "1");
      const ok = okShow && (!text || rw.dataset.find.includes(text) || hitStudents.has(rw.dataset.uid));
      rw.hidden = !ok;
      if (ok) n++;
    });
    if (text && !n && !found.firstChild) { count.textContent = "Nothing found. Check the name or the receipt number."; return; }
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
    const kept = await feeNow(s.uid, s);
    const p = {
      studentId: s.uid, studentName: clean(s.name, 80), studentEmail: clean(s.email, 120), batchName: clean(s.batch, 80), course: clean(cName, 80),
      amount, method: mIn.value, paidOn: dIn.value, note: clean(forIn.value, 120), receiptNo: receiptNo(),
      by: auth.currentUser.uid, byName: clean(me.name || "Office", 60), createdAt: serverTimestamp(), ...kept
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
  search(tools, "Search name or receipt no.", v => filterRows(tb, bare(v).length >= 3 && /\d/.test(v) && D.payments.some(p => receiptHit(p, v)) ? bare(v) : v));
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
    ], [p.studentName, p.receiptNo, bare(p.receiptNo || p.id), bare(p.trxId), p.method, p.batchName].join(" "));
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
  let fee = null, set = null;
  const pays = [], ops = [];
  try {
    const [f, p, st, ol] = await Promise.all([
      getDoc(doc(db, "studentFees", me.uid)),
      getDocs(query(collection(db, "payments"), where("studentId", "==", me.uid))),
      opSettings(),
      getDocs(query(collection(db, "onlinePayments"), where("uid", "==", me.uid))).catch(() => null)
    ]);
    fee = f.exists() ? f.data() : null;
    p.forEach(d => pays.push({ id: d.id, ...d.data() }));
    set = st;
    if (ol) ol.forEach(d => { const o = { id: d.id, ...d.data() }; if (o.state !== "approved") ops.push(o); });
    ops.sort((a, b) => ms(b.createdAt) - ms(a.createdAt));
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

  const canPay = opMethods(set).length > 0 && (set.onlyDue === false || due > 0);
  if (!fee && !pays.length && !ops.length) {
    emptyCard(body, { icon: "wallet", title: "No fee added yet", text: "The office will add your course fee here. Ask at the office if you have paid already." });
    if (canPay) payCard(body, set, due);
    return;
  }
  // one card: what is left to pay, how much is paid
  const sum = add(body, "div", null, "ea-panel pay-one");
  add(sum, "small", !fee ? "Paid so far" : due > 0 ? "Still to pay" : "Your course fee");
  add(sum, "b", !fee ? money(paid) : due > 0 ? money(due) : "All paid", due > 0 ? "due" : "ok");
  if (due > 0 && fee.dueDate) add(sum, "small", "Pay by " + day(new Date(fee.dueDate + "T12:00:00").getTime()));
  if (fee && total > 0) {
    add(add(sum, "div", null, "pay-bar"), "i").style.width = Math.min(100, Math.round(paid / total * 100)) + "%";
    const r = add(sum, "div", null, "pay-two");
    add(r, "span", money(paid) + " paid");
    add(r, "span", money(total) + " course fee");
  }
  if (fee && fee.discount) add(body, "p", "Discount: " + money(fee.discount) + (fee.note ? " · " + fee.note : ""), "pay-note");
  if (due > 0) add(body, "p", canPay ? "Pay the due at the office, or online below. Your receipt will show here." :
    "Please pay the due at the office or by the way the office tells you. Your receipt will show here.", "pay-note");
  if (canPay) payCard(body, set, due);

  const panel = add(body, "div", null, "ea-panel");
  add(panel, "h3", "Payment history");
  if (!pays.length && !ops.length) add(panel, "p", "No payments yet.");
  // online payments still waiting, or not approved
  if (ops.length) {
    opCss();
    const oh = add(panel, "div", null, "pay-hist");
    ops.forEach(o => {
      const r = add(oh, "div", null, "pay-h");
      const sp = add(r, "div", null, "sp");
      const t = add(sp, "b", money(o.amount) + " ");
      t.appendChild(opPill(o.state));
      add(sp, "small", when(ms(o.createdAt)) + " · " + opName(o.method) + " · TrxID " + o.trxId +
        (o.state === "rejected" && o.reason ? " · " + o.reason : ""));
      if (o.state === "rejected" && opMethods(set).length) {
        const rb = add(r, "button", "Send again", "pay-mini");
        rb.type = "button";
        rb.addEventListener("click", () => openPayForm(set, due, o));
      }
    });
  }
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
// ONLINE PAYMENT (manual TrxID)
// The student sends money to the institute's bKash / Nagad / Rocket / mCash
// number, then types the TrxID here. Admin or Payments staff check it in
// their own app and Approve (= a normal payment + money receipt) or Reject.
// Data: appSettings/onlinePay (numbers), onlinePayments/{method_TRXID},
//       onlinePayShots/{same id} (optional screenshot)
// The id holds the TrxID, so one TrxID can be sent only once.
// =====================================
const OP = [
  { id: "bkash", name: "bKash", color: "#E2136E" },
  { id: "nagad", name: "Nagad", color: "#F26B21" },
  { id: "rocket", name: "Rocket", color: "#8C3494" },
  { id: "mcash", name: "mCash", color: "#00843D" },
  { id: "bank", name: "Bank", color: "#1F5FA8" }
];
const isBank = id => id === "bank";
// what the student types as "from" and as the transaction id
const senderOk = (m, v) => isBank(m) ? /^[0-9]{4,20}$/.test(v) : /^01[0-9]{9,10}$/.test(v);
const trxOk = (m, v) => isBank(m) ? /^[A-Z0-9]{4,30}$/.test(v) : /^[A-Z0-9]{6,20}$/.test(v);
const OP_TYPES = [["personal", "Personal", "Send Money"], ["agent", "Agent", "Cash Out"], ["merchant", "Merchant", "Payment"]];
const opName = id => (OP.find(m => m.id === id) || {}).name || id;
const opColor = id => (OP.find(m => m.id === id) || {}).color || "#283593";
function opCss() {
  if ($("opCss")) return;
  const s = document.createElement("style");
  s.id = "opCss";
  s.textContent = `
  .op-card{border-color:#C9A227!important;background:#FFFCF2!important}
  .op-card h3{display:flex;align-items:center;gap:8px}
  .op-big{display:flex;width:100%;align-items:center;justify-content:center;gap:8px;height:48px;margin:10px 0 0;border-radius:12px;border:1px solid #141C5E;
    background:#141C5E;color:#fff;font:700 15px inherit;cursor:pointer}
  .op-big.gold{background:#C9A227;border-color:#C9A227;color:#141C5E}
  .op-big.green{background:#17724B;border-color:#17724B;color:#fff}
  .op-big.red{background:#fff;border-color:#F3C3CB;color:#C8102E}
  .op-big.plain{background:#fff;border-color:#C9CEF0;color:#283593}
  .op-big:disabled{opacity:.55;cursor:default}
  .op-chips{display:flex;flex-wrap:wrap;gap:8px;margin:8px 0 14px}
  .op-chip{width:84px;height:60px;border:1.5px solid #DDE1F2;border-radius:12px;background:#fff;color:#141C5E;font:700 13px inherit;cursor:pointer;padding:8px 4px 0}
  .op-chip i{display:block;width:12px;height:12px;border-radius:50%;margin:0 auto 6px}
  .op-chip.on{border:2px solid #141C5E;background:#ECEEFB}
  .op-num{background:#F5F6FB;border:1px dashed #B9C0DE;border-radius:12px;padding:10px 12px;display:flex;align-items:center;gap:10px;margin:6px 0}
  .op-num b{flex:1;font-size:19px;letter-spacing:.5px;overflow-wrap:anywhere}
  .op-step{display:flex;gap:10px;margin:8px 0;font-size:14px;line-height:1.45}
  .op-step span{flex:none;width:22px;height:22px;border-radius:50%;background:#141C5E;color:#fff;font-weight:800;font-size:12px;display:grid;place-items:center}
  .op-f label{display:block;font-size:12px;font-weight:700;color:#5A6482;margin:12px 0 5px}
  .op-f input,.op-f select{width:100%;height:46px;padding:0 12px;border:1px solid #D9DEEE;border-radius:12px;background:#fff;font-size:15px;margin:0;color:#141C5E;box-sizing:border-box}
  .op-f input[type=file]{height:auto;padding:10px}
  .op-err{color:#C8102E;font-size:13px;font-weight:600;margin:8px 0 0;min-height:0}
  .op-ok{color:#17724B}
  .op-hero{text-align:center;padding:18px 10px 6px}
  .op-hero .c{width:72px;height:72px;border-radius:50%;margin:0 auto 10px;display:grid;place-items:center}
  .op-hero h2{margin:0 0 6px;font-size:21px;color:#141C5E}
  .op-hero p{margin:0 0 12px;color:#5A6482;font-size:14px}
  .op-kv{display:grid;grid-template-columns:1fr 1fr;gap:8px 12px;margin:8px 0 12px;font-size:14px}
  .op-kv small{display:block;font-size:11px;color:#8A93AE;font-weight:700;letter-spacing:.3px}
  .op-kv div{min-width:0;overflow-wrap:anywhere}
  .op-list{display:grid;gap:10px}
  @media(min-width:900px){.op-list{grid-template-columns:repeat(2,minmax(0,1fr))}}
  .op-item{background:#fff;border:1px solid #E3E6F3;border-radius:16px;padding:13px 14px}
  .op-top{display:flex;align-items:center;gap:8px}
  .op-top b{flex:1;font-size:15px;min-width:0}
  .op-top b small{font-weight:400;color:#7A84A0;font-size:12.5px}
  .op-tag{padding:3px 10px;border-radius:999px;font-size:12px;font-weight:700}
  .op-flag{background:#FFF3D6;color:#8A6500;border-radius:10px;padding:7px 10px;font-size:12.5px;font-weight:600;margin:0 0 10px}
  .op-btns{display:flex;gap:8px}
  .op-btns .op-big{margin:0;height:42px;font-size:14px}
  .op-btns .op-big.sq{flex:0 0 50px}
  .op-meta{font-size:12.5px;color:#5A6482;margin:0}
  .pay-badge{display:inline-block;min-width:18px;height:18px;line-height:18px;border-radius:9px;background:#C8102E;color:#fff;font-size:11px;font-weight:800;text-align:center;margin-left:6px;padding:0 5px}
  #payOp{position:fixed;inset:0;z-index:100000;background:rgba(16,23,58,.55);display:flex;align-items:flex-start;justify-content:center;overflow:auto;padding:24px 12px}
  #payOp .box{background:#fff;color:#141C5E;width:100%;max-width:460px;border-radius:18px;padding:18px 16px}
  #payOp .box h2{margin:4px 0 4px;font-size:19px}
  #payOp .ey{font-size:11px;letter-spacing:1.6px;font-weight:800;color:#C8102E}
  #payOp .sub{margin:0 0 8px;color:#5A6482;font-size:13.5px}
  #payOp .chk{display:flex;gap:9px;align-items:flex-start;font-size:14px;margin:8px 0;line-height:1.4;cursor:pointer}
  #payOp .chk input{width:20px;height:20px;margin:0;flex:none}
  #payOp .why{display:flex;flex-wrap:wrap;gap:6px;margin:6px 0 0}
  #payOp .why button{border:1px solid #F3C3CB;color:#C8102E;background:#fff;border-radius:999px;padding:7px 11px;font:600 12.5px inherit;cursor:pointer}
  #payOp .why button.on{background:#C8102E;color:#fff}
  #payOp img.shot{display:block;max-width:100%;border-radius:12px;margin:8px 0}
  #payOp .mrow{display:flex;align-items:center;gap:10px;margin:4px 0 0}
  #payOp .mrow b{flex:1;font-size:15px}
  #payOp .mset{border:1px solid #E3E6F3;border-radius:14px;padding:10px 12px;margin:10px 0}
  #payOp .qrprev{display:block;width:120px;height:120px;object-fit:contain;border:1px solid #E3E6F3;border-radius:10px;margin:8px 0 0;background:#fff}
  .op-qr{text-align:center;margin:10px 0 4px}
  .op-qr img{display:block;width:220px;max-width:100%;height:auto;margin:0 auto 8px;border:1px solid #E3E6F3;border-radius:14px;background:#fff;padding:8px}
  .op-qr .pay-mini{margin:0 auto}
  html.ea-dark .op-chip,html.ea-dark .op-item,html.ea-dark .op-f input,html.ea-dark .op-f select{background:#1B2150;border-color:#2E3670;color:#E4E7FF}
  html.ea-dark .op-card{background:#1B2150!important}
  html.ea-dark .op-num{background:#141A44;border-color:#2E3670}
  `;
  document.head.appendChild(s);
}
async function opSettings() {
  try {
    const s = await getDoc(doc(db, "appSettings", "onlinePay"));
    return s.exists() ? s.data() : null;
  } catch (e) { return null; }
}
// QR picture of one method: appSettings/opqr_<method> = { data }
const qrCache = {};
async function opQr(m) {
  if (m in qrCache) return qrCache[m];
  let d = "";
  try {
    const s = await getDoc(doc(db, "appSettings", "opqr_" + m));
    d = s.exists() ? String(s.data().data || "") : "";
  } catch (e) { d = ""; }
  qrCache[m] = /^data:image\/(png|jpeg|webp);base64,/.test(d) ? d : "";
  return qrCache[m];
}
// QR → sharp PNG (or JPEG if big), up to 900 px
function qrPicture(file) {
  return new Promise((ok, bad) => {
    const url = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      const k = Math.min(1, 900 / Math.max(img.naturalWidth, img.naturalHeight));
      const c = document.createElement("canvas");
      c.width = Math.round(img.naturalWidth * k); c.height = Math.round(img.naturalHeight * k);
      const g = c.getContext("2d");
      g.fillStyle = "#fff"; g.fillRect(0, 0, c.width, c.height);
      g.imageSmoothingEnabled = k < 1;
      g.drawImage(img, 0, 0, c.width, c.height);
      let out = c.toDataURL("image/png");
      if (out.length > 600000) out = c.toDataURL("image/jpeg", 0.92);
      URL.revokeObjectURL(url);
      if (out.length > 800000) bad(new Error("too big")); else ok(out);
    };
    img.onerror = () => { URL.revokeObjectURL(url); bad(new Error("not a picture")); };
    img.src = url;
  });
}
function saveQr(dataUrl, name) {
  const bin = atob(dataUrl.split(",")[1]);
  const type = dataUrl.slice(5, dataUrl.indexOf(";"));
  const arr = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) arr[i] = bin.charCodeAt(i);
  const a = document.createElement("a");
  a.href = URL.createObjectURL(new Blob([arr], { type }));
  a.download = name + (type === "image/png" ? ".png" : ".jpg");
  document.body.appendChild(a);
  a.click();
  setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 4000);
}
function opMethods(set) {
  if (!set || !set.methods) return [];
  return OP.filter(m => set.methods[m.id] && set.methods[m.id].on && set.methods[m.id].number);
}
function when(t) {
  if (!t) return "—";
  return new Date(t).toLocaleString("en-GB", { day: "numeric", month: "short", hour: "numeric", minute: "2-digit" });
}
function kv(box, pairs) {
  const g = add(box, "div", null, "op-kv");
  pairs.forEach(([k, v]) => { const d = add(g, "div"); add(d, "small", k); if (v instanceof Node) d.appendChild(v); else d.appendChild(document.createTextNode(v || "—")); });
  return g;
}
function bigBtn(parent, label, cls, iconName) {
  const b = add(parent, "button", null, "op-big " + (cls || ""));
  b.type = "button";
  if (iconName) b.innerHTML = icon(iconName, 18);
  add(b, "span", label);
  return b;
}
function copyText(text, b) {
  const done = () => { const s = b.querySelector("span"); if (s) { const o = s.textContent; s.textContent = "Copied"; setTimeout(() => { s.textContent = o; }, 1500); } };
  if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(text).then(done, () => {});
  else {
    const t = add(document.body, "textarea"); t.value = text; t.select();
    try { document.execCommand("copy"); done(); } catch (e) { /* ignore */ }
    t.remove();
  }
}
function opPill(state) {
  if (state === "approved") return pill("Paid", "ok");
  if (state === "rejected") return pill("Not approved", "warn");
  return pill("Waiting for check");
}
// picture → small JPEG data URL (Firestore doc, under ~290 KB)
function shrink(file) {
  return new Promise((ok, bad) => {
    const url = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      let w = img.naturalWidth, h = img.naturalHeight, max = 1100, q = 0.72, out = "";
      for (let i = 0; i < 6; i++) {
        const k = Math.min(1, max / Math.max(w, h));
        const c = document.createElement("canvas");
        c.width = Math.round(w * k); c.height = Math.round(h * k);
        const g = c.getContext("2d");
        g.fillStyle = "#fff"; g.fillRect(0, 0, c.width, c.height);
        g.drawImage(img, 0, 0, c.width, c.height);
        out = c.toDataURL("image/jpeg", q);
        if (out.length <= 290000) break;
        max = Math.round(max * 0.8); q = Math.max(0.45, q - 0.08);
      }
      URL.revokeObjectURL(url);
      if (out.length > 290000) bad(new Error("too big")); else ok(out);
    };
    img.onerror = () => { URL.revokeObjectURL(url); bad(new Error("not a picture")); };
    img.src = url;
  });
}
function opModal() {
  style(); opCss();
  const old = $("payOp");
  if (old) old.remove();
  const wrap = add(document.body, "div");
  wrap.id = "payOp";
  const box = add(wrap, "div", null, "box");
  const close = () => wrap.remove();
  wrap.addEventListener("click", e => { if (e.target === wrap) close(); });
  return { box, close };
}

// ---------- student: the "Pay online" card on My Payments
function payCard(body, set, due) {
  opCss();
  const ms2 = opMethods(set);
  const c = add(body, "div", null, "ea-panel op-card");
  const h = add(c, "h3");
  h.innerHTML = icon("wallet", 18);
  add(h, "span", "Pay online");
  add(c, "p", "Pay with " + ms2.map(m => m.name).join(", ").replace(/, ([^,]*)$/, " or $1") +
    ". Send the money, then type the TrxID here. The office checks it and your receipt comes here.");
  const b = bigBtn(c, "Pay online now", "gold", "wallet");
  b.addEventListener("click", () => openPayForm(set, due, null));
}

// ---------- student: the form
async function openPayForm(set, due, again) {
  style(); opCss();
  showContent();
  const pc = $("pageContent");
  pc.innerHTML = "";
  const root = add(pc, "div", null, "ea-adm pay");
  const h = head(root, { eyebrow: "PAY ONLINE", title: "Pay your fee",
    sub: due > 0 ? "Due now: " + money(due) : "Send the money, then tell us the TrxID.",
    actions: [{ id: "opBack", label: "Back", iconName: "back" }] });
  h.opBack.addEventListener("click", openStudent);
  const list = opMethods(set);
  if (!list.length) {
    emptyCard(root, { icon: "wallet", title: "Online payment is off", text: "Please pay at the office." });
    return;
  }
  let chosen = again && list.some(m => m.id === again.method) ? again.method : list[0].id;

  const p1 = add(root, "div", null, "ea-panel");
  add(p1, "h3", "1. Choose how you pay");
  const chips = add(p1, "div", null, "op-chips");
  const p1h2 = add(p1, "h3", "2. Send money to this number");
  const numBox = add(p1, "div");

  const p2 = add(root, "div", null, "ea-panel op-f");
  add(p2, "h3", "3. Tell us what you sent");
  const lab = t => add(p2, "label", t);
  const inp = (type, val, ph) => { const i = add(p2, "input"); i.type = type; if (val != null) i.value = val; if (ph) i.placeholder = ph; return i; };
  const l1 = lab("Amount you sent (৳)");
  const amtIn = inp("number", again ? again.amount : (due > 0 ? due : ""), "e.g. 3000");
  amtIn.inputMode = "numeric";
  const senLab = lab("Your number");
  const myPhone = String(me.phone || "").replace(/[^0-9]/g, "").replace(/^880/, "0");
  const senIn = inp("tel", again ? again.sender : (/^01[0-9]{9,10}$/.test(myPhone) ? myPhone : ""), "01XXXXXXXXX");
  const l3 = lab("TrxID (from the SMS)");
  l3.dataset.x = "trx";
  const trxIn = inp("text", again ? again.trxId : "", "e.g. BHK7Q2M9XA");
  trxIn.autocapitalize = "characters";
  trxIn.autocomplete = "off";
  trxIn.spellcheck = false;
  lab("Screenshot (optional)");
  const fileIn = inp("file");
  fileIn.accept = "image/*";
  const msg = add(p2, "p", "", "op-err");
  const send = bigBtn(p2, "Send for checking", "", "check");
  add(p2, "p", "Any fee your app charges for sending is paid by you. The office checks every payment by hand before it counts.", "pay-note").style.margin = "10px 0 0";

  function drawNum() {
    chips.innerHTML = "";
    list.forEach(m => {
      const b = add(chips, "button", null, "op-chip" + (m.id === chosen ? " on" : ""));
      b.type = "button";
      add(b, "i").style.background = m.color;
      add(b, "span", m.name);
      b.addEventListener("click", () => {
        if (chosen === m.id) return;
        const wasBank = isBank(chosen);
        chosen = m.id;
        msg.textContent = "";
        // the "from" box means a phone number for wallets, an account for Bank
        if (isBank(chosen) !== wasBank) senIn.value = isBank(chosen) ? "" : (/^01[0-9]{9,10}$/.test(myPhone) ? myPhone : "");
        drawNum();
      });
    });
    numBox.innerHTML = "";
    const cfg = set.methods[chosen];
    const bank = isBank(chosen);
    p1h2.textContent = bank ? "2. Send money to this bank account" : "2. Send money to this number";
    if (bank) {
      const bt = add(numBox, "div", null, "op-kv");
      [["BANK", cfg.bankName], ["ACCOUNT NAME", cfg.accountName], ["BRANCH", cfg.branch], ["ROUTING NO.", cfg.routing]].forEach(([k, v]) => {
        if (!v) return;
        const d = add(bt, "div"); add(d, "small", k); d.appendChild(document.createTextNode(v));
      });
    }
    const nb = add(numBox, "div", null, "op-num");
    nb.insertAdjacentHTML("beforeend", icon(bank ? "wallet" : "phone", 20));
    add(nb, "b", cfg.number);
    const cp = add(nb, "button", null, "pay-mini");
    cp.type = "button";
    cp.innerHTML = icon("clipboard", 15);
    add(cp, "span", "Copy");
    cp.addEventListener("click", () => copyText(String(cfg.number).replace(/[^0-9]/g, ""), cp));
    const type = OP_TYPES.find(t => t[0] === cfg.type) || OP_TYPES[0];
    const step = (k, parts) => {
      const d = add(numBox, "div", null, "op-step");
      add(d, "span", k);
      const t = add(d, "div");
      parts.forEach(x => { if (Array.isArray(x)) add(t, "b", x[0]); else t.appendChild(document.createTextNode(x)); });
    };
    if (bank) {
      step("A", ["Send it from your bank app (", ["NPSB / BEFTN / fund transfer"], "), or deposit it at the bank."]);
      step("B", [set.note ? String(set.note) : "Write your name in Reference / Remarks."]);
      step("C", ["Keep the receipt or SMS. It has the ", ["transaction / reference ID"], "."]);
      senLab.textContent = "Your bank account number (or its last 4 digits)";
      senIn.placeholder = "e.g. 1234";
      l3.textContent = "Transaction / reference ID";
      trxIn.placeholder = "e.g. FT2612210012";
    } else {
      step("A", ["Open the " + opName(chosen) + " app and tap ", [type[2]], " (this is " + (type[0] === "agent" ? "an " : "a ") + type[1] + " number)."]);
      step("B", [set.note ? String(set.note) : "Write your name in Reference, if your app asks for it."]);
      step("C", ["Keep the SMS. It has the ", ["TrxID"], "."]);
      senLab.textContent = "Your " + opName(chosen) + " number";
      senIn.placeholder = "01XXXXXXXXX";
      l3.textContent = "TrxID (from the SMS)";
      trxIn.placeholder = "e.g. BHK7Q2M9XA";
    }
    if (cfg.qr) {
      const want = chosen;
      const qb = add(numBox, "div", null, "op-qr");
      opQr(want).then(d => {
        if (!d || want !== chosen) { qb.remove(); return; }
        add(qb, "p", "Or pay by QR: tap Save QR, then open Scan QR in your " + (isBank(want) ? "bank" : opName(want)) +
          " app and choose this picture from your gallery.", "pay-note").style.textAlign = "left";
        const im = add(qb, "img");
        im.src = d;
        im.alt = opName(want) + " QR code";
        const sb = add(qb, "button", null, "pay-mini");
        sb.type = "button";
        sb.innerHTML = icon("download", 15);
        add(sb, "span", "Save QR");
        sb.addEventListener("click", () => saveQr(d, "English-Achievers-" + opName(want) + "-QR"));
      });
    }
  }
  drawNum();

  const bad = t => { msg.className = "op-err"; msg.textContent = t; };
  send.addEventListener("click", async () => {
    const amount = Math.round(Number(amtIn.value));
    let sender = senIn.value.replace(/[^0-9]/g, "");
    if (!isBank(chosen)) sender = sender.replace(/^880/, "0");
    const trx = trxIn.value.toUpperCase().replace(/[^A-Z0-9]/g, "");
    if (!(amount >= 1) || amount > 1000000) return bad("Type the amount you sent.");
    if (!senderOk(chosen, sender)) return bad(isBank(chosen) ? "Type your account number or its last 4 digits." : "Type the number you sent from (starts with 01).");
    if (!trxOk(chosen, trx)) return bad(isBank(chosen) ? "Type the transaction / reference ID (letters and numbers)." : "Type the TrxID from the SMS (letters and numbers).");
    send.disabled = true;
    msg.textContent = "";
    let shot = null;
    if (fileIn.files && fileIn.files[0]) {
      try { shot = await shrink(fileIn.files[0]); }
      catch (e) { send.disabled = false; return bad("This picture could not be used. Try another, or send without it."); }
    }
    const id = chosen + "_" + trx;
    const ref = doc(db, "onlinePayments", id);
    let old = null, other = false;
    try {
      const s = await getDoc(ref);
      if (s.exists()) old = s.data();
    } catch (e) {
      if (e.code === "permission-denied") other = true;
      else { send.disabled = false; return bad("Not sent: " + e.message); }
    }
    if (other || (old && old.uid !== me.uid)) { send.disabled = false; trxIn.focus(); return bad("This TrxID was already sent once. One TrxID can be used only one time."); }
    if (old && old.state !== "rejected") {
      send.disabled = false;
      return bad(old.state === "approved" ? "This TrxID is already approved. See My Payments." : "You already sent this TrxID. The office will check it.");
    }
    const data = { amount, sender, hasShot: !!shot, state: "pending", createdAt: serverTimestamp() };
    try {
      const b = writeBatch(db);
      if (old) b.update(ref, { ...data, reason: "", resent: true });
      else b.set(ref, { uid: me.uid, name: clean(me.name || "Student", 80), batchName: clean(me.batchName || "", 80),
        method: chosen, trxId: trx, ...data });
      if (shot) b.set(doc(db, "onlinePayShots", id), { uid: me.uid, data: shot });
      await b.commit();
      openPaySent({ amount, method: chosen, sender, trxId: trx, t: Date.now() });
    } catch (e) {
      send.disabled = false;
      bad(e.code === "permission-denied" ? "Not sent. This TrxID may be used already, or online payment was just turned off." : "Not sent: " + e.message);
    }
  });
}

function openPaySent(op) {
  style(); opCss();
  showContent();
  const pc = $("pageContent");
  pc.innerHTML = "";
  const root = add(pc, "div", null, "ea-adm pay");
  const hero = add(root, "div", null, "op-hero");
  const c = add(hero, "div", null, "c");
  c.style.background = "#FFF3D6";
  c.innerHTML = icon("clock", 38);
  c.style.color = "#8A6500";
  add(hero, "h2", "Payment sent for checking");
  add(hero, "p", "The office will check it in their " + (isBank(op.method) ? "bank statement" : opName(op.method) + " app") +
    ". You will get a notification when it is approved.");
  const panel = add(root, "div", null, "ea-panel");
  kv(panel, [["AMOUNT", money(op.amount)], ["METHOD", opName(op.method)], ["FROM NUMBER", op.sender], ["TrxID", op.trxId],
    ["SENT", when(op.t)], ["STATUS", opPill("pending")]]);
  add(panel, "p", "Your due changes after the office approves it. The money receipt will then show in My Payments.", "pay-note").style.margin = "0";
  bigBtn(root, "Back to My Payments").addEventListener("click", openStudent);
}

// ---------- admin: the "Online payments" tab
function drawOnline(body, D) {
  opCss();
  if (D.online == null) {
    emptyCard(body, { icon: "lock", title: "Online payments are not ready",
      text: "Publish the new Firestore rules (with onlinePayments) in the Firebase console, then open this page again." });
    return;
  }
  const tools = add(body, "div", null, "ea-tools");
  const sel = add(tools, "select");
  [["pending", "Waiting for check"], ["approved", "Approved"], ["rejected", "Not approved"], ["all", "All"]].forEach(([v, t]) => {
    const o = add(sel, "option", t); o.value = v;
  });
  sel.value = opShow;
  if (me.role === "admin") {
    const sb = btn(tools, { label: "Numbers & settings", iconName: "settings" });
    sb.addEventListener("click", opSettingsForm);
  }
  const statBox = add(body, "div");
  const now = new Date();
  const start = new Date(now.getFullYear(), now.getMonth(), 1).getTime();
  const waiting = D.online.filter(o => o.state === "pending");
  const okMonth = D.online.filter(o => o.state === "approved" && ms(o.decidedAt) >= start);
  stats(statBox, [
    ["clock", "Waiting for check", waiting.length, waiting.length ? "red" : ""],
    ["check", "Approved this month", money(okMonth.reduce((s, o) => s + (Number(o.approvedAmount) || Number(o.amount) || 0), 0)), "green"]
  ]);
  const listBox = add(body, "div", null, "op-list");
  const byId = {};
  D.students.forEach(s => { byId[s.uid] = s; });
  function draw() {
    listBox.innerHTML = "";
    const rows = D.online.filter(o => opShow === "all" || o.state === opShow);
    if (!rows.length) {
      add(listBox, "div", opShow === "pending" ? "Nothing is waiting. New online payments show here." : "None here.", "ea-empty");
      return;
    }
    rows.forEach(o => opItem(listBox, o, byId[o.uid], D));
  }
  sel.addEventListener("change", () => { opShow = sel.value; draw(); });
  draw();
}
let opShow = "pending";

function opItem(box, o, s, D) {
  const it = add(box, "div", null, "op-item");
  const top = add(it, "div", null, "op-top");
  const nm = add(top, "b", o.name || (s && s.name) || "Student");
  const sub = o.batchName || (s && s.batch) || "";
  if (sub) { nm.appendChild(document.createTextNode(" ")); add(nm, "small", sub); }
  const tag = add(top, "span", opName(o.method), "op-tag");
  tag.style.background = opColor(o.method) + "22";
  tag.style.color = opColor(o.method);
  kv(it, [["AMOUNT", money(o.amount)], ["TrxID", o.trxId], ["FROM", o.sender], ["SENT", when(ms(o.createdAt))]]);
  if (o.state === "pending") {
    if (s && s.fee && Number(o.amount) > s.due) add(it, "div", "Amount is more than the due (" + money(s.due) + ").", "op-flag");
    if (s && !s.fee) add(it, "div", "No course fee is set for this student yet.", "op-flag");
    if (o.resent) add(it, "div", "Sent again after it was not approved.", "op-flag");
    const bs = add(it, "div", null, "op-btns");
    bigBtn(bs, "Approve", "green", "check").addEventListener("click", () => opApprove(o, s));
    bigBtn(bs, "Reject", "red", "stop").addEventListener("click", () => opReject(o));
    if (o.hasShot) {
      const sb = bigBtn(bs, "", "plain sq", "file");
      sb.title = "Screenshot";
      sb.setAttribute("aria-label", "Screenshot");
      sb.addEventListener("click", () => opShot(o));
    }
  } else {
    const line = add(it, "p", null, "op-meta");
    line.appendChild(opPill(o.state));
    line.appendChild(document.createTextNode(" " + (o.decidedByName || "") + " · " + when(ms(o.decidedAt)) +
      (o.state === "rejected" && o.reason ? " · " + o.reason : "")));
    if (o.state === "approved" && o.paymentId) {
      const p = D.payments.find(x => x.id === o.paymentId);
      if (p) {
        const rb = add(it, "button", null, "pay-mini");
        rb.type = "button";
        rb.style.marginTop = "10px";
        rb.innerHTML = icon("receipt", 16);
        add(rb, "span", "Receipt");
        rb.addEventListener("click", () => showReceipt(p, s || null, null));
      }
    }
  }
}

function opApprove(o, s) {
  const { box, close } = opModal();
  add(box, "div", "CHECK BEFORE YOU APPROVE", "ey");
  add(box, "h2", "Approve " + money(o.amount) + " from " + String(o.name || "the student").split(" ")[0] + "?");
  add(box, "p", isBank(o.method) ? "Open the institute's bank statement (or bank app) and find this transaction / reference ID." :
    "Open the institute's " + opName(o.method) + " app, go to the statement and find this TrxID.", "sub");
  const nb = add(box, "div", null, "op-num");
  add(nb, "b", o.trxId);
  const cp = add(nb, "button", null, "pay-mini");
  cp.type = "button";
  cp.innerHTML = icon("clipboard", 15);
  add(cp, "span", "Copy");
  cp.addEventListener("click", () => copyText(o.trxId, cp));
  const chk = t => { const l = add(box, "label", null, "chk"); const i = add(l, "input"); i.type = "checkbox"; add(l, "span", t); return i; };
  const c1 = chk(isBank(o.method) ? "I found this transaction in the bank statement" : "I found this TrxID in the " + opName(o.method) + " statement");
  const c2 = chk(isBank(o.method) ? "The amount and the account (" + o.sender + ") match" : "The amount and the sender number (" + o.sender + ") match");
  const f = add(box, "div", null, "op-f");
  add(f, "label", "Amount received (৳)");
  const amtIn = add(f, "input"); amtIn.type = "number"; amtIn.value = o.amount;
  add(f, "label", "Paid on");
  const dIn = add(f, "input"); dIn.type = "date"; dIn.value = isoDay(ms(o.createdAt) || Date.now());
  add(f, "label", "Note (optional)");
  const nIn = add(f, "input"); nIn.type = "text"; nIn.placeholder = "e.g. December instalment";
  const msg = add(box, "p", "", "op-err");
  const go = bigBtn(box, "Approve and make receipt", "green", "receipt");
  go.disabled = true;
  const sync = () => { go.disabled = !(c1.checked && c2.checked); };
  c1.addEventListener("change", sync); c2.addEventListener("change", sync);
  bigBtn(box, "Cancel", "plain").addEventListener("click", close);
  go.addEventListener("click", async () => {
    const amount = Math.round(Number(amtIn.value));
    if (!(amount > 0) || amount > 10000000) { msg.textContent = "Type the amount."; return; }
    if (!dIn.value) { msg.textContent = "Pick the date."; return; }
    go.disabled = true;
    const ref = doc(collection(db, "payments"));
    const cName = s ? await courseName(s.course) : "";
    const kept = await feeNow(o.uid, s);
    const p = {
      studentId: o.uid, studentName: clean(o.name || (s && s.name) || "Student", 80), studentEmail: clean(s ? s.email : "", 120),
      batchName: clean(o.batchName || (s && s.batch) || "", 80), course: clean(cName, 80),
      amount, method: (isBank(o.method) ? "Bank transfer" : opName(o.method)) + " (online)", paidOn: dIn.value, note: clean(nIn.value, 120), receiptNo: receiptNo(),
      by: auth.currentUser.uid, byName: clean(me.name || "Office", 60), createdAt: serverTimestamp(),
      onlineId: o.id, trxId: o.trxId, sender: o.sender, ...kept
    };
    try {
      const b = writeBatch(db);
      b.set(ref, p);
      b.update(doc(db, "onlinePayments", o.id), { state: "approved", paymentId: ref.id, approvedAmount: amount,
        decidedBy: auth.currentUser.uid, decidedByName: clean(me.name || "Office", 60), decidedAt: serverTimestamp() });
      await b.commit();
      logActivity("payments", "Approved online payment " + money(amount) + " (" + opName(o.method) + " " + o.trxId + ") from " + p.studentName,
        { collection: "payments", docId: ref.id });
      close();
      const paid = s ? s.paid + amount : 0;
      showReceipt({ ...p, id: ref.id }, s || null, s && s.fee ? { total: s.total, paid, due: Math.max(0, s.total - paid) } : null);
      openAdmin();
    } catch (e) { msg.textContent = "Not saved: " + e.message; go.disabled = false; }
  });
}

function opReject(o) {
  const { box, close } = opModal();
  add(box, "div", "NOT APPROVED", "ey");
  add(box, "h2", "Reject " + money(o.amount) + " from " + String(o.name || "the student").split(" ")[0] + "?");
  add(box, "p", "Pick a reason. The student sees it and can send again.", "sub");
  const why = add(box, "div", null, "why");
  const f = add(box, "div", null, "op-f");
  add(f, "label", "Reason");
  const rIn = add(f, "input"); rIn.type = "text"; rIn.maxLength = 120;
  ["TrxID not found", "Wrong amount", "Wrong number", "Paid twice"].forEach(t => {
    const b = add(why, "button", t);
    b.type = "button";
    b.addEventListener("click", () => {
      why.querySelectorAll("button").forEach(x => x.classList.toggle("on", x === b));
      rIn.value = t + ". Please check and send again.";
    });
  });
  const msg = add(box, "p", "", "op-err");
  const go = bigBtn(box, "Reject", "red", "stop");
  bigBtn(box, "Cancel", "plain").addEventListener("click", close);
  go.addEventListener("click", async () => {
    const reason = clean(rIn.value, 120);
    if (!reason) { msg.textContent = "Write a reason."; return; }
    go.disabled = true;
    try {
      await updateDoc(doc(db, "onlinePayments", o.id), { state: "rejected", reason,
        decidedBy: auth.currentUser.uid, decidedByName: clean(me.name || "Office", 60), decidedAt: serverTimestamp() });
      logActivity("payments", "Rejected online payment " + money(o.amount) + " (" + opName(o.method) + " " + o.trxId + ") from " + (o.name || ""),
        { collection: "onlinePayments", docId: o.id });
      close();
      openAdmin();
    } catch (e) { msg.textContent = "Not saved: " + e.message; go.disabled = false; }
  });
}

async function opShot(o) {
  const { box, close } = opModal();
  add(box, "div", "SCREENSHOT", "ey");
  add(box, "h2", (o.name || "Student") + " · " + opName(o.method));
  const msg = add(box, "p", "Loading…", "sub");
  bigBtn(box, "Close", "plain").addEventListener("click", close);
  try {
    const s = await getDoc(doc(db, "onlinePayShots", o.id));
    const d = s.exists() ? String(s.data().data || "") : "";
    if (!/^data:image\/(jpeg|png|webp);base64,/.test(d)) { msg.textContent = "No screenshot."; return; }
    msg.textContent = "";
    const img = document.createElement("img");
    img.className = "shot";
    img.alt = "Payment screenshot";
    img.src = d;
    msg.after(img);
  } catch (e) { msg.textContent = "Could not load: " + e.message; }
}

async function opSettingsForm() {
  const set = (await opSettings()) || {};
  const methods = set.methods || {};
  const { box, close } = opModal();
  add(box, "div", "SETTINGS", "ey");
  add(box, "h2", "Online payment numbers & bank");
  add(box, "p", "Students see only the methods that are on.", "sub");
  const rows = {};
  OP.forEach(m => {
    const cfg = methods[m.id] || {};
    const card = add(box, "div", null, "mset op-f");
    const r = add(card, "label", null, "chk");
    r.style.margin = "0";
    const on = add(r, "input"); on.type = "checkbox"; on.checked = !!cfg.on;
    const nm = add(r, "b", m.name);
    nm.style.color = m.color;
    const bankF = {};
    if (isBank(m.id)) {
      [["bankName", "Bank name", "e.g. Dutch-Bangla Bank"], ["accountName", "Account name", "e.g. English Achievers"]].forEach(([k, t, ph]) => {
        add(card, "label", t);
        const i = add(card, "input"); i.type = "text"; i.maxLength = 80; i.value = cfg[k] || ""; i.placeholder = ph;
        bankF[k] = i;
      });
    }
    add(card, "label", isBank(m.id) ? "Account number" : "Number students send to");
    const num = add(card, "input"); num.type = "tel"; num.value = cfg.number || "";
    num.placeholder = isBank(m.id) ? "Account number" : "01XXXXXXXXX";
    if (isBank(m.id)) {
      [["branch", "Branch", "e.g. Mirpur"], ["routing", "Routing number (optional)", "9 digits"]].forEach(([k, t, ph]) => {
        add(card, "label", t);
        const i = add(card, "input"); i.type = "text"; i.maxLength = 60; i.value = cfg[k] || ""; i.placeholder = ph;
        bankF[k] = i;
      });
    }
    if (!isBank(m.id)) add(card, "label", "Account type (sets the steps students see)");
    const ty = add(card, "select");
    if (isBank(m.id)) ty.hidden = true;
    OP_TYPES.forEach(([v, t, w]) => { const o = add(ty, "option", t + " (" + w + ")"); o.value = v; });
    ty.value = cfg.type || "personal";
    add(card, "label", "QR picture (optional)");
    const qf = add(card, "input"); qf.type = "file"; qf.accept = "image/*";
    const prev = add(card, "img", null, "qrprev");
    prev.alt = m.name + " QR";
    prev.hidden = true;
    const rl = add(card, "label", null, "chk");
    const rm = add(rl, "input"); rm.type = "checkbox";
    add(rl, "span", "Remove the QR");
    rl.hidden = true;
    if (cfg.qr) opQr(m.id).then(d => { if (d) { prev.src = d; prev.hidden = false; rl.hidden = false; } });
    qf.addEventListener("change", () => {
      const f = qf.files && qf.files[0];
      if (!f) return;
      prev.src = URL.createObjectURL(f); prev.hidden = false; rm.checked = false;
    });
    rows[m.id] = { on, num, ty, qf, rm, bankF, had: !!cfg.qr };
  });
  const r1 = add(box, "label", null, "chk");
  const onlyDue = add(r1, "input"); onlyDue.type = "checkbox"; onlyDue.checked = set.onlyDue !== false;
  add(r1, "span", "Show Pay online only to students with due");
  const f = add(box, "div", null, "op-f");
  add(f, "label", "Message under the number (optional)");
  const note = add(f, "input"); note.type = "text"; note.maxLength = 120; note.value = set.note || "";
  note.placeholder = "e.g. Write your name in Reference";
  const msg = add(box, "p", "", "op-err");
  const save = bigBtn(box, "Save", "", "check");
  bigBtn(box, "Cancel", "plain").addEventListener("click", close);
  save.addEventListener("click", async () => {
    const out = {};
    for (const m of OP) {
      const x = rows[m.id];
      const number = x.num.value.replace(/[^0-9]/g, "");
      if (isBank(m.id)) {
        const v = k => clean(x.bankF[k].value, 80);
        if (x.on.checked && (!/^[0-9]{6,20}$/.test(number) || !v("bankName") || !v("accountName"))) {
          msg.textContent = "For Bank, type the bank name, account name and account number."; return;
        }
        out[m.id] = { on: x.on.checked, number, bankName: v("bankName"), accountName: v("accountName"), branch: v("branch"),
          routing: x.bankF.routing.value.replace(/[^0-9]/g, "").slice(0, 12), qr: x.had && !x.rm.checked };
        continue;
      }
      if (x.on.checked && !/^01[0-9]{9,10}$/.test(number)) { msg.textContent = "Type a correct " + m.name + " number (starts with 01)."; return; }
      out[m.id] = { on: x.on.checked, number, type: x.ty.value, qr: x.had && !x.rm.checked };
    }
    save.disabled = true;
    try {
      for (const m of OP) {
        const x = rows[m.id];
        const f = x.qf.files && x.qf.files[0];
        if (f) {
          let d;
          try { d = await qrPicture(f); }
          catch (e) { msg.textContent = "The " + m.name + " QR picture could not be used. Try another."; save.disabled = false; return; }
          await setDoc(doc(db, "appSettings", "opqr_" + m.id), { data: d, updatedAt: serverTimestamp() });
          qrCache[m.id] = d;
          out[m.id].qr = true;
        } else if (x.had && x.rm.checked) {
          await deleteDoc(doc(db, "appSettings", "opqr_" + m.id));
          qrCache[m.id] = "";
        }
      }
      await setDoc(doc(db, "appSettings", "onlinePay"), { methods: out, onlyDue: onlyDue.checked, note: clean(note.value, 120),
        updatedAt: serverTimestamp(), updatedBy: auth.currentUser.uid });
      logActivity("payments", "Changed online payment numbers", { collection: "appSettings", docId: "onlinePay" });
      close();
      openAdmin();
    } catch (e) { msg.textContent = "Not saved: " + e.message; save.disabled = false; }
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
