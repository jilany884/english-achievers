// =====================================================
// ENGLISH ACHIEVERS
// VOCABULARY BUILDER + GRAMMAR LESSONS
// Admin: creates for any batch (or all active batches)
// Teacher: creates for their own batches only
// Student: studies materials for their batch
// =====================================================

import {
  auth, db, doc, getDoc, getDocs, setDoc, updateDoc, deleteDoc,
  collection, query, where, serverTimestamp, onAuthStateChanged
} from "./firebase.js";
import { LOOK, withIcon, heroTitle, iconTile, emptyCard } from "./ea-premium.js";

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

const KINDS = {
  vocabulary: { label: "Vocabulary", icon: "📚" },
  grammar: { label: "Grammar", icon: "📘" }
};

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

function field(parent, type, value = "", placeholder = "") {
  const el = document.createElement(type === "textarea" ? "textarea" : "input");
  if (type !== "textarea") el.type = type;
  el.value = value;
  el.placeholder = placeholder;
  el.style.cssText = INPUT;
  parent.appendChild(el);
  return el;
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

function teacherBatchIds(p) {
  return (Array.isArray(p.assignedBatches) ? p.assignedBatches : [])
    .map(item => typeof item === "string" ? item : item?.id)
    .filter(Boolean);
}

async function myBatches(p) {
  const all = await fetchList(query(
    collection(db, "batches"), where("status", "==", "active")
  ));

  const batches = all
    .map(b => ({ id: b.id, name: b.name || b.id }))
    .sort((a, b) => a.name.localeCompare(b.name));

  if (p.role === "admin") return batches;

  const ids = teacherBatchIds(p);
  return batches.filter(b => ids.includes(b.id));
}

// "word | meaning | example" per line
function parseWords(text) {
  return text.split("\n")
    .map(line => line.trim())
    .filter(Boolean)
    .slice(0, 200)
    .map(line => {
      const [word, meaning, example] = line.split("|").map(s => (s || "").trim());
      return {
        word: (word || "").slice(0, 100),
        meaning: (meaning || "").slice(0, 300),
        example: (example || "").slice(0, 300)
      };
    })
    .filter(w => w.word);
}

function wordsToText(words) {
  return (Array.isArray(words) ? words : [])
    .map(w => [w.word, w.meaning, w.example].filter((v, i) => i === 0 || v)
      .join(" | "))
    .join("\n");
}

function addLink(parent, url) {
  if (!url) return;
  const a = document.createElement("a");
  a.href = url;
  a.target = "_blank";
  a.rel = "noopener";
  a.textContent = "🔗 Open extra resource";
  a.style.cssText =
    "display:inline-block;margin-top:10px;color:#1746a2;font-weight:bold";
  parent.appendChild(a);
}

// =====================================
// DICTIONARY + PRONUNCIATION
// English definitions come from the free dictionaryapi.dev service.
// Words from the student's own word sets (with Bangla) are shown first.
// =====================================

function toast(text) {
  const old = document.getElementById("vocabToast");
  if (old) old.remove();

  const box = document.createElement("div");
  box.id = "vocabToast";
  box.textContent = text;
  box.style.cssText =
    "position:fixed;left:12px;right:12px;bottom:90px;z-index:9999;" +
    "background:#111A30;color:white;padding:12px 14px;border-radius:10px;" +
    "font-size:14px;line-height:1.5;box-shadow:0 6px 20px rgba(0,0,0,.3)";
  document.body.appendChild(box);
  setTimeout(() => box.remove(), 3000);
}

// One shared player. It is "unlocked" during the tap itself, because
// some app previews only allow sound that starts directly from a tap.
const player = new Audio();
const SILENT =
  "data:audio/wav;base64,UklGRiQAAABXQVZFZm10IBAAAAABAAEARKwAAIhYAQACABAAZGF0YQAAAAA=";

function unlockPlayer() {
  try {
    player.src = SILENT;
    const result = player.play();
    if (result && result.catch) result.catch(() => {});
  } catch (error) {
    // Ignore; the real play below will report any problem.
  }
}

function playUrl(url) {
  player.pause();
  player.src = url;
  return player.play();
}

function deviceVoice(word) {
  if (!window.speechSynthesis || typeof SpeechSynthesisUtterance !== "function") {
    return false;
  }

  try {
    window.speechSynthesis.cancel();
    const voice = new SpeechSynthesisUtterance(word);
    voice.lang = "en-GB";
    voice.rate = 0.85;
    window.speechSynthesis.speak(voice);
    return true;
  } catch (error) {
    return false;
  }
}

// 1. Real recorded pronunciation from the online dictionary
// 2. The phone's own voice, if the app or browser supports it
async function speak(word) {
  const clean = (word || "").trim().split(/\s+/)[0];
  if (!clean) return;

  // Must happen before any waiting, while the tap is still "fresh".
  unlockPlayer();

  let hadRecording = false;

  try {
    const entries = await lookupOnline(clean);
    const audio = (entries || [])
      .flatMap(e => e.phonetics || [])
      .find(p => p.audio);

    if (audio) {
      hadRecording = true;
      await playUrl(audio.audio);
      return;
    }
  } catch (error) {
    // Offline, or the preview blocked the sound; try the phone's voice next.
  }

  if (deviceVoice(clean)) return;

  toast(hadRecording
    ? "Sound is blocked in this preview window. It works in Chrome."
    : "No recorded pronunciation for \"" + clean +
      "\" here. It plays with the phone's voice in Chrome.");
}

function speakButton(parent, word, style = "") {
  const button = add(parent, "button", "🔊", style ||
    "border:0;background:#E8EDFF;color:#344A9A;border-radius:20px;" +
    "padding:6px 10px;font-size:15px");
  button.type = "button";
  button.title = "Listen";
  button.addEventListener("click", event => {
    event.stopPropagation();
    speak(word);
  });
  return button;
}

const dictionaryCache = new Map();

async function lookupOnline(word) {
  const key = word.toLowerCase();
  if (dictionaryCache.has(key)) return dictionaryCache.get(key);

  const response = await fetch(
    "https://api.dictionaryapi.dev/api/v2/entries/en/" +
    encodeURIComponent(key)
  );

  if (response.status === 404) {
    dictionaryCache.set(key, null);
    return null;
  }

  if (!response.ok) {
    throw new Error("Dictionary service is not available right now.");
  }

  const data = await response.json();
  dictionaryCache.set(key, data);
  return data;
}

async function showDefinition(box, word, localWords = []) {
  box.innerHTML = "";
  const term = word.trim();
  if (!term) return;

  const lower = term.toLowerCase();

  // 1. From the student's own word sets
  const local = localWords.filter(w =>
    (w.word || "").toLowerCase() === lower
  );

  local.forEach(w => {
    const m = splitMeaning(w.meaning);
    const card = add(box, "div", "",
      "padding:14px;margin:10px 0;border-radius:12px;background:#FFF6E3;" +
      "border-left:4px solid #C9A45C;color:#17233B");

    add(card, "p", "📚 From your lesson" + (w.set ? ": " + w.set : ""),
      "margin:0 0 6px;font-size:12px;font-weight:bold;color:#9A6A00");

    const top = add(card, "div", "",
      "display:flex;align-items:center;gap:8px");
    add(top, "strong", w.word, "font-size:20px;color:#111A30");
    speakButton(top, w.word);

    if (m.en) add(card, "p", m.en, "margin:8px 0 0;line-height:1.5");
    if (m.bn) {
      add(card, "p", m.bn,
        "display:inline-block;margin:8px 0 0;padding:3px 10px;" +
        "border-radius:20px;background:#C9A45C;color:#111A30;" +
        "font-weight:bold");
    }
    if (w.example) {
      addExample(card, "“" + w.example + "”", w.word,
        "margin:10px 0 0;font-style:italic;color:#45506A;line-height:1.6");
    }
  });

  // 2. Online English dictionary
  const online = add(box, "div", "Looking up \"" + term + "\"...",
    MUTED + ";margin:10px 0");

  try {
    const entries = await lookupOnline(term);
    online.innerHTML = "";
    online.style.cssText = "";

    if (!entries || !entries.length) {
      add(online, "p",
        local.length
          ? "No extra English dictionary entry found."
          : "No definition found for \"" + term + "\". Check the spelling.",
        MUTED + ";margin:10px 0");
      return;
    }

    const entry = entries[0];
    const card = add(online, "div", "", CARD);

    add(card, "p", "📖 English dictionary",
      "margin:0 0 6px;font-size:12px;font-weight:bold;color:#344A9A");

    const top = add(card, "div", "",
      "display:flex;align-items:center;gap:8px;flex-wrap:wrap");
    add(top, "strong", entry.word, "font-size:22px;color:#111A30");

    const phonetic = entry.phonetic ||
      ((entry.phonetics || []).find(p => p.text) || {}).text;
    if (phonetic) add(top, "span", phonetic, "color:#65718A;font-size:15px");

    speakButton(top, entry.word);

    entries.flatMap(e => e.meanings || []).slice(0, 4).forEach(meaning => {
      add(card, "p", meaning.partOfSpeech,
        "display:inline-block;margin:14px 0 4px;padding:2px 10px;" +
        "border-radius:20px;background:#E8EDFF;color:#344A9A;" +
        "font-size:12px;font-weight:bold;font-style:italic");

      const ol = add(card, "ol", "",
        "margin:4px 0 0;padding-left:20px;line-height:1.6");

      (meaning.definitions || []).slice(0, 3).forEach(def => {
        const li = add(ol, "li", def.definition, "margin:6px 0");
        if (def.example) {
          add(li, "p", "“" + def.example + "”",
            "margin:4px 0 0;color:#65718A;font-style:italic;font-size:14px");
        }
      });

      const synonyms = (meaning.synonyms || []).slice(0, 6);
      if (synonyms.length) {
        add(card, "p", "Synonyms: " + synonyms.join(", "),
          "margin:8px 0 0;font-size:13px;color:#16865B");
      }
    });

  } catch (error) {
    online.textContent =
      "Could not reach the online dictionary. Check your internet connection.";
  }
}

function buildDictionary(parent, localWords) {
  const card = add(parent, "div", "", LOOK.fullCard + ";margin:0 0 18px");

  withIcon(add(card, "h3", "", "margin:0 0 4px;font-size:18px;color:white"), "search", "Dictionary", { size: 18 });
  add(card, "p",
    "Look up any English word – meaning, pronunciation, examples and synonyms.",
    "margin:0 0 12px;color:" + LOOK.sub + ";font-size:13px;line-height:1.5");

  const row = add(card, "div", "", "display:flex;gap:8px");

  const input = document.createElement("input");
  input.type = "search";
  input.placeholder = "Type a word, e.g. sustainable";
  input.autocapitalize = "off";
  input.autocomplete = "off";
  input.style.cssText =
    "flex:1;padding:12px;border:0;border-radius:9px;font-size:15px;" +
    "color:#17233B;background:white";
  row.appendChild(input);

  const go = add(row, "button", "Search",
    "padding:12px 16px;border:0;border-radius:9px;font-weight:bold;" +
    "background:#fff;color:#283593");
  go.type = "button";

  const results = add(parent, "div");

  const search = () => {
    const word = input.value.trim().split(/\s+/)[0] || "";
    if (word) showDefinition(results, word, localWords);
  };

  go.addEventListener("click", search);
  input.addEventListener("keydown", event => {
    if (event.key === "Enter") search();
  });
}

// =====================================
// STUDENT: LIST
// =====================================

async function renderStudentList(kind) {
  const content = $("pageContent");
  if (!content) return;

  const info = KINDS[kind];

  const voc = kind === "vocabulary";
  content.innerHTML = "";
  const page = add(content, "div", "", "padding:4px 2px 20px");
  const hero = add(page, "div", "", LOOK.hero);
  add(hero, "div", "", LOOK.glow);
  add(hero, "p", "MATERIALS · " + info.label.toUpperCase(),
    "position:relative;margin:0;font-size:11px;letter-spacing:2px;color:" + LOOK.eyebrow + ";font-weight:bold");
  heroTitle(add(hero, "h2", "", "position:relative;margin:8px 0 6px;font-size:23px;color:white"),
    voc ? "library" : "grammar", voc ? "Vocabulary Builder" : "Grammar Lessons");
  add(hero, "p", voc
    ? "Study word sets with flashcards. Tap a card to see the meaning."
    : "Lessons prepared by your teachers and English Achievers.",
    "position:relative;margin:0;font-size:13px;line-height:1.5;color:" + LOOK.sub);
  add(page, "div", "Loading...", "margin-top:14px").id = "smList";

  const list = $("smList");

  try {
    const me = await loadProfile();

    if (!me.batchId) {
      list.textContent = "";
      emptyCard(list, { icon: "users", title: "No batch yet",
        text: "You have not been assigned to a batch yet. Please ask your teacher." });
      return;
    }

    const items = (await fetchList(query(
      collection(db, "materials"), where("batchId", "==", me.batchId)
    )))
      .filter(m => m.kind === kind)
      .sort((a, b) => toMillis(b.createdAt) - toMillis(a.createdAt));

    list.innerHTML = "";

    if (kind === "vocabulary") {
      const localWords = items.flatMap(item =>
        (item.words || []).map(w => ({ ...w, set: item.title }))
      );
      buildDictionary(list, localWords);
      withIcon(add(list, "h3", "", "margin:6px 0 10px;color:" + LOOK.ink), "library", "My Word Sets", { size: 18 });
    }

    if (!items.length) {
      emptyCard(list, { icon: voc ? "library" : "grammar", small: voc,
        title: voc ? "No word sets yet" : "No lessons yet",
        text: "Your teacher has not added any here yet. Please check back later." });
      return;
    }

    items.forEach(item => {
      const card = document.createElement("div");
      card.style.cssText = LOOK.card + ";cursor:pointer";

      const top = add(card, "div", "", "display:flex;gap:12px;align-items:flex-start");
      iconTile(top, voc ? "library" : "grammar", !voc);
      const text = add(top, "div", "", "flex:1;min-width:0");
      if (item.level) badge(text, item.level, "#ECEEFB", "#283593");
      if (voc) badge(text, (item.words || []).length + " words", "#E5F4EC", "#17724B");
      add(text, "h3", item.title || "Untitled", "margin:6px 0 2px;color:" + LOOK.ink);
      add(text, "p", "By " + (item.createdByName || "English Achievers"), "margin:0;font-size:13px;color:" + LOOK.muted);

      const open = add(card, "button", "", LOOK.btn(false));
      open.type = "button";
      withIcon(open, "go", voc ? "Study flashcards" : "Read lesson", { size: 17, after: true });

      const go = () => kind === "vocabulary"
        ? renderFlashcards(item)
        : renderLesson(item);

      card.addEventListener("click", go);

      list.appendChild(card);
    });

  } catch (error) {
    console.error("Student materials error:", error);
    list.textContent = "Unable to load: " + error.message;
  }
}

function backButton(parent, kind) {
  const back = add(parent, "button",
    "← Back to " + (kind === "vocabulary" ? "Vocabulary" : "Grammar"), GREY_BTN);
  back.type = "button";
  back.addEventListener("click", event => {
    event.stopPropagation();
    renderStudentList(kind);
  });
}

// =====================================
// STUDENT: FLASHCARDS + WORD LIST
// =====================================

// "to make less harmful (প্রশমিত করা)" → English + Bangla parts
function splitMeaning(meaning) {
  const text = (meaning || "").trim();
  const match = text.match(/^(.*?)\s*\(([^()]*)\)\s*$/);
  if (match && match[1]) return { en: match[1], bn: match[2] };
  return { en: text, bn: "" };
}

// Writes an example sentence with the studied word highlighted.
function addExample(parent, sentence, word, style) {
  const box = add(parent, "p", "", style);
  if (!sentence) return box;

  const stem = word.toLowerCase().slice(0, Math.max(4, word.length - 2));
  const safe = stem.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const parts = sentence.split(new RegExp("(\\b" + safe + "\\w*)", "i"));

  parts.forEach((part, i) => {
    if (i % 2 === 1) {
      add(box, "strong", part,
        "color:#B18A42;font-style:normal;font-weight:bold");
    } else if (part) {
      box.appendChild(document.createTextNode(part));
    }
  });

  return box;
}

function knownKey(item) {
  const uid = auth.currentUser ? auth.currentUser.uid : "guest";
  return "ea-known-" + uid + "-" + item.id;
}

function loadKnown(item) {
  try {
    return new Set(JSON.parse(localStorage.getItem(knownKey(item)) || "[]"));
  } catch (error) {
    return new Set();
  }
}

function saveKnown(item, set) {
  try {
    localStorage.setItem(knownKey(item), JSON.stringify([...set]));
  } catch (error) {
    // Progress on this device only; safe to ignore.
  }
}

function renderFlashcards(item) {
  const content = $("pageContent");
  content.innerHTML = "";
  window.scrollTo(0, 0);

  const wrap = add(content, "div", "", "padding:5px");
  backButton(wrap, "vocabulary");

  const all = (item.words || []).filter(w => w && w.word);
  const known = loadKnown(item);

  // Title banner
  const head = add(wrap, "div", "",
    "margin-top:16px;padding:18px 20px;border-radius:16px;color:white;" +
    "background:linear-gradient(125deg,#111A30,#30466E)");

  const tags = add(head, "div");
  if (item.level) {
    add(tags, "span", item.level,
      "display:inline-block;padding:4px 10px;border-radius:20px;" +
      "font-size:12px;font-weight:bold;background:#C9A45C;color:#111A30;" +
      "margin-right:6px");
  }
  add(tags, "span", all.length + " words",
    "display:inline-block;padding:4px 10px;border-radius:20px;" +
    "font-size:12px;font-weight:bold;background:#FFFFFF22;color:white");

  add(head, "h2", item.title || "Vocabulary",
    "margin:10px 0 6px;font-size:21px;line-height:1.3");

  const progressText = add(head, "p", "",
    "color:#D0D7E7;font-size:12px;margin:0 0 8px");
  const progressBar = add(head, "div", "",
    "height:7px;background:#FFFFFF22;border-radius:6px;overflow:hidden");
  const progressFill = add(progressBar, "div", "",
    "height:100%;width:0;background:#C9A45C;transition:width .3s");

  function updateProgress() {
    const count = all.filter(w => known.has(w.word)).length;
    progressText.textContent =
      "You know " + count + " of " + all.length + " words";
    progressFill.style.width =
      (all.length ? Math.round((count / all.length) * 100) : 0) + "%";
  }

  if (!all.length) {
    add(wrap, "p", "This set has no words yet.", MUTED + ";margin-top:14px");
    return;
  }

  // Tabs
  const tabs = add(wrap, "div", "",
    "display:flex;background:#E8EDFF;border-radius:10px;padding:4px;" +
    "margin:16px 0 12px");
  const tabCards = add(tabs, "button", "🃏 Flashcards", "");
  const tabList = add(tabs, "button", "📋 Word list", "");
  [tabCards, tabList].forEach(t => { t.type = "button"; });

  const cardsView = add(wrap, "div");
  const listView = add(wrap, "div");

  function selectTab(name) {
    const on = "flex:1;padding:10px;border:0;border-radius:8px;" +
      "font-weight:bold;background:white;color:#111A30;" +
      "box-shadow:0 2px 6px #0000000F";
    const off = "flex:1;padding:10px;border:0;border-radius:8px;" +
      "background:transparent;color:#65718A";

    tabCards.style.cssText = name === "cards" ? on : off;
    tabList.style.cssText = name === "list" ? on : off;
    cardsView.style.display = name === "cards" ? "block" : "none";
    listView.style.display = name === "list" ? "block" : "none";

    if (name === "list") buildList();
  }

  tabCards.addEventListener("click", () => selectTab("cards"));
  tabList.addEventListener("click", () => selectTab("list"));

  // ----- Flashcards -----

  let deck = [...all];
  let index = 0;
  let flipped = false;

  const counter = add(cardsView, "p", "", MUTED + ";text-align:center");

  const card = add(cardsView, "div", "",
    "min-height:250px;display:flex;flex-direction:column;" +
    "justify-content:center;align-items:center;text-align:center;" +
    "padding:24px 20px;margin:8px 0 12px;border-radius:18px;" +
    "cursor:pointer;user-select:none;color:white;" +
    "background:linear-gradient(125deg,#111A30,#30466E);" +
    "box-shadow:0 10px 30px #11193022");

  const knownTag = add(card, "span", "✓ You know this",
    "display:none;padding:4px 10px;border-radius:20px;font-size:12px;" +
    "font-weight:bold;background:#16865B;color:white;margin-bottom:10px");
  const front = add(card, "h2", "", "font-size:32px;margin:0");
  const back = add(card, "div", "", "display:none;margin-top:14px;width:100%");
  const english = add(back, "p", "", "font-size:17px;line-height:1.5;margin:0");
  const bangla = add(back, "p", "",
    "display:inline-block;margin:10px 0 0;padding:5px 12px;" +
    "border-radius:20px;background:#C9A45C;color:#111A30;" +
    "font-size:16px;font-weight:bold");
  const exampleBox = add(back, "div", "",
    "margin-top:14px;padding:10px 12px;border-radius:10px;" +
    "background:#FFFFFF14;font-size:14px;line-height:1.6;" +
    "font-style:italic;color:#E4E8F2");
  const hint = add(card, "p", "",
    "font-size:12px;color:#C9A45C;margin:16px 0 0");

  function showCard() {
    const w = deck[index];
    const m = splitMeaning(w.meaning);

    counter.textContent = "Card " + (index + 1) + " of " + deck.length;
    front.textContent = w.word;
    english.textContent = m.en || "(no meaning added)";
    bangla.textContent = m.bn;
    bangla.style.display = m.bn ? "inline-block" : "none";

    exampleBox.innerHTML = "";
    if (w.example) {
      addExample(exampleBox, "“" + w.example + "”", w.word, "margin:0");
      exampleBox.style.display = "block";
    } else {
      exampleBox.style.display = "none";
    }

    knownTag.style.display = known.has(w.word) ? "inline-block" : "none";
    back.style.display = flipped ? "block" : "none";
    hint.textContent = flipped ? "Tap to hide" : "👆 Tap to see the meaning";
    knowBtn.textContent = known.has(w.word)
      ? "↩ Mark as still learning"
      : "✓ I know this word";
  }

  card.addEventListener("click", () => {
    flipped = !flipped;
    showCard();
  });

  const tools = add(cardsView, "div", "",
    "display:flex;gap:8px;margin-bottom:8px");

  const listenBtn = add(tools, "button", "🔊 Listen", GREY_BTN);
  listenBtn.type = "button";
  listenBtn.style.flex = "1";
  listenBtn.addEventListener("click", () => speak(deck[index].word));

  const dictBtn = add(tools, "button", "📖 Dictionary", GREY_BTN);
  dictBtn.type = "button";
  dictBtn.style.flex = "1";

  const dictPanel = add(cardsView, "div");

  dictBtn.addEventListener("click", () => {
    if (dictPanel.childElementCount) {
      dictPanel.innerHTML = "";
      return;
    }
    showDefinition(dictPanel, deck[index].word);
  });

  const nav = add(cardsView, "div", "", "display:flex;gap:8px");

  const prev = add(nav, "button", "← Previous", GREY_BTN);
  prev.type = "button";
  prev.style.flex = "1";

  const next = add(nav, "button", "Next →", BTN);
  next.type = "button";
  next.style.flex = "1";

  const knowBtn = add(cardsView, "button", "", "");
  knowBtn.type = "button";
  knowBtn.style.cssText =
    "width:100%;padding:12px;margin-top:8px;border:0;border-radius:8px;" +
    "font-weight:bold;background:#E7F8EF;color:#16865B";

  const extra = add(cardsView, "div", "", "display:flex;gap:8px;margin-top:8px");

  const shuffle = add(extra, "button", "🔀 Shuffle", GREY_BTN);
  shuffle.type = "button";
  shuffle.style.flex = "1";

  const learning = add(extra, "button", "📌 Only words to learn", GREY_BTN);
  learning.type = "button";
  learning.style.flex = "1";

  function go(step) {
    index = (index + step + deck.length) % deck.length;
    flipped = false;
    dictPanel.innerHTML = "";
    showCard();
  }

  prev.addEventListener("click", () => go(-1));
  next.addEventListener("click", () => go(1));

  knowBtn.addEventListener("click", () => {
    const w = deck[index];
    if (known.has(w.word)) known.delete(w.word);
    else known.add(w.word);
    saveKnown(item, known);
    updateProgress();
    showCard();
  });

  shuffle.addEventListener("click", () => {
    deck = deck
      .map(w => [Math.random(), w])
      .sort((a, b) => a[0] - b[0])
      .map(pair => pair[1]);
    index = 0;
    flipped = false;
    showCard();
  });

  let onlyLearning = false;

  learning.addEventListener("click", () => {
    const remaining = all.filter(w => !known.has(w.word));

    if (!onlyLearning && !remaining.length) {
      alert("Great job! You know every word in this set.");
      return;
    }

    onlyLearning = !onlyLearning;
    deck = onlyLearning ? remaining : [...all];
    learning.textContent = onlyLearning
      ? "📚 Show all words"
      : "📌 Only words to learn";
    index = 0;
    flipped = false;
    showCard();
  });

  // ----- Word list -----

  function buildList() {
    listView.innerHTML = "";

    const search = document.createElement("input");
    search.type = "search";
    search.placeholder = "🔍 Search a word or meaning...";
    search.style.cssText = INPUT + ";margin-top:0";
    listView.appendChild(search);

    const box = add(listView, "div");

    function draw() {
      box.innerHTML = "";
      const term = search.value.trim().toLowerCase();

      const rows = all.filter(w => !term ||
        [w.word, w.meaning, w.example].join(" ").toLowerCase().includes(term));

      if (!rows.length) {
        add(box, "p", "No words match your search.", MUTED);
        return;
      }

      rows.forEach(w => {
        const m = splitMeaning(w.meaning);
        const number = all.indexOf(w) + 1;

        const row = add(box, "div", "",
          "padding:14px;margin:10px 0;background:#fff;color:#17233B;" +
          "border:1px solid #E1E6EF;border-radius:12px;" +
          "border-left:4px solid " +
          (known.has(w.word) ? "#16865B" : "#C9A45C"));

        const top = add(row, "div", "",
          "display:flex;justify-content:space-between;" +
          "align-items:center;gap:8px");

        const title = add(top, "div", "",
          "display:flex;align-items:center;gap:8px");
        add(title, "span", number + ".",
          "color:#8992A5;font-weight:bold;font-size:14px");
        add(title, "strong", w.word, "font-size:18px;color:#111A30");
        speakButton(title, w.word,
          "border:0;background:#E8EDFF;color:#344A9A;border-radius:20px;" +
          "padding:3px 8px;font-size:13px");

        if (known.has(w.word)) {
          add(top, "span", "✓ Known",
            "font-size:12px;font-weight:bold;color:#16865B;" +
            "background:#E7F8EF;padding:3px 8px;border-radius:20px");
        }

        if (m.en) add(row, "p", m.en, "margin:6px 0 0;line-height:1.5");

        if (m.bn) {
          add(row, "p", m.bn,
            "display:inline-block;margin:8px 0 0;padding:3px 10px;" +
            "border-radius:20px;background:#FFF3DC;color:#7A5A12;" +
            "font-weight:bold;font-size:14px");
        }

        if (w.example) {
          addExample(row, "“" + w.example + "”", w.word,
            "margin:10px 0 0;padding:8px 10px;border-radius:8px;" +
            "background:#F5F7FB;color:#45506A;font-style:italic;" +
            "font-size:14px;line-height:1.6");
        }
      });
    }

    search.addEventListener("input", draw);
    draw();
  }

  addLink(wrap, item.link);

  updateProgress();
  selectTab("cards");
  showCard();
}

// =====================================
// STUDENT: GRAMMAR LESSON
// =====================================

function renderLesson(item) {
  const content = $("pageContent");
  content.innerHTML = "";
  window.scrollTo(0, 0);

  const wrap = add(content, "div", "", "padding:5px");
  backButton(wrap, "grammar");

  // Title banner
  const head = add(wrap, "div", "",
    "margin-top:16px;padding:20px;border-radius:16px;color:white;" +
    "background:linear-gradient(125deg,#111A30,#30466E)");

  if (item.level) {
    add(head, "span", item.level,
      "display:inline-block;padding:4px 10px;border-radius:20px;" +
      "font-size:12px;font-weight:bold;background:#C9A45C;color:#111A30");
  }
  add(head, "h2", item.title || "Grammar lesson",
    "margin:10px 0 6px;font-size:22px;line-height:1.3");
  add(head, "p", "By " + (item.createdByName || "English Achievers"),
    "color:#D0D7E7;font-size:12px;margin:0");

  formatLesson(wrap, item.body || "");

  addLink(wrap, item.link);
}

// Turns plain lesson text into clear sections:
//   ALL-CAPS line       → section heading (new card)
//   "1. ..." or "① ..." → sub-heading
//   "• ..." / "- ..."   → bullet point
//   "Wrong: ..."        → red box
//   "Correct: ..."      → green box
//   "Tip: ..."          → yellow note
//   ANSWERS section     → hidden behind a "Show answers" button
function formatLesson(parent, text) {
  const lines = text.replace(/\r/g, "").split("\n");

  let card = null;
  let bulletList = null;

  const isHeading = line =>
    line.length < 70 &&
    /[A-Z]/.test(line) &&
    !/[a-z]/.test(line.replace(/\(.*\)/, ""));

  function newCard(title) {
    card = add(parent, "div", "", CARD + ";margin:14px 0");
    bulletList = null;

    if (title) {
      add(card, "h3", title,
        "margin:0 0 10px;padding-bottom:8px;color:#111A30;font-size:16px;" +
        "letter-spacing:.5px;border-bottom:2px solid #C9A45C");
    }
    return card;
  }

  function target() {
    return card || newCard("");
  }

  lines.forEach(raw => {
    const line = raw.trim();

    if (!line) {
      bulletList = null;
      return;
    }

    // Section heading
    if (isHeading(line)) {
      const title = line.replace(/\s*\(.*\)\s*$/, "");
      const isAnswers = /^ANSWERS?\b/.test(title);

      newCard(title);

      const note = line.match(/\((.*)\)/);
      if (note) add(card, "p", note[1], MUTED + ";margin:-4px 0 10px");

      if (isAnswers) {
        const hidden = add(card, "div", "", "display:none");
        const show = add(card, "button", "👁 Show answers", BTN);
        show.type = "button";
        show.style.width = "100%";
        card.insertBefore(show, hidden);

        show.addEventListener("click", () => {
          const open = hidden.style.display === "none";
          hidden.style.display = open ? "block" : "none";
          show.textContent = open ? "🙈 Hide answers" : "👁 Show answers";
        });

        card = hidden;
      }
      return;
    }

    // A Bangla or other note in brackets right after a heading
    if (/^\(.*\)$/.test(line)) {
      add(target(), "p", line.slice(1, -1), MUTED + ";margin:-4px 0 10px");
      return;
    }

    // Sub-heading: "1. ..." or "① ..."
    if (/^(\d+\.|[①-⑳])\s*\S/.test(line)) {
      bulletList = null;
      add(target(), "h4", line,
        "margin:16px 0 8px;color:#1746a2;font-size:15px");
      return;
    }

    // Wrong / Correct examples
    const wrong = line.match(/^wrong\s*:\s*(.*)$/i);
    const right = line.match(/^correct\s*:\s*(.*)$/i);

    if (wrong || right) {
      bulletList = null;
      const box = add(target(), "div", "",
        "display:flex;gap:10px;align-items:flex-start;padding:10px 12px;" +
        "margin:6px 0;border-radius:10px;line-height:1.6;" +
        (wrong
          ? "background:#FDECEC;color:#8E2A20"
          : "background:#E7F8EF;color:#0F6B47"));
      add(box, "strong", wrong ? "✗" : "✓", "font-size:16px");
      add(box, "span", (wrong || right)[1]);
      return;
    }

    // Tip
    const tip = line.match(/^tip\s*:\s*(.*)$/i);
    if (tip) {
      bulletList = null;
      const box = add(target(), "div", "",
        "padding:10px 12px;margin:8px 0;border-radius:10px;" +
        "background:#FFF6E3;color:#7A5A12;line-height:1.6;" +
        "border-left:4px solid #C9A45C");
      add(box, "strong", "💡 Tip: ");
      add(box, "span", tip[1]);
      return;
    }

    // Bullet point
    const bullet = line.match(/^[•\-*]\s+(.*)$/);
    if (bullet) {
      if (!bulletList) {
        bulletList = add(target(), "ul", "",
          "margin:6px 0 10px;padding-left:20px;line-height:1.7");
      }
      add(bulletList, "li", bullet[1], "margin:4px 0");
      return;
    }

    // Practice items: "a) ..."
    if (/^[a-z]\)\s/i.test(line)) {
      bulletList = null;
      add(target(), "p", line,
        "padding:10px 12px;margin:6px 0;background:#F5F7FB;" +
        "border-radius:10px;line-height:1.6");
      return;
    }

    // Normal paragraph
    bulletList = null;
    add(target(), "p", line, "margin:6px 0;line-height:1.7;font-size:15px");
  });
}

// =====================================
// ADMIN + TEACHER: MANAGE
// =====================================

async function renderManage() {
  const content = $("pageContent");
  if (!content) return;

  content.innerHTML = `
    <div style="padding:5px">
      <h2>Vocabulary &amp; Grammar</h2>
      <p id="mmIntro" style="${MUTED}"></p>
      <div id="mmForm"></div>
      <h3 style="margin-top:22px">Materials</h3>
      <button id="mmRefresh" class="tool-item" type="button">↻ Refresh</button>
      <label style="display:block;font-size:12px;font-weight:bold;margin-top:12px">
        Show
      </label>
      <select id="mmFilter" style="${INPUT}">
        <option value="">Everything</option>
        <option value="vocabulary">Vocabulary only</option>
        <option value="grammar">Grammar only</option>
        <option value="mine">Created by me</option>
      </select>
      <div id="mmCount" style="margin:8px 0;font-weight:bold"></div>
      <div id="mmList">Loading...</div>
    </div>
  `;

  const formBox = $("mmForm");
  const list = $("mmList");
  const count = $("mmCount");
  const filter = $("mmFilter");

  let batches = [];
  let items = [];

  try {
    profile = await loadProfile();
  } catch (error) {
    list.textContent = error.message;
    return;
  }

  const isAdmin = profile.role === "admin";

  $("mmIntro").textContent = isAdmin
    ? "Create word sets and grammar lessons for any batch."
    : "Create word sets and grammar lessons for your own batches.";

  function buildForm() {
    formBox.innerHTML = "";
    const form = add(formBox, "div", "", CARD);

    add(form, "h3", "Create New", "margin:0 0 10px");

    label(form, "Type");
    const kind = document.createElement("select");
    kind.style.cssText = INPUT;
    Object.entries(KINDS).forEach(([value, info]) => {
      const option = document.createElement("option");
      option.value = value;
      option.textContent = info.icon + " " + info.label;
      kind.appendChild(option);
    });
    form.appendChild(kind);

    label(form, "Batch");
    const batch = document.createElement("select");
    batch.style.cssText = INPUT;
    form.appendChild(batch);

    const first = document.createElement("option");
    first.value = "";
    first.textContent = batches.length ? "Select a batch" : "No batches available";
    batch.appendChild(first);

    if (batches.length > 1) {
      const all = document.createElement("option");
      all.value = "__ALL__";
      all.textContent = (isAdmin ? "All active batches" : "All my batches") +
        " (" + batches.length + ")";
      batch.appendChild(all);
    }

    batches.forEach(b => {
      const option = document.createElement("option");
      option.value = b.id;
      option.textContent = b.name;
      batch.appendChild(option);
    });

    label(form, "Title");
    const title = field(form, "text", "", "Example: Academic words – Environment");
    title.maxLength = 150;

    label(form, "Level (optional)");
    const level = field(form, "text", "", "Example: Band 6–7");
    level.maxLength = 40;

    const vocabBox = add(form, "div");
    label(vocabBox, "Words – one per line:  word | meaning | example");
    const words = field(vocabBox, "textarea", "",
      "mitigate | to make less severe | Trees help mitigate pollution.\n" +
      "abundant | existing in large amounts | Water is abundant here.");
    words.rows = 8;

    const grammarBox = add(form, "div");
    label(grammarBox, "Lesson");
    const body = field(grammarBox, "textarea", "",
      "Explain the rule, then give examples...");
    body.rows = 10;
    body.maxLength = 20000;

    label(form, "Extra link (optional, e.g. a YouTube video)");
    const link = field(form, "url", "", "https://...");

    const sync = () => {
      vocabBox.style.display = kind.value === "vocabulary" ? "block" : "none";
      grammarBox.style.display = kind.value === "grammar" ? "block" : "none";
    };
    kind.addEventListener("change", sync);
    sync();

    const create = add(form, "button", "+ Create", BTN);
    create.type = "button";
    create.style.width = "100%";

    const message = add(form, "p", "", "margin-top:10px;font-size:13px");

    create.addEventListener("click", async () => {
      message.style.color = "#D34A4A";

      const parsed = parseWords(words.value);

      if (!title.value.trim()) {
        message.textContent = "Please enter a title.";
        return;
      }
      if (!batch.value) {
        message.textContent = "Please select a batch.";
        return;
      }
      if (kind.value === "vocabulary" && !parsed.length) {
        message.textContent = "Please add at least one word.";
        return;
      }
      if (kind.value === "grammar" && !body.value.trim()) {
        message.textContent = "Please write the lesson.";
        return;
      }

      const targets = batch.value === "__ALL__"
        ? batches
        : batches.filter(b => b.id === batch.value);

      create.disabled = true;
      create.textContent = "Creating...";

      try {
        for (const b of targets) {
          await withTimeout(setDoc(doc(collection(db, "materials")), {
            kind: kind.value,
            title: title.value.trim(),
            level: level.value.trim() || null,
            words: kind.value === "vocabulary" ? parsed : [],
            body: kind.value === "grammar" ? body.value.trim() : "",
            link: link.value.trim() || null,
            batchId: b.id,
            batchName: b.name,
            createdBy: profile.uid,
            createdByName: isAdmin
              ? "English Achievers"
              : (profile.name || "Teacher"),
            createdByRole: profile.role,
            createdAt: serverTimestamp()
          }));
        }

        await load();

      } catch (error) {
        console.error("Create material error:", error);
        message.textContent = "Could not create: " + error.message;
        create.disabled = false;
        create.textContent = "+ Create";
      }
    });
  }

  function renderList() {
    list.innerHTML = "";

    const shown = items.filter(m => {
      if (filter.value === "mine") return m.createdBy === profile.uid;
      if (filter.value) return m.kind === filter.value;
      return true;
    });

    count.textContent = "Showing " + shown.length + " item(s)";

    if (!shown.length) {
      list.textContent = "Nothing created yet.";
      return;
    }

    shown.forEach(m => list.appendChild(buildCard(m)));
  }

  function buildCard(m) {
    const canEdit = isAdmin || m.createdBy === profile.uid;
    const info = KINDS[m.kind] || KINDS.grammar;

    const card = document.createElement("div");
    card.style.cssText = CARD;

    badge(card, info.icon + " " + info.label, "#E8EDFF", "#344A9A");
    if (m.kind === "vocabulary") {
      badge(card, (m.words || []).length + " words", "#E7F8EF", "#16865B");
    }
    if (m.createdByRole === "admin") {
      badge(card, "Admin", "#FFF3DC", "#9A6A00");
    }

    add(card, "h3", m.title || "Untitled", "margin:8px 0 4px");
    add(card, "p", "Batch: " + (m.batchName || m.batchId), MUTED);
    add(card, "p", "By: " + (m.createdByName || "Unknown") +
      (m.level ? "  |  " + m.level : ""), MUTED);

    if (!canEdit) {
      add(card, "p", "Created by Admin – view only.",
        "color:#8992A5;font-size:12px;margin-top:6px");
      return card;
    }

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
    const t = field(edit, "text", m.title || "");
    t.maxLength = 150;

    label(edit, "Level");
    const lv = field(edit, "text", m.level || "");
    lv.maxLength = 40;

    let w = null;
    let b = null;

    if (m.kind === "vocabulary") {
      label(edit, "Words – one per line:  word | meaning | example");
      w = field(edit, "textarea", wordsToText(m.words));
      w.rows = 8;
    } else {
      label(edit, "Lesson");
      b = field(edit, "textarea", m.body || "");
      b.rows = 10;
      b.maxLength = 20000;
    }

    label(edit, "Extra link");
    const l = field(edit, "url", m.link || "");

    const save = add(edit, "button", "Save Changes", BTN);
    save.type = "button";
    save.style.width = "100%";

    editBtn.addEventListener("click", () => {
      edit.style.display = edit.style.display === "none" ? "block" : "none";
    });

    save.addEventListener("click", async () => {
      message.style.color = "#D34A4A";

      const changes = {
        title: t.value.trim(),
        level: lv.value.trim() || null,
        link: l.value.trim() || null,
        updatedAt: serverTimestamp()
      };

      if (w) changes.words = parseWords(w.value);
      if (b) changes.body = b.value.trim();

      if (!changes.title) {
        message.textContent = "Title is required.";
        return;
      }

      save.disabled = true;
      save.textContent = "Saving...";

      try {
        await withTimeout(updateDoc(doc(db, "materials", m.id), changes));
        await load();
      } catch (error) {
        message.textContent = "Could not save: " + error.message;
        save.disabled = false;
        save.textContent = "Save Changes";
      }
    });

    delBtn.addEventListener("click", async () => {
      if (!(await eaConfirm("Delete \"" + (m.title || "this item") +
          "\" for " + (m.batchName || "this batch") + "?"))) {
        return;
      }

      delBtn.disabled = true;

      try {
        await withTimeout(deleteDoc(doc(db, "materials", m.id)));
        await load();
      } catch (error) {
        message.textContent = "Could not delete: " + error.message;
        delBtn.disabled = false;
      }
    });

    return card;
  }

  async function load() {
    list.textContent = "Loading...";

    try {
      batches = await myBatches(profile);

      if (isAdmin) {
        items = await fetchList(collection(db, "materials"));
      } else {
        const results = await Promise.all(batches.map(b =>
          fetchList(query(collection(db, "materials"),
            where("batchId", "==", b.id)))
        ));
        items = results.flat();
      }

      items.sort((a, b) => toMillis(b.createdAt) - toMillis(a.createdAt));

      buildForm();
      renderList();

    } catch (error) {
      console.error("Manage materials error:", error);
      list.textContent = "Unable to load: " + error.message;
    }
  }

  filter.addEventListener("change", renderList);
  $("mmRefresh").addEventListener("click", load);

  await load();
}

// =====================================
// CONNECT TO THE APP
// =====================================

function addButtons() {
  const adminAnchor = document.querySelector(
    '#adminDashboard [data-page="adminTestResults"]'
  );

  if (adminAnchor &&
      !document.querySelector('#adminDashboard [data-page="manageMaterials"]')) {
    const button = document.createElement("button");
    button.className = "tool-item";
    button.dataset.page = "manageMaterials";
    button.innerHTML = "📚 <span>Vocabulary &amp; Grammar</span> ›";
    adminAnchor.before(button);
  }

  const teacherList = document.querySelector("#teacherDashboard .tools-list");

  if (teacherList &&
      !teacherList.querySelector('[data-page="manageMaterials"]')) {
    const button = document.createElement("button");
    button.className = "tool-item";
    button.dataset.page = "manageMaterials";
    button.innerHTML = "📚 <span>Vocabulary &amp; Grammar</span> ›";

    const anchor = teacherList.querySelector('[data-page="teacherProgress"]');
    if (anchor) anchor.before(button);
    else teacherList.appendChild(button);
  }
}

addButtons();

onAuthStateChanged(auth, async user => {
  profile = null;
  if (!user) return;

  addButtons();

  try {
    const snap = await getDoc(doc(db, "users", user.uid));
    if (snap.exists() && auth.currentUser?.uid === user.uid) {
      profile = { ...snap.data(), uid: user.uid };
    }
  } catch (error) {
    console.error("Materials profile error:", error);
  }
});

document.addEventListener("click", event => {
  const button = event.target.closest("[data-page]");
  if (!button || !profile || profile.status !== "active") return;

  const page = button.dataset.page;
  let handler = null;

  if (profile.role === "student" &&
      (page === "vocabulary" || page === "grammar")) {
    handler = () => renderStudentList(page);
  } else if (page === "manageMaterials" &&
      (profile.role === "admin" || profile.role === "teacher")) {
    handler = renderManage;
  }

  if (!handler) return;

  event.preventDefault();
  event.stopImmediatePropagation();

  showContent();
  handler();
}, true);
