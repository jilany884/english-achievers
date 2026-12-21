// =====================================================
// ANSWER KEYS – kept apart from the tests
//
// Listening / Reading tests (practiceItems) are saved WITHOUT the
// correct answers. The answers live in practiceKeys/{testId}:
//   - Admin and teachers can always read them.
//   - A student can read them only after submitting that test
//     (keyAccess/{uid}_{testId} is written together with the attempt).
//
// Mock Tests: mockSessions/{id} holds only the date, slots etc.
//   mockPapers/{id}            the questions – students can open it only
//                              during the exam time (checked by Firebase)
//   mockKeys/{id}_L / _RA / _RG the answers – a student can read them only
//                              after handing in that part
//
// Old tests (answers still inside) keep working; Admin → IELTS Tests →
// "Protect answer keys" moves everything once.
// =====================================================

import {
  auth, db, doc, getDoc, getDocs, setDoc, updateDoc, collection,
  writeBatch, deleteField, serverTimestamp
} from "./firebase.js";

import { attemptRef, addUsage, isCambridge } from "./quota.js";
// ---------- question helpers (same order as listening.js / reading.js) ----------

export function questionsOf(item) {
  if (!item) return [];
  if (Array.isArray(item.sections) && item.sections.length) {
    return item.sections.flatMap(s => (s && s.questions) || []);
  }
  return Array.isArray(item.questions) ? item.questions : [];
}

export function hasKeys(item) {
  return questionsOf(item).some(q => q && q.answer !== undefined && q.answer !== null && q.answer !== "");
}

// Copy of the test without answers (and without Listening transcripts,
// which give the answers away) + what was taken out, in question order
export function splitKeys(item) {
  const clean = {};
  Object.keys(item || {}).forEach(k => { clean[k] = item[k]; });
  if (Array.isArray(item.sections)) clean.sections = JSON.parse(JSON.stringify(item.sections));
  if (Array.isArray(item.questions)) clean.questions = JSON.parse(JSON.stringify(item.questions));
  const qs = questionsOf(clean);
  const keys = qs.map(q => {
    const a = q && q.answer !== undefined && q.answer !== null ? q.answer : "";
    if (q) delete q.answer;
    return a;
  });
  const types = qs.map(q => (q && q.type) || "");
  const extra = {};
  // "Where is the answer" lines give the answer away: kept with the keys
  if (qs.some(q => q && q.evidence)) {
    extra.evidence = qs.map(q => {
      const e = (q && q.evidence) || "";
      if (q) delete q.evidence;
      return e;
    });
  }
  // The explanation ("why") also gives the answer away
  if (qs.some(q => q && q.why)) {
    extra.why = qs.map(q => {
      const w = (q && q.why) || "";
      if (q) delete q.why;
      return w;
    });
  }
  if (Array.isArray(clean.sections) && clean.sections.some(x => x && x.transcript)) {
    extra.transcripts = clean.sections.map(x => (x && x.transcript) || "");
    clean.sections.forEach(x => { if (x) delete x.transcript; });
  }
  if (clean.transcript) { extra.transcript = clean.transcript; clean.transcript = null; }
  return { clean, keys, types, extra };
}

// keyDoc: { keys, transcripts?, transcript? } (or just the keys array)
export function mergeKeys(item, keyDoc) {
  if (!item || !keyDoc) return item;
  const keys = Array.isArray(keyDoc) ? keyDoc : keyDoc.keys;
  if (Array.isArray(keys)) {
    questionsOf(item).forEach((q, i) => {
      if (q && (q.answer === undefined || q.answer === null || q.answer === "") && keys[i] !== undefined) q.answer = keys[i];
    });
  }
  if (!Array.isArray(keyDoc)) {
    if (Array.isArray(keyDoc.evidence)) {
      questionsOf(item).forEach((q, i) => { if (q && !q.evidence && keyDoc.evidence[i]) q.evidence = keyDoc.evidence[i]; });
    }
    if (Array.isArray(keyDoc.why)) {
      questionsOf(item).forEach((q, i) => { if (q && !q.why && keyDoc.why[i]) q.why = keyDoc.why[i]; });
    }
    if (Array.isArray(keyDoc.transcripts) && Array.isArray(item.sections)) {
      item.sections.forEach((x, k) => { if (x && !x.transcript && keyDoc.transcripts[k]) x.transcript = keyDoc.transcripts[k]; });
    }
    if (keyDoc.transcript && !item.transcript) item.transcript = keyDoc.transcript;
  }
  return item;
}

function normalise(value) {
  return String(value || "").toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();
}
// Gap answers: "1,000" = "1000", "10 am" = "10am", and words in brackets
// are optional: "(the) station" accepts "station" and "the station"
function gapVariants(answer) {
  const out = [];
  String(answer).split("/").forEach(a => {
    out.push(a, a.replace(/\([^)]*\)/g, " "));
  });
  return out.map(normalise).filter(Boolean);
}
function gapMatch(answer, given) {
  const g = normalise(given);
  if (!g) return false;
  const tight = x => x.replace(/ /g, "");
  return gapVariants(answer).some(a => a === g || tight(a) === tight(g));
}

export function isRight(type, answer, given) {
  if (given === undefined || given === null || given === "") return false;
  if (answer === undefined || answer === null || answer === "") return false;
  if (type === "GAP") return gapMatch(answer, given);
  // One question, several letters ticked (TICK): the answer is "A,C" – right only when exactly those letters
  if (type === "MCQ" && String(answer).includes(",") && String(given).includes(",")) {
    const set = v => String(v).toUpperCase().split(",").map(x => x.trim()).filter(Boolean).sort().join(",");
    return set(given) === set(answer);
  }
  // Choose 2–5 letters: key "A,C,E", each right letter counts
  if (type === "MCQ" && String(answer).includes(",")) {
    return String(answer).toLowerCase().split(",").includes(String(given).toLowerCase());
  }
  return String(given).toLowerCase() === String(answer).toLowerCase();
}

// Mark with a key doc only ({keys, types}) – used for Mock Tests
export function markWithKey(key, answers) {
  const keys = (key && key.keys) || [];
  const types = (key && key.types) || [];
  const correct = keys.filter((a, i) => isRight(types[i], a, answers && answers[i])).length;
  return { correct, total: keys.length };
}

// ---------- practice tests ----------

// Admin saves a test: questions to practiceItems, answers to practiceKeys
export async function saveTest(id, data, skill) {
  const { clean, keys, types, extra } = splitKeys(data);
  const ref = id ? doc(db, "practiceItems", id) : doc(collection(db, "practiceItems"));
  const batch = writeBatch(db);
  if (id) batch.update(ref, clean); else batch.set(ref, clean);
  batch.set(doc(db, "practiceKeys", ref.id), { skill, keys, types, ...extra, updatedAt: serverTimestamp() });
  await batch.commit();
  return ref.id;
}

let staffCache = null;
let staffAt = 0;

// Admin / teacher: all keys, merged into the tests
export async function withStaffKeys(items) {
  try {
    if (!staffCache || Date.now() - staffAt > 30000) {
      const snap = await getDocs(collection(db, "practiceKeys"));
      staffCache = {};
      snap.forEach(d => { staffCache[d.id] = d.data(); });
      staffAt = Date.now();
    }
    (items || []).forEach(it => { if (it && staffCache[it.id]) mergeKeys(it, staffCache[it.id]); });
  } catch (e) {
    console.warn("Answer keys not loaded:", e.message);
  }
  return items;
}

export function forgetStaffKeys() { staffCache = null; }

async function keysFor(testId) {
  try {
    const s = await getDoc(doc(db, "practiceKeys", testId));
    return s.exists() ? s.data() : null;
  } catch (e) {
    return null;
  }
}

function pendingOf(attempt) {
  try { return JSON.parse(attempt.answerText || "{}").correct === null; } catch (e) { return false; }
}

// Student submits. `text` must be JSON.stringify({answers, correct:null, total, ...}).
// The attempt is saved first (answers can't change after that),
// then the key is opened, the test is marked and the score added.
export async function submitAttempt(item, fields, answers, mark) {
  const uid = fields.studentId;
  const ref = attemptRef(item.id, uid);
  if (hasKeys(item)) {
    const r = mark(item, answers);
    const b1 = writeBatch(db);
    b1.set(ref, { ...fields, answerText: JSON.stringify({ answers, correct: r.correct, total: r.total }), wordCount: r.correct });
    if (!isCambridge(item)) addUsage(b1, uid, fields.skill);
    await b1.commit();
    return r;
  }
  const total = questionsOf(item).length;
  const text = JSON.stringify({ answers, correct: null, total });
  const batch = writeBatch(db);
  batch.set(ref, { ...fields, answerText: text, wordCount: -1 });
  if (!isCambridge(item)) addUsage(batch, uid, fields.skill);
  batch.set(doc(db, "keyAccess", uid + "_" + item.id), {
    studentId: uid, practiceId: item.id, attemptId: ref.id, at: serverTimestamp()
  });
  await batch.commit();
  const r = await finish(item, { id: ref.id, answerText: text }, answers, mark);
  return r || { correct: null, total };
}

async function finish(item, attempt, answers, mark) {
  const keys = await keysFor(item.id);
  if (!keys) return null;
  mergeKeys(item, keys);
  const r = mark(item, answers);
  const text = attempt.answerText.replace(',"correct":null,', ',"correct":' + r.correct + ',');
  try {
    await updateDoc(doc(db, "practiceAttempts", attempt.id), { answerText: text, wordCount: r.correct });
  } catch (e) { console.warn("Score not saved yet:", e.message); }
  attempt.answerText = text;
  attempt.wordCount = r.correct;
  return r;
}

// Student list page: open the keys of tests already done and finish any
// attempt whose score was not saved (e.g. internet dropped).
export async function prepareStudent(items, attempts, mark) {
  const byId = new Map((items || []).map(i => [i.id, i]));
  const done = [...new Set((attempts || []).map(a => a.practiceId))].filter(id => byId.has(id) && !hasKeys(byId.get(id)));
  await Promise.all(done.map(async id => {
    const keys = await keysFor(id);
    if (keys) mergeKeys(byId.get(id), keys);
  }));
  await Promise.all((attempts || []).filter(pendingOf).map(async a => {
    const item = byId.get(a.practiceId);
    if (!item || !hasKeys(item)) return;
    let answers = {};
    try { answers = JSON.parse(a.answerText).answers || {}; } catch (e) { /* ignore */ }
    const r = mark(item, answers);
    const text = a.answerText.replace(',"correct":null,', ',"correct":' + r.correct + ',');
    try { await updateDoc(doc(db, "practiceAttempts", a.id), { answerText: text, wordCount: r.correct }); } catch (e) { /* later */ }
    a.answerText = text;
    a.wordCount = r.correct;
  }));
}

// Teacher / admin lists: show a score for attempts still waiting (memory only)
export function fillPending(items, attempts, mark) {
  const byId = new Map();
  (items instanceof Map ? [...items.values()] : items || []).forEach(i => byId.set(i.id, i));
  (attempts || []).filter(pendingOf).forEach(a => {
    const item = byId.get(a.practiceId);
    if (!item || !hasKeys(item)) return;
    let answers = {};
    try { answers = JSON.parse(a.answerText).answers || {}; } catch (e) { /* ignore */ }
    const r = mark(item, answers);
    a.answerText = a.answerText.replace(',"correct":null,', ',"correct":' + r.correct + ',');
  });
}

// ---------- mock tests ----------

export const MOCK_CONTENT = ["listening", "readingAcademic", "readingGeneral",
  "task1Academic", "task1General", "task2", "speaking"];
const MOCK_KEYED = { listening: "L", readingAcademic: "RA", readingGeneral: "RG" };

function examTimes(s) {
  const [y, m, d] = String(s.examDate || "").split("-").map(Number);
  const [hh, mm] = String(s.startTime || "00:00").split(":").map(Number);
  const start = new Date(y, (m || 1) - 1, d || 1, hh || 0, mm || 0).getTime();
  const late = (Number(s.lateMinutes) || 30) * 60000;
  return { opensAt: new Date(start - 2 * 60000), closesAt: new Date(start + late + 5 * 3600000) };
}

// Admin: write session (no questions), paper and keys together
export function mockWrites(batch, sessionId, session, content) {
  const paper = { sessionId, batchIds: session.batchIds || ["ALL"], ...examTimes(session) };
  MOCK_CONTENT.forEach(f => {
    const src = content[f];
    if (!src) { paper[f] = null; return; }
    if (MOCK_KEYED[f]) {
      const { clean, keys, types, extra } = splitKeys(src);
      paper[f] = clean;
      batch.set(doc(db, "mockKeys", sessionId + "_" + MOCK_KEYED[f]), {
        sessionId, part: f === "listening" ? "listening" : "reading", keys, types, ...extra
      });
    } else {
      paper[f] = src;
    }
  });
  batch.set(doc(db, "mockPapers", sessionId), paper);
}

export async function createMock(ref, session, content) {
  const batch = writeBatch(db);
  batch.set(ref, { ...session, paper: true });
  mockWrites(batch, ref.id, session, content);
  await batch.commit();
}

// Student, at the start of the exam
export async function openPaper(session) {
  if (!session || !session.paper || session._paperOpen) return true;
  const snap = await getDoc(doc(db, "mockPapers", session.id));
  if (!snap.exists()) throw new Error("The test paper is missing. Please contact Admin.");
  const p = snap.data();
  MOCK_CONTENT.forEach(f => { session[f] = p[f] || null; });
  session._paperOpen = true;
  return true;
}

export function partKeyId(session, field) {
  return session.id + "_" + MOCK_KEYED[field];
}

export async function mockKey(session, field) {
  if (!session.paper) return null;
  try {
    const s = await getDoc(doc(db, "mockKeys", partKeyId(session, field)));
    return s.exists() ? s.data() : null;
  } catch (e) {
    return null;
  }
}

// Admin / teacher: questions for the sessions (e.g. Speaking cue card)
export async function withPapers(sessions) {
  const need = (sessions || []).filter(s => s.paper);
  if (!need.length) return sessions;
  try {
    const snap = await getDocs(collection(db, "mockPapers"));
    const map = {};
    snap.forEach(d => { map[d.id] = d.data(); });
    need.forEach(s => { const p = map[s.id]; if (p) MOCK_CONTENT.forEach(f => { s[f] = p[f] || null; }); });
  } catch (e) { console.warn("Mock papers not loaded:", e.message); }
  return sessions;
}

export async function dropMock(sessionId) {
  const batch = writeBatch(db);
  batch.delete(doc(db, "mockPapers", sessionId));
  Object.values(MOCK_KEYED).forEach(k => batch.delete(doc(db, "mockKeys", sessionId + "_" + k)));
  try { await batch.commit(); } catch (e) { /* ignore */ }
}

// ---------- one-time move (Admin) ----------

export async function protectionStatus() {
  const [items, sessions] = await Promise.all([
    getDocs(collection(db, "practiceItems")),
    getDocs(collection(db, "mockSessions"))
  ]);
  const open = [];
  items.forEach(d => {
    const it = { id: d.id, ...d.data() };
    if ((it.skill === "listening" || it.skill === "reading") && hasKeys(it)) open.push(it);
  });
  const mocks = [];
  sessions.forEach(d => {
    const s = { id: d.id, ...d.data() };
    if (MOCK_CONTENT.some(f => s[f])) mocks.push(s);
  });
  return { open, mocks };
}

export async function protectAll(say) {
  const { open, mocks } = await protectionStatus();
  let n = 0;

  for (const it of open) {
    const { clean, keys, types, extra } = splitKeys(it);
    await setDoc(doc(db, "practiceKeys", it.id), { skill: it.skill, keys, types, ...extra, updatedAt: serverTimestamp() });
    const upd = {};
    if (Array.isArray(it.sections)) upd.sections = clean.sections;
    if (Array.isArray(it.questions)) upd.questions = clean.questions;
    if (extra.transcript) upd.transcript = null;
    await updateDoc(doc(db, "practiceItems", it.id), upd);
    say("Test " + (++n) + " of " + open.length + " protected");
  }

  // students who already did a test can still see its answers
  const attempts = await getDocs(collection(db, "practiceAttempts"));
  const seen = new Map();
  attempts.forEach(d => {
    const a = d.data();
    if (a.studentId && a.practiceId && (a.skill === "listening" || a.skill === "reading")) {
      seen.set(a.studentId + "_" + a.practiceId, { studentId: a.studentId, practiceId: a.practiceId, attemptId: d.id });
    }
  });
  const list = [...seen.entries()];
  for (let i = 0; i < list.length; i += 400) {
    const batch = writeBatch(db);
    list.slice(i, i + 400).forEach(([id, v]) => batch.set(doc(db, "keyAccess", id), { ...v, at: serverTimestamp() }));
    await batch.commit();
    say("Past results linked: " + Math.min(i + 400, list.length) + " of " + list.length);
  }

  let m = 0;
  for (const s of mocks) {
    const content = {};
    MOCK_CONTENT.forEach(f => { content[f] = s[f] || null; });
    const batch = writeBatch(db);
    mockWrites(batch, s.id, s, content);
    const upd = { paper: true };
    MOCK_CONTENT.forEach(f => { upd[f] = deleteField(); });
    batch.update(doc(db, "mockSessions", s.id), upd);
    await batch.commit();
    say("Mock day " + (++m) + " of " + mocks.length + " protected");
  }
  forgetStaffKeys();
  return { tests: open.length, mocks: mocks.length, links: list.length };
}

// Card for Admin → IELTS Tests → All tests
export async function protectCard(container) {
  const me = auth.currentUser;
  if (!me) return;
  const box = document.createElement("div");
  box.style.cssText = "margin:0 0 14px;padding:14px 16px;border-radius:16px;background:#fff;border:1.5px solid #DCE3F5";
  container.prepend(box);
  box.textContent = "Checking answer keys...";
  let st;
  try { st = await protectionStatus(); } catch (e) { box.remove(); return; }
  box.innerHTML = "";
  const h = document.createElement("h3");
  h.style.cssText = "margin:0 0 4px;font-size:15px;color:#10173A";
  const p = document.createElement("p");
  p.style.cssText = "margin:0;font-size:13px;color:#5A6482;line-height:1.5";
  box.append(h, p);
  if (!st.open.length && !st.mocks.length) {
    h.textContent = "🔒 Answer keys are protected";
    p.textContent = "Students see the correct answers only after they submit a test. Mock Test questions open only at exam time.";
    box.style.borderColor = "#BFE5D0";
    return;
  }
  box.style.borderColor = "#F3C5CD";
  box.style.background = "#FFF7F8";
  h.textContent = "⚠️ Answer keys are not protected yet";
  p.textContent = st.open.length + " Listening/Reading test(s) and " + st.mocks.length +
    " Mock day(s) still keep the answers where students can read them. Tap once to move them to a safe place. Nothing else changes.";
  const b = document.createElement("button");
  b.type = "button";
  b.textContent = "🔒 Protect answer keys";
  b.style.cssText = "margin-top:10px;width:100%;padding:12px;border:0;border-radius:12px;background:#C8102E;color:#fff;font-weight:800;font-size:14px;cursor:pointer";
  const msg = document.createElement("p");
  msg.style.cssText = "margin:8px 0 0;font-size:13px;font-weight:600;color:#1A2270";
  box.append(b, msg);
  b.addEventListener("click", async () => {
    b.disabled = true;
    b.textContent = "Working... keep this page open";
    try {
      const r = await protectAll(t => { msg.textContent = t; });
      h.textContent = "🔒 Answer keys are protected";
      p.textContent = "Done: " + r.tests + " test(s), " + r.mocks + " Mock day(s).";
      msg.textContent = "";
      b.remove();
      box.style.background = "#fff";
      box.style.borderColor = "#BFE5D0";
    } catch (e) {
      msg.style.color = "#A30D25";
      msg.textContent = "Stopped: " + e.message + ". Tap again to continue (it carries on where it stopped).";
      b.disabled = false;
      b.textContent = "🔒 Protect answer keys";
    }
  });
}
