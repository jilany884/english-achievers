// =====================================================
// MARKS CHECK – Listening and Reading, on the server
//
// The phone marks a test at once, so the student sees the score. This job
// marks every new test again with the real answer key (same rules: ea-marking.js)
// and puts the right score in when the saved one is different. The Admins get a
// message. A difference can also be an app mistake, so nobody is accused.
// Writing, Speaking and older results are not touched.
// The log shows only numbers, no names.
// =====================================================

import { readFileSync } from "node:fs";

// ea-marking.js belongs to the website; read as text so Node always takes it as a module
const M = await import("data:text/javascript;charset=utf-8," + encodeURIComponent(readFileSync(new URL("../ea-marking.js", import.meta.url), "utf8")));

const empty = v => v === undefined || v === null || v === "";

// a practice test: the answers can be in the key doc or (old tests) in the test itself
export function markPractice(item, key, answers) {
  const qs = M.questionsOf(item);
  const keys = (key && key.keys) || [];
  const all = qs.map((q, i) => empty(q && q.answer) ? keys[i] : q.answer);
  if (!qs.length || all.every(empty)) return null;                      // no key: cannot be marked
  return { correct: qs.filter((q, i) => M.isRight(q.type, all[i], answers && answers[i], q.oneMark)).length, total: qs.length };
}

export function readAnswers(text) {
  try { const d = JSON.parse(text || "{}"); return d && typeof d === "object" && !Array.isArray(d) ? d : {}; } catch (e) { return {}; }
}

const PARTS = ["listening", "reading", "writing", "speaking"];
export function overallOf(r) {
  const all = { listening: r.listening?.band, reading: r.reading?.band, writing: r.writingBand, speaking: r.speakingBand };
  const bands = (Array.isArray(r.parts) && r.parts.length ? r.parts : PARTS).map(p => all[p]);
  return bands.some(b => typeof b !== "number") ? null : Math.round(bands.reduce((a, b) => a + b, 0) / bands.length * 2) / 2;
}

// since: Timestamp. tell(id, title, body, page) → a message to every Admin.
export async function checkMarks({ db, since, ms, tell, log }) {
  const seen = {};
  const get = (col, id) => (seen[col + "/" + id] ??= db.collection(col).doc(id).get().then(s => s.exists ? { id, ...s.data() } : null));
  const n = { checked: 0, filled: 0, fixed: 0, skipped: 0 };
  const name = s => s === "listening" ? "Listening" : "Reading";

  // ---------- practice tests
  const tries = await db.collection("practiceAttempts").where("submittedAt", ">", since).get();
  for (const d of tries.docs) {
    const a = d.data();
    if (a.skill !== "listening" && a.skill !== "reading") continue;
    const [item, key] = await Promise.all([get("practiceItems", String(a.practiceId)), get("practiceKeys", String(a.practiceId))]);
    const right = item && markPractice(item, key, readAnswers(a.answerText).answers);
    if (!right) { n.skipped++; continue; }
    // read and write together: the phone can be saving its own score right now
    const was = await db.runTransaction(async t => {
      const now = (await t.get(d.ref)).data();
      if (!now) return null;
      const data = readAnswers(now.answerText);
      if (data.correct === right.correct && data.total === right.total && now.wordCount === right.correct) return null;
      const answers = data.answers && typeof data.answers === "object" ? data.answers : {};
      t.update(d.ref, { answerText: JSON.stringify({ ...data, answers, correct: right.correct, total: right.total }), wordCount: right.correct });
      return { correct: data.correct === undefined ? "?" : data.correct, total: data.total ?? "?" };
    });
    n.checked++;
    if (!was) continue;
    if (was.correct === null) { n.filled++; continue; }                  // the phone lost its internet: no score yet
    n.fixed++;
    await tell("mrk_" + d.id, name(a.skill) + " score corrected",
      (a.studentName || "A student") + ", " + (a.practiceTitle || "test") + ": " + was.correct + "/" + was.total + " is now " + right.correct + "/" + right.total + ".", "adminTestResults");
  }

  // ---------- mock tests
  const mocks = await db.collection("mockResults").where("updatedAt", ">", since).get();
  for (const d of mocks.docs) {
    for (const part of ["listening", "reading"]) {
      const r = d.data();
      if (!r[part] || typeof r[part] !== "object") continue;
      const sid = String(r.sessionId);
      const [session, paper, general] = await Promise.all([get("mockSessions", sid), get("mockPapers", sid), part === "reading" ? get("mockKeys", sid + "_RG") : null]);
      const src = f => (paper && paper[f]) || (session && session[f]) || null;
      const isGeneral = part === "reading" && r.course === "general" && !!(general || src("readingGeneral"));
      const field = part === "listening" ? "listening" : isGeneral ? "readingGeneral" : "readingAcademic";
      const key = part === "listening" ? await get("mockKeys", sid + "_L") : isGeneral ? general : await get("mockKeys", sid + "_RA");
      const answers = r[part].answers;
      const right = key && Array.isArray(key.keys) && key.keys.length ? M.markWithKey(key, answers, src(field)) : markPractice(src(field), null, answers);
      if (!right) { n.skipped++; continue; }
      const band = M.bandOf(part === "listening" ? "listening" : isGeneral ? "general" : "academic", right.correct, right.total);
      const was = await db.runTransaction(async t => {
        const now = (await t.get(d.ref)).data();
        const p = now && now[part];
        if (!p || (p.correct === right.correct && p.total === right.total && p.band === band)) return null;
        const next = { ...now, [part]: { ...p, correct: right.correct, total: right.total, band } };
        const change = { [part]: next[part] };
        const overall = overallOf(next);
        if (overall !== null || typeof now.overall === "number") change.overall = overall;
        t.update(d.ref, change);
        return { correct: p.correct ?? null, total: p.total, band: p.band };
      });
      n.checked++;
      if (!was) continue;
      if (was.correct === null) { n.filled++; continue; }
      n.fixed++;
      await tell("mrk_" + d.id + "_" + part, "Mock " + name(part) + " score corrected",
        (r.studentName || "A student") + ", " + (r.sessionTitle || "Mock Test") + ": " + was.correct + "/" + was.total + " (band " + was.band + ") is now " + right.correct + "/" + right.total + " (band " + band + ").", "adminMock");
    }
  }
  if (n.checked || n.skipped) log("marks:", n.checked, "checked,", n.filled, "filled in,", n.fixed, "corrected,", n.skipped, "without a key");
  return n;
}
