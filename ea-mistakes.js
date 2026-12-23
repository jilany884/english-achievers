// =====================================================
// LEARN FROM MISTAKES (normal Reading and Listening tests only, not Mock)
//   mistakeCards()  "Learn from your mistakes" on the result page
//   myMistakes      Student page: all wrong questions by type + practice again
// Practice progress is kept on this device (localStorage), nothing new in Firebase.
// =====================================================
import {
  auth, db, doc, getDoc, getDocs, collection, query, where, onAuthStateChanged
} from "./firebase.js";
import { prepareStudent } from "./answer-keys.js";
import { showChart } from "./task-image.js";
import { emptyCard } from "./ea-premium.js";
import { skills } from "./ea-registry.js";

const $ = id => document.getElementById(id);
let me = null;

function add(parent, tag, text, cls) {
  const el = document.createElement(tag);
  if (text != null) el.textContent = text;
  if (cls) el.className = cls;
  if (parent) parent.appendChild(el);
  return el;
}
function ms(v) {
  if (!v) return 0;
  if (typeof v === "number") return v;
  if (typeof v.toMillis === "function") return v.toMillis();
  if (v.seconds) return v.seconds * 1000;
  return 0;
}

function style() {
  if ($("eaMistakeCss")) return;
  const s = document.createElement("style");
  s.id = "eaMistakeCss";
  s.textContent = `
.mk-head{margin:18px 0 8px}.mk-head h3{margin:0;font-size:18px;color:#1C2340}.mk-head p{margin:2px 0 0;font-size:13px;color:#65718A}
.mk-card{background:#fff;border:1px solid #E6EAF2;border-radius:14px;padding:12px 14px;margin:0 0 10px;box-shadow:0 2px 8px rgba(17,26,48,.05)}
.mk-qh{display:flex;justify-content:space-between;gap:8px;align-items:center;font-size:12px;color:#65718A;font-weight:600}
.mk-tag{background:#EEF1FB;color:#2A3A93;border-radius:20px;padding:2px 9px;white-space:nowrap}
.mk-qt{font-size:14.5px;font-weight:600;margin:7px 0 9px;line-height:1.5;color:#1C2340}
.mk-ans{display:grid;grid-template-columns:1fr 1fr;gap:8px}.mk-ans div{border-radius:10px;padding:7px 10px;font-size:14px;word-break:break-word}
.mk-ans span{display:block;font-size:11px;font-weight:700;opacity:.85}.mk-ans b{font-size:15px}
.mk-you{background:#FDECEC;color:#A3222B}.mk-ok{background:#E5F5EC;color:#14724A}
.mk-ev{margin-top:9px;background:#FFF8E6;border-left:3px solid #E2A928;border-radius:8px;padding:7px 10px;font-size:13px;line-height:1.5;color:#3B3420}
.mk-ev small{display:block;color:#8A6A12;font-weight:800;font-size:11px;letter-spacing:.3px;margin-bottom:2px}
.mk-ins{font-size:12px;color:#5A6482;background:#F1F3F9;border-radius:8px;padding:5px 9px;margin:6px 0 2px;font-weight:600;line-height:1.4}
.mk-opts{display:grid;gap:5px;margin:0 0 9px}.mk-opts div{font-size:13.5px;border-radius:9px;padding:7px 10px;border:1px solid #E1E6EF;background:#fff;display:flex;gap:8px;line-height:1.4}
#pageContent .mk-opts>div{border-radius:9px!important;padding:7px 10px!important;box-shadow:none!important;margin:0!important}
.mk-opts div b{flex:none;min-width:18px}.mk-opts .y{background:#FDECEC;border-color:#F3B8BE;color:#A3222B}.mk-opts .g{background:#E5F5EC;border-color:#A9DCC0;color:#14724A}
.mk-why{margin-top:9px;background:#EEF1FB;border-left:3px solid #2A3A93;border-radius:8px;padding:7px 10px;font-size:13px;line-height:1.5;color:#1C2340}
.mk-why small{display:block;color:#2A3A93;font-weight:800;font-size:11px;letter-spacing:.3px;margin-bottom:2px}
.mk-pic{margin:0 0 9px;border:1px solid #E1E6EF;border-radius:10px;overflow:hidden;background:#fff}
.mk-play{margin-top:9px;display:flex;align-items:center;justify-content:center;gap:8px;border:0;border-radius:10px;padding:10px 12px;background:#1A2270;color:#fff;font-weight:700;font-size:13.5px;width:100%;cursor:pointer}
.mk-tip{margin-top:8px;font-size:12.5px;color:#4A5478;line-height:1.45}.mk-tip b{color:#2A3A93}
.mk-all{margin:22px 0 6px;font-size:16px;color:#1C2340}
.mk-sum{display:grid;grid-template-columns:repeat(3,1fr);gap:8px;margin:0 0 10px}.mk-sum div{background:#fff;border-radius:12px;padding:10px;text-align:center;border:1px solid #E6EAF2}
.mk-sum b{display:block;font-size:22px;color:#232F7F}.mk-sum span{font-size:12px;color:#65718A}
.mk-row{display:flex;align-items:center;gap:8px;font-size:13px;margin:7px 0}.mk-row .n{width:150px;flex:none}.mk-bar{flex:1;height:8px;background:#EEF1FB;border-radius:6px;overflow:hidden}
.mk-bar i{display:block;height:100%;background:#B8323C;border-radius:6px}.mk-row .c{width:24px;text-align:right;font-weight:700}
.mk-weak{font-size:13px;background:#FDECEC;color:#A3222B;border-radius:8px;padding:7px 10px;margin-top:8px}
.mk-btn{display:block;width:100%;border:0;border-radius:12px;padding:12px;font-size:15px;font-weight:700;background:#C8A23A;color:#1C2340;cursor:pointer;margin:8px 0}
.mk-btn.sec{background:#fff;border:1.5px solid #232F7F;color:#232F7F}
.mk-tabs{display:flex;gap:6px;flex-wrap:wrap;margin:12px 0 10px}.mk-tabs button{font-size:13px;padding:6px 12px;border-radius:20px;background:#fff;border:1px solid #D7DCEC;color:#1C2340;cursor:pointer}
.mk-tabs button.on{background:#232F7F;color:#fff;border-color:#232F7F}
.mk-li{display:flex;justify-content:space-between;gap:10px;align-items:center;font-size:13.5px;padding:9px 0;border-bottom:1px solid #EEF0F6}.mk-li:last-child{border:0}
.mk-li small{display:block;color:#65718A;font-size:11.5px;margin-top:2px}
.mk-st{font-size:11px;font-weight:700;border-radius:20px;padding:3px 9px;white-space:nowrap}.mk-st.r{background:#FDECEC;color:#A3222B}.mk-st.g{background:#E5F5EC;color:#14724A}
.mk-choices{display:grid;gap:7px;margin:8px 0}.mk-choices button{text-align:left;padding:10px 12px;border-radius:10px;border:1.5px solid #C9D1E0;background:#fff;font-size:14px;color:#1C2340;cursor:pointer;line-height:1.4}
.mk-choices button.pick{border-color:#232F7F;background:#EEF1FB}
.mk-in{width:100%;box-sizing:border-box;padding:11px 12px;border-radius:10px;border:1.5px solid #C9D1E0;font-size:15px;margin:8px 0}
.mk-res{border-radius:10px;padding:9px 12px;font-weight:700;margin:8px 0;font-size:14px}.mk-res.ok{background:#E5F5EC;color:#14724A}.mk-res.no{background:#FDECEC;color:#A3222B}
.mk-pass{margin:8px 0;background:#F6F8FC;border-radius:10px;padding:8px 11px;font-size:13.5px}.mk-pass summary{cursor:pointer;font-weight:700;color:#2A3A93}
.mk-pass p{white-space:pre-wrap;line-height:1.65;margin:8px 0 0}
.mk-top{background:#232F7F;color:#fff;border-radius:16px;padding:16px 18px;margin:0 0 12px}.mk-top small{color:#F2C14E;font-weight:800;letter-spacing:1px;font-size:11px}
.mk-top h2{margin:4px 0 2px;font-size:21px;color:#fff}.mk-top p{margin:0;font-size:13px;color:#C9D0F2}
.mk-back{border:0;background:#EEF1F7;color:#1C2340;border-radius:10px;padding:9px 14px;font-weight:700;cursor:pointer;margin:0 0 10px}
`;
  document.head.appendChild(s);
}

// ---------- tips by question type
export function typeName(q, skill) {
  if (q.type === "MATCH" && q.labels === "roman") return "Matching headings";
  if (q.type === "MCQ" && (q.pick || q.pickNext)) return "Choose letters";
  return ({ TFNG: "True / False / Not Given", YNNG: "Yes / No / Not Given", MCQ: "Multiple choice",
    MATCH: "Matching", GAP: skill === "listening" ? "Gap fill (listening)" : "Gap fill" })[q.type] || "Question";
}
function tipFor(q, skill, given) {
  const g = String(given || "").trim().toLowerCase();
  const a = String(q.answer || "").split("/")[0].trim().toLowerCase();
  if (q.type === "GAP") {
    if (g && a && (g === a + "s" || g + "s" === a)) return "Check singular and plural. One extra or missing \"s\" makes the answer wrong.";
    if (/\d/.test(a)) return "Numbers must be exact. Read or listen to each digit again before you write.";
    if (g && a && g.split(/\s+/).length > a.split(/\s+/).length) return "Keep to the word limit in the instructions. Extra words make the answer wrong.";
    return skill === "listening"
      ? "Spelling counts. Speakers often change or correct an answer, so write the last one you hear."
      : "Copy the words exactly from the passage, with the right spelling and word limit.";
  }
  if (q.type === "TFNG") return "Words like every, always, only and never can make a statement False. Not Given means the passage does not say it.";
  if (q.type === "YNNG") return "This is about the writer's opinion. Not Given means the writer does not say what they think about it.";
  if (q.type === "MATCH" && q.labels === "roman") return "Choose the heading for the main idea of the whole paragraph, not for one detail.";
  if (q.type === "MATCH") return "Match the meaning, not the same words. The text often uses other words for the same idea.";
  return "Find the part of the text for this question first, then rule out choices the text does not support.";
}

// ---------- 1. "Learn from your mistakes" on a result page
//   api: { skill, isCorrect, answerLabel, correctLabel, allQuestions }
export function mistakeCards(wrap, item, answers, api) {
  if (!item || item.forMock) return;
  style();
  const qs = api.allQuestions(item);
  const wrong = [];
  qs.forEach((q, i) => {
    if (!q || q.pickNext) return;
    if (!api.isCorrect(q, answers[i])) wrong.push([q, i]);
  });
  const h = add(wrap, "div", null, "mk-head");
  if (!wrong.length) {
    add(h, "h3", "No mistakes. Well done!");
    return;
  }
  add(h, "h3", "Learn from your mistakes");
  add(h, "p", wrong.length + " wrong out of " + qs.length + ". They are saved in My mistakes, so you can practise them again.");
  const where = placeOf(item);
  wrong.forEach(([q, i]) => card(wrap, q, i, answers[i], api, where(i)));
  add(wrap, "h3", "All your answers", "mk-all");
}

// Part, instructions, picture and recording of question i
function placeOf(item) {
  const secs = item && Array.isArray(item.sections) && item.sections.length ? item.sections : null;
  const flat = [];
  (secs || [{ questions: (item && item.questions) || [] }]).forEach((sec, k) => (sec.questions || []).forEach((q, j) => flat.push({ k, j, sec })));
  return i => {
    const at = flat[i];
    if (!at) return {};
    const qs = at.sec.questions || [];
    let instr = "", image = "";
    for (let x = at.j; x >= 0; x--) {
      if (!instr && qs[x] && qs[x].instruction) instr = qs[x].instruction;
      if (!image && qs[x] && qs[x].image) image = qs[x].image;
      if (instr) break;
    }
    let audio = "", start = null;
    if (secs) {
      for (let x = at.k; x >= 0; x--) if (secs[x] && secs[x].audio) { audio = secs[x].audio; break; }
      start = typeof at.sec.start === "number" ? at.sec.start : (at.sec.audio ? 0 : null);
    }
    return { part: secs && secs.length > 1 ? at.k + 1 : 0, instr, image, audio, start };
  };
}

function playable(url) {
  const m = String(url).match(/drive\.google\.com\/(?:file\/d\/|open\?id=|uc\?(?:export=\w+&)?id=)([\w-]{10,})/);
  return m ? "https://drive.google.com/uc?export=download&id=" + m[1] : url;
}
let mkAudio = null;

function letters(q) {
  return (q.options || []).map((o, k) => q.labels === "roman"
    ? ["i", "ii", "iii", "iv", "v", "vi", "vii", "viii", "ix", "x"][k] : String.fromCharCode(65 + k));
}

function card(parent, q, i, given, api, at = {}) {
  const c = add(parent, "div", null, "mk-card");
  const qh = add(c, "div", null, "mk-qh");
  add(qh, "span", "Question " + (i + 1) + (at.part ? " · Part " + at.part : ""));
  add(qh, "span", typeName(q, api.skill), "mk-tag");
  if (at.instr) add(c, "div", at.instr, "mk-ins");
  if (at.image) showChart(add(c, "div", null, "mk-pic"), at.image, "picture");
  add(c, "div", q.text, "mk-qt");

  // multiple choice / matching: every option, yours red, the right one green
  const opts = q.options || [];
  const labs = letters(q);
  const onlyLetters = q.lettersOnly || opts.every((o, k) => String(o).trim().toLowerCase() === String(labs[k]).toLowerCase());
  if ((q.type === "MCQ" || q.type === "MATCH") && opts.length && !onlyLetters && opts.length <= 10) {
    const mine = String(given == null ? "" : given).split(",").map(x => x.trim().toLowerCase()).filter(Boolean);
    const right = String(q.answer || "").split(",").map(x => x.trim().toLowerCase()).filter(Boolean);
    const box = add(c, "div", null, "mk-opts");
    opts.forEach((o, k) => {
      const l = labs[k].toLowerCase();
      const ok = right.includes(l), mineHere = mine.includes(l);
      const row = add(box, "div", null, ok ? "g" : mineHere ? "y" : "");
      add(row, "b", labs[k]);
      add(row, "span", o + (ok ? "  ✓" : "") + (mineHere && !ok ? "  ✗ your answer" : ""));
    });
  } else {
    const ans = add(c, "div", null, "mk-ans");
    const y = add(ans, "div", null, "mk-you"); add(y, "span", "Your answer"); add(y, "b", api.answerLabel(q, given));
    const o = add(ans, "div", null, "mk-ok"); add(o, "span", "Correct answer"); add(o, "b", api.correctLabel(q));
  }
  if (q.evidence) {
    const ev = add(c, "div", null, "mk-ev");
    add(ev, "small", api.skill === "listening" ? "WHERE YOU HEAR IT" : "WHERE THE ANSWER IS");
    add(ev, "div", q.evidence);
  }
  if (q.why) {
    const w = add(c, "div", null, "mk-why");
    const ca = String(api.correctLabel(q));
    add(w, "small", "WHY THE ANSWER IS " + (q.type === "GAP" ? ca.split(" or ")[0] : ca.split(")")[0]).toUpperCase().slice(0, 40));
    add(w, "div", q.why);
  }
  const tip = add(c, "div", null, "mk-tip");
  add(tip, "b", "Tip: ");
  tip.append(tipFor(q, api.skill, given));

  // Listening: play this part of the recording again
  if (api.skill === "listening" && at.audio && typeof at.start === "number") {
    const b = add(c, "button", "▶ Listen to this part again", "mk-play");
    b.type = "button";
    b.addEventListener("click", () => {
      if (mkAudio && mkAudio.dataset.btn === String(i) && !mkAudio.paused) {
        mkAudio.pause();
        b.textContent = "▶ Listen to this part again";
        return;
      }
      if (mkAudio) { try { mkAudio.pause(); } catch (e) { /* ignore */ } }
      document.querySelectorAll(".mk-play").forEach(x => { x.textContent = "▶ Listen to this part again"; });
      mkAudio = new Audio(playable(at.audio));
      mkAudio.dataset.btn = String(i);
      const go = () => { try { mkAudio.currentTime = at.start; } catch (e) { /* ignore */ } };
      mkAudio.addEventListener("loadedmetadata", go, { once: true });
      mkAudio.play().then(() => { if (mkAudio.currentTime < at.start - 1) go(); b.textContent = "❚❚ Stop"; })
        .catch(() => { b.textContent = "Could not play the recording"; });
    });
  }
  return c;
}

// ---------- 2. My mistakes (student page)
function storeKey() { return "eaMistakes_" + (me ? me.uid : ""); }
function loadState() { try { return JSON.parse(localStorage.getItem(storeKey()) || "{}"); } catch (e) { return {}; } }
function saveState(s) { try { localStorage.setItem(storeKey(), JSON.stringify(s)); } catch (e) { /* full */ } }

async function list(q) {
  const snap = await getDocs(q);
  return snap.docs.map(d => ({ id: d.id, ...d.data() }));
}

async function collect() {
  const lists = [list(query(collection(db, "practiceItems"), where("batchIds", "array-contains", "ALL")))];
  if (me.batchId) lists.push(list(query(collection(db, "practiceItems"), where("batchIds", "array-contains", me.batchId))));
  const [itemLists, attempts] = await Promise.all([
    Promise.all(lists),
    list(query(collection(db, "practiceAttempts"), where("studentId", "==", me.uid)))
  ]);
  const out = [];
  for (const skill of ["reading", "listening"]) {
    const api = skills[skill];
    if (!api) continue;
    const map = new Map();
    itemLists.flat().forEach(it => { if (it.skill === skill && !it.forMock) map.set(it.id, it); });
    const mine = attempts.filter(a => a.skill === skill && map.has(a.practiceId))
      .sort((a, b) => ms(b.submittedAt) - ms(a.submittedAt));
    await prepareStudent([...map.values()], mine, api.mark);
    const seen = new Set();
    mine.forEach(a => {
      if (seen.has(a.practiceId)) return;          // the newest attempt of each test only
      seen.add(a.practiceId);
      const item = map.get(a.practiceId);
      let answers = {};
      try { answers = JSON.parse(a.answerText || "{}").answers || {}; } catch (e) { return; }
      const sections = api.sectionsOf(item);
      const starts = api.sectionStarts(item);
      sections.forEach((s, k) => {
        let instruction = "";
        (s.questions || []).forEach((q, j) => {
          if (!q) return;
          if (q.instruction) instruction = q.instruction;
          const i = starts[k] + j;
          if (q.pick || q.pickNext) return;        // Choose 2–5 sets stay on the result page
          if (q.answer === undefined || q.answer === null || q.answer === "") return;
          if (api.isCorrect(q, answers[i])) return;
          out.push({
            key: skill + "|" + item.id + "|" + i, skill, item, q, i, k, given: answers[i],
            instruction, section: s, when: ms(a.submittedAt), type: typeName(q, skill)
          });
        });
      });
    });
  }
  return out;
}

async function openMistakes() {
  style();
  showContentOnly();
  const pc = $("pageContent");
  pc.innerHTML = "";
  const root = add(pc, "div", null, "");
  root.style.cssText = "padding:5px";
  const top = add(root, "div", null, "mk-top");
  add(top, "small", "MY MISTAKES");
  add(top, "h2", "Turn mistakes into marks");
  const sub = add(top, "p", "Loading your Reading and Listening tests...");
  const body = add(root, "div");

  let all;
  try { all = await collect(); } catch (e) {
    console.error("Mistakes:", e);
    body.textContent = "Could not load: " + e.message;
    return;
  }
  const tests = new Set(all.map(m => m.skill + m.item.id)).size;
  sub.textContent = all.length ? "From " + tests + " Reading and Listening test" + (tests === 1 ? "" : "s") : "Your wrong answers will collect here.";
  let tab = "all";

  function draw() {
    const state = loadState();
    body.innerHTML = "";
    const fixed = all.filter(m => (state[m.key] || {}).ok >= 2);
    const open = all.filter(m => !((state[m.key] || {}).ok >= 2));
    if (!all.length) {
      emptyCard(body, { icon: "check", title: "No mistakes yet",
        text: "Finish a Reading or Listening test. Every wrong answer will be saved here so you can practise it again." });
      return;
    }
    const sum = add(body, "div", null, "mk-sum");
    [[open.length, "to practise"], [fixed.length, "fixed"], [tests, "tests"]].forEach(([n, t]) => {
      const d = add(sum, "div"); add(d, "b", String(n)); add(d, "span", t);
    });

    if (open.length) {
      const by = {};
      open.forEach(m => { by[m.type] = (by[m.type] || 0) + 1; });
      const rows = Object.entries(by).sort((a, b) => b[1] - a[1]);
      const c = add(body, "div", null, "mk-card");
      add(c, "div", "Mistakes by question type", "mk-qh");
      rows.forEach(([t, n]) => {
        const r = add(c, "div", null, "mk-row");
        add(r, "span", t, "n");
        add(add(r, "span", null, "mk-bar"), "i").style.width = Math.round(n / rows[0][1] * 100) + "%";
        add(r, "span", String(n), "c");
      });
      const w = add(c, "div", null, "mk-weak");
      w.append("Weakest: ");
      add(w, "b", rows[0][0]);
      w.append(". Start here.");
      const go = add(body, "button", "▶ Practise " + Math.min(10, open.length) + " mistake" + (open.length === 1 ? "" : "s") + " again", "mk-btn");
      go.type = "button";
      go.addEventListener("click", () => {
        const order = rows.map(r => r[0]);
        const queue = [...open].sort((a, b) => order.indexOf(a.type) - order.indexOf(b.type) || b.when - a.when).slice(0, 10);
        practise(queue, 0, openMistakes);
      });
    } else {
      add(body, "div", "All your mistakes are fixed. Take a new test to find more to practise.", "mk-res ok");
    }

    const tabs = add(body, "div", null, "mk-tabs");
    [["all", "All"], ["reading", "Reading"], ["listening", "Listening"], ["fixed", "Fixed"]].forEach(([v, t]) => {
      const b = add(tabs, "button", t, tab === v ? "on" : "");
      b.type = "button";
      b.addEventListener("click", () => { tab = v; draw(); });
    });
    const shown = (tab === "fixed" ? fixed : tab === "all" ? all : all.filter(m => m.skill === tab))
      .sort((a, b) => b.when - a.when);
    const box = add(body, "div", null, "mk-card");
    if (!shown.length) add(box, "p", "Nothing here.", "mk-tip");
    shown.slice(0, 60).forEach(m => {
      const li = add(box, "div", null, "mk-li");
      const l = add(li, "div", m.q.text.length > 90 ? m.q.text.slice(0, 88) + "…" : m.q.text);
      add(l, "small", (m.skill === "reading" ? "Reading" : "Listening") + " · " + (m.item.title || "Test") + " · Q" + (m.i + 1) + " · " + m.type);
      const ok = (state[m.key] || {}).ok >= 2;
      add(li, "span", ok ? "Fixed ✓" : "To practise", "mk-st " + (ok ? "g" : "r"));
      li.style.cursor = "pointer";
      li.addEventListener("click", () => practise([m], 0, openMistakes));
    });
    if (shown.length > 60) add(box, "p", "Showing the newest 60.", "mk-tip");
    add(body, "p", "Your practice progress is saved on this phone or computer.", "mk-tip");
  }
  draw();
}

function choicesOf(m) {
  const q = m.q;
  if (q.type === "TFNG") return [["TRUE", "TRUE"], ["FALSE", "FALSE"], ["NOT GIVEN", "NOT GIVEN"]];
  if (q.type === "YNNG") return [["YES", "YES"], ["NO", "NO"], ["NOT GIVEN", "NOT GIVEN"]];
  const labels = skills[m.skill].labelsOf(q);
  return labels.map((l, k) => [l, l + ") " + (q.options[k] || "")]);
}

function practise(queue, n, done) {
  style();
  const pc = $("pageContent");
  pc.innerHTML = "";
  window.scrollTo(0, 0);
  const root = add(pc, "div");
  root.style.cssText = "padding:5px";
  const back = add(root, "button", "← My mistakes", "mk-back");
  back.type = "button";
  back.addEventListener("click", done);

  if (n >= queue.length) {
    const c = add(root, "div", null, "mk-top");
    add(c, "small", "PRACTICE DONE");
    add(c, "h2", "Good work!");
    add(c, "p", "A mistake is fixed after you get it right twice.");
    const b = add(root, "button", "Back to My mistakes", "mk-btn");
    b.type = "button";
    b.addEventListener("click", done);
    return;
  }
  const m = queue[n];
  const api = skills[m.skill];
  const c = add(root, "div", null, "mk-card");
  const qh = add(c, "div", null, "mk-qh");
  add(qh, "span", (n + 1) + " of " + queue.length + " · " + (m.skill === "reading" ? "Reading" : "Listening") + " · Q" + (m.i + 1));
  add(qh, "span", m.type, "mk-tag");

  const text = m.skill === "reading" ? (m.section.passage || "") : (m.section.transcript || "");
  if (text) {
    const d = add(c, "details", null, "mk-pass");
    add(d, "summary", m.skill === "reading" ? "Show the passage" : "Show the transcript");
    add(d, "p", text);
  }
  if (m.instruction) add(c, "p", m.instruction, "mk-tip");
  if (m.q.image) showChart(add(c, "div"), m.q.image, "picture");
  add(c, "div", m.q.text, "mk-qt");

  let value = "";
  let checkBtn;
  if (m.q.type === "GAP") {
    const inp = add(c, "input", null, "mk-in");
    inp.placeholder = "Type your answer";
    inp.addEventListener("input", () => { value = inp.value; });
    inp.addEventListener("keydown", e => { if (e.key === "Enter") checkBtn.click(); });
  } else {
    const box = add(c, "div", null, "mk-choices");
    const btns = choicesOf(m).map(([v, t]) => {
      const b = add(box, "button", t);
      b.type = "button";
      b.addEventListener("click", () => { value = v; btns.forEach(x => x.classList.toggle("pick", x === b)); });
      return b;
    });
  }
  const result = add(c, "div");
  checkBtn = add(root, "button", "Check", "mk-btn");
  checkBtn.type = "button";
  checkBtn.addEventListener("click", () => {
    if (checkBtn.dataset.next) { practise(queue, n + 1, done); return; }
    if (!String(value).trim()) return;
    const right = api.isCorrect(m.q, value);
    const state = loadState();
    const s = state[m.key] || { ok: 0 };
    s.ok = right ? (s.ok || 0) + 1 : 0;
    state[m.key] = s;
    saveState(state);
    result.innerHTML = "";
    add(result, "div", right
      ? (s.ok >= 2 ? "✓ Correct! This mistake is now fixed." : "✓ Correct! Get it right once more to fix it.")
      : "✗ Not yet. The answer is " + api.correctLabel(m.q) + ".", "mk-res " + (right ? "ok" : "no"));
    if (m.q.evidence) {
      const ev = add(result, "div", null, "mk-ev");
      add(ev, "small", m.skill === "listening" ? "WHERE YOU HEAR IT" : "WHERE THE ANSWER IS");
      add(ev, "div", m.q.evidence);
    }
    if (m.q.why) {
      const w = add(result, "div", null, "mk-why");
      add(w, "small", "WHY");
      add(w, "div", m.q.why);
    }
    const tip = add(result, "div", null, "mk-tip");
    add(tip, "b", "Tip: ");
    tip.append(tipFor(m.q, m.skill, value));
    c.querySelectorAll("button,input").forEach(x => { x.disabled = true; });
    checkBtn.dataset.next = "1";
    checkBtn.textContent = n + 1 < queue.length ? "Next ›" : "Finish";
  });
}

function showContentOnly() {
  ["authSection", "pendingSection", "restrictedSection", "dashboardSection"].forEach(id => {
    const el = $(id);
    if (el) el.classList.add("hidden");
  });
  const c = $("contentSection");
  if (c) c.classList.remove("hidden");
  const t = $("pageTitle");
  if (t) t.textContent = "My mistakes";
  window.scrollTo(0, 0);
}

export { showContentOnly as showPage };

// ---------- menu tile + page link
function tiles() {
  if (!me || me.role !== "student") return;
  const l = document.querySelector("#studentDashboard .tools-list");
  if (!l || l.querySelector('[data-page="myMistakes"]')) return;
  const b = document.createElement("button");
  b.className = "tool-item";
  b.dataset.page = "myMistakes";
  b.innerHTML = "❌ <span>My mistakes</span> ›";
  const anchor = l.querySelector('[data-page="results"]');
  if (anchor) anchor.after(b); else l.appendChild(b);
}

onAuthStateChanged(auth, async user => {
  me = null;
  if (!user) return;
  try {
    const snap = await getDoc(doc(db, "users", user.uid));
    const p = snap.exists() ? snap.data() : null;
    if (!p || p.status !== "active") return;
    me = { ...p, uid: user.uid };
    tiles();
  } catch (e) { console.error("Mistakes:", e); }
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
  const b = event.target.closest('[data-page="myMistakes"]');
  if (!b || !me || me.role !== "student") return;
  event.preventDefault();
  event.stopImmediatePropagation();
  openMistakes().catch(e => console.error("Mistakes page:", e));
}, true);
