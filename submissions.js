import { callStorageFunction } from "./supabase.js";

import {
  auth, db, doc, setDoc, getDoc, updateDoc, serverTimestamp,
  collection, getDocs, query, where, onAuthStateChanged
} from "./firebase.js";
import { emptyCard } from "./ea-premium.js";

const $ = id => document.getElementById(id);

const CARD =
  "padding:16px;border:1px solid #E1E6EF;border-radius:12px;" +
  "margin:12px 0;background:#fff;color:#17233B";
const INPUT =
  "width:100%;box-sizing:border-box;padding:12px;margin:7px 0 12px";
const BTN =
  "padding:12px 14px;background:#1746a2;color:white;border:0;" +
  "border-radius:8px;font-weight:bold";
const SMALL_BTN =
  "padding:9px 12px;background:#1746a2;color:white;border:0;" +
  "border-radius:7px";
const MUTED = "color:#65718A;font-size:13px";

const ALLOWED_TYPES = ["application/pdf", "image/jpeg", "image/png"];
const MAX_SIZE = 10 * 1024 * 1024;

let cachedProfile = null;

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

function toMillis(value) {
  if (!value) return 0;
  if (value.toMillis) return value.toMillis();
  const t = new Date(value).getTime();
  return Number.isNaN(t) ? 0 : t;
}

const nice = d => d.toLocaleString("en-GB", { day: "numeric", month: "long", hour: "numeric", minute: "2-digit", hour12: true });
function fmtDate(value) {
  if (!value) return "Not specified";
  if (value.toDate) return nice(value.toDate());
  const d = new Date(value);
  return Number.isNaN(d.getTime()) ? String(value) : nice(d);
}

function fmtDue(value) {
  if (!value || typeof value !== "string") return "No due date";
  const d = new Date(value + "T00:00:00");
  return Number.isNaN(d.getTime()) ? value : d.toLocaleDateString("en-GB", { weekday: "long", day: "numeric", month: "long" }).replace(",", "");
}

function isOverdue(value) {
  if (!value || typeof value !== "string") return false;
  const d = new Date(value + "T23:59:59");
  return !Number.isNaN(d.getTime()) && Date.now() > d.getTime();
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

async function loadActiveProfile(role) {
  const user = auth.currentUser;
  if (!user) throw new Error("Please login again.");

  const snap = await getDoc(doc(db, "users", user.uid));
  if (!snap.exists()) throw new Error("Profile not found.");

  const profile = { ...snap.data(), uid: user.uid };

  if (profile.role !== role || profile.status !== "active") {
    throw new Error("Your " + role + " account is not active.");
  }

  return profile;
}

function fileError(file) {
  if (!ALLOWED_TYPES.includes(file.type)) {
    return "Only PDF, JPG and PNG files are allowed.";
  }
  if (file.size > MAX_SIZE) {
    return file.name + " exceeds the 10 MB limit.";
  }
  if (file.size === 0) {
    return "The selected file is empty.";
  }
  return "";
}

async function downloadFile(payload, button) {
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
  } catch (error) {
    if (win) win.close();
    alert("Download failed: " + error.message);
  } finally {
    button.disabled = false;
    button.textContent = oldText;
  }
}

// =====================================
// STUDENT: MY ASSIGNMENTS + SUBMIT
// =====================================

async function renderStudentAssignments() {
  const content = $("pageContent");
  if (!content) return;

  content.innerHTML = `
    <div style="padding:5px">
      <h2>My Assignments</h2>
      <p style="${MUTED}">
        Read the instructions, download files and submit your work.
      </p>
      <button id="saRefresh" class="tool-item" type="button">
        ↻ Refresh Assignments
      </button>
      <div id="saMessage" style="margin:12px 0"></div>
      <div id="saList">Loading assignments...</div>
    </div>
  `;

  const message = $("saMessage");
  const list = $("saList");

  async function load() {
    message.textContent = "";
    list.textContent = "Loading assignments...";

    try {
      const profile = await loadActiveProfile("student");

      if (!profile.batchId) {
        list.textContent = "You have not been assigned to a batch yet.";
        return;
      }

      const [assignmentSnap, submissionSnap] = await Promise.all([
        getDocs(query(
          collection(db, "assignments"),
          where("batchId", "==", profile.batchId),
          where("status", "==", "active")
        )),
        getDocs(query(
          collection(db, "submissions"),
          where("studentId", "==", profile.uid)
        ))
      ]);

      const mine = {};
      submissionSnap.forEach(d => {
        const data = d.data();
        mine[data.assignmentId] = { id: d.id, ...data };
      });

      const assignments = [];
      assignmentSnap.forEach(d => {
        assignments.push({ id: d.id, ...d.data() });
      });

      assignments.sort(
        (a, b) => toMillis(b.createdAt) - toMillis(a.createdAt)
      );

      list.innerHTML = "";

      if (!assignments.length) {
        list.textContent = "";
        emptyCard(list, { icon: "clipboard", title: "No homework yet", text: "When your teacher gives homework to your batch, it will show here with its due date." });
        return;
      }

      assignments.forEach(assignment => {
        list.appendChild(
          buildAssignmentCard(
            assignment, mine[assignment.id] || null, profile, load
          )
        );
      });

    } catch (error) {
      console.error("Student assignments error:", error);
      message.style.color = "#D34A4A";
      message.textContent = error.message;
      list.textContent = "Unable to load assignments.";
    }
  }

  $("saRefresh").addEventListener("click", load);
  await load();
}

function buildAssignmentCard(assignment, existing, profile, reload) {
  const card = document.createElement("div");
  card.style.cssText = CARD;

  add(card, "h3", assignment.title || "Untitled Assignment");
  add(card, "p", "Teacher: " + (assignment.teacherName || "Teacher"),
    MUTED);

  const dueRow = add(card, "p", "Due: " + fmtDue(assignment.dueDate),
    MUTED);

  if (isOverdue(assignment.dueDate) &&
      (!existing || existing.status !== "reviewed")) {
    badge(dueRow, "Past due date", "#FDECEC", "#C0392B");
  }

  add(card, "div", assignment.description || "",
    "white-space:pre-wrap;line-height:1.6;margin:12px 0");

  const attachments = Array.isArray(assignment.attachments)
    ? assignment.attachments : [];

  if (attachments.length) {
    add(card, "h4", "Teacher Attachments");

    attachments.forEach(file => {
      const row = document.createElement("div");
      row.style.cssText =
        "display:flex;justify-content:space-between;align-items:center;" +
        "gap:10px;margin:8px 0;padding:10px;" +
        "background:rgba(120,120,120,.08);border-radius:8px";

      add(row, "span", "📎 " + (file.fileName || "Attachment"),
        "word-break:break-word");

      const button = add(row, "button", "Download", SMALL_BTN);
      button.type = "button";

      button.addEventListener("click", () => {
        downloadFile({
          action: "download-assignment",
          data: { assignmentId: assignment.id, path: file.path }
        }, button);
      });

      card.appendChild(row);
    });
  }

  // ----- Submission area -----

  const box = document.createElement("div");
  box.style.cssText =
    "margin-top:16px;padding-top:14px;border-top:1px solid #E1E6EF";
  card.appendChild(box);

  add(box, "h4", "Your Submission");

  if (existing) {
    if (existing.status === "reviewed") {
      badge(box, "✓ Reviewed", "#E7F8EF", "#16865B");
    } else {
      badge(box, "Submitted – waiting for review", "#E8EDFF", "#344A9A");
    }

    add(box, "p",
      "Last updated: " + fmtDate(existing.updatedAt || existing.submittedAt),
      MUTED);

    if (existing.answerText) {
      add(box, "div", existing.answerText,
        "white-space:pre-wrap;line-height:1.6;padding:12px;margin:8px 0;" +
        "background:rgba(128,128,128,.10);border-radius:8px");
    }

    if (existing.filePath) {
      const row = document.createElement("div");
      row.style.cssText =
        "display:flex;justify-content:space-between;align-items:center;" +
        "gap:10px;margin:8px 0";

      add(row, "span", "📎 " + (existing.fileName || "Your file"),
        "word-break:break-word");

      const button = add(row, "button", "Open", SMALL_BTN);
      button.type = "button";

      button.addEventListener("click", () => {
        downloadFile({
          action: "download-submission",
          data: { submissionId: existing.id }
        }, button);
      });

      box.appendChild(row);
    }

    if (existing.status === "reviewed") {
      const result = document.createElement("div");
      result.style.cssText =
        "margin-top:12px;padding:12px;background:#F5F7FB;" +
        "border-radius:10px";

      add(result, "strong", "Score: " + (existing.score != null ? existing.score : "not given"));
      if (existing.feedback) {
        add(result, "p", "Teacher feedback: " + existing.feedback,
          "white-space:pre-wrap;line-height:1.6;margin-top:8px");
      }
      box.appendChild(result);
      return card;
    }
  } else {
    add(box, "p", "You have not submitted this assignment yet.", MUTED);
  }

  // ----- Submit / update form -----

  const answer = document.createElement("textarea");
  answer.rows = 6;
  answer.maxLength = 20000;
  answer.placeholder = "Write your answer here...";
  answer.style.cssText = INPUT;
  answer.value = existing ? (existing.answerText || "") : "";
  box.appendChild(answer);

  add(box, "label", existing
    ? "Replace attached file (optional, PDF / JPG / PNG, max 10 MB)"
    : "Attach a file (optional, PDF / JPG / PNG, max 10 MB)",
    "display:block;font-size:12px;font-weight:bold");

  const fileInput = document.createElement("input");
  fileInput.type = "file";
  fileInput.accept =
    ".pdf,.jpg,.jpeg,.png,application/pdf,image/jpeg,image/png";
  fileInput.style.cssText = INPUT;
  box.appendChild(fileInput);

  const submit = add(box, "button",
    existing ? "Update Submission" : "Submit Assignment", BTN);
  submit.type = "button";
  submit.style.width = "100%";

  const feedback = add(box, "p", "", "margin-top:10px;font-size:13px");

  submit.addEventListener("click", async () => {
    const text = answer.value.trim();
    const file = fileInput.files[0] || null;

    feedback.style.color = "#D34A4A";

    if (!text && !file && !(existing && existing.filePath)) {
      feedback.textContent = "Write an answer or attach a file first.";
      return;
    }

    if (file) {
      const problem = fileError(file);
      if (problem) {
        feedback.textContent = problem;
        return;
      }
    }

    submit.disabled = true;
    submit.textContent = "Submitting...";
    feedback.textContent = "";

    try {
      let fileData = null;

      if (file) {
        const uploaded = await callStorageFunction({
          action: "upload-submission",
          data: { assignmentId: assignment.id },
          file
        });

        if (!uploaded || !uploaded.path) {
          throw new Error("Storage did not return a file path.");
        }

        fileData = {
          filePath: uploaded.path,
          fileName: uploaded.fileName || file.name,
          fileType: uploaded.contentType || file.type,
          fileSize: uploaded.size || file.size
        };
      }

      const ref = doc(db, "submissions", assignment.id + "_" + profile.uid);

      if (existing) {
        await updateDoc(ref, {
          answerText: text,
          ...(fileData || {}),
          updatedAt: serverTimestamp()
        });
      } else {
        await setDoc(ref, {
          assignmentId: assignment.id,
          assignmentTitle: assignment.title || "",
          batchId: profile.batchId,
          batchName: profile.batchName || assignment.batchName || "",
          studentId: profile.uid,
          studentName: profile.name || "Student",
          studentEmail: profile.email || "",
          answerText: text,
          filePath: fileData ? fileData.filePath : null,
          fileName: fileData ? fileData.fileName : null,
          fileType: fileData ? fileData.fileType : null,
          fileSize: fileData ? fileData.fileSize : null,
          status: "submitted",
          submittedAt: serverTimestamp(),
          updatedAt: serverTimestamp()
        });
      }

      await reload();

    } catch (error) {
      console.error("Submission error:", error);
      feedback.style.color = "#D34A4A";
      feedback.textContent = "Could not submit: " + error.message;
      submit.disabled = false;
      submit.textContent =
        existing ? "Update Submission" : "Submit Assignment";
    }
  });

  return card;
}

// =====================================
// STUDENT: MY RESULTS
// =====================================

async function renderStudentResults() {
  const content = $("pageContent");
  if (!content) return;

  content.innerHTML = `
    <div style="padding:5px">
      <h2>My Results</h2>
      <p style="${MUTED}">Scores and feedback from your teachers.</p>
      <button id="srRefresh" class="tool-item" type="button">
        ↻ Refresh Results
      </button>
      <div id="srSummary" style="margin:12px 0"></div>
      <div id="srList">Loading results...</div>
    </div>
  `;

  const summary = $("srSummary");
  const list = $("srList");

  async function load() {
    list.textContent = "Loading results...";
    summary.textContent = "";

    try {
      const profile = await loadActiveProfile("student");

      const snap = await getDocs(query(
        collection(db, "submissions"),
        where("studentId", "==", profile.uid)
      ));

      const items = [];
      snap.forEach(d => items.push({ id: d.id, ...d.data() }));

      items.sort((a, b) =>
        toMillis(b.updatedAt || b.submittedAt) -
        toMillis(a.updatedAt || a.submittedAt)
      );

      list.innerHTML = "";

      if (!items.length) {
        list.textContent = "You have not submitted any work yet.";
        return;
      }

      const reviewed = items.filter(i => i.status === "reviewed");
      const scores = reviewed
        .map(i => Number(i.score))
        .filter(n => !Number.isNaN(n));

      const average = scores.length
        ? (scores.reduce((a, b) => a + b, 0) / scores.length).toFixed(1)
        : "–";

      summary.textContent =
        "Submitted: " + items.length +
        "  |  Reviewed: " + reviewed.length +
        "  |  Average score: " + average;
      summary.style.cssText = "margin:12px 0;font-weight:bold";

      items.forEach(item => {
        const card = document.createElement("div");
        card.style.cssText = CARD;

        add(card, "h3", item.assignmentTitle || "Assignment");
        add(card, "p", "Submitted: " + fmtDate(item.submittedAt), MUTED);

        if (item.status === "reviewed") {
          badge(card, "✓ Reviewed", "#E7F8EF", "#16865B");
          add(card, "p", "Score: " + (item.score != null ? item.score : "not given"),
            "font-size:20px;font-weight:bold;margin:8px 0");
          if (item.feedback) {
            add(card, "p", "Feedback: " + item.feedback,
              "white-space:pre-wrap;line-height:1.6");
          }
        } else {
          badge(card, "Waiting for review", "#E8EDFF", "#344A9A");
        }

        list.appendChild(card);
      });

    } catch (error) {
      console.error("Student results error:", error);
      list.textContent = "Unable to load results: " + error.message;
    }
  }

  $("srRefresh").addEventListener("click", load);
  await load();
}

// =====================================
// TEACHER: STUDENT SUBMISSIONS + REVIEW
// =====================================

async function renderTeacherSubmissions() {
  const content = $("pageContent");
  if (!content) return;

  content.innerHTML = `
    <div style="padding:5px">
      <h2>Student Submissions</h2>
      <p style="${MUTED}">
        Review the work submitted by students in your batches.
      </p>
      <button id="tsRefresh" class="tool-item" type="button">
        ↻ Refresh Submissions
      </button>

      <label style="display:block;font-size:12px;font-weight:bold;margin-top:14px">
        Batch
      </label>
      <select id="tsBatch" style="${INPUT}">
        <option value="">All my batches</option>
      </select>

      <label style="display:block;font-size:12px;font-weight:bold">
        Status
      </label>
      <select id="tsStatus" style="${INPUT}">
        <option value="">All</option>
        <option value="submitted">Needs review</option>
        <option value="reviewed">Reviewed</option>
      </select>

      <div id="tsCount" style="margin:8px 0;font-weight:bold"></div>
      <div id="tsList">Loading submissions...</div>
    </div>
  `;

  const batchFilter = $("tsBatch");
  const statusFilter = $("tsStatus");
  const count = $("tsCount");
  const list = $("tsList");

  let profile = null;
  let submissions = [];

  function renderList() {
    list.innerHTML = "";

    const filtered = submissions.filter(s => {
      if (batchFilter.value && s.batchId !== batchFilter.value) {
        return false;
      }
      if (statusFilter.value && s.status !== statusFilter.value) {
        return false;
      }
      return true;
    });

    count.textContent = "Showing " + filtered.length + " submission(s)";

    if (!filtered.length) {
      list.textContent = "No submissions found.";
      return;
    }

    filtered.forEach(s => list.appendChild(buildReviewCard(s)));
  }

  function buildReviewCard(s) {
    const card = document.createElement("div");
    card.style.cssText = CARD;

    add(card, "h3", s.studentName || "Student");
    add(card, "p", s.studentEmail || "", MUTED);
    add(card, "p", "Assignment: " + (s.assignmentTitle || "Untitled"));
    add(card, "p", "Batch: " + (s.batchName || s.batchId), MUTED);
    add(card, "p", "Submitted: " + fmtDate(s.submittedAt), MUTED);

    if (toMillis(s.updatedAt) - toMillis(s.submittedAt) > 5000) {
      add(card, "p", "Updated: " + fmtDate(s.updatedAt), MUTED);
    }

    const status = badge(
      card, "", "#E8EDFF", "#344A9A"
    );

    function paintStatus() {
      if (s.status === "reviewed") {
        status.textContent = "✓ Reviewed";
        status.style.background = "#E7F8EF";
        status.style.color = "#16865B";
      } else {
        status.textContent = "Needs review";
        status.style.background = "#FFF3DC";
        status.style.color = "#9A6A00";
      }
    }
    paintStatus();

    if (s.answerText) {
      add(card, "div", s.answerText,
        "white-space:pre-wrap;line-height:1.6;padding:12px;margin:10px 0;" +
        "background:rgba(128,128,128,.10);border-radius:8px");
    } else {
      add(card, "p", "No written answer.", MUTED);
    }

    if (s.filePath) {
      const row = document.createElement("div");
      row.style.cssText =
        "display:flex;justify-content:space-between;align-items:center;" +
        "gap:10px;margin:8px 0";

      add(row, "span", "📎 " + (s.fileName || "Student file"),
        "word-break:break-word");

      const open = add(row, "button", "Open", SMALL_BTN);
      open.type = "button";

      open.addEventListener("click", () => {
        downloadFile({
          action: "download-submission",
          data: { submissionId: s.id }
        }, open);
      });

      card.appendChild(row);
    }

    // ----- Review form -----

    const form = document.createElement("div");
    form.style.cssText =
      "margin-top:14px;padding-top:12px;border-top:1px solid #E1E6EF";
    card.appendChild(form);

    add(form, "label", "Score (0 to 9)",
      "display:block;font-size:12px;font-weight:bold");

    const score = document.createElement("input");
    score.type = "number";
    score.min = "0";
    score.max = "9";
    score.step = "0.5";
    score.style.cssText = INPUT;
    if (s.score !== undefined && s.score !== null) score.value = s.score;
    form.appendChild(score);

    add(form, "label", "Feedback for the student",
      "display:block;font-size:12px;font-weight:bold");

    const feedbackBox = document.createElement("textarea");
    feedbackBox.rows = 4;
    feedbackBox.maxLength = 5000;
    feedbackBox.style.cssText = INPUT;
    feedbackBox.value = s.feedback || "";
    form.appendChild(feedbackBox);

    const save = add(form, "button",
      s.status === "reviewed" ? "Update Review" : "Save Review", BTN);
    save.type = "button";
    save.style.width = "100%";

    const note = add(form, "p", "", "margin-top:10px;font-size:13px");

    save.addEventListener("click", async () => {
      const value = parseFloat(score.value);

      note.style.color = "#D34A4A";

      if (Number.isNaN(value) || value < 0 || value > 9) {
        note.textContent = "Enter a score between 0 and 9.";
        return;
      }

      save.disabled = true;
      save.textContent = "Saving...";
      note.textContent = "";

      try {
        const feedbackText = feedbackBox.value.trim();

        await updateDoc(doc(db, "submissions", s.id), {
          status: "reviewed",
          score: value,
          feedback: feedbackText,
          reviewedBy: profile.uid,
          reviewedByName: profile.name || "Teacher",
          reviewedAt: serverTimestamp()
        });

        s.status = "reviewed";
        s.score = value;
        s.feedback = feedbackText;

        paintStatus();
        note.style.color = "#16865B";
        note.textContent = "✓ Review saved.";
        save.textContent = "Update Review";

      } catch (error) {
        console.error("Review error:", error);
        note.textContent = "Could not save: " + error.message;
        save.textContent =
          s.status === "reviewed" ? "Update Review" : "Save Review";
      } finally {
        save.disabled = false;
      }
    });

    return card;
  }

  async function load() {
    list.textContent = "Loading submissions...";
    count.textContent = "";

    try {
      profile = await loadActiveProfile("teacher");

      const ids = (Array.isArray(profile.assignedBatches)
        ? profile.assignedBatches : [])
        .map(item => typeof item === "string" ? item : item?.id)
        .filter(Boolean);

      if (!ids.length) {
        list.textContent =
          "You have no assigned batches. Please contact Admin.";
        return;
      }

      const batchNames = {};

      await Promise.all(ids.map(async id => {
        const snap = await getDoc(doc(db, "batches", id));
        if (snap.exists()) {
          batchNames[id] = snap.data().name || id;
        }
      }));

      const previous = batchFilter.value;
      batchFilter.innerHTML = '<option value="">All my batches</option>';

      ids.forEach(id => {
        if (!batchNames[id]) return;
        const option = document.createElement("option");
        option.value = id;
        option.textContent = batchNames[id];
        batchFilter.appendChild(option);
      });

      batchFilter.value = previous;

      const snaps = await Promise.all(ids.map(id =>
        getDocs(query(
          collection(db, "submissions"),
          where("batchId", "==", id)
        ))
      ));

      submissions = [];
      snaps.forEach(snap => {
        snap.forEach(d => submissions.push({ id: d.id, ...d.data() }));
      });

      submissions.sort((a, b) =>
        toMillis(b.updatedAt || b.submittedAt) -
        toMillis(a.updatedAt || a.submittedAt)
      );

      renderList();

    } catch (error) {
      console.error("Teacher submissions error:", error);
      list.textContent = "Unable to load submissions: " + error.message;
    }
  }

  batchFilter.addEventListener("change", renderList);
  statusFilter.addEventListener("change", renderList);
  $("tsRefresh").addEventListener("click", load);

  await load();
}

// =====================================
// CONNECT TO THE APP
// =====================================

onAuthStateChanged(auth, async user => {
  cachedProfile = null;
  if (!user) return;

  try {
    const snap = await getDoc(doc(db, "users", user.uid));
    if (snap.exists() && auth.currentUser?.uid === user.uid) {
      cachedProfile = { ...snap.data(), uid: user.uid };
    }
  } catch (error) {
    console.error("Submissions profile error:", error);
  }
});

// Runs before the main app's click handler, and takes over only
// the pages built here.
document.addEventListener("click", event => {
  const button = event.target.closest("[data-page]");
  if (!button || !cachedProfile || cachedProfile.status !== "active") {
    return;
  }

  const page = button.dataset.page;
  let handler = null;

  if (cachedProfile.role === "student" && page === "assignments") {
    handler = renderStudentAssignments;
  } else if (cachedProfile.role === "student" && page === "results") {
    handler = renderStudentResults;
  } else if (cachedProfile.role === "teacher" &&
             page === "teacherSubmissions") {
    handler = renderTeacherSubmissions;
  }

  if (!handler) return;

  event.preventDefault();
  event.stopImmediatePropagation();

  showContent();
  handler();
}, true);