// =====================================================
// WALK-IN STUDENTS (Mock test only batch)
// A student whose batch is marked "Mock test only" (Admin › Batches)
// sees only what they bought:
//   - no package (old walk-ins): the Mock Test page only
//   - walk-in package (users.walkPack + mockCredits): Mock Test when
//     they bought full mocks or live Speaking, and the Listening /
//     Reading / Writing pages they bought (more than 0).
// Home, homework, materials, profile etc. are hidden and any other page
// button leads back to the first page they have.
// The server checks the same numbers (firestore.rules).
// =====================================================

import { auth, db, doc, getDoc, onAuthStateChanged } from "./firebase.js";
import { iconFor } from "./theme.js";
import { setWalkIn } from "./quota.js";

const SKILLS = ["listening", "reading", "writing"];
const NAMES = { mock: "Mock Test", listening: "Listening", reading: "Reading", writing: "Writing" };
let allowed = new Set(["mock", "myCertificates"]);
let pages = ["mock"];
let on = false;
let guard = null;

function css() {
  const old = document.getElementById("eaMockOnlyCss");
  if (old) old.remove();
  const keep = pages.map(p => ':not([data-page="' + p + '"])').join("");
  const s = document.createElement("style");
  s.id = "eaMockOnlyCss";
  s.textContent = `
body.ea-mock-only #studentDashboard{display:none!important}
body.ea-mock-only #bottomNav [data-page]${keep}{display:none!important}
body.ea-mock-only #bottomNav{justify-content:center}
body.ea-mock-only #backBtn,body.ea-mock-only .back-btn{display:none!important}
body.ea-mock-only #pageContent [data-page]${keep}:not([data-page="myCertificates"]){display:none!important}
body.ea-mock-only #eaMockOnlyNote{display:block}
/* new design: no side menu, no menu or profile button; Logout stays in the header */
body.ea-mock-only #eaTbMenu,body.ea-mock-only #eaTbMe,body.ea-mock-only .hx-side,body.ea-mock-only #hxShade,body.ea-mock-only .hx-top,body.ea-mock-only .hx-burger{display:none!important}
html body.ea-mock-only .topbar #logoutBtn:not(.hidden){display:inline-flex!important;align-items:center;margin-left:auto}
#eaMockOnlyNote{display:none;margin:8px 0 12px;padding:10px 14px;border-radius:12px;background:#FFF4E0;color:#7A4B00;font-size:13px;line-height:1.5}
`;
  document.head.appendChild(s);
}

// nav buttons for the bought skills (the bottom menu has Mock only)
function navButtons() {
  const nav = document.getElementById("bottomNav");
  if (!nav) return;
  pages.forEach(p => {
    let b = nav.querySelector('[data-page="' + p + '"]');
    if (!b) {
      b = document.createElement("button");
      b.type = "button";
      b.dataset.page = p;
      b.dataset.eaWalkIn = "1";
      const ic = document.createElement("span");
      ic.className = "ea-nav-ic";
      ic.innerHTML = iconFor(p, 22, 2);
      const t = document.createElement("small");
      b.append(ic, t);
      nav.appendChild(b);
    }
    const small = b.querySelector("small");
    if (small && small.textContent !== (NAMES[p] || p)) small.textContent = NAMES[p] || p;
  });
}

function openFirst() {
  const p = pages[0];
  const b = document.querySelector('#bottomNav [data-page="' + p + '"]') || document.querySelector('[data-page="' + p + '"]');
  if (b) b.click();
}

function note() {
  if (pages.length !== 1 || pages[0] !== "mock") return;   // only the old mock-only walk-ins
  const pc = document.getElementById("pageContent");
  if (!pc || document.getElementById("eaMockOnlyNote")) return;
  const n = document.createElement("div");
  n.id = "eaMockOnlyNote";
  n.textContent = "Your account is for the mock test only. Register below, sit the test, and see your results and certificate here.";
  pc.prepend(n);
}

// what this walk-in bought → pages
export function pagesFor(p) {
  const pack = p.walkPack && typeof p.walkPack === "object" ? p.walkPack : null;
  if (!pack) return ["mock"];
  const n = k => (typeof pack[k] === "number" ? pack[k] : 0);
  const out = [];
  const mocks = typeof p.mockCredits === "number" ? p.mockCredits : 0;
  if (mocks > 0 || n("speaking") > 0) out.push("mock");
  SKILLS.forEach(k => { if (n(k) > 0) out.push(k); });
  return out.length ? out : ["mock"];
}

function enable(p) {
  pages = pagesFor(p);
  allowed = new Set([...pages, "myCertificates"]);
  on = true;
  setWalkIn(true, p.walkPack && p.walkPack.cambridge);
  css();
  document.body.classList.add("ea-mock-only");
  navButtons();
  setTimeout(openFirst, 800);
  // keep the student on their pages (Home, Back and other links)
  if (guard) clearInterval(guard);
  guard = setInterval(() => {
    const dash = document.getElementById("studentDashboard");
    if (dash && !dash.classList.contains("hidden")) openFirst();
    navButtons();
    note();
  }, 700);
}

function disable() {
  on = false;
  setWalkIn(false);
  document.body.classList.remove("ea-mock-only");
  if (guard) { clearInterval(guard); guard = null; }
  const n = document.getElementById("eaMockOnlyNote");
  if (n) n.remove();
  document.querySelectorAll('#bottomNav [data-ea-walk-in="1"]').forEach(b => b.remove());
}

// Any other page button → their first page (runs before the other modules' handlers)
window.addEventListener("click", e => {
  if (!on) return;
  const b = e.target.closest && e.target.closest("[data-page]");
  if (!b || allowed.has(b.dataset.page)) return;
  e.preventDefault();
  e.stopImmediatePropagation();
  openFirst();
}, true);

onAuthStateChanged(auth, async user => {
  disable();
  if (!user) return;
  try {
    const u = await getDoc(doc(db, "users", user.uid));
    if (!u.exists()) return;
    const p = u.data();
    if (p.role !== "student" || p.status !== "active") return;
    if (p.mockOnly === true) { enable(p); return; }
    if (!p.batchId) return;
    const b = await getDoc(doc(db, "batches", p.batchId));
    if (b.exists() && b.data().mockOnly === true) enable(p);
  } catch (e) { /* normal student view */ }
});
