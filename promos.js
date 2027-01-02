// =====================================================
// ENGLISH ACHIEVERS – POP-UPS & OFFERS (marketing pop-up)
// - Admin makes a pop-up for any service: New batch, Mock test,
//   Partial test, Writing evaluation, Course or Other. The fields
//   change with the service (start date & seats, test date & time
//   slots, result time …). Text card or the Admin's own poster.
// - Who sees it: active students, new sign-ups waiting for approval,
//   students without a batch, chosen batches. Teachers never.
//   When: show from / until, only once / once a day / every open.
// - Students: the pop-up opens when the app opens. "Book" sends a
//   request (promoRequests/{promoId_uid}) and takes one seat
//   (promos.taken). Or the button calls / WhatsApps the office.
// - Admin: Pop-ups & offers page: every pop-up with Saw / Tapped /
//   Requests, Edit / Pause / Delete, and the requests list
//   (Call, Add to batch, Called, Done, Decline).
// Data: promos/{id}, promoImages/{id}, promoRequests/{promoId_uid},
//       promoViews/{promoId_uid}
// =====================================================

import {
  auth, db, doc, getDoc, getDocs, setDoc, updateDoc, deleteDoc,
  collection, query, where, serverTimestamp, onAuthStateChanged
} from "./firebase.js";
import { icon } from "./theme.js";

const $ = id => document.getElementById(id);
const NAVY = "#141C5E";
const GOLD = "#C9A227";
const CARD = "padding:14px;border:1px solid #E3E6F3;border-radius:16px;margin:10px 0;background:#fff;color:#17233B";
const BTN = "padding:12px 14px;background:" + NAVY + ";color:#fff;border:0;border-radius:12px;font-weight:bold;font-size:14px";
const GREY_BTN = "padding:9px 12px;background:#ECEEFB;color:#283593;border:0;border-radius:10px;font-weight:bold;font-size:13px";
const DANGER_BTN = "padding:9px 12px;background:#FDECEE;color:#C8102E;border:0;border-radius:10px;font-weight:bold;font-size:13px";
const MUTED = "color:#5A6482;font-size:13px";
const INPUT = "width:100%;box-sizing:border-box;padding:11px 12px;border:1px solid #D9DEEE;border-radius:12px;font:inherit;font-size:15px;background:#fff;color:#17233B";
const LABEL = "display:block;font-size:12px;font-weight:bold;color:#3A4366;margin:12px 0 5px";

const SERVICES = {
  batch: { label: "New batch", tag: "NEW BATCH · ADMISSION OPEN", btn: "Book my seat", title: "January Evening Batch" },
  mock: { label: "Mock test", tag: "MOCK TEST · BOOKING OPEN", btn: "Book my slot", title: "IELTS Mock Test" },
  partial: { label: "Partial test", tag: "PARTIAL TEST · BOOKING OPEN", btn: "Book my slot", title: "IELTS Partial Test" },
  writing: { label: "Writing evaluation", tag: "WRITING EVALUATION", btn: "Request evaluation", title: "Get your Writing checked" },
  course: { label: "Course", tag: "NEW COURSE · ADMISSION OPEN", btn: "Book my seat", title: "Spoken English Course" },
  other: { label: "Other", tag: "SPECIAL OFFER", btn: "I'm interested", title: "Special offer" }
};
const SERVICE_KEYS = Object.keys(SERVICES);
const SLOTTED = s => s === "mock" || s === "partial";
const MODULES = [["listening", "Listening"], ["reading", "Reading"], ["writing", "Writing"], ["speaking", "Speaking"]];
const MODULE = Object.fromEntries(MODULES);
const FREQ = [["once", "Only once"], ["daily", "Once a day"], ["every", "Every open"]];
const REQ_STATE = {
  new: ["New", "#FFF4D6", "#6B5310"],
  called: ["Called", "#EEF0FB", "#283593"],
  done: ["Done", "#E5F4EC", "#17724B"],
  declined: ["Declined", "#F1F2F6", "#5A6482"]
};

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
function ymd(d = new Date()) {
  return d.getFullYear() + "-" + String(d.getMonth() + 1).padStart(2, "0") + "-" + String(d.getDate()).padStart(2, "0");
}
function niceDate(s, withDay = true) {
  if (!s) return "";
  const d = new Date(s + "T00:00:00");
  if (isNaN(d)) return s;
  return d.toLocaleDateString("en-GB", withDay ? { weekday: "short", day: "numeric", month: "short" } : { day: "numeric", month: "short" });
}
function dayTime(t) {
  return t ? new Date(t).toLocaleString("en-GB", { day: "numeric", month: "short", hour: "numeric", minute: "2-digit", hour12: true }) : "";
}
function clean(v, max = 120) {
  return String(v == null ? "" : v).replace(/[<>]/g, "").trim().slice(0, max);
}
function pill(parent, [text, bg, ink]) {
  return add(parent, "span", text, "flex:none;border-radius:999px;padding:3px 10px;font-size:11.5px;font-weight:800;letter-spacing:.02em;background:" + bg + ";color:" + ink);
}
function servicePill(parent, s) {
  return pill(parent, [(SERVICES[s] || SERVICES.other).label.toUpperCase(), "#FFF4D6", "#6B5310"]);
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
function store(kind) {
  try { return kind === "s" ? sessionStorage : localStorage; } catch (e) { return null; }
}
function sGet(k, kind) { const s = store(kind); try { return s ? s.getItem(k) : null; } catch (e) { return null; } }
function sSet(k, v, kind) { const s = store(kind); try { if (s) s.setItem(k, v); } catch (e) { /* ignore */ } }

// seats: one key "all", or one key per time slot ("s0", "s1" …)
function seatKeys(p) {
  return SLOTTED(p.service) ? (p.slots || []).map(s => s.key) : ["all"];
}
function seatsLeft(p, k) {
  const cap = (p.cap || {})[k] || 0;
  if (!cap) return Infinity;
  return Math.max(0, cap - ((p.taken || {})[k] || 0));
}
function totalCap(p) { return seatKeys(p).reduce((s, k) => s + ((p.cap || {})[k] || 0), 0); }
function totalTaken(p) { return seatKeys(p).reduce((s, k) => s + ((p.taken || {})[k] || 0), 0); }
function isFull(p) {
  const keys = seatKeys(p);
  return keys.length > 0 && keys.every(k => seatsLeft(p, k) === 0);
}
function status(p) {
  const t = ymd();
  if (p.until && p.until < t) return ["ENDED", "#F1F2F6", "#5A6482"];
  if (p.active === false) return ["PAUSED", "#FFF4DB", "#8A5A00"];
  if (p.from && p.from > t) return ["FROM " + niceDate(p.from, false).toUpperCase(), "#EEF0FB", "#283593"];
  if (p.stopWhenFull && isFull(p)) return ["FULL", "#FDECEE", "#C8102E"];
  return ["LIVE", "#E5F4EC", "#17724B"];
}

// Raw writes for students, so the activity log is not filled by every pop-up
let rawFs = null;
async function raw() {
  if (!rawFs) rawFs = await import("https://www.gstatic.com/firebasejs/13.5.1/firebase-firestore.js");
  return rawFs;
}

async function loadMe() {
  const u = auth.currentUser;
  if (!u) return null;
  if (me && me.uid === u.uid) return me;
  const snap = await getDoc(doc(db, "users", u.uid));
  me = snap.exists() ? { ...snap.data(), uid: u.uid } : null;
  return me;
}

let institutePhone = null;
async function officePhone(p) {
  if (p && p.phone) return p.phone;
  if (institutePhone === null) {
    institutePhone = "";
    try { const s = await getDoc(doc(db, "appSettings", "institute")); if (s.exists()) institutePhone = s.data().phone || ""; } catch (e) { /* ignore */ }
  }
  return institutePhone;
}
function callUrl(phone) { return "tel:" + String(phone).replace(/[^0-9+]/g, ""); }
function whatsUrl(phone) {
  let d = String(phone).replace(/[^0-9]/g, "");
  if (d.startsWith("0")) d = "88" + d;          // Bangladesh 01… → 8801…
  return "https://wa.me/" + d;
}

// =====================================================
// THE POP-UP (students; the Admin's Preview uses it too)
// =====================================================
function injectCss() {
  if ($("eaPromoCss")) return;
  const s = document.createElement("style");
  s.id = "eaPromoCss";
  s.textContent = `
#eaPromoModal{position:fixed;inset:0;z-index:10001;background:rgba(10,14,40,.62);display:flex;align-items:center;justify-content:center;padding:16px;box-sizing:border-box;animation:pmFade .2s ease-out}
#eaPromoModal *{box-sizing:border-box}
.pm-card{position:relative;width:100%;max-width:380px;max-height:calc(100vh - 32px);overflow:auto;background:#fff;border-radius:22px;color:${NAVY};font-family:inherit;box-shadow:0 20px 60px rgba(0,0,0,.35);animation:pmUp .25s ease-out}
.pm-x{position:absolute;right:12px;top:12px;width:36px;height:36px;border-radius:50%;border:0;background:rgba(255,255,255,.94);color:${NAVY};font-size:17px;font-weight:800;line-height:36px;padding:0;z-index:2;cursor:pointer;box-shadow:0 2px 8px rgba(0,0,0,.15)}
.pm-head{background:linear-gradient(135deg,${NAVY},#2F3E9C);color:#fff;padding:20px 18px 22px;padding-right:56px}
.pm-tag{display:inline-block;background:${GOLD};color:${NAVY};font-weight:800;font-size:11px;letter-spacing:.12em;padding:5px 10px;border-radius:8px}
.pm-t1{font-size:24px;font-weight:800;line-height:1.12;margin-top:10px}
.pm-t2{font-size:22px;font-weight:800;line-height:1.12;color:#E8C25A}
.pm-poster{display:block;width:100%;max-height:62vh;object-fit:contain;background:#F3F4FA}
.pm-body{padding:16px 18px 18px}
.pm-chips{display:flex;flex-wrap:wrap;gap:6px}
.pm-chip{background:#F1F3FA;border-radius:14px;padding:6px 10px;font-size:13px;font-weight:600}
.pm-h{font-weight:800;font-size:14px;margin:12px 0 6px}
.pm-bar{height:8px;border-radius:5px;background:#EEF0FA;overflow:hidden}
.pm-bar i{display:block;height:100%;border-radius:5px;background:${GOLD}}
.pm-msg{color:#5B6584;font-size:13.5px;line-height:1.5;margin:10px 0 0;white-space:pre-wrap}
.pm-msg.clip{display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical;overflow:hidden}
.pm-offer{margin-top:10px;padding:10px 12px;border-radius:10px;background:#FFF4D6;color:#6B5310;font-weight:700;font-size:13px}
.pm-seg{display:flex;border:1px solid #D7DCEA;border-radius:10px;overflow:hidden}
.pm-seg button{flex:1;border:0;background:#fff;color:${NAVY};padding:9px 4px;font-weight:700;font-size:13px;cursor:pointer}
.pm-seg button.on{background:${NAVY};color:#fff}
.pm-mods{display:flex;flex-wrap:wrap;gap:6px;margin-top:8px}
.pm-mods button{border:1px solid #D7DCEA;background:#fff;color:${NAVY};border-radius:16px;padding:7px 12px;font-weight:600;font-size:13px;cursor:pointer}
.pm-mods button.on{background:${NAVY};border-color:${NAVY};color:#fff}
.pm-slot{display:flex;width:100%;align-items:center;padding:10px 12px;border:1px solid #D7DCEA;border-radius:10px;margin:6px 0;background:#fff;color:${NAVY};font:inherit;cursor:pointer;text-align:left}
.pm-slot b{flex:1;font-size:14px}.pm-slot span{color:#5B6584;font-size:12.5px}
.pm-slot.on{border-color:${NAVY};background:#EEF0FA}
.pm-slot:disabled{opacity:.5;cursor:default}
.pm-btn{display:block;width:100%;border:0;border-radius:12px;padding:13px;font-weight:800;font-size:15px;cursor:pointer;font-family:inherit}
.pm-main{background:${GOLD};color:${NAVY};margin-top:14px}
.pm-main:disabled{opacity:.6}
.pm-row{display:flex;gap:8px;margin-top:8px}
.pm-soft{background:#EEF0FA;color:${NAVY}}
.pm-not{display:block;margin:12px auto 0;border:0;background:none;color:#5B6584;font-size:13.5px;cursor:pointer;padding:4px 10px}
.pm-err{color:#C8102E;font-size:13px;margin:8px 0 0;min-height:0}
.pm-ok{margin-top:6px;padding:14px;border-radius:12px;background:#E3F7EC;color:#13794F;font-weight:700;font-size:14px;line-height:1.45}
.pm-note{margin-top:10px;padding:8px 10px;border-radius:10px;background:#FFF4D6;color:#6B5310;font-size:12px;font-weight:600;text-align:center}
@keyframes pmFade{from{opacity:0}to{opacity:1}}
@keyframes pmUp{from{transform:translateY(24px);opacity:.4}to{transform:none;opacity:1}}
`;
  document.head.appendChild(s);
}

function chipsFor(p) {
  const fee = p.fee ? "💰 Fee: " + p.fee : "💰 Fee: ask the office";
  const out = [];
  if (p.service === "batch" || p.service === "course") {
    if (p.date) out.push("📅 Starts " + niceDate(p.date));
    if (p.time) out.push("🕒 " + p.time);
    if (p.duration) out.push("⏳ " + p.duration);
  } else if (SLOTTED(p.service)) {
    if (p.date) out.push("📅 " + niceDate(p.date));
    if (p.place) out.push("🏫 " + p.place);
  } else if (p.service === "writing") {
    if (p.tasks) out.push("✍️ " + p.tasks);
    if (p.turnaround) out.push("⏱ Result in " + p.turnaround);
  } else {
    if (p.date) out.push("📅 " + niceDate(p.date));
    if (p.time) out.push("🕒 " + p.time);
  }
  out.push(fee);
  return out;
}

// opts: { preview, image, onTap(kind), onBook(choice) → Promise }
function openPopup(p, opts = {}) {
  injectCss();
  const old = $("eaPromoModal");
  if (old) old.remove();
  const svc = SERVICES[p.service] || SERVICES.other;

  const ov = document.createElement("div");
  ov.id = "eaPromoModal";
  ov.setAttribute("data-ea-nodark", "");
  ov.setAttribute("role", "dialog");
  ov.setAttribute("aria-modal", "true");
  document.body.appendChild(ov);
  const card = add(ov, "div", null);
  card.className = "pm-card";
  const close = () => { ov.remove(); document.removeEventListener("keydown", esc); };
  const esc = e => { if (e.key === "Escape") close(); };
  document.addEventListener("keydown", esc);
  ov.addEventListener("click", e => { if (e.target === ov) close(); });

  if (p.design === "poster" && opts.image) {
    const img = add(card, "img");
    img.className = "pm-poster";
    img.alt = (p.title || svc.label) + " poster";
    img.src = opts.image;
  } else {
    const head = add(card, "div");
    head.className = "pm-head";
    add(head, "span", svc.tag).className = "pm-tag";
    add(head, "div", p.title || svc.title).className = "pm-t1";
    if (p.subtitle) add(head, "div", p.subtitle).className = "pm-t2";
  }
  const x = button(card, "✕");
  x.className = "pm-x";
  x.setAttribute("aria-label", "Close");
  x.addEventListener("click", close);

  const body = add(card, "div");
  body.className = "pm-body";
  const poster = p.design === "poster" && opts.image;

  if (!poster) {
    const chips = add(body, "div");
    chips.className = "pm-chips";
    chipsFor(p).forEach(c => { add(chips, "span", c).className = "pm-chip"; });
  }

  // seats (one key)
  if (!SLOTTED(p.service) && (p.cap || {}).all) {
    const left = seatsLeft(p, "all");
    const capN = p.cap.all;
    add(body, "div", left ? "Only " + left + " of " + capN + " seats left" : "All seats are booked", "font-weight:800;font-size:14px;margin:12px 0 6px" + (left ? "" : ";color:#C8102E"));
    const bar = add(body, "div");
    bar.className = "pm-bar";
    add(bar, "i", null, "width:" + Math.min(100, Math.round(((capN - left) / capN) * 100)) + "%");
  }

  // mock / partial: full or partial, module, time slot
  let choice = p.service === "partial" ? "partial" : "full";
  let mod = "";
  let slot = "";
  if (SLOTTED(p.service) && p.mainButton !== "call" && p.mainButton !== "whatsapp") {
    const allowPartial = p.service === "partial" || p.allowPartial;
    let mods = null;
    if (allowPartial) {
      if (p.service === "mock") {
        add(body, "div", "Choose a test", "").className = "pm-h";
        const seg = add(body, "div");
        seg.className = "pm-seg";
        const bf = button(seg, "Full mock");
        const bp = button(seg, "Partial test");
        const paint = () => {
          bf.classList.toggle("on", choice === "full");
          bp.classList.toggle("on", choice === "partial");
          mods.style.display = choice === "partial" ? "" : "none";
        };
        bf.addEventListener("click", () => { choice = "full"; paint(); });
        bp.addEventListener("click", () => { choice = "partial"; paint(); });
        mods = add(body, "div");
        mods.className = "pm-mods";
        setTimeout(paint);
      } else {
        add(body, "div", "Which module?").className = "pm-h";
        mods = add(body, "div");
        mods.className = "pm-mods";
      }
      const modBtns = MODULES.map(([v, t]) => {
        const b = button(mods, t);
        b.addEventListener("click", () => { mod = v; modBtns.forEach(m => m.classList.toggle("on", m === b)); });
        return b;
      });
    }
    const slots = p.slots || [];
    if (slots.length) {
      add(body, "div", "Time slot").className = "pm-h";
      const slotBtns = slots.map(s => {
        const left = seatsLeft(p, s.key);
        const b = button(body, "");
        b.className = "pm-slot";
        add(b, "b", s.time || "Slot");
        add(b, "span", left === Infinity ? "" : left ? left + (left === 1 ? " seat left" : " seats left") : "Full");
        if (!left) b.disabled = true;
        b.addEventListener("click", () => { slot = s.key; slotBtns.forEach(o => o.classList.toggle("on", o === b)); });
        return b;
      });
      const open = slots.filter(s => seatsLeft(p, s.key) > 0);
      if (open.length === 1) { slot = open[0].key; slotBtns[slots.indexOf(open[0])].classList.add("on"); }
    }
  }

  if (p.message) {
    const m = add(body, "p", p.message);
    m.className = "pm-msg" + (p.message.length > 110 ? " clip" : "");
  }
  if (p.offer) add(body, "div", "🎁 " + p.offer).className = "pm-offer";

  const err = add(body, "p", "");
  err.className = "pm-err";
  const kind = p.mainButton || "book";
  const mainText = kind === "call" ? "📞 Call the office" : kind === "whatsapp" ? "WhatsApp the office" : svc.btn;
  const main = button(body, mainText);
  main.className = "pm-btn pm-main";
  const full = kind === "book" && isFull(p);
  if (full) { main.textContent = "All seats are booked"; main.disabled = true; }

  const row = add(body, "div");
  row.className = "pm-row";
  const long = p.message && p.message.length > 110;
  if (long) {
    const d = button(row, "See details");
    d.className = "pm-btn pm-soft";
    d.addEventListener("click", () => {
      const m = body.querySelector(".pm-msg");
      if (m) m.classList.remove("clip");
      d.remove();
      if (opts.onTap) opts.onTap("details");
    });
  }
  const callB = button(row, kind === "call" ? "WhatsApp" : "Call the office");
  callB.className = "pm-btn pm-soft";
  callB.style.display = "none";
  officePhone(p).then(ph => {
    if (!ph) { if (kind !== "book") main.disabled = true; if (!long) row.remove(); return; }
    callB.style.display = "";
    callB.addEventListener("click", () => {
      if (opts.onTap) opts.onTap("call");
      if (opts.preview) return;
      if (kind === "call") window.open(whatsUrl(ph), "_blank");
      else location.href = callUrl(ph);
    });
    if (kind !== "book") main.dataset.phone = ph;
  });

  const not = button(body, "Not now");
  not.className = "pm-not";
  not.addEventListener("click", close);
  if (opts.preview) add(body, "div", "Preview – this is how students will see it. Nothing is sent.").className = "pm-note";

  main.addEventListener("click", async () => {
    err.textContent = "";
    if (kind === "call" || kind === "whatsapp") {
      if (opts.onTap) opts.onTap(kind);
      if (opts.preview) return;
      const ph = main.dataset.phone;
      if (!ph) return;
      if (kind === "call") location.href = callUrl(ph);
      else window.open(whatsUrl(ph), "_blank");
      return;
    }
    if (SLOTTED(p.service)) {
      if ((p.slots || []).length && !slot) { err.textContent = "Please choose a time slot."; return; }
      if (choice === "partial" && !mod) { err.textContent = "Please choose the module for the partial test."; return; }
    }
    if (opts.preview) { err.style.color = "#17724B"; err.textContent = "Preview: the student's request would be sent now."; return; }
    if (!opts.onBook) return;
    main.disabled = true;
    main.textContent = "Sending…";
    try {
      await opts.onBook({ seat: SLOTTED(p.service) ? (slot || "s0") : "all", choice: SLOTTED(p.service) ? choice : "", module: choice === "partial" ? mod : "" });
      body.innerHTML = "";
      add(body, "div", "✓ Request sent. The office will call you soon.").className = "pm-ok";
      const ok = button(body, "Close");
      ok.className = "pm-btn pm-soft";
      ok.style.marginTop = "12px";
      ok.addEventListener("click", close);
    } catch (e) {
      main.disabled = false;
      main.textContent = mainText;
      err.style.color = "#C8102E";
      err.textContent = e && e.message === "FULL" ? "Sorry, that just got full. Please choose another slot or call the office."
        : e && e.code === "permission-denied" ? "Could not send. It may have just got full, or it is closed. Please call the office."
          : "Could not send: " + (e && e.message ? e.message : e);
    }
  });
  setTimeout(() => main.focus && main.focus({ preventScroll: true }), 50);
  return { close };
}

// =====================================================
// STUDENTS: show the right pop-up when the app opens
// =====================================================
function fits(p, u) {
  if (!u || u.role !== "student") return false;
  const a = p.audience || {};
  if (p.service === "batch" && p.batchId && u.batchId === p.batchId) return false;   // already in it
  if (u.status === "pending") return !!a.pending;
  if (u.status !== "active") return false;
  if (a.active) return true;
  if (a.noBatch && !u.batchId) return true;
  if (a.batches && Array.isArray(p.batchIds) && u.batchId && p.batchIds.includes(u.batchId)) return true;
  return false;
}
function dueNow(p, uid) {
  const t = ymd();
  if (p.active === false) return false;
  if (p.from && p.from > t) return false;
  if (p.until && p.until < t) return false;
  if (p.stopWhenFull && isFull(p)) return false;
  if (sGet("eaPromoS_" + p.id, "s")) return false;               // shown in this visit already
  const last = sGet("eaPromo_" + uid + "_" + p.id);
  if (p.freq === "once") return !last;
  if (p.freq === "daily") return last !== t;
  return true;                                                     // every open
}

let checkedFor = "";
async function checkPopups(user) {
  if (!user || checkedFor === user.uid) return;
  checkedFor = user.uid;
  let u;
  try { u = await loadMe(); } catch (e) { return; }
  if (!u || u.role !== "student" || !["active", "pending"].includes(u.status)) return;

  let promos = [];
  try {
    const snap = await getDocs(query(collection(db, "promos"), where("active", "==", true)));
    snap.forEach(d => promos.push({ id: d.id, ...d.data() }));
  } catch (e) { return; }                                          // rules not published yet
  promos = promos.filter(p => fits(p, u) && dueNow(p, u.uid)).sort((a, b) => ms(b.createdAt) - ms(a.createdAt));
  if (!promos.length) return;

  let asked = new Set();
  try {
    const mine = await getDocs(query(collection(db, "promoRequests"), where("uid", "==", u.uid)));
    mine.forEach(d => asked.add(d.data().promoId));
  } catch (e) { /* ignore */ }
  const p = promos.find(x => !(x.hideBooked !== false && asked.has(x.id)));
  if (!p) return;

  let image = "";
  if (p.design === "poster") {
    try { const s = await getDoc(doc(db, "promoImages", p.id)); if (s.exists()) image = s.data().data || ""; } catch (e) { /* ignore */ }
  }

  // wait for the notice pop-up (and the start screen) to go first
  const started = Date.now();
  const show = () => {
    if (!auth.currentUser || auth.currentUser.uid !== u.uid) return;
    if ($("eaNoticeModal") || document.querySelector(".ea-dialog-overlay, #eaBootSplash")) {
      if (Date.now() - started < 60000) setTimeout(show, 1500);
      return;
    }
    sSet("eaPromoS_" + p.id, "1", "s");
    sSet("eaPromo_" + u.uid + "_" + p.id, ymd());
    view(p, false);
    openPopup(p, {
      image,
      onTap: () => view(p, true),
      onBook: choice => book(p, u, choice)
    });
  };
  setTimeout(show, 1400);
}

// Saw / Tapped numbers for the Admin (one record per person)
async function view(p, tapped) {
  const key = "eaPromoV_" + p.id;
  if (!tapped && sGet(key)) return;
  if (tapped && sGet(key) === "t") return;
  try {
    const f = await raw();
    await f.setDoc(doc(db, "promoViews", p.id + "_" + auth.currentUser.uid), {
      promoId: p.id, uid: auth.currentUser.uid, tapped: !!tapped, at: f.serverTimestamp()
    });
    sSet(key, tapped ? "t" : "1");
  } catch (e) {
    if (!tapped) sSet(key, "1");      // already tapped before (the rules keep "tapped")
  }
}

async function book(p, u, choice) {
  const f = await raw();
  // read the newest seats first
  const fresh = await getDoc(doc(db, "promos", p.id));
  if (!fresh.exists() || fresh.data().active === false) throw new Error("This offer is closed now.");
  const cur = { id: p.id, ...fresh.data() };
  if (seatsLeft(cur, choice.seat) === 0) throw new Error("FULL");
  const slotObj = (cur.slots || []).find(s => s.key === choice.seat);
  const b = f.writeBatch(db);
  b.set(doc(db, "promoRequests", p.id + "_" + u.uid), {
    promoId: p.id,
    uid: u.uid,
    name: clean(u.name || u.email || "Student", 80),
    phone: clean(u.phone, 30),
    userStatus: u.status === "pending" ? "pending" : "active",
    batchName: clean(u.batchName, 80),
    service: cur.service,
    title: clean(cur.title, 120),
    seat: choice.seat,
    slot: clean(slotObj ? slotObj.time : "", 40),
    choice: choice.choice,
    module: choice.module,
    state: "new",
    createdAt: f.serverTimestamp()
  });
  b.update(doc(db, "promos", p.id), { ["taken." + choice.seat]: f.increment(1) });
  await b.commit();
  view(p, true);
}

// =====================================================
// ADMIN: list, results and requests
// =====================================================
async function loadAll() {
  const list = s => { const a = []; s.forEach(d => a.push({ id: d.id, ...d.data() })); return a; };
  const [p, r, v] = await Promise.all([
    getDocs(collection(db, "promos")),
    getDocs(collection(db, "promoRequests")).catch(() => null),
    getDocs(collection(db, "promoViews")).catch(() => null)
  ]);
  return { promos: list(p), reqs: r ? list(r) : [], views: v ? list(v) : [] };
}

async function renderAdmin(filter = "all") {
  showContent();
  const content = $("pageContent");
  content.innerHTML = "";
  const wrap = add(content, "div", null, "padding:5px;max-width:980px;margin:0 auto");
  add(wrap, "div", "MARKETING", "font-size:11px;font-weight:800;letter-spacing:.14em;color:#C8102E");
  const hr = add(wrap, "div", null, "display:flex;justify-content:space-between;align-items:center;gap:10px;flex-wrap:wrap");
  add(hr, "h2", "Pop-ups & offers", "margin:2px 0");
  const newB = button(hr, "+ New pop-up", BTN.replace("12px 14px", "10px 14px"));
  newB.addEventListener("click", () => renderEditor(null));
  add(wrap, "p", "A pop-up opens inside the app for the students you choose: new batch, mock test, partial test, writing evaluation, course or anything else.", MUTED + ";margin:2px 0 10px;line-height:1.5");

  const box = add(wrap, "div", "Loading…", MUTED);
  let D;
  try { D = await loadAll(); } catch (e) {
    box.textContent = e && e.code === "permission-denied"
      ? "Could not load. The new Firestore rules need to be published first."
      : "Could not load: " + e.message;
    return;
  }
  box.textContent = "";
  box.style.cssText = "";
  D.promos.sort((a, b) => ms(b.createdAt) - ms(a.createdAt));
  D.reqs.sort((a, b) => ms(b.createdAt) - ms(a.createdAt));
  window.eaPromoNew = D.reqs.filter(r => r.state === "new").length;
  refreshSideCount();

  // ---------- all pop-ups
  const pc = add(box, "div", null, CARD);
  add(pc, "h3", "All pop-ups", "margin:0 0 4px;font-size:16px");
  if (!D.promos.length) {
    add(pc, "p", "No pop-up yet. Tap “+ New pop-up” to make one.", MUTED);
  }
  D.promos.forEach(p => {
    const row = add(pc, "div", null, "display:flex;gap:10px;align-items:flex-start;padding:12px 0;border-top:1px solid #EEF0F6;flex-wrap:wrap");
    const left = add(row, "div", null, "flex:1;min-width:200px");
    servicePill(left, p.service);
    add(left, "div", p.title || "Pop-up", "font-weight:800;font-size:15px;margin-top:5px");
    const capN = totalCap(p);
    const meta = [
      (p.from ? niceDate(p.from, false) : "Now") + " – " + (p.until ? niceDate(p.until, false) : "no end"),
      (FREQ.find(f => f[0] === p.freq) || FREQ[1])[1].toLowerCase(),
      capN ? totalTaken(p) + " of " + capN + " seats taken" : totalTaken(p) + " booked"
    ];
    add(left, "div", meta.join(" · "), "font-size:12.5px;color:#5A6482;margin-top:2px");
    const right = add(row, "div", null, "text-align:right;display:flex;flex-direction:column;align-items:flex-end;gap:4px");
    pill(right, status(p));
    const pv = D.views.filter(v => v.promoId === p.id);
    const nReq = D.reqs.filter(r => r.promoId === p.id).length;
    add(right, "div", null, "font-size:12.5px").innerHTML = "<b>" + nReq + "</b> " + (nReq === 1 ? "request" : "requests");
    add(right, "div", pv.length + " saw · " + pv.filter(v => v.tapped).length + " tapped", "font-size:11.5px;color:#5A6482");
    const acts = add(row, "div", null, "display:flex;gap:6px;flex-wrap:wrap;width:100%");
    const ed = button(acts, "Edit", GREY_BTN);
    ed.addEventListener("click", () => renderEditor(p));
    const pa = button(acts, p.active === false ? "Resume" : "Pause", GREY_BTN);
    pa.addEventListener("click", async () => {
      pa.disabled = true;
      try { await updateDoc(doc(db, "promos", p.id), { active: p.active === false }); renderAdmin(filter); }
      catch (e) { alert("Could not save: " + e.message); pa.disabled = false; }
    });
    const prv = button(acts, "👁 Preview", GREY_BTN);
    prv.addEventListener("click", async () => {
      let image = "";
      if (p.design === "poster") { try { const s = await getDoc(doc(db, "promoImages", p.id)); if (s.exists()) image = s.data().data || ""; } catch (e) { /* ignore */ } }
      openPopup(p, { preview: true, image });
    });
    const del = button(acts, "Delete", DANGER_BTN);
    del.addEventListener("click", async () => {
      const msg = "Delete this pop-up? Its requests stay in the list.";
      const ok = window.eaConfirm ? await window.eaConfirm(msg) : confirm(msg);
      if (!ok) return;
      try {
        await deleteDoc(doc(db, "promos", p.id));
        if (p.design === "poster") await deleteDoc(doc(db, "promoImages", p.id)).catch(() => {});
        renderAdmin(filter);
      } catch (e) { alert(e.message); }
    });
  });

  // ---------- requests
  const rc = add(box, "div", null, CARD);
  const rh = add(rc, "div", null, "display:flex;justify-content:space-between;align-items:center;gap:8px;flex-wrap:wrap;margin-bottom:4px");
  add(rh, "h3", "Requests", "margin:0;font-size:16px");
  const chips = add(rh, "div", null, "display:flex;gap:5px;flex-wrap:wrap");
  const used = SERVICE_KEYS.filter(s => D.reqs.some(r => r.service === s));
  [["all", "All"], ["new", "New"], ...used.map(s => [s, SERVICES[s].label])].forEach(([v, t]) => {
    const n = v === "all" ? D.reqs.length : v === "new" ? D.reqs.filter(r => r.state === "new").length : D.reqs.filter(r => r.service === v).length;
    const on = v === filter;
    const b = button(chips, t + " (" + n + ")", "border:1px solid " + (on ? NAVY : "#DDE1F2") + ";background:" + (on ? NAVY : "#fff") +
      ";color:" + (on ? "#fff" : "#17233B") + ";border-radius:999px;padding:6px 11px;font-weight:600;font-size:12.5px");
    b.addEventListener("click", () => renderAdmin(v));
  });
  const shown = D.reqs.filter(r => filter === "all" ? true : filter === "new" ? r.state === "new" : r.service === filter);
  if (!shown.length) add(rc, "p", D.reqs.length ? "Nothing here." : "No requests yet. They come here when a student taps the pop-up's button.", MUTED);

  const promoById = Object.fromEntries(D.promos.map(p => [p.id, p]));
  shown.forEach(r => {
    const p = promoById[r.promoId];
    const row = add(rc, "div", null, "padding:11px 0;border-top:1px solid #EEF0F6");
    const top = add(row, "div", null, "display:flex;justify-content:space-between;align-items:flex-start;gap:8px");
    const who = add(top, "div", null, "min-width:0");
    add(who, "b", r.name || "Student", "font-size:14.5px");
    if (r.userStatus === "pending") add(who, "span", " · waiting approval", "font-size:12px;color:#8A5A00;font-weight:700");
    else if (r.batchName) add(who, "span", " · " + r.batchName, "font-size:12px;color:#5A6482");
    pill(top, REQ_STATE[r.state] || REQ_STATE.new);
    const detail = [(SERVICES[r.service] || SERVICES.other).label, r.title];
    if (r.choice === "full") detail.push("Full mock");
    if (r.choice === "partial") detail.push("Partial · " + (MODULE[r.module] || r.module));
    if (r.slot) detail.push(r.slot);
    add(row, "div", detail.filter(Boolean).join(" · "), "font-size:12.5px;color:#3A4366;margin-top:2px");
    add(row, "div", (r.phone ? "📞 " + r.phone + " · " : "") + dayTime(ms(r.createdAt)), "font-size:12px;color:#5A6482;margin-top:1px");

    const acts = add(row, "div", null, "display:flex;gap:6px;flex-wrap:wrap;margin-top:8px");
    if (r.phone) {
      const c = button(acts, "Call", BTN.replace("12px 14px", "8px 14px").replace("font-size:14px", "font-size:13px"));
      c.addEventListener("click", () => {
        location.href = callUrl(r.phone);
        if (r.state === "new") updateDoc(doc(db, "promoRequests", r.id), { state: "called" }).catch(() => {});
      });
    }
    const open = r.state === "new" || r.state === "called";
    if (open && r.service === "batch" && p && p.batchId) {
      const ab = button(acts, r.userStatus === "pending" ? "Approve & add to batch" : "Add to batch", GREY_BTN);
      ab.addEventListener("click", () => addToBatch(r, p, ab, filter));
    }
    if (r.state === "new") {
      const cb = button(acts, "Mark called", GREY_BTN);
      cb.addEventListener("click", () => setState(r, { state: "called" }, cb, filter));
    }
    if (open) {
      const db2 = button(acts, "Done", GREY_BTN);
      db2.addEventListener("click", () => setState(r, { state: "done" }, db2, filter));
      const dc = button(acts, "Decline", DANGER_BTN);
      dc.addEventListener("click", async () => {
        const ok = window.eaConfirm ? await window.eaConfirm("Decline this request? Its seat becomes free again.") : confirm("Decline this request?");
        if (ok) setState(r, { state: "declined" }, dc, filter, true);
      });
    } else {
      const del = button(acts, "Delete", DANGER_BTN);
      del.addEventListener("click", async () => {
        const ok = window.eaConfirm ? await window.eaConfirm("Delete this request for good?") : confirm("Delete this request for good?");
        if (!ok) return;
        try { await deleteDoc(doc(db, "promoRequests", r.id)); renderAdmin(filter); } catch (e) { alert(e.message); }
      });
    }
  });
}

async function freeSeat(r) {
  const s = await getDoc(doc(db, "promos", r.promoId));
  if (!s.exists()) return;
  const n = ((s.data().taken || {})[r.seat] || 0);
  await updateDoc(doc(db, "promos", r.promoId), { ["taken." + r.seat]: Math.max(0, n - 1) });
}

async function setState(r, data, btn, filter, free) {
  btn.disabled = true;
  try {
    await updateDoc(doc(db, "promoRequests", r.id), { ...data, updatedAt: serverTimestamp() });
    if (free) await freeSeat(r);
    renderAdmin(filter);
  } catch (e) { alert("Could not save: " + e.message); btn.disabled = false; }
}

async function addToBatch(r, p, btn, filter) {
  let batch = null;
  try { const b = await getDoc(doc(db, "batches", p.batchId)); if (b.exists()) batch = { id: b.id, ...b.data() }; } catch (e) { /* ignore */ }
  if (!batch) { alert("The batch of this pop-up was not found."); return; }
  const msg = (r.userStatus === "pending" ? "Approve " : "Add ") + (r.name || "this student") + (r.userStatus === "pending" ? " and add to " : " to ") + batch.name + "?";
  const ok = window.eaConfirm ? await window.eaConfirm(msg) : confirm(msg);
  if (!ok) return;
  btn.disabled = true;
  try {
    const u = await getDoc(doc(db, "users", r.uid));
    if (!u.exists()) throw new Error("This student's account was not found.");
    const data = { batchId: batch.id, batchName: batch.name };
    if (u.data().status === "pending") { data.status = "active"; data.statusChangedAt = serverTimestamp(); }
    await updateDoc(doc(db, "users", r.uid), data);
    await updateDoc(doc(db, "promoRequests", r.id), { state: "done", updatedAt: serverTimestamp() });
    renderAdmin(filter);
  } catch (e) { alert("Could not save: " + e.message); btn.disabled = false; }
}

// red count beside the side-menu item (admin-home.js draws the menu)
function refreshSideCount() {
  document.querySelectorAll('#eamSide [data-page="adminPromos"]').forEach(b => {
    let n = b.querySelector(".ea-pm-count");
    const count = window.eaPromoNew || 0;
    if (!count) { if (n) n.remove(); return; }
    if (!n) {
      n = add(b, "span", "", "margin-left:auto;background:#C8102E;color:#fff;border-radius:999px;font-size:11px;font-weight:800;padding:1px 7px;flex:none");
      n.className = "ea-pm-count";
    }
    n.textContent = String(count);
  });
}
window.eaPromoSideCount = refreshSideCount;

// =====================================================
// ADMIN: make / edit a pop-up
// =====================================================
async function shrinkImage(file) {
  if (!/^image\/(jpeg|png|webp)$/.test(file.type)) throw new Error("Please choose a JPG or PNG picture.");
  const url = await new Promise((ok, bad) => { const r = new FileReader(); r.onload = () => ok(r.result); r.onerror = bad; r.readAsDataURL(file); });
  const img = await new Promise((ok, bad) => { const i = new Image(); i.onload = () => ok(i); i.onerror = () => bad(new Error("This picture could not be opened.")); i.src = url; });
  let side = 1200, q = 0.85, out = "";
  for (let i = 0; i < 6; i++) {
    const k = Math.min(1, side / Math.max(img.width, img.height));
    const c = document.createElement("canvas");
    c.width = Math.round(img.width * k);
    c.height = Math.round(img.height * k);
    const g = c.getContext("2d");
    g.fillStyle = "#fff";
    g.fillRect(0, 0, c.width, c.height);
    g.drawImage(img, 0, 0, c.width, c.height);
    out = c.toDataURL("image/jpeg", q);
    if (out.length <= 700000) return out;
    side = Math.round(side * 0.82);
    q = Math.max(0.6, q - 0.07);
  }
  if (out.length <= 900000) return out;
  throw new Error("This picture is too big. Please choose a smaller one.");
}

async function renderEditor(edit) {
  showContent();
  const content = $("pageContent");
  content.innerHTML = "";
  const wrap = add(content, "div", null, "padding:5px;max-width:640px;margin:0 auto");
  const back = button(wrap, "‹ Pop-ups & offers", "border:0;background:none;color:#283593;font-weight:bold;font-size:14px;padding:4px 0;margin-bottom:6px");
  back.addEventListener("click", () => renderAdmin());
  add(wrap, "div", "MARKETING", "font-size:11px;font-weight:800;letter-spacing:.14em;color:#C8102E");
  add(wrap, "h2", edit ? "Edit pop-up" : "New pop-up", "margin:2px 0");
  add(wrap, "p", "Promote any service inside the app.", MUTED + ";margin:0 0 6px");

  let batches = [];
  try {
    const s = await getDocs(collection(db, "batches"));
    s.forEach(d => { const b = d.data(); if (b.status !== "inactive" && b.status !== "completed") batches.push({ id: d.id, ...b }); });
    batches.sort((a, b) => String(a.name).localeCompare(String(b.name)));
  } catch (e) { /* ignore */ }
  const defPhone = await officePhone(null);

  const P = edit ? JSON.parse(JSON.stringify(edit)) : {
    service: "batch", design: "card", mainButton: "book", freq: "daily", hideBooked: true, stopWhenFull: true, notify: false,
    audience: { active: false, pending: true, noBatch: true, batches: false }, batchIds: [], slots: [{ key: "s0", time: "", seats: 0 }],
    from: ymd(), phone: defPhone
  };
  if (!P.slots || !P.slots.length) P.slots = [{ key: "s0", time: "", seats: 0 }];
  P.audience = P.audience || {};
  let image = "";
  let imageChanged = false;
  if (edit && edit.design === "poster") {
    try { const s = await getDoc(doc(db, "promoImages", edit.id)); if (s.exists()) image = s.data().data || ""; } catch (e) { /* ignore */ }
  }

  // ---------- service
  const sc = add(wrap, "div", null, CARD);
  add(sc, "b", "What is it for?", "font-size:15px");
  const sChips = add(sc, "div", null, "display:flex;flex-wrap:wrap;gap:6px;margin:8px 0 4px");
  const sBtns = {};
  SERVICE_KEYS.forEach(k => {
    const b = button(sChips, SERVICES[k].label, "border:1px solid #DDE1F2;border-radius:999px;padding:8px 12px;font-size:13px;font-weight:600");
    b.addEventListener("click", () => { if (edit && totalTaken(P) && SLOTTED(k) !== SLOTTED(P.service)) { alert("This pop-up already has bookings, so it cannot change to this service."); return; } P.service = k; draw(); });
    sBtns[k] = b;
  });
  add(sc, "div", "The fields below change with the service you pick.", "font-size:11.5px;color:#5A6482");

  // ---------- details
  const dc = add(wrap, "div", null, CARD);
  const lab = (parent, t) => add(parent, "label", t, LABEL);
  const inp = (parent, type, val, ph, max = 120) => {
    const i = document.createElement(type === "textarea" ? "textarea" : "input");
    if (type !== "textarea") i.type = type; else i.rows = 3;
    i.value = val == null ? "" : val;
    if (ph) i.placeholder = ph;
    if (type !== "date" && type !== "number") i.maxLength = max;
    i.style.cssText = INPUT;
    parent.appendChild(i);
    return i;
  };
  const seg = (parent, opts, get, set) => {
    const s = add(parent, "div", null, "display:flex;border:1px solid #D7DCEA;border-radius:10px;overflow:hidden");
    const bs = opts.map(([v, t]) => {
      const b = button(s, t, "flex:1;border:0;padding:9px 4px;font-weight:600;font-size:13px");
      b.addEventListener("click", () => { set(v); draw(); });
      b.dataset.v = v;
      return b;
    });
    s.paint = () => bs.forEach(b => { const on = b.dataset.v === get(); b.style.background = on ? NAVY : "#fff"; b.style.color = on ? "#fff" : NAVY; });
    return s;
  };
  const tick = (parent, text, get, set) => {
    const row = add(parent, "label", null, "display:flex;align-items:center;gap:10px;padding:9px 11px;background:#F5F7FB;border-radius:10px;margin:6px 0;font-size:13.5px;cursor:pointer");
    const c = document.createElement("input");
    c.type = "checkbox";
    c.checked = !!get();
    c.style.cssText = "width:19px;height:19px;margin:0;flex:none;accent-color:" + NAVY;
    c.addEventListener("change", () => { set(c.checked); draw(); });
    row.appendChild(c);
    add(row, "span", text);
    return row;
  };

  lab(dc, "Design");
  const dSeg = seg(dc, [["card", "Text card"], ["poster", "My poster picture"]], () => P.design, v => { P.design = v; });
  const posterBox = add(dc, "div", null, "margin-top:8px");
  const file = document.createElement("input");
  file.type = "file";
  file.accept = "image/jpeg,image/png,image/webp";
  file.style.cssText = "font-size:13px;margin:4px 0";
  posterBox.appendChild(file);
  const thumb = add(posterBox, "img", null, "display:none;max-width:160px;max-height:200px;border-radius:10px;border:1px solid #E3E6F3;margin-top:6px");
  const fileMsg = add(posterBox, "div", "A JPG or PNG poster. It shows at the top of the pop-up.", "font-size:11.5px;color:#5A6482");
  file.addEventListener("change", async () => {
    if (!file.files[0]) return;
    fileMsg.textContent = "Getting the picture ready…";
    try { image = await shrinkImage(file.files[0]); imageChanged = true; fileMsg.textContent = "Ready."; }
    catch (e) { fileMsg.textContent = e.message; fileMsg.style.color = "#C8102E"; }
    draw();
  });

  const batchRow = add(dc, "div");
  lab(batchRow, "Link to batch (optional)");
  const bSel = document.createElement("select");
  bSel.style.cssText = INPUT;
  add(bSel, "option", "— No batch —").value = "";
  batches.forEach(b => { const o = add(bSel, "option", b.name); o.value = b.id; });
  bSel.value = P.batchId || "";
  batchRow.appendChild(bSel);
  add(batchRow, "div", "With a batch, “Add to batch” works from the requests list, and its students don't see the pop-up.", "font-size:11.5px;color:#5A6482;margin-top:4px");

  lab(dc, "Heading");
  const title = inp(dc, "text", P.title, "", 80);
  lab(dc, "Second line (optional, in gold)");
  const subtitle = inp(dc, "text", P.subtitle, "", 60);

  const dateRow = add(dc, "div", null, "display:flex;gap:8px");
  const dW = add(dateRow, "div", null, "flex:1");
  const dateLab = lab(dW, "Date");
  const date = inp(dW, "date", P.date, "");
  const tW = add(dateRow, "div", null, "flex:1");
  lab(tW, "Time");
  const time = inp(tW, "text", P.time, "7–9 PM · Sat–Thu", 40);

  const durRow = add(dc, "div", null, "display:flex;gap:8px");
  const uW = add(durRow, "div", null, "flex:1");
  lab(uW, "Length");
  const duration = inp(uW, "text", P.duration, "3 months", 40);
  const seW = add(durRow, "div", null, "flex:1");
  const seatsLab = lab(seW, "Seats (0 = no limit)");
  const seats = inp(seW, "number", (P.cap || {}).all || 0, "");
  seats.min = "0"; seats.max = "999";

  const placeRow = add(dc, "div");
  lab(placeRow, "Where (optional)");
  const place = inp(placeRow, "text", P.place, "At the centre", 40);

  const slotBox = add(dc, "div");
  lab(slotBox, "Time slots and seats (0 = no limit)");
  const slotList = add(slotBox, "div");
  const addSlot = button(slotBox, "+ Add slot", "border:0;background:none;color:#283593;font-weight:700;font-size:13px;padding:6px 0");
  addSlot.addEventListener("click", () => {
    syncSlots();
    const usedK = new Set(P.slots.map(s => s.key));
    let i = 0; while (usedK.has("s" + i)) i++;
    if (i > 9 || P.slots.length >= 8) { alert("8 slots at most."); return; }
    P.slots.push({ key: "s" + i, time: "", seats: 0 });
    drawSlots();
  });
  const partialRow = add(slotBox, "div");
  tick(partialRow, "Students may choose a partial test (one module)", () => P.allowPartial, v => { P.allowPartial = v; });

  const writeRow = add(dc, "div", null, "display:flex;gap:8px");
  const wkW = add(writeRow, "div", null, "flex:1");
  lab(wkW, "Tasks");
  const tasks = inp(wkW, "text", P.tasks, "Task 1 & Task 2", 40);
  const taW = add(writeRow, "div", null, "flex:1");
  lab(taW, "Result in");
  const turnaround = inp(taW, "text", P.turnaround, "48 hrs", 30);

  const feeRow = add(dc, "div", null, "display:flex;gap:8px");
  const fW = add(feeRow, "div", null, "flex:1");
  lab(fW, "Fee shown");
  const fee = inp(fW, "text", P.fee, "BDT …", 40);
  const oW = add(feeRow, "div", null, "flex:1");
  lab(oW, "Offer (optional)");
  const offer = inp(oW, "text", P.offer, "Early-bird until 31 Dec", 80);

  lab(dc, "Details (optional)");
  const message = inp(dc, "textarea", P.message, "Small group, weekly mock test, band 7+ plan.", 600);

  lab(dc, "Main button");
  const mSeg = seg(dc, [["book", "Book / Request"], ["call", "Call office"], ["whatsapp", "WhatsApp"]], () => P.mainButton, v => { P.mainButton = v; });
  add(dc, "div", "“Book” sends a request to the requests list and takes one seat.", "font-size:11.5px;color:#5A6482;margin-top:4px");
  lab(dc, "Office phone (for Call and WhatsApp)");
  const phone = inp(dc, "tel", P.phone || defPhone, "01…", 30);

  // ---------- who
  const wc = add(wrap, "div", null, CARD);
  add(wc, "b", "Who sees it", "font-size:15px");
  add(wc, "div", "Teachers and office staff never see it.", "font-size:11.5px;color:#5A6482;margin:2px 0 4px");
  tick(wc, "All active students", () => P.audience.active, v => { P.audience.active = v; });
  tick(wc, "New sign-ups waiting for approval", () => P.audience.pending, v => { P.audience.pending = v; });
  tick(wc, "Students without a batch", () => P.audience.noBatch, v => { P.audience.noBatch = v; });
  tick(wc, "Students of chosen batches", () => P.audience.batches, v => { P.audience.batches = v; });
  const bList = add(wc, "div", null, "display:flex;flex-wrap:wrap;gap:6px;margin:4px 0 6px 30px");
  batches.forEach(b => {
    const l = add(bList, "label", null, "display:flex;align-items:center;gap:6px;padding:6px 10px;border-radius:16px;background:#fff;border:1px solid #E1E6EF;font-size:12.5px;font-weight:600");
    const c = document.createElement("input");
    c.type = "checkbox";
    c.checked = (P.batchIds || []).includes(b.id);
    c.style.cssText = "margin:0;width:auto";
    c.addEventListener("change", () => {
      P.batchIds = (P.batchIds || []).filter(x => x !== b.id);
      if (c.checked) P.batchIds.push(b.id);
    });
    l.prepend(c);
    add(l, "span", b.name);
  });
  tick(wc, "Hide from students who already sent a request", () => P.hideBooked !== false, v => { P.hideBooked = v; });

  // ---------- when
  const whc = add(wrap, "div", null, CARD);
  add(whc, "b", "When", "font-size:15px");
  const whRow = add(whc, "div", null, "display:flex;gap:8px");
  const frW = add(whRow, "div", null, "flex:1");
  lab(frW, "Show from");
  const from = inp(frW, "date", P.from, "");
  const unW = add(whRow, "div", null, "flex:1");
  lab(unW, "Show until");
  const until = inp(unW, "date", P.until, "");
  lab(whc, "How often");
  const fSeg = seg(whc, FREQ, () => P.freq, v => { P.freq = v; });
  add(whc, "div", "Once a day = the first time they open the app each day.", "font-size:11.5px;color:#5A6482;margin-top:4px");
  tick(whc, "Stop showing when all seats are full", () => P.stopWhenFull, v => { P.stopWhenFull = v; });
  tick(whc, "Also send a phone notification", () => P.notify, v => { P.notify = v; });
  add(whc, "div", "Sent once, on the “Show from” day, by the notification job of the main app.", "font-size:11.5px;color:#5A6482;margin:0 0 0 30px");

  const prev = button(wrap, "👁 Preview", GREY_BTN.replace("9px 12px", "12px") + ";width:100%;margin-top:6px");
  const save = button(wrap, edit ? "Save changes" : "Publish pop-up", BTN + ";width:100%;margin-top:8px");
  const note = add(wrap, "p", "", "font-size:13px;margin:8px 0 20px");

  function syncSlots() {
    slotList.querySelectorAll("[data-key]").forEach(r => {
      const s = P.slots.find(x => x.key === r.dataset.key);
      if (!s) return;
      s.time = clean(r.querySelector(".t").value, 40);
      s.seats = Math.max(0, Math.min(999, parseInt(r.querySelector(".n").value, 10) || 0));
    });
  }
  function drawSlots() {
    slotList.innerHTML = "";
    P.slots.forEach(s => {
      const r = add(slotList, "div", null, "display:flex;gap:6px;margin:5px 0;align-items:center");
      r.dataset.key = s.key;
      const t = inp(r, "text", s.time, "9:00 AM", 40);
      t.className = "t";
      t.style.flex = "2";
      const n = inp(r, "number", s.seats || 0, "");
      n.className = "n";
      n.min = "0";
      n.style.flex = "1";
      const booked = (P.taken || {})[s.key] || 0;
      if (booked) add(r, "span", booked + " booked", "font-size:11px;color:#5A6482;flex:none");
      const x = button(r, "✕", "flex:none;width:40px;height:42px;border:1px solid #D9DEEE;border-radius:10px;background:#fff;color:#5A6482");
      x.setAttribute("aria-label", "Remove slot");
      x.addEventListener("click", () => {
        syncSlots();
        if (booked) { alert("This slot already has bookings."); return; }
        if (P.slots.length === 1) { alert("Keep at least one slot."); return; }
        P.slots = P.slots.filter(o => o.key !== s.key);
        drawSlots();
      });
    });
  }
  drawSlots();

  function draw() {
    const k = P.service;
    Object.entries(sBtns).forEach(([v, b]) => {
      const on = v === k;
      b.style.background = on ? NAVY : "#F1F3FA";
      b.style.color = on ? "#fff" : "#17233B";
      b.style.borderColor = on ? NAVY : "#F1F3FA";
    });
    [dSeg, mSeg, fSeg].forEach(s => s.paint());
    mSeg.querySelector('[data-v="book"]').textContent = SERVICES[k].btn;
    posterBox.style.display = P.design === "poster" ? "" : "none";
    thumb.style.display = P.design === "poster" && image ? "" : "none";
    if (image) thumb.src = image;
    batchRow.style.display = k === "batch" ? "" : "none";
    dateRow.style.display = k === "writing" ? "none" : "flex";
    dateLab.textContent = k === "batch" || k === "course" ? "Start date" : SLOTTED(k) ? "Test date" : "Date (optional)";
    tW.style.display = SLOTTED(k) ? "none" : "";
    durRow.style.display = k === "batch" || k === "course" || k === "writing" || k === "other" ? "flex" : "none";
    uW.style.display = k === "batch" || k === "course" ? "" : "none";
    seatsLab.textContent = k === "writing" ? "Limit (0 = no limit)" : "Seats (0 = no limit)";
    placeRow.style.display = SLOTTED(k) ? "" : "none";
    slotBox.style.display = SLOTTED(k) ? "" : "none";
    partialRow.style.display = k === "mock" ? "" : "none";
    writeRow.style.display = k === "writing" ? "flex" : "none";
    title.placeholder = SERVICES[k].title;
    bList.style.display = P.audience.batches ? "flex" : "none";
  }
  draw();

  function collect() {
    syncSlots();
    const k = P.service;
    const d = {
      service: k,
      design: P.design,
      title: clean(title.value, 80) || SERVICES[k].title,
      subtitle: clean(subtitle.value, 60),
      message: clean(message.value, 600),
      fee: clean(fee.value, 40),
      offer: clean(offer.value, 80),
      phone: clean(phone.value, 30),
      mainButton: P.mainButton,
      date: k === "writing" ? "" : (date.value || ""),
      time: SLOTTED(k) || k === "writing" ? "" : clean(time.value, 40),
      duration: k === "batch" || k === "course" ? clean(duration.value, 40) : "",
      place: SLOTTED(k) ? clean(place.value, 40) : "",
      tasks: k === "writing" ? clean(tasks.value, 40) : "",
      turnaround: k === "writing" ? clean(turnaround.value, 30) : "",
      batchId: k === "batch" ? bSel.value : "",
      batchName: k === "batch" && bSel.value ? clean((batches.find(b => b.id === bSel.value) || {}).name, 80) : "",
      allowPartial: k === "mock" ? !!P.allowPartial : false,
      slots: SLOTTED(k) ? P.slots.map(s => ({ key: s.key, time: s.time, seats: s.seats })) : [],
      audience: { active: !!P.audience.active, pending: !!P.audience.pending, noBatch: !!P.audience.noBatch, batches: !!P.audience.batches },
      batchIds: P.audience.batches ? (P.batchIds || []).slice(0, 30) : [],
      hideBooked: P.hideBooked !== false,
      from: from.value || ymd(),
      until: until.value || "",
      freq: P.freq || "daily",
      stopWhenFull: !!P.stopWhenFull,
      notify: !!P.notify
    };
    const cap = {};
    if (SLOTTED(k)) d.slots.forEach(s => { cap[s.key] = s.seats || 0; });
    else cap.all = Math.max(0, Math.min(999, parseInt(seats.value, 10) || 0));
    d.cap = cap;
    return d;
  }
  function check(d) {
    if (SLOTTED(d.service) && !d.slots.some(s => s.time)) return "Write at least one time slot.";
    if (SLOTTED(d.service) && !d.date) return "Choose the test date.";
    if (d.until && d.until < d.from) return "“Show until” is before “Show from”.";
    if (!d.audience.active && !d.audience.pending && !d.audience.noBatch && !d.audience.batches) return "Choose who should see it.";
    if (d.audience.batches && !d.batchIds.length && !d.audience.active && !d.audience.pending && !d.audience.noBatch) return "Choose at least one batch.";
    if (d.design === "poster" && !image) return "Choose the poster picture.";
    if (d.mainButton !== "book" && !d.phone) return "Write the office phone for the Call / WhatsApp button.";
    return "";
  }

  prev.addEventListener("click", () => {
    const d = collect();
    openPopup({ ...d, taken: (edit && edit.taken) || {} }, { preview: true, image: d.design === "poster" ? image : "" });
  });

  save.addEventListener("click", async () => {
    const d = collect();
    note.style.color = "#C8102E";
    const bad = check(d);
    if (bad) { note.textContent = bad; return; }
    save.disabled = true;
    save.textContent = "Saving…";
    note.textContent = "";
    try {
      const ref = edit ? doc(db, "promos", edit.id) : doc(collection(db, "promos"));
      if (d.design === "poster" && imageChanged) {
        await setDoc(doc(db, "promoImages", ref.id), { data: image, updatedAt: serverTimestamp() });
      }
      if (edit) {
        if (edit.notify && edit.notified) d.notified = true;        // sent already; a second time would be too much
        await updateDoc(ref, { ...d, updatedAt: serverTimestamp() });
      } else {
        await setDoc(ref, {
          ...d, active: true, taken: {}, notified: false,
          createdBy: auth.currentUser.uid, createdAt: serverTimestamp()
        });
      }
      if (d.design !== "poster" && edit && edit.design === "poster") await deleteDoc(doc(db, "promoImages", ref.id)).catch(() => {});
      renderAdmin();
    } catch (e) {
      note.textContent = e && e.code === "permission-denied"
        ? "Could not save. The new Firestore rules need to be published first."
        : "Could not save: " + (e && e.message ? e.message : e);
      save.disabled = false;
      save.textContent = edit ? "Save changes" : "Publish pop-up";
    }
  });
}

// =====================================================
// START
// =====================================================
function addAdminButton() {
  const anchor = document.querySelector('#adminDashboard [data-page="adminTestResults"]');
  if (anchor && !document.querySelector('#adminDashboard [data-page="adminPromos"]')) {
    const b = document.createElement("button");
    b.className = "tool-item";
    b.dataset.page = "adminPromos";
    b.innerHTML = "<span>Pop-ups &amp; offers</span> ›";
    anchor.before(b);
  }
}

{
  addAdminButton();
  onAuthStateChanged(auth, async user => {
    me = null;
    if (!user) { checkedFor = ""; return; }
    addAdminButton();
    try { await loadMe(); } catch (e) { return; }
    if (me && me.role === "admin" && me.status === "active") {
      // red count of new requests in the side menu
      getDocs(query(collection(db, "promoRequests"), where("state", "==", "new")))
        .then(s => { window.eaPromoNew = s.size; refreshSideCount(); })
        .catch(() => {});
      return;
    }
    checkPopups(user);
  });

  document.addEventListener("click", event => {
    const b = event.target.closest("[data-page]");
    if (!b || b.dataset.page !== "adminPromos") return;
    if (!me || me.role !== "admin" || me.status !== "active") return;
    event.preventDefault();
    event.stopImmediatePropagation();
    renderAdmin("all");
  }, true);
}

window.eaOpenPromo = (p, opts) => openPopup(p, opts || { preview: true });
