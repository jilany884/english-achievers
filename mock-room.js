// =====================================================
// ENGLISH ACHIEVERS – MOCK TEST EXAM ROOM
//  - Admit card for every registered student (photo, candidate number,
//    time, room, Speaking time, rules). Print or save as PDF.
//  - Invigilators: Admin chooses one or more teachers for a mock day.
//    They (and Admin) open the Exam room on the day:
//      ✓ Check in   – student shows the admit card, the invigilator
//                     matches the face with the photo in the list
//      ▶ Start for everyone – nobody can open the questions before this
//  - Firebase checks both: a student cannot open the paper before Start,
//    or (when check-in is on) before being checked in.
// Data:
//   mockSessions/{id}: invigilatorIds, invigilatorNames, venue,
//                      needStart, checkIn, startedAt, startedBy, startedByName
//   mockAdmit/{sessionId}_{uid}: the admit card + checkedIn
// =====================================================

import {
  auth, db, doc, getDoc, getDocs, setDoc, updateDoc, collection, query, where,
  onSnapshot, serverTimestamp, deleteField, writeBatch
} from "./firebase.js";

const $ = id => document.getElementById(id);
const LATE_DEFAULT = 30;
const VENUE_DEFAULT = "English Achievers Test Room";
const EARLY_START_MIN = 30;     // Start button works from 30 min before the time
const UNDO_SECONDS = 60;

function add(parent, tag, text, css) {
  const el = document.createElement(tag);
  if (text != null) el.textContent = text;
  if (css) el.style.cssText = css;
  parent.appendChild(el);
  return el;
}
function esc(t) {
  return String(t == null ? "" : t).replace(/[&<>"']/g, c =>
    ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
}
export function ms(v) {
  if (!v) return 0;
  if (typeof v === "number") return v;
  if (typeof v.toMillis === "function") return v.toMillis();
  if (v.seconds) return v.seconds * 1000;
  const t = Date.parse(v);
  return isNaN(t) ? 0 : t;
}
export function startOf(s) {
  const [y, m, d] = String(s.examDate || "").split("-").map(Number);
  const [hh, mm] = String(s.startTime || "00:00").split(":").map(Number);
  return new Date(y, (m || 1) - 1, d || 1, hh || 0, mm || 0).getTime();
}
function clock(t) {
  return new Date(t).toLocaleTimeString([], { hour: "numeric", minute: "2-digit" });
}
function day(t) {
  return new Date(t).toLocaleDateString(undefined, { weekday: "short", day: "numeric", month: "short", year: "numeric" });
}
function hm(time) {
  const [h, m] = String(time || "").split(":").map(Number);
  if (isNaN(h)) return time || "";
  const d = new Date(); d.setHours(h, m || 0, 0, 0);
  return clock(d.getTime());
}

export const CENTRE_DEFAULT = "EA001";
// Speaking: "both" = face-to-face in the room, a student may switch to a
// video call (even at the last minute); "video" = video call only.
// Old mock days (no setting) are video.
export function speakingModeOf(r, session) {
  const m = session && session.speakingMode;
  if (m === "both") return r && r.speakingMode === "video" ? "video" : "room";
  return "video";
}
export function speakingRoomOf(session) {
  return (session && (session.speakingRoom || session.venue)) || VENUE_DEFAULT;
}

export const ID_TYPES = ["NID", "Birth certificate", "Student ID", "Passport"];

// Candidate number: 6 digits, by Speaking time order on that mock day
// (each time slot has one student, so numbers never repeat)
export function candidateNo(session, r) {
  const slots = ((session && session.slots) || []).slice()
    .sort((a, b) => String(a.time).localeCompare(String(b.time)) || String(a.id).localeCompare(String(b.id)));
  const i = slots.findIndex(sl => sl.id === (r && r.slotId));
  if (i >= 0) return String(i + 1).padStart(6, "0");
  const n = parseInt(String((r && r.studentId) || "0").replace(/[^a-z0-9]/gi, "").slice(0, 6) || "0", 36) % 100000;
  return "9" + String(n).padStart(5, "0");
}

// Passport-style photo: 3:4 crop, 240 × 320, small JPEG
export async function shrinkPhoto(file) {
  if (!file || !/^image\//.test(file.type)) throw new Error("Please choose a photo.");
  const url = await new Promise((resolve, reject) => {
    const r = new FileReader();
    r.onload = () => resolve(String(r.result));
    r.onerror = () => reject(new Error("Could not read the photo."));
    r.readAsDataURL(file);
  });
  const img = await new Promise((resolve, reject) => {
    const i = new Image();
    i.onload = () => resolve(i);
    i.onerror = () => reject(new Error("This photo could not be opened."));
    i.src = url;
  });
  let w = img.width, h = img.height;
  if (w / h > 3 / 4) w = h * 3 / 4; else h = w * 4 / 3;
  const c = document.createElement("canvas");
  c.width = 240; c.height = 320;
  c.getContext("2d").drawImage(img, (img.width - w) / 2, (img.height - h) / 2, w, h, 0, 0, 240, 320);
  let q = 0.85, out = c.toDataURL("image/jpeg", q);
  while (out.length > 120000 && q > 0.3) { q -= 0.1; out = c.toDataURL("image/jpeg", q); }
  return out;
}

// Photo + ID document fields (registration, or later if missing).
// Returns { value(), check() } – check() gives an error text or "".
export function photoPicker(parent, start = {}, dark = false) {
  style();
  const fg = dark ? "#E6EAF3" : "#17233B";
  const box = add(parent, "div", null, "margin:10px 0;padding:12px;border-radius:14px;" +
    (dark ? "background:#FFFFFF10;border:1px solid #FFFFFF26" : "background:#F5F7FB;border:1px solid #E1E6EF"));
  add(box, "p", "📷 Photo for your admit card", "margin:0 0 4px;font-weight:800;font-size:14px;color:" + fg);
  add(box, "p", "Like the real test: a clear, recent photo of your face, looking at the camera, no sunglasses or cap. It cannot be changed after you save.",
    "margin:0 0 10px;font-size:12px;line-height:1.45;color:" + (dark ? "#C8D0E4" : "#5A6482"));
  const row = add(box, "div", null, "display:flex;gap:12px;align-items:center");
  const ph = add(row, "div", "📷", "flex:none;width:84px;height:112px;border-radius:8px;border:2px dashed " +
    (dark ? "#FFFFFF55" : "#B8C2DA") + ";background:#ECEEFB center/cover no-repeat;display:grid;place-items:center;font-size:26px");
  const right = add(row, "div", null, "flex:1;min-width:0");
  const file = add(right, "input", null, "display:none");
  file.type = "file";
  file.accept = "image/*";
  file.setAttribute("capture", "user");
  const pick = add(right, "button", "Choose / take photo",
    "width:100%;padding:10px;border-radius:10px;border:0;font-weight:800;font-size:13px;background:#1746A2;color:#fff;cursor:pointer");
  pick.type = "button";
  const note = add(right, "p", "", "margin:6px 0 0;font-size:12px;color:" + (dark ? "#FFB4B4" : "#A30D25"));
  let photo = start.photo || null;
  const show = () => {
    ph.textContent = photo ? "" : "📷";
    ph.style.backgroundImage = photo ? 'url("' + photo + '")' : "";
    ph.style.borderStyle = photo ? "solid" : "dashed";
    pick.textContent = photo ? "Change photo" : "Choose / take photo";
  };
  show();
  pick.addEventListener("click", () => file.click());
  file.addEventListener("change", async () => {
    note.textContent = "";
    try { photo = await shrinkPhoto(file.files[0]); show(); }
    catch (e) { note.textContent = e.message; }
    file.value = "";
  });

  add(box, "p", "🪪 Photo ID you will bring on the day", "margin:12px 0 6px;font-weight:800;font-size:14px;color:" + fg);
  const idRow = add(box, "div", null, "display:flex;gap:8px");
  const type = add(idRow, "select", null, "flex:0 0 42%;padding:10px;border-radius:10px;margin:0");
  ID_TYPES.forEach(t => { const o = add(type, "option", t); o.value = t; });
  type.value = start.idType || "NID";
  const num = add(idRow, "input", null, "flex:1;min-width:0;padding:10px;border-radius:10px;margin:0");
  num.type = "text";
  num.placeholder = "ID number";
  num.value = start.idNumber || "";
  return {
    value: () => ({ photo, idType: type.value, idNumber: num.value.trim().slice(0, 40) }),
    check: () => !photo ? "Add your photo." : !num.value.trim() ? "Type your ID number." : ""
  };
}

function style() {
  if ($("eaRoomCss")) return;
  const s = document.createElement("style");
  s.id = "eaRoomCss";
  s.textContent = `
.er-chip{display:inline-block;padding:4px 9px;border-radius:20px;font-size:12.5px;font-weight:800;margin:0 4px 4px 0}
.er-card{padding:14px;border-radius:16px;background:#fff;border:1px solid #E1E6EF;margin:10px 0;box-shadow:0 4px 14px rgba(17,26,48,.05)}
.er-row{display:flex;gap:10px;align-items:center;padding:10px;border-radius:14px;background:#fff;border:1px solid #E6EAF2;margin:6px 0}
.er-ph{flex:none;width:52px;height:52px;border-radius:12px;background:#E8EDFF center/cover no-repeat;display:grid;place-items:center;font-weight:800;color:#344A9A}
.er-btn{padding:10px 12px;border-radius:10px;border:0;font-weight:800;font-size:13px;cursor:pointer}
.er-big{width:100%;padding:16px;border:0;border-radius:14px;font-size:17px;font-weight:800;cursor:pointer}
.er-stat{flex:1;text-align:center;padding:10px 4px;border-radius:12px;background:#F5F7FB}
.er-stat b{display:block;font-size:20px;color:#10173A}.er-stat small{font-size:12px;color:#5A6482}
/* admit card */
.am-wrap{position:fixed;inset:0;z-index:9500;background:#E9EBF3;overflow:auto;-webkit-overflow-scrolling:touch}
.am-bar{position:sticky;top:0;display:flex;gap:8px;padding:10px 12px;background:#1A2270;z-index:2}
.am-bar button{flex:1;padding:11px;border-radius:10px;border:0;font-weight:800;font-size:14px;cursor:pointer}
.am-page{max-width:620px;margin:14px auto 30px;background:#fff;border-radius:14px;box-shadow:0 8px 26px rgba(17,26,48,.14);
  padding:20px 20px 18px;color:#10173A;font-family:Arial,Helvetica,sans-serif;border-top:8px solid #1A2270}
.am-head{display:flex;justify-content:space-between;align-items:center;gap:10px;border-bottom:2px solid #C8102E;padding-bottom:10px}
.am-head img{height:46px}
.am-head .t{text-align:right}.am-head .t b{display:block;font-size:17px;letter-spacing:1px;color:#1A2270}
.am-head .t span{font-size:12px;color:#5A6482}
.am-id{display:flex;gap:14px;margin:14px 0 10px}
.am-photo{flex:none;width:104px;height:128px;border-radius:8px;border:2px solid #1A2270;background:#ECEEFB center/cover no-repeat;
  display:grid;place-items:center;font-size:30px;font-weight:800;color:#283593;-webkit-print-color-adjust:exact;print-color-adjust:exact}
.am-f{font-size:11px;color:#5A6482;text-transform:uppercase;letter-spacing:.6px;margin-top:6px}
.am-v{font-size:15px;font-weight:700}
.am-no{display:inline-block;margin-top:2px;padding:6px 12px;border-radius:8px;background:#1A2270;color:#fff;font-size:20px;
  font-weight:800;letter-spacing:2px;-webkit-print-color-adjust:exact;print-color-adjust:exact}
.am-t{width:100%;border-collapse:collapse;margin:8px 0;font-size:13.5px}
.am-t th,.am-t td{border:1px solid #D5DAEA;padding:8px;text-align:left;vertical-align:top}
.am-t th{background:#F1F3FB;width:34%;font-weight:700;-webkit-print-color-adjust:exact;print-color-adjust:exact}
.am-rules{margin:10px 0 0;padding:10px 12px 10px 28px;border-radius:10px;background:#FFF7E6;font-size:12.5px;line-height:1.6;
  -webkit-print-color-adjust:exact;print-color-adjust:exact}
.am-sign{display:flex;justify-content:space-between;gap:20px;margin-top:30px;font-size:12px;color:#5A6482}
.am-sign div{flex:1;border-top:1px solid #9AA3BF;padding-top:4px;text-align:center}
.am-grid{display:grid;grid-template-columns:repeat(4,1fr);gap:6px;margin:12px 0 0}
.am-grid div{border:1.5px solid #D5DAEA;border-radius:8px;padding:6px 8px;min-width:0}
.am-grid small{display:block;font-size:9.5px;color:#5A6482;text-transform:uppercase;letter-spacing:.5px}
.am-grid b{display:block;font-size:15px;margin-top:2px;color:#10173A;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.am-grid .hi{background:#1A2270;border-color:#1A2270;-webkit-print-color-adjust:exact;print-color-adjust:exact}
.am-grid .hi small{color:#C9CEF0}.am-grid .hi b{color:#fff;font-size:17px;letter-spacing:1.5px}
@media (max-width:480px){.am-grid{grid-template-columns:repeat(2,1fr)}}
.am-photo{font-size:13px!important;text-align:center;line-height:1.3}
.am-warnbox{border-top-color:#C8102E}
.am-warn{margin:8px 0;padding:10px;border-radius:10px;background:#FDE8EB;color:#A30D25;font-weight:700;font-size:13px}
@media print{
  html,body.am-printing{background:#fff!important;height:auto!important;overflow:visible!important}
  body.am-printing > *:not(.am-wrap){display:none!important}
  body.am-printing .am-wrap{position:static;background:#fff;overflow:visible}
  body.am-printing .am-bar,body.am-printing .am-warn,body.am-printing .am-warnbox{display:none!important}
  body.am-printing .am-page{box-shadow:none;margin:0 auto;border-radius:0}
}`;
  document.head.appendChild(s);
}

// ---------------- settings (Admin) ----------------

// Fields for the "Create a mock day" form. Returns a getter.
export function roomFields(form, teachers, current = {}) {
  style();
  const box = add(form, "div", null, "margin:8px 0 12px;padding:12px;border-radius:12px;background:#F5F7FB;border:1px solid #E1E6EF");
  add(box, "h4", "🧑‍🏫 Exam room", "margin:0 0 6px;color:#1746A2");

  add(box, "label", "Venue / room (shown on the admit card)", "display:block;font-size:12px;font-weight:bold;margin-top:4px");
  const venue = add(box, "input", null, "width:100%;box-sizing:border-box;padding:11px;margin:6px 0 10px");
  venue.type = "text";
  venue.placeholder = VENUE_DEFAULT;
  venue.value = current.venue || VENUE_DEFAULT;

  add(box, "label", "Centre number (on the admit card)", "display:block;font-size:12px;font-weight:bold");
  const centre = add(box, "input", null, "width:100%;box-sizing:border-box;padding:11px;margin:6px 0 10px");
  centre.type = "text";
  centre.value = current.centreNo || CENTRE_DEFAULT;

  add(box, "label", "Invigilators (can check students in and press Start)", "display:block;font-size:12px;font-weight:bold");
  const list = add(box, "div", null, "margin:6px 0 10px;max-height:180px;overflow:auto");
  const chosen = new Set(current.invigilatorIds || []);
  const checks = teachers.map(t => {
    const row = add(list, "label", null, "display:flex;align-items:center;gap:10px;margin:5px 0;font-weight:normal;font-size:14px");
    const c = add(row, "input", null, "width:auto;margin:0");
    c.type = "checkbox";
    c.value = t.id;
    c.checked = chosen.has(t.id);
    add(row, "span", t.name || t.email || "Teacher");
    return c;
  });
  if (!teachers.length) add(list, "p", "No active teachers. Admin can still run the room.", "margin:0;font-size:12px;color:#65718A");

  const toggle = (text, on) => {
    const row = add(box, "label", null, "display:flex;align-items:flex-start;gap:10px;margin:8px 0 0;font-size:13px;font-weight:bold;color:#17233B;line-height:1.4");
    const c = add(row, "input", null, "width:auto;margin:2px 0 0");
    c.type = "checkbox";
    c.checked = on;
    add(row, "span", text);
    return c;
  };
  add(box, "label", "Speaking test", "display:block;font-size:12px;font-weight:bold;margin-top:6px");
  const spMode = add(box, "select", null, "width:100%;box-sizing:border-box;padding:11px;margin:6px 0 8px");
  [["both", "Face-to-face in the test room (a student may switch to video call)"], ["video", "Video call only"]]
    .forEach(([v, t]) => { const o = add(spMode, "option", t); o.value = v; });
  spMode.value = current.speakingMode || (current.id ? "video" : "both");
  add(box, "label", "Speaking room (face-to-face)", "display:block;font-size:12px;font-weight:bold");
  const spRoom = add(box, "input", null, "width:100%;box-sizing:border-box;padding:11px;margin:6px 0 6px");
  spRoom.type = "text";
  spRoom.placeholder = "Same as the test room";
  spRoom.value = current.speakingRoom || "";

  const needStart = toggle("▶ Wait for the Start button – nobody can begin until an invigilator or Admin presses Start",
    current.needStart !== undefined ? !!current.needStart : true);
  const checkIn = toggle("🪪 Check-in with admit card – each student must be checked in before they can begin (for a room exam)",
    current.checkIn !== undefined ? !!current.checkIn : true);

  return () => {
    const ids = checks.filter(c => c.checked).map(c => c.value);
    return {
      venue: venue.value.trim(),
      centreNo: centre.value.trim().toUpperCase() || CENTRE_DEFAULT,
      invigilatorIds: ids,
      invigilatorNames: ids.map(id => { const t = teachers.find(x => x.id === id); return t ? (t.name || t.email || "Teacher") : ""; }),
      needStart: needStart.checked,
      checkIn: checkIn.checked,
      speakingMode: spMode.value,
      speakingRoom: spRoom.value.trim()
    };
  };
}

// ---------------- admit card ----------------

async function myProfile() {
  const u = auth.currentUser;
  if (!u) return null;
  const s = await getDoc(doc(db, "users", u.uid));
  return s.exists() ? { ...s.data(), uid: u.uid } : null;
}

function admitData(r, session, p) {
  return {
    sessionId: r.sessionId,
    studentId: r.studentId,
    name: p.name || "",
    email: p.email || r.studentEmail || "",
    batchName: r.batchName || p.batchName || "",
    course: r.course || "",
    centreNo: (session && session.centreNo) || CENTRE_DEFAULT,
    candidateNo: candidateNo(session, r),
    examDate: r.examDate || "",
    startTime: r.startTime || "",
    slotTime: r.slotTime || "",
    invigilatorIds: (session && session.invigilatorIds) || []
  };
}

// Student: make / refresh my admit card for a registration
export async function ensureAdmit(r, session, profile, extra) {
  if (!r || !session) return null;
  const p = profile && profile.uid === r.studentId ? profile : await myProfile();
  if (!p) return null;
  const ref = doc(db, "mockAdmit", r.sessionId + "_" + r.studentId);
  let old = null;
  try { const s = await getDoc(ref); old = s.exists() ? s.data() : null; } catch (e) { /* none yet */ }
  const want = { ...admitData(r, session, p), ...(extra || {}) };
  const same = old && Object.keys(want).every(k => JSON.stringify(old[k] ?? null) === JSON.stringify(want[k] ?? null));
  if (same) return old;
  try {
    await setDoc(ref, { ...want, updatedAt: serverTimestamp() }, { merge: true });
  } catch (e) {
    console.warn("Admit card not saved:", e.message);
    return old ? { ...old } : { ...want };
  }
  return { ...(old || {}), ...want };
}

// Mirror the exam stage so invigilators see who has finished
export async function admitStage(r, stage) {
  try {
    await updateDoc(doc(db, "mockAdmit", r.sessionId + "_" + r.studentId), { stage, updatedAt: serverTimestamp() });
  } catch (e) { /* the card may not exist yet */ }
}

export function openAdmit(a, session, onChange) {
  style();
  const old = document.querySelector(".am-wrap");
  if (old) old.remove();
  const start = startOf(a.examDate ? a : session || {});
  const noLate = Number(session && session.lateMinutes) === 0;
  const late = Number(session && session.lateMinutes) || LATE_DEFAULT;
  const course = a.course === "general" ? "General Training" : "Academic";
  const speakDay = (session && session.speakingDate) || a.examDate;
  const initials = (a.name || "S").split(" ").map(w => w[0]).slice(0, 2).join("").toUpperCase();
  const venue = (session && session.venue) || VENUE_DEFAULT;
  const centre = a.centreNo || (session && session.centreNo) || CENTRE_DEFAULT;
  const cand = a.candidateNo || candidateNo(session, a);
  const ref = (session && session.title) || "Mock Test";

  const w = add(document.body, "div", null);
  w.className = "am-wrap ea-print-ok";
  w.innerHTML = `
  <div class="am-bar">
    <button type="button" class="am-close" style="background:#fff;color:#1A2270">← Close</button>
    <button type="button" class="am-print" style="background:#C8102E;color:#fff">⬇ Save / Print</button>
  </div>
  <div class="am-fix"></div>
  <div class="am-page">
    <div class="am-head">
      <img src="icons/logo-full.png" alt="English Achievers">
      <div class="t"><b>ADMIT CARD</b><span>IELTS Mock Test · ${esc(course)}</span></div>
    </div>
    <div class="am-grid">
      <div><small>Centre number</small><b>${esc(centre)}</b></div>
      <div class="hi"><small>Candidate number</small><b>${esc(cand)}</b></div>
      <div><small>Test date</small><b>${esc(new Date(start).toLocaleDateString("en-GB", { day: "2-digit", month: "short", year: "numeric" }))}</b></div>
      <div><small>Module</small><b>${esc(course)}</b></div>
    </div>
    <div class="am-id">
      <div class="am-photo"${a.photo ? ' style="color:transparent"' : ""}>${a.photo ? "" : "NO<br>PHOTO"}</div>
      <div style="min-width:0;flex:1">
        <div class="am-f">Candidate name</div><div class="am-v" style="font-size:17px;text-transform:uppercase">${esc(a.name)}</div>
        <div class="am-f">Identification document</div><div class="am-v">${esc(a.idType || "–")}${a.idNumber ? " · " + esc(a.idNumber) : ""}</div>
        <div class="am-f">Email</div><div class="am-v" style="font-size:13px;word-break:break-all">${esc(a.email)}</div>
        <div class="am-f">Batch</div><div class="am-v" style="font-size:13px">${esc(a.batchName || "–")}</div>
      </div>
    </div>
    <table class="am-t">
      <tr><th>Test centre</th><td>English Achievers Test Centre<br><b>${esc(venue)}</b></td></tr>
      <tr><th>Written test<br><span style="font-weight:400;font-size:12px">Listening · Reading · Writing</span></th>
        <td>${esc(day(start))}<br>Report by <b>${esc(clock(start - 15 * 60000))}</b> · Test starts <b>${esc(clock(start))}</b></td></tr>
      <tr><th>Speaking test</th><td>${esc(day(startOf({ examDate: speakDay, startTime: "00:00" })))} · <b>${esc(hm(a.slotTime))}</b><br>${
        a.speakingMode === "room"
          ? "Face-to-face · <b>" + esc(speakingRoomOf(session)) + "</b> · report 10 minutes early"
          : "Video call · join from the app 10 minutes early"}</td></tr>
      <tr><th>Test reference</th><td>${esc(ref)}</td></tr>
    </table>
    <ol class="am-rules">
      <li>Bring this admit card (on your phone or printed) and the <b>same ID document</b> shown above.</li>
      <li>The invigilator checks your face with the photo and your ID${session && session.checkIn ? ", then checks you in. You cannot begin before check-in." : "."}</li>
      <li>${noLate
        ? "No late entry. Report by " + esc(clock(start - 15 * 60000)) + " – the door closes when the test starts."
        : "Late entry closes " + late + " minutes after the start. Come early."}</li>
      <li>No talking, no notes, no other apps or websites during the test. Copying means your result is cancelled.</li>
    </ol>
    <div class="am-sign"><div>Candidate's signature</div><div>Invigilator's signature</div></div>
    <p style="margin:12px 0 0;font-size:10.5px;color:#8A93AE;text-align:center">English Achievers · This card is for the English Achievers mock test only. It is not an official IELTS document.</p>
  </div>`;
  if (a.photo) w.querySelector(".am-photo").style.backgroundImage = 'url("' + a.photo + '")';

  // No photo yet: add it here (once)
  if (!a.photo && a.sessionId && a.studentId) {
    const fix = w.querySelector(".am-fix");
    fix.className = "am-page am-warnbox";
    add(fix, "div", "⚠️ Your admit card has no photo yet. Add it now – without a photo you cannot be checked in.", "").className = "am-warn";
    const pk = photoPicker(fix, a);
    const msg = add(fix, "p", "", "margin:6px 0 0;font-size:13px;font-weight:700;color:#A30D25");
    const save = add(fix, "button", "✓ Save photo & ID", "width:100%;margin-top:6px;padding:12px;border:0;border-radius:10px;background:#17724B;color:#fff;font-weight:800;font-size:14px");
    save.type = "button";
    save.addEventListener("click", async () => {
      const err = pk.check();
      if (err) { msg.textContent = err; return; }
      if (!(await eaConfirm("Save this photo? You cannot change it later."))) return;
      save.disabled = true;
      try {
        const v = pk.value();
        const clean = { ...a };
        ["checkedIn", "checkedInAt", "checkedInBy", "checkedInByName", "speakingMode"].forEach(k => delete clean[k]);
        await setDoc(doc(db, "mockAdmit", a.sessionId + "_" + a.studentId), { ...clean, ...v, updatedAt: serverTimestamp() }, { merge: true });
        Object.assign(a, v);
        if (onChange) onChange(a);
        openAdmit(a, session, onChange);
      } catch (e) { msg.textContent = "Not saved: " + e.message; save.disabled = false; }
    });
  }

  w.querySelector(".am-close").addEventListener("click", () => w.remove());
  w.querySelector(".am-print").addEventListener("click", async () => {
    if (window.eaNative && window.eaNative.isNative && window.eaNative.savePdf) {
      try { await window.eaNative.savePdf(w.querySelector(".am-page:last-of-type"), "Admit card - " + (a.name || "Student")); return; }
      catch (e) { /* fall back to print */ }
    }
    document.body.classList.add("am-printing");
    const done = () => { document.body.classList.remove("am-printing"); window.removeEventListener("afterprint", done); };
    window.addEventListener("afterprint", done);
    window.print();
    setTimeout(done, 1500);
  });
  return w;
}

// ---------------- student: waiting for Start / check-in ----------------

let studentStops = [];
function stopStudent() { studentStops.forEach(f => { try { f(); } catch (e) { /* ignore */ } }); studentStops = []; }

// Fills `box` with the right message. Calls onGo() when the student may begin.
// Watches the session (Start) and the admit card (check-in) live.
export function studentGate(box, r, session, admit, onGo, onLateCheck) {
  stopStudent();
  let s = session;
  let a = admit || {};
  const draw = () => {
    if (!document.body.contains(box)) { stopStudent(); return; }
    box.innerHTML = "";
    const started = !s.needStart || ms(s.startedAt);
    const inOk = !s.checkIn || a.checkedIn === true;
    const wait = (icon, text, sub) => {
      const d = add(box, "div", null, "padding:12px 14px;border-radius:12px;background:#FFFFFF14;border:1px solid #FFFFFF26");
      d.className = "er-wait";
      add(d, "p", icon + "  " + text, "margin:0;font-size:15px;font-weight:bold;color:#E8C77E");
      if (sub) add(d, "p", sub, "margin:6px 0 0;font-size:12.5px;color:#C8D0E4;line-height:1.5");
    };
    if (!inOk) {
      wait("🪪", "Please check in with the invigilator",
        "Open your admit card and show it with your photo ID. Your candidate number: " + (a.candidateNo || candidateNo(session, r)));
    } else if (!started) {
      wait("⏳", "Waiting for the invigilator to press Start",
        (s.checkIn ? "✓ You are checked in. " : "") + "Keep this page open – the test opens here by itself.");
    } else {
      if (onLateCheck && onLateCheck(s) === false) return;
      stopStudent();
      onGo(s);
      return;
    }
  };
  draw();
  try {
    studentStops.push(onSnapshot(doc(db, "mockSessions", s.id), snap => {
      if (snap && snap.exists && snap.exists()) { s = { ...s, ...snap.data(), id: s.id }; Object.assign(session, snap.data()); draw(); }
    }, () => {}));
    if (s.checkIn) {
      studentStops.push(onSnapshot(doc(db, "mockAdmit", r.sessionId + "_" + r.studentId), snap => {
        if (snap && snap.exists && snap.exists()) { a = snap.data(); draw(); }
      }, () => {}));
    }
  } catch (e) { /* offline: the Refresh button still works */ }
}

// ---------------- exam clock (invigilators + Admin) ----------------
// Only the part that is going on now has a clock: Listening, then Reading,
// then Writing. A student's clock begins when he opens that part (his admit
// card keeps the part and the time), so the invigilator sees the same clock.

const PART_NAMES = { listening: "Listening", reading: "Reading", writing: "Writing" };
const PART_ICONS = { listening: "🎧", reading: "📖", writing: "✍️" };
const RUNNING = { listening: "listening", readingStarted: "reading", writingStarted: "writing" };

function partMinutes(s, part, course) {
  const of = (item, full, parts) => !item || (item.sections || []).length >= parts ? full : Number(item.minutes) || 20;
  // Listening: always the minutes set on the test (same as the student's clock)
  if (part === "listening") return Number(s.listening && s.listening.minutes) || of(s.listening, 40, 4);
  if (part === "reading") return of(course === "general" && s.readingGeneral ? s.readingGeneral : s.readingAcademic || s.readingGeneral, 60, 3);
  return 60;
}
// { part, left } of one student, or null when no part is open
function studentClock(s, p) {
  const part = RUNNING[p.stage];
  const from = ms(p.updatedAt);
  if (!part || !from) return null;
  const total = partMinutes(s, part, p.course) * 60;
  return { part, total, from, end: from + total * 1000, left: Math.max(0, Math.min(total, Math.ceil((from + total * 1000 - Date.now()) / 1000))) };
}
// The part most students are in now, with the longest time left in it
function roomClock(s, people) {
  const by = {};
  people.forEach(p => { const c = studentClock(s, p); if (c) (by[c.part] = by[c.part] || []).push(c); });
  const parts = Object.keys(PART_NAMES).filter(k => by[k]);
  if (!parts.length) return null;
  const longest = k => by[k].reduce((a, b) => (b.end > a.end ? b : a));
  const main = parts.reduce((a, b) => (by[b].length > by[a].length ? b : a));
  return { ...longest(main), count: by[main].length,
    others: parts.filter(k => k !== main).map(k => ({ ...longest(k), count: by[k].length })) };
}
const allDone = people => people.length > 0 && people.every(p => p.stage === "done");
const hms = sec => {
  const h = Math.floor(sec / 3600), m = Math.floor(sec % 3600 / 60), x = sec % 60;
  return (h ? h + ":" + String(m).padStart(2, "0") : m) + ":" + String(x).padStart(2, "0");
};
// Calls fn every second while the element is on the page
function everySecond(el, fn) {
  fn();
  const t = setInterval(() => { if (!document.body.contains(el)) { clearInterval(t); return; } fn(); }, 1000);
}

// ---------------- exam room (invigilators + Admin) ----------------

let roomStops = [];
function stopRoom() { roomStops.forEach(f => { try { f(); } catch (e) { /* ignore */ } }); roomStops = []; }

// Admin: make sure every registration has an admit card in the list
async function syncAdmits(session) {
  const regs = await getDocs(query(collection(db, "mockResults"), where("sessionId", "==", session.id)));
  const have = new Map();
  (await getDocs(query(collection(db, "mockAdmit"), where("sessionId", "==", session.id)))).forEach(d => have.set(d.id, d.data()));
  const rs = [];
  regs.forEach(d => rs.push({ id: d.id, ...d.data() }));
  const batch = writeBatch(db);
  let n = 0;
  for (const r of rs) {
    const id = r.sessionId + "_" + r.studentId;
    const old = have.get(id);
    const ids = session.invigilatorIds || [];
    if (old && JSON.stringify(old.invigilatorIds || []) === JSON.stringify(ids)) continue;
    let p = {};
    if (!old) { try { const u = await getDoc(doc(db, "users", r.studentId)); p = u.exists() ? u.data() : {}; } catch (e) { p = {}; } }
    const data = old ? { invigilatorIds: ids } : { ...admitData(r, session, { ...p, name: p.name || r.studentName, email: p.email || r.studentEmail }), stage: r.stage || "registered" };
    if (!old && p.photo) data.photo = p.photo;
    batch.set(doc(db, "mockAdmit", id), data, { merge: true });
    n++;
  }
  if (n) await batch.commit();
}

export async function openRoom(session, opts = {}) {
  style();
  stopRoom();
  const me = auth.currentUser;
  const isAdmin = !!opts.admin;
  const content = $("pageContent");
  content.innerHTML = "";
  window.scrollTo(0, 0);
  const wrap = add(content, "div", null, "padding:4px 2px 30px");
  wrap.className = "er-page";     // keeps the old-page restyler away

  const back = add(wrap, "button", "← Back", "padding:10px 14px;border-radius:10px;border:0;background:#E8EDFF;color:#344A9A;font-weight:bold");
  back.type = "button";
  back.addEventListener("click", () => { stopRoom(); if (opts.back) opts.back(); });

  let s = { ...session };
  const head = add(wrap, "div", null,
    "margin:12px 0;padding:18px;border-radius:18px;color:#fff;background:linear-gradient(135deg,#0E1630,#2C4378)");
  const control = add(wrap, "div");
  const stats = add(wrap, "div", null, "display:flex;gap:8px;margin:10px 0");
  const search = add(wrap, "input", null, "width:100%;box-sizing:border-box;padding:12px;border-radius:12px;border:1.5px solid #D5DCE8;margin:6px 0");
  search.type = "search";
  search.placeholder = "🔎 Search name or candidate number";
  const list = add(wrap, "div", "Loading students...", "color:#65718A;font-size:13px");
  const settings = add(wrap, "div");

  let people = [];
  let undoTimer = null;

  function drawHead() {
    head.innerHTML = "";
    add(head, "p", "EXAM ROOM", "margin:0;font-size:11px;letter-spacing:2px;color:#C9A45C;font-weight:bold");
    add(head, "h2", s.title || "Mock Test", "margin:6px 0 4px;font-size:21px;color:#fff");
    add(head, "p", "🗓️ " + day(startOf(s)) + " · " + clock(startOf(s)) + "  ·  📍 " + (s.venue || VENUE_DEFAULT),
      "margin:0;font-size:13px;color:#C8D0E4");
    add(head, "p", "🧑‍🏫 " + ((s.invigilatorNames || []).filter(Boolean).join(", ") || "Admin only"),
      "margin:6px 0 0;font-size:12.5px;color:#C8D0E4");
  }

  // Big clock for the person running the room: only the part going on now
  function drawClock() {
    const begun = people.some(p => p.stage && p.stage !== "registered");
    if (!ms(s.startedAt) && !begun) return;
    const box = add(control, "div", null, "margin:0 0 10px;padding:16px;border-radius:16px;background:#111A30;color:#fff;text-align:center");
    box.className = "er-clock";
    const lab = add(box, "div", "", "font-size:17px;font-weight:800;color:#fff");
    const big = add(box, "div", "", "font-size:46px;line-height:1.15;font-weight:800;font-variant-numeric:tabular-nums;margin:2px 0;color:#fff");
    const track = add(box, "div", null, "height:7px;border-radius:4px;background:#FFFFFF22;overflow:hidden;margin:8px 0 10px");
    const fill = add(track, "div", null, "height:7px;border-radius:4px;background:#35B57C;width:0");
    const sub = add(box, "div", "", "font-size:13px;line-height:1.5;color:#C8D0E4;white-space:pre-line");
    const n = (k, t) => k + " student" + (k === 1 ? "" : "s") + t;
    everySecond(box, () => {
      const c = roomClock(s, people);
      const all = allDone(people);
      const next = ["listening", "reading", "writing"].find(k => people.some(p => p.stage === k && k !== "listening")) ||
        ["listening", "reading", "writing"].find(k => !Array.isArray(s.parts) || !s.parts.length || s.parts.includes(k));
      const soon = !!c && c.left <= 300;
      track.style.display = c ? "" : "none";
      lab.textContent = all ? "Test finished" : c ? PART_ICONS[c.part] + " " + PART_NAMES[c.part] : "Next: " + PART_NAMES[next || "writing"];
      big.textContent = all ? "✓" : c ? hms(c.left) : "– –";
      big.style.color = all ? "#7CE0A8" : soon ? "#FF9C9C" : "#fff";
      if (c) fill.style.width = Math.min(100, (1 - c.left / c.total) * 100) + "%";
      fill.style.background = soon ? "#C8102E" : "#35B57C";
      sub.textContent = all ? "All students have finished."
        : !c ? "The clock begins when the students open this part."
        : (c.left ? "Ends " + clock(c.end) : "Time is up") + "  ·  " + n(c.count, " in this part") +
          c.others.map(o => "\n" + PART_NAMES[o.part] + ": " + n(o.count, "") + "  ·  " + hms(o.left) + " left").join("");
    });
  }

  function drawControl() {
    // No automatic logout here from 30 minutes before the test until everyone
    // has finished (at most 4 hours after it began) – see idle-logout.js
    const t0 = ms(s.startedAt) || startOf(s);
    if (!allDone(people) && Date.now() > startOf(s) - EARLY_START_MIN * 60000) wrap.dataset.until = String(t0 + 4 * 3600000);
    else delete wrap.dataset.until;
    control.innerHTML = "";
    if (undoTimer) { clearInterval(undoTimer); undoTimer = null; }
    drawClock();
    const card = add(control, "div", null, "padding:14px;border-radius:16px;background:#fff;border:1.5px solid #DCE3F5");
    if (!s.needStart) {
      add(card, "p", "▶ Students start on their own at " + clock(startOf(s)) + " (no Start button for this mock day).",
        "margin:0;font-size:14px;font-weight:bold;color:#17233B");
      return;
    }
    const startedAt = ms(s.startedAt);
    if (startedAt) {
      card.style.borderColor = "#BFE5D0";
      card.style.background = "#EAF7F0";
      add(card, "p", "🟢 Started at " + clock(startedAt) + " by " + (s.startedByName || "invigilator"),
        "margin:0;font-size:16px;font-weight:800;color:#17603F");
      if (Number(s.lateMinutes) === 0) {
        add(card, "p", "No late entry: students who have not begun within 5 minutes cannot start.", "margin:4px 0 0;font-size:13px;color:#17603F");
      } else {
        const late = Number(s.lateMinutes) || LATE_DEFAULT;
        add(card, "p", "Late entry closes at " + clock(startedAt + late * 60000) + ".", "margin:4px 0 0;font-size:13px;color:#17603F");
      }
      const left = () => Math.ceil((startedAt + UNDO_SECONDS * 1000 - Date.now()) / 1000);
      if (left() > 0) {
        const u = add(card, "button", "↶ Undo (" + left() + "s)", "margin-top:10px;" + "padding:10px 12px;border-radius:10px;border:1px solid #17603F;background:#fff;color:#17603F;font-weight:800");
        u.type = "button";
        undoTimer = setInterval(() => {
          if (!document.body.contains(u) || left() <= 0) { clearInterval(undoTimer); undoTimer = null; u.remove(); return; }
          u.textContent = "↶ Undo (" + left() + "s)";
        }, 1000);
        u.addEventListener("click", async () => {
          u.disabled = true;
          try {
            await updateDoc(doc(db, "mockSessions", s.id), { startedAt: deleteField(), startedBy: deleteField(), startedByName: deleteField() });
            delete s.startedAt; delete s.startedBy; delete s.startedByName;
            drawControl();
          } catch (e) { alert("Could not undo: " + e.message); u.disabled = false; }
        });
      }
      return;
    }
    const start = startOf(s);
    const early = start - EARLY_START_MIN * 60000;
    const now = Date.now();
    const checked = people.filter(p => p.checkedIn).length;
    add(card, "p", s.checkIn
      ? "Check in every student first (" + checked + " of " + people.length + " checked in). Then press Start."
      : "When everyone is ready, press Start. All students begin together.",
      "margin:0 0 10px;font-size:13.5px;color:#17233B;line-height:1.5");
    const go = add(card, "button", "▶ Start for everyone", "");
    go.type = "button";
    go.className = "er-big";
    go.style.cssText += ";background:#C8102E;color:#fff;box-shadow:0 6px 16px rgba(200,16,46,.25)";
    if (now < early) {
      go.disabled = true;
      go.style.opacity = ".55";
      add(card, "p", "The Start button works from " + clock(early) + " (30 minutes before the time).",
        "margin:8px 0 0;font-size:12.5px;color:#65718A");
    }
    go.addEventListener("click", async () => {
      const notIn = s.checkIn ? people.length - checked : 0;
      if (!(await eaConfirm("Start the mock test for everyone now?" + (notIn ? "\n\n" + notIn + " student(s) are not checked in yet. They can begin after you check them in." : "")))) return;
      go.disabled = true;
      go.textContent = "Starting...";
      try {
        const who = (opts.myName || (isAdmin ? "Admin" : "Invigilator"));
        await updateDoc(doc(db, "mockSessions", s.id), { startedAt: serverTimestamp(), startedBy: me.uid, startedByName: who });
        s.startedAt = Date.now(); s.startedBy = me.uid; s.startedByName = who;
        drawControl();
      } catch (e) {
        alert("Could not start: " + e.message);
        go.disabled = false;
        go.textContent = "▶ Start for everyone";
      }
    });
  }

  function stageChip(st) {
    const map = {
      registered: ["Not started", "#EEF1F7", "#45506A"], listening: ["🎧 Listening", "#E8EDFF", "#344A9A"],
      reading: ["📖 Reading", "#E8EDFF", "#344A9A"], readingStarted: ["📖 Reading", "#E8EDFF", "#344A9A"],
      writing: ["✍️ Writing", "#FFF3DC", "#9A6A00"], writingStarted: ["✍️ Writing", "#FFF3DC", "#9A6A00"],
      done: ["✓ Finished", "#EAF7F0", "#17603F"]
    };
    return map[st || "registered"] || map.registered;
  }

  function drawStats() {
    stats.innerHTML = "";
    const cell = (n, t) => { const d = add(stats, "div"); d.className = "er-stat"; add(d, "b", String(n)); add(d, "small", t); };
    cell(people.length, "Registered");
    if (s.checkIn) cell(people.filter(p => p.checkedIn).length, "Checked in");
    cell(people.filter(p => p.stage && p.stage !== "registered" && p.stage !== "done").length, "Writing now");
    cell(people.filter(p => p.stage === "done").length, "Finished");
  }

  function drawList() {
    list.innerHTML = "";
    list.style.cssText = "";
    const q = search.value.trim().toLowerCase();
    const shown = people
      .filter(p => !q || (p.name || "").toLowerCase().includes(q) || (p.candidateNo || "").toLowerCase().includes(q))
      .sort((a, b) => (a.checkedIn === b.checkedIn ? 0 : a.checkedIn ? 1 : -1) || (a.name || "").localeCompare(b.name || ""));
    if (!people.length) {
      add(list, "p", isAdmin
        ? "No students registered yet."
        : "No students in the list yet. Students appear here after they open their admit card (Admin can also open this room once to add everyone).",
        "margin:10px 0;color:#65718A;font-size:13px;line-height:1.5");
      return;
    }
    if (!shown.length) { add(list, "p", "No match.", "color:#65718A;font-size:13px"); return; }
    shown.forEach(p => {
      const row = add(list, "div");
      row.className = "er-row";
      const ph = add(row, "div", p.photo ? "" : (p.name || "?").charAt(0).toUpperCase());
      ph.className = "er-ph";
      if (p.photo) ph.style.backgroundImage = 'url("' + p.photo + '")';
      ph.style.cursor = p.photo ? "zoom-in" : "default";
      ph.addEventListener("click", () => {
        if (!p.photo) return;
        const big = add(document.body, "div", null, "position:fixed;inset:0;z-index:9600;background:#000C;display:grid;place-items:center");
        const img = add(big, "img", null, "max-width:86vw;max-height:70vh;border-radius:14px;border:4px solid #fff");
        img.src = p.photo;
        add(big, "p", (p.name || "") + " · " + (p.candidateNo || ""), "position:absolute;bottom:12%;left:0;right:0;text-align:center;color:#fff;font-weight:800");
        big.addEventListener("click", () => big.remove());
      });
      const mid = add(row, "div", null, "flex:1;min-width:0");
      add(mid, "div", p.name || "Student", "font-weight:800;font-size:14.5px;color:#10173A;overflow:hidden;text-overflow:ellipsis;white-space:nowrap");
      add(mid, "div", "No. " + (p.candidateNo || "–") + (p.batchName ? " · " + p.batchName : "") + (p.course === "general" ? " · GT" : ""),
        "font-size:12px;color:#5A6482;margin:2px 0 0");
      add(mid, "div", "🪪 " + (p.idType || "ID") + ": " + (p.idNumber || "not given"),
        "font-size:12px;color:" + (p.idNumber ? "#17233B" : "#A30D25") + ";margin:2px 0 4px;font-weight:600");
      const [t, bg, fg] = stageChip(p.stage);
      const chip = add(mid, "span", t);
      if (studentClock(s, p)) everySecond(chip, () => { chip.textContent = t + " · " + hms(studentClock(s, p).left); });
      chip.className = "er-chip";
      chip.style.background = bg; chip.style.color = fg;
      if (!p.photo) {
        const c2 = add(mid, "span", "No photo");
        c2.className = "er-chip"; c2.style.background = "#FDE8EB"; c2.style.color = "#A30D25";
      } else if (isAdmin && !p.checkedIn) {
        // Admin: wrong photo → the student can upload a new one
        const rs = add(mid, "button", "Reset photo", "border:0;background:none;color:#A30D25;font-size:12.5px;font-weight:800;padding:2px 0;cursor:pointer");
        rs.type = "button";
        rs.addEventListener("click", async () => {
          if (!(await eaConfirm("Remove " + (p.name || "this student") + "'s photo? They will upload a new one."))) return;
          try { await updateDoc(doc(db, "mockAdmit", p.id), { photo: null }); p.photo = null; drawList(); }
          catch (e) { alert("Not saved: " + e.message); }
        });
      }
      if (s.checkIn) {
        const b = add(row, "button", p.checkedIn ? "✓ In" : "Check in");
        b.type = "button";
        b.className = "er-btn";
        b.style.cssText += p.checkedIn ? ";background:#EAF7F0;color:#17603F" : ";background:#1746A2;color:#fff";
        b.addEventListener("click", async () => {
          if (p.checkedIn && !(await eaConfirm("Undo check-in for " + (p.name || "this student") + "?"))) return;
          if (!p.checkedIn && !(await eaConfirm("Check in " + (p.name || "this student") + "?\n\nCandidate: " + (p.candidateNo || "") +
            "\nMatch the face with the photo, and check the ID document: " + (p.idType || "ID") + " " + (p.idNumber || "(none)")))) return;
          b.disabled = true;
          const on = !p.checkedIn;
          try {
            await updateDoc(doc(db, "mockAdmit", p.id), on
              ? { checkedIn: true, checkedInAt: serverTimestamp(), checkedInBy: me.uid, checkedInByName: opts.myName || "" }
              : { checkedIn: false, checkedInAt: deleteField(), checkedInBy: deleteField(), checkedInByName: deleteField() });
            p.checkedIn = on;
            drawStats(); drawList(); drawControl();
          } catch (e) { alert("Not saved: " + e.message); b.disabled = false; }
        });
      }
    });
  }

  search.addEventListener("input", drawList);
  drawHead();
  drawControl();

  // Admin: settings for this mock day
  if (isAdmin && opts.teachers) {
    const card = add(settings, "div", null, "margin-top:16px");
    card.className = "er-card";
    const det = add(card, "details");
    add(det, "summary", "⚙️ Room settings: invigilators, venue, Start button, check-in", "cursor:pointer;font-weight:800;color:#1746A2");
    const inner = add(det, "div", null, "margin-top:8px");
    const get = roomFields(inner, opts.teachers, s);
    const save = add(inner, "button", "✓ Save room settings", "width:100%;padding:12px;border:0;border-radius:10px;background:#1746A2;color:#fff;font-weight:800");
    save.type = "button";
    const msg = add(inner, "p", "", "font-size:13px;margin:8px 0 0");
    save.addEventListener("click", async () => {
      save.disabled = true;
      try {
        const v = get();
        await updateDoc(doc(db, "mockSessions", s.id), v);
        Object.assign(s, v);
        Object.assign(session, v);
        await syncAdmits(s);
        msg.style.color = "#17603F";
        msg.textContent = "Saved ✓";
        drawHead(); drawControl(); drawStats(); drawList();
      } catch (e) { msg.style.color = "#A30D25"; msg.textContent = "Not saved: " + e.message; }
      save.disabled = false;
    });
  }

  if (isAdmin) { try { await syncAdmits(s); } catch (e) { console.warn("Admit sync:", e.message); } }

  // live: the mock day (Start) and the student list
  try {
    roomStops.push(onSnapshot(doc(db, "mockSessions", s.id), snap => {
      if (!snap || !snap.exists || !snap.exists()) return;
      const d = snap.data({ serverTimestamps: "estimate" });   // "Started" shows at once
      const changed = ms(d.startedAt) !== ms(s.startedAt);
      s = { ...s, ...d, id: s.id };
      if (!d.startedAt) { delete s.startedAt; }
      if (changed) drawControl();
    }, () => {}));
    const q = isAdmin
      ? query(collection(db, "mockAdmit"), where("sessionId", "==", s.id))
      : query(collection(db, "mockAdmit"), where("invigilatorIds", "array-contains", me.uid));
    roomStops.push(onSnapshot(q, snap => {
      if (!document.body.contains(list)) { stopRoom(); return; }
      const out = [];
      snap.forEach(d => { const x = { id: d.id, ...d.data() }; if (x.sessionId === s.id) out.push(x); });
      people = out;
      drawStats(); drawList(); drawControl();
    }, e => { list.textContent = "Could not load students: " + e.message; }));
  } catch (e) {
    list.textContent = "Could not load: " + e.message;
  }
}

// Teacher's mock page: the mock days they invigilate
export function invigilatorSection(box, sessions, profile, back) {
  style();
  const mine = (sessions || []).filter(s => (s.invigilatorIds || []).includes(profile.uid) &&
    startOf(s) > Date.now() - 2 * 86400000)
    .sort((a, b) => startOf(a) - startOf(b));
  if (!mine.length) return;
  add(box, "h3", "🧑‍🏫 Exam rooms I run (" + mine.length + ")", "margin:14px 0 6px");
  mine.forEach(s => {
    const card = add(box, "div");
    card.className = "er-card";
    card.style.borderLeft = "5px solid #C9A45C";
    add(card, "h3", s.title || "Mock Test", "margin:0 0 4px;font-size:16px");
    add(card, "p", "🗓️ " + day(startOf(s)) + " · " + clock(startOf(s)) + " · 📍 " + (s.venue || VENUE_DEFAULT),
      "margin:0 0 8px;font-size:13px;color:#5A6482");
    const st = ms(s.startedAt);
    const live = st ? add(card, "p", "🟢 Started at " + clock(st),
      "margin:0 0 8px;font-size:14px;font-weight:bold;font-variant-numeric:tabular-nums;color:#17603F") : null;
    const b = add(card, "button", st ? "See the running test →" : "Open exam room →", "width:100%;padding:12px;border:0;border-radius:10px;background:#1746A2;color:#fff;font-weight:800");
    b.type = "button";
    b.addEventListener("click", () => openRoom(s, { back, myName: profile.name || "Invigilator" }));
    if (live) {
      // the part going on now, with its clock
      let people = [];
      const show = () => {
        const c = roomClock(s, people);
        const over = allDone(people);
        live.textContent = over ? "✓ All students have finished"
          : c ? PART_ICONS[c.part] + " " + PART_NAMES[c.part] + " · " + hms(c.left) + " left" : "🟢 Started at " + clock(st);
        if (over) b.textContent = "Open exam room →";
      };
      const stop = onSnapshot(query(collection(db, "mockAdmit"), where("invigilatorIds", "array-contains", profile.uid)), snap => {
        if (!document.body.contains(live)) { stop(); return; }
        people = [];
        snap.forEach(d => { const x = d.data(); if (x.sessionId === s.id) people.push(x); });
        show();
      }, () => {});
      everySecond(live, show);
    }
  });
}
