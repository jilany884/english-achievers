// =====================================================
// ENGLISH ACHIEVERS – SPEAKING PARTNER (student ↔ student)
// - "Find a partner": My batch / My course / Anyone
//   (the Admin can set the widest choice allowed)
// - Audio-only call inside the app (WebRTC). Firebase only
//   introduces the two phones; the talk is never recorded.
// - IELTS question card, timer, Switch roles, Next question
// - After the call: short feedback for each other
// - Safety: only approved students, max 20 minutes, no phone /
//   email shown, Report & Block, Admin sees who practised when
// - Recording: the whole call is kept ONLY in the phone's memory.
//   If the student reports the partner, that recording goes to the
//   Admin with the report. No report → it is deleted. Clips are
//   deleted after 30 days.
// =====================================================

import { auth, db, doc, getDoc, onAuthStateChanged } from "./firebase.js";
import { icon } from "./theme.js";

const STORE_CDN = "https://www.gstatic.com/firebasejs/10.12.5/firebase-firestore.js";
let F = null;                         // raw Firestore (no activity log for call signals)
async function fs() { if (!F) F = await import(STORE_CDN); return F; }

const $ = id => document.getElementById(id);
const MAX_MIN = 20;
const SCOPES = [["batch", "My batch", "Only students of my batch"], ["course", "My course", "Any batch of my course"], ["any", "Anyone", "Any English Achievers student"]];
const SCOPE_RANK = { batch: 1, course: 2, any: 3 };
const STUN = [{ urls: ["stun:stun.l.google.com:19302", "stun:stun1.l.google.com:19302"] }];

let me = null;
let settings = { enabled: true, scope: "batch", turnUrls: "", turnUser: "", turnPass: "", banned: [] };
let session = null;
let lastRec = null;                   // { room, blob, mime, seconds } – kept only until the report screen closes

function recMime() {
  if (!window.MediaRecorder) return "";
  return ["audio/webm;codecs=opus", "audio/webm", "audio/mp4", "audio/ogg;codecs=opus"].find(t => MediaRecorder.isTypeSupported(t)) || "";
}
// mix my microphone + the partner's voice into one recording (memory only)
function startRecording(remoteStream) {
  const s = session;
  if (!s || s.rec || !s.ctx || !recMime()) return;
  try {
    const dest = s.ctx.createMediaStreamDestination();
    s.ctx.createMediaStreamSource(s.stream).connect(dest);
    s.ctx.createMediaStreamSource(remoteStream).connect(dest);
    const rec = new MediaRecorder(dest.stream, { mimeType: recMime(), audioBitsPerSecond: 24000 });
    s.recParts = [];
    s.recStart = Date.now();
    rec.ondataavailable = e => { if (e.data && e.data.size) s.recParts.push(e.data); };
    rec.start(5000);
    s.rec = rec;
  } catch (e) { console.warn("Recording not available:", e.message); }
}
function stopRecording(s) {
  return new Promise(resolve => {
    if (!s || !s.rec) { resolve(null); return; }
    const done = () => resolve(s.recParts && s.recParts.length
      ? { blob: new Blob(s.recParts, { type: s.rec.mimeType || recMime() }), mime: s.rec.mimeType || recMime(), seconds: Math.round((Date.now() - s.recStart) / 1000) }
      : null);
    if (s.rec.state === "inactive") { done(); return; }
    s.rec.onstop = done;
    try { s.rec.stop(); } catch (e) { done(); }
    setTimeout(done, 2500);
  });
}
function forgetRecording() { lastRec = null; }                   // the running search / call

// ---------- question bank (IELTS-style, written for English Achievers)
const PART1 = [
  ["Hometown", "Where is your hometown?", "What do you like most about it?", "Has it changed much in recent years?", "Would you like to live there in the future?"],
  ["Work or studies", "Do you work or are you a student?", "Why did you choose this subject or job?", "What is the most difficult part of it?", "What would you like to do in the future?"],
  ["Free time", "What do you usually do in your free time?", "Do you prefer spending free time alone or with others?", "Has the way you spend free time changed since childhood?", "Is there a new hobby you would like to try?"],
  ["Food", "What is your favourite food?", "Do you like cooking?", "Is street food popular in your city?", "Do you think people eat more healthily now than in the past?"],
  ["Weather", "What is the weather like where you live?", "Which season do you like best?", "Does the weather change your mood?", "Do you check the weather forecast often?"],
  ["Mobile phones", "How often do you use your phone?", "What do you use it for most?", "Could you live without a phone for a week?", "At what age should children have a phone?"],
  ["Reading", "Do you like reading?", "What kind of books do you read?", "Do you prefer paper books or e-books?", "Did you read a lot as a child?"],
  ["Shopping", "Do you enjoy shopping?", "Do you prefer shopping online or in shops?", "What was the last thing you bought?", "Do you think people buy too many things nowadays?"],
  ["Travel", "Do you like travelling?", "Where did you go on your last trip?", "Do you prefer travelling alone or with family?", "Which country would you most like to visit?"],
  ["Friends", "Do you have many close friends?", "How often do you meet your friends?", "What do you usually do together?", "Is it easy to make new friends as an adult?"]
];
const PART2 = [
  ["Describe a person who has helped you a lot.", ["who this person is", "how you know them", "how they helped you", "and explain why their help was important to you"]],
  ["Describe a place you visited that you would like to visit again.", ["where it is", "when you went there", "what you did there", "and explain why you would like to go back"]],
  ["Describe a skill you would like to learn.", ["what the skill is", "why you want to learn it", "how you would learn it", "and explain how it would help you"]],
  ["Describe a memorable event in your life.", ["what the event was", "when and where it happened", "who was there", "and explain why you remember it"]],
  ["Describe a book or film that you enjoyed.", ["what it was", "when you read or watched it", "what it was about", "and explain why you enjoyed it"]],
  ["Describe a time you made an important decision.", ["what the decision was", "when you made it", "how you decided", "and explain how you felt about it later"]],
  ["Describe a piece of technology you use every day.", ["what it is", "when you started using it", "what you use it for", "and explain how your life would be without it"]],
  ["Describe a goal you want to achieve in the future.", ["what the goal is", "why it is important to you", "what you are doing to reach it", "and explain how you will feel when you achieve it"]],
  ["Describe a teacher who influenced you.", ["who the teacher was", "what subject they taught", "what they were like", "and explain how they influenced you"]],
  ["Describe a celebration you enjoyed.", ["what was celebrated", "where it took place", "what people did", "and explain why you enjoyed it"]]
];
const PART3 = [
  ["Helping others", "Why do some people enjoy helping others?", "Should schools teach children to volunteer?", "Do people help their neighbours less than before? Why?"],
  ["Tourism", "What are the good and bad effects of tourism on a city?", "Why do people like to visit famous places?", "How might travel change in the next 20 years?"],
  ["Learning", "Is it better to learn a skill from a teacher or from the internet?", "Why do adults find it hard to learn new things?", "Which skills will be most useful in the future?"],
  ["Technology", "Has technology made people more or less social?", "Should there be limits on screen time for children?", "What jobs might disappear because of technology?"],
  ["Goals and success", "What does success mean to young people today?", "Is it important to set goals? Why?", "Do schools put too much pressure on students?"]
];
function pickCard(seed) {
  const r = n => { seed = (seed * 9301 + 49297) % 233280; return Math.floor(seed / 233280 * n); };
  return { p1: r(PART1.length), p2: r(PART2.length), p3: r(PART3.length) };
}

// ---------- helpers
function add(parent, tag, text, cls) {
  const el = document.createElement(tag);
  if (text != null) el.textContent = text;
  if (cls) el.className = cls;
  parent.appendChild(el);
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
const courseGroup = c => c === "spoken" ? "spoken" : "ielts";
function showContent() {
  ["authSection", "pendingSection", "restrictedSection", "dashboardSection"].forEach(id => {
    const el = $(id);
    if (el) el.classList.add("hidden");
  });
  const c = $("contentSection");
  if (c) c.classList.remove("hidden");
  window.scrollTo(0, 0);
}
function toast(text, bad) {
  const t = document.createElement("div");
  t.textContent = text;
  t.style.cssText = "position:fixed;left:16px;right:16px;bottom:90px;z-index:9999;padding:12px 14px;border-radius:12px;" +
    "background:" + (bad ? "#C8102E" : "#17724B") + ";color:#fff;font-weight:bold;font-size:14px;text-align:center;" +
    "box-shadow:0 6px 18px rgba(0,0,0,.25);max-width:520px;margin:0 auto";
  document.body.appendChild(t);
  setTimeout(() => t.remove(), 2800);
}
function fits(a, b) {           // can a and b practise together, given both choices?
  const ok = (x, y) => x.scope === "any" || (x.scope === "course" && courseGroup(x.course) === courseGroup(y.course)) ||
    (x.scope === "batch" && x.batchId && x.batchId === y.batchId);
  return ok(a, b) && ok(b, a);
}
async function loadSettings() {
  try {
    const s = await getDoc(doc(db, "appSettings", "partner"));
    if (s.exists()) settings = { ...settings, ...s.data() };
  } catch (e) { /* defaults */ }
}
function iceServers() {
  const list = STUN.slice();
  const urls = String(settings.turnUrls || "").split(/[\s,]+/).filter(Boolean);
  if (urls.length) list.push({ urls, username: settings.turnUser || "", credential: settings.turnPass || "" });
  return list;
}

// =====================================
// STYLE
// =====================================

function style() {
  if ($("spCss")) return;
  const s = document.createElement("style");
  s.id = "spCss";
  s.textContent = `
  .sp{color:#10173A}
  .sp *{box-sizing:border-box}
  .sp button{font-family:inherit;cursor:pointer;-webkit-tap-highlight-color:transparent}
  .sp-hero{border-radius:22px;padding:20px;background:linear-gradient(150deg,#141C5E,#283593);color:#fff;margin:0 0 14px;position:relative;overflow:hidden}
  .sp-hero::after{content:"";position:absolute;right:-50px;top:-50px;width:160px;height:160px;border-radius:50%;border:24px solid rgba(200,16,46,.25)}
  .sp-hero small{font-size:11px;letter-spacing:1.5px;font-weight:800;color:#FF9AA5}
  .sp-hero h2{margin:6px 0 4px;font-size:22px;color:#fff}
  .sp-hero p{margin:0;font-size:13.5px;color:#C9CEF0;line-height:1.5;max-width:90%}
  .sp-card{background:#fff;border:1px solid #E5E8F2;border-radius:18px;padding:16px;margin:0 0 14px}
  .sp-card h3{margin:0 0 10px;font-size:16px}
  .sp-scope{display:grid;gap:8px}
  .sp-scope button{display:flex;gap:12px;align-items:center;text-align:left;border:1.5px solid #E5E8F2;background:#fff;border-radius:14px;padding:12px 14px;color:#10173A}
  .sp-scope button.on{border-color:#283593;background:#ECEEFB}
  .sp-scope b{display:block;font-size:15px}
  .sp-scope small{display:block;font-size:12px;color:#5A6482}
  .sp-radio{width:20px;height:20px;border-radius:50%;border:2px solid #B6BCD3;flex:none}
  .sp-scope button.on .sp-radio{border:6px solid #283593}
  .sp-btn{width:100%;border:0;border-radius:14px;padding:15px;font-weight:800;font-size:16px;background:linear-gradient(135deg,#1A2270,#283593 60%,#3949AB);color:#fff;box-shadow:0 10px 22px rgba(26,34,112,.3)}
  .sp-btn.red{background:#C8102E;box-shadow:0 10px 22px rgba(200,16,46,.3)}
  .sp-grey{border:0;border-radius:12px;padding:11px 14px;font-weight:700;font-size:14px;background:#ECEEFB;color:#283593}
  .sp-rules{margin:0;padding-left:18px;font-size:13px;color:#3A4560;line-height:1.7}
  .sp-wait{text-align:center;padding:26px 10px}
  .sp-pulse{width:96px;height:96px;margin:0 auto 14px;border-radius:50%;background:#ECEEFB;display:grid;place-items:center;color:#283593;position:relative}
  .sp-pulse::before,.sp-pulse::after{content:"";position:absolute;inset:0;border-radius:50%;border:3px solid #283593;animation:spP 1.8s infinite;opacity:0}
  .sp-pulse::after{animation-delay:.9s}
  @keyframes spP{0%{transform:scale(1);opacity:.6}100%{transform:scale(1.7);opacity:0}}
  .sp-call{border-radius:22px;padding:18px;background:linear-gradient(150deg,#141C5E,#283593);color:#fff;margin:0 0 14px;text-align:center}
  .sp-av{width:76px;height:76px;border-radius:50%;margin:4px auto 8px;background:#fff;color:#283593;display:grid;place-items:center;font-size:30px;font-weight:800}
  .sp-call h2{margin:0;font-size:20px;color:#fff}
  .sp-st{font-size:13px;color:#C9CEF0;margin:4px 0 0}
  .sp-time{font-size:26px;font-weight:800;margin:8px 0 2px;font-variant-numeric:tabular-nums}
  .sp-ctrl{display:flex;justify-content:center;gap:14px;margin-top:14px}
  .sp-ctrl button{width:58px;height:58px;border-radius:50%;border:0;display:grid;place-items:center;background:rgba(255,255,255,.14);color:#fff}
  .sp-ctrl button.on{background:#fff;color:#283593}
  .sp-ctrl button.end{background:#C8102E}
  .sp-ctrl small{display:block;font-size:12px;color:#C9CEF0;margin-top:4px}
  .sp-q{background:#fff;border:1px solid #E5E8F2;border-radius:18px;padding:16px;margin:0 0 14px}
  .sp-q .sp-tabs{display:flex;gap:6px;margin:0 0 12px}
  .sp-q .sp-tabs button{flex:1;border:1px solid #E5E8F2;background:#fff;border-radius:10px;padding:8px 4px;font-size:13px;font-weight:700;color:#10173A}
  .sp-q .sp-tabs button.on{background:#283593;border-color:#283593;color:#fff}
  .sp-role{display:inline-block;font-size:12.5px;font-weight:800;padding:4px 10px;border-radius:999px;background:#FDE8EB;color:#C8102E;margin-bottom:8px}
  .sp-q h4{margin:0 0 6px;font-size:16px}
  .sp-q ul{margin:6px 0 0;padding-left:18px;font-size:14px;line-height:1.7}
  .sp-row{display:flex;gap:8px;margin-top:12px}
  .sp-row button{flex:1}
  .sp-stars{display:flex;gap:4px}
  .sp-stars button{border:0;background:none;font-size:24px;line-height:1;padding:2px;color:#D9DDEA}
  .sp-stars button.on{color:#F5B942}
  .sp-crit{display:flex;justify-content:space-between;align-items:center;padding:8px 0;border-top:1px solid #EEF0F6;font-size:14px;font-weight:600}
  .sp textarea,.sp input,.sp select{width:100%;padding:11px;border:1px solid #D9DDEA;border-radius:10px;font-size:14px;font-family:inherit;margin:6px 0 10px}
  .sp-hist{display:flex;gap:10px;align-items:center;padding:10px 0;border-top:1px solid #EEF0F6}
  .sp-hist:first-of-type{border-top:0}
  .sp-hist .sp-mini{width:38px;height:38px;border-radius:50%;background:#ECEEFB;color:#283593;display:grid;place-items:center;font-weight:800;flex:none}
  .sp-hist b{display:block;font-size:14px}
  .sp-hist small{display:block;font-size:12px;color:#5A6482}
  .sp-msg{font-size:13px;margin:8px 0 0;text-align:center}
  `;
  document.head.appendChild(s);
}

// =====================================
// STUDENT: START PAGE
// =====================================

let chosenScope = null;

async function openPartner() {
  forgetRecording();
  style();
  showContent();
  const content = $("pageContent");
  content.innerHTML = "";
  const wrap = add(content, "div", null, "sp");
  add(wrap, "p", "Loading…", "sp-msg");
  await loadSettings();
  wrap.innerHTML = "";

  const hero = add(wrap, "div", null, "sp-hero");
  add(hero, "small", "SPEAKING PARTNER");
  add(hero, "h2", "Practise speaking with a classmate");
  add(hero, "p", "Audio call inside the app with real IELTS questions. Take turns as examiner and candidate.");

  if (settings.enabled === false || (settings.banned || []).includes(me.uid)) {
    add(wrap, "div", "Speaking Partner is not available right now. Please ask the office.", "sp-card");
    return;
  }

  // the Admin decides who students are matched with
  chosenScope = SCOPE_RANK[settings.scope] ? settings.scope : (SCOPE_RANK[settings.maxScope] ? settings.maxScope : "batch");
  if (chosenScope === "batch" && !me.batchId) {
    add(wrap, "div", "You can use Speaking Partner after the office adds you to a batch.", "sp-card");
    history(wrap);
    return;
  }
  const go = add(wrap, "button", "🎙️  Find a partner", "sp-btn");
  go.type = "button";
  go.addEventListener("click", startSearch);
  add(wrap, "p", "Use earphones for the best sound. Allow the microphone when your phone asks.", "sp-msg").style.color = "#5A6482";

  const rules = add(wrap, "div", null, "sp-card");
  add(rules, "h3", "🛡️ Be a good partner");
  const ul = add(rules, "ul", null, "sp-rules");
  ["Speak English only and be polite.", "Audio only – no video. Calls end after " + MAX_MIN + " minutes.",
   "Never share your phone number, address or social media.", "Something wrong? Tap Report – the Admin will check.",
   "Calls are not saved. Only if someone reports a problem, that call's recording goes to the Admin.",
   "The Admin can see who practised and when."].forEach(t => add(ul, "li", t));

  history(wrap);
}

async function history(wrap) {
  const card = add(wrap, "div", null, "sp-card");
  add(card, "h3", "🗂️ My practice");
  const body = add(card, "div");
  add(body, "p", "Loading…", "sp-msg");
  try {
    const R = await fs();
    const [a, b, fb] = await Promise.all([
      R.getDocs(R.query(R.collection(db, "partnerRooms"), R.where("a", "==", me.uid))),
      R.getDocs(R.query(R.collection(db, "partnerRooms"), R.where("b", "==", me.uid))),
      R.getDocs(R.query(R.collection(db, "partnerFeedback"), R.where("to", "==", me.uid)))
    ]);
    const rooms = [];
    [a, b].forEach(s => s.forEach(d => rooms.push({ id: d.id, ...d.data() })));
    const fbBy = {};
    fb.forEach(d => { const x = d.data(); fbBy[x.room] = x; });
    rooms.sort((x, y) => ms(y.createdAt) - ms(x.createdAt));
    body.innerHTML = "";
    const done = rooms.filter(r => r.connectedAt);
    if (!done.length) { add(body, "p", "No practice yet. Find a partner to start!", "sp-msg").style.color = "#5A6482"; return; }
    const mins = Math.round(done.reduce((s, r) => s + Math.max(0, (ms(r.endedAt) || ms(r.connectedAt)) - ms(r.connectedAt)), 0) / 60000);
    add(body, "p", done.length + " practice call" + (done.length === 1 ? "" : "s") + " · about " + mins + " minutes of speaking", "sp-msg")
      .style.cssText = "text-align:left;margin:0 0 6px;font-weight:700;color:#283593";
    done.slice(0, 10).forEach(r => {
      const other = r.a === me.uid ? r.bName : r.aName;
      const row = add(body, "div", null, "sp-hist");
      add(row, "div", (other || "?").charAt(0).toUpperCase(), "sp-mini");
      const tx = add(row, "div");
      tx.style.cssText = "flex:1;min-width:0";
      add(tx, "b", other || "Partner");
      const d = new Date(ms(r.connectedAt));
      add(tx, "small", d.toLocaleDateString("en-GB", { day: "numeric", month: "short" }) + " · " +
        Math.max(1, Math.round(((ms(r.endedAt) || ms(r.connectedAt)) - ms(r.connectedAt)) / 60000)) + " min");
      const f = fbBy[r.id];
      if (f) {
        const avg = ((f.fluency || 0) + (f.vocabulary || 0) + (f.grammar || 0) + (f.pronunciation || 0)) / 4;
        const s = add(tx, "small", "Partner's rating: " + "★".repeat(Math.round(avg)) + (f.comment ? " · “" + f.comment + "”" : ""));
        s.style.cssText = "color:#9A6200;white-space:normal";
      }
    });
  } catch (e) { body.innerHTML = ""; add(body, "p", "Could not load: " + e.message, "sp-msg"); }
}

// =====================================
// SEARCH & MATCH
// =====================================

async function startSearch() {
  if (session) return;
  // microphone first (needs the tap)
  let stream;
  try {
    stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true }, video: false });
  } catch (e) {
    toast("Please allow the microphone to practise speaking.", true);
    return;
  }
  session = { stream, stop: [], scope: chosenScope };
  try { session.ctx = new (window.AudioContext || window.webkitAudioContext)(); } catch (e) { /* no recording */ }
  const content = $("pageContent");
  content.innerHTML = "";
  const wrap = add(content, "div", null, "sp");
  const w = add(wrap, "div", null, "sp-card sp-wait");
  const p = add(w, "div", null, "sp-pulse");
  p.innerHTML = icon("mic", 36);
  add(w, "h3", "Looking for a partner…").style.margin = "0 0 4px";
  add(w, "p", "Usually under a minute. Keep this page open.", "sp-msg").style.color = "#5A6482";
  const cancel = add(w, "button", "Cancel", "sp-grey");
  cancel.type = "button";
  cancel.style.marginTop = "14px";
  cancel.addEventListener("click", () => stopAll(true, true));

  const R = await fs();
  const myRef = R.doc(db, "partnerQueue", me.uid);
  let blocked = [];
  try { const b = await R.getDoc(R.doc(db, "partnerBlocks", me.uid)); if (b.exists()) blocked = b.data().ids || []; } catch (e) { /* ignore */ }
  const mine = { uid: me.uid, name: me.name || "Student", batchId: me.batchId || "", course: me.ieltsModule || "", scope: chosenScope,
    status: "waiting", room: "", createdAt: R.serverTimestamp(), seen: Date.now() };
  try { await R.setDoc(myRef, mine); } catch (e) { toast("Could not start: " + (e.code === "permission-denied" ? "the database rules need updating." : e.message), true); stopAll(true, true); return; }

  // someone else may match me
  session.stop.push(R.onSnapshot(myRef, snap => {
    const d = snap.data();
    if (session && !session.room && d && d.status === "matched" && d.room && d.room !== session.myRoomId) joinRoom(d.room, false);
  }));

  // I look for someone
  const started = Date.now();
  const look = async () => {
    if (!session || session.room) return;
    if (Date.now() - started > 3 * 60000) { stopAll(true, false); noPartner(); return; }
    try {
      await R.updateDoc(myRef, { seen: Date.now() });
      const q = await R.getDocs(R.query(R.collection(db, "partnerQueue"), R.where("status", "==", "waiting")));
      const list = [];
      q.forEach(d => list.push(d.data()));
      const mineNow = { ...mine, seen: Date.now() };
      const cands = list.filter(x => x.uid !== me.uid && Date.now() - (x.seen || 0) < 30000 && fits(mineNow, x) && !blocked.includes(x.uid))
        .sort((x, y) => (x.seen || 0) - (y.seen || 0));
      for (const c of cands) {
        // they may have blocked me
        try { const bb = await R.getDoc(R.doc(db, "partnerBlocks", c.uid)); if (bb.exists() && (bb.data().ids || []).includes(me.uid)) continue; } catch (e) { /* ignore */ }
        const roomRef = R.doc(R.collection(db, "partnerRooms"));
        session.myRoomId = roomRef.id;
        const seed = Math.floor(Math.random() * 233280);
        const ok = await R.runTransaction(db, async tx => {
          const theirs = await tx.get(R.doc(db, "partnerQueue", c.uid));
          const mineSnap = await tx.get(myRef);
          if (!theirs.exists() || theirs.data().status !== "waiting") return false;
          if (!mineSnap.exists() || mineSnap.data().status !== "waiting") return false;
          tx.set(roomRef, { a: me.uid, b: c.uid, aName: me.name || "Student", bName: c.name || "Student", aBatch: me.batchId || "", bBatch: c.batchId || "",
            scope: chosenScope, seed, part: 1, examiner: "a", qIndex: 0, status: "ringing", createdAt: R.serverTimestamp() });
          tx.update(R.doc(db, "partnerQueue", c.uid), { status: "matched", room: roomRef.id });
          tx.update(myRef, { status: "matched", room: roomRef.id });
          return true;
        }).catch(() => false);
        if (ok) { joinRoom(roomRef.id, true); return; }
      }
    } catch (e) { console.warn("Partner search:", e.message); }
    if (session && !session.room) session.lookTimer = setTimeout(look, 3500);
  };
  look();
}

function noPartner() {
  const content = $("pageContent");
  content.innerHTML = "";
  const wrap = add(content, "div", null, "sp");
  const w = add(wrap, "div", null, "sp-card sp-wait");
  add(w, "div", "😕", "").style.fontSize = "44px";
  add(w, "h3", "No partner is free right now").style.margin = "6px 0 4px";
  add(w, "p", "Try again at class time, when more students are online.", "sp-msg").style.color = "#5A6482";
  const again = add(w, "button", "Try again", "sp-btn");
  again.type = "button";
  again.style.marginTop = "14px";
  again.addEventListener("click", openPartner);
}

// =====================================
// THE CALL
// =====================================

async function joinRoom(roomId, caller) {
  if (!session || session.room) return;
  session.room = roomId;
  session.caller = caller;
  clearTimeout(session.lookTimer);
  const R = await fs();
  const roomRef = R.doc(db, "partnerRooms", roomId);
  const me2 = caller ? "a" : "b", other = caller ? "b" : "a";
  session.side = me2;

  // queue entry is no longer needed
  R.deleteDoc(R.doc(db, "partnerQueue", me.uid)).catch(() => {});

  const pc = new RTCPeerConnection({ iceServers: iceServers() });
  session.pc = pc;
  session.stream.getTracks().forEach(t => pc.addTrack(t, session.stream));
  const audio = document.createElement("audio");
  audio.autoplay = true;
  audio.setAttribute("playsinline", "");
  document.body.appendChild(audio);
  session.audio = audio;
  pc.ontrack = e => { audio.srcObject = e.streams[0]; audio.play().catch(() => {}); session.remote = e.streams[0]; };
  pc.onicecandidate = e => {
    if (e.candidate) R.setDoc(R.doc(R.collection(db, "partnerRooms", roomId, "ice")), { from: me2, c: JSON.stringify(e.candidate.toJSON()), at: Date.now() }).catch(() => {});
  };
  pc.onconnectionstatechange = () => {
    const st = pc.connectionState;
    if (st === "connected" && !session.connectedAt) {
      session.connectedAt = Date.now();
      if (session.remote) startRecording(session.remote);
      if (caller) R.updateDoc(roomRef, { status: "live", connectedAt: R.serverTimestamp() }).catch(() => {});
      drawCall();
    }
    if (st === "failed") {
      setStatus("Could not connect. Your mobile network may block direct calls – try Wi-Fi.", true);
      if (!session.connectedAt) setTimeout(() => endCall("failed"), 6000);
    }
    if (st === "disconnected") setStatus("Connection is weak…", true);
  };

  // candidates from the other phone
  session.stop.push(R.onSnapshot(R.query(R.collection(db, "partnerRooms", roomId, "ice"), R.where("from", "==", other)), snap => {
    snap.docChanges().forEach(ch => {
      if (ch.type !== "added") return;
      try { pc.addIceCandidate(JSON.parse(ch.doc.data().c)).catch(() => {}); } catch (e) { /* ignore */ }
    });
  }));

  // the room (offer / answer / question card / end)
  let answered = false, offered = false;
  session.stop.push(R.onSnapshot(roomRef, async snap => {
    const r = snap.data();
    if (!r || !session) return;
    session.roomData = r;
    if (r.status === "ended") { if (!session.ending) endCall(r.endedBy === me.uid ? "me" : "partner"); return; }
    if (!caller && r.offer && !answered) {
      answered = true;
      await pc.setRemoteDescription(JSON.parse(r.offer));
      const ans = await pc.createAnswer();
      await pc.setLocalDescription(ans);
      await R.updateDoc(roomRef, { answer: JSON.stringify(pc.localDescription) });
    }
    if (caller && r.answer && !pc.currentRemoteDescription) {
      try { await pc.setRemoteDescription(JSON.parse(r.answer)); } catch (e) { /* ignore */ }
    }
    drawCard();
  }));
  if (caller && !offered) {
    offered = true;
    const off = await pc.createOffer({ offerToReceiveAudio: true });
    await pc.setLocalDescription(off);
    await R.updateDoc(roomRef, { offer: JSON.stringify(pc.localDescription) });
  }

  drawCall();
  // safety: max length, and give up if never connected
  session.maxTimer = setTimeout(() => endCall("time"), MAX_MIN * 60000);
  session.connTimer = setTimeout(() => { if (session && !session.connectedAt) { setStatus("Could not connect. Please try again on Wi-Fi.", true); setTimeout(() => endCall("failed"), 4000); } }, 45000);
  session.tick = setInterval(() => {
    const t = $("spTime");
    if (t && session && session.connectedAt) {
      const s = Math.floor((Date.now() - session.connectedAt) / 1000);
      t.textContent = String(Math.floor(s / 60)).padStart(2, "0") + ":" + String(s % 60).padStart(2, "0");
    }
    const pt = $("spPartTimer");
    if (pt && session && session.partTimerEnd) {
      const left = Math.max(0, Math.round((session.partTimerEnd - Date.now()) / 1000));
      pt.textContent = (session.partTimerLabel || "") + " " + Math.floor(left / 60) + ":" + String(left % 60).padStart(2, "0");
      if (!left) { session.partTimerEnd = 0; pt.textContent = "⏰ Time!"; }
    }
  }, 500);
}

function setStatus(text, bad) {
  const s = $("spStatus");
  if (s) { s.textContent = text; s.style.color = bad ? "#FFB3BC" : "#C9CEF0"; }
}

function drawCall() {
  if (!session) return;
  const r = session.roomData || {};
  const otherName = session.side === "a" ? (r.bName || "Partner") : (r.aName || "Partner");
  const content = $("pageContent");
  let wrap = $("spCallWrap");
  if (!wrap) {
    content.innerHTML = "";
    wrap = add(content, "div", null, "sp");
    wrap.id = "spCallWrap";
  }
  wrap.innerHTML = "";
  const c = add(wrap, "div", null, "sp-call");
  add(c, "div", otherName.charAt(0).toUpperCase(), "sp-av");
  add(c, "h2", otherName);
  const st = add(c, "p", session.connectedAt ? "Connected · speak English 🇬🇧" : "Connecting…", "sp-st");
  st.id = "spStatus";
  const t = add(c, "div", "00:00", "sp-time");
  t.id = "spTime";
  add(c, "p", "Max " + MAX_MIN + " minutes · 🔒 saved only if someone reports", "sp-st");
  const ctrl = add(c, "div", null, "sp-ctrl");
  const btn = (ic, label, cls, fn) => {
    const w = add(ctrl, "div");
    const b = add(w, "button", null, cls || "");
    b.type = "button";
    b.innerHTML = ic;
    b.setAttribute("aria-label", label);
    add(w, "small", label);
    b.addEventListener("click", () => fn(b));
    return b;
  };
  const MIC_OFF = '<svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M3 3l18 18"/><path d="M9 9v3a3 3 0 0 0 5.1 2.1M15 9.3V5a3 3 0 0 0-5.9-.7"/><path d="M19 11a7 7 0 0 1-1.2 3.9M5 11a7 7 0 0 0 10.6 6"/><path d="M12 18v3"/></svg>';
  const muted = session.stream && session.stream.getAudioTracks().some(t2 => !t2.enabled);
  btn(muted ? MIC_OFF : icon("mic", 24), muted ? "Unmute" : "Mute", muted ? "on" : "", b => {
    const on = session.stream.getAudioTracks()[0];
    on.enabled = !on.enabled;
    drawCall();
  });
  btn('<svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M4 21V4"/><path d="M4 4h13l-2 4 2 4H4"/></svg>',
    "Report", "", async () => { if ((await eaConfirm("End the call and report this student?"))) endCall("report"); });
  btn('<svg width="26" height="26" viewBox="0 0 24 24" fill="currentColor"><path d="M12 9c-1.6 0-3.15.25-4.6.72v3.1c0 .39-.23.74-.56.9-.98.49-1.87 1.12-2.66 1.85-.18.18-.43.28-.7.28-.28 0-.53-.11-.71-.29L.29 13.08a.996.996 0 0 1 0-1.41C3.34 8.78 7.46 7 12 7s8.66 1.78 11.71 4.67c.39.39.39 1.02 0 1.41l-2.48 2.48c-.18.18-.43.29-.71.29-.27 0-.52-.11-.7-.28-.79-.74-1.69-1.36-2.67-1.85a.996.996 0 0 1-.56-.9v-3.1C15.15 9.25 13.6 9 12 9z"/></svg>',
    "End", "end", () => endCall("me"));
  drawCard();
}

function drawCard() {
  if (!session || !$("spCallWrap")) return;
  const r = session.roomData;
  if (!r) return;
  let q = $("spCard");
  if (!q) { q = add($("spCallWrap"), "div", null, "sp-q"); q.id = "spCard"; }
  const sig = [r.part, r.examiner, r.qIndex, r.seed].join("|");
  if (q.dataset.sig === sig) return;
  q.dataset.sig = sig;
  q.innerHTML = "";
  const card = pickCard((r.seed || 1) + (r.qIndex || 0) * 7);
  const amExaminer = r.examiner === session.side;
  const tabs = add(q, "div", null, "sp-tabs");
  [[1, "Part 1"], [2, "Part 2"], [3, "Part 3"]].forEach(([n, t]) => {
    const b = add(tabs, "button", t, r.part === n ? "on" : "");
    b.type = "button";
    b.addEventListener("click", () => update({ part: n }));
  });
  add(q, "span", amExaminer ? "🎤 You are the EXAMINER – ask the questions" : "🗣️ You are the CANDIDATE – answer", "sp-role");
  if (r.part === 1) {
    const [topic, ...qs] = PART1[card.p1];
    add(q, "h4", "Topic: " + topic);
    if (amExaminer) { const ul = add(q, "ul"); qs.forEach(x => add(ul, "li", x)); }
    else add(q, "p", "Listen to your partner's questions. Give full answers (2–3 sentences).", "sp-msg").style.cssText = "text-align:left;color:#5A6482";
  } else if (r.part === 2) {
    const [task, points] = PART2[card.p2];
    add(q, "h4", task);
    add(q, "p", "You should say:", "sp-msg").style.cssText = "text-align:left;margin:4px 0 0;color:#3A4560";
    const ul = add(q, "ul");
    points.forEach(x => add(ul, "li", x));
    add(q, "p", amExaminer ? "Give your partner 1 minute to prepare, then let them talk for up to 2 minutes." :
      "1 minute to prepare, then speak for 1–2 minutes.", "sp-msg").style.cssText = "text-align:left;color:#5A6482";
    const tm = add(q, "div", null, "sp-row");
    const prep = add(tm, "button", "⏱ 1 min prepare", "sp-grey");
    prep.type = "button";
    const talk = add(tm, "button", "⏱ 2 min talk", "sp-grey");
    talk.type = "button";
    const out = add(q, "p", "", "sp-msg");
    out.id = "spPartTimer";
    out.style.cssText = "font-size:20px;font-weight:800;color:#283593";
    prep.addEventListener("click", () => { session.partTimerEnd = Date.now() + 60000; session.partTimerLabel = "Prepare"; });
    talk.addEventListener("click", () => { session.partTimerEnd = Date.now() + 120000; session.partTimerLabel = "Talk"; });
  } else {
    const [topic, ...qs] = PART3[card.p3];
    add(q, "h4", "Discussion: " + topic);
    if (amExaminer) { const ul = add(q, "ul"); qs.forEach(x => add(ul, "li", x)); }
    else add(q, "p", "Give longer answers: your opinion, a reason and an example.", "sp-msg").style.cssText = "text-align:left;color:#5A6482";
  }
  const row = add(q, "div", null, "sp-row");
  const sw = add(row, "button", "🔄 Switch roles", "sp-grey");
  sw.type = "button";
  sw.addEventListener("click", () => update({ examiner: r.examiner === "a" ? "b" : "a" }));
  const nx = add(row, "button", "➡️ New questions", "sp-grey");
  nx.type = "button";
  nx.addEventListener("click", () => update({ qIndex: (r.qIndex || 0) + 1 }));
}

async function update(data) {
  if (!session || !session.room) return;
  try { const R = await fs(); await R.updateDoc(R.doc(db, "partnerRooms", session.room), data); } catch (e) { toast("Could not change: " + e.message, true); }
}

async function endCall(why) {
  if (!session || session.ending) return;
  session.ending = true;
  const s = session;
  const R = await fs();
  if (s.room && why !== "partner") {
    R.updateDoc(R.doc(db, "partnerRooms", s.room), { status: "ended", endedBy: why === "partner" ? (s.roomData && s.roomData[s.side === "a" ? "b" : "a"]) || "" : me.uid,
      endedAt: R.serverTimestamp(), endReason: why }).catch(() => {});
  }
  const connected = !!s.connectedAt;
  const r = s.roomData || {};
  const recP = stopRecording(s);
  stopAll(false);
  const rec = await recP;
  lastRec = rec ? { ...rec, room: s.room } : null;
  if (s.ctx) s.ctx.close().catch(() => {});
  setTimeout(() => { if (lastRec && lastRec.room === s.room) forgetRecording(); }, 30 * 60000);   // never kept long
  if (why === "failed" || !connected) {
    const content = $("pageContent");
    content.innerHTML = "";
    const wrap = add(content, "div", null, "sp");
    const w = add(wrap, "div", null, "sp-card sp-wait");
    add(w, "div", "📵", "").style.fontSize = "44px";
    add(w, "h3", why === "partner" ? "Your partner left" : "The call could not connect").style.margin = "6px 0 4px";
    add(w, "p", "Try again – Wi-Fi usually works best.", "sp-msg").style.color = "#5A6482";
    const again = add(w, "button", "Find another partner", "sp-btn");
    again.type = "button";
    again.style.marginTop = "14px";
    again.addEventListener("click", openPartner);
    return;
  }
  feedbackPage(s.room, r, s.side, why);
  if (why === "report") setTimeout(() => { const b = $("spReportBox"); if (b) b.scrollIntoView({ behavior: "smooth" }); }, 300);
}

function stopAll(removeQueue, reopen) {
  const s = session;
  session = null;
  if (!s) return;
  clearTimeout(s.lookTimer); clearTimeout(s.maxTimer); clearTimeout(s.connTimer); clearInterval(s.tick);
  (s.stop || []).forEach(f => { try { f(); } catch (e) { /* ignore */ } });
  try { if (s.pc) s.pc.close(); } catch (e) { /* ignore */ }
  try { s.stream.getTracks().forEach(t => t.stop()); } catch (e) { /* ignore */ }
  if (s.audio) s.audio.remove();
  try { if (s.rec && s.rec.state !== "inactive") s.rec.stop(); } catch (e) { /* ignore */ }
  if (removeQueue) fs().then(R => R.deleteDoc(R.doc(db, "partnerQueue", me.uid))).catch(() => {});
  if (reopen) openPartner();
}

// =====================================
// AFTER THE CALL: feedback, report, block
// =====================================

function feedbackPage(roomId, r, side, why) {
  const otherId = side === "a" ? r.b : r.a;
  const otherName = side === "a" ? r.bName : r.aName;
  const content = $("pageContent");
  content.innerHTML = "";
  const wrap = add(content, "div", null, "sp");
  const hero = add(wrap, "div", null, "sp-hero");
  add(hero, "small", why === "time" ? "TIME IS UP" : "CALL ENDED");
  add(hero, "h2", "Great practice! 👏");
  add(hero, "p", "Give " + (otherName || "your partner") + " quick feedback. It helps them improve.");

  const card = add(wrap, "div", null, "sp-card");
  add(card, "h3", "Rate your partner");
  const vals = {};
  [["fluency", "Fluency"], ["vocabulary", "Vocabulary"], ["grammar", "Grammar"], ["pronunciation", "Pronunciation"]].forEach(([k, t]) => {
    const row = add(card, "div", null, "sp-crit");
    add(row, "span", t);
    const st = add(row, "div", null, "sp-stars");
    vals[k] = 0;
    for (let i = 1; i <= 5; i++) {
      const b = add(st, "button", "★");
      b.type = "button";
      b.setAttribute("aria-label", t + " " + i + " stars");
      b.addEventListener("click", () => { vals[k] = i; st.querySelectorAll("button").forEach((x, j) => x.classList.toggle("on", j < i)); });
    }
  });
  const cm = document.createElement("textarea");
  cm.rows = 2;
  cm.placeholder = "One tip for your partner (optional), e.g. Use more linking words";
  card.appendChild(cm);
  const send = add(card, "button", "Send feedback", "sp-btn");
  send.type = "button";
  const msg = add(card, "p", "", "sp-msg");
  send.addEventListener("click", async () => {
    if (Object.values(vals).some(v => !v)) { msg.style.color = "#C8102E"; msg.textContent = "Please give stars for all four."; return; }
    send.disabled = true;
    try {
      const R = await fs();
      await R.setDoc(R.doc(db, "partnerFeedback", roomId + "_" + me.uid), { room: roomId, from: me.uid, fromName: me.name || "", to: otherId,
        ...vals, comment: cm.value.trim().slice(0, 300), at: R.serverTimestamp() });
      toast("✓ Thank you!");
      if (!$("spReportBox") || !lastRec) openPartner();
      else { send.textContent = "✓ Sent"; }
    } catch (e) { msg.style.color = "#C8102E"; msg.textContent = "Could not send: " + e.message; send.disabled = false; }
  });
  const skip = add(card, "button", "Skip", "sp-grey");
  skip.type = "button";
  skip.style.cssText = "width:100%;margin-top:8px";
  skip.addEventListener("click", () => { forgetRecording(); openPartner(); });

  // report / block
  const rp = add(wrap, "div", null, "sp-card");
  rp.id = "spReportBox";
  add(rp, "h3", "Was there a problem?");
  const hasRec = lastRec && lastRec.room === roomId;
  add(rp, "p", hasRec ? "🔒 If you report, the recording of this call (" + Math.max(1, Math.round(lastRec.seconds / 60)) +
    " min) goes to the Admin. If you don't report, it is deleted when you leave this page." :
    "The Admin will check your report.", "sp-msg").style.cssText = "text-align:left;margin:-4px 0 8px;color:#5A6482;font-size:12.5px";
  const reason = document.createElement("select");
  ["", "Rude or bad language", "Asked for my phone / social media", "Not speaking English", "Made me uncomfortable", "Other"].forEach(t => {
    const o = add(reason, "option", t || "Choose a reason"); o.value = t;
  });
  rp.appendChild(reason);
  const details = document.createElement("textarea");
  details.rows = 2;
  details.placeholder = "What happened? (only the Admin will see this)";
  rp.appendChild(details);
  const rowB = add(rp, "div", null, "sp-row");
  const rep = add(rowB, "button", "🚩 Report", "sp-grey");
  rep.type = "button";
  rep.style.cssText += ";background:#FDE8EB;color:#C8102E";
  const blk = add(rowB, "button", "⛔ Block", "sp-grey");
  blk.type = "button";
  const rm = add(rp, "p", "", "sp-msg");
  rep.addEventListener("click", async () => {
    if (!reason.value) { rm.style.color = "#C8102E"; rm.textContent = "Please choose a reason."; return; }
    rep.disabled = true;
    rm.style.color = "#5A6482";
    rm.textContent = "Sending…";
    try {
      const R = await fs();
      const repRef = R.doc(R.collection(db, "partnerReports"));
      let clip = 0, secs = 0, mime = "";
      if (lastRec && lastRec.room === roomId) {
        rm.textContent = "Sending the recording…";
        const url = await new Promise((ok, bad) => { const f = new FileReader(); f.onload = () => ok(String(f.result)); f.onerror = bad; f.readAsDataURL(lastRec.blob); });
        const parts = [];
        for (let i = 0; i < url.length; i += 800000) parts.push(url.slice(i, i + 800000));
        for (let i = 0; i < parts.length; i++) {
          await R.setDoc(R.doc(db, "partnerClips", repRef.id + "_" + i), { report: repRef.id, index: i, chunks: parts.length, by: me.uid,
            data: parts[i], at: R.serverTimestamp() });
        }
        clip = parts.length; secs = lastRec.seconds; mime = lastRec.mime;
      }
      await R.setDoc(repRef, { room: roomId, by: me.uid, byName: me.name || "", about: otherId, aboutName: otherName || "",
        reason: reason.value, details: details.value.trim().slice(0, 1000), status: "open", clipChunks: clip, clipSeconds: secs, clipMime: mime,
        at: R.serverTimestamp() });
      forgetRecording();
      rm.style.color = "#17724B";
      rm.textContent = "✓ Reported" + (clip ? " with the call recording" : "") + ". The Admin will check. You will not be matched with this student again.";
      await block(otherId);
    } catch (e) { rm.style.color = "#C8102E"; rm.textContent = "Could not send: " + e.message; rep.disabled = false; }
  });
  blk.addEventListener("click", async () => {
    if (!(await eaConfirm("Block " + (otherName || "this student") + "? You will not be matched again."))) return;
    try { await block(otherId); rm.style.color = "#17724B"; rm.textContent = "✓ Blocked."; } catch (e) { rm.style.color = "#C8102E"; rm.textContent = "Could not block: " + e.message; }
  });
}

async function block(uid) {
  const R = await fs();
  const ref = R.doc(db, "partnerBlocks", me.uid);
  const s = await R.getDoc(ref);
  const ids = new Set(s.exists() ? s.data().ids || [] : []);
  ids.add(uid);
  await R.setDoc(ref, { ids: [...ids].slice(-200), updatedAt: Date.now() });
}

// =====================================
// ADMIN: settings, sessions, reports
// =====================================

async function openAdmin() {
  style();
  showContent();
  const content = $("pageContent");
  content.innerHTML = "";
  const wrap = add(content, "div", null, "sp");
  add(wrap, "h2", "Speaking Partner").style.cssText = "margin:0 0 4px;font-size:22px";
  add(wrap, "p", "Student-to-student audio practice: settings, calls and reports.", "sp-msg").style.cssText = "text-align:left;color:#5A6482;margin:0 0 14px";
  await loadSettings();
  const R = await fs();

  // settings
  const st = add(wrap, "div", null, "sp-card");
  add(st, "h3", "⚙️ Settings");
  const en = add(st, "label");
  en.style.cssText = "display:flex;gap:10px;align-items:center;font-weight:700;font-size:14px";
  const enC = document.createElement("input");
  enC.type = "checkbox";
  enC.checked = settings.enabled !== false;
  enC.style.cssText = "width:20px;height:20px;margin:0";
  en.append(enC, document.createTextNode("Speaking Partner is ON for students"));
  add(st, "label", "Match students with").style.cssText = "display:block;font-size:12px;font-weight:700;color:#5A6482;margin-top:12px";
  const mx = document.createElement("select");
  [["batch", "Same batch only (safest)"], ["course", "Same course – any batch"], ["any", "Any English Achievers student"]]
    .forEach(([k, t]) => { const o = add(mx, "option", t); o.value = k; });
  mx.value = SCOPE_RANK[settings.scope] ? settings.scope : (settings.maxScope || "batch");
  st.appendChild(mx);
  add(st, "label", "TURN server (optional – helps calls on mobile data)").style.cssText = "display:block;font-size:12px;font-weight:700;color:#5A6482";
  const tu = document.createElement("input"); tu.placeholder = "turn:… (one or more, separated by commas)"; tu.value = settings.turnUrls || ""; st.appendChild(tu);
  const tn = document.createElement("input"); tn.placeholder = "TURN username"; tn.value = settings.turnUser || ""; st.appendChild(tn);
  const tp = document.createElement("input"); tp.placeholder = "TURN password"; tp.value = settings.turnPass || ""; st.appendChild(tp);
  const sv = add(st, "button", "Save settings", "sp-btn");
  sv.type = "button";
  const sm = add(st, "p", "", "sp-msg");
  sv.addEventListener("click", async () => {
    try {
      await R.setDoc(R.doc(db, "appSettings", "partner"), { ...settings, enabled: enC.checked, scope: mx.value,
        turnUrls: tu.value.trim(), turnUser: tn.value.trim(), turnPass: tp.value.trim(), updatedAt: Date.now() });
      sm.style.color = "#17724B"; sm.textContent = "✓ Saved";
      await loadSettings();
    } catch (e) { sm.style.color = "#C8102E"; sm.textContent = "Could not save: " + (e.code === "permission-denied" ? "the database rules need updating." : e.message); }
  });

  // reports
  const rp = add(wrap, "div", null, "sp-card");
  add(rp, "h3", "🚩 Reports");
  add(rp, "p", "Call recordings come only with reports and are deleted after 30 days.", "sp-msg").style.cssText = "text-align:left;margin:-4px 0 8px;color:#5A6482;font-size:12.5px";
  // clean up recordings older than 30 days
  R.getDocs(R.collection(db, "partnerClips")).then(all => {
    all.forEach(d => { if (Date.now() - ms(d.data().at) > 30 * 864e5) R.deleteDoc(R.doc(db, "partnerClips", d.id)).catch(() => {}); });
  }).catch(() => {});
  const rb = add(rp, "div");
  try {
    const s = await R.getDocs(R.query(R.collection(db, "partnerReports"), R.where("status", "==", "open")));
    const list = [];
    s.forEach(d => list.push({ id: d.id, ...d.data() }));
    list.sort((a, b) => ms(b.at) - ms(a.at));
    if (!list.length) add(rb, "p", "No open reports. 👍", "sp-msg").style.color = "#5A6482";
    list.forEach(x => {
      const row = add(rb, "div", null, "sp-hist");
      row.style.flexWrap = "wrap";
      const tx = add(row, "div");
      tx.style.cssText = "flex:1;min-width:0";
      add(tx, "b", (x.byName || "Student") + " reported " + (x.aboutName || "a student"));
      const sm2 = add(tx, "small", x.reason + (x.details ? " – " + x.details : "") + " · " + new Date(ms(x.at)).toLocaleString("en-GB", { day: "numeric", month: "short", hour: "numeric", minute: "2-digit" }));
      sm2.style.whiteSpace = "normal";
      const ban = add(row, "button", (settings.banned || []).includes(x.about) ? "Banned" : "Ban " + (x.aboutName || "").split(" ")[0], "sp-grey");
      ban.type = "button";
      ban.style.cssText += ";background:#FDE8EB;color:#C8102E";
      ban.addEventListener("click", async () => {
        if (!(await eaConfirm("Stop " + (x.aboutName || "this student") + " from using Speaking Partner?"))) return;
        const banned = [...new Set([...(settings.banned || []), x.about])];
        await R.setDoc(R.doc(db, "appSettings", "partner"), { ...settings, banned, updatedAt: Date.now() });
        settings.banned = banned;
        ban.textContent = "Banned";
      });
      if (x.clipChunks) {
        const pl = add(row, "button", "▶ Listen (" + Math.max(1, Math.round((x.clipSeconds || 0) / 60)) + " min)", "sp-grey");
        pl.type = "button";
        const hold = add(row, "div");
        hold.style.cssText = "flex-basis:100%";
        pl.addEventListener("click", async () => {
          pl.disabled = true; pl.textContent = "Loading…";
          try {
            const s2 = await R.getDocs(R.query(R.collection(db, "partnerClips"), R.where("report", "==", x.id)));
            const parts = [];
            s2.forEach(d => parts.push(d.data()));
            parts.sort((a, b) => a.index - b.index);
            const au = document.createElement("audio");
            au.controls = true;
            au.src = parts.map(p2 => p2.data).join("");
            au.style.cssText = "width:100%;margin-top:8px";
            hold.innerHTML = "";
            hold.appendChild(au);
            const del = add(hold, "button", "Delete recording", "sp-grey");
            del.type = "button";
            del.style.marginTop = "6px";
            del.addEventListener("click", async () => {
              if (!(await eaConfirm("Delete this recording for ever?"))) return;
              const s3 = await R.getDocs(R.query(R.collection(db, "partnerClips"), R.where("report", "==", x.id)));
              for (const d of s3.docs) await R.deleteDoc(d.ref || R.doc(db, "partnerClips", d.id));
              await R.updateDoc(R.doc(db, "partnerReports", x.id), { clipChunks: 0 });
              hold.innerHTML = ""; pl.remove();
            });
            pl.textContent = "▶ Loaded";
          } catch (e) { pl.textContent = "Could not load"; pl.disabled = false; }
        });
      }
      const done = add(row, "button", "Done", "sp-grey");
      done.type = "button";
      done.addEventListener("click", async () => { await R.updateDoc(R.doc(db, "partnerReports", x.id), { status: "done", doneAt: Date.now() }); row.remove(); });
    });
  } catch (e) { add(rb, "p", "Could not load: " + e.message, "sp-msg"); }

  // recent calls
  const cl = add(wrap, "div", null, "sp-card");
  add(cl, "h3", "🗂️ Recent practice calls");
  const cb = add(cl, "div");
  try {
    const s = await R.getDocs(R.query(R.collection(db, "partnerRooms"), R.orderBy("createdAt", "desc"), R.limit(40)));
    let n = 0;
    s.forEach(d => {
      const r = d.data();
      n++;
      const row = add(cb, "div", null, "sp-hist");
      const tx = add(row, "div");
      tx.style.cssText = "flex:1;min-width:0";
      add(tx, "b", (r.aName || "?") + " ↔ " + (r.bName || "?"));
      const len = r.connectedAt ? Math.max(1, Math.round(((ms(r.endedAt) || Date.now()) - ms(r.connectedAt)) / 60000)) + " min" : "did not connect";
      add(tx, "small", new Date(ms(r.createdAt)).toLocaleString("en-GB", { day: "numeric", month: "short", hour: "numeric", minute: "2-digit" }) +
        " · " + len + " · " + (SCOPES.find(([k]) => k === r.scope) || [, r.scope])[1]);
    });
    if (!n) add(cb, "p", "No calls yet.", "sp-msg").style.color = "#5A6482";
  } catch (e) { add(cb, "p", "Could not load: " + e.message, "sp-msg"); }
}

// =====================================
// ENTRY POINTS
// =====================================

function tiles() {
  if (!me) return;
  if (me.role === "student") {
    const list = document.querySelector("#studentDashboard .tools-list");
    if (!list || list.querySelector('[data-page="speakingPartner"]')) return;
    style();
    const t = document.createElement("button");
    t.className = "tool-item";
    t.type = "button";
    t.dataset.page = "speakingPartner";
    t.dataset.eaTile = "1";
    const ic = add(t, "b", null, "ea-ic");
    ic.dataset.eaIc = "speakingPartner";
    ic.innerHTML = icon("users", 24);
    add(t, "span", "Speaking Partner");
    list.prepend(t);
  }
  if (me.role === "admin") {
    const box = $("eaPracticeTiles");
    if (!box || box.querySelector('[data-page="adminPartner"]')) return;
    const b = document.createElement("button");
    b.type = "button";
    b.className = "tool-item";
    b.dataset.page = "adminPartner";
    b.dataset.tile = "1";
    const ic = add(b, "span", null, "ea-tile-icon");
    ic.dataset.eaIc = "adminPartner";
    ic.innerHTML = icon("mic", 22);
    add(b, "span", "Speaking Partner", "ea-tile-label");
    add(b, "span", "Student calls · reports · settings", "ea-tile-sub");
    add(b, "span", "›", "ea-tile-arrow");
    box.appendChild(b);
  }
}

onAuthStateChanged(auth, async user => {
  if (session) stopAll(true, false);
  me = null;
  if (!user) return;
  try {
    const snap = await getDoc(doc(db, "users", user.uid));
    const p = snap.exists() ? snap.data() : null;
    if (!p || p.status !== "active") return;
    me = { ...p, uid: user.uid };
    tiles();
  } catch (e) { /* ignore */ }
});
(function watch() {
  const s = $("studentDashboard"), a = $("adminDashboard");
  if (!s || !a) { setTimeout(watch, 500); return; }
  let busy = false;
  const again = () => { if (!me || busy) return; busy = true; requestAnimationFrame(() => { tiles(); busy = false; }); };
  [s, a].forEach(el => new MutationObserver(again).observe(el, { childList: true, subtree: true }));
})();

window.addEventListener("click", event => {
  if (!me) return;
  const b = event.target.closest("[data-page]");
  if (!b) return;
  if (b.dataset.page === "speakingPartner" && me.role === "student") {
    event.preventDefault(); event.stopImmediatePropagation(); openPartner(); return;
  }
  if (b.dataset.page === "adminPartner" && me.role === "admin") {
    event.preventDefault(); event.stopImmediatePropagation(); openAdmin(); return;
  }
  if (!session && lastRec) forgetRecording();         // left the report screen
  // leaving the page during a search or call
  if (session && (b.dataset.page || event.target.closest("#backBtn"))) {
    if (session.room) { if (!confirm("End the practice call?")) { event.preventDefault(); event.stopImmediatePropagation(); return; } endCall("me"); }
    else stopAll(true, false);
  }
}, true);
window.addEventListener("beforeunload", () => { if (session) { if (session.room) endCall("me"); else stopAll(true, false); } });
