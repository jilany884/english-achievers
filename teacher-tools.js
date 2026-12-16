import {
  auth, db, doc, getDoc, getDocs, updateDoc, deleteDoc,
  collection, query, where, onAuthStateChanged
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

function withTimeout(promise, ms = 15000) {
  return Promise.race([
    promise,
    new Promise((_, reject) => setTimeout(() => reject(new Error(
      "The request timed out. Check your internet connection " +
      "and try again."
    )), ms))
  ]);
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
  return Number.isNaN(d.getTime()) ? value : d.toLocaleDateString();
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

async function loadTeacher() {
  const user = auth.currentUser;
  if (!user) throw new Error("Please login again.");

  const snap = await getDoc(doc(db, "users", user.uid));
  if (!snap.exists()) throw new Error("Profile not found.");

  const profile = { ...snap.data(), uid: user.uid };

  if (profile.role !== "teacher" || profile.status !== "active") {
    throw new Error("Your teacher account is not active.");
  }

  const ids = (Array.isArray(profile.assignedBatches)
    ? profile.assignedBatches : [])
    .map(item => typeof item === "string" ? item : item?.id)
    .filter(Boolean);

  const batches = [];

  await Promise.all(ids.map(async id => {
    const snapshot = await getDoc(doc(db, "batches", id));
    if (snapshot.exists()) {
      batches.push({
        id,
        name: snapshot.data().name || id,
        status: snapshot.data().status || "active"
      });
    }
  }));

  batches.sort((a, b) => a.name.localeCompare(b.name));

  return { profile, batches };
}

async function fetchList(q) {
  const snap = await getDocs(q);
  const items = [];
  snap.forEach(d => items.push({ id: d.id, ...d.data() }));
  return items;
}

// =====================================
// MY BATCHES
// =====================================

async function renderMyBatches() {
  const content = $("pageContent");
  if (!content) return;

  content.innerHTML = `
    <div style="padding:5px">
      <h2>My Batches</h2>
      <p style="${MUTED}">Batches assigned to you by the Admin.</p>
      <button id="mbRefresh" class="tool-item" type="button">
        ↻ Refresh Batches
      </button>
      <div id="mbList">Loading batches...</div>
    </div>
  `;

  const list = $("mbList");

  async function load() {
    list.textContent = "Loading batches...";

    try {
      const { profile, batches } = await loadTeacher();

      if (!batches.length) {
        list.textContent =
          "You have no assigned batches. Please contact Admin.";
        return;
      }

      const details = await Promise.all(batches.map(async batch => {
        const [students, assignments, submissions] = await Promise.all([
          fetchList(query(
            collection(db, "users"),
            where("role", "==", "student"),
            where("batchId", "==", batch.id)
          )),
          fetchList(query(
            collection(db, "assignments"),
            where("teacherId", "==", profile.uid),
            where("batchId", "==", batch.id)
          )),
          fetchList(query(
            collection(db, "submissions"),
            where("batchId", "==", batch.id)
          ))
        ]);

        return { batch, students, assignments, submissions };
      }));

      list.innerHTML = "";

      details.forEach(({ batch, students, assignments, submissions }) => {
        const card = document.createElement("div");
        card.style.cssText = CARD;

        add(card, "h3", batch.name);

        badge(
          card, batch.status,
          batch.status === "active" ? "#E7F8EF" : "#EEE",
          batch.status === "active" ? "#16865B" : "#666"
        );

        const activeCount = assignments.filter(
          a => a.status === "active"
        ).length;

        const waiting = submissions.filter(
          s => s.status === "submitted"
        ).length;

        add(card, "p", "👥 Students: " + students.length);
        add(card, "p",
          "📋 My assignments: " + assignments.length +
          " (" + activeCount + " active)");
        add(card, "p", "📝 Waiting for review: " + waiting,
          waiting ? "font-weight:bold;color:#9A6A00" : "");

        list.appendChild(card);
      });

    } catch (error) {
      console.error("My batches error:", error);
      list.textContent = "Unable to load batches: " + error.message;
    }
  }

  $("mbRefresh").addEventListener("click", load);
  await load();
}

// =====================================
// STUDENT PROGRESS
// =====================================

async function renderStudentProgress() {
  const content = $("pageContent");
  if (!content) return;

  content.innerHTML = `
    <div style="padding:5px">
      <h2>Student Progress</h2>
      <p style="${MUTED}">
        Submissions and scores for the assignments you created.
      </p>
      <button id="spRefresh" class="tool-item" type="button">
        ↻ Refresh Progress
      </button>

      <label style="display:block;font-size:12px;font-weight:bold;margin-top:14px">
        Batch
      </label>
      <select id="spBatch" style="${INPUT}"></select>

      <div id="spSummary" style="margin:8px 0;font-weight:bold"></div>
      <div id="spList">Loading progress...</div>
    </div>
  `;

  const select = $("spBatch");
  const summary = $("spSummary");
  const list = $("spList");

  let data = {};

  function renderBatch() {
    list.innerHTML = "";
    summary.textContent = "";

    const info = data[select.value];

    if (!info) {
      list.textContent = "Select a batch.";
      return;
    }

    const { students, assignments, submissions } = info;
    const total = assignments.length;
    const ids = new Set(assignments.map(a => a.id));

    const mine = submissions.filter(s => ids.has(s.assignmentId));

    const allScores = mine
      .filter(s => s.status === "reviewed")
      .map(s => Number(s.score))
      .filter(n => !Number.isNaN(n));

    const classAverage = allScores.length
      ? (allScores.reduce((a, b) => a + b, 0) / allScores.length).toFixed(1)
      : "–";

    summary.textContent =
      "Students: " + students.length +
      "  |  Assignments: " + total +
      "  |  Class average: " + classAverage;

    if (!students.length) {
      list.textContent = "No students in this batch yet.";
      return;
    }

    students.sort((a, b) =>
      (a.name || "").localeCompare(b.name || "")
    );

    students.forEach(student => {
      const theirs = mine.filter(s => s.studentId === student.id);
      const reviewed = theirs.filter(s => s.status === "reviewed");

      const scores = reviewed
        .map(s => Number(s.score))
        .filter(n => !Number.isNaN(n));

      const average = scores.length
        ? (scores.reduce((a, b) => a + b, 0) / scores.length).toFixed(1)
        : "–";

      const percent = total
        ? Math.round((theirs.length / total) * 100)
        : 0;

      const card = document.createElement("div");
      card.style.cssText = CARD;

      add(card, "h3", student.name || "Student");
      add(card, "p", student.email || "", MUTED);

      add(card, "p",
        "Submitted: " + theirs.length + " of " + total +
        "  |  Reviewed: " + reviewed.length);

      const bar = document.createElement("div");
      bar.style.cssText =
        "height:9px;background:#E8EDFF;border-radius:6px;margin:8px 0;" +
        "overflow:hidden";

      const fill = document.createElement("div");
      fill.style.cssText =
        "height:100%;background:#1746a2;width:" + percent + "%";

      bar.appendChild(fill);
      card.appendChild(bar);

      add(card, "p", "Average score: " + average, "font-weight:bold");

      if (total && theirs.length === 0) {
        badge(card, "No submissions yet", "#FDECEC", "#C0392B");
      } else if (total && theirs.length < total) {
        badge(card, "Some work missing", "#FFF3DC", "#9A6A00");
      } else if (total) {
        badge(card, "Up to date", "#E7F8EF", "#16865B");
      }

      list.appendChild(card);
    });
  }

  async function load() {
    list.textContent = "Loading progress...";
    summary.textContent = "";

    try {
      const { profile, batches } = await loadTeacher();

      if (!batches.length) {
        list.textContent =
          "You have no assigned batches. Please contact Admin.";
        select.innerHTML = "";
        return;
      }

      const previous = select.value;
      data = {};

      await Promise.all(batches.map(async batch => {
        const [students, assignments, submissions] = await Promise.all([
          fetchList(query(
            collection(db, "users"),
            where("role", "==", "student"),
            where("batchId", "==", batch.id)
          )),
          fetchList(query(
            collection(db, "assignments"),
            where("teacherId", "==", profile.uid),
            where("batchId", "==", batch.id)
          )),
          fetchList(query(
            collection(db, "submissions"),
            where("batchId", "==", batch.id)
          ))
        ]);

        data[batch.id] = { students, assignments, submissions };
      }));

      select.innerHTML = "";

      batches.forEach(batch => {
        const option = document.createElement("option");
        option.value = batch.id;
        option.textContent = batch.name;
        select.appendChild(option);
      });

      if (previous && data[previous]) select.value = previous;

      renderBatch();

    } catch (error) {
      console.error("Student progress error:", error);
      list.textContent = "Unable to load progress: " + error.message;
    }
  }

  select.addEventListener("change", renderBatch);
  $("spRefresh").addEventListener("click", load);
  await load();
}

// =====================================
// MANAGE MY ASSIGNMENTS
// =====================================

async function renderManageAssignments() {
  const content = $("pageContent");
  if (!content) return;

  content.innerHTML = `
    <div style="padding:5px">
      <h2>Manage My Assignments</h2>
      <p style="${MUTED}">
        Edit, close or delete the assignments you created.
        To give a new one, open the "Create" tab.
      </p>
      <button id="tmRefresh" class="tool-item" type="button">
        ↻ Refresh Assignments
      </button>
      <div id="tmCount" style="margin:10px 0;font-weight:bold"></div>
      <div id="tmList">Loading assignments...</div>
    </div>
  `;

  const list = $("tmList");
  const count = $("tmCount");

  async function load() {
    list.textContent = "Loading assignments...";
    count.textContent = "";

    try {
      const { profile, batches } = await loadTeacher();

      const items = await fetchList(query(
        collection(db, "assignments"),
        where("teacherId", "==", profile.uid)
      ));

      const counts = {};

      await Promise.all(batches.map(async batch => {
        const subs = await fetchList(query(
          collection(db, "submissions"),
          where("batchId", "==", batch.id)
        ));

        subs.forEach(s => {
          counts[s.assignmentId] = (counts[s.assignmentId] || 0) + 1;
        });
      }));

      items.sort((a, b) => toMillis(b.createdAt) - toMillis(a.createdAt));

      count.textContent = "Total assignments: " + items.length;
      list.innerHTML = "";

      if (!items.length) {
        list.textContent = "You have not created any assignments yet.";
        return;
      }

      items.forEach(item => {
        list.appendChild(buildManageCard(item, counts[item.id] || 0, load));
      });

    } catch (error) {
      console.error("Manage assignments error:", error);
      list.textContent = "Unable to load assignments: " + error.message;
    }
  }

  $("tmRefresh").addEventListener("click", load);
  await load();
}

function buildManageCard(item, submissionCount, reload) {
  const card = document.createElement("div");
  card.style.cssText = CARD;

  add(card, "h3", item.title || "Untitled Assignment");
  add(card, "p", "Batch: " + (item.batchName || item.batchId), MUTED);
  add(card, "p", "Due: " + fmtDue(item.dueDate), MUTED);

  if (item.status === "active") {
    badge(card, "Active", "#E7F8EF", "#16865B");
  } else {
    badge(card, "Closed", "#EEE", "#666");
  }

  badge(card, "Submissions: " + submissionCount, "#E8EDFF", "#344A9A");

  const attachmentCount = Array.isArray(item.attachments)
    ? item.attachments.length : 0;

  if (attachmentCount) {
    badge(card, "Files: " + attachmentCount, "#E8EDFF", "#344A9A");
  }

  add(card, "div", item.description || "",
    "white-space:pre-wrap;line-height:1.6;margin:10px 0;max-height:120px;" +
    "overflow:hidden");

  const message = add(card, "p", "", "font-size:13px;margin:8px 0");

  const buttons = document.createElement("div");
  buttons.style.cssText = "display:flex;flex-wrap:wrap;gap:8px;margin-top:8px";
  card.appendChild(buttons);

  const editBtn = add(buttons, "button", "✏️ Edit", BTN);
  editBtn.type = "button";

  const toggleLabel = item.status === "active" ? "🔒 Close" : "🔓 Reopen";
  const toggleBtn = add(buttons, "button", toggleLabel, GREY_BTN);
  toggleBtn.type = "button";

  const deleteLabel = "🗑 Delete";
  const deleteBtn = add(buttons, "button", deleteLabel, DANGER_BTN);
  deleteBtn.type = "button";

  function fail(prefix, error) {
    console.error(prefix, error);
    message.style.color = "#D34A4A";
    message.textContent = prefix + " " + (error.message || error);
    alert(message.textContent);
  }

  // ----- Edit form -----

  const form = document.createElement("div");
  form.style.cssText =
    "display:none;margin-top:14px;padding-top:12px;" +
    "border-top:1px solid #E1E6EF";
  card.appendChild(form);

  add(form, "label", "Title",
    "display:block;font-size:12px;font-weight:bold");

  const titleInput = document.createElement("input");
  titleInput.type = "text";
  titleInput.maxLength = 150;
  titleInput.value = item.title || "";
  titleInput.style.cssText = INPUT;
  form.appendChild(titleInput);

  add(form, "label", "Instructions",
    "display:block;font-size:12px;font-weight:bold");

  const descInput = document.createElement("textarea");
  descInput.rows = 6;
  descInput.maxLength = 10000;
  descInput.value = item.description || "";
  descInput.style.cssText = INPUT;
  form.appendChild(descInput);

  add(form, "label", "Due date",
    "display:block;font-size:12px;font-weight:bold");

  const dueInput = document.createElement("input");
  dueInput.type = "date";
  dueInput.value = typeof item.dueDate === "string" ? item.dueDate : "";
  dueInput.style.cssText = INPUT;
  form.appendChild(dueInput);

  const saveBtn = add(form, "button", "Save Changes", BTN);
  saveBtn.type = "button";
  saveBtn.style.width = "100%";

  editBtn.addEventListener("click", () => {
    form.style.display = form.style.display === "none" ? "block" : "none";
  });

  saveBtn.addEventListener("click", async () => {
    const title = titleInput.value.trim();
    const description = descInput.value.trim();

    message.textContent = "";

    if (!title || !description) {
      message.style.color = "#D34A4A";
      message.textContent = "Title and instructions are required.";
      return;
    }

    saveBtn.disabled = true;
    saveBtn.textContent = "Saving...";

    try {
      await withTimeout(updateDoc(doc(db, "assignments", item.id), {
        title,
        description,
        dueDate: dueInput.value || null
      }));

      await reload();

    } catch (error) {
      fail("Could not save:", error);
      saveBtn.disabled = false;
      saveBtn.textContent = "Save Changes";
    }
  });

  // ----- Close / reopen -----

  toggleBtn.addEventListener("click", async () => {
    const newStatus = item.status === "active" ? "completed" : "active";

    const ok = (await eaConfirm(
      newStatus === "completed"
        ? "Close this assignment? Students will no longer see it or be able to submit."
        : "Reopen this assignment for students?"
    ));

    if (!ok) return;

    message.textContent = "";
    toggleBtn.disabled = true;
    toggleBtn.textContent =
      newStatus === "completed" ? "Closing..." : "Reopening...";

    try {
      await withTimeout(updateDoc(doc(db, "assignments", item.id), {
        status: newStatus
      }));

      await reload();

    } catch (error) {
      fail("Could not update:", error);
      toggleBtn.disabled = false;
      toggleBtn.textContent = toggleLabel;
    }
  });

  // ----- Delete -----

  deleteBtn.addEventListener("click", async () => {
    message.textContent = "";
    deleteBtn.disabled = true;
    deleteBtn.textContent = "Checking...";

    function resetDelete() {
      deleteBtn.disabled = false;
      deleteBtn.textContent = deleteLabel;
    }

    try {
      const existing = await withTimeout(getDocs(query(
        collection(db, "submissions"),
        where("assignmentId", "==", item.id),
        where("batchId", "==", item.batchId)
      )));

      if (!existing.empty) {
        message.style.color = "#D34A4A";
        message.textContent =
          "This assignment has " + existing.size +
          " student submission(s), so it cannot be deleted. " +
          "Use Close instead.";
        alert(message.textContent);
        resetDelete();
        return;
      }

      const ok = (await eaConfirm(
        "Delete \"" + (item.title || "this assignment") +
        "\" permanently? This cannot be undone."
      ));

      if (!ok) {
        resetDelete();
        return;
      }

      deleteBtn.textContent = "Deleting...";

      await withTimeout(deleteDoc(doc(db, "assignments", item.id)));
      await reload();

    } catch (error) {
      fail("Could not delete:", error);
      resetDelete();
    }
  });

  return card;
}

// =====================================
// CONNECT TO THE APP
// =====================================

function addManageButton() {
  const list = document.querySelector("#teacherDashboard .tools-list");

  if (!list || list.querySelector('[data-page="teacherManage"]')) return;

  const button = document.createElement("button");
  button.className = "tool-item";
  button.dataset.page = "teacherManage";
  button.innerHTML = "🗂️ <span>Manage My Assignments</span> ›";

  const anchor = list.querySelector('[data-page="teacherAssignments"]');

  if (anchor) {
    anchor.after(button);
  } else {
    list.appendChild(button);
  }
}

addManageButton();

onAuthStateChanged(auth, async user => {
  cachedProfile = null;
  if (!user) return;

  addManageButton();

  try {
    const snap = await getDoc(doc(db, "users", user.uid));
    if (snap.exists() && auth.currentUser?.uid === user.uid) {
      cachedProfile = { ...snap.data(), uid: user.uid };
    }
  } catch (error) {
    console.error("Teacher tools profile error:", error);
  }
});

document.addEventListener("click", event => {
  const button = event.target.closest("[data-page]");

  if (!button || !cachedProfile ||
      cachedProfile.role !== "teacher" ||
      cachedProfile.status !== "active") {
    return;
  }

  const page = button.dataset.page;
  let handler = null;

  if (page === "teacherBatches") handler = renderMyBatches;
  else if (page === "teacherProgress") handler = renderStudentProgress;
  else if (page === "teacherManage") handler = renderManageAssignments;

  if (!handler) return;

  event.preventDefault();
  event.stopImmediatePropagation();

  showContent();
  handler();
}, true);