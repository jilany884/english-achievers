// =====================================================
// BOTTOM BAR – "curved notch" look (phones and tablets)
//   Home sits in the middle as a big round button above a curved cut
//   in the bar, with two buttons on each side. Each role gets one more
//   button so both sides have two:
//     Student: Mock Tests · Homework · [Home] · Results · Profile
//     Teacher: Batches · Score · [Home] · Homework · Profile
//     Admin:   Students · Classes · [Home] · Tests · Menu
//   Wide laptop screens keep the menu in the header as before.
// =====================================================
import { icon } from "./theme.js";

const EXTRA = {
  student: ["results", "Results", "bars"],
  teacher: ["teacherAssignments", "Homework", "clipboard"],
  admin: ["adminTests", "Tests", "library"]
};

function style() {
  if (document.getElementById("eaNotchCss")) return;
  const s = document.createElement("style");
  s.id = "eaNotchCss";
  s.textContent = `
@media (max-width:1179px){
#bottomNav.ea-notch{background:transparent!important;border-top:0!important;box-shadow:none!important;overflow:visible!important;
  filter:drop-shadow(0 -4px 12px rgba(26,34,112,.12))}
#bottomNav.ea-notch::before{content:"";position:absolute;left:0;right:0;top:0;bottom:0;background:#fff;z-index:-1;pointer-events:none;
  -webkit-mask:radial-gradient(circle 40px at 50% 0,transparent 39px,#000 40px);mask:radial-gradient(circle 40px at 50% 0,transparent 39px,#000 40px)}
#bottomNav.ea-notch > *{order:var(--ea-o,9);flex:1 1 0!important;min-width:0}
#bottomNav.ea-notch > .ea-center{flex:0 0 76px!important;position:relative;top:-30px;background:none!important}
#bottomNav.ea-notch > .ea-center .ea-nav-ic{width:58px;height:58px;border-radius:50%;display:grid!important;place-items:center;margin:0 auto 4px!important;
  background:linear-gradient(135deg,#C8102E,#E0314B);color:#fff;box-shadow:0 8px 18px rgba(200,16,46,.35);border:4px solid #fff;box-sizing:border-box}
#bottomNav.ea-notch > .ea-center small{color:inherit!important}
#bottomNav.ea-notch > .ea-center.ea-active small{color:#C8102E!important;font-weight:800}
html.ea-dark #bottomNav.ea-notch::before{background:#1A2040}
html.ea-dark #bottomNav.ea-notch > .ea-center .ea-nav-ic{border-color:#0E1226}
html.ea-dark #bottomNav.ea-notch > .ea-center.ea-active small{color:#FF7A8E!important}
}`;
  document.head.appendChild(s);
}

const shown = el => !el.hidden && getComputedStyle(el).display !== "none";

function arrange() {
  const nav = document.getElementById("bottomNav");
  if (!nav) return;
  const all = [...nav.querySelectorAll(":scope > button[data-page]")];
  const real = all.filter(b => !b.classList.contains("ea-nb-x"));
  const vis = real.filter(shown);
  const pages = vis.map(b => b.dataset.page);
  const role = pages.includes("adMenu") ? "admin" : pages.includes("teacherBatches") ? "teacher"
    : pages.includes("mock") ? "student" : "";
  const home = vis.find(b => b.dataset.page === "dashboard");

  // the extra button for this role (and none for the others)
  let extra = null;
  all.filter(b => b.classList.contains("ea-nb-x")).forEach(b => {
    if (b.dataset.role === role && !extra) extra = b; else b.remove();
  });
  const off = () => {
    nav.classList.remove("ea-notch");
    real.forEach(b => { b.classList.remove("ea-center"); b.style.removeProperty("--ea-o"); });
  };
  if (!role || !home) { if (extra) extra.remove(); off(); return; }
  if (!extra) {
    const [page, label, ic] = EXTRA[role];
    extra = document.createElement("button");
    extra.type = "button";
    extra.className = "ea-nb-x" + (role === "admin" ? " ad-nb" : "");   // admin-home.js shows only .ad-nb buttons
    extra.dataset.role = role;
    extra.dataset.page = page;
    extra.dataset.eaIc = "1";                 // theme.js: icon already added
    const s = document.createElement("span");
    s.className = "ea-nav-ic";
    s.innerHTML = icon(ic, 22);
    const t = document.createElement("small");
    t.textContent = label;
    extra.append(s, t);
    nav.appendChild(extra);
  }
  const others = vis.filter(b => b !== home);
  if (others.length !== 3) { extra.remove(); off(); return; }
  const list = [others[0], others[1], extra, others[2]];
  [list[0], list[1], home, list[2], list[3]].forEach((b, i) => b.style.setProperty("--ea-o", String(i)));
  real.forEach(b => b.classList.toggle("ea-center", b === home));
  nav.classList.add("ea-notch");
}

// Which bar button is lit. Done on "pointerdown" (before the click), because some
// pages (Admin: Students, Classes, Tests) stop the click before theme.js sees it.
function light(page) {
  document.querySelectorAll("#bottomNav > button[data-page]").forEach(b =>
    b.classList.toggle("ea-active", b.dataset.page === page));
}
document.addEventListener("pointerdown", e => {
  if (e.target.closest("#backBtn")) { light("dashboard"); return; }
  const b = e.target.closest("[data-page]");
  if (!b || b.dataset.page === "adMenu") return;
  light(b.dataset.page);
}, true);
document.addEventListener("keydown", e => {
  if (e.key !== "Enter" && e.key !== " ") return;
  const b = e.target.closest && e.target.closest("[data-page]");
  if (b && b.dataset.page !== "adMenu") light(b.dataset.page);
}, true);

style();
let busy = false;
function soon() {
  if (busy) return;
  busy = true;
  requestAnimationFrame(() => { busy = false; arrange(); });
}
function watch() {
  const nav = document.getElementById("bottomNav");
  if (!nav) { setTimeout(watch, 300); return; }
  new MutationObserver(soon).observe(nav, { childList: true, subtree: false });
  new MutationObserver(soon).observe(document.body, { attributes: true, attributeFilter: ["class"] });
  new MutationObserver(soon).observe(nav, { attributes: true, attributeFilter: ["class", "hidden"] });
  window.addEventListener("resize", soon);
  soon();
}
watch();
