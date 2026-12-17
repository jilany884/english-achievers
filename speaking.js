// =====================================================
// ENGLISH ACHIEVERS
// SPEAKING PRACTICE (IELTS Speaking + Spoken English)
// Admin: creates IELTS Speaking tests (Part 1, 2, 3) and
//        Spoken English conversation practice
// Student: hears each question, answers into the microphone
//          (recorded automatically, one try – like the real test)
// Teacher (own batches) and Admin: listen and give band scores
// Recordings are kept in Firestore ("speakingAudio" collection)
// =====================================================

import {
  auth, db, doc, getDoc, getDocs, setDoc, updateDoc, deleteDoc, writeBatch,
  collection, query, where, serverTimestamp, onAuthStateChanged
} from "./firebase.js";

import { practiceAllowed, attemptRef, addUsage } from "./quota.js";
import { emptyCard } from "./ea-premium.js";
const $ = id => document.getElementById(id);

const CARD =
  "padding:16px;border:1px solid #E1E6EF;border-radius:14px;" +
  "margin:12px 0;background:#fff;color:#17233B";
const INPUT =
  "width:100%;box-sizing:border-box;padding:12px;margin:7px 0 12px";
const BTN =
  "padding:12px 14px;background:#1746a2;color:white;border:0;" +
  "border-radius:8px;font-weight:bold";
const GREY_BTN =
  "padding:11px 14px;background:#E8EDFF;color:#344A9A;border:0;" +
  "border-radius:8px;font-weight:bold";
const DANGER_BTN =
  "padding:11px 14px;background:#FDECEC;color:#C0392B;border:0;" +
  "border-radius:8px;font-weight:bold";
const GOLD_BTN =
  "border:0;border-radius:12px;font-weight:bold;color:#111A30;" +
  "background:linear-gradient(90deg,#E8C77E,#C9A45C)";
const MUTED = "color:#65718A;font-size:13px";

// Firestore allows about 1 MB per document, so long recordings are
// split into pieces of this many characters.
const CHUNK = 800000;

const COURSES = { ielts: "IELTS Speaking", spoken: "Spoken English" };

const CRITERIA = [
  ["FC", "Fluency & Coherence"],
  ["LR", "Lexical Resource (vocabulary)"],
  ["GRA", "Grammatical Range & Accuracy"],
  ["P", "Pronunciation"]
];

const EXAMINER = {
  1: "In this first part, I'd like to ask you some questions about yourself.",
  2: "Now I'm going to give you a topic, and I'd like you to talk about it for one to two " +
     "minutes. Before you talk, you'll have one minute to think about what you are going to " +
     "say. You can make some notes if you wish.",
  3: "We've been talking about the topic in Part 2. Now I'd like to discuss with you some " +
     "more general questions related to this.",
  0: "Let's practise speaking. Answer each question in full sentences, and try to give " +
     "reasons and examples."
};

let profile = null;
let cleanup = [];

function stopEverything() {
  cleanup.forEach(fn => { try { fn(); } catch (e) { /* ignore */ } });
  cleanup = [];
  try { if (window.speechSynthesis) window.speechSynthesis.cancel(); } catch (e) { /* ignore */ }
}

// =====================================
// HELPERS
// =====================================

function add(parent, tag, text, style = "") {
  const el = document.createElement(tag);
  el.textContent = text ?? "";
  if (style) el.style.cssText = style;
  parent.appendChild(el);
  return el;
}

function badge(parent, text, background, color) {
  return add(parent, "span", text,
    "display:inline-block;padding:5px 10px;border-radius:20px;font-size:12px;" +
    "font-weight:bold;margin:4px 6px 4px 0;background:" + background + ";color:" + color);
}

function label(parent, text) {
  return add(parent, "label", text, "display:block;font-size:12px;font-weight:bold");
}

function showContent() {
  ["authSection", "pendingSection", "restrictedSection", "dashboardSection"].forEach(id => {
    const el = $(id);
    if (el) el.classList.add("hidden");
  });
  const content = $("contentSection");
  if (content) content.classList.remove("hidden");
  window.scrollTo(0, 0);
}

function toMillis(value) {
  if (!value) return 0;
  if (value.toMillis) return value.toMillis();
  const t = new Date(value).getTime();
  return Number.isNaN(t) ? 0 : t;
}

function fmtDate(value) {
  const ms = toMillis(value);
  return ms ? new Date(ms).toLocaleString() : "Just now";
}

function fmtTime(seconds) {
  const s = Math.max(0, Math.round(seconds));
  return Math.floor(s / 60) + ":" + String(s % 60).padStart(2, "0");
}

function withTimeout(promise, ms = 20000) {
  return Promise.race([
    promise,
    new Promise((_, reject) => setTimeout(() => reject(new Error(
      "The request timed out. Check your internet connection and try again."
    )), ms))
  ]);
}

async function fetchList(q) {
  const snap = await getDocs(q);
  const items = [];
  snap.forEach(d => items.push({ id: d.id, ...d.data() }));
  return items;
}

async function loadProfile() {
  const user = auth.currentUser;
  if (!user) throw new Error("Please login again.");
  const snap = await getDoc(doc(db, "users", user.uid));
  if (!snap.exists()) throw new Error("Profile not found.");
  const data = { ...snap.data(), uid: user.uid };
  if (data.status !== "active") throw new Error("Your account is not active.");
  return data;
}

async function activeBatches() {
  const items = await fetchList(query(collection(db, "batches"), where("status", "==", "active")));
  return items
    .map(b => ({ id: b.id, name: b.name || b.id, ieltsModule: b.ieltsModule || "" }))
    .sort((a, b) => a.name.localeCompare(b.name));
}

function teacherBatchIds(p) {
  return (Array.isArray(p.assignedBatches) ? p.assignedBatches : [])
    .map(item => typeof item === "string" ? item : item?.id)
    .filter(Boolean);
}

// Student course: "ielts", "spoken" or "" (not set)
async function myCourse(me) {
  let module = me.ieltsModule || "";
  if (!module && me.batchId) {
    try {
      const snap = await getDoc(doc(db, "batches", me.batchId));
      module = snap.exists() ? snap.data().ieltsModule || "" : "";
    } catch (error) { /* not important */ }
  }
  if (module === "spoken") return "spoken";
  if (module === "academic" || module === "general" || module === "mixed") return "ielts";
  return "";
}

function stepsOf(item) {
  const steps = [];
  (item.parts || []).forEach(p => {
    steps.push({ kind: "intro", part: p.part, text: EXAMINER[p.part] || EXAMINER[0] });
    if (p.kind === "cue") {
      steps.push({ kind: "cue", part: p.part, p });
    } else {
      (p.questions || []).forEach((q, i) => {
        steps.push({ kind: "q", part: p.part, text: q, seconds: p.answerSeconds || 45, n: i + 1,
          of: p.questions.length });
      });
    }
  });
  return steps;
}

function answerCount(item) {
  return stepsOf(item).filter(s => s.kind !== "intro").length;
}

function partName(part) {
  return part ? "Part " + part : "Conversation";
}

function roundBand(value) {
  return Math.round(value * 2) / 2;
}

function readAnswers(attempt) {
  try {
    const data = JSON.parse(attempt.answerText || "{}");
    return Array.isArray(data.answers) ? data.answers : [];
  } catch (error) {
    return [];
  }
}

// Criteria are kept at the top of the feedback: [FC 6.5 | LR 6 | GRA 6 | P 7]
function readCriteria(feedback) {
  const m = String(feedback || "").match(/^\[([^\]]+)\]\s*/);
  const scores = {};
  if (m) {
    m[1].split("|").forEach(part => {
      const [k, v] = part.trim().split(/\s+/);
      if (k && v !== undefined) scores[k] = Number(v);
    });
  }
  return { scores, text: m ? String(feedback).slice(m[0].length) : String(feedback || "") };
}

function bandColour(band) {
  if (band === null || band === undefined) return ["#EEF1F7", "#45506A"];
  if (band >= 7) return ["#E3F7EC", "#13794F"];
  if (band >= 5.5) return ["#E6EEFF", "#1746A2"];
  if (band >= 4.5) return ["#FFF1D6", "#9A6A00"];
  return ["#FDE8E8", "#B42318"];
}

function toast(text, colour = "#111A30") {
  const old = $("eaSpeakToast");
  if (old) old.remove();
  const t = document.createElement("div");
  t.id = "eaSpeakToast";
  t.textContent = text;
  t.style.cssText =
    "position:fixed;left:16px;right:16px;bottom:96px;z-index:9999;text-align:center;" +
    "background:" + colour + ";color:white;padding:12px 14px;border-radius:12px;" +
    "font-weight:bold;font-size:14px;box-shadow:0 6px 20px rgba(0,0,0,.3)";
  document.body.appendChild(t);
  setTimeout(() => t.remove(), 3500);
}

// =====================================
// AUDIO: speak the question, record the answer, save, play back
// =====================================

function speakText(text) {
  return new Promise(resolve => {
    let finished = false;
    const done = () => { if (!finished) { finished = true; resolve(); } };
    try {
      const synth = window.speechSynthesis;
      if (!synth || !window.SpeechSynthesisUtterance) { setTimeout(done, 800); return; }
      const u = new SpeechSynthesisUtterance(text);
      const voices = synth.getVoices() || [];
      const voice = voices.find(v => /en[-_]GB/i.test(v.lang)) || voices.find(v => /^en/i.test(v.lang));
      if (voice) u.voice = voice;
      u.lang = voice ? voice.lang : "en-GB";
      u.rate = 0.95;
      u.onend = done;
      u.onerror = done;
      synth.cancel();
      synth.speak(u);
      // Safety: never wait forever
      setTimeout(done, Math.min(30000, 2500 + text.length * 85));
    } catch (error) {
      done();
    }
  });
}

function pickMime() {
  if (!window.MediaRecorder || !MediaRecorder.isTypeSupported) return "";
  return ["audio/webm;codecs=opus", "audio/ogg;codecs=opus", "audio/webm", "audio/mp4"]
    .find(t => MediaRecorder.isTypeSupported(t)) || "";
}

// Records until stop() or maxSeconds. Calls onTick(seconds, level).
function startRecording(stream, maxSeconds, onTick) {
  const mime = pickMime();
  const options = { audioBitsPerSecond: 24000 };
  if (mime) options.mimeType = mime;

  let recorder;
  try {
    recorder = new MediaRecorder(stream, options);
  } catch (error) {
    recorder = new MediaRecorder(stream);
  }

  const parts = [];
  const started = Date.now();
  let timer = null;
  let ctx = null;
  let analyser = null;
  let buffer = null;

  try {
    const Ctx = window.AudioContext || window.webkitAudioContext;
    ctx = new Ctx();
    const source = ctx.createMediaStreamSource(stream);
    analyser = ctx.createAnalyser();
    analyser.fftSize = 512;
    buffer = new Uint8Array(analyser.fftSize);
    source.connect(analyser);
  } catch (error) { /* level meter is optional */ }

  const result = new Promise(resolve => {
    recorder.ondataavailable = e => { if (e.data && e.data.size) parts.push(e.data); };
    recorder.onstop = () => {
      clearInterval(timer);
      try { if (ctx) ctx.close(); } catch (e) { /* ignore */ }
      const type = recorder.mimeType || mime || "audio/webm";
      resolve({
        blob: new Blob(parts, { type }),
        mime: type.split(";")[0],
        seconds: Math.round((Date.now() - started) / 1000)
      });
    };
  });

  document.documentElement.dataset.eaTest = "1";   // test running: no auto logout (idle-logout.js)
  recorder.start(1000);

  timer = setInterval(() => {
    const seconds = (Date.now() - started) / 1000;
    let level = 0;
    if (analyser) {
      analyser.getByteTimeDomainData(buffer);
      let peak = 0;
      for (let i = 0; i < buffer.length; i++) peak = Math.max(peak, Math.abs(buffer[i] - 128));
      level = Math.min(1, peak / 64);
    }
    if (onTick) onTick(seconds, level);
    if (seconds >= maxSeconds && recorder.state === "recording") recorder.stop();
  }, 200);

  return {
    stop() { if (recorder.state === "recording") recorder.stop(); },
    elapsed() { return (Date.now() - started) / 1000; },
    result
  };
}

function blobToBase64(blob) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result).split(",")[1] || "");
    reader.onerror = () => reject(new Error("Could not read the recording."));
    reader.readAsDataURL(blob);
  });
}

// Audio documents are written without the activity-log copy
// (the log would otherwise store the whole recording twice).
let rawFirestore = null;
async function writeAudioDoc(ref, data) {
  try {
    if (!rawFirestore) {
      rawFirestore = await import("https://www.gstatic.com/firebasejs/10.12.5/firebase-firestore.js");
    }
    await rawFirestore.setDoc(ref, data);
  } catch (error) {
    if (error && error.code === "permission-denied") throw error;
    await setDoc(ref, data);
  }
}

async function saveRecording(rec, meta) {
  const base64 = await blobToBase64(rec.blob);
  const chunks = Math.max(1, Math.ceil(base64.length / CHUNK));
  const audioId = doc(collection(db, "speakingAudio")).id;

  for (let k = 0; k < chunks; k++) {
    await withTimeout(writeAudioDoc(doc(db, "speakingAudio", audioId + "_" + k), {
      studentId: meta.studentId,
      batchId: meta.batchId,
      practiceId: meta.practiceId,
      index: meta.index,
      chunk: k,
      chunks,
      mime: rec.mime,
      seconds: rec.seconds,
      data: base64.slice(k * CHUNK, (k + 1) * CHUNK),
      createdAt: serverTimestamp()
    }), 60000);
  }

  return { audioId, chunks };
}

async function loadRecording(answer) {
  let data = "";
  for (let k = 0; k < (answer.chunks || 1); k++) {
    const snap = await getDoc(doc(db, "speakingAudio", answer.audioId + "_" + k));
    if (!snap.exists()) throw new Error("Recording not found.");
    data += snap.data().data || "";
  }
  return "data:" + (answer.mime || "audio/webm") + ";base64," + data;
}

// A small "load and play" control for one answer
function playerFor(parent, answer) {
  const box = add(parent, "div", "", "margin:6px 0 0");
  const button = add(box, "button", "▶ Load recording (" + fmtTime(answer.seconds || 0) + ")",
    GREY_BTN + ";padding:9px 12px;font-size:13px");
  button.type = "button";
  button.addEventListener("click", async () => {
    button.disabled = true;
    button.textContent = "Loading...";
    try {
      const src = await loadRecording(answer);
      const audio = document.createElement("audio");
      audio.controls = true;
      audio.src = src;
      audio.style.cssText = "width:100%;margin-top:4px";
      box.innerHTML = "";
      box.appendChild(audio);
      audio.play().catch(() => {});
    } catch (error) {
      button.disabled = false;
      button.textContent = "⚠ " + error.message + " – try again";
    }
  });
}

// =====================================
// STUDENT: LIST
// =====================================

async function renderStudentSpeaking() {
  stopEverything();
  const content = $("pageContent");
  if (!content) return;
  content.innerHTML = "";

  const page = add(content, "div", "", "padding:4px 2px 20px");

  const hero = add(page, "div", "",
    "position:relative;overflow:hidden;border-radius:20px;padding:20px 18px 18px;color:white;" +
    "background:linear-gradient(135deg,#0E1630 0%,#1B2B52 60%,#2C4378 100%);" +
    "box-shadow:0 10px 28px rgba(17,26,48,.25)");
  add(hero, "div", "",
    "position:absolute;right:-40px;top:-40px;width:150px;height:150px;border-radius:50%;" +
    "background:radial-gradient(circle,#C9A45C55,transparent 70%)");
  const eyebrow = add(hero, "p", "SPEAKING",
    "position:relative;margin:0;font-size:11px;letter-spacing:2px;color:#C9A45C;font-weight:bold");
  const title = add(hero, "h2", "🎙️ Speaking Practice",
    "position:relative;margin:6px 0 4px;font-size:24px;color:white");
  add(hero, "p", "Listen to the question, then answer out loud. Your teacher will score you.",
    "position:relative;margin:0;font-size:13px;color:#C8D0E4;line-height:1.5");

  const tabBar = add(page, "div", "",
    "display:flex;gap:4px;margin:16px 0 12px;padding:4px;border-radius:14px;background:#EEF1F7");
  const body = add(page, "div", "Loading...");

  let tab = "tests";
  let data = null;

  const tabs = [["tests", "🎙️ Practice"], ["results", "📊 My Results"]].map(([id, text]) => {
    const b = add(tabBar, "button", text);
    b.type = "button";
    b.addEventListener("click", () => { tab = id; draw(); });
    return [b, id, text];
  });

  function draw() {
    tabs.forEach(([b, id, text]) => {
      const on = id === tab;
      const n = data ? (id === "tests" ? data.items.length : data.mine.length) : "";
      b.textContent = text + (n !== "" ? " " + n : "");
      b.style.cssText =
        "flex:1;padding:10px 4px;border:0;border-radius:10px;font-size:13px;" +
        (on ? "background:white;color:#111A30;font-weight:bold;box-shadow:0 2px 8px rgba(17,26,48,.12)"
            : "background:transparent;color:#65718A");
    });
    if (!data) return;
    body.innerHTML = "";

    if (tab === "results") {
      if (!data.mine.length) {
        emptyCard(body, {
          icon: "mic", title: "No recordings yet",
          text: "Finish a speaking practice and your band and feedback will show here.",
          button: "Start speaking practice",
          onClick: () => { tab = "tests"; draw(); }
        });
        return;
      }
      data.mine.forEach(a => body.appendChild(attemptCard(a, data.map.get(a.practiceId), "student")));
      return;
    }

    if (!data.items.length) {
      emptyCard(body, {
        icon: "mic", title: "No speaking practice yet",
        text: "Your teachers will add new speaking questions soon. Open this page again later."
      });
      return;
    }
    data.items.forEach(item => body.appendChild(practiceCard(item, data.mine, data.me)));
  }

  try {
    const me = await loadProfile();
    const course = await myCourse(me);

    if (course === "spoken") {
      eyebrow.textContent = "SPOKEN ENGLISH · COMMUNICATION";
      title.textContent = "🗣️ Communication Practice";
    } else if (course === "ielts") {
      eyebrow.textContent = "IELTS · SPEAKING";
    }

    const queries = [fetchList(query(collection(db, "practiceItems"),
      where("batchIds", "array-contains", "ALL")))];
    if (me.batchId) {
      queries.push(fetchList(query(collection(db, "practiceItems"),
        where("batchIds", "array-contains", me.batchId))));
    }

    const [lists, attempts] = await Promise.all([
      Promise.all(queries),
      fetchList(query(collection(db, "practiceAttempts"), where("studentId", "==", me.uid)))
    ]);

    const map = new Map();
    lists.flat().forEach(item => { if (item.skill === "speaking") map.set(item.id, item); });

    const items = [...map.values()]
      .filter(item => !course || item.course === course)
      .sort((a, b) => toMillis(b.createdAt) - toMillis(a.createdAt));

    const mine = attempts
      .filter(a => a.skill === "speaking")
      .sort((a, b) => toMillis(b.submittedAt) - toMillis(a.submittedAt));

    data = { me, map, items, mine };
    draw();

  } catch (error) {
    console.error("Speaking load error:", error);
    body.textContent = "Unable to load: " + error.message;
  }

  draw();
}

function practiceCard(item, mine, me) {
  const done = mine.filter(a => a.practiceId === item.id);
  const reviewed = done.filter(a => a.status === "reviewed");
  const best = reviewed.reduce((m, a) => Math.max(m, Number(a.score) || 0), -1);
  const spoken = item.course === "spoken";

  const card = document.createElement("div");
  card.style.cssText =
    "position:relative;overflow:hidden;margin:0 0 14px;padding:18px;border-radius:18px;" +
    (spoken
      ? "background:#fff;color:#17233B;border:1px solid #E6EAF2;box-shadow:0 4px 14px rgba(17,26,48,.06)"
      : "color:white;background:linear-gradient(150deg,#111A30 0%,#1F3160 100%);" +
        "box-shadow:0 8px 22px rgba(17,26,48,.22)");

  const top = add(card, "div", "", "display:flex;justify-content:space-between;gap:10px");
  const left = add(top, "div", "", "min-width:0");
  add(left, "p", spoken ? "COMMUNICATION PRACTICE" :
    "IELTS SPEAKING · " + (item.parts || []).map(p => "P" + p.part).join(" + "),
    "margin:0;font-size:11px;letter-spacing:1.5px;font-weight:bold;color:" + (spoken ? "#1746A2" : "#C9A45C"));
  add(left, "h3", item.title || "Speaking practice",
    "margin:6px 0 0;font-size:18px;line-height:1.3;color:" + (spoken ? "#111A30" : "white"));

  const pill = add(top, "div", "",
    "flex:none;align-self:flex-start;text-align:center;padding:6px 10px;border-radius:12px;" +
    (spoken ? "background:#E6EEFF" : "background:#FFFFFF14;border:1px solid #FFFFFF26"));
  if (best >= 0) {
    add(pill, "div", "BEST", "font-size:9px;letter-spacing:1px;font-weight:bold;color:" + (spoken ? "#1746A2" : "#AEB8D0"));
    add(pill, "div", String(best), "font-size:20px;font-weight:bold;line-height:1.1;color:" + (spoken ? "#1746A2" : "#E8C77E"));
  } else {
    add(pill, "div", done.length ? "WAITING" : "NEW",
      "font-size:11px;font-weight:bold;letter-spacing:1px;color:" + (spoken ? "#1746A2" : "#E8C77E"));
  }

  add(card, "p", "🎙️ " + answerCount(item) + " answers  ·  ⏱ about " +
    Math.max(1, Math.round(estimateSeconds(item) / 60)) + " min" + (done.length ? "  ·  🔁 " + done.length + "×" : ""),
    "margin:10px 0 0;font-size:13px;color:" + (spoken ? "#65718A" : "#C8D0E4"));

  const start = add(card, "button", done.length ? "✓ Done – see your result" : "Start speaking  →",
    "width:100%;margin-top:14px;padding:13px;font-size:15px;" +
    (spoken ? "border:0;border-radius:12px;font-weight:bold;background:#1746A2;color:white" : GOLD_BTN));
  start.type = "button";
  start.addEventListener("click", () => renderIntro(item, me));

  return card;
}

function estimateSeconds(item) {
  return stepsOf(item).reduce((sum, s) => {
    if (s.kind === "intro") return sum + 10;
    if (s.kind === "cue") return sum + 60 + (s.p.answerSeconds || 120);
    return sum + (s.seconds || 45) + 5;
  }, 0);
}

// =====================================
// STUDENT: START SCREEN
// =====================================

// Test limits (quota.js): a new test opens only if the student has tests left
async function renderIntro(item, me) {
  if (!(await practiceAllowed(me, "speaking", item))) return;
  return renderIntroNow(item, me);
}
function renderIntroNow(item, me) {
  stopEverything();
  const content = $("pageContent");
  content.innerHTML = "";
  window.scrollTo(0, 0);

  const wrap = add(content, "div", "", "padding:5px 2px 20px");
  const back = add(wrap, "button", "← Back", GREY_BTN);
  back.type = "button";
  back.addEventListener("click", renderStudentSpeaking);

  const card = add(wrap, "div", "",
    "margin-top:14px;border-radius:20px;overflow:hidden;background:#fff;border:1px solid #E6EAF2;" +
    "box-shadow:0 10px 28px rgba(17,26,48,.12)");
  const head = add(card, "div", "",
    "padding:20px 18px;color:white;background:linear-gradient(135deg,#0E1630 0%,#1B2B52 60%,#2C4378 100%)");
  add(head, "p", item.course === "spoken" ? "SPOKEN ENGLISH" : "IELTS SPEAKING",
    "margin:0;font-size:11px;letter-spacing:2px;color:#C9A45C;font-weight:bold");
  add(head, "h2", item.title || "Speaking practice", "margin:6px 0 12px;font-size:22px;color:white");
  const facts = add(head, "div", "", "display:flex;flex-wrap:wrap;gap:8px");
  ["🎙️ " + answerCount(item) + " answers", "⏱ about " + Math.max(1, Math.round(estimateSeconds(item) / 60)) + " min"]
    .concat((item.parts || []).filter(p => p.part).map(p => partName(p.part)))
    .forEach(t => add(facts, "span", t,
      "padding:6px 10px;border-radius:20px;font-size:12px;font-weight:bold;background:#FFFFFF14;" +
      "border:1px solid #FFFFFF26;color:#E6EAF3"));

  const body = add(card, "div", "", "padding:16px 18px 18px");
  add(body, "p", "INSTRUCTIONS TO CANDIDATES",
    "margin:0 0 10px;font-size:11px;letter-spacing:1.5px;color:#B18A42;font-weight:bold");

  [
    ["🎧", "Find a quiet place and use headphones with a microphone if you can.", false],
    ["🔊", "The examiner reads each question aloud. Recording starts automatically after the question.", false],
    ["⛔", "You get ONE try for each answer. You cannot pause, repeat or record again.", true],
    ["⏱", "Each answer has a time limit. Tap \"Finish answer\" when you have finished speaking.", false],
    ["📝", (item.parts || []).some(p => p.kind === "cue")
      ? "Part 2: you get 1 minute to prepare and make notes, then speak for up to 2 minutes."
      : "Answer in full sentences. Give reasons and examples.", false],
    ["🚫", "Do not leave this page until your answers are saved.", true]
  ].forEach(([icon, text, strong]) => {
    const row = add(body, "div", "",
      "display:flex;gap:12px;align-items:flex-start;padding:10px 12px;margin:0 0 8px;border-radius:12px;" +
      (strong ? "background:#FDECEC;border:1px solid #F5C2C2" : "background:#F5F7FB;border:1px solid #E6EAF2"));
    add(row, "span", icon, "flex:none;font-size:18px;line-height:1.4");
    add(row, "span", text, "font-size:14px;line-height:1.55;color:" + (strong ? "#8B1E1E;font-weight:bold" : "#17233B"));
  });

  const micNote = add(body, "p", "", "margin:10px 0 0;font-size:13px;line-height:1.5");

  const agreeRow = add(body, "label", "",
    "display:flex;gap:10px;align-items:center;margin:14px 0 0;font-size:14px;font-weight:bold");
  const agree = document.createElement("input");
  agree.type = "checkbox";
  agree.style.cssText = "width:20px;height:20px;margin:0;flex:none";
  agreeRow.appendChild(agree);
  add(agreeRow, "span", "I have read the instructions and I am ready.");

  const start = add(body, "button", "🎙️ Allow microphone & start",
    "width:100%;margin-top:14px;padding:15px;font-size:16px;opacity:.5;" + GOLD_BTN);
  start.type = "button";
  start.disabled = true;
  agree.addEventListener("change", () => {
    start.disabled = !agree.checked;
    start.style.opacity = agree.checked ? "1" : ".5";
  });

  start.addEventListener("click", async () => {
    if (!me.batchId) {
      micNote.style.color = "#C0392B";
      micNote.textContent = "You are not assigned to a batch yet, so you cannot submit. Please ask your teacher.";
      return;
    }
    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia || !window.MediaRecorder) {
      micNote.style.color = "#C0392B";
      micNote.textContent = "This browser cannot record audio. Please open the app in Google Chrome.";
      return;
    }
    start.disabled = true;
    start.textContent = "Waiting for microphone permission...";
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        audio: { echoCancellation: true, noiseSuppression: true }
      });
      runTest(item, me, stream);
    } catch (error) {
      console.error("Microphone error:", error);
      micNote.style.color = "#C0392B";
      micNote.textContent = "Microphone permission was blocked. Tap the 🔒 icon next to the web " +
        "address, allow the microphone, then try again. (Recording does not work inside Acode – use Chrome.)";
      start.disabled = false;
      start.textContent = "🎙️ Allow microphone & start";
    }
  });
}

// =====================================
// STUDENT: THE TEST
// =====================================

function runTest(item, me, stream) {
  stopEverything();
  cleanup.push(() => stream.getTracks().forEach(t => t.stop()));

  let alive = true;
  cleanup.push(() => { alive = false; });

  const content = $("pageContent");
  content.innerHTML = "";
  window.scrollTo(0, 0);

  const steps = stepsOf(item);
  const totalAnswers = steps.filter(s => s.kind !== "intro").length;
  const startedAt = Date.now();
  const uploads = [];
  const answers = [];
  let answered = 0;
  let current = null;   // active recorder

  cleanup.push(() => { if (current) current.stop(); });

  const wrap = add(content, "div", "", "padding:5px 2px 20px");

  const bar = add(wrap, "div", "",
    "position:sticky;top:0;z-index:5;background:#111A30;color:white;padding:12px 14px;" +
    "border-radius:14px;margin:6px 0 12px;box-shadow:0 8px 20px rgba(17,26,48,.25)");
  const barTop = add(bar, "div", "", "display:flex;justify-content:space-between;align-items:center");
  const where_ = add(barTop, "strong", "", "font-size:15px");
  const count = add(barTop, "span", "", "font-size:13px;font-weight:bold;color:#E8C77E");
  const track = add(bar, "div", "", "height:5px;border-radius:5px;background:#FFFFFF22;margin-top:10px;overflow:hidden");
  const fill = add(track, "div", "", "height:100%;width:0;background:linear-gradient(90deg,#E8C77E,#C9A45C);transition:width .4s");

  const stage = add(wrap, "div");

  function updateBar(step) {
    where_.textContent = item.course === "spoken" ? "🗣️ Conversation" :
      "🎙️ " + partName(step.part) + (step.kind === "q" ? "  ·  Q" + step.n + " of " + step.of : "");
    count.textContent = answered + " / " + totalAnswers + " answered";
    fill.style.width = (answered / totalAnswers * 100) + "%";
  }

  function examinerCard(text, heading) {
    stage.innerHTML = "";
    const card = add(stage, "div", "",
      "padding:20px 18px;border-radius:18px;background:#fff;border:1px solid #E6EAF2;" +
      "box-shadow:0 6px 18px rgba(17,26,48,.08)");
    const who = add(card, "div", "", "display:flex;align-items:center;gap:10px;margin-bottom:12px");
    add(who, "span", "🧑‍🏫",
      "display:grid;place-items:center;width:40px;height:40px;border-radius:50%;background:#E6EEFF;font-size:20px");
    add(who, "strong", heading || "Examiner", "font-size:14px;color:#1746A2");
    add(card, "p", text, "margin:0;font-size:18px;line-height:1.6;color:#111A30;font-weight:600");
    return card;
  }

  function recorderPanel(parent, maxSeconds, minSeconds) {
    const panel = add(parent, "div", "",
      "margin-top:14px;padding:16px;border-radius:16px;background:#111A30;color:white;text-align:center");
    const status = add(panel, "p", "🔊 Listen to the question...",
      "margin:0;font-size:14px;font-weight:bold;color:#E8C77E");
    const clock = add(panel, "div", fmtTime(maxSeconds),
      "font-size:40px;font-weight:bold;margin:8px 0 4px;font-variant-numeric:tabular-nums");
    const meter = add(panel, "div", "",
      "height:8px;border-radius:8px;background:#FFFFFF22;overflow:hidden;margin:6px 0 12px");
    const level = add(meter, "div", "",
      "height:100%;width:0;background:linear-gradient(90deg,#16865B,#7CE0A8);transition:width .15s");
    const finish = add(panel, "button", "Finish answer  →",
      "width:100%;padding:13px;font-size:15px;opacity:.4;" + GOLD_BTN);
    finish.type = "button";
    finish.disabled = true;
    return {
      listening() { status.textContent = "🔊 Listen to the question..."; },
      recording() {
        status.textContent = "🔴 Recording – speak now";
        status.style.color = "#FF8A8A";
      },
      tick(seconds, lvl) {
        clock.textContent = fmtTime(maxSeconds - seconds);
        clock.style.color = maxSeconds - seconds < 10 ? "#FF8A8A" : "white";
        level.style.width = Math.round(lvl * 100) + "%";
        const ok = seconds >= minSeconds;
        finish.disabled = !ok;
        finish.style.opacity = ok ? "1" : ".4";
      },
      onFinish(fn) { finish.addEventListener("click", fn); },
      saving() {
        status.textContent = "✓ Answer recorded";
        status.style.color = "#7CE0A8";
        finish.disabled = true;
        finish.style.opacity = ".4";
      }
    };
  }

  function upload(entry) {
    return saveRecording(entry._rec, {
      studentId: me.uid, batchId: me.batchId, practiceId: item.id, index: entry._index
    }).then(saved => Object.assign(entry, saved))
      .catch(error => { entry._error = error; });
  }

  function wait(ms) {
    return new Promise(resolve => setTimeout(resolve, ms));
  }

  async function recordAnswer(step, panel, maxSeconds, minSeconds, index, extra) {
    panel.recording();
    current = startRecording(stream, maxSeconds, (s, lvl) => panel.tick(s, lvl));
    panel.onFinish(() => { if (current) current.stop(); });
    const rec = await current.result;
    current = null;
    panel.saving();
    answered++;
    updateBar(step);

    const entry = {
      part: step.part,
      kind: step.kind,
      text: extra || step.text || "",
      seconds: rec.seconds,
      mime: rec.mime
    };
    answers[index] = entry;
    entry._rec = rec;
    entry._index = index;

    // Save in the background while the test continues
    uploads.push(upload(entry));
  }

  async function run() {
    let index = 0;

    for (const step of steps) {
      if (!alive) return;
      updateBar(step);

      if (step.kind === "intro") {
        const card = examinerCard(step.text, item.course === "spoken" ? "Teacher" : "Examiner · " + partName(step.part));
        add(card, "p", "🔊 Listen...", "margin:12px 0 0;font-size:13px;color:#9A6A00;font-weight:bold");
        await speakText(step.text);
        await wait(700);
        continue;
      }

      if (step.kind === "q") {
        const card = examinerCard(step.text, item.course === "spoken" ? "Teacher" : "Examiner");
        const panel = recorderPanel(card, step.seconds, 3);
        panel.listening();
        await speakText(step.text);
        if (!alive) return;
        await recordAnswer(step, panel, step.seconds, 3, index++);
        await wait(900);
        continue;
      }

      // Part 2 cue card: 1 minute to prepare, then speak
      const p = step.p;
      stage.innerHTML = "";
      const cue = add(stage, "div", "",
        "padding:20px 18px;border-radius:18px;background:#FFFCF4;border:2px solid #C9A45C;" +
        "box-shadow:0 6px 18px rgba(17,26,48,.08)");
      add(cue, "p", "PART 2 · CUE CARD",
        "margin:0 0 8px;font-size:11px;letter-spacing:1.5px;color:#9A6A00;font-weight:bold");
      add(cue, "h3", p.topic || "", "margin:0 0 10px;font-size:19px;line-height:1.45;color:#111A30");
      add(cue, "p", "You should say:", "margin:0 0 4px;font-weight:bold");
      (p.bullets || []).forEach(b => add(cue, "p", "•  " + b, "margin:3px 0;font-size:15px;line-height:1.5"));
      if (p.finalLine) add(cue, "p", p.finalLine, "margin:8px 0 0;font-size:15px;line-height:1.5");

      const prep = add(stage, "div", "",
        "margin-top:14px;padding:16px;border-radius:16px;background:#111A30;color:white;text-align:center");
      const prepStatus = add(prep, "p", "📝 Preparation time – make notes",
        "margin:0;font-size:14px;font-weight:bold;color:#E8C77E");
      const prepClock = add(prep, "div", "1:00",
        "font-size:40px;font-weight:bold;margin:8px 0;font-variant-numeric:tabular-nums");
      const notes = document.createElement("textarea");
      notes.rows = 4;
      notes.placeholder = "Your notes (only for you – not saved)";
      notes.style.cssText = INPUT + ";background:white;color:#17233B;border-radius:10px;margin:4px 0 10px";
      prep.appendChild(notes);
      const ready = add(prep, "button", "I'm ready – start speaking  →",
        "width:100%;padding:13px;font-size:15px;" + GOLD_BTN);
      ready.type = "button";

      await speakText("Here is your topic. " + (p.topic || "") + ". You have one minute to prepare.");
      if (!alive) return;

      await new Promise(resolve => {
        const prepStart = Date.now();
        const timer = setInterval(() => {
          const left = (p.prepSeconds || 60) - (Date.now() - prepStart) / 1000;
          prepClock.textContent = fmtTime(left);
          if (left <= 0 || !alive) { clearInterval(timer); resolve(); }
        }, 250);
        ready.addEventListener("click", () => { clearInterval(timer); resolve(); });
        cleanup.push(() => { clearInterval(timer); resolve(); });
      });
      if (!alive) return;

      prepStatus.textContent = "🗣️ Now speak about the topic";
      ready.remove();
      prepClock.remove();
      await speakText("All right. Remember you have one to two minutes for this. Please start speaking now.");
      if (!alive) return;

      const panel = recorderPanel(stage, p.answerSeconds || 120, 20);
      await recordAnswer(step, panel, p.answerSeconds || 120, 20, index++, "Cue card: " + (p.topic || ""));
      await wait(900);
    }

    if (!alive) return;
    await finish();
  }

  async function finish() {
    stopEverything();   // releases the microphone
    alive = true;

    stage.innerHTML = "";
    const card = add(stage, "div", "", CARD + ";text-align:center;padding:26px 18px");
    add(card, "div", "☁️", "font-size:44px");
    add(card, "h2", "Saving your answers...", "margin:10px 0 6px");
    const note = add(card, "p", "Please keep this page open.", MUTED);
    const retry = add(card, "button", "↻ Try saving again", BTN + ";margin-top:14px;display:none;width:100%");
    retry.type = "button";

    async function save() {
      retry.style.display = "none";
      note.style.color = "#65718A";
      note.textContent = "Uploading recordings... (" + answers.length + ")";
      try {
        await Promise.all(uploads);
        const missing = answers.filter(a => !a.audioId);
        if (missing.length) {
          throw new Error(missing.length + " recording(s) could not be saved" +
            (missing[0]._error ? " (" + missing[0]._error.message + ")" : "") + ".");
        }

        {
        const saveBatch = writeBatch(db);
        saveBatch.set(attemptRef(item.id, me.uid), {
          practiceId: item.id,
          practiceTitle: item.title || "",
          skill: "speaking",
          task: item.course === "spoken" ? "spoken" : "ielts-speaking",
          batchId: me.batchId,
          batchName: me.batchName || "",
          studentId: me.uid,
          studentName: me.name || "Student",
          studentEmail: me.email || "",
          answerText: JSON.stringify({ v: 1, answers },
            (key, value) => key.startsWith("_") ? undefined : value),
          wordCount: answers.length,
          timeSpentSeconds: Math.round((Date.now() - startedAt) / 1000),
          status: "submitted",
          submittedAt: serverTimestamp()
        });
        addUsage(saveBatch, me.uid, "speaking");
        await withTimeout(saveBatch.commit());
      }

        stage.innerHTML = "";
        const done = add(stage, "div", "", CARD + ";text-align:center;padding:26px 18px");
        add(done, "div", "✅", "font-size:48px");
        add(done, "h2", "Well done!", "margin:10px 0 6px");
        add(done, "p", answers.length + " answers recorded in " +
          fmtTime((Date.now() - startedAt) / 1000) + ". Your teacher will listen and give you a band score.",
          MUTED + ";line-height:1.6");
        const back = add(done, "button", "Back to Speaking", BTN + ";width:100%;margin-top:16px");
        back.type = "button";
        back.addEventListener("click", renderStudentSpeaking);

      } catch (error) {
        console.error("Speaking save error:", error);
        note.style.color = "#C0392B";
        note.textContent = "Could not save: " + error.message + " Check your internet and try again.";
        retry.style.display = "block";
      }
    }

    retry.addEventListener("click", () => {
      // Upload again only the answers that failed
      uploads.length = 0;
      answers.filter(a => !a.audioId).forEach(a => {
        delete a._error;
        uploads.push(upload(a));
      });
      save();
    });
    await save();
  }

  run().catch(error => {
    console.error("Speaking test error:", error);
    stage.innerHTML = "";
    add(stage, "p", "Something went wrong: " + error.message, "color:#C0392B");
  });
}

// =====================================
// ATTEMPT CARD (student, teacher, admin)
// =====================================

function attemptCard(attempt, item, mode) {
  const answers = readAnswers(attempt);
  const reviewed = attempt.status === "reviewed";
  const band = reviewed ? Number(attempt.score) : null;
  const [bg, fg] = bandColour(band);
  const { scores, text } = readCriteria(attempt.feedback);

  const card = document.createElement("div");
  card.style.cssText =
    "margin:0 0 12px;padding:14px;border-radius:16px;background:#fff;color:#17233B;" +
    "border:1px solid #E6EAF2;box-shadow:0 4px 14px rgba(17,26,48,.06)";

  if (mode !== "student") {
    const who = add(card, "div", "",
      "display:flex;justify-content:space-between;gap:8px;margin-bottom:10px;padding-bottom:10px;" +
      "border-bottom:1px solid #F0F2F6");
    const name = add(who, "div", "", "min-width:0");
    add(name, "strong", attempt.studentName || "Student", "font-size:15px");
    add(name, "div", attempt.studentEmail || "", MUTED);
    add(who, "span", attempt.batchName || "",
      "flex:none;align-self:flex-start;padding:4px 9px;border-radius:20px;font-size:12px;" +
      "font-weight:bold;background:#EEF1F7;color:#45506A");
  }

  const row = add(card, "div", "", "display:flex;gap:14px;align-items:center");
  const circle = add(row, "div", "",
    "flex:none;display:grid;place-items:center;width:58px;height:58px;border-radius:50%;" +
    "background:" + bg + ";color:" + fg + ";text-align:center;line-height:1");
  const inner = add(circle, "div");
  add(inner, "div", reviewed ? String(band) : "⏳", "font-size:" + (reviewed ? "20px" : "22px") + ";font-weight:bold");
  if (reviewed) add(inner, "div", "BAND", "font-size:8px;letter-spacing:1px;margin-top:2px");

  const info = add(row, "div", "", "flex:1;min-width:0");
  add(info, "strong", attempt.practiceTitle || "Speaking practice", "font-size:15px;color:#111A30");
  add(info, "div", reviewed ? "Scored by " + (attempt.reviewedByName || "teacher") : "Waiting for your teacher's score",
    "margin-top:3px;font-size:13px;font-weight:bold;color:" + (reviewed ? fg : "#9A6A00"));
  add(info, "div", fmtDate(attempt.submittedAt) + "  ·  " + answers.length + " answers",
    "margin-top:2px;font-size:12px;color:#8A94AA");

  if (reviewed && Object.keys(scores).length) {
    const grid = add(card, "div", "", "display:grid;grid-template-columns:repeat(4,1fr);gap:6px;margin-top:12px");
    CRITERIA.forEach(([key, name]) => {
      const box = add(grid, "div", "", "padding:7px 4px;border-radius:10px;background:#F5F7FB;text-align:center");
      add(box, "div", key, "font-size:12px;font-weight:bold;color:#65718A");
      add(box, "div", scores[key] !== undefined ? String(scores[key]) : "–", "font-size:16px;font-weight:bold");
      box.title = name;
    });
  }

  if (reviewed && text.trim()) {
    add(card, "p", text.trim(),
      "margin:10px 0 0;padding:10px 12px;border-radius:10px;background:#FFF6E3;white-space:pre-wrap;" +
      "font-size:14px;line-height:1.6");
  }

  // Students see only their score after the test, not the questions or recordings
  if (mode === "student") return card;

  const open = add(card, "button", mode === "student" ? "🎧 Listen to my answers  ›" : "🎧 Listen & score  ›",
    "width:100%;margin-top:12px;padding:10px;border:0;border-radius:10px;font-size:13px;" +
    "font-weight:bold;background:#F3F6FF;color:#1746A2");
  open.type = "button";

  let box = null;
  open.addEventListener("click", () => {
    if (box) {
      box.remove();
      box = null;
      return;
    }
    box = add(card, "div", "", "margin-top:10px");
    if (!answers.length) add(box, "p", "No recordings found.", MUTED);
    answers.forEach((a, i) => {
      const q = add(box, "div", "", "padding:10px 0;border-top:1px solid #F0F2F6");
      add(q, "p", (i + 1) + ". " + (a.part ? partName(a.part) + " – " : "") + (a.text || ""),
        "margin:0;font-size:14px;font-weight:bold;line-height:1.5");
      if (a.audioId) playerFor(q, a);
      else add(q, "p", "Recording missing.", MUTED);
    });
    if (mode !== "student") addReviewForm(box, attempt);
  });

  return card;
}

function addReviewForm(parent, attempt) {
  const form = add(parent, "div", "",
    "margin-top:12px;padding:14px;border-radius:14px;background:#F5F7FB;border:1px solid #E1E6EF");
  add(form, "p", "SCORE THIS SPEAKING", "margin:0 0 8px;font-size:11px;letter-spacing:1.5px;color:#B18A42;font-weight:bold");

  const old = readCriteria(attempt.feedback);
  const selects = {};

  CRITERIA.forEach(([key, name]) => {
    label(form, name);
    const s = document.createElement("select");
    s.style.cssText = INPUT + ";margin:6px 0 10px";
    const blank = document.createElement("option");
    blank.value = "";
    blank.textContent = "Choose band";
    s.appendChild(blank);
    for (let b = 9; b >= 0; b -= 0.5) {
      const o = document.createElement("option");
      o.value = String(b);
      o.textContent = String(b);
      s.appendChild(o);
    }
    if (old.scores[key] !== undefined) s.value = String(old.scores[key]);
    form.appendChild(s);
    selects[key] = s;
  });

  const overall = add(form, "p", "", "margin:4px 0 10px;font-size:15px;font-weight:bold;color:#1746A2");
  function calc() {
    const values = CRITERIA.map(([k]) => parseFloat(selects[k].value));
    if (values.some(v => Number.isNaN(v))) {
      overall.textContent = "Overall band: choose all four scores";
      return null;
    }
    const band = roundBand(values.reduce((a, b) => a + b, 0) / values.length);
    overall.textContent = "Overall band: " + band;
    return band;
  }
  Object.values(selects).forEach(s => s.addEventListener("change", calc));
  calc();

  label(form, "Feedback for the student");
  const feedback = document.createElement("textarea");
  feedback.rows = 4;
  feedback.maxLength = 4500;
  feedback.placeholder = "What was good, what to improve (pronunciation, vocabulary, grammar)...";
  feedback.style.cssText = INPUT;
  feedback.value = old.text;
  form.appendChild(feedback);

  const save = add(form, "button", attempt.status === "reviewed" ? "Update Score" : "Save Score", BTN);
  save.type = "button";
  save.style.width = "100%";
  const note = add(form, "p", "", "margin-top:8px;font-size:13px");

  save.addEventListener("click", async () => {
    const band = calc();
    note.style.color = "#D34A4A";
    if (band === null) {
      note.textContent = "Choose a band for all four criteria.";
      return;
    }
    const tag = "[" + CRITERIA.map(([k]) => k + " " + selects[k].value).join(" | ") + "]";
    const text = (tag + "\n" + feedback.value.trim()).slice(0, 5000);

    save.disabled = true;
    save.textContent = "Saving...";
    try {
      await withTimeout(updateDoc(doc(db, "practiceAttempts", attempt.id), {
        status: "reviewed",
        score: band,
        feedback: text,
        reviewedBy: profile.uid,
        reviewedByName: profile.name || "Teacher",
        reviewedAt: serverTimestamp()
      }));
      attempt.status = "reviewed";
      attempt.score = band;
      attempt.feedback = text;
      note.style.color = "#16865B";
      note.textContent = "✓ Score saved: band " + band;
      save.textContent = "Update Score";
    } catch (error) {
      console.error("Speaking review error:", error);
      note.textContent = "Could not save: " + error.message;
      save.textContent = attempt.status === "reviewed" ? "Update Score" : "Save Score";
    } finally {
      save.disabled = false;
    }
  });
}

// =====================================
// TEACHER + ADMIN: RECORDINGS
// =====================================

async function renderReviews(container) {
  container.innerHTML = `
    <label style="display:block;font-size:12px;font-weight:bold">Show</label>
    <select id="spFilter" style="${INPUT}">
      <option value="waiting">Waiting for a score</option>
      <option value="reviewed">Already scored</option>
      <option value="all">All recordings</option>
    </select>
    <label style="display:block;font-size:12px;font-weight:bold">Batch</label>
    <select id="spBatch" style="${INPUT}"><option value="">All</option></select>
    <div id="spSummary" style="margin:6px 0;font-weight:bold"></div>
    <div id="spList">Loading...</div>
  `;

  const filter = $("spFilter");
  const batchSelect = $("spBatch");
  const summary = $("spSummary");
  const list = $("spList");
  let attempts = [];
  const items = new Map();

  function render() {
    const shown = attempts.filter(a =>
      (!batchSelect.value || a.batchId === batchSelect.value) &&
      (filter.value === "all" ||
       (filter.value === "waiting" ? a.status !== "reviewed" : a.status === "reviewed")));
    const waiting = attempts.filter(a => a.status !== "reviewed").length;
    summary.textContent = shown.length + " shown  ·  " + waiting + " waiting for a score";
    list.innerHTML = "";
    if (!shown.length) {
      if (filter.value === "waiting") {
        emptyCard(list, {
          icon: "check", ok: true, small: true, title: "Nothing waiting to score",
          text: "All recordings here have a band. New ones will show here when students send them."
        });
      } else {
        emptyCard(list, {
          icon: "mic", small: true, title: "No recordings here yet",
          text: "Recordings that students send will show here. Try another batch or filter."
        });
      }
      return;
    }
    shown
      .sort((a, b) => toMillis(b.submittedAt) - toMillis(a.submittedAt))
      .forEach(a => list.appendChild(attemptCard(a, items.get(a.practiceId), "review")));
  }

  try {
    const batches = await activeBatches();
    let allowed = batches;

    if (profile.role === "admin") {
      attempts = await fetchList(query(collection(db, "practiceAttempts"), where("skill", "==", "speaking")));
    } else {
      const ids = teacherBatchIds(profile);
      allowed = batches.filter(b => ids.includes(b.id));
      if (!ids.length) {
        list.textContent = "You have no assigned batches. Please contact Admin.";
        return;
      }
      attempts = (await Promise.all(ids.map(id =>
        fetchList(query(collection(db, "practiceAttempts"), where("batchId", "==", id)))
      ))).flat().filter(a => a.skill === "speaking");
    }

    (await fetchList(query(collection(db, "practiceItems"), where("skill", "==", "speaking"))))
      .forEach(item => items.set(item.id, item));

    allowed.forEach(b => {
      const o = document.createElement("option");
      o.value = b.id;
      o.textContent = b.name;
      batchSelect.appendChild(o);
    });

    filter.addEventListener("change", render);
    batchSelect.addEventListener("change", render);
    render();

  } catch (error) {
    console.error("Speaking reviews error:", error);
    list.textContent = "Unable to load: " + error.message;
  }
}

async function renderTeacherSpeaking() {
  stopEverything();
  const content = $("pageContent");
  if (!content) return;
  content.innerHTML = `
    <div style="padding:5px">
      <h2>🎙️ Speaking Reviews</h2>
      <p style="${MUTED}">Listen to your students' answers and give a band for each criterion.</p>
      <div id="tsBox" style="margin-top:12px"></div>
    </div>
  `;
  try {
    profile = await loadProfile();
    await renderReviews($("tsBox"));
  } catch (error) {
    $("tsBox").textContent = error.message;
  }
}

// =====================================
// ADMIN: CREATE / EDIT
// =====================================

const SAMPLE_IELTS = {
  title: "IELTS Speaking Test 1 – Hometown & Travel",
  course: "ielts",
  part1: "Where is your hometown?\nWhat do you like most about your hometown?\n" +
    "Has your hometown changed much in recent years?\nDo you prefer living in a city or in the countryside? Why?",
  part1Seconds: 45,
  topic: "Describe a journey you remember well.",
  bullets: "where you went\nhow you travelled\nwho you went with",
  finalLine: "and explain why you remember this journey well.",
  part2Seconds: 120,
  part3: "Why do people like to travel to other countries?\n" +
    "How has travel changed compared to the past?\n" +
    "Do you think tourism always helps a country? Why or why not?",
  part3Seconds: 75
};

const SAMPLE_SPOKEN = {
  title: "Daily Life – Talking About Yourself",
  course: "spoken",
  prompts: "Please introduce yourself.\nWhat do you usually do in the morning?\n" +
    "What is your favourite food, and why do you like it?\nTell me about your best friend.\n" +
    "What did you do last weekend?",
  promptSeconds: 45
};

function audiencePicker(parent, batches, selected = ["ALL"], isMock = false) {
  label(parent, "Who can see this?");
  const mode = document.createElement("select");
  mode.style.cssText = INPUT;
  [["ALL", "All batches"], ["SOME", "Selected batches only"], ["NONE", "Hidden (draft)"], ["MOCK", "🎯 Mock Test only (not in practice)"]].forEach(([v, t]) => {
    const o = document.createElement("option");
    o.value = v;
    o.textContent = t;
    mode.appendChild(o);
  });
  parent.appendChild(mode);

  const boxes = add(parent, "div", "", "margin:0 0 12px;padding:10px;background:#F5F7FB;border-radius:10px");
  const checks = batches.map(batch => {
    const row = add(boxes, "label", "",
      "display:flex;align-items:center;gap:10px;margin:6px 0;font-weight:normal;font-size:14px");
    const check = document.createElement("input");
    check.type = "checkbox";
    check.value = batch.id;
    check.style.cssText = "width:auto;margin:0";
    check.checked = selected.includes(batch.id);
    row.appendChild(check);
    add(row, "span", batch.name);
    return check;
  });

  mode.value = isMock ? "MOCK" : selected.includes("ALL") ? "ALL" : selected.length ? "SOME" : "NONE";
  const mockNote = document.createElement("p");
  mockNote.textContent = "🎯 Mock Test only: students will NOT see this in practice. " +
    "You can choose it when you create a Mock day.";
  mockNote.style.cssText = "margin:-6px 0 12px;padding:8px 10px;border-radius:10px;" +
    "background:#FFF1EB;color:#B0421F;font-size:12px;font-weight:bold";
  parent.appendChild(mockNote);

  const sync = () => { boxes.style.display = mode.value === "SOME" ? "block" : "none"; mockNote.style.display = mode.value === "MOCK" ? "block" : "none"; };
  mode.addEventListener("change", sync);
  sync();

  const getter = () => {
    if (mode.value === "ALL") return ["ALL"];
    if (mode.value === "NONE" || mode.value === "MOCK") return [];
    return checks.filter(c => c.checked).map(c => c.value);
  };
  getter.isMock = () => mode.value === "MOCK";
  return getter;
}

function lines(text) {
  return String(text || "").split("\n").map(l => l.trim()).filter(Boolean);
}

function timeSelect(parent, labelText, options, value) {
  label(parent, labelText);
  const s = document.createElement("select");
  s.style.cssText = INPUT;
  options.forEach(sec => {
    const o = document.createElement("option");
    o.value = sec;
    o.textContent = sec >= 60 ? (sec / 60) + " minute" + (sec > 60 ? "s" : "") : sec + " seconds";
    if (sec % 60 && sec > 60) o.textContent = fmtTime(sec) + " minutes";
    s.appendChild(o);
  });
  s.value = String(value);
  parent.appendChild(s);
  return s;
}

function textArea(parent, labelText, rows, value, placeholder) {
  label(parent, labelText);
  const t = document.createElement("textarea");
  t.rows = rows;
  t.value = value || "";
  t.placeholder = placeholder || "";
  t.style.cssText = INPUT;
  parent.appendChild(t);
  return t;
}

// Turns a saved item back into form values
function formValues(item) {
  if (!item) return null;
  const v = { title: item.title, course: item.course };
  (item.parts || []).forEach(p => {
    if (p.part === 1) { v.part1 = p.questions.join("\n"); v.part1Seconds = p.answerSeconds; }
    if (p.part === 2) {
      v.topic = p.topic; v.bullets = (p.bullets || []).join("\n");
      v.finalLine = p.finalLine; v.part2Seconds = p.answerSeconds;
    }
    if (p.part === 3) { v.part3 = p.questions.join("\n"); v.part3Seconds = p.answerSeconds; }
    if (p.part === 0) { v.prompts = p.questions.join("\n"); v.promptSeconds = p.answerSeconds; }
  });
  return v;
}

function speakingForm(parent, batches, item, onSave) {
  const v = formValues(item) || {};

  label(parent, "Title");
  const title = document.createElement("input");
  title.type = "text";
  title.maxLength = 150;
  title.value = v.title || "";
  title.placeholder = "Example: IELTS Speaking Test 1";
  title.style.cssText = INPUT;
  parent.appendChild(title);

  label(parent, "Course");
  const course = document.createElement("select");
  course.style.cssText = INPUT;
  Object.entries(COURSES).forEach(([value, text]) => {
    const o = document.createElement("option");
    o.value = value;
    o.textContent = text + (value === "spoken" ? " (Communication)" : " (Part 1, 2, 3)");
    course.appendChild(o);
  });
  course.value = v.course || "ielts";
  parent.appendChild(course);

  const getAudience = audiencePicker(parent, batches, item ? (item.batchIds || []) : ["ALL"], !!(item && item.forMock));

  // IELTS parts
  const ielts = add(parent, "div");
  const p1 = add(ielts, "div", "", "padding:12px;border-radius:12px;background:#F5F7FB;margin:0 0 12px");
  add(p1, "strong", "Part 1 – Introduction & interview (optional)", "display:block;margin-bottom:6px;color:#1746A2");
  const part1 = textArea(p1, "Questions – one per line", 5, v.part1, "Where is your hometown?\nDo you work or study?");
  const part1Seconds = timeSelect(p1, "Time for each answer", [30, 45, 60], v.part1Seconds || 45);

  const p2 = add(ielts, "div", "", "padding:12px;border-radius:12px;background:#FFFCF4;border:1px solid #F0E2C0;margin:0 0 12px");
  add(p2, "strong", "Part 2 – Cue card (optional)", "display:block;margin-bottom:6px;color:#9A6A00");
  label(p2, "Topic");
  const topic = document.createElement("input");
  topic.type = "text";
  topic.value = v.topic || "";
  topic.placeholder = "Describe a journey you remember well.";
  topic.style.cssText = INPUT;
  p2.appendChild(topic);
  const bullets = textArea(p2, "You should say: (one point per line)", 3, v.bullets, "where you went\nhow you travelled");
  label(p2, "Last line");
  const finalLine = document.createElement("input");
  finalLine.type = "text";
  finalLine.value = v.finalLine || "";
  finalLine.placeholder = "and explain why you remember this journey well.";
  finalLine.style.cssText = INPUT;
  p2.appendChild(finalLine);
  const part2Seconds = timeSelect(p2, "Speaking time (after 1 minute to prepare)", [60, 90, 120], v.part2Seconds || 120);

  const p3 = add(ielts, "div", "", "padding:12px;border-radius:12px;background:#F5F7FB;margin:0 0 12px");
  add(p3, "strong", "Part 3 – Discussion (optional)", "display:block;margin-bottom:6px;color:#1746A2");
  const part3 = textArea(p3, "Questions – one per line", 4, v.part3, "Why do people like to travel?");
  const part3Seconds = timeSelect(p3, "Time for each answer", [45, 60, 75, 90], v.part3Seconds || 75);

  // Spoken English
  const spoken = add(parent, "div", "", "padding:12px;border-radius:12px;background:#F5F7FB;margin:0 0 12px");
  add(spoken, "strong", "Conversation questions", "display:block;margin-bottom:6px;color:#1746A2");
  const prompts = textArea(spoken, "Questions – one per line", 6, v.prompts,
    "Please introduce yourself.\nWhat do you usually do in the morning?");
  const promptSeconds = timeSelect(spoken, "Time for each answer", [30, 45, 60, 90], v.promptSeconds || 45);

  function syncCourse() {
    ielts.style.display = course.value === "ielts" ? "block" : "none";
    spoken.style.display = course.value === "spoken" ? "block" : "none";
  }
  course.addEventListener("change", syncCourse);
  syncCourse();

  const save = add(parent, "button", item ? "Save Changes" : "✓ Create", BTN);
  save.type = "button";
  save.style.cssText += ";width:100%;margin-top:6px;padding:14px";
  const message = add(parent, "p", "", "margin-top:10px;font-size:13px;white-space:pre-wrap");

  save.addEventListener("click", async () => {
    message.style.color = "#D34A4A";
    if (!title.value.trim()) { message.textContent = "Add a title."; return; }

    const parts = [];
    if (course.value === "spoken") {
      const qs = lines(prompts.value);
      if (!qs.length) { message.textContent = "Add at least one conversation question."; return; }
      parts.push({ part: 0, kind: "questions", questions: qs.slice(0, 20), answerSeconds: Number(promptSeconds.value) });
    } else {
      const q1 = lines(part1.value);
      const q3 = lines(part3.value);
      if (q1.length) parts.push({ part: 1, kind: "questions", questions: q1.slice(0, 15), answerSeconds: Number(part1Seconds.value) });
      if (topic.value.trim()) {
        parts.push({
          part: 2, kind: "cue", topic: topic.value.trim(), bullets: lines(bullets.value).slice(0, 6),
          finalLine: finalLine.value.trim(), prepSeconds: 60, answerSeconds: Number(part2Seconds.value)
        });
      }
      if (q3.length) parts.push({ part: 3, kind: "questions", questions: q3.slice(0, 12), answerSeconds: Number(part3Seconds.value) });
      if (!parts.length) { message.textContent = "Add questions for at least one part."; return; }
    }

    save.disabled = true;
    save.textContent = "Saving...";
    try {
      await onSave({
        title: title.value.trim(),
        course: course.value,
        task: course.value === "spoken" ? "spoken" : "ielts-speaking",
        batchIds: getAudience(),
        forMock: getAudience.isMock(),
        parts,
        questionCount: parts.reduce((n, p) => n + (p.kind === "cue" ? 1 : p.questions.length), 0)
      });
    } catch (error) {
      console.error("Save speaking error:", error);
      message.textContent = "Could not save: " + error.message;
      save.disabled = false;
      save.textContent = item ? "Save Changes" : "✓ Create";
    }
  });

  return {
    fill(sample) {
      title.value = sample.title;
      course.value = sample.course;
      part1.value = sample.part1 || "";
      topic.value = sample.topic || "";
      bullets.value = sample.bullets || "";
      finalLine.value = sample.finalLine || "";
      part3.value = sample.part3 || "";
      prompts.value = sample.prompts || "";
      syncCourse();
    }
  };
}

async function renderAdminTests(box) {
  box.innerHTML = "";
  const form = add(box, "div", "", CARD);
  const heading = add(box, "h3", "Speaking practice", "margin-top:20px");
  const list = add(box, "div", "Loading...");

  let batches = [];
  let attempts = [];

  async function load() {
    list.textContent = "Loading...";
    try {
      let items;
      [batches, items, attempts] = await Promise.all([
        activeBatches(),
        fetchList(query(collection(db, "practiceItems"), where("skill", "==", "speaking"))),
        fetchList(query(collection(db, "practiceAttempts"), where("skill", "==", "speaking")))
      ]);
      items.sort((a, b) => toMillis(b.createdAt) - toMillis(a.createdAt));

      form.innerHTML = "";
      add(form, "h3", "Create Speaking Practice", "margin:0 0 8px");

      const samples = add(form, "div", "", "display:flex;gap:8px;margin:0 0 12px");
      const s1 = add(samples, "button", "Fill IELTS sample", GREY_BTN + ";flex:1;font-size:13px");
      const s2 = add(samples, "button", "Fill Spoken sample", GREY_BTN + ";flex:1;font-size:13px");
      s1.type = "button";
      s2.type = "button";

      const fields = speakingForm(form, batches, null, async data => {
        await withTimeout(setDoc(doc(collection(db, "practiceItems")), {
          skill: "speaking",
          ...data,
          createdBy: profile.uid,
          createdByName: profile.name || "Admin",
          createdAt: serverTimestamp()
        }));
        await load();
      });
      s1.addEventListener("click", () => fields.fill(SAMPLE_IELTS));
      s2.addEventListener("click", () => fields.fill(SAMPLE_SPOKEN));

      heading.textContent = "Speaking practice (" + items.length + ")";
      list.innerHTML = "";
      if (!items.length) {
        list.textContent = "Nothing created yet.";
        return;
      }
      {
        const practice = items.filter(i => !i.forMock);
        const mocks = items.filter(i => i.forMock);
        [["📚 Practice tests (" + practice.length + ") – students see these", practice, "#1746A2"],
         ["🎯 Mock Test questions (" + mocks.length + ") – only used inside a Mock Test", mocks, "#B0421F"]]
          .forEach(([text, group, colour]) => {
            const h = document.createElement("h4");
            h.textContent = text;
            h.style.cssText = "margin:16px 0 6px;color:" + colour;
            list.appendChild(h);
            if (!group.length) {
              const p = document.createElement("p");
              p.textContent = "None yet.";
              p.style.cssText = MUTED;
              list.appendChild(p);
            }
            group.forEach(item => list.appendChild(itemCard(item)));
          });
      }
    } catch (error) {
      console.error("Admin speaking load error:", error);
      list.textContent = "Unable to load: " + error.message;
    }
  }

  function audienceText(item) {
    const ids = Array.isArray(item.batchIds) ? item.batchIds : [];
    if (item.forMock) return "🎯 Mock Test only (hidden from practice)";
    if (ids.includes("ALL")) return "All batches";
    if (!ids.length) return "Hidden from students";
    return ids.map(id => (batches.find(b => b.id === id) || {}).name || id).join(", ");
  }

  function itemCard(item) {
    const used = attempts.filter(a => a.practiceId === item.id);
    const waiting = used.filter(a => a.status !== "reviewed").length;

    const card = document.createElement("div");
    card.style.cssText = CARD;
    badge(card, COURSES[item.course] || "Speaking", item.course === "spoken" ? "#E6EEFF" : "#111A30",
      item.course === "spoken" ? "#1746A2" : "#E8C77E");
    (item.parts || []).filter(p => p.part).forEach(p => badge(card, partName(p.part), "#FFF3DC", "#9A6A00"));
    badge(card, answerCount(item) + " answers", "#E8EDFF", "#344A9A");
    badge(card, used.length + " attempt(s)" + (waiting ? " · " + waiting + " waiting" : ""), "#F1E8FF", "#6A3DB8");

    add(card, "h3", item.title || "Speaking practice", "margin:8px 0 4px");
    add(card, "p", "Visible to: " + audienceText(item), "font-weight:bold;color:#16865B;font-size:13px");

    const buttons = add(card, "div", "", "display:flex;flex-wrap:wrap;gap:8px;margin-top:10px");
    const editBtn = add(buttons, "button", "✏️ Edit", BTN);
    editBtn.type = "button";
    const delBtn = add(buttons, "button", "🗑 Delete", DANGER_BTN);
    delBtn.type = "button";

    const edit = add(card, "div", "", "display:none;margin-top:14px;padding-top:12px;border-top:1px solid #E1E6EF");
    let built = false;
    editBtn.addEventListener("click", () => {
      if (!built) {
        speakingForm(edit, batches, item, async data => {
          await withTimeout(updateDoc(doc(db, "practiceItems", item.id), data));
          await load();
        });
        built = true;
      }
      edit.style.display = edit.style.display === "none" ? "block" : "none";
    });

    delBtn.addEventListener("click", async () => {
      if (used.length) {
        alert("Students have already recorded answers (" + used.length + "), so it cannot be deleted. " +
          "Edit it and choose \"Hidden (draft)\" instead.");
        return;
      }
      if (!(await eaConfirm("Delete \"" + item.title + "\" permanently?"))) return;
      delBtn.disabled = true;
      try {
        await withTimeout(deleteDoc(doc(db, "practiceItems", item.id)));
        await load();
      } catch (error) {
        alert("Could not delete: " + error.message);
        delBtn.disabled = false;
      }
    });

    return card;
  }

  await load();
}

async function renderAdminSpeaking(tab = "tests") {
  stopEverything();
  const content = $("pageContent");
  if (!content) return;
  content.innerHTML = `
    <div style="padding:5px">
      <h2>🎙️ Speaking Practice</h2>
      <p style="${MUTED}">
        Create IELTS Speaking tests and Spoken English practice. Teachers and
        Admin listen to the recordings and give band scores.
      </p>
      <div style="display:flex;gap:8px;margin:12px 0">
        <button id="asTabT" type="button"></button>
        <button id="asTabR" type="button"></button>
      </div>
      <div id="asBox"></div>
    </div>
  `;
  const tabT = $("asTabT");
  const tabR = $("asTabR");
  tabT.textContent = "Tests";
  tabR.textContent = "Recordings & Scores";
  tabT.style.cssText = (tab === "tests" ? BTN : GREY_BTN) + ";flex:1";
  tabR.style.cssText = (tab === "reviews" ? BTN : GREY_BTN) + ";flex:1";
  tabT.addEventListener("click", () => renderAdminSpeaking("tests"));
  tabR.addEventListener("click", () => renderAdminSpeaking("reviews"));

  try {
    profile = await loadProfile();
  } catch (error) {
    $("asBox").textContent = error.message;
    return;
  }

  if (tab === "reviews") await renderReviews($("asBox"));
  else await renderAdminTests($("asBox"));
}

// =====================================
// CONNECT TO THE APP
// =====================================

function addButtons() {
  const adminAnchor = document.querySelector('#adminDashboard [data-page="adminTestResults"]');
  if (adminAnchor && !document.querySelector('[data-page="adminSpeaking"]')) {
    const button = document.createElement("button");
    button.className = "tool-item";
    button.dataset.page = "adminSpeaking";
    button.innerHTML = "🎙️ <span>Speaking Practice</span> ›";
    adminAnchor.before(button);
  }

  const teacherList = document.querySelector("#teacherDashboard .tools-list");
  if (teacherList && !document.querySelector('[data-page="teacherSpeaking"]')) {
    const button = document.createElement("button");
    button.className = "tool-item";
    button.dataset.page = "teacherSpeaking";
    button.innerHTML = "🎙️ <span>Speaking Reviews</span> ›";
    const anchor = teacherList.querySelector('[data-page="teacherProgress"]');
    if (anchor) anchor.before(button);
    else teacherList.appendChild(button);
  }
}

addButtons();

onAuthStateChanged(auth, async user => {
  profile = null;
  stopEverything();
  if (!user) return;
  addButtons();
  try {
    const snap = await getDoc(doc(db, "users", user.uid));
    if (snap.exists() && auth.currentUser?.uid === user.uid) {
      profile = { ...snap.data(), uid: user.uid };
    }
  } catch (error) {
    console.error("Speaking profile error:", error);
  }
});

document.addEventListener("click", event => {
  if (event.target.closest("#backBtn")) stopEverything();

  const button = event.target.closest("[data-page]");
  if (!button) return;
  stopEverything();

  if (!profile || profile.status !== "active") return;

  const page = button.dataset.page;
  let handler = null;

  if (page === "speaking" && profile.role === "student") handler = renderStudentSpeaking;
  else if (page === "teacherSpeaking" && profile.role === "teacher") handler = renderTeacherSpeaking;
  else if (page === "adminSpeaking" && profile.role === "admin") handler = () => renderAdminSpeaking("tests");

  if (!handler) return;

  event.preventDefault();
  event.stopImmediatePropagation();
  showContent();
  handler();
}, true);
