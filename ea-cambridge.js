// =====================================================
// CAMBRIDGE IELTS
//   Admin/teacher: every test form gets "Cambridge book" (1–20) and
//   "Test number" (1–4). Saved on practiceItems as cambridgeBook / cambridgeTest.
//   Student: "Cambridge IELTS" page → books → Test 1–4 → Listening, Reading,
//   Writing, Speaking. A tap opens the normal test of that skill.
//   Cambridge tests can be taken again and again (no test limit, see quota.js).
// =====================================================
import {
  auth, db, doc, getDoc, getDocs, collection, query, where, onAuthStateChanged
} from "./firebase.js";
import { emptyCard } from "./ea-premium.js";
import { prepareStudent } from "./answer-keys.js";
import { skills } from "./ea-registry.js";

const $ = id => document.getElementById(id);
const BOOKS = 20;
const SKILLS = [["listening", "Listening", "🎧"], ["reading", "Reading", "📖"], ["writing", "Writing", "✍️"], ["speaking", "Speaking", "🎤"]];
let me = null;

function add(parent, tag, text, cls) {
  const el = document.createElement(tag);
  if (text != null) el.textContent = text;
  if (cls) el.className = cls;
  if (parent) parent.appendChild(el);
  return el;
}

// ---------- admin form: two selects. Returns () => fields to save
export function cambridgePicker(parent, item, inputStyle) {
  const box = add(parent, "div");
  box.style.cssText = "display:grid;grid-template-columns:1fr 1fr;gap:8px;margin:0 0 4px";
  function sel(labelText, options, value) {
    const w = add(box, "div");
    const l = add(w, "label", labelText);
    l.style.cssText = "display:block;font-size:13px;font-weight:bold;margin:0 0 6px;color:#17233B";
    const s = add(w, "select");
    s.style.cssText = inputStyle || "width:100%;padding:12px;border:1px solid #C9D1E0;border-radius:10px;background:white;font-size:15px;box-sizing:border-box";
    options.forEach(([v, t]) => { const o = add(s, "option", t); o.value = v; });
    s.value = value;
    return s;
  }
  const book = sel("Cambridge book", [["", "None"]].concat(
    Array.from({ length: BOOKS }, (_, k) => [String(BOOKS - k), "Cambridge IELTS " + (BOOKS - k)])),
    item && item.cambridgeBook ? String(item.cambridgeBook) : "");
  const test = sel("Test number", [1, 2, 3, 4].map(n => [String(n), "Test " + n]),
    item && item.cambridgeTest ? String(item.cambridgeTest) : "1");
  const note = add(parent, "p", "Optional. Pick a book to show this test on the students' Cambridge IELTS page.");
  note.style.cssText = "margin:4px 0 12px;font-size:12px;color:#65718A";
  function sync() { test.disabled = !book.value; test.style.opacity = book.value ? "1" : ".5"; }
  book.addEventListener("change", sync);
  sync();
  return () => book.value
    ? { cambridgeBook: Number(book.value), cambridgeTest: Number(test.value) || 1 }
    : { cambridgeBook: null, cambridgeTest: null };
}

// ---------- student page
function style() {
  if ($("eaCamCss")) return;
  const s = document.createElement("style");
  s.id = "eaCamCss";
  s.textContent = `
.cb-top{background:#232F7F;color:#fff;border-radius:16px;padding:16px 18px;margin:0 0 12px}.cb-top small{color:#F2C14E;font-weight:800;letter-spacing:1px;font-size:11px}
.cb-top h2{margin:4px 0 2px;font-size:21px;color:#fff}.cb-top p{margin:0;font-size:13px;color:#C9D0F2}
.cb-bk{display:flex;align-items:center;gap:12px;width:100%;text-align:left;background:#fff;border:1px solid #E6EAF2;border-radius:14px;padding:11px 13px;margin:0 0 9px;cursor:pointer;color:#1C2340;box-shadow:0 2px 8px rgba(17,26,48,.05)}
.cb-cv{width:44px;height:56px;flex:none;border-radius:6px;background:linear-gradient(160deg,#B8323C,#7E1D27);color:#fff;font-weight:800;font-size:18px;display:flex;align-items:center;justify-content:center}
.cb-t{flex:1;font-size:15px;font-weight:700}.cb-t small{display:block;font-weight:500;color:#65718A;font-size:12px;margin-top:2px}
.cb-pg{height:6px;background:#EEF1FB;border-radius:6px;margin-top:7px;overflow:hidden}.cb-pg i{display:block;height:100%;background:#2E9E62}
.cb-ar{color:#9AA2BF;font-size:20px}
.cb-tn{background:#fff;border:1px solid #E6EAF2;border-radius:14px;padding:12px 13px;margin:0 0 10px}.cb-tn h4{margin:0 0 9px;font-size:15px;color:#1C2340}
.cb-sk{display:grid;grid-template-columns:1fr 1fr;gap:7px}
.cb-sk button,.cb-sk div{border-radius:10px;padding:9px 10px;font-size:13.5px;display:flex;justify-content:space-between;align-items:center;border:1px solid #E3E7F2;background:#fff;color:#1C2340;text-align:left;gap:6px}
.cb-sk button{cursor:pointer}.cb-sk .d{background:#E5F5EC;border-color:#BFE5CF}.cb-sk .d b{color:#14724A}
.cb-sk .s{color:#232F7F;font-weight:700;white-space:nowrap}
.cb-sk .cb-two{padding:0;overflow:hidden;gap:0}.cb-two .cb-res{flex:1;border:0;background:transparent;padding:9px 10px;display:flex;justify-content:space-between;gap:6px;font-size:13.5px;color:#1C2340;cursor:pointer}
.cb-two .cb-again{border:0;border-left:1px solid #BFE5CF;background:#fff;color:#232F7F;font-weight:700;font-size:12.5px;padding:9px 9px;cursor:pointer;white-space:nowrap;border-radius:0}.cb-sk .na{color:#9AA2BF}
.cb-back{border:0;background:#EEF1F7;color:#1C2340;border-radius:10px;padding:9px 14px;font-weight:700;cursor:pointer;margin:0 0 10px}
@media (min-width:760px){.cb-sk{grid-template-columns:repeat(4,1fr)}.cb-list{display:grid;grid-template-columns:1fr 1fr;gap:0 10px}}
`;
  document.head.appendChild(s);
}
function showPage() {
  ["authSection", "pendingSection", "restrictedSection", "dashboardSection"].forEach(id => {
    const el = $(id);
    if (el) el.classList.add("hidden");
  });
  const c = $("contentSection");
  if (c) c.classList.remove("hidden");
  window.scrollTo(0, 0);
}
function ms(v) {
  if (!v) return 0;
  if (typeof v === "number") return v;
  if (typeof v.toMillis === "function") return v.toMillis();
  if (v.seconds) return v.seconds * 1000;
  return 0;
}
async function list(q) {
  const snap = await getDocs(q);
  return snap.docs.map(d => ({ id: d.id, ...d.data() }));
}
function moduleOk(item) {
  const m = me.ieltsModule;
  if (!m) return true;
  if (item.skill !== "writing" && (!item.module || item.module === "both")) return true;
  if (item.skill === "listening" || item.skill === "speaking") return true;
  if (item.skill === "writing") {
    if (item.task === "task1-academic") return m === "academic";
    if (item.task === "task1-general") return m === "general";
    return true;
  }
  return item.module === m;
}

async function loadAll() {
  const lists = [list(query(collection(db, "practiceItems"), where("batchIds", "array-contains", "ALL")))];
  if (me.batchId) lists.push(list(query(collection(db, "practiceItems"), where("batchIds", "array-contains", me.batchId))));
  const [itemLists, attempts] = await Promise.all([
    Promise.all(lists),
    list(query(collection(db, "practiceAttempts"), where("studentId", "==", me.uid)))
  ]);
  const map = new Map();
  itemLists.flat().forEach(it => {
    if (it.cambridgeBook && !it.forMock && it.status !== "hidden" && !it.hidden && moduleOk(it)) map.set(it.id, it);
  });
  const done = new Map();
  attempts.forEach(a => { if (map.has(a.practiceId)) (done.get(a.practiceId) || done.set(a.practiceId, []).get(a.practiceId)).push(a); });
  return { items: [...map.values()], done };
}

function bandOf(item, attempts) {
  const api = skills[item.skill] || {};
  let best = null;
  attempts.forEach(a => {
    let b = null;
    if (api.bandOf) b = api.bandOf(item, a);
    if (b !== null && b !== undefined && (best === null || b > best)) best = b;
  });
  return best;
}

async function openBooks() {
  style();
  showPage();
  const pc = $("pageContent");
  pc.innerHTML = "";
  const root = add(pc, "div");
  root.style.cssText = "padding:5px";
  const top = add(root, "div", null, "cb-top");
  add(top, "small", "CAMBRIDGE IELTS");
  add(top, "h2", "Practise book by book");
  add(top, "p", "Each book has 4 tests: Listening, Reading, Writing and Speaking.");
  const body = add(root, "div");
  body.textContent = "Loading...";
  let data;
  try { data = await loadAll(); } catch (e) {
    console.error("Cambridge:", e);
    body.textContent = "Could not load: " + e.message;
    return;
  }
  body.textContent = "";
  const books = [...new Set(data.items.map(i => i.cambridgeBook))].sort((a, b) => b - a);
  if (!books.length) {
    emptyCard(body, { icon: "book", title: "No Cambridge tests yet", text: "Your teachers will add Cambridge IELTS tests here soon." });
    return;
  }
  const wrap = add(body, "div", null, "cb-list");
  books.forEach(n => {
    const its = data.items.filter(i => i.cambridgeBook === n);
    const fin = its.filter(i => data.done.has(i.id)).length;
    const tests = new Set(its.map(i => i.cambridgeTest || 1)).size;
    const b = add(wrap, "button", null, "cb-bk");
    b.type = "button";
    add(b, "span", String(n), "cb-cv");
    const t = add(b, "span", "Cambridge IELTS " + n, "cb-t");
    add(t, "small", tests + " test" + (tests === 1 ? "" : "s") + " · " + (fin ? fin + " of " + its.length + " parts done" : its.length + (its.length === 1 ? " part" : " parts") + ", not started"));
    add(add(t, "span", null, "cb-pg"), "i").style.width = Math.round(fin / its.length * 100) + "%";
    add(b, "span", "›", "cb-ar");
    b.addEventListener("click", () => openBook(n, data));
  });
}

function openBook(n, data) {
  style();
  showPage();
  const pc = $("pageContent");
  pc.innerHTML = "";
  const root = add(pc, "div");
  root.style.cssText = "padding:5px";
  const back = add(root, "button", "← Cambridge IELTS", "cb-back");
  back.type = "button";
  back.addEventListener("click", openBooks);
  const top = add(root, "div", null, "cb-top");
  add(top, "small", "CAMBRIDGE IELTS " + n + (me.ieltsModule ? " · " + (me.ieltsModule === "general" ? "GENERAL TRAINING" : "ACADEMIC") : ""));
  add(top, "h2", "4 tests");
  add(top, "p", "Take any part as many times as you like. Your best band shows.");
  const its = data.items.filter(i => i.cambridgeBook === n);
  [1, 2, 3, 4].forEach(t => {
    const box = add(root, "div", null, "cb-tn");
    add(box, "h4", "Test " + t);
    const grid = add(box, "div", null, "cb-sk");
    SKILLS.forEach(([skill, name, emoji]) => {
      const item = its.filter(i => (i.cambridgeTest || 1) === t && i.skill === skill)
        .sort((a, b) => (b.questionCount || 0) - (a.questionCount || 0))[0];
      if (!item) {
        add(grid, "div", emoji + " " + name + " · Not added", "na");
        return;
      }
      const tries = data.done.get(item.id) || [];
      const api = skills[skill] || {};
      const start = async () => {
        try { if (api.open) await api.open(item, me); } catch (e) { console.error("Cambridge open:", e); }
      };
      if (!tries.length) {
        const b = add(grid, "button");
        b.type = "button";
        add(b, "span", emoji + " " + name);
        add(b, "span", "Start ›", "s");
        b.addEventListener("click", start);
        return;
      }
      // taken before: see the result, or take it again (Cambridge tests have no limit)
      const cell = add(grid, "div", null, "d cb-two");
      const band = bandOf(item, tries);
      const res = add(cell, "button", null, "cb-res");
      res.type = "button";
      add(res, "span", emoji + " " + name);
      add(res, "b", band !== null ? Number(band).toFixed(1) : "Done ✓");
      const again = add(cell, "button", "Again ↻", "cb-again");
      again.type = "button";
      again.addEventListener("click", start);
      res.addEventListener("click", async () => {
        if (!api.review) { start(); return; }
        try {
          const last = [...tries].sort((x, y) => ms(y.submittedAt) - ms(x.submittedAt))[0];
          await prepareStudent([item], [last], api.mark);
          api.review(item, last);
        } catch (e) { console.error("Cambridge result:", e); }
      });
    });
  });
}

// ---------- menu tile + page link
function tiles() {
  if (!me || me.role !== "student") return;
  const l = document.querySelector("#studentDashboard .tools-list");
  if (!l || l.querySelector('[data-page="cambridge"]')) return;
  const b = document.createElement("button");
  b.className = "tool-item";
  b.dataset.page = "cambridge";
  b.innerHTML = "📚 <span>Cambridge IELTS</span> ›";
  const anchor = l.querySelector('[data-page="mock"]');
  if (anchor) anchor.after(b); else l.prepend(b);
}

onAuthStateChanged(auth, async user => {
  me = null;
  if (!user) return;
  try {
    const snap = await getDoc(doc(db, "users", user.uid));
    const p = snap.exists() ? snap.data() : null;
    if (!p || p.status !== "active") return;
    me = { ...p, uid: user.uid };
    if (p.role === "student" && !p.ieltsModule && p.batchId) {
      try {
        const bs = await getDoc(doc(db, "batches", p.batchId));
        if (bs.exists() && bs.data().ieltsModule) me.ieltsModule = bs.data().ieltsModule;
      } catch (e) { /* ignore */ }
    }
    tiles();
  } catch (e) { console.error("Cambridge:", e); }
});

(function watch() {
  const d = $("dashboardSection") || document.body;
  let busy = false;
  new MutationObserver(() => {
    if (!me || busy) return;
    busy = true;
    requestAnimationFrame(() => { busy = false; tiles(); });
  }).observe(d, { childList: true, subtree: true });
})();

window.addEventListener("click", event => {
  const b = event.target.closest('[data-page="cambridge"]');
  if (!b || !me || me.role !== "student") return;
  event.preventDefault();
  event.stopImmediatePropagation();
  openBooks().catch(e => console.error("Cambridge page:", e));
}, true);
