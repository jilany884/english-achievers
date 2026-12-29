// =====================================================
// ENGLISH ACHIEVERS – EXAM COUNTDOWN AND STUDY PLAN
//   studyPlan  Student: exam date, hours a day, the plan of each day
//   On the Student home: days left and today's list (planHome).
// The plan is made from the date, so it is the same on every phone. The
// weakest skill comes most often. A task is ticked by itself when a test of
// that skill is sent today (words and mistakes: when the page is opened).
// Data: studyPlans/{uid} = { examDate, hours, updatedAt }
// =====================================================
import { auth, db, doc, getDoc, setDoc, onAuthStateChanged, serverTimestamp } from "./firebase.js";
import * as U from "./ea-ui.js";

const TASK = {
  listening: ["Listening test", 35, "headphones", "blue", "listening"], reading: ["Reading test", 60, "book", "green", "reading"],
  writing: ["Writing Task 2", 40, "pen", "red", "writing"], writing1: ["Writing Task 1", 20, "pen", "gold", "writing"],
  speaking: ["Speaking practice", 15, "mic", "violet", "speaking"], words: ["10 new words", 10, "grammar", "teal", "vocabulary"],
  mistakes: ["My mistakes", 15, "repeat", "gold", "myMistakes"], mock: ["Full mock test", 170, "award", "violet", "mock"]
};
const DAY = 864e5;
const dayNo = date => Math.round(Date.parse(date + "T00:00:00Z") / DAY);
const minutes = n => n < 60 ? n + " min" : Math.floor(n / 60) + (n < 120 ? " hour" : " hours") + (n % 60 ? " " + n % 60 + " min" : "");

// tasks of one day. order = skills, weakest first
export function dayPlan(date, examDate, hours, order) {
  const left = dayNo(examDate) - dayNo(date);
  if (left <= 0) return [];
  if (left <= 3) return left === 1 ? ["words"] : ["mistakes", "words", "speaking"];
  const max = hours * 60;
  if (max >= 120 && left <= 24 && left % 7 === 5) return ["mock"];
  const [a, b, c, d] = order, n = dayNo(date);
  const list = [[a, b], [c, a], [d, "writing1", b], [a, c], [b, d], [a, "mistakes"], ["words", "mistakes"]][n % 7];
  const out = [];
  let used = 0;
  // the first task always fits; then what is left of the time, then small ones
  [...list, a, "mistakes", "words"].forEach((k, i) => {
    if (out.includes(k) || (n % 7 === 6 && i > 1)) return;
    if (out.length && used + TASK[k][1] > max) return;
    if (out.length >= 4) return;
    out.push(k);
    used += TASK[k][1];
  });
  return out;
}
const seenKey = () => "eaPlan_" + auth.currentUser.uid + "_" + U.today();
const seen = () => { try { return JSON.parse(localStorage.getItem(seenKey())) || []; } catch (e) { return []; } };
function see(k) { try { localStorage.setItem(seenKey(), JSON.stringify([...new Set([...seen(), k])])); } catch (e) { /* ignore */ } }
async function read(uid) {
  try { const s = await getDoc(doc(db, "studyPlans", uid)); return s.exists() ? s.data() : null; } catch (e) { return null; }
}
let known = { order: ["writing", "reading", "listening", "speaking"] };     // the home fills this in
export const orderOf = bands => ["writing", "reading", "listening", "speaking"].map((k, i) => [k, bands[k] == null ? 5 : bands[k], i]).sort((x, y) => x[1] - y[1] || x[2] - y[2]).map(x => x[0]);

function css() {
  U.css();
  if (U.$("eaPlanCss")) return;
  const s = document.createElement("style");
  s.id = "eaPlanCss";
  s.textContent = `
.sp-ex{display:flex;gap:18px;align-items:center;width:100%;padding:18px;border:0;border-radius:24px;color:#fff;background:linear-gradient(120deg,#8F1023,#C41E30);text-align:left;font-family:inherit}
.sp-ex > span:first-child{text-align:center;flex:none;min-width:74px}
.sp-ex > span:first-child b{display:block;font-size:50px;line-height:1;font-weight:700}
.sp-ex > span + span{border-left:1px solid rgba(255,255,255,.4);padding-left:18px;font-size:14.5px;color:#FFE1E5;min-width:0}
.sp-ex > span + span b{display:block;font-size:18px;color:#fff}
.sp-list{padding:4px 16px}.sp-list > .ah-row + .ah-row{border-top:1px solid var(--line)}
.sp-list .ah-btn{flex:none;padding:0 18px;font-family:inherit}
.sp-bar{height:12px;border-radius:6px;background:var(--trk);overflow:hidden;margin:2px 4px 0}.sp-bar i{display:block;height:100%;border-radius:6px;background:#17724B}
.sp-n{margin:4px 4px 0;font-size:14px;color:var(--mut)}
.sh-planon .ea-goal .ea-goal-top,.sh-planon .ea-goal .ah-btn{display:none!important}
html body .sh-planon .ea-goal .ea-goal-week{margin-top:0}
`;
  document.head.appendChild(s);
}

// ---------- Student home. x: { S, L, bands, done: { skill: number sent today }, left, exists }
// returns true when a plan is shown
export async function planHome(x) {
  const { S, L } = x;
  known = { order: orderOf(x.bands) };
  const slot = S.add(L, "div");
  slot.style.cssText = "display:grid;gap:10px;min-width:0";
  const p = await read(auth.currentUser.uid);
  css();
  const go = () => S.go("studyPlan");
  const n = p && p.examDate ? U.daysTo(p.examDate) : null;
  if (n == null || n < 0) {
    S.rows(S.panel(slot, "calendar", "My exam"), [{ icon: "calendar", tone: "red", title: n == null ? "When is your IELTS exam?" : "Is there a new exam date?",
      sub: "Set the date to see the days left and a plan for each day", onClick: go }]);
    return false;
  }
  const b = S.add(S.panel(slot, "calendar", "My exam", { all: go }), "button", null, "sp-ex");
  b.type = "button";
  b.setAttribute("data-ea-nodark", "");
  b.parentElement.style.cssText = "padding:0;background:none";
  b.addEventListener("click", go);
  const a = S.add(b, "span");
  S.add(a, "b", n ? String(n) : "Today");
  if (!n) a.firstChild.style.fontSize = "26px";
  a.appendChild(document.createTextNode(n === 1 ? "day left" : n ? "days left" : "exam day"));
  const t = S.add(b, "span");
  S.add(t, "b", U.longDay(p.examDate));
  t.appendChild(document.createTextNode(n ? "IELTS exam" : "Stay calm. Good luck!"));
  if (!n) return false;

  const tasks = dayPlan(U.today(), p.examDate, p.hours || 2, known.order), old = seen();
  const isDone = k => k === "words" || k === "mistakes" ? old.includes(k) : (x.done[k === "writing1" ? "writing" : k] || 0) > (k === "writing1" && tasks.includes("writing") ? 1 : 0);
  const pane = S.panel(slot, "target", "Today's plan", { all: go });
  pane.classList.add("sp-list");
  let ok = 0, first = true;
  tasks.forEach(k => {
    const [name, min, icn, tone, page] = TASK[k], done = isDone(k);
    if (done) ok++;
    const r = S.add(pane, "div", null, "ah-row");
    S.chip(r, done ? "check" : icn, done ? "green" : tone, "ah-i sm");
    const tx = S.add(r, "div", null, "ah-t wrap");
    // no test of this skill left: Cambridge papers can be done any number of times
    const none = x.left[k] && x.left[k].left === 0 && x.exists("cambridge");
    S.add(tx, "b", none ? name + " (Cambridge)" : name);
    S.add(tx, "small", minutes(min) + (k === known.order[0] ? ", your weakest skill" : ""));
    if (done) { U.pill(r, "Done", "g"); return; }
    const s = S.add(r, "button", "Start", "ah-btn" + (first ? " red" : ""));
    first = false;
    s.type = "button";
    s.setAttribute("aria-label", "Start " + name);
    s.addEventListener("click", () => { if (k === "words" || k === "mistakes") see(k); S.go(none ? "cambridge" : page); });
  });
  const bar = S.add(slot, "div", null, "sp-bar");
  S.add(bar, "i").style.width = Math.round(ok / tasks.length * 100) + "%";
  S.add(slot, "p", ok === tasks.length ? "All done today. Well done!" : ok + " of " + tasks.length + " done today", "sp-n");
  return true;
}

// ---------- page
async function openPlan() {
  css();
  const root = U.page("My study plan");
  U.empty(U.card(root), "Loading…");
  const p = (await read(auth.currentUser.uid)) || { examDate: "", hours: 2 };
  if (!U.showing(root)) return;
  root.innerHTML = "";
  const c = U.card(root);
  const date = U.field(c, "My exam date", "date", p.examDate, { min: U.today() });
  let hours = p.hours || 2;
  const f = U.add(c, "div", null, "ux-f");
  U.add(f, "b", "Time I can study each day");
  U.chips(f, [[1, "1 hour"], [2, "2 hours"], [3, "3 hours"], [4, "4 hours"]], hours, k => { hours = k; save(); }, "wrap");
  const msg = U.add(c, "p", "", "ux-msg");
  msg.hidden = true;
  const box = U.add(root, "div", null, "ux");
  const say = (t, bad) => { msg.hidden = !t; msg.textContent = t; msg.style.color = bad ? "" : "var(--ok)"; };
  async function save() {
    draw();
    if (!date.value) return say("Choose your exam date.", true);
    if (U.daysTo(date.value) < 0) return say("This date is already over.", true);
    say("Saving…");
    try { await setDoc(doc(db, "studyPlans", auth.currentUser.uid), { examDate: date.value, hours, updatedAt: serverTimestamp() }); say("Saved"); }
    catch (e) { say("Not saved: " + e.message, true); }
  }
  date.addEventListener("change", save);
  function draw() {
    box.innerHTML = "";
    const n = date.value ? U.daysTo(date.value) : -1;
    if (n < 0) return;
    U.stats(box, [[n, n === 1 ? "Day left" : "Days left", n <= 7], [hours + (hours === 1 ? " hour" : " hours"), "Each day"], [TASK[known.order[0]][0].split(" ")[0], "Weakest skill"]]);
    if (!n) { U.empty(U.card(box), "Your exam is today. Stay calm. Good luck!"); return; }
    U.h(box, "Next 7 days");
    const l = U.list(box);
    for (let i = 0; i < Math.min(7, n); i++) {
      const d = U.ymd(new Date(Date.now() + i * DAY)), t = dayPlan(d, date.value, hours, known.order);
      const m = t.reduce((s, k) => s + TASK[k][1], 0);
      const r = U.row(l, { icon: TASK[t[0]][2], tone: TASK[t[0]][3], title: t.map(k => TASK[k][0]).join(", "),
        lines: [new Date(d + "T00:00").toLocaleDateString("en-GB", { weekday: "long", day: "numeric", month: "long" }).replace(",", "") + ", " + minutes(m)] });
      if (!i) U.pill(r, "Today", "y");
    }
    if (n <= 7) U.row(l, { icon: "award", tone: "red", title: "Exam day", lines: [U.longDay(date.value)] });
    U.h(box, "Until the exam");
    const g = U.list(box);
    U.row(g, { icon: "target", tone: "red", title: "Your weakest skill comes most often", lines: ["It changes by itself when your bands change"] });
    if (hours >= 2 && n > 5) U.row(g, { icon: "award", tone: "violet", title: "One full mock test a week near the exam", lines: ["In the last 3 weeks"] });
    U.row(g, { icon: "sparkles", tone: "teal", title: "Last 3 days", lines: ["Light practice and good sleep"] });
  }
  draw();
}

let me = null;
onAuthStateChanged(auth, async u => {
  me = null;
  if (!u) return;
  try { const s = await getDoc(doc(db, "users", u.uid)); if (s.exists() && s.data().status === "active") me = s.data(); } catch (e) { /* ignore */ }
});
window.addEventListener("click", e => {
  const b = me && me.role === "student" && e.target.closest && e.target.closest("[data-page]");
  if (!b || b.dataset.page !== "studyPlan") return;
  e.preventDefault();
  e.stopImmediatePropagation();
  openPlan().catch(x => console.error("Study plan:", x));
}, true);
