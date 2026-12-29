// =====================================================
// ENGLISH ACHIEVERS
// STUDENTS MUST TYPE THEIR ANSWERS – LIKE THE REAL EXAM
// For student accounts:
//  - big text boxes (Writing): blocks paste, drag-and-drop and
//    keyboard clipboard inserts
//  - small answer boxes in Reading / Listening: copy-paste IS allowed
//    (like the computer-delivered IELTS), see copy-guard.js
// In every answer box:
//  - turns off spell-check, autocorrect, auto-capitals and
//    suggestions as far as the phone allows
// Teachers and Admin are not affected.
// =====================================================

import {
  auth, db, doc, getDoc, onAuthStateChanged
} from "./firebase.js";

// Largest amount of text one keystroke may add.
// A single suggested word stays below this.
const MAX_SINGLE_INSERT = 20;

let isStudent = false;
const lastValue = new WeakMap();

onAuthStateChanged(auth, async user => {
  isStudent = false;
  if (!user) return;

  try {
    const snap = await getDoc(doc(db, "users", user.uid));
    isStudent = snap.exists() && snap.data().role === "student";
    if (isStudent) examFieldsIn(document.getElementById("pageContent"));
  } catch (error) {
    console.error("No-paste profile error:", error);
  }
});

// Answer boxes: every text area, plus inputs marked as answers
function isAnswerField(target) {
  return (target instanceof HTMLTextAreaElement && !target.closest(".ux"))   /* not the pages of ea-ui.js, such as Ask my teacher */ ||
    (target instanceof HTMLInputElement && target.dataset.answer === "1");
}

function isAnswerBox(target) {
  return isStudent && isAnswerField(target) && !!target.closest("#pageContent");
}

// Paste is blocked only in the big text boxes (Writing)
function noPasteBox(target) {
  return isAnswerBox(target) && target instanceof HTMLTextAreaElement;
}

// No spell-check, autocorrect or suggestions – spelling counts in IELTS
function examField(box) {
  if (!isAnswerField(box) || box.dataset.examReady) return;
  box.dataset.examReady = "1";
  box.spellcheck = false;
  box.setAttribute("autocorrect", "off");
  box.setAttribute("autocapitalize", "off");
  box.setAttribute("autocomplete", "off");
  box.setAttribute("data-gramm", "false");          // Grammarly off
  box.setAttribute("data-enable-grammarly", "false");
}

function examFieldsIn(root) {
  if (!isStudent || !root || !root.querySelectorAll) return;
  if (isAnswerField(root)) examField(root);
  root.querySelectorAll("textarea, input[data-answer='1']").forEach(examField);
}

// Apply to answer boxes as soon as a page draws them
const observer = new MutationObserver(changes => {
  if (!isStudent) return;
  changes.forEach(change => change.addedNodes.forEach(node => {
    if (node.nodeType === 1 && node.closest && node.closest("#pageContent")) examFieldsIn(node);
  }));
});

function watch() {
  const page = document.getElementById("pageContent");
  if (page) observer.observe(page, { childList: true, subtree: true });
  else setTimeout(watch, 500);
}
watch();

function warn() {
  const old = document.getElementById("noPasteToast");
  if (old) old.remove();

  const toast = document.createElement("div");
  toast.id = "noPasteToast";
  toast.textContent =
    "Copy-paste is not allowed. Please type your answer, like in the real exam.";
  toast.style.cssText =
    "position:fixed;left:12px;right:12px;bottom:90px;z-index:9999;" +
    "background:#C0392B;color:white;padding:13px 14px;" +
    "border-radius:10px;font-size:14px;font-weight:bold;" +
    "line-height:1.5;box-shadow:0 6px 20px rgba(0,0,0,.3)";

  document.body.appendChild(toast);
  setTimeout(() => toast.remove(), 3500);
}

function block(event) {
  if (!noPasteBox(event.target)) return;
  event.preventDefault();
  warn();
}

// Normal paste, drag-and-drop, and copying answers out
document.addEventListener("paste", block, true);
document.addEventListener("drop", block, true);

// Paste through the browser menu or keyboard
document.addEventListener("beforeinput", event => {
  if (!noPasteBox(event.target)) return;

  const type = event.inputType || "";
  const data = typeof event.data === "string" ? event.data : "";

  if (
    type.startsWith("insertFromPaste") ||
    type === "insertFromDrop" ||
    type === "insertFromYank" ||
    type === "insertReplacementText" ||        // autocorrect replacing a word
    data.length > MAX_SINGLE_INSERT
  ) {
    event.preventDefault();
    if (type !== "insertReplacementText") warn();
  }
}, true);

// Remember the text before each change
document.addEventListener("focusin", event => {
  const box = event.target;
  if (!isAnswerBox(box)) return;

  examField(box);
  lastValue.set(box, box.value);

  // Show students that big boxes are typing-only.
  if (!(box instanceof HTMLTextAreaElement)) return;
  const next = box.nextElementSibling;
  if (!next || !next.classList.contains("typing-only-note")) {
    const note = document.createElement("p");
    note.className = "typing-only-note";
    note.textContent = "✍️ Typing only – copy-paste and autocorrect are off";
    note.style.cssText =
      "margin:-6px 0 10px;color:#9A6A00;font-size:12px;font-weight:bold";
    box.after(note);
  }
}, true);

// Phone keyboards can insert clipboard text as if it were typed.
// If one change adds a large block of text at once, undo it.
document.addEventListener("input", event => {
  const box = event.target;
  if (!noPasteBox(box)) return;

  const before = lastValue.has(box) ? lastValue.get(box) : "";
  const added = box.value.length - before.length;

  if (added > MAX_SINGLE_INSERT) {
    event.stopImmediatePropagation();

    const position = Math.max(0, box.selectionStart - added);
    box.value = before;
    box.setSelectionRange(position, position);

    warn();
    return;
  }

  lastValue.set(box, box.value);
}, true);
