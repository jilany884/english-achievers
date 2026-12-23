// Why do phone notifications not arrive? Reads only; "dry run" = Google checks
// the message but shows it to nobody. The log has numbers only, no names or addresses.
import { initializeApp, cert } from "firebase-admin/app";
import { getFirestore } from "firebase-admin/firestore";
import { getMessaging } from "firebase-admin/messaging";
const key = JSON.parse(process.env.FIREBASE_SERVICE_ACCOUNT);
initializeApp({ credential: cert(key) });
const db = getFirestore(), count = {}, add = k => { count[k] = (count[k] || 0) + 1; };
const ms = v => v && v.toMillis ? v.toMillis() : 0;
const users = Object.fromEntries((await db.collection("users").get()).docs.map(d => [d.id, d.data()]));
const tok = (await db.collection("pushTokens").get()).docs.map(d => d.data());
console.log("project ok:", key.project_id === "english-achievers-33cd0", "| people:", Object.keys(users).length, "| phone addresses:", tok.length);
const s = (await db.collection("appSettings").doc("notify").get()).data() || {};
console.log("web push key set:", !!(s.vapidKey || ""), "| fields:", Object.keys(s).join(","), "| lastError:", String(s.lastError || "").slice(0, 160));
for (const t of tok) {
  const who = (users[t.uid] || {}).role || "no such person", kind = t.platform === "android" ? "app" : "web", age = Math.round((Date.now() - ms(t.updatedAt)) / 864e5);
  let r = "OK";
  try { await getMessaging().send({ token: t.token, data: { title: "x" } }, true); } catch (e) { r = e.code || e.message.slice(0, 80); }
  add(kind + " " + who + ", saved " + (age < 2 ? "0-1" : age < 7 ? "2-6" : age < 30 ? "7-29" : "30+") + " days ago: " + r);
}
Object.entries(count).forEach(([k, n]) => console.log(n, "x", k));
const N = (await db.collection("notifications").get()).docs.map(d => d.data()), have = new Set(tok.map(t => t.uid));
const by = {};
N.forEach(n => { const k = n.kind + " → " + ((users[n.uid] || {}).role || "?") + (have.has(n.uid) ? ", has a phone address" : ", NO phone address"); by[k] = (by[k] || 0) + 1; });
console.log("notifications of the last 14 days:"); Object.entries(by).forEach(([k, n]) => console.log(" ", n, k));
const role = {}; Object.entries(users).forEach(([id, u]) => { const k = u.role + " " + u.status; role[k] = role[k] || [0, 0]; role[k][0]++; if (have.has(id)) role[k][1]++; });
console.log("people / with a phone address:", JSON.stringify(role));
// 1798002382
// 1798047305
