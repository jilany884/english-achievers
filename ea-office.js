// =====================================================
// ENGLISH ACHIEVERS – OFFICE PAGES
//   adminEnquiries  people who asked about a course (Admin only)
//   Fee reminders   a tab inside Payments (ea-payments.js calls drawReminders)
// Data: enquiries/{id} = { name, phone, course, source, callOn, note, state, ... }
//         state: open | admitted | lost
//       appSettings/feeReminder = { before, day, late }  (what is sent by itself)
//       feeReminders/{uid} = { askedAt, askedBy } from "Send now",
//         { lastAt, lastKind } written by the sender (notify-job/send.mjs)
// =====================================================
import { auth, db, doc, getDoc, setDoc, updateDoc, collection, getDocs, query, where, onAuthStateChanged, serverTimestamp, logActivity } from "./firebase.js";
import * as U from "./ea-ui.js";

let me = null;
const isAdmin = () => !!me && me.role === "admin";
const COURSES = { academic: "IELTS Academic", general: "IELTS General", spoken: "Spoken English" };
const SHORT = [["academic", "Academic"], ["general", "General"], ["spoken", "Spoken"]];
const SOURCES = [["facebook", "Facebook"], ["friend", "Friend"], ["walkin", "Walked in"], ["other", "Other"]];
const rows = s => { const a = []; s.forEach(d => a.push({ ...d.data(), id: d.id })); return a; };

// =====================================
// ENQUIRIES
// =====================================
let tab = "call";
// for the Admin home: { today } = people to call today or before
export async function enquiryCount() {
  const l = rows(await getDocs(query(collection(db, "enquiries"), where("state", "==", "open"))));
  return { today: l.filter(x => !x.callOn || x.callOn <= U.today()).length, open: l.length };
}
async function openEnquiries() {
  const root = U.page("Enquiries", { label: "New", onClick: () => form(null) });
  U.empty(U.card(root), "Loading…");
  let all;
  try { all = rows(await getDocs(collection(db, "enquiries"))); }
  catch (e) {
    if (U.showing(root)) { root.innerHTML = ""; U.empty(U.card(root), /permission/i.test(e.message) ? "The new Firebase rules are not published yet." : "Could not load: " + e.message); }
    return;
  }
  if (U.showing(root)) drawEnquiries(root, all);
}
function drawEnquiries(root, all) {
  root.innerHTML = "";
  const t = U.today(), month = t.slice(0, 7);
  const open = all.filter(x => x.state === "open").sort((a, b) => String(a.callOn || "").localeCompare(String(b.callOn || "")));
  const now = open.filter(x => !x.callOn || x.callOn <= t), later = open.filter(x => x.callOn > t);
  const mine = all.filter(x => { const m = U.ms(x.createdAt); return m && U.ymd(new Date(m)).slice(0, 7) === month; });
  U.stats(root, [[now.length, "Call today", now.length > 0], [mine.length, "This month"], [mine.filter(x => x.state === "admitted").length, "Admitted"]]);
  U.chips(root, [["call", "To call", now.length], ["all", "All"], ["admitted", "Admitted"], ["lost", "Not coming"]], tab, k => { tab = k; draw(); });
  const s = U.add(root, "input", null, "ux-s");
  s.type = "search";
  s.placeholder = "Name or phone";
  s.setAttribute("aria-label", "Search by name or phone");
  s.addEventListener("input", draw);
  const box = U.add(root, "div", null, "ux");
  const line = x => [COURSES[x.course] || "", x.note];
  const change = async (x, d, text) => {
    try {
      await updateDoc(doc(db, "enquiries", x.id), { ...d, updatedAt: serverTimestamp() });
      Object.assign(x, d);
      logActivity("students", text + ": " + x.name, { collection: "enquiries", docId: x.id });
      if (U.showing(root)) drawEnquiries(root, all);
    } catch (e) { alert("Not saved: " + e.message); }
  };
  function full(c, x) {
    const r = U.add(c, "div", null, "ah-ap");
    const top = U.row(r, { title: x.name, big: true, lines: line(x), onClick: () => form(x), plain: true });
    const n = x.callOn ? -U.daysTo(x.callOn) : 0;
    U.pill(top, n > 0 ? U.many(n, "day") + " late" : "Today", n > 0 ? "r" : "y");
    const b = U.add(r, "div", null, "ah-bts");
    U.callButtons(b, x.phone);
    U.btn(b, "Admit", async () => {
      if (await eaConfirm("Mark " + x.name + " as admitted?\nThen make the login in Students, New student.")) change(x, { state: "admitted" }, "Enquiry admitted");
    }, true);
  }
  function draw() {
    box.innerHTML = "";
    const q = s.value.trim().toLowerCase();
    const hit = l => !q ? l : l.filter(x => ((x.name || "") + " " + (x.phone || "")).toLowerCase().includes(q));
    const small = (l, none) => {
      const c = U.list(box);
      if (!l.length) U.empty(c, none);
      l.forEach(x => U.row(c, { title: x.name, lines: [(COURSES[x.course] || "") + (x.state === "open" && x.callOn ? ", call on " + U.shortDay(x.callOn) : x.state === "admitted" ? ", admitted" : x.state === "lost" ? ", not coming" : ""), x.note], onClick: () => form(x) }));
    };
    if (tab === "call") {
      U.h(box, "Call today");
      const c = U.list(box, "ux-people"), l = hit(now);
      if (!l.length) U.empty(c, q ? "Nobody found." : all.length ? "Nobody to call today." : "No enquiry yet. Press New when someone asks about a course.");
      l.forEach(x => full(c, x));
      if (hit(later).length) { U.h(box, "Later"); small(hit(later)); }
      if (mine.length) {
        U.h(box, "Where people come from this month");
        U.bars(U.card(box), SOURCES.map(([k, n]) => [n, mine.filter(x => x.source === k).length]).filter(x => x[1]).sort((a, b) => b[1] - a[1]), n => n + (n === 1 ? " person" : " people"));
      }
    } else small(hit(all.filter(x => tab === "all" || x.state === tab)).sort((a, b) => U.ms(b.createdAt) - U.ms(a.createdAt)), "Nobody here.");
  }
  draw();
}

function form(x) {
  const root = U.page(x ? "Enquiry" : "New enquiry");
  const c = U.card(root);
  const name = U.field(c, "Name", "text", x && x.name, { maxLength: 60, autocomplete: "off" });
  const phone = U.field(c, "Phone", "tel", x && x.phone, { maxLength: 20, autocomplete: "off" });
  let course = x ? x.course : "academic", source = x ? x.source : "facebook";
  const g1 = U.add(c, "div", null, "ux-f");
  U.add(g1, "b", "Course");
  U.chips(g1, SHORT, course, k => { course = k; }, "wrap");
  const g2 = U.add(c, "div", null, "ux-f");
  U.add(g2, "b", "How did they find us?");
  U.chips(g2, SOURCES, source, k => { source = k; }, "wrap");
  const tomorrow = U.ymd(new Date(Date.now() + 864e5));
  const call = U.field(c, "Call again on", "date", x ? x.callOn : tomorrow);
  const note = U.field(c, "Note", "area", x && x.note, { maxLength: 300, placeholder: "For example: wants an evening batch" });
  const msg = U.add(c, "p", "", "ux-msg");
  msg.hidden = true;
  const b = U.add(c, "div", null, "ah-bts");
  const save = async (k, extra) => {
    const d = { name: U.clean(name.value, 60), phone: U.clean(phone.value, 20), course, source, callOn: call.value || "", note: U.clean(note.value, 300), ...(extra || {}) };
    const err = d.name.length < 2 ? "Type the name." : d.phone.replace(/[^0-9]/g, "").length < 8 ? "Type a phone number." : "";
    if (err) { msg.hidden = false; msg.textContent = err; return; }
    k.disabled = true;
    try {
      if (x) await updateDoc(doc(db, "enquiries", x.id), { ...d, updatedAt: serverTimestamp() });
      else await setDoc(doc(collection(db, "enquiries")), { ...d, state: "open", by: me.uid, createdAt: serverTimestamp(), updatedAt: serverTimestamp() });
      openEnquiries();
    } catch (e) { msg.hidden = false; msg.textContent = "Not saved: " + e.message; k.disabled = false; }
  };
  U.btn(b, "Cancel", openEnquiries);
  U.btn(b, "Save", k => save(k), true);
  if (x) {
    const b2 = U.add(root, "div", null, "ah-bts");
    U.callButtons(b2, x.phone);
    if (x.state === "open") {
      U.btn(b2, "Not coming", k => save(k, { state: "lost" }));
      U.btn(b2, "Admit", k => save(k, { state: "admitted" }), true);
    } else U.btn(b2, "Call again", k => save(k, { state: "open", callOn: call.value >= U.today() ? call.value : U.today() }), true);
  }
  if (!x) name.focus();
}

// =====================================
// FEE REMINDERS (tab in Payments; students = the list of ea-payments.js)
// =====================================
const DEFAULT = { before: false, day: false, late: false };
export async function drawReminders(body, students) {
  const root = U.add(body, "div", null, "ux");
  U.empty(U.card(root), "Loading…");
  const [set, sent] = await Promise.all([
    getDoc(doc(db, "appSettings", "feeReminder")).then(s => ({ ...DEFAULT, ...(s.exists() ? s.data() : {}) })).catch(() => ({ ...DEFAULT })),
    getDocs(collection(db, "feeReminders")).then(s => { const o = {}; s.forEach(d => { o[d.id] = d.data(); }); return o; }).catch(() => null)
  ]);
  if (!U.showing(root)) return;
  root.innerHTML = "";
  const owe = students.filter(s => s.fee && s.due > 0 && s.status === "active");
  const dated = owe.filter(s => s.fee.dueDate).map(s => ({ ...s, n: U.daysTo(s.fee.dueDate) })).sort((a, b) => a.n - b.n);
  const late = dated.filter(s => s.n < 0), soon = dated.filter(s => s.n >= 0 && s.n <= 7), none = owe.length - dated.length;
  U.stats(root, [[soon.length, "Due in 7 days"], [late.length, "Late", late.length > 0], [U.money(dated.reduce((n, s) => n + s.due, 0)), "Still due"]]);
  U.h(root, "Send by itself");
  const c = U.list(root);
  [["before", "blue", "3 days before", "Between 10 and 12 in the morning"], ["day", "gold", "On the day", "Between 10 and 12 in the morning"], ["late", "red", "When it is late", "After 1, 4, 7 and 10 days"]]
    .forEach(([k, tone, title, l]) => {
      const r = U.row(c, { icon: "clock", tone, title, lines: [l] });
      const sw = U.toggle(r, set[k], title, async v => {
        await setDoc(doc(db, "appSettings", "feeReminder"), { [k]: v, updatedAt: serverTimestamp() }, { merge: true });
        logActivity("payments", "Fee reminder " + title.toLowerCase() + (v ? " turned on" : " turned off"), {});
      });
      if (!isAdmin()) sw.disabled = true;
    });
  U.add(root, "p", (isAdmin() ? "" : "Only the Admin can turn these on or off. ") + "Only students with a Pay by date get reminders. They stop when the fee is paid." +
    (none ? " " + U.many(none, "student") + " with due " + (none === 1 ? "has" : "have") + " no Pay by date." : ""), "ux-note");
  const people = (title, l, text) => {
    if (!l.length) return;
    U.h(root, title);
    const box = U.list(root);
    l.forEach(s => {
      const f = sent && sent[s.uid], asked = f && U.ms(f.askedAt), last = f && U.ms(f.lastAt);
      const waiting = asked && asked > (last || 0) && Date.now() - asked < 3 * 36e5;
      const r = U.row(box, { title: s.name, lines: [U.money(s.due) + ", " + text(s), last ? "Last reminder " + new Date(last).toLocaleDateString("en-GB", { weekday: "long", day: "numeric", month: "long" }).replace(",", "") : "No reminder yet"] });
      if (waiting) return void U.pill(r, "Sending soon", "g");
      if (last && U.ymd(new Date(last)) === U.today()) return void U.pill(r, "Sent today", "g");
      const b = U.btn(r, "Send now", async () => {
        b.disabled = true;
        try {
          await setDoc(doc(db, "feeReminders", s.uid), { uid: s.uid, askedAt: serverTimestamp(), askedBy: me ? me.uid : auth.currentUser.uid }, { merge: true });
          b.remove();
          U.pill(r, "Sending soon", "g");
        } catch (e) { b.disabled = false; alert(/permission/i.test(e.message) ? "The new Firebase rules are not published yet." : "Not sent: " + e.message); }
      });
      b.style.flex = "none";
    });
  };
  people("Late", late, s => "late by " + U.many(-s.n, "day"));
  people("Due soon", soon, s => s.n === 0 ? "due today" : "by " + U.shortDay(s.fee.dueDate));
  if (!late.length && !soon.length) U.empty(U.card(root), "No fee is late or due in the next 7 days.");
}

// =====================================
// START
// =====================================
onAuthStateChanged(auth, async u => {
  me = null;
  if (!u) return;
  try {
    const s = await getDoc(doc(db, "users", u.uid));
    if (s.exists() && s.data().status === "active") me = { ...s.data(), uid: u.uid };
  } catch (e) { console.error("Office pages:", e); }
});
window.addEventListener("click", e => {
  const b = isAdmin() && e.target.closest && e.target.closest("[data-page]");
  if (!b || b.dataset.page !== "adminEnquiries") return;
  e.preventDefault();
  e.stopImmediatePropagation();
  tab = "call";
  openEnquiries().catch(x => console.error("Enquiries:", x));
}, true);
