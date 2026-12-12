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
const AUTH_CDN = "https://www.gstatic.com/firebasejs/10.12.5/firebase-auth.js";
const WEB_HOME = "https://jilany884.github.io/english-achievers/";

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
      if (e && e.canGoBack) history.back();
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
    Push.addListener("registration", t => { pendingToken.resolve && pendingToken.resolve(t.value); saveToken(t.value); });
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
  try { localStorage.setItem("eaPushTok", token); localStorage.setItem("eaPushOn", "1"); } catch (e) { /* ignore */ }
  await setDoc(doc(db, "pushTokens", tokenId(token)), {
    token, uid: u.uid, platform: "android", ua: "Android app", updatedAt: serverTimestamp()
  }).catch(() => {});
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
    '<p style="margin:0 0 14px;color:#6B7290;font-size:12px">After the download, tap the file and choose “Update”. Your login and data stay.</p>';
  const go = document.createElement("button");
  go.type = "button";
  go.textContent = "Update now";
  go.style.cssText = "width:100%;border:0;border-radius:14px;padding:13px;background:#1A2270;color:#fff;font:700 16px system-ui,Arial;cursor:pointer";
  go.addEventListener("click", () => openOutside(u.url));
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
const JSPDF = "https://cdnjs.cloudflare.com/ajax/libs/jspdf/2.5.1/jspdf.umd.min.js";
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

// ===== Version and developer line in the page footer (all pages, also before login) =====
const DEVELOPER = "Mijanur Rahman";
async function showVersionLine() {
  try {
    const foot = document.querySelector("footer");
    if (!foot || document.getElementById("eaVersionLine")) return;
    let text = "Web version";
    if (isNative) {
      const App = P("App");
      const info = App && typeof App.getInfo === "function" ? await App.getInfo() : null;
      if (info && info.version) text = "App version " + info.version + (info.build ? " (" + info.build + ")" : "");
      else text = "Android app";
    }
    const line = document.createElement("small");
    line.id = "eaVersionLine";
    line.style.cssText = "display:block;margin-top:6px;opacity:.75;font-size:11px";
    line.textContent = text + " · Developed by " + DEVELOPER;
    foot.appendChild(line);
  } catch (e) { /* not important */ }
}
if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", showVersionLine);
else showVersionLine();
