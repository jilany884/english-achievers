import { initializeApp } from
  "https://www.gstatic.com/firebasejs/10.12.5/firebase-app.js";

import {
  getAuth,
  createUserWithEmailAndPassword,
  signInWithEmailAndPassword as fbSignIn,
  signOut as fbSignOut,
  onAuthStateChanged
} from
  "https://www.gstatic.com/firebasejs/10.12.5/firebase-auth.js";

import {
  getFirestore,
  doc,
  setDoc as fbSetDoc,
  getDoc,
  updateDoc as fbUpdateDoc,
  deleteDoc as fbDeleteDoc,
  serverTimestamp,
  collection,
  getDocs,
  query,
  where,
  orderBy,
  limit,
  onSnapshot,
  writeBatch,
  deleteField
} from
  "https://www.gstatic.com/firebasejs/10.12.5/firebase-firestore.js";

import {
  getDatabase,
  ref as rtdbRef,
  set as rtdbSet,
  onValue,
  onDisconnect,
  serverTimestamp as rtdbServerTimestamp
} from
  "https://www.gstatic.com/firebasejs/10.12.5/firebase-database.js";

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
const auth = getAuth(app);
const db = getFirestore(app);
const rtdb = getDatabase(app);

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
  writeBatch, deleteField,

  logActivity,

  rtdb, rtdbRef, rtdbSet, onValue, onDisconnect, rtdbServerTimestamp,

  createUserWithEmailAndPassword,
  signInWithEmailAndPassword,
  signOut,
  onAuthStateChanged
};