// =====================================================
// TEST LIMITS PER STUDENT
// Each IELTS batch gives every student a number of tests:
//   full mock tests + practice tests for each skill.
// Defaults below; Admin › Batches can change them for a batch
// (empty box = no limit). Admin › Students "Mock tests bought"
// sets a student's own number of full mock tests.
// Each test (and each question) can be taken only once.
// =====================================================

import { db, doc, getDoc, getDocs, collection, query, where, increment } from "./firebase.js";

export const DEFAULT_QUOTA = { mock: 2, listening: 3, reading: 3, writing: 3, speaking: 9 };
export const QUOTA_NAMES = { mock: "Full mock tests", listening: "Listening tests", reading: "Reading tests", writing: "Writing tests", speaking: "Speaking tests" };

const num = v => (typeof v === "number" && v >= 0 ? v : (v === null ? Infinity : undefined));

// { mock, listening, reading, writing, speaking } – Infinity = no limit
export async function quotaFor(me) {
  const out = { mock: Infinity, listening: Infinity, reading: Infinity, writing: Infinity, speaking: Infinity };
  if (!me || me.role !== "student") return out;
  let batch = null;
  if (me.batchId) {
    try { const b = await getDoc(doc(db, "batches", me.batchId)); if (b.exists()) batch = b.data(); } catch (e) { /* no limits */ }
  }
  const ielts = batch && batch.ieltsModule !== "spoken";
  const q = (batch && batch.quota) || {};
  Object.keys(out).forEach(k => {
    const own = num(q[k]);
    if (own !== undefined) out[k] = own;                       // set on the batch (number, or null = no limit)
    else if (ielts && !batch.mockOnly) out[k] = DEFAULT_QUOTA[k];   // IELTS batch: default numbers
  });
  if (batch && batch.mockOnly && num(q.mock) === undefined) out.mock = Infinity;   // walk-in: set per student
  if (typeof me.mockCredits === "number") out.mock = me.mockCredits;               // student's own number wins
  // walk-in package: only what was bought (speaking = live Speaking-only mock days)
  if (me.walkPack && typeof me.walkPack === "object") {
    ["listening", "reading", "writing", "speaking"].forEach(k => {
      const n = me.walkPack[k];
      out[k] = typeof n === "number" && n >= 0 ? n : 0;
    });
  }
  return out;
}

// Practice tests of one skill the student has already used (different tests)
export async function practiceUsed(me, skill) {
  const snap = await getDocs(query(collection(db, "practiceAttempts"), where("studentId", "==", me.uid)));
  const ids = new Set();
  snap.forEach(d => { const a = d.data(); if (a.skill === skill && a.practiceId) ids.add(a.practiceId); });
  return ids;
}

// The student's counters on the server (what the limits are checked against)
export async function usageOf(uid) {
  try {
    const snap = await getDoc(doc(db, "testUsage", uid));
    return snap.exists() ? (snap.data() || {}) : {};
  } catch (e) { return {}; }
}

// true = may open this test; false = limit reached (a message was shown)
export async function practiceAllowed(me, skill, item) {
  try {
    if (!me || me.role !== "student") return true;
    const used = await practiceUsed(me, skill);
    // Cambridge IELTS: as many times as the student wants, no test limit
    if (isCambridge(item)) {
      if (!used.has(item.id)) { retakes.delete(item.id); return true; }
      const ask = typeof window !== "undefined" && window.eaConfirm ? window.eaConfirm : m => Promise.resolve(confirm(m));
      const again = await ask("You have taken this Cambridge test before. Take it again?\n\nYour earlier results stay in Results.");
      if (!again) return false;
      retakes.add(item.id);
      return true;
    }
    // each test / question only once
    if (item && used.has(item.id)) {
      alert("You have already taken this test. Each test can be taken only once.\n\nYour answers and score are in Results.");
      return false;
    }
    const q = await quotaFor(me);
    const limit = q[skill];
    if (!isFinite(limit)) return true;
    const count = Number((await usageOf(me.uid))[skill]) || 0;
    if (count < limit) return true;
    alert("You have used all your " + QUOTA_NAMES[skill].toLowerCase() + " (" + count + " of " + limit + ").\n\n" +
      "To get more tests, please contact English Achievers.");
    return false;
  } catch (e) {
    return true;                                              // never block because of a network problem
  }
}

// One attempt per test per student: the answer is saved under a fixed name,
// and the same write adds 1 to the student's test counter (the server checks both).
// Cambridge IELTS tests can be taken again and again: a retake gets its own
// result document (id_uid_time) and does not use up the test limit.
const retakes = new Set();
// Walk-ins (mock-only.js) take Cambridge tests like any bought test: once, counted
// Cambridge for a walk-in is set by the Admin in the package:
//   "free"   = as many times as they want, not counted (like enrolled students)
//   "hidden" = not shown (default)
let walkIn = false;
let walkInCambridge = "hidden";
export function setWalkIn(on, cambridge) { walkIn = !!on; walkInCambridge = cambridge === "free" ? "free" : "hidden"; }
export function walkInOn() { return walkIn; }
export function walkInHides(item) {
  return walkIn && walkInCambridge !== "free" && !!(item && item.cambridgeBook);
}
export function isCambridge(item) {
  return !walkInHides(item) && !!(item && item.cambridgeBook);
}
export function attemptRef(practiceId, uid) {
  return doc(db, "practiceAttempts", retakes.has(practiceId)
    ? practiceId + "_" + uid + "_" + Date.now()
    : practiceId + "_" + uid);
}
export function addUsage(batch, uid, kind) {
  batch.set(doc(db, "testUsage", uid), { [kind]: increment(1) }, { merge: true });
}
export function takeBackMock(batch, uid, resultId, kind = "mock") {
  batch.set(doc(db, "testUsage", uid), { [kind]: increment(-1), lastCancel: resultId }, { merge: true });
}

// Walk-in: "4 left of 5 bought" at the top of a bought skill's page
export async function walkInBanner(me, skill) {
  if (!walkIn || !me) return;
  try {
    const pc = document.getElementById("pageContent");
    if (!pc) return;
    const q = await quotaFor(me);
    const limit = q[skill];
    if (!isFinite(limit)) return;
    const used = Number((await usageOf(me.uid))[skill]) || 0;
    const left = Math.max(0, limit - used);
    let box = document.getElementById("eaWalkInLeft");
    if (!box) {
      box = document.createElement("div");
      box.id = "eaWalkInLeft";
      box.style.cssText = "margin:8px 0 12px;padding:14px 16px;border-radius:16px;background:#141C5E;color:#fff";
      pc.prepend(box);
    }
    box.innerHTML = "";
    const cap = document.createElement("div");
    cap.style.cssText = "font-size:12px;letter-spacing:.06em;color:#C9CEF0";
    cap.textContent = "YOUR " + skill.toUpperCase() + " TESTS";
    const line = document.createElement("div");
    line.style.cssText = "margin-top:2px;font-size:14px;color:#DDE1F7";
    const big = document.createElement("b");
    big.style.cssText = "font-size:22px;color:#F2C45A;margin-right:6px";
    big.textContent = left + " left";
    line.append(big, document.createTextNode("of " + limit + " bought · take them any time"));
    box.append(cap, line);
  } catch (e) { /* only a note */ }
}
