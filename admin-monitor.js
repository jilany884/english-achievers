import {
  auth, db, doc, getDoc, getDocs, collection, query, orderBy, limit,
  onSnapshot, onAuthStateChanged
} from "./firebase.js";

const $ = id => document.getElementById(id);

const CARD =
  "padding:12px 14px;border:1px solid #E1E6EF;border-radius:12px;" +
  "margin:10px 0;background:#fff;color:#17233B";
const INPUT =
  "width:100%;box-sizing:border-box;padding:11px;margin:6px 0 12px";
const BTN =
  "padding:11px 14px;background:#1746a2;color:white;border:0;" +
  "border-radius:8px;font-weight:bold";
const GREY_BTN =
  "padding:11px 14px;background:#E8EDFF;color:#344A9A;border:0;" +
  "border-radius:8px;font-weight:bold";
const MUTED = "color:#65718A;font-size:13px";

const CATEGORY_STYLE = {
  account: ["#E8EDFF", "#344A9A"],
  enrollment: ["#E7F8EF", "#16865B"],
  batch: ["#E0F4F7", "#17707F"],
  assignment: ["#FFF3DC", "#9A6A00"],
  submission: ["#F1E8FF", "#6A3DB8"],
  review: ["#FDE8F1", "#B0356E"],
  session: ["#EEE", "#666"],
  other: ["#EEE", "#666"]
};

let adminProfile = null;
let liveUnsubscribe = null;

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

function badge(parent, text, colors) {
  return add(
    parent, "span", text,
    "display:inline-block;padding:4px 9px;border-radius:20px;" +
    "font-size:11px;font-weight:bold;margin-right:6px;" +
    "background:" + colors[0] + ";color:" + colors[1]
  );
}

function stopLive() {
  if (liveUnsubscribe) {
    liveUnsubscribe();
    liveUnsubscribe = null;
  }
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

function logDate(log) {
  return log.createdAt && log.createdAt.toDate
    ? log.createdAt.toDate()
    : null;
}

function logTimeText(log) {
  const d = logDate(log);
  return d ? d.toLocaleString() : "Just now";
}

// Names for "who did it" are kept 10 minutes (they rarely change)
let namesCache = null, namesAt = 0;
async function loadNames() {
  if (namesCache && Date.now() - namesAt < 10 * 60000) return namesCache;
  const names = await readNames();
  namesCache = names; namesAt = Date.now();
  return names;
}
async function readNames() {
  const names = { users: {}, batches: {}, assignments: {} };

  try {
    const [users, batches, assignments] = await Promise.all([
      getDocs(collection(db, "users")),
      getDocs(collection(db, "batches")),
      getDocs(collection(db, "assignments"))
    ]);

    users.forEach(d => {
      names.users[d.id] = d.data().name || d.data().email || d.id;
    });
    batches.forEach(d => {
      names.batches[d.id] = d.data().name || d.id;
    });
    assignments.forEach(d => {
      names.assignments[d.id] = d.data().title || d.id;
    });
  } catch (error) {
    console.warn("Admin monitor: could not load names", error);
  }

  return names;
}

function targetLabel(log, names) {
  const col = log.collection;
  const id = log.docId;

  if (!col || !id) return "";

  if (col === "users") return names.users[id] || id;
  if (col === "batches") return names.batches[id] || id;

  if (col === "assignments") {
    return names.assignments[id] ||
      (log.changes && log.changes.title) || id;
  }

  if (col === "submissions") {
    const [assignmentId, studentId] = id.split("_");
    const title = names.assignments[assignmentId] || assignmentId;
    const student = names.users[studentId] || studentId;
    return student + " – " + title;
  }

  return col + "/" + id;
}

function changesText(log) {
  const changes = log.changes || {};

  const pairs = Object.entries(changes)
    .filter(([key]) => !["createdAt", "updatedAt"].includes(key))
    .map(([key, value]) =>
      key + ": " + (Array.isArray(value) ? value.join(", ") : value)
    );

  const text = pairs.join("  ·  ");
  return text.length > 350 ? text.slice(0, 350) + "…" : text;
}

function downloadCsv(filename, rows) {
  const csv = rows.map(row =>
    row.map(value =>
      '"' + String(value ?? "").replace(/"/g, '""') + '"'
    ).join(",")
  ).join("\n");

  const blob = new Blob(["\ufeff" + csv], {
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

// =====================================
// ACTIVITY PAGES
// =====================================

// One "Activity Log" page. The old menu items were the same log with
// a filter, so they are now buttons (views) at the top of this page.
// Old links (dashboard cards, other modules) still open the right view.
const VIEWS = [
  { key: "live", label: "⚡ Live", subtitle: "Live feed: new actions appear by themselves.", live: true },
  { key: "all", label: "All", subtitle: "Every change on the platform: who did it, what and when." },
  { key: "students", label: "Students", subtitle: "Everything done by students, with a summary per student.",
    preset: log => log.actorRole === "student", summary: true },
  { key: "teachers", label: "Teachers", subtitle: "Everything done by teachers, with a summary per teacher.",
    preset: log => log.actorRole === "teacher", summary: true },
  { key: "batches", label: "Batches", subtitle: "Batch creation, student batch changes and teacher batch assignments.",
    preset: log => ["enrollment", "batch"].includes(log.category) },
  { key: "accounts", label: "Accounts", subtitle: "Registrations, approvals, rejections and profile changes.",
    preset: log => log.category === "account" }
];
const PAGE_VIEW = {
  adminAuditLogs: "all",
  adminActivities: "live",
  adminHistory: "all",
  adminStudentActivities: "students",
  adminTeacherActivities: "teachers",
  adminEnrollmentHistory: "batches",
  adminAccountHistory: "accounts"
};
const viewOf = key => VIEWS.find(v => v.key === key) || VIEWS[1];

async function renderLogPage(viewKey) {
  let config = viewOf(viewKey);
  stopLive();

  const content = $("pageContent");
  if (!content) return;

  content.innerHTML = `
    <div style="padding:5px">
      <h2>Activity Log</h2>
      <p id="lgSub" style="${MUTED}"></p>
      <div id="lgViews" role="tablist" aria-label="What to show"
        style="display:flex;gap:6px;flex-wrap:wrap;margin:10px 0 4px"></div>

      <div style="display:flex;gap:8px;flex-wrap:wrap;margin:10px 0">
        <button id="lgRefresh" class="tool-item" type="button"
          style="width:auto;flex:1">↻ Refresh</button>
        <button id="lgExport" class="tool-item" type="button"
          style="width:auto;flex:1">⬇ Export CSV</button>
      </div>

      <label style="display:block;font-size:12px;font-weight:bold">
        Search
      </label>
      <input id="lgSearch" type="text" style="${INPUT}"
        placeholder="Name, email or action...">

      <label style="display:block;font-size:12px;font-weight:bold">
        Type of activity
      </label>
      <select id="lgCategory" style="${INPUT}">
        <option value="">All</option>
        <option value="account">Accounts</option>
        <option value="enrollment">Enrollment</option>
        <option value="batch">Batches</option>
        <option value="assignment">Assignments</option>
        <option value="submission">Submissions</option>
        <option value="review">Reviews</option>
        <option value="session">Logins / logouts</option>
      </select>

      <label style="display:block;font-size:12px;font-weight:bold">
        Done by
      </label>
      <select id="lgRole" style="${INPUT}">
        <option value="">Everyone</option>
        <option value="admin">Admin</option>
        <option value="teacher">Teachers</option>
        <option value="student">Students</option>
      </select>

      <div style="display:flex;gap:10px">
        <div style="flex:1">
          <label style="display:block;font-size:12px;font-weight:bold">
            From
          </label>
          <input id="lgFrom" type="date" style="${INPUT}">
        </div>
        <div style="flex:1">
          <label style="display:block;font-size:12px;font-weight:bold">
            To
          </label>
          <input id="lgTo" type="date" style="${INPUT}">
        </div>
      </div>

      <div id="lgLimitBox">
        <label style="display:block;font-size:12px;font-weight:bold">
          Load latest
        </label>
        <select id="lgLimit" style="${INPUT}">
          <option value="100" selected>100 records</option>
          <option value="300">300 records</option>
          <option value="500">500 records</option>
        </select>
      </div>

      <div id="lgInfo" style="margin:8px 0;font-weight:bold"></div>
      <div id="lgSummary"></div>
      <div id="lgList">Loading activity...</div>
      <button id="lgMore" class="tool-item" type="button"
        style="display:none">Show more</button>
    </div>
  `;

  const list = $("lgList");
  const info = $("lgInfo");
  const summaryBox = $("lgSummary");
  const moreBtn = $("lgMore");

  let logs = [];
  let names = { users: {}, batches: {}, assignments: {} };
  let shown = 50;

  function paintViews() {
    $("lgSub").textContent = config.subtitle;
    $("lgLimitBox").style.display = config.live ? "none" : "";
    $("lgRefresh").style.display = config.live ? "none" : "";
    const box = $("lgViews");
    box.innerHTML = "";
    VIEWS.forEach(v => {
      const on = v.key === config.key;
      const b = document.createElement("button");
      b.type = "button";
      b.textContent = v.label;
      b.setAttribute("role", "tab");
      b.setAttribute("aria-selected", on ? "true" : "false");
      b.style.cssText = "border:0;border-radius:999px;padding:8px 14px;font:700 13px inherit;cursor:pointer;" +
        (on ? "background:#1A2270;color:#fff" : "background:#ECEEFB;color:#1A2270");
      b.addEventListener("click", () => {
        if (v.key === config.key) return;
        const wasLive = !!config.live;
        config = v;
        paintViews();
        shown = 50;
        // live ↔ list needs a new load; between list views the loaded records are reused (no new reads)
        if (wasLive || config.live || !logs.length) load();
        else render();
      });
      box.appendChild(b);
    });
  }
  paintViews();

  function filtered() {
    const category = $("lgCategory").value;
    const role = $("lgRole").value;
    const search = $("lgSearch").value.trim().toLowerCase();
    const from = $("lgFrom").value
      ? new Date($("lgFrom").value + "T00:00:00").getTime() : null;
    const to = $("lgTo").value
      ? new Date($("lgTo").value + "T23:59:59").getTime() : null;

    return logs.filter(log => {
      if (config.preset && !config.preset(log)) return false;
      if (category && log.category !== category) return false;
      if (role && log.actorRole !== role) return false;

      const d = logDate(log);
      const time = d ? d.getTime() : Date.now();

      if (from !== null && time < from) return false;
      if (to !== null && time > to) return false;

      if (search) {
        const text = [
          log.action, log.actorName, log.actorEmail,
          targetLabel(log, names), log.collection
        ].join(" ").toLowerCase();

        if (!text.includes(search)) return false;
      }

      return true;
    });
  }

  function buildCard(log) {
    const card = document.createElement("div");
    card.style.cssText = CARD;

    const top = document.createElement("div");
    top.style.cssText =
      "display:flex;justify-content:space-between;gap:8px;" +
      "flex-wrap:wrap;align-items:center";
    card.appendChild(top);

    badge(
      top, (log.category || "other").toUpperCase(),
      CATEGORY_STYLE[log.category] || CATEGORY_STYLE.other
    );
    add(top, "span", logTimeText(log), "color:#8992A5;font-size:12px");

    add(card, "p", log.action || "",
      "font-weight:bold;margin:8px 0 4px;line-height:1.5");

    add(card, "p",
      "By: " + (log.actorName || log.actorEmail || log.actorId || "Unknown") +
      (log.actorRole ? " (" + log.actorRole + ")" : ""),
      MUTED);

    const target = targetLabel(log, names);
    if (target) add(card, "p", "Target: " + target, MUTED);

    const details = changesText(log);
    if (details) {
      add(card, "p", details,
        "color:#8992A5;font-size:12px;margin-top:6px;word-break:break-word");
    }

    return card;
  }

  function renderSummary(items) {
    summaryBox.innerHTML = "";
    if (!config.summary || !items.length) return;

    const people = {};

    items.forEach(log => {
      const key = log.actorId || "unknown";
      if (!people[key]) {
        people[key] = {
          name: log.actorName || log.actorEmail || key,
          count: 0,
          last: null
        };
      }
      people[key].count += 1;

      const d = logDate(log);
      if (d && (!people[key].last || d > people[key].last)) {
        people[key].last = d;
      }
    });

    add(summaryBox, "h3", "Summary", "margin:14px 0 6px");

    Object.values(people)
      .sort((a, b) => b.count - a.count)
      .forEach(person => {
        const row = document.createElement("div");
        row.style.cssText = CARD;
        add(row, "strong", person.name);
        add(row, "p",
          person.count + " action(s)  |  Last active: " +
          (person.last ? person.last.toLocaleString() : "–"),
          MUTED);
        summaryBox.appendChild(row);
      });

    add(summaryBox, "h3", "Activity", "margin:18px 0 6px");
  }

  function render() {
    const items = filtered();

    info.textContent =
      "Showing " + Math.min(shown, items.length) + " of " +
      items.length + " matching record(s) (" + logs.length + " loaded)";

    renderSummary(items);

    list.innerHTML = "";

    if (!items.length) {
      list.textContent = "No activity found.";
      moreBtn.style.display = "none";
      return;
    }

    items.slice(0, shown).forEach(log => {
      list.appendChild(buildCard(log));
    });

    moreBtn.style.display = items.length > shown ? "block" : "none";
  }

  async function load() {
    list.textContent = "Loading activity...";
    stopLive();

    try {
      names = await loadNames();

      const q = query(
        collection(db, "activityLogs"),
        orderBy("createdAt", "desc"),
        limit(config.live ? 100 : Number($("lgLimit").value))
      );

      if (config.live) {
        liveUnsubscribe = onSnapshot(
          q,
          snap => {
            logs = snap.docs.map(d => ({ id: d.id, ...d.data() }));
            render();
          },
          error => {
            console.error("Live activity error:", error);
            list.textContent =
              "Unable to load live activity: " + error.message;
          }
        );
        return;
      }

      const snap = await getDocs(q);
      logs = snap.docs.map(d => ({ id: d.id, ...d.data() }));
      shown = 50;
      render();

    } catch (error) {
      console.error("Activity page error:", error);
      list.textContent = "Unable to load activity: " + error.message;
    }
  }

  ["lgSearch", "lgCategory", "lgRole", "lgFrom", "lgTo"].forEach(id => {
    $(id).addEventListener("input", () => {
      shown = 50;
      render();
    });
  });

  $("lgLimit").addEventListener("change", load);
  $("lgRefresh").addEventListener("click", load);

  moreBtn.addEventListener("click", () => {
    shown += 50;
    render();
  });

  $("lgExport").addEventListener("click", () => {
    const rows = [[
      "Time", "Done by", "Email", "Role", "Type",
      "Action", "Collection", "Document", "Target", "Details"
    ]];

    filtered().forEach(log => {
      rows.push([
        logTimeText(log), log.actorName, log.actorEmail, log.actorRole,
        log.category, log.action, log.collection, log.docId,
        targetLabel(log, names), changesText(log)
      ]);
    });

    downloadCsv("activity-log.csv", rows);
  });

  await load();
}

// =====================================
// CONNECT TO THE APP
// =====================================

onAuthStateChanged(auth, async user => {
  adminProfile = null;
  stopLive();

  if (!user) return;

  try {
    const snap = await getDoc(doc(db, "users", user.uid));
    if (snap.exists() && auth.currentUser?.uid === user.uid) {
      adminProfile = { ...snap.data(), uid: user.uid };
    }
  } catch (error) {
    console.error("Admin monitor profile error:", error);
  }
});

document.addEventListener("click", event => {
  if (event.target.closest("#backBtn") ||
      event.target.closest("[data-page]")) {
    stopLive();
  }

  const button = event.target.closest("[data-page]");

  if (!button || !adminProfile ||
      adminProfile.role !== "admin" ||
      adminProfile.status !== "active") {
    return;
  }

  const view = PAGE_VIEW[button.dataset.page];
  if (!view) return;

  event.preventDefault();
  event.stopImmediatePropagation();

  showContent();
  renderLogPage(view);
}, true);