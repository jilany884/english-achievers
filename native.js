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

import { auth, db, doc, setDoc, deleteDoc, serverTimestamp } from "./firebase.js";

const Cap = window.Capacitor;
const isNative = !!(Cap && typeof Cap.isNativePlatform === "function" && Cap.isNativePlatform());
const P = name => (Cap && Cap.Plugins && Cap.Plugins[name]) || null;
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

  // ---------- Back button: close what is open, then go back, then leave
  const App = P("App");
  if (App) {
    App.addListener("backButton", () => {
      const overlay = document.querySelector("#rcWrap .rc-back, #ctWrap .ct-back, #ntShade .nt-head button:last-child");
      if (overlay) { overlay.click(); return; }
      const side = document.querySelector("#adSide.open");
      if (side) { const s = document.querySelector("#adShade"); if (s) s.click(); return; }
      const content = document.getElementById("contentSection");
      if (content && !content.classList.contains("hidden")) {
        const back = document.getElementById("backBtn") || document.querySelector('#bottomNav [data-page="dashboard"]');
        if (back) { back.click(); return; }
      }
      App.exitApp();
    });
  }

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
  if (!FA) throw new Error("Google sign-in is not available in this app version.");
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
