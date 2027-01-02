// =====================================================
// ONE ICON SET
// Older pages start a title, button or label with a small colour picture
// character. Phones draw these in different ways. This file shows our own
// line icon in that place. Only the known characters at the START of a text
// change; whatever people write themselves stays as it is.
// =====================================================

import { icon } from "./theme.js";

const MAP = {
  "📢": "megaphone", "📣": "megaphone", "🔔": "megaphone", "⚠": "stop", "⛔": "stop", "🚫": "stop", "🎉": "award", "🎓": "award", "⭐": "award", "🏆": "trophy",
  "✅": "done", "🎯": "target", "🎧": "headphones", "🎙": "mic", "🎤": "mic", "🗣": "mic", "🔊": "volume", "✍": "pen", "✏": "pen", "📏": "pen",
  "📖": "book", "📘": "book", "📗": "book", "📕": "book", "📚": "library", "🔤": "grammar", "📝": "file", "📄": "file", "📃": "file", "📜": "file", "📋": "clipboard",
  "📊": "bars", "📈": "chart", "🗂": "folder", "📁": "folder", "📂": "folder", "📎": "folder", "📌": "pin", "📍": "pin", "🗺": "pin",
  "📅": "calendar", "🗓": "calendar", "🕑": "clock", "🕒": "clock", "🕘": "clock", "⏱": "clock", "⏰": "clock", "⏳": "hourglass", "🔒": "lock", "🔓": "lock", "🔑": "key",
  "👤": "user", "🧑": "user", "🪪": "user", "👥": "users", "👨‍🎓": "users", "👨‍🏫": "teacher", "🧑‍🏫": "teacher", "🏫": "school", "📞": "phone", "📱": "phone",
  "🎥": "video", "🎬": "video", "📹": "video", "💡": "sparkles", "🎁": "sparkles", "🎨": "sparkles", "🛡": "shield", "🔀": "repeat", "🔄": "refresh", "🔍": "search", "🔎": "search",
  "💳": "wallet", "💰": "wallet", "🎟": "receipt", "🌙": "moon", "🐞": "bug", "🗑": "trash", "📶": "online", "💬": "help", "🙋": "help", "📥": "download", "📤": "download",
  "👁": "search", "👀": "search", "🙈": "search", "❌": "stop", "📵": "stop", "🚩": "stop", "👋": "", "👏": "", "👆": "", "😕": "help", "➕": "plus", "➡": "arrow", "🔗": "arrow", "📲": "download", "📦": "download", "⬇": "download",
  "✉": "file", "📧": "file", "📬": "file", "📨": "file", "☁": "online", "🌐": "online", "⚡": "activity", "🚀": "download", "🪟": "layers", "⌛": "hourglass", "🧑‍🎓": "user", "🎂": "calendar", "🖥": "keyboard", "☎": "phone",
  "🟢": "dot ok", "🔴": "dot red", "🟠": "dot amb",
  "📷": "file", "🖼": "file", "⌨": "keyboard", "🏷": "file", "⚙": "settings"
};
const KEYS = Object.keys(MAP).sort((a, b) => b.length - a.length);
const START = new RegExp("^(\\s*)(" + KEYS.join("|") + ")\\uFE0F?\\s*", "u");
const ANY = /[\u2300-\u27BF\u2B50]|\uD83C|\uD83D|\uD83E/;
const ROUND = ["👤", "📞", "📍", "✉", "👥", "👨‍🏫", "🏫", "📋", "📝", "🛡", "🎓", "🎂"];
const SKIP = "script,style,textarea,svg,[contenteditable=true]";

const s = document.createElement("style");
s.textContent = ".eaicn{display:inline-flex;vertical-align:-.16em;line-height:0;flex:none}.eaicn svg{width:1.12em;height:1.12em}" +
  ".eaicn.sp{margin-right:.42em}.eaicn.dot{width:.62em;height:.62em;border-radius:50%;background:currentColor;vertical-align:.02em}.eaicn.amb{color:#C77700}.eaicn.red{color:#C41E30}.eaicn.ok{color:#17724B}html.ea-dark .eaicn.red{color:#FF7A8E}html.ea-dark .eaicn.ok{color:#7CE0A8}";
document.head.appendChild(s);

function one(n) {
  if (!ANY.test(n.data)) return;
  const el = n.parentElement;
  if (!el || el.closest(SKIP)) return;
  const m = n.data.match(START);
  if (!m) return;
  const rest = n.data.slice(m[0].length);
  if (el.tagName === "OPTION") { if (el.hasAttribute("value") && rest.trim()) n.data = rest; return; }   // a list can not show an icon
  const name = MAP[m[2]];
  const page = !!el.closest("#pageContent"), alone = !rest.trim() && el.childNodes.length === 1;
  if (alone && page && el.tagName === "SPAN" && ROUND.includes(m[2])) return;       // ea-look.js makes a round icon of it
  const word = /^(H[1-6]|P|STRONG|B|LABEL)$/.test(el.tagName) || (page && el.tagName === "BUTTON");
  if (!alone && (!name || (word && !/^(stop|done|dot)/.test(name)))) { n.data = rest.trimStart(); return; }   // a title needs no picture
  const i = document.createElement("span");
  const words = rest.trim() || (n.nextSibling && n.nextSibling.textContent && n.nextSibling.textContent.trim());
  i.className = "eaicn" + (words ? " sp" : "");
  if (!el.closest("button,a")) { if (name === "stop") i.className += " red"; else if (name === "done") i.className += " ok"; }
  i.setAttribute("aria-hidden", "true");
  if (name.startsWith("dot")) i.className += " " + name; else i.innerHTML = icon(name || "user", 20);
  el.insertBefore(i, n);
  n.data = rest;
}
function scan(root) {
  if (root.nodeType === 3) { one(root); return; }
  if (root.nodeType !== 1 || !ANY.test(root.textContent)) return;
  const w = document.createTreeWalker(root, NodeFilter.SHOW_TEXT), all = [];
  while (w.nextNode()) all.push(w.currentNode);
  all.forEach(one);
}
new MutationObserver(list => list.forEach(r => {
  if (r.type === "characterData") one(r.target);
  else r.addedNodes.forEach(scan);
})).observe(document.documentElement, { childList: true, subtree: true, characterData: true });
if (document.body) scan(document.body);
