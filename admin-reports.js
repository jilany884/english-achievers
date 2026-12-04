// =====================================================
// ENGLISH ACHIEVERS
// ADMIN: BATCH-WISE PROGRESS + REPORTS & DATA EXPORT
// =====================================================

import * as fb from "./firebase.js";

const {
  auth, db, doc, getDoc, getDocs, collection,
  query, orderBy, limit, onAuthStateChanged
} = fb;

const $ = id => document.getElementById(id);

const CARD =
  "padding:14px 16px;border:1px solid #E1E6EF;border-radius:12px;" +
  "margin:12px 0;background:#fff;color:#17233B";
const BTN =
  "width:100%;padding:13px;margin:6px 0;background:#1746a2;color:white;" +
  "border:0;border-radius:9px;font-weight:bold;text-align:left";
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

function showContent() {
  ["authSection", "pendingSection", "restrictedSection",
   "dashboardSection"].forEach(id => {
    const el = $(id);
    if (el) el.classList.add("hidden");
  });

  const content = $("contentSection");
  if (content) content.classList.remove("hidden");
}

function toMillis(value) {
  if (!value) return 0;
  if (value.toMillis) return value.toMillis();
  const t = new Date(value).getTime();
  return Number.isNaN(t) ? 0 : t;
}

function fmtDate(value) {
  const ms = toMillis(value);
  return ms ? new Date(ms).toLocaleString() : "";
}

function average(numbers) {
  const valid = numbers.map(Number).filter(n => !Number.isNaN(n));
  if (!valid.length) return null;
  return valid.reduce((a, b) => a + b, 0) / valid.length;
}

function fmtAvg(value) {
  return value === null ? "–" : value.toFixed(1);
}

function batchIdsOf(teacher) {
  return (Array.isArray(teacher.assignedBatches)
    ? teacher.assignedBatches : [])
    .map(item => typeof item === "string" ? item : item?.id)
    .filter(Boolean);
}

function statGrid(parent, stats) {
  const grid = document.createElement("div");
  grid.style.cssText =
    "display:grid;grid-template-columns:repeat(2,minmax(0,1fr));" +
    "gap:10px;margin:14px 0";

  stats.forEach(([label, value]) => {
    const box = document.createElement("div");
    box.style.cssText =
      "padding:12px;border:1px solid #E1E6EF;border-radius:10px;" +
      "background:#fff;color:#17233B";
    add(box, "p", label, MUTED);
    add(box, "h2", String(value), "margin:6px 0 0;font-size:22px");
    grid.appendChild(box);
  });

  parent.appendChild(grid);
}

function progressBar(parent, percent) {
  const bar = document.createElement("div");
  bar.style.cssText =
    "height:9px;background:#E8EDFF;border-radius:6px;margin:8px 0;" +
    "overflow:hidden";

  const fill = document.createElement("div");
  fill.style.cssText =
    "height:100%;background:#1746a2;width:" +
    Math.max(0, Math.min(100, percent)) + "%";

  bar.appendChild(fill);
  parent.appendChild(bar);
}

function downloadCsv(filename, rows) {
  const csv = rows.map(row =>
    row.map(value =>
      '"' + String(value ?? "").replace(/"/g, '""') + '"'
    ).join(",")
  ).join("\n");

  const blob = new Blob(["﻿" + csv], {
    type: "text/csv;charset=utf-8"
  });

  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");

  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  link.remove();

  setTimeout(() => URL.revokeObjectURL(url), 5000);
}

function logExport(name, count) {
  if (typeof fb.logActivity === "function") {
    fb.logActivity(
      "other",
      "Admin exported report: " + name + " (" + count + " rows)"
    );
  }
}

async function loadAll() {
  const [usersSnap, batchesSnap, assignmentsSnap, submissionsSnap] =
    await Promise.all([
      getDocs(collection(db, "users")),
      getDocs(collection(db, "batches")),
      getDocs(collection(db, "assignments")),
      getDocs(collection(db, "submissions"))
    ]);

  const list = snap => {
    const items = [];
    snap.forEach(d => items.push({ id: d.id, ...d.data() }));
    return items;
  };

  const users = list(usersSnap);

  return {
    users,
    students: users.filter(u => u.role === "student"),
    teachers: users.filter(u => u.role === "teacher"),
    batches: list(batchesSnap)
      .sort((a, b) => (a.name || "").localeCompare(b.name || "")),
    assignments: list(assignmentsSnap),
    submissions: list(submissionsSnap)
  };
}

// Builds the numbers for one batch. Used by both pages.
function batchStats(batch, data) {
  const students = data.students.filter(
    s => s.batchId === batch.id && s.status === "active"
  );

  const teachers = data.teachers.filter(
    t => batchIdsOf(t).includes(batch.id)
  );

  const assignments = data.assignments.filter(a => a.batchId === batch.id);
  const activeAssignments = assignments.filter(a => a.status === "active");

  const submissions = data.submissions.filter(s => s.batchId === batch.id);
  const reviewed = submissions.filter(s => s.status === "reviewed");
  const waiting = submissions.filter(s => s.status !== "reviewed");

  const expected = students.length * assignments.length;
  const completion = expected
    ? Math.round((submissions.length / expected) * 100)
    : 0;

  return {
    students, teachers, assignments, activeAssignments,
    submissions, reviewed, waiting, expected, completion,
    avg: average(reviewed.map(s => s.score))
  };
}

// =====================================
// BATCH-WISE PROGRESS
// =====================================

async function renderBatchProgress() {
  const content = $("pageContent");
  if (!content) return;

  content.innerHTML = `
    <div style="padding:5px">
      <h2>Batch-wise Progress</h2>
      <p style="${MUTED}">
        Students, teachers, homework completion and scores for every batch.
        Tap a batch to see each student.
      </p>
      <button id="bpRefresh" class="tool-item" type="button">
        ↻ Refresh
      </button>
      <div id="bpSummary"></div>
      <div id="bpList">Loading batches...</div>
    </div>
  `;

  const summary = $("bpSummary");
  const list = $("bpList");

  async function load() {
    list.textContent = "Loading batches...";
    summary.innerHTML = "";

    try {
      const data = await loadAll();

      const unassigned = data.students.filter(
        s => !s.batchId && s.status === "active"
      ).length;

      const allReviewed = data.submissions.filter(
        s => s.status === "reviewed"
      );

      statGrid(summary, [
        ["Batches", data.batches.length],
        ["Active students", data.students.filter(
          s => s.status === "active").length],
        ["Unassigned students", unassigned],
        ["Overall average score",
          fmtAvg(average(allReviewed.map(s => s.score)))]
      ]);

      list.innerHTML = "";

      if (!data.batches.length) {
        list.textContent = "No batches created yet.";
        return;
      }

      data.batches.forEach(batch => {
        list.appendChild(buildBatchCard(batch, data));
      });

    } catch (error) {
      console.error("Batch progress error:", error);
      list.textContent = "Unable to load batch progress: " + error.message;
    }
  }

  $("bpRefresh").addEventListener("click", load);
  await load();
}

function buildBatchCard(batch, data) {
  const stats = batchStats(batch, data);

  const card = document.createElement("div");
  card.style.cssText = CARD + ";cursor:pointer";

  add(card, "h3", batch.name || "Unnamed Batch");

  if (batch.status === "active") {
    badge(card, "Active batch", "#E7F8EF", "#16865B");
  } else {
    badge(card, batch.status || "Unknown", "#EEE", "#666");
  }

  if (stats.waiting.length) {
    badge(card, stats.waiting.length + " waiting for review",
      "#FFF3DC", "#9A6A00");
  }

  add(card, "p",
    "👥 Students: " + stats.students.length +
    "   👨‍🏫 Teachers: " + stats.teachers.length);

  add(card, "p",
    "📋 Assignments: " + stats.assignments.length +
    " (" + stats.activeAssignments.length + " active)");

  add(card, "p",
    "📝 Submissions: " + stats.submissions.length +
    " of " + stats.expected + " expected  |  Reviewed: " +
    stats.reviewed.length);

  add(card, "p", "Homework completion: " + stats.completion + "%",
    "font-weight:bold;margin-top:6px");
  progressBar(card, stats.completion);

  add(card, "p", "Average score: " + fmtAvg(stats.avg),
    "font-weight:bold");

  add(card, "p",
    "Teachers: " + (stats.teachers.map(t => t.name || t.email)
      .join(", ") || "None assigned"),
    MUTED);

  const details = document.createElement("div");
  details.style.display = "none";
  card.appendChild(details);

  const hint = add(card, "p", "▼ Tap to see students",
    "color:#1746a2;font-size:13px;font-weight:bold;margin-top:8px");

  card.addEventListener("click", () => {
    const open = details.style.display === "none";

    if (open && !details.childElementCount) {
      fillStudentList(details, stats);
    }

    details.style.display = open ? "block" : "none";
    hint.textContent = open ? "▲ Hide students" : "▼ Tap to see students";
  });

  return card;
}

function fillStudentList(box, stats) {
  box.style.cssText = "margin-top:10px;border-top:1px solid #E1E6EF";

  if (!stats.students.length) {
    add(box, "p", "No active students in this batch.",
      MUTED + ";margin-top:10px");
    return;
  }

  const total = stats.assignments.length;

  const rows = stats.students.map(student => {
    const theirs = stats.submissions.filter(
      s => s.studentId === student.id
    );
    const reviewed = theirs.filter(s => s.status === "reviewed");

    return {
      student,
      submitted: theirs.length,
      reviewed: reviewed.length,
      avg: average(reviewed.map(s => s.score))
    };
  });

  rows.sort((a, b) => (b.avg ?? -1) - (a.avg ?? -1));

  rows.forEach(row => {
    const item = document.createElement("div");
    item.style.cssText =
      "padding:10px 0;border-bottom:1px solid #F0F2F6";

    add(item, "strong", row.student.name || "Student");

    add(item, "p",
      "Submitted " + row.submitted + " of " + total +
      "  |  Reviewed " + row.reviewed +
      "  |  Average " + fmtAvg(row.avg),
      MUTED);

    if (total && row.submitted === 0) {
      badge(item, "No submissions yet", "#FDECEC", "#C0392B");
    } else if (total && row.submitted < total) {
      badge(item, "Some work missing", "#FFF3DC", "#9A6A00");
    } else if (total) {
      badge(item, "Up to date", "#E7F8EF", "#16865B");
    }

    box.appendChild(item);
  });
}

// =====================================
// REPORTS & DATA EXPORT
// =====================================

async function renderReports() {
  const content = $("pageContent");
  if (!content) return;

  content.innerHTML = `
    <div style="padding:5px">
      <h2>Reports &amp; Data Export</h2>
      <p style="${MUTED}">
        Download platform data as CSV files. They open in Excel,
        Google Sheets or any spreadsheet app.
      </p>
      <button id="rpRefresh" class="tool-item" type="button">
        ↻ Refresh
      </button>
      <div id="rpSummary"></div>
      <h3 style="margin:18px 0 6px">Download reports</h3>
      <div id="rpButtons">Loading data...</div>
      <p id="rpMessage" style="margin-top:10px;font-size:13px"></p>
    </div>
  `;

  const summary = $("rpSummary");
  const buttons = $("rpButtons");
  const message = $("rpMessage");

  let data = null;

  function addReport(label, filename, build) {
    const button = add(buttons, "button", label, BTN);
    button.type = "button";

    button.addEventListener("click", async () => {
      const oldText = button.textContent;
      button.disabled = true;
      button.textContent = "Preparing...";
      message.textContent = "";

      try {
        const rows = await build();
        downloadCsv(filename, rows);
        logExport(label.replace(/^\S+\s/, ""), rows.length - 1);

        message.style.color = "#16865B";
        message.textContent =
          "✓ " + filename + " downloaded (" + (rows.length - 1) + " rows).";

      } catch (error) {
        console.error("Report error:", error);
        message.style.color = "#D34A4A";
        message.textContent = "Could not create report: " + error.message;
      } finally {
        button.disabled = false;
        button.textContent = oldText;
      }
    });
  }

  function buildButtons() {
    buttons.innerHTML = "";

    const batchName = id =>
      (data.batches.find(b => b.id === id) || {}).name || id || "";

    addReport("👥 Students", "students.csv", () => [
      ["Name", "Email", "Status", "Batch", "Registered",
       "Submissions", "Reviewed", "Average score"],
      ...data.students.map(s => {
        const theirs = data.submissions.filter(x => x.studentId === s.id);
        const reviewed = theirs.filter(x => x.status === "reviewed");
        return [
          s.name, s.email, s.status, s.batchName || batchName(s.batchId),
          fmtDate(s.createdAt), theirs.length, reviewed.length,
          fmtAvg(average(reviewed.map(x => x.score)))
        ];
      })
    ]);

    addReport("👨‍🏫 Teachers", "teachers.csv", () => [
      ["Name", "Email", "Status", "Assigned batches",
       "Assignments created", "Reviews given"],
      ...data.teachers.map(t => [
        t.name, t.email, t.status,
        batchIdsOf(t).map(batchName).join("; "),
        data.assignments.filter(a => a.teacherId === t.id).length,
        data.submissions.filter(s => s.reviewedBy === t.id).length
      ])
    ]);

    addReport("🏫 Batch summary", "batch-summary.csv", () => [
      ["Batch", "Status", "Students", "Teachers", "Assignments",
       "Submissions", "Expected", "Completion %", "Reviewed",
       "Waiting for review", "Average score"],
      ...data.batches.map(b => {
        const s = batchStats(b, data);
        return [
          b.name, b.status, s.students.length, s.teachers.length,
          s.assignments.length, s.submissions.length, s.expected,
          s.completion, s.reviewed.length, s.waiting.length, fmtAvg(s.avg)
        ];
      })
    ]);

    addReport("📋 Assignments", "assignments.csv", () => [
      ["Title", "Teacher", "Batch", "Status", "Due date", "Created",
       "Attachments", "Submissions", "Reviewed"],
      ...data.assignments
        .sort((a, b) => toMillis(b.createdAt) - toMillis(a.createdAt))
        .map(a => {
          const subs = data.submissions.filter(s => s.assignmentId === a.id);
          return [
            a.title, a.teacherName, a.batchName || batchName(a.batchId),
            a.status, a.dueDate || "", fmtDate(a.createdAt),
            Array.isArray(a.attachments) ? a.attachments.length : 0,
            subs.length, subs.filter(s => s.status === "reviewed").length
          ];
        })
    ]);

    addReport("📝 Submissions & scores", "submissions.csv", () => [
      ["Student", "Email", "Batch", "Assignment", "Status", "Score",
       "Feedback", "Reviewed by", "Submitted", "Last updated",
       "File attached", "Answer"],
      ...data.submissions
        .sort((a, b) => toMillis(b.submittedAt) - toMillis(a.submittedAt))
        .map(s => [
          s.studentName, s.studentEmail, s.batchName || batchName(s.batchId),
          s.assignmentTitle, s.status, s.score ?? "", s.feedback || "",
          s.reviewedByName || "", fmtDate(s.submittedAt),
          fmtDate(s.updatedAt), s.filePath ? (s.fileName || "Yes") : "No",
          s.answerText || ""
        ])
    ]);

    addReport("🛡️ Activity log (latest 1000)", "activity-log.csv",
      async () => {
        const snap = await getDocs(query(
          collection(db, "activityLogs"),
          orderBy("createdAt", "desc"),
          limit(1000)
        ));

        const rows = [["Time", "Done by", "Email", "Role", "Type",
          "Action", "Collection", "Document"]];

        snap.forEach(d => {
          const log = d.data();
          rows.push([
            fmtDate(log.createdAt), log.actorName, log.actorEmail,
            log.actorRole, log.category, log.action,
            log.collection, log.docId
          ]);
        });

        return rows;
      });
  }

  async function load() {
    buttons.textContent = "Loading data...";
    summary.innerHTML = "";
    message.textContent = "";

    try {
      data = await loadAll();

      const reviewed = data.submissions.filter(s => s.status === "reviewed");

      statGrid(summary, [
        ["Students", data.students.length],
        ["Teachers", data.teachers.length],
        ["Batches", data.batches.length],
        ["Assignments", data.assignments.length],
        ["Submissions", data.submissions.length],
        ["Average score", fmtAvg(average(reviewed.map(s => s.score)))]
      ]);

      buildButtons();

    } catch (error) {
      console.error("Reports error:", error);
      buttons.textContent = "Unable to load data: " + error.message;
    }
  }

  $("rpRefresh").addEventListener("click", load);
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
    console.error("Admin reports profile error:", error);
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

  if (page === "adminBatchProgress") handler = renderBatchProgress;
  else if (page === "adminReports") handler = renderReports;

  if (!handler) return;

  event.preventDefault();
  event.stopImmediatePropagation();

  showContent();
  handler();
}, true);