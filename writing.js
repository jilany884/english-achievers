// =====================================================
// ENGLISH ACHIEVERS
// IELTS WRITING PRACTICE
// Admin: creates questions and chooses batches
// Student: writes with timer and word counter, submits
// Teacher (own batches) and Admin: score and give feedback
// =====================================================

import {
  auth, db, doc, getDoc, getDocs, setDoc, updateDoc, deleteDoc, writeBatch,
  collection, query, where, serverTimestamp, onAuthStateChanged
} from "./firebase.js";
import { examPaper, chartPicker } from "./task-image.js";
import { emptyCard, criteriaPicker, criteriaTags, readCriteria, LOOK, withIcon, iconOnly, heroTitle, metaRow, startLabel } from "./ea-premium.js";

import { practiceAllowed, attemptRef, addUsage } from "./quota.js";
const $ = id => document.getElementById(id);

const CARD =
  "padding:16px;border:1px solid #E1E6EF;border-radius:12px;" +
  "margin:12px 0;background:#fff;color:#17233B";
const INPUT =
  "width:100%;box-sizing:border-box;padding:12px;margin:7px 0 12px";
const BTN =
  "padding:12px 14px;background:#1746a2;color:white;border:0;" +
  "border-radius:8px;font-weight:bold";
const GREY_BTN =
  "padding:11px 14px;background:#E8EDFF;color:#344A9A;border:0;" +
  "border-radius:8px;font-weight:bold";
const DANGER_BTN =
  "padding:11px 14px;background:#FDECEC;color:#C0392B;border:0;" +
  "border-radius:8px;font-weight:bold";
const MUTED = "color:#65718A;font-size:13px";

// Composing an IELTS answer on a phone is usually 10–25 words per
// minute. Anything faster than this is flagged for the teacher.
const FAST_WPM = 40;

const TASKS = {
  "task1-academic": {
    label: "Task 1 (Academic)", minWords: 150, minutes: 20
  },
  "task1-general": {
    label: "Task 1 (General Training)", minWords: 150, minutes: 20
  },
  "task2": {
    label: "Task 2 (Essay)", minWords: 250, minutes: 40
  }
};

const SAMPLES = [
  {
    task: "task2",
    title: "Opinion essay: University education",
    prompt:
      "Some people believe that university education should be free " +
      "for everyone. Others think students should pay for their own " +
      "studies.\n\nDiscuss both views and give your own opinion.\n\n" +
      "Give reasons for your answer and include any relevant examples " +
      "from your own knowledge or experience."
  },
  {
    task: "task2",
    title: "Problem and solution: Traffic in cities",
    prompt:
      "Traffic congestion is becoming a serious problem in many " +
      "large cities.\n\nWhat are the main causes of this problem, " +
      "and what measures could be taken to solve it?\n\n" +
      "Give reasons for your answer and include any relevant examples " +
      "from your own knowledge or experience."
  },
  {
    task: "task1-general",
    title: "Letter: Complaint about a product",
    prompt:
      "You recently bought a piece of equipment for your kitchen, " +
      "but it did not work properly. You phoned the shop but no " +
      "action was taken.\n\nWrite a letter to the shop manager. " +
      "In your letter:\n• describe the problem with the equipment\n" +
      "• explain what happened when you phoned the shop\n" +
      "• say what you would like the manager to do\n\n" +
      "Begin your letter as follows: Dear Sir or Madam,"
  }
];

let profile = null;

// =====================================
// HELPERS
// =====================================

function add(parent, tag, text, style = "") {
  const el = document.createElement(tag);
  el.textContent = text ?? "";
  if (style) el.style.cssText = style;
  parent.appendChild(el);
  return el;
}

function badge(parent, text, background, color) {
  return add(
    parent, "span", text,
    "display:inline-block;padding:5px 10px;border-radius:20px;" +
    "font-size:12px;font-weight:bold;margin:4px 6px 4px 0;" +
    "background:" + background + ";color:" + color
  );
}

function label(parent, text) {
  return add(parent, "label", text,
    "display:block;font-size:12px;font-weight:bold");
}

function showContent() {
  ["authSection", "pendingSection", "restrictedSection",
   "dashboardSection"].forEach(id => {
    const el = $(id);
    if (el) el.classList.add("hidden");
  });

  const content = $("contentSection");
  if (content) content.classList.remove("hidden");
  window.scrollTo(0, 0);
}

function toMillis(value) {
  if (!value) return 0;
  if (value.toMillis) return value.toMillis();
  const t = new Date(value).getTime();
  return Number.isNaN(t) ? 0 : t;
}

function fmtDate(value) {
  const ms = toMillis(value);
  return ms ? new Date(ms).toLocaleString() : "Just now";
}

function countWords(text) {
  const words = text.trim().match(/\S+/g);
  return words ? words.length : 0;
}

function fmtTime(seconds) {
  const s = Math.max(0, Math.round(seconds));
  const m = Math.floor(s / 60);
  return m + ":" + String(s % 60).padStart(2, "0");
}

// ---------- Academic / General Training ----------
const MODULES = { academic: "Academic", general: "General Training", spoken: "Spoken English" };

// A student's own setting wins; otherwise the batch setting is used
async function myModule(me) {
  if (MODULES[me.ieltsModule]) return me.ieltsModule;
  if (!me.batchId) return "";
  try {
    const snap = await getDoc(doc(db, "batches", me.batchId));
    const value = snap.exists() ? snap.data().ieltsModule : "";
    return MODULES[value] ? value : "";
  } catch (error) {
    console.error("Module lookup error:", error);
    return "";
  }
}

// Academic students see Academic Task 1, GT students see GT Task 1.
// Task 2 is the same for both.
function taskFits(task, module) {
  if (!module) return true;
  if (module === "spoken") return task === "task2";
  if (task === "task1-academic") return module === "academic";
  if (task === "task1-general") return module === "general";
  return true;
}

function taskLabel(task) {
  return (TASKS[task] || {}).label || "Writing";
}

function withTimeout(promise, ms = 15000) {
  return Promise.race([
    promise,
    new Promise((_, reject) => setTimeout(() => reject(new Error(
      "The request timed out. Check your internet connection and try again."
    )), ms))
  ]);
}

function storageGet(key) {
  try {
    return localStorage.getItem(key);
  } catch (error) {
    return null;
  }
}

function storageSet(key, value) {
  try {
    if (value) localStorage.setItem(key, value);
    else localStorage.removeItem(key);
  } catch (error) {
    // Drafts are a convenience only.
  }
}

async function loadProfile() {
  const user = auth.currentUser;
  if (!user) throw new Error("Please login again.");

  const snap = await getDoc(doc(db, "users", user.uid));
  if (!snap.exists()) throw new Error("Profile not found.");

  const data = { ...snap.data(), uid: user.uid };

  if (data.status !== "active") {
    throw new Error("Your account is not active.");
  }

  return data;
}

async function fetchList(q) {
  const snap = await getDocs(q);
  const items = [];
  snap.forEach(d => items.push({ id: d.id, ...d.data() }));
  return items;
}

async function activeBatches() {
  const items = await fetchList(query(
    collection(db, "batches"), where("status", "==", "active")
  ));
  return items
    .map(b => ({ id: b.id, name: b.name || b.id }))
    .sort((a, b) => a.name.localeCompare(b.name));
}

function teacherBatchIds(p) {
  return (Array.isArray(p.assignedBatches) ? p.assignedBatches : [])
    .map(item => typeof item === "string" ? item : item?.id)
    .filter(Boolean);
}

// =====================================
// STUDENT: QUESTION LIST
// =====================================

async function renderStudentWriting() {
  const content = $("pageContent");
  if (!content) return;

  content.innerHTML = `
    <div style="padding:4px 2px 20px">
      <div style="${LOOK.hero}">
        <div style="${LOOK.glow}"></div>
        <div style="position:relative;display:flex;justify-content:space-between;align-items:flex-start;gap:10px">
          <div>
            <p style="margin:0;font-size:11px;letter-spacing:2px;color:${LOOK.eyebrow};font-weight:bold">IELTS · WRITING</p>
            <h2 id="wsTitle" style="margin:8px 0 6px;font-size:23px;color:white">Writing Practice</h2>
            <p style="margin:0;font-size:13px;line-height:1.5;color:${LOOK.sub}">
              Choose a question, write your answer within the time limit,
              and submit it for your teacher to score.
            </p>
          </div>
          <button id="wsRefresh" type="button" style="${LOOK.heroBtn}"></button>
        </div>
      </div>
      <h3 style="margin-top:18px">Questions</h3>
      <div id="wsQuestions">Loading questions...</div>
      <h3 style="margin-top:22px">My Writing Attempts</h3>
      <div id="wsAttempts">Loading attempts...</div>
    </div>
  `;

  const questionsBox = $("wsQuestions");
  const attemptsBox = $("wsAttempts");
  heroTitle($("wsTitle"), "pen", "Writing Practice");
  iconOnly($("wsRefresh"), "refresh", "Refresh");

  async function load() {
    questionsBox.textContent = "Loading questions...";
    attemptsBox.textContent = "Loading attempts...";

    try {
      const me = await loadProfile();

      if (me.role !== "student") {
        questionsBox.textContent = "Student access only.";
        attemptsBox.textContent = "";
        return;
      }

      const queries = [
        fetchList(query(collection(db, "practiceItems"),
          where("batchIds", "array-contains", "ALL")))
      ];

      if (me.batchId) {
        queries.push(fetchList(query(collection(db, "practiceItems"),
          where("batchIds", "array-contains", me.batchId))));
      }

      const [results, attempts] = await Promise.all([
        Promise.all(queries),
        fetchList(query(collection(db, "practiceAttempts"),
          where("studentId", "==", me.uid)))
      ]);

      const map = new Map();
      results.flat().forEach(item => {
        if (item.skill === "writing") map.set(item.id, item);
      });

      const module = await myModule(me);

      const items = [...map.values()]
        .filter(item => taskFits(item.task, module))
        .sort((a, b) => toMillis(b.createdAt) - toMillis(a.createdAt));

      questionsBox.innerHTML = "";

      withIcon(add(questionsBox, "p", "",
        "display:flex;justify-content:flex-start;align-items:flex-start;margin:0 0 6px;padding:10px 12px;" +
        "border-radius:10px;font-size:13px;font-weight:bold;line-height:1.45;" +
        (module ? "background:#ECEEFB;color:#283593" : "background:#FFF6E3;color:#7A5A12")),
      "school", module
        ? "Your IELTS test: " + MODULES[module]
        : "Your test type (Academic or General Training) is not set yet, so you see " +
          "both kinds of Task 1. Please ask your teacher.", { size: 16 });

      if (!items.length) {
        questionsBox.textContent = "";
        emptyCard(questionsBox, {
          icon: "pen", title: "No writing questions yet",
          text: "Your teachers will add Task 1 and Task 2 questions soon. Open this page again later."
        });
      }

      // Filter chips: All / Task 1 / Task 2 (only when both kinds are here)
      const kindOf = item => String(item.task || "").startsWith("task1") ? "t1"
        : item.task === "task2" ? "t2" : "other";
      const cards = [];
      const n1 = items.filter(i => kindOf(i) === "t1").length;
      const n2 = items.filter(i => kindOf(i) === "t2").length;
      if (n1 && n2) {
        const chips = add(questionsBox, "div", "", "");
        chips.className = "ea-wchips";
        const btns = [];
        const pick = key => {
          btns.forEach(([k, b]) => {
            b.classList.toggle("on", k === key);
            b.setAttribute("aria-pressed", String(k === key));
          });
          cards.forEach(([it, c]) => {
            c.style.display = key === "all" || kindOf(it) === key ? "" : "none";
          });
        };
        [["all", "All · " + items.length], ["t1", "Task 1 · " + n1], ["t2", "Task 2 · " + n2]]
          .forEach(([k, label]) => {
            const b = add(chips, "button", label, "");
            b.type = "button";
            b.className = "ea-wchip" + (k === "all" ? " on" : "");
            b.setAttribute("aria-pressed", String(k === "all"));
            b.addEventListener("click", () => pick(k));
            btns.push([k, b]);
          });
      }

      items.forEach(item => {
        const done = attempts.filter(a => a.practiceId === item.id);

        const card = document.createElement("div");
        card.style.cssText = LOOK.card;

        badge(card, taskLabel(item.task), "#ECEEFB", "#283593");
        if (done.length) {
          badge(card, "Attempted " + done.length + "×", "#E7F8EF", "#16865B");
        }

        add(card, "h3", item.title || "Writing question", "margin:8px 0 6px;color:" + LOOK.ink);
        metaRow(card, [
          ["clock", item.minutes + " minutes"],
          ["pen", "At least " + item.minWords + " words"]
        ], "font-size:13px;color:" + LOOK.muted);

        // the question shows in two lines; "See more" opens the rest
        const prompt = add(card, "div", item.prompt || "",
          "white-space:pre-wrap;line-height:1.6;margin:10px 0 4px;color:#45506A");
        prompt.className = "ea-wprompt";
        const more = add(card, "button", "See more ▾", "");
        more.type = "button";
        more.className = "ea-wmore";
        more.hidden = true;
        more.addEventListener("click", () => {
          const open = prompt.classList.toggle("open");
          more.textContent = open ? "See less ▴" : "See more ▾";
        });

        const start = add(card, "button", "", LOOK.btn(done.length));
        startLabel(start, done.length, "Start writing");
        start.type = "button";

        start.addEventListener("click", () => {
          renderWritingScreen(item, me);
        });

        questionsBox.appendChild(card);
        cards.push([item, card]);
        requestAnimationFrame(() => {               // "See more" only when the text is longer than two lines
          more.hidden = prompt.scrollHeight <= prompt.clientHeight + 2;
        });
      });

      // Only Writing answers here. Reading and Listening attempts are kept in
      // the same place, but they have their own lists.
      renderAttemptList(attemptsBox,
        attempts.filter(a => !a.skill || a.skill === "writing"), { mode: "student" });

    } catch (error) {
      console.error("Student writing error:", error);
      questionsBox.textContent = "Unable to load questions: " + error.message;
      attemptsBox.textContent = "";
    }
  }

  $("wsRefresh").addEventListener("click", load);
  await load();
}

// =====================================
// STUDENT: WRITING SCREEN
// =====================================

let timerHandle = null;

function stopTimer() {
  delete document.documentElement.dataset.eaTest;
  if (timerHandle) {
    clearInterval(timerHandle);
    timerHandle = null;
  }
}

// =====================================
// EXAM START SCREEN (real-exam style rules before the clock starts)
// =====================================

// Writing on paper (Admin › Students › Writing mode): the student writes on
// paper and hands the hard copy to the teacher; the app only records it.
const PAPER_TEXT = "📝 Written on paper – hard copy handed in to the teacher.";
function isPaperAnswer(a) { return !!a && String(a.answerText || "") === PAPER_TEXT; }
function writingModeOf(me) {
  const m = me && me.writingMode;
  return m === "paper" || m === "choose" ? m : "type";
}

function examIntro(options) {
  stopTimer();

  const content = $("pageContent");
  content.innerHTML = "";
  window.scrollTo(0, 0);

  const wrap = add(content, "div", "", "padding:5px 2px 20px");

  const back = add(wrap, "button", "← Back", GREY_BTN);
  back.type = "button";
  back.addEventListener("click", options.onBack);

  const card = add(wrap, "div", "",
    "margin-top:14px;border-radius:20px;overflow:hidden;background:#fff;" +
    "border:1px solid #E6EAF2;box-shadow:0 10px 28px rgba(17,26,48,.12)");

  const head = add(card, "div", "",
    "padding:20px 18px;color:white;" +
    "background:linear-gradient(135deg,#0E1630 0%,#1B2B52 60%,#2C4378 100%)");
  add(head, "p", options.eyebrow,
    "margin:0;font-size:11px;letter-spacing:2px;color:#C9A45C;font-weight:bold");
  add(head, "h2", options.title, "margin:6px 0 12px;font-size:22px;color:white;line-height:1.3");

  const facts = add(head, "div", "", "display:flex;flex-wrap:wrap;gap:8px");
  options.facts.forEach(text => {
    add(facts, "span", text,
      "padding:6px 10px;border-radius:20px;font-size:12px;font-weight:bold;" +
      "background:#FFFFFF14;border:1px solid #FFFFFF26;color:#E6EAF3");
  });

  const body = add(card, "div", "", "padding:16px 18px 18px");
  add(body, "p", "INSTRUCTIONS TO CANDIDATES",
    "margin:0 0 10px;font-size:11px;letter-spacing:1.5px;color:#B18A42;font-weight:bold");

  options.rules.forEach(([icon, text, strong]) => {
    const row = add(body, "div", "",
      "display:flex;gap:12px;align-items:flex-start;padding:10px 12px;margin:0 0 8px;" +
      "border-radius:12px;" + (strong
        ? "background:#FDECEC;border:1px solid #F5C2C2"
        : "background:#F5F7FB;border:1px solid #E6EAF2"));
    add(row, "span", icon, "flex:none;font-size:18px;line-height:1.4");
    add(row, "span", text,
      "font-size:14px;line-height:1.55;color:" + (strong ? "#8B1E1E;font-weight:bold" : "#17233B"));
  });

  if (options.extra) options.extra(body);

  const agreeRow = add(body, "label", "",
    "display:flex;gap:10px;align-items:center;margin:14px 0 0;font-size:14px;font-weight:bold");
  const agree = document.createElement("input");
  agree.type = "checkbox";
  agree.style.cssText = "width:20px;height:20px;margin:0;flex:none";
  agreeRow.appendChild(agree);
  add(agreeRow, "span", "I have read the instructions and I am ready.");

  const start = add(body, "button", options.startText,
    "width:100%;margin-top:14px;padding:15px;border:0;border-radius:12px;font-size:16px;" +
    "font-weight:bold;color:#111A30;background:linear-gradient(90deg,#E8C77E,#C9A45C);opacity:.5");
  start.type = "button";
  start.disabled = true;

  agree.addEventListener("change", () => {
    start.disabled = !agree.checked;
    start.style.opacity = agree.checked ? "1" : ".5";
  });

  start.addEventListener("click", () => {
    if (!agree.checked) return;
    options.onStart();
  });
}

// Test limits (quota.js): a new test opens only if the student has tests left
async function renderWritingScreen(item, me) {
  if (!(await practiceAllowed(me, "writing", item))) return;
  return renderWritingScreenNow(item, me);
}
function renderWritingScreenNow(item, me) {
  const startKey = "ea-writing-start-" + me.uid + "-" + item.id;
  const paperKey = "ea-writing-paper-" + me.uid + "-" + item.id;
  const limit = (Number(item.minutes) || 40) * 60;
  const saved = Number(storageGet(startKey)) || 0;
  const mode = writingModeOf(me);

  // Already writing (student left and came back): no start screen
  if (saved && Date.now() - saved < limit * 1000 + 6 * 3600 * 1000) {
    runWriting(item, me, storageGet(paperKey) === "1");
    return;
  }

  const typeRules = [
    ["⏱", "The timer starts when you tap Start. There is no extra time.", false],
    ["✍️", "Type your answer yourself. Copy-paste is not allowed.", true],
    ["🔤", "Spell-check and autocorrect are off, like in the real test.", false],
    ["📏", "Write at least " + item.minWords + " words. Short answers lose marks.", false],
    ["🚫", "Leaving this page does NOT stop the timer. Your text is saved on this phone.", true],
    ["✅", "Your answer is submitted automatically when the time is up.", false]
  ];
  const paperRules = [
    ["⏱", "The timer starts when you tap Start. There is no extra time.", false],
    ["📝", "Write your answer on paper with a pen. You do not type in the app.", true],
    ["📏", "Write at least " + item.minWords + " words. Short answers lose marks.", false],
    ["🚫", "Leaving this page does NOT stop the timer.", true],
    ["✅", "When you finish, give your paper to the teacher and tap \u201cI have handed in my paper\u201d. When the time is up it is handed in automatically.", false]
  ];

  let paperPick = mode === "paper";
  examIntro({
    eyebrow: "IELTS WRITING · " + taskLabel(item.task).toUpperCase(),
    title: item.title || "Writing question",
    facts: [
      "⏱ " + (Number(item.minutes) || 40) + " minutes",
      "✍️ At least " + item.minWords + " words",
      mode === "paper" ? "📝 On paper" : mode === "choose" ? "⌨️ / 📝 Your choice" : "⌨️ Typed"
    ],
    rules: mode === "paper" ? paperRules : typeRules,
    extra: mode !== "choose" ? null : body => {
      add(body, "p", "HOW WILL YOU WRITE?",
        "margin:14px 0 8px;font-size:11px;letter-spacing:1.5px;color:#B18A42;font-weight:bold");
      [["type", "⌨️ Type on screen"], ["paper", "📝 Write on paper (give the hard copy to the teacher)"]].forEach(([v, t]) => {
        const row = add(body, "label", "",
          "display:flex;gap:10px;align-items:center;padding:10px 12px;margin:0 0 8px;border-radius:12px;" +
          "background:#F5F7FB;border:1px solid #E6EAF2;font-size:14px;font-weight:bold");
        const r = document.createElement("input");
        r.type = "radio";
        r.name = "eaWriteMode";
        r.value = v;
        r.checked = v === "type";
        r.style.cssText = "width:20px;height:20px;margin:0;flex:none";
        r.addEventListener("change", () => { if (r.checked) paperPick = v === "paper"; });
        row.appendChild(r);
        add(row, "span", t);
      });
    },
    startText: "▶ Start writing",
    onBack: renderStudentWriting,
    onStart: () => {
      storageSet(startKey, String(Date.now()));
      storageSet(paperKey, paperPick ? "1" : "");
      runWriting(item, me, paperPick);
    }
  });
}

function runWriting(item, me, paper = false) {
  stopTimer();

  const content = $("pageContent");
  content.innerHTML = "";
  window.scrollTo(0, 0);

  const draftKey = "ea-writing-draft-" + me.uid + "-" + item.id;
  const startKey = "ea-writing-start-" + me.uid + "-" + item.id;
  const paperKey = "ea-writing-paper-" + me.uid + "-" + item.id;
  const limit = (Number(item.minutes) || 40) * 60;
  let startedAt = Number(storageGet(startKey)) || 0;
  if (!startedAt) {
    startedAt = Date.now();
    storageSet(startKey, String(startedAt));
  }
  let submitting = false;

  const wrap = add(content, "div", "", "padding:5px");

  const back = add(wrap, "button", "← Back to questions", GREY_BTN);
  back.type = "button";
  back.addEventListener("click", async () => {
    if (!(await eaConfirm(paper ? "Leave? The timer keeps running." : "Leave? The timer keeps running and your text stays saved on this phone."))) return;
    stopTimer();
    renderStudentWriting();
  });

  // Sticky timer bar
  const bar = add(wrap, "div", "",
    "position:sticky;top:0;z-index:5;display:flex;" +
    "justify-content:space-between;align-items:center;gap:10px;" +
    "background:#111A30;color:white;padding:12px 14px;" +
    "border-radius:12px;margin:14px 0");

  const timerText = add(bar, "strong", "⏱ " + fmtTime(limit),
    "font-size:18px");
  const wordText = add(bar, "span", paper ? "📝 On paper" : "0 words", "font-weight:bold");

  // Looks like the real IELTS question paper
  const isTask1 = String(item.task || "").startsWith("task1");
  examPaper(wrap, {
    taskNumber: isTask1 ? 1 : 2,
    minutes: Number(item.minutes) || (isTask1 ? 20 : 40),
    minWords: item.minWords || (isTask1 ? 150 : 250),
    prompt: item.prompt,
    imageUrl: isTask1 ? item.imageUrl : null
  });

  let answer = null;
  if (paper) {
    const box = add(wrap, "div", "",
      "margin:14px 0;padding:16px;border-radius:14px;background:#FFF8EC;border:1.5px dashed #E8C77E;line-height:1.6");
    add(box, "p", "📝 Write your answer on paper.", "margin:0 0 6px;font-size:16px;font-weight:bold;color:#7A5300");
    add(box, "p", "When you finish, give your paper to the teacher, then tap the button below. " +
      "Your teacher will read it and give your band score in the app.", "margin:0;font-size:14px;color:#5B4A22");
  } else {
    add(wrap, "p",
      "Type your answer below. Your work is saved on this device as you type.",
      MUTED + ";margin:14px 0 4px");

    answer = document.createElement("textarea");
    answer.rows = 16;
    answer.maxLength = 20000;
    answer.placeholder = "Start writing your answer here...";
    answer.spellcheck = false;
    answer.setAttribute("autocorrect", "off");
    answer.setAttribute("autocapitalize", "off");
    answer.setAttribute("autocomplete", "off");
    answer.style.cssText = INPUT + ";line-height:1.7;font-size:15px";
    answer.value = storageGet(draftKey) || "";
    wrap.appendChild(answer);
  }

  const submit = add(wrap, "button", paper ? "✅ I have handed in my paper" : "Submit for scoring", BTN);
  submit.type = "button";
  submit.style.width = "100%";

  const message = add(wrap, "p", "", "margin-top:10px;font-size:13px");

  function updateWords() {
    if (paper) return;
    const words = countWords(answer.value);
    wordText.textContent = words + " / " + item.minWords + " words";
    wordText.style.color = words >= item.minWords ? "#7CE0A8" : "#FFD27A";
  }

  if (answer) {
    answer.addEventListener("input", () => {
      updateWords();
      storageSet(draftKey, answer.value);
    });
  }

  updateWords();

  document.documentElement.dataset.eaTest = "1";   // test running: no auto logout (idle-logout.js)
  const tnote = window.eaTestKit ? window.eaTestKit.timeNotice() : null;   // 10 and 5 minutes left
  timerHandle = setInterval(() => {
    if (!document.body.contains(timerText)) {
      stopTimer();
      return;
    }

    const left = limit - (Date.now() - startedAt) / 1000;

    if (left <= 0) {
      timerText.textContent = "⏱ Time's up";
      timerText.style.color = "#FF9A9A";
      if (answer) answer.readOnly = true;
      // Handed in automatically, like the real exam
      if (!submitting) doSubmit(true);
    } else {
      timerText.textContent = "⏱ " + fmtTime(left);
      timerText.style.color = left < 300 ? "#FFD27A" : "white";
      if (tnote) tnote(left, () => {
        if (!answer) return "Finish writing on your paper.";
        const n = countWords(answer.value);
        return n < item.minWords
          ? "You have " + n + " words. Write at least " + item.minWords + "."
          : "You have " + n + " words. Check your writing.";
      });
    }
  }, 1000);

  submit.addEventListener("click", () => doSubmit(false));

  async function doSubmit(timeUp) {
    if (submitting) return;
    if (timeUp && window.eaDialogClose) window.eaDialogClose();   // time is up: close an open "Submit anyway?" box
    if (paper && !timeUp && !(await eaConfirm("Have you given your paper to the teacher?"))) return;
    if (submitting) return;                                         // submitted while the box was open
    const text = paper ? PAPER_TEXT : answer.value.trim();
    const words = paper ? 0 : countWords(text);

    message.style.color = "#D34A4A";

    if (!text) {
      message.textContent = timeUp
        ? "Time is up and nothing was written, so there is nothing to submit."
        : "Please write your answer first.";
      if (timeUp) {
        stopTimer();
        storageSet(startKey, "");
      }
      return;
    }

    if (!paper && !timeUp && words < item.minWords) {
      const ok = (await eaConfirm(
        "Your answer has " + words + " words. IELTS requires at least " +
        item.minWords + ". Submit anyway?"
      ));
      if (!ok) return;
      if (submitting) return;                                         // submitted while the box was open
    }

    if (!me.batchId) {
      message.textContent =
        "You are not assigned to a batch yet, so you cannot submit.";
      return;
    }

    submitting = true;
    submit.disabled = true;
    submit.textContent = "Submitting...";
    message.textContent = "";

    try {
      {
        const saveBatch = writeBatch(db);
        saveBatch.set(attemptRef(item.id, me.uid), {
        practiceId: item.id,
        practiceTitle: item.title || "",
        skill: "writing",
        task: item.task || "",
        batchId: me.batchId,
        batchName: me.batchName || "",
        studentId: me.uid,
        studentName: me.name || "Student",
        studentEmail: me.email || "",
        answerText: text,
        wordCount: words,
        timeSpentSeconds: Math.min(limit, Math.round((Date.now() - startedAt) / 1000)),
        status: "submitted",
        submittedAt: serverTimestamp()
      });
        addUsage(saveBatch, me.uid, "writing");
        await withTimeout(saveBatch.commit());
      }

      storageSet(draftKey, "");
      storageSet(startKey, "");
      storageSet(paperKey, "");
      stopTimer();
      if (timeUp) alert(paper ? "⏱ Time's up! Please give your paper to the teacher now." : "⏱ Time's up! Your writing has been submitted.");

      wrap.innerHTML = "";
      const done = add(wrap, "div", "", CARD + ";text-align:center");
      add(done, "div", "✅", "font-size:44px");
      add(done, "h2", "Submitted!", "margin:10px 0");
      add(done, "p", paper
        ? "Written on paper in " + fmtTime(Math.min(limit, (Date.now() - startedAt) / 1000)) +
          ". Make sure your teacher has your paper. Your band score will appear here."
        : words + " words in " +
          fmtTime(Math.min(limit, (Date.now() - startedAt) / 1000)) +
          ". Your teacher will score it soon.", MUTED);

      const again = add(done, "button", "Back to Writing Practice", BTN);
      again.type = "button";
      again.style.cssText += ";width:100%;margin-top:14px";
      again.addEventListener("click", renderStudentWriting);

    } catch (error) {
      console.error("Writing submit error:", error);
      message.textContent =
        "Could not submit: " + error.message +
        (paper ? "." : ". Your text is still saved here.");
      submitting = false;
      submit.disabled = false;
      submit.textContent = paper ? "✅ I have handed in my paper" : "Submit for scoring";
      if (timeUp) alert("Time's up, but your writing could not be submitted: " +
        error.message + ". Tap Submit when your internet is back.");
    }
  }
}

// =====================================
// ATTEMPT LIST (student view, and review view)
// =====================================

function renderAttemptList(box, attempts, options) {
  box.innerHTML = "";

  const sorted = [...attempts].sort(
    (a, b) => toMillis(b.submittedAt) - toMillis(a.submittedAt)
  );

  if (!sorted.length) {
    if (options.mode === "student") {
      emptyCard(box, {
        icon: "pen", small: true, title: "No writing yet",
        text: "Pick a question above and write your answer. Your band and feedback will show here.",
        button: "Choose a question",
        onClick: () => window.scrollTo({ top: 0, behavior: "smooth" })
      });
    } else if (options.status === "submitted") {
      emptyCard(box, {
        icon: "check", ok: true, small: true, title: "Nothing waiting to score",
        text: "All writing here has a band. New answers will show here when students hand them in."
      });
    } else {
      emptyCard(box, {
        icon: "pen", small: true, title: "No writing here yet",
        text: "Writing that students hand in will show here. Try another batch or status."
      });
    }
    return;
  }

  sorted.forEach(attempt => {
    box.appendChild(buildAttemptCard(attempt, options));
  });
}

function buildAttemptCard(a, options) {
  const card = document.createElement("div");
  card.style.cssText = CARD;

  if (options.mode !== "student") {
    add(card, "h3", a.studentName || "Student", "margin:0 0 4px");
    add(card, "p", (a.studentEmail || "") + "  |  " +
      (a.batchName || a.batchId || ""), MUTED);
  }

  add(card, "p", a.practiceTitle || "Writing question",
    "font-weight:bold;margin:6px 0 2px");

  badge(card, taskLabel(a.task), "#E8EDFF", "#344A9A");

  if (a.status === "reviewed") {
    badge(card, "✓ Band " + a.score, "#E7F8EF", "#16865B");
  } else {
    badge(card, "Waiting for score", "#FFF3DC", "#9A6A00");
  }

  const paper = isPaperAnswer(a);
  if (paper) badge(card, "On paper · hard copy", "#FFF1EB", "#B0421F");

  add(card, "p",
    "Submitted " + fmtDate(a.submittedAt) + "  |  " +
    (paper ? "" : (a.wordCount || 0) + " words  |  ") +
    fmtTime(a.timeSpentSeconds || 0) + " spent",
    MUTED);

  // Writing speed check, shown to teachers and Admin only.
  if (options.mode !== "student" && !paper) {
    const minutesSpent = (a.timeSpentSeconds || 0) / 60;
    const speed = minutesSpent > 0
      ? Math.round((a.wordCount || 0) / minutesSpent)
      : null;

    if (speed === null) {
      badge(card, "Speed unknown", "#EEE", "#666");
    } else if (speed > FAST_WPM) {
      badge(card, "⚠ Very fast: " + speed + " words/min – please check",
        "#FDECEC", "#C0392B");
    } else {
      badge(card, "Typing speed: " + speed + " words/min",
        "#E7F8EF", "#16865B");
    }
  }

  if (paper) {
    add(card, "p", options.mode === "student"
      ? "📝 You wrote this on paper. Your teacher has the hard copy."
      : "📝 Written on paper – check the student's hard copy, then give the band score.",
      "margin:8px 0;padding:10px 12px;border-radius:8px;background:#FFF8EC;color:#7A5300;font-size:13px;font-weight:bold");
  } else {
    const answer = add(card, "div", a.answerText || "",
      "white-space:pre-wrap;line-height:1.6;padding:12px;margin:8px 0;" +
      "background:rgba(128,128,128,.08);border-radius:8px;" +
      "max-height:160px;overflow:hidden");

    const toggle = add(card, "button", "Show full answer", GREY_BTN);
    toggle.type = "button";
    toggle.addEventListener("click", () => {
      const open = answer.style.maxHeight !== "none";
      answer.style.maxHeight = open ? "none" : "160px";
      toggle.textContent = open ? "Show less" : "Show full answer";
    });
  }

  if (a.status === "reviewed") {
    const result = add(card, "div", "",
      "margin-top:10px;padding:12px;background:#F5F7FB;border-radius:10px");
    add(result, "strong", "Band score: " + a.score);
    const words = criteriaTags(result, a.feedback);
    if (words) {
      add(result, "p", "Feedback: " + words,
        "white-space:pre-wrap;line-height:1.6;margin-top:6px");
    }
    if (a.reviewedByName) {
      add(result, "p", "Scored by " + a.reviewedByName, MUTED);
    }
  }

  if (options.mode === "review") {
    addReviewForm(card, a);
  }

  return card;
}

function addReviewForm(card, a) {
  const form = add(card, "div", "",
    "margin-top:14px;padding-top:12px;border-top:1px solid #E1E6EF");

  add(form, "p", "SCORE THIS WRITING",
    "margin:0 0 2px;font-size:11px;letter-spacing:1.5px;color:#B18A42;font-weight:bold");
  add(form, "p", "Tap a band for each IELTS part. The overall band fills in by itself. " +
    "You can also type the overall band only.", MUTED + ";margin:0 0 4px");

  const picker = criteriaPicker(form, a.task, a.feedback, a.score);

  label(form, "Feedback for the student");
  const feedback = document.createElement("textarea");
  feedback.rows = 5;
  feedback.maxLength = 4900;
  feedback.placeholder =
    "What was good, what to improve (ideas, linking, vocabulary, grammar)...";
  feedback.style.cssText = INPUT;
  feedback.value = readCriteria(a.feedback).text.trim();
  form.appendChild(feedback);

  const save = add(form, "button",
    a.status === "reviewed" ? "Update Score" : "Save Score", BTN);
  save.type = "button";
  save.style.width = "100%";

  const note = add(form, "p", "", "margin-top:8px;font-size:13px");

  save.addEventListener("click", async () => {
    const result = picker.read();

    note.style.color = "#D34A4A";

    if (result.error) {
      note.textContent = result.error;
      return;
    }

    const value = result.band;
    const text = ((result.tag ? result.tag + "\n" : "") + feedback.value.trim()).slice(0, 5000);

    save.disabled = true;
    save.textContent = "Saving...";

    try {
      await withTimeout(updateDoc(doc(db, "practiceAttempts", a.id), {
        status: "reviewed",
        score: value,
        feedback: text,
        reviewedBy: profile.uid,
        reviewedByName: profile.name || "Teacher",
        reviewedAt: serverTimestamp()
      }));

      a.status = "reviewed";
      a.score = value;
      a.feedback = text;

      note.style.color = "#16865B";
      note.textContent = "✓ Score saved: band " + value;
      save.textContent = "Update Score";

    } catch (error) {
      console.error("Writing review error:", error);
      note.textContent = "Could not save: " + error.message;
      save.textContent =
        a.status === "reviewed" ? "Update Score" : "Save Score";
    } finally {
      save.disabled = false;
    }
  });
}

// =====================================
// TEACHER + ADMIN: REVIEW ATTEMPTS
// =====================================

async function renderReviews(container) {
  container.innerHTML = `
    <label style="display:block;font-size:12px;font-weight:bold">Batch</label>
    <select id="wrBatch" style="${INPUT}">
      <option value="">All</option>
    </select>
    <label style="display:block;font-size:12px;font-weight:bold">Status</label>
    <select id="wrStatus" style="${INPUT}">
      <option value="submitted">Waiting for score</option>
      <option value="reviewed">Scored</option>
      <option value="">All</option>
    </select>
    <div id="wrCount" style="margin:8px 0;font-weight:bold"></div>
    <div id="wrList">Loading attempts...</div>
  `;

  const batchSelect = $("wrBatch");
  const statusSelect = $("wrStatus");
  const list = $("wrList");
  const count = $("wrCount");

  let attempts = [];

  function render() {
    const items = attempts.filter(a => {
      if (batchSelect.value && a.batchId !== batchSelect.value) return false;
      if (statusSelect.value && a.status !== statusSelect.value) return false;
      return true;
    });

    count.textContent = "Showing " + items.length + " attempt(s)";
    renderAttemptList(list, items, { mode: "review", status: statusSelect.value });
  }

  try {
    const isAdmin = profile.role === "admin";
    const batches = await activeBatches();
    let allowed = batches;

    if (isAdmin) {
      attempts = await fetchList(collection(db, "practiceAttempts"));
    } else {
      const ids = teacherBatchIds(profile);
      allowed = batches.filter(b => ids.includes(b.id));

      if (!ids.length) {
        list.textContent = "You have no assigned batches. Please contact Admin.";
        return;
      }

      const results = await Promise.all(ids.map(id =>
        fetchList(query(collection(db, "practiceAttempts"),
          where("batchId", "==", id)))
      ));
      attempts = results.flat();
    }

    attempts = attempts.filter(a => a.skill === "writing");

    allowed.forEach(b => {
      const option = document.createElement("option");
      option.value = b.id;
      option.textContent = b.name;
      batchSelect.appendChild(option);
    });

    batchSelect.addEventListener("change", render);
    statusSelect.addEventListener("change", render);
    render();

  } catch (error) {
    console.error("Writing reviews error:", error);
    list.textContent = "Unable to load attempts: " + error.message;
  }
}

async function renderTeacherWriting() {
  const content = $("pageContent");
  if (!content) return;

  content.innerHTML = `
    <div style="padding:5px">
      <h2>Writing Practice Scores</h2>
      <p style="${MUTED}">
        Score the writing practice submitted by students in your batches.
      </p>
      <button id="twRefresh" class="tool-item" type="button">
        ↻ Refresh
      </button>
      <div id="twBox" style="margin-top:12px"></div>
    </div>
  `;

  const run = async () => {
    try {
      profile = await loadProfile();
      await renderReviews($("twBox"));
    } catch (error) {
      $("twBox").textContent = error.message;
    }
  };

  $("twRefresh").addEventListener("click", run);
  await run();
}

// =====================================
// ADMIN: QUESTIONS + ATTEMPTS
// =====================================

async function renderAdminWriting(tab = "questions") {
  const content = $("pageContent");
  if (!content) return;

  content.innerHTML = `
    <div style="padding:5px">
      <h2>Writing Practice</h2>
      <p style="${MUTED}">
        Create IELTS writing questions, choose which batches see them,
        and monitor or score every attempt.
      </p>
      <div style="display:flex;gap:8px;margin:12px 0">
        <button id="awTabQ" type="button" style="flex:1"></button>
        <button id="awTabA" type="button" style="flex:1"></button>
        <button id="awTabM" type="button" style="flex:1"></button>
      </div>
      <div id="awBox"></div>
    </div>
  `;

  const tabQ = $("awTabQ");
  const tabA = $("awTabA");
  const tabM = $("awTabM");
  tabQ.textContent = "Questions";
  tabA.textContent = "Attempts";
  tabM.textContent = "🎓 AC / GT";
  [[tabQ, "questions"], [tabA, "attempts"], [tabM, "modules"]].forEach(([b, id]) => {
    b.style.cssText = (tab === id ? BTN : GREY_BTN) + ";flex:1;padding:11px 6px;font-size:13px";
    b.addEventListener("click", () => renderAdminWriting(id));
  });

  try {
    profile = await loadProfile();
  } catch (error) {
    $("awBox").textContent = error.message;
    return;
  }

  if (tab === "attempts") {
    await renderReviews($("awBox"));
  } else if (tab === "modules") {
    await renderModuleSettings($("awBox"));
  } else {
    await renderAdminQuestions($("awBox"));
  }
}

// =====================================
// ADMIN: ACADEMIC / GENERAL TRAINING SETTINGS
// =====================================

function moduleSelect(value, firstText) {
  const select = document.createElement("select");
  select.style.cssText = "width:100%;box-sizing:border-box;padding:10px;margin:6px 0 0";
  [["", firstText], ["academic", "Academic"], ["general", "General Training"],
   ["mixed", "Mixed (Academic + GT)"], ["spoken", "Spoken English"]]
    .forEach(([v, t]) => {
      const o = document.createElement("option");
      o.value = v;
      o.textContent = t;
      select.appendChild(o);
    });
  select.value = MODULES[value] || value === "mixed" ? value : "";
  return select;
}

async function saveModule(select, note, ref) {
  select.disabled = true;
  note.style.color = "#65718A";
  note.textContent = "Saving...";
  try {
    await withTimeout(updateDoc(ref, { ieltsModule: select.value }));
    note.style.color = "#16865B";
    note.textContent = "✓ Saved";
  } catch (error) {
    note.style.color = "#C0392B";
    note.textContent = "Could not save: " + error.message;
  }
  select.disabled = false;
}

async function renderModuleSettings(box) {
  box.innerHTML = "";
  add(box, "p",
    "Academic students see only Academic Task 1. General Training students see only " +
    "GT Task 1. Task 2 is shown to everyone. Set it for each batch; change a single " +
    "student only if they are different from their batch.",
    MUTED + ";line-height:1.6");

  const status = add(box, "p", "Loading...");

  try {
    const [batches, students] = await Promise.all([
      fetchList(query(collection(db, "batches"), where("status", "==", "active"))),
      fetchList(query(collection(db, "users"), where("role", "==", "student")))
    ]);
    status.remove();

    batches.sort((a, b) => (a.name || "").localeCompare(b.name || ""));
    const batchName = id => (batches.find(b => b.id === id) || {}).name || "No batch";
    const batchModule = id => (batches.find(b => b.id === id) || {}).ieltsModule || "";

    add(box, "h3", "Batches", "margin:16px 0 6px");
    if (!batches.length) add(box, "p", "No active batches.", MUTED);

    batches.forEach(batch => {
      const card = add(box, "div", "", CARD + ";margin:8px 0;padding:12px 14px");
      add(card, "strong", batch.name || batch.id);
      const select = moduleSelect(batch.ieltsModule, "Not set (show both Task 1)");
      card.appendChild(select);
      const note = add(card, "p", "", "margin:6px 0 0;font-size:12px");
      select.addEventListener("change", async () => {
        await saveModule(select, note, doc(db, "batches", batch.id));
        batch.ieltsModule = select.value;
        drawStudents();
      });
    });

    add(box, "h3", "Students (optional)", "margin:22px 0 6px");
    const search = document.createElement("input");
    search.type = "text";
    search.placeholder = "Search by name or email";
    search.style.cssText = INPUT;
    box.appendChild(search);
    const list = add(box, "div");

    const active = students
      .filter(u => u.status === "active")
      .sort((a, b) => (a.name || "").localeCompare(b.name || ""));

    function drawStudents() {
      list.innerHTML = "";
      const term = search.value.trim().toLowerCase();
      const shown = active.filter(u => !term ||
        (u.name || "").toLowerCase().includes(term) ||
        (u.email || "").toLowerCase().includes(term));

      if (!shown.length) add(list, "p", "No students found.", MUTED);

      shown.slice(0, 60).forEach(u => {
        const card = add(list, "div", "", CARD + ";margin:8px 0;padding:12px 14px");
        add(card, "strong", u.name || "Student");
        const fromBatch = batchModule(u.batchId);
        add(card, "div", (u.email || "") + "  ·  " + batchName(u.batchId), MUTED);
        const select = moduleSelect(u.ieltsModule,
          "Same as batch (" + (MODULES[fromBatch] || (fromBatch === "mixed" ? "Mixed" : "not set")) + ")");
        card.appendChild(select);
        const note = add(card, "p", "", "margin:6px 0 0;font-size:12px");
        select.addEventListener("change", async () => {
          await saveModule(select, note, doc(db, "users", u.id));
          u.ieltsModule = select.value;
        });
      });

      if (shown.length > 60) add(list, "p", "Showing 60 – search to find others.", MUTED);
    }

    search.addEventListener("input", drawStudents);
    drawStudents();

  } catch (error) {
    console.error("Module settings error:", error);
    status.textContent = "Unable to load: " + error.message;
  }
}

function audienceText(item, batches) {
  const ids = Array.isArray(item.batchIds) ? item.batchIds : [];
    if (item.forMock) return "🎯 Mock Test only (hidden from practice)";
  if (ids.includes("ALL")) return "All batches";
  if (!ids.length) return "Hidden from students";
  return ids.map(id =>
    (batches.find(b => b.id === id) || {}).name || id
  ).join(", ");
}

function buildAudiencePicker(parent, batches, selected = ["ALL"], isMock = false) {
  label(parent, "Who can see this question?");

  const mode = document.createElement("select");
  mode.style.cssText = INPUT;
  [
    ["ALL", "All batches"],
    ["SOME", "Selected batches only"],
    ["NONE", "Hidden (draft)"], ["MOCK", "🎯 Mock Test only (not in practice)"]
  ].forEach(([value, text]) => {
    const option = document.createElement("option");
    option.value = value;
    option.textContent = text;
    mode.appendChild(option);
  });
  parent.appendChild(mode);

  const boxes = add(parent, "div", "",
    "margin:0 0 12px;padding:10px;background:#F5F7FB;border-radius:10px");

  const checks = batches.map(batch => {
    const row = add(boxes, "label", "",
      "display:flex;align-items:center;gap:10px;margin:6px 0;" +
      "font-weight:normal;font-size:14px");
    const check = document.createElement("input");
    check.type = "checkbox";
    check.value = batch.id;
    check.style.cssText = "width:auto;margin:0";
    check.checked = selected.includes(batch.id);
    row.appendChild(check);
    add(row, "span", batch.name);
    return check;
  });

  if (!batches.length) add(boxes, "p", "No active batches.", MUTED);

  mode.value = isMock ? "MOCK" : selected.includes("ALL") ? "ALL"
    : selected.length ? "SOME" : "NONE";
  const mockNote = document.createElement("p");
  mockNote.textContent = "🎯 Mock Test only: students will NOT see this in practice. " +
    "You can choose it when you create a Mock day.";
  mockNote.style.cssText = "margin:-6px 0 12px;padding:8px 10px;border-radius:10px;" +
    "background:#FFF1EB;color:#B0421F;font-size:12px;font-weight:bold";
  parent.appendChild(mockNote);


  const sync = () => {
    boxes.style.display = mode.value === "SOME" ? "block" : "none"; mockNote.style.display = mode.value === "MOCK" ? "block" : "none";
  };
  mode.addEventListener("change", sync);
  sync();

  const getter = () => {
    if (mode.value === "ALL") return ["ALL"];
    if (mode.value === "NONE" || mode.value === "MOCK") return [];
    return checks.filter(c => c.checked).map(c => c.value);
  };
  getter.isMock = () => mode.value === "MOCK";
  return getter;
}


async function renderAdminQuestions(box) {
  box.innerHTML = "";

  let batches = [];
  let items = [];
  let attempts = [];

  const form = add(box, "div", "", CARD);
  const listTitle = add(box, "h3", "Questions", "margin-top:20px");
  const list = add(box, "div", "Loading questions...");

  async function load() {
    list.textContent = "Loading questions...";

    try {
      const [b, q, a] = await Promise.all([
        activeBatches(),
        fetchList(query(collection(db, "practiceItems"),
          where("skill", "==", "writing"))),
        fetchList(collection(db, "practiceAttempts"))
      ]);

      batches = b;
      items = q.sort((x, y) => toMillis(y.createdAt) - toMillis(x.createdAt));
      attempts = a;

      buildForm();
      renderList();

    } catch (error) {
      console.error("Admin writing load error:", error);
      list.textContent = "Unable to load questions: " + error.message;
    }
  }

  function buildForm() {
    form.innerHTML = "";
    add(form, "h3", "New Writing Question", "margin:0 0 10px");

    label(form, "Task type");
    const task = document.createElement("select");
    task.style.cssText = INPUT;
    Object.entries(TASKS).forEach(([value, info]) => {
      const option = document.createElement("option");
      option.value = value;
      option.textContent = info.label;
      task.appendChild(option);
    });
    task.value = "task2";
    form.appendChild(task);

    label(form, "Title");
    const title = document.createElement("input");
    title.type = "text";
    title.maxLength = 150;
    title.placeholder = "Example: Opinion essay – Technology and children";
    title.style.cssText = INPUT;
    form.appendChild(title);

    label(form, "Question");
    const prompt = document.createElement("textarea");
    prompt.rows = 7;
    prompt.maxLength = 5000;
    prompt.placeholder = "Paste the full IELTS question here...";
    prompt.style.cssText = INPUT;
    form.appendChild(prompt);

    const chart = chartPicker(form, "", profile);

    const row = add(form, "div", "", "display:flex;gap:10px");
    const left = add(row, "div", "", "flex:1");
    const right = add(row, "div", "", "flex:1");

    label(left, "Minimum words");
    const minWords = document.createElement("input");
    minWords.type = "number";
    minWords.min = "50";
    minWords.style.cssText = INPUT;
    left.appendChild(minWords);

    label(right, "Time (minutes)");
    const minutes = document.createElement("input");
    minutes.type = "number";
    minutes.min = "5";
    minutes.style.cssText = INPUT;
    right.appendChild(minutes);

    const applyDefaults = () => {
      minWords.value = TASKS[task.value].minWords;
      minutes.value = TASKS[task.value].minutes;
      chart.el.style.display = task.value.startsWith("task1") ? "block" : "none";
    };
    task.addEventListener("change", applyDefaults);
    applyDefaults();

    const getAudience = buildAudiencePicker(form, batches);

    const create = add(form, "button", "+ Create Question", BTN);
    create.type = "button";
    create.style.width = "100%";

    const message = add(form, "p", "", "margin-top:10px;font-size:13px");

    create.addEventListener("click", async () => {
      message.style.color = "#D34A4A";

      if (!title.value.trim() || !prompt.value.trim()) {
        message.textContent = "Please enter a title and the question.";
        return;
      }

      const batchIds = getAudience();

      if (!batchIds.length && !getAudience.isMock() &&
          !(await eaConfirm("No batches selected. Save as hidden draft?"))) {
        return;
      }

      create.disabled = true;
      create.textContent = "Creating...";

      try {
        const imageUrl = task.value.startsWith("task1") ? await chart.get() : null;
        await withTimeout(setDoc(doc(collection(db, "practiceItems")), {
          skill: "writing",
          task: task.value,
          title: title.value.trim(),
          prompt: prompt.value.trim(),
          imageUrl,
          minWords: Number(minWords.value) || TASKS[task.value].minWords,
          minutes: Number(minutes.value) || TASKS[task.value].minutes,
          batchIds,
          forMock: getAudience.isMock(),
          createdBy: profile.uid,
          createdByName: profile.name || "Admin",
          createdAt: serverTimestamp()
        }));

        await load();

      } catch (error) {
        console.error("Create writing question error:", error);
        message.textContent = "Could not create: " + error.message;
        create.disabled = false;
        create.textContent = "+ Create Question";
      }
    });

    if (!items.length) {
      const sample = add(form, "button",
        "Add 3 sample questions (all batches)", GREY_BTN);
      sample.type = "button";
      sample.style.cssText += ";width:100%;margin-top:10px";

      sample.addEventListener("click", async () => {
        sample.disabled = true;
        sample.textContent = "Adding...";

        try {
          for (const s of SAMPLES) {
            await withTimeout(setDoc(doc(collection(db, "practiceItems")), {
              skill: "writing",
              task: s.task,
              title: s.title,
              prompt: s.prompt,
              imageUrl: null,
              minWords: TASKS[s.task].minWords,
              minutes: TASKS[s.task].minutes,
              batchIds: ["ALL"],
              createdBy: profile.uid,
              createdByName: profile.name || "Admin",
              createdAt: serverTimestamp()
            }));
          }
          await load();
        } catch (error) {
          message.style.color = "#D34A4A";
          message.textContent = "Could not add samples: " + error.message;
          sample.disabled = false;
          sample.textContent = "Add 3 sample questions (all batches)";
        }
      });
    }
  }

  function renderList() {
    list.innerHTML = "";
    listTitle.textContent = "Questions (" + items.length + ")";

    if (!items.length) {
      list.textContent = "No writing questions yet.";
      return;
    }

    {
        const practice = items.filter(i => !i.forMock);
        const mocks = items.filter(i => i.forMock);
        [["📚 Practice tests (" + practice.length + ") – students see these", practice, "#1746A2"],
         ["🎯 Mock Test questions (" + mocks.length + ") – only used inside a Mock Test", mocks, "#B0421F"]]
          .forEach(([text, group, colour]) => {
            const h = document.createElement("h4");
            h.textContent = text;
            h.style.cssText = "margin:16px 0 6px;color:" + colour;
            list.appendChild(h);
            if (!group.length) {
              const p = document.createElement("p");
              p.textContent = "None yet.";
              p.style.cssText = MUTED;
              list.appendChild(p);
            }
            group.forEach(item => list.appendChild(buildQuestionCard(item)));
          });
      }
  }

  function buildQuestionCard(item) {
    const used = attempts.filter(a => a.practiceId === item.id).length;

    const card = document.createElement("div");
    card.style.cssText = CARD;

    badge(card, taskLabel(item.task), "#E8EDFF", "#344A9A");
    badge(card, used + " attempt(s)", "#F1E8FF", "#6A3DB8");

    add(card, "h3", item.title || "Writing question", "margin:8px 0 4px");
    add(card, "p", "Visible to: " + audienceText(item, batches),
      "font-weight:bold;color:#16865B;font-size:13px");
    add(card, "p", item.minutes + " minutes  |  " +
      item.minWords + "+ words", MUTED);

    add(card, "div", item.prompt || "",
      "white-space:pre-wrap;line-height:1.6;margin:10px 0;" +
      "max-height:110px;overflow:hidden");

    const message = add(card, "p", "", "font-size:13px;margin:6px 0");

    const buttons = add(card, "div", "",
      "display:flex;flex-wrap:wrap;gap:8px;margin-top:8px");

    const editBtn = add(buttons, "button", "✏️ Edit", BTN);
    editBtn.type = "button";

    const delBtn = add(buttons, "button", "🗑 Delete", DANGER_BTN);
    delBtn.type = "button";

    const edit = add(card, "div", "",
      "display:none;margin-top:14px;padding-top:12px;" +
      "border-top:1px solid #E1E6EF");

    label(edit, "Title");
    const t = document.createElement("input");
    t.type = "text";
    t.maxLength = 150;
    t.value = item.title || "";
    t.style.cssText = INPUT;
    edit.appendChild(t);

    label(edit, "Question");
    const p = document.createElement("textarea");
    p.rows = 7;
    p.maxLength = 5000;
    p.value = item.prompt || "";
    p.style.cssText = INPUT;
    edit.appendChild(p);

    const isTask1 = String(item.task || "").startsWith("task1");
    const chart = isTask1 ? chartPicker(edit, item.imageUrl || "", profile) : null;

    const getAudience = buildAudiencePicker(
      edit, batches, Array.isArray(item.batchIds) ? item.batchIds : [], !!item.forMock
    );

    const save = add(edit, "button", "Save Changes", BTN);
    save.type = "button";
    save.style.width = "100%";

    editBtn.addEventListener("click", () => {
      edit.style.display = edit.style.display === "none" ? "block" : "none";
    });

    save.addEventListener("click", async () => {
      if (!t.value.trim() || !p.value.trim()) {
        message.style.color = "#D34A4A";
        message.textContent = "Title and question are required.";
        return;
      }

      save.disabled = true;
      save.textContent = "Saving...";

      try {
        await withTimeout(updateDoc(doc(db, "practiceItems", item.id), {
          title: t.value.trim(),
          prompt: p.value.trim(),
          imageUrl: chart ? await chart.get() : (item.imageUrl || null),
          batchIds: getAudience(),
          forMock: getAudience.isMock()
        }));
        await load();
      } catch (error) {
        message.style.color = "#D34A4A";
        message.textContent = "Could not save: " + error.message;
        save.disabled = false;
        save.textContent = "Save Changes";
      }
    });

    delBtn.addEventListener("click", async () => {
      if (used > 0) {
        alert(
          "Students have already answered this question (" + used +
          " attempts), so it cannot be deleted. Edit it and choose " +
          "\"Hidden (draft)\" to remove it from students."
        );
        return;
      }

      if (!(await eaConfirm("Delete \"" + item.title + "\" permanently?"))) return;

      delBtn.disabled = true;

      try {
        await withTimeout(deleteDoc(doc(db, "practiceItems", item.id)));
        await load();
      } catch (error) {
        message.style.color = "#D34A4A";
        message.textContent = "Could not delete: " + error.message;
        delBtn.disabled = false;
      }
    });

    return card;
  }

  await load();
}

// =====================================
// CONNECT TO THE APP
// =====================================

function addButtons() {
  const adminAnchor = document.querySelector(
    '#adminDashboard [data-page="adminTestResults"]'
  );

  if (adminAnchor && !document.querySelector('[data-page="adminWriting"]')) {
    const button = document.createElement("button");
    button.className = "tool-item";
    button.dataset.page = "adminWriting";
    button.innerHTML = "✍️ <span>Writing Practice</span> ›";
    adminAnchor.before(button);
  }

  const teacherList = document.querySelector("#teacherDashboard .tools-list");

  if (teacherList &&
      !document.querySelector('[data-page="teacherWriting"]')) {
    const button = document.createElement("button");
    button.className = "tool-item";
    button.dataset.page = "teacherWriting";
    button.innerHTML = "✍️ <span>Writing Practice Scores</span> ›";

    const anchor = teacherList.querySelector('[data-page="teacherProgress"]');
    if (anchor) anchor.before(button);
    else teacherList.appendChild(button);
  }
}

addButtons();

onAuthStateChanged(auth, async user => {
  profile = null;
  stopTimer();
  if (!user) return;

  addButtons();

  try {
    const snap = await getDoc(doc(db, "users", user.uid));
    if (snap.exists() && auth.currentUser?.uid === user.uid) {
      profile = { ...snap.data(), uid: user.uid };
    }
  } catch (error) {
    console.error("Writing profile error:", error);
  }
});

document.addEventListener("click", event => {
  if (event.target.closest("#backBtn")) stopTimer();

  const button = event.target.closest("[data-page]");
  if (!button) return;

  stopTimer();

  if (!profile || profile.status !== "active") return;

  const page = button.dataset.page;
  let handler = null;

  if (page === "writing" && profile.role === "student") {
    handler = renderStudentWriting;
  } else if (page === "teacherWriting" && profile.role === "teacher") {
    handler = renderTeacherWriting;
  } else if (page === "adminWriting" && profile.role === "admin") {
    handler = () => renderAdminWriting("questions");
  }

  if (!handler) return;

  event.preventDefault();
  event.stopImmediatePropagation();

  showContent();
  handler();
}, true);
