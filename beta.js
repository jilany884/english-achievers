// =====================================================
// ENGLISH ACHIEVERS – PROBLEM REPORTS
// - "Help & report a problem" in Profile (students, teachers):
//   write what went wrong and add a screenshot if you like.
//   The page, phone and time are saved automatically.
//   window.eaReportProblem() opens it.
// - Admin: "Problem reports" page – see every report, mark it
//   Fixed / Open, delete.
// SHOW_BETA = true brings back the BETA badge and the small
// "Report" button on every page (for a testing period).
// =====================================================

import {
  auth, db, doc, getDoc, getDocs, setDoc, updateDoc, deleteDoc,
  collection, serverTimestamp, onAuthStateChanged
} from "./firebase.js";

const SHOW_BETA = false;
const VERSION = "Version 1.4";
window.eaAppVersion = VERSION;

const $ = id => document.getElementById(id);
const CARD = "padding:14px;border:1px solid #E1E6EF;border-radius:12px;margin:10px 0;background:#fff;color:#17233B";
const BTN = "padding:12px 14px;background:#1746a2;color:white;border:0;border-radius:8px;font-weight:bold";
const GREY_BTN = "padding:10px 12px;background:#E8EDFF;color:#344A9A;border:0;border-radius:8px;font-weight:bold";
const DANGER_BTN = "padding:10px 12px;background:#FDECEC;color:#C0392B;border:0;border-radius:8px;font-weight:bold";
const MUTED = "color:#65718A;font-size:13px";

let profile = null;

function add(parent, tag, text, style = "") {
  const el = document.createElement(tag);
  el.textContent = text ?? "";
  if (style) el.style.cssText = style;
  parent.appendChild(el);
  return el;
}

function toMillis(v) {
  if (!v) return 0;
  if (typeof v.toMillis === "function") return v.toMillis();
  if (v.seconds) return v.seconds * 1000;
  const t = new Date(v).getTime();
  return isNaN(t) ? 0 : t;
}

// Raw write, so the activity log does not copy the screenshot
let rawFirestore = null;
async function writeRaw(ref, data) {
  try {
    if (!rawFirestore) rawFirestore = await import("https://www.gstatic.com/firebasejs/13.5.1/firebase-firestore.js");
    await rawFirestore.setDoc(ref, data);
  } catch (error) {
    if (error && error.code === "permission-denied") throw error;
    await setDoc(ref, data);
  }
}

// ---------- BETA badge
function addBadge() {
  if (!SHOW_BETA || $("eaBetaBadge")) return;
  const name = document.querySelector(".topbar .brand h2");
  if (!name) return;
  const b = document.createElement("span");
  b.id = "eaBetaBadge";
  b.textContent = "BETA";
  b.title = VERSION;
  b.style.cssText = "display:inline-block;margin-left:8px;padding:2px 8px;border-radius:10px;" +
    "background:#C9A45C;color:#111A30;font-size:11px;font-weight:bold;letter-spacing:1px;vertical-align:middle";
  name.appendChild(b);
}

// ---------- Report button
function pageName() {
  const h = document.querySelector("#contentSection:not(.hidden) #pageContent h2, #contentSection:not(.hidden) #pageContent h3");
  if (h && h.textContent.trim()) return h.textContent.trim().slice(0, 80);
  const dash = ["adminDashboard", "teacherDashboard", "studentDashboard", "dashboardSection"]
    .find(id => $(id) && !$(id).classList.contains("hidden") && $(id).offsetParent !== null);
  const names = { adminDashboard: "Admin home", teacherDashboard: "Teacher home", studentDashboard: "Student home", dashboardSection: "Home" };
  return dash ? names[dash] : "Home";
}

function deviceInfo() {
  return (navigator.userAgent || "").slice(0, 300) + " · screen " + screen.width + "×" + screen.height;
}

function addReportButton() {
  if (!SHOW_BETA || $("eaBugBtn")) return;
  const b = document.createElement("button");
  b.id = "eaBugBtn";
  b.type = "button";
  // Small "Report" pill in the bottom-right corner, out of the way of the page
  b.innerHTML = '<svg xmlns="http://www.w3.org/2000/svg" width="15" height="15" viewBox="0 0 24 24" fill="none" ' +
    'stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' +
    '<rect x="8" y="6" width="8" height="14" rx="4"/><path d="M12 20v-9M3 13h5M16 13h5M4 7l4 2M20 7l-4 2M4 19l4-2M20 19l-4-2"/></svg>';
  b.appendChild(document.createTextNode("Report"));
  b.title = "Report a problem";
  b.setAttribute("aria-label", "Report a problem");
  b.style.cssText = "position:fixed;right:12px;bottom:84px;z-index:60;height:32px;padding:0 12px;border-radius:16px;" +
    "border:1px solid #F3C4CC;background:#FFFFFF;color:#C8102E;font:inherit;font-size:12px;font-weight:bold;" +
    "align-items:center;gap:6px;cursor:pointer;box-shadow:0 3px 10px rgba(17,26,48,.10);display:none";
  b.addEventListener("click", openReport);
  document.body.appendChild(b);
}

function showButton(on) {
  const b = $("eaBugBtn");
  if (b) b.style.display = on ? "inline-flex" : "none";
}

const isPicture = v => typeof v === "string" && /^data:image\/(jpeg|png|webp);base64,[A-Za-z0-9+/=]+$/.test(v);

async function shrinkImage(file) {
  const url = await new Promise((resolve, reject) => {
    const r = new FileReader();
    r.onload = () => resolve(String(r.result));
    r.onerror = () => reject(new Error("Could not read the picture."));
    r.readAsDataURL(file);
  });
  const img = await new Promise((resolve, reject) => {
    const i = new Image();
    i.onload = () => resolve(i);
    i.onerror = () => reject(new Error("This picture could not be opened."));
    i.src = url;
  });
  const scale = Math.min(1, 1100 / Math.max(img.width, img.height));
  const c = document.createElement("canvas");
  c.width = Math.round(img.width * scale);
  c.height = Math.round(img.height * scale);
  const ctx = c.getContext("2d");
  ctx.fillStyle = "#fff";
  ctx.fillRect(0, 0, c.width, c.height);
  ctx.drawImage(img, 0, 0, c.width, c.height);
  let q = 0.75, out = c.toDataURL("image/jpeg", q);
  while (out.length > 600000 && q > 0.3) { q -= 0.15; out = c.toDataURL("image/jpeg", q); }
  return out;
}

function openReport(fromPage) {
  if (!profile) { alert("Please login first."); return; }
  const where = typeof fromPage === "string" ? fromPage : pageName();

  const layer = document.createElement("div");
  layer.style.cssText = "position:fixed;inset:0;z-index:10000;background:rgba(10,15,30,.6);display:flex;" +
    "align-items:flex-end;justify-content:center";
  const sheet = add(layer, "div", "", "width:100%;max-width:560px;max-height:92vh;overflow:auto;background:#fff;" +
    "color:#17233B;border-radius:18px 18px 0 0;padding:18px 16px 24px;box-sizing:border-box");
  add(sheet, "h3", "Report a problem", "margin:0 0 4px");
  add(sheet, "p", typeof fromPage === "string"
    ? "Tell us what went wrong and on which page."
    : "Tell us what went wrong. Page: " + where, MUTED + ";margin:0 0 12px");

  const type = document.createElement("select");
  type.style.cssText = "width:100%;box-sizing:border-box;padding:12px;margin:0 0 10px";
  [["bug", "Something does not work (bug)"], ["design", "Looks wrong / hard to use"],
   ["content", "Wrong question or answer"], ["idea", "Idea / suggestion"]].forEach(([v, t]) => {
    const o = document.createElement("option"); o.value = v; o.textContent = t; type.appendChild(o);
  });
  sheet.appendChild(type);

  const text = document.createElement("textarea");
  text.rows = 5;
  text.maxLength = 2000;
  text.placeholder = "Which page? What happened? What did you expect? (Bangla or English is fine)";
  text.dataset.betaReport = "1";
  text.style.cssText = "width:100%;box-sizing:border-box;padding:12px;margin:0 0 10px;font-size:15px";
  sheet.appendChild(text);

  const file = document.createElement("input");
  file.type = "file";
  file.accept = "image/*";
  file.style.display = "none";
  sheet.appendChild(file);
  const pick = add(sheet, "button", "📷 Add a screenshot (optional)", GREY_BTN + ";width:100%");
  pick.type = "button";
  const preview = add(sheet, "div", "", "margin:8px 0");
  let shot = "";
  pick.addEventListener("click", () => file.click());
  file.addEventListener("change", async () => {
    const f = file.files && file.files[0];
    if (!f) return;
    try {
      shot = await shrinkImage(f);
      preview.innerHTML = "";
      const img = add(preview, "img", "", "max-width:100%;max-height:200px;border:1px solid #E1E6EF;border-radius:8px");
      img.src = shot;
      pick.textContent = "📷 Change screenshot";
    } catch (e) { alert(e.message); }
  });

  const row = add(sheet, "div", "", "display:flex;gap:8px;margin-top:8px");
  const cancel = add(row, "button", "Cancel", GREY_BTN + ";flex:1");
  cancel.type = "button";
  const send = add(row, "button", "Send report", BTN + ";flex:2");
  send.type = "button";
  const msg = add(sheet, "p", "", "font-size:13px;margin:8px 0 0");

  cancel.addEventListener("click", () => layer.remove());
  layer.addEventListener("click", e => { if (e.target === layer) layer.remove(); });

  send.addEventListener("click", async () => {
    if (text.value.trim().length < 5) { msg.style.color = "#C0392B"; msg.textContent = "Please write a few words."; return; }
    send.disabled = true;
    send.textContent = "Sending...";
    try {
      await writeRaw(doc(collection(db, "betaReports")), {
        reporterId: auth.currentUser.uid,
        reporterName: profile.name || profile.email || "User",
        reporterRole: profile.role || "",
        type: type.value,
        message: text.value.trim(),
        page: where,
        device: deviceInfo(),
        version: VERSION,
        screenshot: shot || "",
        status: "open",
        createdAt: serverTimestamp()
      });
      sheet.innerHTML = "";
      add(sheet, "div", "✅", "font-size:44px;text-align:center");
      add(sheet, "h3", "Thank you!", "text-align:center;margin:8px 0");
      add(sheet, "p", "Your report was sent to the Admin.", MUTED + ";text-align:center");
      const ok = add(sheet, "button", "Close", BTN + ";width:100%;margin-top:12px");
      ok.type = "button";
      ok.addEventListener("click", () => layer.remove());
    } catch (e) {
      msg.style.color = "#C0392B";
      msg.textContent = "Could not send: " + e.message;
      send.disabled = false;
      send.textContent = "Send report";
    }
  });

  document.body.appendChild(layer);
  setTimeout(() => text.focus(), 100);
}

// ---------- Admin page
const TYPE_TEXT = { bug: "🐞 Bug", design: "🎨 Design", content: "📄 Content", idea: "💡 Idea" };

function showContent() {
  ["authSection", "pendingSection", "restrictedSection", "dashboardSection"].forEach(id => {
    const el = $(id);
    if (el) el.classList.add("hidden");
  });
  const c = $("contentSection");
  if (c) c.classList.remove("hidden");
  window.scrollTo(0, 0);
}

async function renderAdminReports(filter = "open") {
  const content = $("pageContent");
  content.innerHTML = "";
  const wrap = add(content, "div", "", "padding:5px");
  add(wrap, "h2", "Problem reports");
  add(wrap, "p", "Problems and ideas sent by students and teachers. " + VERSION, MUTED);
  const tabs = add(wrap, "div", "", "display:flex;gap:8px;margin:12px 0");
  const list = add(wrap, "div", "", "");
  list.textContent = "Loading...";

  let items = [];
  try {
    const snap = await getDocs(collection(db, "betaReports"));
    snap.forEach(d => items.push({ id: d.id, ...d.data() }));
  } catch (e) {
    list.textContent = "Unable to load: " + e.message;
    return;
  }
  items.sort((a, b) => toMillis(b.createdAt) - toMillis(a.createdAt));

  [["open", "Open"], ["fixed", "Fixed"], ["all", "All"]].forEach(([v, t]) => {
    const n = v === "all" ? items.length : items.filter(i => (i.status || "open") === v).length;
    const b = add(tabs, "button", t + " (" + n + ")", (v === filter ? BTN : GREY_BTN) + ";flex:1");
    b.type = "button";
    b.addEventListener("click", () => renderAdminReports(v));
  });

  list.innerHTML = "";
  const shown = items.filter(i => filter === "all" || (i.status || "open") === filter);
  if (!shown.length) { add(list, "p", filter === "open" ? "🎉 No open reports." : "Nothing here.", MUTED); return; }

  shown.forEach(r => {
    const card = add(list, "div", "", CARD);
    const top = add(card, "div", "", "display:flex;justify-content:space-between;gap:8px;flex-wrap:wrap");
    add(top, "strong", TYPE_TEXT[r.type] || "Report");
    add(top, "span", r.status === "fixed" ? "✅ Fixed" : "🟠 Open",
      "font-size:12px;font-weight:bold;color:" + (r.status === "fixed" ? "#16865B" : "#B0421F"));
    add(card, "p", r.message || "", "white-space:pre-wrap;line-height:1.6;margin:8px 0");
    add(card, "p", "👤 " + (r.reporterName || "") + " (" + (r.reporterRole || "") + ")  ·  📍 " + (r.page || "") +
      "  ·  🕑 " + (toMillis(r.createdAt) ? new Date(toMillis(r.createdAt)).toLocaleString() : ""), MUTED);
    add(card, "p", "📱 " + (r.device || ""), "color:#8A93A8;font-size:12px;word-break:break-all");
    // Only a real picture is shown, so a bad report cannot run code on the admin's phone
    if (isPicture(r.screenshot)) {
      const img = add(card, "img", "", "max-width:100%;max-height:260px;border:1px solid #E1E6EF;border-radius:8px;cursor:zoom-in;display:block;margin:6px 0");
      img.src = r.screenshot;
      img.addEventListener("click", () => {
        const w = window.open();
        if (!w) return;
        const big = w.document.createElement("img");
        big.src = r.screenshot;
        big.style.maxWidth = "100%";
        w.document.body.appendChild(big);
      });
    }
    const btns = add(card, "div", "", "display:flex;gap:8px;margin-top:8px");
    const toggle = add(btns, "button", r.status === "fixed" ? "↩ Mark open" : "✅ Mark fixed", GREY_BTN);
    toggle.type = "button";
    toggle.addEventListener("click", async () => {
      try {
        await updateDoc(doc(db, "betaReports", r.id), { status: r.status === "fixed" ? "open" : "fixed" });
        renderAdminReports(filter);
      } catch (e) { alert(e.message); }
    });
    const del = add(btns, "button", "🗑 Delete", DANGER_BTN);
    del.type = "button";
    del.addEventListener("click", async () => {
      if (!(await eaConfirm("Delete this report?"))) return;
      try { await deleteDoc(doc(db, "betaReports", r.id)); renderAdminReports(filter); } catch (e) { alert(e.message); }
    });
  });
}

function addAdminButton() {
  const anchor = document.querySelector('#adminDashboard [data-page="adminTestResults"]');
  if (anchor && !document.querySelector('[data-page="adminBugs"]')) {
    const b = document.createElement("button");
    b.className = "tool-item";
    b.dataset.page = "adminBugs";
    b.innerHTML = "<span>Problem reports</span> ›";
    anchor.before(b);
  }
}

// ---------- start
window.eaReportProblem = () => openReport("Sent from Profile");
{
  addBadge();
  addReportButton();
  addAdminButton();

  onAuthStateChanged(auth, async user => {
    profile = null;
    showButton(false);
    if (!user) return;
    addAdminButton();
    try {
      const snap = await getDoc(doc(db, "users", user.uid));
      if (snap.exists() && auth.currentUser && auth.currentUser.uid === user.uid) {
        profile = { ...snap.data(), uid: user.uid };
        showButton(true);
      }
    } catch (e) {
      console.error("Beta profile error:", e);
    }
  });

  document.addEventListener("click", event => {
    const button = event.target.closest("[data-page]");
    if (!button || button.dataset.page !== "adminBugs") return;
    if (!profile || profile.role !== "admin" || profile.status !== "active") return;
    event.preventDefault();
    event.stopImmediatePropagation();
    showContent();
    renderAdminReports("open");
  }, true);
}
