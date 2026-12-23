// =====================================================
// Load every part of the app. If the internet is slow and a
// part fails, try again (up to 3 times) before showing one
// friendly message with a Reload button.
// =====================================================
const APP_PARTS = [
  "./profile.js",
  "./mock.js",
  "./announcements.js",
  "./speaking.js",
  "./listening.js",
  "./reading.js",
  "./materials.js",
  "./no-paste.js",
  "./writing.js",
  "./safe-download.js",
  "./open-fix.js",
  "./submissions.js",
  "./ea-doing.js"
];
// Admin / Teacher / Office parts. Students skip them to open faster
// (ea-role.js). profile.js loads admin-home, teacher-app and tests-admin.
const STAFF_PARTS = [
  "./ea-people.js",
  "./admin-reports.js",
  "./admin-files.js",
  "./admin-monitor.js",
  "./teacher-tools.js"
];

function loadPart(path, tries = 0) {
  // A new address on each retry, because the browser remembers a failed one
  const url = tries ? path + "?retry=" + tries + "-" + Date.now() : path;
  return import(url).catch(error => {
    if (tries < 3) {
      return new Promise(resolve => setTimeout(resolve, 1200 * (tries + 1)))
        .then(() => loadPart(path, tries + 1));
    }
    console.error("Could not load " + path, error);
    showLoadProblem();
  });
}

function showLoadProblem() {
  if (document.getElementById("eaLoadProblem")) return;
  const bar = document.createElement("div");
  bar.id = "eaLoadProblem";
  bar.style.cssText = "position:fixed;left:12px;right:12px;top:12px;z-index:30000;padding:12px 14px;border-radius:14px;" +
    "background:#1A2270;color:#fff;display:flex;gap:10px;align-items:center;font:600 13px Arial,sans-serif;" +
    "box-shadow:0 10px 30px rgba(0,0,0,.3)";
  bar.innerHTML = '<span style="flex:1">Some parts of the app did not load. The internet may be slow.</span>' +
    '<button type="button" style="border:0;border-radius:18px;padding:8px 14px;background:#C8102E;color:#fff;font-weight:bold">Reload</button>';
  bar.querySelector("button").addEventListener("click", () => location.reload());
  document.body.appendChild(bar);
}

APP_PARTS.forEach(path => loadPart(path));
if (!window.eaStudentOnly) {
  // the Office staff home (ea-people.js) may arrive after the first draw
  Promise.all(STAFF_PARTS.map(path => loadPart(path)))
    .then(() => { if (window.eaShell) window.eaShell.drawHome(false); });
}
import { callStorageFunction } from "./supabase.js";

import {
  auth, db, teacherAuth,
  doc, setDoc, getDoc, updateDoc, serverTimestamp, deleteField,
  collection, getDocs, query, where, onSnapshot,
  rtdb, rtdbRef, rtdbSet, onValue, onDisconnect,
  rtdbServerTimestamp, presenceLive,
  createUserWithEmailAndPassword,
  signInWithEmailAndPassword,
  signOut,
  onAuthStateChanged
} from "./firebase.js";


import { DEFAULT_QUOTA, QUOTA_NAMES } from "./quota.js";
import * as AUI from "./ea-admin-ui.js";
const $ = id => document.getElementById(id);

// Remember who logged in on this phone (ea-role.js reads it on the next open).
// A teacher, admin or office staff on a phone where a student logged in last:
// open the app once more (it then fetches every part, in the usual order).
// If that is not possible, fetch the skipped parts now and draw their home.
let staffLate = null;
onAuthStateChanged(auth, async user => {
  if (!user) return;
  try {
    const snap = await getDoc(doc(db, "users", user.uid));
    if (!snap.exists() || auth.currentUser?.uid !== user.uid) return;
    const role = snap.data().role || "";
    if (!role) return;
    try { localStorage.setItem("ea-last-role", role); } catch (e) { /* private mode */ }
    if (role === "student" || !window.eaStudentOnly || staffLate) return;
    window.eaStudentOnly = false;
    let saved = false, again = true;
    try { saved = localStorage.getItem("ea-last-role") === role; } catch (e) { /* private mode */ }
    try {
      again = sessionStorage.getItem("ea-role-reload") === "1";   // at most once
      if (!again) sessionStorage.setItem("ea-role-reload", "1");
    } catch (e) { again = true; }
    if (saved && !again) { location.reload(); return; }
    staffLate = Promise.all([...STAFF_PARTS, "./admin-home.js", "./teacher-app.js", "./tests-admin.js"]
      .map(path => loadPart(path)));
    await staffLate;
    setTimeout(() => { if (window.eaShell) window.eaShell.drawHome(true); }, 300);
  } catch (e) { /* the next open fetches everything anyway */ }
});

let currentMode = "login";
let currentUserRole = null;
let isCreatingAccount = false;
let currentUserData = null;

let presenceUnsubscribe = null;
let adminUsersUnsubscribe = null;
let adminPresenceUnsubscribe = null;

let adminUserProfiles = [];
let adminPresenceData = {};

const sections = [
  "authSection",
  "pendingSection",
  "restrictedSection",
  "dashboardSection",
  "contentSection"
];

// =====================================
// SECTION MANAGEMENT
// =====================================

function hideSplash() {
  const splash = $("eaSplash");
  if (!splash || splash.dataset.closing) return;
  splash.dataset.closing = "1";
  splash.style.opacity = "0";
  setTimeout(() => splash.remove(), 260);
}

function showSection(id) {
  // A page is ready (dashboard, or the login form when nobody is logged in)
  hideSplash();

  sections.forEach(section => {
    const element = $(section);
    if (element) element.classList.add("hidden");
  });

  if ($(id)) $(id).classList.remove("hidden");
}

// =====================================
// AUTHENTICATION MESSAGE
// =====================================

function message(text, error = true) {
  if (!$("authMessage")) return;

  $("authMessage").textContent = text;
  $("authMessage").style.color =
    error ? "#D34A4A" : "#16865B";
}

// =====================================
// COURSE (chosen at registration)
// =====================================

const COURSES = {
  academic: "IELTS Academic",
  general: "IELTS General Training",
  spoken: "Spoken English"
};

// Batches can also mix Academic and GT students
const BATCH_COURSES = {
  academic: "IELTS Academic",
  general: "IELTS General Training",
  mixed: "IELTS Mixed (Academic + GT)",
  spoken: "Spoken English"
};

// IELTS practice pages hidden from Spoken English students
const IELTS_ONLY_PAGES = ["listening", "reading", "writing", "mock"];

function ensureCourseField() {
  const fields = $("registerFields");
  if (!fields || $("courseInput")) return;

  const label = document.createElement("label");
  label.htmlFor = "courseInput";
  label.textContent = "Course";

  const select = document.createElement("select");
  select.id = "courseInput";
  select.style.cssText =
    "width:100%;box-sizing:border-box;padding:13px;margin:6px 0 12px;" +
    "border:1px solid #D5DCE8;border-radius:10px;background:white;" +
    "color:#17233B;font-size:15px";

  [["", "Select your course"], ...Object.entries(COURSES)].forEach(([value, text]) => {
    const option = document.createElement("option");
    option.value = value;
    option.textContent = text;
    select.appendChild(option);
  });

  fields.append(label, select);
}

ensureCourseField();

// Spoken English students see a dashboard for basic grammar and
// English communication; the IELTS test modules are hidden.
function setText(element, key, spokenText, spoken) {
  if (!element) return;
  if (element.dataset[key] === undefined) element.dataset[key] = element.innerHTML;
  element.innerHTML = spoken ? spokenText : element.dataset[key];
}

function applyCourseVisibility(course) {
  const dashboard = $("studentDashboard");
  if (!dashboard) return;
  const spoken = course === "spoken";

  IELTS_ONLY_PAGES.forEach(page => {
    dashboard.querySelectorAll('[data-page="' + page + '"]').forEach(button => {
      button.style.display = spoken ? "none" : "";
    });
  });

  // Hero card
  const hero = dashboard.querySelector(".hero-card");
  if (hero) {
    setText(hero.querySelector(".hero-tag"), "orig", "YOUR SPOKEN ENGLISH PLAN", spoken);
    setText(hero.querySelector("h2"), "orig", "Speak Today.<br>Shine Tomorrow.", spoken);
    const score = hero.querySelector(".hero-score");
    if (score) score.style.display = spoken ? "none" : "";
  }

  // First section heading
  const heading = dashboard.querySelector(".section-heading");
  if (heading) {
    setText(heading.querySelector("h2"), "orig", "Spoken English", spoken);
    setText(heading.querySelector("span"), "orig", "BASIC GRAMMAR &amp; COMMUNICATION", spoken);
  }

  // Speaking card becomes English Communication
  const speaking = dashboard.querySelector('.skill-card[data-page="speaking"]');
  if (speaking) {
    setText(speaking.querySelector("strong"), "orig", "Communication", spoken);
    setText(speaking.querySelector("small"), "orig", "Daily speaking practice", spoken);
  }

  // Grammar and Vocabulary as big cards next to Communication
  const grid = dashboard.querySelector(".skills-grid");
  if (grid) {
    [["grammar", "📘", "Basic Grammar", "Step-by-step lessons"],
     ["vocabulary", "📚", "Vocabulary", "Everyday words"]].forEach(([page, icon, title, sub]) => {
      let card = grid.querySelector('.skill-card[data-spoken="' + page + '"]');
      if (spoken && !card) {
        card = document.createElement("button");
        card.className = "skill-card";
        card.dataset.page = page;
        card.dataset.spoken = page;
        card.innerHTML = "<span>" + icon + "</span><strong>" + title + "</strong>";
        grid.appendChild(card);
      }
      if (card) card.style.display = spoken ? "" : "none";

      // Avoid showing the same page twice in Learning Tools
      dashboard.querySelectorAll('.tool-item[data-page="' + page + '"]').forEach(item => {
        item.style.display = spoken ? "none" : "";
      });
    });
  }
}

// =====================================
// LOGIN / REGISTER TAB
// =====================================

function setMode(mode) {
  currentMode = mode;

  $("loginTab").classList.toggle("active", mode === "login");
  $("registerTab").classList.toggle("active", mode === "register");

  const fields = $("registerFields");

  if (mode === "register") {
    fields.classList.remove("hidden");
    fields.style.display = "block";
  } else {
    fields.classList.add("hidden");
    fields.style.display = "none";
  }

  $("nameInput").required = mode === "register";

  $("authSubmit").textContent =
    mode === "login" ? "Login" : "Register Account";

  message("");
}

$("loginTab").addEventListener("click", event => {
  event.preventDefault();
  setMode("login");
});

$("registerTab").addEventListener("click", event => {
  event.preventDefault();
  setMode("register");
});

// =====================================
// LOGIN / REGISTRATION FORM
// =====================================

// Clear messages instead of Firebase's codes. Wrong email and wrong password
// get the SAME message, so nobody can find out which emails have an account.
function authText(error) {
  const code = String((error && error.code) || "");
  if (/invalid-credential|wrong-password|user-not-found|invalid-login-credentials/.test(code)) return "Email or password is wrong.";
  if (/too-many-requests/.test(code)) return "Too many wrong tries. Please wait a few minutes, or use Forgot Password.";
  if (/invalid-email/.test(code)) return "This email address is not correct.";
  if (/email-already-in-use/.test(code)) return "An account with this email already exists. Please log in.";
  if (/weak-password/.test(code)) return "Password must be at least 6 characters.";
  if (/user-disabled/.test(code)) return "This account is turned off. Please contact English Achievers.";
  if (/network-request-failed/.test(code)) return "No internet. Please check your connection and try again.";
  if (code) return "Something went wrong. Please try again.";
  return (error && error.message) || "Something went wrong. Please try again.";
}

// 5 wrong passwords for the same email on this device → that email waits 5 minutes
const LOCK_TRIES = 5;
const LOCK_MS = 5 * 60 * 1000;
const lockKey = email => "eaLoginFails_" + email;
function lockRead(email) {
  try { return JSON.parse(localStorage.getItem(lockKey(email)) || "{}") || {}; } catch (e) { return {}; }
}
function lockWrite(email, v) {
  try {
    if (v) localStorage.setItem(lockKey(email), JSON.stringify(v));
    else localStorage.removeItem(lockKey(email));
  } catch (e) { /* private mode: no lock */ }
}
function lockLeft(email) {
  const until = Number(lockRead(email).until) || 0;
  return until > Date.now() ? until - Date.now() : 0;
}
function lockText(ms) {
  const sec = Math.ceil(ms / 1000), m = Math.floor(sec / 60), s = sec % 60;
  const t = m ? m + " min " + (s ? s + " sec" : "") : s + " sec";
  return "Too many wrong tries with this email. Please wait " + t.trim() + ", or use Forgot Password.";
}
// returns the message to show after a wrong password
function lockFail(email) {
  const v = lockRead(email);
  const n = (Number(v.n) || 0) + 1;
  if (n >= LOCK_TRIES) {
    lockWrite(email, { n: 0, until: Date.now() + LOCK_MS });
    return lockText(LOCK_MS);
  }
  lockWrite(email, { n });
  const left = LOCK_TRIES - n;
  return "Email or password is wrong." + (left <= 2 ? " " + left + (left === 1 ? " try" : " tries") + " left." : "");
}

$("authForm").addEventListener("submit", async event => {
  event.preventDefault();

  const email = $("emailInput").value.trim().toLowerCase();
  const password = $("passwordInput").value;

  $("authSubmit").disabled = true;
  message("Please wait...", false);

  try {
    if (currentMode === "register") {
      const name = $("nameInput").value.trim();

      if (!name) {
        throw new Error("Please enter your full name.");
      }

      const course = $("courseInput") ? $("courseInput").value : "";

      if (!COURSES[course]) {
        throw new Error("Please select your course.");
      }

      isCreatingAccount = true;

      try {
        let result;
        try {
          result = await createUserWithEmailAndPassword(auth, email, password);
        } catch (createError) {
          // Started registering before but never verified? Continue with the same email.
          if (createError && createError.code === "auth/email-already-in-use") {
            try {
              result = await signInWithEmailAndPassword(auth, email, password);
            } catch (e) {
              throw new Error("This email already has an account. Please log in, or use “Forgot password?”.");
            }
            const existing = await getDoc(doc(db, "users", result.user.uid));
            if (existing.exists()) {
              isCreatingAccount = false;
              message("This email already has an account – logging you in.", false);
              await loadDashboard(result.user);
              return;
            }
          } else {
            throw createError;
          }
        }

        // The account is finished only after the email is verified
        // (verify.js). Until then the details wait in pendingSignups.
        await setDoc(doc(db, "pendingSignups", result.user.uid), {
          name,
          email,
          ieltsModule: course,
          createdAt: serverTimestamp()
        });

        try {
          const authLib = await import("https://www.gstatic.com/firebasejs/13.5.1/firebase-auth.js");
          try {
            await authLib.sendEmailVerification(result.user, { url: location.origin + location.pathname });
          } catch (linkError) {
            // website not in Firebase "Authorized domains" → send a plain link
            await authLib.sendEmailVerification(result.user);
          }
          try { localStorage.setItem("eaVerifySent_" + result.user.uid, String(Date.now())); } catch (e) { /* ignore */ }
        } catch (mailError) {
          console.warn("Verification email:", mailError);
        }

        isCreatingAccount = false;

        message(
          "Almost done! We sent a link to " + email + ". Open it to verify your email.",
          false
        );

        await loadDashboard(result.user);

      } catch (registrationError) {
        isCreatingAccount = false;

        if (auth.currentUser) {
          try {
            await signOut(auth);
          } catch (signOutError) {
            console.error(signOutError);
          }
        }

        throw registrationError;
      }

    } else {
      const wait = lockLeft(email);
      if (wait) {
        message(lockText(wait));
        return;
      }
      try {
        await signInWithEmailAndPassword(auth, email, password);
      } catch (loginError) {
        if (/invalid-credential|wrong-password|user-not-found|invalid-login-credentials/.test(String(loginError && loginError.code))) {
          console.warn("Login: wrong email or password");
          message(lockFail(email));
          return;
        }
        throw loginError;
      }
      lockWrite(email, null);
      message("✓ Logged in. Opening your dashboard...", false);
      $("authSubmit").textContent = "Opening...";
    }

  } catch (error) {
    console.error("Authentication error:", error);

    message(authText(error));

  } finally {
    $("authSubmit").disabled = false;
  }
});

// =====================================
// LIVE USER PRESENCE SYSTEM
// =====================================

function startPresence(user) {
  if (!user) return;

  if (presenceUnsubscribe) {
    presenceUnsubscribe();
    presenceUnsubscribe = null;
  }

  const statusRef = rtdbRef(rtdb, "status/" + user.uid);
  const connectedRef = rtdbRef(rtdb, ".info/connected");
  let connected = false;

  const write = state => rtdbSet(statusRef, {
    state,
    last_changed: rtdbServerTimestamp()
  });

  // "online" only while the app is on the screen; the "doing" line is sent
  // again right after (admin-home.js listens for ea-presence-online)
  const goOnline = async () => {
    await write("online");
    window.dispatchEvent(new Event("ea-presence-online"));
  };

  const stopWatch = onValue(connectedRef, async snapshot => {
    connected = snapshot.val() === true;
    if (!connected) return;

    try {
      await onDisconnect(statusRef).set({
        state: "offline",
        last_changed: rtdbServerTimestamp()
      });

      if (document.hidden) await write("offline");
      else await goOnline();

    } catch (error) {
      console.error("Presence update error:", error);
    }
  });

  // App sent to the background / tab hidden → offline; back → online again
  const onHide = () => { if (connected && auth.currentUser) write("offline").catch(() => {}); };
  const onShow = () => { if (connected && auth.currentUser && !document.hidden) goOnline().catch(() => {}); };
  const onVis = () => (document.hidden ? onHide() : onShow());
  document.addEventListener("visibilitychange", onVis);
  document.addEventListener("pause", onHide);    // Android app (Capacitor)
  document.addEventListener("resume", onShow);
  window.addEventListener("pagehide", onHide);

  presenceUnsubscribe = () => {
    stopWatch();
    document.removeEventListener("visibilitychange", onVis);
    document.removeEventListener("pause", onHide);
    document.removeEventListener("resume", onShow);
    window.removeEventListener("pagehide", onHide);
  };
}

async function setCurrentUserOffline() {
  const user = auth.currentUser;
  if (!user) return;

  try {
    await rtdbSet(rtdbRef(rtdb, "status/" + user.uid), {
      state: "offline",
      last_changed: rtdbServerTimestamp()
    });
  } catch (error) {
    console.error("Offline status error:", error);
  }
}

// =====================================
// ADMIN: LIVE ONLINE USERS
// =====================================

function stopAdminOnlineMonitor() {
  if (adminUsersUnsubscribe) {
    adminUsersUnsubscribe();
    adminUsersUnsubscribe = null;
  }

  if (adminPresenceUnsubscribe) {
    adminPresenceUnsubscribe();
    adminPresenceUnsubscribe = null;
  }

  adminUserProfiles = [];
  adminPresenceData = {};
}

function createAdminOnlinePanel() {
  const dashboard = $("adminDashboard");
  if (!dashboard || $("adminOnlinePanel")) return;

  const panel = document.createElement("div");
  panel.id = "adminOnlinePanel";

  panel.style.cssText = `
    background:#FFFFFF;
    color:#17233B;
    padding:18px;
    margin:18px 0;
    border-radius:14px;
    border:1px solid #E1E6EF;
  `;

  panel.innerHTML = `
    <div style="display:flex;justify-content:space-between;
      align-items:center;gap:10px;flex-wrap:wrap">
      <div>
        <h3 style="margin:0 0 6px">Live Online Users</h3>
        <p style="margin:0;color:#8992A5;font-size:13px">
          Real-time platform presence
        </p>
      </div>
      <div style="background:#E7F8EF;color:#16865B;
        padding:7px 12px;border-radius:20px;font-size:13px;
        font-weight:bold">
        <span id="adminOnlineCount">0</span> Online
      </div>
    </div>
    <div id="adminOnlineUsersList" style="margin-top:16px">
      Connecting to live presence...
    </div>
  `;

  dashboard.insertBefore(panel, dashboard.firstChild);
}

function renderAdminOnlineUsers() {
  const countElement = $("adminOnlineCount");
  const list = $("adminOnlineUsersList");

  if (!countElement || !list) return;

  const onlineUsers = adminUserProfiles.filter(user =>
    presenceLive(adminPresenceData[user.uid])
  );

  countElement.textContent = onlineUsers.length;
  list.innerHTML = "";

  if (onlineUsers.length === 0) {
    list.textContent = "No users are currently online.";
    return;
  }

  onlineUsers.sort((a, b) =>
    (a.name || "").localeCompare(b.name || "")
  );

  onlineUsers.forEach(user => {
    const card = document.createElement("div");

    card.style.cssText = `
      display:flex;justify-content:space-between;
      align-items:center;gap:12px;padding:12px;
      margin-top:9px;background:#F5F7FB;border-radius:10px;
    `;

    const info = document.createElement("div");
    const name = document.createElement("strong");
    name.textContent = user.name || "Unknown User";

    const email = document.createElement("p");
    email.textContent = user.email || "No email";
    email.style.cssText =
      "margin:5px 0 0;font-size:12px;color:#65718A;word-break:break-word";

    info.append(name, email);

    const role = document.createElement("span");
    role.textContent = (user.role || "user").toUpperCase();
    role.style.cssText = `
      background:#E8EDFF;color:#344A9A;padding:6px 9px;
      border-radius:7px;font-size:12px;font-weight:bold;
      white-space:nowrap;
    `;

    card.append(info, role);
    list.appendChild(card);
  });
}

function startAdminOnlineMonitor() {
  if (currentUserRole !== "admin") return;

  createAdminOnlinePanel();
  stopAdminOnlineMonitor();

  adminUsersUnsubscribe = onSnapshot(
    collection(db, "users"),
    snapshot => {
      adminUserProfiles = [];

      snapshot.forEach(document => {
        adminUserProfiles.push({
          uid: document.id,
          ...document.data()
        });
      });

      renderAdminOnlineUsers();
    },
    error => {
      console.error("Admin user monitor error:", error);
      const list = $("adminOnlineUsersList");
      if (list) {
        list.textContent =
          "Unable to load user profiles: " + error.message;
      }
    }
  );

  adminPresenceUnsubscribe = onValue(
    rtdbRef(rtdb, "status"),
    snapshot => {
      adminPresenceData = snapshot.val() || {};
      renderAdminOnlineUsers();
    },
    error => {
      console.error("Admin presence monitor error:", error);
      const list = $("adminOnlineUsersList");
      if (list) {
        list.textContent =
          "Unable to access live presence: " + error.message;
      }
    }
  );
}

// =====================================
// LOAD DASHBOARD
// =====================================

async function loadDashboard(user) {
  $("logoutBtn").classList.remove("hidden");

  $("studentDashboard").classList.add("hidden");
  $("teacherDashboard").classList.add("hidden");
  $("adminDashboard").classList.add("hidden");
  if ($("staffDashboard")) $("staffDashboard").classList.add("hidden");
  $("bottomNav").classList.add("hidden");

  try {
    const profile = await getDoc(doc(db, "users", user.uid));

    if (!profile.exists()) {
      // Signed up but the email is not verified yet (see verify.js)
      let signup = null;
      try { signup = await getDoc(doc(db, "pendingSignups", user.uid)); } catch (e) { /* ignore */ }
      if ((signup && signup.exists()) || !user.emailVerified ||
          (user.providerData || []).some(p => p && p.providerId === "google.com")) {
        showSection("pendingSection");
        if (window.eaShowVerify) window.eaShowVerify(user);
        return;
      }
      $("restrictedMessage").textContent =
        "User profile not found in Firestore.";
      showSection("restrictedSection");
      return;
    }

    const data = profile.data();

    currentUserRole = data.role;
    currentUserData = data;

    if (data.status === "pending") {
      showSection("pendingSection");
      return;
    }

    if (data.status !== "active") {
      $("restrictedMessage").textContent = data.status === "blocked"
        ? "Your account has been blocked. Please contact English Achievers."
        : "Your account currently does not have platform access.";
      showSection("restrictedSection");
      return;
    }

    if (!["student", "teacher", "admin", "staff"].includes(data.role)) {
      $("restrictedMessage").textContent =
        "Invalid or missing role field: " + JSON.stringify(data.role);
      showSection("restrictedSection");
      return;
    }

    $("userName").textContent = data.name || "User";

    $("userRole").textContent =
      data.role.charAt(0).toUpperCase() +
      data.role.slice(1) +
      " Dashboard";

    $("userAvatar").textContent =
      (data.name || "E").charAt(0).toUpperCase();

    if (data.role === "student") {
      // Student's own course, or the batch course if not chosen
      let course = COURSES[data.ieltsModule] ? data.ieltsModule : "";
      if (!course && data.batchId) {
        try {
          const batchSnap = await getDoc(doc(db, "batches", data.batchId));
          const batchCourse = batchSnap.exists() ? batchSnap.data().ieltsModule : "";
          if (BATCH_COURSES[batchCourse]) course = batchCourse;
        } catch (error) {
          console.error("Batch course error:", error);
        }
      }

      $("userBatch").textContent = (data.batchName
        ? "Batch: " + data.batchName
        : "Batch: Not Assigned") +
        (course ? "  ·  " + BATCH_COURSES[course] : "");

      applyCourseVisibility(course);

      $("studentDashboard").classList.remove("hidden");

    } else {
      $("userBatch").textContent = "";

      if (data.role === "teacher") {
        $("teacherDashboard").classList.remove("hidden");
      } else if (data.role === "staff") {
        // Office staff: their home is drawn by ea-people.js
        if ($("staffDashboard")) $("staffDashboard").classList.remove("hidden");
        $("userRole").textContent = "Office";
      } else {
        $("adminDashboard").classList.remove("hidden");
      }
    }

    if (data.role !== "staff") $("bottomNav").classList.remove("hidden");
    showSection("dashboardSection");

    startPresence(user);

    if (data.role === "admin") {
      startAdminOnlineMonitor();
      renderAdminOverview();
    } else {
      stopAdminOnlineMonitor();
    }

  } catch (error) {
    console.error("Dashboard error:", error);

    $("restrictedMessage").textContent =
      "Error code: " + (error.code || "unknown") +
      " | Message: " + (error.message || "Unknown error");

    showSection("restrictedSection");
  }
}

// =====================================
// ADMIN: DASHBOARD OVERVIEW
// =====================================

async function renderAdminOverview() {
  if (currentUserRole !== "admin") return;

  const elements = [
    $("adminTotalStudents"),
    $("adminPendingStudents"),
    $("adminActiveStudents"),
    $("adminTotalTeachers"),
    $("adminTotalBatches"),
    $("adminActiveUsers")
  ];

  if (elements.some(element => !element)) return;

  elements.forEach(element => {
    element.textContent = "...";
  });

  try {
    // one read of the user list (shared with the new dashboard) instead of 5
    const [usersSnap, batchesSnap] = await Promise.all([
      getDocs(collection(db, "users")),
      getDocs(collection(db, "batches"))
    ]);
    const all = [];
    usersSnap.forEach(d => all.push(d.data()));
    const students = all.filter(u => u.role === "student");

    elements[0].textContent = students.length;
    elements[1].textContent = students.filter(u => u.status === "pending").length;
    elements[2].textContent = students.filter(u => u.status === "active").length;
    elements[3].textContent = all.filter(u => u.role === "teacher").length;
    elements[4].textContent = batchesSnap.size;
    elements[5].textContent = all.filter(u => u.status === "active").length;

  } catch (error) {
    console.error("Admin overview error:", error);
    elements.forEach(element => {
      element.textContent = "!";
    });
    console.error("Error details:", error.message);
  }
}

// =====================================
// ADMIN: ACADEMIC OVERVIEW
// =====================================

async function renderAdminAcademicOverview() {
  if (currentUserRole !== "admin") {
    $("pageContent").textContent = "Admin access required.";
    return;
  }

  $("pageContent").innerHTML = `
    <div class="auth-card">
      <span class="eyebrow">ENGLISH ACHIEVERS</span>
      <h2>Academic Overview</h2>

      <p style="color:#8992A5;line-height:1.6">
        Platform-wide academic monitoring and batch statistics.
      </p>

      <button id="refreshAcademic"
        class="auth-submit" type="button">
        ↻ Refresh Academic Data
      </button>

      <div id="academicSummary" style="margin-top:20px">
        Loading academic information...
      </div>

      <hr style="margin:25px 0">

      <h3>Batch-wise Student Enrollment</h3>
      <div id="academicBatchList">Loading batches...</div>

      <hr style="margin:25px 0">

      <h3>Teacher Batch Assignments</h3>
      <div id="academicTeacherList">Loading teachers...</div>

      <hr style="margin:25px 0">

      <h3>Recent Student Registrations</h3>
      <div id="academicRecentStudents">Loading registrations...</div>

      <p style="margin-top:20px;color:#8992A5;font-size:12px">
        Note: Homework, assignments, submissions and test-result
        statistics will appear after those modules are implemented.
      </p>
    </div>
  `;

  $("refreshAcademic").addEventListener(
    "click",
    renderAdminAcademicOverview
  );

  try {
    const [usersSnap, batchesSnap] = await Promise.all([
      getDocs(collection(db, "users")),
      getDocs(collection(db, "batches"))
    ]);

    const users = [];
    const batches = [];

    usersSnap.forEach(d => {
      users.push({ uid: d.id, ...d.data() });
    });

    batchesSnap.forEach(d => {
      batches.push({ id: d.id, ...d.data() });
    });

    const students = users.filter(u => u.role === "student");
    const teachers = users.filter(u => u.role === "teacher");

    const activeStudents =
      students.filter(u => u.status === "active");

    const pendingStudents =
      students.filter(u => u.status === "pending");

    const rejectedStudents =
      students.filter(u => u.status === "rejected");

    const unassignedStudents =
      students.filter(u => !u.batchId);

    const activeBatches =
      batches.filter(b => b.status === "active");

    const activeTeachers =
      teachers.filter(t => t.status === "active");

    const summary = $("academicSummary");
    summary.innerHTML = "";

    const stats = [
      ["Total Students", students.length],
      ["Active Students", activeStudents.length],
      ["Pending Students", pendingStudents.length],
      ["Rejected Students", rejectedStudents.length],
      ["Unassigned Students", unassignedStudents.length],
      ["Total Teachers", teachers.length],
      ["Active Teachers", activeTeachers.length],
      ["Total Batches", batches.length],
      ["Active Batches", activeBatches.length]
    ];

    const grid = document.createElement("div");

    grid.style.cssText = `
      display:grid;
      grid-template-columns:repeat(auto-fit,minmax(130px,1fr));
      gap:10px;
    `;

    stats.forEach(([label, value]) => {
      const card = document.createElement("div");

      card.style.cssText = `
        background:#F5F7FB;
        border:1px solid #E1E6EF;
        border-radius:12px;
        padding:14px;
      `;

      const number = document.createElement("h2");
      number.textContent = value;
      number.style.cssText =
        "margin:0 0 7px;color:#17233B;font-size:25px";

      const caption = document.createElement("p");
      caption.textContent = label;
      caption.style.cssText =
        "margin:0;color:#65718A;font-size:12px";

      card.append(number, caption);
      grid.appendChild(card);
    });

    summary.appendChild(grid);

    // Batch-wise enrollment
    const batchList = $("academicBatchList");
    batchList.innerHTML = "";

    batches.sort((a, b) =>
      (a.name || "").localeCompare(b.name || "")
    );

    if (batches.length === 0) {
      batchList.textContent = "No batches created yet.";
    } else {
      batches.forEach(batch => {
        const enrolled = students.filter(
          student => student.batchId === batch.id
        );

        const activeEnrolled = enrolled.filter(
          student => student.status === "active"
        );

        const card = document.createElement("div");

        card.style.cssText = `
          background:#F5F7FB;
          border:1px solid #E1E6EF;
          border-radius:10px;
          padding:13px;
          margin-top:10px;
        `;

        const heading = document.createElement("strong");
        heading.textContent = batch.name || "Unnamed Batch";

        const details = document.createElement("p");
        details.textContent =
          "Total enrolled: " + enrolled.length +
          " | Active students: " + activeEnrolled.length;

        details.style.cssText =
          "margin:7px 0;color:#65718A;font-size:13px";

        const status = document.createElement("span");
        status.textContent =
          "Batch Status: " + (batch.status || "Unknown");

        status.style.cssText =
          "font-size:12px;color:#344A9A;font-weight:bold";

        card.append(heading, details, status);
        batchList.appendChild(card);
      });
    }

    // Teacher batch assignments
    const teacherList = $("academicTeacherList");
    teacherList.innerHTML = "";

    teachers.sort((a, b) =>
      (a.name || "").localeCompare(b.name || "")
    );

    if (teachers.length === 0) {
      teacherList.textContent = "No teachers registered yet.";
    } else {
      teachers.forEach(teacher => {
        const assignedIds = Array.isArray(teacher.assignedBatches)
          ? teacher.assignedBatches.map(item =>
              typeof item === "string" ? item : item?.id
            ).filter(Boolean)
          : [];

        const assignedNames = assignedIds.map(id => {
          const batch = batches.find(b => b.id === id);
          return batch ? batch.name : "Unknown batch (" + id + ")";
        });

        const card = document.createElement("div");

        card.style.cssText = `
          background:#F5F7FB;
          border:1px solid #E1E6EF;
          border-radius:10px;
          padding:13px;
          margin-top:10px;
        `;

        const name = document.createElement("strong");
        name.textContent = teacher.name || "Name unavailable";

        const email = document.createElement("p");
        email.textContent = teacher.email || "No email";
        email.style.cssText =
          "margin:5px 0;color:#65718A;font-size:12px";

        const assignment = document.createElement("p");
        assignment.textContent = assignedNames.length
          ? "Assigned batches: " + assignedNames.join(", ")
          : "No batches assigned";

        assignment.style.cssText =
          "margin:7px 0;color:#344A9A;font-size:13px";

        const status = document.createElement("p");
        status.textContent =
          "Account Status: " + (teacher.status || "Unknown");
        status.style.cssText =
          "margin:0;color:#65718A;font-size:12px";

        card.append(name, email, assignment, status);
        teacherList.appendChild(card);
      });
    }

    // Recent student registrations
    const recentList = $("academicRecentStudents");
    recentList.innerHTML = "";

    const recentStudents = [...students].sort((a, b) => {
      const dateA = a.createdAt?.toMillis
        ? a.createdAt.toMillis()
        : 0;

      const dateB = b.createdAt?.toMillis
        ? b.createdAt.toMillis()
        : 0;

      return dateB - dateA;
    }).slice(0, 10);

    if (recentStudents.length === 0) {
      recentList.textContent = "No student registrations found.";
    } else {
      recentStudents.forEach(student => {
        const card = document.createElement("div");

        card.style.cssText = `
          background:#F5F7FB;
          border:1px solid #E1E6EF;
          border-radius:10px;
          padding:12px;
          margin-top:9px;
        `;

        const name = document.createElement("strong");
        name.textContent = student.name || "Name unavailable";

        const email = document.createElement("p");
        email.textContent = student.email || "No email";
        email.style.cssText =
          "margin:5px 0;color:#65718A;font-size:12px";

        const batch = document.createElement("p");
        batch.textContent =
          "Batch: " + (student.batchName || "Not Assigned");
        batch.style.cssText =
          "margin:5px 0;color:#65718A;font-size:12px";

        const status = document.createElement("p");
        status.textContent =
          "Status: " + (student.status || "Unknown");
        status.style.cssText =
          "margin:5px 0;color:#344A9A;font-size:12px;font-weight:bold";

        let dateText = "Registration date unavailable";

        if (student.createdAt?.toDate) {
          dateText = student.createdAt.toDate().toLocaleString();
        }

        const date = document.createElement("p");
        date.textContent = dateText;
        date.style.cssText =
          "margin:5px 0 0;color:#8992A5;font-size:12px";

        card.append(name, email, batch, status, date);
        recentList.appendChild(card);
      });
    }

  } catch (error) {
    console.error("Academic overview error:", error);

    $("academicSummary").textContent =
      "Unable to load academic information: " + error.message;

    $("academicBatchList").textContent =
      "Unable to load batch information.";

    $("academicTeacherList").textContent =
      "Unable to load teacher information.";

    $("academicRecentStudents").textContent =
      "Unable to load registration information.";
  }
}

// =====================================
// FIREBASE AUTH STATE
// =====================================

let loggedOutChecked = false;
onAuthStateChanged(auth, user => {
  if (user) {
    if (!isCreatingAccount) loadDashboard(user);

  } else {
    // While the app opens, Firebase can say "nobody is logged in" for a moment
    // before it has read the saved login. Keep the start screen a little longer
    // and only show the login form if still nobody is logged in.
    if (!loggedOutChecked) {
      loggedOutChecked = true;
      setTimeout(() => { if (!auth.currentUser) showLoggedOut(); }, 1500);
      return;
    }
    showLoggedOut();
  }
});

function showLoggedOut() {
  {
    if (presenceUnsubscribe) {
      presenceUnsubscribe();
      presenceUnsubscribe = null;
    }

    stopAdminOnlineMonitor();

    currentUserRole = null;
    currentUserData = null;

    $("logoutBtn").classList.add("hidden");
    $("bottomNav").classList.add("hidden");

    $("authSubmit").textContent = currentMode === "register" ? "Register Account" : "Login";
    message("");

    showSection("authSection");
  }
}

// =====================================
// LOGOUT
// =====================================

async function logout() {
  const button = $("logoutBtn");
  // keep the button's icon (small phones show only the icon)
  const label = button ? [...button.childNodes].find(n => n.nodeType === 3 && n.textContent.trim()) : null;
  if (button) {
    button.disabled = true;
    if (label) label.textContent = "Logging out...";
  }

  try {
    // Do not wait long for the "offline" mark
    await Promise.race([
      setCurrentUserOffline(),
      new Promise(resolve => setTimeout(resolve, 1200))
    ]);

    if (presenceUnsubscribe) {
      presenceUnsubscribe();
      presenceUnsubscribe = null;
    }

    stopAdminOnlineMonitor();
    await signOut(auth);

  } catch (error) {
    console.error("Logout error:", error);
  } finally {
    if (button) {
      button.disabled = false;
      if (label) label.textContent = "Logout";
      else if (!button.querySelector(".nt-out")) button.textContent = "Logout";
    }
  }
}

$("logoutBtn").addEventListener("click", logout);
$("pendingLogout").addEventListener("click", logout);
$("restrictedLogout").addEventListener("click", logout);

// =====================================
// UPDATE STUDENT STATUS
// =====================================

async function setStatus(uid, status) {
  try {
    await updateDoc(doc(db, "users", uid), { status, statusChangedAt: serverTimestamp() });   // the notification sender uses the time
    await renderAdminStudents(studentFilterMemo);
  } catch (error) {
    alert("Error: " + error.message);
    await renderAdminStudents(studentFilterMemo);
  }
}

// =====================================
// LOAD ACTIVE BATCHES
// =====================================

async function getActiveBatches() {
  const snap = await getDocs(
    query(collection(db, "batches"), where("status", "==", "active"))
  );

  const batches = [];

  snap.forEach(d => {
    const data = d.data();
    batches.push({
      id: d.id,
      name: data.name || "Unnamed Batch"
    });
  });

  batches.sort((a, b) => a.name.localeCompare(b.name));
  return batches;
}

// =====================================
// CREATE STUDENT BATCH DROPDOWN
// =====================================

function createBatchDropdown(batches, selectedId = "") {
  const select = document.createElement("select");

  select.style.cssText =
    "width:100%;padding:13px;margin:10px 0;border:1px solid #D5DCE8;border-radius:10px;background:white;color:#17233B;font-size:15px";

  const placeholder = document.createElement("option");
  placeholder.value = "";
  placeholder.textContent = "Select a batch";
  select.appendChild(placeholder);

  batches.forEach(batch => {
    const option = document.createElement("option");
    option.value = batch.id;
    option.textContent = batch.name;

    if (batch.id === selectedId) option.selected = true;
    select.appendChild(option);
  });

  if (batches.length === 0) {
    select.disabled = true;
    placeholder.textContent = "No active batches available";
  }

  return select;
}

// =====================================
// ASSIGN STUDENT BATCH
// =====================================

async function assignStudentBatch(student, batch, feedback, button) {
  if (!batch) {
    alert("Please select a batch.");
    return;
  }

  button.disabled = true;
  button.textContent = "Assigning...";

  try {
    await updateDoc(doc(db, "users", student.uid), {
      batchId: batch.id,
      batchName: batch.name
    });

    feedback.textContent =
      "✓ " + batch.name + " assigned successfully.";

    feedback.style.color = "#16865B";
    button.textContent = "✓ Assigned";

  } catch (error) {
    console.error("Student batch assignment error:", error);

    feedback.textContent = "Error: " + error.message;
    feedback.style.color = "#D34A4A";
    button.textContent = "Assign Batch";

  } finally {
    button.disabled = false;
  }
}

// =====================================
// STUDENT CARD
// =====================================

const STATUS_LOOK = {
  pending: ["⏳ Waiting for approval", "#FFF3DC", "#9A6A00", "#E8B64C"],
  active: ["✅ Approved", "#E3F7EC", "#13794F", "#16865B"],
  rejected: ["⛔ Rejected", "#FDE8E8", "#B42318", "#D34A4A"]
};

function statusBadge(status) {
  const [text, bg, fg] = STATUS_LOOK[status] || ["Status: " + (status || "unknown"), "#EEF1F7", "#45506A"];
  const badge = document.createElement("span");
  badge.textContent = text;
  badge.style.cssText =
    "display:inline-block;padding:5px 11px;border-radius:20px;font-size:12px;" +
    "font-weight:bold;background:" + bg + ";color:" + fg;
  return badge;
}

// Big, clear Approve / Reject buttons for Admin
function decisionBox(student) {
  const box = document.createElement("div");
  box.style.cssText =
    "margin:12px 0 4px;padding:12px;border-radius:12px;background:white;" +
    "border:1px solid #E6EAF2";

  const question = document.createElement("p");
  question.style.cssText = "margin:0 0 10px;font-size:14px;font-weight:bold;color:#17233B";

  const row = document.createElement("div");
  row.style.cssText = "display:flex;gap:8px";

  function makeButton(text, colours) {
    const b = document.createElement("button");
    b.type = "button";
    b.textContent = text;
    b.style.cssText =
      "flex:1;padding:13px 8px;border-radius:10px;font-size:15px;font-weight:bold;cursor:pointer;" + colours;
    return b;
  }

  const note = document.createElement("p");
  note.style.cssText = "margin:8px 0 0;font-size:12px;color:#65718A";

  async function decide(button, status, confirmText) {
    if (confirmText && !(await eaConfirm(confirmText))) return;
    box.querySelectorAll("button").forEach(b => { b.disabled = true; });
    button.textContent = "Saving...";
    await setStatus(student.uid, status);
  }

  if (student.status === "pending") {
    question.textContent = "Allow this student to use the app?";
    const approve = makeButton("✓ Approve", "border:0;background:#16865B;color:white");
    const reject = makeButton("✕ Reject", "background:white;color:#C0392B;border:2px solid #E8A0A0");
    approve.addEventListener("click", () => decide(approve, "active"));
    reject.addEventListener("click", () => decide(reject, "rejected",
      "Reject " + (student.name || "this student") + "? They will not be able to use the app."));
    row.append(approve, reject);
    note.textContent = student.batchId
      ? "After approval the student can log in and see their batch."
      : "After approval you can assign a batch here.";
  } else if (student.status === "rejected") {
    question.textContent = "This student was rejected.";
    const again = makeButton("↺ Approve instead", "border:0;background:#16865B;color:white");
    again.addEventListener("click", () => decide(again, "active"));
    row.append(again);
  } else {
    return null;
  }

  box.append(question, row, note);
  return box;
}

function createStudentCard(student, batches, allowStatusActions = false) {
  const card = document.createElement("div");
  if (allowStatusActions && student.uid) card.dataset.uid = student.uid;   // ea-people.js: Edit name & phone
  const look = STATUS_LOOK[student.status] || STATUS_LOOK.active;

  card.style.cssText =
    "padding:15px;margin-top:12px;background:#F5F7FB;color:#17233B;border-radius:12px;" +
    "border-left:5px solid " + look[3];

  const name = document.createElement("h3");
  name.textContent = student.name || "Name unavailable";
  name.style.margin = "0 0 6px";

  const email = document.createElement("p");
  email.textContent = "Email: " + (student.email || "N/A");

  const status = statusBadge(student.status);

  const currentBatch = document.createElement("p");
  currentBatch.textContent =
    "Current Batch: " + (student.batchName || "Not Assigned");

  const course = document.createElement("p");
  course.textContent = "Course: " + (COURSES[student.ieltsModule] || "Not selected");
  course.style.cssText = "font-weight:bold;color:#344A9A";

  card.append(name, status, email, currentBatch, course);

  if (allowStatusActions) {
    const decision = decisionBox(student);
    if (decision) card.appendChild(decision);
  }

  // Admin can correct the course
  if (allowStatusActions) {
    const courseSelect = document.createElement("select");
    courseSelect.style.cssText =
      "width:100%;padding:11px;margin:4px 0;border:1px solid #D5DCE8;" +
      "border-radius:10px;background:white;color:#17233B;font-size:14px";

    [["", "Course not selected"], ...Object.entries(COURSES)].forEach(([value, text]) => {
      const option = document.createElement("option");
      option.value = value;
      option.textContent = text;
      courseSelect.appendChild(option);
    });
    courseSelect.value = COURSES[student.ieltsModule] ? student.ieltsModule : "";

    const courseNote = document.createElement("p");
    courseNote.style.cssText = "margin:4px 0 0;font-size:12px";

    courseSelect.addEventListener("change", async () => {
      courseSelect.disabled = true;
      courseNote.style.color = "#65718A";
      courseNote.textContent = "Saving...";
      try {
        await updateDoc(doc(db, "users", student.uid), { ieltsModule: courseSelect.value });
        student.ieltsModule = courseSelect.value;
        course.textContent = "Course: " + (COURSES[courseSelect.value] || "Not selected");
        courseNote.style.color = "#16865B";
        courseNote.textContent = "✓ Course saved";
      } catch (error) {
        courseNote.style.color = "#D34A4A";
        courseNote.textContent = "Error: " + error.message;
      }
      courseSelect.disabled = false;
    });

    const courseHeading = document.createElement("h4");
    courseHeading.textContent = "Change Course";
    courseHeading.style.marginTop = "16px";

    card.append(courseHeading, courseSelect, courseNote);
  }

  // A batch can be given only after the student is approved
  if (student.status !== "active") {
    const wait = document.createElement("p");
    wait.textContent = student.status === "pending"
      ? "🔒 Batch: approve this student first, then you can assign a batch."
      : "🔒 Batch: this student is not approved, so no batch can be assigned.";
    if (!allowStatusActions && student.status === "pending") {
      wait.textContent = "🔒 Waiting for Admin approval. You can enrol this student after Admin approves.";
    }
    wait.style.cssText =
      "margin-top:12px;padding:10px 12px;border-radius:10px;" +
      "background:#EEF1F7;color:#45506A;font-size:13px;font-weight:bold";
    card.appendChild(wait);
    return card;
  }

  // Teachers can enrol a student only once. After that, only Admin
  // can move the student to another batch.
  if (!allowStatusActions && student.batchId) {
    const locked = document.createElement("p");
    locked.textContent =
      "🔒 Enrolled in " + (student.batchName || "a batch") +
      ". Only Admin can change the batch.";
    locked.style.cssText =
      "margin-top:12px;padding:10px 12px;border-radius:10px;" +
      "background:#FFF6E3;color:#7A5A12;font-size:13px;font-weight:bold";
    card.appendChild(locked);
    return card;
  }

  const heading = document.createElement("h4");
  heading.textContent = allowStatusActions ? "Assign / Change Batch" : "Enrol in a Batch";
  heading.style.marginTop = "18px";

  const select = createBatchDropdown(batches, student.batchId || "");

  const assignButton = document.createElement("button");
  assignButton.type = "button";
  assignButton.className = "auth-submit";
  assignButton.textContent = "Assign Batch";
  assignButton.disabled = batches.length === 0;

  const feedback = document.createElement("p");
  feedback.style.marginTop = "8px";

  assignButton.addEventListener("click", async () => {
    const batch = batches.find(item => item.id === select.value);
    if (!allowStatusActions && batch && !(await eaConfirm(
      "Enrol " + (student.name || "this student") + " in " + batch.name +
      "?\n\nAfter this, only Admin can change the batch."))) {
      return;
    }
    await assignStudentBatch(student, batch, feedback, assignButton);
    if (!allowStatusActions && feedback.style.color === "rgb(22, 134, 91)") {
      select.disabled = true;
      assignButton.disabled = true;
      assignButton.textContent = "🔒 Enrolled";
    }
  });

  card.append(heading, select, assignButton, feedback);

  // Walk-in students: how many mock tests they paid for (empty = no limit)
  if (allowStatusActions) {
    const mh = document.createElement("h4");
    mh.textContent = "Full mock tests (this student)";
    mh.style.marginTop = "18px";
    const row = document.createElement("div");
    row.style.cssText = "display:flex;gap:8px;align-items:center";
    const num = document.createElement("input");
    num.type = "number"; num.min = "0"; num.max = "50"; num.step = "1";
    num.placeholder = "No limit";
    num.value = typeof student.mockCredits === "number" ? String(student.mockCredits) : "";
    num.style.cssText = "width:120px;flex:none;margin:0";
    const save = document.createElement("button");
    save.type = "button";
    save.className = "auth-submit";
    save.style.cssText = "margin:0;width:auto;padding:10px 16px";
    save.textContent = "Save";
    const note = document.createElement("p");
    note.style.cssText = "margin:6px 0 0;font-size:12px;color:#65718A";
    note.textContent = "Only if this student needs a different number than the batch (for example a walk-in who bought 2). Empty = use the batch number.";
    save.addEventListener("click", async () => {
      const v = num.value.trim();
      const n = v === "" ? null : Math.max(0, Math.min(50, Math.floor(Number(v))));
      if (v !== "" && Number.isNaN(n)) { note.style.color = "#D34A4A"; note.textContent = "Write a number."; return; }
      save.disabled = true;
      try {
        await updateDoc(doc(db, "users", student.uid), { mockCredits: n === null ? deleteField() : n });
        student.mockCredits = n === null ? undefined : n;
        note.style.color = "#16865B";
        note.textContent = n === null ? "✓ Uses the batch number" : "✓ Saved: " + n + " mock test" + (n === 1 ? "" : "s");
      } catch (error) {
        note.style.color = "#D34A4A";
        note.textContent = "Error: " + error.message;
      }
      save.disabled = false;
    });
    row.append(num, save);
    card.append(mh, row, note);

    // Walk-in package: Listening / Reading / Writing tests and live Speaking
    // bought by this student (0 = that page stays hidden). Full mocks = box above.
    const ph = document.createElement("h4");
    ph.textContent = "Walk-in package (tests bought)";
    ph.style.marginTop = "18px";
    const pgrid = document.createElement("div");
    pgrid.style.cssText = "display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:8px";
    const packNow = student.walkPack && typeof student.walkPack === "object" ? student.walkPack : null;
    const packIn = {};
    [["listening", "Listening"], ["reading", "Reading"], ["writing", "Writing"], ["speaking", "Speaking (live)"]].forEach(([k, t]) => {
      const w = document.createElement("label");
      w.style.cssText = "display:block;font-size:12px;font-weight:bold;color:#45506A";
      w.textContent = t;
      const i = document.createElement("input");
      i.type = "number"; i.min = "0"; i.max = "50"; i.step = "1";
      i.value = packNow && typeof packNow[k] === "number" ? String(packNow[k]) : "";
      i.placeholder = "0";
      i.style.cssText = "display:block;width:100%;box-sizing:border-box;margin:4px 0 0";
      w.appendChild(i);
      pgrid.appendChild(w);
      packIn[k] = i;
    });
    // Cambridge IELTS tests (in the skills bought): free any time, or hidden
    const camW = document.createElement("label");
    camW.style.cssText = "display:block;font-size:12px;font-weight:bold;color:#45506A;grid-column:1/-1";
    camW.textContent = "Cambridge tests";
    const cam = document.createElement("select");
    cam.style.cssText = "display:block;width:100%;box-sizing:border-box;margin:4px 0 0";
    [["hidden", "Hidden"], ["free", "Free (any time, not counted)"]].forEach(([v, t]) => {
      const o = document.createElement("option"); o.value = v; o.textContent = t; cam.appendChild(o);
    });
    cam.value = packNow && packNow.cambridge === "free" ? "free" : "hidden";
    camW.appendChild(cam);
    pgrid.appendChild(camW);
    const psave = document.createElement("button");
    psave.type = "button";
    psave.className = "auth-submit";
    psave.style.cssText = "margin:10px 0 0;width:auto;padding:10px 16px";
    psave.textContent = "Save package";
    const pnote = document.createElement("p");
    pnote.style.cssText = "margin:6px 0 0;font-size:12px;color:#65718A";
    pnote.textContent = "For walk-ins only. Student paid again? Raise the number. All boxes empty = no package (Mock Test only).";
    psave.addEventListener("click", async () => {
      const pack = {};
      let bad = false, any = false;
      Object.entries(packIn).forEach(([k, i]) => {
        const v = i.value.trim();
        if (v !== "") any = true;
        const n = v === "" ? 0 : Number(v);
        if (!(Number.isInteger(n) && n >= 0 && n <= 50)) bad = true;
        pack[k] = n;
      });
      if (bad) { pnote.style.color = "#D34A4A"; pnote.textContent = "Whole numbers from 0 to 50."; return; }
      if (cam.value === "free") any = true;
      pack.cambridge = cam.value;
      psave.disabled = true;
      try {
        await updateDoc(doc(db, "users", student.uid), { walkPack: any ? pack : deleteField() });
        student.walkPack = any ? pack : undefined;
        pnote.style.color = "#16865B";
        pnote.textContent = any
          ? "✓ Saved: Listening " + pack.listening + ", Reading " + pack.reading + ", Writing " + pack.writing + ", Speaking " + pack.speaking +
            ", Cambridge " + (pack.cambridge === "free" ? "free" : "hidden")
          : "✓ No package (Mock Test only)";
      } catch (error) {
        pnote.style.color = "#D34A4A";
        pnote.textContent = "Error: " + error.message;
      }
      psave.disabled = false;
    });
    card.append(ph, pgrid, psave, pnote);

    // Test counters kept on the server (testUsage). Admin can reset them,
    // e.g. after cancelling a mock registration for the student.
    const uh = document.createElement("h4");
    uh.textContent = "Tests used (counter)";
    uh.style.marginTop = "18px";
    const ul = document.createElement("p");
    ul.style.cssText = "margin:0;font-size:13px;color:#45506A";
    ul.textContent = "Loading...";
    const ur = document.createElement("button");
    ur.type = "button";
    ur.className = "auth-submit";
    ur.style.cssText = "margin:8px 0 0;width:auto;padding:9px 14px;background:#fff;color:#C0392B;border:1px solid #F3C4C4";
    ur.textContent = "Reset counters to 0";
    const show = d => {
      ul.textContent = "Listening " + (d.listening || 0) + " · Reading " + (d.reading || 0) + " · Writing " + (d.writing || 0) +
        " · Speaking " + (d.speaking || 0) + " · Mock " + (d.mock || 0);
    };
    getDoc(doc(db, "testUsage", student.uid))
      .then(snap => show(snap.exists() ? snap.data() : {}))
      .catch(() => { ul.textContent = "Could not read the counter."; });
    ur.addEventListener("click", async () => {
      if (!(await eaConfirm("Reset this student's test counters to 0? They can then take new tests again (up to the batch limits)."))) return;
      ur.disabled = true;
      try {
        await setDoc(doc(db, "testUsage", student.uid), { listening: 0, reading: 0, writing: 0, speaking: 0, mock: 0 });
        show({});
      } catch (error) {
        ul.textContent = "Error: " + error.message;
      }
      ur.disabled = false;
    });
    card.append(uh, ul, ur);

    // How this student writes Writing tests (writing.js)
    const wh = document.createElement("h4");
    wh.textContent = "✍️ Writing mode";
    wh.style.marginTop = "18px";
    const wrow = document.createElement("div");
    wrow.style.cssText = "display:flex;gap:8px;align-items:center";
    const wsel = document.createElement("select");
    wsel.style.cssText = "flex:1;margin:0";
    [["type", "⌨️ Type on screen"], ["paper", "📝 Write on paper (hard copy)"], ["choose", "🔀 Student chooses"]].forEach(([v, t]) => {
      const o = document.createElement("option");
      o.value = v;
      o.textContent = t;
      wsel.appendChild(o);
    });
    wsel.value = ["paper", "choose"].includes(student.writingMode) ? student.writingMode : "type";
    const wsave = document.createElement("button");
    wsave.type = "button";
    wsave.className = "auth-submit";
    wsave.style.cssText = "margin:0;width:auto;padding:10px 16px";
    wsave.textContent = "Save";
    const wnote = document.createElement("p");
    wnote.style.cssText = "margin:6px 0 0;font-size:12px;color:#65718A";
    wnote.textContent = "Paper: the student writes on paper, hands the hard copy to the teacher, and the teacher gives the band in the app.";
    wsave.addEventListener("click", async () => {
      wsave.disabled = true;
      try {
        const v = wsel.value;
        await updateDoc(doc(db, "users", student.uid), { writingMode: v === "type" ? deleteField() : v });
        student.writingMode = v === "type" ? undefined : v;
        wnote.style.color = "#16865B";
        wnote.textContent = "✓ Saved: " + wsel.options[wsel.selectedIndex].textContent;
      } catch (error) {
        wnote.style.color = "#D34A4A";
        wnote.textContent = "Error: " + error.message;
      }
      wsave.disabled = false;
    });
    wrow.append(wsel, wsave);
    card.append(wh, wrow, wnote);
  }

  return card;
}

// =====================================
// ADMIN: STUDENT MANAGEMENT
// =====================================

async function renderAdminStudents(keep) {
  keep = keep && typeof keep === "object" ? keep : {};
  if (currentUserRole !== "admin") {
    $("pageContent").textContent = "Admin access required.";
    return;
  }

  $("pageContent").innerHTML = `
    <div class="auth-card">
      <span class="eyebrow">ENGLISH ACHIEVERS</span>
      <h2>Manage Students</h2>

      <button id="refreshStudents" class="auth-submit" type="button">
        ↻ Refresh Students
      </button>

      <div id="studentCount" style="margin:15px 0"></div>
      <div id="studentTools"></div>
      <div id="studentsList">Loading students...</div>
    </div>
  `;

  $("refreshStudents").addEventListener("click", () => renderAdminStudents(studentFilterMemo));

  try {
    const [studentSnap, batches] = await Promise.all([
      getDocs(query(collection(db, "users"),
        where("role", "==", "student"))),
      getActiveBatches()
    ]);

    const list = $("studentsList");
    if (!list || !$("studentCount")) return;   // the admin left this page while it was loading

    $("studentCount").textContent =
      "Total registered students: " + studentSnap.size;

    if (studentSnap.empty) {
      list.textContent = "No students registered yet.";
      return;
    }

    list.innerHTML = "";

    const students = [];

    studentSnap.forEach(d => {
      students.push({ ...d.data(), uid: d.id });
    });

    const order = { pending: 0, active: 1, rejected: 2 };
    students.sort((a, b) =>
      ((order[a.status] ?? 3) - (order[b.status] ?? 3)) ||
      (a.name || "").localeCompare(b.name || "")
    );

    const waiting = students.filter(st => st.status === "pending").length;
    $("studentCount").innerHTML = "";
    const total = document.createElement("p");
    total.textContent = "Total registered students: " + students.length;
    total.style.margin = "0 0 8px";
    $("studentCount").appendChild(total);
    if (waiting) {
      const alertBox = document.createElement("p");
      alertBox.textContent = "⏳ " + waiting + " student(s) waiting for your approval – shown first.";
      alertBox.style.cssText =
        "margin:0;padding:10px 12px;border-radius:10px;background:#FFF3DC;color:#9A6A00;font-weight:bold";
      $("studentCount").appendChild(alertBox);
    }

    studentFinder(students, batches, list, keep);

  } catch (error) {
    console.error("Student loading error:", error);
    const box = $("studentsList");
    if (box) box.textContent = "Error loading students: " + error.message;
  }
}

// the filters stay the same after Approve / Reject / Refresh
let studentFilterMemo = {};

// Search, status and batch filters, and approving many at once
// (Admin > Students). Approving uses the same fields as one
// Approve press: status + statusChangedAt.
function studentFinder(students, batches, list, keep) {
  const tools = $("studentTools");
  tools.innerHTML = "";
  const el = (tag, css, text) => {
    const e = document.createElement(tag);
    if (css) e.style.cssText = css;
    if (text != null) e.textContent = text;
    return e;
  };
  const FIELD = "box-sizing:border-box;padding:12px;border:1.5px solid #E1E5F2;border-radius:12px;background:#fff;" +
    "color:#10173A;font-size:14px;margin:0;font-family:inherit";

  const search = el("input", FIELD + ";width:100%");
  search.type = "search";
  search.placeholder = "Search name, email or phone";
  search.setAttribute("aria-label", "Search students");
  search.value = keep.text || "";

  const chips = el("div", "display:flex;gap:6px;flex-wrap:wrap;margin:10px 0 0");
  let status = keep.status || "all";
  const STATUS = [["all", "All"], ["pending", "Waiting"], ["active", "Approved"], ["rejected", "Rejected"]];
  const count = v => v === "all" ? students.length : students.filter(st => st.status === v).length;
  const chipButtons = STATUS.map(([v, t]) => {
    const b = el("button", "", t + " " + count(v));
    b.type = "button";
    b.dataset.v = v;
    b.addEventListener("click", () => { status = v; draw(); });
    chips.appendChild(b);
    return b;
  });

  const batchSel = el("select", FIELD + ";width:100%;margin-top:10px");
  batchSel.setAttribute("aria-label", "Filter by batch");
  [["", "All batches"], ["none", "No batch yet"], ...batches.map(b => [b.id, b.name])].forEach(([v, t]) => {
    const o = el("option", "", t);
    o.value = v;
    batchSel.appendChild(o);
  });
  batchSel.value = keep.batch || "";
  if (batchSel.selectedIndex < 0) batchSel.value = "";

  const shownLine = el("p", "margin:10px 0 0;font-size:13px;color:#5A6482");

  // shown only when the list has students waiting for approval
  const bulk = el("div", "display:none;align-items:center;gap:10px;flex-wrap:wrap;margin:10px 0 0;padding:10px 12px;" +
    "border-radius:12px;background:#EEF0FA");
  const allLabel = el("label", "display:flex;align-items:center;gap:8px;font-size:14px;font-weight:600;color:#141C5E;cursor:pointer;margin:0");
  const allBox = el("input", "width:20px;height:20px;margin:0;accent-color:#283593");
  allBox.type = "checkbox";
  allLabel.append(allBox, document.createTextNode("Select all waiting"));
  const approveSel = el("button", "margin-left:auto;border:0;border-radius:10px;padding:10px 14px;font-weight:700;font-size:14px;" +
    "background:#16865B;color:#fff;cursor:pointer");
  approveSel.type = "button";
  const bulkNote = el("p", "flex-basis:100%;margin:0;font-size:12px;color:#5A6482");
  bulk.append(allLabel, approveSel, bulkNote);

  tools.append(search, chips, batchSel, shownLine, bulk);

  const picked = new Set();
  let shownPending = [];

  function paintChips() {
    chipButtons.forEach(b => {
      const on = b.dataset.v === status;
      b.style.cssText = "border-radius:18px;padding:8px 13px;font-size:13px;font-weight:700;cursor:pointer;font-family:inherit;" +
        (on ? "border:0;background:#283593;color:#fff" : "border:1.5px solid #E1E5F2;background:#fff;color:#141C5E");
      b.setAttribute("aria-pressed", on ? "true" : "false");
    });
  }

  function paintBulk() {
    const n = shownPending.filter(st => picked.has(st.uid)).length;
    bulk.style.display = shownPending.length ? "flex" : "none";
    approveSel.textContent = "Approve selected (" + n + ")";
    approveSel.disabled = n === 0;
    approveSel.style.opacity = n ? "1" : ".5";
    allBox.checked = !!shownPending.length && n === shownPending.length;
    bulkNote.textContent = "Tick the students you know. Approved students can then log in.";
  }

  function draw() {
    paintChips();
    const t = search.value.trim().toLowerCase();
    const bv = batchSel.value;
    const shown = students.filter(st => {
      if (status !== "all" && st.status !== status) return false;
      if (bv === "none" && st.batchId) return false;
      if (bv && bv !== "none" && st.batchId !== bv) return false;
      if (!t) return true;
      return [st.name, st.email, st.phone].some(v => String(v || "").toLowerCase().includes(t));
    });
    shownPending = shown.filter(st => st.status === "pending");
    [...picked].forEach(uid => { if (!shownPending.some(st => st.uid === uid)) picked.delete(uid); });
    studentFilterMemo = { text: search.value, status, batch: bv };
    shownLine.textContent = "Showing " + shown.length + " of " + students.length + " students";

    list.innerHTML = "";
    if (!shown.length) {
      list.appendChild(el("p", "margin:14px 0;padding:16px;border-radius:12px;background:#F5F7FB;color:#5A6482;text-align:center",
        "No students match. Try another name or filter."));
    }
    shown.forEach(student => {
      const card = createStudentCard(student, batches, true);
      if (student.status === "pending") {
        const pick = el("label", "display:flex;align-items:center;gap:8px;margin:0 0 8px;font-size:13px;font-weight:700;color:#283593;cursor:pointer");
        const box = el("input", "width:20px;height:20px;margin:0;accent-color:#283593");
        box.type = "checkbox";
        box.checked = picked.has(student.uid);
        box.setAttribute("aria-label", "Select " + (student.name || "student"));
        box.addEventListener("change", () => {
          if (box.checked) picked.add(student.uid); else picked.delete(student.uid);
          paintBulk();
        });
        pick.append(box, document.createTextNode("Select"));
        card.prepend(pick);
      }
      list.appendChild(card);
    });
    paintBulk();
  }

  allBox.addEventListener("change", () => {
    shownPending.forEach(st => { if (allBox.checked) picked.add(st.uid); else picked.delete(st.uid); });
    draw();
  });

  approveSel.addEventListener("click", async () => {
    const chosen = shownPending.filter(st => picked.has(st.uid));
    if (!chosen.length) return;
    const names = chosen.slice(0, 5).map(st => st.name || st.email || "Student").join(", ") +
      (chosen.length > 5 ? " and " + (chosen.length - 5) + " more" : "");
    if (!(await eaConfirm("Approve " + chosen.length + " student(s)? " + names + ". They will be able to log in."))) return;
    approveSel.disabled = true;
    let done = 0;
    const failed = [];
    for (const st of chosen) {
      approveSel.textContent = "Approving " + (done + failed.length + 1) + " of " + chosen.length + "...";
      try {
        await updateDoc(doc(db, "users", st.uid), { status: "active", statusChangedAt: serverTimestamp() });
        done++;
      } catch (error) {
        console.error("Approve error:", error);
        failed.push(st.name || st.email || st.uid);
      }
    }
    if (failed.length) alert(done + " approved. Could not approve: " + failed.join(", "));
    renderAdminStudents({ text: search.value, status, batch: batchSel.value });
  });

  let timer = null;
  search.addEventListener("input", () => { clearTimeout(timer); timer = setTimeout(draw, 150); });
  batchSel.addEventListener("change", draw);
  draw();
}

// =====================================
// TEACHER: MY STUDENTS
// =====================================

async function renderTeacherStudents() {
  if (currentUserRole !== "teacher" || !auth.currentUser) {
    $("pageContent").textContent = "Teacher access required.";
    return;
  }

  $("pageContent").innerHTML = `
    <div class="auth-card">
      <span class="eyebrow">ENGLISH ACHIEVERS</span>
      <h2>My Students</h2>

      <p style="color:#8992A5">
        Assign unassigned students to your batches.
      </p>

      <button id="refreshTeacherStudents"
        class="auth-submit" type="button">
        ↻ Refresh Students
      </button>

      <div id="teacherStudentCount" style="margin:15px 0"></div>
      <div id="teacherStudentsList">Loading students...</div>
    </div>
  `;

  $("refreshTeacherStudents").addEventListener(
    "click",
    renderTeacherStudents
  );

  try {
    const teacherSnap = await getDoc(
      doc(db, "users", auth.currentUser.uid)
    );

    if (!teacherSnap.exists()) {
      throw new Error("Teacher profile not found.");
    }

    const teacher = teacherSnap.data();

    const assignedIds = Array.isArray(teacher.assignedBatches)
      ? teacher.assignedBatches.map(item =>
          typeof item === "string" ? item : item?.id
        ).filter(Boolean)
      : [];

    const allBatches = await getActiveBatches();

    const teacherBatches = allBatches.filter(
      batch => assignedIds.includes(batch.id)
    );

    if (teacherBatches.length === 0) {
      $("teacherStudentCount").textContent =
        "You have no assigned batches.";

      $("teacherStudentsList").textContent =
        "Please contact Admin to assign batches to your account.";

      return;
    }

    const studentQueries = [
      getDocs(query(collection(db, "users"),
        where("role", "==", "student"),
        where("batchId", "==", null)))
    ];

    teacherBatches.forEach(batch => {
      studentQueries.push(
        getDocs(query(collection(db, "users"),
          where("role", "==", "student"),
          where("batchId", "==", batch.id)))
      );
    });

    const results = await Promise.all(studentQueries);
    const studentMap = new Map();

    results.forEach(snap => {
      snap.forEach(d => {
        studentMap.set(d.id, { ...d.data(), uid: d.id });
      });
    });

    const students = [...studentMap.values()];

    $("teacherStudentCount").textContent =
      "Students available to you: " + students.length;

    const list = $("teacherStudentsList");
    list.innerHTML = "";

    if (students.length === 0) {
      list.textContent =
        "No unassigned or assigned students found.";
      return;
    }

    students.sort((a, b) =>
      (a.name || "").localeCompare(b.name || "")
    );

    students.forEach(student => {
      list.appendChild(createStudentCard(student, teacherBatches, false));
    });

  } catch (error) {
    console.error("Teacher student loading error:", error);

    $("teacherStudentsList").textContent =
      "Error loading students: " + error.message;
  }
}

// =====================================
// ADMIN: TEACHER MANAGEMENT
// =====================================

async function renderAdminTeachers() {
  if (currentUserRole !== "admin") {
    $("pageContent").textContent = "Admin access required.";
    return;
  }

  $("pageContent").innerHTML = `
    <div class="ea-adm">
      <div id="teacherHead"></div>
      <div id="teacherStats"></div>

      <div id="teacherFormPanel" class="ea-panel" hidden>
        <h3>New teacher account</h3>
        <p>Create a login for a new teacher.</p>
        <form id="createTeacherForm" class="ea-fgrid">
          <div>
            <label for="teacherNameInput">Teacher Name</label>
            <input id="teacherNameInput" type="text"
              placeholder="Enter teacher name" required maxlength="80" />
          </div>
          <div>
            <label for="teacherEmailInput">Teacher Email</label>
            <input id="teacherEmailInput" type="email"
              placeholder="teacher@example.com" required />
          </div>
          <div>
            <label for="teacherPasswordInput">Temporary Password</label>
            <input id="teacherPasswordInput" type="password"
              placeholder="Minimum 6 characters" minlength="6" required />
          </div>
          <button id="createTeacherBtn" class="ea-abtn pri" type="submit">
            + Create Teacher Account
          </button>
        </form>
        <p id="teacherMessage" style="margin:12px 0 0"></p>
      </div>

      <div id="teacherTools" class="ea-tools"></div>
      <p id="teacherCount" class="ea-count"></p>
      <div id="teachersList">Loading teachers...</div>
    </div>
  `;

  const actions = AUI.head($("teacherHead"), {
    eyebrow: "ADMIN · TEACHERS",
    title: "Teachers",
    sub: "Create teacher accounts and give each teacher their batches.",
    actions: [
      { id: "newTeacherBtn", label: "New teacher", iconName: "plus", primary: true },
      { id: "refreshTeachers", iconName: "refresh", title: "Refresh teachers" }
    ]
  });

  actions.newTeacherBtn.addEventListener("click", () => {
    const panel = $("teacherFormPanel");
    panel.hidden = !panel.hidden;
    if (!panel.hidden) $("teacherNameInput").focus();
  });

  $("createTeacherForm").addEventListener(
    "submit", createTeacherAccount
  );

  $("refreshTeachers").addEventListener(
    "click", loadAdminTeachers
  );

  await loadAdminTeachers();
}

// =====================================
// CREATE TEACHER ACCOUNT
// =====================================

async function createTeacherAccount(event) {
  event.preventDefault();

  if (currentUserRole !== "admin" || !auth.currentUser) {
    alert("Admin access required.");
    return;
  }

  const name = $("teacherNameInput").value.trim();
  const email = $("teacherEmailInput").value.trim().toLowerCase();
  const password = $("teacherPasswordInput").value;

  const button = $("createTeacherBtn");
  const messageBox = $("teacherMessage");

  if (!name || !email || password.length < 6) {
    messageBox.textContent =
      "Enter valid information. Password must contain at least 6 characters.";
    messageBox.style.color = "#D34A4A";
    return;
  }

  button.disabled = true;
  button.textContent = "Creating Account...";
  messageBox.textContent = "";

  try {
    const result = await createUserWithEmailAndPassword(
      teacherAuth, email, password
    );

    const teacherUser = result.user;

    await setDoc(doc(db, "users", teacherUser.uid), {
      name,
      email,
      role: "teacher",
      status: "active",
      assignedBatches: [],
      createdAt: serverTimestamp(),
      createdBy: auth.currentUser.uid
    });

    messageBox.textContent =
      "Teacher account created successfully!";
    messageBox.style.color = "#16865B";

    $("createTeacherForm").reset();

  } catch (error) {
    console.error("Teacher creation error:", error);
    messageBox.textContent = "Error: " + error.message;
    messageBox.style.color = "#D34A4A";

  } finally {
    try {
      if (teacherAuth.currentUser) {
        await signOut(teacherAuth);
      }
    } catch (error) {
      console.error("Teacher sign-out error:", error);
    }

    button.disabled = false;
    button.textContent = "+ Create Teacher Account";

    await loadAdminTeachers();
  }
}

// =====================================
// LOAD TEACHERS AND ASSIGN BATCHES
// =====================================

async function loadAdminTeachers() {
  const list = $("teachersList");
  if (!list) return;

  list.textContent = "Loading teachers and batches...";

  try {
    const [teacherSnap, batches] = await Promise.all([
      getDocs(query(collection(db, "users"),
        where("role", "==", "teacher"))),
      getActiveBatches()
    ]);

    const idsOf = teacher => Array.isArray(teacher.assignedBatches)
      ? teacher.assignedBatches.map(item =>
          typeof item === "string" ? item : item?.id
        ).filter(Boolean)
      : [];
    const batchName = batchId => (batches.find(b => b.id === batchId) || {}).name;

    const teachers = [];
    teacherSnap.forEach(d => teachers.push({ teacherId: d.id, teacher: d.data() }));
    teachers.sort((a, b) =>
      (a.teacher.name || "").localeCompare(b.teacher.name || ""));

    // Key numbers at the top
    const covered = new Set();
    let withoutBatch = 0;
    teachers.forEach(({ teacher }) => {
      const ids = idsOf(teacher).filter(batchName);
      ids.forEach(batchId => covered.add(batchId));
      if (!ids.length) withoutBatch++;
    });
    AUI.stats($("teacherStats"), [
      ["teacher", "Teachers", teachers.length],
      ["check", "Active", teachers.filter(x => x.teacher.status === "active").length, "green"],
      ["school", "Batches with a teacher", covered.size + " of " + batches.length],
      ["users", "Without a batch", withoutBatch, withoutBatch ? "red" : ""]
    ]);

    const countText = () => "Total registered teachers: " + teachers.length;
    $("teacherCount").textContent = countText();

    if (teacherSnap.empty) {
      list.textContent = "No teachers registered yet.";
      return;
    }

    list.innerHTML = "";

    const table = AUI.table(list,
      "minmax(0,2.2fr) minmax(0,.9fr) minmax(0,2fr) 32px",
      ["TEACHER", "STATUS", "BATCHES", ""]);

    const tools = $("teacherTools");
    tools.innerHTML = "";
    AUI.search(tools, "Search by name, email or batch", text => {
      const shown = AUI.filterRows(table, text);
      $("teacherCount").textContent = text
        ? shown + " of " + teachers.length + " teachers"
        : countText();
    });

    teachers.forEach(({ teacherId, teacher }) => {
      let selectedBatches = idsOf(teacher);

      const names = () => selectedBatches.map(batchName).filter(Boolean);
      const batchText = () => {
        const n = names();
        if (!n.length) return "No batch yet";
        return n.length > 2 ? n.slice(0, 2).join(", ") + " +" + (n.length - 2) : n.join(", ");
      };
      const findText = () =>
        [teacher.name, teacher.email, ...names()].filter(Boolean).join(" ");

      const statusText = teacher.status || "Unknown";
      const line = AUI.row(table, [
        { main: true, text: teacher.name || "Name unavailable", small: teacher.email || "No email" },
        { label: "Status", node: AUI.pill(statusText.charAt(0).toUpperCase() + statusText.slice(1), teacher.status === "active" ? "ok" : "off") },
        { label: "Batches", text: batchText() }
      ], findText());

      const card = line.more;
      card.dataset.teacherUid = teacherId;   // ea-people.js adds the permission switches

      const heading = document.createElement("h4");
      heading.textContent = "Assign Batches";

      const pickRow = document.createElement("div");
      pickRow.style.cssText = "display:flex;gap:8px;align-items:center;flex-wrap:wrap";

      const batchSelect = createBatchDropdown(batches);
      batchSelect.style.margin = "0";
      batchSelect.style.flex = "1 1 220px";
      batchSelect.style.width = "auto";

      const addBatchButton = document.createElement("button");
      addBatchButton.type = "button";
      addBatchButton.textContent = "+ Add Batch";
      addBatchButton.className = "ea-abtn";

      pickRow.append(batchSelect, addBatchButton);

      const selectedContainer = document.createElement("div");
      selectedContainer.style.marginTop = "8px";

      function renderSelectedBatches() {
        selectedContainer.innerHTML = "";

        if (selectedBatches.length === 0) {
          selectedContainer.textContent = "No batches assigned yet.";
          return;
        }

        selectedBatches.forEach(batchId => {
          const batch = batches.find(b => b.id === batchId);
          if (!batch) return;

          const item = document.createElement("div");

          item.style.cssText =
            "display:flex;justify-content:space-between;align-items:center;gap:10px;padding:10px 12px;margin:8px 0;background:white;border:1px solid #E3E6F3;border-radius:12px;color:#141C5E";

          const batchNameText = document.createElement("span");
          batchNameText.textContent = batch.name;

          const removeButton = document.createElement("button");
          removeButton.type = "button";
          removeButton.textContent = "Remove";

          removeButton.style.cssText =
            "border:0;background:#FDE8EB;color:#C8102E;padding:7px 12px;border-radius:9px;font-weight:700;width:auto;margin:0";

          removeButton.addEventListener("click", () => {
            selectedBatches = selectedBatches.filter(
              id => id !== batchId
            );
            renderSelectedBatches();
          });

          item.append(batchNameText, removeButton);
          selectedContainer.appendChild(item);
        });
      }

      addBatchButton.addEventListener("click", () => {
        const batchId = batchSelect.value;

        if (!batchId) {
          alert("Please select a batch first.");
          return;
        }

        if (selectedBatches.includes(batchId)) {
          alert("This batch is already assigned.");
          return;
        }

        selectedBatches.push(batchId);
        batchSelect.value = "";
        renderSelectedBatches();
      });

      card.append(heading, pickRow, selectedContainer);

      renderSelectedBatches();

      const saveButton = document.createElement("button");
      saveButton.type = "button";
      saveButton.className = "ea-abtn pri";
      saveButton.textContent = "Save Batch Assignments";
      saveButton.style.marginTop = "6px";
      saveButton.disabled = batches.length === 0;

      const feedback = document.createElement("p");
      feedback.style.cssText = "margin:10px 0 0;font-size:13px";

      saveButton.addEventListener("click", async () => {
        saveButton.disabled = true;
        saveButton.textContent = "Saving...";

        try {
          await updateDoc(doc(db, "users", teacherId), {
            assignedBatches: selectedBatches
          });

          feedback.textContent =
            "✓ Batch assignments saved successfully!";
          feedback.style.color = "#16865B";
          saveButton.textContent = "✓ Saved";
          line.cells[2].textContent = batchText();
          line.row.dataset.find = findText().toLowerCase();

        } catch (error) {
          console.error("Batch assignment error:", error);
          feedback.textContent = "Error: " + error.message;
          feedback.style.color = "#D34A4A";
          saveButton.textContent = "Save Batch Assignments";

        } finally {
          saveButton.disabled = false;
        }
      });

      card.append(saveButton, feedback);
    });

  } catch (error) {
    console.error("Teacher loading error:", error);
    list.textContent =
      "Error loading teachers or batches: " + error.message;
  }
}

// =====================================
// ADMIN: BATCH MANAGEMENT
// =====================================

async function renderAdminBatches() {
  if (currentUserRole !== "admin") {
    $("pageContent").textContent = "Admin access required.";
    return;
  }

  $("pageContent").innerHTML = `
    <div class="ea-adm">
      <div id="batchHead"></div>
      <div id="batchStats"></div>

      <div id="batchFormPanel" class="ea-panel" hidden>
        <h3>Create New Batch</h3>
        <p>Create and manage IELTS student batches.</p>
        <form id="createBatchForm" class="ea-fgrid" style="--n:2">
          <div>
            <label for="batchNameInput">Batch Name</label>
            <input id="batchNameInput" type="text"
              placeholder="Example: EA IELTS 26014"
              maxlength="80" required />
          </div>
          <div>
            <label for="batchCourseInput">Course</label>
            <select id="batchCourseInput" required>
              <option value="">Select course</option>
              <option value="academic">IELTS Academic</option>
              <option value="general">IELTS General Training</option>
              <option value="mixed">IELTS Mixed (Academic + GT)</option>
              <option value="spoken">Spoken English</option>
            </select>
          </div>
          <button id="createBatchBtn" class="ea-abtn pri" type="submit">
            + Create Batch
          </button>
        </form>
        <p id="batchMessage" style="margin:12px 0 0"></p>
      </div>

      <div id="batchTools" class="ea-tools"></div>
      <p id="batchCount" class="ea-count"></p>
      <div id="batchesList">Loading batches...</div>
    </div>
  `;

  const actions = AUI.head($("batchHead"), {
    eyebrow: "ADMIN · BATCHES",
    title: "Batches",
    sub: "Each batch: its course, teacher, students and test limits.",
    actions: [
      { id: "newBatchBtn", label: "New batch", iconName: "plus", primary: true },
      { id: "refreshBatches", iconName: "refresh", title: "Refresh batches" }
    ]
  });

  actions.newBatchBtn.addEventListener("click", () => {
    const panel = $("batchFormPanel");
    panel.hidden = !panel.hidden;
    if (!panel.hidden) $("batchNameInput").focus();
  });

  $("createBatchForm").addEventListener("submit", createNewBatch);
  $("refreshBatches").addEventListener("click", loadAdminBatches);

  await loadAdminBatches();
}

// =====================================
// CREATE NEW BATCH
// =====================================

async function createNewBatch(event) {
  event.preventDefault();

  if (currentUserRole !== "admin" || !auth.currentUser) {
    alert("Admin access required.");
    return;
  }

  const name = $("batchNameInput").value.trim();
  const course = $("batchCourseInput") ? $("batchCourseInput").value : "";
  const button = $("createBatchBtn");
  const messageBox = $("batchMessage");

  if (!name) {
    messageBox.textContent = "Please enter a batch name.";
    messageBox.style.color = "#D34A4A";
    return;
  }

  if (!BATCH_COURSES[course]) {
    messageBox.textContent = "Please select the course for this batch.";
    messageBox.style.color = "#D34A4A";
    return;
  }

  const normalizedName = name.toLowerCase();

  button.disabled = true;
  button.textContent = "Creating Batch...";
  messageBox.textContent = "";

  try {
    const duplicateQuery = query(
      collection(db, "batches"),
      where("normalizedName", "==", normalizedName)
    );

    const duplicateSnap = await getDocs(duplicateQuery);

    if (!duplicateSnap.empty) {
      throw new Error("A batch with this name already exists.");
    }

    const batchRef = doc(collection(db, "batches"));

    await setDoc(batchRef, {
      name,
      normalizedName,
      ieltsModule: course,
      status: "active",
      createdAt: serverTimestamp(),
      createdBy: auth.currentUser.uid
    });

    messageBox.textContent = "✓ Batch created successfully!";
    messageBox.style.color = "#16865B";

    $("createBatchForm").reset();
    await loadAdminBatches();

  } catch (error) {
    console.error("Batch creation error:", error);
    messageBox.textContent = "Error: " + error.message;
    messageBox.style.color = "#D34A4A";

  } finally {
    button.disabled = false;
    button.textContent = "+ Create Batch";
  }
}

// =====================================
// LOAD ADMIN BATCHES
// =====================================

async function loadAdminBatches() {
  const list = $("batchesList");
  if (!list) return;

  if (currentUserRole !== "admin") {
    list.textContent = "Admin access required.";
    return;
  }

  list.textContent = "Loading batches...";

  try {
    // Students and teachers only add the numbers; the page still works without them.
    const [snap, studentSnap, teacherSnap] = await Promise.all([
      getDocs(collection(db, "batches")),
      getDocs(query(collection(db, "users"), where("role", "==", "student"))).catch(() => null),
      getDocs(query(collection(db, "users"), where("role", "==", "teacher"))).catch(() => null)
    ]);

    const studentsIn = {};
    if (studentSnap) {
      studentSnap.forEach(d => {
        const st = d.data();
        if (st.batchId && st.status !== "rejected") studentsIn[st.batchId] = (studentsIn[st.batchId] || 0) + 1;
      });
    }
    const teachersOf = {};
    if (teacherSnap) {
      teacherSnap.forEach(d => {
        const t = d.data();
        (Array.isArray(t.assignedBatches) ? t.assignedBatches : []).forEach(item => {
          const batchId = typeof item === "string" ? item : item?.id;
          if (!batchId) return;
          (teachersOf[batchId] = teachersOf[batchId] || []).push(t.name || t.email || "Teacher");
        });
      });
    }

    const countText = () => "Total batches: " + snap.size;
    $("batchCount").textContent = countText();

    const all = [];
    snap.forEach(d => all.push({ id: d.id, ...d.data() }));
    const active = all.filter(x => x.status === "active");
    const inBatches = active.reduce((n, x) => n + (studentsIn[x.id] || 0), 0);
    const noTeacher = active.filter(x => !(teachersOf[x.id] || []).length).length;
    AUI.stats($("batchStats"), [
      ["school", "Active batches", active.length + (all.length > active.length ? " of " + all.length : "")],
      ["users", "Students in batches", studentSnap ? inBatches : "–"],
      ["file", "Mock test only", all.filter(x => x.mockOnly === true).length],
      ["teacher", "Without a teacher", teacherSnap ? noTeacher : "–", teacherSnap && noTeacher ? "red" : ""]
    ]);

    if (snap.empty) {
      list.textContent =
        "No batches created yet. Tap New batch to create your first batch.";
      return;
    }

    const batches = all;

    batches.sort((a, b) =>
      (a.name || "").localeCompare(b.name || "")
    );

    list.innerHTML = "";

    const table = AUI.table(list,
      "minmax(0,1.8fr) minmax(0,1.5fr) minmax(0,1.5fr) minmax(0,.8fr) minmax(0,1fr) 32px",
      ["BATCH", "COURSE", "TEACHER", "STUDENTS", "TYPE", ""]);

    const tools = $("batchTools");
    tools.innerHTML = "";
    AUI.search(tools, "Search by batch, course or teacher", text => {
      const shown = AUI.filterRows(table, text);
      $("batchCount").textContent = text
        ? shown + " of " + batches.length + " batches"
        : countText();
    });

    batches.forEach(batch => {
      const teacherNames = teachersOf[batch.id] || [];
      const courseName = () => BATCH_COURSES[batch.ieltsModule] || "Course not set";
      const typePill = () => batch.status !== "active"
        ? AUI.pill(batch.status ? batch.status.charAt(0).toUpperCase() + batch.status.slice(1) : "Unknown", "off")
        : batch.mockOnly === true ? AUI.pill("Mock only", "warn") : AUI.pill("Normal", "ok");
      const findText = () =>
        [batch.name, courseName(), ...teacherNames].filter(Boolean).join(" ");

      const line = AUI.row(table, [
        { main: true, text: batch.name || "Unnamed Batch", small: studentSnap ? (studentsIn[batch.id] || 0) + " students" : "" },
        { label: "Course", text: courseName() },
        { label: "Teacher", text: teacherSnap ? (teacherNames.join(", ") || "No teacher yet") : "–" },
        { label: "Students", text: studentSnap ? String(studentsIn[batch.id] || 0) : "–" },
        { label: "Type", node: typePill() }
      ], findText());
      const studentLine = line.cells[0].querySelector("small");
      if (studentLine) studentLine.classList.add("ea-only-phone");

      const card = line.more;

      const status = document.createElement("p");
      status.textContent = "Status: " + (batch.status || "Unknown");
      status.style.cssText = "font-weight:bold;margin:12px 0 2px";

      const id = document.createElement("p");
      id.textContent = "Batch ID: " + batch.id;
      id.style.cssText =
        "font-size:12px;word-break:break-all;color:#65718A";

      // Course of the batch (can be changed)
      const courseLabel = document.createElement("p");
      courseLabel.textContent = "Course";
      courseLabel.style.cssText = "margin:10px 0 0;font-size:12px;font-weight:bold";

      const courseSelect = document.createElement("select");
      courseSelect.style.cssText =
        "width:100%;padding:11px;margin:4px 0;border:1px solid #D5DCE8;" +
        "border-radius:10px;background:white;color:#17233B;font-size:14px";
      [["", "Course not set"], ...Object.entries(BATCH_COURSES)].forEach(([value, text]) => {
        const option = document.createElement("option");
        option.value = value;
        option.textContent = text;
        courseSelect.appendChild(option);
      });
      courseSelect.value = BATCH_COURSES[batch.ieltsModule] ? batch.ieltsModule : "";

      const courseNote = document.createElement("p");
      courseNote.style.cssText = "margin:4px 0 0;font-size:12px";

      courseSelect.addEventListener("change", async () => {
        courseSelect.disabled = true;
        courseNote.style.color = "#65718A";
        courseNote.textContent = "Saving...";
        try {
          await updateDoc(doc(db, "batches", batch.id), { ieltsModule: courseSelect.value });
          batch.ieltsModule = courseSelect.value;
          line.cells[1].textContent = courseName();
          line.row.dataset.find = findText().toLowerCase();
          courseNote.style.color = "#16865B";
          courseNote.textContent = "✓ Course saved";
        } catch (error) {
          courseNote.style.color = "#D34A4A";
          courseNote.textContent = "Error: " + error.message;
        }
        courseSelect.disabled = false;
      });

      // Walk-in candidates: students of this batch see only the Mock Test page
      const mockRow = document.createElement("label");
      mockRow.style.cssText = "display:flex;align-items:center;gap:8px;margin:12px 0 0;font-size:14px;cursor:pointer";
      const mockBox = document.createElement("input");
      mockBox.type = "checkbox";
      mockBox.checked = batch.mockOnly === true;
      mockBox.style.cssText = "width:18px;height:18px;margin:0;flex:none";
      const mockText = document.createElement("span");
      mockText.textContent = "Mock test only (walk-in students see only Mock Test)";
      mockRow.append(mockBox, mockText);
      const mockNote = document.createElement("p");
      mockNote.style.cssText = "margin:4px 0 0;font-size:12px";
      mockBox.addEventListener("change", async () => {
        mockBox.disabled = true;
        mockNote.style.color = "#65718A";
        mockNote.textContent = "Saving...";
        try {
          await updateDoc(doc(db, "batches", batch.id), { mockOnly: mockBox.checked });
          batch.mockOnly = mockBox.checked;
          line.cells[4].replaceChildren(typePill());
          mockNote.style.color = "#16865B";
          mockNote.textContent = mockBox.checked ? "✓ Students of this batch now see only Mock Test" : "✓ Normal batch again";
        } catch (error) {
          mockBox.checked = !mockBox.checked;
          mockNote.style.color = "#D34A4A";
          mockNote.textContent = "Error: " + error.message;
        }
        mockBox.disabled = false;
      });

      // Tests each student of this batch may take (empty = no limit)
      const qHead = document.createElement("p");
      qHead.textContent = "Tests per student";
      qHead.style.cssText = "margin:14px 0 4px;font-size:12px;font-weight:bold";
      const qGrid = document.createElement("div");
      qGrid.style.cssText = "display:grid;grid-template-columns:repeat(auto-fit,minmax(110px,1fr));gap:8px";
      const qSet = batch.quota || {};
      const qInputs = {};
      Object.entries(QUOTA_NAMES).forEach(([k, label]) => {
        const box = document.createElement("label");
        box.style.cssText = "display:block;font-size:12px;color:#45506A";
        box.textContent = label;
        const inp = document.createElement("input");
        inp.type = "number"; inp.min = "0"; inp.max = "500"; inp.step = "1";
        inp.placeholder = "No limit";
        const useDefault = !(k in qSet) && batch.ieltsModule !== "spoken" && !batch.mockOnly;
        const v = k in qSet ? qSet[k] : (useDefault ? DEFAULT_QUOTA[k] : null);
        inp.value = typeof v === "number" ? String(v) : "";
        inp.style.cssText = "width:100%;box-sizing:border-box;margin:4px 0 0;padding:9px";
        box.appendChild(inp);
        qInputs[k] = inp;
        qGrid.appendChild(box);
      });
      const qSave = document.createElement("button");
      qSave.type = "button";
      qSave.className = "auth-submit";
      qSave.style.cssText = "margin:10px 0 0;width:auto;padding:10px 16px";
      qSave.textContent = "Save test limits";
      const qNote = document.createElement("p");
      qNote.style.cssText = "margin:6px 0 0;font-size:12px;color:#65718A";
      qNote.textContent = "Empty box = no limit. Each test can be taken only once.";
      qSave.addEventListener("click", async () => {
        const quota = {};
        for (const [k, inp] of Object.entries(qInputs)) {
          const t = inp.value.trim();
          quota[k] = t === "" ? null : Math.max(0, Math.min(500, Math.floor(Number(t))));
          if (Number.isNaN(quota[k])) { qNote.style.color = "#D34A4A"; qNote.textContent = "Write numbers only."; return; }
        }
        qSave.disabled = true;
        try {
          await updateDoc(doc(db, "batches", batch.id), { quota });
          batch.quota = quota;
          qNote.style.color = "#16865B";
          qNote.textContent = "✓ Test limits saved";
        } catch (error) {
          qNote.style.color = "#D34A4A";
          qNote.textContent = "Error: " + error.message;
        }
        qSave.disabled = false;
      });

      card.append(status, id, courseLabel, courseSelect, courseNote, mockRow, mockNote, qHead, qGrid, qSave, qNote);
    });

  } catch (error) {
    console.error("Batch loading error:", error);
    list.textContent = "Error loading batches: " + error.message;
  }
}

// =====================================
// PAGE NAVIGATION
// =====================================

function openPage(page) {
  const adminPages = [
    "adminStudents",
    "adminTeachers",
    "adminBatches",
    "adminTests",
    "adminAcademic",
    "adminHomework"
  ];

  if (adminPages.includes(page) && currentUserRole !== "admin") {
    $("pageContent").textContent = "Admin access required.";
    showSection("contentSection");
    return;
  }

  if (page === "adminStudents") {
    showSection("contentSection");
    renderAdminStudents();
    return;
  }

  if (page === "adminTeachers") {
    showSection("contentSection");
    renderAdminTeachers();
    return;
  }

  if (page === "adminBatches") {
    showSection("contentSection");
    renderAdminBatches();
    return;
  }

  if (page === "adminAcademic") {
    showSection("contentSection");
    renderAdminAcademicOverview();
    return;
  }

  if (page === "teacherStudents") {
    if (currentUserRole !== "teacher") {
      $("pageContent").textContent = "Teacher access required.";
      showSection("contentSection");
      return;
    }

    showSection("contentSection");
    renderTeacherStudents();
    return;
  }

  if (page === "teacherAssignments") {
    if (currentUserRole !== "teacher") {
      $("pageContent").textContent = "Teacher access required.";
      showSection("contentSection");
      return;
    }

    showSection("contentSection");
    renderTeacherAssignments();
    return;
  }

  if (page === "adminHomework") {
    if (currentUserRole !== "admin") {
      $("pageContent").textContent = "Admin access required.";
      showSection("contentSection");
      return;
    }

    showSection("contentSection");
    renderAdminHomeworkMonitor();
    return;
  }

  if (page === "dashboard") {
    showSection("dashboardSection");
    return;
  }

if (page === "assignments") {

  if (currentUserRole !== "student") {
    $("pageContent").textContent =
      "Student access required.";

    showSection("contentSection");
    return;
  }

  showSection("contentSection");

  renderMyAssignments();

  return;
}

  const titles = {
    listening: "IELTS Listening Practice",
    reading: "IELTS Reading Practice",
    writing: "IELTS Writing Practice",
    speaking: "IELTS Speaking Practice",
    mock: "IELTS Mock Tests",
    vocabulary: "Vocabulary Builder",
    grammar: "Grammar Lessons",
    assignments: "My Assignments",
    results: "My Results",
    profile: "My Profile",
    submissions: "Student Submissions",
    adminTests: "Manage IELTS Tests"
  };

  const title = titles[page] || "Learning Module";

  $("pageContent").innerHTML = `
    <div class="auth-card">
      <span class="eyebrow">ENGLISH ACHIEVERS</span>
      <h2 style="margin:15px 0">${title}</h2>
      <p style="color:#8992A5;line-height:1.7">
        This module will be developed in the next stage.
      </p>
    </div>
  `;

  showSection("contentSection");
}

// =====================================
// NAVIGATION BUTTON EVENTS
// =====================================

document.addEventListener("click", event => {
  const button = event.target.closest("[data-page]");
  if (!button) return;

  openPage(button.dataset.page);
});

// =====================================
// BACK BUTTON
// =====================================

$("backBtn").addEventListener("click", () => {
  showSection("dashboardSection");
});

// =====================================
// ADMIN OVERVIEW REFRESH BUTTON
// =====================================

const adminRefreshButton = $("adminRefreshOverview");

if (adminRefreshButton) {
  adminRefreshButton.addEventListener("click", () => {
    renderAdminOverview();
  });
}

// =====================================
// INITIAL LOGIN MODE
// =====================================

setMode("login");

/* Admin Homework is a read-only monitoring page. */


/* =====================================================
   ENGLISH ACHIEVERS
   ADMIN READ-ONLY HOMEWORK MONITORING
   APPEND AT THE VERY END OF script.js
===================================================== */

async function renderAdminHomeworkMonitor() {

  const content =
    document.getElementById("pageContent") ||
    document.getElementById("contentSection");

  if (!content) {
    alert("Page content section not found!");
    return;
  }

  if (currentUserRole !== "admin") {
    alert("Admin access only.");
    return;
  }

  content.style.display = "block";

  content.innerHTML = `
    <div style="padding:5px">

      <div style="display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:10px;margin-bottom:20px">
        <div>
          <h2 style="margin:0">Homework Monitoring</h2>
          <p style="color:#888;margin:5px 0">
            Monitor assignments from all teachers and batches
          </p>
        </div>

        <button id="ahmRefresh" class="tool-item">
          ↻ Refresh
        </button>
      </div>

      <div id="ahmStats"
        style="display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:12px;margin-bottom:22px">
      </div>

      <div style="background:var(--card-bg,#fff);padding:15px;border-radius:12px;margin-bottom:20px">
        <h3 style="margin-top:0">Assignment Filters</h3>

        <label>Filter by Batch</label>
        <select id="ahmBatchFilter"
          style="width:100%;padding:11px;margin:7px 0 14px">
          <option value="">All Batches</option>
        </select>

        <label>Filter by Teacher</label>
        <select id="ahmTeacherFilter"
          style="width:100%;padding:11px;margin:7px 0 14px">
          <option value="">All Teachers</option>
        </select>

        <label>Filter by Status</label>
        <select id="ahmStatusFilter"
          style="width:100%;padding:11px;margin-top:7px">
          <option value="">All Statuses</option>
          <option value="active">Active</option>
          <option value="draft">Draft</option>
          <option value="completed">Completed</option>
        </select>
      </div>

      <h3>All Teacher Assignments</h3>

      <div id="ahmAssignmentList">
        Loading assignments...
      </div>

    </div>
  `;

  const stats = document.getElementById("ahmStats");
  const list = document.getElementById("ahmAssignmentList");

  const batchFilter = document.getElementById("ahmBatchFilter");
  const teacherFilter = document.getElementById("ahmTeacherFilter");
  const statusFilter = document.getElementById("ahmStatusFilter");

  let assignments = [];
  let submissions = [];

  function makeElement(tag, value, parent, style = "") {
    const el = document.createElement(tag);
    el.textContent = value ?? "";
    el.style.cssText = style;

    if (parent) parent.appendChild(el);

    return el;
  }

  function formatDate(value) {
    if (!value) return "Not specified";

    if (value.toDate) {
      return value.toDate().toLocaleString();
    }

    const date = new Date(value);

    if (Number.isNaN(date.getTime())) {
      return String(value);
    }

    return date.toLocaleString();
  }

  function makeStat(title, value) {
    const box = document.createElement("div");

    box.style.cssText =
      "padding:15px;border:1px solid #ddd;border-radius:10px;background:var(--card-bg,#fff)";

    makeElement("p", title, box, "margin:0;color:#888;font-size:13px");

    makeElement(
      "h2",
      String(value),
      box,
      "margin:8px 0 0"
    );

    return box;
  }

  function populateFilters() {

    const batches = [...new Set(
      assignments.map(a => a.batchName || a.batchId).filter(Boolean)
    )];

    const teachers = [...new Set(
      assignments.map(a => a.teacherName || a.teacherId).filter(Boolean)
    )];

    batchFilter.innerHTML = '<option value="">All Batches</option>';
    teacherFilter.innerHTML = '<option value="">All Teachers</option>';

    batches.sort().forEach(batch => {
      const option = document.createElement("option");
      option.value = batch;
      option.textContent = batch;
      batchFilter.appendChild(option);
    });

    teachers.sort().forEach(teacher => {
      const option = document.createElement("option");
      option.value = teacher;
      option.textContent = teacher;
      teacherFilter.appendChild(option);
    });
  }

  function renderStats() {

    stats.innerHTML = "";

    const active = assignments.filter(
      a => a.status === "active"
    ).length;

    const drafts = assignments.filter(
      a => a.status === "draft"
    ).length;

    const reviewed = submissions.filter(
      s => s.status === "reviewed"
    ).length;

    stats.appendChild(makeStat("Total Assignments", assignments.length));
    stats.appendChild(makeStat("Active Assignments", active));
    stats.appendChild(makeStat("Total Submissions", submissions.length));
    stats.appendChild(makeStat("Reviewed Submissions", reviewed));
  }

  function renderAssignments() {

    list.innerHTML = "";

    const selectedBatch = batchFilter.value;
    const selectedTeacher = teacherFilter.value;
    const selectedStatus = statusFilter.value;

    const filtered = assignments.filter(a => {

      const batch = a.batchName || a.batchId || "";
      const teacher = a.teacherName || a.teacherId || "";

      if (selectedBatch && batch !== selectedBatch) return false;
      if (selectedTeacher && teacher !== selectedTeacher) return false;
      if (selectedStatus && a.status !== selectedStatus) return false;

      return true;
    });

    if (!filtered.length) {
      makeElement(
        "p",
        "No assignments found.",
        list,
        "padding:15px;color:#888"
      );
      return;
    }

    filtered.forEach(assignment => {

      const card = document.createElement("div");

      card.style.cssText =
        "padding:16px;border:1px solid #ddd;border-radius:12px;margin:12px 0;background:var(--card-bg,#fff)";

      const related = submissions.filter(
        s => s.assignmentId === assignment.id
      );

      makeElement(
        "h3",
        assignment.title || "Untitled Assignment",
        card
      );

      makeElement(
        "p",
        "Teacher: " + (assignment.teacherName || "Not recorded"),
        card
      );

      makeElement(
        "p",
        "Batch: " + (assignment.batchName || assignment.batchId || "Unknown"),
        card
      );

      makeElement(
        "p",
        "Due Date: " + formatDate(assignment.dueDate),
        card
      );

      makeElement(
        "p",
        "Created: " + formatDate(assignment.createdAt),
        card
      );

      makeElement(
        "p",
        "Status: " + (assignment.status || "Unknown"),
        card
      );

      makeElement(
        "p",
        "Submissions: " + related.length,
        card,
        "font-weight:bold;color:#1746a2"
      );

      if (assignment.description) {
        makeElement(
          "div",
          assignment.description,
          card,
          "white-space:pre-wrap;line-height:1.6;margin:12px 0"
        );
      }

      const teacherAttachments = Array.isArray(assignment.attachments)
        ? assignment.attachments
        : [];

      if (teacherAttachments.length) {
        makeElement("p", "Teacher Attachments:", card, "font-weight:bold");

        teacherAttachments.forEach(file => {
          makeElement(
            "p",
            "📎 " + (file.fileName || "Attachment"),
            card,
            "font-size:13px;color:#65718A"
          );
        });
      }

      const viewButton = document.createElement("button");

      viewButton.textContent =
        "View Student Submissions (" + related.length + ")";

      viewButton.style.cssText =
        "padding:11px 14px;background:#1746a2;color:white;border:0;border-radius:7px";

      viewButton.addEventListener("click", () => {
        renderSubmissions(assignment, related);
      });

      card.appendChild(viewButton);

      list.appendChild(card);
    });
  }

  function renderSubmissions(assignment, related) {

    list.innerHTML = "";

    const back = document.createElement("button");

    back.textContent = "← Back to Assignments";
    back.className = "tool-item";

    back.addEventListener("click", renderAssignments);

    list.appendChild(back);

    makeElement(
      "h3",
      "Submissions: " + (assignment.title || ""),
      list
    );

    if (!related.length) {
      makeElement("p", "No submissions received yet.", list);
      return;
    }

    related.forEach(submission => {

      const card = document.createElement("div");

      card.style.cssText =
        "padding:15px;border:1px solid #ddd;border-radius:10px;margin:12px 0;background:var(--card-bg,#fff)";

      makeElement(
        "h4",
        submission.studentName || "Student",
        card
      );

      makeElement(
        "p",
        "Submitted: " + formatDate(submission.submittedAt),
        card
      );

      makeElement(
        "p",
        "Status: " + (submission.status || "submitted"),
        card
      );

      makeElement(
        "div",
        submission.answerText || "No answer text provided.",
        card,
        "white-space:pre-wrap;line-height:1.6;padding:12px;background:rgba(128,128,128,.10);border-radius:8px"
      );

      if (submission.score !== undefined) {
        makeElement("p", "Score: " + submission.score, card);
      }

      if (submission.feedback) {
        makeElement(
          "p",
          "Feedback: " + submission.feedback,
          card
        );
      }

      list.appendChild(card);
    });
  }

  async function loadMonitoringData() {

    list.textContent = "Loading assignments and submissions...";

    const [assignmentSnapshot, submissionSnapshot] =
      await Promise.all([
        getDocs(collection(db, "assignments")),
        getDocs(collection(db, "submissions"))
      ]);

    assignments = [];

    submissions = [];

    assignmentSnapshot.forEach(item => {
      assignments.push({
        id: item.id,
        ...item.data()
      });
    });

    submissionSnapshot.forEach(item => {
      submissions.push({
        id: item.id,
        ...item.data()
      });
    });

    assignments.sort((a, b) => {
      const aDate = a.createdAt?.toMillis
        ? a.createdAt.toMillis()
        : 0;

      const bDate = b.createdAt?.toMillis
        ? b.createdAt.toMillis()
        : 0;

      return bDate - aDate;
    });

    populateFilters();
    renderStats();
    renderAssignments();
  }

  batchFilter.addEventListener("change", renderAssignments);
  teacherFilter.addEventListener("change", renderAssignments);
  statusFilter.addEventListener("change", renderAssignments);

  document.getElementById("ahmRefresh").addEventListener(
    "click",
    async () => {
      try {
        await loadMonitoringData();
      } catch (error) {
        alert("Refresh failed: " + error.message);
      }
    }
  );

  try {
    await loadMonitoringData();
  } catch (error) {
    console.error("Admin monitoring error:", error);

    list.textContent =
      "Unable to load monitoring data: " + error.message;
  }
}


/* =====================================================
   ENGLISH ACHIEVERS
   TEACHER ASSIGNMENT MANAGEMENT
   Only Admin-assigned batches are allowed
===================================================== */

async function renderTeacherAssignments() {

  const content = document.getElementById("pageContent");

  if (!content) return;

  if (currentUserRole !== "teacher") {
    content.textContent = "Teacher access only.";
    return;
  }

  const uid = auth.currentUser?.uid;

  if (!uid) {
    content.textContent = "Please login again.";
    return;
  }

  content.innerHTML = `
    <div style="padding:5px">

      <h2>Create Assignment</h2>
      <p style="color:#888">
        Give homework to your batches. To edit, close or delete one, open the "My assignments" tab.
      </p>

      <div id="taAssignedInfo"
        style="padding:14px;background:var(--card-bg,#fff);border:1px solid #ddd;border-radius:10px;margin:15px 0">
        Loading your assigned batches...
      </div>

      <div style="padding:16px;background:var(--card-bg,#fff);border:1px solid #ddd;border-radius:12px;margin:18px 0">

        <h3>Create New Assignment</h3>

        <form id="taForm">

          <label>Assignment Title</label>
          <input id="taTitle" type="text" required
            maxlength="150"
            placeholder="Example: IELTS Writing Task 2"
            style="width:100%;box-sizing:border-box;padding:12px;margin:7px 0 14px">

          <label>Select Your Assigned Batch</label>
          <select id="taBatch" required
            style="width:100%;box-sizing:border-box;padding:12px;margin:7px 0 14px">
            <option value="">Loading batches...</option>
          </select>

          <label>Assignment Instructions</label>
          <textarea id="taDescription" required rows="5"
            maxlength="10000"
            placeholder="Write assignment instructions..."
            style="width:100%;box-sizing:border-box;padding:12px;margin:7px 0 14px"></textarea>

          <label>Submission Due Date</label>
          <input id="taDueDate" type="date"
            style="width:100%;box-sizing:border-box;padding:12px;margin:7px 0 18px">

<label>Attach Assignment Files (PDF / Images)</label>

<input
  id="taFiles"
  type="file"
  multiple
  accept=".pdf,.jpg,.jpeg,.png,application/pdf,image/jpeg,image/png"
  style="width:100%;box-sizing:border-box;padding:12px;margin:7px 0 14px"
>

<p style="font-size:12px;color:#888">
  You can attach multiple PDF or image files.
  Maximum 10 MB per file.
</p>

<div id="taFileList" style="margin:10px 0"></div>

          <button id="taSubmit" type="submit"
            style="width:100%;padding:13px;background:#1746a2;color:white;border:0;border-radius:8px;font-weight:bold">
            + Create Assignment
          </button>

          <p id="taMessage" role="status"></p>

        </form>
      </div>

      <!-- The list lives in the "My assignments" tab now -->
      <div style="display:none">
      <h3>Assignments Created by Me</h3>

      <button id="taRefresh" class="tool-item">
        ↻ Refresh Assignments
      </button>

      <div id="taAssignmentList">
        Loading assignments...
      </div>
      </div>

    </div>
  `;

  const batchSelect = document.getElementById("taBatch");
  const batchInfo = document.getElementById("taAssignedInfo");
  const message = document.getElementById("taMessage");
  const assignmentList = document.getElementById("taAssignmentList");
  
const fileInput = document.getElementById("taFiles");
const fileList = document.getElementById("taFileList");

fileInput.addEventListener("change", () => {

  fileList.innerHTML = "";

  const files = Array.from(fileInput.files);

  files.forEach(file => {

    const item = document.createElement("p");

    item.textContent =
      "📎 " + file.name +
      " (" + (file.size / 1024 / 1024).toFixed(2) + " MB)";

    fileList.appendChild(item);
  });

});


  let teacherProfile = {};
  let assignedBatches = [];
  let assignments = [];

  function addText(parent, tag, value, style = "") {
    const el = document.createElement(tag);
    el.textContent = value ?? "";
    el.style.cssText = style;
    parent.appendChild(el);
    return el;
  }

  function formatDate(value) {
    if (!value) return "Not specified";

    if (value.toDate) {
      return value.toDate().toLocaleString();
    }

    const date = new Date(value);

    return Number.isNaN(date.getTime())
      ? String(value)
      : date.toLocaleString();
  }

  async function loadTeacherBatches() {

    const profileSnap = await getDoc(doc(db, "users", uid));

    if (!profileSnap.exists()) {
      throw new Error("Teacher profile not found.");
    }

    teacherProfile = profileSnap.data();

    if (
      teacherProfile.role !== "teacher" ||
      teacherProfile.status !== "active"
    ) {
      throw new Error("Your teacher account is not active.");
    }

    const assigned = Array.isArray(teacherProfile.assignedBatches)
      ? teacherProfile.assignedBatches
      : [];

    batchSelect.innerHTML = "";

    const firstOption = document.createElement("option");
    firstOption.value = "";
    firstOption.textContent = "Select your batch";
    batchSelect.appendChild(firstOption);

    assignedBatches = [];

    for (const item of assigned) {

      const batchId =
        typeof item === "string" ? item : item?.id;

      if (!batchId) continue;

      const batchSnap = await getDoc(
        doc(db, "batches", batchId)
      );

      if (!batchSnap.exists()) continue;

      const batchData = batchSnap.data();

      if (
        batchData.status === "inactive" ||
        batchData.status === "archived"
      ) {
        continue;
      }

      const batchName =
        batchData.name ||
        batchData.batchName ||
        batchId;

      assignedBatches.push({
        id: batchId,
        name: batchName
      });

      const option = document.createElement("option");
      option.value = batchId;
      option.textContent = batchName;

      batchSelect.appendChild(option);
    }

    if (!assignedBatches.length) {

      batchSelect.innerHTML =
        '<option value="">No assigned batches available</option>';

      batchInfo.textContent =
        "You currently have no active batches assigned by Admin. Please contact Admin.";

      return;
    }

    batchInfo.textContent =
      "Your active assigned batches: " +
      assignedBatches.map(b => b.name).join(", ");
  }

  async function loadMyAssignments() {

    assignmentList.textContent = "Loading assignments...";

    assignments = [];

    for (const batch of assignedBatches) {

      const q = query(
        collection(db, "assignments"),
        where("teacherId", "==", uid),
        where("batchId", "==", batch.id)
      );

      const snapshot = await getDocs(q);

      snapshot.forEach(item => {
        assignments.push({
          id: item.id,
          ...item.data()
        });
      });
    }

    assignments.sort((a, b) => {

      const dateA = a.createdAt?.toMillis
        ? a.createdAt.toMillis()
        : 0;

      const dateB = b.createdAt?.toMillis
        ? b.createdAt.toMillis()
        : 0;

      return dateB - dateA;
    });

    renderMyAssignments();
  }

  function renderMyAssignments() {

    assignmentList.innerHTML = "";

    if (!assignments.length) {
      addText(
        assignmentList,
        "p",
        "You have not created any assignments yet.",
        "padding:15px;color:#888"
      );
      return;
    }

    assignments.forEach(assignment => {

      const card = document.createElement("div");

      card.style.cssText =
        "padding:16px;border:1px solid #ddd;border-radius:12px;margin:12px 0;background:var(--card-bg,#fff)";

      addText(
        card,
        "h3",
        assignment.title || "Untitled Assignment"
      );

      addText(
        card,
        "p",
        "Batch: " + (assignment.batchName || assignment.batchId)
      );

      addText(
        card,
        "p",
        "Due Date: " + formatDate(assignment.dueDate)
      );

      addText(
        card,
        "p",
        "Status: " + (assignment.status || "Unknown")
      );

      addText(
        card,
        "p",
        "Created: " + formatDate(assignment.createdAt)
      );

      addText(
        card,
        "p",
        assignment.description || "",
        "white-space:pre-wrap;line-height:1.6"
      );
if (Array.isArray(assignment.attachments)) {

  assignment.attachments.forEach(file => {

    addText(
      card,
      "p",
      "📎 " + (file.fileName || "Attachment")
    );

  });

}
      assignmentList.appendChild(card);
    });
  }

  document.getElementById("taForm").addEventListener(
    "submit",
    async event => {

      event.preventDefault();

      const title =
        document.getElementById("taTitle").value.trim();

      const description =
        document.getElementById("taDescription").value.trim();

      const batchId = batchSelect.value;

      const dueDate =
        document.getElementById("taDueDate").value;
      
const selectedFiles = Array.from(fileInput.files);

const allowedTypes = [
  "application/pdf",
  "image/jpeg",
  "image/png"
];

for (const file of selectedFiles) {

  if (!allowedTypes.includes(file.type)) {
    message.textContent =
      "Only PDF, JPG and PNG files are allowed.";
    return;
  }

  if (file.size > 10 * 1024 * 1024) {
    message.textContent =
      file.name + " exceeds the 10 MB limit.";
    return;
  }
}


      const selectedBatch = assignedBatches.find(
        batch => batch.id === batchId
      );

      if (!selectedBatch) {
        message.textContent =
          "You are not authorized to use this batch.";
        return;
      }

      if (!title || !description) {
        message.textContent =
          "Please complete all required fields.";
        return;
      }

      const button = document.getElementById("taSubmit");

      button.disabled = true;
      button.textContent = "Creating...";

      try {

        // Recheck the teacher's current permission.
        const latestProfile = await getDoc(
          doc(db, "users", uid)
        );

        if (!latestProfile.exists()) {
          throw new Error("Teacher profile not found.");
        }

        const latestData = latestProfile.data();

        
const latestAssigned = Array.isArray(
  latestData.assignedBatches
) ? latestData.assignedBatches : [];

const latestBatchIds = latestAssigned.map(item =>
  typeof item === "string" ? item : item?.id
);

if (
  latestData.role !== "teacher" ||
  latestData.status !== "active" ||
  !latestBatchIds.includes(batchId)
) {
  throw new Error(
    "Admin has not assigned this batch to you."
  );
}

        const assignmentRef = doc(
          collection(db, "assignments")
        );

        // Create the assignment first; attachment metadata is added after each upload.
        let attachments = [];

        await setDoc(assignmentRef, {
          title,
          description,
          batchId: selectedBatch.id,
          batchName: selectedBatch.name,
          teacherId: uid,
          teacherName: latestData.name || teacherProfile.name || "Teacher",
          dueDate: dueDate || null,
          status: "active",
          attachments: [],
          createdBy: uid,
          createdByRole: "teacher",
          createdAt: serverTimestamp()
        });

        // Upload each selected PDF/image to Supabase Storage.
        for (const file of selectedFiles) {
          const uploaded = await callStorageFunction({
            action: "upload-assignment",
            data: {
              batchId: selectedBatch.id,
              assignmentId: assignmentRef.id
            },
            file
          });

          if (!uploaded || !uploaded.path) {
            throw new Error("Storage did not return a file path for " + file.name);
          }

          attachments.push({
            path: uploaded.path,
            fileName: uploaded.fileName || file.name,
            contentType: uploaded.contentType || file.type,
            size: uploaded.size || file.size,
            uploadedAt: new Date().toISOString()
          });

          await updateDoc(assignmentRef, { attachments });
        }

        message.style.color = "green";
        message.textContent = selectedFiles.length
          ? "Assignment created successfully with " + selectedFiles.length + " attachment(s)!"
          : "Assignment created successfully!";

        event.target.reset();
        fileInput.value = "";
        fileList.innerHTML = "";

        await loadMyAssignments();

      } catch (error) {

        console.error("Teacher assignment error:", error);

        message.style.color = "red";

        message.textContent =
          "Could not create assignment: " + error.message;

      } finally {

        button.disabled = false;
        button.textContent = "+ Create Assignment";
      }
    }
  );

  document.getElementById("taRefresh").addEventListener(
    "click",
    async () => {
      try {
        await loadTeacherBatches();
        await loadMyAssignments();
      } catch (error) {
        alert(error.message);
      }
    }
  );

  try {
    await loadTeacherBatches();

    if (assignedBatches.length) {
      await loadMyAssignments();
    } else {
      assignmentList.textContent =
        "Assignments will be available after Admin assigns a batch.";
    }

  } catch (error) {

    console.error(error);

    batchInfo.textContent = error.message;

    assignmentList.textContent =
      "Unable to load assignments.";
  }
}


// STUDENT: MY ASSIGNMENTS
async function renderMyAssignments() {

  const content = document.getElementById("pageContent");

  if (!content) return;

  if (currentUserRole !== "student") {
    content.textContent = "Student access only.";
    return;
  }

  const uid = auth.currentUser?.uid;

  if (!uid) {
    content.textContent = "Please login again.";
    return;
  }

  content.innerHTML = `
    <div style="padding:5px">

      <h2>My Assignments</h2>

      <p style="color:#888">
        View your batch assignments and download teacher attachments.
      </p>

      <button id="saRefresh" class="tool-item">
        ↻ Refresh Assignments
      </button>

      <div id="saMessage"
        style="margin:12px 0">
      </div>

      <div id="saAssignmentList">
        Loading assignments...
      </div>

    </div>
  `;

  const message = document.getElementById("saMessage");

  const list = document.getElementById("saAssignmentList");

  function addText(parent, tag, value, style = "") {

    const el = document.createElement(tag);

    el.textContent = value ?? "";

    el.style.cssText = style;

    parent.appendChild(el);

    return el;
  }

  function formatDate(value) {

    if (!value) return "Not specified";

    if (value.toDate) {
      return value.toDate().toLocaleString();
    }

    const date = new Date(value);

    return Number.isNaN(date.getTime())
      ? String(value)
      : date.toLocaleString();
  }

  async function loadAssignments() {

    list.textContent = "Loading assignments...";

    const profileSnap = await getDoc(
      doc(db, "users", uid)
    );

    if (!profileSnap.exists()) {
      throw new Error("Student profile not found.");
    }

    const profile = profileSnap.data();

    if (
      profile.role !== "student" ||
      profile.status !== "active"
    ) {
      throw new Error("Your student account is not active.");
    }

    const batchId = profile.batchId;

    if (!batchId) {
      list.textContent =
        "You have not been assigned to a batch yet.";
      return;
    }

    const q = query(
      collection(db, "assignments"),
      where("batchId", "==", batchId),
      where("status", "==", "active")
    );

    const snapshot = await getDocs(q);

    list.innerHTML = "";

    if (snapshot.empty) {

      list.textContent =
        "No assignments available for your batch yet.";

      return;
    }

    const assignments = [];

    snapshot.forEach(item => {

      assignments.push({
        id: item.id,
        ...item.data()
      });

    });

    assignments.sort((a, b) => {

      const dateA = a.createdAt?.toMillis
        ? a.createdAt.toMillis()
        : 0;

      const dateB = b.createdAt?.toMillis
        ? b.createdAt.toMillis()
        : 0;

      return dateB - dateA;

    });

    assignments.forEach(assignment => {

      const card = document.createElement("div");

      card.style.cssText =
        "padding:16px;border:1px solid #ddd;border-radius:12px;margin:12px 0;background:var(--card-bg,#fff)";

      addText(
        card,
        "h3",
        assignment.title || "Untitled Assignment"
      );

      addText(
        card,
        "p",
        "Teacher: " + (assignment.teacherName || "Teacher")
      );

      addText(
        card,
        "p",
        "Batch: " + (assignment.batchName || "")
      );

      addText(
        card,
        "p",
        "Due Date: " + formatDate(assignment.dueDate)
      );

      addText(
        card,
        "p",
        assignment.description || "",
        "white-space:pre-wrap;line-height:1.6"
      );

      const attachments = Array.isArray(
        assignment.attachments
      ) ? assignment.attachments : [];

      if (attachments.length) {

        addText(card, "h4", "Teacher Attachments");

        attachments.forEach(file => {

          const row = document.createElement("div");

          row.style.cssText =
            "display:flex;justify-content:space-between;align-items:center;gap:10px;margin:10px 0;padding:10px;background:rgba(120,120,120,.08);border-radius:8px";

          addText(
            row,
            "span",
            "📎 " + (file.fileName || "Attachment")
          );

          const downloadButton = document.createElement("button");

          downloadButton.textContent = "Download";

          downloadButton.style.cssText =
            "padding:9px 12px;background:#1746a2;color:white;border:0;border-radius:7px";

          downloadButton.addEventListener("click", async () => {

            downloadButton.disabled = true;

            downloadButton.textContent = "Preparing...";

            try {

              const result = await callStorageFunction({

                action: "download-assignment",

                data: {
                  assignmentId: assignment.id,
                  path: file.path
                }

              });

              if (!result.signedUrl) {
                throw new Error("Download link not received.");
              }

              const link = document.createElement("a");

              link.href = result.signedUrl;

              link.target = "_blank";

              link.rel = "noopener";

              link.click();

            } catch (error) {

              alert("Download failed: " + error.message);

            } finally {

              downloadButton.disabled = false;

              downloadButton.textContent = "Download";

            }

          });

          row.appendChild(downloadButton);

          card.appendChild(row);

        });

      } else {

        addText(
          card,
          "p",
          "No attachments for this assignment.",
          "color:#888"
        );

      }

      list.appendChild(card);

    });

  }

  document.getElementById("saRefresh").addEventListener(
    "click",
    async () => {

      try {

        await loadAssignments();

      } catch (error) {

        message.style.color = "red";

        message.textContent = error.message;

      }

    }
  );

  try {

    await loadAssignments();

  } catch (error) {

    console.error("Student assignments:", error);

    message.style.color = "red";

    message.textContent = error.message;

    list.textContent = "Unable to load assignments.";

  }

}
