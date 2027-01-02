// =====================================================
// ENGLISH ACHIEVERS – COMPLAIN & FEEDBACK
// - Students and teachers: a "Complain & Feedback" card in Profile.
//   It opens a page with the form (Complain or Feedback, topic,
//   text, stars for feedback, "Don't show my name") and the list of
//   what they sent, with Sent / Seen / Solved and the Admin's reply.
// - Admin: "Complain & Feedback" page (numbers, tabs, reply,
//   Seen / Solved / Delete). Teachers never see other people's.
// window.eaComplaintCard(parent, cls, style) draws the Profile card.
// =====================================================

import {
  auth, db, doc, getDoc, getDocs, updateDoc, deleteDoc,
  collection, query, where, serverTimestamp, onAuthStateChanged
} from "./firebase.js";
import { icon } from "./theme.js";

const $ = id => document.getElementById(id);
const NAVY = "#141C5E";
const CARD = "padding:14px;border:1px solid #E3E6F3;border-radius:16px;margin:10px 0;background:#fff;color:#17233B";
const BTN = "padding:12px 14px;background:" + NAVY + ";color:#fff;border:0;border-radius:12px;font-weight:bold;font-size:14px";
const GREY_BTN = "padding:9px 12px;background:#ECEEFB;color:#283593;border:0;border-radius:10px;font-weight:bold;font-size:13px";
const DANGER_BTN = "padding:9px 12px;background:#FDECEE;color:#C8102E;border:0;border-radius:10px;font-weight:bold;font-size:13px";
const MUTED = "color:#5A6482;font-size:13px";
const INPUT = "width:100%;box-sizing:border-box;padding:12px;border:1px solid #D9DEEE;border-radius:12px;font:inherit;font-size:15px;background:#fff;color:#17233B";

const TOPICS = [["class", "Class / Teacher"], ["fees", "Fees / Payment"], ["office", "Office / Staff"], ["app", "App / Website"], ["other", "Other"]];
const TOPIC = Object.fromEntries(TOPICS);
const STATUS = {
  new: ["Sent", "#EEF0FB", "#283593"],
  seen: ["Seen", "#FFF4DB", "#8A5A00"],
  solved: ["Solved", "#E5F4EC", "#17724B"]
};
const ADMIN_STATUS = { new: ["New", "#FDECEE", "#C8102E"], seen: STATUS.seen, solved: STATUS.solved };

let me = null;

// ---------- helpers
function add(parent, tag, text, style = "") {
  const el = document.createElement(tag);
  if (text != null) el.textContent = text;
  if (style) el.style.cssText = style;
  parent.appendChild(el);
  return el;
}
function button(parent, text, style) {
  const b = add(parent, "button", text, style);
  b.type = "button";
  return b;
}
function ms(v) {
  if (!v) return 0;
  if (typeof v === "number") return v;
  if (typeof v.toMillis === "function") return v.toMillis();
  if (v.seconds) return v.seconds * 1000;
  const t = new Date(v).getTime();
  return isNaN(t) ? 0 : t;
}
function day(t) {
  return t ? new Date(t).toLocaleDateString("en-GB", { day: "numeric", month: "short" }) : "";
}
function dayTime(t) {
  return t ? new Date(t).toLocaleString("en-GB", { day: "numeric", month: "short", hour: "numeric", minute: "2-digit", hour12: true }) : "";
}
function pill(parent, [text, bg, ink]) {
  return add(parent, "span", text, "flex:none;border-radius:999px;padding:3px 10px;font-size:12px;font-weight:bold;background:" + bg + ";color:" + ink);
}
function kindPill(parent, c) {
  const complain = c.kind === "complain";
  const text = complain ? "Complain · " + (TOPIC[c.topic] || "Other")
    : "Feedback " + "★".repeat(c.stars || 0) + (c.topic && c.topic !== "other" ? " · " + TOPIC[c.topic] : "");
  return add(parent, "span", text, "display:inline-block;border-radius:999px;padding:3px 10px;font-size:12px;font-weight:800;" +
    (complain ? "background:#FDECEE;color:#C8102E" : "background:#EEF0FB;color:#283593"));
}
function showContent() {
  ["authSection", "pendingSection", "restrictedSection", "dashboardSection"].forEach(id => {
    const el = $(id);
    if (el) el.classList.add("hidden");
  });
  const c = $("contentSection");
  if (c) c.classList.remove("hidden");
  window.scrollTo(0, 0);
}

// Raw write, so the activity log does not copy what was written
// (and a hidden name stays hidden there too)
let rawFirestore = null;
async function writeRaw(ref, data) {
  if (!rawFirestore) rawFirestore = await import("https://www.gstatic.com/firebasejs/13.5.1/firebase-firestore.js");
  await rawFirestore.setDoc(ref, data);
}

async function loadMe() {
  const u = auth.currentUser;
  if (!u) return null;
  if (me && me.uid === u.uid) return me;
  const snap = await getDoc(doc(db, "users", u.uid));
  me = snap.exists() ? { ...snap.data(), uid: u.uid } : null;
  return me;
}

async function myItems() {
  const snap = await getDocs(query(collection(db, "complaints"), where("uid", "==", auth.currentUser.uid)));
  const out = [];
  snap.forEach(d => out.push({ id: d.id, ...d.data() }));
  out.sort((a, b) => ms(b.createdAt) - ms(a.createdAt));
  return out;
}

// replies the sender has not opened yet (kept on this phone)
const seenKey = () => "eaCfSeen_" + (auth.currentUser ? auth.currentUser.uid : "");
function lastSeen() {
  try { return Number(localStorage.getItem(seenKey())) || 0; } catch (e) { return 0; }
}
function markSeen() {
  try { localStorage.setItem(seenKey(), String(Date.now())); } catch (e) { /* ignore */ }
}

// =====================================================
// PROFILE CARD (students and teachers)
// =====================================================
window.eaComplaintCard = (parent, cls, style) => {
  const card = add(parent, "div", null, style || "");
  if (cls) card.className = cls;
  card.style.display = "flex";
  card.style.justifyContent = "space-between";
  card.style.alignItems = "center";
  card.style.gap = "12px";
  const text = add(card, "div");
  const head = add(text, "h3", "", "margin:0 0 4px;display:flex;align-items:center;gap:8px");
  const ic = add(head, "span", "", "display:inline-flex;color:#283593");
  ic.innerHTML = icon("megaphone", 18, 2);
  add(head, "span", "Complain & Feedback");
  const note = add(text, "p", "Tell the office about a class, fee or staff. Only the Admin reads it.", "margin:0;font-size:13px;color:#65718A");
  const go = button(card, "Open", "flex:none;padding:9px 16px;border-radius:10px;border:0;background:#ECEEFB;color:#283593;font-weight:bold;font-size:14px");
  go.addEventListener("click", () => openMine());
  // "1 new reply" when the Admin answered since the last visit
  if (auth.currentUser) {
    myItems().then(items => {
      const seen = lastSeen();
      const n = items.filter(c => c.reply && ms(c.repliedAt) > seen).length;
      if (n) {
        note.textContent = n === 1 ? "The Admin answered you. Tap Open to read it." : "The Admin answered " + n + " times. Tap Open to read.";
        note.style.color = "#17724B";
        note.style.fontWeight = "bold";
      }
    }).catch(() => {});
  }
  return card;
};

// =====================================================
// STUDENT / TEACHER PAGE: form + my list
// =====================================================
async function openMine(sentNow) {
  showContent();
  const content = $("pageContent");
  content.innerHTML = "";
  const wrap = add(content, "div", null, "padding:5px;max-width:640px;margin:0 auto");
  const back = button(wrap, "‹ Profile", "border:0;background:none;color:#283593;font-weight:bold;font-size:14px;padding:4px 0;margin-bottom:6px");
  back.addEventListener("click", () => {
    const fn = me && me.role === "teacher" ? window.eaTeacherProfile : window.eaStudentProfile;
    if (fn) fn();
    else { const b = $("backBtn"); if (b) b.click(); }
  });
  add(wrap, "div", "PROFILE", "font-size:11px;font-weight:800;letter-spacing:.14em;color:#C8102E");
  add(wrap, "h2", "Complain & Feedback", "margin:2px 0 2px");
  add(wrap, "p", "Only the Admin can read this." + (me && me.role === "teacher" ? "" : " Your teacher cannot."), MUTED + ";margin:0 0 12px");

  try { await loadMe(); } catch (e) { /* the form still works */ }
  if (!me || !["student", "teacher"].includes(me.role) || me.status !== "active") {
    add(wrap, "p", "Only approved students and teachers can send this.", MUTED);
    return;
  }

  if (sentNow) {
    const ok = add(wrap, "div", "✅ Sent to the Admin. You will see the answer here.", CARD + ";background:#E5F4EC;border-color:#BFE3CF;color:#17724B;font-weight:bold");
    setTimeout(() => ok.remove(), 6000);
  }

  // ---------- form
  const form = add(wrap, "div", null, CARD);
  let kind = "complain", topic = "class", stars = 0, hide = false;

  const seg = add(form, "div", null, "display:flex;background:#EEF0F8;border-radius:12px;padding:4px;margin-bottom:12px");
  const segBtns = {};
  [["complain", "Complain"], ["feedback", "Feedback"]].forEach(([v, t]) => {
    const b = button(seg, t, "flex:1;padding:9px;border:0;border-radius:9px;font-weight:bold;font-size:14px");
    b.addEventListener("click", () => { kind = v; draw(); });
    segBtns[v] = b;
  });

  const starBox = add(form, "div", null, "margin:0 0 6px");
  add(starBox, "div", "How happy are you with English Achievers?", "font-weight:bold;font-size:14px");
  const starRow = add(starBox, "div", null, "display:flex;gap:4px;margin:6px 0 4px");
  const starBtns = [1, 2, 3, 4, 5].map(n => {
    const b = button(starRow, "★", "border:0;background:none;font-size:32px;line-height:1;padding:2px;cursor:pointer");
    b.setAttribute("aria-label", n + (n === 1 ? " star" : " stars"));
    b.addEventListener("click", () => { stars = n; draw(); });
    return b;
  });

  add(form, "div", "ABOUT", "font-size:12px;font-weight:bold;color:#5A6482;margin:6px 0 6px");
  const chips = add(form, "div", null, "display:flex;flex-wrap:wrap;gap:6px");
  const chipBtns = {};
  TOPICS.forEach(([v, t]) => {
    const b = button(chips, t, "border:1px solid #DDE1F2;border-radius:999px;padding:7px 12px;font-size:13px;font-weight:600");
    b.addEventListener("click", () => { topic = v; draw(); });
    chipBtns[v] = b;
  });

  const label = add(form, "div", "", "font-size:12px;font-weight:bold;color:#5A6482;margin:12px 0 6px");
  const text = document.createElement("textarea");
  text.rows = 5;
  text.maxLength = 2000;
  text.style.cssText = INPUT;
  form.appendChild(text);

  const sw = add(form, "div", null, "display:flex;justify-content:space-between;align-items:center;gap:10px;background:#F5F6FB;border-radius:12px;padding:10px 12px;margin:10px 0");
  const swText = add(sw, "div");
  add(swText, "b", "Don't show my name", "display:block;font-size:14px");
  add(swText, "small", "The Admin sees “Name hidden”.", "display:block;color:#5A6482;font-size:12px");
  const tg = button(sw, "", "flex:none;width:46px;height:28px;border-radius:14px;border:0;position:relative;padding:0");
  tg.setAttribute("role", "switch");
  tg.setAttribute("aria-label", "Don't show my name");
  tg.setAttribute("data-ea-nodark", "");
  const knob = add(tg, "span", "", "position:absolute;top:3px;width:22px;height:22px;border-radius:50%;background:#fff;transition:left .2s");
  tg.addEventListener("click", () => { hide = !hide; draw(); });

  const send = button(form, "Send to Admin", BTN + ";width:100%");
  const msg = add(form, "p", "", "font-size:13px;margin:8px 0 0");

  function draw() {
    Object.entries(segBtns).forEach(([v, b]) => {
      const on = v === kind;
      b.style.background = on ? "#fff" : "transparent";
      b.style.color = on ? NAVY : "#5A6482";
      b.style.boxShadow = on ? "0 1px 3px rgba(0,0,0,.08)" : "none";
    });
    starBox.style.display = kind === "feedback" ? "" : "none";
    starBtns.forEach((b, i) => { b.style.color = i < stars ? "#C9A227" : "#D5D9E6"; });
    Object.entries(chipBtns).forEach(([v, b]) => {
      const on = v === topic;
      b.style.background = on ? NAVY : "#fff";
      b.style.color = on ? "#fff" : "#17233B";
      b.style.borderColor = on ? NAVY : "#DDE1F2";
    });
    label.textContent = kind === "complain" ? "WRITE HERE (Bangla or English)" : "A SHORT NOTE (optional)";
    text.placeholder = kind === "complain" ? "What happened? When? (Bangla or English is fine)" : "What do you like? What should be better?";
    tg.style.background = hide ? "#C8102E" : "#C9CEDB";
    tg.setAttribute("aria-checked", hide ? "true" : "false");
    knob.style.left = hide ? "21px" : "3px";
  }
  draw();

  send.addEventListener("click", async () => {
    const m = text.value.trim();
    msg.style.color = "#C8102E";
    if (kind === "complain" && m.length < 3) { msg.textContent = "Please write a few words."; return; }
    if (kind === "feedback" && !stars) { msg.textContent = "Please choose 1 to 5 stars."; return; }
    send.disabled = true;
    send.textContent = "Sending...";
    msg.textContent = "";
    const clean = v => String(v || "").replace(/[<>]/g, "").slice(0, 80);
    try {
      await writeRaw(doc(collection(db, "complaints")), {
        uid: auth.currentUser.uid,
        name: hide ? "" : clean(me.name || me.email || (me.role === "teacher" ? "Teacher" : "Student")),
        role: me.role,
        batch: hide || me.role !== "student" ? "" : clean(me.batchName),
        hideName: hide,
        kind,
        topic,
        message: m,
        stars: kind === "feedback" ? stars : 0,
        status: "new",
        reply: "",
        createdAt: serverTimestamp()
      });
      openMine(true);
    } catch (e) {
      msg.textContent = e && e.code === "permission-denied"
        ? "Could not send. Please try again later."
        : "Could not send: " + (e && e.message ? e.message : e);
      send.disabled = false;
      send.textContent = "Send to Admin";
    }
  });

  // ---------- my list
  add(wrap, "h3", "My complaints & feedback", "margin:18px 0 2px");
  add(wrap, "p", "You see the Admin's answer here.", MUTED + ";margin:0 0 8px");
  const list = add(wrap, "div", "Loading...", MUTED);
  let items = [];
  try { items = await myItems(); } catch (e) { list.textContent = "Could not load: " + e.message; return; }
  const seen = lastSeen();
  markSeen();
  list.textContent = "";
  list.style.cssText = "";
  if (!items.length) { add(list, "p", "Nothing sent yet.", MUTED); return; }
  items.forEach(c => {
    const card = add(list, "div", null, CARD);
    const top = add(card, "div", null, "display:flex;justify-content:space-between;align-items:center;gap:8px");
    kindPill(top, c);
    pill(top, STATUS[c.status] || STATUS.new);
    if (c.message) add(card, "p", c.message, "white-space:pre-wrap;line-height:1.5;margin:8px 0;font-size:14px;color:#3A4366");
    add(card, "small", "Sent " + day(ms(c.createdAt)) + (c.hideName ? " · name hidden" : "") +
      (c.status === "seen" && !c.reply ? " · The Admin is looking into it" : ""), "color:#5A6482;font-size:12px");
    if (c.reply) {
      const r = add(card, "div", null, "background:#EEF6F1;border-left:4px solid #17724B;border-radius:10px;padding:9px 11px;margin-top:8px");
      const isNew = ms(c.repliedAt) > seen;
      add(r, "b", "ADMIN REPLY · " + day(ms(c.repliedAt)).toUpperCase() + (isNew ? " · NEW" : ""), "display:block;color:#17724B;font-size:11.5px;margin-bottom:3px");
      add(r, "div", c.reply, "white-space:pre-wrap;font-size:13.5px;line-height:1.5;color:#17233B");
    }
  });
}

// =====================================================
// ADMIN PAGE
// =====================================================
async function renderAdmin(filter = "new") {
  showContent();
  const content = $("pageContent");
  content.innerHTML = "";
  const wrap = add(content, "div", null, "padding:5px");
  add(wrap, "div", "MONITORING", "font-size:11px;font-weight:800;letter-spacing:.14em;color:#C8102E");
  add(wrap, "h2", "Complain & Feedback", "margin:2px 0 2px");
  add(wrap, "p", "From students and teachers. Teachers never see this page.", MUTED + ";margin:0 0 12px");
  const stats = add(wrap, "div", null, "display:grid;grid-template-columns:repeat(auto-fit,minmax(150px,1fr));gap:10px;margin-bottom:12px");
  const tabs = add(wrap, "div", null, "display:flex;gap:6px;flex-wrap:wrap;margin-bottom:12px");
  const list = add(wrap, "div", "Loading...", MUTED);

  let items = [];
  try {
    const snap = await getDocs(collection(db, "complaints"));
    snap.forEach(d => items.push({ id: d.id, ...d.data() }));
  } catch (e) {
    list.textContent = e && e.code === "permission-denied"
      ? "Could not load. The new Firestore rules need to be published first."
      : "Could not load: " + e.message;
    return;
  }
  items.sort((a, b) => ms(b.createdAt) - ms(a.createdAt));
  window.eaComplaintsNew = items.filter(c => (c.status || "new") === "new").length;
  refreshSideCount();

  // ---------- numbers
  const monthStart = new Date(); monthStart.setDate(1); monthStart.setHours(0, 0, 0, 0);
  const rated = items.filter(c => c.kind === "feedback" && c.stars);
  const avg = rated.length ? (rated.reduce((s, c) => s + c.stars, 0) / rated.length).toFixed(1) : "—";
  [["megaphone", "#FDECEE", "#C8102E", String(items.filter(c => (c.status || "new") === "new").length), "New"],
   ["clock", "#FFF4DB", "#8A5A00", String(items.filter(c => c.status === "seen").length), "Seen, not solved"],
   ["check", "#E5F4EC", "#17724B", String(items.filter(c => c.status === "solved" && ms(c.solvedAt) >= monthStart.getTime()).length), "Solved this month"],
   ["sparkles", "#EEF0FB", "#283593", avg, "Average stars" + (rated.length ? " (" + rated.length + ")" : "")]
  ].forEach(([ic, bg, ink, num, lab]) => {
    const st = add(stats, "div", null, "background:#fff;border:1px solid #E3E6F3;border-radius:16px;padding:12px 14px;display:flex;gap:10px;align-items:center");
    const i = add(st, "span", null, "width:38px;height:38px;border-radius:12px;display:grid;place-items:center;flex:none;background:" + bg + ";color:" + ink);
    i.innerHTML = icon(ic, 19, 2);
    const t = add(st, "div");
    add(t, "b", num, "display:block;font-size:19px;color:#17233B");
    add(t, "span", lab, "font-size:12px;color:#5A6482");
  });

  // ---------- tabs
  const TABS = [
    ["new", "New", c => (c.status || "new") === "new"],
    ["seen", "Seen", c => c.status === "seen"],
    ["solved", "Solved", c => c.status === "solved"],
    ["feedback", "Feedback", c => c.kind === "feedback"],
    ["all", "All", () => true]
  ];
  TABS.forEach(([v, t, f]) => {
    const on = v === filter;
    const b = button(tabs, t + " (" + items.filter(f).length + ")",
      "border:1px solid " + (on ? NAVY : "#DDE1F2") + ";background:" + (on ? NAVY : "#fff") + ";color:" + (on ? "#fff" : "#17233B") +
      ";border-radius:999px;padding:8px 14px;font-weight:600;font-size:13px");
    b.addEventListener("click", () => renderAdmin(v));
  });

  list.textContent = "";
  list.style.cssText = "display:grid;grid-template-columns:repeat(auto-fill,minmax(min(100%,420px),1fr));gap:10px;align-items:start";
  const shown = items.filter((TABS.find(t => t[0] === filter) || TABS[0])[2]);
  if (!shown.length) {
    add(list, "p", filter === "new" ? "🎉 Nothing new." : "Nothing here.", MUTED);
    return;
  }

  shown.forEach(c => {
    const card = add(list, "div", null, CARD + ";margin:0");
    const top = add(card, "div", null, "display:flex;justify-content:space-between;align-items:center;gap:8px");
    kindPill(top, c);
    pill(top, ADMIN_STATUS[c.status || "new"] || ADMIN_STATUS.new);
    if (c.message) add(card, "p", c.message, "white-space:pre-wrap;line-height:1.5;margin:8px 0;font-size:14px;color:#3A4366");
    const who = c.hideName ? "Name hidden"
      : (c.name || "User") + " (" + (c.role || "") + ")" + (c.batch ? " · " + c.batch : "");
    add(card, "small", who + " · " + dayTime(ms(c.createdAt)), "display:block;color:#5A6482;font-size:12px");

    if (c.reply) {
      const r = add(card, "div", null, "background:#EEF6F1;border-left:4px solid #17724B;border-radius:10px;padding:9px 11px;margin-top:8px");
      add(r, "b", "YOUR REPLY · " + day(ms(c.repliedAt)).toUpperCase(), "display:block;color:#17724B;font-size:11.5px;margin-bottom:3px");
      add(r, "div", c.reply, "white-space:pre-wrap;font-size:13.5px;line-height:1.5");
    }

    const box = document.createElement("textarea");
    box.rows = 2;
    box.maxLength = 1500;
    box.placeholder = c.hideName ? "Write a reply…" : "Write a reply to " + String(c.name || "them").split(" ")[0] + "…";
    box.style.cssText = INPUT + ";font-size:14px;margin-top:10px;padding:10px 12px";
    card.appendChild(box);

    const acts = add(card, "div", null, "display:flex;gap:8px;margin-top:8px;flex-wrap:wrap");
    const solve = button(acts, c.status === "solved" ? "Send reply" : "Mark Solved", BTN.replace("12px 14px", "9px 12px").replace("font-size:14px", "font-size:13px"));
    box.addEventListener("input", () => {
      solve.textContent = box.value.trim()
        ? (c.status === "solved" ? "Send reply" : "Send reply & mark Solved")
        : (c.status === "solved" ? "Send reply" : "Mark Solved");
    });
    solve.addEventListener("click", async () => {
      const reply = box.value.trim();
      if (c.status === "solved" && !reply) { box.focus(); return; }
      const data = { status: "solved" };
      if (c.status !== "solved") data.solvedAt = serverTimestamp();
      if (reply) { data.reply = reply; data.repliedAt = serverTimestamp(); }
      await save(c, data, solve);
    });
    if ((c.status || "new") === "new") {
      const seenB = button(acts, "Mark Seen", GREY_BTN);
      seenB.addEventListener("click", async () => {
        const reply = box.value.trim();
        const data = { status: "seen" };
        if (reply) { data.reply = reply; data.repliedAt = serverTimestamp(); }
        await save(c, data, seenB);
      });
    }
    if (c.status === "solved") {
      const open = button(acts, "↩ Open again", GREY_BTN);
      open.addEventListener("click", () => save(c, { status: "seen" }, open));
    }
    const del = button(acts, "Delete", DANGER_BTN);
    del.addEventListener("click", async () => {
      const ok = window.eaConfirm ? await window.eaConfirm("Delete this for good?") : confirm("Delete this for good?");
      if (!ok) return;
      try { await deleteDoc(doc(db, "complaints", c.id)); renderAdmin(filter); } catch (e) { alert(e.message); }
    });
  });

  async function save(c, data, btn) {
    btn.disabled = true;
    const was = btn.textContent;
    btn.textContent = "Saving…";
    try {
      await updateDoc(doc(db, "complaints", c.id), data);
      renderAdmin(filter);
    } catch (e) {
      alert("Could not save: " + e.message);
      btn.disabled = false;
      btn.textContent = was;
    }
  }
}

// red count beside the side-menu item (admin-home.js draws the menu)
function refreshSideCount() {
  document.querySelectorAll('#eamSide [data-page="adminComplaints"]').forEach(b => {
    let n = b.querySelector(".ea-cf-count");
    const count = window.eaComplaintsNew || 0;
    if (!count) { if (n) n.remove(); return; }
    if (!n) {
      n = add(b, "span", "", "margin-left:auto;background:#C8102E;color:#fff;border-radius:999px;font-size:11px;font-weight:800;padding:1px 7px;flex:none");
      n.className = "ea-cf-count";
    }
    n.textContent = String(count);
  });
}
window.eaComplaintsSideCount = refreshSideCount;

function addAdminButton() {
  const anchor = document.querySelector('#adminDashboard [data-page="adminTestResults"]');
  if (anchor && !document.querySelector('#adminDashboard [data-page="adminComplaints"]')) {
    const b = document.createElement("button");
    b.className = "tool-item";
    b.dataset.page = "adminComplaints";
    b.innerHTML = "<span>Complain &amp; Feedback</span> ›";
    anchor.before(b);
  }
}

// ---------- start
{
  addAdminButton();
  onAuthStateChanged(auth, async user => {
    me = null;
    if (!user) return;
    addAdminButton();
    try { await loadMe(); } catch (e) { console.error("Complaints profile error:", e); }
  });

  document.addEventListener("click", event => {
    const b = event.target.closest("[data-page]");
    if (!b || b.dataset.page !== "adminComplaints") return;
    if (!me || me.role !== "admin" || me.status !== "active") return;
    event.preventDefault();
    event.stopImmediatePropagation();
    renderAdmin("new");
  }, true);
}
