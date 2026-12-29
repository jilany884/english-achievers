// =====================================================
// AUTO LOGOUT AFTER 5 MINUTES WITHOUT ACTIVITY
// No touch, click, typing or scrolling for 5 minutes (also while the app
// is in the background) → the user is logged out and must log in again.
// Never during a running test (Listening / Reading / Writing / Speaking /
// Mock timer), in the exam room while a mock test is going on, or while
// audio / video is playing.
// Closing the app or the browser tab also logs out (verify.js keeps the
// login only for this session).
// =====================================================

import { auth, signOut, onAuthStateChanged } from "./firebase.js";

const LIMIT = 5 * 60 * 1000;
let last = Date.now();

// ---------- activity
["pointerdown", "keydown", "touchstart", "wheel", "scroll", "input"].forEach(ev =>
  window.addEventListener(ev, () => { last = Date.now(); }, { capture: true, passive: true }));

// ---------- audio / video playing counts as activity (lessons, listening audio)
const playing = new Set();
function track(m) {
  if (m.__eaIdle) return;
  m.__eaIdle = true;
  m.addEventListener("playing", () => playing.add(m));
  ["pause", "ended", "emptied", "error", "abort"].forEach(ev => m.addEventListener(ev, () => playing.delete(m)));
}
const play = HTMLMediaElement.prototype.play;
HTMLMediaElement.prototype.play = function () { track(this); return play.apply(this, arguments); };

// a test timer is running (set by the test pages)
// an exam room is open during a mock test (mock-room.js): the invigilator only watches
const inRoom = () => {
  const r = document.querySelector(".er-page[data-until]");
  return !!r && Date.now() < Number(r.dataset.until);
};
const busy = () => document.documentElement.dataset.eaTest === "1" || inRoom() || [...playing].some(m => !m.paused);

// a new page was opened → any old test flag is finished
window.addEventListener("click", e => {
  const b = e.target.closest && e.target.closest("[data-page]");
  if (b) delete document.documentElement.dataset.eaTest;
}, true);

window.eaBusy = busy;

async function logoutNow() {
  try { sessionStorage.setItem("eaIdleOut", "1"); } catch (e) { /* ignore */ }
  try { await signOut(auth); } catch (e) { /* ignore */ }
}

function check() {
  if (!auth.currentUser) { last = Date.now(); return; }
  if (busy()) { last = Date.now(); return; }
  const fp = window.eaFp && window.eaFp.on() ? window.eaFp : null;   // fingerprint on: lock the app, do not log out
  if (fp && fp.locked()) { last = Date.now(); return; }
  if (Date.now() - last >= (fp ? fp.limit() : LIMIT)) { if (fp) fp.lock(); else logoutNow(); }
}
setInterval(check, 15000);
document.addEventListener("visibilitychange", () => { if (!document.hidden) check(); });
window.addEventListener("focus", check);

// ---------- tell the user why they see the login page
onAuthStateChanged(auth, user => {
  if (user) { last = Date.now(); return; }
  let out = false;
  try { out = sessionStorage.getItem("eaIdleOut") === "1"; sessionStorage.removeItem("eaIdleOut"); } catch (e) { /* ignore */ }
  if (!out) return;
  const put = () => {
    const card = document.querySelector("#authSection .auth-card");
    if (!card) { setTimeout(put, 400); return; }
    if (document.getElementById("eaIdleNote")) return;
    const n = document.createElement("div");
    n.id = "eaIdleNote";
    n.setAttribute("role", "status");
    n.style.cssText = "margin:0 auto 14px;max-width:440px;box-sizing:border-box;padding:11px 14px;border-radius:12px;background:#FFF4E0;color:#7A4B00;font-size:13.5px;line-height:1.5;text-align:left";
    n.textContent = "🔒 You were logged out after 5 minutes without activity. Please log in again.";
    card.parentNode.insertBefore(n, card);
    setTimeout(() => n.remove(), 60000);
  };
  put();
});
