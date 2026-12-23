// =====================================================
// PUT A BACKUP BACK (made by backup.mjs)
//   MODE=missing    writes only the documents that do not exist now (safe)
//   MODE=overwrite  writes every document of the backup over the present one
// Nothing is ever deleted. ONLY="users,payments" = only these collections.
// FILE = "2026-12-22" (empty: the newest). Login accounts (email + password) are
// kept by Firebase itself and are not part of the backup.
// The log shows only names of collections and numbers, never the data.
// With FIRESTORE_EMULATOR_HOST set, it writes to that empty test database
// and then compares every document (this is what "Backup check" does).
// =====================================================
import { gunzipSync } from "node:zlib";
import { isDeepStrictEqual } from "node:util";
import { initializeApp, cert } from "firebase-admin/app";
import { getFirestore, Timestamp, GeoPoint } from "firebase-admin/firestore";

const SUPA_URL = process.env.SUPABASE_URL || "https://jngujnogccvokneubrwx.supabase.co";
const KEY = process.env.SUPABASE_SERVICE_KEY || "";
const MODE = process.env.MODE || "missing";
const ONLY = (process.env.ONLY || "").split(",").map(s => s.trim()).filter(Boolean);
const TEST = !!process.env.FIRESTORE_EMULATOR_HOST;
if (!KEY) throw new Error("SUPABASE_SERVICE_KEY secret is missing");
if (!["missing", "overwrite"].includes(MODE)) throw new Error("MODE must be missing or overwrite");
const headers = KEY.startsWith("sb_") ? { apikey: KEY } : { apikey: KEY, Authorization: "Bearer " + KEY };
async function supa(path, opts) {
  const r = await fetch(SUPA_URL + "/storage/v1" + path, { ...opts, headers: { ...headers, ...(opts && opts.headers) } });
  if (!r.ok) throw new Error("Storage answered " + r.status);
  return r;
}

// ---------- the file
let day = (process.env.FILE || "").trim();
if (!day) {
  const l = await (await supa("/object/list/backups", { method: "POST", headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ prefix: "firestore/", limit: 1000 }) })).json();
  day = l.map(x => x.name).filter(n => /^\d{4}-\d{2}-\d{2}\.json\.gz$/.test(n)).sort().reverse().map(n => n.slice(0, 10))[0];
  if (!day) throw new Error("There is no backup file");
}
if (!/^\d{4}-\d{2}-\d{2}$/.test(day)) throw new Error("FILE must look like 2026-12-22");
const data = JSON.parse(gunzipSync(Buffer.from(await (await supa("/object/backups/firestore/" + day + ".json.gz")).arrayBuffer())).toString());
console.log("Backup of", day, "made", data.made);

initializeApp(TEST ? { projectId: process.env.GCLOUD_PROJECT || "ea-restore-check" } : { credential: cert(JSON.parse(process.env.FIREBASE_SERVICE_ACCOUNT)) });
const db = getFirestore();

// the opposite of plain() in backup.mjs
function back(v) {
  if (Array.isArray(v)) return v.map(back);
  if (v && typeof v === "object") {
    const k = Object.keys(v);
    if (k.length === 1) {
      if (k[0] === "__time") return Timestamp.fromDate(new Date(v.__time));
      if (k[0] === "__geo") return new GeoPoint(v.__geo[0], v.__geo[1]);
      if (k[0] === "__ref") return db.doc(v.__ref);
      if (k[0] === "__bytes") return Buffer.from(v.__bytes, "base64");
    }
    return Object.fromEntries(k.map(x => [x, back(v[x])]));
  }
  return v;
}

let wrote = 0, kept = 0, bad = 0;
for (const [col, docs] of Object.entries(data.collections)) {
  if (ONLY.length && !ONLY.includes(col)) continue;
  const w = db.bulkWriter();
  let n = 0, k = 0, f = 0;
  w.onWriteError(e => e.code !== 6 && e.failedAttempts < 4);       // 6 = it is there already
  for (const [id, d] of Object.entries(docs)) {
    const ref = db.collection(col).doc(id);
    (MODE === "missing" ? w.create(ref, back(d)) : w.set(ref, back(d))).then(() => { n++; }, e => { if (e.code === 6) k++; else f++; });
  }
  await w.close();
  let note = "";
  if (TEST) {
    const now = new Map((await db.collection(col).get()).docs.map(x => [x.id, x.data()]));
    const wrong = Object.entries(docs).filter(([id, d]) => !now.has(id) || !isDeepStrictEqual(now.get(id), back(d))).length + (now.size === Object.keys(docs).length ? 0 : 1);
    f += wrong;
    note = wrong ? "  NOT THE SAME" : "  same";
  }
  console.log(col.padEnd(24), "written", String(n).padStart(6), " already there", String(k).padStart(6), f ? " FAILED " + f : "", note);
  wrote += n; kept += k; bad += f;
}
console.log("Total: written", wrote + ", already there", kept + ", failed", bad);
if (bad || (TEST && !wrote)) process.exitCode = 1;
