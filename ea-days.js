// =====================================================
// ENGLISH ACHIEVERS – HOLIDAYS AND STUDENT LEAVE
//   adminHolidays   Admin: days with no class, for all batches or some
//   Leave is optional: on or off in ea-features.js
//   myLeave         Student: ask for leave
//   teacherLeave    Teacher: requests of own batches (Admin: adminLeave, all)
// Data: holidays/{id} = { name, from, to, batchIds: ["ALL"] or [ids], by, createdAt }
//         classes.js leaves these days out of every routine by itself
//       leaveRequests/{uid_YYYY-MM-DD_1..3} = { uid, name, batchId, from, to, reason,
//         note, at, state: open | approved | refused, by, byName, decidedAt }
// =====================================================
import { FEATURES } from "./ea-features.js";
import { auth, db, doc, getDoc, setDoc, updateDoc, deleteDoc, collection, getDocs, query, where, onAuthStateChanged, serverTimestamp, logActivity } from "./firebase.js";
import * as U from "./ea-ui.js";
import { buildSchedule, loadHolidays, holidaysOf } from "./classes.js";

let me = null;
const batchIds = p => (Array.isArray(p.assignedBatches) ? p.assignedBatches : []).map(x => typeof x === "string" ? x : x && x.id).filter(Boolean);
const rows = s => { const a = []; s.forEach(d => a.push({ ...d.data(), id: d.id })); return a; };
const problem = e => /permission/i.test(e.message) ? "This is not allowed. The new Firebase rules may not be published yet." : "Something went wrong: " + e.message;
const isDate = d => /^\d{4}-\d{2}-\d{2}$/.test(d || "");
// "24 December", "24 to 26 December", "30 December to 2 January"
export function span(a, b) {
  if (a === b || !b) return U.shortDay(a);
  return a.slice(0, 7) === b.slice(0, 7) ? Number(a.slice(8)) + " to " + U.shortDay(b) : U.shortDay(a) + " to " + U.shortDay(b);
}
const length = (a, b) => Math.round((new Date(b + "T00:00") - new Date(a + "T00:00")) / 864e5) + 1;
function css() {
  U.css();
  if (U.$("dyCss")) return;
  const s = document.createElement("style");
  s.id = "dyCss";
  s.textContent = `.dy-2{display:grid;grid-template-columns:minmax(0,1fr) minmax(0,1fr);gap:12px}
.ux .ux-cp[hidden],.ux .ah-c[hidden]{display:none!important}
.dy-n{font-size:15.5px;line-height:1.45;margin:0 0 12px;white-space:pre-wrap;overflow-wrap:anywhere}`;
  document.head.appendChild(s);
}
function twoDates(c, from, to) {
  const g = U.add(c, "div", null, "dy-2"), t = U.today();
  const a = U.field(g, "From", "date", from, { min: t }), b = U.field(g, "To", "date", to, { min: t });
  a.addEventListener("change", () => { if (a.value) { b.min = a.value; if (!b.value || b.value < a.value) b.value = a.value; a.dispatchEvent(new Event("dates")); } });
  b.addEventListener("change", () => a.dispatchEvent(new Event("dates")));
  return [a, b];
}
function dateFault(a, b, max) {
  if (!isDate(a) || !isDate(b)) return "Choose both dates.";
  if (a < U.today()) return "The first day has already passed.";
  if (b < a) return "The last day is before the first day.";
  if (length(a, b) > max) return "That is more than " + max + " days.";
  return "";
}

// =====================================
// HOLIDAYS (Admin)
// =====================================
async function openHolidays() {
  css();
  const root = U.page("Holidays");
  U.empty(U.card(root), "Loading…");
  let hol, batches, changes;
  try {
    [hol, batches, changes] = (await Promise.all([getDocs(collection(db, "holidays")), getDocs(collection(db, "batches")), getDocs(collection(db, "classChanges"))])).map(rows);
  } catch (e) { if (U.showing(root)) { root.innerHTML = ""; U.empty(U.card(root), problem(e)); } return; }
  batches = batches.filter(b => b.status !== "inactive" && b.status !== "archived" && !b.mockOnly).sort((a, b) => (a.name || "").localeCompare(b.name || ""));
  if (U.showing(root)) drawHolidays(root, hol, batches, changes);
}
function drawHolidays(root, hol, batches, changes) {
  root.innerHTML = "";
  const names = {};
  batches.forEach(b => { names[b.id] = b.name || "Batch"; });
  const c = U.card(root);
  const name = U.field(c, "Name", "text", "", { maxLength: 60, placeholder: "For example: Eid holiday", autocomplete: "off" });
  const [from, to] = twoDates(c, "", "");
  let who = "ALL";
  const picked = new Set();
  U.add(U.add(c, "div", null, "ux-f"), "b", "For").parentElement.style.marginBottom = "0";
  U.chips(c, [["ALL", "All batches"], ["some", "Choose batches"]], who, k => { who = k; list.hidden = k === "ALL"; count(); }, "wrap");
  const list = U.add(c, "div", null, "ux-cp wrap");
  list.style.marginTop = "10px";
  list.hidden = true;
  batches.forEach(b => {
    const x = U.add(list, "button", names[b.id]);
    x.type = "button";
    x.setAttribute("aria-pressed", "false");
    x.addEventListener("click", () => {
      const on = !picked.has(b.id);
      if (on) picked.add(b.id); else picked.delete(b.id);
      x.classList.toggle("on", on);
      x.setAttribute("aria-pressed", String(on));
      count();
    });
  });
  const info = U.list(root);
  info.hidden = true;
  const msg = U.add(root, "p", "", "ux-msg");
  msg.hidden = true;
  const ids = () => who === "ALL" ? ["ALL"] : batches.map(b => b.id).filter(id => picked.has(id));
  // classes that will be off: the routine of today, without the holidays already saved
  function lost() {
    let n = 0, inB = 0;
    if (!from.value || !to.value || to.value < from.value) return null;
    batches.filter(b => b.routine && (who === "ALL" || picked.has(b.id))).forEach(b => {
      const s = buildSchedule(b, changes.filter(x => x.batchId === b.id).concat(holidaysOf(b.id, hol)));
      const k = s ? s.classes.filter(x => !x.cancelled && !x.extra && x.date >= from.value && x.date <= to.value).length : 0;
      if (k) { n += k; inB++; }
    });
    return [n, inB];
  }
  function count() {
    const l = lost();
    info.hidden = !l;
    info.innerHTML = "";
    if (!l) return;
    U.row(info, { icon: "calendar", tone: "red", title: l[0] ? U.many(l[0], "class").replace("classs", "classes") + " will be off" : "No class is on these days", lines: [l[0] ? "In " + (l[1] === 1 ? "1 batch" : l[1] + " batches") : "Students still see the holiday"] });
    if (l[0]) U.row(info, { icon: "check", tone: "green", title: "No class is lost", lines: ["The course ends later by the same number of classes"] });
  }
  from.addEventListener("dates", count);
  U.btn(U.add(root, "div", null, "ah-bts"), "Save holiday", async b => {
    const n = U.clean(name.value, 60), bad = n.length < 2 ? "Write the name first." : dateFault(from.value, to.value, 60) || (ids().length ? "" : "Choose at least one batch.");
    msg.hidden = !bad;
    msg.textContent = bad;
    if (bad) return;
    b.disabled = true;
    const id = from.value + "_" + Math.random().toString(36).slice(2, 8);
    const d = { name: n, from: from.value, to: to.value, batchIds: ids(), by: me.uid, createdAt: serverTimestamp() };
    try {
      await setDoc(doc(db, "holidays", id), d);
      hol.push({ ...d, id, createdAt: Date.now() });
      loadHolidays(true);
      logActivity("classes", "Added holiday: " + n + ", " + span(d.from, d.to), { collection: "holidays", docId: id });
      if (U.showing(root)) drawHolidays(root, hol, batches, changes);
    } catch (e) { msg.hidden = false; msg.textContent = problem(e); b.disabled = false; }
  }, true);

  const t = U.today();
  const next = hol.filter(h => h.to >= t).sort((a, b) => a.from.localeCompare(b.from)), old = hol.filter(h => h.to < t).sort((a, b) => b.from.localeCompare(a.from));
  U.h(root, "Coming holidays");
  const nl = U.list(root);
  if (!next.length) U.empty(nl, "No holiday is set.");
  const line = h => [span(h.from, h.to) + ", " + (h.batchIds.includes("ALL") ? "all batches" : h.batchIds.map(id => names[id] || "old batch").join(", "))];
  next.forEach(h => {
    const r = U.row(nl, { icon: "calendar", tone: "blue", title: h.name, lines: line(h) });
    const x = U.btn(r, "Remove", async b => {
      if (!(await eaConfirm("Remove " + h.name + "?\nThe classes of these days come back."))) return;
      b.disabled = true;
      try {
        await deleteDoc(doc(db, "holidays", h.id));
        hol.splice(hol.indexOf(h), 1);
        loadHolidays(true);
        logActivity("classes", "Removed holiday: " + h.name, { collection: "holidays", docId: h.id });
        if (U.showing(root)) drawHolidays(root, hol, batches, changes);
      } catch (e) { alert(problem(e)); b.disabled = false; }
    });
    x.style.cssText = "flex:none;padding:0 14px;width:auto";
  });
  if (old.length) {
    U.h(root, "Finished");
    const ol = U.list(root);
    old.slice(0, 12).forEach(h => U.row(ol, { icon: "check", tone: "green", title: h.name, lines: line(h) }));
  }
}

// =====================================
// LEAVE – STUDENT
// =====================================
const REASONS = [["sick", "Sick"], ["family", "Family"], ["exam", "Exam"], ["other", "Other"]];
const word = r => (REASONS.find(x => x[0] === r) || REASONS[3])[1];
const STATE = { open: ["Waiting", "y"], approved: ["Approved", "g"], refused: ["Not approved", "r"] };
async function openMine() {
  css();
  const root = U.page("Leave");
  U.empty(U.card(root), "Loading…");
  try {
    const mine = rows(await getDocs(query(collection(db, "leaveRequests"), where("uid", "==", me.uid))));
    if (U.showing(root)) drawMine(root, mine);
  } catch (e) { if (U.showing(root)) { root.innerHTML = ""; U.empty(U.card(root), problem(e)); } }
}
function drawMine(root, mine) {
  root.innerHTML = "";
  if (!me.batchId) { U.empty(U.card(root), "You can ask for leave after the office puts you in a batch."); return; }
  const c = U.card(root);
  const [from, to] = twoDates(c, "", "");
  let why = "sick";
  U.add(U.add(c, "div", null, "ux-f"), "b", "Why").parentElement.style.marginBottom = "0";
  U.chips(c, REASONS, why, k => { why = k; }, "wrap").style.marginBottom = "14px";
  const note = U.field(c, "Write more (you can leave this empty)", "area", "", { maxLength: 300 });
  const msg = U.add(c, "p", "", "ux-msg");
  msg.hidden = true;
  U.btn(U.add(c, "div", null, "ah-bts"), "Send", async b => {
    const a = from.value, z = to.value;
    let bad = dateFault(a, z, 30);
    if (!bad && mine.some(x => x.state !== "refused" && x.from <= z && a <= x.to)) bad = "You already asked for leave on these days.";
    let n = 1;
    while (mine.some(x => x.id === me.uid + "_" + a + "_" + n)) n++;
    if (!bad && n > 3) bad = "You asked 3 times for this day. Please talk to your teacher.";
    msg.hidden = !bad;
    msg.textContent = bad;
    if (bad) return;
    b.disabled = true;
    const id = me.uid + "_" + a + "_" + n;
    const d = { uid: me.uid, name: me.name, batchId: me.batchId, from: a, to: z, reason: why, note: U.clean(note.value, 300), at: serverTimestamp(), state: "open" };
    try { await setDoc(doc(db, "leaveRequests", id), d); mine.push({ ...d, id, at: Date.now() }); if (U.showing(root)) drawMine(root, mine); }
    catch (e) { msg.hidden = false; msg.textContent = problem(e); b.disabled = false; }
  }, true);
  if (!mine.length) return;
  U.h(root, "My leave");
  const l = U.list(root);
  mine.slice().sort((a, b) => b.from.localeCompare(a.from)).slice(0, 20).forEach(x => {
    const s = STATE[x.state] || STATE.open;
    const r = U.row(l, { icon: x.state === "approved" ? "check" : "calendar", tone: x.state === "approved" ? "green" : "gold", title: span(x.from, x.to), lines: [word(x.reason) + (x.note ? ". " + x.note : "")] });
    U.pill(r, s[0], s[1]);
    if (x.state === "open") U.btn(r, "Cancel", async b => {
      b.disabled = true;
      try { await deleteDoc(doc(db, "leaveRequests", x.id)); mine.splice(mine.indexOf(x), 1); if (U.showing(root)) drawMine(root, mine); }
      catch (e) { alert(problem(e)); b.disabled = false; }
    }).style.cssText = "flex:none;padding:0 14px;width:auto";
  });
}

// =====================================
// LEAVE – TEACHER (own batches) / ADMIN (all)
// =====================================
// requests that wait and are not over yet, for the homes
export async function openLeaves(ids) {
  const on = where("state", "==", "open"), t = U.today();
  const l = !ids ? rows(await getDocs(query(collection(db, "leaveRequests"), on)))
    : (await Promise.all(ids.map(id => getDocs(query(collection(db, "leaveRequests"), where("batchId", "==", id), on)).then(rows)))).flat();
  return l.filter(x => x.to >= t).length;
}
let tab = "open";
async function openTeacher() {
  css();
  const admin = me.role === "admin", root = U.page("Leave requests");
  U.empty(U.card(root), "Loading…");
  let all;
  const names = {};
  try {
    const ids = admin ? null : batchIds(me);
    const [q, b] = await Promise.all([
      admin ? getDocs(collection(db, "leaveRequests")).then(rows) : Promise.all(ids.map(id => getDocs(query(collection(db, "leaveRequests"), where("batchId", "==", id))).then(rows))).then(l => l.flat()),
      admin ? getDocs(collection(db, "batches")).then(rows) : Promise.all(ids.map(id => getDoc(doc(db, "batches", id)).then(s => s.exists() ? { ...s.data(), id } : null).catch(() => null)))
    ]);
    all = q;
    b.filter(Boolean).forEach(x => { names[x.id] = x.name || "Batch"; });
  } catch (e) { if (U.showing(root)) { root.innerHTML = ""; U.empty(U.card(root), problem(e)); } return; }
  if (U.showing(root)) drawTeacher(root, all, names);
}
function drawTeacher(root, all, names) {
  root.innerHTML = "";
  const t = U.today();
  const wait = all.filter(x => x.state === "open").sort((a, b) => a.from.localeCompare(b.from));
  const newest = all.slice().sort((a, b) => b.from.localeCompare(a.from));
  U.chips(root, [["open", "Waiting", wait.length], ["approved", "Approved"], ["all", "All"]], tab, k => { tab = k; draw(); });
  const box = U.add(root, "div");
  async function decide(x, state, bs) {
    bs.forEach(b => { b.disabled = true; });
    const d = { state, by: me.uid, byName: U.clean(me.name || "Teacher", 60), decidedAt: serverTimestamp() };
    try { await updateDoc(doc(db, "leaveRequests", x.id), d); Object.assign(x, d, { decidedAt: Date.now() }); if (U.showing(root)) drawTeacher(root, all, names); }
    catch (e) { alert(problem(e)); bs.forEach(b => { b.disabled = false; }); }
  }
  function draw() {
    box.innerHTML = "";
    const l = tab === "open" ? wait : tab === "approved" ? newest.filter(x => x.state === "approved") : newest;
    const c = U.list(box);
    if (!l.length) U.empty(c, tab === "open" ? "No request is waiting." : "Nothing here yet.");
    l.slice(0, 80).forEach(x => {
      const r = U.add(c, "div", null, "ah-ap"), s = STATE[x.state] || STATE.open;
      const top = U.row(r, { title: x.name || "Student", big: true, lines: [(names[x.batchId] || "Old batch") + ", " + span(x.from, x.to)] });
      if (x.state !== "open") U.pill(top, s[0], s[1]);
      else if (x.to < t) U.pill(top, "Date is over", "y");
      U.add(r, "p", word(x.reason) + (x.note ? ". " + x.note : ""), "dy-n");
      if (x.state === "open") {
        const b = U.add(r, "div", null, "ah-bts"), bs = [];
        bs.push(U.btn(b, "Do not approve", () => decide(x, "refused", bs)), U.btn(b, "Approve", () => decide(x, "approved", bs), true));
      } else if (x.byName) U.add(r, "small", "By " + x.byName).style.color = "var(--mut)";
    });
    if (l.length > 80) U.empty(c, "Showing 80 of " + l.length + ".");
  }
  draw();
}

// ---------- start
onAuthStateChanged(auth, async u => {
  me = null;
  if (!u) return;
  try {
    const s = await getDoc(doc(db, "users", u.uid));
    if (s.exists() && s.data().status === "active") me = { ...s.data(), uid: u.uid };
  } catch (e) { console.error("Holidays and leave:", e); }
});
const PAGE = { student: {}, teacher: {}, admin: { adminHolidays: openHolidays } };
if (FEATURES.leave) {
  PAGE.student.myLeave = openMine;
  PAGE.teacher.teacherLeave = PAGE.admin.adminLeave = openTeacher;
  U.tile(document.querySelector('#adminDashboard [data-page="adminHolidays"]')?.parentElement, "adminLeave", "Leave requests");
}
window.addEventListener("click", e => {
  const b = me && e.target.closest && e.target.closest("[data-page]");
  const f = b && PAGE[me.role] && PAGE[me.role][b.dataset.page];
  if (!f) return;
  e.preventDefault();
  e.stopImmediatePropagation();
  tab = "open";
  f().catch(x => console.error("Holidays and leave:", x));
}, true);
