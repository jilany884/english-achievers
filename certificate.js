// =====================================================
// MOCK TEST CERTIFICATE
// One page per full mock test – laid out like a test report:
// four skill bands, overall band, CEFR level, part scores,
// examiner remarks, certificate number and signatures.
//
// - Admin: "Mock certificates" page – see every result, publish
//   (or take back) one or all ready results of a test.
// - Student: "Certificates" (a tab next to Results) – only
//   published ones; Download PDF.
// Data: mockResults/{id} + published, publishedAt, publishedBy, certNo
// =====================================================

import { auth, db, doc, getDoc, getDocs, updateDoc, collection, query, where, serverTimestamp, onAuthStateChanged } from "./firebase.js";
import { icon } from "./theme.js";
import { emptyCard } from "./ea-premium.js";

const $ = id => document.getElementById(id);
let me = null;

const COURSE = { academic: "Academic", general: "General Training", spoken: "Spoken English" };
const SPK = [["FC", "Fluency & Coherence"], ["LR", "Lexical Resource"], ["GRA", "Grammatical Range & Accuracy"], ["P", "Pronunciation"]];

function ms(v) {
  if (!v) return 0;
  if (typeof v.toMillis === "function") return v.toMillis();
  if (v.seconds) return v.seconds * 1000;
  const t = new Date(v).getTime();
  return isNaN(t) ? 0 : t;
}
const f1 = b => typeof b === "number" && !isNaN(b) ? b.toFixed(1) : "–";
const day = t => t ? new Date(t).toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric" }) : "–";
const esc = s => String(s == null ? "" : s).replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
function add(parent, tag, text, cls) {
  const el = document.createElement(tag);
  if (text != null) el.textContent = text;
  if (cls) el.className = cls;
  parent.appendChild(el);
  return el;
}

const ALL_PARTS = ["listening", "reading", "writing", "speaking"];
// a partial mock (r.parts) counts only its own parts
const bands = r => {
  const all = { listening: r.listening && r.listening.band, reading: r.reading && r.reading.band, writing: r.writingBand, speaking: r.speakingBand };
  return (Array.isArray(r.parts) && r.parts.length ? r.parts : ALL_PARTS).map(p => all[p]);
};
const complete = r => bands(r).every(b => typeof b === "number");
function overall(r) {
  if (typeof r.overall === "number") return r.overall;
  if (!complete(r)) return null;
  // IELTS rounding: .25 goes up to .5, .75 up to the next whole band
  return Math.round(bands(r).reduce((a, b) => a + b, 0) / bands(r).length * 2) / 2;
}
function cefr(b) {
  if (typeof b !== "number") return "–";
  if (b >= 8.5) return "C2";
  if (b >= 7) return "C1";
  if (b >= 5.5) return "B2";
  if (b >= 4) return "B1";
  return "A2 or below";
}
// "[T1 6 | T2 6.5]\ntext" → { parts: {T1: "6", T2: "6.5"}, text }
function parseFb(s) {
  const m = String(s || "").match(/^\[([^\]]*)\]\s*/);
  const parts = {};
  if (m) m[1].split("|").forEach(p => { const [k, v] = p.trim().split(/\s+/); if (k) parts[k] = v; });
  return { parts, text: String(s || "").replace(/^\[[^\]]*\]\s*/, "").trim() };
}
function certNo(r) {
  if (r.certNo) return r.certNo;
  let h = 0;
  for (const c of String(r.id || "")) h = (h * 31 + c.charCodeAt(0)) >>> 0;
  const d = String(r.examDate || "").replace(/-/g, "").slice(2, 8) || "000000";
  return "EA-" + d + "-" + String(h % 100000).padStart(5, "0");
}

// =====================================
// THE CERTIFICATE (A4, one page)
// =====================================

const CSS = `
.ct-wrap{position:fixed;inset:0;z-index:9500;background:#E9EBF3;overflow:auto;-webkit-overflow-scrolling:touch}
.ct-bar{position:sticky;top:0;z-index:2;display:flex;gap:8px;align-items:center;padding:10px 14px;background:#1A2270;box-shadow:0 4px 14px rgba(0,0,0,.18)}
.ct-bar button{border:0;border-radius:12px;padding:11px 14px;font-weight:800;font-size:14px;cursor:pointer}
.ct-back{background:rgba(255,255,255,.14);color:#fff}
.ct-pdf{margin-left:auto;background:#C8102E;color:#fff}
.ct-hint{max-width:794px;margin:10px auto 0;padding:0 14px;font-size:12px;color:#5A6482}
.ct-page{position:relative;box-sizing:border-box;width:100%;max-width:794px;margin:12px auto 40px;background:#fff;color:#10173A;padding:30px 30px 24px;
  border-radius:6px;box-shadow:0 10px 30px rgba(26,34,112,.12);font:13px/1.45 system-ui,-apple-system,"Segoe UI",Roboto,sans-serif;overflow:hidden}
.ct-page *{box-sizing:border-box}
.ct-frame{position:absolute;inset:10px;border:2px solid #1A2270;border-radius:4px;pointer-events:none}
.ct-frame::after{content:"";position:absolute;inset:4px;border:1px solid #C8102E}
.ct-water{position:absolute;right:-60px;bottom:-40px;width:340px;opacity:.05;pointer-events:none}
.ct-top{position:relative;display:flex;justify-content:space-between;align-items:center;gap:14px}
.ct-top img.ct-logo{height:60px;width:auto}
.ct-tt{text-align:right}
.ct-tt h1{margin:0;font-size:22px;letter-spacing:1.5px;color:#1A2270}
.ct-tt p{margin:2px 0 0;font-size:12px;color:#C8102E;font-weight:800;letter-spacing:1.2px}
.ct-rule{height:3px;background:#C8102E;margin:12px 0 14px;border-radius:2px}
.ct-meta{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:8px}
.ct-meta div{background:#F5F6FB;border-radius:8px;padding:7px 10px;min-width:0;-webkit-print-color-adjust:exact;print-color-adjust:exact}
.ct-meta small,.ct-cand small{display:block;font-size:9.5px;font-weight:800;letter-spacing:.6px;text-transform:uppercase;color:#5A6482}
.ct-meta b{font-size:13px;overflow-wrap:anywhere}
.ct-cand{display:grid;grid-template-columns:88px 1fr;gap:14px;align-items:center;margin:14px 0 4px}
.ct-photo{width:88px;height:106px;border-radius:6px;border:1.5px solid #C9CEDF;background:#ECEEFB center/cover no-repeat;display:grid;place-items:center;
  font-size:30px;font-weight:800;color:#283593;-webkit-print-color-adjust:exact;print-color-adjust:exact}
.ct-cg{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:6px 14px}
.ct-cg b{display:block;font-size:13.5px;overflow-wrap:anywhere}
.ct-cg .ct-name{grid-column:1/3}
.ct-cg .ct-name b{font-size:19px}
.ct-h{margin:16px 0 8px;font-size:11px;font-weight:900;letter-spacing:1.4px;text-transform:uppercase;color:#C8102E;display:flex;align-items:center;gap:10px}
.ct-h::after{content:"";flex:1;height:1px;background:#E5E8F2}
.ct-scores{display:grid;grid-template-columns:repeat(4,minmax(0,1fr)) 1.25fr;gap:8px}
.ct-sc{border:1.5px solid #D5D9EA;border-radius:10px;text-align:center;padding:10px 4px 9px}
.ct-sc small{display:block;font-size:10px;font-weight:800;letter-spacing:.6px;text-transform:uppercase;color:#5A6482}
.ct-sc b{display:block;font-size:28px;line-height:1.15;color:#1A2270;font-variant-numeric:tabular-nums}
.ct-sc span{display:block;font-size:10.5px;color:#5A6482;margin-top:1px}
.ct-sc.ct-ov{background:#1A2270;border-color:#1A2270;-webkit-print-color-adjust:exact;print-color-adjust:exact}
.ct-sc.ct-ov small,.ct-sc.ct-ov span{color:#C9CEF0}
.ct-sc.ct-ov b{color:#fff;font-size:34px}
.ct-sc.ct-ov em{display:inline-block;margin-top:3px;padding:2px 8px;border-radius:999px;background:#C8102E;color:#fff;font-style:normal;font-size:11px;font-weight:800;
  -webkit-print-color-adjust:exact;print-color-adjust:exact}
.ct-parts{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:8px}
.ct-part{border:1px solid #E5E8F2;border-radius:10px;padding:8px 12px}
.ct-part h4{margin:0 0 4px;font-size:12px;color:#1A2270}
.ct-part table{width:100%;border-collapse:collapse;font-size:12px}
.ct-part td{padding:2px 0}
.ct-part td:last-child{text-align:right;font-weight:800;font-variant-numeric:tabular-nums}
.ct-rm{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:8px}
.ct-rm div{background:#F7F8FC;border-left:3px solid #283593;border-radius:0 8px 8px 0;padding:7px 10px;font-size:12px;white-space:pre-wrap;
  -webkit-print-color-adjust:exact;print-color-adjust:exact}
.ct-rm small{display:block;font-weight:800;color:#5A6482;font-size:10.5px;margin-bottom:2px;white-space:normal}
.ct-sign{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:18px;margin-top:26px;align-items:end}
.ct-sign div{border-top:1px solid #9AA0B4;padding-top:5px;font-size:11px;color:#5A6482;text-align:center}
.ct-sign b{display:block;color:#10173A;font-size:12px}
.ct-seal{width:86px;height:86px;margin:0 auto 6px;border-radius:50%;border:2px solid #C8102E;color:#C8102E;display:grid;place-items:center;text-align:center;
  font-size:9px;font-weight:900;letter-spacing:.8px;line-height:1.3;transform:rotate(-8deg)}
.ct-foot{margin-top:14px;padding-top:8px;border-top:1px solid #E5E8F2;font-size:9.5px;color:#7A829E;display:flex;justify-content:space-between;gap:12px}
@media (max-width:560px){
  .ct-page{padding:22px 18px 18px}
  .ct-top img.ct-logo{height:44px}
  .ct-tt h1{font-size:16px}
  .ct-meta{grid-template-columns:1fr 1fr}
  .ct-scores{grid-template-columns:repeat(2,minmax(0,1fr))}
  .ct-sc.ct-ov{grid-column:1/3}
  .ct-parts,.ct-rm{grid-template-columns:1fr}
  .ct-sign{grid-template-columns:1fr 1fr}
  .ct-sign .ct-sealbox{grid-column:1/3;order:-1}
}
@media print{
  @page{size:A4;margin:8mm}
  html,body.ct-printing{height:auto!important;min-height:0!important;background:#fff!important;padding:0!important;margin:0!important;overflow:visible!important}
  body.ct-printing > *:not(.ct-wrap){display:none!important}
  body.ct-printing .ct-wrap{position:static;background:#fff;overflow:visible}
  body.ct-printing .ct-bar,body.ct-printing .ct-hint{display:none!important}
  body.ct-printing .ct-page{box-shadow:none;margin:0;max-width:none;border-radius:0}
  body.ct-printing .ct-meta{grid-template-columns:repeat(3,minmax(0,1fr))}
  body.ct-printing .ct-scores{grid-template-columns:repeat(4,minmax(0,1fr)) 1.25fr}
  body.ct-printing .ct-sc.ct-ov{grid-column:auto}
  body.ct-printing .ct-parts,body.ct-printing .ct-rm{grid-template-columns:1fr 1fr}
  body.ct-printing .ct-sign{grid-template-columns:repeat(3,minmax(0,1fr))}
  body.ct-printing .ct-sign .ct-sealbox{grid-column:auto;order:0}
}
`;
function css() {
  if ($("ctCss")) return;
  const s = document.createElement("style");
  s.id = "ctCss";
  s.textContent = CSS;
  document.head.appendChild(s);
}
function closeCert() {
  const w = $("ctWrap");
  if (w) w.remove();
  document.body.classList.remove("ct-printing");
  document.documentElement.style.overflow = "";
}

async function openCert(r, opts = {}) {
  css();
  closeCert();
  let st = opts.student || null;
  if (!st) { try { const s = await getDoc(doc(db, "users", r.studentId)); st = s.exists() ? s.data() : {}; } catch (e) { st = {}; } }
  const ov = overall(r);
  const w = parseFb(r.writingFeedback), s = parseFb(r.speakingFeedback);
  const L = r.listening || {}, R = r.reading || {};
  const name = st.name || r.studentName || "Candidate";
  const initials = name.split(" ").filter(Boolean).map(x => x[0]).slice(0, 2).join("").toUpperCase();
  const draft = !r.published;
  const course = COURSE[r.course] || (r.course ? r.course : "Academic");

  const wrap = document.createElement("div");
  wrap.id = "ctWrap";
  wrap.className = "ct-wrap";
  wrap.innerHTML = `
  <div class="ct-bar">
    <button type="button" class="ct-back">← Back</button>
    <button type="button" class="ct-pdf">⬇ Download PDF</button>
  </div>
  <p class="ct-hint">${draft ? "<b>Preview</b> – not published yet, the student cannot see it. " : ""}Tap <b>Download PDF</b>, then choose <b>Save as PDF</b>.</p>
  <div class="ct-page">
    <div class="ct-frame"></div>
    <img class="ct-water" src="icons/icon-512.png" alt="">
    <div class="ct-top">
      <img class="ct-logo" src="icons/logo-full.png" alt="English Achievers – An IELTS Coaching Centre">
      <div class="ct-tt"><h1>MOCK TEST REPORT</h1><p>FULL IELTS-FORMAT MOCK TEST · ${esc(course.toUpperCase())}</p></div>
    </div>
    <div class="ct-rule"></div>
    <div class="ct-meta">
      <div><small>Certificate No.</small><b>${esc(certNo(r))}</b></div>
      <div><small>Test date</small><b>${esc(day(ms(r.examDate)))}</b></div>
      <div><small>Test</small><b>${esc(r.sessionTitle || "Mock Test")}</b></div>
    </div>
    <div class="ct-cand">
      <div class="ct-photo"${st.photo ? ' style="background-image:url(' + esc(st.photo) + ');color:transparent"' : ""}>${esc(initials)}</div>
      <div class="ct-cg">
        <div class="ct-name"><small>Candidate name</small><b>${esc(name)}</b></div>
        <div><small>Candidate ID</small><b>${esc(String(r.studentId || "").slice(0, 8).toUpperCase())}</b></div>
        <div><small>Batch</small><b>${esc(r.batchName || st.batchName || "–")}</b></div>
        <div><small>Email</small><b>${esc(st.email || r.studentEmail || "–")}</b></div>
        <div><small>Phone</small><b>${esc(st.phone || "–")}</b></div>
      </div>
    </div>

    <div class="ct-h">Test results</div>
    <div class="ct-scores">
      <div class="ct-sc"><small>Listening</small><b>${f1(L.band)}</b><span>${L.total ? L.correct + " / " + L.total + " correct" : "&nbsp;"}</span></div>
      <div class="ct-sc"><small>Reading</small><b>${f1(R.band)}</b><span>${R.total ? R.correct + " / " + R.total + " correct" : "&nbsp;"}</span></div>
      <div class="ct-sc"><small>Writing</small><b>${f1(r.writingBand)}</b><span>&nbsp;</span></div>
      <div class="ct-sc"><small>Speaking</small><b>${f1(r.speakingBand)}</b><span>&nbsp;</span></div>
      <div class="ct-sc ct-ov"><small>Overall band score</small><b>${f1(ov)}</b><em>CEFR ${esc(cefr(ov))}</em></div>
    </div>

    <div class="ct-h">Part scores</div>
    <div class="ct-parts">
      <div class="ct-part"><h4>Writing</h4><table>
        <tr><td>Task 1</td><td>${esc(w.parts.T1 || "–")}</td></tr>
        <tr><td>Task 2 (counts double)</td><td>${esc(w.parts.T2 || "–")}</td></tr>
      </table></div>
      <div class="ct-part"><h4>Speaking</h4><table>
        ${SPK.map(([k, n]) => `<tr><td>${n}</td><td>${esc(s.parts[k] || "–")}</td></tr>`).join("")}
      </table></div>
    </div>

    ${w.text || s.text ? `<div class="ct-h">Examiner remarks</div>
    <div class="ct-rm">
      ${w.text ? `<div><small>Writing${r.writingBy ? " · " + esc(r.writingBy) : ""}</small>${esc(w.text.slice(0, 360))}</div>` : ""}
      ${s.text ? `<div><small>Speaking${r.speakingBy || r.speakingExaminerName ? " · " + esc(r.speakingBy || r.speakingExaminerName) : ""}</small>${esc(s.text.slice(0, 360))}</div>` : ""}
    </div>` : ""}

    <div class="ct-sign">
      <div><b>${esc(r.speakingExaminerName || r.speakingBy || "")}&nbsp;</b>Speaking examiner</div>
      <div class="ct-sealbox" style="border:0;padding:0"><div class="ct-seal">ENGLISH<br>ACHIEVERS<br>★ ${esc(String(r.examDate || "").slice(0, 4))} ★<br>VERIFIED</div></div>
      <div><b>&nbsp;</b>Director, English Achievers</div>
    </div>
    <div class="ct-foot">
      <span>Issued ${esc(day(ms(r.publishedAt) || Date.now()))} · English Achievers – An IELTS Coaching Centre</span>
      <span>Practice (mock) test result issued by English Achievers. This is not an official IELTS Test Report Form.</span>
    </div>
  </div>`;
  document.body.appendChild(wrap);
  document.documentElement.style.overflow = "hidden";
  wrap.querySelector(".ct-back").addEventListener("click", () => { closeCert(); if (opts.back) opts.back(); });
  wrap.querySelector(".ct-pdf").addEventListener("click", async e => {
    if (window.eaNative && window.eaNative.isNative) {          // Android app: make the PDF and open the share sheet
      const btn = e.currentTarget;
      btn.disabled = true;
      const old = btn.textContent;
      btn.textContent = "Making PDF…";
      try { await window.eaNative.savePdf(wrap.querySelector(".ct-page"), "Mock certificate - " + name); }
      catch (err) { alert("Could not make the PDF: " + (err.message || err)); }
      btn.disabled = false;
      btn.textContent = old;
      return;
    }
    document.body.classList.add("ct-printing");
    const old = document.title;
    document.title = "Mock certificate - " + name;
    setTimeout(() => { window.print(); setTimeout(() => { document.body.classList.remove("ct-printing"); document.title = old; }, 500); }, 50);
  });
}
window.addEventListener("popstate", closeCert);

// =====================================
// PAGES
// =====================================

const PCSS = `
.cp-card{background:#fff;border:1px solid #E5E8F2;border-radius:18px;padding:14px;margin:0 0 12px;box-shadow:0 4px 14px rgba(26,34,112,.05)}
.cp-head{display:flex;justify-content:space-between;align-items:flex-start;gap:10px;flex-wrap:wrap}
.cp-head h3{margin:0;font-size:16px;color:#10173A}
.cp-head small{display:block;color:#5A6482;font-size:12px;margin-top:2px}
.cp-btn{border:0;border-radius:12px;padding:10px 14px;font-weight:800;font-size:13px;cursor:pointer;background:#283593;color:#fff}
.cp-btn.red{background:#C8102E}
.cp-btn.ghost{background:#ECEEFB;color:#283593}
.cp-btn:disabled{opacity:.5}
.cp-row{display:flex;align-items:center;gap:10px;padding:10px 0;border-top:1px solid #F0F2F7;flex-wrap:wrap}
.cp-row:first-of-type{border-top:0}
.cp-name{flex:1 1 140px;min-width:0}
.cp-name b{display:block;font-size:14px;color:#10173A;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.cp-name small{font-size:11.5px;color:#5A6482}
.cp-bands{display:flex;gap:4px;font-variant-numeric:tabular-nums}
.cp-bands span{min-width:30px;text-align:center;padding:4px 4px;border-radius:7px;background:#F5F6FB;font-size:12px;font-weight:800;color:#283593}
.cp-bands span.ov{background:#1A2270;color:#fff}
.cp-bands span.miss{color:#A0A8BA}
.cp-pill{padding:4px 9px;border-radius:999px;font-size:11px;font-weight:800}
.cp-pill.pub{background:#E9F6EF;color:#17724B}
.cp-pill.ready{background:#FFF3E6;color:#9A4B00}
.cp-pill.wait{background:#F1F3F8;color:#5A6482}
.cp-acts{display:flex;gap:6px}
.cp-acts button{border:0;border-radius:10px;padding:8px 11px;font-weight:800;font-size:12px;cursor:pointer}
.cp-empty{color:#5A6482;font-size:14px;padding:24px 6px;text-align:center}
.cp-big{display:flex;gap:14px;align-items:center}
.cp-ov{width:64px;height:64px;border-radius:16px;background:#1A2270;color:#fff;display:grid;place-items:center;flex:none;text-align:center;line-height:1.1}
.cp-ov b{font-size:22px;display:block}
.cp-ov small{font-size:9px;color:#C9CEF0;font-weight:700}
`;
function pcss() {
  if ($("cpCss")) return;
  const s = document.createElement("style");
  s.id = "cpCss";
  s.textContent = PCSS;
  document.head.appendChild(s);
}
function showContent() {
  ["authSection", "pendingSection", "restrictedSection", "dashboardSection"].forEach(id => { const el = $(id); if (el) el.classList.add("hidden"); });
  const c = $("contentSection");
  if (c) c.classList.remove("hidden");
  window.scrollTo(0, 0);
}
function bandsRow(parent, r) {
  const b = add(parent, "div", null, "cp-bands");
  [["L", r.listening && r.listening.band], ["R", r.reading && r.reading.band], ["W", r.writingBand], ["S", r.speakingBand]].forEach(([k, v]) => {
    const s = add(b, "span", typeof v === "number" ? f1(v) : k, typeof v === "number" ? "" : "miss");
    s.title = k;
  });
  const ov = overall(r);
  add(b, "span", ov == null ? "–" : f1(ov), "ov").title = "Overall";
}

// ---------- student
async function openMine() {
  pcss();
  showContent();
  const box = $("pageContent");
  box.innerHTML = "";
  const w = add(box, "div");
  w.style.padding = "5px";
  add(w, "h2", "My certificates").style.margin = "0 0 4px";
  const p = add(w, "p", "Your full mock test results, once your teachers publish them.");
  p.style.cssText = "margin:0 0 16px;color:#5A6482;font-size:13.5px";
  const list = add(w, "div", "Loading…", "cp-empty");
  try {
    const s = await getDocs(query(collection(db, "mockResults"), where("studentId", "==", me.uid)));
    const rows = [];
    s.forEach(d => rows.push({ id: d.id, ...d.data() }));
    const pub = rows.filter(r => r.published).sort((a, b) => ms(b.examDate) - ms(a.examDate));
    const waiting = rows.filter(r => !r.published && r.stage && r.stage !== "registered").length;
    list.className = "";
    list.textContent = "";
    if (!pub.length) {
      if (waiting) {
        emptyCard(list, { icon: "clock", title: "Your mock test is being checked", text: "The certificate will show here when it is published." });
      } else {
        emptyCard(list, { icon: "award", title: "No certificate yet", text: "Take a full mock test to get your certificate.", button: "Go to Mock Test", page: "mock" });
      }
      return;
    }
    pub.forEach(r => {
      const c = add(list, "div", null, "cp-card");
      const big = add(c, "div", null, "cp-big");
      const ov = add(big, "div", null, "cp-ov");
      ov.innerHTML = "<div><b>" + f1(overall(r)) + "</b><small>OVERALL</small></div>";
      const t = add(big, "div");
      t.style.cssText = "flex:1;min-width:0";
      add(t, "b", r.sessionTitle || "Mock Test").style.cssText = "display:block;font-size:15px;color:#10173A";
      add(t, "small", day(ms(r.examDate)) + " · CEFR " + cefr(overall(r))).style.cssText = "display:block;color:#5A6482;font-size:12px;margin:2px 0 6px";
      bandsRow(t, r);
      const v = add(c, "button", "🎓 View certificate", "cp-btn red");
      v.type = "button";
      v.style.cssText = "width:100%;margin-top:12px";
      v.addEventListener("click", () => openCert(r, { student: me }));
    });
  } catch (e) {
    list.className = "cp-empty";
    list.textContent = "Unable to load: " + e.message;
  }
}

// ---------- admin
async function openAdmin() {
  pcss();
  showContent();
  const box = $("pageContent");
  box.innerHTML = "";
  const w = add(box, "div");
  w.style.padding = "5px";
  add(w, "h2", "Mock certificates").style.margin = "0 0 4px";
  const p = add(w, "p", "Check the bands, then publish. Students see their certificate only after you publish it.");
  p.style.cssText = "margin:0 0 16px;color:#5A6482;font-size:13.5px";
  const list = add(w, "div", "Loading…", "cp-empty");
  let rows = [];
  try {
    const s = await getDocs(collection(db, "mockResults"));
    s.forEach(d => rows.push({ id: d.id, ...d.data() }));
  } catch (e) { list.textContent = "Unable to load: " + e.message; return; }
  list.className = "";
  list.textContent = "";
  rows = rows.filter(r => r.stage && r.stage !== "registered" || complete(r));
  if (!rows.length) {
    emptyCard(list, { icon: "award", title: "No mock test results yet", text: "Your mock test bands will show here after your first full mock test." });
    return;
  }
  const groups = {};
  rows.forEach(r => { const k = r.sessionId || r.sessionTitle || "x"; (groups[k] = groups[k] || []).push(r); });
  Object.values(groups).sort((a, b) => ms(b[0].examDate) - ms(a[0].examDate)).forEach(g => {
    g.sort((a, b) => (a.studentName || "").localeCompare(b.studentName || ""));
    const c = add(list, "div", null, "cp-card");
    const h = add(c, "div", null, "cp-head");
    const ht = add(h, "div");
    add(ht, "h3", g[0].sessionTitle || "Mock Test");
    const ready = g.filter(r => complete(r) && !r.published);
    add(ht, "small", day(ms(g[0].examDate)) + " · " + g.length + " student" + (g.length > 1 ? "s" : "") + " · " +
      g.filter(r => r.published).length + " published · " + ready.length + " ready");
    if (ready.length) {
      const all = add(h, "button", "Publish all ready (" + ready.length + ")", "cp-btn red");
      all.type = "button";
      all.addEventListener("click", async () => {
        if (!(await eaConfirm("Publish " + ready.length + " certificate(s)? Students will see them and get a notification."))) return;
        all.disabled = true;
        for (const r of ready) await publish(r, true).catch(() => {});
        openAdmin();
      });
    }
    g.forEach(r => {
      const row = add(c, "div", null, "cp-row");
      const n = add(row, "div", null, "cp-name");
      add(n, "b", r.studentName || "Student");
      add(n, "small", r.batchName || "");
      bandsRow(row, r);
      const st = r.published ? ["Published", "pub"] : complete(r) ? ["Ready", "ready"] : ["Waiting for scores", "wait"];
      add(row, "span", st[0], "cp-pill " + st[1]);
      const acts = add(row, "div", null, "cp-acts");
      const v = add(acts, "button", "View");
      v.type = "button";
      v.style.cssText = "background:#ECEEFB;color:#283593";
      v.addEventListener("click", () => openCert(r));
      if (complete(r)) {
        const pb = add(acts, "button", r.published ? "Unpublish" : "Publish");
        pb.type = "button";
        pb.style.cssText = r.published ? "background:#F1F3F8;color:#5A6482" : "background:#C8102E;color:#fff";
        pb.addEventListener("click", async () => {
          pb.disabled = true;
          try { await publish(r, !r.published); openAdmin(); }
          catch (e) { pb.disabled = false; alert("Not saved: " + e.message); }
        });
      }
    });
  });
}

async function publish(r, on) {
  const data = on
    ? { published: true, publishedAt: serverTimestamp(), publishedBy: me.name || "Admin", certNo: certNo(r) }
    : { published: false };
  await updateDoc(doc(db, "mockResults", r.id), data);
}

// =====================================
// ENTRY POINTS
// =====================================

function tiles() {
  if (!me) return;
  if (me.role === "student") {
    const list = document.querySelector("#studentDashboard .tools-list");
    if (list && !list.querySelector('[data-page="myCertificates"]')) {
      const b = document.createElement("button");
      b.className = "tool-item";
      b.type = "button";
      b.dataset.page = "myCertificates";
      b.dataset.eaTile = "1";
      b.style.display = "none";                  // shown as a tab next to Results
      b.innerHTML = "🎓 <span>Certificates</span>";
      list.appendChild(b);
    }
  }
  if (me.role === "admin") {
    const grid = document.querySelector("#adminDashboard .ea-tiles");
    if (grid && !grid.querySelector('[data-page="adminMockCert"]')) {
      const b = document.createElement("button");
      b.className = "tool-item";
      b.dataset.page = "adminMockCert";
      b.innerHTML = "🎓 <span>Mock Certificates</span>";
      grid.appendChild(b);
    }
  }
}

window.addEventListener("click", e => {
  const b = e.target.closest('[data-page="myCertificates"], [data-page="adminMockCert"]');
  if (!b || !me) return;
  const page = b.dataset.page;
  if (page === "myCertificates" && me.role !== "student") return;
  if (page === "adminMockCert" && me.role !== "admin") return;
  e.preventDefault();
  e.stopImmediatePropagation();
  if (page === "myCertificates") openMine(); else openAdmin();
}, true);

onAuthStateChanged(auth, async user => {
  me = null;
  closeCert();
  if (!user) return;
  try {
    const s = await getDoc(doc(db, "users", user.uid));
    if (!s.exists()) return;
    me = { ...s.data(), uid: user.uid };
  } catch (e) { return; }
  let n = 0;
  (function wait() { tiles(); if (++n < 40) setTimeout(wait, 500); })();
});

window.eaOpenCertificate = openCert;
