import { initializeApp } from
  "https://www.gstatic.com/firebasejs/13.5.1/firebase-app.js";

import {
  getAuth,
  createUserWithEmailAndPassword,
  signInWithEmailAndPassword as fbSignIn,
  signOut as fbSignOut,
  onAuthStateChanged
} from
  "https://www.gstatic.com/firebasejs/13.5.1/firebase-auth.js";

import {
  getFirestore,
  initializeFirestore,
  doc,
  setDoc as fbSetDoc,
  getDoc as fbGetDoc,
  updateDoc as fbUpdateDoc,
  deleteDoc as fbDeleteDoc,
  serverTimestamp,
  collection,
  getDocs as fbGetDocs,
  query,
  where,
  orderBy,
  limit,
  onSnapshot as fbOnSnapshot,
  writeBatch as fbWriteBatch,
  queryEqual,
  deleteField,
  increment
} from
  "https://www.gstatic.com/firebasejs/13.5.1/firebase-firestore.js";

import {
  getDatabase,
  ref as rtdbRef,
  set as rtdbSet,
  onValue,
  onDisconnect,
  serverTimestamp as rtdbServerTimestamp
} from
  "https://www.gstatic.com/firebasejs/13.5.1/firebase-database.js";


// Security: Firebase App Check (proves requests come from our real website/app).
// Paste the Fraud Defense (reCAPTCHA Enterprise) site key here to switch it on (see SECURITY-GUIDE.txt).
const APP_CHECK_SITE_KEY = "6Ldb3UwuAAAAAO2ryGJRGC4FmM01YHdQE0jGP_qa";   // main site only (the test site turns it off)

const firebaseConfig = {
  apiKey: "AIzaSyAeXChUNN5c4Md_C1JnTEe0-7TKorO5Hl0",
  authDomain: "english-achievers-33cd0.firebaseapp.com",
  databaseURL: "https://english-achievers-33cd0-default-rtdb.firebaseio.com",
  projectId: "english-achievers-33cd0",
  storageBucket: "english-achievers-33cd0.firebasestorage.app",
  messagingSenderId: "206874803164",
  appId: "1:206874803164:web:3471702ac72aa22b606d19",
  measurementId: "G-P67BM6DCSP"
};

const app = initializeApp(firebaseConfig);
// The App Check file is only fetched once its key is filled in (saves a download).
// "await" makes the app wait for it, so no request goes out without App Check.
if (APP_CHECK_SITE_KEY) {
  try {
    const { initializeAppCheck, ReCaptchaEnterpriseProvider } =
      await import("https://www.gstatic.com/firebasejs/13.5.1/firebase-app-check.js");
    initializeAppCheck(app, { provider: new ReCaptchaEnterpriseProvider(APP_CHECK_SITE_KEY), isTokenAutoRefreshEnabled: true });
  } catch (e) { console.warn("App Check:", e); }
}
window.eaFirebaseOk = true;      // index.html: the app could load the Firebase files
{ const f = document.getElementById("eaLoadFail"); if (f) f.remove(); }   // slow network: it did load in the end

// =====================================================
// SERVER HEALTH SIGNALS (health.js shows the message)
//   ea-server-error {code}: no internet / server down / daily limit used up
//   ea-server-ok: a read worked again
// =====================================================
const SERVER_CODES = /^(unavailable|resource-exhausted|deadline-exceeded)$/;
let okSentAt = 0;
function serverError(error) {
  try {
    const code = (error && error.code) || "";
    if (SERVER_CODES.test(code)) window.dispatchEvent(new CustomEvent("ea-server-error", { detail: { code } }));
  } catch (e) { /* ignore */ }
}
function serverOk() {
  if (Date.now() - okSentAt < 5000) return;
  okSentAt = Date.now();
  try { window.dispatchEvent(new Event("ea-server-ok")); } catch (e) { /* ignore */ }
}
// The same document or the same search asked for again within 20 seconds
// is answered from the first answer. At login about 30 parts of the app
// each read the user's own profile; now that is one read. Anything the app
// writes forgets these copies straight away.
const SHORT_MS = 20000;
const docCache = new Map();      // path -> { t, p }
let queryCache = [];             // [{ t, q, p }]
// While the connection is still starting (often in the Android app) a read can
// fail with "client is offline" – wait a moment and try again (2 more times).
async function withRetry(fn) {
  for (let i = 0; ; i++) {
    try { return await fn(); }
    catch (error) {
      const offline = error && (error.code === "unavailable" || /offline/i.test(error.message || ""));
      if (!offline || i >= 2) throw error;
      await new Promise(r => setTimeout(r, 1500 * (i + 1)));
    }
  }
}
async function readDoc(ref, rest) {
  try { const r = await withRetry(() => fbGetDoc(ref, ...rest)); serverOk(); return r; }
  catch (error) { serverError(error); throw error; }
}
function getDoc(ref, ...rest) {
  const path = ref && ref.path;
  if (!path || rest.length) return readDoc(ref, rest);
  const hit = docCache.get(path);
  if (hit && Date.now() - hit.t < SHORT_MS) return hit.p;
  const p = readDoc(ref, rest);
  docCache.set(path, { t: Date.now(), p });
  p.catch(() => { if (docCache.get(path) && docCache.get(path).p === p) docCache.delete(path); });
  if (docCache.size > 300) docCache.clear();
  return p;
}
// A WHOLE collection (getDocs(collection(db, "users")) with no filter) is
// kept for 60 seconds. At login several parts of the app ask for the same
// list at once; now it is read once and shared. Any change the app writes
// to that collection forgets the copy, so the next read is fresh.
const WHOLE_TTL = 60000;
const wholeCache = new Map();
function forgetCache(col) {
  if (!col) wholeCache.clear(); else wholeCache.delete(col);
}
async function readDocs(q, rest) {
  try { const r = await withRetry(() => fbGetDocs(q, ...rest)); serverOk(); return r; }
  catch (error) { serverError(error); throw error; }
}
function sameSearch(q) {
  const now = Date.now();
  queryCache = queryCache.filter(x => now - x.t < SHORT_MS);
  for (const x of queryCache) {
    try { if (queryEqual(x.q, q)) return x; } catch (e) { /* different kinds */ }
  }
  return null;
}
async function getDocs(q, ...rest) {
  if (q && q.type === "query" && !rest.length) {
    const hit = sameSearch(q);
    if (hit) return hit.p;
    const p = readDocs(q, rest);
    const entry = { t: Date.now(), q, p };
    queryCache.push(entry);
    p.catch(() => { queryCache = queryCache.filter(x => x !== entry); });
    if (queryCache.length > 100) queryCache.shift();
    return p;
  }
  if (q && q.type === "collection" && !rest.length && q.path && !q.path.includes("/")) {
    const hit = wholeCache.get(q.path);
    if (hit && Date.now() - hit.t < WHOLE_TTL) return hit.p;
    const p = readDocs(q, rest);
    wholeCache.set(q.path, { t: Date.now(), p });
    p.catch(() => { if (wholeCache.get(q.path) && wholeCache.get(q.path).p === p) wholeCache.delete(q.path); });
    return p;
  }
  return readDocs(q, rest);
}
// writeBatch: same as Firebase's, but tells the app what changed after commit
function writeBatch(dbx) {
  const b = fbWriteBatch(dbx);
  const paths = [];
  const wrap = name => { const f = b[name].bind(b); b[name] = (ref, ...a) => { paths.push(ref && ref.path); f(ref, ...a); return b; }; };
  ["set", "update", "delete"].forEach(wrap);
  const commit = b.commit.bind(b);
  b.commit = async () => { const r = await commit(); paths.forEach(wrote); return r; };
  return b;
}

// =====================================================
// batchWork(collection, batchId): the answers / homework of one batch that
// a teacher's pages need – everything still waiting for a mark, plus
// everything handed in during the last 31 days. Older finished work is
// not read any more (it used to be read on every visit).
// Needs a Firestore index on (batchId, submittedAt); until it exists the
// app reads the whole batch like before, so nothing breaks.
// =====================================================
let indexMissing = false;
async function batchWork(col, batchId, days = 31) {
  const all = () => getDocs(query(collection(db, col), where("batchId", "==", batchId)));
  if (indexMissing) return all();
  const since = new Date(Date.now() - days * 864e5);
  try {
    const [waiting, recent] = await Promise.all([
      getDocs(query(collection(db, col), where("batchId", "==", batchId), where("status", "==", "submitted"))),
      getDocs(query(collection(db, col), where("batchId", "==", batchId), where("submittedAt", ">=", since)))
    ]);
    const map = new Map();
    waiting.forEach(d => map.set(d.id, d));
    recent.forEach(d => map.set(d.id, d));
    const docs = [...map.values()];
    return { docs, size: docs.length, empty: !docs.length, forEach: f => docs.forEach(f) };
  } catch (error) {
    if (error && error.code === "failed-precondition") {
      indexMissing = true;
      console.warn("Firestore index needed (" + col + ": batchId + submittedAt). Reading the whole batch for now.", error.message);
      try { window.dispatchEvent(new CustomEvent("ea-needs-index", { detail: { col, message: String(error.message || "") } })); } catch (e) { /* ignore */ }
      return all();
    }
    throw error;
  }
}

// recentWork(collection, days): for the Admin dashboard – everything still
// waiting for a mark plus everything handed in during the last `days` days
// (the dashboard's charts go back 90 days at most). Single-field filters
// only, so no extra Firestore index is needed.
async function recentWork(col, days = 92) {
  const since = new Date(Date.now() - days * 864e5);
  try {
    const [waiting, recent] = await Promise.all([
      getDocs(query(collection(db, col), where("status", "==", "submitted"))),
      getDocs(query(collection(db, col), where("submittedAt", ">=", since)))
    ]);
    const map = new Map();
    waiting.forEach(d => map.set(d.id, d));
    recent.forEach(d => map.set(d.id, d));
    const docs = [...map.values()];
    return { docs, size: docs.length, empty: !docs.length, forEach: f => docs.forEach(f) };
  } catch (error) {
    console.warn("recentWork fallback:", error && error.message);
    return getDocs(collection(db, col));
  }
}

// Tell the pages that keep data for a while (Admin dashboard, teacher home)
// that something changed, so they read again next time.
function wrote(path) {
  const col = String(path || "").split("/")[0];
  forgetCache(col);
  if (path) docCache.delete(path);
  queryCache = [];
  try { window.dispatchEvent(new CustomEvent("ea-wrote", { detail: { col, path } })); } catch (e) { /* ignore */ }
}
// onSnapshot(ref, next, error?) · (ref, options, next, error?) · (ref, {next, error})
function onSnapshot(ref, ...args) {
  const wrapNext = fn => typeof fn === "function" ? (snap => { if (!snap.metadata || !snap.metadata.fromCache) serverOk(); return fn(snap); }) : fn;
  const wrapErr = fn => error => { serverError(error); if (typeof fn === "function") return fn(error); console.warn("onSnapshot:", error); };
  const a = args.slice();
  let i = 0;
  if (a[0] && typeof a[0] === "object" && typeof a[0].next !== "function" && typeof a[1] === "function") i = 1;   // options first
  if (a[i] && typeof a[i] === "object" && (typeof a[i].next === "function" || typeof a[i].error === "function")) {
    const o = a[i];
    a[i] = { next: wrapNext(o.next && o.next.bind(o)), error: wrapErr(o.error && o.error.bind(o)), complete: o.complete && o.complete.bind(o) };
  } else {
    a[i] = wrapNext(a[i]);
    a[i + 1] = wrapErr(a[i + 1]);
  }
  return fbOnSnapshot(ref, ...a);
}
const auth = getAuth(app);
// Inside the Android app the normal Firestore connection (streaming) can be
// blocked by the app's web view, so there we use long polling (always works).
const IN_ANDROID_APP = !!(window.Capacitor && typeof window.Capacitor.isNativePlatform === "function" &&
  window.Capacitor.isNativePlatform());
const db = IN_ANDROID_APP
  ? initializeFirestore(app, { experimentalForceLongPolling: true })
  : getFirestore(app);
const rtdb = getDatabase(app);

// =====================================================
// LIVE PRESENCE HELPERS (status/<uid> in the Realtime Database)
// An app that sits in the background, or a tab that lost its network, can
// leave "online" behind for hours. Every open app refreshes its entry about
// once a minute (status/<uid>/doing/at), so an entry that has not been
// refreshed for PRESENCE_STALE_MS is not counted as online.
// =====================================================
const PRESENCE_STALE_MS = 4 * 60 * 1000;
let serverOffset = 0;
try {
  onValue(rtdbRef(rtdb, ".info/serverTimeOffset"), snap => { serverOffset = Number(snap.val()) || 0; });
} catch (e) { /* ignore */ }
function serverNow() { return Date.now() + serverOffset; }
function presenceSeen(p) {
  if (!p) return 0;
  const n = v => (typeof v === "number" ? v : 0);
  return Math.max(n(p.last_changed), n(p.seen), p.doing ? n(p.doing.at) : 0);
}
function presenceLive(p) {
  return !!(p && p.state === "online" && serverNow() - presenceSeen(p) < PRESENCE_STALE_MS);
}

// Secondary app, used only for creating Teacher accounts
const teacherApp = initializeApp(firebaseConfig, "teacherApp");
const teacherAuth = getAuth(teacherApp);

// =====================================================
// ACTIVITY LOG (Admin monitoring)
// =====================================================

let profileCache = { uid: null, data: null };

async function actorInfo() {
  const user = auth.currentUser;
  if (!user) return null;

  if (profileCache.uid !== user.uid) {
    profileCache = { uid: user.uid, data: null };
  }

  if (!profileCache.data) {
    try {
      const snap = await getDoc(doc(db, "users", user.uid));
      if (snap.exists()) profileCache.data = snap.data();
    } catch (error) {
      console.warn("Activity log: profile lookup failed", error);
    }
  }

  const profile = profileCache.data || {};

  return {
    actorId: user.uid,
    actorName: profile.name || "",
    actorEmail: user.email || profile.email || "",
    actorRole: profile.role || ""
  };
}

async function logActivity(category, summary, extra = {}) {
  try {
    const info = await actorInfo();
    if (!info) return;

    await fbSetDoc(doc(collection(db, "activityLogs")), {
      action: String(summary || "").slice(0, 300),
      category,
      collection: extra.collection || "",
      docId: extra.docId || "",
      actorId: info.actorId,
      actorName: info.actorName,
      actorEmail: info.actorEmail,
      actorRole: info.actorRole,
      changes: extra.changes || {},
      createdAt: serverTimestamp()
    });

  } catch (error) {
    console.warn("Activity log write failed:", error);
  }
}

const LONG_TEXT_KEYS = ["answerText", "description", "feedback", "password"];

function cleanChanges(data) {
  const out = {};
  if (!data || typeof data !== "object") return out;

  Object.entries(data).forEach(([key, value]) => {
    if (value === null || typeof value === "number" ||
        typeof value === "boolean") {
      out[key] = value;
    } else if (typeof value === "string") {
      out[key] = LONG_TEXT_KEYS.includes(key)
        ? "(text, " + value.length + " characters)"
        : value.slice(0, 120);
    } else if (Array.isArray(value)) {
      out[key] = value.every(item => typeof item === "string")
        ? value.slice(0, 20).map(item => item.slice(0, 60))
        : "(list of " + value.length + ")";
    }
  });

  return out;
}

function describeWrite(path, op, data) {
  const parts = path.split("/");
  const col = parts[0];
  const id = parts[1] || "";
  const d = data || {};

  if (col === "users") {
    if (op === "set") {
      return ["account", "Account created: " + (d.name || id) +
        (d.role ? " (" + d.role + ")" : "")];
    }
    if ("status" in d) {
      return ["account", "Account status set to \"" + d.status + "\""];
    }
    if ("assignedBatches" in d) {
      return ["enrollment", "Teacher batch assignments updated"];
    }
    if ("batchId" in d) {
      return ["enrollment",
        "Student assigned to batch " + (d.batchName || d.batchId)];
    }
    return ["account", "User profile updated"];
  }

  if (col === "batches") {
    return op === "set"
      ? ["batch", "Batch created: " + (d.name || id)]
      : ["batch", "Batch updated"];
  }

  if (col === "assignments") {
    if (op === "set") {
      return ["assignment", "Assignment created: " + (d.title || id)];
    }
    if ("status" in d && Object.keys(d).length === 1) {
      return ["assignment", "Assignment status set to \"" + d.status + "\""];
    }
    if ("attachments" in d && Object.keys(d).length === 1) {
      return ["assignment", "Assignment attachments updated"];
    }
    return ["assignment",
      "Assignment edited" + (d.title ? ": " + d.title : "")];
  }

  if (col === "submissions") {
    if (op === "set") {
      return ["submission",
        "Submission created: " + (d.assignmentTitle || id)];
    }
    if ("score" in d) {
      return ["review", "Submission reviewed, score " + d.score];
    }
    return ["submission", "Submission updated"];
  }

  return ["other", (op === "set" ? "Created " : "Updated ") + path];
}

function recordWrite(ref, op, data) {
  wrote(ref && ref.path);
  try {
    const path = ref.path || "";
    if (!path || path.startsWith("activityLogs/")) return;

    const [category, summary] = describeWrite(path, op, data);

    logActivity(category, summary, {
      collection: path.split("/")[0],
      docId: ref.id || "",
      changes: cleanChanges(data)
    });
  } catch (error) {
    console.warn("Activity log failed:", error);
  }
}

async function setDoc(ref, data, options) {
  const result = options === undefined
    ? await fbSetDoc(ref, data)
    : await fbSetDoc(ref, data, options);

  recordWrite(ref, options && options.merge ? "update" : "set", data);
  return result;
}

async function updateDoc(ref, ...args) {
  const result = await fbUpdateDoc(ref, ...args);

  recordWrite(ref, "update",
    args.length === 1 && typeof args[0] === "object" ? args[0] : null);

  return result;
}

const CATEGORY_BY_COLLECTION = {
  users: "account",
  batches: "batch",
  assignments: "assignment",
  submissions: "submission"
};

const SINGULAR = {
  users: "user",
  batches: "batch",
  assignments: "assignment",
  submissions: "submission"
};

async function deleteDoc(ref) {
  let before = {};

  try {
    const snap = await getDoc(ref);
    if (snap.exists()) before = snap.data();
  } catch (error) {
    console.warn("Activity log: could not read before delete", error);
  }

  const result = await fbDeleteDoc(ref);
  wrote(ref && ref.path);

  const path = ref.path || "";
  const col = path.split("/")[0];

  if (col && col !== "activityLogs") {
    const label = before.title || before.name || "";

    logActivity(
      CATEGORY_BY_COLLECTION[col] || "other",
      "Deleted " + (SINGULAR[col] || col) + (label ? ": " + label : ""),
      {
        collection: col,
        docId: ref.id || "",
        changes: label ? { title: String(label).slice(0, 120) } : {}
      }
    );
  }

  return result;
}

async function signInWithEmailAndPassword(authInstance, email, password) {
  const result = await fbSignIn(authInstance, email, password);
  if (authInstance === auth) logActivity("session", "Logged in");
  return result;
}

async function signOut(authInstance) {
  if (authInstance === auth && auth.currentUser) {
    // Mark the user offline first (after sign-out the app may no longer write
    // it, and the open connection would keep showing "online"). Max 1.2 s.
    const uid = auth.currentUser.uid;
    await Promise.race([
      rtdbSet(rtdbRef(rtdb, "status/" + uid), { state: "offline", last_changed: rtdbServerTimestamp() }).catch(() => {}),
      new Promise(resolve => setTimeout(resolve, 1200))
    ]);
    // Write the log, but never wait more than 1.5 seconds for it
    await Promise.race([
      logActivity("session", "Logged out"),
      new Promise(resolve => setTimeout(resolve, 1500))
    ]);
  }

  const result = await fbSignOut(authInstance);

  if (authInstance === auth) {
    profileCache = { uid: null, data: null };
  }

  return result;
}

export {
  app, auth, db,
  teacherApp, teacherAuth,

  doc, setDoc, getDoc, updateDoc, deleteDoc, serverTimestamp,
  collection, getDocs, query, where, orderBy, limit, onSnapshot,
  writeBatch, deleteField, increment, forgetCache, batchWork, recentWork,

  logActivity,

  rtdb, rtdbRef, rtdbSet, onValue, onDisconnect, rtdbServerTimestamp,
  presenceLive, presenceSeen, serverNow, PRESENCE_STALE_MS,

  createUserWithEmailAndPassword,
  signInWithEmailAndPassword,
  signOut,
  onAuthStateChanged
};