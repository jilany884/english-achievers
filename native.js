// =====================================================
// ANDROID APP (Capacitor) BRIDGE
// On the website this file does nothing.
// Inside the Android app it:
//   - signs in with Google through the phone's Google account
//   - turns on phone notifications (Firebase Cloud Messaging)
//   - makes the phone's Back button go back inside the app
//   - opens outside links (class, YouTube, files) in an in-app browser
//   - saves the report card / certificate as a PDF and opens the share sheet
//   - colours the status bar
// Other files call it through window.eaNative.
// =====================================================

import { auth, db, doc, setDoc, getDoc, deleteDoc, serverTimestamp, onAuthStateChanged } from "./firebase.js";

const Cap = window.Capacitor;
const isNative = !!(Cap && typeof Cap.isNativePlatform === "function" && Cap.isNativePlatform());
// The website has no @capacitor/core, so Capacitor.Plugins stays empty.
// Build each plugin from the list the app gives (Capacitor.PluginHeaders):
// every method calls the phone through Capacitor.nativePromise.
const plugCache = {};
const P = name => {
  if (!Cap) return null;
  if (plugCache[name]) return plugCache[name];
  let p = (Cap.Plugins && Cap.Plugins[name]) || null;
  if (!p) {
    const h = (Cap.PluginHeaders || []).find(x => x.name === name);
    if (h && typeof Cap.nativePromise === "function") {
      p = {};
      (h.methods || []).forEach(m => {
        if (m.name === "addListener" || m.name === "removeListener") return;
        if (m.rtype === "callback") p[m.name] = (opts, cb) => Cap.nativeCallback(name, m.name, opts || {}, cb);
        else p[m.name] = opts => Cap.nativePromise(name, m.name, opts || {});
      });
      p.addListener = (ev, cb) => {
        const handle = Cap.addListener(name, ev, cb);
        const pr = Promise.resolve(handle);
        pr.remove = () => handle.remove();
        return pr;
      };
      if (!p.removeAllListeners) p.removeAllListeners = () => Promise.resolve();
    }
  }
  if (p) plugCache[name] = p;
  return p;
};
window.eaPlugin = P;
const AUTH_CDN = "https://www.gstatic.com/firebasejs/13.5.1/firebase-auth.js";
const WEB_HOME = "https://app.englishachievers.com/";

window.eaNative = { isNative };

if (isNative) {
  document.documentElement.classList.add("ea-native");
  start();
}

function start() {
  // ---------- status bar
  const SB = P("StatusBar");
  if (SB) {
    SB.setBackgroundColor({ color: "#1A2270" }).catch(() => {});
    SB.setStyle({ style: "DARK" }).catch(() => {});
  }
  const Splash = P("SplashScreen");
  if (Splash) window.addEventListener("load", () => setTimeout(() => Splash.hide().catch(() => {}), 300));

  // ---------- Back button: same steps as the website's Back
  // (profile.js: close pop-up → one step back inside the page → dashboard
  //  → "press back again to exit"), so we only go back in history here.
  const App = P("App");
  if (App) {
    App.addListener("backButton", e => {
      if (window.eaFp && window.eaFp.locked()) App.exitApp();
      else if (e && e.canGoBack) history.back();
      else App.exitApp();
    });
  }
  window.eaNative.exitApp = () => { if (App) App.exitApp(); };

  // ---------- outside links → in-app browser (Chrome Custom Tab)
  const realOpen = window.open.bind(window);
  window.open = (url, target, features) => {
    if (url && /^https?:/i.test(String(url))) { openOutside(String(url)); return fakeWindow(); }
    if (url && /^(tel|mailto|sms|whatsapp|intent):/i.test(String(url))) { location.href = url; return fakeWindow(); }
    if (!url) return fakeWindow();          // window.open("") then .location.href = link
    return realOpen(url, target, features);
  };
  document.addEventListener("click", e => {
    const a = e.target.closest && e.target.closest("a[href]");
    if (!a) return;
    const href = a.getAttribute("href") || "";
    if (!/^https?:/i.test(href)) return;
    let u;
    try { u = new URL(href, location.href); } catch (err) { return; }
    if (u.host === location.host && a.target !== "_blank") return;
    e.preventDefault();
    openOutside(u.href);
  }, true);

  // ---------- notifications
  const Push = P("PushNotifications");
  if (Push) {
    Push.addListener("registration", t => {
      saveToken(t.value).then(() => pendingToken.resolve && pendingToken.resolve(t.value), e => pendingToken.reject && pendingToken.reject(new Error("This phone could not be saved: " + (e.code || e.message))));
    });
    Push.addListener("registrationError", err => { pendingToken.reject && pendingToken.reject(new Error((err && err.error) || "Registration failed")); });
    Push.addListener("pushNotificationActionPerformed", a => {
      const page = a && a.notification && a.notification.data && a.notification.data.page;
      goWhenReady(page || "dashboard");
    });
    Push.addListener("pushNotificationReceived", () => { /* the bell updates itself */ });
  }
}

function openOutside(url) {
  const B = P("Browser");
  if (B) B.open({ url, toolbarColor: "#1A2270" }).catch(() => { location.href = url; });
  else location.href = url;
}
function fakeWindow() {
  return {
    closed: false,
    close() {},
    focus() {},
    document: { write() {}, close() {} },
    location: { set href(u) { if (u) openOutside(String(u)); }, get href() { return ""; } }
  };
}
function goWhenReady(page) {
  let n = 0;
  const t = setInterval(() => {
    n++;
    const dash = document.getElementById("dashboardSection");
    const ready = dash && !dash.classList.contains("hidden");
    if (!ready && n < 40) return;
    clearInterval(t);
    const b = document.querySelector('#bottomNav [data-page="' + page + '"]') || document.querySelector('[data-page="' + page + '"]');
    if (b) b.click();
  }, 300);
}

// =====================================
// GOOGLE SIGN-IN (the phone's own Google account picker)
// =====================================
window.eaNative.googleSignIn = async () => {
  const FA = P("FirebaseAuthentication");
  if (!FA) {
    const names = ((Cap && Cap.PluginHeaders) || []).map(h => h.name).join(", ") || "none";
    throw new Error("Google sign-in is not available in this app version (app plugins: " + names + ").");
  }
  const r = await FA.signInWithGoogle({ skipNativeAuth: true });
  const idToken = r && r.credential && r.credential.idToken;
  if (!idToken) throw new Error("Google did not return a sign-in token.");
  const L = await import(AUTH_CDN);
  return L.signInWithCredential(auth, L.GoogleAuthProvider.credential(idToken));
};

// The link inside a verification / password e-mail must open the website,
// not "localhost" inside the app.
window.eaNative.homeUrl = WEB_HOME;

// =====================================
// PUSH NOTIFICATIONS
// =====================================
const pendingToken = {};
let lastToken = "";
const tokenId = t => t.slice(0, 700).replace(/\//g, "_");

async function saveToken(token) {
  const u = auth.currentUser;
  if (!u || !token) return;
  lastToken = token;
  await setDoc(doc(db, "pushTokens", tokenId(token)), {
    token, uid: u.uid, platform: "android", ua: "Android app", updatedAt: serverTimestamp()
  });
  // "on" only when it is really saved
  try { localStorage.setItem("eaPushTok", token); localStorage.setItem("eaPushOn", "1"); } catch (e) { /* ignore */ }
}

// returns true, or a message to show
window.eaNative.enablePush = async ask => {
  const Push = P("PushNotifications");
  if (!Push) return "Notifications are not available in this app version.";
  let perm = await Push.checkPermissions();
  if (perm.receive !== "granted" && ask) perm = await Push.requestPermissions();
  if (perm.receive !== "granted") return "Notifications were not allowed. Turn them on in Settings → Apps → English Achievers → Notifications.";
  const got = new Promise((resolve, reject) => {
    pendingToken.resolve = resolve;
    pendingToken.reject = reject;
    setTimeout(() => reject(new Error("No answer from Google. Check the internet and try again.")), 20000);
  });
  await Push.register();
  try { await got; } catch (e) { return e.message; }
  return true;
};
window.eaNative.pushState = async () => {
  const Push = P("PushNotifications");
  if (!Push) return "unsupported";
  const p = await Push.checkPermissions();
  return p.receive;                       // granted | denied | prompt
};
window.eaNative.dropToken = async () => {
  let tok = lastToken;
  try { tok = tok || localStorage.getItem("eaPushTok") || ""; } catch (e) { /* ignore */ }
  if (tok) await deleteDoc(doc(db, "pushTokens", tokenId(tok))).catch(() => {});
};

// =====================================
// "NEW VERSION" POP-UP (Android app)
// The Admin puts the newest app version in appSettings/android
// (Admin › System health › Android app). An older app shows a pop-up:
// "Update now" opens the APK download, Android then asks to install it
// over the old app (login and data stay). With "force" the old app can't
// be used until it is updated.
// Website changes need no new app: the app loads the website itself.
// =====================================
const APK_DEFAULT = "https://github.com/jilany884/english-achievers/releases/latest/download/English-Achievers.apk";
let updateChecked = false;
async function checkAppUpdate() {
  if (updateChecked || !isNative) return;
  updateChecked = true;
  try {
    const App = P("App");
    if (!App || typeof App.getInfo !== "function") return;
    const info = await App.getInfo();
    const mine = Number(info && info.build) || 0;
    window.eaNative.appVersion = (info && info.version) || "";
    window.eaNative.appBuild = mine;
    const snap = await getDoc(doc(db, "appSettings", "android"));
    if (!snap.exists()) return;
    const s = snap.data() || {};
    const latest = Number(s.versionCode) || 0;
    if (!latest || mine >= latest) return;
    const force = !!s.force || (Number(s.minVersionCode) || 0) > mine;
    if (!force) {
      try {
        const later = JSON.parse(localStorage.getItem("eaUpdLater") || "{}");
        if (later.v === latest && Date.now() - later.t < 864e5) return;    // "Later" = ask again tomorrow
      } catch (e) { /* ignore */ }
    }
    showUpdate({ name: s.versionName || String(latest), notes: s.notes || "", url: s.apkUrl || APK_DEFAULT, force, latest });
  } catch (e) { /* no update check this time */ }
}
// In-app download + Android "Install" screen (app 1.3 and newer).
// Older apps have no Updater: they open the download link as before.
function hasUpdater() { const U = P("Updater"); return !!(U && typeof U.update === "function"); }
async function startUpdate(u, btn, card) {
  const U = P("Updater");
  if (!U || typeof U.update !== "function") { openOutside(u.url); return; }
  btn.disabled = true;
  let bar = card.querySelector("#eaUpdBar");
  if (!bar) {
    bar = document.createElement("div");
    bar.id = "eaUpdBar";
    bar.style.cssText = "margin:0 0 12px;height:8px;border-radius:8px;background:#EEF0F7;overflow:hidden";
    const f = document.createElement("div");
    f.style.cssText = "height:100%;width:0;background:#2F6BFF;transition:width .2s";
    bar.appendChild(f);
    card.insertBefore(bar, btn);
  }
  const fill = bar.firstChild;
  btn.textContent = "Downloading… 0%";
  let h = null;
  try {
    h = await U.addListener("progress", e => {
      const p = Math.max(0, Math.min(100, Number(e && e.percent) || 0));
      fill.style.width = p + "%";
      btn.textContent = "Downloading… " + p + "%";
    });
  } catch (e) { /* no progress, still works */ }
  try {
    await U.update({ url: u.url });
    fill.style.width = "100%";
    btn.textContent = "Tap “Install” on the next screen";
    setTimeout(() => { btn.disabled = false; btn.textContent = "Install again"; }, 5000);
  } catch (e) {
    const m = String((e && e.message) || "");
    if (/bad link/i.test(m)) { btn.disabled = false; btn.textContent = "Update now"; openOutside(u.url); }
    else { btn.disabled = false; btn.textContent = "Try again"; fill.style.width = "0"; }
  }
  try { if (h && h.remove) h.remove(); } catch (e) { /* ignore */ }
}
function showUpdate(u) {
  if (document.getElementById("eaUpdate")) return;
  const shade = document.createElement("div");
  shade.id = "eaUpdate";
  shade.setAttribute("role", "dialog");
  shade.setAttribute("aria-modal", "true");
  if (u.force) shade.setAttribute("data-ea-lock", "1");
  shade.style.cssText = "position:fixed;inset:0;z-index:10070;background:rgba(17,26,48,.55);display:flex;align-items:center;justify-content:center;padding:20px;font-family:system-ui,Arial,sans-serif";
  const card = document.createElement("div");
  card.style.cssText = "background:#fff;border-radius:22px;padding:24px 22px 20px;max-width:360px;width:100%;text-align:center;box-shadow:0 20px 50px rgba(0,0,0,.3)";
  const esc = t => String(t).replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  card.innerHTML =
    '<div style="font-size:42px">🚀</div>' +
    '<h3 style="margin:8px 0 4px;font-size:20px;color:#141A3D">New version available</h3>' +
    '<p style="margin:0 0 10px;color:#4A5175;font-size:14px">English Achievers ' + esc(u.name) + (u.force ? " – please update to keep using the app." : "") + '</p>' +
    (u.notes ? '<p style="margin:0 0 14px;color:#4A5175;font-size:13px;text-align:left;background:#F4F6FC;border-radius:12px;padding:10px 12px;white-space:pre-line">' + esc(u.notes) + '</p>' : "") +
    '<p style="margin:0 0 14px;color:#6B7290;font-size:12px">' + (hasUpdater() ? "The update downloads inside the app. Then tap “Install”." : "After the download, tap the file and choose “Update”.") + ' Your login and data stay.</p>';
  const go = document.createElement("button");
  go.type = "button";
  go.textContent = "Update now";
  go.style.cssText = "width:100%;border:0;border-radius:14px;padding:13px;background:#1A2270;color:#fff;font:700 16px system-ui,Arial;cursor:pointer";
  go.addEventListener("click", () => startUpdate(u, go, card));
  card.appendChild(go);
  if (!u.force) {
    const later = document.createElement("button");
    later.type = "button";
    later.textContent = "Later";
    later.style.cssText = "width:100%;margin-top:8px;border:0;border-radius:14px;padding:11px;background:#EEF0F7;color:#1A2270;font:700 15px system-ui,Arial;cursor:pointer";
    later.addEventListener("click", () => {
      try { localStorage.setItem("eaUpdLater", JSON.stringify({ v: u.latest, t: Date.now() })); } catch (e) { /* ignore */ }
      shade.remove();
    });
    card.appendChild(later);
  }
  shade.appendChild(card);
  document.body.appendChild(shade);
}
if (isNative) onAuthStateChanged(auth, user => { if (user) setTimeout(checkAppUpdate, 2500); });

// =====================================
// PDF (report card, certificate): picture of the page → PDF → share sheet
// =====================================
const H2C = "https://cdnjs.cloudflare.com/ajax/libs/html2canvas/1.4.1/html2canvas.min.js";
const JSPDF = "https://cdn.jsdelivr.net/npm/jspdf@4.2.1/dist/jspdf.umd.min.js";
function loadScript(src) {
  return new Promise((ok, bad) => {
    if (document.querySelector('script[src="' + src + '"]')) return ok();
    const s = document.createElement("script");
    s.src = src;
    s.onload = ok;
    s.onerror = () => bad(new Error("Could not load the PDF maker. Check the internet."));
    document.head.appendChild(s);
  });
}
window.eaNative.savePdf = async (el, fileName) => {
  await loadScript(H2C);
  await loadScript(JSPDF);
  const canvas = await window.html2canvas(el, { scale: 2, useCORS: true, backgroundColor: "#ffffff", windowWidth: 794 });
  const { jsPDF } = window.jspdf;
  const pdf = new jsPDF({ unit: "mm", format: "a4" });
  const pw = 210, ph = 297, m = 8;
  const w = pw - 2 * m;
  const h = canvas.height * w / canvas.width;
  const img = canvas.toDataURL("image/jpeg", 0.92);
  if (h <= ph - 2 * m) pdf.addImage(img, "JPEG", m, m, w, h);
  else {                                   // taller than a page: shrink to fit one page
    const h2 = ph - 2 * m, w2 = canvas.width * h2 / canvas.height;
    pdf.addImage(img, "JPEG", (pw - w2) / 2, m, w2, h2);
  }
  const base64 = pdf.output("datauristring").split(",")[1];
  const FS = P("Filesystem"), Share = P("Share");
  const name = String(fileName || "document").replace(/[^\w\- ]+/g, "").trim().slice(0, 60) + ".pdf";
  if (!FS || !Share) { pdf.save(name); return; }
  const saved = await FS.writeFile({ path: name, data: base64, directory: "CACHE" });
  await Share.share({ title: name, files: [saved.uri], dialogTitle: "Save or send the PDF" });
};

// ===== About screen (logo, version, "Check for updates", developer) =====
const DEVELOPER = "MJ Universe";
let appInfo = null;
async function getAppInfo() {
  if (appInfo) return appInfo;
  appInfo = { version: "", build: 0 };
  if (isNative) {
    try {
      const App = P("App");
      const info = App && typeof App.getInfo === "function" ? await App.getInfo() : null;
      if (info) appInfo = { version: info.version || "", build: Number(info.build) || 0 };
    } catch (e) { /* ignore */ }
  }
  return appInfo;
}

async function openAbout() {
  if (document.getElementById("eaAbout")) return;
  const info = await getAppInfo();
  const box = document.createElement("div");
  box.id = "eaAbout";
  box.setAttribute("role", "dialog");
  box.setAttribute("aria-modal", "true");
  box.style.cssText = "position:fixed;inset:0;z-index:9600;overflow:auto;background:linear-gradient(170deg,#0E1630 0%,#1B2B52 60%,#24386A 100%);" +
    "color:#fff;font-family:system-ui,Arial,sans-serif;padding:18px 18px 30px";
  const el = (tag, css, text, parent) => { const e = document.createElement(tag); if (css) e.style.cssText = css; if (text != null) e.textContent = text; (parent || box).appendChild(e); return e; };

  const top = el("div", "display:flex;justify-content:space-between;align-items:center;max-width:480px;margin:0 auto 14px");
  el("strong", "letter-spacing:3px;font-size:15px", "ABOUT", top);
  const x = el("button", "width:42px;height:42px;border-radius:50%;border:1px solid #FFFFFF33;background:#FFFFFF14;color:#fff;font-size:20px;cursor:pointer", "✕", top);
  x.type = "button"; x.setAttribute("aria-label", "Close");
  x.addEventListener("click", () => box.remove());

  const wrap = el("div", "max-width:480px;margin:0 auto");
  const card = "background:#FFFFFF12;border:1px solid #FFFFFF22;border-radius:22px;padding:20px;margin-bottom:14px";

  // brand
  const brand = el("div", card + ";text-align:center;padding:26px 20px", null, wrap);
  const logo = el("img", "width:96px;height:96px;border-radius:24px;background:#fff;padding:6px;box-shadow:0 10px 30px rgba(0,0,0,.35)", null, brand);
  logo.src = "icons/icon-192.png"; logo.alt = "English Achievers logo";
  el("h2", "margin:16px 0 6px;font-size:22px;letter-spacing:4px;font-weight:800", "ENGLISH ACHIEVERS", brand);
  el("p", "margin:0;color:#C8D0E4;font-size:14px;line-height:1.5", "IELTS & Spoken English – practice, mock tests, feedback and progress in one place", brand);
  el("p", "margin:10px 0 0;color:#C9A45C;font-size:13px;font-weight:bold", "Dream Big – It Will Come True", brand);

  // version
  const ver = el("div", card + ";display:flex;align-items:center;justify-content:space-between;gap:12px;flex-wrap:wrap", null, wrap);
  const vl = el("div", "min-width:0", null, ver);
  el("div", "color:#AEB8D6;font-size:13px", "Version", vl);
  el("div", "font-size:30px;font-weight:800;line-height:1.2", isNative ? (info.version || "–") : "Web", vl);
  el("div", "color:#AEB8D6;font-size:12px", isNative ? "Code " + (info.build || "–") + " · Android app" : "Always the newest version", vl);
  const chk = el("button", "border:0;border-radius:24px;padding:12px 18px;background:#2F6BFF;color:#fff;font:700 15px system-ui,Arial;cursor:pointer", "⬇ Check for updates", ver);
  chk.type = "button";
  const msg = el("p", "margin:-6px 0 14px;text-align:center;font-size:13px;color:#C8D0E4;min-height:18px", "", wrap);
  chk.addEventListener("click", async () => {
    if (!isNative) { msg.textContent = "Refreshing…"; location.reload(); return; }
    chk.disabled = true; msg.textContent = "Checking…";
    try {
      const snap = await getDoc(doc(db, "appSettings", "android"));
      const s = snap.exists() ? (snap.data() || {}) : {};
      const latest = Number(s.versionCode) || 0;
      if (latest && latest > (info.build || 0)) {
        box.remove();
        showUpdate({ name: s.versionName || String(latest), notes: s.notes || "", url: s.apkUrl || APK_DEFAULT,
          force: !!s.force || (Number(s.minVersionCode) || 0) > (info.build || 0), latest });
      } else msg.textContent = "✅ You have the latest version.";
    } catch (e) { msg.textContent = "Could not check now. Please try again."; }
    chk.disabled = false;
  });

  if (window.eaFp) window.eaFp.card(wrap);

  // links
  const row = (icon, title, sub, onClick) => {
    const r = el("button", card + ";width:100%;display:flex;align-items:center;gap:14px;text-align:left;color:#fff;cursor:pointer;font-family:inherit", null, wrap);
    r.type = "button";
    el("span", "width:46px;height:46px;flex:none;border-radius:50%;background:#FFFFFF1A;display:grid;place-items:center;font-size:20px", icon, r);
    const t = el("span", "flex:1;min-width:0", null, r);
    el("span", "display:block;font-weight:700;font-size:16px", title, t);
    el("span", "display:block;color:#C8D0E4;font-size:13px;margin-top:2px", sub, t);
    el("span", "color:#C8D0E4;font-size:22px", "›", r);
    r.addEventListener("click", onClick);
  };
  row("🌐", "Website", "app.englishachievers.com", () => openOutside(WEB_HOME));
  if (isNative) row("📦", "Download latest app", "Share the newest APK with friends", () => openOutside(APK_DEFAULT));
  else row("📲", "Download Android app", "Install English Achievers on your Android phone", () => {
    const a = document.createElement("a");
    a.href = APK_DEFAULT; a.rel = "noopener"; a.download = "English-Achievers.apk";
    document.body.appendChild(a); a.click(); a.remove();
    msg.textContent = /Android/i.test(navigator.userAgent)
      ? "Downloading… then open the file and tap Install."
      : "This app is for Android phones. Open this page on your Android phone to install it.";
  });

  // developer
  const dev = el("div", "text-align:center;margin-top:22px;color:#AEB8D6;font-size:13px;line-height:1.7", null, wrap);
  el("div", "font-weight:700;color:#fff;font-size:14px", "Developed by " + DEVELOPER, dev);
  el("div", "", "© " + new Date().getFullYear() + " English Achievers. All rights reserved.", dev);

  document.body.appendChild(box);
}
window.eaNative.openAbout = openAbout;

// Footer: who made it + version (plain text). "About this app" and "Logout"
// live in the menu / Profile page (accountCard below), not in the top bar.
async function addAboutEntry() {
  try {
    const info = await getAppInfo();
    const foot = document.querySelector("footer");
    if (foot && !document.getElementById("eaVersionLine")) {
      const line = document.createElement("div");
      line.id = "eaVersionLine";
      line.className = "ea-foot-ver";
      line.textContent = (isNative && info.version ? "Android app " + info.version + (info.build ? " (" + info.build + ")" : "") : "Web version") +
        " · Developed by " + DEVELOPER;
      foot.appendChild(line);
    }
  } catch (e) { /* not important */ }
}

// "About this app" + "Logout" card, added at the end of every Profile page
function accountCard(parent) {
  if (!parent || parent.querySelector(".ea-acc-card")) return;
  if (window.eaFp) window.eaFp.card(parent);
  const card = document.createElement("div");
  card.className = "ea-acc-card";
  card.style.cssText = "margin:14px 0 6px;border-radius:18px;background:#fff;border:1px solid #E6EAF2;overflow:hidden;" +
    "box-shadow:0 6px 18px rgba(26,34,112,.06);font-family:inherit";
  const row = (icon, text, color, onClick) => {
    const b = document.createElement("button");
    b.type = "button";
    b.style.cssText = "display:flex;align-items:center;gap:12px;width:100%;padding:15px 18px;border:0;background:none;cursor:pointer;" +
      "font-family:inherit;font-weight:700;font-size:15px;color:" + color + ";text-align:left";
    b.innerHTML = '<span style="flex:none;display:inline-flex;width:34px;height:34px;border-radius:10px;align-items:center;justify-content:center;background:' +
      (color === "#C8102E" ? "#FDECEE" : "#ECEEFB") + '">' + icon + "</span>";
    const t = document.createElement("span");
    t.style.flex = "1";
    t.textContent = text;
    b.appendChild(t);
    const arr = document.createElement("span");
    arr.textContent = "›";
    arr.style.cssText = "font-size:20px;opacity:.5";
    b.appendChild(arr);
    b.addEventListener("click", onClick);
    card.appendChild(b);
    return b;
  };
  const I = p => '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' + p + "</svg>";
  row(I('<circle cx="12" cy="12" r="9"/><path d="M12 11v6"/><path d="M12 7.5v.5"/>'), "About this app", "#1A2270", openAbout);
  const out = row(I('<path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4"/><path d="M16 17l5-5-5-5"/><path d="M21 12H9"/>'), "Logout", "#C8102E", () => {
    const l = document.getElementById("logoutBtn");
    if (l) l.click();
  });
  out.style.borderTop = "1px solid #EEF0F7";
  parent.appendChild(card);
}
window.eaNative.accountCard = accountCard;
if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", addAboutEntry);
else addAboutEntry();
