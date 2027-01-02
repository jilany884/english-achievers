// =====================================================
// ENGLISH ACHIEVERS – APP HEALTH
// For everyone:
//   - "No internet" / "Server problem" / "Daily limit used up"
//     message at the top instead of a blank or frozen page.
//     (firebase.js tells us when the server fails or works again.)
//   - Program errors (crashes) are sent to the Admin automatically
//     in crashReports/{id} – at most 5 per visit, no duplicates.
// For the Admin (on the dashboard):
//   - "System health" card: notification job (GitHub), file storage
//     (Supabase), app errors in the last 7 days, link to Firebase usage.
//   - "See errors" list: group, read, delete.
// The GitHub job (notify-job/send.mjs) writes appSettings/health
// (Supabase check, storage used) and appSettings/notify (last run).
// =====================================================

import {
  auth, db, doc, getDoc, getDocs, setDoc, collection, query, orderBy, limit,
  deleteDoc, serverTimestamp, onAuthStateChanged
} from "./firebase.js";

const FS_CDN = "https://www.gstatic.com/firebasejs/13.5.1/firebase-firestore.js";
const USAGE_URL = "https://console.firebase.google.com/project/english-achievers-33cd0/usage";
const ACTIONS_URL = "https://github.com/jilany884/english-achievers/actions";
const SUPABASE_URL = "https://supabase.com/dashboard/projects";
const VERSION = "web 2026-12";
const JOB_LATE_MIN = 120;         // GitHub often delays scheduled runs; 2 h quiet = really stopped
const STORAGE_FREE = 1024 ** 3;   // Supabase free plan: 1 GB of files

const $ = id => document.getElementById(id);
function add(parent, tag, text, css) {
  const el = document.createElement(tag);
  if (text != null) el.textContent = text;
  if (css) el.style.cssText = css;
  parent.appendChild(el);
  return el;
}
const ms = v => !v ? 0 : typeof v.toMillis === "function" ? v.toMillis() : v.seconds ? v.seconds * 1000 : (new Date(v).getTime() || 0);
function ago(t) {
  if (!t) return "never";
  const m = Math.round((Date.now() - t) / 60000);
  if (m < 1) return "just now";
  if (m < 60) return m + " min ago";
  const h = Math.round(m / 60);
  if (h < 48) return h + " h ago";
  return Math.round(h / 24) + " days ago";
}
const mb = b => (b / 1024 / 1024).toFixed(b < 10 * 1024 * 1024 ? 1 : 0) + " MB";

let me = null;          // { uid, name, role }
onAuthStateChanged(auth, async user => {
  me = null;
  if (!user) return;
  try {
    const s = await getDoc(doc(db, "users", user.uid));
    const p = s.exists() ? s.data() : {};
    me = { uid: user.uid, name: p.name || user.email || "", role: p.role || "", email: user.email || "", phone: p.phone || "" };
    if (me.role === "admin") startAdmin();
  } catch (e) { me = { uid: user.uid, name: user.email || "", role: "" }; }
});

// =====================================================
// 1. THE MESSAGE AT THE TOP (everyone)
// =====================================================
let barKind = "";
function bar(kind, text, retry) {
  let b = $("eaHealthBar");
  if (!kind) { if (b) b.remove(); barKind = ""; return; }
  if (barKind === kind && b) return;
  barKind = kind;
  if (!b) {
    b = document.createElement("div");
    b.id = "eaHealthBar";
    b.setAttribute("role", "alert");
    b.style.cssText = "position:fixed;left:10px;right:10px;top:calc(env(safe-area-inset-top,0px) + 10px);z-index:10050;" +
      "display:flex;gap:10px;align-items:center;padding:12px 14px;border-radius:14px;font:600 14px/1.4 system-ui,Arial,sans-serif;" +
      "box-shadow:0 10px 30px rgba(17,26,48,.25);max-width:640px;margin:0 auto";
    document.body.appendChild(b);
  }
  const red = kind !== "offline";
  b.style.background = red ? "#FDE8EB" : "#FFF6DD";
  b.style.color = red ? "#8A0F22" : "#6B4A00";
  b.style.border = "1.5px solid " + (red ? "#F3B4BF" : "#F0D58A");
  b.innerHTML = "";
  add(b, "span", text, "flex:1");
  if (retry) {
    const r = add(b, "button", "Try again", "border:0;border-radius:10px;padding:8px 12px;font:700 13px system-ui,Arial;background:#1A2270;color:#fff;cursor:pointer");
    r.type = "button";
    r.addEventListener("click", () => location.reload());
  }
  const x = add(b, "button", "✕", "border:0;background:none;font-size:18px;cursor:pointer;color:inherit;padding:4px 6px");
  x.type = "button";
  x.setAttribute("aria-label", "Close");
  x.addEventListener("click", () => { b.remove(); });
}

// When the free daily Firestore limit comes back: midnight in California
function limitBackAt() {
  const fmt = new Intl.DateTimeFormat("en-US", { timeZone: "America/Los_Angeles", hour: "numeric", hour12: false });
  const start = Math.ceil(Date.now() / 3600000) * 3600000;
  for (let i = 0; i < 26; i++) {
    const t = start + i * 3600000;
    if (Number(fmt.format(new Date(t))) % 24 === 0) {
      return new Date(t).toLocaleTimeString("en-GB", { timeZone: "Asia/Dhaka", hour: "numeric", minute: "2-digit", hour12: true });
    }
  }
  return "";
}

window.addEventListener("offline", () => bar("offline", "📶 No internet connection. Check your Wi-Fi or mobile data."));
window.addEventListener("online", () => { if (barKind === "offline") bar(""); });
if (navigator.onLine === false) setTimeout(() => bar("offline", "📶 No internet connection. Check your Wi-Fi or mobile data."), 800);

window.addEventListener("ea-server-error", e => {
  const code = (e.detail && e.detail.code) || "";
  if (navigator.onLine === false) { bar("offline", "📶 No internet connection. Check your Wi-Fi or mobile data."); return; }
  if (code === "resource-exhausted") {
    const at = limitBackAt();
    bar("limit", "⚠️ The app has used up today's free server limit. It will work again " + (at ? "after about " + at + " (Bangladesh time)" : "in a few hours") + ". Please tell your teacher.", false);
  } else {
    bar("down", "⚠️ Can't reach the English Achievers server. If your internet works, the server may have a short problem – try again in a few minutes.", true);
  }
});
window.addEventListener("ea-server-ok", () => { if (barKind === "down" || barKind === "offline") bar(""); });

// =====================================================
// 2. CRASH REPORTS (everyone logged in) → crashReports
// =====================================================
const sentKeys = new Set();
let sentCount = 0;
let rawFs = null;
function pageName() {
  const h = document.querySelector("#contentSection:not(.hidden) #pageContent h2, #contentSection:not(.hidden) #pageContent h3");
  if (h && h.textContent.trim()) return h.textContent.trim().slice(0, 80);
  return "Home";
}
function quiet(msg) {
  return /ResizeObserver loop|^Script error\.?$|Load failed|NetworkError|Failed to fetch|cancelled|AbortError|play\(\) request was interrupted|The operation was aborted|permission-denied|Missing or insufficient permissions|client is offline|unavailable|resource-exhausted/i.test(msg);
}
async function report(message, stack) {
  try {
    message = String(message || "Unknown error").slice(0, 500);
    if (!auth.currentUser || quiet(message) || sentCount >= 5) return;
    const key = message + "|" + pageName();
    if (sentKeys.has(key)) return;
    sentKeys.add(key);
    sentCount++;
    if (!rawFs) rawFs = await import(FS_CDN);      // raw write: not copied into the activity log
    const cap = window.Capacitor;
    await rawFs.setDoc(rawFs.doc(rawFs.collection(db, "crashReports")), {
      uid: auth.currentUser.uid,
      name: String((me && me.name) || auth.currentUser.email || "").slice(0, 100),
      role: String((me && me.role) || "").slice(0, 20),
      message,
      stack: String(stack || "").slice(0, 2000),
      page: pageName(),
      device: ((navigator.userAgent || "").slice(0, 250) + " · " + screen.width + "×" + screen.height).slice(0, 300),
      app: !!(cap && cap.isNativePlatform && cap.isNativePlatform()),
      version: VERSION,
      status: "new",
      createdAt: serverTimestamp()
    });
  } catch (e) { /* never break the app because of a report */ }
}
window.addEventListener("error", e => {
  if (e.target && e.target !== window && e.target.tagName) return;      // a picture or audio that did not load
  report(e.message || (e.error && e.error.message), e.error && e.error.stack);
});
window.addEventListener("unhandledrejection", e => {
  const r = e.reason || {};
  if (r.code && /^(permission-denied|unavailable|resource-exhausted|deadline-exceeded|cancelled|auth\/)/.test(String(r.code))) return;
  report(r.message || String(r), r.stack);
});

// =====================================================
// 3. ADMIN: SYSTEM HEALTH CARD
// =====================================================
let adminOn = false;
let info = null;           // last loaded status
let loadedAt = 0;

function startAdmin() {
  if (adminOn) return;
  adminOn = true;
  // System health now lives in the Admin's own Profile page
  document.addEventListener("click", event => {
    const b = event.target.closest('[data-page="profile"]');
    if (!b || !me || me.role !== "admin") return;
    setTimeout(openAdminProfile, 60);   // after the normal page switch
  });
  setInterval(() => { if (Date.now() - loadedAt > 120000) load(); }, 30000);
  load();
}

async function load() {
  loadedAt = Date.now();
  const out = { job: null, health: null, crashes: [], err: "" };
  // A failed read is shown in the card, not taken as "never ran"
  const fail = (what, e) => { if (!out.err) out.err = what + ": " + ((e && (e.code || e.message)) || "read failed"); };
  try { const s = await getDoc(doc(db, "appSettings", "notify")); out.job = s.exists() ? s.data() : {}; } catch (e) { fail("Notifications", e); }
  try { const s = await getDoc(doc(db, "appSettings", "health")); out.health = s.exists() ? s.data() : {}; } catch (e) { fail("File storage", e); }
  try { const s = await getDoc(doc(db, "appSettings", "android")); out.android = s.exists() ? s.data() : {}; } catch (e) { out.android = {}; fail("App version", e); }
  try {
    const s = await getDocs(query(collection(db, "crashReports"), orderBy("createdAt", "desc"), limit(100)));
    out.crashes = s.docs.map(d => ({ id: d.id, ...d.data() }));
  } catch (e) { /* rules not published yet */ }
  info = out;
  const box = $("eaHealthBox");
  if (box) drawHealth(box);
}

function status() {
  const I = info || {};
  const job = I.job || {};
  const h = I.health || {};
  const last = ms(job.lastRun);
  const late = !last || Date.now() - last > JOB_LATE_MIN * 60000;
  const rows = [];
  if (I.err) rows.push({
    bad: true,
    title: "Could not read the status",
    text: "The app could not load some of this information (" + String(I.err).slice(0, 140) +
      "). Tap “Check again”. If it stays, send this screenshot to the developer.",
  });
  rows.push({
    bad: !I.err && (late || !!job.lastError),
    title: "Notifications & auto jobs (GitHub)",
    text: late ? "Last run " + ago(last) + ". It may have stopped – open GitHub › Actions and press “Enable workflow” / “Run workflow”."
      : "Running · last run " + ago(last) + (job.lastError ? " · problem: " + String(job.lastError).slice(0, 140) : ""),
    link: ACTIONS_URL, linkText: "GitHub Actions"
  });
  const supaAt = ms(h.supaCheckedAt);
  const used = Number(h.storageBytes || 0);
  const pct = used ? Math.round(used / STORAGE_FREE * 100) : 0;
  rows.push({
    bad: h.supaOk === false || pct >= 80,
    title: "File storage (Supabase)",
    text: !supaAt ? "Not checked yet (the GitHub job checks twice a day)."
      : (h.supaOk === false ? "Not reachable – the free project may be paused. Open Supabase and press “Restore project”. "
        : "Working · checked " + ago(supaAt) + ". ")
      + (h.storageCheckedAt ? "Files: " + mb(used) + " of 1 GB free (" + pct + "%)" + (pct >= 80 ? " – almost full" : "")
        : (supaAt ? "To also see how full it is, add the GitHub secret SUPABASE_SERVICE_KEY." : ""))
      + (h.storageError ? " (size check failed: " + String(h.storageError).slice(0, 80) + ")" : ""),
    link: SUPABASE_URL, linkText: "Supabase"
  });
  const week = Date.now() - 7 * 864e5;
  const recent = (I.crashes || []).filter(c => ms(c.createdAt) > week);
  const fresh = recent.filter(c => c.status === "new").length;
  rows.push({
    bad: fresh > 0,
    title: "App errors (last 7 days)",
    text: recent.length ? recent.length + " error report" + (recent.length > 1 ? "s" : "") + (fresh ? " · " + fresh + " new" : "") : "No errors reported.",
    action: recent.length || (I.crashes || []).length ? "See errors" : ""
  });
  const an = I.android || {};
  rows.push({
    bad: false,
    title: "Android app version",
    text: an.versionCode
      ? "Newest: " + (an.versionName || an.versionCode) + " (code " + an.versionCode + ")" + (an.force ? " · update required" : "") +
        ". Older apps show an “Update” pop-up."
      : "Not set yet. When you share a new APK, set its version here so older apps show an “Update” pop-up.",
    action: "Set new version", onAction: openAppVersion
  });
  rows.push({
    bad: false,
    title: "Database use (Firebase)",
    text: "Free plan: about 50,000 reads a day. Check the Usage page now and then, more often as students grow.",
    link: USAGE_URL, linkText: "Firebase usage"
  });
  return rows;
}

// ---------- Admin › Profile: account + System health
function openAdminProfile() {
  const content = $("pageContent");
  if (!content || !me || me.role !== "admin") return;
  content.innerHTML = "";
  const CARD = "margin:0 0 14px;padding:16px 18px;border-radius:20px;background:#fff;border:1px solid #E6EAF2;" +
    "box-shadow:0 6px 18px rgba(26,34,112,.06);font-family:inherit";
  const wrap = add(content, "div", null, "padding:5px;max-width:720px;margin:0 auto");
  add(wrap, "h2", "My Profile", "margin:4px 0 14px;font-size:22px;color:#10173A");

  // account
  const acc = add(wrap, "div", null, CARD + ";display:flex;align-items:center;gap:14px");
  const at = add(acc, "div", null, "flex:1;min-width:0");
  add(at, "div", me.name || "Admin", "font-weight:800;font-size:17px;color:#10173A");
  add(at, "div", me.email || "", "font-size:13px;color:#5A6482;overflow-wrap:anywhere");
  add(at, "span", "Admin", "display:inline-block;margin-top:6px;padding:3px 10px;border-radius:999px;background:#ECEEFB;color:#1A2270;font-size:12px;font-weight:800");

  // system health
  const hb = add(wrap, "div", null, CARD);
  hb.id = "eaHealthBox";
  if (info) drawHealth(hb); else { add(hb, "p", "Checking the system…", "margin:0;color:#5A6482;font-size:13px"); load(); }

  // dark mode (dark-mode.js)
  if (window.eaDark) {
    const dm = add(wrap, "div", null, CARD + ";display:flex;justify-content:space-between;align-items:center;gap:12px");
    const dt = add(dm, "div");
    add(dt, "div", "🌙 Dark mode", "font-weight:800;font-size:15px;color:#10173A");
    add(dt, "div", "Easier on the eyes at night.", "font-size:13px;color:#5A6482;margin-top:2px");
    const sw = add(dm, "button", null, "flex:none;position:relative;width:52px;height:30px;border-radius:15px;border:0;padding:0;cursor:pointer");
    sw.type = "button";
    sw.setAttribute("role", "switch");
    sw.setAttribute("data-ea-nodark", "");
    sw.setAttribute("aria-label", "Dark mode");
    const knob = add(sw, "span", null, "position:absolute;top:3px;width:24px;height:24px;border-radius:50%;background:#FDFDFF;transition:left .2s");
    const show = () => {
      const on = window.eaDark.on();
      sw.setAttribute("aria-checked", on ? "true" : "false");
      sw.style.background = on ? "#C8102E" : "#C9CEDB";
      knob.style.left = on ? "25px" : "3px";
    };
    sw.addEventListener("click", () => { window.eaDark.set(!window.eaDark.on()); show(); });
    show();
  }

  // About this app + Logout (native.js)
  if (window.eaNative && window.eaNative.accountCard) window.eaNative.accountCard(wrap);
}

function drawHealth(box) {
  box.innerHTML = "";
  const rows = status();
  const nBad = rows.filter(r => r.bad).length;
  const head = add(box, "div", null, "display:flex;align-items:center;gap:10px;margin-bottom:6px");
  add(head, "span", nBad ? "⚠️" : "✅", "font-size:20px");
  const ht = add(head, "div", null, "flex:1");
  add(ht, "b", "System health", "font-size:16px;color:#10173A");
  add(ht, "div", nBad ? nBad + " thing" + (nBad > 1 ? "s need" : " needs") + " your attention" : "Everything is working",
    "font-size:13px;color:" + (nBad ? "#A30D25" : "#17724B") + ";font-weight:600");

  rows.forEach(r => {
    const row = add(box, "div", null, "display:flex;gap:10px;align-items:flex-start;padding:10px 0;border-top:1px solid #EEF0F7");
    add(row, "span", r.bad ? "🔴" : "🟢", "font-size:12px;margin-top:4px");
    const t = add(row, "div", null, "flex:1;min-width:0");
    add(t, "div", r.title, "font-weight:700;font-size:14px;color:#10173A");
    add(t, "div", r.text, "font-size:13px;color:#4A5175;line-height:1.45;margin-top:2px");
    if (r.link) {
      const a = add(t, "a", r.linkText + " ↗", "display:inline-block;margin-top:6px;font-size:13px;font-weight:700;color:#1A2270");
      a.href = r.link; a.target = "_blank"; a.rel = "noopener";
    }
    if (r.action) {
      const b = add(t, "button", r.action, "margin-top:8px;border:0;border-radius:10px;padding:8px 12px;font:700 13px inherit;background:#ECEEFB;color:#1A2270;cursor:pointer");
      b.type = "button";
      b.addEventListener("click", r.onAction || openErrors);
    }
  });
  const ref = add(box, "button", "↻ Check again", "margin-top:8px;border:0;background:none;color:#1A2270;font:700 13px inherit;cursor:pointer;padding:6px 0");
  ref.type = "button";
  ref.addEventListener("click", async () => { ref.disabled = true; ref.textContent = "Checking…"; await load(); });
}

// ---------- error list
function openErrors() {
  const crashes = (info && info.crashes) || [];
  const groups = {};
  crashes.forEach(c => {
    const k = (c.message || "") + "|" + (c.page || "");
    (groups[k] = groups[k] || []).push(c);
  });
  const list = Object.values(groups).sort((a, b) => ms(b[0].createdAt) - ms(a[0].createdAt));

  const shade = add(document.body, "div", null,
    "position:fixed;inset:0;z-index:10040;background:rgba(17,26,48,.45);display:flex;align-items:flex-end;justify-content:center");
  const sheet = add(shade, "div", null,
    "width:100%;max-width:720px;max-height:88vh;overflow:auto;background:#F7F8FD;border-radius:22px 22px 0 0;padding:18px 16px 28px;font-family:inherit");
  shade.addEventListener("click", e => { if (e.target === shade) shade.remove(); });
  const top = add(sheet, "div", null, "display:flex;align-items:center;gap:10px;margin-bottom:6px");
  add(top, "h3", "App errors", "margin:0;flex:1;font-size:18px;color:#10173A");
  const close = add(top, "button", "✕", "border:0;background:#fff;border-radius:10px;width:36px;height:36px;font-size:16px;cursor:pointer");
  close.type = "button";
  close.addEventListener("click", () => shade.remove());
  add(sheet, "p", "Sent automatically when the app hits a program error. Send these to your developer. Delete them once fixed.",
    "margin:0 0 12px;font-size:13px;color:#5A6482");
  if (!list.length) add(sheet, "p", "No errors.", "font-size:14px");

  list.forEach(g => {
    const c = g[0];
    const box = add(sheet, "div", null, "background:#fff;border:1px solid #E3E6F3;border-radius:16px;padding:12px 14px;margin:10px 0");
    add(box, "div", (g.length > 1 ? g.length + "× · " : "") + (c.page || "?") + " · " + ago(ms(c.createdAt)) + (c.app ? " · Android app" : " · website"),
      "font-size:12px;font-weight:700;color:#C8102E");
    add(box, "div", c.message || "", "font:600 14px/1.4 ui-monospace,Consolas,monospace;color:#10173A;margin:6px 0;word-break:break-word");
    const who = [...new Set(g.map(x => (x.name || "?") + (x.role ? " (" + x.role + ")" : "")))].slice(0, 4).join(", ");
    add(box, "div", "Who: " + who, "font-size:12px;color:#5A6482");
    add(box, "div", "Phone: " + (c.device || "").slice(0, 160), "font-size:12px;color:#5A6482;margin-top:2px;word-break:break-word");
    if (c.stack) {
      const det = add(box, "details", null, "margin-top:6px");
      add(det, "summary", "Technical details", "font-size:12px;color:#1A2270;cursor:pointer");
      add(det, "pre", c.stack, "white-space:pre-wrap;font-size:11px;color:#4A5175;margin:6px 0 0");
    }
    const del = add(box, "button", "🗑 Delete" + (g.length > 1 ? " all " + g.length : ""),
      "margin-top:8px;border:0;border-radius:10px;padding:7px 12px;font:700 12px inherit;background:#FDE8EB;color:#A30D25;cursor:pointer");
    del.type = "button";
    del.addEventListener("click", async () => {
      del.disabled = true;
      try {
        for (const x of g) await deleteDoc(doc(db, "crashReports", x.id));
        box.remove();
        info.crashes = info.crashes.filter(x => !g.includes(x));
        const hb = $("eaHealthBox"); if (hb) drawHealth(hb);
      } catch (e) { del.disabled = false; del.textContent = "Not deleted: " + e.message; }
    });
  });
}

// ---------- Android app version (for the "Update" pop-up in older apps)
const APK_DEFAULT = "https://app.englishachievers.com/apk/English-Achievers.apk";
function openAppVersion() {
  const an = (info && info.android) || {};
  const shade = add(document.body, "div", null,
    "position:fixed;inset:0;z-index:10040;background:rgba(17,26,48,.45);display:flex;align-items:flex-end;justify-content:center");
  const sheet = add(shade, "div", null,
    "width:100%;max-width:560px;max-height:90vh;overflow:auto;background:#F7F8FD;border-radius:22px 22px 0 0;padding:18px 16px 28px;font-family:inherit");
  shade.addEventListener("click", e => { if (e.target === shade) shade.remove(); });
  add(sheet, "h3", "📱 New Android app version", "margin:0 0 4px;font-size:18px;color:#10173A");
  add(sheet, "p", "After you build a new APK: upload it to the hosting (cPanel › File Manager › app.englishachievers.com › apk, file name English-Achievers.apk), then fill this in. Apps older than this version show an “Update” pop-up. Website changes need no new APK.",
    "margin:0 0 12px;font-size:13px;color:#5A6482;line-height:1.5");
  const field = (label, value, type) => {
    add(sheet, "label", label, "display:block;font-size:12px;font-weight:700;color:#10173A;margin:10px 0 4px");
    const el = add(sheet, type === "area" ? "textarea" : "input", null,
      "width:100%;box-sizing:border-box;border:1.5px solid #DDE1EE;border-radius:12px;padding:10px 12px;font:14px inherit;background:#fff");
    if (type && type !== "area") el.type = type;
    if (type === "area") el.rows = 3;
    el.value = value == null ? "" : String(value);
    return el;
  };
  const code = field("Version code (number in android/app/build.gradle, e.g. 2)", an.versionCode || "", "number");
  const name = field("Version name (e.g. 1.1)", an.versionName || "");
  const url = field("APK download link", (/github\.com\//.test(an.apkUrl || "") ? "" : an.apkUrl) || APK_DEFAULT, "url");
  const notes = field("What's new (shown in the pop-up, optional)", an.notes || "", "area");
  const fl = add(sheet, "label", null, "display:flex;gap:8px;align-items:center;margin:12px 0;font-size:13px;color:#10173A");
  const force = add(fl, "input", null, "width:20px;height:20px;flex:none;margin:0");
  force.type = "checkbox";
  force.checked = !!an.force;
  add(fl, "span", "Update required (older apps can't be used until updated)", "flex:1");
  const msg = add(sheet, "p", "", "margin:6px 0;font-size:13px");
  const save = add(sheet, "button", "Save", "width:100%;border:0;border-radius:14px;padding:12px;background:#1A2270;color:#fff;font:700 15px inherit;cursor:pointer");
  save.type = "button";
  save.addEventListener("click", async () => {
    const v = Math.floor(Number(code.value));
    if (!v || v < 1) { msg.style.color = "#A30D25"; msg.textContent = "Enter the version code (a whole number)."; return; }
    if (!/^https:\/\//i.test(url.value.trim())) { msg.style.color = "#A30D25"; msg.textContent = "The link must start with https://"; return; }
    save.disabled = true;
    try {
      await setDoc(doc(db, "appSettings", "android"), {
        versionCode: v, versionName: name.value.trim().slice(0, 20), apkUrl: url.value.trim().slice(0, 500),
        notes: notes.value.trim().slice(0, 500), force: force.checked, updatedAt: serverTimestamp()
      }, { merge: true });
      msg.style.color = "#17724B"; msg.textContent = "Saved. Older apps will show the pop-up the next time they open.";
      info.android = { ...an, versionCode: v, versionName: name.value.trim(), apkUrl: url.value.trim(), notes: notes.value.trim(), force: force.checked };
      const hb = $("eaHealthBox"); if (hb) drawHealth(hb);
      setTimeout(() => shade.remove(), 1200);
    } catch (e) { save.disabled = false; msg.style.color = "#A30D25"; msg.textContent = "Not saved: " + e.message; }
  });
  const cancel = add(sheet, "button", "Cancel", "width:100%;margin-top:8px;border:0;border-radius:14px;padding:11px;background:#ECEEFB;color:#1A2270;font:700 14px inherit;cursor:pointer");
  cancel.type = "button";
  cancel.addEventListener("click", () => shade.remove());
}
