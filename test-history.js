// =====================================================
// MY TESTS – how many tests a student has used and has left
// (full mock + Listening / Reading / Writing / Speaking practice),
// with the list of tests taken. Shown on the student Home page and
// as a one-line reminder at the top of each skill page and Mock Test.
// Numbers come from quota.js (batch limits, Admin can change them).
// =====================================================

import { auth, db, doc, getDoc, getDocs, collection, query, where, onAuthStateChanged } from "./firebase.js";
import { quotaFor, usageOf, QUOTA_NAMES } from "./quota.js";
import { icon } from "./theme.js";

const ICON = { mock: "award", listening: "headphones", reading: "book", writing: "pen", speaking: "mic" };
// Line icon on a small coloured tile (blue and red take turns, like the skill tiles)
function iconTile(name, i, parent, dark) {
  const t = el("span", "flex:none;display:inline-flex;align-items:center;justify-content:center;width:32px;height:32px;border-radius:10px", null, parent);
  t.className = "ea-ic-tile " + (dark ? "ea-ic-deep" : i % 2 ? "ea-ic-red" : "ea-ic-blue");
  t.style.background = dark ? "#1A2270" : i % 2 ? "#FDE8EB" : "#ECEEFB";
  t.style.color = dark ? "#FFFFFF" : i % 2 ? "#C8102E" : "#283593";
  t.innerHTML = icon(name, 18, 2);
  return t;
}
const PAGE_KIND = { listening: "listening", reading: "reading", writing: "writing", speaking: "speaking" };
let me = null;
let cache = null;           // { t, info }

const ms = v => !v ? 0 : typeof v.toMillis === "function" ? v.toMillis() : v.seconds ? v.seconds * 1000 : (new Date(v).getTime() || 0);
const day = t => t ? new Date(t).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" }) : "";
function el(tag, css, text, parent) {
  const e = document.createElement(tag);
  if (css) e.style.cssText = css;
  if (text != null) e.textContent = text;
  if (parent) parent.appendChild(e);
  return e;
}

// { kind: { limit, used, list: [{title, t}] } }
async function load(force) {
  if (!me) return null;
  if (!force && cache && Date.now() - cache.t < 60000) return cache.info;
  const q = await quotaFor(me);
  const [att, mocks] = await Promise.all([
    getDocs(query(collection(db, "practiceAttempts"), where("studentId", "==", me.uid))).catch(() => null),
    getDocs(query(collection(db, "mockResults"), where("studentId", "==", me.uid))).catch(() => null)
  ]);
  const info = {};
  Object.keys(QUOTA_NAMES).forEach(k => { info[k] = { limit: q[k], used: 0, list: [] }; });
  const seen = {};
  if (att) att.forEach(d => {
    const a = d.data();
    const k = a.skill;
    if (!info[k] || k === "mock") return;
    const key = a.practiceId || d.id;
    seen[k] = seen[k] || new Map();
    const t = ms(a.submittedAt);
    const old = seen[k].get(key);
    if (!old) seen[k].set(key, { title: a.practiceTitle || "Practice test", t, times: 1 });
    else { old.times++; if (t > old.t) old.t = t; }
  });
  Object.entries(seen).forEach(([k, m]) => {
    info[k].list = [...m.values()].sort((a, b) => b.t - a.t);
    info[k].used = m.size;
  });
  if (mocks) mocks.forEach(d => {
    const r = d.data();
    info.mock.list.push({ title: r.sessionTitle || "Mock test", t: ms(r.examDate) || ms(r.createdAt), times: 1,
      band: typeof r.overall === "number" ? r.overall : null });
  });
  info.mock.list.sort((a, b) => b.t - a.t);
  // "used" = the counters the limits are checked against (kept on the server)
  const counts = await usageOf(me.uid);
  Object.keys(info).forEach(k => { info[k].used = Number(counts[k]) || 0; });
  cache = { t: Date.now(), info };
  return info;
}

// { kind: tests left } for the rings on the Student home; null = no limit
export async function testsLeft() {
  for (let i = 0; i < 20 && !me; i++) await new Promise(r => setTimeout(r, 150));
  const info = await load(false);
  const out = {};
  if (info) Object.keys(info).forEach(k => { out[k] = { limit: isFinite(info[k].limit) ? info[k].limit : null, left: isFinite(info[k].limit) ? Math.max(0, info[k].limit - info[k].used) : null }; });
  return out;
}

function leftText(x) {
  if (!isFinite(x.limit)) return x.used + " taken · no limit";
  const left = Math.max(0, x.limit - x.used);
  return x.used + " of " + x.limit + " used · " + left + " left";
}

// ---------- Home: "My tests" card
function drawCard(info) {
  const dash = document.getElementById("studentDashboard");
  if (!dash) return;
  let card = document.getElementById("eaMyTests");
  if (card) card.remove();
  card = el("div", "background:#fff;border:1px solid #E6EAF2;border-radius:18px;padding:16px;margin:0 0 18px;box-shadow:0 6px 18px rgba(17,26,48,.06)");
  card.id = "eaMyTests";
  const head = el("div", "display:flex;justify-content:space-between;align-items:center;margin-bottom:10px", null, card);
  const title = el("div", "display:flex;align-items:center;gap:10px", null, head);
  iconTile("clipboard", 0, title, true);
  el("strong", "font-size:17px;color:#111A30;white-space:nowrap", "My tests", title);
  el("span", "font-size:12px;color:#65718A", "Used and left", head);

  Object.keys(QUOTA_NAMES).forEach((k, n) => {
    const x = info[k];
    const row = el("button", "width:100%;display:flex;align-items:flex-start;gap:12px;text-align:left;border:0;background:#F6F7FB;border-radius:12px;padding:10px 12px;margin:6px 0;cursor:pointer;font:inherit;color:#111A30", null, card);
    row.type = "button";
    iconTile(ICON[k] || "clipboard", n, row).style.marginTop = "8px";
    const info1 = el("div", "flex:1;min-width:0", null, row);
    const top = el("div", "display:flex;justify-content:space-between;align-items:center;gap:8px;font-size:14px", null, info1);
    el("span", "font-weight:bold", QUOTA_NAMES[k], top);
    const left = isFinite(x.limit) ? Math.max(0, x.limit - x.used) : null;
    el("span", "flex:none;font-size:13px;font-weight:bold;color:" + (left === 0 ? "#C0392B" : left === 1 ? "#B7791F" : "#16865B"),
      left === null ? x.used + " taken" : left + " left", top);
    if (isFinite(x.limit) && x.limit > 0) {
      const bar = el("div", "height:6px;border-radius:3px;background:#E1E6EF;margin-top:6px;overflow:hidden", null, info1);
      el("div", "height:6px;border-radius:3px;background:" + (left === 0 ? "#C0392B" : "#1A2270") + ";width:" + Math.min(100, Math.round(x.used / x.limit * 100)) + "%", null, bar);
    }
    el("div", "font-size:12px;color:#65718A;margin-top:4px", leftText(x), info1);
    const hist = el("div", "display:none;margin-top:8px;border-top:1px solid #E1E6EF;padding-top:6px", null, info1);
    if (!x.list.length) el("div", "font-size:12px;color:#65718A", "No tests taken yet.", hist);
    x.list.forEach((h, i) => {
      el("div", "font-size:12px;color:#45506A;padding:3px 0",
        (i + 1) + ". " + h.title + (h.t ? " · " + day(h.t) : "") + (h.times > 1 ? " · " + h.times + "×" : "") +
        (typeof h.band === "number" ? " · Band " + h.band : ""), hist);
    });
    row.addEventListener("click", () => { hist.style.display = hist.style.display === "none" ? "block" : "none"; });
  });
  el("p", "margin:8px 0 0;font-size:12px;color:#65718A", "Tap a line to see the tests you have taken. Each test can be taken only once.", card);

  const hero = dash.querySelector(".hero-card");
  if (hero) hero.after(card); else dash.prepend(card);
}

// ---------- skill pages: one-line reminder at the top
function drawLine(kind, info) {
  const pc = document.getElementById("pageContent");
  if (!pc || !info || !info[kind]) return;
  const old = document.getElementById("eaTestLine");
  if (old) old.remove();
  const x = info[kind];
  const left = isFinite(x.limit) ? Math.max(0, x.limit - x.used) : null;
  const line = el("div", "margin:6px 0 12px;padding:10px 14px;border-radius:12px;font-size:14px;font-weight:bold;" +
    (left === 0 ? "background:#FDECEC;color:#9B1C1C" : "background:#EEF1F7;color:#1A2270"),
    "🎟️ " + QUOTA_NAMES[kind] + ": " + leftText(x) + (left === 0 ? " – contact English Achievers for more" : ""));
  line.id = "eaTestLine";
  pc.prepend(line);
}

async function refreshHome(force) {
  if (!me || document.body.classList.contains("ea-mock-only")) return;
  try { const info = await load(force); if (info) drawCard(info); } catch (e) { /* not important */ }
}

// window + capture: runs before the page modules (they stop the click)
let visit = 0;
window.addEventListener("click", e => {
  if (!me) return;
  const b = e.target.closest && e.target.closest("[data-page]");
  if (!b) return;
  const kind = PAGE_KIND[b.dataset.page];
  const mine = ++visit;                       // another page was opened: this line does not belong there
  const before = document.getElementById("eaTestLine");
  if (before) before.remove();
  if (b.dataset.page === "dashboard") { setTimeout(() => refreshHome(true), 600); return; }
  if (!kind) return;
  let tries = 0;
  const put = async () => {
    if (mine !== visit) return;
    tries++;
    try {
      const info = await load(tries === 1);
      if (mine !== visit) return;
      if (!document.getElementById("eaTestLine")) drawLine(kind, info);
    } catch (e) { /* ignore */ }
    if (tries < 4) setTimeout(put, 1000);     // the page may still be redrawing
  };
  setTimeout(put, 800);
}, true);

onAuthStateChanged(auth, async user => {
  me = null; cache = null;
  const c = document.getElementById("eaMyTests");
  if (c) c.remove();
  if (!user) return;
  try {
    const s = await getDoc(doc(db, "users", user.uid));
    if (!s.exists()) return;
    const p = s.data();
    if (p.role !== "student" || p.status !== "active") return;
    me = { ...p, uid: user.uid };
    setTimeout(() => refreshHome(false), 1500);
  } catch (e) { /* ignore */ }
});
