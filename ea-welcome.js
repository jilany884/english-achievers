// =====================================================
// ENGLISH ACHIEVERS – ADMIN WELCOME BOX
// The box at the top of the Admin home:
//   - a clock, the date and a greeting
//   - Sylhet tea hills behind it (scene/*.webp: morning = Sreemangal and
//     noon = Jaflong, free Pexels photos; evening and night made for this app); the
//     picture follows the time of day. The drawn hills show until it is loaded
//   - "jobs left" ring: approvals + answers to check + online payments
//   - who is online, the next class (from the Class Routine)
// admin-home.js calls welcomeBox(parent, info) and gives the numbers.
// =====================================================
import { icon } from "./theme.js";
import { openClass } from "./classes.js";

function add(parent, tag, text, cls) {
  const el = document.createElement(tag);
  if (text != null) el.textContent = text;
  if (cls) el.className = cls;
  if (parent) parent.appendChild(el);
  return el;
}
function btn(parent, cls, fn, label) {
  const b = add(parent, "button", null, cls);
  b.type = "button";
  if (label) b.setAttribute("aria-label", label);
  b.addEventListener("click", fn);
  return b;
}

// ---------- time of day
//   morning 5–12, afternoon 12–17, evening 17–19, night 19–5
export function partOfDay(h) {
  return h >= 5 && h < 12 ? "morning" : h >= 12 && h < 17 ? "noon" : h >= 17 && h < 19 ? "evening" : "night";
}
const HELLO = { morning: "Good morning", noon: "Good afternoon", evening: "Good evening", night: "Good evening" };
const HILLS = { morning: ["#5FA98A", "#2F7F68", "#14523F"], noon: ["#6BB56F", "#3A8C50", "#1B5B38"],
  evening: ["#5B3F94", "#23307A", "#141C5E"], night: ["#26327F", "#182260", "#0E1545"] };
const STARS = [[182, 58, 1.2], [222, 62, 1], [330, 16, 1.3], [232, 98, 1.1], [262, 12, 1], [206, 118, 1]];
function sky(part) {
  const [a, b, c] = HILLS[part];
  let far = "";
  if (part === "morning") far = '<circle cx="205" cy="128" r="24" fill="#FFF3C4" opacity=".35"/><circle cx="205" cy="128" r="15" fill="#FFF3C4"/>' +
    '<g fill="#fff" opacity=".75"><ellipse cx="204" cy="66" rx="20" ry="6"/><ellipse cx="213" cy="61" rx="11" ry="7"/></g>';
  else if (part === "noon") far = '<circle cx="203" cy="74" r="20" fill="#FFF3C4" opacity=".35"/><circle cx="203" cy="74" r="13" fill="#FFF3C4"/>' +
    '<g fill="#fff" opacity=".75"><ellipse cx="196" cy="138" rx="20" ry="6"/><ellipse cx="206" cy="133" rx="11" ry="7"/></g>';
  else far = '<g fill="#fff" opacity=".8">' + STARS.map(([x, y, r]) => '<circle cx="' + x + '" cy="' + y + '" r="' + r + '"/>').join("") + "</g>" +
    '<path d="M212 18A13 13 0 1 0 227 35A11 11 0 1 1 212 18Z" fill="#FFE9B8"/>';
  // sun, moon and clouds keep their shape; only the hills stretch on a wide screen
  return '<svg class="aw-far" width="358" height="236" viewBox="0 0 358 236" aria-hidden="true">' + far + "</svg>" +
    '<svg class="aw-hills" viewBox="0 0 358 236" preserveAspectRatio="none" aria-hidden="true">' +
    '<path fill="' + a + '" d="M0 158C50 128 90 132 140 150S240 122 290 136S340 150 358 142V236H0Z"/>' +
    '<path fill="' + b + '" d="M0 178C60 152 120 168 170 176S270 152 358 174V236H0Z"/>' +
    '<path fill="' + c + '" d="M0 200C80 180 160 196 230 190S320 186 358 196V236H0Z"/></svg>';
}

// ---------- the next class
const clock = t => {
  const d = new Date(t), h = d.getHours();
  return [((h % 12) || 12) + ":" + String(d.getMinutes()).padStart(2, "0"), h < 12 ? "am" : "pm"];
};
const time = t => clock(t).join(" ");
const dayOf = t => { const d = new Date(t); d.setHours(0, 0, 0, 0); return d.getTime(); };
function dayWord(t, now) {
  const n = Math.round((dayOf(t) - dayOf(now)) / 864e5);
  return n === 0 ? "Today" : n === 1 ? "Tomorrow" : new Date(t).toLocaleDateString("en-GB", { weekday: "long" });
}
function inTime(t, now) {
  const m = Math.max(1, Math.ceil((t - now) / 60000));
  return m < 60 ? "in " + m + " min" : "in " + Math.floor(m / 60) + " h" + (m % 60 ? " " + m % 60 + " min" : "");
}
// What the card shows at this moment:
//   { kind: "now" | "next" | "later" | "none", list, then }
// list = every class that starts at the same time (or is on now)
export function classState(classes, now) {
  if (!classes) return { kind: "wait", list: [] };
  const on = classes.filter(c => c.startMs <= now && c.endMs > now);
  const coming = classes.filter(c => c.startMs > now).sort((a, b) => a.startMs - b.startMs);
  const first = coming[0];
  const together = first ? coming.filter(c => c.startMs === first.startMs) : [];
  const today = first && dayOf(first.startMs) === dayOf(now);
  if (on.length) return { kind: "now", list: on, then: today ? together : [] };
  if (today) return { kind: "next", list: together };
  if (first) return { kind: "later", list: together };
  return { kind: "none", list: [] };
}
const about = c => [c.teacher, "class " + c.n + " of " + c.total].filter(Boolean).join(", ");
const title = c => c.name + (c.topic ? ", " + c.topic : "");

function classCard(box, classes, now, openRoutine, noClass) {
  box.innerHTML = "";
  const s = classState(classes, now);
  if (s.kind === "wait") return;
  if (s.kind === "later" || s.kind === "none") {
    const b = btn(box, "aw-cls one", openRoutine);
    add(b, "span", null, "aw-cal").innerHTML = icon("calendar", 26);
    const t = add(b, "span", null, "aw-ct");
    const none = s.kind === "none";
    add(t, "b", none ? "No class in the routine" : "No more classes today");
    add(t, "small", none ? noClass || "Set the days and time in Class Routine" :
      dayWord(s.list[0].startMs, now) + " " + time(s.list[0].startMs) + ", " +
      (s.list.length > 1 ? s.list.length + " classes" : s.list[0].name));
    b.insertAdjacentHTML("beforeend", icon("chev", 18));
    return;
  }
  const live = s.kind === "now";
  const card = add(box, "div", null, "aw-cls" + (live ? " live" : ""));
  const tile = add(card, "span", null, "aw-time");
  const [hm, ap] = clock(s.list[0].startMs);
  add(tile, "b", hm);
  add(tile, "span", ap);
  const body = add(card, "div", null, "aw-cb");
  const many = s.list.length > 1;
  const ends = [...new Set(s.list.map(c => c.endMs))];
  add(body, "small", live ? (many ? s.list.length + " classes on now" : "On now") + (ends.length === 1 ? ", " + (many ? "end" : "ends") + " at " + time(ends[0]) : "")
    : (many ? s.list.length + " classes, " : "Next class, ") + inTime(s.list[0].startMs, now), "aw-ck");
  s.list.slice(0, 2).forEach(c => {
    const r = btn(body, "aw-cr", () => openClass(c.batchId, c.date));
    const t = add(r, "span", null, "aw-ct");
    add(t, "b", title(c));
    const next = live && !many && s.then.length
      ? "Then " + (s.then.length > 1 ? s.then.length + " classes" : s.then[0].name) + " at " + time(s.then[0].startMs) : "";
    add(t, "small", next || (live && many && ends.length > 1 ? "Ends at " + time(c.endMs) + (c.teacher ? ", " + c.teacher : "") : about(c)));
    r.insertAdjacentHTML("beforeend", icon("chev", 18));
  });
  if (s.list.length > 2) {
    const r = btn(body, "aw-cr more", openRoutine);
    add(r, "span", (s.list.length - 2) + " more" + (live ? " on now" : " at " + hm + " " + ap));
    r.insertAdjacentHTML("beforeend", icon("chev", 18));
  }
}

// ---------- the box
// Teacher home gives also: word ("to mark"), foot (its own buttons), line (text under
// the ring), routine (page for the class card), noClass (text when no class is set)
// info: { name, jobs: [{ n, label, page }], doneToday, classes (null while loading), open(page) }
export function welcomeBox(parent, info) {
  css();
  const box = add(parent, "section", null, "aw");
  box.setAttribute("data-ea-nodark", "");
  box.setAttribute("aria-label", "Today");
  const back = add(box, "div", null, "aw-sky");
  const top = add(box, "div", null, "aw-top");

  const left = add(top, "div", null, "aw-l");
  const hello = add(left, "b", "", "aw-hello");
  const clk = add(left, "div", null, "aw-clock");
  const hm = add(clk, "span"), ap = add(clk, "small");
  const date = add(left, "div", "", "aw-date");

  const jobs = info.jobs || [];
  const leftN = jobs.reduce((s, j) => s + j.n, 0);
  const done = info.doneToday || 0;
  const share = leftN + done ? done / (leftN + done) : 1;
  const R = 46, len = 2 * Math.PI * R;
  const ring = add(top, "div", null, "aw-ring");
  ring.setAttribute("role", "img");
  ring.setAttribute("aria-label", info.jobs ? leftN + " jobs left, " + done + " done today" : "Loading");
  ring.innerHTML = '<svg width="102" height="102" viewBox="0 0 102 102" aria-hidden="true"><circle cx="51" cy="51" r="46" fill="none" stroke="#fff" stroke-opacity=".24" stroke-width="10"/>' +
    (info.jobs && share > 0 ? '<circle cx="51" cy="51" r="46" fill="none" stroke="#F7CD6B" stroke-width="10" stroke-linecap="round" transform="rotate(-90 51 51)" stroke-dasharray="' +
      (len * share).toFixed(1) + " " + len.toFixed(1) + '"/>' : "") + "</svg>";
  const rt = add(ring, "div");
  add(rt, "b", info.jobs ? String(leftN) : "…");
  add(rt, "small", !info.jobs ? "" : info.word && leftN ? info.word : leftN === 1 ? "job left" : leftN ? "jobs left" : "all done");

  const on = add(box, "div", null, "aw-on");
  if (info.line) add(on, "span", info.line, "aw-ont"); else on.id = "awOnline";
  const cls = add(box, "div", null, "aw-class");
  if (info.jobs) {
    const foot = add(box, "div", null, "aw-foot");
    (info.foot || jobs).forEach(j => {
      const b = btn(foot, "", () => info.open(j.page));
      add(b, "b", String(j.n));
      add(b, "span", " " + j.label);
    });
  }

  let part = "", minute = -1;
  function tick() {
    if (!box.isConnected && minute !== -1) { clearInterval(timer); return; }
    const d = new Date(), m = Math.floor(d.getTime() / 60000);
    if (m === minute) return;
    minute = m;
    const [t, a] = clock(d);
    hm.textContent = t;
    ap.textContent = a;
    date.textContent = d.toLocaleDateString("en-GB", { weekday: "long", day: "numeric", month: "long" }).replace(",", "");
    const p = partOfDay(d.getHours());
    if (p !== part) {
      part = p;
      box.dataset.part = p;
      back.innerHTML = sky(p);
      const pic = new Image();
      pic.alt = "";
      pic.className = "aw-pic";
      pic.decoding = "async";
      pic.onload = () => { if (part === p) { back.appendChild(pic); box.classList.add("photo"); } };
      pic.src = "scene/" + p + ".webp";
      hello.textContent = HELLO[p] + ", " + info.name;
    }
    classCard(cls, info.classes, d.getTime(), () => info.open(info.routine || "adminClasses"), info.noClass);
  }
  tick();
  const timer = setInterval(tick, 1000);
  return box;
}

// who is online now: up to 4 round pictures and the number
export function welcomeOnline(people, face) {
  const el = document.getElementById("awOnline");
  if (!el) return;
  el.innerHTML = "";
  const st = add(el, "span", null, "aw-faces");
  const show = people.length > 4 ? 3 : 4;
  people.slice(0, show).forEach(u => face(st, u, "aw-face"));
  if (people.length > show) add(st, "span", "+" + (people.length - show), "aw-face more");
  const t = add(el, "span", null, "aw-ont");
  if (people.length) { add(t, "b", String(people.length)); t.append(" online now"); }
  else t.textContent = "Nobody is online now";
}

const CSS = `
.aw{position:relative;overflow:hidden;border-radius:28px;color:#fff;background:var(--g);box-shadow:0 16px 30px rgba(20,28,94,.22);min-width:0;font-size:15px;line-height:1.35}
.aw[data-part=morning]{--g:#14523F}.aw[data-part=noon]{--g:#1B5B38}.aw[data-part=evening]{--g:#141C5E}.aw[data-part=night]{--g:#0E1545}
.aw *{box-sizing:border-box}
.aw button{font-family:inherit;cursor:pointer;-webkit-tap-highlight-color:transparent;margin:0}
.aw button:focus-visible{outline:3px solid #F7CD6B;outline-offset:2px}
.aw-sky{position:absolute;left:0;right:0;top:0;height:236px}
.aw[data-part=morning] .aw-sky{background:linear-gradient(#1F62B8,#4C93DA 34%,#A9D3EC 55%,#FFE3A6 68%)}
.aw[data-part=noon] .aw-sky{background:linear-gradient(#1560C0,#3B8FE0 40%,#A6D8F5 66%)}
.aw[data-part=evening] .aw-sky{background:linear-gradient(#141C5E,#4A3A9E 34%,#C9587A 54%,#F5A968 66%)}
.aw[data-part=night] .aw-sky{background:linear-gradient(#070B2B,#141C5E 40%,#2B3A94 66%)}
.aw-sky svg{position:absolute;left:0;top:0;height:236px;display:block}
.aw-hills{width:100%}
.aw.photo .aw-sky{height:100%}
.aw-pic{position:absolute;left:0;top:0;width:100%;height:116%;object-fit:cover;object-position:64% 0;display:block}
.aw.photo .aw-sky::after{content:"";position:absolute;inset:0;background:linear-gradient(90deg,rgba(8,16,48,.42),rgba(8,16,48,.12) 48%,transparent 70%),linear-gradient(transparent 38%,rgba(6,16,24,.30) 58%,rgba(6,16,24,.78) 100%)}
.aw.photo[data-part=morning] .aw-sky::after{background:linear-gradient(90deg,rgba(8,16,48,.40),rgba(8,16,48,.22) 45%,transparent 68%),linear-gradient(transparent 45%,rgba(6,16,24,.25) 62%,rgba(6,16,24,.6) 100%)}
.aw.photo .aw-l,.aw.photo .aw-ont{text-shadow:0 1px 4px rgba(4,10,34,.75)!important}
.aw.photo .aw-date{color:#fff;text-shadow:0 1px 2px rgba(4,10,34,.9),0 0 10px rgba(4,10,34,.7)}
.aw.photo .aw-ont{background:rgba(8,16,48,.5);border-radius:14px;padding:3px 11px}
.aw-top{position:relative;display:flex;justify-content:space-between;gap:8px;padding:18px 16px 0 20px;min-height:148px}
.aw-l{min-width:0}
.aw[data-part=morning] .aw-l,.aw[data-part=noon] .aw-l{text-shadow:0 1px 3px rgba(11,47,102,.7)}
.aw-hello{display:block;font-size:19px;font-weight:700;line-height:1.25;overflow-wrap:anywhere}
.aw-clock{font-size:52px;font-weight:700;line-height:1.08;letter-spacing:-1.5px;margin-top:3px;white-space:nowrap;font-variant-numeric:tabular-nums}
.aw-clock small{font-size:21px;letter-spacing:0;margin-left:5px;color:inherit}
.aw-date{margin-top:2px;font-size:14.5px;font-weight:700;color:#F7CD6B}
.aw[data-part=morning] .aw-date,.aw[data-part=noon] .aw-date{color:#FFF3C9}
.aw-ring{position:relative;flex:none;width:102px;height:102px;margin-top:4px;border-radius:50%;background:rgba(11,17,64,.65)}
.aw-ring svg{display:block}
.aw-ring > div{position:absolute;inset:0;display:grid;place-content:center;text-align:center;line-height:1.1}
.aw-ring b{font-size:28px;font-weight:700}
.aw-ring small{font-size:12.5px;color:#fff}
.aw-on{position:relative;display:flex;justify-content:space-between;align-items:center;gap:10px;min-height:36px;padding:0 20px;margin:12px 0 13px}
.aw-faces{display:flex}
.aw-face{width:34px;height:34px;border-radius:50%;display:grid;place-items:center;font-size:12px;font-weight:700;color:#fff;border:2.5px solid rgba(255,255,255,.85);margin-left:-9px;background-color:#2B3190}
.aw-face:first-child{margin-left:0}
.aw-face.more{background:#C41E30}
.aw-ont{font-size:14.5px;text-shadow:0 1px 2px rgba(0,0,0,.35)}
.aw-class{position:relative;margin:0 12px}
.aw-cls{width:100%;display:flex;align-items:center;gap:13px;padding:10px;border:0;border-radius:20px;background:#fff;color:#141C5E;text-align:left;font-size:15px}
.aw-cls svg{flex:none}
.aw-cls small{display:block;font-size:13px;color:#56608A}
.aw-time{flex:none;align-self:stretch;width:70px;min-height:58px;border-radius:14px;background:#141C5E;color:#fff;display:grid;place-content:center;text-align:center;line-height:1.1}
.aw-time b{font-size:21px}
.aw-time span{font-size:13px;font-weight:700;color:#F7CD6B}
.aw-cls.live .aw-time{background:#17724B}
.aw-cls.live .aw-time span{color:#D9F7E8}
.aw-cls.live .aw-ck{color:#17724B;font-weight:700}
.aw-cal{flex:none;width:58px;height:58px;border-radius:14px;background:#E7EAFD;color:#2B3190;display:grid;place-items:center}
.aw-cb{flex:1;min-width:0}
.aw-ct{flex:1;min-width:0;line-height:1.3}
.aw-ct b{display:block;font-size:16.5px;overflow-wrap:anywhere;display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical;overflow:hidden}
.aw-cr{width:100%;display:flex;align-items:center;gap:8px;border:0;background:none;color:inherit;text-align:left;padding:8px 0 6px;min-height:44px;font-size:15px}
.aw-cr + .aw-cr{border-top:1px solid #E1E6F6}
.aw-ck + .aw-cr{padding-top:2px}
.aw-cr.more{justify-content:space-between;font-weight:700;font-size:14.5px;color:#2B3190}
.aw-foot{position:relative;display:flex;text-align:center;padding:6px 0 8px}
.aw-foot button{flex:1;border:0;background:none;color:#fff;font-size:14.5px;min-height:48px;padding:4px}
.aw-foot button + button{border-left:1px solid rgba(255,255,255,.25)}
.aw-foot b{font-size:23px;font-weight:700}
.aw-foot span{color:#E6E9FF}
@media (max-width:350px){.aw-clock{font-size:42px}.aw-hello{font-size:17px}.aw-ring{transform:scale(.88);transform-origin:100% 0}}
`;
function css() {
  if (document.getElementById("awCss")) return;
  const s = document.createElement("style");
  s.id = "awCss";
  s.textContent = CSS;
  document.head.appendChild(s);
}
