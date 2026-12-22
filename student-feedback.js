// =====================================================
// ENGLISH ACHIEVERS – STUDENT "MY FEEDBACK"
// One page with every mark and comment from the teacher:
// Writing, Speaking, Homework and Mock Tests – newest first.
// - "NEW" on feedback the student has not opened yet
// - A reminder strip on the student home when new feedback came
// - "Waiting for teacher" list for answers not marked yet
// =====================================================

import {
  auth, db, doc, getDoc, getDocs, collection, query, where, onAuthStateChanged
} from "./firebase.js";
import { icon } from "./theme.js";
import { emptyCard } from "./ea-premium.js";
import { essayExtras } from "./ea-marks.js";

const $ = id => document.getElementById(id);
let me = null;
let items = null;       // { done: [...], waiting: [...] }
let filter = "all";

// ---------- helpers
function add(parent, tag, text, cls) {
  const el = document.createElement(tag);
  if (text != null) el.textContent = text;
  if (cls) el.className = cls;
  parent.appendChild(el);
  return el;
}
function ms(v) {
  if (!v) return 0;
  if (typeof v === "number") return v;
  if (typeof v.toMillis === "function") return v.toMillis();
  if (v.seconds) return v.seconds * 1000;
  const t = new Date(v).getTime();
  return isNaN(t) ? 0 : t;
}
function when(t) {
  if (!t) return "";
  const d = Math.floor((Date.now() - t) / 864e5);
  if (d < 1) return "Today";
  if (d === 1) return "Yesterday";
  if (d < 7) return d + " days ago";
  return new Date(t).toLocaleDateString("en-GB", { day: "numeric", month: "short" });
}
// "[FC 6.5 | LR 6]\ntext" → { tags: [["FC","6.5"],["LR","6"]], text }
function splitFeedback(f) {
  const s = String(f || "");
  const m = s.match(/^\[([^\]]+)\]\s*/);
  const tags = m ? m[1].split("|").map(p => p.trim().split(/\s+/)).filter(p => p[0] && p[1] !== undefined) : [];
  return { tags, text: (m ? s.slice(m[0].length) : s).trim() };
}
const seenKey = () => "eaFbSeen_" + (me ? me.uid : "");
function lastSeen() {
  try {
    const v = localStorage.getItem(seenKey());
    if (v) return Number(v) || 0;
    // first time on this phone: only the last 7 days count as new
    return Date.now() - 7 * 864e5;
  } catch (e) { return Date.now(); }
}
function markSeen() {
  try { localStorage.setItem(seenKey(), String(Date.now())); } catch (e) { /* ignore */ }
}
function showContent() {
  ["authSection", "pendingSection", "restrictedSection", "dashboardSection"].forEach(id => {
    const el = $(id);
    if (el) el.classList.add("hidden");
  });
  const c = $("contentSection");
  if (c) c.classList.remove("hidden");
  window.scrollTo(0, 0);
}

const KIND = {
  writing: ["Writing", "#ECEEFB", "#283593", "pen"],
  speaking: ["Speaking", "#E5F4EC", "#17724B", "mic"],
  homework: ["Homework", "#FFF3DD", "#9A6200", "clipboard"],
  mock: ["Mock Test", "#FDE8EB", "#C8102E", "award"]
};

// =====================================
// STYLE
// =====================================

function style() {
  if ($("sfCss")) return;
  const s = document.createElement("style");
  s.id = "sfCss";
  s.textContent = `
  .sf{color:#10173A}
  .sf *{box-sizing:border-box}
  .sf button{font-family:inherit;cursor:pointer;-webkit-tap-highlight-color:transparent}
  .sf h2.sf-title{margin:0 0 4px;font-size:22px}
  .sf .sf-sub{margin:0 0 14px;font-size:13px;color:#5A6482}
  .sf-tabs{display:flex;gap:6px;overflow-x:auto;margin:0 0 14px;padding-bottom:2px}
  .sf-tabs button{flex:none;border:1px solid #E5E8F2;background:#fff;border-radius:999px;padding:8px 14px;font-size:13px;color:#10173A}
  .sf-tabs button.on{background:#141C5E;color:#fff;border-color:#141C5E;font-weight:700}
  .sf-card{background:#fff;border:1px solid #E5E8F2;border-radius:18px;padding:16px;margin:0 0 12px}
  .sf-card.new{border-color:#C8102E;box-shadow:0 0 0 1px #C8102E inset}
  .sf-top{display:flex;gap:12px;align-items:flex-start}
  .sf-ic{width:42px;height:42px;border-radius:13px;display:grid;place-items:center;flex:none}
  .sf-tt{flex:1;min-width:0}
  .sf-tt b{display:block;font-size:15px;line-height:1.3}
  .sf-tt small{display:block;font-size:12px;color:#5A6482;margin-top:3px}
  .sf-band{flex:none;text-align:center;min-width:58px;border-radius:14px;padding:6px 8px;background:#1A2270;color:#fff}
  .sf-band b{display:block;font-size:22px;line-height:1.1}
  .sf-band small{font-size:12px;color:#C9CEF0;font-weight:700;letter-spacing:.5px}
  .sf-new{display:inline-block;background:#C8102E;color:#fff;font-size:12px;font-weight:800;padding:2px 7px;border-radius:6px;margin-left:6px;vertical-align:2px}
  .sf-tags{display:flex;flex-wrap:wrap;gap:6px;margin:12px 0 0}
  .sf-tags span{background:#F1F3F8;border-radius:8px;padding:5px 9px;font-size:12px;color:#3A4560}
  .sf-tags b{color:#10173A}
  .sf-fb{margin:12px 0 0;padding:12px;border-radius:12px;background:#F7F8FC;border-left:4px solid #283593;font-size:14px;line-height:1.6;white-space:pre-wrap;word-break:break-word}
  .sf-nofb{margin:12px 0 0;font-size:13px;color:#8A92AD}
  .sf-ans{margin-top:10px;border:0;background:none;color:#283593;font-weight:700;font-size:13px;padding:4px 0;text-decoration:underline}
  .sf-anst{margin:8px 0 0;padding:12px;border-radius:12px;background:#fff;border:1px dashed #D9DDEA;font-size:13.5px;line-height:1.6;white-space:pre-wrap;word-break:break-word;max-height:360px;overflow:auto}
  .sf-wait{display:flex;gap:10px;align-items:center;padding:10px 0;border-top:1px solid #EEF0F6}
  .sf-wait:first-of-type{border-top:0}
  .sf-empty{text-align:center;color:#5A6482;font-size:14px;padding:24px 8px}
  .sf-alert{display:flex;align-items:center;gap:12px;width:100%;margin:0 0 16px;padding:14px 16px;border-radius:16px;border:0;
    background:#FDE8EB;color:#10173A;text-align:left;font-family:inherit;cursor:pointer;-webkit-tap-highlight-color:transparent}
  .sf-alert i{width:40px;height:40px;border-radius:12px;background:#C8102E;color:#fff;display:grid;place-items:center;flex:none}
  .sf-alert b{display:block;font-size:14px}
  .sf-alert small{display:block;font-size:12px;color:#5A6482}
  .sf-alert em{margin-left:auto;font-style:normal;font-weight:800;color:#C8102E;font-size:13px;white-space:nowrap}
  #studentDashboard .tool-item[data-page="myFeedback"]{position:relative}
  #studentDashboard .tool-item[data-page="myFeedback"] .sf-dot{position:absolute;top:6px;right:calc(50% - 26px);min-width:18px;height:18px;
    border-radius:9px;background:#C8102E;color:#fff;font:800 10px/18px Arial,sans-serif;text-align:center;padding:0 4px}
  `;
  document.head.appendChild(s);
}

// =====================================
// DATA
// =====================================

async function load() {
  const safe = p => p.catch(() => null);
  const [att, subs, mocks] = await Promise.all([
    safe(getDocs(query(collection(db, "practiceAttempts"), where("studentId", "==", me.uid)))),
    safe(getDocs(query(collection(db, "submissions"), where("studentId", "==", me.uid)))),
    safe(getDocs(query(collection(db, "mockResults"), where("studentId", "==", me.uid))))
  ]);
  const done = [], waiting = [];
  if (att) att.forEach(d => {
    const a = d.data();
    if (a.skill !== "writing" && a.skill !== "speaking") return;
    const base = { kind: a.skill, title: a.practiceTitle || (a.skill === "writing" ? "Writing practice" : "Speaking practice"),
      sent: ms(a.submittedAt) };
    if (a.skill === "writing") base.essay = { id: d.id, practiceId: a.practiceId, answerText: a.answerText, status: a.status };
    if (a.status === "reviewed") {
      done.push({ ...base, band: typeof a.score === "number" ? a.score : null, feedback: a.feedback, by: a.reviewedByName,
        t: ms(a.reviewedAt) || base.sent, answer: a.skill === "writing" ? a.answerText : "" });
    } else if (a.status === "submitted") waiting.push(base);
  });
  if (subs) subs.forEach(d => {
    const s = d.data();
    const base = { kind: "homework", title: s.assignmentTitle || "Homework", sent: ms(s.submittedAt) };
    if (s.status === "reviewed") {
      done.push({ ...base, band: typeof s.score === "number" ? s.score : (s.score != null && s.score !== "" ? s.score : null),
        feedback: s.feedback, by: s.reviewedByName, t: ms(s.reviewedAt) || base.sent, answer: s.answerText });
    } else if (s.status === "submitted") waiting.push(base);
  });
  if (mocks) mocks.forEach(d => {
    const r = d.data();
    const name = r.sessionTitle || "Mock Test";
    const t = ms(r.updatedAt) || ms(r.createdAt);
    if (typeof r.writingBand === "number") {
      const w = r.writing || {};
      done.push({ kind: "mock", title: name + " – Writing", band: r.writingBand, feedback: r.writingFeedback,
        by: r.writingBy || "", t: ms(r.scoredAt) || t,
        answer: [w.task1 ? "TASK 1\n" + w.task1 : "", w.task2 ? "TASK 2\n" + w.task2 : ""].filter(Boolean).join("\n\n") });
    } else if (r.stage === "done" && r.writing) waiting.push({ kind: "mock", title: name + " – Writing", sent: t });
    if (typeof r.speakingBand === "number") {
      done.push({ kind: "mock", title: name + " – Speaking", band: r.speakingBand, feedback: r.speakingFeedback,
        by: r.speakingBy || r.speakingExaminerName || "", t: ms(r.scoredAt) || t });
    }
  });
  done.sort((a, b) => b.t - a.t);
  waiting.sort((a, b) => a.sent - b.sent);
  return { done, waiting };
}

function newCount() {
  if (!items) return 0;
  const seen = lastSeen();
  return items.done.filter(x => x.t > seen).length;
}

// =====================================
// HOME: tile in "More" + reminder strip
// =====================================

function drawHomeBits() {
  const dash = $("studentDashboard");
  if (!dash || !me) return;
  style();
  const n = newCount();

  // tile in the "More" grid (made ready, so the other code leaves it alone)
  const list = dash.querySelector(".tools-list");
  if (list) {
    let tile = list.querySelector('[data-page="myFeedback"]');
    if (!tile) {
      tile = document.createElement("button");
      tile.className = "tool-item";
      tile.type = "button";
      tile.dataset.page = "myFeedback";
      tile.dataset.eaTile = "1";
      const ic = add(tile, "b", null, "ea-ic");
      ic.dataset.eaIc = "myFeedback";
      ic.innerHTML = icon("check", 24);
      add(tile, "span", "Feedback");
      const first = list.querySelector('[data-page="results"]') || list.firstElementChild;
      if (first) first.before(tile); else list.appendChild(tile);
    }
    let dot = tile.querySelector(".sf-dot");
    if (n && !dot) dot = add(tile, "span", null, "sf-dot");
    if (dot) { if (n) dot.textContent = String(n); else dot.remove(); }
  }

  // reminder strip under the big card
  let alert = dash.querySelector(".sf-alert");
  if (!n) { if (alert) alert.remove(); return; }
  if (!alert) {
    const hero = dash.querySelector(".hero-card");
    if (!hero) return;
    alert = document.createElement("button");
    alert.type = "button";
    alert.className = "sf-alert";
    alert.dataset.page = "myFeedback";
    hero.after(alert);
  }
  const sig = String(n);
  if (alert.dataset.sig === sig) return;
  alert.dataset.sig = sig;
  alert.innerHTML = "";
  const i = add(alert, "i");
  i.innerHTML = icon("check", 22);
  const tx = add(alert, "div");
  add(tx, "b", n === 1 ? "You have 1 new feedback" : "You have " + n + " new feedback");
  const latest = items.done[0];
  add(tx, "small", latest ? KIND[latest.kind][0] + ": " + latest.title : "From your teacher");
  add(alert, "em", "See →");
}

// =====================================
// THE PAGE
// =====================================

async function openFeedback() {
  style();
  showContent();
  const content = $("pageContent");
  content.innerHTML = "";
  const wrap = add(content, "div", null, "sf");
  add(wrap, "h2", "My Feedback", "sf-title");
  add(wrap, "p", "Marks and comments from your teacher. Newest first.", "sf-sub");
  const body = add(wrap, "div");
  add(body, "p", "Loading…", "sf-empty");
  try { items = await load(); } catch (e) {
    body.innerHTML = "";
    add(body, "p", "Unable to load: " + e.message, "sf-empty");
    return;
  }
  const seen = lastSeen();
  drawPage(body, seen);
  markSeen();
  drawHomeBits();
}

function drawPage(body, seen) {
  body.innerHTML = "";
  const { done, waiting } = items;
  const tabs = add(body, "div", null, "sf-tabs");
  [["all", "All"], ["writing", "Writing"], ["speaking", "Speaking"], ["homework", "Homework"], ["mock", "Mock Tests"]].forEach(([k, text]) => {
    const n = done.filter(x => k === "all" || x.kind === k).length;
    const b = add(tabs, "button", text + " · " + n, filter === k ? "on" : "");
    b.type = "button";
    b.addEventListener("click", () => { filter = k; drawPage(body, seen); });
  });

  // waiting
  const wait = waiting.filter(x => filter === "all" || x.kind === filter);
  if (wait.length) {
    const w = add(body, "div", null, "sf-card");
    add(w, "b", "⏳ Waiting for your teacher (" + wait.length + ")").style.cssText = "display:block;font-size:15px;margin-bottom:6px";
    wait.forEach(x => {
      const r = add(w, "div", null, "sf-wait");
      const [kName, bg, ink] = KIND[x.kind];
      const p = add(r, "span", kName);
      p.style.cssText = "font-size:12px;font-weight:800;padding:4px 9px;border-radius:999px;flex:none;background:" + bg + ";color:" + ink;
      const t = add(r, "span", x.title);
      t.style.cssText = "flex:1;min-width:0;font-size:13.5px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap";
      add(r, "small", "sent " + when(x.sent).toLowerCase()).style.cssText = "font-size:12.5px;color:#5A6482;white-space:nowrap";
    });
  }

  const list = done.filter(x => filter === "all" || x.kind === filter);
  if (!list.length) {
    if (wait.length) {
      emptyCard(body, {
        icon: "clock", title: "No marks here yet",
        text: "Your teacher will check your answers soon. You will see the band and feedback here."
      });
    } else {
      emptyCard(body, {
        icon: "pen", title: "No feedback yet",
        text: "Do a Writing or Speaking practice. Your teacher will mark it and the feedback will show here.",
        button: "Start Writing practice", page: "writing"
      });
    }
    return;
  }
  list.forEach(x => {
    const [kName, bg, ink, ic] = KIND[x.kind];
    const isNew = x.t > seen;
    const c = add(body, "div", null, "sf-card" + (isNew ? " new" : ""));
    const top = add(c, "div", null, "sf-top");
    const i = add(top, "div", null, "sf-ic");
    i.style.background = bg; i.style.color = ink;
    i.innerHTML = icon(ic, 22);
    const tt = add(top, "div", null, "sf-tt");
    const b = add(tt, "b", x.title);
    if (isNew) add(b, "span", "NEW", "sf-new");
    add(tt, "small", kName + " · " + when(x.t) + (x.by ? " · " + x.by : ""));
    if (x.band != null) {
      const bd = add(top, "div", null, "sf-band");
      add(bd, "b", typeof x.band === "number" ? x.band.toFixed(1) : String(x.band));
      add(bd, "small", x.kind === "homework" ? "SCORE" : "BAND");
    }
    const { tags, text } = splitFeedback(x.feedback);
    if (tags.length) {
      const tg = add(c, "div", null, "sf-tags");
      const NAME = { TR: "Task Response", TA: "Task Achievement", CC: "Coherence", LR: "Vocabulary", GRA: "Grammar",
        FC: "Fluency", P: "Pronunciation", T1: "Task 1", T2: "Task 2" };
      tags.forEach(([k, v]) => {
        const s = add(tg, "span", (NAME[k] || k) + " ");
        add(s, "b", v);
      });
    }
    if (text) add(c, "div", text, "sf-fb");
    else add(c, "p", "No written comment.", "sf-nofb");
    if (x.essay) essayExtras(c, x.essay).catch(() => {});
    if (x.answer) {
      const btn = add(c, "button", "Show my answer", "sf-ans");
      btn.type = "button";
      let box = null;
      btn.addEventListener("click", () => {
        if (box) { box.remove(); box = null; btn.textContent = "Show my answer"; return; }
        box = add(c, "div", x.answer, "sf-anst");
        btn.textContent = "Hide my answer";
      });
    }
  });
}

// =====================================
// START
// =====================================

// kept 10 minutes; a new answer or a teacher's mark (seen via the bell) reads again
let loadedAt = 0, stale = false;
window.addEventListener("ea-wrote", e => {
  if (["practiceAttempts", "submissions", "mockResults", "notifications"].includes(e.detail && e.detail.col)) stale = true;
});
async function refresh(force) {
  if (!me) return;
  if (force !== true && items && !stale && Date.now() - loadedAt < 10 * 60000) { drawHomeBits(); return; }
  stale = false;
  try { items = await load(); loadedAt = Date.now(); } catch (e) { return; }
  drawHomeBits();
}

onAuthStateChanged(auth, async user => {
  me = null;
  items = null;
  filter = "all";
  if (!user) return;
  try {
    const snap = await getDoc(doc(db, "users", user.uid));
    const p = snap.exists() ? snap.data() : null;
    if (!p || p.role !== "student" || p.status !== "active") return;
    me = { ...p, uid: user.uid };
    refresh();
  } catch (e) { console.error("Feedback:", e); }
});

// keep the tile when the home is drawn again
(function watch() {
  const d = $("studentDashboard");
  if (!d) { setTimeout(watch, 500); return; }
  let busy = false;
  new MutationObserver(() => {
    if (!me || !items || busy) return;
    busy = true;
    requestAnimationFrame(() => { drawHomeBits(); busy = false; });
  }).observe(d, { childList: true, subtree: true });
})();

window.addEventListener("click", event => {
  if (!me) return;
  const b = event.target.closest("[data-page]");
  if (!b) return;
  if (b.dataset.page === "myFeedback") {
    event.preventDefault();
    event.stopImmediatePropagation();
    openFeedback();
    return;
  }
  if (b.dataset.page === "dashboard") setTimeout(refresh, 300);
}, true);
window.addEventListener("click", event => {
  if (me && event.target.closest("#backBtn")) setTimeout(refresh, 300);
}, true);
