// =====================================================
// ENGLISH ACHIEVERS – NIGHTLY BACKUP
// Copies every Firestore collection to ONE gzip file in the PRIVATE
// Supabase bucket "backups" (folder firestore/), named by date.
// Keeps the newest 7 copies, deletes older ones.
// Writes appSettings/backup (last run) and tells the admins if it fails.
// Run by .github/workflows/backup.yml. Secrets come from GitHub Secrets.
// =====================================================
import { gzipSync } from "node:zlib";
import { initializeApp, cert } from "firebase-admin/app";
import { getFirestore, Timestamp, FieldValue, GeoPoint, DocumentReference } from "firebase-admin/firestore";

const SUPA_URL = process.env.SUPABASE_URL || "https://jngujnogccvokneubrwx.supabase.co";
const SUPA_KEY = process.env.SUPABASE_SERVICE_KEY || "";
const BUCKET = "backups";
const KEEP = 7;
// big log collections: only the last 31 days
const RECENT = { activityLogs: "createdAt", crashReports: "createdAt", notifications: "createdAt" };
// live call data, nothing to keep
const SKIP = new Set(["partnerQueue"]);

initializeApp({ credential: cert(JSON.parse(process.env.FIREBASE_SERVICE_ACCOUNT)) });
const db = getFirestore();
const now = Date.now();
const day = new Date(now + 6 * 3600 * 1000).toISOString().slice(0, 10);     // Bangladesh date

const headers = SUPA_KEY.startsWith("sb_") ? { apikey: SUPA_KEY } : { apikey: SUPA_KEY, Authorization: "Bearer " + SUPA_KEY };

// Firestore values → plain JSON (dates as {"__time": "..."})
function plain(v) {
  if (v === null || v === undefined) return v ?? null;
  if (v instanceof Timestamp) return { __time: v.toDate().toISOString() };
  if (v instanceof GeoPoint) return { __geo: [v.latitude, v.longitude] };
  if (v instanceof DocumentReference) return { __ref: v.path };
  if (Buffer.isBuffer(v) || v instanceof Uint8Array) return { __bytes: Buffer.from(v).toString("base64") };
  if (Array.isArray(v)) return v.map(plain);
  if (typeof v === "object") { const o = {}; for (const k of Object.keys(v)) o[k] = plain(v[k]); return o; }
  return v;
}

async function supa(path, opts) {
  const r = await fetch(SUPA_URL + path, { ...opts, headers: { ...headers, ...(opts && opts.headers) } });
  if (!r.ok) throw new Error(path + " → " + r.status + " " + (await r.text()).slice(0, 200));
  return r;
}

async function admins() {
  const s = await db.collection("admins").get();
  return s.docs.map(d => d.id);
}
async function tellAdmins(id, title, body) {
  for (const uid of await admins()) {
    try {
      await db.collection("notifications").doc(id + "_" + uid).create({
        uid, kind: "summary", title, body, page: "dashboard", read: false, pushed: false, mail: true, createdAt: FieldValue.serverTimestamp()
      });
    } catch (e) { if (e.code !== 6) console.error("note:", e.message); }
  }
}

try {
  if (!SUPA_KEY) throw new Error("SUPABASE_SERVICE_KEY secret is missing");
  const out = { made: new Date(now).toISOString(), project: process.env.FIREBASE_PROJECT || "", collections: {} };
  let docs = 0;
  const cols = await db.listCollections();
  for (const c of cols) {
    if (SKIP.has(c.id)) continue;
    let q = c;
    if (RECENT[c.id]) q = c.where(RECENT[c.id], ">=", Timestamp.fromMillis(now - 31 * 86400000));
    const snap = await q.get();
    const rows = {};
    snap.docs.forEach(d => { rows[d.id] = plain(d.data()); });
    out.collections[c.id] = rows;
    docs += snap.size;
    console.log(c.id.padEnd(22), String(snap.size).padStart(6), RECENT[c.id] ? "(last 31 days)" : "");
  }
  const gz = gzipSync(Buffer.from(JSON.stringify(out)));
  const file = "firestore/" + day + ".json.gz";
  await supa("/storage/v1/object/" + BUCKET + "/" + file, {
    method: "POST", headers: { "Content-Type": "application/gzip", "x-upsert": "true" }, body: gz
  });
  console.log("Saved", file, Math.round(gz.length / 1024) + " KB,", docs, "documents");

  // keep the newest copies only
  const list = await (await supa("/storage/v1/object/list/" + BUCKET, {
    method: "POST", headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ prefix: "firestore/", limit: 1000, sortBy: { column: "name", order: "desc" } })
  })).json();
  const names = list.map(x => x.name).filter(n => /^\d{4}-\d{2}-\d{2}\.json\.gz$/.test(n)).sort().reverse();
  const old = names.slice(KEEP).map(n => "firestore/" + n);
  if (old.length) {
    await supa("/storage/v1/object/" + BUCKET, {
      method: "DELETE", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ prefixes: old })
    });
    console.log("Deleted old copies:", old.join(", "));
  }
  await db.collection("appSettings").doc("backup").set({
    lastAt: FieldValue.serverTimestamp(), ok: true, file, docs, kb: Math.round(gz.length / 1024), copies: Math.min(names.length, KEEP), error: ""
  });
} catch (e) {
  console.error("BACKUP FAILED:", e.message);
  try {
    await db.collection("appSettings").doc("backup").set({ lastAt: FieldValue.serverTimestamp(), ok: false, error: String(e.message).slice(0, 300) }, { merge: true });
    await tellAdmins("backupfail_" + day, "⚠️ Nightly backup failed", "Open GitHub › Actions › Nightly backup to see why.");
  } catch (e2) { console.error(e2.message); }
  process.exitCode = 1;
}
