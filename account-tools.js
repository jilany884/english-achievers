// =====================================================
// ACCOUNT TOOLS (admin only): Block / Unblock / Delete
// Shown on a student's page and a teacher's page when the
// viewer is the admin.
//   Block   → status "blocked": cannot use the app, data kept.
//   Unblock → status "active" again.
//   Delete  → a request in deleteRequests/{uid}; the GitHub sender
//             (notify-job/send.mjs) deletes the login and all the
//             person's data within about 10 minutes. Cannot be undone.
// window.eaAccountTools(container, user, { onChange })
// =====================================================

import { auth, db, doc, getDoc, setDoc, updateDoc, serverTimestamp } from "./firebase.js";

const $ = id => document.getElementById(id);
function add(parent, tag, text, css) {
  const el = document.createElement(tag);
  if (text != null) el.textContent = text;
  if (css) el.style.cssText = css;
  parent.appendChild(el);
  return el;
}

let me = null;
async function viewer() {
  const u = auth.currentUser;
  if (!u) return null;
  if (me && me.uid === u.uid) return me;
  try { const s = await getDoc(doc(db, "users", u.uid)); me = s.exists() ? { ...s.data(), uid: u.uid } : null; } catch (e) { me = null; }
  return me;
}

const BTN = "flex:1;min-width:120px;padding:12px 10px;border-radius:12px;font-weight:800;font-size:14px;cursor:pointer;";

window.eaAccountTools = async (container, user, opts = {}) => {
  const v = await viewer();
  if (!v || v.role !== "admin" || !user || !user.uid || user.role === "admin" || user.uid === v.uid) return;
  const who = user.role === "teacher" ? "teacher" : "student";
  const name = user.name || (who === "teacher" ? "this teacher" : "this student");

  const box = add(container, "div", null,
    "margin:14px 0;padding:16px;border-radius:18px;background:#fff;border:1.5px solid #F3C5CD;box-shadow:0 4px 14px rgba(26,34,112,.05)");
  add(box, "h3", "⚙️ Account", "margin:0 0 4px;font-size:16px;color:#10173A");
  const info = add(box, "p", "", "margin:0 0 12px;font-size:13px;color:#5A6482;line-height:1.45");
  const row = add(box, "div", null, "display:flex;gap:8px;flex-wrap:wrap");
  const msg = add(box, "p", "", "margin:10px 0 0;font-size:13px;font-weight:600");

  let pending = false;
  try { const r = await getDoc(doc(db, "deleteRequests", user.uid)); pending = r.exists(); } catch (e) { /* ignore */ }

  function draw() {
    row.innerHTML = "";
    if (pending) {
      info.textContent = "Being deleted. The login and all of " + name + "'s data will be removed within about 10 minutes.";
      box.style.background = "#FDE8EB";
      return;
    }
    const blocked = user.status === "blocked";
    info.textContent = blocked
      ? "Blocked: " + name + " cannot use the app. All data is kept. Unblock to let them back in."
      : "Block stops " + name + " using the app but keeps everything. Delete removes the account and all data for ever.";

    const bl = add(row, "button", blocked ? "✅ Unblock" : "🚫 Block",
      BTN + (blocked ? "border:0;background:#17724B;color:#fff" : "border:1.5px solid #E8A0A0;background:#fff;color:#A30D25"));
    bl.type = "button";
    bl.addEventListener("click", async () => {
      if (!blocked && !(await eaConfirm("Block " + name + "? They will not be able to use the app until you unblock them."))) return;
      bl.disabled = true;
      try {
        await updateDoc(doc(db, "users", user.uid), { status: blocked ? "active" : "blocked", statusChangedAt: serverTimestamp() });
        user.status = blocked ? "active" : "blocked";
        msg.style.color = "#17724B";
        msg.textContent = blocked ? "Unblocked ✓" : "Blocked ✓";
        draw();
        if (opts.onChange) opts.onChange(user);
      } catch (e) { bl.disabled = false; msg.style.color = "#A30D25"; msg.textContent = "Not saved: " + e.message; }
    });

    const del = add(row, "button", "🗑️ Delete account", BTN + "border:0;background:#C8102E;color:#fff");
    del.type = "button";
    del.addEventListener("click", async () => {
      const what = who === "student"
        ? "the login, profile, homework answers, practice and mock test results, attendance and notifications"
        : "the login and profile (homework the teacher gave stays)";
      // one box: the question, then type DELETE (the red button works only after that)
      if (!(await eaConfirm("Delete " + name + " for ever?\n\nThis removes " + what + ". It cannot be undone.",
        { typeWord: "DELETE", ok: "Delete for ever", danger: true }))) {
        msg.style.color = "#5A6482"; msg.textContent = "Not deleted."; return;
      }
      del.disabled = true;
      try {
        await setDoc(doc(db, "deleteRequests", user.uid), {
          uid: user.uid, name: user.name || "", email: user.email || "", role: user.role || "",
          requestedBy: v.uid, requestedByName: v.name || "Admin", requestedAt: serverTimestamp()
        });
        // stop them at once; the sender removes the rest
        await updateDoc(doc(db, "users", user.uid), { status: "blocked", statusChangedAt: serverTimestamp() }).catch(() => {});
        user.status = "blocked";
        pending = true;
        msg.style.color = "#A30D25";
        msg.textContent = "Delete requested ✓ " + name + " can no longer use the app.";
        draw();
        if (opts.onChange) opts.onChange(user);
      } catch (e) { del.disabled = false; msg.style.color = "#A30D25"; msg.textContent = "Not saved: " + e.message; }
    });
  }
  draw();
};
