// =====================================================
// MOCK-ONLY STUDENTS (walk-in candidates)
// A student whose batch is marked "Mock test only" (Admin › Batches)
// sees only the Mock Test page (register, sit the test, results,
// certificate). Home, practice, homework, materials, profile etc. are
// hidden and any other page button leads back to Mock Test.
// =====================================================

import { auth, db, doc, getDoc, onAuthStateChanged } from "./firebase.js";

const ALLOWED = new Set(["mock", "myCertificates"]);
let on = false;
let guard = null;

function css() {
  if (document.getElementById("eaMockOnlyCss")) return;
  const s = document.createElement("style");
  s.id = "eaMockOnlyCss";
  s.textContent = `
body.ea-mock-only #studentDashboard{display:none!important}
body.ea-mock-only #bottomNav [data-page]:not([data-page="mock"]){display:none!important}
body.ea-mock-only #bottomNav{justify-content:center}
body.ea-mock-only #backBtn,body.ea-mock-only .back-btn{display:none!important}
body.ea-mock-only #pageContent [data-page]:not([data-page="mock"]):not([data-page="myCertificates"]){display:none!important}
body.ea-mock-only #eaMockOnlyNote{display:block}
/* new design: no side menu, no menu or profile button; Logout stays in the header */
body.ea-mock-only #eaTbMenu,body.ea-mock-only #eaTbMe,body.ea-mock-only .hx-side,body.ea-mock-only #hxShade,body.ea-mock-only .hx-top,body.ea-mock-only .hx-burger{display:none!important}
html body.ea-mock-only .topbar #logoutBtn:not(.hidden){display:inline-flex!important;align-items:center;margin-left:auto}
#eaMockOnlyNote{display:none;margin:8px 0 12px;padding:10px 14px;border-radius:12px;background:#FFF4E0;color:#7A4B00;font-size:13px;line-height:1.5}
`;
  document.head.appendChild(s);
}

function openMock() {
  const b = document.querySelector('#bottomNav [data-page="mock"]') || document.querySelector('[data-page="mock"]');
  if (b) b.click();
}

function note() {
  const pc = document.getElementById("pageContent");
  if (!pc || document.getElementById("eaMockOnlyNote")) return;
  const n = document.createElement("div");
  n.id = "eaMockOnlyNote";
  n.textContent = "Your account is for the mock test only. Register below, sit the test, and see your results and certificate here.";
  pc.prepend(n);
}

function enable() {
  if (on) return;
  on = true;
  css();
  document.body.classList.add("ea-mock-only");
  const label = document.querySelector('#bottomNav [data-page="mock"] small');
  if (label) label.textContent = "Mock Test";
  setTimeout(openMock, 800);
  // keep the student on the Mock page (Home, Back and other links)
  guard = setInterval(() => {
    const dash = document.getElementById("studentDashboard");
    if (dash && !dash.classList.contains("hidden")) openMock();
    note();
  }, 700);
}

function disable() {
  on = false;
  document.body.classList.remove("ea-mock-only");
  if (guard) { clearInterval(guard); guard = null; }
  const n = document.getElementById("eaMockOnlyNote");
  if (n) n.remove();
}

// Any other page button → Mock Test (runs before the other modules' handlers)
window.addEventListener("click", e => {
  if (!on) return;
  const b = e.target.closest && e.target.closest("[data-page]");
  if (!b || ALLOWED.has(b.dataset.page)) return;
  e.preventDefault();
  e.stopImmediatePropagation();
  openMock();
}, true);

onAuthStateChanged(auth, async user => {
  disable();
  if (!user) return;
  try {
    const u = await getDoc(doc(db, "users", user.uid));
    if (!u.exists()) return;
    const p = u.data();
    if (p.role !== "student" || p.status !== "active") return;
    if (p.mockOnly === true) { enable(); return; }
    if (!p.batchId) return;
    const b = await getDoc(doc(db, "batches", p.batchId));
    if (b.exists() && b.data().mockOnly === true) enable();
  } catch (e) { /* normal student view */ }
});
