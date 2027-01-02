// =====================================================
// BAND CALCULATOR (students, teachers and admin)
//   Opens from: Profile page (student, teacher) and the Admin side menu.
//   Works out the IELTS band from the scores typed in.
//   Saves nothing: no Firebase reads or writes.
// =====================================================
import { auth, db, doc, getDoc, onAuthStateChanged } from "./firebase.js";

const $ = id => document.getElementById(id);
let me = null;

// Official raw-score tables (40 questions) – the same as the Listening / Reading pages
const TABLES = {
  listening: [[39, 9], [37, 8.5], [35, 8], [32, 7.5], [30, 7], [26, 6.5], [23, 6], [18, 5.5], [16, 5], [13, 4.5], [10, 4], [8, 3.5], [6, 3], [4, 2.5]],
  academic: [[39, 9], [37, 8.5], [35, 8], [33, 7.5], [30, 7], [27, 6.5], [23, 6], [19, 5.5], [15, 5], [13, 4.5], [10, 4], [8, 3.5], [6, 3], [4, 2.5]],
  general: [[40, 9], [39, 8.5], [37, 8], [36, 7.5], [34, 7], [32, 6.5], [30, 6], [27, 5.5], [23, 5], [19, 4.5], [15, 4], [12, 3.5], [9, 3], [6, 2.5]]
};
export function rawToBand(correct, table) {
  const row = TABLES[table].find(([min]) => correct >= min);
  return row ? row[1] : (correct > 0 ? 2 : 0);
}
export const half = v => Math.round(v * 2) / 2;                      // 6.25 → 6.5, 6.75 → 7.0
export const writingBand = (t1, t2) => half((t1 + 2 * t2) / 3);       // Task 2 counts twice

const ICON = {
  calc: '<rect x="4" y="2" width="16" height="20" rx="2"/><path d="M8 6h8"/><path d="M8 11h.01M12 11h.01M16 11h.01M8 15h.01M12 15h.01M16 15h.01M8 19h.01M12 19h4"/>',
  listening: '<path d="M3 18v-6a9 9 0 0 1 18 0v6"/><path d="M21 19a2 2 0 0 1-2 2h-1v-6h3zM3 19a2 2 0 0 0 2 2h1v-6H3z"/>',
  reading: '<path d="M2 4h7a3 3 0 0 1 3 3v13a2 2 0 0 0-2-2H2zM22 4h-7a3 3 0 0 0-3 3v13a2 2 0 0 1 2-2h8z"/>',
  writing: '<path d="M12 20h9"/><path d="M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4z"/>',
  speaking: '<rect x="9" y="2" width="6" height="12" rx="3"/><path d="M5 10a7 7 0 0 0 14 0M12 17v4"/>'
};
const svg = (name, size = 22) => '<svg width="' + size + '" height="' + size + '" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' + ICON[name] + "</svg>";

function add(parent, tag, text, cls) {
  const el = document.createElement(tag);
  if (text != null) el.textContent = text;
  if (cls) el.className = cls;
  if (parent) parent.appendChild(el);
  return el;
}

function style() {
  if ($("eaBandCalcCss")) return;
  const s = document.createElement("style");
  s.id = "eaBandCalcCss";
  s.textContent = `
.bc-hero{margin:6px 0 14px;background:linear-gradient(135deg,#1A2270,#3949AB);border-radius:22px;padding:18px;color:#fff;display:flex;align-items:center;gap:16px}
.bc-hero small{font-size:11px;letter-spacing:1.5px;color:#FFB4C0;font-weight:800}
.bc-hero h2{margin:4px 0 2px;font-size:21px;color:#fff}.bc-hero p{margin:0;font-size:12.5px;opacity:.88}
.bc-ring{flex:none;width:92px;height:92px;border-radius:50%;background:#fff;color:#1A2270;display:flex;flex-direction:column;align-items:center;justify-content:center;border:6px solid #FFB4C0}
.bc-ring b{font-size:30px;line-height:1}.bc-ring span{font-size:9px;letter-spacing:1px;color:#6B7290;margin-top:3px;font-weight:700}
.bc-card{background:#fff;border-radius:18px;padding:14px 16px;margin:12px 0;box-shadow:0 4px 14px rgba(26,34,112,.06);border:1px solid #EEF0F7}
.bc-row{display:flex;align-items:center;gap:12px}
.bc-ic{width:40px;height:40px;border-radius:12px;display:grid;place-items:center;flex:none;background:#ECEEFB;color:#283593}
.bc-ic.red{background:#FDE8EB;color:#C8102E}
.bc-row h3{margin:0;font-size:16px;flex:1;color:#141C5E}
.bc-pill{font-weight:800;font-size:16px;padding:6px 12px;border-radius:10px;background:#ECEEFB;color:#283593;min-width:54px;text-align:center}
.bc-card label{font-size:12.5px;color:#4A5175;font-weight:700;display:block;margin:10px 0 4px}
.bc-in{display:flex;align-items:center;gap:8px}
.bc-in input,.bc-in select{flex:1;width:100%;border:1.5px solid #DDE1F0;border-radius:12px;padding:11px 12px;font-size:16px;font-weight:700;color:#141C5E;background:#F8F9FD;font-family:inherit}
.bc-in span{color:#6B7290;font-weight:700}
.bc-seg{display:flex;background:#F0F2F9;border-radius:12px;padding:4px;margin-top:10px}
.bc-seg button{flex:1;border:0;background:none;padding:8px;border-radius:9px;font-weight:700;color:#4A5175;font-size:13px;cursor:pointer;font-family:inherit}
.bc-seg button.on{background:#fff;color:#1A2270;box-shadow:0 2px 6px rgba(0,0,0,.08)}
.bc-two{display:grid;grid-template-columns:1fr 1fr;gap:10px}
.bc-note{font-size:12px;color:#6B7290;margin:8px 0 0}
.bc-how{font-size:12.5px;color:#4A5175;line-height:1.6}
.bc-reset{width:100%;border:0;border-radius:14px;padding:12px;background:#ECEEFB;color:#1A2270;font-weight:800;font-size:15px;cursor:pointer;font-family:inherit}
html.ea-dark .bc-card{background:#1A2040!important;border-color:#2A3158!important;box-shadow:none}
html.ea-dark .bc-row h3,html.ea-dark .bc-card b{color:#EEF0FA!important}
html.ea-dark .bc-card label,html.ea-dark .bc-in span,html.ea-dark .bc-note,html.ea-dark .bc-how{color:#9AA3C7!important}
html.ea-dark .bc-in input,html.ea-dark .bc-in select{background:#141936!important;border-color:#2A3158!important;color:#EEF0FA!important;-webkit-text-fill-color:#EEF0FA!important;color-scheme:dark}
html.ea-dark .bc-in input::placeholder{color:#6B74A0!important;-webkit-text-fill-color:#6B74A0!important}
html.ea-dark .bc-in select option{background:#141936;color:#EEF0FA}
html.ea-dark .bc-ic{background:#252C5A!important;color:#A9B4FF!important}
html.ea-dark .bc-ic.red{background:#3A1A2A!important;color:#FF7A8E!important}
html.ea-dark .bc-pill{background:#252C5A!important;color:#A9B4FF!important}
html.ea-dark .bc-seg{background:#141936!important}
html.ea-dark .bc-seg button{color:#9AA3C7!important}
html.ea-dark .bc-seg button.on{background:#252C5A!important;color:#FFFFFF!important}
html.ea-dark .bc-ring{background:#141936!important;color:#FFFFFF!important}
html.ea-dark .bc-ring b{color:#FFFFFF!important}
html.ea-dark .bc-ring span{color:#9AA3C7!important}
html.ea-dark .bc-reset{background:#252C5A!important;color:#A9B4FF!important}
`;
  document.head.appendChild(s);
}

function showContentOnly() {
  ["authSection", "pendingSection", "restrictedSection", "dashboardSection"].forEach(id => {
    const el = $(id);
    if (el) el.classList.add("hidden");
  });
  const c = $("contentSection");
  if (c) c.classList.remove("hidden");
  const t = $("pageTitle");
  if (t) t.textContent = "Band Calculator";
  window.scrollTo(0, 0);
}

const f1 = v => v == null ? "–" : v.toFixed(1);
function bandSelect(parent) {
  const s = add(parent, "select");
  s.add(new Option("Choose", ""));
  for (let v = 9; v >= 1; v -= 0.5) s.add(new Option(v.toFixed(1), String(v)));
  return s;
}
function countInput(parent, label) {
  add(parent, "label", label);
  const box = add(parent, "div", null, "bc-in");
  const i = add(box, "input");
  i.type = "number"; i.min = "0"; i.max = "40"; i.step = "1"; i.inputMode = "numeric"; i.placeholder = "0–40";
  add(box, "span", "/ 40");
  return i;
}
function card(root, name, title, red) {
  const c = add(root, "div", null, "bc-card");
  const row = add(c, "div", null, "bc-row");
  const ic = add(row, "div", null, "bc-ic" + (red ? " red" : ""));
  ic.innerHTML = svg(name);
  add(row, "h3", title);
  const pill = add(row, "div", "–", "bc-pill");
  return { c, pill };
}

function openCalc() {
  style();
  showContentOnly();
  const pc = $("pageContent");
  if (!pc) return;
  pc.innerHTML = "";
  const root = add(pc, "div");
  root.style.cssText = "padding:5px";

  const hero = add(root, "div", null, "bc-hero");
  const ht = add(hero, "div");
  add(ht, "small", "BAND CALCULATOR");
  add(ht, "h2", "Your overall band");
  add(ht, "p", "Put in your scores. The overall band updates at once.");
  const ring = add(hero, "div", null, "bc-ring");
  const ov = add(ring, "b", "–");
  add(ring, "span", "OVERALL");

  const L = card(root, "listening", "Listening");
  const lIn = countInput(L.c, "Correct answers");

  const R = card(root, "reading", "Reading", true);
  const seg = add(R.c, "div", null, "bc-seg");
  let module = me && me.ieltsModule === "general" ? "general" : "academic";
  const segBtns = [["academic", "Academic"], ["general", "General Training"]].map(([k, t]) => {
    const b = add(seg, "button", t);
    b.type = "button";
    b.dataset.m = k;
    b.addEventListener("click", () => { module = k; paintSeg(); calc(); });
    return b;
  });
  const paintSeg = () => segBtns.forEach(b => {
    b.classList.toggle("on", b.dataset.m === module);
    b.setAttribute("aria-pressed", b.dataset.m === module ? "true" : "false");
  });
  paintSeg();
  const rIn = countInput(R.c, "Correct answers");

  const W = card(root, "writing", "Writing");
  const two = add(W.c, "div", null, "bc-two");
  const a = add(two, "div"); add(a, "label", "Task 1 band");
  const w1 = bandSelect(add(a, "div", null, "bc-in"));
  const b2 = add(two, "div"); add(b2, "label", "Task 2 band");
  const w2 = bandSelect(add(b2, "div", null, "bc-in"));
  add(W.c, "p", "Task 2 counts twice as much as Task 1.", "bc-note");

  const S = card(root, "speaking", "Speaking", true);
  add(S.c, "label", "Speaking band");
  const sIn = bandSelect(add(S.c, "div", null, "bc-in"));

  const how = add(root, "div", null, "bc-card bc-how");
  add(how, "b", "How it works");
  add(how, "div", "Listening and Reading use the official IELTS score table. Overall is the average of the four bands, " +
    "rounded to the nearest 0.5 (6.25 → 6.5, 6.75 → 7.0). Fill in all four to see the overall band. " +
    "This is an estimate, not an official result.");

  const reset = add(root, "button", "Clear all", "bc-reset");
  reset.type = "button";

  const count = input => {
    const t = String(input.value).trim();
    if (t === "") return null;
    const n = Math.round(Number(t));
    if (!isFinite(n)) return null;
    const c = Math.max(0, Math.min(40, n));
    if (String(c) !== t) input.value = c;
    return c;
  };
  const sel = s => s.value === "" ? null : Number(s.value);

  function calc() {
    const lc = count(lIn), rc = count(rIn);
    const lb = lc == null ? null : rawToBand(lc, "listening");
    const rb = rc == null ? null : rawToBand(rc, module);
    const t1 = sel(w1), t2 = sel(w2);
    const wb = t1 != null && t2 != null ? writingBand(t1, t2) : null;
    const sb = sel(sIn);
    L.pill.textContent = f1(lb);
    R.pill.textContent = f1(rb);
    W.pill.textContent = f1(wb);
    S.pill.textContent = f1(sb);
    const all = [lb, rb, wb, sb];
    ov.textContent = all.every(x => x != null) ? f1(half(all.reduce((s, x) => s + x, 0) / 4)) : "–";
  }
  [lIn, rIn].forEach(i => i.addEventListener("input", calc));
  [w1, w2, sIn].forEach(s => s.addEventListener("change", calc));
  reset.addEventListener("click", () => {
    lIn.value = ""; rIn.value = ""; w1.value = ""; w2.value = ""; sIn.value = "";
    calc();
    window.scrollTo({ top: 0, behavior: "smooth" });
  });
  calc();
}

// ---------- Profile page row (student, teacher): above "About this app"
function profileRow() {
  document.querySelectorAll(".ea-acc-card").forEach(card => {
    if (card.querySelector('[data-page="bandCalc"]')) return;
    const b = document.createElement("button");
    b.type = "button";
    b.dataset.page = "bandCalc";
    b.style.cssText = "display:flex;align-items:center;gap:12px;width:100%;padding:15px 18px;border:0;background:none;cursor:pointer;" +
      "font-family:inherit;font-weight:700;font-size:15px;color:#1A2270;text-align:left;border-bottom:1px solid #EEF0F7";
    b.innerHTML = '<span style="flex:none;display:inline-flex;width:34px;height:34px;border-radius:10px;align-items:center;justify-content:center;background:#ECEEFB">' +
      svg("calc", 18) + "</span>";
    const t = add(b, "span", "Band Calculator");
    t.style.flex = "1";
    const arr = add(b, "span", "›");
    arr.style.cssText = "font-size:20px;opacity:.5";
    card.insertBefore(b, card.firstChild);
  });
}
let rowBusy = false;
new MutationObserver(() => {
  if (!me || rowBusy) return;
  rowBusy = true;
  requestAnimationFrame(() => { rowBusy = false; profileRow(); });
}).observe(document.documentElement, { childList: true, subtree: true });

onAuthStateChanged(auth, async user => {
  me = null;
  if (!user) return;
  try {
    const snap = await getDoc(doc(db, "users", user.uid));
    const p = snap.exists() ? snap.data() : null;
    if (!p || p.status !== "active") return;
    me = { ...p, uid: user.uid };
    profileRow();
  } catch (e) { console.error("Band calculator:", e); }
});

window.addEventListener("click", event => {
  const b = event.target.closest('[data-page="bandCalc"]');
  if (!b || !me) return;
  event.preventDefault();
  event.stopImmediatePropagation();
  // close the Admin side menu if it is open
  ["eamSide", "eamShade"].forEach(id => { const el = $(id); if (el) el.classList.remove("open"); });
  const tabs = $("eamTabs");                // Admin page tabs (e.g. "All tests · Mock tests") belong to the last page
  if (tabs) tabs.style.display = "none";
  openCalc();
}, true);
