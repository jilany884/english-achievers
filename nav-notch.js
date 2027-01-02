// =====================================================
// BOTTOM BAR – "curved notch" look (phones and tablets)
//   The button of the page you are on rises into a round red circle
//   above a curved cut in the bar; tap another button and the cut and
//   the circle slide over to it. Home sits in the middle, with two
//   buttons on each side. Each role gets one more button for that:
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
@property --ea-nx{syntax:"<length>";inherits:true;initial-value:0px}
@media (max-width:1179px){
#bottomNav.ea-notch{background:transparent!important;border-top:0!important;box-shadow:none!important;overflow:visible!important;
  filter:drop-shadow(0 -4px 12px rgba(26,34,112,.12));transition:--ea-nx .26s cubic-bezier(.4,0,.2,1)}
#bottomNav.ea-notch::before{content:"";position:absolute;left:0;right:0;top:0;bottom:0;background:#fff;z-index:-1;pointer-events:none;
  -webkit-mask:radial-gradient(circle 25px at var(--ea-nx) -2px,transparent 24px,#000 25px);mask:radial-gradient(circle 25px at var(--ea-nx) -2px,transparent 24px,#000 25px)}
#bottomNav.ea-notch > *{order:var(--ea-o,9);flex:1 1 0!important;min-width:0;position:relative;background:none!important;
  transition:transform .35s cubic-bezier(.4,0,.2,1)}
/* the circle is round from the first moment and only rises; the old button goes back at once */
@keyframes ea-rise{from{transform:translateY(20px) scale(.6)}to{transform:none}}
#bottomNav.ea-notch > * .ea-nav-ic{transition:none!important;box-sizing:border-box}
#bottomNav.ea-notch > .ea-up .ea-nav-ic{animation:ea-rise .26s cubic-bezier(.2,.8,.3,1)}
@media (prefers-reduced-motion:reduce){#bottomNav.ea-notch > .ea-up .ea-nav-ic{animation:none}#bottomNav.ea-notch{transition:none}}
/* the raised circle sticks out above the bar without making the bar taller */
#bottomNav.ea-notch > .ea-up .ea-nav-ic{width:48px;height:48px;border-radius:50%;display:grid!important;place-items:center;
  margin:calc(var(--ea-ich,24px) - 48px - 4px) auto 4px!important;
  background:linear-gradient(135deg,#C8102E,#E0314B);color:#fff!important;box-shadow:0 6px 14px rgba(200,16,46,.32);border:3px solid #fff}
#bottomNav.ea-notch > .ea-up .ea-nav-ic svg{stroke:#fff}
#bottomNav.ea-notch > .ea-up small{color:#C8102E!important;font-weight:800}
html.ea-dark #bottomNav.ea-notch::before{background:#1A2040}
/* room at the end of each page, so the raised circle never hides the last lines */
body.ea-notch-on footer{padding-bottom:calc(150px + env(safe-area-inset-bottom))!important}
html.ea-dark #bottomNav.ea-notch > .ea-up .ea-nav-ic{border-color:#0E1226}
html.ea-dark #bottomNav.ea-notch > .ea-up small{color:#FF7A8E!important}
}
/* "v2" look: dark floating bar on phones, the same for every role; small icons and words */
@media (max-width:599px){
html body.ea-v2.ea-notch-on #bottomNav.ea-notch{left:12px!important;right:12px!important;bottom:calc(8px + env(safe-area-inset-bottom))!important;width:auto!important;
  max-width:none!important;transform:none!important;padding:0 4px!important}
html body.ea-v2 #bottomNav.ea-notch > button{padding:7px 0 6px!important}
html body.ea-v2 #bottomNav.ea-notch > button small{font-size:11px!important;line-height:14px}
html body.ea-v2 #bottomNav.ea-notch > button .ea-nav-ic svg{width:19px;height:19px}
}
@media (max-width:350px){html body.ea-v2 #bottomNav.ea-notch > button small{font-size:10px!important}}
@media (max-width:599px){
html body.ea-v2 #bottomNav.ea-notch{background:transparent!important;box-shadow:none!important;filter:drop-shadow(0 10px 22px rgba(12,18,56,.35));overflow:visible!important}
html body.ea-v2 #bottomNav.ea-notch::before{background:#0F1A3D;border-radius:18px}
html body.ea-v2 #bottomNav.ea-notch > .ea-up .ea-nav-ic{border-color:#F4F6FC}
html.ea-dark body.ea-v2 #bottomNav.ea-notch > .ea-up .ea-nav-ic{border-color:#0E1226}
html body.ea-v2 #bottomNav.ea-notch > .ea-up small{color:#F2C45A!important}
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
  let role = pages.includes("adminReports") ? "admin" : pages.includes("teacherBatches") ? "teacher"
    : pages.includes("mock") ? "student" : "";
  const home = vis.find(b => b.dataset.page === "dashboard");

  // the extra button for this role (and none for the others)
  let extra = null;
  all.filter(b => b.classList.contains("ea-nb-x")).forEach(b => {
    if (b.dataset.role === role && !extra) extra = b; else b.remove();
  });
  const off = () => {
    nav.classList.remove("ea-notch");
    document.body.classList.remove("ea-notch-on");
    all.forEach(b => { b.classList.remove("ea-up"); b.style.removeProperty("--ea-o"); });
  };
  // "v2" look (test site) on tablets and laptops: the menu is a side rail, no notch
  if (document.body.classList.contains("ea-v2-rail") && matchMedia("(min-width:600px)").matches) role = "";
  if (!role || !home) { if (extra) extra.remove(); off(); return; }
  const others0 = vis.filter(b => b !== home);
  if (others0.length === 4) {                // already 2 + 2 around Home: no extra button
    if (extra) extra.remove();
    [others0[0], others0[1], home, others0[2], others0[3]].forEach((b, i) => b.style.setProperty("--ea-o", String(i)));
    nav.classList.add("ea-notch");
    document.body.classList.add("ea-notch-on");
    place();
    return;
  }
  if (!extra) {
    const [page, label, ic] = EXTRA[role];
    extra = document.createElement("button");
    extra.type = "button";
    extra.className = "ea-nb-x" + (role === "admin" ? " eam-nb" : "");   // admin-home.js shows only .eam-nb buttons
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
  nav.classList.add("ea-notch");
  document.body.classList.add("ea-notch-on");
  place();
}

// The lit button rises into the notch, and the notch slides to it.
let lastUp = null;
function place() {
  const nav = document.getElementById("bottomNav");
  if (!nav || !nav.classList.contains("ea-notch")) return;
  const btns = [...nav.querySelectorAll(":scope > button[data-page]")].filter(shown);
  let up = btns.find(b => b.classList.contains("ea-active"));
  if (!up) up = lastUp && btns.includes(lastUp) ? lastUp : btns.find(b => b.dataset.page === "dashboard");
  if (!up) return;
  lastUp = up;
  const plain = btns.find(b => b !== up && !b.classList.contains("ea-up") && b.querySelector(".ea-nav-ic"));
  if (plain) {
    const h = Math.round(plain.querySelector(".ea-nav-ic").getBoundingClientRect().height) + "px";
    if (nav.style.getPropertyValue("--ea-ich") !== h) nav.style.setProperty("--ea-ich", h);
  }
  btns.forEach(b => { if (b.classList.contains("ea-up") !== (b === up)) b.classList.toggle("ea-up", b === up); });
  const r = up.getBoundingClientRect(), nr = nav.getBoundingClientRect();
  const x = Math.round(r.left - nr.left + r.width / 2) + "px";
  if (nav.style.getPropertyValue("--ea-nx") !== x) nav.style.setProperty("--ea-nx", x);
}

// Which bar button is lit. Done on "pointerdown" (before the click), because some
// pages (Admin: Students, Classes, Tests) stop the click before theme.js sees it.
function light(page) {
  document.querySelectorAll("#bottomNav > button[data-page]").forEach(b =>
    b.classList.toggle("ea-active", b.dataset.page === page));
  place();
}
// Admin page tabs (e.g. "All tests · Mock tests") belong to one group of pages:
// hide them when a page outside that group is opened.
function tabsFor(page) {
  const bar = document.getElementById("eamTabs");
  if (!bar || bar.style.display === "none") return;
  const pages = [...bar.querySelectorAll("[data-page]")].map(x => x.dataset.page);
  if (!pages.includes(page)) bar.style.display = "none";
}
document.addEventListener("pointerdown", e => {
  if (e.target.closest("#backBtn")) { light("dashboard"); return; }
  const b = e.target.closest("[data-page]");
  if (!b || b.dataset.page === "eamMenu") return;
  light(b.dataset.page);
  tabsFor(b.dataset.page);
}, true);
document.addEventListener("keydown", e => {
  if (e.key !== "Enter" && e.key !== " ") return;
  const b = e.target.closest && e.target.closest("[data-page]");
  if (b && b.dataset.page !== "eamMenu") light(b.dataset.page);
}, true);

style();
let busy = false;
function soon() {
  if (busy) return;
  busy = true;
  requestAnimationFrame(() => { busy = false; arrange(); place(); });
}
function watch() {
  const nav = document.getElementById("bottomNav");
  if (!nav) { setTimeout(watch, 300); return; }
  new MutationObserver(soon).observe(nav, { childList: true, subtree: false });
  new MutationObserver(soon).observe(document.body, { attributes: true, attributeFilter: ["class"] });
  new MutationObserver(soon).observe(nav, { attributes: true, attributeFilter: ["class", "hidden"] });
  // theme.js lights a button on click: follow it
  new MutationObserver(() => requestAnimationFrame(place)).observe(nav, { attributes: true, subtree: true, attributeFilter: ["class"] });
  window.addEventListener("resize", soon);
  soon();
}
watch();
