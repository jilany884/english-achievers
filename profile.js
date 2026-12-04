// =====================================================
// ENGLISH ACHIEVERS – STUDENT PROFILE + CLEANER STUDENT HOME
//
// My Profile (bottom bar "Profile", or the "Profile" tile):
//   - photo, name, phone, address (student can change)
//   - course, batch, teacher (read only)
//   - band progress: Listening / Reading / Writing / Speaking,
//     target band, Mock Test results
//   - change password
//
// Student home:
//   - the big card shows the student's estimated band and target
//   - each skill card shows the latest band
//   - "Learning Tools" becomes a small "More" grid of icons
// =====================================================

import {
  auth, db, doc, getDoc, getDocs, updateDoc,
  collection, query, where, serverTimestamp, onAuthStateChanged
} from "./firebase.js";

const AUTH_CDN = "https://www.gstatic.com/firebasejs/10.12.5/firebase-auth.js";
const STORE_CDN = "https://www.gstatic.com/firebasejs/10.12.5/firebase-firestore.js";

const $ = id => document.getElementById(id);
const CARD = "padding:16px;border:1px solid #E6EAF2;border-radius:16px;margin:12px 0;background:#fff;color:#17233B";
const INPUT = "width:100%;box-sizing:border-box;padding:12px;margin:6px 0 12px;font-size:15px";
const BTN = "padding:12px 14px;background:#1746a2;color:white;border:0;border-radius:10px;font-weight:bold";
const GREY_BTN = "padding:10px 12px;background:#E8EDFF;color:#344A9A;border:0;border-radius:10px;font-weight:bold";
const MUTED = "color:#65718A;font-size:13px";

const COURSE_TEXT = {
  academic: "IELTS Academic", general: "IELTS General Training",
  spoken: "Spoken English", mixed: "IELTS (AC + GT)"
};
const SKILLS = [
  ["listening", "🎧", "Listening"],
  ["reading", "📖", "Reading"],
  ["writing", "✍️", "Writing"],
  ["speaking", "🎙️", "Speaking"]
];

// Official raw-score tables (same as Listening / Reading pages)
const BANDS = {
  listening: [[39, 9], [37, 8.5], [35, 8], [32, 7.5], [30, 7], [26, 6.5], [23, 6], [18, 5.5], [16, 5], [13, 4.5], [10, 4], [8, 3.5], [6, 3], [4, 2.5]],
  academic: [[39, 9], [37, 8.5], [35, 8], [33, 7.5], [30, 7], [27, 6.5], [23, 6], [19, 5.5], [15, 5], [13, 4.5], [10, 4], [8, 3.5], [6, 3], [4, 2.5]],
  general: [[40, 9], [39, 8.5], [37, 8], [36, 7.5], [34, 7], [32, 6.5], [30, 6], [27, 5.5], [23, 5], [19, 4.5], [15, 4], [12, 3.5], [9, 3], [6, 2.5]]
};

let me = null;          // the logged-in student's profile
let course = "";        // academic / general / spoken
let progress = null;    // cached band data
let progressFor = "";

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
  return add(parent, "label", text, "display:block;font-size:13px;font-weight:bold;color:#3A4560;margin-top:4px");
}

function toMillis(v) {
  if (!v) return 0;
  if (typeof v.toMillis === "function") return v.toMillis();
  if (v.seconds) return v.seconds * 1000;
  const t = new Date(v).getTime();
  return isNaN(t) ? 0 : t;
}

function round(v) { return Math.round(v * 2) / 2; }
// Today's date on this phone (YYYY-MM-DD), not the UTC date
function localToday() {
  const d = new Date();
  return d.getFullYear() + "-" + String(d.getMonth() + 1).padStart(2, "0") + "-" + String(d.getDate()).padStart(2, "0");
}
function fmt(b) { return b == null ? "–" : Number(b).toFixed(1); }

function bandFrom(correct, total, table) {
  if (!total) return null;
  const raw = Math.round((correct / total) * 40);
  const row = BANDS[table].find(([min]) => raw >= min);
  return row ? row[1] : 2;
}

function showContent() {
  ["authSection", "pendingSection", "restrictedSection", "dashboardSection"].forEach(id => {
    const el = $(id);
    if (el) el.classList.add("hidden");
  });
  const c = $("contentSection");
  if (c) c.classList.remove("hidden");
  window.scrollTo(0, 0);
}

async function withTimeout(promise, ms = 20000) {
  let t;
  const timer = new Promise((_, reject) => { t = setTimeout(() => reject(new Error("The internet is slow. Please try again.")), ms); });
  try { return await Promise.race([promise, timer]); } finally { clearTimeout(t); }
}

// Raw update, so the activity log does not copy the photo
let rawStore = null;
async function updateRaw(ref, data) {
  try {
    if (!rawStore) rawStore = await import(STORE_CDN);
    await rawStore.updateDoc(ref, data);
  } catch (error) {
    if (error && error.code === "permission-denied") throw error;
    await updateDoc(ref, data);
  }
}

// =====================================
// DATA
// =====================================

async function loadMe() {
  const user = auth.currentUser;
  if (!user) throw new Error("Please login again.");
  const snap = await getDoc(doc(db, "users", user.uid));
  if (!snap.exists()) throw new Error("Profile not found.");
  me = { ...snap.data(), uid: user.uid };

  course = COURSE_TEXT[me.ieltsModule] && me.ieltsModule !== "mixed" ? me.ieltsModule : "";
  if (!course && me.batchId) {
    try {
      const b = await getDoc(doc(db, "batches", me.batchId));
      const c = b.exists() ? b.data().ieltsModule : "";
      course = c === "spoken" || c === "general" ? c : "academic";
    } catch (e) { course = "academic"; }
  }
  if (!course) course = "academic";
  return me;
}

async function loadProgress(force = false) {
  if (!me) await loadMe();
  if (progress && progressFor === me.uid && !force) return progress;

  const out = { listening: [], reading: [], writing: [], speaking: [], mocks: [], counts: {} };
  const [attempts, mocks] = await Promise.all([
    getDocs(query(collection(db, "practiceAttempts"), where("studentId", "==", me.uid))).catch(() => null),
    getDocs(query(collection(db, "mockResults"), where("studentId", "==", me.uid))).catch(() => null)
  ]);

  if (attempts) attempts.forEach(d => {
    const a = d.data();
    const skill = a.skill;
    if (!out[skill]) return;
    out.counts[skill] = (out.counts[skill] || 0) + 1;
    const t = toMillis(a.submittedAt);
    let band = null;
    if (skill === "listening" || skill === "reading") {
      try {
        const j = JSON.parse(a.answerText || "{}");
        band = bandFrom(Number(j.correct) || 0, Number(j.total) || 0,
          skill === "listening" ? "listening" : (course === "general" ? "general" : "academic"));
      } catch (e) { band = null; }
    } else if (a.status === "reviewed" && typeof a.score === "number") {
      band = a.score;
    }
    if (band != null) out[skill].push({ t, band, from: "practice" });
  });

  if (mocks) mocks.forEach(d => {
    const r = d.data();
    const t = toMillis(r.scoredAt) || toMillis(r.updatedAt) || toMillis(r.createdAt);
    const L = r.listening && r.listening.band, R = r.reading && r.reading.band;
    if (L != null) out.listening.push({ t, band: L, from: "mock" });
    if (R != null) out.reading.push({ t, band: R, from: "mock" });
    if (r.writingBand != null) out.writing.push({ t, band: r.writingBand, from: "mock" });
    if (r.speakingBand != null) out.speaking.push({ t, band: r.speakingBand, from: "mock" });
    out.mocks.push({
      title: r.sessionTitle || "Mock Test", date: r.examDate || "", stage: r.stage,
      L, R, W: r.writingBand, S: r.speakingBand, overall: r.overall, t
    });
  });

  SKILLS.forEach(([k]) => out[k].sort((a, b) => a.t - b.t));
  out.mocks.sort((a, b) => b.t - a.t);
  progress = out;
  progressFor = me.uid;
  return out;
}

function latest(list) { return list && list.length ? list[list.length - 1].band : null; }
function best(list) { return list && list.length ? Math.max(...list.map(x => x.band)) : null; }

function estimate(p) {
  const bands = SKILLS.map(([k]) => latest(p[k])).filter(b => b != null);
  if (!bands.length) return { band: null, complete: false };
  return { band: round(bands.reduce((s, b) => s + b, 0) / bands.length), complete: bands.length === 4 };
}

// =====================================
// PHOTO ON THE DASHBOARD
// =====================================

function showAvatar() {
  const a = $("userAvatar");
  if (!a) return;
  if (me && me.role === "student" && me.photo) {
    a.style.backgroundImage = "url(" + me.photo + ")";
    a.style.backgroundSize = "cover";
    a.style.backgroundPosition = "center";
    a.style.color = "transparent";
  } else {
    a.style.backgroundImage = "";
    a.style.color = "";
  }
  a.style.cursor = "pointer";
  if (!a.dataset.profileLink) {
    a.dataset.profileLink = "1";
    a.addEventListener("click", () => { if (me && me.role === "student") openProfile(); });
  }
}

// =====================================
// CLEANER STUDENT HOME
// =====================================

const SHORT = {
  mock: ["📝", "Mock Tests"], vocabulary: ["📚", "Vocabulary"], grammar: ["📘", "Grammar"],
  assignments: ["📋", "Homework"], results: ["📊", "Results"], profile: ["👤", "Profile"]
};

function injectStyle() {
  if ($("eaHomeStyle")) return;
  const s = document.createElement("style");
  s.id = "eaHomeStyle";
  s.textContent = `
  #studentDashboard .tools-list.ea-more{display:grid;grid-template-columns:repeat(3,1fr);gap:10px}
  #studentDashboard .tools-list.ea-more .tool-item{flex-direction:column;justify-content:center;align-items:center;
    gap:6px;padding:14px 6px;text-align:center;border-radius:14px;min-height:86px}
  #studentDashboard .tools-list.ea-more .tool-item .ea-ic{font-size:24px;line-height:1}
  #studentDashboard .tools-list.ea-more .tool-item span{flex:none;font-size:12px;line-height:1.3}
  #studentDashboard .skill-card{position:relative}
  #studentDashboard .skill-card .ea-band{position:absolute;top:12px;right:12px;padding:3px 8px;border-radius:10px;
    background:#EEF3FF;color:#1746A2;font-size:11px;font-weight:bold}
  #studentDashboard .hero-card .ea-hero-line{display:flex;gap:8px;flex-wrap:wrap;margin-top:12px;position:relative;z-index:2}
  #studentDashboard .hero-card .ea-chip{padding:6px 10px;border-radius:20px;background:#FFFFFF1C;color:#fff;
    font-size:11px;font-weight:bold;border:0}
  #studentDashboard .hero-card .ea-chip.gold{background:#C9A45C;color:#111A30}
  `;
  document.head.appendChild(s);
}

// Learning Tools → small "More" grid (also catches tiles other modules add later)
function tidyMore() {
  const dash = $("studentDashboard");
  if (!dash) return;
  const list = dash.querySelector(".tools-list");
  if (!list) return;
  list.classList.add("ea-more");

  // The heading above it
  let h = list.previousElementSibling;
  while (h && !h.classList.contains("section-heading")) h = h.previousElementSibling;
  if (h && !h.dataset.eaMore) {
    h.dataset.eaMore = "1";
    const t = h.querySelector("h2");
    if (t) t.textContent = "More";
  }

  if (!list.querySelector('[data-page="profile"]')) {
    const b = document.createElement("button");
    b.className = "tool-item";
    b.dataset.page = "profile";
    b.innerHTML = "👤 <span>Profile</span>";
    list.appendChild(b);
  }

  list.querySelectorAll(".tool-item").forEach(btn => {
    if (btn.dataset.eaTile) return;
    btn.dataset.eaTile = "1";
    const page = btn.dataset.page;
    let icon = "";
    for (const node of btn.childNodes) {
      if (node.nodeType === 3 && node.textContent.trim()) { icon = node.textContent.trim(); break; }
    }
    if (icon === "›") icon = "";
    const span = btn.querySelector("span");
    const text = SHORT[page] ? SHORT[page][1] : (span ? span.textContent.trim() : page);
    const ic = SHORT[page] ? SHORT[page][0] : (icon || "•");
    btn.textContent = "";
    add(btn, "b", ic).className = "ea-ic";
    add(btn, "span", text);
  });
}

function drawHome() {
  const dash = $("studentDashboard");
  if (!dash || !me || me.role !== "student") return;
  injectStyle();
  tidyMore();
  showAvatar();

  const spoken = course === "spoken";
  const hero = dash.querySelector(".hero-card");
  if (!hero || !progress) return;

  const est = estimate(progress);
  const score = hero.querySelector(".hero-score");
  if (score && !spoken) score.textContent = est.band != null ? fmt(est.band) : "";

  let line = hero.querySelector(".ea-hero-line");
  if (!line) {
    line = document.createElement("div");
    line.className = "ea-hero-line";
    hero.appendChild(line);
  }
  line.innerHTML = "";
  if (!spoken) {
    add(line, "span", "🎯 Target " + (me.targetBand ? fmt(me.targetBand) : "not set")).className = "ea-chip";
    add(line, "span", "📈 Now " + (est.band != null ? fmt(est.band) + (est.complete ? "" : "*") : "–")).className = "ea-chip";
    const next = progress.mocks.find(m => m.stage !== "done" && m.date && m.date >= localToday());
    if (next) add(line, "span", "📝 Mock " + next.date).className = "ea-chip";
  } else {
    const done = Object.values(progress.counts).reduce((s, n) => s + n, 0);
    add(line, "span", "✅ " + done + " practice done").className = "ea-chip";
  }
  const go = add(line, "button", "My progress ›");
  go.type = "button";
  go.className = "ea-chip gold";
  go.addEventListener("click", openProfile);

  // Latest band on each skill card
  if (!spoken) {
    SKILLS.forEach(([k]) => {
      const card = dash.querySelector('.skill-card[data-page="' + k + '"]');
      if (!card) return;
      let b = card.querySelector(".ea-band");
      const v = latest(progress[k]);
      if (v == null) { if (b) b.remove(); return; }
      if (!b) { b = document.createElement("em"); b.className = "ea-band"; b.style.fontStyle = "normal"; card.appendChild(b); }
      b.textContent = "Band " + fmt(v);
    });
  }
}

// =====================================
// PROFILE PAGE
// =====================================

function sparkline(parent, list) {
  const pts = list.slice(-8).map(x => x.band);
  if (pts.length < 2) return;
  const w = 120, h = 34, min = 3, max = 9;
  const xy = pts.map((b, i) => [Math.round(i * w / (pts.length - 1)), Math.round(h - (b - min) / (max - min) * h)]);
  const ns = "http://www.w3.org/2000/svg";
  const svg = document.createElementNS(ns, "svg");
  svg.setAttribute("viewBox", "-3 -3 " + (w + 6) + " " + (h + 6));
  svg.setAttribute("width", "100%");
  svg.setAttribute("height", "40");
  const pl = document.createElementNS(ns, "polyline");
  pl.setAttribute("points", xy.map(p => p.join(",")).join(" "));
  pl.setAttribute("fill", "none");
  pl.setAttribute("stroke", "#1746A2");
  pl.setAttribute("stroke-width", "2.5");
  pl.setAttribute("stroke-linejoin", "round");
  svg.appendChild(pl);
  const last = xy[xy.length - 1];
  const c = document.createElementNS(ns, "circle");
  c.setAttribute("cx", last[0]); c.setAttribute("cy", last[1]); c.setAttribute("r", "3.5"); c.setAttribute("fill", "#C9A45C");
  svg.appendChild(c);
  parent.appendChild(svg);
}

async function shrinkPhoto(file) {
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
  // Square crop from the centre, 320 × 320
  const side = Math.min(img.width, img.height);
  const c = document.createElement("canvas");
  c.width = c.height = 320;
  c.getContext("2d").drawImage(img, (img.width - side) / 2, (img.height - side) / 2, side, side, 0, 0, 320, 320);
  let q = 0.8, out = c.toDataURL("image/jpeg", q);
  while (out.length > 120000 && q > 0.3) { q -= 0.1; out = c.toDataURL("image/jpeg", q); }
  return out;
}

async function openProfile() {
  showContent();
  const content = $("pageContent");
  content.innerHTML = "";
  const wrap = add(content, "div", "", "padding:5px");
  add(wrap, "p", "Loading your profile...", MUTED);
  try {
    await loadMe();
    await loadProgress(true);
    drawProfile(wrap);
  } catch (e) {
    wrap.innerHTML = "";
    add(wrap, "p", "Unable to load: " + e.message, "color:#C0392B");
  }
}

function flash(parent, text) {
  const t = document.createElement("div");
  t.textContent = text;
  t.style.cssText = "position:fixed;left:16px;right:16px;bottom:90px;z-index:9999;padding:12px 14px;border-radius:12px;" +
    "background:#16865B;color:#fff;font-weight:bold;font-size:14px;text-align:center;box-shadow:0 6px 18px rgba(0,0,0,.25)";
  document.body.appendChild(t);
  setTimeout(() => t.remove(), 2500);
}

function drawProfile(wrap) {
  wrap.innerHTML = "";
  const spoken = course === "spoken";

  // ---------- header
  const head = add(wrap, "div", "",
    "padding:20px 16px;border-radius:18px;background:linear-gradient(125deg,#111A30,#30466E);color:#fff;" +
    "display:flex;gap:14px;align-items:center");
  const pic = add(head, "div", "",
    "width:78px;height:78px;border-radius:50%;flex:none;background:#EDE7D9;color:#97743A;display:grid;" +
    "place-items:center;font-size:30px;font-weight:bold;background-size:cover;background-position:center;" +
    "border:3px solid #C9A45C;cursor:pointer");
  const paint = () => {
    if (me.photo) { pic.style.backgroundImage = "url(" + me.photo + ")"; pic.textContent = ""; }
    else { pic.style.backgroundImage = ""; pic.textContent = (me.name || "S").charAt(0).toUpperCase(); }
  };
  paint();
  const info = add(head, "div", "", "min-width:0");
  add(info, "h2", me.name || "Student", "margin:0 0 4px;font-size:20px;color:#fff");
  add(info, "p", me.email || "", "margin:0 0 8px;font-size:12px;color:#C8D0E4;word-break:break-all");
  if (me.phone) add(info, "p", "📞 " + me.phone, "margin:0 0 4px;font-size:12px;color:#E4E9F5");
  if (me.address) add(info, "p", "📍 " + me.address, "margin:0 0 8px;font-size:12px;color:#E4E9F5;word-break:break-word");
  add(info, "span", me.status === "active" ? "✅ Active student" : "⌛ " + (me.status || "pending"),
    "display:inline-block;padding:4px 10px;border-radius:12px;background:#FFFFFF1F;font-size:11px;font-weight:bold");

  const file = document.createElement("input");
  file.type = "file";
  file.accept = "image/*";
  file.style.display = "none";
  wrap.appendChild(file);
  const photoRow = add(wrap, "div", "", "display:flex;gap:8px;margin:10px 0 0");
  const change = add(photoRow, "button", "📷 Change photo", GREY_BTN + ";flex:1");
  change.type = "button";
  let removeBtn = null;
  if (me.photo) {
    removeBtn = add(photoRow, "button", "Remove", GREY_BTN);
    removeBtn.type = "button";
  }
  const photoMsg = add(wrap, "p", "", "font-size:12px;margin:6px 0 0");
  pic.addEventListener("click", () => file.click());
  change.addEventListener("click", () => file.click());
  file.addEventListener("change", async () => {
    const f = file.files && file.files[0];
    file.value = "";
    if (!f) return;
    photoMsg.style.color = "#65718A";
    photoMsg.textContent = "Saving photo...";
    try {
      const photo = await shrinkPhoto(f);
      await withTimeout(updateRaw(doc(db, "users", me.uid), { photo, profileUpdatedAt: serverTimestamp() }));
      me.photo = photo;
      paint();
      showAvatar();
      drawProfile(wrap);
    } catch (e) {
      photoMsg.style.color = "#C0392B";
      photoMsg.textContent = "Could not save the photo: " + e.message;
    }
  });
  if (removeBtn) removeBtn.addEventListener("click", async () => {
    if (!confirm("Remove your photo?")) return;
    try {
      await withTimeout(updateRaw(doc(db, "users", me.uid), { photo: "", profileUpdatedAt: serverTimestamp() }));
      me.photo = "";
      showAvatar();
      drawProfile(wrap);
    } catch (e) { alert(e.message); }
  });

  // ---------- my details (shown at the top; tap Edit to change)
  const det = add(wrap, "div", "", CARD);
  const dHead = add(det, "div", "", "display:flex;justify-content:space-between;align-items:center;margin-bottom:4px");
  add(dHead, "h3", "📝 My details", "margin:0");
  const editBtn = add(dHead, "button", "✏️ Edit", GREY_BTN + ";padding:7px 12px;font-size:13px");
  editBtn.type = "button";
  const view = add(det, "div");
  const vRow = (icon, k, v) => {
    const r = add(view, "div", "", "display:flex;gap:10px;padding:9px 0;border-top:1px solid #EEF1F6;font-size:14px");
    add(r, "span", icon, "width:22px;flex:none");
    const c = add(r, "div", "", "min-width:0");
    add(c, "div", k, "font-size:11px;color:#65718A");
    add(c, "div", v || "Not added yet", "font-weight:bold;word-break:break-word;color:" + (v ? "#17233B" : "#A0A8BA"));
  };
  vRow("👤", "Full name", me.name);
  vRow("📞", "Phone", me.phone);
  vRow("📍", "Address", me.address);
  vRow("✉️", "Email", me.email);

  const form = add(det, "div", "", "display:none;margin-top:8px");
  label(form, "Full name");
  const name = document.createElement("input");
  name.type = "text"; name.maxLength = 60; name.value = me.name || ""; name.style.cssText = INPUT;
  form.appendChild(name);
  label(form, "Phone number");
  const phone = document.createElement("input");
  phone.type = "tel"; phone.maxLength = 20; phone.value = me.phone || ""; phone.placeholder = "01XXXXXXXXX"; phone.style.cssText = INPUT;
  form.appendChild(phone);
  label(form, "Address");
  const address = document.createElement("input");
  address.type = "text"; address.maxLength = 200; address.value = me.address || ""; address.style.cssText = INPUT;
  form.appendChild(address);
  const fRow = add(form, "div", "", "display:flex;gap:8px");
  const cancel = add(fRow, "button", "Cancel", GREY_BTN + ";flex:1");
  cancel.type = "button";
  const save = add(fRow, "button", "Save", BTN + ";flex:2");
  save.type = "button";
  const dMsg = add(det, "p", "", "font-size:13px;margin:8px 0 0");

  editBtn.addEventListener("click", () => {
    view.style.display = "none"; form.style.display = "block"; editBtn.style.display = "none";
    name.focus();
  });
  cancel.addEventListener("click", () => {
    view.style.display = ""; form.style.display = "none"; editBtn.style.display = ""; dMsg.textContent = "";
  });
  save.addEventListener("click", async () => {
    dMsg.style.color = "#C0392B";
    const n = name.value.trim();
    if (n.length < 2) { dMsg.textContent = "Please write your name."; return; }
    if (phone.value.trim() && !/^[0-9+\-\s]{6,20}$/.test(phone.value.trim())) { dMsg.textContent = "Please check the phone number."; return; }
    save.disabled = true;
    save.textContent = "Saving...";
    try {
      await withTimeout(updateDoc(doc(db, "users", me.uid), {
        name: n, phone: phone.value.trim(), address: address.value.trim(), profileUpdatedAt: serverTimestamp()
      }));
      Object.assign(me, { name: n, phone: phone.value.trim(), address: address.value.trim() });
      const un = $("userName");
      if (un) un.textContent = n;
      const y = window.scrollY;
      drawProfile(wrap);                      // header and details show the new values
      window.scrollTo(0, y);
      flash(wrap, "✓ Your details were saved");
    } catch (e) {
      dMsg.textContent = "Could not save: " + e.message;
      save.disabled = false;
      save.textContent = "Save";
    }
  });

  // ---------- band progress (IELTS)
  if (!spoken) {
    const card = add(wrap, "div", "", CARD);
    add(card, "h3", "📈 My band progress", "margin:0 0 4px");
    add(card, "p", "From your practice tests and Mock Tests. Writing and Speaking count after your teacher scores them.",
      MUTED + ";margin:0 0 12px;font-size:12px;line-height:1.5");

    const est = estimate(progress);
    const target = Number(me.targetBand) || null;
    const top = add(card, "div", "", "display:flex;gap:10px;margin-bottom:12px");
    const box = (title, value, colour) => {
      const b = add(top, "div", "", "flex:1;padding:12px;border-radius:14px;background:" + colour + ";text-align:center");
      add(b, "div", value, "font-size:28px;font-weight:bold;color:#111A30");
      add(b, "div", title, "font-size:11px;font-weight:bold;color:#3A4560");
      return b;
    };
    box("Estimated now" + (est.band != null && !est.complete ? "*" : ""), fmt(est.band), "#EEF3FF");
    box("My target", target ? fmt(target) : "–", "#FFF5E2");

    if (est.band != null && target) {
      const gap = round(target - est.band);
      add(card, "p", gap <= 0 ? "🎉 You have reached your target! Keep it up."
        : "You need about " + fmt(gap) + " more band to reach your target.",
        "margin:0 0 10px;font-size:13px;font-weight:bold;color:" + (gap <= 0 ? "#16865B" : "#9A6A00"));
    }
    if (est.band != null && !est.complete) {
      add(card, "p", "* Estimated from the skills you have done so far.", MUTED + ";font-size:11px;margin:0 0 10px");
    }

    // target select
    const tRow = add(card, "div", "", "display:flex;gap:8px;align-items:center;margin-bottom:14px");
    add(tRow, "span", "🎯 Target band:", "font-size:13px;font-weight:bold");
    const sel = document.createElement("select");
    sel.style.cssText = "flex:1;padding:10px";
    const blank = document.createElement("option");
    blank.value = ""; blank.textContent = "Choose";
    sel.appendChild(blank);
    for (let b = 5; b <= 9; b += 0.5) {
      const o = document.createElement("option");
      o.value = String(b); o.textContent = b.toFixed(1);
      sel.appendChild(o);
    }
    sel.value = target ? String(target) : "";
    tRow.appendChild(sel);
    sel.addEventListener("change", async () => {
      try {
        await withTimeout(updateDoc(doc(db, "users", me.uid), {
          targetBand: sel.value ? Number(sel.value) : null, profileUpdatedAt: serverTimestamp()
        }));
        me.targetBand = sel.value ? Number(sel.value) : null;
        drawProfile(wrap);
        drawHome();
      } catch (e) { alert("Could not save: " + e.message); }
    });

    const grid = add(card, "div", "", "display:grid;grid-template-columns:1fr 1fr;gap:10px");
    SKILLS.forEach(([k, icon, name]) => {
      const list = progress[k];
      const tile = add(grid, "div", "", "padding:12px;border:1px solid #E6EAF2;border-radius:14px");
      const row = add(tile, "div", "", "display:flex;justify-content:space-between;align-items:center");
      add(row, "span", icon + " " + name, "font-size:13px;font-weight:bold");
      add(row, "strong", fmt(latest(list)), "font-size:20px;color:#1746A2");
      sparkline(tile, list);
      add(tile, "div", (list.length ? "Best " + fmt(best(list)) + " · " : "") +
        (progress.counts[k] || 0) + " practice", "font-size:11px;color:#65718A;margin-top:4px");
    });

    // Mock results
    const mc = add(wrap, "div", "", CARD);
    add(mc, "h3", "📝 My Mock Tests", "margin:0 0 8px");
    if (!progress.mocks.length) {
      add(mc, "p", "No Mock Test yet. Register from Mock Tests.", MUTED);
    } else {
      progress.mocks.forEach(m => {
        const r = add(mc, "div", "", "padding:10px 0;border-top:1px solid #EEF1F6");
        const top2 = add(r, "div", "", "display:flex;justify-content:space-between;gap:8px");
        add(top2, "strong", m.title, "font-size:14px");
        add(top2, "span", m.overall != null ? "Overall " + fmt(m.overall) : (m.stage === "done" ? "Waiting for scores" : "Registered"),
          "font-size:12px;font-weight:bold;color:" + (m.overall != null ? "#16865B" : "#9A6A00"));
        add(r, "div", (m.date ? "🗓 " + m.date + " · " : "") + "L " + fmt(m.L) + " · R " + fmt(m.R) +
          " · W " + fmt(m.W) + " · S " + fmt(m.S), MUTED + ";font-size:12px;margin-top:4px");
      });
    }
  } else {
    const card = add(wrap, "div", "", CARD);
    add(card, "h3", "✅ My practice", "margin:0 0 8px");
    const sp = progress.counts.speaking || 0;
    add(card, "p", "🎙️ Communication practice done: " + sp, "margin:4px 0;font-size:14px");
    if (progress.speaking.length) add(card, "p", "Latest teacher score: " + fmt(latest(progress.speaking)), "margin:4px 0;font-size:14px");
  }

  // ---------- my class
  const cls = add(wrap, "div", "", CARD);
  add(cls, "h3", "🏫 My class", "margin:0 0 8px");
  const line = (k, v) => {
    const r = add(cls, "div", "", "display:flex;justify-content:space-between;gap:10px;padding:8px 0;border-top:1px solid #EEF1F6;font-size:14px");
    add(r, "span", k, "color:#65718A");
    return add(r, "strong", v, "text-align:right");
  };
  line("Course", COURSE_TEXT[course] || "–");
  line("Batch", me.batchName || "Not assigned yet");
  const teacherCell = line("Teacher", me.batchId ? "Loading..." : "–");
  if (me.joinedAt || me.createdAt) {
    const t = toMillis(me.createdAt);
    if (t) line("Joined", new Date(t).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" }));
  }
  if (me.batchId) {
    getDocs(query(collection(db, "users"), where("role", "==", "teacher"),
      where("assignedBatches", "array-contains", me.batchId)))
      .then(snap => {
        const names = [];
        snap.forEach(d => { const t = d.data(); if (t.status !== "blocked") names.push(t.name || "Teacher"); });
        if (!names.length) throw new Error("none");
        teacherCell.textContent = names.join(", ");
      })
      .catch(async () => {
        // Second way: the teacher names the Admin's app keeps on the batch
        try {
          const b = await getDoc(doc(db, "batches", me.batchId));
          const t = b.exists() ? b.data().teacherNames : null;
          const names = t ? Object.values(t).filter(Boolean) : [];
          teacherCell.textContent = names.length ? names.join(", ") : "Not assigned yet";
        } catch (e) { teacherCell.textContent = "Not assigned yet"; }
      });
  }

  // ---------- password
  const pw = add(wrap, "div", "", CARD);
  add(pw, "h3", "🔒 Change password", "margin:0 0 8px");
  const mk = (ph) => {
    const i = document.createElement("input");
    i.type = "password"; i.placeholder = ph; i.autocomplete = "new-password"; i.style.cssText = INPUT;
    pw.appendChild(i);
    return i;
  };
  const cur = mk("Current password");
  cur.autocomplete = "current-password";
  const n1 = mk("New password (at least 6 characters)");
  const n2 = mk("Type the new password again");
  const pBtn = add(pw, "button", "Change password", BTN + ";width:100%");
  pBtn.type = "button";
  const pMsg = add(pw, "p", "", "font-size:13px;margin:8px 0 0");
  const forgot = add(pw, "button", "Forgot your current password? Send a reset email", "margin-top:8px;border:0;background:none;color:#1746A2;font-size:12px;text-decoration:underline;padding:0");
  forgot.type = "button";

  pBtn.addEventListener("click", async () => {
    pMsg.style.color = "#C0392B";
    if (!cur.value) { pMsg.textContent = "Type your current password."; return; }
    if (n1.value.length < 6) { pMsg.textContent = "The new password must have at least 6 characters."; return; }
    if (n1.value !== n2.value) { pMsg.textContent = "The two new passwords are not the same."; return; }
    pBtn.disabled = true;
    pBtn.textContent = "Changing...";
    try {
      const A = await import(AUTH_CDN);
      const cred = A.EmailAuthProvider.credential(auth.currentUser.email, cur.value);
      await A.reauthenticateWithCredential(auth.currentUser, cred);
      await A.updatePassword(auth.currentUser, n1.value);
      cur.value = n1.value = n2.value = "";
      pMsg.style.color = "#16865B";
      pMsg.textContent = "✓ Password changed. Use the new password next time you log in.";
    } catch (e) {
      const code = e && e.code || "";
      pMsg.textContent = /wrong-password|invalid-credential/.test(code) ? "The current password is wrong."
        : /too-many-requests/.test(code) ? "Too many tries. Please wait a few minutes."
        : /weak-password/.test(code) ? "Please choose a stronger password."
        : "Could not change the password: " + (e.message || code);
    }
    pBtn.disabled = false;
    pBtn.textContent = "Change password";
  });

  forgot.addEventListener("click", async () => {
    try {
      const A = await import(AUTH_CDN);
      await A.sendPasswordResetEmail(auth, auth.currentUser.email);
      pMsg.style.color = "#16865B";
      pMsg.textContent = "✓ A reset link was sent to " + auth.currentUser.email + ". Check your inbox (and Spam).";
    } catch (e) {
      pMsg.style.color = "#C0392B";
      pMsg.textContent = "Could not send: " + e.message;
    }
  });
}

// =====================================
// START
// =====================================

// Remove the last person's photo (e.g. student logs out, teacher logs in)
function clearAvatar() {
  const a = $("userAvatar");
  if (!a) return;
  a.style.backgroundImage = "";
  a.style.color = "";
}

onAuthStateChanged(auth, async user => {
  me = null;
  progress = null;
  clearAvatar();
  if (!user) return;
  try {
    await loadMe();
    if (me.role !== "student") { me = null; clearAvatar(); return; }
    showAvatar();
    if (me.status === "active") {
      await loadProgress();
      drawHome();
    }
  } catch (e) {
    console.error("Profile load error:", e);
  }
});

// Modules add tiles later; keep the "More" grid tidy
const dashObserver = new MutationObserver(() => {
  if (me && me.role === "student") { tidyMore(); showAvatar(); }
});
function watchDash() {
  const d = $("studentDashboard");
  if (d) dashObserver.observe(d, { childList: true, subtree: true });
  else setTimeout(watchDash, 500);
}
watchDash();

// Bottom bar "Profile" and the Profile tile open the new page;
// coming back to Home refreshes the bands.
document.addEventListener("click", event => {
  const button = event.target.closest("[data-page]");
  if (!button) return;
  const page = button.dataset.page;
  if (page === "dashboard" && me && me.role === "student" && me.status === "active") {
    loadProgress(true).then(drawHome).catch(() => {});
    return;
  }
  if (page !== "profile") return;
  if (!me || me.role !== "student") return;
  event.preventDefault();
  event.stopImmediatePropagation();
  openProfile();
}, true);

const back = $("backBtn");
if (back) back.addEventListener("click", () => {
  if (me && me.role === "student" && me.status === "active") loadProgress(true).then(drawHome).catch(() => {});
});
// =====================================================
// TEACHER HOME
// - Greeting by time of day
// - "Today" card: answers to score, today's Mock Speaking,
//   homework due today – each with a button
// - 4 small numbers: students, to score, average band,
//   practice this week
// - Tools grouped into 4 coloured menus
// =====================================================

const T_GROUPS = [
  { id: "students", icon: "👥", title: "My Students", sub: "Batches, students, progress", tint: "#EEF3FF", ink: "#1746A2",
    pages: ["teacherBatches", "teacherStudents", "teacherProgress"] },
  { id: "score", icon: "✅", title: "Score & Review", sub: "Writing, Speaking, Mock", tint: "#E9F8F0", ink: "#16865B",
    pages: ["teacherSubmissions", "teacherWriting", "teacherSpeaking", "teacherMock", "teacherListening", "teacherReading"] },
  { id: "teach", icon: "📋", title: "Homework & Lessons", sub: "Assignments, vocabulary, grammar", tint: "#FFF4E5", ink: "#B26A00",
    pages: ["teacherAssignments", "teacherManage", "manageMaterials"] },
  { id: "notices", icon: "📢", title: "Notices", sub: "Post to my batches", tint: "#F3ECFF", ink: "#6A3DB8",
    pages: ["teacherNotices"] }
];

let teacher = null;
let tData = null;      // numbers for the Today card and stats

function teacherStyle() {
  if ($("eaTeacherStyle")) return;
  const s = document.createElement("style");
  s.id = "eaTeacherStyle";
  s.textContent = `
  #teacherDashboard .hero-card{min-height:0;padding:18px 16px 14px;margin-bottom:16px}
  #teacherDashboard .hero-card > h2,#teacherDashboard .hero-card > p{display:none}
  #teacherDashboard .tools-list.ea-hidden{display:none}
  .ea-today-row{display:flex;align-items:center;gap:10px;padding:10px 0;border-top:1px solid #FFFFFF1F;position:relative;z-index:2}
  .ea-today-row:first-of-type{border-top:0}
  .ea-today-row .ea-ic{width:36px;height:36px;border-radius:10px;background:#FFFFFF1A;display:grid;place-items:center;font-size:18px;flex:none}
  .ea-today-row .ea-tx{flex:1;min-width:0;font-size:13px;line-height:1.4;color:#fff}
  .ea-today-row .ea-tx small{display:block;color:#C8D0E4;font-size:11px}
  .ea-today-row button{border:0;border-radius:16px;padding:7px 12px;background:#C9A45C;color:#111A30;font-weight:bold;font-size:12px;flex:none}
  .ea-stats{display:grid;grid-template-columns:repeat(4,1fr);gap:8px;margin:0 0 6px}
  .ea-stat{background:#fff;border:1px solid #EBEDF2;border-radius:14px;padding:10px 4px;text-align:center}
  .ea-stat b{display:block;font-size:19px;color:#111A30}
  .ea-stat span{font-size:10px;color:#8992A5;font-weight:bold}
  .ea-tgrid{display:grid;grid-template-columns:1fr 1fr;gap:12px}
  .ea-tcard{position:relative;text-align:left;border:0;border-radius:18px;padding:16px 14px;display:flex;
    flex-direction:column;gap:6px;min-height:120px;color:#17233B}
  .ea-tcard .ea-ti{width:42px;height:42px;border-radius:12px;background:#fff;display:grid;place-items:center;font-size:22px}
  .ea-tcard strong{font-size:14px}
  .ea-tcard small{font-size:11px;color:#5D6780;line-height:1.4}
  .ea-tcard .ea-tbadge{position:absolute;top:12px;right:12px;min-width:22px;padding:3px 8px;border-radius:12px;
    background:#C0392B;color:#fff;font-size:11px;font-weight:bold;text-align:center}
  .ea-tcard:active{transform:scale(.97)}
  .ea-tcard,.ea-tsheet .tool-item,#studentDashboard .tool-item,#studentDashboard .skill-card{-webkit-tap-highlight-color:transparent;outline:none}
  .ea-tsheet{position:fixed;inset:0;z-index:9000;background:rgba(17,26,48,.12);display:flex;align-items:flex-end;
    justify-content:center;animation:eaFade .18s ease-out}
  .ea-tsheet .ea-tpanel{width:100%;max-width:560px;max-height:80vh;overflow:auto;background:#fff;border-radius:24px 24px 0 0;
    padding:10px 16px 96px;box-sizing:border-box;box-shadow:0 -12px 40px rgba(17,26,48,.18);animation:eaUp .22s ease-out}
  .ea-tsheet .ea-grab{width:42px;height:5px;border-radius:3px;background:#D7DCE6;margin:0 auto 12px}
  .ea-tsheet .tool-item{margin:8px 0;background:#F6F8FC;border:0}
  @keyframes eaUp{from{transform:translateY(100%)}to{transform:none}}
  @keyframes eaFade{from{background:rgba(17,26,48,0)}to{background:rgba(17,26,48,.12)}}
  `;
  document.head.appendChild(s);
}

function greeting() {
  const h = new Date().getHours();
  return h < 12 ? "Good morning" : h < 17 ? "Good afternoon" : "Good evening";
}

// "Hello, Name!" → "Good morning, Name 👋"
function setGreeting() {
  const name = $("userName");
  const h1 = name && name.parentElement;
  if (!h1 || h1.dataset.eaGreet) return;
  h1.dataset.eaGreet = "1";
  const first = h1.firstChild;
  if (first && first.nodeType === 3) first.textContent = greeting() + ", ";
  const last = h1.lastChild;
  if (last && last.nodeType === 3 && last.textContent.trim() === "!") last.textContent = " 👋";
}

function closeSheet() {
  const s = $("eaTeacherSheet");
  if (s) s.remove();
}

function teacherList() {
  const dash = $("teacherDashboard");
  return dash ? dash.querySelector(".tools-list") : null;
}

function groupButtons(list) {
  const out = {};
  list.querySelectorAll(".tool-item[data-page]").forEach(b => {
    if (b.style.display === "none") return;
    const g = T_GROUPS.find(x => x.pages.includes(b.dataset.page));
    const id = g ? g.id : "more";
    (out[id] = out[id] || []).push(b);
  });
  T_GROUPS.forEach(g => {
    if (out[g.id]) out[g.id].sort((a, b) => g.pages.indexOf(a.dataset.page) - g.pages.indexOf(b.dataset.page));
  });
  return out;
}

function openPage(page) {
  const list = teacherList();
  const b = list && list.querySelector('[data-page="' + page + '"]');
  if (b) b.click();
}

function openGroup(group) {
  const dash = $("teacherDashboard");
  const list = teacherList();
  if (!list) return;
  const buttons = groupButtons(list)[group.id] || [];
  if (buttons.length === 1) { buttons[0].click(); return; }

  closeSheet();
  const sheet = document.createElement("div");
  sheet.id = "eaTeacherSheet";
  sheet.className = "ea-tsheet";
  const panel = add(sheet, "div", "");
  panel.className = "ea-tpanel";
  add(panel, "div", "").className = "ea-grab";
  const top = add(panel, "div", "", "display:flex;justify-content:space-between;align-items:center;margin-bottom:6px");
  add(top, "h3", group.icon + " " + group.title, "margin:0;color:#111A30");
  const x = add(top, "button", "✕", "border:0;background:#F1F3F8;color:#3A4560;border-radius:50%;width:36px;height:36px;font-size:16px");
  x.type = "button";
  x.addEventListener("click", closeSheet);
  buttons.forEach(b => {
    const c = b.cloneNode(true);       // pages open by data-page, so a copy works the same
    c.style.display = "";
    panel.appendChild(c);
  });
  sheet.addEventListener("click", e => { if (e.target === sheet) closeSheet(); });
  dash.appendChild(sheet);
}

function drawToday(hero) {
  let box = hero.querySelector(".ea-today");
  if (!box) {
    box = document.createElement("div");
    box.className = "ea-today";
    box.style.cssText = "position:relative;z-index:2;margin-top:8px";
    hero.appendChild(box);
  }
  box.innerHTML = "";
  const tag = hero.querySelector(".hero-tag");
  if (tag) {
    const d = new Date().toLocaleDateString("en-GB", { weekday: "short", day: "numeric", month: "short" });
    if (tag.textContent !== "TODAY · " + d.toUpperCase()) tag.textContent = "TODAY · " + d.toUpperCase();
  }
  if (!tData) {
    add(box, "p", "Loading today's work...", "margin:6px 0 0;color:#C8D0E4;font-size:12px");
    return;
  }
  const row = (icon, text, sub, btnText, onClick) => {
    const r = add(box, "div", "");
    r.className = "ea-today-row";
    add(r, "div", icon).className = "ea-ic";
    const t = add(r, "div", text);
    t.className = "ea-tx";
    if (sub) add(t, "small", sub);
    if (btnText) {
      const b = add(r, "button", btnText);
      b.type = "button";
      b.addEventListener("click", onClick);
    }
  };
  let any = false;
  if (tData.writing || tData.speaking) {
    any = true;
    const parts = [];
    if (tData.writing) parts.push(tData.writing + " Writing");
    if (tData.speaking) parts.push(tData.speaking + " Speaking");
    row("✍️", parts.join(" + ") + " to score", "Students are waiting for your feedback", "Score ›",
      () => openPage(tData.writing ? "teacherWriting" : "teacherSpeaking"));
  }
  if (tData.mockWriting) {
    any = true;
    row("📝", tData.mockWriting + " Mock Writing to score", "", "Open ›", () => openPage("teacherMock"));
  }
  if (tData.speakToday.length) {
    any = true;
    const first = tData.speakToday[0];
    row("🎥", tData.speakToday.length + " Mock Speaking today", "First at " + first.slotTime + " · " + (first.studentName || ""),
      "Join ›", () => openPage("teacherMock"));
  }
  if (tData.dueToday.length) {
    any = true;
    row("📋", "Homework due today", tData.dueToday.slice(0, 2).join(", "), "View ›", () => openPage("teacherManage"));
  }
  if (!any) row("🎉", "All caught up!", "Nothing waiting for you today.", "", null);
}

function drawStats(dash, list) {
  let s = dash.querySelector(".ea-stats");
  if (!s) {
    s = document.createElement("div");
    s.className = "ea-stats";
    const h = list.previousElementSibling && list.previousElementSibling.classList.contains("ea-tgrid")
      ? list.previousElementSibling : list;
    let head = h.previousElementSibling;
    while (head && !head.classList.contains("section-heading")) head = head.previousElementSibling;
    (head || h).before(s);
  }
  s.innerHTML = "";
  const v = k => tData ? String(tData[k] ?? "–") : "…";
  [["👥", v("students"), "Students"], ["✍️", tData ? String((tData.writing || 0) + (tData.speaking || 0) + (tData.mockWriting || 0)) : "…", "To score"],
   ["📈", tData && tData.avgBand != null ? tData.avgBand.toFixed(1) : (tData ? "–" : "…"), "Avg band"],
   ["🔥", v("week"), "This week"]].forEach(([ic, val, name]) => {
    const t = add(s, "div", "");
    t.className = "ea-stat";
    add(t, "b", val);
    add(t, "span", ic + " " + name);
  });
}

function drawTeacherHome() {
  const dash = $("teacherDashboard");
  if (!dash || !teacher) return;
  teacherStyle();
  setGreeting();
  const list = teacherList();
  if (!list) return;
  if (!list.classList.contains("ea-hidden")) list.classList.add("ea-hidden");

  let h = list.previousElementSibling;
  while (h && !h.classList.contains("section-heading")) h = h.previousElementSibling;
  if (h) { const t = h.querySelector("h2"); if (t && t.textContent !== "Menu") t.textContent = "Menu"; }

  let grid = dash.querySelector(".ea-tgrid");
  if (!grid) {
    grid = document.createElement("div");
    grid.className = "ea-tgrid";
    list.before(grid);
  }
  const groups = groupButtons(list);
  const all = T_GROUPS.slice();
  if (groups.more && groups.more.length) {
    all.push({ id: "more", icon: "➕", title: "More", sub: "Other tools", tint: "#F1F3F8", ink: "#3A4560" });
  }
  const toScore = tData ? (tData.writing || 0) + (tData.speaking || 0) + (tData.mockWriting || 0) : 0;
  const sig = all.map(g => g.id + ":" + (groups[g.id] || []).length).join(",") + "|" + (tData ? JSON.stringify(tData) : "");
  if (grid.dataset.sig === sig) return;
  grid.dataset.sig = sig;

  grid.innerHTML = "";
  all.forEach(g => {
    const n = (groups[g.id] || []).length;
    if (!n) return;
    const c = document.createElement("button");
    c.type = "button";
    c.className = "ea-tcard";
    c.style.background = g.tint;
    const ic = add(c, "span", g.icon);
    ic.className = "ea-ti";
    add(c, "strong", g.title).style.color = g.ink;
    add(c, "small", g.sub);
    if (g.id === "score" && toScore) add(c, "span", String(toScore)).className = "ea-tbadge";
    c.addEventListener("click", () => openGroup(g));
    grid.appendChild(c);
  });

  const hero = dash.querySelector(".hero-card");
  if (hero) drawToday(hero);
  drawStats(dash, list);
}

function teacherBatchIds() {
  return (Array.isArray(teacher.assignedBatches) ? teacher.assignedBatches : [])
    .map(x => typeof x === "string" ? x : x && x.id).filter(Boolean);
}

async function loadTeacherData() {
  const ids = teacherBatchIds();
  const today = localToday();
  const weekAgo = Date.now() - 7 * 864e5;
  const monthAgo = Date.now() - 30 * 864e5;
  const out = { students: 0, writing: 0, speaking: 0, mockWriting: 0, week: 0, avgBand: null, speakToday: [], dueToday: [] };
  const bands = [];

  await Promise.all(ids.map(async id => {
    try {
      const s = await getDocs(query(collection(db, "users"), where("role", "==", "student"), where("batchId", "==", id)));
      s.forEach(d => { if (d.data().status === "active") out.students++; });
    } catch (e) { /* ignore */ }
    try {
      const s = await getDocs(query(collection(db, "practiceAttempts"), where("batchId", "==", id)));
      s.forEach(d => {
        const a = d.data();
        const t = toMillis(a.submittedAt);
        if (t >= weekAgo) out.week++;
        if (a.status === "submitted" && a.skill === "writing") out.writing++;
        if (a.status === "submitted" && a.skill === "speaking") out.speaking++;
        if (t < monthAgo) return;
        if (a.status === "reviewed" && typeof a.score === "number") bands.push(a.score);
        else if (a.skill === "listening" || a.skill === "reading") {
          try {
            const j = JSON.parse(a.answerText || "{}");
            const b = bandFrom(Number(j.correct) || 0, Number(j.total) || 0, a.skill === "listening" ? "listening" : "academic");
            if (b != null) bands.push(b);
          } catch (e) { /* ignore */ }
        }
      });
    } catch (e) { /* ignore */ }
    try {
      const m = await getDocs(query(collection(db, "mockResults"), where("batchId", "==", id)));
      m.forEach(d => { const r = d.data(); if (r.stage === "done" && r.writing && r.writingBand == null) out.mockWriting++; });
    } catch (e) { /* ignore */ }
    try {
      const a = await getDocs(query(collection(db, "assignments"), where("batchId", "==", id)));
      a.forEach(d => { const x = d.data(); if (x.dueDate === today) out.dueToday.push(x.title || "Homework"); });
    } catch (e) { /* ignore */ }
  }));

  try {
    const sp = await getDocs(query(collection(db, "mockResults"), where("speakingExaminerId", "==", teacher.uid)));
    sp.forEach(d => {
      const r = d.data();
      if (r.speakingDate === today && r.speakingBand == null) out.speakToday.push({ slotTime: r.slotTime || "", studentName: r.studentName || "" });
    });
    out.speakToday.sort((a, b) => a.slotTime.localeCompare(b.slotTime));
  } catch (e) { /* ignore */ }

  out.avgBand = bands.length ? round(bands.reduce((s, b) => s + b, 0) / bands.length) : null;
  return out;
}

const teacherObserver = new MutationObserver(() => {
  if (teacher) drawTeacherHome();
});

async function refreshTeacher() {
  if (!teacher) return;
  try {
    tData = await loadTeacherData();
  } catch (e) {
    console.error("Teacher data error:", e);
  }
  drawTeacherHome();
}

onAuthStateChanged(auth, async user => {
  teacher = null;
  tData = null;
  closeSheet();
  if (!user) return;
  try {
    const snap = await getDoc(doc(db, "users", user.uid));
    const p = snap.exists() ? snap.data() : null;
    if (!p || p.role !== "teacher" || p.status !== "active") return;
    teacher = { ...p, uid: user.uid };
    const dash = $("teacherDashboard");
    if (dash) teacherObserver.observe(dash, { childList: true, subtree: true });
    drawTeacherHome();
    refreshTeacher();
  } catch (e) {
    console.error("Teacher home error:", e);
  }
});

// Opening a tool from the menu sheet closes the sheet;
// coming back Home refreshes the numbers.
document.addEventListener("click", event => {
  if (event.target.closest("#eaTeacherSheet [data-page]")) setTimeout(closeSheet, 0);
  if (teacher && (event.target.closest("#backBtn") || event.target.closest('[data-page="dashboard"]'))) {
    setTimeout(refreshTeacher, 300);
  }
}, true);


// =====================================================
// ADMIN: keep each batch's teacher names up to date
// (students see their teacher's name in My Profile)
// =====================================================
async function syncTeacherNames() {
  try {
    const [teachers, batches] = await Promise.all([
      getDocs(query(collection(db, "users"), where("role", "==", "teacher"))),
      getDocs(collection(db, "batches"))
    ]);
    const map = {};
    teachers.forEach(d => {
      const t = d.data();
      if (t.status === "blocked" || t.status === "inactive") return;
      (Array.isArray(t.assignedBatches) ? t.assignedBatches : []).forEach(x => {
        const id = typeof x === "string" ? x : x && x.id;
        if (!id) return;
        (map[id] = map[id] || {})[d.id] = t.name || t.email || "Teacher";
      });
    });
    const jobs = [];
    batches.forEach(d => {
      const want = map[d.id] || {};
      const have = d.data().teacherNames || {};
      if (JSON.stringify(want) !== JSON.stringify(have)) {
        jobs.push(updateRaw(doc(db, "batches", d.id), { teacherNames: want }));
      }
    });
    await Promise.all(jobs);
  } catch (e) {
    console.warn("Teacher name sync:", e);
  }
}

onAuthStateChanged(auth, async user => {
  if (!user) return;
  try {
    const snap = await getDoc(doc(db, "users", user.uid));
    const p = snap.exists() ? snap.data() : null;
    if (p && p.role === "admin") syncTeacherNames();
  } catch (e) { /* ignore */ }
});

// After the Admin saves a teacher's batches, sync again
document.addEventListener("click", event => {
  const b = event.target.closest("button");
  if (b && /Save Batch Assignments/i.test(b.textContent || "")) setTimeout(syncTeacherNames, 2500);
}, true);

// =====================================================
// PHONE BACK BUTTON
// - Back on a page (Listening, Profile, …) returns to the
//   dashboard instead of closing the app / Chrome tab.
// - Back while a menu sheet or pop-up is open closes it.
// - Back during a running test asks first.
// - On the dashboard: "Press back again to exit".
// =====================================================

(function () {
  const content = () => $("contentSection");
  const onPage = () => { const c = content(); return !!c && !c.classList.contains("hidden"); };
  const loggedIn = () => !!auth.currentUser;
  let skipNext = false;
  let exitArmed = 0;

  function push(tag) {
    try { history.pushState({ ea: tag }, ""); } catch (e) { /* ignore */ }
  }

  // Keep one "page" step in the history while a page is open
  function sync() {
    const st = history.state && history.state.ea;
    if (onPage() && st !== "page") push("page");
    else if (!onPage() && st === "page") { skipNext = true; history.back(); }
  }

  function toast(text) {
    const t = document.createElement("div");
    t.textContent = text;
    t.style.cssText = "position:fixed;left:50%;bottom:96px;transform:translateX(-50%);z-index:10001;padding:10px 16px;" +
      "border-radius:20px;background:#111A30;color:#fff;font-size:13px;font-weight:bold;box-shadow:0 6px 18px rgba(0,0,0,.3)";
    document.body.appendChild(t);
    setTimeout(() => t.remove(), 1800);
  }

  // Pop-ups that Back should close (menu sheet, notice, report form…)
  function closeTopLayer() {
    const sheet = $("eaTeacherSheet");
    if (sheet) { sheet.remove(); return true; }
    const layers = [...document.body.children].filter(el => {
      if (el.id === "eaBugBtn") return false;
      const cs = getComputedStyle(el);
      return cs.position === "fixed" && Number(cs.zIndex) >= 9000 && el.offsetWidth > window.innerWidth * 0.8 &&
        el.offsetHeight > window.innerHeight * 0.5;
    });
    const top = layers[layers.length - 1];
    if (top) { top.remove(); return true; }
    return false;
  }

  function testRunning() {
    const page = $("pageContent");
    if (!page) return false;
    return /⏱\s*\d+:\d\d/.test(page.textContent || "");
  }

  window.addEventListener("popstate", () => {
    if (skipNext) { skipNext = false; return; }
    if (!loggedIn()) return;

    if (closeTopLayer()) { push(onPage() ? "page" : "home"); return; }

    if (onPage()) {
      if (testRunning() && !confirm("Leave this test? The timer keeps running and your answers stay saved on this phone.")) {
        push("page");
        return;
      }
      const back = $("backBtn");
      if (back) back.click();
      return;
    }

    // On the dashboard
    if (Date.now() - exitArmed < 2000) { history.back(); return; }   // second Back → leave
    exitArmed = Date.now();
    toast("Press back again to exit");
    push("home");
  });

  // Start with a "home" step so the first Back stays in the app
  function arm() {
    if (!loggedIn()) return;
    const st = history.state && history.state.ea;
    if (!st) push("home");
  }

  const obs = new MutationObserver(() => { if (loggedIn()) sync(); });
  function watch() {
    const c = content();
    if (c) obs.observe(c, { attributes: true, attributeFilter: ["class"] });
    else setTimeout(watch, 500);
  }
  watch();
  onAuthStateChanged(auth, user => { if (user) setTimeout(arm, 300); });
})();
