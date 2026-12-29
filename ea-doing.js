// =====================================================
// Moved here from admin-home.js, unchanged, so it keeps running for
// students too (students no longer download the Admin files).
// =====================================================
import { auth, onAuthStateChanged, rtdb, rtdbRef, rtdbSet, rtdbServerTimestamp } from "./firebase.js";
const $ = id => document.getElementById(id);

// =====================================================
// "WHAT AM I DOING" – for the Live online users list
// Every user writes the page they are on next to their
// online status (status/<uid>/doing).
// =====================================================
(function trackDoing() {
  let last = "";
  function current() {
    const content = $("contentSection");
    if (!content || content.classList.contains("hidden")) return "Dashboard";
    const h = document.querySelector("#pageContent h2, #pageContent h1, #pageContent h3");
    return h && h.textContent.trim() ? h.textContent.trim().slice(0, 60) : "Using the app";
  }
  async function send(force) {
    const user = auth.currentUser;
    if (!user) { last = ""; return; }
    if (document.hidden) return;
    const text = current();
    if (text === last && !force) return;
    last = text;
    try {
      await rtdbSet(rtdbRef(rtdb, "status/" + user.uid + "/doing"), { text, at: rtdbServerTimestamp() });
    } catch (e) {
      // the database may not allow "doing" – then refresh the online mark
      // itself, so the Admin list still knows this app is open
      try { await rtdbSet(rtdbRef(rtdb, "status/" + user.uid), { state: "online", last_changed: rtdbServerTimestamp() }); } catch (e2) { /* ignore */ }
    }
  }
  let timer = null;
  const later = () => { clearTimeout(timer); timer = setTimeout(() => send(false), 800); };
  const mo = new MutationObserver(later);
  (function watch() {
    const c = $("contentSection"), p = $("pageContent");
    if (c && p) {
      mo.observe(c, { attributes: true, attributeFilter: ["class"] });
      mo.observe(p, { childList: true });
    } else setTimeout(watch, 500);
  })();
  onAuthStateChanged(auth, user => { last = ""; if (user) setTimeout(() => send(true), 2500); });
  // the online status is rewritten on reconnect / coming back to the app
  window.addEventListener("ea-presence-online", () => setTimeout(() => send(true), 600));
  // heartbeat: every minute while the app is on the screen
  setInterval(() => send(true), 60000);
})();
