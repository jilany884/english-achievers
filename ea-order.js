// =====================================================
// ENGLISH ACHIEVERS – TEST FOLDERS AND SERIAL ORDER
// Used by the admin test lists (ea-testlist.js) and by the
// student lists of Listening, Reading, Writing and Speaking,
// so students see the tests in the order the admin chose.
//   practiceItems.folder     – folder picked by the admin (optional)
//   practiceItems.sortOrder  – place inside its folder (10, 20, 30…)
//   appSettings/testOrder_<skill> { folders: [names in order] }
// A test with no folder goes to one by itself (see folderOf).
// A test with no sortOrder (a new one) comes after the ordered ones in its folder.
// =====================================================

import { db, doc, getDoc } from "./firebase.js";

export const DEFAULT_FOLDERS = {
  listening: ["Mock series", "Cambridge IELTS", "Own materials"],
  reading: ["Mock series", "Cambridge IELTS", "Own materials"],
  writing: ["Task 1 · Academic", "Task 1 · General Training", "Task 2", "Other"],
  speaking: ["IELTS Speaking", "Spoken English"]
};

export function folderOf(item, skill) {
  const own = String((item && item.folder) || "").trim();
  if (own) return own;
  skill = skill || (item && item.skill);
  if (skill === "writing") {
    const t = String(item.task || "");
    if (t === "task1-academic") return "Task 1 · Academic";
    if (t === "task1-general") return "Task 1 · General Training";
    if (t === "task2") return "Task 2";
    return "Other";
  }
  if (skill === "speaking") return item.course === "spoken" ? "Spoken English" : "IELTS Speaking";
  if (item.cambridgeBook) return "Cambridge IELTS";
  if (/^\s*mock\b/i.test(item.title || "")) return "Mock series";
  return "Own materials";
}

function ms(v) {
  if (!v) return 0;
  if (typeof v === "number") return v;
  if (typeof v.toMillis === "function") return v.toMillis();
  if (v.seconds) return v.seconds * 1000;
  const t = new Date(v).getTime();
  return isNaN(t) ? 0 : t;
}

// All folder names in order: saved order first, then the usual ones, then any others A–Z
export function folderList(items, skill, saved) {
  const out = [];
  const push = n => { if (n && !out.includes(n)) out.push(n); };
  (saved || []).forEach(push);
  const used = new Set(items.map(i => folderOf(i, skill)));
  (DEFAULT_FOLDERS[skill] || []).forEach(n => { if (used.has(n)) push(n); });
  [...used].sort((a, b) => a.localeCompare(b)).forEach(push);
  return out.filter(n => used.has(n));
}

// Inside a folder: saved places first (10, 20…), then tests with no place yet, newest first
// (so before any order is saved the list stays newest first, as before)
export function bySerial(a, b) {
  const sa = typeof a.sortOrder === "number" ? a.sortOrder : Infinity;
  const sb = typeof b.sortOrder === "number" ? b.sortOrder : Infinity;
  if (sa !== sb) return sa - sb;
  return ms(b.createdAt) - ms(a.createdAt);
}

export function orderItems(items, skill, saved) {
  const folders = folderList(items, skill, saved);
  const rank = new Map(folders.map((n, i) => [n, i]));
  return [...items].sort((a, b) =>
    (rank.get(folderOf(a, skill)) ?? 999) - (rank.get(folderOf(b, skill)) ?? 999) || bySerial(a, b));
}

const cache = {};
export async function loadFolderOrder(skill, fresh) {
  if (!fresh && cache[skill] && Date.now() - cache[skill].at < 60000) return cache[skill].folders;
  let folders = [];
  try {
    const s = await getDoc(doc(db, "appSettings", "testOrder_" + skill));
    if (s.exists() && Array.isArray(s.data().folders)) folders = s.data().folders;
  } catch (e) {
    console.warn("Test order not loaded:", e.message);
  }
  cache[skill] = { folders, at: Date.now() };
  return folders;
}
export function forgetFolderOrder(skill) { delete cache[skill]; }

// Students: the tests in the admin's order
export async function serialSort(items, skill) {
  return orderItems(items, skill, await loadFolderOrder(skill));
}
