// =====================================================
// FINGERPRINT (Android app 1.4 and newer)
//   After login, once: "Open the app with your fingerprint?"
//   On  → the login stays on this phone, and the app opens with a lock
//         page that asks for the fingerprint.
//   Off → as before: closing the app logs out.
// The fingerprint never leaves the phone: Android only says yes or no.
// On the website and in older apps this file does nothing.
// =====================================================

import "./native.js";                  // makes window.eaPlugin (must run first)
import { auth, db, doc, getDoc, signOut, onAuthStateChanged } from "./firebase.js";

const KEY = "eaFp";                    // { uid, name, after } – after: minutes before the app locks (0 = every time)
const SEEN = "eaFpSeen";               // last time the open app was used
const AUTH_CDN = "https://www.gstatic.com/firebasejs/13.5.1/firebase-auth.js";
const plugin = () => (window.eaPlugin ? window.eaPlugin("Fingerprint") : null);

const read = () => { try { const v = JSON.parse(localStorage.getItem(KEY) || "null"); return v && v.uid ? v : null; } catch (e) { return null; } };
const write = v => { try { if (v) localStorage.setItem(KEY, JSON.stringify(v)); else localStorage.removeItem(KEY); } catch (e) { /* ignore */ } };
const seen = () => { try { return Number(localStorage.getItem(SEEN)) || 0; } catch (e) { return 0; } };
const touch = () => { try { localStorage.setItem(SEEN, String(Date.now())); } catch (e) { /* ignore */ } };

const isOn = () => !!(plugin() && read());
let ready = false;                     // the phone has a saved fingerprint
let page = null, asking = false, busy = false;

async function keepLogin(on) {
  const L = await import(AUTH_CDN);
  await L.setPersistence(auth, on ? L.browserLocalPersistence : L.browserSessionPersistence);
}
async function ask(title) {
  const p = plugin();
  if (!p || asking) return false;
  asking = true;
  try { return !!((await p.ask({ title, cancel: "Cancel" })) || {}).ok; }
  catch (e) { return false; }
  finally { asking = false; }
}

// ---------- look
const FP = s => '<svg width="' + s + '" height="' + s + '" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' +
  '<path d="M12 10a2 2 0 0 0-2 2c0 1.02-.1 2.51-.26 4"/><path d="M14 13.12c0 2.38 0 6.38-1 8.88"/><path d="M17.29 21.02c.12-.6.43-2.3.5-3.02"/><path d="M2 12a10 10 0 0 1 18-6"/>' +
  '<path d="M2 16h.01"/><path d="M21.8 16c.2-2 .131-5.354 0-6"/><path d="M5 19.5C5.5 18 6 15 6 12a6 6 0 0 1 .34-2"/><path d="M8.65 22c.21-.66.45-1.32.57-2"/><path d="M9 6.8a6 6 0 0 1 9 5.2v2"/></svg>';
function css() {
  if (document.getElementById("eaFpCss")) return;
  const s = document.createElement("style");
  s.id = "eaFpCss";
  s.textContent = `
.fp-lock{position:fixed;inset:0;z-index:2147483000;background:#F2F4FD;color:#141B5C;font-family:inherit;display:flex;flex-direction:column;align-items:center;
  padding:calc(60px + env(safe-area-inset-top)) 22px calc(24px + env(safe-area-inset-bottom));box-sizing:border-box;overflow:auto;text-align:center;font-family:system-ui,Arial,sans-serif}
.fp-lock img{width:210px;max-width:62%;background:#fff;border-radius:18px;padding:12px;box-sizing:border-box}
.fp-lock h1{margin:34px 0 6px;font-size:23px;line-height:1.3;color:#141B5C;overflow-wrap:anywhere}
.fp-lock p{margin:0;font-size:15px;color:#535C86;min-height:22px}
.fp-ring{margin:34px 0;width:124px;height:124px;border-radius:50%;border:0;background:#E3E7F9;color:#2A3090;display:grid;place-items:center;cursor:pointer}
.fp-lock .fp-low{margin-top:auto;width:100%;max-width:420px;display:grid;gap:10px}
.fp-b{min-height:50px;border:0;border-radius:14px;font:700 16px system-ui,Arial,sans-serif;cursor:pointer;background:#E8EBFA;color:#141B5C;padding:0 14px}
.fp-b.red{background:#C8102E;color:#fff}
.fp-dim{position:fixed;inset:0;z-index:9500;background:rgba(12,18,56,.45);display:flex;align-items:flex-end;justify-content:center;padding:14px 14px calc(14px + env(safe-area-inset-bottom));box-sizing:border-box}
.fp-sheet{background:#fff;color:#141B5C;border-radius:22px;padding:20px;max-width:440px;width:100%;box-sizing:border-box;box-shadow:0 18px 50px rgba(12,18,56,.35)}
.fp-row{display:flex;gap:14px;align-items:flex-start}
.fp-ic{flex:none;width:48px;height:48px;border-radius:14px;background:#E8EBFA;color:#2A3090;display:grid;place-items:center}
.fp-sheet h2{margin:0 0 6px;font-size:18px;line-height:1.3;color:inherit}
.fp-sheet p,.fp-card p{margin:0;font-size:14px;line-height:1.5;color:#535C86}
.fp-two{display:grid;grid-template-columns:1fr 1fr;gap:10px;margin-top:18px}
.fp-card{margin:14px 0 6px;border-radius:18px;background:#fff;border:1px solid #E6EAF2;padding:16px 18px;box-shadow:0 6px 18px rgba(26,34,112,.06);color:#141B5C;text-align:left}
.fp-card .fp-row{align-items:center}.fp-card strong{display:block;font-size:15.5px}
.fp-sw{margin-left:auto;flex:none;width:52px;height:32px;border-radius:16px;border:0;background:#C3C9DE;position:relative;cursor:pointer;padding:0}
.fp-sw::after{content:"";position:absolute;top:4px;left:4px;width:24px;height:24px;border-radius:50%;background:#fff;transition:transform .18s}
.fp-sw[aria-checked=true]{background:#17724B}.fp-sw[aria-checked=true]::after{transform:translateX(20px)}
.fp-after{border-top:1px solid #EEF0F7;margin-top:14px;padding-top:12px}
.fp-opts{display:flex;gap:8px;flex-wrap:wrap;margin-top:8px}
.fp-opts button{min-height:42px;padding:0 14px;border:0;border-radius:12px;background:#E8EBFA;color:#141B5C;font:700 14px system-ui,Arial,sans-serif;cursor:pointer}
.fp-opts button[aria-pressed=true]{background:#2A3090;color:#fff}
.fp-msg{color:#A5102A!important;margin-top:8px!important}
html.ea-dark .fp-lock{background:#0E1226;color:#EDF0FF}html.ea-dark .fp-lock h1{color:#EDF0FF}html.ea-dark .fp-lock p{color:#AEB6DA}
html.ea-dark .fp-ring,html.ea-dark .fp-lock .fp-b:not(.red){background:#232B55;color:#C9D0FF}`;
  document.head.appendChild(s);
}
const el = (tag, cls, text, parent) => {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  if (text != null) e.textContent = text;
  if (tag === "button") e.type = "button";
  if (parent) parent.appendChild(e);
  return e;
};

// ---------- lock page
function lock() {
  if (page || !isOn()) return;
  css();
  const s = read();
  page = el("div", "fp-lock");
  page.setAttribute("role", "dialog");
  page.setAttribute("aria-modal", "true");
  page.setAttribute("aria-label", "App locked");
  const logo = el("img", "", null, page); logo.src = "icons/logo-full.png"; logo.alt = "English Achievers";
  el("h1", "", "Welcome back" + (s.name ? ", " + s.name : ""), page);
  const msg = el("p", "", "Touch the fingerprint sensor", page);
  msg.setAttribute("aria-live", "polite");
  const ring = el("button", "fp-ring", null, page); ring.innerHTML = FP(64); ring.setAttribute("aria-label", "Use fingerprint");
  const low = el("div", "fp-low", null, page);
  const again = el("button", "fp-b red", "Try again", low);
  const pass = el("button", "fp-b", "Use my password", low);
  document.documentElement.appendChild(page);
  if (document.body) document.body.inert = true;
  const go = async () => {
    if (asking || !page) return;
    msg.textContent = "Touch the fingerprint sensor";
    if (await ask("Open English Achievers")) unlock();
    else if (page) msg.textContent = "Not opened. Try again, or use your password.";
  };
  ring.addEventListener("click", go);
  again.addEventListener("click", go);
  pass.addEventListener("click", async () => {
    pass.disabled = true;
    try { await signOut(auth); unlock(); }          // the login page opens; the lock goes only after the logout
    catch (e) { pass.disabled = false; msg.textContent = "Could not log out. Please try again."; }
  });
  setTimeout(go, 250);
}
function unlock() {
  if (!page) return;
  page.remove();
  page = null;
  if (document.body) document.body.inert = false;
  touch();
  window.dispatchEvent(new Event("eaUnlocked"));
}

// time to lock? "Every time": a few seconds are allowed (the app loading itself again)
const due = () => { const s = read(); return !!s && Date.now() - seen() >= Math.max(s.after * 60000, 4000); };

// ---------- on / off
async function turnOn() {
  const u = auth.currentUser;
  if (!u || busy) return false;
  busy = true;
  try {
    if (!await ask("Turn on fingerprint")) return false;
    await keepLogin(true);
    const me = await getDoc(doc(db, "users", u.uid)).then(d => d.data()).catch(() => null);
    const n = (me && me.name) || u.displayName || "";
    write({ uid: u.uid, name: String(n).trim().split(/\s+/)[0].slice(0, 24), after: 5 });
    touch();
    return true;
  } catch (e) { return false; }
  finally { busy = false; }
}
async function turnOff() {
  write(null);
  try { await keepLogin(false); } catch (e) { /* ignore */ }
}

// ---------- question after login, one time for each person on this phone
const askedKey = uid => "eaFpAsk_" + uid;
function question(user) {
  if (document.querySelector(".fp-dim") || isOn()) return;
  css();
  const dim = el("div", "fp-dim");
  const box = el("div", "fp-sheet", null, dim);
  box.setAttribute("role", "dialog"); box.setAttribute("aria-modal", "true"); box.setAttribute("aria-labelledby", "fpQ");
  const row = el("div", "fp-row", null, box);
  el("div", "fp-ic", null, row).innerHTML = FP(28);
  const t = el("div", "", null, row);
  el("h2", "", "Open the app with your fingerprint?", t).id = "fpQ";
  const p = el("p", "", "Next time you do not need to type your password on this phone. Do not turn it on if other people's fingerprints are saved here.", t);
  const two = el("div", "fp-two", null, box);
  const no = el("button", "fp-b", "Not now", two), yes = el("button", "fp-b red", "Turn on", two);
  const done = () => { try { localStorage.setItem(askedKey(user.uid), "1"); } catch (e) { /* ignore */ } dim.remove(); };
  no.addEventListener("click", done);
  yes.addEventListener("click", async () => {
    yes.disabled = true;
    if (await turnOn()) done();
    else { yes.disabled = false; p.textContent = "It was not turned on. Try again, or press “Not now”. You can turn it on later in Profile."; }
  });
  document.body.appendChild(dim);
}
function askLater(user, n = 0) {
  try { if (localStorage.getItem(askedKey(user.uid))) return; } catch (e) { return; }
  setTimeout(() => {
    if (auth.currentUser !== user && (!auth.currentUser || auth.currentUser.uid !== user.uid)) return;
    const d = document.getElementById("dashboardSection");
    const free = d && !d.classList.contains("hidden") && document.documentElement.dataset.eaTest !== "1" && !document.querySelector('[aria-modal="true"]');
    if (free) question(user); else if (n < 60) askLater(user, n + 1);
  }, 3000);
}

// ---------- card in Profile and "About this app"
function card(parent) {
  if (!parent || !plugin() || !ready || !auth.currentUser || parent.querySelector(".fp-card")) return;
  css();
  const c = el("div", "fp-card", null, parent);
  const draw = () => {
    c.textContent = "";
    const s = read();
    const row = el("div", "fp-row", null, c);
    el("div", "fp-ic", null, row).innerHTML = FP(26);
    const t = el("div", "", null, row);
    el("strong", "", "Fingerprint", t); el("p", "", "On this phone only", t);
    const sw = el("button", "fp-sw", null, row);
    sw.setAttribute("role", "switch"); sw.setAttribute("aria-label", "Fingerprint"); sw.setAttribute("aria-checked", String(!!s));
    sw.addEventListener("click", async () => {
      sw.disabled = true;
      let ok = true;
      if (s) await turnOff(); else ok = await turnOn();
      draw();
      if (!ok) el("p", "fp-msg", "It was not turned on. Please try again.", c);
    });
    if (!s) return;
    const a = el("div", "fp-after", null, c);
    el("p", "", "Lock the app after", a);
    const o = el("div", "fp-opts", null, a);
    [[0, "Every time"], [5, "5 min"], [60, "1 hour"]].forEach(([m, label]) => {
      const b = el("button", "", label, o);
      b.setAttribute("aria-pressed", String(s.after === m));
      b.addEventListener("click", () => { write({ ...read(), after: m }); draw(); });
    });
  };
  draw();
}

window.eaFp = {
  on: isOn,
  locked: () => !!page,
  lock, card,
  limit: () => { const s = read(); return s && s.after > 5 ? s.after * 60000 : 5 * 60000; }   // idle-logout.js
};
// verify.js: keep the login on this phone?
export const keeps = isOn;

if (plugin()) {
  plugin().check().then(r => {
    ready = !!(r && r.ready);
    if (!ready && isOn()) {                          // the fingerprint was deleted from the phone: password again
      const had = !!page;
      write(null);
      keepLogin(false).catch(() => {});
      if (had || auth.currentUser) signOut(auth).catch(() => {}).then(unlock);
    }
  }).catch(() => {});
  // the app was closed or left for long enough: lock before anything can be read
  if (isOn() && due()) lock();
  const inTest = () => document.documentElement.dataset.eaTest === "1" || (window.eaBusy && window.eaBusy());
  document.addEventListener("visibilitychange", () => {
    if (page || asking || !auth.currentUser || !isOn()) return;
    if (document.hidden) touch();
    else if (inTest()) touch();
    else if (due()) lock();
  });
  setInterval(() => { if (!page && !document.hidden && auth.currentUser) touch(); }, 20000);
  onAuthStateChanged(auth, user => {
    if (!user) { unlock(); return; }                 // logged out: the login page is shown
    const s = read();
    if (s && s.uid !== user.uid) { write(null); keepLogin(false).catch(() => {}); unlock(); }   // another person logged in
    if (!isOn()) { const t = setInterval(() => { if (ready) { clearInterval(t); askLater(user); } }, 1000); setTimeout(() => clearInterval(t), 8000); }
  });
}
