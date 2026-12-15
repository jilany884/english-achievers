// =====================================================
// ENGLISH ACHIEVERS – COPY GUARD (students only)
// Everywhere for students:
//   - text can't be selected or copied (answer boxes still work)
//   - no long-press / right-click menu, no dragging pictures
// On test pages (Listening, Reading, Writing, Speaking, Mock Test):
//   - the student's name and email are printed faintly across the
//     screen, so a photo or screenshot shows who shared it
//   - printing / saving the page is blocked
// Teachers and Admin are not affected.
// Screenshots can't be blocked in a browser; the Android app can
// block them (FLAG_SECURE).
// =====================================================

import { auth, db, doc, getDoc, onAuthStateChanged } from "./firebase.js";

const TEST_PAGES = ["listening", "reading", "writing", "speaking", "mock"];
// Listening / Reading (and the Mock Test): copying text from the passage or
// questions into the small answer boxes is allowed, like the computer IELTS.
// Writing answer boxes stay typing-only (no-paste.js).
const COPY_PAGES = ["listening", "reading", "mock"];
let copyOk = false;

let on = false;          // student logged in
let who = "";            // watermark text
let page = "";           // last page opened

function css() {
  if (document.getElementById("eaGuardCss")) return;
  const s = document.createElement("style");
  s.id = "eaGuardCss";
  s.textContent = `
  body.ea-guard #pageContent, body.ea-guard #pageContent *{
    -webkit-user-select:none;user-select:none;-webkit-touch-callout:none}
  body.ea-guard #pageContent input, body.ea-guard #pageContent textarea,
  body.ea-guard #pageContent [contenteditable="true"]{
    -webkit-user-select:text;user-select:text;-webkit-touch-callout:default}
  body.ea-guard #pageContent img, body.ea-guard #pageContent video{-webkit-user-drag:none;user-drag:none}
  body.ea-guard.ea-copyok #pageContent, body.ea-guard.ea-copyok #pageContent *{
    -webkit-user-select:text;user-select:text;-webkit-touch-callout:default}
  #eaWatermark{position:fixed;inset:0;pointer-events:none;z-index:9000;display:none;
    background-repeat:repeat;opacity:.11}
  body.ea-test #eaWatermark{display:block}
  @media print{ body.ea-test > *{display:none !important}
    body.ea-test::after{content:"Printing test pages is not allowed – English Achievers";
      display:block;padding:40px;font:700 18px sans-serif} }
  `;
  document.head.appendChild(s);
}

function esc(t) {
  return String(t).replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
}

function watermark() {
  let w = document.getElementById("eaWatermark");
  if (!w) {
    w = document.createElement("div");
    w.id = "eaWatermark";
    w.setAttribute("aria-hidden", "true");
    document.body.appendChild(w);
  }
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="290" height="180">
    <text x="145" y="90" text-anchor="middle" transform="rotate(-22 145 90)" fill="#1A2270"
      font-family="Arial,sans-serif" font-size="12" font-weight="700">${esc(who)}</text></svg>`;
  w.style.backgroundImage = "url(\"data:image/svg+xml;charset=utf-8," + encodeURIComponent(svg) + "\")";
}

function inField(el) {
  return !!(el && el.closest && el.closest("input, textarea, [contenteditable='true']"));
}

function contentShown() {
  const c = document.getElementById("contentSection");
  return !!(c && !c.classList.contains("hidden"));
}

function update() {
  // admit card / report card open on top: printing it is fine
  const printable = !!document.querySelector(".ea-print-ok, .rc-wrap");
  const test = on && TEST_PAGES.includes(page) && contentShown() && !printable;
  document.body.classList.toggle("ea-guard", on);
  document.body.classList.toggle("ea-test", test);
  copyOk = test && COPY_PAGES.includes(page);
  document.body.classList.toggle("ea-copyok", copyOk);
  secure(on);
}

// Android app: screenshots and screen recording blocked for students
// (SecurePlugin in the app). Teachers and Admin can still take screenshots.
let secureNow = null;
function secure(want) {
  const cap = window.Capacitor;
  if (!(cap && cap.isNativePlatform && cap.isNativePlatform())) return;
  let plug = (cap.Plugins && cap.Plugins.Secure) || (window.eaPlugin && window.eaPlugin("Secure"));
  if (!plug && typeof cap.nativePromise === "function") plug = { set: o => cap.nativePromise("Secure", "set", o) };
  if (!plug || secureNow === want) return;
  secureNow = want;
  plug.set({ on: want }).catch(() => { secureNow = null; });
}

onAuthStateChanged(auth, async user => {
  on = false;
  update();
  if (!user) return;
  try {
    const snap = await getDoc(doc(db, "users", user.uid));
    const p = snap.exists() ? snap.data() : {};
    if (p.role !== "student") return;
    who = (p.name || "Student") + " · " + (p.email || user.email || "");
    on = true;
    css();
    watermark();
    update();
  } catch (e) { /* not a student or offline */ }
});

// which page is open (window + capture: runs before the app's own handlers)
function track(e) {
  const b = e.target && e.target.closest && e.target.closest("[data-page]");
  if (b) page = b.dataset.page;
  setTimeout(update, 60);
}
window.addEventListener("pointerdown", track, true);
window.addEventListener("click", track, true);
setInterval(update, 1000);
window.addEventListener("popstate", () => setTimeout(update, 60));

function block(e) {
  if (!on || inField(e.target)) return;
  if (copyOk && e.type !== "dragstart") return;
  e.preventDefault();
}
document.addEventListener("copy", block, true);
document.addEventListener("cut", block, true);
document.addEventListener("contextmenu", block, true);
document.addEventListener("dragstart", block, true);
document.addEventListener("selectstart", block, true);

window.addEventListener("beforeprint", () => update());

document.addEventListener("keydown", e => {
  if (!on) return;
  const k = (e.key || "").toLowerCase();
  const mod = e.ctrlKey || e.metaKey;
  const field = inField(e.target);
  // copy / cut / select all outside answer boxes
  if (mod && !field && !copyOk && ["c", "x", "a"].includes(k)) { e.preventDefault(); return; }
  // print, save page, view source
  if (mod && ["p", "s", "u"].includes(k)) { e.preventDefault(); return; }
  // developer tools shortcuts (only slows down casual copying)
  if (k === "f12" || (mod && e.shiftKey && ["i", "j", "c"].includes(k))) { e.preventDefault(); }
}, true);
