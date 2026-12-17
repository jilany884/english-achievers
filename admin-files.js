import * as fb from "./firebase.js";
import { callStorageFunction } from "./supabase.js";
import * as AUI from "./ea-admin-ui.js";

const { auth, db, doc, getDoc, getDocs, collection, onAuthStateChanged } = fb;

const $ = id => document.getElementById(id);

const CARD =
  "padding:14px 16px;border:1px solid #E1E6EF;border-radius:12px;" +
  "margin:12px 0;background:#fff;color:#17233B";
const INPUT =
  "width:100%;box-sizing:border-box;padding:11px;margin:6px 0 12px";
const BTN =
  "padding:10px 14px;background:#1746a2;color:white;border:0;" +
  "border-radius:8px;font-weight:bold";
const SMALL_BTN =
  "padding:9px 12px;background:#1746a2;color:white;border:0;" +
  "border-radius:7px";
const MUTED = "color:#65718A;font-size:13px";

let adminProfile = null;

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

function toMillis(value) {
  if (!value) return 0;
  if (value.toMillis) return value.toMillis();
  const t = new Date(value).getTime();
  return Number.isNaN(t) ? 0 : t;
}

function fmtDate(value) {
  if (!value) return "Not specified";
  if (value.toDate) return value.toDate().toLocaleString();
  const d = new Date(value);
  return Number.isNaN(d.getTime()) ? String(value) : d.toLocaleString();
}

function fmtDue(value) {
  if (!value || typeof value !== "string") return "No due date";
  const d = new Date(value + "T00:00:00");
  return Number.isNaN(d.getTime()) ? value : d.toLocaleDateString();
}

function showContent() {
  [
    "authSection", "pendingSection", "restrictedSection",
    "dashboardSection"
  ].forEach(id => {
    const el = $(id);
    if (el) el.classList.add("hidden");
  });

  const content = $("contentSection");
  if (content) content.classList.remove("hidden");
}

async function openFile(payload, button, fileName, target) {
  const oldText = button.textContent;
  button.disabled = true;
  button.textContent = "Preparing...";

  // Open the tab right away so the phone does not block it.
  const win = window.open("", "_blank");

  try {
    const result = await callStorageFunction(payload);
    const link = result.url || result.signedUrl;

    if (!link) throw new Error("Download link not received.");

    if (win) {
      win.location.href = link;
    } else {
      window.location.href = link;
    }

    if (typeof fb.logActivity === "function") {
      fb.logActivity(
        "other",
        "Admin opened file: " + (fileName || "file"),
        { collection: target.collection, docId: target.docId }
      );
    }

  } catch (error) {
    if (win) win.close();
    alert("Could not open file: " + error.message);
  } finally {
    button.disabled = false;
    button.textContent = oldText;
  }
}

async function loadAll() {
  const [assignmentSnap, submissionSnap] = await Promise.all([
    getDocs(collection(db, "assignments")),
    getDocs(collection(db, "submissions"))
  ]);

  const assignments = [];
  const submissions = [];

  assignmentSnap.forEach(d => assignments.push({ id: d.id, ...d.data() }));
  submissionSnap.forEach(d => submissions.push({ id: d.id, ...d.data() }));

  assignments.sort((a, b) => toMillis(b.createdAt) - toMillis(a.createdAt));

  submissions.sort((a, b) =>
    toMillis(b.updatedAt || b.submittedAt) -
    toMillis(a.updatedAt || a.submittedAt)
  );

  return { assignments, submissions };
}

function fileRow(parent, label, payload, fileName, target) {
  const row = document.createElement("div");
  row.style.cssText =
    "display:flex;justify-content:space-between;align-items:center;" +
    "gap:10px;margin:8px 0;padding:10px;" +
    "background:rgba(120,120,120,.08);border-radius:8px";

  add(row, "span", "📎 " + label, "word-break:break-word;font-size:14px");

  const button = add(row, "button", "Open", SMALL_BTN);
  button.type = "button";

  button.addEventListener("click", () => {
    openFile(payload, button, fileName, target);
  });

  parent.appendChild(row);
}

function buildSubmissionCard(sub, showAssignment) {
  const card = document.createElement("div");
  card.style.cssText = CARD;

  add(card, "h4", sub.studentName || "Student");
  add(card, "p", sub.studentEmail || "", MUTED);

  if (showAssignment) {
    add(card, "p", "Assignment: " + (sub.assignmentTitle || sub.assignmentId));
  }

  add(card, "p", "Batch: " + (sub.batchName || sub.batchId || "–"), MUTED);
  add(card, "p", "Submitted: " + fmtDate(sub.submittedAt), MUTED);

  if (toMillis(sub.updatedAt) - toMillis(sub.submittedAt) > 5000) {
    add(card, "p", "Last updated: " + fmtDate(sub.updatedAt), MUTED);
  }

  if (sub.status === "reviewed") {
    badge(card, "✓ Reviewed", "#E7F8EF", "#16865B");
  } else {
    badge(card, "Needs review", "#FFF3DC", "#9A6A00");
  }

  if (sub.answerText) {
    add(card, "div", sub.answerText,
      "white-space:pre-wrap;line-height:1.6;padding:12px;margin:8px 0;" +
      "background:rgba(128,128,128,.10);border-radius:8px");
  } else {
    add(card, "p", "No written answer.", MUTED);
  }

  if (sub.filePath) {
    fileRow(
      card,
      sub.fileName || "Student file",
      { action: "download-submission", data: { submissionId: sub.id } },
      sub.fileName,
      { collection: "submissions", docId: sub.id }
    );
  } else {
    add(card, "p", "No file attached.", MUTED);
  }

  if (sub.status === "reviewed") {
    const result = document.createElement("div");
    result.style.cssText =
      "margin-top:10px;padding:10px;background:#F5F7FB;border-radius:10px";

    add(result, "strong", "Score: " + sub.score);

    if (sub.feedback) {
      add(result, "p", "Feedback: " + sub.feedback,
        "white-space:pre-wrap;line-height:1.6;margin-top:6px");
    }

    if (sub.reviewedByName) {
      add(result, "p", "Reviewed by " + sub.reviewedByName +
        (sub.reviewedAt ? " on " + fmtDate(sub.reviewedAt) : ""), MUTED);
    }

    card.appendChild(result);
  }

  return card;
}

// =====================================
// ADMIN: HOMEWORK MONITORING
// =====================================

async function renderHomework() {
  const content = $("pageContent");
  if (!content) return;

  content.innerHTML = `
    <div class="ea-adm">
      <div id="hwHead"></div>
      <div id="hwStats"></div>

      <div class="ea-tools" id="hwTools">
        <select id="hwBatch" aria-label="Batch">
          <option value="">All batches</option>
        </select>
        <select id="hwTeacher" aria-label="Teacher">
          <option value="">All teachers</option>
        </select>
        <select id="hwStatus" aria-label="Status">
          <option value="">All</option>
          <option value="active">Active</option>
          <option value="completed">Closed</option>
        </select>
      </div>
      <p id="hwCount" class="ea-count"></p>

      <div id="hwList">Loading assignments...</div>
    </div>
  `;

  AUI.head($("hwHead"), {
    eyebrow: "ADMIN · MONITORING",
    title: "Homework Monitoring",
    sub: "All assignments, teacher files, student answers and student files.",
    actions: [{ id: "hwRefresh", iconName: "refresh", title: "Refresh" }]
  });

  const list = $("hwList");
  const stats = $("hwStats");
  let findText = "";
  const searchBox = AUI.search($("hwTools"), "Search by title, teacher or batch", text => {
    findText = text;
    renderList();
  });
  $("hwTools").prepend(searchBox.parentNode);

  let assignments = [];
  let submissions = [];

  function renderStats() {
    const reviewed = submissions.filter(s => s.status === "reviewed").length;
    AUI.stats(stats, [
      ["clipboard", "Assignments", assignments.length],
      ["activity", "Active", assignments.filter(a => a.status === "active").length, "green"],
      ["file", "Submissions", submissions.length],
      ["check", "Reviewed", reviewed + (submissions.length ? " of " + submissions.length : ""),
        submissions.length > reviewed ? "red" : ""]
    ]);
  }

  function fillFilters() {
    const batches = {};
    const teachers = {};

    assignments.forEach(a => {
      if (a.batchId) batches[a.batchId] = a.batchName || a.batchId;
      if (a.teacherId) teachers[a.teacherId] = a.teacherName || a.teacherId;
    });

    const batchSelect = $("hwBatch");
    const teacherSelect = $("hwTeacher");
    const prevBatch = batchSelect.value;
    const prevTeacher = teacherSelect.value;

    batchSelect.innerHTML = '<option value="">All batches</option>';
    teacherSelect.innerHTML = '<option value="">All teachers</option>';

    Object.entries(batches)
      .sort((a, b) => a[1].localeCompare(b[1]))
      .forEach(([id, name]) => {
        const option = document.createElement("option");
        option.value = id;
        option.textContent = name;
        batchSelect.appendChild(option);
      });

    Object.entries(teachers)
      .sort((a, b) => a[1].localeCompare(b[1]))
      .forEach(([id, name]) => {
        const option = document.createElement("option");
        option.value = id;
        option.textContent = name;
        teacherSelect.appendChild(option);
      });

    batchSelect.value = prevBatch;
    teacherSelect.value = prevTeacher;
  }

  function renderList() {
    list.innerHTML = "";

    const batch = $("hwBatch").value;
    const teacher = $("hwTeacher").value;
    const status = $("hwStatus").value;

    const items = assignments.filter(a => {
      if (batch && a.batchId !== batch) return false;
      if (teacher && a.teacherId !== teacher) return false;
      if (status === "active" && a.status !== "active") return false;
      if (status === "completed" && a.status === "active") return false;
      if (findText && ![a.title, a.teacherName, a.batchName]
        .filter(Boolean).join(" ").toLowerCase().includes(findText)) return false;
      return true;
    });

    $("hwCount").textContent = items.length === assignments.length
      ? "Total assignments: " + assignments.length
      : items.length + " of " + assignments.length + " assignments";

    if (!items.length) {
      list.textContent = "No assignments found.";
      return;
    }

    const table = AUI.table(list,
      "minmax(0,2fr) minmax(0,1.2fr) minmax(0,1.2fr) minmax(0,1fr) minmax(0,1.1fr) minmax(0,.8fr) 32px",
      ["ASSIGNMENT", "TEACHER", "BATCH", "DUE", "SUBMITTED", "STATUS", ""]);

    items.forEach(a => {
      const related = submissions.filter(s => s.assignmentId === a.id);
      const reviewed = related.filter(s => s.status === "reviewed").length;

      const line = AUI.row(table, [
        { main: true, text: a.title || "Untitled Assignment", small: "Created " + fmtDate(a.createdAt) },
        { label: "Teacher", text: a.teacherName || "Not recorded" },
        { label: "Batch", text: a.batchName || a.batchId || "–" },
        { label: "Due", text: fmtDue(a.dueDate) },
        { label: "Submitted", text: related.length + " · " + reviewed + " reviewed" },
        { label: "Status", node: a.status === "active" ? AUI.pill("Active", "ok") : AUI.pill("Closed", "off") }
      ]);

      const card = line.more;

      if (a.description) {
        add(card, "div", a.description,
          "white-space:pre-wrap;line-height:1.6;margin:12px 0 4px");
      }

      const attachments = Array.isArray(a.attachments) ? a.attachments : [];

      if (attachments.length) {
        add(card, "p", "Teacher attachments", "font-weight:bold;margin-top:8px");

        attachments.forEach(file => {
          fileRow(
            card,
            file.fileName || "Attachment",
            {
              action: "download-assignment",
              data: { assignmentId: a.id, path: file.path }
            },
            file.fileName,
            { collection: "assignments", docId: a.id }
          );
        });
      }

      const toggle = add(card, "button",
        "View student submissions (" + related.length + ")");
      toggle.type = "button";
      toggle.className = "ea-abtn pri";
      toggle.style.marginTop = "12px";

      const box = document.createElement("div");
      box.style.display = "none";
      card.appendChild(box);

      toggle.addEventListener("click", () => {
        if (box.style.display === "none") {
          box.innerHTML = "";

          if (!related.length) {
            add(box, "p", "No submissions received yet.", MUTED);
          } else {
            related.forEach(s => box.appendChild(buildSubmissionCard(s, false)));
          }

          box.style.display = "block";
        } else {
          box.style.display = "none";
        }
      });
    });
  }

  async function load() {
    list.textContent = "Loading assignments...";

    try {
      const data = await loadAll();
      assignments = data.assignments;
      submissions = data.submissions;

      renderStats();
      fillFilters();
      renderList();

    } catch (error) {
      console.error("Admin homework error:", error);
      list.textContent = "Unable to load data: " + error.message;
    }
  }

  ["hwBatch", "hwTeacher", "hwStatus"].forEach(id => {
    $(id).addEventListener("change", renderList);
  });

  $("hwRefresh").addEventListener("click", load);
  await load();
}

// =====================================
// ADMIN: WRITING & SPEAKING SUBMISSIONS
// =====================================

async function renderSubmissions() {
  const content = $("pageContent");
  if (!content) return;

  content.innerHTML = `
    <div style="padding:5px">
      <h2>Writing &amp; Speaking Submissions</h2>
      <p style="${MUTED}">
        Every student submission with answers, files, scores and feedback.
      </p>
      <button id="sbRefresh" class="tool-item" type="button">
        ↻ Refresh
      </button>

      <label style="display:block;font-size:12px;font-weight:bold;margin-top:12px">
        Search
      </label>
      <input id="sbSearch" type="text" style="${INPUT}"
        placeholder="Student or assignment name...">

      <label style="display:block;font-size:12px;font-weight:bold">
        Batch
      </label>
      <select id="sbBatch" style="${INPUT}">
        <option value="">All batches</option>
      </select>

      <label style="display:block;font-size:12px;font-weight:bold">
        Status
      </label>
      <select id="sbStatus" style="${INPUT}">
        <option value="">All</option>
        <option value="submitted">Needs review</option>
        <option value="reviewed">Reviewed</option>
      </select>

      <label style="display:block;font-size:12px;font-weight:bold">
        Attachment
      </label>
      <select id="sbFile" style="${INPUT}">
        <option value="">All</option>
        <option value="with">With file</option>
        <option value="without">Without file</option>
      </select>

      <div id="sbInfo" style="margin:8px 0;font-weight:bold"></div>
      <div id="sbList">Loading submissions...</div>
      <button id="sbMore" class="tool-item" type="button"
        style="display:none">Show more</button>
    </div>
  `;

  const list = $("sbList");
  const info = $("sbInfo");
  const more = $("sbMore");

  let submissions = [];
  let shown = 30;

  function fillBatches() {
    const batches = {};
    submissions.forEach(s => {
      if (s.batchId) batches[s.batchId] = s.batchName || s.batchId;
    });

    const select = $("sbBatch");
    const previous = select.value;
    select.innerHTML = '<option value="">All batches</option>';

    Object.entries(batches)
      .sort((a, b) => a[1].localeCompare(b[1]))
      .forEach(([id, name]) => {
        const option = document.createElement("option");
        option.value = id;
        option.textContent = name;
        select.appendChild(option);
      });

    select.value = previous;
  }

  function render() {
    const search = $("sbSearch").value.trim().toLowerCase();
    const batch = $("sbBatch").value;
    const status = $("sbStatus").value;
    const file = $("sbFile").value;

    const items = submissions.filter(s => {
      if (batch && s.batchId !== batch) return false;
      if (status && s.status !== status) return false;
      if (file === "with" && !s.filePath) return false;
      if (file === "without" && s.filePath) return false;

      if (search) {
        const text = [
          s.studentName, s.studentEmail, s.assignmentTitle
        ].join(" ").toLowerCase();
        if (!text.includes(search)) return false;
      }

      return true;
    });

    info.textContent =
      "Showing " + Math.min(shown, items.length) + " of " +
      items.length + " submission(s)";

    list.innerHTML = "";

    if (!items.length) {
      list.textContent = "No submissions found.";
      more.style.display = "none";
      return;
    }

    items.slice(0, shown).forEach(s => {
      list.appendChild(buildSubmissionCard(s, true));
    });

    more.style.display = items.length > shown ? "block" : "none";
  }

  async function load() {
    list.textContent = "Loading submissions...";

    try {
      const data = await loadAll();
      submissions = data.submissions;
      shown = 30;
      fillBatches();
      render();

    } catch (error) {
      console.error("Admin submissions error:", error);
      list.textContent = "Unable to load submissions: " + error.message;
    }
  }

  ["sbSearch", "sbBatch", "sbStatus", "sbFile"].forEach(id => {
    $(id).addEventListener("input", () => {
      shown = 30;
      render();
    });
  });

  more.addEventListener("click", () => {
    shown += 30;
    render();
  });

  $("sbRefresh").addEventListener("click", load);
  await load();
}

// =====================================
// CONNECT TO THE APP
// =====================================

onAuthStateChanged(auth, async user => {
  adminProfile = null;
  if (!user) return;

  try {
    const snap = await getDoc(doc(db, "users", user.uid));
    if (snap.exists() && auth.currentUser?.uid === user.uid) {
      adminProfile = { ...snap.data(), uid: user.uid };
    }
  } catch (error) {
    console.error("Admin files profile error:", error);
  }
});

document.addEventListener("click", event => {
  const button = event.target.closest("[data-page]");

  if (!button || !adminProfile ||
      adminProfile.role !== "admin" ||
      adminProfile.status !== "active") {
    return;
  }

  const page = button.dataset.page;
  let handler = null;

  if (page === "adminHomework") handler = renderHomework;
  else if (page === "adminSubmissions") handler = renderSubmissions;

  if (!handler) return;

  event.preventDefault();
  event.stopImmediatePropagation();

  showContent();
  handler();
}, true);