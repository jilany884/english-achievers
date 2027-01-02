// =====================================================
// ENGLISH ACHIEVERS
// NOTICE BOARD (Announcements)
// - A scrolling notice line at the top of every dashboard
// - Tap a notice to open it: text, plus a picture (JPEG/PNG) or PDF
// - Optional pop-up the first time a student or teacher opens the app
// Admin: notices for everyone / students / teachers / batches / courses
// Teacher: notices for students of their own batches
// Files are kept in Firestore ("noticeFiles" collection)
// =====================================================

import {
  auth, db, doc, getDoc, getDocs, setDoc, updateDoc, deleteDoc,
  collection, query, where, serverTimestamp, onAuthStateChanged
} from "./firebase.js";

const $ = id => document.getElementById(id);

const INPUT = "width:100%;box-sizing:border-box;padding:12px;margin:7px 0 12px";
const BTN =
  "padding:12px 14px;background:#1746a2;color:white;border:0;border-radius:8px;font-weight:bold";
const GREY_BTN =
  "padding:11px 14px;background:#E8EDFF;color:#344A9A;border:0;border-radius:8px;font-weight:bold";
const DANGER_BTN =
  "padding:11px 14px;background:#FDECEC;color:#C0392B;border:0;border-radius:8px;font-weight:bold";
const MUTED = "color:#65718A;font-size:13px";

const CHUNK = 800000;                    // characters per file piece
const MAX_PDF = 4 * 1024 * 1024;         // 4 MB
const MAX_IMAGE_SIDE = 1600;             // pictures are resized to this

const PRIORITY = {
  info: { label: "Notice", icon: "📢", bg: "#E6EEFF", fg: "#1746A2" },
  urgent: { label: "Important", icon: "⚠️", bg: "#FDE8E8", fg: "#B42318" },
  good: { label: "Good news", icon: "🎉", bg: "#E3F7EC", fg: "#13794F" }
};

const COURSE_NAMES = {
  academic: "IELTS Academic", general: "IELTS General Training", spoken: "Spoken English"
};

let profile = null;
let myCourse = "";
let notices = [];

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

function toMillis(value) {
  if (!value) return 0;
  if (value.toMillis) return value.toMillis();
  const t = new Date(value).getTime();
  return Number.isNaN(t) ? 0 : t;
}

function fmtDate(value) {
  const ms = toMillis(value);
  return ms ? new Date(ms).toLocaleDateString(undefined, { day: "numeric", month: "short", year: "numeric" }) : "Today";
}

function today() {
  const d = new Date();
  return d.getFullYear() + "-" + String(d.getMonth() + 1).padStart(2, "0") + "-" +
    String(d.getDate()).padStart(2, "0");
}

function withTimeout(promise, ms = 30000) {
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
  try { localStorage.setItem(key, value); } catch (e) { /* convenience only */ }
}

function teacherBatchIds(p) {
  return (Array.isArray(p.assignedBatches) ? p.assignedBatches : [])
    .map(item => typeof item === "string" ? item : item?.id)
    .filter(Boolean);
}

async function activeBatches() {
  const items = await fetchList(query(collection(db, "batches"), where("status", "==", "active")));
  return items.map(b => ({ id: b.id, name: b.name || b.id }))
    .sort((a, b) => a.name.localeCompare(b.name));
}

// =====================================
// WHO SEES WHICH NOTICE
// =====================================

function isLive(n) {
  return n.active !== false && (!n.expiresOn || n.expiresOn >= today());
}

function isForMe(n) {
  if (!profile) return false;
  if (profile.role === "admin") return true;

  const roles = Array.isArray(n.roles) ? n.roles : [];
  if (!roles.includes(profile.role)) return false;

  const ids = Array.isArray(n.batchIds) ? n.batchIds : [];
  if (!ids.includes("ALL")) {
    if (profile.role === "student" && !ids.includes(profile.batchId)) return false;
    if (profile.role === "teacher" && !teacherBatchIds(profile).some(id => ids.includes(id))) return false;
  }

  const courses = Array.isArray(n.courses) ? n.courses : [];
  if (profile.role === "student" && courses.length && myCourse && !courses.includes(myCourse)) return false;

  return true;
}

async function findCourse(p) {
  let c = p.ieltsModule || "";
  if (!c && p.batchId) {
    try {
      const snap = await getDoc(doc(db, "batches", p.batchId));
      c = snap.exists() ? snap.data().ieltsModule || "" : "";
    } catch (error) { /* not important */ }
  }
  return c;
}

// =====================================
// FILES (picture or PDF kept in pieces)
// =====================================

let rawFirestore = null;
async function writeRaw(ref, data) {
  try {
    if (!rawFirestore) {
      rawFirestore = await import("https://www.gstatic.com/firebasejs/13.5.1/firebase-firestore.js");
    }
    await rawFirestore.setDoc(ref, data);
  } catch (error) {
    if (error && error.code === "permission-denied") throw error;
    await setDoc(ref, data);
  }
}

function readFile(file) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.onerror = () => reject(new Error("Could not read the file."));
    reader.readAsDataURL(file);
  });
}

// Big photos are made smaller so they load quickly on phones
async function shrinkImage(file) {
  const url = await readFile(file);
  const img = await new Promise((resolve, reject) => {
    const i = new Image();
    i.onload = () => resolve(i);
    i.onerror = () => reject(new Error("This picture could not be opened."));
    i.src = url;
  });
  const scale = Math.min(1, MAX_IMAGE_SIDE / Math.max(img.width, img.height));
  const canvas = document.createElement("canvas");
  canvas.width = Math.round(img.width * scale);
  canvas.height = Math.round(img.height * scale);
  const ctx = canvas.getContext("2d");
  ctx.fillStyle = "#fff";
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
  return canvas.toDataURL("image/jpeg", 0.82);
}

async function prepareFile(file) {
  if (!file) return null;
  const isPdf = file.type === "application/pdf" || /\.pdf$/i.test(file.name);
  const isImage = /^image\//.test(file.type);
  if (!isPdf && !isImage) throw new Error("Please choose a PDF or a picture (JPEG/PNG).");
  if (isPdf && file.size > MAX_PDF) throw new Error("The PDF is larger than 4 MB. Please use a smaller file.");

  const dataUrl = isPdf ? await readFile(file) : await shrinkImage(file);
  const base64 = dataUrl.split(",")[1] || "";
  return {
    kind: isPdf ? "pdf" : "image",
    mime: isPdf ? "application/pdf" : "image/jpeg",
    name: file.name || (isPdf ? "notice.pdf" : "notice.jpg"),
    base64
  };
}

async function saveFile(noticeId, prepared) {
  const chunks = Math.max(1, Math.ceil(prepared.base64.length / CHUNK));
  for (let k = 0; k < chunks; k++) {
    await withTimeout(writeRaw(doc(db, "noticeFiles", noticeId + "_" + k), {
      noticeId,
      chunk: k,
      chunks,
      createdBy: profile.uid,
      data: prepared.base64.slice(k * CHUNK, (k + 1) * CHUNK),
      createdAt: serverTimestamp()
    }), 60000);
  }
  return chunks;
}

const fileCache = new Map();
async function loadFile(notice) {
  if (fileCache.has(notice.id)) return fileCache.get(notice.id);
  const a = notice.attachment;
  let data = "";
  for (let k = 0; k < (a.chunks || 1); k++) {
    const snap = await getDoc(doc(db, "noticeFiles", notice.id + "_" + k));
    if (!snap.exists()) throw new Error("The file was not found.");
    data += snap.data().data || "";
  }
  fileCache.set(notice.id, data);
  return data;
}

// PDF pages are drawn with PDF.js, so they work on every phone
let pdfLib = null;
function loadPdfJs() {
  if (pdfLib) return Promise.resolve(pdfLib);
  return new Promise((resolve, reject) => {
    const s = document.createElement("script");
    s.src = "https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.min.js";
    s.onload = () => {
      pdfLib = window.pdfjsLib;
      if (!pdfLib) { reject(new Error("PDF viewer did not load.")); return; }
      pdfLib.GlobalWorkerOptions.workerSrc =
        "https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.worker.min.js";
      resolve(pdfLib);
    };
    s.onerror = () => reject(new Error("PDF viewer could not load. Check your internet."));
    document.head.appendChild(s);
  });
}

function base64ToBytes(base64) {
  const bin = atob(base64);
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
  return bytes;
}

async function showPdf(box, base64) {
  const lib = await loadPdfJs();
  // isEvalSupported false stops a bad PDF from running code
  const pdf = await lib.getDocument({ data: base64ToBytes(base64), isEvalSupported: false }).promise;
  box.innerHTML = "";
  add(box, "p", "📄 " + pdf.numPages + " page(s) – pinch to zoom", MUTED + ";margin:0 0 6px");
  const width = Math.min(900, box.clientWidth || 340);
  for (let n = 1; n <= Math.min(pdf.numPages, 20); n++) {
    const page = await pdf.getPage(n);
    const base = page.getViewport({ scale: 1 });
    const scale = (width / base.width) * (window.devicePixelRatio || 1);
    const viewport = page.getViewport({ scale });
    const canvas = document.createElement("canvas");
    canvas.width = viewport.width;
    canvas.height = viewport.height;
    canvas.style.cssText = "width:100%;margin:0 0 8px;border:1px solid #E1E6EF;border-radius:6px;background:#fff";
    box.appendChild(canvas);
    await page.render({ canvasContext: canvas.getContext("2d"), viewport }).promise;
  }
}

// =====================================
// POP-UP WINDOW
// =====================================

// For the new homes (ea-shell.js): the notices this person can see
window.eaMyNotices = () => notices.filter(n => isLive(n) && isForMe(n))
  .sort((a, b) => (b.priority === "urgent") - (a.priority === "urgent") || toMillis(b.createdAt) - toMillis(a.createdAt));
window.eaOpenNotice = n => openNotice(n);

function openNotice(n) {
  const old = $("eaNoticeModal");
  if (old) old.remove();

  const look = PRIORITY[n.priority] || PRIORITY.info;
  storageSet("ea-notice-seen-" + n.id, "1");

  const overlay = document.createElement("div");
  overlay.id = "eaNoticeModal";
  overlay.style.cssText =
    "position:fixed;inset:0;z-index:10000;background:rgba(10,15,30,.6);display:flex;" +
    "align-items:flex-end;justify-content:center;padding:0";
  document.body.appendChild(overlay);

  const sheet = add(overlay, "div", "",
    "width:100%;max-width:640px;max-height:92vh;display:flex;flex-direction:column;background:#fff;" +
    "border-radius:22px 22px 0 0;box-shadow:0 -10px 40px rgba(0,0,0,.3);overflow:hidden;" +
    "animation:eaUp .25s ease-out");

  const head = add(sheet, "div", "",
    "padding:18px 18px 14px;color:white;background:linear-gradient(135deg,#0E1630,#1B2B52 60%,#2C4378)");
  const topRow = add(head, "div", "", "display:flex;justify-content:space-between;align-items:flex-start;gap:10px");
  const pill = add(topRow, "span", look.icon + " " + look.label,
    "padding:5px 11px;border-radius:20px;font-size:12px;font-weight:bold;background:" + look.bg + ";color:" + look.fg);
  pill.style.flex = "none";
  const close = add(topRow, "button", "✕",
    "flex:none;width:36px;height:36px;border-radius:50%;border:1px solid #FFFFFF33;background:#FFFFFF14;" +
    "color:white;font-size:16px");
  close.type = "button";
  add(head, "h2", n.title || "Notice", "margin:12px 0 4px;font-size:21px;line-height:1.3;color:white");
  add(head, "p", fmtDate(n.createdAt) + "  ·  " + (n.createdByName || "English Achievers"),
    "margin:0;font-size:12px;color:#C8D0E4");

  const body = add(sheet, "div", "", "padding:16px 18px;overflow-y:auto;flex:1");
  if (n.message) {
    add(body, "p", n.message, "margin:0 0 14px;font-size:15px;line-height:1.7;white-space:pre-wrap;color:#17233B");
  }

  if (n.attachment) {
    const fileBox = add(body, "div", "", "margin-top:4px");
    add(fileBox, "p", "Loading " + (n.attachment.kind === "pdf" ? "PDF" : "picture") + "...", MUTED);
    loadFile(n).then(async data => {
      if (n.attachment.kind === "pdf") {
        await showPdf(fileBox, data);
      } else {
        fileBox.innerHTML = "";
        const img = document.createElement("img");
        img.src = "data:" + (n.attachment.mime || "image/jpeg") + ";base64," + data;
        img.alt = n.title || "Notice";
        img.style.cssText = "width:100%;border-radius:10px;border:1px solid #E1E6EF";
        fileBox.appendChild(img);
      }
    }).catch(error => {
      fileBox.innerHTML = "";
      add(fileBox, "p", "⚠ " + error.message, "color:#C0392B;font-size:13px");
    });
  }

  const foot = add(sheet, "div", "", "padding:12px 18px 18px;border-top:1px solid #EEF1F7");
  const ok = add(foot, "button", "✓ Got it",
    "width:100%;padding:13px;border:0;border-radius:12px;font-size:15px;font-weight:bold;" +
    "color:#111A30;background:linear-gradient(90deg,#E8C77E,#C9A45C)");
  ok.type = "button";

  const shut = () => overlay.remove();
  close.addEventListener("click", shut);
  ok.addEventListener("click", shut);
  overlay.addEventListener("click", e => { if (e.target === overlay) shut(); });
}

function openList(list) {
  if (list.length === 1) { openNotice(list[0]); return; }
  const old = $("eaNoticeModal");
  if (old) old.remove();
  const overlay = document.createElement("div");
  overlay.id = "eaNoticeModal";
  overlay.style.cssText =
    "position:fixed;inset:0;z-index:10000;background:rgba(10,15,30,.6);display:flex;align-items:flex-end;justify-content:center";
  document.body.appendChild(overlay);
  const sheet = add(overlay, "div", "",
    "width:100%;max-width:640px;max-height:85vh;overflow-y:auto;background:#fff;border-radius:22px 22px 0 0;" +
    "padding:18px;animation:eaUp .25s ease-out");
  add(sheet, "h3", "📢 All notices (" + list.length + ")", "margin:0 0 10px");
  list.forEach(n => {
    const look = PRIORITY[n.priority] || PRIORITY.info;
    const row = add(sheet, "button", "",
      "display:block;width:100%;text-align:left;padding:12px;margin:0 0 8px;border-radius:12px;" +
      "background:#F5F7FB;border:1px solid #E6EAF2;border-left:4px solid " + look.fg);
    row.type = "button";
    add(row, "strong", look.icon + " " + (n.title || "Notice"), "display:block;font-size:14px;color:#111A30");
    add(row, "span", fmtDate(n.createdAt) + (n.attachment ? "  ·  " + (n.attachment.kind === "pdf" ? "📄 PDF" : "🖼️ Picture") : ""),
      "font-size:12px;color:#65718A");
    row.addEventListener("click", () => openNotice(n));
  });
  const close = add(sheet, "button", "Close", GREY_BTN + ";width:100%;margin-top:6px");
  close.type = "button";
  close.addEventListener("click", () => overlay.remove());
  overlay.addEventListener("click", e => { if (e.target === overlay) overlay.remove(); });
}

// =====================================
// THE SCROLLING NOTICE LINE
// =====================================

function addStyles() {
  if ($("eaNoticeStyles")) return;
  const style = document.createElement("style");
  style.id = "eaNoticeStyles";
  style.textContent = `
    @keyframes eaTicker { from { transform: translateX(0); } to { transform: translateX(-50%); } }
    @keyframes eaUp { from { transform: translateY(40px); opacity: 0; } to { transform: none; opacity: 1; } }
    @keyframes eaPulse { 0%,100% { opacity: 1; } 50% { opacity: .55; } }
    #eaTicker { display:flex; align-items:stretch; margin:0 0 16px; border-radius:14px; overflow:hidden;
      background:#111A30; box-shadow:0 6px 18px rgba(17,26,48,.18); min-height:44px; }
    #eaTicker .ea-t-label { flex:none; display:flex; align-items:center; gap:6px; padding:0 12px;
      font-size:12px; font-weight:800; letter-spacing:1px; color:#111A30;
      background:linear-gradient(90deg,#E8C77E,#C9A45C); }
    #eaTicker .ea-t-label b, #eaTicker .ea-t-label .eaicn { color:#fff!important; }
    #eaTicker .ea-t-label span { animation:eaPulse 1.6s infinite; }
    #eaTicker .ea-t-track { flex:1; overflow:hidden; position:relative; display:flex; align-items:center;
      -webkit-mask-image:linear-gradient(90deg,transparent,#000 14px,#000 calc(100% - 14px),transparent); }
    #eaTicker .ea-t-move { display:flex; white-space:nowrap; will-change:transform;
      animation:eaTicker var(--ea-speed,30s) linear infinite; }
    #eaTicker:active .ea-t-move, #eaTicker .ea-t-move:hover { animation-play-state:paused; }
    #eaTicker .ea-t-item { display:inline-flex; align-items:center; gap:6px; padding:0 22px 0 0;
      color:#F3F5FA; font-size:14px; font-weight:600; background:none; border:0; cursor:pointer;
      line-height:44px; font-family:inherit; }
    #eaTicker .ea-t-item b { color:#E8C77E; }
    #eaTicker .ea-t-all { flex:none; padding:0 12px; border:0; background:#FFFFFF12; color:#E8C77E;
      font-weight:800; font-size:12px; }
  `;
  document.head.appendChild(style);
}

function renderTicker() {
  const section = $("dashboardSection");
  if (!section) return;
  addStyles();

  let ticker = $("eaTicker");
  const mine = notices.filter(n => isLive(n) && isForMe(n) && n.ticker !== false)
    .sort((a, b) => (b.priority === "urgent") - (a.priority === "urgent") || toMillis(b.createdAt) - toMillis(a.createdAt));

  if (!mine.length) {
    if (ticker) ticker.remove();
    return;
  }

  if (!ticker) {
    ticker = document.createElement("div");
    ticker.id = "eaTicker";
    const heading = section.querySelector(".dashboard-heading");
    if (heading) heading.after(ticker);
    else section.prepend(ticker);
  }
  ticker.innerHTML = "";

  const labelBox = add(ticker, "div", "");
  labelBox.className = "ea-t-label";
  add(labelBox, "span", "📢");
  add(labelBox, "b", "NOTICE");

  const track = add(ticker, "div", "");
  track.className = "ea-t-track";
  const move = add(track, "div", "");
  move.className = "ea-t-move";

  // The list is written twice so it scrolls without a gap
  let length = 0;
  for (let copy = 0; copy < 2; copy++) {
    mine.forEach(n => {
      const look = PRIORITY[n.priority] || PRIORITY.info;
      const item = add(move, "button", "");
      item.type = "button";
      item.className = "ea-t-item";
      add(item, "b", look.icon);
      add(item, "span", (n.title || "Notice") + (n.attachment ? (n.attachment.kind === "pdf" ? "  📄" : "  🖼️") : ""));
      add(item, "span", "✦", "color:#C9A45C;margin-left:14px");
      item.addEventListener("click", () => openNotice(n));
      if (copy === 0) length += (n.title || "").length + 8;
    });
  }
  move.style.setProperty("--ea-speed", Math.max(14, Math.round(length * 0.32)) + "s");

  if (mine.length > 1) {
    const all = add(ticker, "button", "ALL " + mine.length);
    all.type = "button";
    all.className = "ea-t-all";
    all.addEventListener("click", () => openList(mine));
  }

  // Pop-up once for new notices marked "show as pop-up"
  if (profile && profile.role !== "admin") {
    const fresh = mine.find(n => n.popup && !storageGet("ea-notice-seen-" + n.id));
    if (fresh && !$("eaNoticeModal")) setTimeout(() => openNotice(fresh), 600);
  }
}

async function loadNotices() {
  try {
    notices = await fetchList(query(collection(db, "announcements"), where("active", "==", true)));
  } catch (error) {
    console.error("Notices load error:", error);
    notices = [];
  }
  renderTicker();
}

// =====================================
// ADMIN / TEACHER: NOTICE BOARD PAGE
// =====================================

function showContent() {
  ["authSection", "pendingSection", "restrictedSection", "dashboardSection"].forEach(id => {
    const el = $(id);
    if (el) el.classList.add("hidden");
  });
  const content = $("contentSection");
  if (content) content.classList.remove("hidden");
  window.scrollTo(0, 0);
}

function checkGroup(parent, options, checked) {
  const box = add(parent, "div", "", "display:flex;flex-wrap:wrap;gap:8px;margin:6px 0 12px");
  const checks = options.map(([value, text]) => {
    const row = add(box, "label", "",
      "display:flex;align-items:center;gap:8px;padding:8px 12px;border-radius:20px;background:#F5F7FB;" +
      "border:1px solid #E1E6EF;font-size:13px;font-weight:600");
    const c = document.createElement("input");
    c.type = "checkbox";
    c.value = value;
    c.checked = checked.includes(value);
    c.style.cssText = "width:auto;margin:0";
    row.prepend(c);
    add(row, "span", text);
    return c;
  });
  return () => checks.filter(c => c.checked).map(c => c.value);
}

async function renderNoticePage() {
  const content = $("pageContent");
  if (!content) return;
  content.innerHTML = "";

  const isAdmin = profile.role === "admin";
  const wrap = add(content, "div", "", "padding:5px");
  add(wrap, "h2", "📢 Notice Board");
  add(wrap, "p", isAdmin
    ? "Write a notice. It scrolls at the top of the dashboard; tapping it opens the full notice with a picture or PDF."
    : "Write a notice for the students of your batches.", MUTED + ";line-height:1.6");

  const form = add(wrap, "div", "",
    "padding:16px;border:1px solid #E1E6EF;border-radius:14px;margin:12px 0;background:#fff");
  add(form, "h3", "New notice", "margin:0 0 8px");

  label(form, "Title (this scrolls in the notice line)");
  const title = document.createElement("input");
  title.type = "text";
  title.maxLength = 120;
  title.placeholder = "Example: Mock Test on Friday at 10 am";
  title.style.cssText = INPUT;
  form.appendChild(title);

  label(form, "Message (optional)");
  const message = document.createElement("textarea");
  message.rows = 4;
  message.maxLength = 3000;
  message.placeholder = "Details of the notice...";
  message.style.cssText = INPUT;
  form.appendChild(message);

  label(form, "Picture or PDF (optional)");
  const file = document.createElement("input");
  file.type = "file";
  file.accept = "image/*,application/pdf";
  file.style.cssText = INPUT + ";background:#F5F7FB;border-radius:10px";
  form.appendChild(file);
  add(form, "p", "Pictures are made smaller automatically. PDF: up to 4 MB.", MUTED + ";margin:-6px 0 12px;font-size:12px");

  label(form, "Type");
  const priority = document.createElement("select");
  priority.style.cssText = INPUT;
  Object.entries(PRIORITY).forEach(([v, p]) => {
    const o = document.createElement("option");
    o.value = v;
    o.textContent = p.icon + " " + p.label;
    priority.appendChild(o);
  });
  form.appendChild(priority);

  let getRoles = () => ["student"];
  let getCourses = () => [];
  if (isAdmin) {
    label(form, "Who should see it?");
    getRoles = checkGroup(form, [["student", "👨‍🎓 Students"], ["teacher", "👨‍🏫 Teachers"]], ["student", "teacher"]);
    label(form, "Only these courses (leave empty = all students)");
    getCourses = checkGroup(form, Object.entries(COURSE_NAMES), []);
  }

  const batches = await activeBatches();
  const allowed = isAdmin ? batches : batches.filter(b => teacherBatchIds(profile).includes(b.id));

  label(form, "Batches");
  const batchMode = document.createElement("select");
  batchMode.style.cssText = INPUT;
  (isAdmin ? [["ALL", "All batches"], ["SOME", "Selected batches"]] : [["SOME", "Selected batches"]])
    .forEach(([v, t]) => {
      const o = document.createElement("option");
      o.value = v;
      o.textContent = t;
      batchMode.appendChild(o);
    });
  form.appendChild(batchMode);
  const batchBox = add(form, "div");
  const getBatches = checkGroup(batchBox, allowed.map(b => [b.id, b.name]), isAdmin ? [] : allowed.map(b => b.id));
  const syncBatch = () => { batchBox.style.display = batchMode.value === "SOME" ? "block" : "none"; };
  batchMode.addEventListener("change", syncBatch);
  syncBatch();

  label(form, "Show until (optional – the notice disappears after this date)");
  const until = document.createElement("input");
  until.type = "date";
  until.min = today();
  until.style.cssText = INPUT;
  form.appendChild(until);

  const opts = add(form, "div", "", "display:flex;flex-direction:column;gap:8px;margin:0 0 12px");
  const tick = (text, on) => {
    const row = add(opts, "label", "",
      "display:flex;gap:10px;align-items:center;padding:10px 12px;border-radius:10px;background:#F5F7FB;font-size:14px");
    const c = document.createElement("input");
    c.type = "checkbox";
    c.checked = on;
    c.style.cssText = "width:20px;height:20px;margin:0;flex:none";
    row.appendChild(c);
    add(row, "span", text);
    return c;
  };
  const ticker = tick("📜 Show in the scrolling notice line", true);
  const popup = tick("🪟 Open as a pop-up the first time they open the app", false);

  const preview = add(form, "button", "👁 Preview", GREY_BTN + ";width:100%;margin-bottom:8px");
  preview.type = "button";
  const publish = add(form, "button", "📢 Publish notice", BTN + ";width:100%;padding:14px");
  publish.type = "button";
  const note = add(form, "p", "", "margin-top:10px;font-size:13px;white-space:pre-wrap");

  preview.addEventListener("click", async () => {
    note.textContent = "";
    let prepared = null;
    try { prepared = await prepareFile(file.files[0]); } catch (error) { note.style.color = "#C0392B"; note.textContent = error.message; return; }
    const fake = {
      id: "preview", title: title.value || "Notice title", message: message.value,
      priority: priority.value, createdAt: Date.now(), createdByName: profile.name,
      attachment: prepared ? { kind: prepared.kind, mime: prepared.mime, chunks: 1 } : null
    };
    if (prepared) fileCache.set("preview", prepared.base64);
    openNotice(fake);
  });

  publish.addEventListener("click", async () => {
    note.style.color = "#C0392B";
    if (!title.value.trim()) { note.textContent = "Write a title."; return; }
    const roles = getRoles();
    if (!roles.length) { note.textContent = "Choose who should see it."; return; }
    const batchIds = batchMode.value === "ALL" ? ["ALL"] : getBatches();
    if (!batchIds.length) { note.textContent = "Choose at least one batch."; return; }

    publish.disabled = true;
    publish.textContent = "Publishing...";
    try {
      const prepared = await prepareFile(file.files[0]);
      const ref = doc(collection(db, "announcements"));
      let attachment = null;
      if (prepared) {
        note.style.color = "#65718A";
        note.textContent = "Uploading " + prepared.kind + "...";
        const chunks = await saveFile(ref.id, prepared);
        attachment = { kind: prepared.kind, mime: prepared.mime, name: prepared.name, chunks };
      }
      await withTimeout(setDoc(ref, {
        title: title.value.trim(),
        message: message.value.trim(),
        priority: priority.value,
        roles,
        batchIds,
        courses: getCourses(),
        expiresOn: until.value || "",
        ticker: ticker.checked,
        popup: popup.checked,
        attachment,
        active: true,
        createdBy: profile.uid,
        createdByName: profile.name || (isAdmin ? "Admin" : "Teacher"),
        createdByRole: profile.role,
        createdAt: serverTimestamp()
      }));
      await loadNotices();
      await renderNoticePage();
      const done = $("eaNoticeDone");
      if (done) done.textContent = "✓ Notice published.";
    } catch (error) {
      console.error("Publish notice error:", error);
      note.style.color = "#C0392B";
      note.textContent = "Could not publish: " + error.message;
      publish.disabled = false;
      publish.textContent = "📢 Publish notice";
    }
  });

  add(wrap, "p", "", "color:#16865B;font-weight:bold;margin:4px 0").id = "eaNoticeDone";

  // Existing notices
  add(wrap, "h3", isAdmin ? "All notices" : "My notices", "margin-top:18px");
  const list = add(wrap, "div", "Loading...");
  try {
    const all = await fetchList(collection(db, "announcements"));
    const shown = all
      .filter(n => isAdmin || n.createdBy === profile.uid)
      .sort((a, b) => toMillis(b.createdAt) - toMillis(a.createdAt));
    list.innerHTML = "";
    if (!shown.length) list.textContent = "No notices yet.";

    shown.forEach(n => {
      const look = PRIORITY[n.priority] || PRIORITY.info;
      const live = isLive(n);
      const card = add(list, "div", "",
        "padding:14px;margin:0 0 10px;border-radius:14px;background:#fff;border:1px solid #E6EAF2;" +
        "border-left:5px solid " + (live ? look.fg : "#B8C0D0"));
      add(card, "strong", look.icon + " " + (n.title || "Notice"), "display:block;font-size:15px");
      const who = (n.roles || []).map(r => r === "student" ? "Students" : "Teachers").join(" & ");
      const where_ = (n.batchIds || []).includes("ALL") ? "all batches"
        : (n.batchIds || []).map(id => (batches.find(b => b.id === id) || {}).name || id).join(", ");
      add(card, "p",
        (live ? "🟢 Showing" : n.active === false ? "⏸ Hidden" : "⌛ Expired") + "  ·  " + who + " · " + where_ +
        ((n.courses || []).length ? " · " + n.courses.map(c => COURSE_NAMES[c] || c).join(", ") : "") +
        (n.expiresOn ? "  ·  until " + n.expiresOn : "") +
        (n.attachment ? "  ·  " + (n.attachment.kind === "pdf" ? "📄 PDF" : "🖼️ Picture") : ""),
        MUTED + ";margin:4px 0 0;line-height:1.5");
      add(card, "p", fmtDate(n.createdAt) + " · by " + (n.createdByName || ""), MUTED + ";margin:2px 0 8px;font-size:12px");

      const row = add(card, "div", "", "display:flex;gap:8px;flex-wrap:wrap");
      const view = add(row, "button", "👁 Open", GREY_BTN + ";padding:8px 12px");
      view.type = "button";
      view.addEventListener("click", () => openNotice(n));

      const toggle = add(row, "button", n.active === false ? "▶ Show again" : "⏸ Hide", GREY_BTN + ";padding:8px 12px");
      toggle.type = "button";
      toggle.addEventListener("click", async () => {
        toggle.disabled = true;
        try {
          await withTimeout(updateDoc(doc(db, "announcements", n.id), { active: n.active === false }));
          await loadNotices();
          await renderNoticePage();
        } catch (error) {
          alert("Could not change: " + error.message);
          toggle.disabled = false;
        }
      });

      const del = add(row, "button", "🗑 Delete", DANGER_BTN + ";padding:8px 12px");
      del.type = "button";
      del.addEventListener("click", async () => {
        if (!(await eaConfirm("Delete this notice permanently?"))) return;
        del.disabled = true;
        try {
          for (let k = 0; k < ((n.attachment && n.attachment.chunks) || 0); k++) {
            await deleteDoc(doc(db, "noticeFiles", n.id + "_" + k));
          }
          await withTimeout(deleteDoc(doc(db, "announcements", n.id)));
          await loadNotices();
          await renderNoticePage();
        } catch (error) {
          alert("Could not delete: " + error.message);
          del.disabled = false;
        }
      });
    });
  } catch (error) {
    list.textContent = "Unable to load notices: " + error.message;
  }
}

// =====================================
// CONNECT TO THE APP
// =====================================

function addButtons() {
  const adminAnchor = document.querySelector('#adminDashboard [data-page="adminTestResults"]');
  if (adminAnchor && !document.querySelector('[data-page="adminNotices"]')) {
    const button = document.createElement("button");
    button.className = "tool-item";
    button.dataset.page = "adminNotices";
    button.innerHTML = "📢 <span>Notice Board</span> ›";
    adminAnchor.before(button);
  }

  const teacherList = document.querySelector("#teacherDashboard .tools-list");
  if (teacherList && !document.querySelector('[data-page="teacherNotices"]')) {
    const button = document.createElement("button");
    button.className = "tool-item";
    button.dataset.page = "teacherNotices";
    button.innerHTML = "📢 <span>Notices for My Batches</span> ›";
    teacherList.prepend(button);
  }
}

addButtons();

onAuthStateChanged(auth, async user => {
  profile = null;
  myCourse = "";
  notices = [];
  const old = $("eaTicker");
  if (old) old.remove();
  if (!user) return;
  addButtons();
  try {
    const snap = await getDoc(doc(db, "users", user.uid));
    if (snap.exists() && auth.currentUser?.uid === user.uid) {
      profile = { ...snap.data(), uid: user.uid };
      if (profile.status !== "active") return;
      if (profile.role === "student") myCourse = await findCourse(profile);
      await loadNotices();
    }
  } catch (error) {
    console.error("Notice profile error:", error);
  }
});

document.addEventListener("click", event => {
  // Refresh the notice line when going back to the dashboard
  if (event.target.closest("#backBtn") && profile) setTimeout(loadNotices, 300);

  const button = event.target.closest("[data-page]");
  if (!button || !profile || profile.status !== "active") return;

  const page = button.dataset.page;
  const allowed = (page === "adminNotices" && profile.role === "admin") ||
    (page === "teacherNotices" && profile.role === "teacher");
  if (!allowed) return;

  event.preventDefault();
  event.stopImmediatePropagation();
  showContent();
  renderNoticePage().catch(error => {
    const content = $("pageContent");
    if (content) content.textContent = "Unable to open: " + error.message;
  });
}, true);