// =====================================================
// ENGLISH ACHIEVERS – ASK THE TEACHER
//   askTeacher      Student: 5 questions a day at most, answers come here
//   teacherAnswers  Teacher: questions of own batches (Admin: adminAnswers, all)
// Data: questions/{uid_YYYYMMDD_1..5} = { uid, name, batchId, about, text, at, state,
//         answer, answeredBy, answeredByName, answeredAt }   nobody can delete one
//       batchAnswers/{same id} = { batchId, about, text, answer, by, byName, at }
//         an answer for the whole batch, without the name of the student who asked
// =====================================================
import { auth, db, doc, getDoc, setDoc, writeBatch, collection, getDocs, query, where, onAuthStateChanged, serverTimestamp } from "./firebase.js";
import * as U from "./ea-ui.js";

const PER_DAY = 5;
let me = null;
const batchIds = p => (Array.isArray(p.assignedBatches) ? p.assignedBatches : []).map(x => typeof x === "string" ? x : x && x.id).filter(Boolean);
const rows = s => { const a = []; s.forEach(d => a.push({ ...d.data(), id: d.id })); return a; };
const words = v => String(v || "").replace(/\r/g, "").replace(/\n{3,}/g, "\n\n").trim();
const problem = e => /permission/i.test(e.message) ? "This is not allowed for your account, or today's 5 questions are used." : "Something went wrong: " + e.message;
function when(v) {
  const t = U.ms(v) || Date.now(), d = new Date(t), n = -U.daysTo(U.ymd(d));
  const time = d.toLocaleTimeString("en-US", { hour: "numeric", minute: "2-digit" }).toLowerCase();
  return (n <= 0 ? "today" : n === 1 ? "yesterday" : d.toLocaleDateString("en-GB", { day: "numeric", month: "long" })) + " at " + time;
}
function waited(v) {
  const m = Math.max(0, Math.round((Date.now() - U.ms(v)) / 6e4));
  return m < 60 ? m + " min" : m < 1440 ? Math.floor(m / 60) + " h" : U.many(Math.floor(m / 1440), "day");
}
function css() {
  U.css();
  if (U.$("aqCss")) return;
  const s = document.createElement("style");
  s.id = "aqCss";
  s.textContent = `
.aq{display:grid;gap:8px}
.aq-b{max-width:86%;width:fit-content;padding:12px 15px;border-radius:20px 20px 20px 6px;background:var(--bg);color:var(--ink)}
.aq-b p{margin:0;font-size:15.5px;line-height:1.45;white-space:pre-wrap;overflow-wrap:anywhere}
.aq-b small{display:block;margin-top:4px;font-size:12.5px;color:var(--mut)}
.aq-b.me{justify-self:end;background:#2B3190;color:#fff;border-radius:20px 20px 6px 20px}
.aq-b.me small{color:#D3D9FB}
.aq-ab{justify-self:end;font-size:13px;color:var(--mut);margin:6px 6px -2px}
.aq-q{font-size:15.5px;line-height:1.45;margin:0 0 12px;white-space:pre-wrap;overflow-wrap:anywhere}
.aq-w{flex:none;font-weight:700;font-size:13.5px;color:var(--mut)}.aq-w.late{color:var(--red)}
`;
  document.head.appendChild(s);
}

// =====================================
// STUDENT
// =====================================
// day in Bangladesh, as in the Firestore rules
const bdDay = () => new Date(Date.now() + 6 * 36e5).toISOString().slice(0, 10).replace(/-/g, "");
async function openStudent() {
  css();
  const root = U.page("Ask my teacher");
  U.empty(U.card(root), "Loading…");
  let mine, shared;
  try {
    [mine, shared] = await Promise.all([
      getDocs(query(collection(db, "questions"), where("uid", "==", me.uid))).then(rows),
      me.batchId ? getDocs(query(collection(db, "batchAnswers"), where("batchId", "==", me.batchId))).then(rows).catch(() => []) : []
    ]);
  } catch (e) { if (U.showing(root)) { root.innerHTML = ""; U.empty(U.card(root), "Could not load: " + e.message); } return; }
  if (U.showing(root)) drawStudent(root, mine, shared);
}
function drawStudent(root, mine, shared) {
  root.innerHTML = "";
  mine.sort((a, b) => (U.ms(a.at) || Infinity) - (U.ms(b.at) || Infinity));
  if (!me.batchId) { U.empty(U.card(root), "You can ask after the office puts you in a batch."); return; }
  const c = U.card(root);
  const day = bdDay(), used = new Set(mine.filter(q => q.id.startsWith(me.uid + "_" + day + "_")).map(q => Number(q.id.split("_").pop())));
  const text = U.field(c, "Your question", "area", "", { maxLength: 600, placeholder: "For example: why is this answer Not Given?" });
  const about = U.field(c, "What is it about? You can leave this empty", "text", "", { maxLength: 100, placeholder: "Reading test 3, question 14", autocomplete: "off" });
  const msg = U.add(c, "p", "", "ux-msg");
  msg.hidden = true;
  const send = U.btn(U.add(c, "div", null, "ah-bts"), "Send to my teacher", async b => {
    const t = words(text.value);
    if (t.length < 3) { msg.hidden = false; msg.textContent = "Write your question first."; return; }
    let n = 1;
    while (used.has(n)) n++;
    b.disabled = true;
    const id = me.uid + "_" + day + "_" + n;
    const q = { uid: me.uid, name: me.name, batchId: me.batchId, about: U.clean(about.value, 100), text: t, at: serverTimestamp(), state: "open" };
    try { await setDoc(doc(db, "questions", id), q); mine.push({ ...q, id, at: Date.now() }); if (U.showing(root)) drawStudent(root, mine, shared); }
    catch (e) { msg.hidden = false; msg.textContent = problem(e); b.disabled = false; }
  }, true);
  const left = PER_DAY - used.size;
  if (left <= 0) { send.disabled = true; text.disabled = about.disabled = true; }
  U.add(c, "small", left <= 0 ? "You have used today's 5 questions. You can ask again tomorrow." : used.size + " of 5 questions used today. Your teacher answers when free.").style.marginTop = "10px";
  if (mine.length) {
    U.h(root, "My questions");
    let all = false;
    const box = U.add(root, "div", null, "aq");
    const draw = () => {
      box.innerHTML = "";
      const l = mine.slice().reverse();
      (all ? l : l.slice(0, 5)).forEach(q => {
        if (q.about) U.add(box, "span", "About: " + q.about, "aq-ab");
        const m = U.add(box, "div", null, "aq-b me");
        U.add(m, "p", q.text);
        U.add(m, "small", "You, " + when(q.at) + (q.state === "answered" ? "" : ". Waiting for an answer"));
        if (q.state === "answered") {
          const a = U.add(box, "div", null, "aq-b");
          U.add(a, "p", q.answer);
          U.add(a, "small", (q.answeredByName || "Teacher") + ", " + when(q.answeredAt));
        }
      });
      if (!all && l.length > 5) U.btn(box, "Show all " + l.length + " questions", () => { all = true; draw(); });
    };
    draw();
  }
  const ids = new Set(mine.map(q => q.id)), other = shared.filter(x => !ids.has(x.id)).sort((a, b) => U.ms(b.at) - U.ms(a.at)).slice(0, 10);
  if (other.length) {
    U.h(root, "Answers for the whole batch");
    other.forEach(x => {
      const k = U.card(root);
      if (x.about) U.add(k, "small", x.about);
      U.add(k, "b", x.text).style.cssText = "display:block;font-size:15.5px;white-space:pre-wrap;overflow-wrap:anywhere;margin:0 0 8px";
      const p = U.add(k, "p", x.answer, "aq-q");
      p.style.margin = "0 0 6px";
      U.add(k, "small", (x.byName || "Teacher") + ", " + when(x.at));
    });
  }
}

// =====================================
// TEACHER (own batches) / ADMIN (all)
// =====================================
const open = where("state", "==", "open");
// for the homes: how many wait for an answer
export async function openQuestions(ids) {
  if (!ids) return rows(await getDocs(query(collection(db, "questions"), open))).length;
  return (await Promise.all(ids.map(id => getDocs(query(collection(db, "questions"), where("batchId", "==", id), open)).then(s => rows(s).length)))).reduce((a, b) => a + b, 0);
}
let tab = "open";
async function openTeacher() {
  css();
  const admin = me.role === "admin", root = U.page("Questions");
  U.empty(U.card(root), "Loading…");
  let qs, names = {};
  try {
    const ids = admin ? null : batchIds(me);
    const [q, b] = await Promise.all([
      admin ? getDocs(collection(db, "questions")).then(rows) : Promise.all(ids.map(id => getDocs(query(collection(db, "questions"), where("batchId", "==", id))).then(rows))).then(l => l.flat()),
      admin ? getDocs(collection(db, "batches")).then(rows) : Promise.all(ids.map(id => getDoc(doc(db, "batches", id)).then(s => s.exists() ? { ...s.data(), id } : null).catch(() => null)))
    ]);
    qs = q; b.filter(Boolean).forEach(x => { names[x.id] = x.name || "Batch"; });
  } catch (e) { if (U.showing(root)) { root.innerHTML = ""; U.empty(U.card(root), "Could not load: " + e.message); } return; }
  if (U.showing(root)) drawTeacher(root, qs, names);
}
function drawTeacher(root, qs, names) {
  root.innerHTML = "";
  const wait = qs.filter(q => q.state !== "answered").sort((a, b) => U.ms(a.at) - U.ms(b.at)), done = qs.filter(q => q.state === "answered").sort((a, b) => U.ms(b.answeredAt) - U.ms(a.answeredAt));
  const week = done.filter(q => Date.now() - U.ms(q.answeredAt) < 7 * 864e5);
  U.stats(root, [[wait.length, "To answer", wait.length > 0], [week.length, "Answered this week"]]);
  const used = [...new Set(qs.map(q => q.batchId))].filter(id => names[id]);
  U.chips(root, [["open", "To answer", wait.length], ["done", "Answered"], ...(used.length > 1 ? used.map(id => [id, names[id]]) : [])], tab, k => { tab = k; draw(); });
  if (!["open", "done", ...used].includes(tab)) tab = "open";
  const box = U.add(root, "div");
  const draw = () => {
    box.innerHTML = "";
    const l = tab === "open" ? wait : tab === "done" ? done : wait.concat(done).filter(q => q.batchId === tab);
    const c = U.list(box);
    if (!l.length) U.empty(c, tab === "open" ? "No question is waiting." : "Nothing here yet.");
    l.slice(0, 60).forEach(q => item(c, q));
    if (l.length > 60) U.empty(c, "Showing 60 of " + l.length + ".");
  };
  function item(c, q) {
    const r = U.add(c, "div", null, "ah-ap"), isOpen = q.state !== "answered";
    const top = U.row(r, { title: q.name || "Student", big: true, lines: [names[q.batchId] || "", q.about] });
    if (isOpen) U.add(top, "span", waited(q.at), "aq-w" + (Date.now() - U.ms(q.at) > 864e5 ? " late" : ""));
    U.add(r, "p", q.text, "aq-q");
    const hold = U.add(r, "div");
    const view = () => {
      hold.innerHTML = "";
      if (!isOpen) {
        const a = U.add(hold, "div", null, "aq-b");
        a.style.cssText = "background:var(--soft);margin:0 0 10px";
        U.add(a, "p", q.answer);
        U.add(a, "small", (q.answeredByName || "Teacher") + ", " + when(q.answeredAt));
      }
      U.btn(U.add(hold, "div", null, "ah-bts"), isOpen ? "Answer" : "Correct the answer", edit, isOpen);
    };
    const edit = () => {
      hold.innerHTML = "";
      const t = U.field(hold, "Your answer", "area", q.answer || "", { maxLength: 2000 });
      const msg = U.add(hold, "p", "", "ux-msg");
      msg.hidden = true;
      const b = U.add(hold, "div", null, "ah-bts");
      const send = async (k, all) => {
        const a = words(t.value);
        if (!a) { msg.hidden = false; msg.textContent = "Write the answer first."; return; }
        [...b.children].forEach(x => { x.disabled = true; });
        const by = U.clean(me.name || "Teacher", 60), d = { answer: a, answeredBy: me.uid, answeredByName: by, answeredAt: serverTimestamp(), state: "answered" };
        try {
          const w = writeBatch(db);
          w.update(doc(db, "questions", q.id), d);
          if (all) w.set(doc(db, "batchAnswers", q.id), { batchId: q.batchId, about: q.about || "", text: q.text, answer: a, by: me.uid, byName: by, at: serverTimestamp() });
          await w.commit();
          Object.assign(q, d, { answeredAt: Date.now() });
          if (U.showing(root)) drawTeacher(root, qs, names);
        } catch (e) { msg.hidden = false; msg.textContent = "Not sent: " + e.message; [...b.children].forEach(x => { x.disabled = false; }); }
      };
      U.btn(b, "Cancel", view);
      U.btn(b, "To whole batch", k => send(k, true));
      U.btn(b, "Send", k => send(k, false), true);
      U.add(hold, "small", "For the whole batch, the name of the student is not shown.").style.cssText = "display:block;margin-top:8px;color:var(--mut)";
      t.focus();
    };
    view();
  }
  draw();
  if (me.role !== "admin") U.add(root, "p", "The Admin can see every question and answer. Nobody can delete them.", "ux-note");
}

// ---------- start
onAuthStateChanged(auth, async u => {
  me = null;
  if (!u) return;
  try {
    const s = await getDoc(doc(db, "users", u.uid));
    if (s.exists() && s.data().status === "active") me = { ...s.data(), uid: u.uid };
  } catch (e) { console.error("Ask the teacher:", e); }
});
const PAGE = { student: "askTeacher", teacher: "teacherAnswers", admin: "adminAnswers" };
window.addEventListener("click", e => {
  const b = me && e.target.closest && e.target.closest("[data-page]");
  if (!b || !PAGE[me.role] || b.dataset.page !== PAGE[me.role]) return;
  e.preventDefault();
  e.stopImmediatePropagation();
  tab = "open";
  (me.role === "student" ? openStudent() : openTeacher()).catch(x => console.error("Ask the teacher:", x));
}, true);
