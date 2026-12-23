// =====================================================
// ENGLISH ACHIEVERS
// IELTS READING PRACTICE (auto-marked)
// Admin: creates single passages or full tests (up to 3 passages)
// Student: reads, answers, gets instant score + band estimate
// Teacher (own batches) and Admin: see every result
// =====================================================

import {
  auth, db, doc, getDoc, getDocs, setDoc, updateDoc, deleteDoc,
  collection, query, where, serverTimestamp, onAuthStateChanged
} from "./firebase.js";
import { hasKeys, submitAttempt, prepareStudent, withStaffKeys, fillPending, saveTest, forgetStaffKeys } from "./answer-keys.js";

import { practiceAllowed, walkInOn, walkInBanner, walkInHides } from "./quota.js";
import { uploadPicture, showChart, chartSrc } from "./task-image.js";
import { editToolbar, openStudentPreview, previewQuestions } from "./ea-editkit.js";
import { registerSkill } from "./ea-registry.js";
import { mistakeCards } from "./ea-mistakes.js";
import { emptyCard, typeBreakdown, LOOK, withIcon, iconOnly, heroTitle, metaRow, iconTile, startLabel, examIntro as premiumIntro } from "./ea-premium.js";
import { cambridgePicker } from "./ea-cambridge.js";
import { serialSort } from "./ea-order.js";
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

const MAX_SECTIONS = 3;
const FULL_TEST_MINUTES = 60;

const TYPES = {
  TFNG: { label: "True / False / Not Given", choices: ["TRUE", "FALSE", "NOT GIVEN"] },
  YNNG: { label: "Yes / No / Not Given", choices: ["YES", "NO", "NOT GIVEN"] },
  MCQ: { label: "Multiple choice", maxOptions: 8, startOptions: 4 },
  MATCH: { label: "Matching", maxOptions: 10, startOptions: 5 },
  GAP: { label: "Fill in the blank" }
};

// Suggested instructions, filled in when a new group of questions starts
const DEFAULT_INSTRUCTIONS = {
  TFNG: "Do the following statements agree with the information in the passage? Choose TRUE, FALSE or NOT GIVEN.",
  YNNG: "Do the following statements agree with the views of the writer? Choose YES, NO or NOT GIVEN.",
  MCQ: "Choose the correct letter, A, B, C or D.",
  MATCH: "Choose the correct heading for each paragraph from the list of headings below.",
  GAP: "Complete the sentences. Write ONE WORD ONLY from the passage for each answer."
};

const ROMAN = ["i", "ii", "iii", "iv", "v", "vi", "vii", "viii", "ix", "x"];

let profile = null;
let timerHandle = null;
let mockHooks = null;     // set when the test runs inside a Mock Test
let previewRun = null;    // set when an admin opens Student preview (nothing is saved)

// Used by mock.js: runs this exam screen and hands the result back
export function runMockReading(item, me, hooks) {
  mockHooks = hooks;
  const startKey = "ea-mock-" + me.uid + "-" + item.id + "-start";
  if (!Number(storageGet(startKey))) storageSet(startKey, String(Date.now()));
  runTest(item, me);
}

export function readingBand(correct, total, module) {
  return bandEstimate(correct, total, module === "general" ? "general" : "academic");
}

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

function stopTimer() {
  delete document.documentElement.dataset.eaTest;
  if (timerHandle) {
    clearInterval(timerHandle);
    timerHandle = null;
  }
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

function fmtTime(seconds) {
  const s = Math.max(0, Math.round(seconds));
  return Math.floor(s / 60) + ":" + String(s % 60).padStart(2, "0");
}

function withTimeout(promise, ms = 15000) {
  return Promise.race([
    promise,
    new Promise((_, reject) => setTimeout(() => reject(new Error(
      "The request timed out. Check your internet connection and try again."
    )), ms))
  ]);
}

async function fetchList(q) {
  const snap = await getDocs(q);
  const items = [];
  snap.forEach(d => items.push({ id: d.id, ...d.data() }));
  return items;
}

async function loadProfile() {
  const user = auth.currentUser;
  if (!user) throw new Error("Please login again.");

  const snap = await getDoc(doc(db, "users", user.uid));
  if (!snap.exists()) throw new Error("Profile not found.");

  const data = { ...snap.data(), uid: user.uid };
  if (data.status !== "active") throw new Error("Your account is not active.");
  return data;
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

function storageGet(key) {
  try { return localStorage.getItem(key); } catch (e) { return null; }
}

function storageSet(key, value) {
  try {
    if (value) localStorage.setItem(key, value);
    else localStorage.removeItem(key);
  } catch (e) { /* convenience only */ }
}

// =====================================
// TEST STRUCTURE
// =====================================

// Old single passages have passage + questions; new ones have sections.
function sectionsOf(item) {
  if (item && Array.isArray(item.sections) && item.sections.length) {
    return item.sections;
  }
  return [{
    title: "",
    passage: (item && item.passage) || "",
    questions: (item && item.questions) || []
  }];
}

function allQuestions(item) {
  return sectionsOf(item).flatMap(s => s.questions || []);
}

// First global question number of each section
function sectionStarts(item) {
  let n = 0;
  return sectionsOf(item).map(s => {
    const start = n;
    n += (s.questions || []).length;
    return start;
  });
}

function minutesOf(item) {
  return sectionsOf(item).length === MAX_SECTIONS
    ? FULL_TEST_MINUTES
    : Number(item.minutes) || 20;
}

function isFullTest(item) {
  return sectionsOf(item).length > 1;
}

function labelFor(q, k) {
  return q.type === "MATCH" && q.labels === "roman"
    ? ROMAN[k]
    : String.fromCharCode(65 + k);
}

// Map / plan questions: the choices are just the letters (A = "A", B = "B" …),
// so a list of choices would only repeat them
function onlyLetters(q) {
  return !!q.lettersOnly || (q.type === "MATCH" && (q.options || []).length > 0 &&
    q.options.every((o, k) => String(o).trim().toUpperCase() === labelFor(q, k).toUpperCase()));
}

function labelsOf(q) {
  return (q.options || []).map((o, k) => labelFor(q, k));
}

// =====================================
// QUESTIONS: PARSE + MARK
// =====================================

// One question per line:
//   TFNG  | statement | TRUE
//   YNNG  | statement | NOT GIVEN
//   MCQ   | question | A) ... ; B) ... ; C) ... | B
//   MATCH | paragraph or statement | i) ... ; ii) ... ; iii) ... | ii
//   GAP   | sentence with ______ | answer/other accepted answer
// Paragraphs of a passage with their letters. When the text already has its own letters
// ("A. The primary reason…"), those are used and an intro without a letter gets none;
// otherwise every paragraph gets A, B, C… in order.
function paragraphsOf(passage) {
  const paras = String(passage || "").split(/\n\s*\n/).map(p => p.trim()).filter(Boolean);
  const re = /^([A-Z])\s*[.):]\s+/;
  const own = paras.filter(p => re.test(p)).length >= 2;
  return paras.map((p, i) => {
    if (!own) return { label: String.fromCharCode(65 + i), text: p, own: false };
    const m = p.match(re);
    if (m) return { label: m[1], text: p.slice(m[0].length), own: true };
    // text before the first lettered paragraph: a short subtitle, then the intro
    const intro = !paras.slice(0, i).some(x => re.test(x));
    const kind = !intro ? "" : (i === 0 && p.length < 120 && !/[.?!]$/.test(p)) ? "subtitle" : "intro";
    return { label: "", text: p, own: true, kind };
  });
}

function parseQuestions(text) {
  const questions = [];
  const errors = [];
  let note = "";
  let title = "";
  let heading = "";

  // ROW lines (text with no answer) and TABLE attach to the next Fill in the blank
  let rows = [];
  let table = false;

  // Instructions attach to the next question
  const push = q => {
    if (rows.length || table) {
      if (q.type === "GAP") {
        if (rows.length) q.rows = rows;
        if (table) q.table = true;
      } else {
        errors.push("ROW and TABLE lines must come before a GAP question.");
      }
      rows = [];
      table = false;
    }
    if (note) q.instruction = note;
    if (title) q.title = title;
    if (heading) q.heading = heading;
    note = "";
    title = "";
    heading = "";
    questions.push(q);
  };

  text.split("\n").map(l => l.trim()).filter(Boolean).forEach((line, i) => {
    const parts = line.split("|").map(p => p.trim());
    const type = (parts[0] || "").toUpperCase();
    const n = i + 1;

    if (type === "NOTE") {
      note = parts.slice(1).join(" | ").trim();
      return;
    }

    // TITLE = main heading (e.g. a form or notes title), HEAD = sub-heading
    if (type === "TITLE") {
      title = parts.slice(1).join(" | ").trim();
      return;
    }

    if (type === "HEAD") {
      heading = parts.slice(1).join(" | ").trim();
      return;
    }

    // ROW = a line of the form/notes/table with no answer; TABLE = show this group as a table
    if (type === "ROW") {
      rows.push(parts.slice(1).join(" | ").trim().slice(0, 300));
      return;
    }
    if (type === "TABLE") {
      table = true;
      return;
    }

    // WHERE / WHY add the "where is the answer" line and the explanation
    // to the question above (students see them only after the test)
    if (type === "WHERE" || type === "WHY") {
      const last = questions[questions.length - 1];
      if (!last) { errors.push("Line " + n + ": " + type + " must come after a question."); return; }
      const txt = parts.slice(1).join(" | ").trim().slice(0, 1000);
      if (type === "WHERE") last.evidence = txt; else last.why = txt;
      return;
    }

    // PICK = Choose TWO (to FIVE) letters; the answer lists the correct letters, e.g. B,D
    if (type === "PICK") {
      const raw = (parts[2] || "").split(";").map(o => o.trim()).filter(Boolean);
      const options = raw.map(o => o.replace(/^[A-Za-z]\)\s*/, ""));
      const letters = options.map((o, k) => String.fromCharCode(65 + k));
      const picked = [...new Set((parts[3] || "").toUpperCase().split(/[\s,]+/).filter(Boolean))];
      if (!parts[1] || options.length < 3 || picked.length < 2) {
        errors.push("Line " + n + ": PICK | question | A) ... ; B) ... ; C) ... ; D) ... ; E) ... | B,D");
        return;
      }
      if (picked.length > 5 || options.length > 10 || options.length <= picked.length) {
        errors.push("Line " + n + ": PICK needs 2–5 correct letters and more choices than that (at most 10).");
        return;
      }
      if (picked.some(l => !letters.includes(l))) {
        errors.push("Line " + n + ": answer letters must be from " + letters.join(", "));
        return;
      }
      if (!note) note = "Choose " + PICK_WORDS[picked.length] + " letters, A–" + letters[letters.length - 1] + ".";
      push({ type: "MCQ", pick: picked.length, text: parts[1], options, answer: picked.sort().join(",") });
      return;
    }

    if (!TYPES[type]) {
      errors.push("Line " + n + ": start with NOTE, TITLE, HEAD, TABLE, ROW, TFNG, YNNG, MCQ, PICK, MATCH, GAP, WHERE or WHY.");
      return;
    }

    if (type === "MCQ" || type === "MATCH") {
      const raw = (parts[2] || "").split(";").map(o => o.trim()).filter(Boolean);
      const roman = type === "MATCH" && /^i\)/i.test(raw[0] || "");
      const q = {
        type,
        text: parts[1],
        labels: type === "MATCH" ? (roman ? "roman" : "letters") : undefined,
        options: raw.map(o => o.replace(/^[A-Za-z]{1,4}\)\s*/, ""))
      };

      const answer = (parts[3] || "").trim();
      const valid = labelsOf(q);
      const found = valid.find(v => v.toLowerCase() === answer.toLowerCase());

      if (!parts[1] || q.options.length < 2 || !answer) {
        errors.push("Line " + n + ": " + type + " | question | A) ... ; B) ... | B");
        return;
      }
      if (q.options.length > TYPES[type].maxOptions) {
        errors.push("Line " + n + ": at most " + TYPES[type].maxOptions + " options.");
        return;
      }
      if (!found) {
        errors.push("Line " + n + ": answer must be one of " + valid.join(", "));
        return;
      }

      q.answer = found;
      if (!q.labels) delete q.labels;
      push(q);
      return;
    }

    const answer = (type === "GAP" && parts.length > 3 ? parts[parts.length - 1] : (parts[2] || "")).trim();

    if (!parts[1] && !(type === "GAP" && parts.length > 3) || !answer) {
      errors.push("Line " + n + ": " + type + " | question | answer");
      return;
    }

    if (type !== "GAP") {
      const upper = answer.toUpperCase();
      if (!TYPES[type].choices.includes(upper)) {
        errors.push("Line " + n + ": answer must be " + TYPES[type].choices.join(" / "));
        return;
      }
      push({ type, text: parts[1], answer: upper });
      return;
    }

    // a table row with columns: GAP | cell | cell ______ | cell | answer (the answer is the last part)
    if (parts.length > 3) {
      const cells = line.split("|").slice(1);
      const ans = cells.pop().trim();
      push({ type, text: cells.map(c => c.trim()).join(" | "), answer: ans });
      return;
    }
    push({ type, text: parts[1], answer });
  });

  if (rows.length || table) errors.push("ROW and TABLE lines must come before a GAP question.");
  return { questions, errors };
}

function normalise(value) {
  return String(value || "").toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();
}
// Gap answers: "1,000" = "1000", "10 am" = "10am", and words in brackets
// are optional: "(the) station" accepts "station" and "the station"
function gapVariants(answer) {
  const out = [];
  String(answer).split("/").forEach(a => {
    out.push(a, a.replace(/\([^)]*\)/g, " "));
  });
  return out.map(normalise).filter(Boolean);
}
function gapMatch(answer, given) {
  const g = normalise(given);
  if (!g) return false;
  const tight = x => x.replace(/ /g, "");
  return gapVariants(answer).some(a => a === g || tight(a) === tight(g));
}

function isCorrect(q, given) {
  if (given === undefined || given === null || given === "") return false;
  if (q.answer === undefined || q.answer === null || q.answer === "") return false;

  if (q.type === "GAP") {
    return gapMatch(q.answer, given);
  }

  // Choose 2–5 letters: every question of the set shares the key "A,C,E",
  // so each right letter counts, in any order
  if (q.type === "MCQ" && String(q.answer).includes(",")) {
    return String(q.answer).toLowerCase().split(",").includes(String(given).toLowerCase());
  }

  return String(given).toLowerCase() === String(q.answer).toLowerCase();
}

function mark(item, answers) {
  const questions = allQuestions(item);
  const correct = questions.filter((q, i) => isCorrect(q, answers[i])).length;
  return { correct, total: questions.length };
}

function sectionScores(item, answers) {
  const starts = sectionStarts(item);
  return sectionsOf(item).map((s, k) => {
    const qs = s.questions || [];
    const correct = qs.filter((q, j) => isCorrect(q, answers[starts[k] + j])).length;
    return { correct, total: qs.length };
  });
}

// ---------- Academic / General Training ----------
const MODULES = { academic: "Academic", general: "General Training" };
const TEST_TYPES = {
  academic: "Academic",
  general: "General Training",
  both: "Academic + General Training"
};

// The student's test type (set at registration, or by Admin for the batch)
let viewerModule = "";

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

// Which students may take a test. Old tests (no type) are for everyone.
function testFits(item, module) {
  const type = item && item.module;
  if (!module || !type || type === "both") return true;
  return type === module;
}

// Which band table to use for a test
function bandModuleFor(item) {
  const type = item && item.module;
  if (type === "general" || type === "academic") return type;
  return viewerModule === "general" ? "general" : "academic";
}

// Official band tables (40 questions); shorter tests are scaled.
const BAND_TABLES = {
  academic: [
    [39, 9], [37, 8.5], [35, 8], [33, 7.5], [30, 7], [27, 6.5],
    [23, 6], [19, 5.5], [15, 5], [13, 4.5], [10, 4], [8, 3.5],
    [6, 3], [4, 2.5]
  ],
  general: [
    [40, 9], [39, 8.5], [37, 8], [36, 7.5], [34, 7], [32, 6.5],
    [30, 6], [27, 5.5], [23, 5], [19, 4.5], [15, 4], [12, 3.5],
    [9, 3], [6, 2.5]
  ]
};

function bandEstimate(correct, total, module = "academic") {
  if (!total) return null;
  const raw = Math.round((correct / total) * 40);
  const table = BAND_TABLES[module] || BAND_TABLES.academic;
  const row = table.find(([min]) => raw >= min);
  return row ? row[1] : 2;
}

function readAttempt(attempt) {
  try {
    const data = JSON.parse(attempt.answerText || "{}");
    return {
      answers: data.answers || {},
      pending: data.correct === null,
      correct: Number(data.correct) || 0,
      total: Number(data.total) || 0
    };
  } catch (error) {
    return { answers: {}, correct: 0, total: 0 };
  }
}

function answerLabel(q, value) {
  if (value === undefined || value === null || value === "") return "(no answer)";
  if (q.type === "MCQ" || q.type === "MATCH") {
    const k = labelsOf(q).findIndex(l => l.toLowerCase() === String(value).toLowerCase());
    return k >= 0 ? labelsOf(q)[k] + (onlyLetters(q) ? "" : ") " + q.options[k]) : String(value);
  }
  return String(value);
}

function correctLabel(q) {
  if (q.answer === undefined || q.answer === null || q.answer === "") return "–";
  if (q.type === "MCQ" && String(q.answer).includes(",")) {
    return String(q.answer).split(",").map(a => answerLabel(q, a)).join("  and  ") + "  (any order)";
  }
  return q.type === "GAP"
    ? q.answer.split("/").join(" or ")
    : answerLabel(q, q.answer);
}

function sameOptions(a, b) {
  return a && b && a.type === b.type && a.labels === b.labels &&
    JSON.stringify(a.options) === JSON.stringify(b.options);
}

// =====================================
// STUDENT: LIST
// =====================================

function bandColour(band) {
  if (band === null || band === undefined) return ["#EEF1F7", "#45506A"];
  if (band >= 7) return ["#E3F7EC", "#13794F"];
  if (band >= 5.5) return ["#E6EEFF", "#1746A2"];
  if (band >= 4.5) return ["#FFF1D6", "#9A6A00"];
  return ["#FDE8E8", "#B42318"];
}

function bestOf(attempts, item) {
  return attempts.reduce((best, a) => {
    const d = readAttempt(a);
    const band = bandEstimate(d.correct, d.total, bandModuleFor(item));
    return !best || band > best.band ? { band, correct: d.correct, total: d.total } : best;
  }, null);
}

async function renderStudentReading() {
  stopTimer();

  const content = $("pageContent");
  if (!content) return;
  content.innerHTML = "";

  const page = add(content, "div", "", "padding:4px 2px 20px");

  // ---------- Hero ----------
  const hero = add(page, "div", "", LOOK.hero);
  add(hero, "div", "", LOOK.glow);

  const heroTop = add(hero, "div", "",
    "position:relative;display:flex;justify-content:space-between;align-items:flex-start;gap:10px");
  const heroText = add(heroTop, "div");
  const heroEyebrow = add(heroText, "p", "IELTS · READING",
    "margin:0;font-size:11px;letter-spacing:2px;color:" + LOOK.eyebrow + ";font-weight:bold");
  heroTitle(add(heroText, "h2", "", "margin:8px 0 6px;font-size:23px;color:white"), "book", "Reading Practice");
  add(heroText, "p", "Real exam format. Instant score and band.",
    "margin:0;font-size:13px;color:" + LOOK.sub);

  const refresh = add(heroTop, "button", "",
    "flex:none;width:40px;height:40px;border-radius:50%;border:1px solid #FFFFFF33;" +
    "background:#FFFFFF14;color:white;font-size:18px");
  refresh.type = "button";
  iconOnly(refresh, "refresh", "Refresh");
  refresh.style.display = "grid";
  refresh.style.placeItems = "center";

  const stats = add(hero, "div", "",
    "position:relative;display:grid;grid-template-columns:repeat(3,1fr);gap:8px;margin-top:16px");

  function stat(labelText) {
    const box = add(stats, "div", "",
      "padding:10px 6px;border-radius:12px;background:#FFFFFF12;text-align:center;" +
      "border:1px solid #FFFFFF1A");
    const value = add(box, "div", "–", "font-size:20px;font-weight:bold;color:white");
    add(box, "div", labelText, "font-size:12px;color:#C5CBF0;margin-top:2px");
    return value;
  }

  const statDone = stat("Tests done");
  const statBest = stat("Best band");
  const statAvg = stat("Average band");
  statBest.style.color = "#FFC2CB";

  // ---------- Tabs ----------
  const tabBar = add(page, "div", "",
    "display:flex;gap:4px;margin:16px 0 12px;padding:4px;border-radius:14px;background:#EEF1F7");
  const body = add(page, "div", "Loading...");

  const TAB_KEY = "ea-reading-tab";
  let tab = storageGet(TAB_KEY) || "full";
  let data = null;

  const tabs = [
    ["full", "Full Tests", "trophy"],
    ["single", "Passages", "file"],
    ["results", "Results", "bars"]
  ].map(([id, text, ic]) => {
    const b = add(tabBar, "button", text);
    b.type = "button";
    b.addEventListener("click", () => {
      tab = id;
      storageSet(TAB_KEY, id);
      drawTab();
    });
    return [b, id, text, ic];
  });

  function drawTab() {
    tabs.forEach(([b, id, text, ic]) => {
      const on = id === tab;
      const n = data ? data.counts[id] : "";
      withIcon(b, ic, text + (n !== "" ? " " + n : ""), { size: 15 });
      b.style.cssText =
        "flex:1;padding:10px 4px;border:0;border-radius:10px;font-size:13px;gap:5px;" +
        (on ? LOOK.tabOn : LOOK.tabOff);
    });

    if (!data) return;
    body.innerHTML = "";

    if (tab === "results") {
      if (!data.mine.length) {
        emptyCard(body, {
          icon: "bars", title: "No results yet",
          text: "Finish a test and your score, band and answers will show here.",
          button: "Start a test",
          onClick: () => {
            tab = data.full.length || !data.single.length ? "full" : "single";
            storageSet(TAB_KEY, tab);
            drawTab();
          }
        });
        return;
      }
      data.mine.forEach(a => body.appendChild(resultCard(a, data.map.get(a.practiceId), "student")));
      return;
    }

    const group = tab === "full" ? data.full : data.single;

    if (!group.length) {
      const other = tab === "full" ? "single" : "full";
      const hasOther = data[other].length > 0;
      emptyCard(body, {
        icon: tab === "full" ? "award" : "book",
        title: tab === "full" ? "No full tests yet" : "No practice passages yet",
        text: hasOther
          ? "Your teachers will add more soon. You can practise with the " +
            (other === "full" ? "full tests" : "passages") + " now."
          : "Your teachers will add new tests soon. Check again later.",
        button: hasOther ? (other === "full" ? "See full tests" : "See passages") : "Check again",
        onClick: () => {
          if (hasOther) {
            tab = other;
            storageSet(TAB_KEY, tab);
            drawTab();
          } else {
            load();
          }
        }
      });
      return;
    }

    group.forEach(item => body.appendChild(
      tab === "full" ? fullTestCard(item, data.mine, data.me) : passageCard(item, data.mine, data.me)
    ));
  }

  async function load() {
    body.textContent = "Loading...";

    try {
      const me = await loadProfile();
      const module = await myModule(me);
      viewerModule = module;
      heroEyebrow.textContent = module
        ? "IELTS " + MODULES[module].toUpperCase() + " · READING"
        : "IELTS · READING";

      // walk-ins may read only the skill they bought (the server checks it)
      const walkInSkill = walkInOn() ? [where("skill", "==", "reading")] : [];
      const queries = [
        fetchList(query(collection(db, "practiceItems"),
          where("batchIds", "array-contains", "ALL"), ...walkInSkill))
      ];

      if (me.batchId) {
        queries.push(fetchList(query(collection(db, "practiceItems"),
          where("batchIds", "array-contains", me.batchId), ...walkInSkill)));
      }

      const [itemLists, attempts] = await Promise.all([
        Promise.all(queries),
        fetchList(query(collection(db, "practiceAttempts"),
          where("studentId", "==", me.uid)))
      ]);
      walkInBanner(me, "reading");   // walk-ins: tests left of the package

      const map = new Map();
      itemLists.flat().forEach(item => {
        if (item.skill === "reading" && !walkInHides(item)) map.set(item.id, item);   // walk-in: Cambridge may be hidden
      });

      const items = await serialSort([...map.values()], "reading");   // admin's order (ea-order.js)

      const mine = attempts
        .filter(a => a.skill === "reading")
        .sort((a, b) => toMillis(b.submittedAt) - toMillis(a.submittedAt));

      // correct answers open only for tests already done
      await prepareStudent(items, mine, mark);

      const mineItems = items.filter(item => testFits(item, module));
      const full = mineItems.filter(isFullTest);
      const single = mineItems.filter(i => !isFullTest(i));

      data = {
        me, map, mine, full, single,
        counts: { full: full.length, single: single.length, results: mine.length }
      };

      // Stats
      const bands = mine.map(a => {
        const d = readAttempt(a);
        return bandEstimate(d.correct, d.total, bandModuleFor(map.get(a.practiceId)));
      }).filter(b => b !== null);

      statDone.textContent = String(mine.length);
      statBest.textContent = bands.length ? String(Math.max(...bands)) : "–";
      statAvg.textContent = bands.length
        ? String(Math.round(bands.reduce((s, b) => s + b, 0) / bands.length * 2) / 2)
        : "–";

      if (tab === "full" && !full.length && single.length) tab = "single";
      drawTab();

    } catch (error) {
      console.error("Student reading error:", error);
      body.textContent = "Unable to load: " + error.message;
    }
  }

  refresh.addEventListener("click", load);
  drawTab();
  await load();
}

function bandPill(parent, best, dark) {
  if (!best) {
    return add(parent, "span", "NEW",
      "flex:none;align-self:flex-start;padding:5px 10px;border-radius:20px;font-size:12px;font-weight:bold;" +
      "letter-spacing:1px;" + (dark ? "background:#fff;color:#283593" : "background:#ECEEFB;color:#283593"));
  }
  const [bg, fg] = bandColour(best.band);
  const pill = add(parent, "div", "",
    "flex:none;align-self:flex-start;text-align:center;padding:6px 10px;border-radius:12px;" +
    (dark ? "background:#FFFFFF14;border:1px solid #FFFFFF26" : "background:" + bg));
  add(pill, "div", "BEST", "font-size:9px;letter-spacing:1px;font-weight:bold;color:" +
    (dark ? "#C5CBF0" : fg));
  add(pill, "div", String(best.band), "font-size:20px;font-weight:bold;line-height:1.1;color:" +
    (dark ? "#fff" : fg));
  return pill;
}

function fullTestCard(item, mine, me) {
  const total = allQuestions(item).length;
  const done = mine.filter(a => a.practiceId === item.id);
  const best = bestOf(done, item);

  const card = document.createElement("div");
  card.style.cssText = LOOK.fullCard;
  card.setAttribute("data-ea-nodark", "");

  const top = add(card, "div", "", "display:flex;justify-content:space-between;gap:10px");
  const left = add(top, "div", "", "min-width:0");
  add(left, "p", "FULL TEST · " + sectionsOf(item).length + " PASSAGES" +
    (item.module === "general" ? " · GT" : item.module === "academic" ? " · ACADEMIC" : ""),
    "margin:0;font-size:11px;letter-spacing:1.5px;color:" + LOOK.eyebrow + ";font-weight:bold");
  add(left, "h3", item.title || "Reading test",
    "margin:6px 0 0;font-size:19px;line-height:1.3;color:white");
  bandPill(top, best, true);

  metaRow(card, [
    ["clock", minutesOf(item) + " min"],
    ["list", total + " questions"],
    done.length && ["repeat", done.length + "×"]
  ], "margin:10px 0 12px;color:#D5DAF5");

  const list = add(card, "div", "",
    "padding:10px 12px;border-radius:12px;background:#FFFFFF0D;border:1px solid #FFFFFF14");
  sectionsOf(item).forEach((s, k) => {
    const row = add(list, "div", "",
      "display:flex;gap:10px;align-items:center;padding:5px 0;font-size:14px");
    add(row, "span", String(k + 1),
      "flex:none;display:inline-grid;place-items:center;width:22px;height:22px;border-radius:50%;" +
      LOOK.num + ";font-weight:bold;font-size:12px");
    add(row, "span", s.title || "Passage " + (k + 1),
      "color:#E6EAF3;white-space:nowrap;overflow:hidden;text-overflow:ellipsis");
  });

  const start = add(card, "button", "", LOOK.whiteBtn);
  startLabel(start, done.length, "Start test");
  start.type = "button";
  start.addEventListener("click", () => renderTest(item, me));

  return card;
}

function passageCard(item, mine, me) {
  const total = allQuestions(item).length;
  const done = mine.filter(a => a.practiceId === item.id);
  const best = bestOf(done, item);
  const passage = sectionsOf(item)[0].passage || "";

  const card = document.createElement("div");
  card.style.cssText = LOOK.card;

  const top = add(card, "div", "", "display:flex;gap:12px;align-items:flex-start");
  iconTile(top, "book");
  const text = add(top, "div", "", "flex:1;min-width:0");
  add(text, "h3", item.title || "Reading passage",
    "margin:0 0 4px;font-size:16px;line-height:1.35;color:" + LOOK.ink);
  metaRow(text, [
    item.module === "general" ? ["file", "GT"] : item.module === "academic" ? ["file", "Academic"] : null,
    ["clock", minutesOf(item) + " min"],
    ["list", total + " questions"],
    done.length && ["repeat", done.length + "×"]
  ], "font-size:12px;gap:4px 12px;color:" + LOOK.muted);
  bandPill(top, best, false);

  add(card, "p", passage,
    "margin:12px 0 0;font-size:13px;line-height:1.6;color:#5A6680;" +
    "display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical;overflow:hidden");

  const start = add(card, "button", "", LOOK.btn(done.length));
  startLabel(start, done.length, "Start practice");
  start.type = "button";
  start.addEventListener("click", () => renderTest(item, me));

  return card;
}

// =====================================
// STUDENT: TEST SCREEN
// =====================================

// =====================================
// EXAM START SCREEN (real-exam style rules before the clock starts)
// =====================================

function examIntro(options) {
  stopTimer();
  const content = $("pageContent");
  content.innerHTML = "";
  window.scrollTo(0, 0);

  const wrap = add(content, "div", "", "padding:5px 2px 20px");

  const back = add(wrap, "button", "← Back", GREY_BTN);
  back.type = "button";
  back.addEventListener("click", options.onBack);

  const { start, agree } = premiumIntro(wrap, options);
  start.addEventListener("click", () => {
    if (!agree.checked) return;
    options.onStart();
  });
}

// Test limits (quota.js): a new test opens only if the student has tests left
async function renderTest(item, me) {
  if (!(await practiceAllowed(me, "reading", item))) return;
  return renderTestNow(item, me);
}
function renderTestNow(item, me) {
  mockHooks = null;
  const sections = sectionsOf(item);
  const questions = allQuestions(item);
  const startKey = "ea-reading-" + me.uid + "-" + item.id + "-start";
  const limit = minutesOf(item) * 60;
  const startedAt = Number(storageGet(startKey)) || 0;

  // Test already running (student left and came back): no start screen
  if (startedAt && Date.now() - startedAt < limit * 1000 + 6 * 3600 * 1000) {
    runTest(item, me);
    return;
  }

  examIntro({
    eyebrow: "IELTS READING",
    title: item.title || "Reading test",
    facts: [
      ["clock", minutesOf(item) + " minutes"],
      ["file", sections.length + (sections.length > 1 ? " passages" : " passage")],
      ["list", questions.length + " questions"]
    ],
    rules: [
      ["clock", "The timer starts when you tap Start. You have " + minutesOf(item) +
        " minutes for the whole test – there is no extra time.", false],
      ["file", sections.length > 1
        ? "You can answer the passages in any order. Use the P1–P" + sections.length + " buttons."
        : "Read the passage, then answer the questions.", false],
      ["pen", "Type your answers. You can copy words from the questions and paste them into the answer boxes. Spelling counts.", false],
      ["stop", "Leaving this page does NOT stop the timer.", true],
      ["done", "The test is submitted automatically when the time is up.", false]
    ],
    icon: "book",
    startText: "Start test",
    onBack: renderStudentReading,
    onStart: () => {
      storageSet(startKey, String(Date.now()));
      runTest(item, me);
    }
  });
}

function runTest(item, me) {
  // Admin "Student preview": drawn in its own screen, nothing is saved or handed in
  const pv = previewRun;
  previewRun = null;
  const mem = {};
  const sGet = pv ? k => (k in mem ? mem[k] : null) : storageGet;
  const sSet = pv ? (k, v) => { mem[k] = v; } : storageSet;
  let ex = null;   // full-screen exam layout (ea-testkit.js)
  const toTop = () => { if (ex) ex.top(); else if (pv) pv.scroller.scrollTop = 0; else window.scrollTo(0, 0); };
  stopTimer();

  const content = pv ? pv.box : $("pageContent");
  content.innerHTML = "";
  toTop();

  const sections = sectionsOf(item);
  const starts = sectionStarts(item);
  const questions = allQuestions(item);
  const hooks = pv ? null : mockHooks;
  const draftKey = (pv ? "ea-preview-" : hooks ? "ea-mock-" : "ea-reading-") + me.uid + "-" + item.id;
  const fullTest = sections.length === MAX_SECTIONS;
  const limit = minutesOf(item) * 60;

  // The clock keeps running if the student leaves and comes back
  const startKey = draftKey + "-start";
  let startedAt = Number(sGet(startKey)) || 0;
  if (!startedAt || Date.now() - startedAt > limit * 1000 + 6 * 3600 * 1000) {
    startedAt = Date.now();
    sSet(startKey, String(startedAt));
  }
  let submitting = false;

  let answers = {};
  try { answers = JSON.parse(sGet(draftKey) || "{}"); } catch (e) { answers = {}; }

  // "All questions" sheet and "Review later" flags (ea-testkit.js).
  // Kept on this phone only, for this test; removed when it is handed in.
  const kit = window.eaTestKit ? window.eaTestKit.create({
    key: draftKey + "-" + startedAt,
    total: questions.length,
    labels: sections.map((s, k) => ({ name: "Passage " + (k + 1), from: starts[k],
      to: starts[k] + (s.questions || []).length - 1 })),
    isAnswered: i => answers[i] !== undefined && answers[i] !== "",
    go: i => goTo(i)
  }) : null;
  // Highlight words in the passage, like the computer IELTS
  const marker = window.eaTestKit ? window.eaTestKit.highlighter(draftKey + "-" + startedAt) : null;

  const wrap = add(content, "div", "", "padding:5px");

  const back = add(wrap, "button", pv ? "✕ Close preview" : hooks ? "← Back to Mock Test" : "← Back to Reading", GREY_BTN);
  back.type = "button";
  back.addEventListener("click", async () => {
    if (pv) { stopTimer(); if (kit) kit.clear(); if (marker) { marker.clear(); marker.stop(); } pv.close(); return; }
    if (!(await eaConfirm("Leave the test? The timer keeps running."))) return;
    stopTimer();
    if (hooks) hooks.onBack();
    else renderStudentReading();
  });

  // Sticky bar
  const bar = add(wrap, "div", "",
    "position:sticky;top:0;z-index:5;background:#111A30;color:white;" +
    "padding:10px 12px;border-radius:12px;margin:14px 0 10px");
  bar.className = "ea-read-bar";

  const barTop = add(bar, "div", "",
    "display:flex;justify-content:space-between;align-items:center;gap:10px");
  const timerText = add(barTop, "strong", "⏱ " + fmtTime(limit), "font-size:18px");
  const doneBtn = add(barTop, "button", "");
  doneBtn.type = "button";
  doneBtn.className = "ea-allq";
  doneBtn.setAttribute("aria-label", "All questions");
  add(doneBtn, "span", "⊞", "font-size:15px;line-height:1;color:white");
  const doneText = add(doneBtn, "span", "", "font-weight:bold;font-size:14px");
  doneBtn.addEventListener("click", () => { if (kit) kit.openGrid(); });

  // Section pills (full tests only)
  const pills = add(bar, "div", "",
    "display:" + (sections.length > 1 ? "flex" : "none") + ";gap:6px;margin-top:8px");

  // Passage / Questions toggle
  const toggle = add(bar, "div", "",
    "display:flex;gap:6px;margin-top:8px;background:#FFFFFF14;" +
    "border-radius:9px;padding:3px");
  const tabP = add(toggle, "button", "📄 Passage");
  const tabQ = add(toggle, "button", "✏️ Questions");
  tabP.type = "button";
  tabQ.type = "button";

  const body = add(wrap, "div");

  // Whole screen for the test: thin bar on top, numbers at the bottom
  if (window.eaTestKit && window.eaTestKit.exam) {
    ex = window.eaTestKit.exam(wrap, { bar, barTop, back, pills, body, toggle, kit, preview: !!pv,
      part: () => current, go: i => goTo(i), submit: () => submitTest(false) });
  }

  // Laptop / tablet: passage and questions side by side
  // A phone turned sideways, or in desktop mode, also gets the two parts
  const wideScreen = window.matchMedia(
    "(min-width: 960px), (orientation: landscape) and (min-width: 640px) and (max-height: 560px)");
  wideScreen.addEventListener("change", () => { if (body.isConnected) draw(); });

  let current = 0;
  let view = "p";

  const pillButtons = sections.map((s, k) => {
    const b = add(pills, "button", "Passage " + (k + 1));
    b.type = "button";
    b.addEventListener("click", () => {
      current = k;
      view = "p";
      draw();
    });
    return b;
  });

  tabP.addEventListener("click", () => { view = "p"; draw(); });
  tabQ.addEventListener("click", () => { view = "q"; draw(); });

  function answeredIn(k) {
    const qs = sections[k].questions || [];
    return qs.filter((q, j) => {
      const v = answers[starts[k] + j];
      return v !== undefined && v !== "";
    }).length;
  }

  function updateBar() {
    const count = questions.filter((q, i) =>
      answers[i] !== undefined && answers[i] !== "").length;
    doneText.textContent = count + " / " + questions.length + (ex ? "" : " answered") +
      (kit && kit.count() ? " · ⚑" + kit.count() : "");
    doneText.style.color = count === questions.length ? "#7CE0A8" : "#FFD27A";

    pillButtons.forEach((b, k) => {
      const on = k === current;
      const n = answeredIn(k);
      const all = (sections[k].questions || []).length;
      b.textContent = "P" + (k + 1) + "  " + n + "/" + all;
      b.style.cssText =
        "flex:1;padding:8px 4px;border-radius:8px;font-size:12px;font-weight:bold;" +
        (on ? "background:#C9A45C;color:#111A30;border:0"
            : "background:transparent;color:white;border:1px solid #FFFFFF44");
    });

    const on = "flex:1;padding:8px;border:0;border-radius:7px;font-weight:bold;" +
      "background:white;color:#111A30";
    const off = "flex:1;padding:8px;border:0;border-radius:7px;" +
      "background:transparent;color:#D0D7E7";
    tabP.style.cssText = view === "p" ? on : off;
    tabQ.style.cssText = view === "q" ? on : off;
    if (ex) ex.update();
  }

  // Open the part that holds question i and scroll to it
  function goTo(i) {
    let k = sections.findIndex((s, n) => i >= starts[n] && i < starts[n] + (s.questions || []).length);
    if (k < 0) k = 0;
    current = k;
    view = "q";
    draw();
    if (kit) kit.show(body, i);
  }

  function save(i, value) {
    answers[i] = value;
    if (kit) kit.seen(i);
    sSet(draftKey, JSON.stringify(answers));
    updateBar();
  }

  function draw() {
    body.innerHTML = "";
    toTop();
    updateBar();

    const s = sections[current];
    const qs = s.questions || [];
    const first = starts[current];

    const split = wideScreen.matches;
    toggle.style.display = split ? "none" : "flex";
    if (ex) ex.split(split);
    let pBox = body;
    let qBox = body;
    if (split) {
      const grid = add(body, "div");
      grid.className = "ea-split";
      pBox = add(grid, "div");
      pBox.className = "ea-split-left";
      qBox = add(grid, "div");
    }

    if (view === "p" || split) {
      if (!ex && sections.length > 1 && !questions.some((q, i) =>
          answers[i] !== undefined && answers[i] !== "")) {
        add(pBox, "p",
          "💡 You can start with any passage – tap P1, P2 or P3 above. " +
          "One timer runs for the whole test and it is submitted automatically when time is up.",
          "margin:0 0 10px;padding:10px 12px;border-radius:10px;" +
          "background:#FFF6E3;color:#7A5A12;font-size:13px;line-height:1.5");
      }

      const pCard = add(pBox, "div", "", CARD);

      if (sections.length > 1) {
        add(pCard, "p", "READING PASSAGE " + (current + 1),
          "margin:0 0 4px;font-size:11px;letter-spacing:1.5px;color:#B18A42;font-weight:bold");
      }
      add(pCard, "h3", s.title || item.title || "Reading passage", "margin:0 0 6px");
      add(pCard, "p",
        "Questions " + (first + 1) + "–" + (first + qs.length),
        MUTED + ";margin:0 0 12px");

      paragraphsOf(s.passage).forEach(({ label, text, kind }, i) => {
        const p = add(pCard, "p", "", "line-height:1.8;margin:0 0 14px;font-size:15px" +
          (kind === "subtitle" ? ";font-style:italic;font-weight:bold;text-align:center;margin-bottom:6px" :
           kind === "intro" ? ";font-style:italic;color:#4A5670" : ""));
        p.dataset.hl = current + "-" + i;
        if (label) add(p, "strong", label + "  ", "color:#B18A42");
        p.appendChild(document.createTextNode(text));
      });
      if (marker) marker.apply(pCard);

      if (!split) {
        const go = add(body, "button", "Go to questions " + (first + 1) + "–" +
          (first + qs.length) + " →", BTN);
        go.type = "button";
        go.style.width = "100%";
        go.addEventListener("click", () => { view = "q"; draw(); });
        return;
      }
    }

    // Questions – laid out like an exam paper
    const paper = add(qBox, "div", "",
      "background:#fff;border:1px solid #E1E6EF;border-radius:12px;" +
      "padding:6px 16px 16px;color:#17233B");

    let lastType = null;
    let lastMatch = null;
    let groupTable = false;   // this Fill in the blank group shows as a table
    let formTable = null;

    // One row of a form table. "Label: text ______" -> label | text with the box.
    // More columns: split with |, e.g. "US | Made using old ______ | Leisure".
    // An info row with | at the top of the table is the heading row.
    const cellsOf = text => {
      const raw = String(text || "");
      if (raw.includes("|")) return raw.split("|").map(s => s.trim());
      const cut = raw.indexOf(":");
      return cut > 0 ? [raw.slice(0, cut + 1).trim(), raw.slice(cut + 1).trim()] : [raw.trim()];
    };
    const formRow = (table, text, i) => {
      const cols = Number(table.dataset.cols) || 2;
      const raw = String(text || "");
      const piped = raw.includes("|");
      const head = i === null && piped && !table.rows.length;
      const cells = cellsOf(raw);
      const tr = add(table, "tr");
      const wide = cols >= 3;   // 3 or more columns: smaller text, so it fits a phone
      const cell = "border:1px solid #C9D1E0;padding:" + (wide ? "7px 6px" : "8px 9px") +
        ";vertical-align:middle;line-height:1.7;font-size:" + (wide ? "14px" : "15px") +
        ";color:#17233B;overflow-wrap:break-word";
      const tds = cells.map((c, k) => {
        const td = add(tr, head ? "th" : "td", "", cell + (head
          ? ";background:#EEF2FA;font-weight:bold;text-align:left;line-height:1.5"
          : k === 0 && cells.length > 1 ? ";background:#F7F9FC;color:#3A4560" : ""));
        if (k === 0 && cells.length > 1 && !piped && cols === 2) td.style.width = "42%";
        if (k === 0 && wide && tr === table.rows[0]) td.style.width = "24%";
        if (k === cells.length - 1 && cells.length < cols) td.colSpan = cols - k;
        return td;
      });
      if (i === null) {
        cells.forEach((c, k) => { tds[k].textContent = c; });
        return;
      }
      tr.dataset.q = String(i);
      // the cell with ______ gets the answer box (or the last cell)
      let at = cells.findIndex(c => /_{3,}/.test(c));
      if (at < 0) at = cells.length - 1;
      cells.forEach((c, k) => { if (k !== at) tds[k].textContent = c; });
      const right = tds[at];
      const input = document.createElement("input");
      input.type = "text";
      input.autocomplete = "off";
      input.autocapitalize = "off";
      input.spellcheck = false;
      input.setAttribute("autocorrect", "off");
      input.setAttribute("data-answer", "1");
      input.value = answers[i] || "";
      input.setAttribute("aria-label", "Answer " + (i + 1));
      input.className = "ea-cell-ans";   // a neat box that fits the table
      const boxWidth = wide ? "width:calc(100% - 32px);min-width:64px" : "width:110px;max-width:calc(100% - 34px)";
      input.style.cssText =
        boxWidth + ";height:34px;box-sizing:border-box;padding:4px 8px;" +
        "margin:2px 3px;font-size:15px;border:1.5px solid #B9C3DA;border-radius:8px;background:#fff;" +
        "color:#1746a2;font-weight:bold;vertical-align:middle;outline:none";
      input.addEventListener("input", () => save(i, input.value.trim()));
      // the answer box sits inside the sentence, with the question number in it
      const num = () => {
        const box = document.createElement("span");
        box.className = "ea-qbox";
        const b = document.createElement("b");
        b.textContent = String(i + 1);
        box.appendChild(b);
        box.appendChild(input);
        right.appendChild(box);
        // small flag next to the box (hidden on the full-screen test: Review is in the number bar)
        if (kit) right.appendChild(kit.flagButton(i, true));
      };
      const parts = cells[at].split(/_{3,}/);
      if (parts.length > 1) {
        if (parts[0].trim()) right.appendChild(document.createTextNode(parts[0].trim() + " "));
        num();
        const after = parts.slice(1).join(" ").trim();
        if (after) right.appendChild(document.createTextNode(" " + after));
      } else {
        if (cells[at]) right.appendChild(document.createTextNode(cells[at] + " "));
        num();
      }
    };

    qs.forEach((q, j) => {
      const i = first + j;

      if (q.type !== lastType || q.instruction) {
        // A group runs until the type changes or new instructions start
        let end = j;
        while (qs[end + 1] && qs[end + 1].type === q.type && !qs[end + 1].instruction) end++;

        add(paper, "h3", end > j
          ? "Questions " + (i + 1) + "–" + (first + end + 1)
          : "Question " + (i + 1),
          "margin:20px 0 8px;font-size:18px;color:#111A30");

        add(paper, "p", q.instruction || DEFAULT_INSTRUCTIONS[q.type],
          "margin:0 0 12px;font-size:15px;line-height:1.6;font-style:italic;" +
          "color:#3A4560;white-space:pre-wrap");

        lastType = q.type;
        groupTable = q.type === "GAP" && !!q.table;
        formTable = null;
      }

      // Map, plan or diagram for this group
      if (q.image) showChart(add(paper, "div", "", "margin:0 0 12px"), q.image, "picture");

      // Matching: show the list of choices once per group
      if (q.type === "MATCH" && !onlyLetters(q) && !sameOptions(q, lastMatch)) {
        const box = add(paper, "div", "",
          "padding:12px 14px;margin:4px 0 12px;border:1px solid #CFC4A8;border-radius:8px;" +
          "background:#FFFCF4");
        add(box, "p", q.labels === "roman" ? "List of Headings" : "List of Choices",
          "margin:0 0 8px;font-weight:bold;text-align:center");
        q.options.forEach((o, k) => {
          const row = add(box, "div", "",
            "display:flex;gap:10px;margin:5px 0;line-height:1.5;font-size:15px");
          add(row, "span", labelFor(q, k), "min-width:30px;font-weight:bold");
          add(row, "span", o);
        });
      }
      lastMatch = q.type === "MATCH" ? q : null;

      // Title and sub-headings inside a group (form or notes layout)
      if (q.title) {
        formTable = null;
        add(paper, "p", q.title,
          "margin:10px 0 6px;padding:9px 12px;border:1.5px solid #17233B;border-radius:6px;" +
          "text-align:center;font-weight:bold;font-size:16px;color:#111A30");
      }
      if (q.heading) {
        formTable = null;
        add(paper, "p", q.heading,
          "margin:14px 0 2px;font-weight:bold;font-style:italic;font-size:15px;color:#1746a2");
      }

      // Choose 2–5 letters: one set of ticks answers the whole set
      if (q.pickNext) return;
      if (q.pick) {
        const many = q.pick;
        const word = PICK_WORDS[many] || String(many);
        const set = add(paper, "div", "",
          "display:flex;gap:10px;padding:10px 0;border-top:1px solid #F0F2F6");
        set.dataset.q = String(i);
        add(set, "strong", (i + 1) + "–" + (i + many) + ".",
          "min-width:26px;font-size:15px;line-height:1.7;white-space:nowrap");
        const box = add(set, "div", "", "flex:1;min-width:0");
        for (let k = 1; k < many; k++) add(box, "span", "").dataset.q = String(i + k);  // grid jumps here too
        if (kit) box.appendChild(kit.flagButton(i));
        add(box, "p", q.text, "margin:0 0 4px;font-size:15px;line-height:1.7");
        const hint = add(box, "p", "", "margin:0 0 6px;font-size:13px;font-weight:bold");
        const ticked = () => {
          const out = [];
          for (let k = 0; k < many; k++) if (answers[i + k]) out.push(answers[i + k]);
          return out;
        };
        const ticks = q.options.map((o, k) => {
          const value = labelFor(q, k);
          const b = add(box, "button", "");
          b.type = "button";
          add(b, "span", "");
          add(b, "span", value, "font-weight:bold;min-width:16px");
          add(b, "span", o, "flex:1;text-align:left");
          b.addEventListener("click", () => {
            let now = ticked();
            if (now.includes(value)) now = now.filter(v => v !== value);
            else if (now.length < many) now.push(value);
            else {
              hint.style.color = "#C0392B";
              hint.textContent = "You can tick only " + word + ". Untick one first.";
              return;
            }
            now.sort();
            for (let k = 0; k < many; k++) save(i + k, now[k] || "");
            paintTicks();
          });
          return [b, value];
        });
        function paintTicks() {
          const now = ticked();
          hint.style.color = now.length === many ? "#16865B" : "#1746a2";
          hint.textContent = "Tick " + word + " letters  (" + now.length + " of " + many + " ticked)";
          ticks.forEach(([b, value]) => {
            const on = now.includes(value);
            b.style.cssText =
              "display:flex;gap:10px;align-items:flex-start;width:100%;padding:8px 10px;" +
              "margin:4px 0;border-radius:8px;font-size:14px;line-height:1.5;" +
              (on ? "background:#EAF0FF;color:#17233B;border:1.5px solid #1746a2"
                  : "background:white;color:#17233B;border:1.5px solid #C9D1E0");
            b.firstChild.textContent = on ? "✓" : "";
            b.firstChild.style.cssText =
              "display:inline-grid;place-items:center;flex:none;width:20px;height:20px;" +
              "border-radius:5px;font-size:13px;font-weight:bold;" +
              (on ? "background:#1746a2;color:white;border:1.5px solid #1746a2"
                  : "background:white;border:1.5px solid #9AA6BF");
          });
        }
        paintTicks();
        return;
      }

      // Fill in the blank as a form table, like the paper
      if (q.type === "GAP" && groupTable) {
        if (!formTable) {
          // scrolls sideways on a narrow phone instead of breaking words
          const tw = add(paper, "div");
          tw.className = "ea-tablewrap";
          formTable = add(tw, "table", "", "width:100%;border-collapse:collapse;margin:0");
          // as many columns as the widest row of this group
          let cols = 2;
          for (let k = j; qs[k] && qs[k].type === "GAP" && (k === j || !qs[k].instruction); k++) {
            (qs[k].rows || []).concat(qs[k].text).forEach(t => { cols = Math.max(cols, cellsOf(t).length); });
          }
          formTable.dataset.cols = String(cols);
        }
        (q.rows || []).forEach(r => formRow(formTable, r, null));
        formRow(formTable, q.text, i);
        return;
      }
      // Info rows outside a table show as plain lines
      if (q.type === "GAP" && q.rows && q.rows.length) {
        q.rows.forEach(r => add(paper, "p", r, "margin:8px 0 0;font-size:15px;color:#3A4560"));
      }

      const item = add(paper, "div", "",
        "display:flex;gap:10px;padding:10px 0;border-top:1px solid #F0F2F6");
      add(item, "strong", (i + 1) + ".", "min-width:26px;font-size:15px;line-height:1.7");
      const main = add(item, "div", "", "flex:1;min-width:0");
      item.dataset.q = String(i);
      if (kit) main.appendChild(kit.flagButton(i));   // floats top right, text wraps round it

      // Fill in the blank: the box goes inside the sentence
      if (q.type === "GAP") {
        const line = add(main, "p", "", "margin:0;font-size:15px;line-height:2.1");
        const input = document.createElement("input");
        input.type = "text";
        input.autocomplete = "off";
        input.autocapitalize = "off";
        input.spellcheck = false;
        input.setAttribute("autocorrect", "off");
        input.setAttribute("data-answer", "1");
        input.value = answers[i] || "";
        input.setAttribute("aria-label", "Answer " + (i + 1));
        input.style.cssText =
          "width:130px;max-width:60%;padding:3px 6px;margin:0 3px;font-size:15px;" +
          "border:0;border-bottom:2px solid #1746a2;background:#F3F6FF;" +
          "border-radius:4px 4px 0 0;color:#1746a2;font-weight:bold";
        input.addEventListener("input", () => save(i, input.value.trim()));

        const parts = q.text.split(/_{3,}/);
        if (parts.length > 1) {
          line.appendChild(document.createTextNode(parts[0]));
          line.appendChild(input);
          line.appendChild(document.createTextNode(parts.slice(1).join(" ")));
        } else {
          line.appendChild(document.createTextNode(q.text + " "));
          line.appendChild(input);
        }
        return;
      }

      add(main, "p", q.text, "margin:0 0 8px;font-size:15px;line-height:1.7");

      const buttons = [];

      if (q.type === "MCQ") {
        // A, B, C, D listed under the question
        q.options.forEach((o, k) => {
          const value = labelFor(q, k);
          const b = add(main, "button", "");
          b.type = "button";
          add(b, "span", value, "");
          add(b, "span", o, "flex:1;text-align:left");
          buttons.push([b, value, "row"]);
        });
      } else {
        // TRUE / FALSE / NOT GIVEN, or matching labels, in one compact row
        const row = add(main, "div", "", "display:flex;flex-wrap:wrap;gap:6px");
        const values = q.type === "MATCH" ? labelsOf(q) : TYPES[q.type].choices;
        values.forEach(value => {
          const b = add(row, "button", value);
          b.type = "button";
          buttons.push([b, value, "pill"]);
        });
      }

      function paint() {
        buttons.forEach(([b, value, kind]) => {
          const chosen = String(answers[i]).toLowerCase() === value.toLowerCase();
          const colours = chosen
            ? "background:#1746a2;color:white;border:1.5px solid #1746a2;font-weight:bold"
            : "background:white;color:#17233B;border:1.5px solid #C9D1E0";

          if (kind === "row") {
            b.style.cssText =
              "display:flex;gap:10px;align-items:flex-start;width:100%;padding:8px 10px;" +
              "margin:4px 0;border-radius:8px;font-size:14px;line-height:1.5;" + colours;
            b.firstChild.style.cssText =
              "display:inline-grid;place-items:center;min-width:24px;height:24px;" +
              "border-radius:50%;font-weight:bold;font-size:13px;" +
              (chosen ? "background:white;color:#1746a2" : "background:#EEF1F7;color:#17233B");
          } else {
            b.style.cssText =
              "padding:6px 12px;min-width:40px;border-radius:16px;font-size:13px;" + colours;
          }
        });
      }

      buttons.forEach(([b, value]) => {
        b.addEventListener("click", () => {
          save(i, value);
          paint();
        });
      });

      paint();
    });

    // Bottom navigation
    const nav = add(qBox, "div", "", "display:flex;gap:8px;margin-top:14px");

    if (current < sections.length - 1) {
      const next = add(nav, "button", "Next: Passage " + (current + 2) + " →", BTN);
      next.type = "button";
      next.style.flex = "1";
      next.addEventListener("click", () => {
        current += 1;
        view = "p";
        draw();
      });
    }

    const submit = add(qBox, "button", "✓ Submit test",
      BTN + ";background:#16865B");
    submit.type = "button";
    submit.style.cssText += ";width:100%;margin-top:10px;padding:14px";
    submit.addEventListener("click", () => submitTest(false));
    submitButton = submit;

    message = add(qBox, "p", "", "margin-top:10px;font-size:13px");
  }

  let submitButton = null;
  let message = null;

  async function submitTest(timeUp) {
    if (submitting) return;
    if (pv) {
      // Preview: show what these answers would score, hand nothing in
      let r = null;
      try { r = mark(item, answers); } catch (e) { r = null; }
      if (message) {
        message.style.color = "#16865B";
        message.textContent = "Preview only: nothing was handed in." +
          (r && r.total ? " With these answers: " + r.correct + " / " + r.total + " correct." : "");
      }
      return;
    }
    if (timeUp && window.eaDialogClose) window.eaDialogClose();   // time is up: close an open "Submit anyway?" box

    const unanswered = questions.filter((q, i) =>
      answers[i] === undefined || answers[i] === "").length;

    const flagged = kit ? kit.count() : 0;
    if (!timeUp && (unanswered || flagged) && !(await eaConfirm(
        (unanswered ? unanswered + " question(s) are not answered. " : "") +
        (flagged ? flagged + " question(s) are marked Review later. " : "") +
        "Submit anyway?"))) {
      return;
    }
    if (submitting) return;                                         // submitted while the box was open

    if (hooks) {
      // Mock Test: give the answers back to mock.js
      // answers are not in the paper: mock.js marks after hand-in
      const keyed = hasKeys(item);
      const r = keyed ? mark(item, answers) : { correct: null, total: allQuestions(item).length };
      submitting = true;
      stopTimer();
      sSet(draftKey, "");
      if (kit) kit.clear();
      if (marker) { marker.clear(); marker.stop(); }
      sSet(startKey, "");
      hooks.onDone({
        answers, correct: r.correct, total: r.total,
        band: keyed ? bandEstimate(r.correct, r.total, bandModuleFor(item)) : null,
        spent: Math.min(limit, Math.round((Date.now() - startedAt) / 1000)),
        timeUp: !!timeUp
      });
      return;
    }

    if (!me.batchId) {
      if (message) {
        message.style.color = "#D34A4A";
        message.textContent = "You are not assigned to a batch yet, so you cannot submit.";
      }
      stopTimer();
      return;
    }

    const spent = Math.min(limit, Math.round((Date.now() - startedAt) / 1000));

    submitting = true;
    if (submitButton) {
      submitButton.disabled = true;
      submitButton.textContent = "Submitting...";
    }

    try {
      const result = await withTimeout(submitAttempt(item, {
        practiceId: item.id,
        practiceTitle: item.title || "",
        skill: "reading",
        task: isFullTest(item) ? "reading-full" : "reading",
        batchId: me.batchId,
        batchName: me.batchName || "",
        studentId: me.uid,
        studentName: me.name || "Student",
        studentEmail: me.email || "",
        timeSpentSeconds: spent,
        status: "submitted",
        submittedAt: serverTimestamp()
      }, answers, mark), 25000);

      sSet(draftKey, "");
      if (kit) kit.clear();
      if (marker) { marker.clear(); marker.stop(); }
      sSet(startKey, "");
      stopTimer();

      if (timeUp) alert("⏱ Time's up! Your test has been submitted.");

      renderReview(item, {
        answerText: JSON.stringify({ answers, ...result }),
        timeSpentSeconds: spent
      }, true);

    } catch (error) {
      console.error("Reading submit error:", error);
      submitting = false;
      if (message) {
        message.style.color = "#D34A4A";
        message.textContent = "Could not submit: " + error.message +
          ". Your answers are saved here – tap Submit again.";
      }
      if (submitButton) {
        submitButton.disabled = false;
        submitButton.textContent = "✓ Submit test";
      }
      if (timeUp) alert("Time's up, but the test could not be submitted: " +
        error.message + ". Tap Submit when your internet is back.");
    }
  }

  if (!pv) document.documentElement.dataset.eaTest = "1";   // test running: no auto logout (idle-logout.js)
  const tnote = window.eaTestKit && !pv ? window.eaTestKit.timeNotice() : null;   // 10 and 5 minutes left
  timerHandle = setInterval(() => {
    if (!document.body.contains(timerText)) {
      stopTimer();
      return;
    }
    const left = limit - (Date.now() - startedAt) / 1000;
    if (left <= 0) {
      timerText.textContent = "⏱ Time's up";
      timerText.style.color = "#FF9A9A";
      // Handed in automatically, like the real exam
      if (!submitting && !pv) submitTest(true);
    } else {
      timerText.textContent = "⏱ " + fmtTime(left);
      timerText.style.color = left < 300 ? "#FFD27A" : "white";
      if (tnote) tnote(left, () => {
        const n = questions.filter((q, i) => answers[i] === undefined || answers[i] === "").length;
        return n ? n + (n === 1 ? " question" : " questions") + " not answered yet" : "All questions answered. Check your answers.";
      });
    }
  }, 1000);

  draw();
}

// =====================================
// REVIEW
// =====================================

function scoreBanner(parent, correct, total, extra, module = "academic") {
  const band = bandEstimate(correct, total, module);
  const percent = total ? Math.round((correct / total) * 100) : 0;

  const banner = add(parent, "div", "",
    "padding:20px;border-radius:16px;color:white;text-align:center;margin:14px 0;" +
    "background:linear-gradient(125deg,#111A30,#30466E)");

  add(banner, "p", "YOUR SCORE",
    "margin:0;font-size:11px;letter-spacing:1.5px;color:#C9A45C;font-weight:bold");
  add(banner, "h2", correct + " / " + total, "margin:8px 0 4px;font-size:40px");
  add(banner, "p", percent + "% correct" + (extra ? "  ·  " + extra : ""),
    "margin:0;color:#D0D7E7;font-size:13px");

  if (band !== null) {
    add(banner, "p", (total === 40 ? "Band score: " : "Band estimate: ") + band,
      "display:inline-block;margin:12px 0 0;padding:6px 14px;border-radius:20px;" +
      "background:#C9A45C;color:#111A30;font-weight:bold");
  }

  return banner;
}

// =====================================
// WELL DONE: shown after handing in, when the band is higher than the
// student's best earlier Reading band. Nothing shows otherwise.
// =====================================

async function celebrate(box, item, data) {
  try {
    const user = auth.currentUser;
    if (!user || !data.total) return;
    const module = bandModuleFor(item);
    const bandOf = (correct, total) => bandEstimate(correct, total, module);
    const now = bandOf(data.correct, data.total);
    const list = await fetchList(query(collection(db, "practiceAttempts"),
      where("studentId", "==", user.uid)));
    let best = null;
    list.forEach(a => {
      if (a.skill !== "reading" || (item && a.practiceId === item.id)) return;
      const d = readAttempt(a);
      if (d.pending || !d.total) return;
      const b = bandOf(d.correct, d.total);
      if (b !== null && b !== undefined && (best === null || b > best)) best = b;
    });
    if (best === null || now === null || now === undefined || now <= best || !box.isConnected) return;
    box.className = "ea-cele";
    const bits = add(box, "div", "");
    bits.className = "ea-cele-bits";
    for (let n = 0; n < 9; n++) add(bits, "i");
    add(box, "div", "🎉", "font-size:26px;line-height:1.2");
    add(box, "b", "Up from " + best.toFixed(1) + " to " + now.toFixed(1) + "!");
    add(box, "p", "Your best Reading band so far. Keep going.");
  } catch (e) {
    // no banner if the results can't be read
  }
}

function renderReview(item, attempt, justFinished) {
  const content = $("pageContent");
  content.innerHTML = "";
  window.scrollTo(0, 0);

  const wrap = add(content, "div", "", "padding:5px");

  const back = add(wrap, "button", "← Back to Reading", GREY_BTN);
  back.type = "button";
  back.addEventListener("click", renderStudentReading);

  const data = readAttempt(attempt);

  if (justFinished) add(wrap, "h2", "✅ Submitted!", "margin:16px 0 0");
  add(wrap, "h3", item ? item.title : "Reading result", "margin:10px 0 0");

  if (data.pending || (item && !hasKeys(item))) {
    add(wrap, "div", "✅ Your answers are saved. The score and correct answers will show here " +
      "when your internet is working – open this result again from the Results tab.",
      CARD + ";background:#EAF7F0;border-color:#BFE5D0;color:#17603F;font-weight:bold;line-height:1.5");
    return;
  }

  // a small "well done" when this beats the best earlier band
  if (justFinished) celebrate(add(wrap, "div"), item, data);

  scoreBanner(wrap, data.correct, data.total,
    fmtTime(attempt.timeSpentSeconds || 0) + " spent", bandModuleFor(item));

  if (!item) {
    add(wrap, "p", "This test is no longer available, so answers can't be shown.", MUTED);
    return;
  }

  const sections = sectionsOf(item);
  const starts = sectionStarts(item);

  if (sections.length > 1) {
    const scores = sectionScores(item, data.answers);
    const grid = add(wrap, "div", "",
      "display:grid;grid-template-columns:repeat(" + sections.length + ",1fr);" +
      "gap:8px;margin-bottom:10px");
    scores.forEach((s, k) => {
      const box = add(grid, "div", "",
        "padding:10px;border-radius:10px;background:#fff;border:1px solid #E1E6EF;" +
        "text-align:center");
      add(box, "p", "Passage " + (k + 1), MUTED + ";margin:0");
      add(box, "strong", s.correct + "/" + s.total, "font-size:18px");
    });
  }

  // how the student did in each kind of question
  typeBreakdown(wrap, allQuestions(item), data.answers, isCorrect, q =>
    q.type === "MATCH" && q.labels === "roman" ? "Matching headings" : (TYPES[q.type] || {}).label);

  // wrong answers first, with the right answer and a tip (normal tests only)
  mistakeCards(wrap, item, data.answers, { skill: "reading", isCorrect, answerLabel, correctLabel, allQuestions });

  if (data.total !== 40) {
    add(wrap, "p", "The band is an estimate based on the official 40-question " +
      (bandModuleFor(item) === "general" ? "General Training" : "Academic") +
      " Reading scale.", MUTED);
  }

  sections.forEach((s, k) => {
    if (sections.length > 1) {
      add(wrap, "h3", "Passage " + (k + 1) + (s.title ? ": " + s.title : ""),
        "margin:20px 0 4px");
    }

    (s.questions || []).forEach((q, j) => {
      const i = starts[k] + j;
      const given = data.answers[i];
      if (q.image) showChart(add(wrap, "div", "", "margin:12px 0 4px"), q.image, "picture");
      const right = isCorrect(q, given);

      const card = add(wrap, "div", "",
        CARD + ";margin:8px 0;border-left:5px solid " + (right ? "#16865B" : "#C0392B"));

      add(card, "p", (i + 1) + ". " + q.text,
        "font-weight:bold;line-height:1.6;margin:0 0 8px");
      add(card, "p", (right ? "✓ " : "✗ ") + "Your answer: " + answerLabel(q, given),
        "margin:4px 0;font-weight:bold;color:" + (right ? "#16865B" : "#C0392B"));

      if (!right) {
        add(card, "p", "Correct answer: " + correctLabel(q), "margin:4px 0;color:#16865B");
      }
    });
  });
}

// =====================================
// RESULT CARD (student, teacher, admin)
// =====================================

function resultCard(attempt, item, mode) {
  const data = readAttempt(attempt);
  const band = bandEstimate(data.correct, data.total, bandModuleFor(item));
  const percent = data.total ? Math.round(data.correct / data.total * 100) : 0;
  const [bg, fg] = bandColour(band);
  const full = attempt.task === "reading-full";

  const card = document.createElement("div");
  card.style.cssText =
    "margin:0 0 12px;padding:14px;border-radius:16px;background:#fff;color:#17233B;" +
    "border:1px solid #E6EAF2;box-shadow:0 4px 14px rgba(17,26,48,.06)";

  if (mode !== "student") {
    const who = add(card, "div", "",
      "display:flex;justify-content:space-between;gap:8px;margin-bottom:10px;" +
      "padding-bottom:10px;border-bottom:1px solid #F0F2F6");
    const name = add(who, "div", "", "min-width:0");
    add(name, "strong", attempt.studentName || "Student", "font-size:15px");
    add(name, "div", attempt.studentEmail || "", MUTED + ";overflow:hidden;text-overflow:ellipsis");
    add(who, "span", attempt.batchName || attempt.batchId || "",
      "flex:none;align-self:flex-start;padding:4px 9px;border-radius:20px;font-size:12px;" +
      "font-weight:bold;background:#EEF1F7;color:#45506A");
  }

  const row = add(card, "div", "", "display:flex;gap:14px;align-items:center");

  // Band circle
  const ring = add(row, "div", "",
    "flex:none;display:grid;place-items:center;width:62px;height:62px;border-radius:50%;" +
    "background:conic-gradient(" + fg + " " + percent + "%, " + bg + " 0)");
  const inner = add(ring, "div", "",
    "display:grid;place-items:center;width:50px;height:50px;border-radius:50%;background:white");
  const innerText = add(inner, "div", "", "text-align:center;line-height:1");
  add(innerText, "div", band === null ? "–" : String(band), "font-size:18px;font-weight:bold;color:" + fg);
  add(innerText, "div", "BAND", "font-size:8px;letter-spacing:1px;color:#8A94AA;margin-top:2px");

  const info = add(row, "div", "", "flex:1;min-width:0");
  const titleRow = add(info, "div", "", "display:flex;gap:6px;align-items:center;flex-wrap:wrap");
  if (full) {
    add(titleRow, "span", "FULL",
      "padding:2px 7px;border-radius:6px;font-size:10px;font-weight:bold;letter-spacing:1px;" +
      "background:#111A30;color:#E8C77E");
  }
  add(titleRow, "strong", attempt.practiceTitle || "Reading test",
    "font-size:15px;line-height:1.3;color:#111A30");

  add(info, "div", data.correct + " / " + data.total + " correct  ·  " + percent + "%",
    "margin-top:4px;font-size:13px;font-weight:bold;color:" + fg);
  metaRow(info, [
    ["calendar", fmtDate(attempt.submittedAt)],
    ["clock", fmtTime(attempt.timeSpentSeconds || 0)]
  ], "margin-top:3px;font-size:12px;gap:4px 12px;color:#7A84A0");

  if (item && isFullTest(item)) {
    const parts = add(card, "div", "",
      "display:grid;grid-template-columns:repeat(" + sectionsOf(item).length + ",1fr);" +
      "gap:8px;margin-top:12px");
    sectionScores(item, data.answers).forEach((s, k) => {
      const p = s.total ? s.correct / s.total * 100 : 0;
      const box = add(parts, "div", "");
      const label = add(box, "div", "",
        "display:flex;justify-content:space-between;font-size:12px;color:#65718A;margin-bottom:4px");
      add(label, "span", "Passage " + (k + 1));
      add(label, "strong", s.correct + "/" + s.total, "color:#17233B");
      const bar = add(box, "div", "", "height:6px;border-radius:6px;background:#EEF1F7;overflow:hidden");
      add(bar, "div", "", "height:100%;width:" + p + "%;border-radius:6px;background:" + fg);
    });
  }

  const view = add(card, "button", mode === "student" ? "Review answers  ›" : "See answers  ›",
    "width:100%;margin-top:12px;padding:10px;border:0;border-radius:10px;font-size:13px;" +
    "font-weight:bold;background:#F3F6FF;color:#1746A2");
  view.type = "button";

  view.addEventListener("click", () => {
    if (mode === "student") {
      renderReview(item, attempt, false);
      return;
    }

    const open = card.querySelector(".answers");
    if (open) {
      open.remove();
      view.textContent = "See answers  ›";
      return;
    }

    const box = add(card, "div", "", "margin-top:10px");
    box.className = "answers";
    view.textContent = "Hide answers";

    if (!item) {
      add(box, "p", "This test has been deleted.", MUTED);
      return;
    }

    allQuestions(item).forEach((q, i) => {
      const given = data.answers[i];
      const right = isCorrect(q, given);
      add(box, "p",
        (right ? "✓ " : "✗ ") + (i + 1) + ". " + answerLabel(q, given) +
        (right ? "" : "  (correct: " + correctLabel(q) + ")"),
        "margin:6px 0;font-size:14px;line-height:1.5;color:" +
        (right ? "#16865B" : "#C0392B"));
    });
  });

  return card;
}

// =====================================
// TEACHER + ADMIN: RESULTS
// =====================================

async function renderResults(container) {
  viewerModule = "";
  container.innerHTML = `
    <label style="display:block;font-size:12px;font-weight:bold">Batch</label>
    <select id="rrBatch" style="${INPUT}"><option value="">All</option></select>
    <div id="rrSummary" style="margin:8px 0;font-weight:bold"></div>
    <div id="rrList">Loading results...</div>
  `;

  const batchSelect = $("rrBatch");
  const summary = $("rrSummary");
  const list = $("rrList");

  let attempts = [];
  const items = new Map();

  function render() {
    const shown = attempts.filter(a => !batchSelect.value || a.batchId === batchSelect.value);

    const scores = shown.map(readAttempt).filter(d => d.total);
    const avg = scores.length
      ? Math.round(scores.reduce((s, d) => s + d.correct / d.total, 0) / scores.length * 100)
      : null;

    summary.textContent = shown.length + " result(s)" +
      (avg !== null ? "  |  Average " + avg + "% correct" : "");

    list.innerHTML = "";
    if (!shown.length) {
      list.textContent = "No reading results yet.";
      return;
    }

    shown
      .sort((a, b) => toMillis(b.submittedAt) - toMillis(a.submittedAt))
      .forEach(a => list.appendChild(resultCard(a, items.get(a.practiceId), "review")));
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

      attempts = (await Promise.all(ids.map(id =>
        fetchList(query(collection(db, "practiceAttempts"), where("batchId", "==", id)))
      ))).flat();
    }

    attempts = attempts.filter(a => a.skill === "reading");

    (await withStaffKeys(await fetchList(query(collection(db, "practiceItems"), where("skill", "==", "reading")))))
      .forEach(item => items.set(item.id, item));
    fillPending(items, attempts, mark);

    allowed.forEach(b => {
      const option = document.createElement("option");
      option.value = b.id;
      option.textContent = b.name;
      batchSelect.appendChild(option);
    });

    batchSelect.addEventListener("change", render);
    render();

  } catch (error) {
    console.error("Reading results error:", error);
    list.textContent = "Unable to load results: " + error.message;
  }
}

async function renderTeacherReading() {
  const content = $("pageContent");
  if (!content) return;

  content.innerHTML = `
    <div style="padding:5px">
      <h2>📖 Reading Results</h2>
      <p style="${MUTED}">
        Reading practice is marked automatically. See how students
        in your batches are doing.
      </p>
      <button id="trRefresh" class="tool-item" type="button">↻ Refresh</button>
      <div id="trBox" style="margin-top:12px"></div>
    </div>
  `;

  const run = async () => {
    try {
      profile = await loadProfile();
      await renderResults($("trBox"));
    } catch (error) {
      $("trBox").textContent = error.message;
    }
  };

  $("trRefresh").addEventListener("click", run);
  await run();
}

// =====================================
// ADMIN: FORM PIECES
// =====================================

function audienceText(item, batches) {
  const ids = Array.isArray(item.batchIds) ? item.batchIds : [];
    if (item.forMock) return "🎯 Mock Test only (hidden from practice)";
  if (ids.includes("ALL")) return "All batches";
  if (!ids.length) return "Hidden from students";
  return ids.map(id => (batches.find(b => b.id === id) || {}).name || id).join(", ");
}

function audiencePicker(parent, batches, selected = ["ALL"], isMock = false) {
  label(parent, "Who can see this?");

  const mode = document.createElement("select");
  mode.style.cssText = INPUT;
  [["ALL", "All batches"], ["SOME", "Selected batches only"],
   ["NONE", "Hidden (draft)"], ["MOCK", "🎯 Mock Test only (not in practice)"]].forEach(([value, text]) => {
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
      "display:flex;align-items:center;gap:10px;margin:6px 0;font-weight:normal;font-size:14px");
    const check = document.createElement("input");
    check.type = "checkbox";
    check.value = batch.id;
    check.style.cssText = "width:auto;margin:0";
    check.checked = selected.includes(batch.id);
    row.appendChild(check);
    add(row, "span", batch.name);
    return check;
  });

  mode.value = isMock ? "MOCK" : selected.includes("ALL") ? "ALL" : selected.length ? "SOME" : "NONE";
  const mockNote = document.createElement("p");
  mockNote.textContent = "🎯 Mock Test only: students will NOT see this in practice. " +
    "You can choose it when you create a Mock day.";
  mockNote.style.cssText = "margin:-6px 0 12px;padding:8px 10px;border-radius:10px;" +
    "background:#FFF1EB;color:#B0421F;font-size:12px;font-weight:bold";
  parent.appendChild(mockNote);


  const sync = () => { boxes.style.display = mode.value === "SOME" ? "block" : "none"; mockNote.style.display = mode.value === "MOCK" ? "block" : "none"; };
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

function stepTitle(parent, number, text) {
  const row = add(parent, "div", "", "display:flex;align-items:center;gap:10px;margin:18px 0 8px");
  add(row, "span", String(number),
    "display:inline-grid;place-items:center;width:26px;height:26px;border-radius:50%;" +
    "background:#111A30;color:#C9A45C;font-weight:bold;font-size:13px");
  add(row, "strong", text, "font-size:15px;color:#111A30");
}

function paintPick(button, on, round) {
  button.style.cssText =
    (round ? "min-width:38px;height:38px;border-radius:50%;padding:0 6px;"
           : "padding:9px 12px;border-radius:20px;") +
    "font-size:13px;font-weight:bold;" +
    (on ? "background:#16865B;color:white;border:2px solid #16865B"
        : "background:white;color:#45506A;border:2px solid #E1E6EF");
}

// Map, plan or diagram picture shown above a question (Admin builder)
function letterList(n) {
  return Array.from({ length: n }, (_, k) => String.fromCharCode(65 + k));
}

function pictureBox(card, q, redraw) {
  if (q.image === undefined) {
    const on = add(card, "button", "🗺 Add a picture (map, plan or diagram)",
      "display:block;border:0;background:transparent;color:#1746a2;font-size:12px;" +
      "font-weight:bold;padding:0 0 8px");
    on.type = "button";
    on.addEventListener("click", () => {
      q.image = "";
      redraw();
    });
    return;
  }

  const box = add(card, "div", "",
    "margin:0 0 10px;padding:10px;border-radius:10px;background:#FFFCF4;" +
    "border:1px dashed #CFC4A8");
  const top = add(box, "div", "",
    "display:flex;justify-content:space-between;align-items:center;gap:6px");
  add(top, "strong", "🗺 Picture (students see it above this question)",
    "font-size:12px;color:#7A5A12");
  const off = add(top, "button", "✕",
    "border:0;background:transparent;color:#C0392B;font-size:16px;padding:2px 6px");
  off.type = "button";
  off.addEventListener("click", async () => {
    if (q.image && !(await eaConfirm("Remove this picture?"))) return;
    delete q.image;
    redraw();
  });

  const view = add(box, "div", "", "margin:8px 0 0");
  const note = add(box, "p", "", "margin:6px 0 8px;font-size:12px;color:#65718A");

  if (q.image) {
    const img = document.createElement("img");
    img.alt = "Map / diagram";
    img.style.cssText = "display:block;max-width:100%;max-height:240px;border:1px solid #D5DAE5;" +
      "border-radius:6px;background:#fff";
    view.appendChild(img);
    note.textContent = "Loading...";
    chartSrc(q.image).then(src => {
      img.src = src;
      note.textContent = "✓ Saved. Add it on the first question of the group only.";
      note.style.color = "#16865B";
    }).catch(error => {
      note.textContent = "✕ " + error.message;
      note.style.color = "#C0392B";
    });
  } else {
    note.textContent = "Upload a clear picture from your phone (map, plan or diagram). " +
      "It is saved straight away.";
  }

  const file = document.createElement("input");
  file.type = "file";
  file.accept = "image/*";
  file.style.display = "none";
  box.appendChild(file);

  const pick = add(box, "button", q.image ? "📷 Change picture" : "📤 Upload picture",
    "padding:9px 12px;border:0;border-radius:8px;font-weight:bold;font-size:13px;" +
    "background:#1746a2;color:white");
  pick.type = "button";
  pick.addEventListener("click", () => file.click());

  file.addEventListener("change", async () => {
    const f = file.files && file.files[0];
    file.value = "";
    if (!f) return;
    pick.disabled = true;
    note.textContent = "Uploading the picture...";
    note.style.color = "#65718A";
    try {
      q.image = await uploadPicture(f, auth.currentUser && auth.currentUser.uid);
      redraw();
    } catch (error) {
      pick.disabled = false;
      note.textContent = "✕ " + error.message;
      note.style.color = "#C0392B";
    }
  });
}

// Tap-to-build question editor. `numberOffset` keeps numbering
// continuous across the passages of a full test.
// Choose 2–5 letters: the admin picks how many, then taps the correct letters (saved as "A,C,E")
const PICK_WORDS = { 2: "TWO", 3: "THREE", 4: "FOUR", 5: "FIVE" };
const PICK_CHOICES = { 2: 5, 3: 7, 4: 8, 5: 9 };   // usual number of choices
const PICK_MAX_OPTIONS = 10;                          // A to J

function pickInstruction(many, count) {
  return "Choose " + PICK_WORDS[many] + " letters, A–" + String.fromCharCode(64 + count) + ".";
}

function pickManyEditor(card, q, redraw) {
  const chosen = () => String(q.answer || "").split(",").filter(Boolean);

  const howMany = add(card, "div", "", "display:flex;gap:6px;align-items:center;flex-wrap:wrap;margin:0 0 10px");
  add(howMany, "span", "How many correct letters?", MUTED);
  [2, 3, 4, 5].forEach(n => {
    const b = add(howMany, "button", PICK_WORDS[n]);
    b.type = "button";
    paintPick(b, q.pick === n, false);
    b.addEventListener("click", () => {
      if (q.pick === n) return;
      const filled = q.options.filter(o => (o || "").trim()).length;
      const auto = /^Choose (TWO|THREE|FOUR|FIVE) letters, A–[A-Z]\.$/.test((q.instruction || "").trim());
      q.pick = n;
      q.answer = chosen().slice(0, n).join(",");
      const want = PICK_CHOICES[n];
      if (q.options.length < want) q.options = q.options.concat(Array(want - q.options.length).fill(""));
      if (auto) q.instruction = pickInstruction(n, Math.max(filled, want));
      redraw();
    });
  });

  add(card, "p", "Choices – tap the " + PICK_WORDS[q.pick] + " correct letters:", MUTED + ";margin:0 0 6px");
  const picks = [];

  q.options.forEach((option, k) => {
    const letter = String.fromCharCode(65 + k);
    const row = add(card, "div", "", "display:flex;gap:8px;align-items:center;margin:6px 0");
    const pick = add(row, "button", letter);
    pick.type = "button";
    picks.push([pick, letter]);

    const input = document.createElement("input");
    input.type = "text";
    input.value = option;
    input.placeholder = "Choice " + letter + (k > q.pick ? " (optional)" : "");
    input.style.cssText =
      "flex:1;padding:10px;border:1px solid #E1E6EF;border-radius:8px;background:white";
    input.addEventListener("input", () => { q.options[k] = input.value; });
    row.appendChild(input);

    pick.addEventListener("click", () => {
      let now = chosen();
      if (now.includes(letter)) now = now.filter(l => l !== letter);
      else now = [...now, letter].slice(-q.pick);          // one tap too many replaces the oldest
      q.answer = now.sort().join(",");
      paint();
    });
  });

  const note = add(card, "p", "", "margin:8px 0 0;font-size:12px;font-weight:bold");
  function paint() {
    const now = chosen();
    const left = q.pick - now.length;
    picks.forEach(([b, l]) => paintPick(b, now.includes(l), true));
    note.style.color = left ? "#9A6A00" : "#16865B";
    note.textContent = left
      ? "Tap " + left + " more correct letter" + (left === 1 ? "" : "s") + "."
      : "✓ Correct: " + now.join(", ") + ". Students get 1 mark for each, in any order.";
  }
  paint();

  if (q.options.length < PICK_MAX_OPTIONS) {
    const more = add(card, "button", "+ Add choice",
      "border:0;background:transparent;color:#1746a2;font-weight:bold;padding:6px 0");
    more.type = "button";
    more.addEventListener("click", () => {
      q.options.push("");
      redraw();
    });
  }
}

// Fill in the blank: "Show this group as a table" + info rows (no answer)
function gapGroupStart(questions, i) {
  let j = i;
  while (j > 0 && questions[j - 1].type === "GAP" && !(questions[j].instruction || "").trim()) j--;
  return j;
}

function formTableBox(card, q, i, questions, redraw) {
  const start = gapGroupStart(questions, i);
  const lead = questions[start];
  if (start === i) {
    const row = add(card, "label", "",
      "display:flex;align-items:center;gap:8px;margin:0 0 8px;font-size:13px;" +
      "font-weight:bold;color:#17233B;cursor:pointer");
    const tick = document.createElement("input");
    tick.type = "checkbox";
    tick.checked = !!q.table;
    tick.style.cssText = "width:18px;height:18px;margin:0";
    row.appendChild(tick);
    add(row, "span", "📋 Show this group as a table");
    tick.addEventListener("change", () => {
      if (tick.checked) q.table = true; else delete q.table;
      redraw();
    });
    if (q.table) {
      add(card, "p", "Write each question as Label: text ______ . The part before : goes in the " +
        "left column. For more columns put | between them, like US | Made using old ______ | Leisure. " +
        "An info row with | at the top becomes the heading row, like Country | Type | Purpose. " +
        "Every Fill in the blank after this one joins the table until new instructions start.",
        "margin:-4px 0 8px;font-size:12px;color:#65718A;line-height:1.5");
    }
  }
  if (!lead.table) return;

  // Warn when this row has fewer columns than the table, so no text lands in the wrong column
  const colsOf = t => {
    const raw = String(t || "");
    if (raw.includes("|")) return raw.split("|").length;
    return raw.indexOf(":") > 0 ? 2 : 1;
  };
  let cols = 0;
  for (let k = start; questions[k] && questions[k].type === "GAP" && (k === start || !(questions[k].instruction || "").trim()); k++) {
    (questions[k].rows || []).concat(questions[k].text).forEach(t => { cols = Math.max(cols, colsOf(t)); });
  }
  const mine = colsOf(q.text);
  if (cols >= 3 && mine < cols) {
    add(card, "p", "⚠ This row has " + mine + " column" + (mine === 1 ? "" : "s") + " but the table has " + cols +
      ". Put | between the columns, like: US | Made using old ______ | To attract fish",
      "margin:0 0 8px;padding:8px 10px;border-radius:8px;background:#FFF4E0;color:#8A5A00;" +
      "font-size:12.5px;font-weight:bold;line-height:1.5");
  }

  const box = add(card, "div", "",
    "margin:0 0 8px;padding:8px 10px;border-radius:10px;background:#F7F9FC;border:1px dashed #C9D1E0");
  add(box, "p", "Info rows above this question (no answer)",
    "margin:0 0 6px;font-size:12px;font-weight:bold;color:#1746a2");
  (q.rows || []).forEach((r, k) => {
    const line = add(box, "div", "", "display:flex;gap:6px;align-items:center;margin:0 0 6px");
    const input = document.createElement("input");
    input.type = "text";
    input.value = r;
    input.placeholder = "Example: Family name: Lee  or  Country | Type | Purpose";
    input.style.cssText =
      "flex:1;min-width:0;padding:8px;border:1px solid #C9D1E0;border-radius:8px;background:white";
    input.addEventListener("input", () => { q.rows[k] = input.value; });
    line.appendChild(input);
    const off = add(line, "button", "✕",
      "flex:none;border:0;background:transparent;color:#C0392B;font-size:15px;padding:2px 6px");
    off.type = "button";
    off.addEventListener("click", () => {
      q.rows.splice(k, 1);
      if (!q.rows.length) delete q.rows;
      redraw();
    });
  });
  const more = add(box, "button", "+ Info row",
    "border:0;background:transparent;color:#1746a2;font-size:12px;font-weight:bold;padding:0");
  more.type = "button";
  more.addEventListener("click", () => {
    q.rows = q.rows || [];
    q.rows.push("");
    redraw();
  });
}

// Optional "where is the answer" line (kept with the answer keys, shown after the test)
function evidenceField(card, q) {
  const evBox = add(card, "details", "", "margin:8px 0 0;font-size:12px");
  if (q.evidence) evBox.open = true;
  add(evBox, "summary", "📍 Where is the answer? (optional)",
    "cursor:pointer;color:#65718A;font-weight:bold");
  const ev = document.createElement("textarea");
  ev.rows = 2;
  ev.maxLength = 400;
  ev.value = q.evidence || "";
  ev.placeholder = "Copy the line from the passage, e.g. Paragraph B: \"open six days a week\"";
  ev.style.cssText = INPUT + ";margin:6px 0 0;background:white;font-size:13px";
  ev.addEventListener("input", () => { q.evidence = ev.value; });
  evBox.appendChild(ev);
  if (q.why) evBox.open = true;
  add(evBox, "div", "💡 Why is this the answer? (optional – the trap, shown after the test)",
    "color:#65718A;font-weight:bold;margin:8px 0 0");
  const why = document.createElement("textarea");
  why.rows = 2;
  why.maxLength = 1000;
  why.value = q.why || "";
  why.placeholder = "e.g. 9.30 is when the bus leaves, not the latest time to arrive.";
  why.style.cssText = INPUT + ";margin:6px 0 0;background:white;font-size:13px";
  why.addEventListener("input", () => { q.why = why.value; });
  evBox.appendChild(why);
}

function questionBuilder(parent, initial, numberOffset, onChange) {
  let questions = (initial || []).map(q => ({ ...q, options: q.options ? [...q.options] : undefined,
    rows: q.rows ? [...q.rows] : undefined }));

  const count = add(parent, "p", "", MUTED + ";margin:0 0 6px");
  const list = add(parent, "div");

  function draw() {
    list.innerHTML = "";
    const first = numberOffset() + 1;

    count.textContent = questions.length
      ? "Questions " + first + "–" + (first + questions.length - 1) +
        " (" + questions.length + "). Tap the correct answer for each one."
      : "No questions yet. Add one with the buttons below.";

    // Choose 2–5 letters: the first question is always followed by the rest of its set
    const fixed = [];
    questions.forEach(x => {
      if (x.pickNext) return;
      fixed.push(x);
      for (let k = 1; k < (x.pick || 0); k++) fixed.push({ type: "MCQ", pickNext: true, text: "", answer: "" });
    });
    questions = fixed;

    questions.forEach((q, i) => {
      if (q.pickNext) {
        let lead = i;
        while (lead > 0 && questions[lead].pickNext) lead--;
        add(list, "div", "Q" + (first + i) + " · answered together with Q" + (first + lead) +
          " (Choose " + PICK_WORDS[questions[lead].pick] + ", 1 mark each)",
          "padding:8px 12px;margin:-4px 0 10px;border-radius:10px;background:#F1F4FA;" +
          "border:1px dashed #C9D1E0;font-size:12px;color:#65718A");
        return;
      }

      const card = add(list, "div", "",
        "padding:12px;margin:10px 0;border-radius:12px;background:#F8F9FC;" +
        "border:1px solid #E1E6EF;border-left:4px solid #1746a2");

      const head = add(card, "div", "",
        "display:flex;justify-content:space-between;align-items:center;gap:8px;margin-bottom:8px");
      add(head, "strong", (q.pick
        ? "Q" + (first + i) + "–" + (first + i + q.pick - 1) + " · Choose " + PICK_WORDS[q.pick] + " letters"
        : "Q" + (first + i) + " · " + TYPES[q.type].label),
        "font-size:13px;color:#1746a2");

      const tools = add(head, "div", "", "display:flex;gap:4px");
      const small = "border:0;border-radius:8px;padding:6px 9px;" +
        "background:#E8EDFF;color:#344A9A;font-size:13px";

      if (i > 0) {
        const up = add(tools, "button", "↑", small);
        up.type = "button";
        up.addEventListener("click", () => {
          const size = q.pick || 1;                               // a Choose 2–5 set moves together
          let top = i - 1;
          while (top > 0 && questions[top].pickNext) top--;
          const moving = questions.splice(i, size);
          questions.splice(top, 0, ...moving);
          draw();
        });
      }

      const del = add(tools, "button", "🗑", small + ";background:#FDECEC;color:#C0392B");
      del.type = "button";
      del.addEventListener("click", async () => {
        if (q.text && !(await eaConfirm("Remove question " + (first + i) + "?"))) return;
        questions.splice(i, q.pick || 1);
        draw();
      });

      if (q.instruction !== undefined) {
        const box = add(card, "div", "",
          "margin:0 0 10px;padding:10px;border-radius:10px;background:#EEF2FF;" +
          "border-left:4px solid #1746a2");
        const top = add(box, "div", "",
          "display:flex;justify-content:space-between;align-items:center");
        add(top, "strong", "📝 Instructions (students see this above Q" + (first + i) + ")",
          "font-size:12px;color:#1746a2");
        const off = add(top, "button", "✕",
          "border:0;background:transparent;color:#C0392B;font-size:16px;padding:2px 6px");
        off.type = "button";
        off.addEventListener("click", () => {
          delete q.instruction;
          draw();
        });

        const note = document.createElement("textarea");
        note.rows = 2;
        note.value = q.instruction;
        note.placeholder = "Example: Complete the sentences. Write ONE WORD ONLY from the passage for each answer.";
        note.style.cssText = INPUT + ";margin:6px 0 0;background:white";
        note.addEventListener("input", () => { q.instruction = note.value; });
        box.appendChild(note);
      } else {
        const on = add(card, "button", "📝 Add instructions above this question",
          "border:0;background:transparent;color:#1746a2;font-size:12px;" +
          "font-weight:bold;padding:0 0 8px");
        on.type = "button";
        on.addEventListener("click", () => {
          q.instruction = DEFAULT_INSTRUCTIONS[q.type] || "";
          draw();
        });
      }

      pictureBox(card, q, draw);
      if (q.type === "GAP") formTableBox(card, q, i, questions, draw);

      // Optional title / sub-heading shown above this question
      [["title", "🏷 Title", "Example: Tea Production in Bangladesh"],
       ["heading", "🔤 Sub-heading", "Example: Background"]].forEach(([key, name, hint]) => {
        if (q[key] === undefined) return;
        const row = add(card, "div", "", "display:flex;gap:6px;align-items:center;margin:0 0 8px");
        add(row, "span", name, "flex:none;font-size:12px;font-weight:bold;color:#1746a2");
        const input = document.createElement("input");
        input.type = "text";
        input.value = q[key];
        input.placeholder = hint;
        input.style.cssText =
          "flex:1;min-width:0;padding:8px;border:1px solid #C9D1E0;border-radius:8px;background:white";
        input.addEventListener("input", () => { q[key] = input.value; });
        row.appendChild(input);
        const off = add(row, "button", "✕",
          "flex:none;border:0;background:transparent;color:#C0392B;font-size:15px;padding:2px 6px");
        off.type = "button";
        off.addEventListener("click", () => {
          delete q[key];
          draw();
        });
      });

      if (q.title === undefined || q.heading === undefined) {
        const links = add(card, "div", "", "display:flex;gap:12px;margin:0 0 8px");
        [["title", "+ Title"], ["heading", "+ Sub-heading"]].forEach(([key, name]) => {
          if (q[key] !== undefined) return;
          const b = add(links, "button", name,
            "border:0;background:transparent;color:#1746a2;font-size:12px;font-weight:bold;padding:0");
          b.type = "button";
          b.addEventListener("click", () => {
            q[key] = "";
            draw();
          });
        });
      }

      const text = document.createElement("textarea");
      text.rows = 2;
      text.value = q.text || "";
      text.placeholder = {
        GAP: "Sentence with ______ for the missing word",
        MCQ: "Question",
        MATCH: "Paragraph, statement or person to match, e.g. Paragraph B",
        TFNG: "Statement",
        YNNG: "Statement about the writer's view"
      }[q.type];
      text.style.cssText = INPUT + ";margin:0 0 8px;background:white";
      text.addEventListener("input", () => { q.text = text.value; });
      card.appendChild(text);

      if (q.type === "TFNG" || q.type === "YNNG") {
        add(card, "p", "Correct answer:", MUTED + ";margin:0 0 6px");
        const row = add(card, "div", "", "display:flex;flex-wrap:wrap;gap:6px");
        const buttons = TYPES[q.type].choices.map(c => {
          const b = add(row, "button", c);
          b.type = "button";
          b.addEventListener("click", () => {
            q.answer = c;
            buttons.forEach(([bb, cc]) => paintPick(bb, cc === c, false));
          });
          return [b, c];
        });
        buttons.forEach(([b, c]) => paintPick(b, c === q.answer, false));
      }

      if (q.pick) {
        pickManyEditor(card, q, draw);
        return;
      }

      if (q.type === "MCQ" || q.type === "MATCH") {
        if (q.type === "MATCH" && !q.lettersOnly) {
          const styleRow = add(card, "div", "",
            "display:flex;gap:6px;flex-wrap:wrap;margin:0 0 8px");
          add(styleRow, "span", "Labels:", MUTED + ";align-self:center");
          [["roman", "i, ii, iii (headings)"], ["letters", "A, B, C (paragraphs, people)"]]
            .forEach(([value, text]) => {
              const b = add(styleRow, "button", text);
              b.type = "button";
              paintPick(b, (q.labels || "roman") === value, false);
              b.addEventListener("click", () => {
                q.labels = value;
                q.answer = "";
                draw();
              });
            });
        }

        if (q.type === "MATCH") {
          const row = add(card, "label", "",
            "display:flex;gap:8px;align-items:center;margin:0 0 10px;font-size:13px;" +
            "font-weight:bold;color:#17233B");
          const tick = document.createElement("input");
          tick.type = "checkbox";
          tick.checked = !!q.lettersOnly;
          row.appendChild(tick);
          row.appendChild(document.createTextNode("Letters only (the letters are on the map / picture)"));
          tick.addEventListener("change", () => {
            if (tick.checked) {
              q.lettersOnly = true;
              q.labels = "letters";
              q.options = letterList(Math.max(q.options.length, 8));
            } else {
              delete q.lettersOnly;
              q.options = q.options.map(() => "");
            }
            if (!labelsOf(q).includes(q.answer)) q.answer = "";
            draw();
          });
        }

        if (q.type === "MATCH" && q.lettersOnly) {
          const range = add(card, "div", "",
            "display:flex;gap:8px;align-items:center;margin:0 0 10px;font-size:14px");
          add(range, "span", "Letters on the map: A to");
          const last = document.createElement("select");
          last.style.cssText = "padding:6px 10px;border:1px solid #C9D1E0;border-radius:8px;background:white";
          letterList(TYPES.MATCH.maxOptions).slice(1).forEach((l, k) => {
            const o = document.createElement("option");
            o.value = String(k + 2);
            o.textContent = l;
            last.appendChild(o);
          });
          last.value = String(q.options.length);
          last.addEventListener("change", () => {
            q.options = letterList(Number(last.value));
            if (!labelsOf(q).includes(q.answer)) q.answer = "";
            draw();
          });
          range.appendChild(last);

          add(card, "p", "Correct answer – tap the letter:", MUTED + ";margin:0 0 6px");
          const pills = add(card, "div", "", "display:flex;flex-wrap:wrap;gap:6px");
          const letterButtons = labelsOf(q).map(letter => {
            const b = add(pills, "button", letter);
            b.type = "button";
            b.addEventListener("click", () => {
              q.answer = letter;
              letterButtons.forEach(([bb, l]) => paintPick(bb, l === letter, true));
            });
            return [b, letter];
          });
          letterButtons.forEach(([b, l]) => paintPick(b, l === q.answer, true));

          add(card, "p",
            "Tip: the next Matching / Map question you add copies these letters automatically.",
            "margin:8px 0 0;font-size:12px;color:#9A6A00");
          evidenceField(card, q);
          return;
        }

        add(card, "p", "Choices – tap the label of the correct one:",
          MUTED + ";margin:0 0 6px");

        const pickButtons = [];

        q.options.forEach((option, k) => {
          const letter = labelFor(q, k);
          const row = add(card, "div", "", "display:flex;gap:8px;align-items:center;margin:6px 0");

          const pick = add(row, "button", letter);
          pick.type = "button";
          pickButtons.push([pick, letter]);

          const input = document.createElement("input");
          input.type = "text";
          input.value = option;
          input.placeholder = "Choice " + letter + (k > 1 ? " (optional)" : "");
          input.style.cssText =
            "flex:1;padding:10px;border:1px solid #E1E6EF;border-radius:8px;background:white";
          input.addEventListener("input", () => { q.options[k] = input.value; });
          row.appendChild(input);

          pick.addEventListener("click", () => {
            q.answer = letter;
            pickButtons.forEach(([b, l]) => paintPick(b, l === letter, true));
          });
        });

        pickButtons.forEach(([b, l]) => paintPick(b, l === q.answer, true));

        if (q.options.length < TYPES[q.type].maxOptions) {
          const more = add(card, "button", "+ Add choice",
            "border:0;background:transparent;color:#1746a2;font-weight:bold;padding:6px 0");
          more.type = "button";
          more.addEventListener("click", () => {
            q.options.push("");
            draw();
          });
        }

        if (q.type === "MATCH") {
          add(card, "p",
            "Tip: the next Matching question you add copies these choices automatically.",
            "margin:6px 0 0;font-size:12px;color:#9A6A00");
        }
      }

      if (q.type === "GAP") {
        const answer = document.createElement("input");
        answer.type = "text";
        answer.value = q.answer || "";
        answer.placeholder = "Correct answer (use / for more than one, e.g. swim/swimming)";
        answer.style.cssText = INPUT + ";margin:0;background:white;border:2px solid #16865B";
        answer.addEventListener("input", () => { q.answer = answer.value.trim(); });
        card.appendChild(answer);
      }

      evidenceField(card, q);
    });

    if (onChange) onChange();
  }

  add(parent, "p", "Add a question:", "margin:12px 0 6px;font-size:12px;font-weight:bold");
  const addRow = add(parent, "div", "", "display:grid;grid-template-columns:1fr 1fr;gap:8px");

  [
    ["TFNG", "+ True / False / NG"],
    ["YNNG", "+ Yes / No / NG"],
    ["MCQ", "+ Multiple choice"],
    ["MATCH", "+ Matching"],
    ["GAP", "+ Fill in the blank"]
  ].forEach(([type, text]) => {
    const b = add(addRow, "button", text, GREY_BTN + ";font-size:13px;padding:11px 8px");
    b.type = "button";
    b.addEventListener("click", () => {
      const previous = [...questions].reverse().find(x => x.type === type);
      const q = { type, text: "", answer: "" };

      // First question of a new group gets suggested instructions
      const before = questions[questions.length - 1];
      if (!before || before.type !== type || before.pick || before.pickNext) q.instruction = DEFAULT_INSTRUCTIONS[type];

      if (type === "MCQ") q.options = Array(TYPES.MCQ.startOptions).fill("");
      if (type === "MATCH") {
        q.labels = previous ? previous.labels : "roman";
        if (previous && previous.lettersOnly) q.lettersOnly = true;
        q.options = previous
          ? [...previous.options]
          : Array(TYPES.MATCH.startOptions).fill("");
      }

      questions.push(q);
      draw();

      const last = list.lastElementChild;
      if (last) {
        last.scrollIntoView({ behavior: "smooth", block: "center" });
        const box = last.querySelector("textarea");
        if (box) box.focus();
      }
    });
  });

  // Choose 2–5 letters = 2 to 5 questions (1 mark each) answered with one set of ticks
  const many = add(addRow, "button", "+ Choose 2–5 letters", GREY_BTN + ";font-size:13px;padding:11px 8px");
  many.type = "button";
  many.addEventListener("click", () => {
    questions.push({ type: "MCQ", pick: 2, text: "", answer: "", options: Array(5).fill(""),
      instruction: pickInstruction(2, 5) });
    draw();
    const card = list.lastElementChild && list.lastElementChild.previousElementSibling;
    if (card) {
      card.scrollIntoView({ behavior: "smooth", block: "center" });
      const areas = card.querySelectorAll("textarea");
      const box = areas[areas.length - 1];
      if (box) box.focus();
    }
  });

  // Optional bulk paste
  const more = add(parent, "details", "", "margin-top:12px");
  add(more, "summary", "Paste many questions at once (optional)",
    "cursor:pointer;color:#1746a2;font-size:13px;font-weight:bold");
  add(more, "div",
    "One per line. A NOTE line adds instructions above the next question.\n" +
    "TITLE and HEAD lines add a title / sub-heading above the next question.\n" +
    "TITLE | Tea Production in Bangladesh\n" +
    "HEAD | Background\n" +
    "NOTE | Complete the sentences. Write ONE WORD ONLY.\n" +
    "TFNG | statement | TRUE\n" +
    "YNNG | statement | NO\n" +
    "MCQ | question | A) ... ; B) ... ; C) ... | B\n" +
    "MATCH | Paragraph A | i) ... ; ii) ... ; iii) ... | ii\n" +
    "GAP | sentence with ______ | answer\n" +
    "Table with 3 columns (tick \"Show this group as a table\" after adding):\n" +
    "GAP | US | Made using old ______ | Leisure | tyres" + "\n" +
    "PICK | Which TWO things are new? | A) ... ; B) ... ; C) ... ; D) ... ; E) ... | B,D\n" +
    "WHERE | the words in the audio/text   (optional, under any question)\n" +
    "WHY | why this is the answer   (optional)\n" +
    "TABLE   (the next Fill in the blank group shows as a table)\n" +
    "ROW | Phone number: 0211558809   (a line with no answer, before the next GAP)",
    "white-space:pre-wrap;font-family:monospace;font-size:12px;background:#F5F7FB;" +
    "padding:10px;border-radius:8px;margin:8px 0;line-height:1.6");
  const bulk = document.createElement("textarea");
  bulk.rows = 5;
  bulk.style.cssText = INPUT;
  more.appendChild(bulk);
  const bulkAdd = add(more, "button", "Add these questions", GREY_BTN);
  bulkAdd.type = "button";
  const bulkMsg = add(more, "p", "", "font-size:13px;white-space:pre-wrap");

  bulkAdd.addEventListener("click", () => {
    const parsed = parseQuestions(bulk.value);
    if (parsed.errors.length) {
      bulkMsg.style.color = "#D34A4A";
      bulkMsg.textContent = parsed.errors.join("\n");
      return;
    }
    questions.push(...parsed.questions);
    bulk.value = "";
    bulkMsg.style.color = "#16865B";
    bulkMsg.textContent = "✓ Added " + parsed.questions.reduce((t, q) => t + (q.pick || 1), 0) + " question(s).";
    draw();
  });

  draw();

  return {
    count: () => questions.length,
    redraw: draw,
    raw: () => questions.map(q => ({ ...q, options: q.options ? [...q.options] : undefined })),
    set(newQuestions) {
      questions = newQuestions.map(q => ({ ...q, options: q.options ? [...q.options] : undefined }));
      draw();
    },
    collect(prefix) {
      const errors = [];
      const clean = [];
      const first = numberOffset() + 1;

      questions.forEach((q, i) => {
        if (q.pickNext) return;                              // saved with the first question of its set
        const n = prefix + "Q" + (first + i) + (q.pick ? "–" + (first + i + q.pick - 1) : "") + ": ";
        const text = (q.text || "").trim();

        if (!text) { errors.push(n + "write the question."); return; }

        if (q.pick) {
          const options = q.options.map(o => (o || "").trim());
          const filled = options.filter(Boolean);
          if (filled.length <= q.pick) { errors.push(n + "add at least " + (q.pick + 1) + " choices."); return; }
          if (options.slice(0, filled.length).some(o => !o)) {
            errors.push(n + "fill the choices in order without gaps.");
            return;
          }
          const valid = filled.map((o, k) => String.fromCharCode(65 + k));
          const picked = String(q.answer || "").split(",").filter(l => valid.includes(l));
          if (picked.length !== q.pick) {
            errors.push(n + "tap the " + PICK_WORDS[q.pick] + " correct letters.");
            return;
          }

          const out = { type: "MCQ", pick: q.pick, text, options: filled, answer: picked.sort().join(",") };
          if ((q.instruction || "").trim()) out.instruction = q.instruction.trim();
          if ((q.title || "").trim()) out.title = q.title.trim();
          if ((q.heading || "").trim()) out.heading = q.heading.trim();
          if (q.image) out.image = q.image;
          if ((q.evidence || "").trim()) out.evidence = q.evidence.trim().slice(0, 400);
          if ((q.why || "").trim()) out.why = q.why.trim().slice(0, 1000);
          clean.push(out);
          for (let k = 1; k < q.pick; k++) {
            clean.push({ type: "MCQ", pickNext: true, text, options: filled, answer: out.answer });
          }
          return;
        }

        if (q.type === "MCQ" || q.type === "MATCH") {
          const options = q.options.map(o => (o || "").trim());
          const filled = options.filter(Boolean);
          if (filled.length < 2) { errors.push(n + "add at least two choices."); return; }
          if (options.slice(0, filled.length).some(o => !o)) {
            errors.push(n + "fill the choices in order without gaps.");
            return;
          }
          const shaped = { ...q, options: filled };
          const k = labelsOf(shaped).indexOf(q.answer);
          if (k < 0) { errors.push(n + "tap the correct choice."); return; }

          const out = { type: q.type, text, options: filled, answer: q.answer };
          if (q.type === "MATCH") out.labels = q.labels || "roman";
          if (q.type === "MATCH" && q.lettersOnly) out.lettersOnly = true;
          if ((q.instruction || "").trim()) out.instruction = q.instruction.trim();
          if ((q.title || "").trim()) out.title = q.title.trim();
          if ((q.heading || "").trim()) out.heading = q.heading.trim();
          if (q.image) out.image = q.image;
          if ((q.evidence || "").trim()) out.evidence = q.evidence.trim().slice(0, 400);
          if ((q.why || "").trim()) out.why = q.why.trim().slice(0, 1000);
          clean.push(out);
          return;
        }

        if (!q.answer) {
          errors.push(n + (q.type === "GAP" ? "type the correct answer." : "tap the correct answer."));
          return;
        }

        const out = { type: q.type, text, answer: q.answer };
        if (q.type === "GAP" && q.table) out.table = true;
        if (q.type === "GAP" && Array.isArray(q.rows)) {
          const rows = q.rows.map(r => String(r || "").trim()).filter(Boolean);
          if (rows.length) out.rows = rows;
        }
        if ((q.instruction || "").trim()) out.instruction = q.instruction.trim();
        if ((q.title || "").trim()) out.title = q.title.trim();
        if ((q.heading || "").trim()) out.heading = q.heading.trim();
        if (q.image) out.image = q.image;
        if ((q.evidence || "").trim()) out.evidence = q.evidence.trim().slice(0, 400);
          if ((q.why || "").trim()) out.why = q.why.trim().slice(0, 1000);
        clean.push(out);
      });

      return { questions: clean, errors };
    }
  };
}

// =====================================
// ADMIN: TEST FORM (1 to 3 passages)
// =====================================

function testForm(parent, batches, item, onSave) {
  // Undo / Redo and Student preview (ea-editkit.js), on top of the form
  const tools = editToolbar(parent, {
    read: () => ({
      title: title.value, minutes: minutes.value, testType: testType.value,
      sections: sections.map(s => ({ title: s.title.value, passage: s.passage.value, questions: s.builder.raw() }))
    }),
    write: data => {
      title.value = data.title || "";
      minutes.value = data.minutes;
      testType.value = data.testType;
      rebuild(data.sections);
    },
    preview: openPreview,
    draftKey: "ea-qdraft-reading-" + (item && item.id ? item.id : "new")
  });

  function openPreview() {
    const test = {
      id: "preview",
      title: title.value.trim() || "Untitled test",
      minutes: sections.length === MAX_SECTIONS ? FULL_TEST_MINUTES : Number(minutes.value) || 20,
      module: testType.value,
      sections: sections.map(s => ({ title: s.title.value.trim(), passage: s.passage.value, questions: previewQuestions(s.builder.raw()) }))
    };
    openStudentPreview((box, close, scroller) => {
      previewRun = { box, close, scroller };
      runTest(test, { uid: "preview", name: "Preview" });
    });
  }

  // Step 1 – details
  stepTitle(parent, 1, "Details");

  label(parent, "Title");
  const title = document.createElement("input");
  title.type = "text";
  title.maxLength = 150;
  title.value = item ? item.title || "" : "";
  title.placeholder = "Example: Cambridge-style Reading Test 1";
  title.style.cssText = INPUT;
  parent.appendChild(title);

  label(parent, "Time limit");
  const minutes = document.createElement("select");
  minutes.style.cssText = INPUT;
  [10, 15, 20, 30, 40, 60].forEach(m => {
    const option = document.createElement("option");
    option.value = m;
    option.textContent = m + " minutes";
    minutes.appendChild(option);
  });
  minutes.value = String(item ? item.minutes || 20 : 20);
  if (!minutes.value) minutes.value = "20";
  parent.appendChild(minutes);

  const minutesNote = add(parent, "p",
    "🔒 A full test (3 passages) is always 60 minutes.",
    "display:none;margin:-6px 0 12px;font-size:12px;font-weight:bold;color:#9A6A00");

  function syncMinutes() {
    const full = sections.length === MAX_SECTIONS;
    if (full) minutes.value = String(FULL_TEST_MINUTES);
    minutes.disabled = full;
    minutesNote.style.display = full ? "block" : "none";
  }

  label(parent, "Test type");
  const testType = document.createElement("select");
  testType.style.cssText = INPUT;
  Object.entries(TEST_TYPES).forEach(([value, text]) => {
    const option = document.createElement("option");
    option.value = value;
    option.textContent = text;
    testType.appendChild(option);
  });
  testType.value = item && TEST_TYPES[item.module] ? item.module : "academic";
  parent.appendChild(testType);
  add(parent, "p",
    "Academic students see Academic tests, General Training students see GT tests. " +
    "The band uses the matching official scale.",
    MUTED + ";margin:-6px 0 12px;font-size:12px");

  const getBook = cambridgePicker(parent, item, INPUT);
  const getAudience = audiencePicker(parent, batches, item ? (item.batchIds || []) : ["ALL"], !!(item && item.forMock));

  // Step 2 – passages + questions
  stepTitle(parent, 2, "Passages & Questions");
  add(parent, "p",
    "One passage = quick practice. Add up to 3 passages for a full IELTS " +
    "Reading test (40 questions, 60 minutes).", MUTED + ";margin:0");

  const totalLine = add(parent, "p", "",
    "margin:8px 0;padding:8px 12px;border-radius:10px;background:#111A30;" +
    "color:white;font-size:13px;font-weight:bold");

  const sectionsBox = add(parent, "div");
  const sections = [];
  const folded = {};      // which parts are hidden (kept when the list is rebuilt)

  function offsetOf(k) {
    let n = 0;
    for (let x = 0; x < k; x++) n += sections[x].builder.count();
    return n;
  }

  function refreshTotals() {
    const total = sections.reduce((s, x) => s + (x.builder ? x.builder.count() : 0), 0);
    totalLine.textContent = sections.length + " passage(s) · " + total + " question(s)" +
      (sections.length === 3 ? (total === 40 ? " ✓ full test" : " (a full test has 40)") : "");
  }

  let redrawing = false;

  function redrawAll() {
    if (redrawing) return;
    redrawing = true;
    sections.forEach(s => s.builder && s.builder.redraw());
    redrawing = false;
    refreshTotals();
  }

  function addSection(data) {
    const k = sections.length;
    const box = add(sectionsBox, "div", "",
      "margin:14px 0;padding:14px;border-radius:14px;border:2px solid #E1E6EF;background:#fff");

    const head = add(box, "div", "",
      "display:flex;justify-content:space-between;align-items:center");
    // ▾ / ▸ : hide or show this passage's questions (handy once they are added)
    const fold = add(head, "button", "", "background:none;border:0;padding:4px 0;cursor:pointer;" +
      "display:flex;align-items:center;gap:8px;font:inherit;text-align:left;color:#111A30");
    fold.type = "button";
    const arrow = add(fold, "span", "▾", "font-size:18px;color:#1A2270;width:18px;display:inline-block");
    add(fold, "strong", "📄 Passage " + (k + 1), "font-size:16px;color:#111A30");
    const foldInfo = add(fold, "span", "", "font-size:12px;color:#65718A;font-weight:600");

    const entry = { box };

    if (k > 0) {
      const remove = add(head, "button", "Remove", DANGER_BTN + ";padding:7px 10px;font-size:12px");
      remove.type = "button";
      remove.addEventListener("click", async () => {
        if (!(await eaConfirm("Remove Passage " + (k + 1) + " and its questions?"))) return;
        const index = sections.indexOf(entry);
        sections.splice(index, 1);
        rebuild();
      });
    }

    label(box, "Passage title (optional)");
    const sTitle = document.createElement("input");
    sTitle.type = "text";
    sTitle.maxLength = 150;
    sTitle.value = data.title || "";
    sTitle.style.cssText = INPUT;
    box.appendChild(sTitle);

    label(box, "Passage text – leave an empty line between paragraphs");
    const passage = document.createElement("textarea");
    passage.rows = 9;
    passage.maxLength = 20000;
    passage.value = data.passage || "";
    passage.placeholder = "Paste the reading passage here...";
    passage.style.cssText = INPUT;
    box.appendChild(passage);

    const info = add(box, "p", "", MUTED + ";margin:-6px 0 8px");
    const countParas = () => {
      const paras = paragraphsOf(passage.value);
      const n = paras.length;
      const words = (passage.value.match(/\S+/g) || []).length;
      const own = paras.some(p => p.own);
      const labels = paras.map(p => p.label).filter(Boolean);
      info.textContent = n ? n + " paragraph(s) · " + words + " words" +
        (labels.length ? " · letters " + labels[0] + "–" + labels[labels.length - 1] +
          (own ? " (from the text; paragraphs without a letter show none)" : " (added A, B, C…)") : "") : "";
    };
    passage.addEventListener("input", countParas);
    countParas();

    add(box, "p", "Questions for this passage", "margin:12px 0 4px;font-weight:bold;font-size:14px");

    entry.title = sTitle;
    entry.passage = passage;
    entry.countParas = countParas;
    sections.push(entry);

    entry.builder = questionBuilder(box, data.questions || [],
      () => offsetOf(sections.indexOf(entry)),
      () => { if (!redrawing) setTimeout(redrawAllExcept(entry), 0); });

    const body = document.createElement("div");
    [...box.children].filter(c => c !== head).forEach(c => body.appendChild(c));
    box.appendChild(body);
    const setFold = on => {
      folded[sections.indexOf(entry)] = on;
      body.style.display = on ? "none" : "";
      arrow.textContent = on ? "▸" : "▾";
      foldInfo.textContent = on ? "· " + entry.builder.count() + " question(s) · tap to open" : "";
    };
    fold.addEventListener("click", () => setFold(body.style.display !== "none"));
    if (folded[sections.indexOf(entry)]) setFold(true);

    return entry;
  }

  // Keep numbering in later passages correct when an earlier one changes
  function redrawAllExcept(changed) {
    return () => {
      if (redrawing) return;
      redrawing = true;
      const k = sections.indexOf(changed);
      sections.slice(k + 1).forEach(s => s.builder.redraw());
      redrawing = false;
      refreshTotals();
    };
  }

  function rebuild(datas) {
    const data = datas || sections.map(s => ({
      title: s.title.value,
      passage: s.passage.value,
      questions: rawQuestions(s)
    }));
    sections.length = 0;
    sectionsBox.innerHTML = "";
    data.forEach(d => addSection(d));
    addButton.style.display = sections.length < MAX_SECTIONS ? "block" : "none";
    syncMinutes();
    redrawAll();
  }

  // Raw (possibly unfinished) questions, so nothing typed is lost on rebuild
  function rawQuestions(s) {
    return s.builder.raw();
  }

  const addButton = add(parent, "button", "+ Add another passage", GREY_BTN);
  addButton.type = "button";
  addButton.style.cssText += ";width:100%;margin-top:4px";
  addButton.addEventListener("click", () => {
    addSection({});
    addButton.style.display = sections.length < MAX_SECTIONS ? "block" : "none";
    syncMinutes();
    if (sections.length === 2 && Number(minutes.value) < 40) minutes.value = "40";
    redrawAll();
    sections[sections.length - 1].box.scrollIntoView({ behavior: "smooth", block: "start" });
  });

  const initial = item ? sectionsOf(item) : [{}];
  initial.forEach(d => addSection(d));
  addButton.style.display = sections.length < MAX_SECTIONS ? "block" : "none";
  syncMinutes();
  redrawAll();
  tools.start(parent);

  // Save
  const save = add(parent, "button", item ? "Save Changes" : "✓ Create", BTN);
  save.type = "button";
  save.style.cssText += ";width:100%;margin-top:18px;padding:14px";

  const message = add(parent, "p", "",
    "margin-top:10px;font-size:13px;white-space:pre-wrap;line-height:1.6");

  save.addEventListener("click", async () => {
    message.style.color = "#D34A4A";

    if (!title.value.trim()) { message.textContent = "Step 1: add a title."; return; }

    const errors = [];
    const out = [];

    sections.forEach((s, k) => {
      const prefix = sections.length > 1 ? "Passage " + (k + 1) + " " : "";
      if (!s.passage.value.trim()) errors.push((prefix || "Passage ") + ": paste the text.");
      const result = s.builder.collect(prefix);
      errors.push(...result.errors);
      if (!s.builder.count()) errors.push((prefix || "") + "add at least one question.");
      out.push({
        title: s.title.value.trim(),
        passage: s.passage.value.trim(),
        questions: result.questions
      });
    });

    if (errors.length) {
      message.textContent = "Please fix:\n" + errors.join("\n");
      return;
    }

    save.disabled = true;
    save.textContent = "Saving...";

    try {
      tools.clearDraft();          // saved: the draft is not needed (cleared before the form is drawn again)
      await onSave({
        title: title.value.trim(),
        minutes: sections.length === MAX_SECTIONS
          ? FULL_TEST_MINUTES
          : Number(minutes.value) || 20,
        batchIds: getAudience(),
        forMock: getAudience.isMock(),
        ...getBook(),
        module: testType.value,
        sections: out,
        questionCount: out.reduce((n, s) => n + s.questions.length, 0),
        // Old single-passage fields are cleared so only `sections` is used
        passage: null,
        questions: null
      });
    } catch (error) {
      tools.resumeDraft();
      console.error("Save reading error:", error);
      message.textContent = "Could not save: " + error.message;
      save.disabled = false;
      save.textContent = item ? "Save Changes" : "✓ Create";
    }
  });
}

// =====================================
// ADMIN: LIST
// =====================================

async function renderAdminTests(box) {
  box.innerHTML = "";

  const form = add(box, "div", "", CARD);
  const heading = add(box, "h3", "Reading tests", "margin-top:20px");
  const list = add(box, "div", "Loading...");

  let batches = [];
  let items = [];
  let attempts = [];

  async function load() {
    list.textContent = "Loading...";

    try {
      [batches, items, attempts] = await Promise.all([
        activeBatches(),
        fetchList(query(collection(db, "practiceItems"), where("skill", "==", "reading"))),
        fetchList(collection(db, "practiceAttempts"))
      ]);

      forgetStaffKeys();
      await withStaffKeys(items);
      items.sort((a, b) => toMillis(b.createdAt) - toMillis(a.createdAt));

      form.innerHTML = "";
      add(form, "h3", "Create Reading Practice", "margin:0");


      testForm(form, batches, null, async data => {
        await withTimeout(saveTest(null, {
          skill: "reading",
          task: data.sections.length > 1 ? "reading-full" : "reading",
          ...data,
          createdBy: profile.uid,
          createdByName: profile.name || "Admin",
          createdAt: serverTimestamp()
        }, "reading"));
        await load();
      });

      heading.textContent = "Reading tests (" + items.length + ")";
      list.innerHTML = "";

      if (!items.length) {
        list.textContent = "Nothing created yet.";
        return;
      }

      await (await import("./ea-testlist.js")).organiseTests({
        skill: "reading", label: "Reading", list, form, items, batches, attempts, me: profile,
        card: itemCard, reload: load,
        audience: item => audienceText(item, batches),
        facts: item => [TEST_TYPES[item.module] || "",
          isFullTest(item) ? "Full test · " + sectionsOf(item).length + " passages" : "",
          allQuestions(item).length + " Q", minutesOf(item) + " min",
          item.cambridgeBook ? "Cambridge " + item.cambridgeBook + " · Test " + (item.cambridgeTest || 1) : ""],
        results: () => renderAdminReading("results")
      });

    } catch (error) {
      console.error("Admin reading load error:", error);
      list.textContent = "Unable to load: " + error.message;
    }
  }

  function itemCard(item) {
    const used = attempts.filter(a => a.practiceId === item.id).length;

    const card = document.createElement("div");
    card.style.cssText = CARD;

    if (isFullTest(item)) badge(card, "Full test · " + sectionsOf(item).length + " passages",
      "#111A30", "#C9A45C");
    badge(card, TEST_TYPES[item.module] || "Type not set", "#FFF6E3", "#7A5A12");
    badge(card, allQuestions(item).length + " questions", "#E8EDFF", "#344A9A");
    badge(card, minutesOf(item) + " min", "#FFF3DC", "#9A6A00");
    badge(card, used + " attempt(s)", "#F1E8FF", "#6A3DB8");

    add(card, "h3", item.title || "Reading test", "margin:8px 0 4px");
    add(card, "p", "Visible to: " + audienceText(item, batches),
      "font-weight:bold;color:#16865B;font-size:13px");

    // When it was added and last changed
    const when = v => {
      const ms = toMillis(v);
      if (!ms) return "";
      const d = new Date(ms);
      return d.toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" }) + ", " +
        d.toLocaleTimeString("en-US", { hour: "numeric", minute: "2-digit" });
    };
    const dates = add(card, "div", "", "display:flex;flex-wrap:wrap;gap:4px 16px;margin:6px 0 0;font-size:12.5px;color:#65718A");
    if (when(item.createdAt)) add(dates, "span", "Added: " + when(item.createdAt) + (item.createdByName ? " by " + item.createdByName : ""));
    if (when(item.updatedAt)) add(dates, "span", "Modified: " + when(item.updatedAt) + (item.updatedByName ? " by " + item.updatedByName : ""),
      "color:#9A6A00;font-weight:600");

    const buttons = add(card, "div", "", "display:flex;flex-wrap:wrap;gap:8px;margin-top:12px");
    const editBtn = add(buttons, "button", "Edit", BTN);
    editBtn.type = "button";
    const delBtn = add(buttons, "button", "Delete", DANGER_BTN);
    delBtn.type = "button";

    const edit = add(card, "div", "",
      "display:none;margin-top:14px;padding-top:12px;border-top:1px solid #E1E6EF");

    let built = false;

    editBtn.addEventListener("click", () => {
      if (!built) {
        if (used) {
          add(edit, "p",
            "Students have already done this test. Changing questions or answers " +
            "changes how their old results are marked.",
            "color:#9A6A00;font-size:13px;line-height:1.5");
        }
        testForm(edit, batches, item, async data => {
          await withTimeout(saveTest(item.id, {
            ...data,
            updatedAt: serverTimestamp(),
            updatedByName: profile.name || "Admin",
            task: data.sections.length > 1 ? "reading-full" : "reading"
          }, "reading"));
          await load();
        });
        built = true;
      }
      edit.style.display = edit.style.display === "none" ? "block" : "none";
    });

    delBtn.addEventListener("click", async () => {
      if (used) {
        // Students' scores stay in their results; only the questions go
        if (!(await eaConfirm("Delete \"" + item.title + "\" for ever?\n" +
          "Students did this test " + used + " time(s). Their scores stay in Results, but " +
          "they will not see these questions and answers again. To only hide it from " +
          "students, choose Cancel, then Edit and pick \"Hidden\".",
          { typeWord: "DELETE", ok: "Delete for ever", danger: true }))) return;
      } else if (!(await eaConfirm("Delete \"" + item.title + "\" permanently?"))) return;

      delBtn.disabled = true;
      try {
        await withTimeout(deleteDoc(doc(db, "practiceItems", item.id)));
        await deleteDoc(doc(db, "practiceKeys", item.id)).catch(() => {});
        await load();
      } catch (error) {
        alert("Could not delete: " + error.message);
        delBtn.disabled = false;
      }
    });

    return card;
  }

  await load();
}

async function renderAdminReading(tab = "tests") {
  const content = $("pageContent");
  if (!content) return;

  content.innerHTML = `
    <div style="padding:5px">
      <h2>📖 Reading Practice</h2>
      <p style="${MUTED}">
        Create single passages or full 3-passage tests. Students are
        marked automatically and get a band score.
      </p>
      <div style="display:flex;gap:8px;margin:12px 0">
        <button id="arTabP" type="button"></button>
        <button id="arTabR" type="button"></button>
      </div>
      <div id="arBox"></div>
    </div>
  `;

  const tabP = $("arTabP");
  const tabR = $("arTabR");
  tabP.textContent = "Tests";
  tabR.textContent = "Student Results";
  tabP.style.cssText = (tab === "tests" ? BTN : GREY_BTN) + ";flex:1";
  tabR.style.cssText = (tab === "results" ? BTN : GREY_BTN) + ";flex:1";
  tabP.addEventListener("click", () => renderAdminReading("tests"));
  tabR.addEventListener("click", () => renderAdminReading("results"));

  try {
    profile = await loadProfile();
  } catch (error) {
    $("arBox").textContent = error.message;
    return;
  }

  if (tab === "results") await renderResults($("arBox"));
  else await renderAdminTests($("arBox"));
}

// =====================================
// CONNECT TO THE APP
// =====================================

function addButtons() {
  const adminAnchor = document.querySelector('#adminDashboard [data-page="adminTestResults"]');

  if (adminAnchor && !document.querySelector('[data-page="adminReading"]')) {
    const button = document.createElement("button");
    button.className = "tool-item";
    button.dataset.page = "adminReading";
    button.innerHTML = "📖 <span>Reading Practice</span> ›";
    adminAnchor.before(button);
  }

  const teacherList = document.querySelector("#teacherDashboard .tools-list");

  if (teacherList && !document.querySelector('[data-page="teacherReading"]')) {
    const button = document.createElement("button");
    button.className = "tool-item";
    button.dataset.page = "teacherReading";
    button.innerHTML = "📖 <span>Reading Results</span> ›";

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
    console.error("Reading profile error:", error);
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

  if (page === "reading" && profile.role === "student") {
    handler = renderStudentReading;
  } else if (page === "teacherReading" && profile.role === "teacher") {
    handler = renderTeacherReading;
  } else if (page === "adminReading" && (profile.role === "admin" || (profile.role === "teacher" && Array.isArray(profile.permissions) && profile.permissions.includes("tests")))) {
    handler = () => renderAdminReading("tests");
  }

  if (!handler) return;

  event.preventDefault();
  event.stopImmediatePropagation();

  showContent();
  handler();
}, true);

// shared with My mistakes and the Cambridge IELTS page
registerSkill("reading", {
  isCorrect, answerLabel, correctLabel, allQuestions, sectionsOf, sectionStarts, labelsOf, mark,
  bandOf: (item, a) => { const d = readAttempt(a); return d.pending ? null : bandEstimate(d.correct, d.total, bandModuleFor(item)); },
  open: (item, me) => { showContent(); return renderTest(item, me); },
  review: (item, attempt) => { showContent(); renderReview(item, attempt, false); }
});
