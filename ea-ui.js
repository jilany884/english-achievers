// =====================================================
// ENGLISH ACHIEVERS – SMALL PARTS FOR THE NEW PAGES
// Used by ea-office.js (fee reminders, enquiries) and ea-care.js
// (students who need help). Colours and cards come from ea-look.js.
// Text is always written with textContent, never as HTML.
// =====================================================
import { icon } from "./theme.js";
import { faceFor } from "./ea-look.js";

export const $ = id => document.getElementById(id);
export function add(parent, tag, text, cls) {
  const el = document.createElement(tag);
  if (text != null) el.textContent = text;
  if (cls) el.className = cls;
  if (parent) parent.appendChild(el);
  return el;
}
export function ms(v) {
  if (!v) return 0;
  if (typeof v === "number") return v;
  if (typeof v.toMillis === "function") return v.toMillis();
  if (v.seconds) return v.seconds * 1000;
  const t = new Date(v).getTime();
  return isNaN(t) ? 0 : t;
}
export const ymd = d => d.getFullYear() + "-" + String(d.getMonth() + 1).padStart(2, "0") + "-" + String(d.getDate()).padStart(2, "0");
export const today = () => ymd(new Date());
export const daysTo = date => Math.round((new Date(date + "T00:00") - new Date(today() + "T00:00")) / 864e5);
export const longDay = date => new Date(date + "T00:00").toLocaleDateString("en-GB", { weekday: "long", day: "numeric", month: "long" }).replace(",", "");
export const shortDay = date => new Date(date + "T00:00").toLocaleDateString("en-GB", { day: "numeric", month: "long" });
export const many = (n, w) => n + " " + w + (n === 1 ? "" : "s");
export const money = n => "৳" + (Number(n) || 0).toLocaleString("en-IN");
export const clean = (v, n) => String(v || "").replace(/[<>]/g, "").replace(/\s+/g, " ").trim().slice(0, n || 100);

export function css() {
  if ($("uxCss")) return;
  const s = document.createElement("style");
  s.id = "uxCss";
  s.textContent = `
.ea-ahead{display:flex;flex-wrap:wrap;align-items:center;justify-content:space-between;gap:12px;margin:0 0 14px}
.ea-aact{display:flex;gap:8px}
.ea-abtn{display:inline-flex;align-items:center;justify-content:center;gap:7px}
.ux{display:grid;gap:12px;color:var(--ink);font-size:14.5px;line-height:1.4}
.ux > *{min-width:0}
.ux h3.ux-h{margin:8px 4px -4px!important;font-size:20px!important;color:var(--ink)!important}
.ux-st{display:grid;grid-auto-flow:column;grid-auto-columns:minmax(0,1fr);padding:16px 4px;text-align:center}
.ux-st div{padding:0 5px;min-width:0}.ux-st div + div{border-left:1px solid var(--line)}
.ux-st b{display:block;font-size:22px;line-height:1.2;white-space:nowrap}.ux-st .red b{color:var(--red)}
.ux-cp{display:flex;gap:7px;overflow-x:auto;scrollbar-width:none}.ux-cp::-webkit-scrollbar{display:none}
.ux-cp.wrap{flex-wrap:wrap;overflow:visible}
#contentSection .ux .ux-cp button{flex:none;min-height:42px;border:0;border-radius:21px;padding:0 15px;background:var(--bg);color:var(--mut);font-weight:700;font-size:14.5px;display:flex;align-items:center;gap:7px}
#contentSection .ux .ux-cp.wrap button{background:var(--soft);color:var(--ink)}
#contentSection .ux .ux-cp button.on{background:#1B2478!important;color:#fff!important}
html.ea-dark #contentSection .ux .ux-cp button.on{background:#4353CF!important}
.ux-cp i{font-style:normal;min-width:20px;height:20px;border-radius:10px;padding:0 5px;background:#C41E30;color:#fff;font-size:12.5px;display:grid;place-items:center}
.ux-pl{flex:none;display:inline-flex;align-items:center;min-height:30px;border-radius:15px;padding:3px 11px;font-weight:700;font-size:13px;background:var(--soft);color:var(--ink)}
.ux-pl.g{background:#E1F4EA;color:#17724B}.ux-pl.r{background:#FCE4E7;color:#B3162D}.ux-pl.y{background:#FFF1D2;color:#7A4F00}
html.ea-dark .ux-pl.g{background:#173F33;color:#7BE0AF}html.ea-dark .ux-pl.r{background:#4A2030;color:#FF9AA8}html.ea-dark .ux-pl.y{background:#453716;color:#F5CD6D}
.ux-tags{display:flex;gap:7px;flex-wrap:wrap;margin:2px 0 12px}
.ux-box{padding:16px}
.ux-note{margin:0 4px;font-size:14px;color:var(--mut)}
.ux .lk-f.big{width:50px;height:50px;font-size:16px}
.ux .ah-row > svg{flex:none;color:var(--mut)}
.ux a.ah-btn{text-decoration:none}
.ux .ah-bts{flex-wrap:wrap}
.ux-sw{flex:none;width:52px;height:44px;min-height:44px;border:0;background:none;padding:0;position:relative}
.ux-sw::before{content:"";position:absolute;left:1px;top:7px;width:50px;height:30px;border-radius:15px;background:var(--trk);transition:background .15s}
.ux-sw::after{content:"";position:absolute;left:4px;top:10px;width:24px;height:24px;border-radius:50%;background:#fff;box-shadow:0 1px 4px rgba(0,0,0,.3);transition:transform .15s}
.ux-sw[aria-checked=true]::before{background:#17724B}.ux-sw[aria-checked=true]::after{transform:translateX(20px)}
.ux-f{margin:0 0 14px}.ux-f > label,.ux-f > b{display:block;font-weight:700;font-size:14px;margin:0 0 6px;color:var(--ink)}
.ux-f input,.ux-f textarea{width:100%;box-sizing:border-box;min-height:48px;margin:0;padding:12px 14px;border:1.5px solid var(--line);border-radius:14px;background:var(--bg);color:var(--ink);font-size:15px}
.ux-f textarea{min-height:84px;resize:vertical}
.ux-s{width:100%;box-sizing:border-box;height:48px;border:0;border-radius:16px;padding:0 14px;background:var(--bg);color:var(--ink);font-size:15px;margin:0}
.ux-msg{margin:0 0 10px;font-weight:700;color:var(--red);min-height:20px}
.ux-bar{display:grid;grid-template-columns:88px minmax(0,1fr) 72px;gap:10px;align-items:center;min-height:40px}
.ux-bar > i{height:12px;border-radius:6px;background:var(--trk);overflow:hidden}.ux-bar > i > i{display:block;height:100%;border-radius:6px;background:var(--blue)}
.ux-bar small{text-align:right}
@media (min-width:900px){.ux-people{display:grid;grid-template-columns:1fr 1fr;column-gap:32px}.ux-people .ah-ap + .ah-ap{border-top:0}.ux-people .ah-ap{border-bottom:1px solid var(--line)}}
`;
  document.head.appendChild(s);
}

// opens an empty page with a name (and one button beside it)
export function page(name, action) {
  css();
  ["authSection", "pendingSection", "restrictedSection", "dashboardSection"].forEach(id => { const e = $(id); if (e) e.classList.add("hidden"); });
  const c = $("contentSection");
  if (c) c.classList.remove("hidden");
  window.scrollTo(0, 0);
  const pc = $("pageContent");
  pc.innerHTML = "";
  const head = add(pc, "div", null, "ea-ahead");
  add(add(head, "div"), "h2", name);
  if (action) {
    const b = add(add(head, "div", null, "ea-aact"), "button", null, "ea-abtn pri");
    b.type = "button";
    b.innerHTML = icon(action.icon || "plus", 18);
    add(b, "span", action.label);
    b.addEventListener("click", action.onClick);
  }
  return add(pc, "div", null, "ux");
}
export const showing = root => root.isConnected;
export const h = (p, t) => add(p, "h3", t, "ux-h");
export const card = (p, cls) => add(p, "div", null, "ah-c " + (cls || "ux-box"));
export const list = (p, cls) => card(p, "ah-list " + (cls || ""));
export const pill = (p, t, tone) => add(p, "span", t, "ux-pl " + (tone || ""));
export const empty = (p, t) => add(p, "p", t, "ah-empty");
export function stats(p, items) {
  const c = card(p, "ux-st");
  items.forEach(([n, l, red]) => { const d = add(c, "div", null, red ? "red" : ""); add(d, "b", String(n)); add(d, "small", l); });
  return c;
}
export function chips(p, items, on, pick, cls) {
  const c = add(p, "div", null, "ux-cp " + (cls || ""));
  items.forEach(([k, t, n]) => {
    const b = add(c, "button", t, k === on ? "on" : "");
    b.type = "button";
    b.setAttribute("aria-pressed", String(k === on));
    if (n) add(b, "i", String(n));
    b.addEventListener("click", () => {
      [...c.children].forEach(x => { x.classList.toggle("on", x === b); x.setAttribute("aria-pressed", String(x === b)); });
      pick(k);
    });
  });
  return c;
}
export const ic = (p, name, tone) => { const i = add(p, "span", null, "ah-i sm " + (tone || "blue")); i.innerHTML = icon(name, 20); return i; };
// x: { name | icon+tone, title, lines: [], big, onClick }
export function row(p, x) {
  const r = add(p, x.onClick ? "button" : "div", null, "ah-row");
  if (x.onClick) { r.type = "button"; r.addEventListener("click", x.onClick); }
  if (x.icon) ic(r, x.icon, x.tone);
  else { const f = faceFor(x.name || x.title); if (x.big) f.classList.add("big"); r.appendChild(f); }
  const t = add(r, "div", null, "ah-t wrap");
  add(t, "b", x.title);
  (x.lines || []).filter(Boolean).forEach(l => add(t, "small", l));
  if (x.onClick && !x.plain) r.insertAdjacentHTML("beforeend", icon("chev", 18));
  return r;
}
export function btn(p, label, onClick, red) {
  const b = add(p, "button", label, "ah-btn" + (red ? " red" : ""));
  b.type = "button";
  b.addEventListener("click", () => onClick(b));
  return b;
}
const bdPhone = v => { let d = String(v || "").replace(/[^0-9]/g, ""); if (d.startsWith("0")) d = "88" + d; return d; };
export function callButtons(p, phone) {
  const d = bdPhone(phone);
  if (d.length < 8) return;
  const a = add(p, "a", "Call", "ah-btn");
  a.href = "tel:+" + d;
  const w = add(p, "a", "WhatsApp", "ah-btn");
  w.href = "https://wa.me/" + d;
  w.target = "_blank";
  w.rel = "noopener";
}
let fid = 0;
export function field(p, label, type, value, opt) {
  const f = add(p, "div", null, "ux-f");
  const l = add(f, "label", label);
  const i = add(f, type === "area" ? "textarea" : "input");
  if (type !== "area") i.type = type;
  i.value = value || "";
  Object.assign(i, opt || {});
  i.id = "uxf" + (++fid);
  l.htmlFor = i.id;
  return i;
}
export function toggle(p, on, label, set) {
  const b = add(p, "button", null, "ux-sw");
  b.type = "button";
  b.setAttribute("role", "switch");
  b.setAttribute("aria-label", label);
  b.setAttribute("aria-checked", String(!!on));
  b.addEventListener("click", async () => {
    const v = b.getAttribute("aria-checked") !== "true";
    b.disabled = true;
    try { await set(v); b.setAttribute("aria-checked", String(v)); } catch (e) { alert("Not saved: " + e.message); }
    b.disabled = false;
  });
  return b;
}
export function bars(p, items, word) {
  const top = Math.max(1, ...items.map(x => x[1]));
  items.forEach(([t, n]) => {
    const r = add(p, "div", null, "ux-bar");
    add(r, "b", t);
    add(add(r, "i"), "i").style.width = Math.round(n / top * 100) + "%";
    add(r, "small", word(n));
  });
}
// a button of the page, for the menus that are built from the page buttons
export function tile(box, page, label) {
  if (!box || document.querySelector('#adminDashboard [data-page="' + page + '"]')) return;
  const b = add(box, "button", null, "tool-item");
  b.type = "button";
  b.dataset.page = page;
  add(b, "span", label);
}

// the look is ready for every page that uses these parts, also a tab inside another page (Payments > Reminders)
css();
