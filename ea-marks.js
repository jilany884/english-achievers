// =====================================================
// ENGLISH ACHIEVERS – MARKS ON WRITING, AND MODEL ANSWERS
//   markPanel()   Teacher / Admin: tap words in the answer, choose the kind of
//                 mistake, type the correct words. Saved at once.
//   essayExtras() Student: "My marks" and "Model answer" under a sent answer
//   usualMistakes() Student: which mistakes come most (last 5 checked essays)
//   modelAnswers  page for Teacher and Admin: write the model answers
// Data: writingMarks/{attemptId} = { studentId, batchId, marks: [{ s, e, kind, fix, note }], by, byName, at }
//         s, e = first and last letter place in answerText
//       modelAnswers/{practiceId} = { text, band, why, showWhen: sent | marked, by, byName, at }
//         why = one reason in a line; "words from the answer = reason" also marks those words
// Everything is written with textContent, never as HTML.
// =====================================================
import { auth, db, doc, getDoc, setDoc, collection, getDocs, query, where, onAuthStateChanged, serverTimestamp, logActivity } from "./firebase.js";
import * as U from "./ea-ui.js";

export const KINDS = [["spelling", "Spelling"], ["grammar", "Grammar"], ["word", "Word choice"], ["linking", "Linking"], ["idea", "Idea"], ["good", "Good"]];
const kindName = k => (KINDS.find(x => x[0] === k) || ["", "Mark"])[1];
let me = null;

function css() {
  U.css();
  if (U.$("mkCss")) return;
  const s = document.createElement("style");
  s.id = "mkCss";
  s.textContent = `
.mk{--bg2:var(--soft);color:var(--ink);margin:10px 0 0;font-size:14.5px;line-height:1.4}
.mk-text{white-space:pre-wrap;overflow-wrap:anywhere;font-size:16.5px;line-height:1.95;color:var(--ink);background:var(--bg);border:1.5px solid var(--line);border-radius:18px;padding:14px;margin:0 0 10px}
.mk-w{border-radius:4px;cursor:pointer}
.mk-w.on{background:#F7CD6B;color:#141C5E}
.mk-m{text-decoration:underline 3px #D8374B;text-underline-offset:4px;background:rgba(216,55,75,.13);border-radius:4px;cursor:pointer}
.mk-m.good{text-decoration-color:#1E9A62;background:rgba(30,154,98,.14)}
.mk-m.now{outline:2px solid #F7CD6B}
.mk .mk-n{display:inline-grid;place-items:center;min-width:20px;height:20px;border-radius:10px;padding:0;margin:0 3px;border:0;background:#C41E30;color:#fff;font-size:12px;font-weight:700;line-height:1;vertical-align:2px;cursor:pointer}
.mk .mk-n.good{background:#17724B}
.mk-no{flex:none;display:grid;place-items:center;width:30px;height:30px;border-radius:50%;background:#C41E30;color:#fff;font-weight:700}
.mk-no.good{background:#17724B}
.mk-ed{border:1.5px solid var(--line);border-radius:18px;padding:14px;margin:0 0 10px;background:var(--bg);box-shadow:0 10px 24px rgba(20,28,94,.14)}
.mk-ed > b{display:block;font-size:16.5px;margin:0 0 10px;overflow-wrap:anywhere}
.mk .ux-cp{margin:0 0 12px}
.mk .ux-cp button,#contentSection .mk .ux-cp button{min-height:42px;border:0;border-radius:21px;padding:0 14px;background:var(--soft);color:var(--ink);font-weight:700;font-size:14.5px}
.mk .ux-cp button.on,#contentSection .mk .ux-cp button.on{background:#1B2478!important;color:#fff!important}
html.ea-dark .mk .ux-cp button.on,html.ea-dark #contentSection .mk .ux-cp button.on{background:#4353CF!important}
.mk .ah-btn{font-family:inherit}
.mk-list{border-top:1px solid var(--line)}.mk-list .ah-row + .ah-row{border-top:1px solid var(--line)}
.mk-hint{margin:0 2px 8px;font-size:14px;color:var(--mut)}
.mk h4{margin:14px 0 6px!important;font-size:17px;color:var(--ink)!important}
.mk-cmp{display:grid;grid-template-columns:1fr 74px 74px;align-items:center;min-height:40px;border-top:1px solid var(--line)}
.mk-cmp:first-child{border-top:0}.mk-cmp b{text-align:right}
@media (prefers-reduced-motion:no-preference){.mk-ed{animation:mkIn .15s ease-out}@keyframes mkIn{from{opacity:0}}}
`;
  document.head.appendChild(s);
}
const okMarks = (l, len) => (Array.isArray(l) ? l : []).filter(m => m && m.s >= 0 && m.e > m.s && m.e <= len).sort((a, b) => a.s - b.s);
const rowTitle = (m, text) => { const w = text.slice(m.s, m.e).replace(/\s+/g, " ").trim(), short = w.length > 60 ? w.slice(0, 57) + "…" : w; return m.fix ? short + " → " + m.fix : short; };

// the answer with its marks. o: { marks, words (tap single words), sel: [s, e], now, onMark(i), onWord(s, e) }
function paint(box, text, o) {
  box.innerHTML = "";
  let at = 0;
  const plain = (from, to) => {
    if (from >= to) return;
    const part = text.slice(from, to);
    if (!o.words) { box.appendChild(document.createTextNode(part)); return; }
    let i = 0;
    for (const m of part.matchAll(/\S+/g)) {
      box.appendChild(document.createTextNode(part.slice(i, m.index)));
      const s = from + m.index, e = s + m[0].length;
      const w = U.add(box, "span", m[0], "mk-w" + (o.sel && s < o.sel[1] && e > o.sel[0] ? " on" : ""));
      w.addEventListener("click", () => o.onWord(s, e));
      i = m.index + m[0].length;
    }
    box.appendChild(document.createTextNode(part.slice(i)));
  };
  o.marks.forEach((m, i) => {
    if (m.s < at) return;
    plain(at, m.s);
    const good = m.kind === "good" ? " good" : "";
    const u = U.add(box, "span", text.slice(m.s, m.e), "mk-m" + good + (o.now === i ? " now" : ""));
    const n = U.add(box, "button", String(i + 1), "mk-n" + good);
    n.type = "button";
    n.setAttribute("aria-label", "Mark " + (i + 1) + ": " + kindName(m.kind));
    [u, n].forEach(x => x.addEventListener("click", () => o.onMark && o.onMark(i)));
    at = m.e;
  });
  plain(at, text.length);
}
function markRows(p, marks, text, tap) {
  const l = U.add(p, "div", null, "mk-list");
  marks.forEach((m, i) => {
    const r = U.add(l, tap ? "button" : "div", null, "ah-row");
    if (tap) { r.type = "button"; r.addEventListener("click", () => tap(i)); }
    U.add(r, "span", String(i + 1), "mk-no" + (m.kind === "good" ? " good" : ""));
    const t = U.add(r, "div", null, "ah-t wrap");
    U.add(t, "b", rowTitle(m, text));
    U.add(t, "small", kindName(m.kind) + (m.note ? ". " + m.note : ""));
  });
  return l;
}

// =====================================
// TEACHER / ADMIN: put marks on one answer
// =====================================
export async function markPanel(parent, a) {
  css();
  const text = String(a.answerText || "");
  const root = U.add(parent, "div", null, "mk");
  U.add(root, "p", "Loading…", "mk-hint");
  let marks = [];
  try {
    const s = await getDoc(doc(db, "writingMarks", a.id));
    if (s.exists()) marks = okMarks(s.data().marks, text.length);
  } catch (e) {
    root.innerHTML = "";
    U.add(root, "p", /permission/i.test(e.message) ? "The new Firebase rules are not published yet." : "Could not load the marks: " + e.message, "mk-hint");
    return;
  }
  root.innerHTML = "";
  U.add(root, "p", "Tap a word to mark it. For more words, tap the last word too.", "mk-hint");
  const box = U.add(root, "div", null, "mk-text"), ed = U.add(root, "div"), list = U.add(root, "div");
  box.setAttribute("data-ea-copy", "");
  let sel = null, now = -1;
  const save = async next => {
    await setDoc(doc(db, "writingMarks", a.id), { studentId: a.studentId, batchId: a.batchId, marks: next, by: me.uid, byName: U.clean(me.name || "Teacher", 60), at: serverTimestamp() });
    marks = next;
    sel = null; now = -1;
    draw();
  };
  const free = (s, e) => !marks.some(m => m.s < e && m.e > s);
  function onWord(s, e) {
    now = -1;
    if (!sel) sel = [s, e];
    else if (sel[0] === s && sel[1] === e) sel = null;                        // the same word again: not marked
    else if (free(Math.min(s, sel[0]), Math.max(e, sel[1]))) sel = [Math.min(s, sel[0]), Math.max(e, sel[1])];
    else sel = [s, e];
    draw();
  }
  function onMark(i) { sel = null; now = now === i ? -1 : i; draw(); if (now >= 0) ed.scrollIntoView({ block: "nearest" }); }
  let kept = { kind: "grammar", fix: "", note: "" };       // what was typed stays while more words are added
  function draw() {
    paint(box, text, { marks, words: true, sel, now, onWord, onMark });
    ed.innerHTML = "";
    list.innerHTML = "";
    if (sel || now >= 0) editor(); else kept = { kind: kept.kind, fix: "", note: "" };
    const bad = marks.filter(m => m.kind !== "good").length, good = marks.length - bad;
    if (marks.length) {
      U.add(list, "h4", U.many(bad, "mistake") + (good ? ", " + U.many(good, "good point") : ""));
      markRows(list, marks, text, onMark);
    }
  }
  function editor() {
    const old = now >= 0 ? marks[now] : null, [s, e] = old ? [old.s, old.e] : sel;
    const v = old ? { kind: old.kind, fix: old.fix || "", note: old.note || "" } : kept;
    const c = U.add(ed, "div", null, "mk-ed");
    const w = text.slice(s, e).replace(/\s+/g, " ");
    U.add(c, "b", "“" + (w.length > 90 ? w.slice(0, 87) + "…" : w) + "”");
    U.chips(c, KINDS, v.kind, k => { v.kind = k; fixBox(); }, "wrap");
    const fix = U.field(c, "Correct words", "text", v.fix, { maxLength: 200, autocomplete: "off" });
    const note = U.field(c, "Note, if needed", "text", v.note, { maxLength: 300, autocomplete: "off" });
    fix.addEventListener("input", () => { v.fix = fix.value; });
    note.addEventListener("input", () => { v.note = note.value; });
    const fixBox = () => { fix.parentElement.hidden = v.kind === "good"; };
    fixBox();
    const msg = U.add(c, "p", "", "ux-msg");
    msg.hidden = true;
    const b = U.add(c, "div", null, "ah-bts");
    const go = async (k, next) => {
      k.disabled = true;
      try { await save(next); } catch (x) { msg.hidden = false; msg.textContent = "Not saved: " + x.message; k.disabled = false; }
    };
    U.btn(b, old ? "Remove" : "Cancel", k => { if (old) go(k, marks.filter((m, i) => i !== now)); else { sel = null; draw(); } });
    U.btn(b, "Save mark", k => {
      if (!old && marks.length >= 80) { msg.hidden = false; msg.textContent = "80 marks is the most for one answer."; return; }
      const m = { s, e, kind: v.kind, fix: v.kind === "good" ? "" : U.clean(v.fix, 200), note: U.clean(v.note, 300) };
      go(k, marks.filter((x, i) => i !== now).concat(m).sort((x, y) => x.s - y.s));
    }, true);
  }
  draw();
}

// =====================================
// STUDENT: my marks + model answer
// =====================================
const words = t => (String(t).match(/[A-Za-z0-9'’-]+/g) || []).length;
const paras = t => String(t).split(/\n\s*\n|\n/).filter(p => p.trim()).length;
const LINK = /\b(however|therefore|moreover|furthermore|in addition|for example|for instance|as a result|on the other hand|although|while|whereas|because|firstly|secondly|finally|in conclusion|to conclude|overall|despite|in contrast|similarly|consequently|thus|also|besides|nevertheless|such as|since|so that)\b/gi;
const links = t => (String(t).match(LINK) || []).length;

let myMarks = null;      // promise: { attemptId: marks }
function loadMine() {
  if (!myMarks) myMarks = getDocs(query(collection(db, "writingMarks"), where("studentId", "==", auth.currentUser.uid)))
    .then(s => { const o = {}; s.forEach(d => { o[d.id] = d.data(); }); return o; }).catch(() => ({}));
  setTimeout(() => { myMarks = null; }, 60000);
  return myMarks;
}
// a: { id, practiceId, answerText, status, band }
export async function essayExtras(parent, a) {
  if (!a || !a.id || !a.answerText || !auth.currentUser) return;
  css();
  const root = U.add(parent, "div", null, "mk");
  const [mine, model] = await Promise.all([
    a.status === "reviewed" ? loadMine() : Promise.resolve({}),
    a.practiceId ? getDoc(doc(db, "modelAnswers", a.practiceId)).then(s => s.exists() ? s.data() : null).catch(() => null) : null   // not allowed or none = nothing to show
  ]);
  const text = String(a.answerText), marks = mine[a.id] ? okMarks(mine[a.id].marks, text.length) : [];
  if (!marks.length && !model) { root.remove(); return; }
  const bar = U.add(root, "div", null, "ah-bts"), box = U.add(root, "div");
  let open = "";
  const show = (k, fn, b) => {
    open = open === k ? "" : k;
    box.innerHTML = "";
    [...bar.children].forEach(x => x.setAttribute("aria-expanded", String(x === b && !!open)));
    if (open) { U.add(box, "div").style.height = "10px"; fn(); }
  };
  if (marks.length) {
    const bad = marks.filter(m => m.kind !== "good").length;
    const b = U.btn(bar, bad ? U.many(bad, "thing") + " to fix" : U.many(marks.length, "good point"), x => show("m", () => {
      const t = U.add(box, "div", null, "mk-text");
      let now = -1;
      const rows = () => [...l.children];
      const tap = i => {
        now = i;
        paint(t, text, { marks, now, onMark: tap });
        rows().forEach((r, k) => { r.style.background = k === i ? "var(--soft)" : ""; r.style.borderRadius = "12px"; });
        rows()[i].scrollIntoView({ block: "nearest", behavior: "smooth" });
      };
      U.add(box, "p", "Tap a number to see the note.", "mk-hint");
      const l = markRows(box, marks, text, null);
      paint(t, text, { marks, now, onMark: tap });
    }, x), true);
    b.setAttribute("aria-expanded", "false");
  }
  if (model) {
    const b = U.btn(bar, "Model answer, band " + model.band, x => show("a", () => modelView(box, model, text), x));
    b.setAttribute("aria-expanded", "false");
  }
}
function modelView(box, model, mine) {
  const text = String(model.text || "");
  const why = String(model.why || "").split("\n").map(l => l.trim()).filter(Boolean).map(l => {
    const i = l.indexOf("=");
    const w = i > 0 ? l.slice(0, i).trim().replace(/^["“]|["”]$/g, "") : "";
    const at = w ? text.toLowerCase().indexOf(w.toLowerCase()) : -1;
    return at >= 0 ? { s: at, e: at + w.length, kind: "good", why: l.slice(i + 1).trim() } : { s: -1, why: l };
  });
  let last = 0;
  const marks = why.filter(x => x.s >= 0).sort((a, b) => a.s - b.s).filter(x => { if (x.s < last) return false; last = x.e; return true; });
  paint(U.add(box, "div", null, "mk-text"), text, { marks });
  if (why.length) {
    U.add(box, "h4", "Why this is good");
    const l = U.add(box, "div", null, "mk-list");
    marks.concat(why.filter(x => !marks.includes(x))).forEach((x, i) => {
      const r = U.add(l, "div", null, "ah-row");
      U.add(r, "span", i < marks.length ? String(i + 1) : "✓", "mk-no good");
      U.add(U.add(r, "div", null, "ah-t wrap"), "b", x.why);
    });
  }
  U.add(box, "h4", "Side by side");
  const g = U.add(box, "div");
  [["", "Mine", "Model"], ["Words", words(mine), words(text)], ["Paragraphs", paras(mine), paras(text)], ["Linking words", links(mine), links(text)]].forEach(r => {
    const d = U.add(g, "div", null, "mk-cmp");
    U.add(d, "span", r[0]);
    U.add(d, "b", String(r[1]));
    U.add(d, "b", String(r[2]));
  });
  U.add(box, "p", "Learn how it is built. Do not copy it in your exam: examiners notice learned answers.", "mk-hint").style.marginTop = "10px";
}
// a bar for each kind of mistake, from the last 5 checked essays
export async function usualMistakes(parent, attempts) {
  const mine = await loadMine();
  const five = attempts.filter(a => mine[a.id]).sort((a, b) => U.ms(b.submittedAt) - U.ms(a.submittedAt)).slice(0, 5);
  const n = {};
  five.forEach(a => (mine[a.id].marks || []).forEach(m => { if (m.kind !== "good") n[m.kind] = (n[m.kind] || 0) + 1; }));
  const l = Object.entries(n).sort((a, b) => b[1] - a[1]);
  if (!l.length || !parent.isConnected) return;
  css();
  const c = U.card(parent, "ux-box mk");
  c.style.margin = "12px 0";
  U.add(c, "h4", "My usual mistakes").style.marginTop = "0";
  U.bars(c, l.map(([k, v]) => [kindName(k), v]), v => v + (v === 1 ? " time" : " times"));
  U.add(c, "small", five.length === 1 ? "From your last checked essay" : "From your last " + five.length + " checked essays");
}

// =====================================
// TEACHER / ADMIN: write the model answers
// =====================================
export async function openModels() {
  css();
  const root = U.page("Model answers");
  U.empty(U.card(root), "Loading…");
  let items, has;
  try {
    const [a, b] = await Promise.all([getDocs(query(collection(db, "practiceItems"), where("skill", "==", "writing"))), getDocs(collection(db, "modelAnswers"))]);
    items = []; has = {};
    a.forEach(d => items.push({ ...d.data(), id: d.id }));
    b.forEach(d => { has[d.id] = d.data(); });
  } catch (e) {
    if (U.showing(root)) { root.innerHTML = ""; U.empty(U.card(root), /permission/i.test(e.message) ? "The new Firebase rules are not published yet." : "Could not load: " + e.message); }
    return;
  }
  if (!U.showing(root)) return;
  root.innerHTML = "";
  items = items.filter(x => !x.forMock);
  const name = x => (String(x.task || "").startsWith("task1") ? "Task 1" : "Task 2") + ": " + (x.title || "Writing question");
  items.sort((a, b) => name(a).localeCompare(name(b)));
  const no = items.filter(x => !has[x.id]), yes = items.filter(x => has[x.id]);
  U.stats(root, [[yes.length, "Ready"], [no.length, "Without one", no.length > 0]]);
  const s = U.add(root, "input", null, "ux-s");
  s.type = "search"; s.placeholder = "Search questions"; s.setAttribute("aria-label", "Search questions");
  const box = U.add(root, "div", null, "ux");
  const draw = () => {
    box.innerHTML = "";
    const q = s.value.trim().toLowerCase(), hit = l => l.filter(x => !q || (name(x) + " " + (x.prompt || "")).toLowerCase().includes(q));
    [["Without a model answer", hit(no), "gold"], ["Ready", hit(yes), "green"]].forEach(([t, l, tone]) => {
      if (!l.length) return;
      U.h(box, t);
      const c = U.list(box);
      l.forEach(x => U.row(c, { icon: has[x.id] ? "check" : "pen", tone, title: name(x),
        lines: [has[x.id] ? "Band " + has[x.id].band + (has[x.id].showWhen === "marked" ? ", shown after the band" : ", shown after sending") : String(x.prompt || "").slice(0, 90)], onClick: () => form(x, has[x.id], name(x)) }));
    });
    if (!box.children.length) U.empty(U.card(box), items.length ? "No question found." : "No writing questions yet.");
  };
  s.addEventListener("input", draw);
  draw();
}
function form(item, m, name) {
  const root = U.page("Model answer");
  const q = U.card(root);
  U.add(q, "b", name).style.fontSize = "17px";
  const pr = U.add(q, "p", item.prompt || "");
  pr.style.cssText = "margin:8px 0 0;white-space:pre-wrap;line-height:1.5";
  const c = U.card(root);
  const text = U.field(c, "Model answer", "area", m && m.text, { maxLength: 8000, rows: 12 });
  const count = U.add(c, "p", "", "mk-hint");
  const cnt = () => { count.textContent = U.many(words(text.value), "word") + ". Leave an empty line between paragraphs."; };
  text.addEventListener("input", cnt); cnt();
  let band = m ? m.band : 8, when = m ? m.showWhen : "sent";
  const f = U.add(c, "div", null, "ux-f");
  U.add(f, "b", "Band of this answer");
  U.chips(f, [6, 6.5, 7, 7.5, 8, 8.5, 9].map(n => [n, String(n)]), band, k => { band = k; }, "wrap");
  const why = U.field(c, "Why it is good (one reason in a line)", "area", m && m.why, { maxLength: 2000, rows: 5, placeholder: "The main reason is comfort = One clear idea first\nGood plan in the first paragraph" });
  U.add(c, "p", "To mark words in the answer, write them first, then = and the reason.", "mk-hint");
  const g = U.add(c, "div", null, "ux-f");
  U.add(g, "b", "When can students see it?");
  U.chips(g, [["sent", "After they send"], ["marked", "After the band"]], when, k => { when = k; }, "wrap");
  U.add(g, "p", "Never before they send their own answer.", "mk-hint").style.marginTop = "8px";
  const msg = U.add(c, "p", "", "ux-msg");
  msg.hidden = true;
  const b = U.add(c, "div", null, "ah-bts");
  U.btn(b, "Cancel", () => openModels());
  U.btn(b, "Save", async k => {
    const t = text.value.replace(/\r/g, "").trim();
    if (t.length < 20) { msg.hidden = false; msg.textContent = "Write the model answer first."; return; }
    k.disabled = true;
    try {
      await setDoc(doc(db, "modelAnswers", item.id), { text: t, band, why: why.value.trim(), showWhen: when, by: me.uid, byName: U.clean(me.name || "Teacher", 60), at: serverTimestamp() });
      logActivity("tests", "Model answer saved: " + name, { collection: "modelAnswers", docId: item.id });
      openModels();
    } catch (e) { msg.hidden = false; msg.textContent = "Not saved: " + e.message; k.disabled = false; }
  }, true);
}

// ---------- start
onAuthStateChanged(auth, async u => {
  me = null; myMarks = null;
  if (!u) return;
  try {
    const s = await getDoc(doc(db, "users", u.uid));
    const p = s.exists() ? s.data() : null;
    if (p && p.status === "active" && (p.role === "admin" || p.role === "teacher")) me = { ...p, uid: u.uid };
  } catch (e) { console.error("Marks:", e); }
});
window.addEventListener("click", e => {
  const b = me && e.target.closest && e.target.closest("[data-page]");
  if (!b || b.dataset.page !== "modelAnswers") return;
  e.preventDefault();
  e.stopImmediatePropagation();
  openModels().catch(x => console.error("Model answers:", x));
}, true);
