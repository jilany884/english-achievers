// =====================================================
// ENGLISH ACHIEVERS
// ADMIN: CREATE & CONTROL ASSIGNMENTS (ANY BATCH)
// =====================================================

import {
  auth, db, doc, getDoc, getDocs, setDoc, updateDoc, deleteDoc,
  collection, query, where, serverTimestamp, onAuthStateChanged
} from "./firebase.js";

const $ = id => document.getElementById(id);

const CARD =
  "padding:16px;border:1px solid #E1E6EF;border-radius:12px;" +
  "margin:12px 0;background:#fff;color:#17233B";
const INPUT =
  "width:100%;box-sizing:border-box;padding:12px;margin:7px 0 12px";
const BTN =
  "padding:11px 14px;background:#1746a2;color:white;border:0;" +
  "border-radius:8px;font-weight:bold";
const GREY_BTN =
  "padding:11px 14px;background:#E8EDFF;color:#344A9A;border:0;" +
  "border-radius:8px;font-weight:bold";
const DANGER_BTN =
  "padding:11px 14px;background:#FDECEC;color:#C0392B;border:0;" +
  "border-radius:8px;font-weight:bold";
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

function fmtDue(value) {
  if (!value || typeof value !== "string") return "No due date";
  const d = new Date(value + "T00:00:00");
  return Number.isNaN(d.getTime()) ? value : d.toLocaleDateString("en-GB", { day: "numeric", month: "short" });
}

function withTimeout(promise, ms = 15000) {
  return Promise.race([
    promise,
    new Promise((_, reject) => setTimeout(() => reject(new Error(
      "The request timed out. Check your internet connection and try again."
    )), ms))
  ]);
}

function label(parent, text) {
  return add(parent, "label", text,
    "display:block;font-size:12px;font-weight:bold");
}

// =====================================
// PAGE
// =====================================

async function renderAdminAssignments() {
  const content = $("pageContent");
  if (!content) return;

  content.innerHTML = `
    <div style="padding:5px">
      <h2>Create &amp; Control Assignments</h2>
      <p style="${MUTED}">
        Create homework for any batch, and close, edit or delete
        any assignment on the platform.
      </p>

      <div id="aaForm" style="${CARD}"></div>

      <h3 style="margin-top:22px">All Assignments</h3>

      <button id="aaRefresh" class="tool-item" type="button">
        ↻ Refresh
      </button>

      <label style="display:block;font-size:12px;font-weight:bold;margin-top:12px">
        Show
      </label>
      <select id="aaFilter" style="${INPUT}">
        <option value="all">All assignments</option>
        <option value="admin">Created by Admin</option>
        <option value="teacher">Created by teachers</option>
        <option value="active">Active only</option>
        <option value="closed">Closed only</option>
      </select>

      <div id="aaCount" style="margin:8px 0;font-weight:bold"></div>
      <div id="aaList">Loading assignments...</div>
    </div>
  `;

  const formBox = $("aaForm");
  const list = $("aaList");
  const count = $("aaCount");
  const filter = $("aaFilter");

  let batches = [];
  let assignments = [];
  let submissions = [];

  // ----- Create form -----

  add(formBox, "h3", "New Assignment", "margin:0 0 10px");

  label(formBox, "Title");
  const titleInput = document.createElement("input");
  titleInput.type = "text";
  titleInput.maxLength = 150;
  titleInput.placeholder = "Example: IELTS Writing Task 2 – Opinion essay";
  titleInput.style.cssText = INPUT;
  formBox.appendChild(titleInput);

  label(formBox, "Batch");
  const batchSelect = document.createElement("select");
  batchSelect.style.cssText = INPUT;
  formBox.appendChild(batchSelect);

  label(formBox, "Instructions");
  const descInput = document.createElement("textarea");
  descInput.rows = 6;
  descInput.maxLength = 10000;
  descInput.placeholder = "Write the instructions for students...";
  descInput.style.cssText = INPUT;
  formBox.appendChild(descInput);

  label(formBox, "Due date (optional)");
  const dueInput = document.createElement("input");
  dueInput.type = "date";
  dueInput.style.cssText = INPUT;
  formBox.appendChild(dueInput);

  add(formBox, "p",
    "File attachments are available to teachers for now. " +
    "Admin attachments will be added in a later step.",
    "color:#8992A5;font-size:12px;margin:0 0 10px");

  const createBtn = add(formBox, "button", "+ Create Assignment", BTN);
  createBtn.type = "button";
  createBtn.style.width = "100%";

  const formMessage = add(formBox, "p", "", "margin-top:10px;font-size:13px");

  function fillBatches() {
    batchSelect.innerHTML = "";

    const first = document.createElement("option");
    first.value = "";
    first.textContent = batches.length
      ? "Select a batch" : "No active batches";
    batchSelect.appendChild(first);

    if (batches.length > 1) {
      const all = document.createElement("option");
      all.value = "__ALL__";
      all.textContent = "All active batches (" + batches.length + ")";
      batchSelect.appendChild(all);
    }

    batches.forEach(batch => {
      const option = document.createElement("option");
      option.value = batch.id;
      option.textContent = batch.name;
      batchSelect.appendChild(option);
    });
  }

  createBtn.addEventListener("click", async () => {
    const title = titleInput.value.trim();
    const description = descInput.value.trim();
    const choice = batchSelect.value;

    formMessage.style.color = "#D34A4A";

    if (!title || !description) {
      formMessage.textContent = "Please enter a title and instructions.";
      return;
    }

    if (!choice) {
      formMessage.textContent = "Please select a batch.";
      return;
    }

    const targets = choice === "__ALL__"
      ? batches
      : batches.filter(b => b.id === choice);

    createBtn.disabled = true;
    createBtn.textContent = "Creating...";
    formMessage.textContent = "";

    try {
      for (const batch of targets) {
        await withTimeout(setDoc(doc(collection(db, "assignments")), {
          title,
          description,
          batchId: batch.id,
          batchName: batch.name,
          teacherId: adminProfile.uid,
          teacherName: "Admin – " + (adminProfile.name || "English Achievers"),
          dueDate: dueInput.value || null,
          status: "active",
          attachments: [],
          createdBy: adminProfile.uid,
          createdByRole: "admin",
          createdAt: serverTimestamp()
        }));
      }

      formMessage.style.color = "#16865B";
      formMessage.textContent =
        "✓ Assignment created for " + targets.length + " batch(es).";

      titleInput.value = "";
      descInput.value = "";
      dueInput.value = "";
      batchSelect.value = "";

      await load();

    } catch (error) {
      console.error("Admin assignment error:", error);
      formMessage.textContent = "Could not create assignment: " + error.message;
    } finally {
      createBtn.disabled = false;
      createBtn.textContent = "+ Create Assignment";
    }
  });

  // ----- List -----

  function renderList() {
    list.innerHTML = "";

    const items = assignments.filter(a => {
      const byAdmin = a.createdByRole === "admin";
      if (filter.value === "admin") return byAdmin;
      if (filter.value === "teacher") return !byAdmin;
      if (filter.value === "active") return a.status === "active";
      if (filter.value === "closed") return a.status !== "active";
      return true;
    });

    count.textContent = "Showing " + items.length + " assignment(s)";

    if (!items.length) {
      list.textContent = "No assignments found.";
      return;
    }

    items.forEach(item => {
      const related = submissions.filter(s => s.assignmentId === item.id);
      list.appendChild(buildCard(item, related.length));
    });
  }

  function buildCard(item, submissionCount) {
    const card = document.createElement("div");
    card.style.cssText = CARD;

    add(card, "h3", item.title || "Untitled Assignment");
    add(card, "p", "By: " + (item.teacherName || "Unknown"), MUTED);
    add(card, "p", "Batch: " + (item.batchName || item.batchId), MUTED);
    add(card, "p", "Due: " + fmtDue(item.dueDate), MUTED);

    if (item.status === "active") {
      badge(card, "Active", "#E7F8EF", "#16865B");
    } else {
      badge(card, "Closed", "#EEE", "#666");
    }

    if (item.createdByRole === "admin") {
      badge(card, "Admin", "#FFF3DC", "#9A6A00");
    }

    badge(card, "Submissions: " + submissionCount, "#E8EDFF", "#344A9A");

    add(card, "div", item.description || "",
      "white-space:pre-wrap;line-height:1.6;margin:10px 0;" +
      "max-height:120px;overflow:hidden");

    const message = add(card, "p", "", "font-size:13px;margin:8px 0");

    function fail(prefix, error) {
      console.error(prefix, error);
      message.style.color = "#D34A4A";
      message.textContent = prefix + " " + (error.message || error);
      alert(message.textContent);
    }

    const buttons = document.createElement("div");
    buttons.style.cssText =
      "display:flex;flex-wrap:wrap;gap:8px;margin-top:8px";
    card.appendChild(buttons);

    const editBtn = add(buttons, "button", "✏️ Edit", BTN);
    editBtn.type = "button";

    const toggleLabel = item.status === "active" ? "🔒 Close" : "🔓 Reopen";
    const toggleBtn = add(buttons, "button", toggleLabel, GREY_BTN);
    toggleBtn.type = "button";

    const deleteLabel = "🗑 Delete";
    const deleteBtn = add(buttons, "button", deleteLabel, DANGER_BTN);
    deleteBtn.type = "button";

    // Edit
    const form = document.createElement("div");
    form.style.cssText =
      "display:none;margin-top:14px;padding-top:12px;" +
      "border-top:1px solid #E1E6EF";
    card.appendChild(form);

    label(form, "Title");
    const t = document.createElement("input");
    t.type = "text";
    t.maxLength = 150;
    t.value = item.title || "";
    t.style.cssText = INPUT;
    form.appendChild(t);

    label(form, "Instructions");
    const d = document.createElement("textarea");
    d.rows = 6;
    d.maxLength = 10000;
    d.value = item.description || "";
    d.style.cssText = INPUT;
    form.appendChild(d);

    label(form, "Due date");
    const due = document.createElement("input");
    due.type = "date";
    due.value = typeof item.dueDate === "string" ? item.dueDate : "";
    due.style.cssText = INPUT;
    form.appendChild(due);

    const save = add(form, "button", "Save Changes", BTN);
    save.type = "button";
    save.style.width = "100%";

    editBtn.addEventListener("click", () => {
      form.style.display = form.style.display === "none" ? "block" : "none";
    });

    save.addEventListener("click", async () => {
      if (!t.value.trim() || !d.value.trim()) {
        message.style.color = "#D34A4A";
        message.textContent = "Title and instructions are required.";
        return;
      }

      save.disabled = true;
      save.textContent = "Saving...";

      try {
        await withTimeout(updateDoc(doc(db, "assignments", item.id), {
          title: t.value.trim(),
          description: d.value.trim(),
          dueDate: due.value || null
        }));
        await load();
      } catch (error) {
        fail("Could not save:", error);
        save.disabled = false;
        save.textContent = "Save Changes";
      }
    });

    // Close / reopen
    toggleBtn.addEventListener("click", async () => {
      const newStatus = item.status === "active" ? "completed" : "active";

      const ok = (await eaConfirm(newStatus === "completed"
        ? "Close this assignment? Students will no longer see it or be able to submit."
        : "Reopen this assignment for students?"));

      if (!ok) return;

      toggleBtn.disabled = true;
      toggleBtn.textContent =
        newStatus === "completed" ? "Closing..." : "Reopening...";

      try {
        await withTimeout(updateDoc(doc(db, "assignments", item.id), {
          status: newStatus
        }));
        await load();
      } catch (error) {
        fail("Could not update:", error);
        toggleBtn.disabled = false;
        toggleBtn.textContent = toggleLabel;
      }
    });

    // Delete
    deleteBtn.addEventListener("click", async () => {
      if (submissionCount > 0) {
        alert(
          "This assignment has " + submissionCount +
          " student submission(s), so it cannot be deleted. Use Close instead."
        );
        return;
      }

      const ok = (await eaConfirm(
        "Delete \"" + (item.title || "this assignment") +
        "\" permanently? This cannot be undone."
      ));
      if (!ok) return;

      deleteBtn.disabled = true;
      deleteBtn.textContent = "Deleting...";

      try {
        await withTimeout(deleteDoc(doc(db, "assignments", item.id)));
        await load();
      } catch (error) {
        fail("Could not delete:", error);
        deleteBtn.disabled = false;
        deleteBtn.textContent = deleteLabel;
      }
    });

    return card;
  }

  async function load() {
    list.textContent = "Loading assignments...";

    try {
      const [batchSnap, assignmentSnap, submissionSnap] = await Promise.all([
        getDocs(query(collection(db, "batches"),
          where("status", "==", "active"))),
        getDocs(collection(db, "assignments")),
        getDocs(collection(db, "submissions"))
      ]);

      batches = [];
      batchSnap.forEach(d => batches.push({
        id: d.id, name: d.data().name || d.id
      }));
      batches.sort((a, b) => a.name.localeCompare(b.name));

      assignments = [];
      assignmentSnap.forEach(d => assignments.push({ id: d.id, ...d.data() }));
      assignments.sort((a, b) => toMillis(b.createdAt) - toMillis(a.createdAt));

      submissions = [];
      submissionSnap.forEach(d => submissions.push({ id: d.id, ...d.data() }));

      const previous = batchSelect.value;
      fillBatches();
      batchSelect.value = previous;

      renderList();

    } catch (error) {
      console.error("Admin assignments load error:", error);
      list.textContent = "Unable to load assignments: " + error.message;
    }
  }

  filter.addEventListener("change", renderList);
  $("aaRefresh").addEventListener("click", load);

  await load();
}

// =====================================
// CONNECT TO THE APP
// =====================================

function addAdminButton() {
  const anchor = document.querySelector(
    '#adminDashboard [data-page="adminHomework"]'
  );

  if (!anchor || document.querySelector('[data-page="adminCreateAssignment"]')) {
    return;
  }

  const button = document.createElement("button");
  button.className = "tool-item";
  button.dataset.page = "adminCreateAssignment";
  button.innerHTML = "➕ <span>Create &amp; Control Assignments</span> ›";

  anchor.before(button);
}

addAdminButton();

onAuthStateChanged(auth, async user => {
  adminProfile = null;
  if (!user) return;

  addAdminButton();

  try {
    const snap = await getDoc(doc(db, "users", user.uid));
    if (snap.exists() && auth.currentUser?.uid === user.uid) {
      adminProfile = { ...snap.data(), uid: user.uid };
    }
  } catch (error) {
    console.error("Admin assignments profile error:", error);
  }
});

document.addEventListener("click", event => {
  const button = event.target.closest("[data-page]");

  if (!button || button.dataset.page !== "adminCreateAssignment" ||
      !adminProfile || adminProfile.role !== "admin" ||
      adminProfile.status !== "active") {
    return;
  }

  event.preventDefault();
  event.stopImmediatePropagation();

  showContent();
  renderAdminAssignments();
}, true);
