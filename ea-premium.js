// =====================================================
// ENGLISH ACHIEVERS – SHARED PIECES FOR A CLEANER LOOK
// - emptyCard(): a friendly empty page (line icon, title, one line,
//   and an optional button for the next step)
// - typeBreakdown(): score by question type after a Reading or
//   Listening test, with the weakest type to practise
// - LOOK, withIcon(), metaRow() ...: logo colours and line icons
//   for the Reading, Listening, Speaking and Writing list pages
// - Writing criteria (IELTS: TR/TA, CC, LR, GRA) kept at the top of
//   the feedback, the same way Speaking keeps its four scores
// Other files use: import { emptyCard, typeBreakdown, ... } from "./ea-premium.js"
// =====================================================

import { icon } from "./theme.js";

const CSS = `
.ea-nil{text-align:center;padding:30px 20px 26px;border-radius:18px;background:#fff;border:1px solid #E3E7F0;
  box-shadow:0 2px 10px rgba(16,23,58,.05);margin:4px 0}
.ea-nil-ic{width:62px;height:62px;margin:0 auto 12px;border-radius:20px;display:grid;place-items:center;
  background:#ECEEFB;color:#283593}
.ea-nil.ok .ea-nil-ic{background:#E5F6EE;color:#16865B}
.ea-nil b{display:block;font-size:16px;color:#10173A;margin:0 0 4px;line-height:1.35}
.ea-nil p{margin:0 auto;max-width:330px;font-size:13.5px;line-height:1.6;color:#5A6482}
.ea-nil button{margin-top:14px;padding:10px 18px;border:0;border-radius:12px;background:#283593;color:#fff;
  font-weight:700;font-size:14px;line-height:1.2;font-family:inherit;cursor:pointer}
.ea-nil.small{padding:20px 14px 18px;box-shadow:none}
.ea-nil.small .ea-nil-ic{width:48px;height:48px;border-radius:15px;margin-bottom:8px}
.ea-nil.small b{font-size:15px}
.ea-qt{margin:0 0 12px;padding:14px;border-radius:16px;background:#fff;border:1px solid #E1E6EF}
.ea-qt h4{margin:0 0 10px;font-size:12px;letter-spacing:1.2px;color:#5A6482;text-transform:uppercase}
.ea-qt-row{display:grid;grid-template-columns:1fr auto;gap:2px 10px;align-items:center;margin:0 0 10px}
.ea-qt-row span{font-size:13.5px;color:#10173A;font-weight:600}
.ea-qt-row em{font-style:normal;font-size:13.5px;font-weight:800;color:#10173A}
.ea-qt-bar{grid-column:1/-1;height:7px;border-radius:7px;background:#EEF1F7;overflow:hidden}
.ea-qt-bar i{display:block;height:100%;border-radius:7px}
.ea-qt-tip{margin:4px 0 0;padding:10px 12px;border-radius:12px;font-size:13px;line-height:1.5;background:#FFF5E1;color:#7A5300}
.ea-qt-tip.ok{background:#E5F6EE;color:#13794F}
.ea-cr-name{display:block;font-size:13px;font-weight:700;color:#10173A;margin:10px 0 6px}
.ea-cr-chips{display:flex;flex-wrap:wrap;gap:6px}
.ea-cr-chips button{min-width:44px;padding:8px 0;border-radius:10px;border:1px solid #DCE1EC;background:#F5F7FB;
  color:#3A4560;font-weight:700;font-size:13px;line-height:1;font-family:inherit;cursor:pointer}
.ea-cr-chips button.on{background:#1A2270;border-color:#1A2270;color:#fff}
.ea-cr-total{display:flex;justify-content:space-between;align-items:center;margin:14px 0 4px;padding:10px 12px;
  border-radius:12px;background:#ECEEFB;color:#1A2270;font-size:14px;font-weight:700}
.ea-cr-total input{width:80px;text-align:center;padding:7px;border:1px solid #C9CEF0;border-radius:9px;
  font-weight:800;font-size:17px;line-height:1;font-family:inherit;color:#1A2270;background:#fff}
.ea-cr-tags{display:flex;flex-wrap:wrap;gap:6px;margin:8px 0 0}
.ea-cr-tags span{background:#fff;border:1px solid #E1E6EF;border-radius:9px;padding:5px 9px;font-size:12.5px;color:#3A4560}
.ea-cr-tags b{color:#10173A}
.ea-wi{display:inline-flex;align-items:center;justify-content:center;gap:7px}
.ea-wi-ic{display:inline-flex;line-height:0;font-style:normal;flex:none}
h2.ea-wi,h3.ea-wi{display:flex;justify-content:flex-start}
.ea-meta{display:flex;flex-wrap:wrap;gap:6px 14px;font-size:13px}
.ea-meta .ea-wi{gap:5px;justify-content:flex-start;white-space:nowrap}
.ea-ltile{flex:none;display:grid;place-items:center;width:42px;height:42px;border-radius:12px;background:#ECEEFB;color:#283593}
.ea-ltile.red{background:#FDE8EB;color:#C8102E}
.ea-hico{display:inline-grid;place-items:center;width:38px;height:38px;border-radius:12px;background:#FFFFFF1F;
  border:1px solid #FFFFFF2E;color:#fff;flex:none}
html.ea-dark .ea-ltile{background:#252C5A!important;color:#A9B4FF!important}
html.ea-dark .ea-ltile.red{background:#3A1A2A!important;color:#FF7A8E!important}
html.ea-dark .ea-nil,html.ea-dark .ea-qt{background:#1A2040;border-color:#2A3158;box-shadow:none}
html.ea-dark .ea-nil-ic{background:#252C5A;color:#A9B4FF}
html.ea-dark .ea-nil.ok .ea-nil-ic{background:#16352A;color:#7CE0A8}
html.ea-dark .ea-nil b,html.ea-dark .ea-qt-row span,html.ea-dark .ea-qt-row em,html.ea-dark .ea-cr-name,
html.ea-dark .ea-cr-tags b{color:#EEF0FA}
html.ea-dark .ea-nil p,html.ea-dark .ea-qt h4{color:#9AA3C7}
html.ea-dark .ea-nil button{background:#A9B4FF;color:#0E1226}
html.ea-dark .ea-qt-bar{background:#141936}
html.ea-dark .ea-qt-tip{background:#3A3018;color:#F2D58A}
html.ea-dark .ea-qt-tip.ok{background:#16352A;color:#7CE0A8}
html.ea-dark .ea-cr-chips button{background:#141936;border-color:#2A3158;color:#C9CEF0}
html.ea-dark .ea-cr-chips button.on{background:#A9B4FF;border-color:#A9B4FF;color:#0E1226}
html.ea-dark .ea-cr-total{background:#252C5A;color:#EEF0FA}
html.ea-dark .ea-cr-total input{background:#141936;border-color:#2A3158;color:#EEF0FA}
html.ea-dark .ea-cr-tags span{background:#141936;border-color:#2A3158;color:#C9CEF0}
`;

function addCss() {
  if (document.getElementById("eaPremiumCss")) return;
  const s = document.createElement("style");
  s.id = "eaPremiumCss";
  s.textContent = CSS;
  document.head.appendChild(s);
}

function el(parent, tag, cls, text) {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  if (text !== undefined) e.textContent = text;
  if (parent) parent.appendChild(e);
  return e;
}

// ---------- List pages: logo colours and line icons ----------
// The Reading, Listening, Speaking and Writing list pages share these,
// so every page looks the same (logo blue, a thin red edge, white text).
export const LOOK = {
  hero: "position:relative;overflow:hidden;border-radius:20px;padding:20px 18px 16px;color:white;" +
    "background:linear-gradient(135deg,#1A2270 0%,#283593 70%,#3442A6 100%);" +
    "border-bottom:4px solid #C8102E;box-shadow:0 10px 26px rgba(26,34,112,.22)",
  glow: "position:absolute;right:-40px;top:-40px;width:150px;height:150px;border-radius:50%;" +
    "background:radial-gradient(circle,#C8102E3D,transparent 70%)",
  eyebrow: "#FF9AA5",
  sub: "#D5DAF5",
  ink: "#141C5E",
  muted: "#5A6482",
  blue: "#283593",
  heroBtn: "flex:none;width:40px;height:40px;border-radius:50%;border:1px solid #FFFFFF33;" +
    "background:#FFFFFF14;color:white;display:grid;place-items:center;padding:0",
  fullCard: "position:relative;overflow:hidden;margin:0 0 14px;padding:18px;border-radius:18px;color:white;" +
    "background:linear-gradient(150deg,#1A2270 0%,#283593 100%);border-bottom:4px solid #C8102E;" +
    "box-shadow:0 8px 22px rgba(26,34,112,.2)",
  num: "background:#fff;color:#283593",
  whiteBtn: "width:100%;margin-top:14px;padding:13px;border:0;border-radius:12px;font-size:15px;" +
    "font-weight:bold;color:#283593;background:#fff",
  card: "margin:0 0 12px;padding:16px;border-radius:16px;background:#fff;color:#10173A;" +
    "border:1px solid #E5E8F2;box-shadow:0 4px 14px rgba(26,34,112,.06)",
  tabOn: "background:white;color:#283593;font-weight:bold;box-shadow:0 2px 8px rgba(26,34,112,.12)",
  tabOff: "background:transparent;color:#5A6482",
  btn(done) {
    return "width:100%;margin-top:12px;padding:11px;border-radius:10px;font-size:14px;font-weight:bold;" +
      (done ? "background:white;color:#283593;border:1.5px solid #283593"
            : "background:#283593;color:white;border:1.5px solid #283593");
  }
};

// Puts a line icon before (or after) the text. Text stays plain text.
export function withIcon(target, name, text, opts = {}) {
  addCss();
  target.textContent = "";
  target.classList.add("ea-wi");
  const i = el(null, "i", "ea-wi-ic");
  i.innerHTML = icon(name, opts.size || 16, opts.stroke || 2);
  const t = el(null, "span", "", text);
  if (opts.after) target.append(t, i);
  else target.append(i, t);
  return target;
}

// A button that shows only an icon (it keeps a name for screen readers)
export function iconOnly(target, name, label, size = 18) {
  target.textContent = "";
  target.innerHTML = icon(name, size);
  target.setAttribute("aria-label", label);
  target.title = label;
  return target;
}

// The big title on a list page: an icon in a soft box, then the name
export function heroTitle(target, name, text) {
  addCss();
  target.textContent = "";
  target.classList.add("ea-wi");
  target.style.gap = "10px";
  const i = el(target, "i", "ea-hico");
  i.innerHTML = icon(name, 20);
  el(target, "span", "", text);
  return target;
}

// A line of small facts, each with its own icon: [["clock", "60 min"], ...]
export function metaRow(parent, items, style) {
  addCss();
  const row = el(parent, "div", "ea-meta");
  if (style) row.style.cssText = style;
  items.filter(Boolean).forEach(([name, text]) => withIcon(el(row, "span"), name, text, { size: 15 }));
  return row;
}

// The small square icon at the left of a card
export function iconTile(parent, name, red) {
  addCss();
  const t = el(parent, "div", "ea-ltile" + (red ? " red" : ""));
  t.innerHTML = icon(name, 22);
  return t;
}

// The start button on a card: "Start test →" or "✓ Done · See your result"
export function startLabel(button, done, startText) {
  return done
    ? withIcon(button, "done", "Done · See your result", { size: 17, stroke: 2.4 })
    : withIcon(button, "go", startText, { size: 17, after: true });
}

// ---------- Empty page ----------
// opts: { icon, title, text, button, onClick or page, ok (green), small }
// page: the app page the button opens (the app's own data-page menu)
export function emptyCard(parent, opts) {
  addCss();
  const box = el(parent, "div", "ea-nil" + (opts.ok ? " ok" : "") + (opts.small ? " small" : ""));
  const ic = el(box, "div", "ea-nil-ic");
  ic.innerHTML = icon(opts.icon || "sparkles", opts.small ? 24 : 30, 1.8);
  el(box, "b", "", opts.title || "");
  if (opts.text) el(box, "p", "", opts.text);
  if (opts.button && (typeof opts.onClick === "function" || opts.page)) {
    const b = el(box, "button", "", opts.button);
    b.type = "button";
    if (opts.page) b.dataset.page = opts.page;
    else b.addEventListener("click", opts.onClick);
  }
  return box;
}

// ---------- Score by question type ----------
// labelOf(q) gives the type's name. Only drawn when the test has
// two or more types, because one type would only repeat the score.
export function typeScores(questions, answers, isCorrect, labelOf) {
  const groups = new Map();
  (questions || []).forEach((q, i) => {
    const name = labelOf(q) || "Other";
    if (!groups.has(name)) groups.set(name, { name, correct: 0, total: 0 });
    const g = groups.get(name);
    g.total += 1;
    if (isCorrect(q, (answers || [])[i])) g.correct += 1;
  });
  return [...groups.values()];
}

export function typeBreakdown(parent, questions, answers, isCorrect, labelOf) {
  const rows = typeScores(questions, answers, isCorrect, labelOf);
  if (rows.length < 2) return null;
  addCss();

  const box = el(parent, "div", "ea-qt");
  el(box, "h4", "", "Score by question type");

  rows.forEach(r => {
    const pct = r.total ? r.correct / r.total : 0;
    const row = el(box, "div", "ea-qt-row");
    el(row, "span", "", r.name);
    el(row, "em", "", r.correct + " / " + r.total);
    const bar = el(row, "div", "ea-qt-bar");
    const fill = el(bar, "i");
    fill.style.width = Math.round(pct * 100) + "%";
    fill.style.background = pct >= 0.7 ? "#16865B" : pct >= 0.5 ? "#D99A1E" : "#C8102E";
  });

  // weakest type with at least 2 questions and under 70%
  const weak = rows
    .filter(r => r.total >= 2 && r.correct / r.total < 0.7)
    .sort((a, b) => a.correct / a.total - b.correct / b.total)[0];

  if (weak) {
    el(box, "p", "ea-qt-tip", "Practise more: " + weak.name + ". You got " +
      weak.correct + " of " + weak.total + " right in this test.");
  } else {
    el(box, "p", "ea-qt-tip ok", "Good work. You did well in every question type.");
  }
  return box;
}

// ---------- Writing criteria ----------
export function roundBand(value) {
  return Math.round(value * 2) / 2;
}

// Task 1 uses Task achievement, Task 2 uses Task response
export function writingCriteria(task) {
  const first = String(task || "").startsWith("task1")
    ? ["TA", "Task achievement"]
    : ["TR", "Task response"];
  return [
    first,
    ["CC", "Coherence and cohesion"],
    ["LR", "Lexical resource"],
    ["GRA", "Grammatical range and accuracy"]
  ];
}

// Criteria are kept at the top of the feedback: [TR 6.5 | CC 6 | LR 7 | GRA 6]
export function readCriteria(feedback) {
  const s = String(feedback || "");
  const m = s.match(/^\[([^\]]+)\]\s*/);
  const scores = {};
  if (m) {
    m[1].split("|").forEach(part => {
      const [k, v] = part.trim().split(/\s+/);
      const n = Number(v);
      if (k && v !== undefined && !Number.isNaN(n)) scores[k] = n;
    });
  }
  return { scores, text: m ? s.slice(m[0].length) : s };
}

const NAMES = {
  TR: "Task response", TA: "Task achievement", CC: "Coherence and cohesion",
  LR: "Lexical resource", GRA: "Grammatical range and accuracy",
  FC: "Fluency and coherence", P: "Pronunciation"
};

// Shows the saved criteria as small tags. Returns the feedback
// without the tag, so the caller can show the teacher's words.
export function criteriaTags(parent, feedback) {
  const { scores, text } = readCriteria(feedback);
  const keys = Object.keys(scores);
  if (keys.length) {
    addCss();
    const wrap = el(parent, "div", "ea-cr-tags");
    keys.forEach(k => {
      const t = el(wrap, "span");
      t.appendChild(document.createTextNode((NAMES[k] || k) + " "));
      el(t, "b", "", String(scores[k]));
    });
  }
  return text.trim();
}

// Four rows of band buttons (4 to 9, steps of 0.5) and an overall
// band that fills itself in when all four are chosen. The teacher
// can still type the overall band, as before.
// Returns { read } where read() gives { error } or { band, tag }.
export function criteriaPicker(parent, task, feedback, oldScore) {
  addCss();
  const list = writingCriteria(task);
  const old = readCriteria(feedback).scores;
  const picked = {};
  const BANDS = [];
  for (let b = 4; b <= 9; b += 0.5) BANDS.push(b);

  const total = el(null, "div", "ea-cr-total");
  el(total, "span", "", "Overall band");
  const overall = el(total, "input");
  overall.type = "number";
  overall.min = "0";
  overall.max = "9";
  overall.step = "0.5";
  overall.setAttribute("aria-label", "Overall band");
  if (oldScore !== undefined && oldScore !== null && oldScore !== "") overall.value = oldScore;

  function fill() {
    const values = list.map(([k]) => picked[k]);
    if (values.every(v => v !== undefined)) {
      overall.value = roundBand(values.reduce((a, b) => a + b, 0) / values.length);
    }
  }

  list.forEach(([key, name]) => {
    el(parent, "span", "ea-cr-name", name);
    const row = el(parent, "div", "ea-cr-chips");
    const buttons = BANDS.map(b => {
      const btn = el(row, "button", "", String(b));
      btn.type = "button";
      btn.addEventListener("click", () => {
        if (picked[key] === b) delete picked[key];
        else picked[key] = b;
        buttons.forEach(x => x.classList.toggle("on", Number(x.textContent) === picked[key]));
        fill();
      });
      return btn;
    });
    if (old[key] !== undefined && BANDS.includes(old[key])) {
      picked[key] = old[key];
      buttons.forEach(x => x.classList.toggle("on", Number(x.textContent) === old[key]));
    }
  });

  parent.appendChild(total);

  return {
    read() {
      const chosen = list.filter(([k]) => picked[k] !== undefined).length;
      if (chosen && chosen < list.length) {
        return { error: "Choose a band for all four parts, or leave all four empty." };
      }
      const band = parseFloat(overall.value);
      if (Number.isNaN(band) || band < 0 || band > 9 || (band * 2) % 1 !== 0) {
        return { error: "Enter an overall band from 0 to 9 in steps of 0.5." };
      }
      const tag = chosen
        ? "[" + list.map(([k]) => k + " " + picked[k]).join(" | ") + "]"
        : "";
      return { band, tag };
    }
  };
}
