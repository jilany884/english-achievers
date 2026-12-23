// =====================================================
// NOTIFICATIONS
// - Bell in the header for everyone, with a red count
// - List of the last 30 days (notifications/{id}, uid = me)
// - "Turn on phone notifications": saves this phone's push
//   token in pushTokens/{token}. The messages themselves are
//   made and sent by the GitHub job (notify-job/send.mjs)
//   every few minutes.
// - Tapping a notification opens the right page
// - Admin: Notification settings (VAPID key, job status, test)
// =====================================================

import {
  app, auth, db, doc, getDoc, getDocs, setDoc, updateDoc, deleteDoc, collection, query, where,
  serverTimestamp, onSnapshot, onAuthStateChanged
} from "./firebase.js";
import { emptyCard } from "./ea-premium.js";

const $ = id => document.getElementById(id);
const MSG_CDN = "https://www.gstatic.com/firebasejs/13.5.1/firebase-messaging.js";
let me = null;
let items = [];
let stopWatch = null;
let vapidKey = "";

function ms(v) {
  if (!v) return 0;
  if (typeof v.toMillis === "function") return v.toMillis();
  if (v.seconds) return v.seconds * 1000;
  const t = new Date(v).getTime();
  return isNaN(t) ? 0 : t;
}
function ago(t) {
  if (!t) return "";
  const m = Math.round((Date.now() - t) / 60000);
  if (m < 1) return "just now";
  if (m < 60) return m + " min ago";
  const h = Math.round(m / 60);
  if (h < 24) return h + " h ago";
  const d = Math.round(h / 24);
  return d === 1 ? "yesterday" : d + " days ago";
}
// the phone message starts with an emoji; inside the app the icon box shows it already
const plainTitle = t => String(t || "English Achievers").replace(/^(\p{Extended_Pictographic}|\u200D|\uFE0F|\s)+/u, "") || "English Achievers";
function add(parent, tag, text, cls) {
  const el = document.createElement(tag);
  if (text != null) el.textContent = text;
  if (cls) el.className = cls;
  parent.appendChild(el);
  return el;
}

const BELL = '<svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M6 8a6 6 0 0 1 12 0c0 7 3 9 3 9H3s3-2 3-9"/><path d="M10.3 21a1.9 1.9 0 0 0 3.4 0"/></svg>';
const KIND_IC = { cert: "🎓", homework: "📋", due: "⏰", class: "🎥", cancel: "❌", feedback: "✅", mock: "📝", notice: "📢", submit: "📥", student: "🧑‍🎓",
  report: "⚠️", request: "🗓️", video: "🎬", summary: "📊", test: "🔔", payment: "💳" };

const CSS = `
.nt-bell{position:relative;flex:none;margin-left:auto;margin-right:8px;width:44px;height:44px;border-radius:12px;border:1px solid rgba(255,255,255,.22);
  background:rgba(255,255,255,.1);color:#fff;display:grid;place-items:center;cursor:pointer;-webkit-tap-highlight-color:transparent}
@media (max-width:440px){
  .nt-bell{width:40px;height:40px;margin-right:6px}
  .topbar #logoutBtn.nt-small{font-size:0!important;width:40px;height:40px;min-width:0!important;padding:0!important;margin:0!important;display:flex!important;align-items:center;justify-content:center;align-self:center;line-height:0!important}
  .topbar #logoutBtn.nt-small .nt-out{display:block}
}
.topbar #logoutBtn .nt-out{display:none;line-height:0}
.nt-bell em{position:absolute;top:-5px;right:-5px;min-width:20px;height:20px;padding:0 5px;border-radius:10px;background:#C8102E;color:#fff;
  font-size:11px;font-style:normal;font-weight:800;line-height:20px;text-align:center;box-sizing:border-box;border:2px solid #1A2270}
.nt-shade{position:fixed;inset:0;z-index:9400;background:rgba(16,23,58,.35);display:flex;justify-content:flex-end}
.nt-panel{width:100%;max-width:420px;height:100%;background:#F5F6FB;display:flex;flex-direction:column;box-shadow:-12px 0 40px rgba(16,23,58,.25);
  animation:ntIn .2s ease-out}
@keyframes ntIn{from{transform:translateX(40px);opacity:.4}to{transform:none;opacity:1}}
.nt-head{display:flex;align-items:center;gap:10px;padding:16px;background:#1A2270;color:#fff}
.nt-head h3{margin:0;font-size:18px;flex:1}
.nt-head button{border:0;background:rgba(255,255,255,.14);color:#fff;border-radius:10px;padding:8px 12px;font-weight:700;font-size:13px;cursor:pointer}
.nt-push{margin:12px 12px 0;padding:14px;border-radius:16px;background:#fff;border:1px solid #E5E8F2;display:flex;gap:12px;align-items:center}
.nt-push b{display:block;font-size:14px;color:#10173A}
.nt-push small{display:block;font-size:12px;color:#5A6482;margin-top:2px;line-height:1.4}
.nt-push button{flex:none;border:0;border-radius:12px;padding:10px 12px;background:#C8102E;color:#fff;font-weight:800;font-size:13px;cursor:pointer}
.nt-push.ok{background:#E9F6EF;border-color:#CBE9D8}
.nt-list{flex:1;overflow:auto;padding:8px 12px 90px}
.nt-item{width:100%;display:flex;gap:12px;align-items:flex-start;text-align:left;border:0;background:#fff;border-radius:14px;padding:12px;margin:8px 0;
  box-shadow:0 2px 8px rgba(26,34,112,.05);cursor:pointer;color:#10173A;font:inherit;position:relative}
.nt-item.new{background:#EEF0FC}
.nt-item.new::after{content:"";position:absolute;top:14px;right:12px;width:9px;height:9px;border-radius:50%;background:#C8102E}
.nt-ic{width:40px;height:40px;flex:none;border-radius:12px;background:#ECEEFB;display:grid;place-items:center;font-size:19px}
.nt-t{min-width:0;flex:1;padding-right:12px}
.nt-t b{display:block;font-size:14px;line-height:1.3}
.nt-t span{display:block;font-size:13px;color:#3A4560;margin-top:2px;line-height:1.4}
.nt-t small{display:block;font-size:12.5px;color:#8A92AD;margin-top:4px}
.nt-empty{text-align:center;color:#5A6482;padding:40px 10px;font-size:14px}
.nt-toast{position:fixed;left:12px;right:12px;top:12px;z-index:9600;max-width:440px;margin:0 auto;background:#1A2270;color:#fff;border-radius:16px;
  padding:12px 14px;box-shadow:0 12px 30px rgba(16,23,58,.35);display:flex;gap:10px;align-items:center;animation:ntIn .2s ease-out;cursor:pointer}
.nt-ask{position:fixed;left:14px;right:14px;bottom:calc(104px + env(safe-area-inset-bottom,0px));z-index:9300;max-width:430px;margin:0 auto;background:#fff;color:#141C5E;
  border-radius:24px;padding:18px;box-shadow:0 16px 44px rgba(12,18,56,.38);display:grid;grid-template-columns:auto 1fr;gap:4px 14px;box-sizing:border-box}
.nt-aic{width:48px;height:48px;border-radius:16px;background:#E6E9FA;color:#2B3190;display:grid;place-items:center}
.nt-at b{display:block;font-size:17px;line-height:1.3;color:#141C5E}
.nt-at span{display:block;font-size:14.5px;line-height:1.45;color:#56608A;margin-top:3px}
.nt-ab{grid-column:1/-1;display:grid;grid-template-columns:1fr 1fr;gap:10px;margin-top:12px}
.nt-ab button{min-height:48px;margin:0;border:0;border-radius:15px;background:#EEF1FB;color:#141C5E;font:inherit;font-weight:700;font-size:15.5px;cursor:pointer}
.nt-ab button.go{background:#C41E30;color:#fff}
.nt-toast b{display:block;font-size:14px}
.nt-toast span{display:block;font-size:12.5px;color:#C9CEF0}
`;
function css() {
  if ($("ntCss")) return;
  const s = document.createElement("style");
  s.id = "ntCss";
  s.textContent = CSS;
  document.head.appendChild(s);
}

// =====================================
// BELL
// =====================================

function bell() {
  const bar = document.querySelector(".topbar");
  const out = $("logoutBtn");
  if (!bar || !out) return null;
  let b = $("ntBell");
  if (!b) {
    css();
    b = document.createElement("button");
    b.id = "ntBell";
    b.type = "button";
    b.className = "nt-bell";
    b.setAttribute("aria-label", "Notifications");
    b.innerHTML = BELL;
    out.before(b);
    b.addEventListener("click", openPanel);
  }
  {
    // small phones: Logout becomes an icon, so the logo, BETA, bell and Logout fit in one row.
    // Checked every time: logging out rewrites the button's text and took the icon away
    // (an empty box on the next login).
    if (!out.querySelector(".nt-out")) {
      const ic = document.createElement("span");
      ic.className = "nt-out";
      ic.setAttribute("aria-hidden", "true");
      ic.innerHTML = '<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4"/><path d="m16 17 5-5-5-5"/><path d="M21 12H9"/></svg>';
      out.appendChild(ic);
      out.classList.add("nt-small");
      out.setAttribute("aria-label", "Logout");
    }
  }
  return b;
}
function drawCount() {
  const b = bell();
  if (!b) return;
  b.style.display = me ? "" : "none";
  const n = items.filter(x => !x.read).length;
  let em = b.querySelector("em");
  if (!n) { if (em) em.remove(); return; }
  if (!em) em = add(b, "em");
  em.textContent = n > 99 ? "99+" : String(n);
}

// Only UNREAD notifications are watched (for the red number and the pop-up).
// The full list is read once when the bell is opened – far fewer reads.
let unread = [];
let listLoaded = false;
function watch(uid) {
  if (stopWatch) { stopWatch(); stopWatch = null; }
  try {
    let first = true;
    stopWatch = onSnapshot(query(collection(db, "notifications"), where("uid", "==", uid), where("read", "==", false)), snap => {
      const old = new Set(unread.map(x => x.id));
      unread = [];
      snap.forEach(d => unread.push({ id: d.id, ...d.data() }));
      unread.sort((a, b) => ms(b.createdAt) - ms(a.createdAt));
      // keep the opened list in step: add new ones, mark the rest
      if (listLoaded) {
        const have = new Map(items.map(x => [x.id, x]));
        unread.forEach(u => { if (!have.has(u.id)) items.unshift(u); });
        const ids = new Set(unread.map(u => u.id));
        items.forEach(x => { if (!x.read && !ids.has(x.id)) x.read = true; });
      } else items = unread.slice();
      drawCount();
      const fresh = unread.filter(x => !old.has(x.id) && Date.now() - ms(x.createdAt) < 10 * 60000);
      if (!first && fresh.length && document.visibilityState === "visible") toast(fresh[0]);
      first = false;
      if ($("ntShade")) drawList();
    }, () => { /* no permission yet → no bell count */ });
  } catch (e) { /* ignore */ }
}

async function loadAll() {
  if (listLoaded || !me) return;
  try {
    const snap = await getDocs(query(collection(db, "notifications"), where("uid", "==", me.uid)));
    const all = [];
    snap.forEach(d => all.push({ id: d.id, ...d.data() }));
    const ids = new Set(unread.map(u => u.id));
    all.forEach(x => { if (ids.has(x.id)) x.read = false; });
    all.sort((a, b) => ms(b.createdAt) - ms(a.createdAt));
    items = all;
    listLoaded = true;
    drawCount();
    if ($("ntShade")) drawList();
  } catch (e) { /* keep the unread list */ }
}

// =====================================
// PANEL
// =====================================

function openPanel() {
  css();
  closePanel();
  const shade = add(document.body, "div", null, "nt-shade");
  shade.id = "ntShade";
  const p = add(shade, "div", null, "nt-panel");
  p.setAttribute("role", "dialog");
  p.setAttribute("aria-label", "Notifications");
  const h = add(p, "div", null, "nt-head");
  add(h, "h3", "Notifications");
  const all = add(h, "button", "Mark all read");
  all.type = "button";
  all.addEventListener("click", markAll);
  const x = add(h, "button", "✕");
  x.type = "button";
  x.setAttribute("aria-label", "Close");
  x.addEventListener("click", closePanel);
  add(p, "div", null, "nt-pushwrap").id = "ntPushWrap";
  add(p, "div", null, "nt-list").id = "ntList";
  shade.addEventListener("click", e => { if (e.target === shade) closePanel(); });
  drawPush();
  drawList();
  loadAll();
}
function closePanel() { const s = $("ntShade"); if (s) s.remove(); }

function drawList() {
  const box = $("ntList");
  if (!box) return;
  box.innerHTML = "";
  if (!items.length && !listLoaded) { add(box, "div", "Loading…", "nt-empty"); return; }
  if (!items.length) {
    emptyCard(box, { icon: "megaphone", title: "No notifications yet", text: "New homework, scores, classes and notices will show here." });
    return;
  }
  items.slice(0, 60).forEach(n => {
    const b = add(box, "button", null, "nt-item" + (n.read ? "" : " new"));
    b.type = "button";
    add(b, "div", KIND_IC[n.kind] || "🔔", "nt-ic");
    const t = add(b, "div", null, "nt-t");
    add(t, "b", plainTitle(n.title));
    if (n.body) add(t, "span", n.body);
    add(t, "small", ago(ms(n.createdAt)));
    b.addEventListener("click", () => { markRead(n); closePanel(); go(n.page); });
  });
}

async function markRead(n) {
  if (n.read) return;
  n.read = true;
  drawCount();
  try { await updateDoc(doc(db, "notifications", n.id), { read: true }); } catch (e) { /* ignore */ }
}
async function markAll() {
  const list = items.filter(x => !x.read);
  list.forEach(x => { x.read = true; });
  drawCount();
  drawList();
  await Promise.all(list.map(x => updateDoc(doc(db, "notifications", x.id), { read: true }).catch(() => {})));
}

function toast(n) {
  css();
  const old = $("ntToast");
  if (old) old.remove();
  const t = add(document.body, "div", null, "nt-toast");
  t.id = "ntToast";
  add(t, "div", KIND_IC[n.kind] || "🔔").style.fontSize = "22px";
  const c = add(t, "div");
  add(c, "b", plainTitle(n.title));
  if (n.body) add(c, "span", n.body);
  t.addEventListener("click", () => { t.remove(); markRead(n); go(n.page); });
  setTimeout(() => t.remove(), 6000);
}

// Open a page by its name (the same names the buttons use)
function go(page) {
  if (!page || page === "dashboard") {
    const h = document.querySelector('#bottomNav [data-page="dashboard"]');
    if (h) h.click();
    return;
  }
  const b = document.querySelector('#bottomNav [data-page="' + page + '"]') ||
    document.querySelector('.dashboard-panel:not(.hidden) [data-page="' + page + '"]') ||
    document.querySelector('[data-page="' + page + '"]');
  if (b) b.click();
}

// =====================================
// PHONE (PUSH) NOTIFICATIONS
// =====================================

const pushOk = () => "Notification" in window && "serviceWorker" in navigator && "PushManager" in window;
const isIos = () => /iphone|ipad|ipod/i.test(navigator.userAgent);
const standalone = () => window.matchMedia("(display-mode: standalone)").matches || navigator.standalone;

async function loadKey() {
  if (vapidKey) return vapidKey;
  try { const s = await getDoc(doc(db, "appSettings", "notify")); vapidKey = s.exists() ? (s.data().vapidKey || "") : ""; } catch (e) { vapidKey = ""; }
  return vapidKey;
}

async function drawPush() {
  const w = $("ntPushWrap");
  if (!w) return;
  w.innerHTML = "";
  const card = add(w, "div", null, "nt-push");
  const t = add(card, "div");
  t.style.flex = "1";
  if (window.eaNative && window.eaNative.isNative) {          // Android app
    const st = await window.eaNative.pushState();
    if (st === "granted" && localStorage.getItem("eaPushOn") === "1") {
      card.classList.add("ok");
      add(t, "b", "✅ Phone notifications are on");
      add(t, "small", "You will get a message for classes, homework, scores and notices.");
      return;
    }
    add(t, "b", st === "denied" ? "Notifications are blocked" : "Get phone notifications");
    add(t, "small", st === "denied"
      ? "Turn them on in phone Settings → Apps → English Achievers → Notifications."
      : "Class reminders, new homework, scores and notices – even when the app is closed.");
    if (st === "denied") return;
    const on = add(card, "button", "Turn on");
    on.type = "button";
    on.addEventListener("click", async () => {
      on.disabled = true;
      on.textContent = "…";
      const r = await enablePush(true);
      if (r !== true) { on.disabled = false; on.textContent = "Turn on"; t.querySelector("small").textContent = r; }
      else drawPush();
    });
    return;
  }
  if (!pushOk()) {
    add(t, "b", "Phone notifications");
    add(t, "small", isIos() && !standalone()
      ? "On iPhone: tap Share → Add to Home Screen, open the app from there, then turn notifications on."
      : "This browser cannot show phone notifications. You will still see them here.");
    return;
  }
  if (Notification.permission === "granted" && localStorage.getItem("eaPushOn") === "1") {
    card.classList.add("ok");
    add(t, "b", "✅ Phone notifications are on");
    add(t, "small", "You will get a message for classes, homework, scores and notices.");
    return;
  }
  if (Notification.permission === "denied") {
    add(t, "b", "Notifications are blocked");
    add(t, "small", "Allow notifications for this site in the browser settings (🔒 next to the address), then come back.");
    return;
  }
  add(t, "b", "Get phone notifications");
  add(t, "small", "Class reminders, new homework, scores and notices – even when the app is closed.");
  const on = add(card, "button", "Turn on");
  on.type = "button";
  on.addEventListener("click", async () => {
    on.disabled = true;
    on.textContent = "…";
    const r = await enablePush(true);
    if (r !== true) {
      on.disabled = false;
      on.textContent = "Turn on";
      t.querySelector("small").textContent = r;
    } else drawPush();
  });
}

// ask = true only after the user tapped "Turn on"
async function enablePush(ask) {
  try {
    if (window.eaNative && window.eaNative.isNative) return me ? await window.eaNative.enablePush(ask) : "Please log in first.";
    if (!pushOk() || !me) return "Not supported on this phone.";
    const key = await loadKey();
    if (!key) return "Notifications are not set up yet. Please tell the admin.";
    let perm = Notification.permission;
    if (perm === "default" && ask) perm = await Notification.requestPermission();
    if (perm !== "granted") return "Notifications were not allowed.";
    const reg = await navigator.serviceWorker.register("sw.js");
    try { await reg.update(); } catch (e) { /* offline */ }   // make sure the version that shows notifications is running
    await navigator.serviceWorker.ready;
    const m = await import(MSG_CDN);
    if (!(await m.isSupported())) return "This browser cannot get push messages.";
    const messaging = m.getMessaging(app);
    const token = await m.getToken(messaging, { vapidKey: key, serviceWorkerRegistration: reg });
    if (!token) return "Could not get a notification address for this phone.";
    await setDoc(doc(db, "pushTokens", token.slice(0, 700).replace(/\//g, "_")), {
      token, uid: me.uid, role: me.role || "", ua: navigator.userAgent.slice(0, 180), updatedAt: serverTimestamp()
    });
    try { localStorage.setItem("eaPushOn", "1"); localStorage.setItem("eaPushTok", token); } catch (e) { /* ignore */ }
    // while the app is open, show messages inside the app instead
    m.onMessage(messaging, () => { /* the bell list updates itself from Firestore */ });
    return true;
  } catch (e) {
    console.warn("Push:", e);
    return "Could not turn on: " + (e.message || e);
  }
}

// Logging out: this phone should stop getting this person's messages
async function dropToken() {
  if (window.eaNative && window.eaNative.isNative) await window.eaNative.dropToken();
  let tok = "";
  try { tok = localStorage.getItem("eaPushTok") || ""; localStorage.removeItem("eaPushOn"); localStorage.removeItem("eaPushTok"); } catch (e) { /* ignore */ }
  if (tok) { try { await deleteDoc(doc(db, "pushTokens", tok.slice(0, 700).replace(/\//g, "_"))); } catch (e) { /* ignore */ } }
}
document.addEventListener("click", e => { if (e.target.closest("#logoutBtn")) dropToken(); }, true);

// A notification tapped while the app was closed opens  …/?go=page
function deepLink() {
  const u = new URL(location.href);
  const page = u.searchParams.get("go");
  if (!page) return;
  u.searchParams.delete("go");
  history.replaceState(null, "", u.pathname + (u.search ? u.search : "") + u.hash);
  let tries = 0;
  const t = setInterval(() => {
    tries++;
    const dash = $("dashboardSection");
    if ((dash && !dash.classList.contains("hidden")) || tries > 40) { clearInterval(t); if (tries <= 40) setTimeout(() => go(page), 600); }
  }, 300);
}
// the service worker asks an open app to go to a page
if ("serviceWorker" in navigator) {
  navigator.serviceWorker.addEventListener("message", e => { if (e.data && e.data.eaGo) go(e.data.eaGo); });
}

// =====================================
// ADMIN: settings page
// =====================================

function adminTile() {
  const dash = $("adminDashboard");
  if (!dash || !me || me.role !== "admin") return;
  const grid = dash.querySelector(".ea-tiles");
  if (!grid || grid.querySelector('[data-page="adminNotify"]')) return;
  const b = document.createElement("button");
  b.className = "tool-item";
  b.dataset.page = "adminNotify";
  b.innerHTML = "🔔 <span>Notifications</span>";
  grid.appendChild(b);
}

async function openSettings() {
  const sec = ["authSection", "pendingSection", "restrictedSection", "dashboardSection"];
  sec.forEach(id => { const el = $(id); if (el) el.classList.add("hidden"); });
  const c = $("contentSection");
  if (c) c.classList.remove("hidden");
  window.scrollTo(0, 0);
  const box = $("pageContent");
  box.innerHTML = "";
  const w = add(box, "div", null, "nt-admin");
  w.style.cssText = "padding:5px";
  w.innerHTML = `
  <h2 style="margin:0 0 4px">Notifications</h2>
  <p style="margin:0 0 16px;color:#5A6482;font-size:13.5px">Phone messages for classes, homework, scores, notices and new students.</p>
  <div style="background:#fff;border:1px solid #E5E8F2;border-radius:18px;padding:16px;margin-bottom:12px">
    <h3 style="margin:0 0 8px;font-size:16px">Sender status</h3>
    <div id="ntJob" style="font-size:14px;color:#3A4560">Checking…</div>
  </div>
  <div style="background:#fff;border:1px solid #E5E8F2;border-radius:18px;padding:16px;margin-bottom:12px">
    <h3 style="margin:0 0 6px;font-size:16px">Web push key (VAPID)</h3>
    <p style="margin:0 0 10px;color:#5A6482;font-size:12.5px;line-height:1.5">Firebase Console → Project settings → Cloud Messaging → Web Push certificates → Generate key pair. Copy the long "Key pair" and paste it here.</p>
    <textarea id="ntKey" rows="3" class="nt-in" style="width:100%;box-sizing:border-box;padding:12px;border:1.5px solid #E3E7F1;border-radius:12px;font-size:13px;font-family:monospace"></textarea>
    <button id="ntSave" type="button" style="margin-top:10px;width:100%;padding:13px;border:0;border-radius:12px;background:#283593;color:#fff;font-weight:800;font-size:15px">Save key</button>
    <p id="ntMsg" style="margin:8px 0 0;font-size:13px"></p>
  </div>
  <div style="background:#fff;border:1px solid #E5E8F2;border-radius:18px;padding:16px">
    <h3 style="margin:0 0 6px;font-size:16px">Test</h3>
    <p style="margin:0 0 10px;color:#5A6482;font-size:12.5px;line-height:1.5">Sends a test notification to you. It appears in the bell at once; on the phone it arrives with the next run of the sender (within about 10 minutes).</p>
    <button id="ntTest" type="button" style="width:100%;padding:13px;border:0;border-radius:12px;background:#C8102E;color:#fff;font-weight:800;font-size:15px">Send me a test</button>
    <p id="ntTestMsg" style="margin:8px 0 0;font-size:13px"></p>
  </div>`;
  try {
    const s = await getDoc(doc(db, "appSettings", "notify"));
    const d = s.exists() ? s.data() : {};
    $("ntKey").value = d.vapidKey || "";
    const last = ms(d.lastRun);
    const job = $("ntJob");
    if (!last) job.innerHTML = "⚠️ The sender has not run yet. Set up the GitHub job (see <b>notifications-setup.txt</b>).";
    else {
      const late = Date.now() - last > 40 * 60000;
      job.innerHTML = (late ? "⚠️ Last run " : "✅ Working · last run ") + ago(last) +
        (d.lastSent != null ? " · sent " + d.lastSent + " message(s)" : "") +
        (d.lastError ? '<br><span style="color:#A30D25">Last error: ' + String(d.lastError).replace(/</g, "&lt;") + "</span>" : "") +
        (late ? "<br>It should run every 10 minutes. Check the Actions tab on GitHub." : "");
    }
  } catch (e) { $("ntJob").textContent = "Unable to load: " + e.message; }
  $("ntSave").addEventListener("click", async () => {
    const m = $("ntMsg");
    const v = $("ntKey").value.trim().replace(/\s+/g, "");
    if (v && !/^[A-Za-z0-9_-]{60,}$/.test(v)) { m.style.color = "#A30D25"; m.textContent = "This does not look like a key pair. Copy the whole key."; return; }
    try {
      await setDoc(doc(db, "appSettings", "notify"), { vapidKey: v }, { merge: true });
      vapidKey = v;
      m.style.color = "#17724B"; m.textContent = "Saved ✓";
    } catch (e) { m.style.color = "#A30D25"; m.textContent = "Not saved: " + e.message; }
  });
  $("ntTest").addEventListener("click", async () => {
    const m = $("ntTestMsg");
    try {
      await setDoc(doc(db, "notifications", "test_" + me.uid + "_" + Date.now()), {
        uid: me.uid, kind: "test", title: "Test notification", body: "Notifications are working 🎉", page: "dashboard",
        read: false, pushed: false, createdAt: serverTimestamp()
      });
      m.style.color = "#17724B"; m.textContent = "Sent ✓ Check the bell at the top.";
    } catch (e) { m.style.color = "#A30D25"; m.textContent = "Not sent: " + e.message; }
  });
}

window.addEventListener("click", e => {
  const b = e.target.closest('[data-page="adminNotify"]');
  if (!b || !me || me.role !== "admin") return;
  e.preventDefault();
  e.stopImmediatePropagation();
  openSettings();
}, true);

// =====================================
// START
// =====================================

onAuthStateChanged(auth, async user => {
  items = [];
  unread = [];
  listLoaded = false;
  me = null;
  if (stopWatch) { stopWatch(); stopWatch = null; }
  drawCount();
  closePanel();
  if ($("ntAsk")) $("ntAsk").remove();
  if (!user) return;
  try {
    const s = await getDoc(doc(db, "users", user.uid));
    if (!s.exists()) return;
    const p = s.data();
    if (p.status && p.status !== "active") return;
    me = { ...p, uid: user.uid };
  } catch (e) { return; }
  bell();
  drawCount();
  watch(user.uid);
  waitTiles(0);
  deepLink();
  // Phone already allowed → save this phone for this person at every login (logging
  // out takes the phone away from the last one). Not asked yet → a card asks once.
  try {
    const st = window.eaNative && window.eaNative.isNative ? await window.eaNative.pushState() : pushOk() ? Notification.permission : "unsupported";
    if (!me || me.uid !== user.uid) return;
    if (st === "granted") enablePush(false).then(r => { if (r !== true) console.warn("Phone notifications:", r); });
    else if (st === "default" || st.startsWith("prompt")) askLater(user.uid, 0);
  } catch (e) { /* ignore */ }
});

// "Get messages on this phone": on the home only, again after 7 days when closed
function askLater(uid, n) {
  let no = 0;
  try { no = Number(localStorage.getItem("eaPushAsk")) || 0; } catch (e) { /* ignore */ }
  if (Date.now() - no < 7 * 864e5 || n > 60) return;
  setTimeout(() => {
    if (!me || me.uid !== uid || $("ntAsk")) return;
    const dash = $("dashboardSection");
    if (!dash || dash.classList.contains("hidden") || $("ntShade")) return askLater(uid, n + 1);
    css();
    const c = add(document.body, "div", null, "nt-ask");
    c.id = "ntAsk";
    c.setAttribute("role", "dialog");
    c.setAttribute("aria-label", "Phone notifications");
    c.setAttribute("data-ea-nodark", "");
    add(c, "div", null, "nt-aic").innerHTML = BELL;
    const t = add(c, "div", null, "nt-at");
    add(t, "b", "Get messages on this phone");
    const s = add(t, "span", me.role === "student" ? "Class reminders, homework, results and notices, even when the app is closed." : "New answers, classes and notices, even when the app is closed.");
    const r = add(c, "div", null, "nt-ab");
    const later = add(r, "button", "Not now"), on = add(r, "button", "Turn on", "go");
    later.type = on.type = "button";
    later.addEventListener("click", () => { try { localStorage.setItem("eaPushAsk", String(Date.now())); } catch (e) { /* ignore */ } c.remove(); });
    on.addEventListener("click", async () => {
      on.disabled = true;
      on.textContent = "Please wait…";
      const ok = await enablePush(true);
      if (ok === true) { s.textContent = "Done. Messages will come to this phone."; r.remove(); setTimeout(() => c.remove(), 3500); return; }
      s.textContent = ok;
      on.remove();
      later.textContent = "Close";
    });
  }, n ? 3000 : 2500);
}

// The admin tiles are drawn a little later
function waitTiles(n) {
  if (!me || me.role !== "admin") return;
  adminTile();
  if (n < 40) setTimeout(() => waitTiles(n + 1), 500);
}
