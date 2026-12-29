// =====================================================
// ENGLISH ACHIEVERS – STUDENTS WHO NEED HELP
//   teacherCare  Teacher: own batches      adminCare  Admin: every batch
// A name comes here when a student
//   - missed the last 2 (or more) classes. A class counts only when someone
//     was marked in it, so a day without attendance never blames anybody;
//   - did not give 2 or more homework of the last 30 days;
//   - got a band lower by 1 or more than the test before (last 3 weeks);
//   - did no practice or homework for 10 days.
// "Talked" keeps the name out of the list for 7 days.
// Data: studentCare/{uid} = { uid, batchId, note, by, byName, at }
// =====================================================
import { FEATURES } from "./ea-features.js";
import { auth, db, doc, getDoc, setDoc, collection, getDocs, query, where, onAuthStateChanged, serverTimestamp, logActivity } from "./firebase.js";
import { batchSchedule } from "./classes.js";
import { listeningBand } from "./listening.js";
import { readingBand } from "./reading.js";
import * as U from "./ea-ui.js";

const DAY = 864e5, HIDE_DAYS = 7;
let me = null;
const batchIds = p => (Array.isArray(p.assignedBatches) ? p.assignedBatches : []).map(x => typeof x === "string" ? x : x && x.id).filter(Boolean);
const rows = s => { const a = []; if (s) s.forEach(d => a.push({ ...d.data(), id: d.id })); return a; };
const safe = p => p.catch(e => { console.warn("Need help:", e.message); return null; });

// ---------- the band of one full test (a single part is too short to compare)
function bandOf(a, course) {
  if (a.skill === "listening" || a.skill === "reading") {
    try {
      const j = JSON.parse(a.answerText || "{}");
      if (j.correct == null || !(Number(j.total) >= 30)) return null;
      return a.skill === "listening" ? listeningBand(Number(j.correct), Number(j.total)) : readingBand(Number(j.correct), Number(j.total), course);
    } catch (e) { return null; }
  }
  return a.status === "reviewed" && typeof a.score === "number" ? a.score : null;
}

// ---------- why a student is in the list (also used by the tests)
// x: { student, classes: [dates of finished classes with attendance], here: Set(dates), leave: Set(dates of approved leave), homework, given: Set(ids), attempts, lastWork, now }
export function reasons(x) {
  const out = [], s = x.student;
  const joined = Math.max(U.ms(s.batchSince), U.ms(s.createdAt));
  let miss = 0;
  for (const d of x.classes.slice().sort().reverse()) {
    if (new Date(d + "T23:59").getTime() < joined || x.here.has(d)) break;
    if (x.leave && x.leave.has(d)) continue;
    miss++;
  }
  if (miss >= 2) out.push(["Missed " + miss + " classes in a row", "r"]);
  const hw = x.homework.filter(a => U.ms(a.dueDate + "T23:59:59") > joined && !x.given.has(a.id)).length;
  if (hw >= 2) out.push([hw + " homework not given", "y"]);
  ["listening", "reading", "writing", "speaking"].forEach(k => {
    const l = x.attempts.filter(a => a.skill === k).map(a => ({ t: U.ms(a.submittedAt), b: bandOf(a, s.ieltsModule) }))
      .filter(a => a.b != null).sort((a, b) => b.t - a.t);
    if (l.length > 1 && l[0].t > x.now - 21 * DAY && l[1].b - l[0].b >= 1)
      out.push([k[0].toUpperCase() + k.slice(1) + " went from " + l[1].b.toFixed(1) + " to " + l[0].b.toFixed(1), "r"]);
  });
  const last = Math.max(x.lastWork || 0, joined);
  if (last) {
    const n = Math.floor((x.now - last) / DAY);
    if (n >= 10) out.push([x.lastWork ? "No practice for " + n + " days" : x.window && n > x.window ? "No practice for over " + x.window + " days" : "No practice yet", "y"]);
  }
  return out;
}

// ---------- data
async function load() {
  const admin = me.role === "admin", now = Date.now();
  const from = n => U.ymd(new Date(now - n * DAY));
  let batches, students, care, attend, hw, subs, atts, leaves = [];
  if (admin) {
    const since = new Date(now - 45 * DAY);
    [batches, students, care, attend, hw, subs, atts] = (await Promise.all([
      getDocs(collection(db, "batches")), getDocs(query(collection(db, "users"), where("role", "==", "student"))),
      safe(getDocs(collection(db, "studentCare"))),
      getDocs(query(collection(db, "classAttendance"), where("date", ">=", from(35)))),
      getDocs(query(collection(db, "assignments"), where("dueDate", ">=", from(30)))),
      getDocs(query(collection(db, "submissions"), where("submittedAt", ">=", since))),
      getDocs(query(collection(db, "practiceAttempts"), where("submittedAt", ">=", since)))
    ])).map(rows);
  } else {
    const ids = batchIds(me);
    const by = (col, extra) => Promise.all(ids.map(id => {
      const p = getDocs(query(collection(db, col), where("batchId", "==", id), ...(extra || [])));
      return col === "studentCare" ? safe(p) : p;             // a list that did not load must never look like "nothing done"
    })).then(l => l.flatMap(rows));
    [batches, students, care, attend, hw, subs, atts] = await Promise.all([
      Promise.all(ids.map(id => getDoc(doc(db, "batches", id)))).then(l => l.filter(b => b && b.exists()).map(b => ({ ...b.data(), id: b.id }))),
      by("users", [where("role", "==", "student")]), by("studentCare"), by("classAttendance"), by("assignments"), by("submissions"), by("practiceAttempts")
    ]);
  }
  // approved leave is not a missed class (without the new rules: no leave)
  const ok = where("state", "==", "approved");
  if (FEATURES.leave) leaves = admin ? rows(await safe(getDocs(query(collection(db, "leaveRequests"), ok))))
    : (await Promise.all(batchIds(me).map(id => safe(getDocs(query(collection(db, "leaveRequests"), where("batchId", "==", id), ok)))))).flatMap(rows);
  const list = [], names = {};
  const today = U.today();
  for (const b of batches) {
    if (b.mockOnly || b.status === "inactive" || b.status === "archived") continue;
    const sched = await batchSchedule(b).catch(() => null);
    if (sched && sched.classes.length && sched.done >= sched.total) continue;      // the course is over
    names[b.id] = b.name || "Batch";
    const marks = attend.filter(a => a.batchId === b.id && a.present !== false);
    const marked = new Set(marks.map(a => a.date));
    const classes = sched ? sched.classes.filter(c => !c.cancelled && c.endMs < now && marked.has(c.date)).map(c => c.date) : [];
    const homework = hw.filter(a => a.batchId === b.id && typeof a.dueDate === "string" && a.dueDate >= from(30) && a.dueDate < today);
    students.filter(s => s.batchId === b.id && s.role === "student" && s.status === "active").forEach(s => {
      const own = subs.filter(x => x.studentId === s.id), a = atts.filter(x => x.studentId === s.id);
      list.push({ s, batch: names[b.id], batchId: b.id, care: care.find(c => c.id === s.id),
        why: reasons({ student: s, classes, here: new Set(marks.filter(m => m.uid === s.id).map(m => m.date)), homework,
          leave: new Set(classes.filter(d => leaves.some(l => l.uid === s.id && l.from <= d && d <= l.to))),
          given: new Set(own.map(x => x.assignmentId)), attempts: a, now, window: admin ? 45 : 0,
          lastWork: Math.max(0, ...own.map(x => U.ms(x.submittedAt)), ...a.map(x => U.ms(x.submittedAt))) }) });
    });
  }
  list.sort((a, b) => b.why.filter(w => w[1] === "r").length - a.why.filter(w => w[1] === "r").length || b.why.length - a.why.length || (a.s.name || "").localeCompare(b.s.name || ""));
  return { list, names };
}

// ---------- page
let pick = "";
async function open() {
  const root = U.page("Need help");
  U.empty(U.card(root), "Checking classes, homework and bands…");
  let D;
  try { D = await load(); }
  catch (e) { if (U.showing(root)) { root.innerHTML = ""; U.empty(U.card(root), "Could not load: " + e.message); } return; }
  if (U.showing(root)) draw(root, D);
}
function draw(root, D) {
  root.innerHTML = "";
  if (!D.names[pick]) pick = "";
  const talked = x => x.care && Date.now() - U.ms(x.care.at) < HIDE_DAYS * DAY;
  const need = D.list.filter(x => x.why.length && !talked(x)), done = D.list.filter(talked);
  U.stats(root, [[need.length, "Need help", need.length > 0], [done.length, "Talked this week"], [D.list.length - need.length - done.length, "Doing well"]]);
  const ids = Object.keys(D.names);
  const count = id => need.filter(x => !id || x.batchId === id).length;
  if (ids.length > 1) U.chips(root, [["", "All", count("")], ...ids.map(id => [id, D.names[id], count(id)])], pick, k => { pick = k; people(); });
  const box = U.add(root, "div");
  function people() {
    box.innerHTML = "";
    const l = need.filter(x => !pick || x.batchId === pick);
    const c = U.list(box, "ux-people");
    if (!l.length) U.empty(c, D.list.length ? "Nobody needs help right now." : "No active students in your batches.");
    l.forEach(x => {
      const r = U.add(c, "div", null, "ah-ap");
      U.row(r, { title: x.s.name || x.s.email || "Student", big: true, lines: [x.batch] });
      const t = U.add(r, "div", null, "ux-tags");
      x.why.forEach(w => U.pill(t, w[0], w[1]));
      const b = U.add(r, "div", null, "ah-bts");
      U.callButtons(b, x.s.phone);
      U.btn(b, "Talked", () => { b.hidden = true; b.style.display = "none"; ask(r, x, () => { b.hidden = false; b.style.display = ""; }); }, true);
      if (!x.s.phone) U.add(r, "small", "No phone number in the profile").style.marginTop = "8px";
    });
  }
  people();
  function ask(r, x, cancel) {
    const f = U.add(r, "div");
    const note = U.field(f, "What did the student say?", "text", "", { maxLength: 200, placeholder: "For example: he was sick" });
    const msg = U.add(f, "p", "", "ux-msg");
    msg.hidden = true;
    const b = U.add(f, "div", null, "ah-bts");
    U.btn(b, "Cancel", () => { f.remove(); cancel(); });
    U.btn(b, "Save", async k => {
      k.disabled = true;
      const d = { uid: x.s.id, batchId: x.batchId, note: U.clean(note.value, 200), by: me.uid, byName: U.clean(me.name || "Teacher", 60), at: serverTimestamp() };
      try {
        await setDoc(doc(db, "studentCare", x.s.id), d);
        logActivity("students", "Talked with " + (x.s.name || "a student") + (d.note ? ": " + d.note : ""), { collection: "studentCare", docId: x.s.id });
        x.care = { ...d, at: Date.now() };
        if (U.showing(root)) draw(root, D);
      } catch (e) { msg.hidden = false; msg.textContent = "Not saved: " + e.message; k.disabled = false; }
    }, true);
    note.focus();
  }
  if (done.length) {
    U.h(root, "Talked this week");
    const c = U.list(root);
    done.sort((a, b) => U.ms(b.care.at) - U.ms(a.care.at)).forEach(x => {
      const day = new Date(U.ms(x.care.at)).toLocaleDateString("en-GB", { weekday: "long" });
      U.pill(U.row(c, { title: x.s.name || "Student", lines: [(x.care.byName || "Teacher") + " on " + day + (x.care.note ? ": " + x.care.note : "")] }), "Done", "g");
    });
  }
  U.h(root, "When a name comes here");
  const w = U.list(root);
  [["calendar", "blue", "Missed 2 classes in a row", "Only classes where attendance was taken"], ["clipboard", "gold", "2 homework not given", "In the last 30 days"],
    ["bars", "red", "Band went down by 1 or more", "Between the last two full tests"], ["pen", "violet", "No practice for 10 days", ""]]
    .forEach(([i, tone, title, l]) => U.row(w, { icon: i, tone, title, lines: [l] }));
}

// ---------- start
onAuthStateChanged(auth, async u => {
  me = null;
  if (!u) return;
  try {
    const s = await getDoc(doc(db, "users", u.uid));
    const p = s.exists() ? s.data() : null;
    if (p && p.status === "active" && (p.role === "admin" || p.role === "teacher")) me = { ...p, uid: u.uid };
  } catch (e) { console.error("Need help:", e); }
});
window.addEventListener("click", e => {
  const b = me && e.target.closest && e.target.closest("[data-page]");
  if (!b || b.dataset.page !== (me.role === "admin" ? "adminCare" : "teacherCare")) return;
  e.preventDefault();
  e.stopImmediatePropagation();
  open().catch(x => console.error("Need help:", x));
}, true);
