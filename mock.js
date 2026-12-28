// =====================================================
// ENGLISH ACHIEVERS
// FULL IELTS MOCK TEST
// Admin: creates a mock day (date, start time, tests) and Speaking
//        time slots, choosing an examiner and a video link for each
// Student: registers, books a Speaking time, takes Listening →
//          Reading → Writing on the day, joins Speaking by video
// Listening & Reading: band at once. Writing & Speaking: scored by
// the batch teacher / slot examiner (or Admin). Overall band at the end.
// =====================================================

import {
  auth, db, doc, getDoc, getDocs, setDoc, updateDoc, deleteDoc, writeBatch,
  collection, query, where, serverTimestamp, onAuthStateChanged
} from "./firebase.js";
import { examPaper } from "./task-image.js";
import {
  withStaffKeys, createMock, openPaper, mockKey, markWithKey, withPapers, dropMock
} from "./answer-keys.js";
import {
  roomFields, ensureAdmit, photoPicker, speakingModeOf, speakingRoomOf, admitStage, openAdmit, studentGate, openRoom, invigilatorSection, ms as roomMs
} from "./mock-room.js";

import { quotaFor, usageOf, addUsage, takeBackMock } from "./quota.js";
import { LOOK, withIcon, heroTitle, metaRow, emptyCard, examShell, examRule, goButton } from "./ea-premium.js";
const $ = id => document.getElementById(id);

const CARD =
  "padding:16px;border:1px solid #E1E6EF;border-radius:14px;margin:12px 0;background:#fff;color:#17233B";
const INPUT = "width:100%;box-sizing:border-box;padding:12px;margin:7px 0 12px";
const BTN = "padding:12px 14px;background:#1746a2;color:white;border:0;border-radius:8px;font-weight:bold";
const GREY_BTN = "padding:11px 14px;background:#E8EDFF;color:#344A9A;border:0;border-radius:8px;font-weight:bold";
const DANGER_BTN = "padding:11px 14px;background:#FDECEC;color:#C0392B;border:0;border-radius:8px;font-weight:bold";
// The main button: logo blue with white text (was a gold gradient)
const GOLD_BTN =
  "border:0;border-radius:12px;font-weight:bold;color:#fff;background:#283593;" +
  "box-shadow:0 6px 16px rgba(40,53,147,.22)";
// the same button on a dark blue card
const WHITE_BTN = "border:0;border-radius:12px;font-weight:bold;color:#283593;background:#fff";
const MUTED = "color:#65718A;font-size:13px";

const WRITING_MINUTES = 60;
const SPEAKING_CRITERIA = [
  ["FC", "Fluency & Coherence"], ["LR", "Lexical Resource"],
  ["GRA", "Grammatical Range & Accuracy"], ["P", "Pronunciation"]
];

let profile = null;
let timerHandle = null;

function stopTimer() {
  delete document.documentElement.dataset.eaTest;
  if (timerHandle) { clearInterval(timerHandle); timerHandle = null; }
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

function fmtTime(seconds) {
  const s = Math.max(0, Math.round(seconds));
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  return (h ? h + ":" + String(m).padStart(2, "0") : m) + ":" + String(s % 60).padStart(2, "0");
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

function storageGet(key) {
  try { return localStorage.getItem(key); } catch (e) { return null; }
}
function storageSet(key, value) {
  try { if (value) localStorage.setItem(key, value); else localStorage.removeItem(key); } catch (e) { /* ignore */ }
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

function teacherBatchIds(p) {
  return (Array.isArray(p.assignedBatches) ? p.assignedBatches : [])
    .map(item => typeof item === "string" ? item : item?.id)
    .filter(Boolean);
}

async function activeBatches() {
  const items = await fetchList(query(collection(db, "batches"), where("status", "==", "active")));
  return items.map(b => ({ id: b.id, name: b.name || b.id, ieltsModule: b.ieltsModule || "" }))
    .sort((a, b) => a.name.localeCompare(b.name));
}

async function studentCourse(me) {
  let c = me.ieltsModule || "";
  if (!c && me.batchId) {
    try {
      const snap = await getDoc(doc(db, "batches", me.batchId));
      c = snap.exists() ? snap.data().ieltsModule || "" : "";
    } catch (e) { /* ignore */ }
  }
  return c === "general" ? "general" : "academic";
}

// "2026-12-11" + "10:00" → time in ms (phone's local time)
function at(date, time) {
  if (!date) return 0;
  return new Date(date + "T" + (time || "00:00") + ":00").getTime();
}

function niceDate(date, time) {
  const ms = at(date, time);
  if (!ms) return "";
  return new Date(ms).toLocaleString(undefined, {
    weekday: "short", day: "numeric", month: "short", hour: "numeric", minute: "2-digit"
  });
}

function roundBand(v) {
  return Math.round(v * 2) / 2;
}

// parts of a mock day (a partial mock has fewer; old mock days have all four)
const ALL_PARTS = ["listening", "reading", "writing", "speaking"];
function partsOf(x) {
  return x && Array.isArray(x.parts) && x.parts.length ? x.parts : ALL_PARTS;
}
const hasPart = (x, p) => partsOf(x).includes(p);
const speakingOnly = x => partsOf(x).length === 1 && hasPart(x, "speaking");

function overallOf(r) {
  const all = { listening: r.listening?.band, reading: r.reading?.band, writing: r.writingBand, speaking: r.speakingBand };
  const bands = partsOf(r).map(p => all[p]);
  if (bands.some(b => typeof b !== "number")) return null;
  return roundBand(bands.reduce((a, b) => a + b, 0) / bands.length);
}
// The saved overall band; a partial mock is always worked out from its own parts
function overallBand(r) {
  if (partsOf(r).length < ALL_PARTS.length) return overallOf(r);
  return typeof r.overall === "number" ? r.overall : overallOf(r);
}

function bandColour(band) {
  if (typeof band !== "number") return ["#EEF1F7", "#45506A"];
  if (band >= 7) return ["#E3F7EC", "#13794F"];
  if (band >= 5.5) return ["#E6EEFF", "#1746A2"];
  if (band >= 4.5) return ["#FFF1D6", "#9A6A00"];
  return ["#FDE8E8", "#B42318"];
}

function countWords(text) {
  return (String(text || "").trim().match(/\S+/g) || []).length;
}

function videoLink(session, slot) {
  if (slot.meetLink) return slot.meetLink;
  return "https://meet.jit.si/EnglishAchievers-" +
    String(session.id || "mock").slice(0, 8) + "-" + slot.id;
}

function openLink(url) {
  const w = window.open(url, "_blank");
  if (!w) location.href = url;
}

// =====================================
// BAND CARD (student, teacher, admin)
// =====================================

function bandGrid(parent, r) {
  // a partial mock shows only the parts it has
  const boxes = [
    ["🎧", "L", r.listening?.band, "listening"],
    ["📖", "R", r.reading?.band, "reading"],
    ["✍️", "W", r.writingBand, "writing"],
    ["🎙️", "S", r.speakingBand, "speaking"]
  ].filter(b => hasPart(r, b[3]));
  boxes.push(["⭐", "Overall", overallBand(r)]);
  const grid = add(parent, "div", "", "display:grid;grid-template-columns:repeat(" + boxes.length + ",1fr);gap:6px;margin-top:10px");
  boxes.forEach(([icon, name, band], k) => {
    const i = k === boxes.length - 1 ? 4 : k;
    const [bg, fg] = bandColour(band);
    const box = add(grid, "div", "",
      "padding:8px 2px;border-radius:12px;text-align:center;background:" + (i === 4 ? "#111A30" : bg));
    add(box, "div", icon + " " + name,
      "font-size:11px;font-weight:bold;color:" + (i === 4 ? "#E8C77E" : fg));
    add(box, "div", typeof band === "number" ? String(band) : "⏳",
      "font-size:" + (i === 4 ? "20px" : "17px") + ";font-weight:bold;margin-top:2px;color:" +
      (i === 4 ? "white" : fg));
  });
}

// =====================================
// STUDENT: MOCK PAGE
// =====================================

async function renderStudentMock() {
  stopTimer();
  const content = $("pageContent");
  if (!content) return;
  content.innerHTML = "";

  const page = add(content, "div", "", "padding:4px 2px 20px");
  const hero = add(page, "div", "", LOOK.hero);
  hero.className = "mk-hero";
  add(hero, "div", "", LOOK.glow);
  add(hero, "p", "IELTS · FULL MOCK TEST",
    "position:relative;margin:0;font-size:11px;letter-spacing:2px;color:" + LOOK.eyebrow + ";font-weight:bold");
  heroTitle(add(hero, "h2", "", "position:relative;margin:8px 0 6px;font-size:23px;color:white"), "award", "Mock Test");
  add(hero, "p", "Register, book your Speaking time, and sit a full IELTS test, just like the real exam day.",
    "position:relative;margin:0;font-size:13px;color:" + LOOK.sub + ";line-height:1.5");

  const body = add(page, "div", "Loading...", "margin-top:14px");

  try {
    const me = await loadProfile();
    if (!me.batchId) {
      body.textContent = "";
      emptyCard(body, { icon: "users", title: "No batch yet",
        text: "You need to be in a batch before you can register for a mock test." });
      return;
    }
    const course = await studentCourse(me);

    const [sessions, mine] = await Promise.all([
      fetchList(collection(db, "mockSessions")),
      fetchList(query(collection(db, "mockResults"), where("studentId", "==", me.uid)))
    ]);

    await finishMockMarks(mine, sessions);

    body.innerHTML = "";
    const myIds = new Set(mine.map(r => r.sessionId));

    // My registrations
    if (mine.length) {
      withIcon(add(body, "h3", "", "margin:6px 0 10px;color:" + LOOK.ink), "calendar", "My mock tests", { size: 18 });
      mine.sort((a, b) => at(b.examDate, b.startTime) - at(a.examDate, a.startTime))
        .forEach(r => body.appendChild(myCard(r, sessions.find(s => s.id === r.sessionId), me, course, mine)));
    }

    // Open for registration
    const open = sessions.filter(s =>
      s.registrationOpen !== false &&
      !myIds.has(s.id) &&
      at(s.examDate, s.startTime) > Date.now() &&
      ((s.batchIds || []).includes("ALL") || (s.batchIds || []).includes(me.batchId)))
      .sort((a, b) => at(a.examDate, a.startTime) - at(b.examDate, b.startTime));

    withIcon(add(body, "h3", "", "margin:20px 0 10px;color:" + LOOK.ink), "plus", "Register for a mock test", { size: 18 });
    // Walk-in students: only as many tests as they paid for.
    // A Speaking-only mock day uses a bought Speaking test, any other a mock test.
    const quota = await quotaFor(me);
    const usage = await usageOf(me.uid);
    const kindOf = s => speakingOnly(s) ? "speaking" : "mock";
    const leftOf = k => isFinite(quota[k]) ? Math.max(0, quota[k] - (Number(usage[k]) || 0)) : Infinity;
    const showKinds = ["mock"].concat(me.walkPack && typeof me.walkPack === "object" ? ["speaking"] : []);
    showKinds.forEach(k => {
      if (!isFinite(quota[k]) || (k === "speaking" && !quota[k])) return;
      const used = Number(usage[k]) || 0;
      const q = add(body, "p", "",
        "margin:0 0 10px;padding:10px 14px;border-radius:12px;background:#ECEEFB;color:#1A2270;font-weight:bold;font-size:14px");
      withIcon(q, k === "speaking" ? "mic" : "target",
        (k === "speaking" ? "Speaking tests (live): " : "Full mock tests: ") + used + " used of " + quota[k] + " · " + leftOf(k) + " left");
      q.style.display = "flex";
      q.style.justifyContent = "flex-start";
    });
    const canTake = open.filter(s => leftOf(kindOf(s)) > 0);
    if (open.length && !canTake.length && showKinds.some(k => isFinite(quota[k]))) {
      emptyCard(body, { icon: "target", title: "All your tests are used",
        text: "You have used all the tests you bought for these days. To take another one, please contact English Achievers." });
      return;
    }
    if (!canTake.length) {
      emptyCard(body, { icon: "calendar", title: "No mock test open yet",
        text: "No mock test is open for registration right now. Please check again later." });
    }
    canTake.forEach(s => body.appendChild(registerCard(s, me, course)));

  } catch (error) {
    console.error("Mock load error:", error);
    body.textContent = "Unable to load: " + error.message;
  }
}

function registerCard(session, me, course) {
  const card = document.createElement("div");
  card.style.cssText = LOOK.card + ";border-left:5px solid #C8102E";
  add(card, "h3", session.title || "Mock Test", "margin:0 0 8px;color:" + LOOK.ink);
  const noSpeak = !hasPart(session, "speaking");
  const written = partsOf(session).filter(p => p !== "speaking").map(p => p[0].toUpperCase() + p.slice(1));
  const facts = metaRow(card, [
    ...(written.length ? [["calendar", (written.length === 3 ? "Listening, Reading & Writing" : written.join(" & ")) + ": " +
      niceDate(session.examDate, session.startTime)]] : []),
    noSpeak ? ["mic", "No Speaking in this mock"] :
    ["mic", "Speaking: " + new Date(at(session.speakingDate || session.examDate)).toLocaleDateString(undefined,
      { weekday: "short", day: "numeric", month: "short" }) + ", choose your time below"]
  ], "display:grid;gap:6px;margin:0 0 12px;font-size:14px;color:" + LOOK.muted);
  facts.querySelectorAll(".ea-wi").forEach(x => { x.style.whiteSpace = "normal"; x.style.alignItems = "flex-start"; });

  const slotBox = add(card, "div", noSpeak ? "" : "Loading Speaking times...", MUTED);
  const message = add(card, "p", "", "font-size:13px;margin:8px 0 0");

  (async () => {
    const taken = noSpeak ? new Set() : new Set((await fetchList(query(collection(db, "mockSlots"),
      where("sessionId", "==", session.id)))).map(x => x.slotId));
    slotBox.innerHTML = "";
    const free = noSpeak ? [{ id: "", time: "" }] : (session.slots || []).filter(sl => !taken.has(sl.id));
    if (!free.length) {
      add(slotBox, "p", "All Speaking times are booked. Please contact your teacher.", "color:#C0392B;font-weight:bold");
      return;
    }
    const select = document.createElement("select");
    select.style.cssText = INPUT;
    free.forEach(sl => {
      const o = document.createElement("option");
      o.value = sl.id;
      o.textContent = sl.time + (sl.examinerName ? "  ·  Examiner: " + sl.examinerName : "");
      select.appendChild(o);
    });
    if (!noSpeak) {
      label(slotBox, "Choose your Speaking time");
      slotBox.appendChild(select);
    }

    // Speaking face-to-face or video (when the mock day allows both)
    let modeSel = null;
    if (session.speakingMode === "both" && !noSpeak) {
      label(slotBox, "How will you take Speaking?");
      modeSel = document.createElement("select");
      modeSel.style.cssText = INPUT;
      [["room", "👤 Face-to-face in the test room (like the real test)"], ["video", "🎥 Video call"]].forEach(([v, t]) => {
        const o = document.createElement("option"); o.value = v; o.textContent = t; modeSel.appendChild(o);
      });
      slotBox.appendChild(modeSel);
      add(slotBox, "p", "You can switch to a video call later if you cannot come.", "margin:-6px 0 8px;font-size:12px;color:#65718A");
    }

    // like the real test: photo + ID document at registration
    const picker = photoPicker(slotBox, { photo: me.photo || null });

    const btn = add(slotBox, "button", "", "width:100%;padding:13px;font-size:15px;" + GOLD_BTN);
    btn.type = "button";
    const btnLabel = () => withIcon(btn, "done", noSpeak ? "Register" : "Register & book this time", { size: 17 });
    btnLabel();
    btn.addEventListener("click", async () => {
      const slot = free.find(sl => sl.id === select.value);
      if (!slot) return;
      const missing = picker.check();
      if (missing) { message.style.color = "#C0392B"; message.textContent = missing; return; }
      if (!(await eaConfirm("Register for " + (session.title || "this mock") + "?" + (noSpeak ? "" : "\nSpeaking time: " + slot.time)))) return;
      btn.disabled = true;
      btn.textContent = "Booking...";
      message.textContent = "";
      try {
        // Book the time first – if someone else just took it, this fails
        if (!noSpeak) await withTimeout(setDoc(doc(db, "mockSlots", session.id + "_" + slot.id), {
          sessionId: session.id, slotId: slot.id, studentId: me.uid, createdAt: serverTimestamp()
        }));
        const reg = {
          sessionId: session.id,
          sessionTitle: session.title || "Mock Test",
          examDate: session.examDate,
          startTime: session.startTime,
          speakingDate: session.speakingDate || session.examDate,
          studentId: me.uid,
          studentName: me.name || "Student",
          studentEmail: me.email || "",
          batchId: me.batchId,
          batchName: me.batchName || "",
          course,
          slotId: slot.id,
          slotTime: slot.time,
          speakingExaminerId: slot.examinerId || "",
          speakingExaminerName: slot.examinerName || "",
          ...(modeSel ? { speakingMode: modeSel.value } : {}),
          ...(Array.isArray(session.parts) ? { parts: session.parts } : {}),
          stage: "registered",
          createdAt: serverTimestamp()
        };
        // registration + 1 on the student's mock counter in one write (the server checks the limit)
        const regBatch = writeBatch(db);
        regBatch.set(doc(db, "mockResults", session.id + "_" + me.uid), reg);
        addUsage(regBatch, me.uid, speakingOnly(session) ? "speaking" : "mock");
        await withTimeout(regBatch.commit());
        // admit card with the photo and ID (can't be changed later)
        await ensureAdmit(reg, session, me, picker.value());
        renderStudentMock();
      } catch (error) {
        console.error("Mock register error:", error);
        message.style.color = "#C0392B";
        message.textContent = /permission/i.test(error.message)
          ? "Sorry, this Speaking time was just booked by someone else. Please choose another time."
          : "Could not register: " + error.message;
        btn.disabled = false;
        btnLabel();
      }
    });
  })().catch(error => { slotBox.textContent = "Unable to load times: " + error.message; });

  return card;
}

function myCard(r, session, me, course, mine = []) {
  const card = document.createElement("div");
  card.style.cssText = LOOK.fullCard;

  add(card, "p", (course === "general" ? "GENERAL TRAINING" : "ACADEMIC") + " · MOCK TEST",
    "margin:0;font-size:11px;letter-spacing:1.5px;color:" + LOOK.eyebrow + ";font-weight:bold");
  add(card, "h3", r.sessionTitle || "Mock Test", "margin:6px 0 10px;font-size:19px;color:white");

  const start = at(r.examDate, r.startTime);
  // "No late entry" (0): only a few minutes to tap Start after it begins
  const noLate = !!session && Number(session.lateMinutes) === 0;
  const late = noLate ? 5 * 60000 : ((session && session.lateMinutes) || 30) * 60000;
  const speakAt = at(r.speakingDate || r.examDate, r.slotTime);
  const stage = r.stage || "registered";

  const rows = add(card, "div", "", "padding:10px 12px;border-radius:12px;background:#FFFFFF0D;border:1px solid #FFFFFF14");
  rows.className = "mk-rows";   // keep the page restyler from turning it white
  const line = (icon, text, done) => add(rows, "div", icon + "  " + text + (done ? "  ✓" : ""),
    "padding:5px 0;font-size:14px;color:" + (done ? "#7CE0A8" : "#E6EAF3"));
  const noSpeak = !hasPart(r, "speaking");
  const written = partsOf(r).filter(p => p !== "speaking").map(p => p[0].toUpperCase() + p.slice(1));
  if (written.length) line(partsOf(r).map(p => ({ listening: "🎧", reading: "📖", writing: "✍️" })[p] || "").join(""), written.join(", ") + " – " + niceDate(r.examDate, r.startTime),
    stage === "done");
  const spMode = speakingModeOf(r, session);
  if (!noSpeak) line(spMode === "room" ? "👤" : "🎙️", "Speaking (" + (spMode === "room" ? "face-to-face" : "video call") + ") – " +
    niceDate(r.speakingDate || r.examDate, r.slotTime) +
    (r.speakingExaminerName ? " · " + r.speakingExaminerName : ""), typeof r.speakingBand === "number");

  const action = add(card, "div", "", "margin-top:14px");
  const now = Date.now();
  const room = session && (session.needStart || session.checkIn);
  // with a Start button, late entry counts from the moment it was pressed
  const startedMs = session && session.needStart ? roomMs(session.startedAt) : 0;
  const lateFrom = session && session.needStart ? (startedMs || Infinity) : start;
  const opensFrom = session && session.needStart ? start - 30 * 60000 : start;

  // Admit card (made from the profile; invigilators see the same photo)
  let admit = null;
  const admitReady = session && stage !== "done"
    ? ensureAdmit(r, session, me).then(a => { admit = a; return a; }).catch(() => null)
    : Promise.resolve(null);
  if (session && stage !== "done") {
    const ac = add(card, "button", "🪪 My admit card",
      "width:100%;margin-top:12px;padding:11px;border-radius:12px;font-weight:bold;font-size:14px;" +
      "background:#FFFFFF14;color:#fff;border:1px solid #FFFFFF33");
    ac.type = "button";
    admitReady.then(a => { if (a && !a.photo) ac.textContent = "🪪 My admit card  ·  ⚠️ add your photo"; });
    ac.addEventListener("click", async () => {
      ac.disabled = true;
      const a = admit || await admitReady;
      ac.disabled = false;
      openAdmit({ ...(a || {}), speakingMode: spMode }, session, a2 => { admit = a2; ac.textContent = "🪪 My admit card"; });
    });
  }

  if (!session) {
    add(action, "p", "This mock test was removed by Admin.", "color:#FFD27A;font-size:13px");
  } else if (!written.length) {
    // Speaking-only day: nothing to start here; cancel until the Speaking time
    if (stage === "registered" && typeof r.speakingBand !== "number" && now < speakAt) {
      const cancel = add(action, "button", "Cancel my registration",
        "padding:9px 12px;border-radius:8px;border:1px solid #FFFFFF33;background:transparent;color:#C8D0E4;font-size:12px");
      cancel.type = "button";
      cancel.addEventListener("click", async () => {
        if (!(await eaConfirm("Cancel your registration and free your Speaking time?"))) return;
        try {
          const cb = writeBatch(db);
          cb.delete(doc(db, "mockResults", r.id));
          takeBackMock(cb, r.studentId || auth.currentUser.uid, r.id, "speaking");
          await cb.commit();
          if (r.slotId) await deleteDoc(doc(db, "mockSlots", r.sessionId + "_" + r.slotId));
          renderStudentMock();
        } catch (error) { alert("Could not cancel: " + error.message); }
      });
    }
  } else if (stage !== "done") {
    if (now < opensFrom) {
      const wait = add(action, "p", "", "margin:0;font-size:14px;font-weight:bold;color:#E8C77E");
      const tick = () => {
        if (Date.now() >= opensFrom) { renderStudentMock(); return; }
        const left = (start - Date.now()) / 1000;
        wait.textContent = "⏳ Starts in " + (left > 86400 ? Math.floor(left / 86400) + " day(s) " : "") +
          fmtTime(left % 86400);
      };
      tick();
      stopTimer();
      document.documentElement.dataset.eaTest = "1";   // test running: no auto logout (idle-logout.js)
      timerHandle = setInterval(() => { if (!document.body.contains(wait)) stopTimer(); else tick(); }, 1000);

      if (stage === "registered") {
        const cancel = add(action, "button", "Cancel my registration",
          "margin-top:10px;padding:9px 12px;border-radius:8px;border:1px solid #FFFFFF33;background:transparent;color:#C8D0E4;font-size:12px");
        cancel.type = "button";
        cancel.addEventListener("click", async () => {
          if (!(await eaConfirm(noSpeak ? "Cancel your registration?" : "Cancel your registration and free your Speaking time?"))) return;
          try {
            // give the mock test back to the student's counter in the same write
            try {
              const cb = writeBatch(db);
              cb.delete(doc(db, "mockResults", r.id));
              takeBackMock(cb, r.studentId || auth.currentUser.uid, r.id, "mock");
              await cb.commit();
            } catch (e) {
              // registrations made before the counter existed: just remove them
              await deleteDoc(doc(db, "mockResults", r.id));
            }
            if (r.slotId) await deleteDoc(doc(db, "mockSlots", r.sessionId + "_" + r.slotId));
            renderStudentMock();
          } catch (error) {
            alert("Could not cancel: " + error.message);
          }
        });
      }
    } else if (stage === "registered" && now > lateFrom + late) {
      add(action, "p", noLate
        ? "⛔ The test has started. Late entry is not allowed. Please contact Admin."
        : "⛔ The start time has passed (late entry closes " + Math.round(late / 60000) +
        " minutes after the start). Please contact Admin.", "margin:0;color:#FFB4B4;font-size:13px;line-height:1.5");
    } else {
      const startButton = () => {
        action.innerHTML = "";
        const go = add(action, "button", "", "width:100%;padding:14px;font-size:16px;" + WHITE_BTN);
        go.type = "button";
        withIcon(go, "go", stage === "registered" ? "Start Mock Test" : "Continue Mock Test", { size: 18, after: true });
        go.addEventListener("click", () => runExam(r, session, me));
      };
      if (room && stage === "registered") {
        // wait for check-in and the invigilator's Start (live)
        add(action, "p", "Loading...", "margin:0;color:#C8D0E4;font-size:13px");
        admitReady.then(a => studentGate(action, r, session, a, startButton, s2 => {
          const st = roomMs(s2.startedAt);
          if (s2.needStart && st && Date.now() > st + late) {
            action.innerHTML = "";
            add(action, "p", noLate
              ? "⛔ The test has started. Late entry is not allowed. Please contact the invigilator."
              : "⛔ Late entry closed " + Math.round(late / 60000) +
              " minutes after the start. Please contact the invigilator or Admin.",
              "margin:0;color:#FFB4B4;font-size:13px;line-height:1.5");
            return false;
          }
          return true;
        }));
      } else {
        startButton();
      }
    }
  }

  // Speaking: face-to-face room, or video call (a student may switch)
  const speakBox = add(card, "div");
  if (session && !noSpeak && typeof r.speakingBand !== "number") {
    const canSwitch = session.speakingMode === "both" && now < speakAt;
    const switchBtn = (text, to) => {
      const sw = add(speakBox, "button", text,
        "width:100%;margin-top:8px;padding:10px;border-radius:12px;font-size:13px;font-weight:bold;" +
        "background:transparent;color:#E8C77E;border:1px dashed #E8C77E88");
      sw.type = "button";
      sw.addEventListener("click", async () => {
        if (!(await eaConfirm(to === "video"
          ? "Take your Speaking test by video call instead of coming to the room?\nYour time stays " + (r.slotTime || "") + "."
          : "Come to the test room for a face-to-face Speaking test?\nYour time stays " + (r.slotTime || "") + "."))) return;
        sw.disabled = true;
        try {
          await updateDoc(doc(db, "mockResults", r.id), { speakingMode: to, speakingModeAt: serverTimestamp() });
          renderStudentMock();
        } catch (error) { alert("Could not change: " + error.message); sw.disabled = false; }
      });
    };
    if (spMode === "room") {
      const box = add(speakBox, "div", "", "margin-top:10px;padding:10px 12px;border-radius:12px;background:#FFFFFF10;border:1px solid #FFFFFF26");
      box.className = "mk-rows";
      add(box, "p", "👤 Face-to-face Speaking at " + (r.slotTime || "") + " · " + speakingRoomOf(session),
        "margin:0;font-size:14px;font-weight:bold;color:#E6EAF3");
      add(box, "p", "Come 10 minutes early and wait outside the room until the examiner calls you.",
        "margin:4px 0 0;font-size:12px;color:#C8D0E4");
      if (canSwitch) switchBtn("Can't come? Switch to a video call", "video");
    }
  }
  if (session && !noSpeak && typeof r.speakingBand !== "number" && spMode === "video") {
    const slot = (session.slots || []).find(sl => sl.id === r.slotId) || { id: r.slotId };
    const canJoin = now >= speakAt - 10 * 60000 && now <= speakAt + 45 * 60000;
    const join = add(speakBox, "button", canJoin ? "🎥 Join Speaking video call" :
      "🎥 Speaking video opens 10 min before " + (r.slotTime || ""),
      "width:100%;margin-top:10px;padding:12px;border-radius:12px;font-weight:bold;font-size:14px;" +
      (canJoin ? "border:0;background:#16865B;color:white" : "background:transparent;color:#AEB8D0;border:1px solid #FFFFFF33"));
    join.type = "button";
    join.disabled = !canJoin;
    join.addEventListener("click", () => openLink(videoLink(session, slot)));
    if (canJoin) {
      add(speakBox, "p", "Allow camera and microphone. Keep your video ON for the whole Speaking test.",
        "margin:6px 0 0;font-size:12px;color:#C8D0E4");
    }
    if (session.speakingMode === "both" && now < speakAt) {
      const sw = add(speakBox, "button", "Switch back to face-to-face in the room",
        "width:100%;margin-top:8px;padding:10px;border-radius:12px;font-size:13px;font-weight:bold;" +
        "background:transparent;color:#C8D0E4;border:1px dashed #FFFFFF44");
      sw.type = "button";
      sw.addEventListener("click", async () => {
        if (!(await eaConfirm("Come to the test room for a face-to-face Speaking test?"))) return;
        sw.disabled = true;
        try {
          await updateDoc(doc(db, "mockResults", r.id), { speakingMode: "room", speakingModeAt: serverTimestamp() });
          renderStudentMock();
        } catch (error) { alert("Could not change: " + error.message); sw.disabled = false; }
      });
    }
  }

  // Results
  const res = add(card, "div", "", "margin-top:12px");
  if (r.listening || r.reading || typeof r.writingBand === "number" || typeof r.speakingBand === "number") {
    add(res, "p", "YOUR BANDS", "margin:0;font-size:11px;letter-spacing:1.5px;color:#C9A45C;font-weight:bold");
    bandGrid(res, r);
    const pending = [];
    if (stage === "done" && hasPart(r, "writing") && typeof r.writingBand !== "number") pending.push("Writing");
    if (!noSpeak && typeof r.speakingBand !== "number") pending.push("Speaking");
    if (pending.length && stage === "done") {
      add(res, "p", "⏳ Waiting for " + pending.join(" & ") + " scores from your examiner.",
        "margin:8px 0 0;font-size:12px;color:#C8D0E4");
    }
    const wText = String(r.writingFeedback || "").replace(/^\[[^\]]*\]\s*/, "").trim();
    const sText = String(r.speakingFeedback || "").replace(/^\[[^\]]*\]\s*/, "").trim();
    if (wText) add(res, "p", "✍️ " + wText,
      "margin:8px 0 0;padding:10px;border-radius:10px;background:#FFFFFF12;font-size:13px;line-height:1.5;white-space:pre-wrap");
    if (sText) add(res, "p", "🎙️ " + sText,
      "margin:8px 0 0;padding:10px;border-radius:10px;background:#FFFFFF12;font-size:13px;line-height:1.5;white-space:pre-wrap");
    resultDetails(res, r, me, mine);
  }

  return card;
}

// More about one result: CEFR level, correct answers, criteria, target band,
// change since the last mock, and the full report (PDF) once it is published.
function cefrOf(b) {
  if (typeof b !== "number") return "";
  if (b >= 8.5) return "C2";
  if (b >= 7) return "C1";
  if (b >= 5.5) return "B2";
  if (b >= 4) return "B1";
  return "A2";
}
function resultDetails(res, r, me, mine) {
  const overall = overallBand(r);
  const box = add(res, "div", "", "margin-top:10px;padding:12px;border-radius:12px;background:#FFFFFF0F;font-size:13px;line-height:1.6;color:#E4E9F5");
  if (typeof overall === "number") {
    const top = add(box, "div", "", "display:flex;align-items:center;gap:8px;flex-wrap:wrap;margin-bottom:6px");
    add(top, "b", "Overall " + overall.toFixed(1), "font-size:15px;color:#fff");
    add(top, "span", "CEFR " + cefrOf(overall), "padding:2px 9px;border-radius:10px;background:#C8102E;color:#fff;font-size:12px;font-weight:bold");
    // change since the previous finished mock
    const t = x => at(x.examDate, x.startTime);
    const prev = (mine || []).filter(x => x.id !== r.id && t(x) < t(r))
      .map(x => ({ x, o: overallBand(x) }))
      .filter(y => typeof y.o === "number").sort((a, b) => t(b.x) - t(a.x))[0];
    if (prev) {
      const d = Math.round((overall - prev.o) * 10) / 10;
      add(top, "span", (d > 0 ? "▲ +" + d : d < 0 ? "▼ " + d : "= same") + " since last mock",
        "font-size:12px;font-weight:bold;color:" + (d > 0 ? "#7BE0A6" : d < 0 ? "#FF9C9C" : "#C8D0E4"));
    }
  }
  const lines = [];
  const lr = [];
  if (r.listening && typeof r.listening.correct === "number") lr.push("🎧 Listening " + r.listening.correct + "/" + (r.listening.total || 40) + " correct");
  if (r.reading && typeof r.reading.correct === "number") lr.push("📖 Reading " + r.reading.correct + "/" + (r.reading.total || 40) + " correct");
  if (lr.length) lines.push(lr.join(" · "));
  const w = readTag(r.writingFeedback).scores;
  if (typeof r.writingBand === "number" && (w.T1 || w.T2)) lines.push("✍️ Writing – Task 1: " + (w.T1 ?? "–") + " · Task 2: " + (w.T2 ?? "–"));
  const sp = readTag(r.speakingFeedback).scores;
  if (typeof r.speakingBand === "number" && SPEAKING_CRITERIA.some(([k]) => typeof sp[k] === "number"))
    lines.push("🎙️ Speaking – " + SPEAKING_CRITERIA.map(([k]) => k + " " + (sp[k] ?? "–")).join(" · "));
  lines.forEach(l => add(box, "div", l));

  // target band
  const target = Number(me && me.targetBand);
  if (target && typeof overall === "number") {
    const tb = add(box, "div", "", "margin-top:8px");
    const head = add(tb, "div", "", "display:flex;justify-content:space-between;font-size:12px;color:#C8D0E4");
    add(head, "span", "🎯 Target band " + target.toFixed(1));
    add(head, "span", overall >= target ? "Reached! 🎉" : (Math.round((target - overall) * 10) / 10) + " to go");
    const bar = add(tb, "div", "", "height:8px;border-radius:4px;background:#FFFFFF22;margin-top:4px;overflow:hidden");
    add(bar, "div", "", "height:8px;border-radius:4px;background:#C9A45C;width:" + Math.min(100, Math.round(overall / target * 100)) + "%");
  }

  // full report
  if (r.published && typeof window.eaOpenCertificate === "function") {
    const b = add(res, "button", "📄 Full report & PDF", "margin-top:10px;width:100%;border:0;border-radius:12px;padding:12px;background:#C8102E;color:#fff;font-weight:bold;font-size:15px;cursor:pointer");
    b.type = "button";
    b.addEventListener("click", () => window.eaOpenCertificate(r));
  } else if (typeof overall === "number") {
    add(res, "p", "📄 Your full report (PDF) will be ready after your teacher publishes it.", "margin:8px 0 0;font-size:12px;color:#C8D0E4");
  }
}

// =====================================
// STUDENT: EXAM DAY (Listening → Reading → Writing)
// =====================================

async function saveResult(r, data) {
  await withTimeout(updateDoc(doc(db, "mockResults", r.id), { ...data, updatedAt: serverTimestamp() }));
  Object.assign(r, data);
  if (data.stage) admitStage(r, data.stage);
}

// emoji used by the screens between the parts → line icons
const MOCK_ICONS = {
  "⏱": "clock", "⏳": "hourglass", "⚠️": "stop", "⛔": "stop", "🚫": "stop", "✍️": "pen", "📏": "pen",
  "📝": "file", "✅": "done", "🎙️": "mic", "🎧": "headphones", "📖": "book", "🔊": "volume"
};
function transition(title, lines, buttonText, onGo) {
  stopTimer();
  const content = $("pageContent");
  content.innerHTML = "";
  window.scrollTo(0, 0);
  const plain = t => String(t).replace(/^[^A-Za-z0-9(]+/, "").trim();
  const headIcon = /^🎉/.test(title) ? "trophy" : /^⏱/.test(title) ? "clock" : /^✓/.test(title) ? "done"
    : /Listening/.test(title) ? "headphones" : /Reading/.test(title) ? "book" : /Writing/.test(title) ? "pen" : "clipboard";
  const wrap = add(content, "div", "", "padding:0 2px 20px");
  const { body } = examShell(wrap, { eyebrow: "MOCK TEST", icon: headIcon, title: plain(title) });
  lines.forEach(([icon, text, strong]) => examRule(body, MOCK_ICONS[icon] || "check", text, strong));
  const back = /^←/.test(buttonText);
  const go = goButton(body, plain(buttonText), back ? "back" : "go", back);
  go.style.marginTop = "8px";
  if (/^Please wait/.test(buttonText)) go.disabled = true;
  go.addEventListener("click", onGo);
  return body;
}

// Listening / Reading marked with the answer key, which a student can open
// only after handing in that part (Firebase checks this).
async function markPart(r, session, part, field, res) {
  if (typeof res.correct === "number") return res;
  const key = await mockKey(session, field);
  if (!key) return res;
  const m = markWithKey(key, res.answers || {}, session[field]);
  const band = part === "listening"
    ? (await import("./listening.js")).listeningBand(m.correct, m.total)
    : (await import("./reading.js")).readingBand(m.correct, m.total,
        field === "readingGeneral" ? "general" : "academic");
  return { ...res, correct: m.correct, total: m.total, band };
}

// Results saved without a score (internet dropped right after a part)
async function finishMockMarks(mine, sessions) {
  for (const r of mine) {
    const session = sessions.find(s => s.id === r.sessionId);
    if (!session || !session.paper) continue;
    const fix = {};
    if (r.listening && r.listening.correct == null) {
      const L = await markPart(r, session, "listening", "listening", r.listening);
      if (typeof L.correct === "number") fix.listening = L;
    }
    if (r.reading && r.reading.correct == null) {
      const field = r.reading.field || (r.course === "general" ? "readingGeneral" : "readingAcademic");
      const R = await markPart(r, session, "reading", field, r.reading);
      if (typeof R.correct === "number") fix.reading = R;
    }
    if (Object.keys(fix).length) {
      try { await saveResult(r, fix); } catch (e) { Object.assign(r, fix); }
    }
  }
}

async function runExam(r, session, me) {
  const stage = r.stage || "registered";
  const back = () => renderStudentMock();

  if (["registered", "listening", "reading", "readingStarted", "writing", "writingStarted"].includes(stage)) {
    try {
      await openPaper(session);
    } catch (error) {
      transition("Test paper not open", [
        ["⏳", "The question paper opens at the start time and closes a few hours later."],
        ["⚠️", "Could not open it: " + error.message, true]
      ], "← Back", back);
      return;
    }
  }

  if (stage === "registered" || stage === "listening") {
    const item = { ...session.listening, id: "mock-" + session.id + "-L" };
    if (!session.listening) { await saveResult(r, { stage: "reading" }); return runExam(r, session, me); }
    const start = () => import("./listening.js").then(m => m.runMockListening(item, me, {
      onBack: back,
      onDone: async res => {
        const box = transition("✓ Listening finished", [["⏳", "Saving your answers..."]], "Please wait", () => {});
        try {
          let L = { correct: res.correct, total: res.total, band: res.band, answers: res.answers };
          await saveResult(r, { stage: "reading", listening: L });
          L = await markPart(r, session, "listening", "listening", L);
          if (typeof L.correct === "number" && L !== r.listening) await saveResult(r, { listening: L }).catch(() => {});
          runExam(r, session, me);
        } catch (error) {
          box.textContent = "Could not save: " + error.message + ". Check your internet and tap Continue Mock Test.";
        }
      }
    }));
    if (stage === "registered") {
      transition("Part 1 of 3: Listening", [
        ["🎧", "Put on your headphones. The recording starts as soon as you tap Start."],
        ["⛔", "You cannot pause or replay the recording.", true],
        ["⏱", (Number(item.minutes) || 40) + " minutes. " + (hasPart(r, "reading") || hasPart(r, "writing") ? "The next part follows straight after." : "")],
        ["🚫", "Leaving the page does NOT stop the timer.", true]
      ], "▶ Start Listening", async () => {
        try { await saveResult(r, { stage: "listening" }); } catch (e) { /* will retry later */ }
        start();
      });
    } else {
      start();
    }
    return;
  }

  if (stage === "reading" || stage === "readingStarted") {
    const src = r.course === "general" && session.readingGeneral ? session.readingGeneral : session.readingAcademic;
    if (!src) { await saveResult(r, { stage: "writing" }); return runExam(r, session, me); }
    const field = src === session.readingGeneral ? "readingGeneral" : "readingAcademic";
    const item = { ...src, id: "mock-" + session.id + "-R-" + (src === session.readingGeneral ? "g" : "a") };
    const start = () => import("./reading.js").then(m => m.runMockReading(item, me, {
      onBack: back,
      onDone: async res => {
        const box = transition("✓ Reading finished", [["⏳", "Saving your answers..."]], "Please wait", () => {});
        try {
          let R = { correct: res.correct, total: res.total, band: res.band, answers: res.answers, field };
          await saveResult(r, { stage: "writing", reading: R });
          R = await markPart(r, session, "reading", field, R);
          if (typeof R.correct === "number" && R !== r.reading) await saveResult(r, { reading: R }).catch(() => {});
          runExam(r, session, me);
        } catch (error) {
          box.textContent = "Could not save: " + error.message + ". Check your internet and tap Continue Mock Test.";
        }
      }
    }));
    if (stage === "reading") {
      transition("Part 2 of 3: Reading", [
        ["📖", "3 passages, 40 questions, 60 minutes. You can answer the passages in any order."],
        ["✍️", "Type your answers. Spelling counts."],
        ["🚫", "The timer starts when you tap Start and does not stop.", true]
      ], "▶ Start Reading", async () => {
        try { await saveResult(r, { stage: "readingStarted" }); } catch (e) { /* ignore */ }
        start();
      });
    } else {
      start();
    }
    return;
  }

  if ((stage === "writing" || stage === "writingStarted") && !session.task1Academic && !session.task1General && !session.task2) {
    // partial mock without Writing: finished after Reading
    try { await saveResult(r, { stage: "done" }); } catch (error) {
      transition("Could not save", [["⚠️", error.message + ". Check your internet and tap Continue Mock Test.", true]], "← Back", back);
      return;
    }
    transition("🎉 You finished the Mock Test!", [
      ...(hasPart(r, "listening") ? [["🎧", "Listening band: " + (r.listening ? r.listening.band : "–")]] : []),
      ...(hasPart(r, "reading") ? [["📖", "Reading band: " + (r.reading ? r.reading.band : "–")]] : []),
      ...(hasPart(r, "speaking") ? [["🎙️", "Speaking: at " + (r.slotTime || "your time") + "."]] : [])
    ], "Back to Mock Test", back);
    return;
  }

  if (stage === "writing" || stage === "writingStarted") {
    // Writing mode (Admin › Students): typed, on paper, or the student chooses
    const wmode = ["paper", "choose"].includes(me.writingMode) ? me.writingMode : "type";
    const pKey = "ea-mockw-" + me.uid + "-" + session.id + "-paper";
    if (stage === "writing") {
      let pick = wmode === "paper";
      const typeLines = [
        ["✍️", "Task 1 and Task 2 in " + WRITING_MINUTES + " minutes. Spend about 20 minutes on Task 1 and 40 on Task 2."],
        ["📏", "Task 1: at least 150 words. Task 2: at least 250 words."],
        ["⛔", "Type your answers yourself. Copy-paste and autocorrect are off.", true],
        ["✅", "Your writing is submitted automatically when time is up."]
      ];
      const paperLines = [
        ["✍️", "Task 1 and Task 2 in " + WRITING_MINUTES + " minutes. Spend about 20 minutes on Task 1 and 40 on Task 2."],
        ["📏", "Task 1: at least 150 words. Task 2: at least 250 words."],
        ["📝", "Write both tasks on paper with a pen. You do not type in the app.", true],
        ["✅", "When you finish, give your paper to the teacher and tap \u201cI have handed in my paper\u201d. When the time is up it is handed in automatically."]
      ];
      const tbody = transition("Part 3 of 3: Writing", wmode === "paper" ? paperLines : typeLines, "▶ Start Writing", async () => {
        storageSet(pKey, pick ? "1" : "");
        try { await saveResult(r, { stage: "writingStarted" }); } catch (e) { /* ignore */ }
        runWriting(r, session, me, pick);
      });
      if (wmode === "choose") {
        const go = tbody.lastElementChild;
        const group = document.createElement("div");
        add(group, "p", "HOW WILL YOU WRITE?",
          "margin:10px 0 8px;font-size:11px;letter-spacing:1.5px;color:#C8102E;font-weight:bold");
        [["type", "Type on screen"], ["paper", "Write on paper (give the hard copy to the teacher)"]].forEach(([v, t]) => {
          const row = add(group, "label", "",
            "display:flex;gap:10px;align-items:center;padding:10px 12px;margin:0 0 8px;border-radius:12px;" +
            "background:#F5F7FB;border:1px solid #E6EAF2;font-size:14px;font-weight:bold");
          const rb = document.createElement("input");
          rb.type = "radio";
          rb.name = "eaMockWriteMode";
          rb.value = v;
          rb.checked = v === "type";
          rb.style.cssText = "width:20px;height:20px;margin:0;flex:none";
          rb.addEventListener("change", () => { if (rb.checked) pick = v === "paper"; });
          row.appendChild(rb);
          add(row, "span", t);
        });
        tbody.insertBefore(group, go);
      }
    } else {
      runWriting(r, session, me, storageGet(pKey) === "1" || wmode === "paper");
    }
    return;
  }

  renderStudentMock();
}


const MOCK_PAPER_TEXT = "📝 Written on paper – hard copy handed in to the teacher.";

function runWriting(r, session, me, paper = false) {
  stopTimer();
  const content = $("pageContent");
  content.innerHTML = "";
  window.scrollTo(0, 0);

  const task1 = r.course === "general" && session.task1General ? session.task1General : session.task1Academic;
  const task2 = session.task2;
  const key = "ea-mockw-" + me.uid + "-" + session.id;
  const limit = WRITING_MINUTES * 60;

  let startedAt = Number(storageGet(key + "-start")) || 0;
  if (!startedAt) { startedAt = Date.now(); storageSet(key + "-start", String(startedAt)); }

  let texts = { t1: "", t2: "" };
  try { texts = { ...texts, ...JSON.parse(storageGet(key) || "{}") }; } catch (e) { /* ignore */ }

  const wrap = add(content, "div", "", "padding:5px");
  const bar = add(wrap, "div", "",
    "position:sticky;top:0;z-index:5;background:#111A30;color:white;padding:12px 14px;border-radius:14px;margin:6px 0 12px");
  const top = add(bar, "div", "", "display:flex;justify-content:space-between;align-items:center");
  const clock = add(top, "strong", "", "font-size:18px");
  const words = add(top, "span", "", "font-size:13px;font-weight:bold");
  const tabs = add(bar, "div", "", "display:flex;gap:6px;margin-top:10px");

  const body = add(wrap, "div");
  let current = "t1";
  let submitting = false;

  const tasks = [["t1", "Task 1", task1, 150], ["t2", "Task 2", task2, 250]].filter(t => t[2]);

  function save() { storageSet(key, JSON.stringify(texts)); }

  function drawTabs() {
    tabs.innerHTML = "";
    tasks.forEach(([id, name, , min]) => {
      const n = countWords(texts[id]);
      const b = add(tabs, "button", paper ? name : name + " · " + n + "/" + min);
      b.type = "button";
      b.style.cssText = "flex:1;padding:9px 4px;border-radius:8px;font-size:12px;font-weight:bold;" +
        (id === current ? "background:#C9A45C;color:#111A30;border:0" : "background:transparent;color:white;border:1px solid #FFFFFF44");
      b.addEventListener("click", () => { current = id; draw(); });
    });
    if (paper) { words.textContent = "📝 On paper"; words.style.color = "white"; return; }
    const n = countWords(texts[current]);
    const min = current === "t1" ? 150 : 250;
    words.textContent = n + " words";
    words.style.color = n >= min ? "#7CE0A8" : "#FFD27A";
  }

  function draw() {
    drawTabs();
    body.innerHTML = "";
    const t = tasks.find(x => x[0] === current);
    if (!t) return;
    const [id, name, item, min] = t;
    const card = add(body, "div", "", "margin:0 0 12px");
    // Same layout as the real IELTS question paper
    examPaper(card, {
      taskNumber: id === "t1" ? 1 : 2,
      minutes: id === "t1" ? 20 : 40,
      minWords: min,
      prompt: item.prompt,
      imageUrl: id === "t1" ? item.imageUrl : null
    });
    if (paper) {
      const note = add(body, "div", "",
        "margin:0 0 12px;padding:14px 16px;border-radius:14px;background:#FFF8EC;border:1.5px dashed #E8C77E;line-height:1.6");
      add(note, "p", "📝 Write " + name + " on paper.", "margin:0 0 4px;font-size:15px;font-weight:bold;color:#7A5300");
      add(note, "p", "Use the tabs above to see Task 1 and Task 2. When you finish both, give your paper to the teacher " +
        "and tap the button below.", "margin:0;font-size:13.5px;color:#5B4A22");
    } else {
      const box = document.createElement("textarea");
      box.rows = 14;
      box.value = texts[id];
      box.placeholder = "Write your " + name + " answer here...";
      box.spellcheck = false;
      box.setAttribute("autocorrect", "off");
      box.setAttribute("autocapitalize", "off");
      box.style.cssText = INPUT + ";line-height:1.7;font-size:15px";
      box.addEventListener("input", () => { texts[id] = box.value; save(); drawTabs(); });
      body.appendChild(box);
    }

    const submit = add(body, "button", paper ? "✅ I have handed in my paper" : "✓ Finish & submit Writing", BTN + ";width:100%;padding:14px;background:#16865B");
    submit.type = "button";
    submit.addEventListener("click", () => finish(false));
  }

  async function finish(timeUp) {
    if (submitting) return;
    if (timeUp && window.eaDialogClose) window.eaDialogClose();   // time is up: close an open "Submit anyway?" box
    if (!timeUp && paper) {
      if (!(await eaConfirm("Have you given your Writing paper (Task 1 and Task 2) to the teacher?"))) return;
    } else if (!timeUp) {
      const short = tasks.filter(([id, , , min]) => countWords(texts[id]) < min).map(t => t[1]);
      if (!(await eaConfirm((short.length ? short.join(" & ") + " is below the minimum words. " : "") +
        "Submit your Writing now? You cannot change it later."))) return;
    }
    if (submitting) return;                                         // submitted while the box was open
    submitting = true;
    stopTimer();
    const msg = transition(timeUp ? "⏱ Time's up – Writing submitted" : "✓ Writing submitted",
      [["⏳", "Saving..."]], "Please wait", () => {});
    try {
      await saveResult(r, {
        stage: "done",
        writing: paper ? {
          paper: true,
          task1: task1 ? MOCK_PAPER_TEXT : "",
          task2: task2 ? MOCK_PAPER_TEXT : "",
          words1: 0,
          words2: 0,
          task1Title: task1 ? task1.title || "" : "",
          task2Title: task2 ? task2.title || "" : ""
        } : {
          task1: (texts.t1 || "").slice(0, 20000),
          task2: (texts.t2 || "").slice(0, 20000),
          words1: countWords(texts.t1),
          words2: countWords(texts.t2),
          task1Title: task1 ? task1.title || "" : "",
          task2Title: task2 ? task2.title || "" : ""
        }
      });
      storageSet(key, "");
      storageSet(key + "-start", "");
      transition("🎉 You finished the Mock Test!", [
        ...(hasPart(r, "listening") ? [["🎧", "Listening band: " + (r.listening ? r.listening.band : "–")]] : []),
        ...(hasPart(r, "reading") ? [["📖", "Reading band: " + (r.reading ? r.reading.band : "–")]] : []),
        ["✍️", paper ? "Writing: make sure the teacher has your paper. Your examiner will score it." : "Writing: your examiner will score it."],
        ...(hasPart(r, "speaking") ? [["🎙️", "Speaking: join the video call at " + (r.slotTime || "your time") + "."]] : [])
      ], "Back to Mock Test", () => renderStudentMock());
    } catch (error) {
      submitting = false;
      msg.textContent = "Could not save: " + error.message +
        ". Your writing is safe on this phone – check your internet and tap Continue Mock Test.";
    }
  }

  document.documentElement.dataset.eaTest = "1";   // test running: no auto logout (idle-logout.js)
  const tnote = window.eaTestKit ? window.eaTestKit.timeNotice() : null;   // 10 and 5 minutes left
  timerHandle = setInterval(() => {
    if (!document.body.contains(clock)) { stopTimer(); return; }
    const left = limit - (Date.now() - startedAt) / 1000;
    clock.textContent = "⏱ " + fmtTime(left);
    clock.style.color = left < 300 ? "#FFD27A" : "white";
    if (tnote) tnote(left, () => paper
      ? "Finish writing on your paper."
      : tasks.map(([id, name]) => name + ": " + countWords(texts[id]) + " words").join(" · "));
    if (left <= 0) finish(true);
  }, 1000);

  clock.textContent = "⏱ " + fmtTime(limit - (Date.now() - startedAt) / 1000);
  draw();
}

// =====================================
// EXAMINER / TEACHER / ADMIN: SCORING
// =====================================

function scoreSelect(parent, text, value) {
  label(parent, text);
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
  if (typeof value === "number") s.value = String(value);
  parent.appendChild(s);
  return s;
}

function readTag(feedback) {
  const m = String(feedback || "").match(/^\[([^\]]+)\]\s*/);
  const out = {};
  if (m) m[1].split("|").forEach(p => { const [k, v] = p.trim().split(/\s+/); out[k] = Number(v); });
  return { scores: out, text: m ? String(feedback).slice(m[0].length) : String(feedback || "") };
}

function writingForm(parent, r, onSaved) {
  const form = add(parent, "div", "", "margin-top:10px;padding:12px;border-radius:12px;background:#F5F7FB");
  const w = r.writing || {};
  if (w.paper) {
    add(form, "p", "📝 Paper – hard copy. Read the student's paper, then choose the bands below.",
      "margin:0 0 8px;padding:10px 12px;border-radius:10px;background:#FFF1EB;color:#B0421F;font-size:13px;font-weight:bold");
  }
  [["Task 1", w.task1Title, w.task1, w.words1], ["Task 2", w.task2Title, w.task2, w.words2]].filter(() => !w.paper).forEach(([name, title, text, n]) => {
    add(form, "p", name + (title ? " – " + title : "") + "  (" + (n || 0) + " words)", "margin:6px 0 4px;font-weight:bold");
    add(form, "div", text || "(no answer)",
      "white-space:pre-wrap;line-height:1.6;font-size:14px;padding:10px;border-radius:10px;background:white;" +
      "border:1px solid #E1E6EF;max-height:260px;overflow:auto");
  });
  const old = readTag(r.writingFeedback);
  const t1 = scoreSelect(form, "Task 1 band", old.scores.T1);
  const t2 = scoreSelect(form, "Task 2 band (counts double)", old.scores.T2);
  const result = add(form, "p", "", "margin:0 0 8px;font-weight:bold;color:#1746A2");
  const calc = () => {
    const a = parseFloat(t1.value), b = parseFloat(t2.value);
    if (Number.isNaN(a) || Number.isNaN(b)) { result.textContent = "Writing band: choose both"; return null; }
    const band = roundBand((a + 2 * b) / 3);
    result.textContent = "Writing band: " + band;
    return band;
  };
  t1.addEventListener("change", calc);
  t2.addEventListener("change", calc);
  calc();
  label(form, "Feedback");
  const fb = document.createElement("textarea");
  fb.rows = 3;
  fb.value = old.text;
  fb.style.cssText = INPUT;
  form.appendChild(fb);
  const save = add(form, "button", "Save Writing score", BTN + ";width:100%");
  save.type = "button";
  const note = add(form, "p", "", "font-size:13px;margin:6px 0 0");
  save.addEventListener("click", async () => {
    const band = calc();
    if (band === null) { note.style.color = "#C0392B"; note.textContent = "Choose both bands."; return; }
    const data = {
      writingBand: band,
      writingFeedback: ("[T1 " + t1.value + " | T2 " + t2.value + "]\n" + fb.value.trim()).slice(0, 4000),
      writingBy: profile.name || profile.role,
      scoredAt: serverTimestamp()
    };
    save.disabled = true;
    try {
      // Read the latest copy, so a band given by someone else is counted
      const fresh = await getDoc(doc(db, "mockResults", r.id));
      if (fresh.exists()) Object.assign(r, fresh.data());
      const overall = overallOf({ ...r, ...data });
      if (overall !== null) data.overall = overall;
      await withTimeout(updateDoc(doc(db, "mockResults", r.id), data));
      Object.assign(r, data);
      note.style.color = "#16865B";
      note.textContent = "✓ Saved" + (typeof data.overall === "number" ? " · Overall band " + data.overall : "");
      if (onSaved) onSaved();
    } catch (error) {
      note.style.color = "#C0392B";
      note.textContent = "Could not save: " + error.message;
    }
    save.disabled = false;
  });
}

function speakingForm(parent, r, session, onSaved) {
  const form = add(parent, "div", "", "margin-top:10px;padding:12px;border-radius:12px;background:#F5F7FB");
  const slot = ((session && session.slots) || []).find(sl => sl.id === r.slotId) || { id: r.slotId };
  const mode = speakingModeOf(r, session);
  if (session && session.speakingMode === "both") {
    const top = add(form, "div", "", "display:flex;gap:8px;align-items:center;margin:0 0 10px;padding:10px;border-radius:10px;background:white");
    add(top, "span", mode === "room" ? "👤 Face-to-face · " + speakingRoomOf(session) : "🎥 Video call (student chose)",
      "flex:1;font-weight:bold;font-size:13px;color:#17233B");
    const sw = add(top, "button", mode === "room" ? "Switch to video" : "Switch to room", GREY_BTN + ";padding:8px 10px;font-size:12px");
    sw.type = "button";
    sw.addEventListener("click", async () => {
      const to = mode === "room" ? "video" : "room";
      sw.disabled = true;
      try {
        await updateDoc(doc(db, "mockResults", r.id), { speakingMode: to, speakingModeAt: serverTimestamp() });
        r.speakingMode = to;
        parent.innerHTML = "";
        speakingForm(parent, r, session, onSaved);
      } catch (error) { alert("Could not change: " + error.message); sw.disabled = false; }
    });
  }
  if (session && mode === "video") {
    const join = add(form, "button", "🎥 Open video call", "width:100%;padding:12px;margin-bottom:10px;border:0;border-radius:10px;font-weight:bold;background:#16865B;color:white");
    join.type = "button";
    join.addEventListener("click", () => openLink(videoLink(session, slot)));
    add(form, "p", "Link: " + videoLink(session, slot), MUTED + ";word-break:break-all;margin:0 0 10px;font-size:12px");
  }
  if (session && session.speaking) {
    const qs = add(form, "details", "", "margin:0 0 10px;padding:10px;border-radius:10px;background:white");
    add(qs, "summary", "📋 Examiner questions", "font-weight:bold;cursor:pointer");
    (session.speaking.parts || []).forEach(p => {
      add(qs, "p", p.part ? "Part " + p.part : "Questions", "margin:8px 0 2px;font-weight:bold;color:#1746A2");
      if (p.kind === "cue") {
        add(qs, "p", p.topic + "\n" + (p.bullets || []).map(b => "• " + b).join("\n") + (p.finalLine ? "\n" + p.finalLine : ""),
          "white-space:pre-wrap;margin:0;font-size:14px;line-height:1.6");
      } else {
        (p.questions || []).forEach((q, i) => add(qs, "p", (i + 1) + ". " + q, "margin:2px 0;font-size:14px"));
      }
    });
  }
  const old = readTag(r.speakingFeedback);
  const sel = {};
  SPEAKING_CRITERIA.forEach(([k, name]) => { sel[k] = scoreSelect(form, name, old.scores[k]); });
  const result = add(form, "p", "", "margin:0 0 8px;font-weight:bold;color:#1746A2");
  const calc = () => {
    const v = SPEAKING_CRITERIA.map(([k]) => parseFloat(sel[k].value));
    if (v.some(Number.isNaN)) { result.textContent = "Speaking band: choose all four"; return null; }
    const band = roundBand(v.reduce((a, b) => a + b, 0) / 4);
    result.textContent = "Speaking band: " + band;
    return band;
  };
  Object.values(sel).forEach(s => s.addEventListener("change", calc));
  calc();
  label(form, "Feedback");
  const fb = document.createElement("textarea");
  fb.rows = 3;
  fb.value = old.text;
  fb.style.cssText = INPUT;
  form.appendChild(fb);
  const save = add(form, "button", "Save Speaking score", BTN + ";width:100%");
  save.type = "button";
  const note = add(form, "p", "", "font-size:13px;margin:6px 0 0");
  save.addEventListener("click", async () => {
    const band = calc();
    if (band === null) { note.style.color = "#C0392B"; note.textContent = "Choose all four bands."; return; }
    const data = {
      speakingBand: band,
      speakingFeedback: ("[" + SPEAKING_CRITERIA.map(([k]) => k + " " + sel[k].value).join(" | ") + "]\n" +
        fb.value.trim()).slice(0, 4000),
      speakingBy: profile.name || profile.role,
      scoredAt: serverTimestamp()
    };
    save.disabled = true;
    try {
      // Read the latest copy, so a band given by someone else is counted
      const fresh = await getDoc(doc(db, "mockResults", r.id));
      if (fresh.exists()) Object.assign(r, fresh.data());
      const overall = overallOf({ ...r, ...data });
      if (overall !== null) data.overall = overall;
      await withTimeout(updateDoc(doc(db, "mockResults", r.id), data));
      Object.assign(r, data);
      note.style.color = "#16865B";
      note.textContent = "✓ Saved" + (typeof data.overall === "number" ? " · Overall band " + data.overall : "");
      if (onSaved) onSaved();
    } catch (error) {
      note.style.color = "#C0392B";
      note.textContent = "Could not save: " + error.message;
    }
    save.disabled = false;
  });
}

function resultCard(r, session, options = {}) {
  const card = document.createElement("div");
  card.style.cssText = CARD;
  const head = add(card, "div", "", "display:flex;justify-content:space-between;gap:8px");
  const who = add(head, "div", "", "min-width:0");
  add(who, "strong", r.studentName || "Student", "font-size:15px");
  add(who, "div", (r.batchName || "") + " · " + (r.course === "general" ? "GT" : "Academic"), MUTED);
  const stageText = { registered: "Registered", listening: "In Listening", reading: "Reading next",
    readingStarted: "In Reading", writing: "Writing next", writingStarted: "In Writing", done: "Finished L/R/W" };
  add(head, "span", stageText[r.stage] || r.stage || "",
    "flex:none;align-self:flex-start;padding:4px 9px;border-radius:20px;font-size:12px;font-weight:bold;background:#EEF1F7;color:#45506A");
  add(card, "p", (r.sessionTitle || "") + " · " + (speakingModeOf(r, session) === "room" ? "👤 Face-to-face " : "🎥 Video ") + (r.slotTime || "") +
    (r.speakingExaminerName ? " · " + r.speakingExaminerName : ""), MUTED + ";margin:6px 0 0");
  bandGrid(card, r);

  const btns = add(card, "div", "", "display:flex;gap:8px;flex-wrap:wrap;margin-top:10px");
  const area = add(card, "div");
  if (options.writing && r.stage === "done" && hasPart(r, "writing")) {
    const b = add(btns, "button", (r.writing && r.writing.paper ? "📝 " : "✍️ ") + (typeof r.writingBand === "number" ? "Writing ✓ (edit)" : "Score Writing"), GREY_BTN + ";flex:1");
    b.type = "button";
    b.addEventListener("click", () => { area.innerHTML = ""; writingForm(area, r, options.onSaved); });
  }
  if (options.speaking) {
    const b = add(btns, "button", typeof r.speakingBand === "number" ? "🎙️ Speaking ✓ (edit)" : "🎙️ Speaking & video", GREY_BTN + ";flex:1");
    b.type = "button";
    b.addEventListener("click", () => { area.innerHTML = ""; speakingForm(area, r, session, options.onSaved); });
  }
  return card;
}

async function renderTeacherMock() {
  stopTimer();
  const content = $("pageContent");
  content.innerHTML = "";
  const wrap = add(content, "div", "", "padding:5px");
  add(wrap, "h2", "📝 Mock Tests – Examiner");
  add(wrap, "p", "Your Speaking video slots and your batch students' Writing.", MUTED);
  const box = add(wrap, "div", "Loading...");
  try {
    profile = await loadProfile();
    const ids = teacherBatchIds(profile);
    const [mineSpeaking, batchLists, sessions] = await Promise.all([
      fetchList(query(collection(db, "mockResults"), where("speakingExaminerId", "==", profile.uid))),
      Promise.all(ids.map(id => fetchList(query(collection(db, "mockResults"), where("batchId", "==", id))))),
      fetchList(collection(db, "mockSessions")).then(withPapers)
    ]);
    const writing = batchLists.flat().filter(r => r.stage === "done");
    box.innerHTML = "";

    invigilatorSection(box, sessions, profile, renderTeacherMock);

    add(box, "h3", "🎙️ My Speaking slots (" + mineSpeaking.length + ")", "margin:14px 0 6px");
    if (!mineSpeaking.length) add(box, "p", "No Speaking slots assigned to you.", MUTED);
    mineSpeaking.sort((a, b) => at(a.speakingDate, a.slotTime) - at(b.speakingDate, b.slotTime))
      .forEach(r => box.appendChild(resultCard(r, sessions.find(s => s.id === r.sessionId), { speaking: true })));

    const waiting = writing.filter(r => typeof r.writingBand !== "number");
    add(box, "h3", "✍️ Writing to score (" + waiting.length + " waiting)", "margin:20px 0 6px");
    if (!writing.length) add(box, "p", "No finished mock Writing yet.", MUTED);
    writing.sort((a, b) => (typeof a.writingBand === "number") - (typeof b.writingBand === "number"))
      .forEach(r => box.appendChild(resultCard(r, sessions.find(s => s.id === r.sessionId), { writing: true })));
  } catch (error) {
    box.textContent = "Unable to load: " + error.message;
  }
}

// =====================================
// ADMIN
// =====================================

// Every Mock test dropdown: "🎯 Mock questions" first, and
// "📚 Practice tests" that appear only when the Admin ticks the box.
const testSelects = [];

function testSelect(parent, text, items, value, emptyText) {
  label(parent, text);
  const s = document.createElement("select");
  s.style.cssText = INPUT;
  const blank = document.createElement("option");
  blank.value = "";
  blank.textContent = emptyText || "— none —";
  s.appendChild(blank);
  const group = (name, list) => {
    const g = document.createElement("optgroup");
    g.label = name;
    list.forEach(it => {
      const o = document.createElement("option");
      o.value = it.id;
      o.textContent = it.title || it.id;
      g.appendChild(o);
    });
    s.appendChild(g);
    return g;
  };
  group("🎯 Mock Test questions", items.filter(i => i.forMock === true));
  const practice = group("📚 Practice tests", items.filter(i => i.forMock !== true));
  s._practice = practice;
  s.value = value || "";
  parent.appendChild(s);
  testSelects.push(s);
  return s;
}

function showPracticeTests(on) {
  testSelects.forEach(s => {
    s._practice.hidden = !on;
    s._practice.disabled = !on;
    if (!on && s.selectedOptions[0] && s.selectedOptions[0].parentElement === s._practice) s.value = "";
  });
}

function copyItem(item) {
  if (!item) return null;
  const out = {};
  ["title", "minutes", "module", "sections", "parts", "prompt", "imageUrl", "task", "minWords", "course"]
    .forEach(k => { if (item[k] !== undefined) out[k] = item[k]; });
  return out;
}

function makeSlots(start, end, every, examiner, link) {
  const out = [];
  const [sh, sm] = start.split(":").map(Number);
  const [eh, em] = end.split(":").map(Number);
  for (let t = sh * 60 + sm; t + every <= eh * 60 + em; t += every) {
    const time = String(Math.floor(t / 60)).padStart(2, "0") + ":" + String(t % 60).padStart(2, "0");
    out.push({
      id: "s" + time.replace(":", "") + "-" + Math.random().toString(36).slice(2, 6),
      time,
      examinerId: examiner ? examiner.uid : "",
      examinerName: examiner ? examiner.name : "",
      meetLink: link || ""
    });
  }
  return out;
}

async function renderAdminMock(tab = "sessions") {
  stopTimer();
  const content = $("pageContent");
  content.innerHTML = `
    <div style="padding:5px">
      <h2>📝 Mock Tests</h2>
      <p style="${MUTED}">Create a mock day, open registration, and see every student's bands.</p>
      <div style="display:flex;gap:8px;margin:12px 0">
        <button id="amTabS" type="button"></button>
        <button id="amTabR" type="button"></button>
      </div>
      <div id="amBox">Loading...</div>
    </div>`;
  const tS = $("amTabS"), tR = $("amTabR");
  tS.textContent = "Mock Days";
  tR.textContent = "Results & Scoring";
  tS.style.cssText = (tab === "sessions" ? BTN : GREY_BTN) + ";flex:1";
  tR.style.cssText = (tab === "results" ? BTN : GREY_BTN) + ";flex:1";
  tS.addEventListener("click", () => renderAdminMock("sessions"));
  tR.addEventListener("click", () => renderAdminMock("results"));

  try {
    profile = await loadProfile();
    if (tab === "results") await adminResults($("amBox"));
    else await adminSessions($("amBox"));
  } catch (error) {
    $("amBox").textContent = "Unable to load: " + error.message;
  }
}

async function adminSessions(box) {
  const [items, teachers, batches, sessions, results] = await Promise.all([
    fetchList(collection(db, "practiceItems")).then(withStaffKeys),
    fetchList(query(collection(db, "users"), where("role", "==", "teacher"))),
    activeBatches(),
    fetchList(collection(db, "mockSessions")),
    fetchList(collection(db, "mockResults"))
  ]);
  // Only tests the Admin made as "🎯 Mock Test only" – practice tests stay separate
  const by = skill => items.filter(i => i.skill === skill);
  testSelects.length = 0;
  const listening = by("listening");
  const reading = by("reading");
  const writing = by("writing");
  const speaking = by("speaking").filter(i => i.course !== "spoken");
  const activeTeachers = teachers.filter(t => t.status === "active");

  box.innerHTML = "";
  const form = add(box, "div", "", CARD);
  add(form, "h3", "Create a mock day", "margin:0 0 8px");

  label(form, "Title");
  const title = document.createElement("input");
  title.type = "text";
  title.placeholder = "Example: Mock Test – December";
  title.style.cssText = INPUT;
  form.appendChild(title);

  const row = (a, b) => {
    const r = add(form, "div", "", "display:flex;gap:10px");
    const c1 = add(r, "div", "", "flex:1");
    const c2 = add(r, "div", "", "flex:1");
    return [c1, c2];
  };

  const [d1, d2] = row();
  label(d1, "Exam date (L, R, W)");
  const examDate = document.createElement("input");
  examDate.type = "date";
  examDate.style.cssText = INPUT;
  d1.appendChild(examDate);
  label(d2, "Start time");
  const startTime = document.createElement("input");
  startTime.type = "time";
  startTime.value = "10:00";
  startTime.style.cssText = INPUT;
  d2.appendChild(startTime);

  label(form, "Late entry allowed for (minutes after start)");
  const late = document.createElement("select");
  late.style.cssText = INPUT;
  [0, 10, 15, 30, 60, 120].forEach(m => {
    const o = document.createElement("option"); o.value = m;
    o.textContent = m ? m + " minutes" : "No late entry (start together)";
    late.appendChild(o);
  });
  late.value = "0";
  form.appendChild(late);

  const getRoom = roomFields(form, activeTeachers);

  add(form, "h4", "Tests", "margin:10px 0 4px;color:#1746A2");
  add(form, "p",
    "Only \"🎯 Mock Test only\" questions appear here. To add one, open Listening / Reading / " +
    "Writing / Speaking, create a test and set \"Who can see this?\" to \"🎯 Mock Test only\". " +
    "Mock questions never appear in practice. To run a Practice test as a mock, tick the box below.",
    "margin:0 0 8px;padding:10px;border-radius:10px;background:#FFF1EB;color:#B0421F;font-size:12px;line-height:1.5");
  const mockCount = [...listening, ...reading, ...writing].filter(i => i.forMock === true).length;
  const usePractice = add(form, "label", "",
    "display:flex;align-items:center;gap:10px;margin:0 0 10px;padding:10px;border-radius:10px;" +
    "background:#EEF3FF;color:#1746A2;font-size:13px;font-weight:bold");
  const usePracticeBox = document.createElement("input");
  usePracticeBox.type = "checkbox";
  usePracticeBox.style.cssText = "width:auto;margin:0";
  usePractice.appendChild(usePracticeBox);
  add(usePractice, "span", "📚 Also let me choose Practice tests for this mock");
  if (!mockCount) {
    add(form, "p", "⚠ No Mock Test questions yet – create them first, or tick the box above to use Practice tests.",
      "margin:0 0 8px;color:#C0392B;font-weight:bold;font-size:13px");
  }
  const selL = testSelect(form, "🎧 Listening", listening);
  const selRA = testSelect(form, "📖 Reading – Academic", reading.filter(i => i.module !== "general"));
  const selRG = testSelect(form, "📖 Reading – General Training", reading.filter(i => i.module !== "academic"), "", "— same as Academic —");
  const selT1A = testSelect(form, "✍️ Writing Task 1 – Academic", writing.filter(i => i.task === "task1-academic"));
  const selT1G = testSelect(form, "✍️ Writing Task 1 – General Training", writing.filter(i => i.task === "task1-general"));
  const selT2 = testSelect(form, "✍️ Writing Task 2", writing.filter(i => i.task === "task2"));
  const selS = testSelect(form, "🎙️ Speaking questions for the examiner (optional)", speaking);
  // partial mock: no Speaking at all (no slots, no booking)
  const noSpeakRow = add(form, "label", "",
    "display:flex;align-items:center;gap:10px;margin:4px 0 10px;padding:10px;border-radius:10px;" +
    "background:#F5F7FB;border:1px solid #E6EAF2;font-size:14px;font-weight:bold");
  const noSpeakBox = document.createElement("input");
  noSpeakBox.type = "checkbox";
  noSpeakBox.style.cssText = "width:20px;height:20px;margin:0;flex:none";
  noSpeakRow.appendChild(noSpeakBox);
  add(noSpeakRow, "span", "No Speaking in this mock (only the parts chosen above)");
  showPracticeTests(false);
  usePracticeBox.addEventListener("change", () => showPracticeTests(usePracticeBox.checked));

  const speakArea = add(form, "div");
  add(speakArea, "h4", "Speaking slots", "margin:10px 0 4px;color:#1746A2");
  label(speakArea, "Speaking date");
  const speakDate = document.createElement("input");
  speakDate.type = "date";
  speakDate.style.cssText = INPUT;
  speakArea.appendChild(speakDate);
  examDate.addEventListener("change", () => { if (!speakDate.value) speakDate.value = examDate.value; });

  const slots = [];
  const slotList = add(speakArea, "div");
  const gen = add(speakArea, "div", "", "padding:12px;border-radius:12px;background:#F5F7FB;margin:6px 0 12px");
  noSpeakBox.addEventListener("change", () => {
    speakArea.style.display = noSpeakBox.checked ? "none" : "";
    selS.disabled = noSpeakBox.checked;
  });
  add(gen, "p", "Add slots for one examiner", "margin:0 0 6px;font-weight:bold");
  const [g1, g2] = [add(gen, "div", "", "display:flex;gap:8px"), null];
  const from = document.createElement("input"); from.type = "time"; from.value = "14:00"; from.style.cssText = INPUT + ";flex:1";
  const to = document.createElement("input"); to.type = "time"; to.value = "17:00"; to.style.cssText = INPUT + ";flex:1";
  g1.append(from, to);
  label(gen, "Each slot");
  const every = document.createElement("select");
  every.style.cssText = INPUT;
  [15, 20, 30].forEach(m => { const o = document.createElement("option"); o.value = m; o.textContent = m + " minutes"; every.appendChild(o); });
  every.value = "15";
  gen.appendChild(every);
  label(gen, "Examiner");
  const examiner = document.createElement("select");
  examiner.style.cssText = INPUT;
  [{ id: "", name: "Admin (me)" }, ...activeTeachers].forEach(t => {
    const o = document.createElement("option"); o.value = t.id; o.textContent = t.name || t.email || t.id; examiner.appendChild(o);
  });
  gen.appendChild(examiner);
  label(gen, "Google Meet link (optional – leave empty for a free automatic Jitsi video room)");
  const link = document.createElement("input");
  link.type = "url";
  link.placeholder = "https://meet.google.com/abc-defg-hij";
  link.style.cssText = INPUT;
  gen.appendChild(link);
  const addSlots = add(gen, "button", "+ Add these slots", GREY_BTN + ";width:100%");
  addSlots.type = "button";

  function drawSlots() {
    slotList.innerHTML = "";
    if (!slots.length) { add(slotList, "p", "No slots yet.", MUTED); return; }
    slots.sort((a, b) => a.time.localeCompare(b.time)).forEach((sl, i) => {
      const r = add(slotList, "div", "", "display:flex;justify-content:space-between;align-items:center;padding:8px 10px;margin:4px 0;border-radius:10px;background:#fff;border:1px solid #E6EAF2;font-size:13px");
      add(r, "span", "🕑 " + sl.time + " · " + (sl.examinerName || "Admin") + (sl.meetLink ? " · Meet" : " · Jitsi"));
      const x = add(r, "button", "✕", "border:0;background:transparent;color:#C0392B;font-size:15px");
      x.type = "button";
      x.addEventListener("click", () => { slots.splice(i, 1); drawSlots(); });
    });
  }
  addSlots.addEventListener("click", () => {
    if (link.value && !/^https?:\/\//.test(link.value.trim())) { alert("The link must start with https://"); return; }
    const t = activeTeachers.find(x => x.id === examiner.value);
    const who = t ? { uid: t.id, name: t.name || t.email } : { uid: profile.uid, name: profile.name || "Admin" };
    slots.push(...makeSlots(from.value, to.value, Number(every.value), who, link.value.trim()));
    drawSlots();
  });
  drawSlots();

  // Who can register: all IELTS batches, or tick as many batches as needed
  label(form, "Who can register?");
  const audBox = add(form, "div", "", "margin:0 0 12px;padding:10px 12px;background:#F5F7FB;border-radius:12px;border:1px solid #E6EAF2");
  const tickRow = (parent, text, bold) => {
    const row = add(parent, "label", "", "display:flex;align-items:center;gap:10px;margin:6px 0;font-size:14px;font-weight:" + (bold ? "bold" : "normal"));
    const c = document.createElement("input");
    c.type = "checkbox";
    c.style.cssText = "width:20px;height:20px;margin:0;flex:none";
    row.appendChild(c);
    add(row, "span", text);
    return c;
  };
  const audAll = tickRow(audBox, "All IELTS batches", true);
  audAll.checked = true;
  const audList = add(audBox, "div", "", "margin:4px 0 0 8px;padding-left:10px;border-left:2px solid #D5DCE8;display:none");
  const audChecks = batches.filter(b => b.ieltsModule !== "spoken").map(b => {
    const c = tickRow(audList, b.name || b.id, false);
    c.value = b.id;
    return c;
  });
  if (!audChecks.length) add(audList, "p", "No IELTS batches yet.", MUTED);
  audAll.addEventListener("change", () => { audList.style.display = audAll.checked ? "none" : "block"; });
  const audience = () => audAll.checked ? ["ALL"] : audChecks.filter(c => c.checked).map(c => c.value);

  const create = add(form, "button", "✓ Create mock day & open registration", BTN + ";width:100%;padding:14px");
  create.type = "button";
  const msg = add(form, "p", "", "font-size:13px;margin-top:8px;white-space:pre-wrap");

  create.addEventListener("click", async () => {
    msg.style.color = "#C0392B";
    const errs = [];
    if (!title.value.trim()) errs.push("Add a title.");
    if (!examDate.value || !startTime.value) errs.push("Choose the exam date and start time.");
    if (!selL.value && !selRA.value && !selRG.value && !selT1A.value && !selT1G.value && !selT2.value && noSpeakBox.checked)
      errs.push("Choose at least one test (or a Speaking-only day: untick No Speaking and add slots).");
    if (!slots.length && !noSpeakBox.checked) errs.push("Add Speaking slots (or tick No Speaking).");
    if (!audience().length) errs.push("Tick at least one batch (or All IELTS batches).");
    if (errs.length) { msg.textContent = errs.join("\n"); return; }
    const get = id => copyItem(items.find(i => i.id === id));
    create.disabled = true;
    create.textContent = "Creating...";
    try {
      const ref = doc(collection(db, "mockSessions"));
      // questions go to mockPapers (open only at exam time), answers to mockKeys
      const content = {
        listening: get(selL.value),
        readingAcademic: get(selRA.value),
        readingGeneral: get(selRG.value),
        task1Academic: get(selT1A.value),
        task1General: get(selT1G.value),
        task2: get(selT2.value),
        speaking: noSpeakBox.checked ? null : get(selS.value)
      };
      // which parts this mock day has (partial mock = fewer)
      const parts = [
        selL.value && "listening",
        (selRA.value || selRG.value) && "reading",
        (selT1A.value || selT1G.value || selT2.value) && "writing",
        !noSpeakBox.checked && "speaking"
      ].filter(Boolean);
      await withTimeout(createMock(ref, {
        title: title.value.trim(),
        examDate: examDate.value,
        startTime: startTime.value,
        lateMinutes: Number(late.value),
        speakingDate: speakDate.value || examDate.value,
        batchIds: audience(),
        parts,
        ...getRoom(),
        slots: noSpeakBox.checked ? [] : slots,
        registrationOpen: true,
        createdBy: profile.uid,
        createdAt: serverTimestamp()
      }, content));
      renderAdminMock("sessions");
    } catch (error) {
      msg.textContent = "Could not create: " + error.message;
      create.disabled = false;
      create.textContent = "✓ Create mock day & open registration";
    }
  });

  add(box, "h3", "Mock days (" + sessions.length + ")", "margin-top:18px");
  sessions.sort((a, b) => at(b.examDate, b.startTime) - at(a.examDate, a.startTime)).forEach(s => {
    const regs = results.filter(r => r.sessionId === s.id);
    const card = add(box, "div", "", CARD);
    add(card, "h3", s.title || "Mock", "margin:0 0 4px");
    add(card, "p", "🗓️ " + niceDate(s.examDate, s.startTime) + "  ·  " +
      (speakingOnly(s) ? "Speaking only · 🎙️ " + (s.slots || []).length + " slots"
        : hasPart(s, "speaking") ? (partsOf(s).length < 4 ? "Partial: " + partsOf(s).join(", ") + " · " : "") + "🎙️ " + (s.slots || []).length + " slots"
        : "Partial: " + partsOf(s).join(", ")),
      MUTED);
    add(card, "p", "👥 " + regs.length + " registered · " + regs.filter(r => r.stage === "done").length + " finished",
      "margin:4px 0;font-weight:bold;color:#16865B");
    add(card, "p", "🧑‍🏫 " + ((s.invigilatorNames || []).filter(Boolean).join(", ") || "No invigilator") +
      (s.needStart ? " · ▶ Start button" + (roomMs(s.startedAt) ? " (started)" : "") : "") +
      (s.checkIn ? " · 🪪 Check-in" : "") + (s.venue ? " · 📍 " + s.venue : ""),
      "margin:0 0 4px;font-size:12.5px;color:#45506A");
    const ids = s.batchIds || ["ALL"];
    add(card, "p", "🎓 " + (ids.includes("ALL") ? "All IELTS batches"
      : ids.map(id => (batches.find(x => x.id === id) || {}).name || "?").join(", ")),
      "margin:0 0 4px;font-size:12.5px;color:#45506A");
    add(card, "p", s.registrationOpen === false ? "🔒 Registration closed" : "🟢 Registration open",
      "margin:0 0 8px;font-size:13px");
    const b = add(card, "div", "", "display:flex;gap:8px;flex-wrap:wrap");
    const toggle = add(b, "button", s.registrationOpen === false ? "Open registration" : "Close registration", GREY_BTN);
    toggle.type = "button";
    toggle.addEventListener("click", async () => {
      try {
        await updateDoc(doc(db, "mockSessions", s.id), { registrationOpen: s.registrationOpen === false });
        renderAdminMock("sessions");
      } catch (error) { alert(error.message); }
    });
    const roomBtn = add(b, "button", "🧑‍🏫 Exam room", BTN);
    roomBtn.type = "button";
    roomBtn.addEventListener("click", () => openRoom(s, {
      admin: true, teachers: activeTeachers, myName: profile.name || "Admin",
      back: () => renderAdminMock("sessions")
    }));
    const list = add(b, "button", "👥 Slots", GREY_BTN);
    list.type = "button";
    const area = add(card, "div");
    list.addEventListener("click", () => {
      area.innerHTML = "";
      (s.slots || []).slice().sort((a, c) => a.time.localeCompare(c.time)).forEach(sl => {
        const r = regs.find(x => x.slotId === sl.id);
        add(area, "p", "🕑 " + sl.time + " · " + (sl.examinerName || "Admin") + " → " +
          (r ? (speakingModeOf(r, s) === "room" ? "👤 " : "🎥 ") + r.studentName : "free"),
          "margin:4px 0;font-size:13px");
      });
    });
    if (!regs.length) {
      const del = add(b, "button", "🗑 Delete", DANGER_BTN);
      del.type = "button";
      del.addEventListener("click", async () => {
        if (!(await eaConfirm("Delete this mock day?"))) return;
        try { await deleteDoc(doc(db, "mockSessions", s.id)); await dropMock(s.id); renderAdminMock("sessions"); } catch (error) { alert(error.message); }
      });
    }
  });
}

async function adminResults(box) {
  const [results, sessions] = await Promise.all([
    fetchList(collection(db, "mockResults")),
    fetchList(collection(db, "mockSessions")).then(withPapers)
  ]);
  box.innerHTML = "";
  label(box, "Mock day");
  const pick = document.createElement("select");
  pick.style.cssText = INPUT;
  [{ id: "", title: "All" }, ...sessions].forEach(s => {
    const o = document.createElement("option"); o.value = s.id; o.textContent = s.title + (s.examDate ? " (" + s.examDate + ")" : "");
    pick.appendChild(o);
  });
  box.appendChild(pick);
  const summary = add(box, "div");
  const list = add(box, "div");

  function draw() {
    const shown = results.filter(r => !pick.value || r.sessionId === pick.value);
    summary.innerHTML = "";
    const done = shown.filter(r => typeof overallBand(r) === "number");
    const avg = k => {
      const v = shown.map(k).filter(x => typeof x === "number");
      return v.length ? roundBand(v.reduce((a, b) => a + b, 0) / v.length) : "–";
    };
    const grid = add(summary, "div", "", "display:grid;grid-template-columns:repeat(5,1fr);gap:6px;margin:6px 0 4px");
    [["L", r => r.listening?.band], ["R", r => r.reading?.band], ["W", r => r.writingBand], ["S", r => r.speakingBand],
     ["All", r => overallBand(r)]].forEach(([n, k]) => {
      const b = add(grid, "div", "", "padding:8px 2px;border-radius:10px;background:#111A30;color:white;text-align:center");
      add(b, "div", "Avg " + n, "font-size:12px;color:#E8C77E;font-weight:bold");
      add(b, "div", String(avg(k)), "font-size:17px;font-weight:bold");
    });
    add(summary, "p", shown.length + " student(s) · " + done.length + " with overall band · " +
      shown.filter(r => r.stage === "done" && typeof r.writingBand !== "number").length + " Writing waiting · " +
      shown.filter(r => typeof r.speakingBand !== "number").length + " Speaking waiting", MUTED);
    list.innerHTML = "";
    shown.sort((a, b) => (a.studentName || "").localeCompare(b.studentName || ""))
      .forEach(r => list.appendChild(resultCard(r, sessions.find(s => s.id === r.sessionId),
        { writing: true, speaking: true, onSaved: () => {} })));
    if (!shown.length) add(list, "p", "No registrations yet.", MUTED);
  }
  pick.addEventListener("change", draw);
  draw();
}

// =====================================
// CONNECT TO THE APP
// =====================================

function addButtons() {
  const anchor = document.querySelector('#adminDashboard [data-page="adminTestResults"]');
  if (anchor && !document.querySelector('[data-page="adminMock"]')) {
    const b = document.createElement("button");
    b.className = "tool-item";
    b.dataset.page = "adminMock";
    b.innerHTML = "📝 <span>Mock Tests</span> ›";
    anchor.before(b);
  }
  const teacherList = document.querySelector("#teacherDashboard .tools-list");
  if (teacherList && !document.querySelector('[data-page="teacherMock"]')) {
    const b = document.createElement("button");
    b.className = "tool-item";
    b.dataset.page = "teacherMock";
    b.innerHTML = "📝 <span>Mock Tests – Examiner</span> ›";
    teacherList.appendChild(b);
  }
}

addButtons();

onAuthStateChanged(auth, async user => {
  profile = null;
  stopTimer();
  if (!user) return;
  addButtons();
  try {
    const snap = await getDoc(doc(db, "users", user.uid));
    if (snap.exists() && auth.currentUser?.uid === user.uid) profile = { ...snap.data(), uid: user.uid };
  } catch (error) {
    console.error("Mock profile error:", error);
  }
});

document.addEventListener("click", event => {
  const button = event.target.closest("[data-page]");
  if (!button) return;
  stopTimer();
  if (!profile || profile.status !== "active") return;
  const page = button.dataset.page;
  let handler = null;
  if (page === "mock" && profile.role === "student") handler = renderStudentMock;
  else if (page === "teacherMock" && profile.role === "teacher") handler = renderTeacherMock;
  else if (page === "adminMock" && profile.role === "admin") handler = () => renderAdminMock("sessions");
  if (!handler) return;
  event.preventDefault();
  event.stopImmediatePropagation();
  showContent();
  handler();
}, true);
