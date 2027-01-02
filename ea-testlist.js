// =====================================================
// ENGLISH ACHIEVERS – ADMIN TEST LISTS (organised)
// Listening, Reading, Writing and Speaking admin pages call
// organiseTests(). It shows the tests in folders with:
// - search, sort (Serial / Newest / Oldest / Name / Most attempts),
//   batch and folder filters, Practice / Mock only / Hidden chips
// - one short row per test (a table on a laptop)
// - ⋮ menu: Edit, Make a copy, Hide / Show, Move to folder, Results, Delete
// - "Change order": ▲ ▼, drag, or type the number; folders move too.
//   Saved as practiceItems.sortOrder and appSettings/testOrder_<skill>
//   (see ea-order.js). Students see the same order.
// Edit and Delete use the page's own card (opts.card), so the old
// form, checks and warnings stay the same.
// =====================================================

import {
  db, doc, setDoc, updateDoc, collection, writeBatch, serverTimestamp
} from "./firebase.js";
import { withStaffKeys, saveTest } from "./answer-keys.js";
import { folderOf, folderList, orderItems, bySerial, loadFolderOrder, forgetFolderOrder, DEFAULT_FOLDERS } from "./ea-order.js";

const SKILL_ICON = { listening: "headphones", reading: "book", writing: "pen", speaking: "mic" };
const SKILL_TINT = {
  listening: ["#ECEEFB", "#283593"], reading: ["#E5F4EC", "#17724B"],
  writing: ["#FFF3DD", "#9A6200"], speaking: ["#FDE8EB", "#C8102E"]
};
const P = {
  headphones: '<path d="M3 14h3a2 2 0 0 1 2 2v3a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-7a9 9 0 0 1 18 0v7a2 2 0 0 1-2 2h-1a2 2 0 0 1-2-2v-3a2 2 0 0 1 2-2h3"/>',
  book: '<path d="M2 4h6a4 4 0 0 1 4 4v13a3 3 0 0 0-3-3H2z"/><path d="M22 4h-6a4 4 0 0 0-4 4v13a3 3 0 0 1 3-3h7z"/>',
  pen: '<path d="M12 20h9"/><path d="M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4Z"/>',
  mic: '<rect x="9" y="2" width="6" height="12" rx="3"/><path d="M19 10v1a7 7 0 0 1-14 0v-1"/><path d="M12 18v4"/>',
  search: '<circle cx="11" cy="11" r="7"/><path d="m20 20-3.6-3.6"/>',
  folder: '<path d="M4 20h16a2 2 0 0 0 2-2V8a2 2 0 0 0-2-2h-7.9a2 2 0 0 1-1.7-.9L9.6 3.9A2 2 0 0 0 7.9 3H4a2 2 0 0 0-2 2v13c0 1.1.9 2 2 2Z"/>',
  up: '<path d="m6 15 6-6 6 6"/>',
  dn: '<path d="m6 9 6 6 6-6"/>',
  right: '<path d="m9 6 6 6-6 6"/>',
  dots: '<circle cx="12" cy="5" r="1.6"/><circle cx="12" cy="12" r="1.6"/><circle cx="12" cy="19" r="1.6"/>',
  plus: '<path d="M12 5v14M5 12h14"/>',
  grip: '<circle cx="9" cy="6" r="1.3"/><circle cx="15" cy="6" r="1.3"/><circle cx="9" cy="12" r="1.3"/><circle cx="15" cy="12" r="1.3"/><circle cx="9" cy="18" r="1.3"/><circle cx="15" cy="18" r="1.3"/>',
  edit: '<path d="M12 20h9"/><path d="M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4Z"/>',
  copy: '<rect x="9" y="9" width="12" height="12" rx="2"/><path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1"/>',
  eyeoff: '<path d="M9.9 4.2A10 10 0 0 1 12 4c7 0 10 8 10 8a17 17 0 0 1-2.2 3.4M6.6 6.6A17 17 0 0 0 2 12s3 8 10 8a10 10 0 0 0 5.4-1.6"/><path d="M3 3l18 18"/><path d="M9.9 9.9a3 3 0 0 0 4.2 4.2"/>',
  eye: '<path d="M2 12s3-8 10-8 10 8 10 8-3 8-10 8-10-8-10-8Z"/><circle cx="12" cy="12" r="3"/>',
  move: '<path d="M4 20h16a2 2 0 0 0 2-2V8a2 2 0 0 0-2-2h-7.9a2 2 0 0 1-1.7-.9L9.6 3.9A2 2 0 0 0 7.9 3H4a2 2 0 0 0-2 2v13c0 1.1.9 2 2 2Z"/><path d="M10 13h6M13 10l3 3-3 3"/>',
  chart: '<path d="M3 3v18h18"/><path d="m7 15 4-4 3 3 5-6"/>',
  trash: '<path d="M3 6h18M8 6V4h8v2M19 6l-1 14H6L5 6"/><path d="M10 11v6M14 11v6"/>',
  check: '<path d="M20 6 9 17l-5-5"/>',
  sort: '<path d="M7 4v16M3 16l4 4 4-4M17 20V4M13 8l4-4 4 4"/>'
};
function ic(name, size = 18, sw = 2) {
  return '<svg xmlns="http://www.w3.org/2000/svg" width="' + size + '" height="' + size +
    '" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="' + sw +
    '" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' + (P[name] || "") + "</svg>";
}

function add(parent, tag, text, cls) {
  const el = document.createElement(tag);
  if (text != null) el.textContent = text;
  if (cls) el.className = cls;
  if (parent) parent.appendChild(el);
  return el;
}
function btn(parent, html, cls, title) {
  const b = add(parent, "button", null, cls);
  b.type = "button";
  b.innerHTML = html;
  if (title) { b.title = title; b.setAttribute("aria-label", title); }
  return b;
}
function ms(v) {
  if (!v) return 0;
  if (typeof v === "number") return v;
  if (typeof v.toMillis === "function") return v.toMillis();
  if (v.seconds) return v.seconds * 1000;
  const t = new Date(v).getTime();
  return isNaN(t) ? 0 : t;
}
function shortDate(t) {
  if (!t) return "";
  const d = new Date(t);
  const now = new Date();
  return d.toLocaleDateString("en-GB", d.getFullYear() === now.getFullYear()
    ? { day: "numeric", month: "short" } : { day: "numeric", month: "short", year: "numeric" });
}
// "MOCK V-0426" and "Mock V-0426" look the same in the list
export function niceTitle(t) {
  return String(t || "").replace(/^\s*mock\b/i, "Mock").trim();
}
function statusOf(item) {
  if (item.forMock) return "M";
  const ids = Array.isArray(item.batchIds) ? item.batchIds : [];
  return ids.length ? "P" : "H";
}
const STATUS = { P: ["Practice", "tl-pr"], M: ["Mock only", "tl-mk"], H: ["Hidden", "tl-hd"] };

function toast(text, bad) {
  const t = add(document.body, "div", text, "tl-toast" + (bad ? " bad" : ""));
  setTimeout(() => t.remove(), 2600);
}

function style() {
  if (document.getElementById("eaTlCss")) return;
  const s = document.createElement("style");
  s.id = "eaTlCss";
  s.textContent = `
.tl{color:#10173A;font-size:14px}
.tl button{font-family:inherit}
.tl-bar{display:flex;gap:8px;align-items:center;margin:0 0 9px;flex-wrap:wrap}
.tl-search{flex:1;min-width:170px;display:flex;align-items:center;gap:8px;background:#fff;border:1px solid #DDE2EE;border-radius:12px;padding:0 12px;color:#8A93AB}
.tl-search input{flex:1;border:0!important;border-radius:0!important;outline:0!important;padding:11px 0!important;margin:0!important;font-size:14px;background:transparent!important;box-shadow:none!important;min-width:0;width:auto!important;color:#10173A}
.tl-new{display:flex;align-items:center;gap:6px;background:#283593;color:#fff;border:0;border-radius:12px;padding:11px 14px;font-weight:700;font-size:13.5px;cursor:pointer;white-space:nowrap}
.tl-new.on{background:#E8EDFF;color:#283593}
.tl-sel{appearance:auto;background:#fff;border:1px solid #DDE2EE;border-radius:12px;padding:9px 10px!important;margin:0!important;font-size:13px;font-weight:600;color:#1C2340;width:auto!important;max-width:190px}
.tl-order{display:flex;align-items:center;gap:6px;background:#283593;color:#fff;border:0;border-radius:12px;padding:9px 12px;font-weight:700;font-size:13px;cursor:pointer;white-space:nowrap}
.tl-chips{display:flex;flex-wrap:wrap;gap:6px;margin:0 0 12px}
.tl-chip{padding:6px 11px;border-radius:20px;font-size:12.5px;font-weight:700;background:#fff;border:1px solid #DDE2EE;color:#3A4560;cursor:pointer}
.tl-chip i{font-style:normal;opacity:.65;margin-left:3px}
.tl-chip.on{background:#1A2270;color:#fff;border-color:#1A2270}
.tl-banner{display:flex;align-items:center;gap:10px;background:#ECEEFB;border:1px dashed #283593;border-radius:12px;padding:10px 12px;margin:0 0 12px;font-size:13px;color:#1A2270;font-weight:600;flex-wrap:wrap}
.tl-banner span{flex:1;min-width:160px}
.tl-save{background:#17724B;color:#fff;border:0;border-radius:10px;padding:9px 14px;font-weight:700;cursor:pointer}
.tl-cancel{background:#fff;color:#3A4560;border:1px solid #DDE2EE;border-radius:10px;padding:8px 12px;font-weight:700;cursor:pointer}
.tl-f{background:#fff;border:1px solid #E3E7F2;border-radius:14px;margin:0 0 12px;overflow:hidden}
.tl-fh{display:flex;align-items:center;gap:10px;padding:11px 13px;background:#F7F8FD;cursor:pointer;user-select:none}
.tl-f.open .tl-fh{border-bottom:1px solid #EDF0F7}
.tl-fh .tl-fi{color:#283593;display:flex}
.tl-ft{flex:1;font-weight:800;font-size:15px;color:#1A2270;min-width:0}
.tl-ft small{display:block;font-weight:500;color:#65718A;font-size:12px;margin-top:1px}
.tl-cnt{background:#283593;color:#fff;border-radius:20px;padding:2px 9px;font-size:12px;font-weight:700}
.tl-chev{color:#5B6478;display:flex;transition:transform .15s}
.tl-f:not(.open) .tl-rows{display:none}
.tl-f.open .tl-chev{transform:rotate(90deg)}
.tl-num{min-width:26px;height:26px;border-radius:8px;background:#1A2270;color:#fff;font-weight:800;font-size:13px;display:flex;align-items:center;justify-content:center;flex:none;padding:0 4px;box-sizing:border-box}
.tl-fh .tl-num{background:#E0A93B;color:#3A2700}
.tl-r{display:flex;align-items:flex-start;gap:10px;padding:11px 13px;border-bottom:1px solid #F0F2F8;background:#fff}
.tl-r:last-child{border-bottom:0}
.tl-tile{width:36px;height:36px;border-radius:10px;display:flex;align-items:center;justify-content:center;flex:none}
.tl-main{flex:1;min-width:0}
.tl-t{font-weight:700;font-size:15px;color:#10173A;line-height:1.3;word-break:break-word}
.tl-pill{display:inline-block;font-size:11px;font-weight:700;padding:2px 7px;border-radius:6px;white-space:nowrap;vertical-align:2px;margin-left:4px}
.tl-pr{background:#E5F4EC;color:#17724B}.tl-mk{background:#FDE8EB;color:#B0102A}.tl-hd{background:#EEF0F5;color:#5B6478}
.tl-m1{font-size:12.5px;color:#3A4560;margin-top:3px}
.tl-m2{font-size:12px;color:#7A839B;margin-top:2px}
.tl-dot{color:#B6BCCD;margin:0 4px}
.tl-c{display:none}
.tl-kebab{border:0;background:transparent;color:#5B6478;padding:6px;border-radius:8px;cursor:pointer;display:flex;flex:none}
.tl-kebab:hover{background:#EEF1F7}
.tl-edit{display:none}
html.ea-dark #pageContent .tl-search input.tl-q,html.ea-dark #pageContent .tl-search input.tl-q:focus{background:transparent!important;background-color:transparent!important;border:0!important;box-shadow:none!important}
.tl-search:focus-within{border-color:#526BEE}
.tl-page{padding:5px}
.tl-page .tl-pt{margin:14px 0 2px;font-size:21px;font-weight:800;color:#141C5E;overflow-wrap:anywhere}
.tl-page .tl-ps{margin:0 0 4px;font-size:13px;color:#7A839B}
.tl-pback{display:inline-flex;align-items:center;gap:6px;border:0;border-radius:12px;padding:11px 15px;background:#ECEEFB;color:#1A2270;font-weight:700;font-size:14px;cursor:pointer;font-family:inherit}
html.ea-dark .tl-page .tl-pt{color:#EEF0FA}
html.ea-dark .tl-page .tl-ps{color:#9AA3C7}
html.ea-dark .tl-pback{background:#252C5A;color:#C3CBFF}
.tl-x{padding:0 13px 6px;border-bottom:1px solid #F0F2F8;background:#FAFBFE}
.tl-ud{display:flex;gap:4px;flex:none;align-items:center}
.tl-ud button{width:32px;height:30px;border-radius:8px;border:0;background:#E8EDFF;color:#283593;display:flex;align-items:center;justify-content:center;cursor:pointer;padding:0}
.tl-ud button:disabled{background:#F1F3F8;color:#C3C8D6;cursor:default}
.tl-grip{color:#5B6478;display:flex;cursor:grab;touch-action:none;padding:4px}
.tl-pos{width:42px!important;padding:4px 2px!important;margin:0!important;text-align:center;border:1px solid #C9D1E0;border-radius:8px;font-weight:800;font-size:13px}
.tl-dragging{background:#FFFBEF!important;outline:2px solid #E0A93B;position:relative;z-index:2;box-shadow:0 8px 20px rgba(17,26,48,.18)}
.tl-head{display:none}
.tl-numc{display:flex;flex:none}
.tl-note{font-size:12px;color:#65718A;margin:4px 0 0}
.tl-empty{padding:14px;color:#65718A;font-size:13px}
.tl-sheetbg{position:fixed;inset:0;background:rgba(16,23,58,.45);z-index:99998;display:flex;align-items:flex-end;justify-content:center}
.tl-sheet{background:#fff;width:100%;max-width:460px;border-radius:20px 20px 0 0;padding:10px 16px 18px;max-height:85vh;overflow:auto;box-sizing:border-box}
.tl-handle{width:42px;height:5px;border-radius:4px;background:#D5DAE6;margin:0 auto 10px}
.tl-sh{font-weight:800;font-size:16px;color:#1A2270;padding:2px 6px 8px}
.tl-si{display:flex;align-items:center;gap:12px;padding:12px 6px;width:100%;border:0;border-bottom:1px solid #F0F2F8;background:#fff;text-align:left;font-size:15px;font-weight:600;color:#10173A;cursor:pointer}
.tl-si:last-child{border-bottom:0}
.tl-si svg{color:#283593;flex:none}
.tl-si small{display:block;font-size:12px;color:#7A839B;font-weight:500}
.tl-si.del,.tl-si.del svg{color:#C0392B}
.tl-si.on{background:#ECEEFB;border-radius:10px}
.tl-fin{display:flex;gap:8px;margin:10px 0 0}
.tl-fin input{flex:1;margin:0!important;padding:10px!important;border:1px solid #C9D1E0;border-radius:10px;font-size:14px}
.tl-toast{position:fixed;left:50%;bottom:90px;transform:translateX(-50%);background:#10173A;color:#fff;padding:10px 16px;border-radius:12px;font-size:14px;font-weight:600;z-index:99999;max-width:90vw}
.tl-toast.bad{background:#C0392B}
@media (min-width:900px){
  .tl-sheetbg{align-items:center}
  .tl-sheet{border-radius:16px}
  .tl-head{display:grid}
  .tl-head,.tl-r.tl-row{display:grid;grid-template-columns:58px minmax(190px,2.2fr) 1.7fr 104px 1.3fr 84px 96px 96px;align-items:center;gap:10px}
  .tl-head{padding:9px 13px;font-size:11px;color:#65718A;letter-spacing:.6px;text-transform:uppercase;font-weight:700;background:#FAFBFE;border:1px solid #E3E7F2;border-radius:12px;margin:0 0 8px}
  .tl-r.tl-row .tl-m1,.tl-r.tl-row .tl-m2,.tl-r.tl-row .tl-main .tl-pill{display:none}
  .tl-r.tl-row .tl-c{display:block;font-size:13px;color:#3A4560}
  .tl-r.tl-row .tl-lead{display:flex;align-items:center;gap:9px;min-width:0}
  .tl-r.tl-row .tl-tile{width:30px;height:30px}
  .tl-r.tl-row .tl-edit{display:inline-block;background:#E8EDFF;color:#283593;border:0;border-radius:8px;padding:6px 11px;font-weight:700;font-size:12.5px;cursor:pointer}
  .tl-act{display:flex;justify-content:flex-end;align-items:center;gap:4px}
}
@media (max-width:899px){ .tl-numc:empty{display:none} .tl-ordering .tl-tile{display:none} .tl-lead{display:flex;gap:10px;flex:1;min-width:0} .tl-act{display:flex;align-items:center;gap:4px} }
`;
  document.head.appendChild(s);
}

// ---------- bottom sheet
function sheet(title) {
  const bg = add(document.body, "div", null, "tl-sheetbg");
  const box = add(bg, "div", null, "tl-sheet");
  add(box, "div", null, "tl-handle");
  if (title) add(box, "div", title, "tl-sh");
  const close = () => bg.remove();
  bg.addEventListener("click", e => { if (e.target === bg) close(); });
  return { box, close };
}
function sheetItem(box, iconName, text, sub, cls) {
  const b = btn(box, ic(iconName, 20), "tl-si" + (cls ? " " + cls : ""));
  const d = add(b, "div", text);
  if (sub) add(d, "small", sub);
  return b;
}

// =====================================================
// MAIN
// =====================================================
let comeBack = null;        // after saving: show the same test in the list again

export async function organiseTests(o) {
  style();
  const skill = o.skill;
  const KEY = "eaTl_" + skill;
  const items = o.items || [];
  const attempts = o.attempts || [];
  const [tintBg, tintFg] = SKILL_TINT[skill] || SKILL_TINT.listening;

  let saved = [];
  try { saved = await loadFolderOrder(skill, true); } catch (e) { saved = []; }

  // remembered choices on this device
  let st = {};
  try { st = JSON.parse(localStorage.getItem(KEY) || "{}"); } catch (e) { st = {}; }
  const state = {
    q: "", sort: st.sort || "serial", batch: "", folder: "", status: "all",
    closed: new Set(st.closed || []), ordering: false, open: null
  };
  const remember = () => {
    try { localStorage.setItem(KEY, JSON.stringify({ sort: state.sort, closed: [...state.closed] })); } catch (e) {}
  };

  const usedOf = id => attempts.filter(a => a.practiceId === id);
  const waitingOf = id => usedOf(id).filter(a => a.status !== "reviewed").length;

  // the create form waits behind "+ New" when there are tests
  const form = o.form;
  const list = o.list;
  list.innerHTML = "";
  const root = add(list, "div", null, "tl");

  const bar1 = add(root, "div", null, "tl-bar");
  const sWrap = add(bar1, "label", null, "tl-search");
  sWrap.innerHTML = ic("search", 16);
  const search = add(sWrap, "input");
  search.type = "search";
  search.className = "tl-q";              // page-skin.js draws a box around inputs without a class
  search.placeholder = "Search " + (o.label || skill).toLowerCase() + " tests…";
  const newBtn = btn(bar1, ic("plus", 16, 2.5) + "<span>New</span>", "tl-new");
  if (form) {
    const showForm = on => {
      form.style.display = on ? "" : "none";
      newBtn.classList.toggle("on", on);
      newBtn.querySelector("span").textContent = on ? "Close" : "New";
    };
    showForm(!items.length || !!o.formOpen);
    newBtn.addEventListener("click", () => {
      const on = form.style.display === "none";
      showForm(on);
      if (on) form.scrollIntoView({ behavior: "smooth", block: "start" });
    });
  } else newBtn.style.display = "none";

  const bar2 = add(root, "div", null, "tl-bar");
  const sortSel = add(bar2, "select", null, "tl-sel");
  [["serial", "Serial (our order)"], ["new", "Newest first"], ["old", "Oldest first"],
   ["name", "Name A–Z"], ["used", "Most attempts"]].forEach(([v, t]) => { const op = add(sortSel, "option", t); op.value = v; });
  sortSel.value = state.sort;
  const batchSel = add(bar2, "select", null, "tl-sel");
  add(batchSel, "option", "All batches").value = "";
  (o.batches || []).forEach(b => { const op = add(batchSel, "option", b.name || b.id); op.value = b.id; });
  const folderSel = add(bar2, "select", null, "tl-sel");
  const orderBtn = btn(bar2, ic("grip", 15) + "Change order", "tl-order");

  const chips = add(root, "div", null, "tl-chips");
  const banner = add(root, "div", null, "tl-banner");
  banner.style.display = "none";
  add(banner, "span", "Drag ⠿, tap ▲ ▼ or type a number to move tests. Folders move too. Nothing changes until you press Save order.");
  const cancelBtn = btn(banner, "Cancel", "tl-cancel");
  const saveBtn = btn(banner, "Save order", "tl-save");

  const head = add(root, "div", null, "tl-head");
  ["#", "Test", "Details", "Status", "Visible to", "Attempts", "Last change", ""].forEach(t => add(head, "div", t));
  const body = add(root, "div");
  add(root, "p", "Gold number = folder order · blue number = test order in the folder. Students see the same order.", "tl-note");

  // working order for "Change order"
  let work = null;   // { folders: [name], ids: {name: [id]} }

  function grouped() {
    const ordered = orderItems(items, skill, saved);
    const names = folderList(items, skill, saved);
    const map = {};
    names.forEach(n => { map[n] = []; });
    ordered.forEach(it => { (map[folderOf(it, skill)] = map[folderOf(it, skill)] || []).push(it); });
    return { names, map };
  }

  function sorter() {
    if (state.sort === "new") return (a, b) => ms(b.createdAt) - ms(a.createdAt);
    if (state.sort === "old") return (a, b) => ms(a.createdAt) - ms(b.createdAt);
    if (state.sort === "name") return (a, b) => niceTitle(a.title).localeCompare(niceTitle(b.title), undefined, { numeric: true });
    if (state.sort === "used") return (a, b) => usedOf(b.id).length - usedOf(a.id).length;
    return bySerial;
  }

  function fits(it) {
    if (state.status !== "all" && statusOf(it) !== state.status) return false;
    if (state.folder && folderOf(it, skill) !== state.folder) return false;
    if (state.batch) {
      const ids = Array.isArray(it.batchIds) ? it.batchIds : [];
      if (!ids.includes("ALL") && !ids.includes(state.batch)) return false;
    }
    if (state.q) {
      const hay = (niceTitle(it.title) + " " + (it.title || "") + " " + folderOf(it, skill)).toLowerCase();
      if (!hay.includes(state.q)) return false;
    }
    return true;
  }

  function drawChips() {
    chips.innerHTML = "";
    const pool = items.filter(it => {
      const keep = state.status; state.status = "all";
      const ok = fits(it); state.status = keep; return ok;
    });
    const n = s => pool.filter(it => s === "all" || statusOf(it) === s).length;
    [["all", "All"], ["P", "Practice"], ["M", "Mock only"], ["H", "Hidden"]].forEach(([k, t]) => {
      const c = btn(chips, t + "<i>" + n(k) + "</i>", "tl-chip" + (state.status === k ? " on" : ""));
      c.addEventListener("click", () => { state.status = k; draw(); });
    });
  }

  function drawFolderSel() {
    const names = folderList(items, skill, saved);
    folderSel.innerHTML = "";
    add(folderSel, "option", "All folders").value = "";
    names.forEach(n => { add(folderSel, "option", n).value = n; });
    if (state.folder && !names.includes(state.folder)) state.folder = "";
    folderSel.value = state.folder;
  }

  function draw() {
    drawChips();
    body.innerHTML = "";
    const ordering = state.ordering;
    banner.style.display = ordering ? "" : "none";
    root.classList.toggle("tl-ordering", ordering);
    orderBtn.style.display = ordering ? "none" : "";
    [search, sortSel, batchSel, folderSel].forEach(el => { el.disabled = ordering; });
    chips.style.display = ordering ? "none" : "";

    const { names, map } = grouped();
    const folders = ordering ? work.folders : names;
    const filtering = !!(state.q || state.batch || state.folder || state.status !== "all");
    const sort = sorter();
    let shown = 0;

    folders.forEach((name, fi) => {
      let rows = ordering
        ? work.ids[name].map(id => items.find(i => i.id === id)).filter(Boolean)
        : (map[name] || []).filter(fits).sort(sort);
      if (!rows.length && (filtering || !ordering)) return;
      shown += rows.length;
      const open = ordering || filtering || !state.closed.has(name);
      const f = add(body, "div", null, "tl-f" + (open ? " open" : ""));
      f.dataset.folder = name;
      const fh = add(f, "div", null, "tl-fh");
      if (state.sort === "serial" || ordering) add(fh, "div", String(fi + 1), "tl-num");
      add(fh, "span", null, "tl-fi").innerHTML = ic("folder", 18);
      const ft = add(fh, "div", name, "tl-ft");
      add(ft, "small", rows.length + (rows.length === 1 ? " test" : " tests"));
      if (ordering) {
        const ud = add(fh, "div", null, "tl-ud");
        const up = btn(ud, ic("up", 16, 2.5), "", "Move folder up");
        const dn = btn(ud, ic("dn", 16, 2.5), "", "Move folder down");
        up.disabled = fi === 0;
        dn.disabled = fi === folders.length - 1;
        up.addEventListener("click", e => { e.stopPropagation(); swap(work.folders, fi, fi - 1); draw(); });
        dn.addEventListener("click", e => { e.stopPropagation(); swap(work.folders, fi, fi + 1); draw(); });
        const g = add(fh, "span", null, "tl-grip");
        g.innerHTML = ic("grip", 20);
        dragger(g, f, body, ".tl-f", readFolders);
      } else {
        add(fh, "span", String(rows.length), "tl-cnt");
        add(fh, "span", null, "tl-chev").innerHTML = ic("right", 18);
        fh.addEventListener("click", () => {
          if (filtering) return;
          if (state.closed.has(name)) state.closed.delete(name); else state.closed.add(name);
          remember();
          f.classList.toggle("open");
        });
      }
      const box = add(f, "div", null, "tl-rows");
      rows.forEach((it, ri) => row(box, it, ri, rows.length, name, ordering));
    });
    if (!shown && !ordering) add(body, "div", items.length ? "No test matches." : "Nothing created yet.", "tl-empty");
  }

  function swap(arr, a, b) {
    if (b < 0 || b >= arr.length) return;
    const t = arr[a]; arr[a] = arr[b]; arr[b] = t;
  }

  function row(box, it, ri, count, fname, ordering) {
    const s = statusOf(it);
    const used = usedOf(it.id).length;
    const wait = o.waiting ? waitingOf(it.id) : 0;
    const r = add(box, "div", null, "tl-r tl-row");
    r.dataset.id = it.id;

    // # column
    const numCell = add(r, "div", null, "tl-numc");
    if (ordering) {
      const pos = add(numCell, "input", null, "tl-pos");
      pos.type = "number"; pos.min = "1"; pos.max = String(count); pos.value = String(ri + 1);
      pos.setAttribute("value", String(ri + 1));
      pos.setAttribute("aria-label", "Place");
      pos.addEventListener("change", () => {
        const ids = work.ids[fname];
        const to = Math.max(1, Math.min(count, parseInt(pos.value, 10) || ri + 1)) - 1;
        ids.splice(to, 0, ids.splice(ri, 1)[0]);
        draw();
      });
    } else if (state.sort === "serial") add(numCell, "div", String(ri + 1), "tl-num");

    const lead = add(r, "div", null, "tl-lead");
    const tile = add(lead, "div", null, "tl-tile");
    tile.style.cssText = "background:" + tintBg + ";color:" + tintFg;
    tile.innerHTML = ic(SKILL_ICON[skill] || "book", 18);
    const main = add(lead, "div", null, "tl-main");
    const t = add(main, "div", niceTitle(it.title) || (o.label || "Test"), "tl-t");
    add(t, "span", STATUS[s][0], "tl-pill " + STATUS[s][1]);
    const facts = (o.facts ? o.facts(it) : []).filter(Boolean);
    const m1 = add(main, "div", null, "tl-m1");
    m1.textContent = facts.join("  ·  ");
    const changed = ms(it.updatedAt) || ms(it.createdAt);
    const vis = o.audience ? o.audience(it) : "";
    const m2 = [String(vis).replace(/^🎯\s*/, ""), used + (used === 1 ? " attempt" : " attempts") + (wait ? " · " + wait + " waiting" : ""),
      changed ? (it.updatedAt ? "Edited " : "Added ") + shortDate(changed) : ""].filter(Boolean);
    add(main, "div", m2.join("  ·  "), "tl-m2");

    // laptop cells
    add(r, "div", facts.join(" · "), "tl-c");
    const sc = add(r, "div", null, "tl-c");
    add(sc, "span", STATUS[s][0], "tl-pill " + STATUS[s][1]).style.marginLeft = "0";
    add(r, "div", String(vis).replace(/^🎯\s*/, ""), "tl-c");
    add(r, "div", used + (wait ? " (" + wait + " waiting)" : ""), "tl-c");
    add(r, "div", changed ? shortDate(changed) + (it.updatedAt && it.updatedByName ? ", " + it.updatedByName : "") : "–", "tl-c");

    const act = add(r, "div", null, "tl-act");
    if (ordering) {
      const ud = add(act, "div", null, "tl-ud");
      const up = btn(ud, ic("up", 16, 2.5), "", "Move up");
      const dn = btn(ud, ic("dn", 16, 2.5), "", "Move down");
      up.disabled = ri === 0;
      dn.disabled = ri === count - 1;
      up.addEventListener("click", () => { swap(work.ids[fname], ri, ri - 1); draw(); });
      dn.addEventListener("click", () => { swap(work.ids[fname], ri, ri + 1); draw(); });
      const g = add(act, "span", null, "tl-grip");
      g.innerHTML = ic("grip", 20);
      dragger(g, r, box, ".tl-r", () => readRows(box, fname));
    } else {
      const eb = btn(act, "Edit", "tl-edit");
      eb.addEventListener("click", () => openCard(r, it, "edit"));
      const k = btn(act, ic("dots", 20), "tl-kebab", "More");
      k.addEventListener("click", () => menu(it, r));
    }
  }

  // ---------- open the page's own card (edit form, delete checks)
  function pageCard(it) {
    const card = o.card(it);
    const buttons = [...card.querySelectorAll("button")];
    const find = word => buttons.find(b => new RegExp("^\\W*" + word + "\\b", "i").test((b.textContent || "").trim()));
    return { card, edit: find("Edit"), del: find("Delete") };
  }
  // Edit opens on its own page: everything else in the page is hidden until "Back"
  const forms = new Map();                 // a form closed without saving keeps what was typed
  function openPage(it) {
    const host = document.getElementById("pageContent");
    let pc = forms.get(it.id);
    if (!pc) { pc = pageCard(it); forms.set(it.id, pc); }
    // "All tests" page (no form of its own): its Edit button goes to the Listening / Reading… page
    if (!o.form || !host || !host.contains(root) || !pc.edit) return false;
    const y = window.scrollY;
    const page = document.createElement("div");
    page.className = "tl-page";
    const back = btn(page, "← Back to " + (o.label || "all") + " tests", "tl-pback");
    add(page, "div", "Edit: " + (niceTitle(it.title) || "Test"), "tl-pt");
    add(page, "p", "Changes are saved only when you press Save.", "tl-ps");
    pc.card.style.margin = "10px 0";
    page.appendChild(pc.card);
    const hidden = [...host.children, document.getElementById("eamTabs")].filter(Boolean)
      .map(el => [el, el.style.display]);
    hidden.forEach(([el]) => { el.style.display = "none"; });
    host.appendChild(page);
    if (!pc.opened) { pc.opened = true; pc.edit.click(); }
    pc.edit.style.display = "none";        // the form is already open here
    window.scrollTo(0, 0);
    const close = () => {
      watch.disconnect();
      page.remove();
      hidden.forEach(([el, d]) => { el.style.display = d; });
    };
    // saved or deleted: the page draws its list again, so this form is finished
    const watch = new MutationObserver(() => {
      if (list.contains(root)) return;
      close();
      comeBack = { skill, id: it.id };
    });
    watch.observe(list, { childList: true });
    back.addEventListener("click", () => {
      close();
      window.scrollTo(0, y);
      setTimeout(() => window.scrollTo(0, y), 80);   // the phone's Back button moves the page once more
    });
    return true;
  }

  function openCard(r, it, what) {
    if (what === "edit" && openPage(it)) return;
    const next = r.nextElementSibling;
    if (next && next.classList.contains("tl-x")) { next.remove(); return; }
    const x = document.createElement("div");
    x.className = "tl-x";
    r.after(x);
    const pc = pageCard(it);
    pc.card.style.margin = "8px 0";
    x.appendChild(pc.card);
    if (what === "edit" && pc.edit) pc.edit.click();
    x.scrollIntoView({ behavior: "smooth", block: "nearest" });
  }

  // ---------- ⋮ menu
  function menu(it, r) {
    const s = statusOf(it);
    const used = usedOf(it.id).length;
    const sh = sheet(niceTitle(it.title) || "Test");
    sheetItem(sh.box, "edit", "Edit questions", "Opens the test form").addEventListener("click", () => {
      sh.close(); openCard(r, it, "edit");
    });
    sheetItem(sh.box, "copy", "Make a copy", "The copy is hidden until you choose who sees it").addEventListener("click", async () => {
      sh.close(); await copyTest(it);
    });
    if (s === "P") {
      sheetItem(sh.box, "eyeoff", "Hide from students", "Results stay. Students can't open it.").addEventListener("click", async () => {
        sh.close(); await setVisible(it, false);
      });
    } else if (s === "H") {
      sheetItem(sh.box, "eye", "Show to all batches", "Students can open it again").addEventListener("click", async () => {
        sh.close(); await setVisible(it, true);
      });
    }
    sheetItem(sh.box, "move", "Move to folder", "Now in: " + folderOf(it, skill)).addEventListener("click", () => {
      sh.close(); moveSheet(it);
    });
    if (o.results) {
      sheetItem(sh.box, "chart", "See results", used + (used === 1 ? " attempt" : " attempts")).addEventListener("click", () => {
        sh.close(); o.results(it);
      });
    }
    sheetItem(sh.box, "trash", "Delete", "Asks again before deleting", "del").addEventListener("click", () => {
      sh.close();
      const pc = pageCard(it);
      if (pc.del && !pc.del.disabled) pc.del.click();
      else openCard(r, it, "view");   // shows why it can't be deleted
    });
  }

  async function setVisible(it, on) {
    try {
      await updateDoc(doc(db, "practiceItems", it.id), {
        batchIds: on ? ["ALL"] : [], forMock: false,
        updatedAt: serverTimestamp(), updatedByName: (o.me && o.me.name) || "Admin"
      });
      toast(on ? "Shown to all batches" : "Hidden from students");
      await o.reload();
    } catch (e) { toast("Could not change: " + e.message, true); }
  }

  async function copyTest(it) {
    if (!(await window.eaConfirm("Make a copy of “" + (niceTitle(it.title) || "this test") + "”? The copy is hidden until you choose who can see it."))) return;
    try {
      const data = { ...it };
      delete data.id;
      delete data.updatedAt; delete data.updatedByName;
      const fresh = {
        ...data, title: (it.title || "Test") + " (copy)", batchIds: [], forMock: false,
        sortOrder: typeof it.sortOrder === "number" ? it.sortOrder + 5 : null,
        createdBy: (o.me && o.me.uid) || null, createdByName: (o.me && o.me.name) || "Admin", createdAt: serverTimestamp()
      };
      if (skill === "listening" || skill === "reading") {
        await withStaffKeys([data]);
        await saveTest(null, fresh, skill);
      } else {
        await setDoc(doc(collection(db, "practiceItems")), fresh);
      }
      toast("Copy made (hidden)");
      await o.reload();
    } catch (e) { toast("Could not copy: " + e.message, true); }
  }

  function moveSheet(it) {
    const sh = sheet("Move “" + (niceTitle(it.title) || "test") + "” to");
    const now = folderOf(it, skill);
    const names = [...new Set([...folderList(items, skill, saved), ...(DEFAULT_FOLDERS[skill] || [])])];
    const go = async name => {
      sh.close();
      try {
        await updateDoc(doc(db, "practiceItems", it.id), { folder: name || null, sortOrder: null });
        toast(name ? "Moved to " + name : "Folder chosen by the app");
        await o.reload();
      } catch (e) { toast("Could not move: " + e.message, true); }
    };
    names.forEach(n => {
      const b = sheetItem(sh.box, n === now ? "check" : "folder", n, null, n === now ? "on" : "");
      b.addEventListener("click", () => { if (n !== now) go(n); else sh.close(); });
    });
    if (it.folder) sheetItem(sh.box, "folder", "Let the app choose", "By name, Cambridge book or task").addEventListener("click", () => go(null));
    const fin = add(sh.box, "div", null, "tl-fin");
    const inp = add(fin, "input");
    inp.placeholder = "New folder name";
    inp.maxLength = 40;
    const ok = btn(fin, "Move", "tl-save");
    ok.addEventListener("click", () => { const v = inp.value.trim(); if (v) go(v); else inp.focus(); });
  }

  // ---------- drag to move (finger or mouse)
  function dragger(handle, el, container, sel, done) {
    handle.addEventListener("pointerdown", e => {
      e.preventDefault();
      handle.setPointerCapture(e.pointerId);
      el.classList.add("tl-dragging");
      const move = ev => {
        const others = [...container.querySelectorAll(":scope > " + sel)].filter(x => x !== el);
        let placed = false;
        for (const x of others) {
          const b = x.getBoundingClientRect();
          if (ev.clientY < b.top + b.height / 2) { container.insertBefore(el, x); placed = true; break; }
        }
        if (!placed) container.appendChild(el);
        if (ev.clientY < 70) window.scrollBy(0, -12);
        else if (ev.clientY > window.innerHeight - 70) window.scrollBy(0, 12);
      };
      const up = () => {
        handle.removeEventListener("pointermove", move);
        handle.removeEventListener("pointerup", up);
        handle.removeEventListener("pointercancel", up);
        el.classList.remove("tl-dragging");
        done();
        draw();
      };
      handle.addEventListener("pointermove", move);
      handle.addEventListener("pointerup", up);
      handle.addEventListener("pointercancel", up);
    });
  }
  function readRows(box, fname) {
    work.ids[fname] = [...box.querySelectorAll(":scope > .tl-r")].map(x => x.dataset.id);
  }
  function readFolders() {
    work.folders = [...body.querySelectorAll(":scope > .tl-f")].map(x => x.dataset.folder);
  }

  // ---------- change order on / save / cancel
  orderBtn.addEventListener("click", () => {
    state.q = ""; search.value = ""; state.batch = ""; batchSel.value = ""; state.folder = ""; folderSel.value = "";
    state.status = "all"; state.sort = "serial"; sortSel.value = "serial";
    const { names, map } = grouped();
    work = { folders: [...names], ids: {} };
    names.forEach(n => { work.ids[n] = (map[n] || []).map(i => i.id); });
    state.ordering = true;
    draw();
  });
  cancelBtn.addEventListener("click", () => { state.ordering = false; work = null; draw(); });
  saveBtn.addEventListener("click", async () => {
    saveBtn.disabled = true;
    saveBtn.textContent = "Saving…";
    try {
      const writes = [];
      work.folders.forEach(n => work.ids[n].forEach((id, i) => {
        const it = items.find(x => x.id === id);
        if (it && it.sortOrder !== (i + 1) * 10) writes.push([id, (i + 1) * 10]);
      }));
      for (let i = 0; i < writes.length; i += 400) {
        const b = writeBatch(db);
        writes.slice(i, i + 400).forEach(([id, n]) => b.update(doc(db, "practiceItems", id), { sortOrder: n }));
        await b.commit();
      }
      await setDoc(doc(db, "appSettings", "testOrder_" + skill),
        { folders: work.folders, updatedAt: serverTimestamp() }, { merge: true });
      forgetFolderOrder(skill);
      state.ordering = false;
      toast("Order saved");
      await o.reload();
    } catch (e) {
      toast("Could not save the order: " + e.message, true);
      saveBtn.disabled = false;
      saveBtn.textContent = "Save order";
    }
  });

  // ---------- filters
  let timer = null;
  search.addEventListener("input", () => {
    clearTimeout(timer);
    timer = setTimeout(() => { state.q = search.value.trim().toLowerCase(); draw(); }, 150);
  });
  sortSel.addEventListener("change", () => { state.sort = sortSel.value; remember(); draw(); });
  batchSel.addEventListener("change", () => { state.batch = batchSel.value; draw(); });
  folderSel.addEventListener("change", () => { state.folder = folderSel.value; draw(); });

  drawFolderSel();
  draw();
  if (comeBack && comeBack.skill === skill && o.form) {
    const r = [...root.querySelectorAll(".tl-r")].find(x => x.dataset.id === comeBack.id);
    if (r) r.scrollIntoView({ block: "center" });
    comeBack = null;
  }
}
