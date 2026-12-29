// =====================================================
// ENGLISH ACHIEVERS – MARKING RULES (Listening and Reading)
//
// One place for "is this answer right?" and the band tables. The app uses it
// on the phone, and notify-job/marks.mjs uses the same file on the server to
// mark every test again. Keep this file free of imports, so both can read it.
// =====================================================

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

// type: GAP, MCQ, MATCH, TFNG ...; oneMark: one question with several letters to tick
export function isRight(type, answer, given, oneMark) {
  if (given === undefined || given === null || given === "") return false;
  if (answer === undefined || answer === null || answer === "") return false;
  if (type === "GAP") return gapMatch(answer, given);
  // One question, several letters to tick: right only when exactly those letters are ticked
  if (oneMark) {
    const set = v => String(v).toUpperCase().split(",").map(x => x.trim()).filter(Boolean).sort().join(",");
    return set(given) === set(answer);
  }
  // Choose 2–5 letters: every question of the set shares the key "A,C,E",
  // so each right letter counts, in any order
  if (type === "MCQ" && String(answer).includes(",")) {
    return String(answer).toLowerCase().split(",").includes(String(given).toLowerCase());
  }
  return String(given).toLowerCase() === String(answer).toLowerCase();
}

export function questionsOf(item) {
  if (!item) return [];
  if (Array.isArray(item.sections) && item.sections.length) {
    return item.sections.flatMap(s => (s && s.questions) || []);
  }
  return Array.isArray(item.questions) ? item.questions : [];
}

// Mark with a key doc ({keys, types, one?}). The test itself (item) says which
// questions are "tick all the letters for one mark" when the key does not.
export function markWithKey(key, answers, item) {
  const keys = (key && key.keys) || [];
  const types = (key && key.types) || [];
  const one = (key && key.one) || questionsOf(item).map(q => !!(q && q.oneMark));
  const correct = keys.filter((a, i) => isRight(types[i], a, answers && answers[i], one[i])).length;
  return { correct, total: keys.length };
}

// Official IELTS band tables (40 questions); shorter tests are scaled.
const BANDS = {
  listening: [
    [39, 9], [37, 8.5], [35, 8], [32, 7.5], [30, 7], [26, 6.5],
    [23, 6], [18, 5.5], [16, 5], [13, 4.5], [10, 4], [8, 3.5],
    [6, 3], [4, 2.5]
  ],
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
export function bandOf(table, correct, total) {
  if (!total) return null;
  const raw = Math.round((correct / total) * 40);
  const row = (BANDS[table] || BANDS.academic).find(([min]) => raw >= min);
  return row ? row[1] : 2;
}
