// =====================================================
// English Achievers – notification sender
// Runs on GitHub Actions every 10 minutes (see
// .github/workflows/notify.yml). It:
//   1. looks for new things since the last run
//      (homework, scores, mock results, notices, new answers,
//       new students) and for classes starting soon,
//   2. writes one notifications/{id} doc per person (the bell),
//   3. sends a phone notification to every saved push token,
//   4. deletes notifications older than 14 days (fewer reads for the bell).
// Ids are fixed per event + person, so nothing is sent twice.
// Needs the secret FIREBASE_SERVICE_ACCOUNT (the JSON key).
// =====================================================

import { appendFileSync } from "node:fs";
import { initializeApp, cert } from "firebase-admin/app";
import { getFirestore, Timestamp, FieldValue } from "firebase-admin/firestore";
import { getAuth } from "firebase-admin/auth";
import { getMessaging } from "firebase-admin/messaging";
import { sendMails, wantsMail } from "./mail.mjs";
import { checkMarks } from "./marks.mjs";

const SITE = process.env.SITE_URL || "https://app.englishachievers.com/";
const TZ_OFFSET = 6 * 3600 * 1000;           // Bangladesh, UTC+6 all year
const REMIND_MIN = 20;                       // class reminder: starts within 20 minutes
const DUE_HOUR = 18;                         // "due tomorrow" reminder after 6 pm

initializeApp({ credential: cert(JSON.parse(process.env.FIREBASE_SERVICE_ACCOUNT)) });
const db = getFirestore();

const now = Number(process.env.TEST_NOW) || Date.now();   // TEST_NOW only for testing
const ms = v => !v ? 0 : typeof v.toMillis === "function" ? v.toMillis() : v.seconds ? v.seconds * 1000 : (new Date(v).getTime() || 0);
const dhaka = t => new Date(t + TZ_OFFSET);                         // read with getUTC*
const ymd = d => d.getUTCFullYear() + "-" + String(d.getUTCMonth() + 1).padStart(2, "0") + "-" + String(d.getUTCDate()).padStart(2, "0");
const list = s => s.docs.map(d => ({ id: d.id, ...d.data() }));
const short = (s, n = 90) => { s = String(s || "").replace(/\s+/g, " ").trim(); return s.length > n ? s.slice(0, n - 1) + "…" : s; };
const first = n => String(n || "").split(" ")[0] || "A student";

let made = 0;
const log = (...a) => console.log(...a);

// ---------- people (read only when needed)
const cache = {};
async function studentsOf(batchId) {
  const k = "b_" + batchId;
  if (!cache[k]) cache[k] = list(await db.collection("users").where("batchId", "==", batchId).get())
    .filter(u => u.role === "student" && u.status === "active");
  return cache[k];
}
async function teachers() {
  if (!cache.t) cache.t = list(await db.collection("users").where("role", "==", "teacher").get()).filter(u => u.status !== "rejected");
  return cache.t;
}
const batchIdsOf = t => (Array.isArray(t.assignedBatches) ? t.assignedBatches : []).map(x => typeof x === "string" ? x : x && x.id).filter(Boolean);
async function teachersOf(batchId) { return (await teachers()).filter(t => batchIdsOf(t).includes(batchId)); }
async function admins() {
  if (!cache.a) cache.a = list(await db.collection("users").where("role", "==", "admin").get());
  return cache.a;
}

// ---------- one notification (created once; second time is skipped)
const kinds = {};       // for the log: how many of each kind, no names
async function note(id, uid, kind, title, body, page) {
  if (!uid) return;
  const ref = db.collection("notifications").doc(id.replace(/\//g, "_").slice(0, 400));
  try {
    await ref.create({ uid, kind, title, body: body || "", page: page || "dashboard", read: false, pushed: false, mail: wantsMail(id, kind), createdAt: FieldValue.serverTimestamp() });
    made++;
    kinds[kind] = (kinds[kind] || 0) + 1;
  } catch (e) {
    if (e.code !== 6) throw e;   // 6 = ALREADY_EXISTS → sent before
  }
}

// ---------- since when?
const stateRef = db.collection("appSettings").doc("notify");
const state = (await stateRef.get()).data() || {};
const since = state.lastRun
  ? Math.max(ms(state.lastRun) - 5 * 60000, now - 3 * 3600 * 1000)   // overlap a little; never more than 3 h back
  : now - 30 * 60000;                                                // very first run: only the last 30 minutes
const SINCE = Timestamp.fromMillis(since);
const newer = async (col, field) => list(await db.collection(col).where(field, ">", SINCE).get());

async function step(name, fn) {
  try { await fn(); } catch (e) { console.error(name + ":", e.message); state.err = (state.err ? state.err + " · " : "") + name + ": " + e.message; }
}

// 0. Accounts the admin asked to delete: the login and all the person's data
async function wipe(col, field, value) {
  let n = 0;
  for (;;) {
    const snap = await db.collection(col).where(field, "==", value).limit(400).get();
    if (snap.empty) return n;
    const w = db.batch();
    snap.docs.forEach(d => w.delete(d.ref));
    await w.commit();
    n += snap.size;
    if (snap.size < 400) return n;
  }
}
await step("delete accounts", async () => {
  const reqs = list(await db.collection("deleteRequests").get());
  for (const r of reqs) {
    const uid = r.uid || r.id;
    const prof = (await db.collection("users").doc(uid).get()).data() || {};
    if (prof.role === "admin") { await db.collection("deleteRequests").doc(r.id).delete(); continue; }   // never delete an admin
    try { await getAuth().deleteUser(uid); }
    catch (e) { if (e.code !== "auth/user-not-found") throw e; }
    let n = 0;
    for (const [col, field] of [["submissions", "studentId"], ["practiceAttempts", "studentId"], ["mockResults", "studentId"],
      ["speakingAudio", "studentId"], ["classAttendance", "uid"], ["videoWatch", "uid"], ["notifications", "uid"], ["pushTokens", "uid"],
      ["questions", "uid"], ["leaveRequests", "uid"], ["writingMarks", "studentId"]]) {
      n += await wipe(col, field, uid).catch(() => 0);
    }
    if (prof.role === "teacher") {                       // take the name off the batches
      for (const b of list(await db.collection("batches").get())) {
        if (b.teacherNames && b.teacherNames[uid] !== undefined) {
          await db.collection("batches").doc(b.id).update({ ["teacherNames." + uid]: FieldValue.delete() }).catch(() => {});
        }
      }
    }
    await db.collection("pendingSignups").doc(uid).delete().catch(() => {});
    await db.collection("users").doc(uid).delete();
    await db.collection("deleteRequests").doc(r.id).delete();
    log("deleted account", uid, "(" + (prof.role || "?") + ") and", n, "data item(s)");
  }
});

// 1. New homework → students of the batch
await step("homework", async () => {
  for (const a of await newer("assignments", "createdAt")) {
    if (a.status && a.status !== "active") continue;
    for (const s of await studentsOf(a.batchId)) {
      await note("asg_" + a.id + "_" + s.id, s.id, "homework", "📋 New homework: " + short(a.title, 60),
        (a.teacherName ? a.teacherName + " · " : "") + (a.dueDate ? "Due " + a.dueDate : "Open the app to see it"), "assignments");
    }
  }
});

// 2. Homework scored → the student
await step("homework score", async () => {
  for (const s of await newer("submissions", "reviewedAt")) {
    if (s.status !== "reviewed") continue;
    await note("rev_" + s.id + "_" + ms(s.reviewedAt), s.studentId, "feedback", "✅ Homework checked: " + short(s.assignmentTitle, 50),
      (typeof s.score === "number" ? "Score " + s.score + ". " : "") + short(s.feedback || "See your teacher's feedback.", 80), "results");
  }
});

// 3. Practice answer scored (Writing / Speaking) → the student
await step("practice score", async () => {
  for (const a of await newer("practiceAttempts", "reviewedAt")) {
    if (a.status !== "reviewed") continue;
    const skill = a.skill ? a.skill[0].toUpperCase() + a.skill.slice(1) : "Practice";
    await note("prv_" + a.id + "_" + ms(a.reviewedAt), a.studentId, "feedback", "✅ " + skill + " checked" + (typeof a.score === "number" ? " · Band " + a.score : ""),
      short(a.feedback || a.teacherFeedback || a.practiceTitle || "See your teacher's feedback.", 90), "myFeedback");
  }
});

// 3b. Listening / Reading: every new test is marked again with the answer key (marks.mjs).
//     Its own clock: a run that failed is made up later, so no test is missed.
await step("marks", async () => {
  const from = state.lastMarks ? ms(state.lastMarks) - 5 * 60000 : since;
  await checkMarks({ db, since: Timestamp.fromMillis(from), ms, log, tell: async (id, title, body, page) => {
    for (const a of await admins()) await note(id + "_" + a.id, a.id, "marks", title, short(body, 160), page);
  } });
  await stateRef.set({ lastMarks: Timestamp.fromMillis(now) }, { merge: true });
});

// 4. Mock test certificate published → the student
await step("mock", async () => {
  for (const r of await newer("mockResults", "publishedAt")) {
    if (!r.published) continue;
    await note("crt_" + r.id + "_" + ms(r.publishedAt), r.studentId, "mock", "🎓 Your mock test certificate is ready",
      short(r.sessionTitle || "Mock Test", 50) + (r.overall != null ? " · Overall band " + r.overall : "") + " · Tap to see it", "myCertificates");
  }
});

// 5. New notice → its batches and roles
await step("notice", async () => {
  for (const n of await newer("announcements", "createdAt")) {
    if (n.active === false) continue;
    const roles = Array.isArray(n.roles) && n.roles.length ? n.roles : ["student"];
    const all = (n.batchIds || []).includes("ALL");
    const people = [];
    if (roles.includes("student")) {
      if (all) people.push(...list(await db.collection("users").where("role", "==", "student").get()).filter(u => u.status === "active"));
      else for (const b of n.batchIds || []) people.push(...await studentsOf(b));
    }
    if (roles.includes("teacher")) {
      const t = await teachers();
      people.push(...(all ? t : t.filter(x => batchIdsOf(x).some(b => (n.batchIds || []).includes(b)))));
    }
    const seen = new Set();
    for (const p of people) {
      if (seen.has(p.id) || p.id === n.createdBy) continue;
      seen.add(p.id);
      await note("ntc_" + n.id + "_" + p.id, p.id, "notice", "📢 " + short(n.title || "New notice", 70), short(n.message, 100), "dashboard");
    }
  }
});

// 5b. Pop-ups & offers (promos.js): "Also send a phone notification" → once, on the
//     "Show from" day, to the students the pop-up is for; a new request → the Admins
await step("promo", async () => {
  const today = ymd(dhaka(now));
  const todo = list(await db.collection("promos").where("notify", "==", true).where("notified", "==", false).get());
  if (todo.length) {
    const students = list(await db.collection("users").where("role", "==", "student").get());
    for (const p of todo) {
      if (p.active === false || (p.from && p.from > today)) continue;
      if (!(p.until && p.until < today)) {
        const a = p.audience || {};
        const ids = Array.isArray(p.batchIds) ? p.batchIds : [];
        const people = students.filter(u => {
          if (p.service === "batch" && p.batchId && u.batchId === p.batchId) return false;
          if (u.status === "pending") return !!a.pending;
          if (u.status !== "active") return false;
          return !!a.active || (a.noBatch && !u.batchId) || (a.batches && u.batchId && ids.includes(u.batchId));
        });
        for (const u of people) {
          await note("promo_" + p.id + "_" + u.id, u.id, "promo", "📣 " + short(p.title || "New offer", 70),
            short([p.subtitle, p.date ? "Starts " + p.date : "", p.offer].filter(Boolean).join(" · ") || "Open the app to see it", 100), "dashboard");
        }
      }
      await db.collection("promos").doc(p.id).update({ notified: true });
    }
  }
  for (const r of await newer("promoRequests", "createdAt")) {
    for (const a of await admins()) {
      await note("prq_" + r.id + "_" + a.id, a.id, "promo", "🙋 New request: " + short(r.title || "Pop-up", 60),
        short((r.name || "A student") + (r.slot ? " · " + r.slot : ""), 100), "adminPromos");
    }
  }
});

// 5c. Online payment (ea-payments.js): a new TrxID → Admins + Payments staff;
//     approved / not approved → the student
const OP_NAMES = { bkash: "bKash", nagad: "Nagad", rocket: "Rocket", mcash: "mCash", bank: "Bank" };
await step("online pay", async () => {
  const fresh = await newer("onlinePayments", "createdAt");
  if (fresh.length) {
    const staff = list(await db.collection("users").where("role", "==", "staff").get())
      .filter(u => u.status === "active" && Array.isArray(u.permissions) && u.permissions.includes("payments"));
    const to = [...(await admins()), ...staff];
    for (const o of fresh) {
      if (o.state !== "pending") continue;
      for (const a of to) {
        await note("opn_" + o.id + "_" + ms(o.createdAt) + "_" + a.id, a.id, "payment", "💳 Online payment to check",
          short((o.name || "A student") + " · ৳" + (o.amount || 0) + " · " + (OP_NAMES[o.method] || o.method || "") + " · TrxID " + (o.trxId || ""), 100), "adminPayments");
      }
    }
  }
  for (const o of await newer("onlinePayments", "decidedAt")) {
    if (o.state === "approved") {
      await note("opd_" + o.id + "_" + ms(o.decidedAt), o.uid, "payment", "✅ Payment approved",
        short("৳" + (o.approvedAmount || o.amount || 0) + " is added. Your money receipt is in Payments.", 100), "myPayments");
    } else if (o.state === "rejected") {
      await note("opd_" + o.id + "_" + ms(o.decidedAt), o.uid, "payment", "❌ Payment not approved",
        short(o.reason || "Please check the TrxID and send again.", 100), "myPayments");
    }
  }
});

// 6. New homework answer → the teacher who gave it
await step("new answer", async () => {
  for (const s of await newer("submissions", "submittedAt")) {
    let tid = s.teacherId;
    if (!tid && s.assignmentId) { const a = await db.collection("assignments").doc(s.assignmentId).get(); tid = a.exists ? a.data().teacherId : ""; }
    await note("sub_" + s.id + "_" + ms(s.submittedAt), tid, "submit", "📥 " + first(s.studentName) + " sent homework",
      short(s.assignmentTitle, 60) + " · waiting for your score", "teacherScore");
  }
});

// 7. New Writing / Speaking practice answer → teachers of the batch
await step("new practice", async () => {
  for (const a of await newer("practiceAttempts", "submittedAt")) {
    if (a.skill !== "writing" && a.skill !== "speaking") continue;
    if (!a.batchId) continue;
    for (const t of await teachersOf(a.batchId)) {
      await note("pat_" + a.id + "_" + t.id, t.id, "submit", "📥 New " + a.skill + " answer from " + first(a.studentName),
        short(a.practiceTitle || "Practice", 60) + " · waiting for your score", "teacherScore");
    }
  }
});

// 8. New student waiting for approval → admins
await step("new student", async () => {
  for (const u of await newer("users", "createdAt")) {
    if (u.role !== "student" || u.status !== "pending") continue;
    for (const a of await admins()) {
      await note("usr_" + u.id + "_" + a.id, a.id, "student", "🧑‍🎓 New student: " + short(u.name || u.email, 50), "Waiting for your approval", "adminStudents");
    }
  }
});

// 9. Class starting soon → students and teachers of the batch
function schedule(b, changes) {           // same rules as classes.js buildSchedule
  const r = b.routine;
  if (!r || !Array.isArray(r.days) || !r.days.length || !r.startDate || !r.start) return [];
  const total = Number(r.total) || (b.ieltsModule === "spoken" ? 28 : 32);
  const byDate = {}, extras = [];
  changes.forEach(c => { if (c.type === "holiday") return; if (c.type === "extra") extras.push({ date: c.date, time: c.time || r.start }); else byDate[c.date] = c; });
  const hols = changes.filter(c => c.type === "holiday");
  const out = [];
  const d = new Date(r.startDate + "T00:00:00Z");
  for (let i = 0; i < 500 && out.filter(x => !x.cancelled).length < total + 40; i++) {
    if (r.days.includes(d.getUTCDay())) {
      const date = ymd(d), c = byDate[date];
      if (hols.some(h => h.from <= date && date <= h.to)) out.push({ date, time: r.start, cancelled: true });
      else if (c && c.type === "cancel") out.push({ date, time: r.start, cancelled: true });
      else if (c && c.type === "move") out.push({ date, time: c.time || r.start });
      else out.push({ date, time: r.start });
    }
    d.setUTCDate(d.getUTCDate() + 1);
  }
  extras.filter(x => x.date >= r.startDate).forEach(x => out.push(x));
  out.sort((a, b) => (a.date + a.time).localeCompare(b.date + b.time));
  const res = [];
  let n = 0;
  for (const c of out) { if (n >= total) break; if (!c.cancelled) { c.n = ++n; res.push(c); } }
  return res;
}
const startOf = (date, time) => Date.parse(date + "T" + time + ":00Z") - TZ_OFFSET;
const inHoliday = (h, batchId) => (h.batchIds || ["ALL"]).some(x => x === "ALL" || x === batchId);
await step("class", async () => {
  const today = ymd(dhaka(now));
  const batches = list(await db.collection("batches").get()).filter(b => b.routine && b.status !== "inactive" && b.status !== "completed");
  if (!batches.length) return;
  const changes = list(await db.collection("classChanges").where("date", "==", today).get());
  const hols = list(await db.collection("holidays").get()).map(h => ({ ...h, type: "holiday" }));
  for (const b of batches) {
    const c = schedule(b, changes.filter(x => x.batchId === b.id).concat(hols.filter(h => inHoliday(h, b.id)))).find(x => x.date === today && startOf(x.date, x.time) - now > 0 &&
      startOf(x.date, x.time) - now <= REMIND_MIN * 60000);
    if (!c) continue;
    const mins = Math.max(1, Math.round((startOf(c.date, c.time) - now) / 60000));
    const t12 = (() => { const [h, m] = c.time.split(":").map(Number); return ((h + 11) % 12 + 1) + ":" + String(m).padStart(2, "0") + (h < 12 ? " am" : " pm"); })();
    for (const s of await studentsOf(b.id)) {
      await note("cls_" + b.id + "_" + c.date + "_" + s.id, s.id, "class", "🎥 Class " + c.n + " starts in " + mins + " min",
        (b.name || "Your batch") + " · " + t12 + " · Tap to join", "dashboard");
    }
    for (const t of await teachersOf(b.id)) {
      await note("cls_" + b.id + "_" + c.date + "_" + t.id, t.id, "class", "🎥 " + (b.name || "Class") + " starts in " + mins + " min",
        "Class " + c.n + " · " + t12, "dashboard");
    }
  }
});

// 10. Homework due tomorrow, not sent yet → the student (once, in the evening)
await step("due", async () => {
  const d = dhaka(now);
  if (d.getUTCHours() < DUE_HOUR || d.getUTCHours() > 21) return;
  const tomorrow = ymd(new Date(d.getTime() + 864e5));
  for (const a of list(await db.collection("assignments").where("dueDate", "==", tomorrow).get())) {
    if (a.status && a.status !== "active") continue;
    const done = new Set(list(await db.collection("submissions").where("assignmentId", "==", a.id).get()).map(s => s.studentId));
    for (const s of await studentsOf(a.batchId)) {
      if (done.has(s.id)) continue;
      await note("due_" + a.id + "_" + s.id, s.id, "due", "⏰ Homework due tomorrow", short(a.title, 70) + " – please submit it", "assignments");
    }
  }
});

// 10b. Fee reminders (Payments > Reminders). By itself 10 am - 12 noon: 3 days
//      before the Pay by date, on the day, and 1, 4, 7 and 10 days late.
//      "Send now" is sent at the next run. A paid fee is never reminded.
await step("fee reminder", async () => {
  const tellFee = async (uid, fee, days, id) => {
    const u = (await db.collection("users").doc(uid).get()).data();
    if (!u || u.role !== "student" || u.status !== "active") return;
    const paid = list(await db.collection("payments").where("studentId", "==", uid).get()).reduce((n, p) => n + (Number(p.amount) || 0), 0);
    const due = (Number(fee.courseFee) || 0) - (Number(fee.discount) || 0) - paid;
    if (!(due > 0)) return;
    const sum = "৳" + due.toLocaleString("en-IN");
    const day = fee.dueDate ? new Date(fee.dueDate + "T00:00:00Z").toLocaleDateString("en-GB", { weekday: "long", day: "numeric", month: "long", timeZone: "UTC" }).replace(",", "") : "";
    const [title, body] = days === null ? ["Course fee", sum + " is left to pay."]
      : days > 0 ? ["Fee due in " + days + (days === 1 ? " day" : " days"), sum + " is left. Pay by " + day + "."]
      : days === 0 ? ["Your fee is due today", sum + " is left. Pay at the office or online."]
      : ["Your fee is late", sum + " was due on " + day + ". Please pay soon."];
    const before = made;
    await note(id, uid, "payment", title, body, "myPayments");
    if (made > before) await db.collection("feeReminders").doc(uid).set({ uid, lastAt: Timestamp.fromMillis(now), lastKind: days === null ? "asked" : days > 0 ? "before" : days === 0 ? "day" : "late" }, { merge: true });
  };
  const today = ymd(dhaka(now));
  const daysTo = d => Math.round((new Date(d + "T00:00:00Z") - new Date(today + "T00:00:00Z")) / 864e5);
  const isDay = d => /^\d{4}-\d{2}-\d{2}$/.test(d || "");
  const set = (await db.collection("appSettings").doc("feeReminder").get()).data() || {};
  const h = dhaka(now).getUTCHours();
  if (h >= 10 && h < 12 && (set.before || set.day || set.late)) {
    const on = n => ymd(new Date(dhaka(now).getTime() + n * 864e5));
    const dates = [...(set.before ? [on(3)] : []), ...(set.day ? [on(0)] : []), ...(set.late ? [on(-1), on(-4), on(-7), on(-10)] : [])];
    for (const f of list(await db.collection("studentFees").where("dueDate", "in", dates).get())) {
      await tellFee(f.id, f, daysTo(f.dueDate), "fee_" + f.id + "_" + f.dueDate + "_" + today);
    }
  }
  for (const r of await newer("feeReminders", "askedAt")) {
    const f = (await db.collection("studentFees").doc(r.id).get()).data();
    if (f) await tellFee(r.id, f, isDay(f.dueDate) ? daysTo(f.dueDate) : null, "feeask_" + r.id + "_" + ms(r.askedAt));
  }
});

// 10c. Ask the teacher (ea-ask.js): a new question → the teachers of the batch;
//      an answer → the student; an answer for the whole batch → the others
await step("questions", async () => {
  for (const q of await newer("questions", "at")) {
    if (q.state !== "open") continue;
    for (const t of await teachersOf(q.batchId)) await note("qst_" + q.id + "_" + t.id, t.id, "question", "Question from " + first(q.name), short(q.text, 100), "teacherAnswers");
  }
  for (const q of await newer("questions", "answeredAt")) {
    if (q.state === "answered") await note("qan_" + q.id, q.uid, "answer", (q.answeredByName || "Your teacher") + " answered your question", short(q.answer, 100), "askTeacher");
  }
  for (const b of await newer("batchAnswers", "at")) {
    for (const s of await studentsOf(b.batchId)) {
      if (!b.id.startsWith(s.id + "_")) await note("qba_" + b.id + "_" + s.id, s.id, "answer", "Your teacher answered a question", short(b.text, 100), "askTeacher");
    }
  }
});

// 10d. Holiday (ea-days.js) → students and teachers of the batches, once
const dayText = (d, w) => new Date(d + "T00:00:00Z").toLocaleDateString("en-GB", { ...(w ? { weekday: "long" } : {}), day: "numeric", month: "long", timeZone: "UTC" }).replace(",", "");
const spanText = (a, b) => a === b ? dayText(a, true) : a.slice(0, 7) === b.slice(0, 7) ? Number(a.slice(8)) + " to " + dayText(b) : dayText(a) + " to " + dayText(b);
await step("holiday", async () => {
  for (const h of await newer("holidays", "createdAt")) {
    const ids = (h.batchIds || ["ALL"]).includes("ALL") ? list(await db.collection("batches").get()).filter(b => b.status !== "inactive" && b.status !== "archived" && !b.mockOnly).map(b => b.id) : h.batchIds;
    for (const id of ids) for (const u of [...await studentsOf(id), ...await teachersOf(id)]) {
      await note("hol_" + h.id + "_" + u.id, u.id, "cancel", "Holiday: " + short(h.name, 50), spanText(h.from, h.to) + ". There is no class.", "dashboard");
    }
  }
});

// 10e. Leave: a new request → the teachers of the batch (no teacher: admins); the answer → the student
await step("leave", async () => {
  for (const l of await newer("leaveRequests", "at")) {
    if (l.state !== "open") continue;
    const ts = await teachersOf(l.batchId);
    for (const u of ts.length ? ts : await admins()) await note("lvq_" + l.id + "_" + ms(l.at) + "_" + u.id, u.id, "request", first(l.name) + " asks for leave", spanText(l.from, l.to), ts.length ? "teacherLeave" : "adminLeave");
  }
  for (const l of await newer("leaveRequests", "decidedAt")) {
    if (l.state === "open") continue;
    await note("lva_" + l.id + "_" + ms(l.decidedAt), l.uid, "answer", l.state === "approved" ? "Your leave is approved" : "Your leave is not approved", spanText(l.from, l.to) + (l.byName ? ", by " + first(l.byName) : ""), "myLeave");
  }
});

// 11. Speaking Partner report → admins
await step("partner report", async () => {
  for (const r of await newer("partnerReports", "at")) {
    for (const a of await admins()) {
      await note("prp_" + r.id + "_" + a.id, a.id, "report", "⚠️ Speaking Partner report",
        first(r.byName) + " reported " + first(r.aboutName) + ": " + short(r.reason, 40) + (r.clipChunks ? " · recording attached" : ""), "adminPartner");
    }
  }
});

// 12. Bug report from the beta button → admins
await step("beta report", async () => {
  for (const r of await newer("betaReports", "createdAt")) {
    for (const a of await admins()) {
      if (a.id === r.reporterId) continue;
      await note("bug_" + r.id + "_" + a.id, a.id, "report", "🐞 New problem report (" + (r.reporterRole || "user") + ")",
        first(r.reporterName) + ": " + short(r.message, 80), "adminBugs");
    }
  }
});

// 13. Teacher asks to change the routine → admins
await step("routine request", async () => {
  for (const r of await newer("routineRequests", "createdAt")) {
    for (const a of await admins()) {
      await note("rrq_" + r.id + "_" + a.id, a.id, "request", "🗓️ Routine change request · " + short(r.batchName, 30),
        first(r.teacherName) + ": " + short(r.text, 80), "adminClasses");
    }
  }
});

// 14. Class cancelled / moved / extra class → students of the batch + admins
const niceDate = ymdStr => { const d = new Date(ymdStr + "T00:00:00Z"); return d.toLocaleDateString("en-GB", { weekday: "short", day: "numeric", month: "short", timeZone: "UTC" }); };
const t12s = t => { if (!t) return ""; const [h, m] = t.split(":").map(Number); return ((h + 11) % 12 + 1) + ":" + String(m).padStart(2, "0") + (h < 12 ? " am" : " pm"); };
await step("class change", async () => {
  for (const c of await newer("classChanges", "createdAt")) {
    const b = await db.collection("batches").doc(c.batchId).get();
    const bn = b.exists ? b.data().name || "Your batch" : "Your batch";
    const when = niceDate(c.date);
    const why = c.reason ? " · " + short(c.reason, 50) : "";
    const [ic, title] = c.type === "cancel" ? ["cancel", "❌ Class cancelled – " + when]
      : c.type === "move" ? ["class", "🕒 Class time changed – " + when + ", " + t12s(c.time)]
      : ["class", "➕ Extra class – " + when + ", " + t12s(c.time)];
    for (const s of await studentsOf(c.batchId)) await note("chg_" + c.id + "_" + ms(c.createdAt) + "_" + s.id, s.id, ic, title, bn + why, "dashboard");
    for (const t of await teachersOf(c.batchId)) if (t.id !== c.by) await note("chg_" + c.id + "_" + ms(c.createdAt) + "_" + t.id, t.id, ic, title, bn + why, "dashboard");
    for (const a of await admins()) if (a.id !== c.by) await note("chg_" + c.id + "_" + ms(c.createdAt) + "_" + a.id, a.id, ic, title,
      bn + (c.byName ? " · by " + first(c.byName) : "") + why, "adminClasses");
  }
});

// 15. New video lessons → the students who can see them (one message per run)
await step("video", async () => {
  const vids = await newer("videoLessons", "createdAt");
  if (!vids.length) return;
  const all = list(await db.collection("users").where("role", "==", "student").get()).filter(u => u.status === "active");
  const can = (v, u) => { const a = v.audience || "all"; return a === "all" || (a === "spoken" ? u.ieltsModule === "spoken" : a === "ielts" ? u.ieltsModule !== "spoken" : a === "batches" ? (v.batchIds || []).includes(u.batchId) : true); };
  for (const u of all) {
    const mine = vids.filter(v => can(v, u));
    if (!mine.length) continue;
    await note("vid_" + mine[0].id + "_" + u.id, u.id, "video", mine.length === 1 ? "🎬 New video lesson" : "🎬 " + mine.length + " new video lessons",
      short(mine.map(v => v.title).join(" · "), 90), "videoLessons");
  }
});

// 16. Account approved → the student
await step("approved", async () => {
  for (const u of await newer("users", "statusChangedAt")) {
    if (u.role !== "student" || u.status !== "active") continue;
    await note("apv_" + u.id, u.id, "student", "🎉 Your account is approved", "Welcome to English Achievers! You can now use every part of the app.", "dashboard");
  }
});

// 17. Evening summary (once a day, 9 pm): answers waiting more than 2 days
await step("daily summary", async () => {
  const d = dhaka(now);
  if (d.getUTCHours() !== 21) return;
  const today = ymd(d);
  const old = now - 2 * 864e5;
  const waitSub = list(await db.collection("submissions").where("status", "==", "submitted").get()).filter(s => ms(s.submittedAt) < old);
  const waitPr = list(await db.collection("practiceAttempts").where("status", "==", "submitted").get())
    .filter(a => (a.skill === "writing" || a.skill === "speaking") && ms(a.submittedAt) < old);
  const pending = list(await db.collection("users").where("status", "==", "pending").get()).filter(u => u.role === "student");
  // each teacher: their own waiting answers
  const tCount = {};
  for (const s of waitSub) { if (s.teacherId) tCount[s.teacherId] = (tCount[s.teacherId] || 0) + 1; }
  for (const a of waitPr) for (const t of await teachersOf(a.batchId)) tCount[t.id] = (tCount[t.id] || 0) + 1;
  for (const [tid, n] of Object.entries(tCount)) {
    await note("dig_" + today + "_" + tid, tid, "submit", "⏳ " + n + " answer" + (n > 1 ? "s" : "") + " waiting over 2 days",
      "Students are waiting for your score. Tap to open the Score list.", "teacherScore");
  }
  const total = waitSub.length + waitPr.length;
  if (!total && !pending.length) return;
  const parts = [];
  if (total) parts.push(total + " answer" + (total > 1 ? "s" : "") + " not scored for 2+ days (" + Object.keys(tCount).length + " teacher" + (Object.keys(tCount).length === 1 ? "" : "s") + ")");
  if (pending.length) parts.push(pending.length + " student" + (pending.length > 1 ? "s" : "") + " waiting for approval");
  for (const a of await admins()) await note("dig_" + today + "_" + a.id, a.id, "summary", "📊 Today's summary", parts.join(" · "), "dashboard");
});

// =====================================
// APP HEALTH (shown on the Admin dashboard by health.js)
//  - Supabase (files) twice a day: is it reachable? Free projects
//    pause after a week without use, so this visit also keeps it awake.
//  - With the optional secret SUPABASE_SERVICE_KEY: how much file
//    space is used (free plan 1 GB); Admin is told at 80 %.
//  - New app errors (crashReports) → one note to the Admin.
// =====================================
const SUPA_URL = process.env.SUPABASE_URL || "https://jngujnogccvokneubrwx.supabase.co";
const SUPA_PUB = "sb_publishable_n1KMarjYpen3vyp6T96R3Q__UYDAVCe";     // public key, same as supabase.js
const SUPA_KEY = process.env.SUPABASE_SERVICE_KEY || "";                // secret, only in GitHub Secrets
const healthRef = db.collection("appSettings").doc("health");
const health = (await healthRef.get()).data() || {};
const supaHeaders = key => key.startsWith("sb_") ? { apikey: key } : { apikey: key, Authorization: "Bearer " + key };

async function supaFetch(path, opts = {}) {
  const ctl = new AbortController();
  const t = setTimeout(() => ctl.abort(), 20000);
  try { return await fetch(SUPA_URL + path, { ...opts, signal: ctl.signal }); }
  finally { clearTimeout(t); }
}

// every file in a bucket, folder by folder (at most `budget` list calls)
async function bucketBytes(bucket, budget) {
  let bytes = 0, files = 0;
  const todo = [""];
  while (todo.length && budget.n > 0) {
    const prefix = todo.shift();
    for (let offset = 0; budget.n > 0; offset += 1000) {
      budget.n--;
      const r = await supaFetch("/storage/v1/object/list/" + encodeURIComponent(bucket), {
        method: "POST",
        headers: { ...supaHeaders(SUPA_KEY), "Content-Type": "application/json" },
        body: JSON.stringify({ prefix, limit: 1000, offset, sortBy: { column: "name", order: "asc" } })
      });
      if (!r.ok) throw new Error("list " + bucket + ": HTTP " + r.status);
      const items = await r.json();
      for (const it of items) {
        if (it.id === null || it.id === undefined) todo.push(prefix ? prefix + "/" + it.name : it.name);   // a folder
        else { bytes += Number((it.metadata && it.metadata.size) || 0); files++; }
      }
      if (items.length < 1000) break;
    }
  }
  return { bytes, files, complete: !todo.length };
}

await step("health", async () => {
  if (now - ms(health.supaCheckedAt) < 11 * 3600 * 1000) return;   // twice a day is enough
  const upd = { supaCheckedAt: Timestamp.fromMillis(now) };
  try {
    // a paused or broken project answers 5xx (or not at all); 2xx–4xx means it is up
    const r = await supaFetch("/auth/v1/health", { headers: { apikey: SUPA_PUB } });
    upd.supaOk = r.status < 500;
    upd.supaError = upd.supaOk ? "" : "HTTP " + r.status;
    // also wake the storage function (it says "not allowed" without a login – that is fine)
    await supaFetch("/functions/v1/english-achievers-storage", {
      method: "POST", headers: { apikey: SUPA_PUB, "Content-Type": "application/json" }, body: JSON.stringify({ action: "ping" })
    }).catch(() => {});
  } catch (e) { upd.supaOk = false; upd.supaError = String(e.message || e).slice(0, 200); }

  if (SUPA_KEY && upd.supaOk) {
    try {
      const r = await supaFetch("/storage/v1/bucket", { headers: supaHeaders(SUPA_KEY) });
      if (!r.ok) throw new Error("buckets: HTTP " + r.status);
      const buckets = (await r.json()).map(b => b.id || b.name).filter(Boolean);
      const budget = { n: 400 };
      let bytes = 0, files = 0, complete = true;
      for (const b of buckets) {
        const x = await bucketBytes(b, budget);
        bytes += x.bytes; files += x.files; complete = complete && x.complete;
      }
      Object.assign(upd, { storageBytes: bytes, storageFiles: files, storageComplete: complete, storageCheckedAt: Timestamp.fromMillis(now), storageError: "" });
      if (bytes >= 0.8 * 1024 ** 3) {
        const pct = Math.round(bytes / 1024 ** 3 * 100);
        const today = ymd(dhaka(now));
        for (const a of await admins()) {
          await note("store_" + today + "_" + a.id, a.id, "summary", "📦 File storage " + pct + "% full",
            "Files use " + Math.round(bytes / 1048576) + " MB of the free 1 GB. Delete old files or move to the Pro plan.", "dashboard");
        }
      }
    } catch (e) { upd.storageError = String(e.message || e).slice(0, 200); }
  }
  await healthRef.set(upd, { merge: true });
  log("health: supabase", upd.supaOk ? "ok" : "NOT reachable (" + upd.supaError + ")", upd.storageBytes != null ? "· files " + Math.round(upd.storageBytes / 1048576) + " MB" : "");
});

// Is the website up? Two failed checks in a row (10 minutes apart) → tell the admins.
// When it works again → one more note.
// The hosting sometimes shows its own "are you a robot?" page to this checker.
// The server is up then, so it is only written in the log, not mailed – unless
// it goes on for an hour.
function otherPage(text) {
  const t = String(text || "");
  const title = ((t.match(/<title[^>]*>([^<]*)/i) || [])[1] || "").replace(/[^\p{L}\p{N} .,:'!?-]/gu, " ").replace(/\s+/g, " ").trim().slice(0, 60);
  const robot = /captcha|imunify|one moment, please|checking your browser|verify(ing)? (that )?you are|not a robot|bot (protection|verification)|security check|wsidchk|cf-chl/i.test(t);
  return { robot, why: !t.trim() ? "page is empty" : "another page: " + (title || "no title") + ", " + t.length + " letters" };
}
await step("site up", async () => {
  let ok = false, why = "", robot = false;
  for (let i = 0; i < 2 && !ok; i++) {
    const ctl = new AbortController();
    const t = setTimeout(() => ctl.abort(), 15000);
    try {
      const r = await fetch(SITE + "?uptime=" + now, { signal: ctl.signal, headers: { "Cache-Control": "no-cache" } });
      const text = r.ok ? await r.text() : "";
      ok = r.ok && /English Achievers/i.test(text);
      robot = false;
      if (!ok && r.ok) ({ robot, why } = otherPage(text));
      else if (!ok) why = "HTTP " + r.status;
    } catch (e) { robot = false; why = e.name === "AbortError" ? "no answer in 15 s" : String(e.message || e); }
    finally { clearTimeout(t); }
    if (!ok && i === 0) await new Promise(res => setTimeout(res, 5000));
  }
  const robots = robot ? (Number(health.siteRobots) || 0) + 1 : 0;
  if (robot) {
    // the site is not down: the hosting only stopped this checker. One note after an hour, at most once a day
    const upd = { siteRobots: robots, siteCheckedAt: Timestamp.fromMillis(now) };
    if (robots >= 6 && now - ms(health.siteRobotNoted) > 24 * 36e5) {
      upd.siteRobotNoted = Timestamp.fromMillis(now);
      for (const a of await admins()) {
        await note("siterobot_" + now + "_" + a.id, a.id, "summary", "Hosting is showing a robot check",
          "The website is not down. The hosting has shown its \"One moment, please\" page to our checker for an hour. Some people may see it for a few seconds. Tell the hosting company if it comes often.", "dashboard");
      }
    }
    await healthRef.set(upd, { merge: true });
    log("site: robot check page of the hosting (" + why + ", " + robots + " in a row)");
    return;
  }
  const fails = ok ? 0 : (Number(health.siteFails) || 0) + 1;
  const upd = { siteRobots: 0, siteOk: ok, siteFails: fails, siteCheckedAt: Timestamp.fromMillis(now), siteError: ok ? "" : why };
  if (!ok && fails >= 2 && !health.siteDownSince) {
    upd.siteDownSince = Timestamp.fromMillis(now);
    for (const a of await admins()) {
      await note("sitedown_" + now + "_" + a.id, a.id, "summary", "⚠️ The website is down",
        "app.englishachievers.com is not opening (" + why + "). " + "Checked twice, 10 minutes apart.", "dashboard");
    }
  }
  if (ok && health.siteDownSince) {
    upd.siteDownSince = null;
    const mins = Math.round((now - ms(health.siteDownSince)) / 60000);
    for (const a of await admins()) {
      await note("siteup_" + now + "_" + a.id, a.id, "summary", "✓ The website is working again",
        "It was down for about " + mins + " minutes.", "dashboard");
    }
  }
  await healthRef.set(upd, { merge: true });
  log("site:", ok ? "up" : "DOWN (" + why + ", " + fails + " in a row)");
});

await step("crash reports", async () => {
  const fresh = await newer("crashReports", "createdAt");
  if (!fresh.length) return;
  const pages = [...new Set(fresh.map(c => c.page || "?"))].slice(0, 3).join(", ");
  for (const a of await admins()) {
    await note("crash_" + fresh[0].id + "_" + a.id, a.id, "summary", "⚠️ " + fresh.length + " app error" + (fresh.length > 1 ? "s" : "") + " reported",
      "On: " + pages + ". See Admin › System health.", "dashboard");
  }
});

// =====================================
// PUSH: every notification not pushed yet
// =====================================
let sent = 0;
await step("push", async () => {
  const todo = list(await db.collection("notifications").where("pushed", "==", false).limit(400).get());
  if (!todo.length) return;
  const uids = [...new Set(todo.map(n => n.uid))];
  const tokens = {};                       // uid → [{id, token}]
  for (let i = 0; i < uids.length; i += 30) {
    const s = await db.collection("pushTokens").where("uid", "in", uids.slice(i, i + 30)).get();
    s.docs.forEach(d => { const x = d.data(); (tokens[x.uid] = tokens[x.uid] || []).push({ id: d.id, token: x.token, app: x.platform === "android" }); });
  }
  const dead = new Set();
  for (const n of todo) {
    const list_ = (tokens[n.uid] || []).filter(t => !dead.has(t.id));
    const old = now - ms(n.createdAt) > 6 * 3600 * 1000;     // too old to bother the phone
    if (list_.length && !old) {
      const data = { title: String(n.title || "English Achievers").replace(/^[\p{Extended_Pictographic}\p{Emoji_Modifier}\u200D\uFE0F\u2713\s]+/u, "") || "English Achievers", body: String(n.body || ""), page: String(n.page || "dashboard"), tag: n.id.slice(0, 60) };
      const ttl = n.kind === "class" ? 1800 : 86400;
      const send = async (group, msg) => {
        if (!group.length) return;
        const r = await getMessaging().sendEachForMulticast({ tokens: group.map(t => t.token), ...msg });
        r.responses.forEach((x, i) => {
          if (x.success) sent++;
          else if (["messaging/registration-token-not-registered", "messaging/invalid-registration-token", "messaging/invalid-argument"].includes(x.error && x.error.code)) dead.add(group[i].id);
        });
      };
      // website / installed web app: our service worker shows it
      await send(list_.filter(t => !t.app), {
        data,
        webpush: { headers: { Urgency: "high", TTL: String(ttl) },   // "high" so sleeping Android phones show it at once
          fcmOptions: { link: SITE + "?go=" + encodeURIComponent(n.page || "dashboard") } }
      });
      // Android app: the phone itself shows it
      await send(list_.filter(t => t.app), {
        data,
        notification: { title: data.title, body: data.body },
        android: { priority: "high", ttl: ttl * 1000, notification: { tag: data.tag, color: "#1A2270", sound: "default" } }
      });
    }
    await db.collection("notifications").doc(n.id).update({ pushed: true });
  }
  for (const id of dead) await db.collection("pushTokens").doc(id).delete().catch(() => {});
  if (dead.size) log("removed", dead.size, "old phone token(s)");
});

// EMAIL: the important ones also by email (mail.mjs)
await step("email", () => sendMails({ db, auth: getAuth(), now, Timestamp, site: SITE, log }));

// =====================================
// CLEAN UP: older than 14 days
// =====================================
await step("cleanup", async () => {
  const old = await db.collection("notifications").where("createdAt", "<", Timestamp.fromMillis(now - 14 * 864e5)).limit(400).get();
  if (old.empty) return;
  const w = db.batch();
  old.docs.forEach(d => w.delete(d.ref));
  await w.commit();
  log("deleted", old.size, "old notification(s)");
});

// Listening recordings (audioJobs): a new request starts the "Make Listening audio"
// workflow (notify.yml reads the "audio=1" line below).
await step("audio jobs", async () => {
  let start = false;
  const waiting = await db.collection("audioJobs").where("status", "in", ["queued", "starting"]).get();
  for (const d of waiting.docs) {
    const j = d.data();
    if (j.status === "queued") {
      await d.ref.update({ status: "starting", startedAt: Timestamp.fromMillis(now), progress: "Starting on GitHub…" });
      start = true;
    } else if (now - ms(j.startedAt) > 40 * 60000) {
      await d.ref.update({ status: "queued", progress: "" });     // GitHub did not pick it up: try again next time
    }
  }
  // waiting for the next day's free Gemini quota
  const later = await db.collection("audioJobs").where("status", "==", "waiting").get();
  for (const d of later.docs) {
    if (now >= ms(d.data().retryAt)) await d.ref.update({ status: "queued", progress: "" });
  }
  const working = await db.collection("audioJobs").where("status", "==", "working").get();
  for (const d of working.docs) {
    if (now - ms(d.data().startedAt) > 100 * 60000) await d.ref.update({ status: "failed", error: "It took too long. Please try again.", progress: "" });
  }
  if (start && process.env.GITHUB_OUTPUT) appendFileSync(process.env.GITHUB_OUTPUT, "audio=1\n");
});

await stateRef.set({ lastRun: Timestamp.fromMillis(now), lastMade: made, lastSent: sent, lastError: state.err || "" }, { merge: true });
if (made) log("kinds:", Object.entries(kinds).map(([k, n]) => k + " " + n).join(", "));
log(`Done: ${made} new notification(s), ${sent} phone message(s) sent.`);
process.exit(0);
