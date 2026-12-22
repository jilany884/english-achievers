// =====================================================
// ENGLISH ACHIEVERS – ADMIN PAGES, ONE CLEAN LOOK
// Used by Teachers, Batches and Homework Monitoring:
// - head():   small red label, page title, one line, buttons
// - stats():  3–4 key numbers at the top
// - search(): a search box that filters the list as you type
// - rows():   a clean table on a laptop, cards on a phone;
//             tap a row to open its details (the old controls)
// Only the look is new: every button keeps its old job.
// =====================================================

import { icon } from "./theme.js";

const CSS = `
.ea-adm{color:#141C5E}
.ea-ahead{display:flex;flex-wrap:wrap;align-items:flex-end;justify-content:space-between;gap:12px;margin:2px 0 16px}
.ea-ahead small{display:block;font-size:11.5px;letter-spacing:1.6px;font-weight:800;color:#C8102E}
.ea-ahead h2{margin:4px 0 2px;font-size:24px;line-height:1.2;color:#141C5E}
.ea-ahead p{margin:0;color:#5A6482;font-size:14px;line-height:1.5}
.ea-aact{display:flex;gap:8px;flex-wrap:wrap}
.ea-abtn{display:inline-flex;align-items:center;justify-content:center;gap:7px;height:42px;min-width:42px;padding:0 16px;border-radius:12px;border:1px solid #C9CEF0;
  background:#fff;color:#283593;font-weight:700;font-size:14px;cursor:pointer;width:auto;margin:0;box-sizing:border-box}
.ea-abtn.ico{padding:0}
.ea-abtn.pri{background:#283593;border-color:#283593;color:#fff}
.ea-abtn:disabled{opacity:.6;cursor:default}
.ea-abtn i{display:inline-flex;line-height:0;font-style:normal}
.ea-stats{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:10px;margin:0 0 16px}
@media (min-width:760px){.ea-stats{grid-template-columns:repeat(4,minmax(0,1fr))}}
.ea-stat{background:#fff;border:1px solid #E3E6F3;border-radius:16px;padding:13px 14px;display:flex;gap:12px;align-items:center;min-width:0}
.ea-stat i{flex:none;display:grid;place-items:center;width:40px;height:40px;border-radius:12px;background:#ECEEFB;color:#283593;font-style:normal}
.ea-stat.red i{background:#FDE8EB;color:#C8102E}
.ea-stat.green i{background:#E4F5EC;color:#17724B}
.ea-stat b{display:block;font-size:21px;line-height:1.15;color:#141C5E}
.ea-stat span{display:block;font-size:12.5px;color:#5A6482;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.ea-stat > div{min-width:0;flex:1 1 auto}
@media (max-width:520px){.ea-stat{padding:12px;gap:10px}.ea-stat i{width:34px;height:34px}.ea-stat span{white-space:normal;line-height:1.3}}
.ea-panel{background:#fff;border:1px solid #E3E6F3;border-radius:18px;padding:16px;margin:0 0 16px}
.ea-panel h3{margin:0 0 4px;font-size:17px;color:#141C5E}
.ea-panel > p{margin:0 0 6px;color:#5A6482;font-size:13.5px}
.ea-fgrid{display:grid;gap:0 14px}
.ea-fgrid label{margin:12px 0 6px}
.ea-fgrid input,.ea-fgrid select{width:100%;box-sizing:border-box;padding:12px;margin:0;font-size:15px}
.ea-fgrid .ea-abtn{margin-top:14px}
@media (min-width:900px){
  .ea-fgrid{grid-template-columns:repeat(var(--n,3),minmax(0,1fr)) auto;align-items:end}
  .ea-fgrid .ea-abtn{margin-top:0;height:46px}
}
.ea-tools{display:flex;flex-wrap:wrap;gap:10px;align-items:center;margin:0 0 12px}
.ea-search{position:relative;flex:1 1 240px;min-width:0}
.ea-search i{position:absolute;left:12px;top:50%;transform:translateY(-50%);line-height:0;color:#7A84A0;font-style:normal;pointer-events:none}
.ea-search input{width:100%;box-sizing:border-box;height:44px;padding:0 12px 0 38px;margin:0;border-radius:12px;border:1px solid #DDE1F2;background:#fff;font-size:14.5px}
.ea-tools select{height:44px;padding:0 10px;border-radius:12px;border:1px solid #DDE1F2;background:#fff;font-size:14px;flex:1 1 150px;min-width:0;margin:0}
.ea-count{margin:0 0 10px;font-size:13px;color:#5A6482}
.ea-rows{background:#fff;border:1px solid #E3E6F3;border-radius:18px;overflow:hidden}
.ea-rowh{display:none}
.ea-row + .ea-row{border-top:1px solid #EEF0F8}
.ea-rmain{width:100%;display:flex;flex-wrap:wrap;align-items:center;gap:6px 12px;padding:14px 16px;border:0;margin:0;background:none;
  text-align:left;cursor:pointer;color:#141C5E;font:inherit;box-sizing:border-box;border-radius:0}
.ea-rmain:hover{background:#F7F8FD}
.ea-rmain:focus-visible{outline:2px solid #283593;outline-offset:-2px}
.ea-rc{font-size:13px;color:#5A6482;order:2;min-width:0}
.ea-rc[data-l]::before{content:attr(data-l) " ";font-weight:700;color:#8A93AE;font-size:11.5px;letter-spacing:.3px}
.ea-rc.main{order:0;flex:1 1 calc(100% - 44px);font-size:15px;color:#141C5E;font-weight:700}
.ea-rc.main::before{display:none}
.ea-rc.main small{display:block;font-weight:400;font-size:12.5px;color:#7A84A0;margin-top:2px;overflow-wrap:anywhere}
.ea-rchev{order:1;flex:none;display:grid;place-items:center;width:30px;height:30px;border-radius:9px;background:#ECEEFB;color:#283593;transition:transform .2s}
.ea-row.open .ea-rchev{transform:rotate(90deg)}
.ea-rmore{display:none;padding:4px 16px 16px;background:#FAFBFE;border-top:1px dashed #E3E6F3}
.ea-row.open .ea-rmore{display:block}
.ea-rmore h4{margin:12px 0 6px;font-size:13px;color:#283593}
.ea-pill{display:inline-block;padding:3px 10px;border-radius:999px;font-size:12px;font-weight:700;white-space:nowrap;background:#ECEEFB;color:#283593}
.ea-pill.ok{background:#E4F5EC;color:#17724B}
.ea-pill.off{background:#EEF0F4;color:#5A6482}
.ea-pill.warn{background:#FDE8EB;color:#C8102E}
@media (min-width:900px){.ea-only-phone{display:none!important}}
.ea-empty{padding:22px 16px;text-align:center;color:#5A6482;font-size:14px}
@media (min-width:900px){
  .ea-rowh{display:grid;grid-template-columns:var(--cols);gap:12px;padding:11px 16px;background:#F5F6FC;font-size:11.5px;font-weight:800;letter-spacing:.8px;color:#5A6482}
  .ea-rmain{display:grid;grid-template-columns:var(--cols);gap:12px;padding:13px 16px}
  .ea-rc,.ea-rc.main,.ea-rchev{order:0}
  .ea-rc{font-size:14px;color:#2B3460}
  .ea-rc[data-l]::before{display:none}
  .ea-rchev{justify-self:end}
}
html.ea-dark .ea-adm,html.ea-dark .ea-ahead h2,html.ea-dark .ea-stat b,html.ea-dark .ea-panel h3,html.ea-dark .ea-rmain,html.ea-dark .ea-rc.main{color:#EEF0FF!important}
html.ea-dark .ea-stat,html.ea-dark .ea-rows,html.ea-dark .ea-panel,html.ea-dark .ea-abtn:not(.pri),html.ea-dark .ea-search input,html.ea-dark .ea-tools select{background:#1B2150!important;border-color:#2E3670!important;color:#E4E7FF!important}
html.ea-dark .ea-rowh,html.ea-dark .ea-rmore{background:#161B44!important;border-color:#2E3670!important}
html.ea-dark .ea-rmain:hover{background:#20275C!important}
html.ea-dark .ea-row + .ea-row{border-color:#2E3670!important}
html.ea-dark .ea-rc{color:#C3C8EC!important}
html.ea-dark .ea-stat i,html.ea-dark .ea-rchev,html.ea-dark .ea-pill{background:#252C5A!important;color:#A9B4FF!important}
html.ea-dark .ea-stat.red i,html.ea-dark .ea-pill.warn{background:#3A1A2A!important;color:#FF7A8E!important}
html.ea-dark .ea-stat.green i,html.ea-dark .ea-pill.ok{background:#173A2C!important;color:#7EE0B0!important}
`;

function addCss() {
  if (document.getElementById("eaAdminCss")) return;
  const s = document.createElement("style");
  s.id = "eaAdminCss";
  s.textContent = CSS;
  document.head.appendChild(s);
}

function el(parent, tag, cls, text) {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  if (text !== undefined && text !== null) e.textContent = text;
  if (parent) parent.appendChild(e);
  return e;
}

function ic(parent, name, size) {
  const i = el(parent, "i");
  i.innerHTML = icon(name, size || 18);
  i.setAttribute("aria-hidden", "true");
  return i;
}

// A button with a line icon. Keeps the id, so old click code still works.
export function btn(parent, { id, label, iconName, primary, title } = {}) {
  addCss();
  const b = el(parent, "button", "ea-abtn" + (primary ? " pri" : "") + (label ? "" : " ico"));
  b.type = "button";
  if (id) b.id = id;
  if (iconName) ic(b, iconName, 18);
  if (label) el(b, "span", null, label);
  if (!label) { b.setAttribute("aria-label", title || ""); b.title = title || ""; }
  return b;
}

// Red label, title, one line and buttons on the right.
export function head(parent, { eyebrow, title, sub, actions = [] }) {
  addCss();
  const h = el(parent, "div", "ea-ahead");
  const t = el(h, "div");
  el(t, "small", null, eyebrow);
  el(t, "h2", null, title);
  if (sub) el(t, "p", null, sub);
  const a = el(h, "div", "ea-aact");
  const out = {};
  actions.forEach(x => { out[x.id || x.label] = btn(a, x); });
  return out;
}

// 3–4 key numbers. items: [iconName, label, value, tone]
export function stats(box, items) {
  addCss();
  box.classList.add("ea-stats");
  box.innerHTML = "";
  items.forEach(([name, label, value, tone]) => {
    const s = el(box, "div", "ea-stat" + (tone ? " " + tone : ""));
    ic(s, name, 20);
    const t = el(s, "div");
    el(t, "b", null, String(value));
    el(t, "span", null, label);
  });
}

// Search box; calls onInput(text in lower case).
export function search(parent, placeholder, onInput) {
  addCss();
  const w = el(parent, "div", "ea-search");
  ic(w, "search", 17);
  const inp = el(w, "input");
  inp.type = "search";
  inp.placeholder = placeholder;
  inp.setAttribute("aria-label", placeholder);
  inp.addEventListener("input", () => onInput(inp.value.trim().toLowerCase()));
  return inp;
}

// A table on a laptop, cards on a phone.
// cols: CSS grid columns for laptop; heads: column titles.
export function table(parent, cols, heads) {
  addCss();
  const box = el(parent, "div", "ea-rows");
  box.style.setProperty("--cols", cols);
  const h = el(box, "div", "ea-rowh");
  heads.forEach(t => el(h, "div", null, t));
  return box;
}

// One row. cells: [{main:true, text, small} | {label, text} | {label, node}]
// Returns { row, more } – put the old controls into "more".
export function row(tableBox, cells, searchText) {
  const r = el(tableBox, "div", "ea-row");
  r.dataset.find = (searchText || "").toLowerCase();
  // a div, not a <button>: phones lay out a grid inside a <button> badly
  const m = el(r, "div", "ea-rmain");
  m.setAttribute("role", "button");
  m.tabIndex = 0;
  m.setAttribute("aria-expanded", "false");
  cells.forEach(c => {
    const d = el(m, "div", "ea-rc" + (c.main ? " main" : ""));
    if (c.main) {
      el(d, "span", null, c.text);
      if (c.small) el(d, "small", null, c.small);
    } else {
      if (c.label) d.dataset.l = c.label;
      if (c.node) d.appendChild(c.node); else d.textContent = c.text;
    }
  });
  const chev = el(m, "span", "ea-rchev");
  chev.innerHTML = icon("chev", 16);
  const more = el(r, "div", "ea-rmore");
  const toggle = () => {
    const open = r.classList.toggle("open");
    m.setAttribute("aria-expanded", String(open));
  };
  m.addEventListener("click", toggle);
  m.addEventListener("keydown", e => {
    if (e.key === "Enter" || e.key === " ") { e.preventDefault(); toggle(); }
  });
  return { row: r, more, cells: m.querySelectorAll(".ea-rc") };
}

export function pill(text, tone) {
  addCss();
  return el(null, "span", "ea-pill" + (tone ? " " + tone : ""), text);
}

// Hide rows that don't match; show a line when none match.
export function filterRows(tableBox, text) {
  let shown = 0;
  tableBox.querySelectorAll(".ea-row").forEach(r => {
    const ok = !text || r.dataset.find.includes(text);
    r.hidden = !ok;
    if (ok) shown++;
  });
  let none = tableBox.querySelector(".ea-empty");
  if (!shown) {
    if (!none) none = el(tableBox, "div", "ea-empty", "Nothing matches your search.");
    none.hidden = false;
  } else if (none) none.hidden = true;
  return shown;
}

export { addCss as adminCss };
