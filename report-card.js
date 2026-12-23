// =====================================================
// REPORT CARD
// One A4 page per student: bands, attendance, homework,
// mock tests and teacher remarks. "Download PDF" uses the
// phone's print → Save as PDF.
//
// Opened from:
//   - the student's Profile page ("My report card")
//   - a student's page for the teacher and the admin
// window.eaOpenReport(student, { role, back })
// =====================================================

import { db, doc, getDoc, getDocs, collection, query, where } from "./firebase.js";
import { buildSchedule, loadHolidays, holidaysOf } from "./classes.js";

const $ = id => document.getElementById(id);
const SK = [["listening", "Listening"], ["reading", "Reading"], ["writing", "Writing"], ["speaking", "Speaking"]];
const COURSE = { academic: "IELTS Academic", general: "IELTS General Training", spoken: "Spoken English", mixed: "IELTS (AC + GT)" };

function ms(v) {
  if (!v) return 0;
  if (typeof v.toMillis === "function") return v.toMillis();
  if (v.seconds) return v.seconds * 1000;
  const t = new Date(v).getTime();
  return isNaN(t) ? 0 : t;
}
const f1 = b => b == null || isNaN(b) ? "–" : Number(b).toFixed(1);
const day = t => t ? new Date(t).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" }) : "–";
function esc(s) {
  return String(s == null ? "" : s).replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
}
const round = v => Math.round(v * 2) / 2;

// =====================================
// DATA
// =====================================

async function gather(st, role) {
  const teacherView = role === "teacher";
  const out = { st, batch: null, course: "academic", prog: null, att: null, hw: null, remarks: [] };

  if (st.batchId) {
    try { const b = await getDoc(doc(db, "batches", st.batchId)); if (b.exists()) out.batch = { id: b.id, ...b.data() }; } catch (e) { /* ignore */ }
  }
  const m = st.ieltsModule && st.ieltsModule !== "mixed" ? st.ieltsModule : (out.batch && out.batch.ieltsModule) || "academic";
  out.course = m === "spoken" || m === "general" ? m : "academic";

  // bands (same maths as the Profile page)
  if (typeof window.eaProgressOf === "function") {
    try { out.prog = await window.eaProgressOf(st.uid, out.course, teacherView ? st.batchId : null); } catch (e) { out.prog = null; }
  }

  const byStudent = name => teacherView && st.batchId
    ? query(collection(db, name), where("studentId", "==", st.uid), where("batchId", "==", st.batchId))
    : query(collection(db, name), where("studentId", "==", st.uid));
  const list = s => { const a = []; if (s) s.forEach(d => a.push({ id: d.id, ...d.data() })); return a; };

  const [attS, chS, asgS, subS, prS, mkS] = await Promise.all([
    getDocs(query(collection(db, "classAttendance"), where("uid", "==", st.uid))).catch(() => null),
    st.batchId ? getDocs(query(collection(db, "classChanges"), where("batchId", "==", st.batchId))).catch(() => null) : null,
    st.batchId ? getDocs(query(collection(db, "assignments"), where("batchId", "==", st.batchId))).catch(() => null) : null,
    getDocs(byStudent("submissions")).catch(() => null),
    getDocs(byStudent("practiceAttempts")).catch(() => null),
    getDocs(byStudent("mockResults")).catch(() => null)
  ]);

  // attendance in the current batch
  const att = list(attS).filter(a => !st.batchId || a.batchId === st.batchId);
  const present = new Set(att.filter(a => a.present !== false).map(a => a.date));
  const sched = out.batch ? buildSchedule(out.batch, list(chS).concat(holidaysOf(st.batchId, await loadHolidays()))) : null;
  const late = new Set(att.filter(a => a.present !== false && a.late === true).map(a => a.date));
  out.att = { present: present.size, late: late.size, held: sched ? sched.done : null, total: sched ? sched.total : null };

  // homework
  const asg = list(asgS);
  const subs = list(subS).filter(s => !st.batchId || !s.batchId || s.batchId === st.batchId);
  const scored = subs.filter(s => s.status === "reviewed" && typeof s.score === "number");
  out.hw = {
    given: asg.length, done: subs.length, reviewed: subs.filter(s => s.status === "reviewed").length,
    avg: scored.length ? scored.reduce((a, s) => a + s.score, 0) / scored.length : null
  };

  // teacher remarks: newest feedback from homework, practice and mock tests
  const rm = [];
  subs.forEach(s => { if (s.feedback) rm.push({ t: ms(s.reviewedAt) || ms(s.updatedAt) || ms(s.submittedAt), what: "Homework · " + (s.assignmentTitle || ""), text: s.feedback, score: s.score }); });
  list(prS).forEach(a => {
    const txt = a.feedback || a.teacherFeedback;
    if (txt) rm.push({ t: ms(a.reviewedAt) || ms(a.updatedAt) || ms(a.submittedAt), what: (a.skill ? a.skill[0].toUpperCase() + a.skill.slice(1) : "Practice") + " · " + (a.practiceTitle || ""), text: txt, score: a.score });
  });
  list(mkS).forEach(r => {
    [["writingFeedback", "Mock Writing"], ["speakingFeedback", "Mock Speaking"], ["feedback", "Mock test"]].forEach(([k, n]) => {
      if (r[k]) rm.push({ t: ms(r.scoredAt) || ms(r.updatedAt) || ms(r.createdAt), what: n + " · " + (r.sessionTitle || ""), text: r[k] });
    });
  });
  out.remarks = rm.filter(r => String(r.text).trim()).sort((a, b) => b.t - a.t).slice(0, 4);
  return out;
}

// =====================================
// PAGE
// =====================================

const CSS = `
.rc-wrap{position:fixed;inset:0;z-index:9500;background:#E9EBF3;overflow:auto;-webkit-overflow-scrolling:touch}
.rc-bar{position:sticky;top:0;z-index:2;display:flex;gap:8px;align-items:center;padding:10px 14px;background:#1A2270;box-shadow:0 4px 14px rgba(0,0,0,.18)}
.rc-bar button{border:0;border-radius:12px;padding:11px 14px;font-weight:800;font-size:14px;cursor:pointer}
.rc-bar .rc-back{background:rgba(255,255,255,.14);color:#fff}
.rc-bar .rc-pdf{margin-left:auto;background:#C8102E;color:#fff;box-shadow:0 6px 16px rgba(200,16,46,.35)}
.rc-hint{max-width:794px;margin:10px auto 0;padding:0 14px;font-size:12px;color:#5A6482}
.rc-page{box-sizing:border-box;width:100%;max-width:794px;margin:12px auto 40px;background:#fff;color:#10173A;padding:28px 26px;
  border-radius:6px;box-shadow:0 10px 30px rgba(26,34,112,.12);font:14px/1.45 system-ui,-apple-system,"Segoe UI",Roboto,sans-serif}
.rc-page *{box-sizing:border-box}
.rc-top{display:flex;justify-content:space-between;align-items:center;gap:14px;padding-bottom:14px;border-bottom:3px solid #C8102E}
.rc-top img{height:58px;width:auto}
.rc-top .rc-tt{text-align:right}
.rc-top h1{margin:0;font-size:20px;letter-spacing:.3px;color:#1A2270}
.rc-top small{display:block;color:#5A6482;font-size:12px;margin-top:2px}
.rc-st{display:flex;gap:14px;align-items:center;margin:16px 0 6px}
.rc-av{width:62px;height:62px;border-radius:50%;flex:none;display:grid;place-items:center;font-size:24px;font-weight:800;color:#fff;
  background:#283593 center/cover no-repeat;-webkit-print-color-adjust:exact;print-color-adjust:exact}
.rc-st h2{margin:0;font-size:21px}
.rc-st p{margin:2px 0 0;color:#5A6482;font-size:12.5px;word-break:break-word}
.rc-facts{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:8px;margin:12px 0 4px}
.rc-facts div{background:#F5F6FB;border-radius:10px;padding:8px 10px;min-width:0}
.rc-facts small{display:block;font-size:10.5px;font-weight:800;letter-spacing:.5px;text-transform:uppercase;color:#5A6482}
.rc-facts b{display:block;font-size:13.5px;overflow-wrap:anywhere}
.rc-h{margin:20px 0 10px;font-size:12px;font-weight:900;letter-spacing:1.4px;text-transform:uppercase;color:#C8102E;display:flex;align-items:center;gap:10px}
.rc-h::after{content:"";flex:1;height:1px;background:#E5E8F2}
.rc-bands{display:grid;grid-template-columns:150px 1fr;gap:12px;align-items:stretch}
.rc-overall{border-radius:14px;background:#1A2270;color:#fff;padding:14px;display:flex;flex-direction:column;justify-content:center;text-align:center;
  -webkit-print-color-adjust:exact;print-color-adjust:exact}
.rc-overall b{font-size:44px;line-height:1}
.rc-overall small{font-size:11px;letter-spacing:.6px;text-transform:uppercase;color:#C9CEF0;margin-top:6px}
.rc-overall em{font-style:normal;font-size:12px;margin-top:8px;color:#FF9AA5;font-weight:700}
.rc-skills{display:grid;gap:8px}
.rc-sk{display:grid;grid-template-columns:78px 1fr 46px 92px;gap:10px;align-items:center;font-size:13px}
.rc-sk span{font-weight:700}
.rc-track{position:relative;height:10px;border-radius:5px;background:#ECEEFB;-webkit-print-color-adjust:exact;print-color-adjust:exact}
.rc-track i{position:absolute;left:0;top:0;bottom:0;border-radius:5px;background:#283593;-webkit-print-color-adjust:exact;print-color-adjust:exact}
.rc-track u{position:absolute;top:-3px;bottom:-3px;width:2px;background:#C8102E;-webkit-print-color-adjust:exact;print-color-adjust:exact}
.rc-sk b{text-align:right;font-size:15px}
.rc-sk small{color:#5A6482;font-size:11.5px;text-align:right}
.rc-up{color:#17724B;font-weight:800}
.rc-down{color:#A30D25;font-weight:800}
.rc-key{margin-top:6px;font-size:11px;color:#5A6482}
.rc-key u{display:inline-block;width:2px;height:10px;background:#C8102E;vertical-align:-1px;margin:0 4px 0 0}
.rc-two{display:grid;grid-template-columns:1fr 1fr;gap:12px}
.rc-box{border:1px solid #E5E8F2;border-radius:14px;padding:12px 14px}
.rc-box h3{margin:0 0 8px;font-size:14px}
.rc-nums{display:flex;gap:8px}
.rc-nums div{flex:1;text-align:center;background:#F5F6FB;border-radius:10px;padding:8px 4px;-webkit-print-color-adjust:exact;print-color-adjust:exact}
.rc-nums b{display:block;font-size:20px;color:#1A2270}
.rc-nums small{font-size:10.5px;color:#5A6482;font-weight:700;text-transform:uppercase;letter-spacing:.4px}
.rc-meter{height:8px;border-radius:4px;background:#ECEEFB;margin-top:10px;overflow:hidden;-webkit-print-color-adjust:exact;print-color-adjust:exact}
.rc-meter i{display:block;height:100%;background:#17724B;-webkit-print-color-adjust:exact;print-color-adjust:exact}
.rc-note{font-size:11.5px;color:#5A6482;margin-top:6px}
.rc-table{width:100%;border-collapse:collapse;font-size:12.5px}
.rc-table th{text-align:left;font-size:10.5px;letter-spacing:.5px;text-transform:uppercase;color:#5A6482;border-bottom:1.5px solid #E5E8F2;padding:6px 6px}
.rc-table td{padding:7px 6px;border-bottom:1px solid #F0F2F7;font-variant-numeric:tabular-nums}
.rc-table td.n,.rc-table th.n{text-align:center}
.rc-table td.o{font-weight:900;color:#1A2270;text-align:center}
.rc-rm{border-left:3px solid #283593;background:#F7F8FC;border-radius:0 10px 10px 0;padding:8px 12px;margin:0 0 8px;break-inside:avoid;
  -webkit-print-color-adjust:exact;print-color-adjust:exact}
.rc-rm small{display:block;font-size:11px;color:#5A6482;font-weight:700}
.rc-rm p{margin:3px 0 0;font-size:13px;white-space:pre-wrap}
.rc-empty{color:#8A92AD;font-size:12.5px;margin:4px 0}
.rc-sign{display:flex;justify-content:space-between;gap:20px;margin-top:34px}
.rc-sign div{flex:1;border-top:1px solid #9AA0B4;padding-top:6px;font-size:11.5px;color:#5A6482;text-align:center}
.rc-foot{margin-top:18px;padding-top:10px;border-top:1px solid #E5E8F2;font-size:10.5px;color:#8A92AD;display:flex;justify-content:space-between;gap:10px}
@media (max-width:560px){
  .rc-page{padding:18px 14px}
  .rc-top img{height:44px}
  .rc-top h1{font-size:16px}
  .rc-facts{grid-template-columns:1fr 1fr}
  .rc-bands{grid-template-columns:1fr}
  .rc-sk{grid-template-columns:70px 1fr 38px;row-gap:2px}
  .rc-sk small{grid-column:2/4;text-align:left}
  .rc-two{grid-template-columns:1fr}
}
@media print{
  @page{size:A4;margin:12mm}
  html,body.rc-printing{height:auto!important;min-height:0!important;background:#fff!important;padding:0!important;margin:0!important;overflow:visible!important}
  body.rc-printing > *:not(.rc-wrap){display:none!important}
  body.rc-printing .rc-wrap{position:static;background:#fff;overflow:visible}
  body.rc-printing .rc-bar,body.rc-printing .rc-hint{display:none!important}
  body.rc-printing .rc-page{box-shadow:none;margin:0;max-width:none;padding:0;border-radius:0}
  body.rc-printing .rc-sign{margin-top:22px}
  body.rc-printing .rc-h{margin:14px 0 8px}
  body.rc-printing .rc-facts{grid-template-columns:repeat(4,minmax(0,1fr))}
  body.rc-printing .rc-bands{grid-template-columns:150px 1fr}
  body.rc-printing .rc-sk{grid-template-columns:78px 1fr 46px 92px}
  body.rc-printing .rc-sk small{grid-column:auto;text-align:right}
  body.rc-printing .rc-two{grid-template-columns:1fr 1fr}
}
`;

function injectCss() {
  if ($("rcCss")) return;
  const s = document.createElement("style");
  s.id = "rcCss";
  s.textContent = CSS;
  document.head.appendChild(s);
}

function close() {
  const w = $("rcWrap");
  if (w) w.remove();
  document.body.classList.remove("rc-printing");
  document.documentElement.style.overflow = "";
}

function skillRows(prog, target) {
  return SK.map(([k, name]) => {
    const l = prog && prog[k] || [];
    const latest = l.length ? l[l.length - 1].band : null;
    const first = l.length ? l[0].band : null;
    const bestB = l.length ? Math.max(...l.map(x => x.band)) : null;
    const pct = latest == null ? 0 : Math.max(0, Math.min(100, latest / 9 * 100));
    let change = "";
    if (l.length > 1 && latest !== first) {
      const d = latest - first;
      change = '<span class="' + (d > 0 ? "rc-up" : "rc-down") + '">' + (d > 0 ? "▲ +" : "▼ ") + f1(d) + "</span> since first";
    } else if (l.length) change = l.length + (l.length === 1 ? " result" : " results");
    else change = "No result yet";
    const tg = target ? '<u style="left:calc(' + (target / 9 * 100) + '% - 1px)"></u>' : "";
    return '<div class="rc-sk"><span>' + name + '</span><div class="rc-track" role="img" aria-label="' + name + " band " + f1(latest) +
      ' out of 9"><i style="width:' + pct + '%"></i>' + tg + "</div><b>" + f1(latest) + "</b><small>" +
      (bestB != null && bestB !== latest ? "Best " + f1(bestB) + " · " : "") + change + "</small></div>";
  }).join("");
}

function render(D, back) {
  injectCss();
  close();
  const { st, batch, course, prog, att, hw, remarks } = D;
  const spoken = course === "spoken";
  const target = Number(st.targetBand) || null;
  const latestOf = k => { const l = prog && prog[k] || []; return l.length ? l[l.length - 1].band : null; };
  const bands = SK.map(([k]) => latestOf(k)).filter(b => b != null);
  const overall = bands.length ? round(bands.reduce((a, b) => a + b, 0) / bands.length) : null;
  const teachers = batch && batch.teacherNames ? Object.values(batch.teacherNames).filter(Boolean).join(", ") : "";
  const today = day(Date.now());
  const initials = (st.name || "S").split(" ").filter(Boolean).map(w => w[0]).slice(0, 2).join("").toUpperCase();

  const w = document.createElement("div");
  w.id = "rcWrap";
  w.className = "rc-wrap";
  w.innerHTML = `
  <div class="rc-bar">
    <button type="button" class="rc-back">← Back</button>
    <button type="button" class="rc-pdf">⬇ Download PDF</button>
  </div>
  <p class="rc-hint">Tap <b>Download PDF</b>, then choose <b>Save as PDF</b> as the printer.</p>
  <div class="rc-page">
    <div class="rc-top">
      <img src="icons/logo-full.png" alt="English Achievers – An IELTS Coaching Centre">
      <div class="rc-tt"><h1>STUDENT PROGRESS REPORT</h1><small>Issued ${esc(today)}</small></div>
    </div>

    <div class="rc-st">
      <div class="rc-av"${st.photo ? ' style="background-image:url(' + esc(st.photo) + ');color:transparent"' : ""}>${esc(initials)}</div>
      <div style="min-width:0"><h2>${esc(st.name || "Student")}</h2><p>${esc([st.email, st.phone].filter(Boolean).join(" · "))}</p></div>
    </div>
    <div class="rc-facts">
      <div><small>Course</small><b>${esc(COURSE[course] || "–")}</b></div>
      <div><small>Batch</small><b>${esc((batch && batch.name) || st.batchName || "Not assigned")}</b></div>
      <div><small>Teacher</small><b>${esc(teachers || "–")}</b></div>
      <div><small>${target ? "Target band" : "Joined"}</small><b>${target ? f1(target) : esc(day(ms(st.createdAt)))}</b></div>
    </div>

    ${spoken ? `
    <div class="rc-h">Speaking practice</div>
    <div class="rc-box"><div class="rc-nums">
      <div><b>${(prog && prog.counts.speaking) || 0}</b><small>Practices done</small></div>
      <div><b>${f1(latestOf("speaking"))}</b><small>Latest teacher score</small></div>
      <div><b>${(prog && prog.week) || 0}</b><small>This week</small></div>
    </div></div>` : `
    <div class="rc-h">Band score</div>
    <div class="rc-bands">
      <div class="rc-overall"><b>${f1(overall)}</b><small>Estimated overall</small>${target ? "<em>Target " + f1(target) + "</em>" : ""}</div>
      <div class="rc-skills">${skillRows(prog, target)}
        <div class="rc-key">Bars show the latest band out of 9${target ? ' · <u></u>target band' : ""}.${bands.length && bands.length < 4 ? " Overall uses the " + bands.length + " skill" + (bands.length > 1 ? "s" : "") + " with a result." : ""}</div>
      </div>
    </div>`}

    <div class="rc-h">Classes &amp; homework</div>
    <div class="rc-two">
      <div class="rc-box"><h3>Attendance</h3>
        <div class="rc-nums">
          <div><b>${att.present}</b><small>Attended</small></div>
          <div><b>${att.held == null ? "–" : att.held}</b><small>Classes held</small></div>
          <div><b>${att.held ? Math.min(100, Math.round(att.present / att.held * 100)) + "%" : "–"}</b><small>Rate</small></div>
        </div>
        ${att.held ? '<div class="rc-meter" role="img" aria-label="Attendance ' + Math.min(100, Math.round(att.present / att.held * 100)) + ' percent"><i style="width:' + Math.min(100, Math.round(att.present / att.held * 100)) + '%"></i></div>' : ""}
        <div class="rc-note">${att.late ? "Late " + att.late + " time" + (att.late > 1 ? "s" : "") + ". " : ""}${att.total ? "Course: " + att.total + " classes in total." : "Counted when the student joins from the app."}</div>
      </div>
      <div class="rc-box"><h3>Homework</h3>
        <div class="rc-nums">
          <div><b>${hw.done}${hw.given ? "/" + hw.given : ""}</b><small>Submitted</small></div>
          <div><b>${hw.reviewed}</b><small>Reviewed</small></div>
          <div><b>${f1(hw.avg)}</b><small>Avg score</small></div>
        </div>
        ${hw.given ? '<div class="rc-meter" role="img" aria-label="Homework ' + Math.min(100, Math.round(hw.done / hw.given * 100)) + ' percent submitted"><i style="width:' + Math.min(100, Math.round(hw.done / hw.given * 100)) + '%;background:#283593"></i></div>' : ""}
        <div class="rc-note">${hw.given ? Math.min(100, Math.round(hw.done / hw.given * 100)) + "% of homework submitted." : "No homework given yet."}</div>
      </div>
    </div>

    ${spoken ? "" : `
    <div class="rc-h">Mock tests</div>
    ${prog && prog.mocks.length ? `<table class="rc-table"><thead><tr><th>Date</th><th>Test</th><th class="n">L</th><th class="n">R</th><th class="n">W</th><th class="n">S</th><th class="n">Overall</th></tr></thead><tbody>
      ${prog.mocks.slice(0, 6).map(m => `<tr><td>${esc(m.date ? day(m.date) : day(m.t))}</td><td>${esc(m.title)}</td><td class="n">${f1(m.L)}</td><td class="n">${f1(m.R)}</td><td class="n">${f1(m.W)}</td><td class="n">${f1(m.S)}</td><td class="o">${f1(m.overall)}</td></tr>`).join("")}
    </tbody></table>` : '<p class="rc-empty">No mock test taken yet.</p>'}`}

    <div class="rc-h">Teacher remarks</div>
    ${remarks.length ? remarks.map(r => `<div class="rc-rm"><small>${esc(r.what)} · ${esc(day(r.t))}${typeof r.score === "number" ? " · Score " + f1(r.score) : ""}</small><p>${esc(r.text)}</p></div>`).join("") : '<p class="rc-empty">No remarks yet.</p>'}

    <div class="rc-sign"><div>Class teacher</div><div>Director, English Achievers</div></div>
    <div class="rc-foot"><span>English Achievers – An IELTS Coaching Centre</span><span>Bands are estimates from practice and mock tests, not an official IELTS result.</span></div>
  </div>`;
  document.body.appendChild(w);
  document.documentElement.style.overflow = "hidden";
  w.querySelector(".rc-back").addEventListener("click", () => { close(); if (back) back(); });
  w.querySelector(".rc-pdf").addEventListener("click", async e => {
    if (window.eaNative && window.eaNative.isNative) {          // Android app: make the PDF and open the share sheet
      const btn = e.currentTarget;
      btn.disabled = true;
      const old = btn.textContent;
      btn.textContent = "Making PDF…";
      try { await window.eaNative.savePdf(w.querySelector(".rc-page"), "Report card - " + (st.name || "Student")); }
      catch (err) { alert("Could not make the PDF: " + (err.message || err)); }
      btn.disabled = false;
      btn.textContent = old;
      return;
    }
    document.body.classList.add("rc-printing");
    const old = document.title;
    document.title = "Report card - " + (st.name || "Student");
    setTimeout(() => {
      window.print();
      setTimeout(() => { document.body.classList.remove("rc-printing"); document.title = old; }, 500);
    }, 50);
  });
}

function loading() {
  injectCss();
  close();
  const w = document.createElement("div");
  w.id = "rcWrap";
  w.className = "rc-wrap";
  w.innerHTML = '<div class="rc-bar"><button type="button" class="rc-back">← Back</button></div><p class="rc-hint" style="font-size:15px;margin-top:40px;text-align:center">Making the report card…</p>';
  document.body.appendChild(w);
  w.querySelector(".rc-back").addEventListener("click", close);
}

// st: a users/{uid} profile with uid · opts.role: "student" | "teacher" | "admin"
export async function openReport(st, opts = {}) {
  if (!st || !st.uid) return;
  loading();
  try {
    const D = await gather(st, opts.role || "admin");
    if (!$("rcWrap")) return;            // closed while loading
    render(D, opts.back);
  } catch (e) {
    const w = $("rcWrap");
    if (w) w.querySelector(".rc-hint").textContent = "Unable to make the report: " + e.message;
  }
}
window.eaOpenReport = openReport;

// Back button of the phone closes the report
window.addEventListener("popstate", close);
