// =====================================================
// ENGLISH ACHIEVERS – EMAIL VERIFICATION
// A new student's account is created only after the email
// is verified:
// 1. Sign-up keeps the details in pendingSignups/{uid} and
//    Firebase sends a verification link (script.js).
// 2. This page shows "Verify your email" with
//    I have verified / Send again / Wrong email.
// 3. When verified, users/{uid} is created (status pending),
//    the temporary details are deleted, and the Admin sees
//    the student in "waiting for approval".
// The database rules also refuse a new student profile
// without a verified email.
// =====================================================

import { auth, db, doc, getDoc, setDoc, updateDoc, deleteDoc, serverTimestamp, onAuthStateChanged } from "./firebase.js";

const AUTH_CDN = "https://www.gstatic.com/firebasejs/10.12.5/firebase-auth.js";
const COURSES = { academic: "IELTS Academic", general: "IELTS General Training", spoken: "Spoken English" };
const $ = id => document.getElementById(id);
let A = null;
async function authLib() { if (!A) A = await import(AUTH_CDN); return A; }

function add(parent, tag, text, css) {
  const el = document.createElement(tag);
  if (text != null) el.textContent = text;
  if (css) el.style.cssText = css;
  parent.appendChild(el);
  return el;
}
const BTN = "border:0;border-radius:12px;padding:12px 14px;font-weight:700;font-size:14px;cursor:pointer;font-family:inherit;width:100%;margin-top:8px;";
const TXT = "margin:0 0 6px;font-size:14px;line-height:1.55;color:#10173A;text-align:left";

// If the website is not in Firebase "Authorized domains", sending with a
// return link fails – then send a plain link instead.
const LINK_ERR = /unauthorized-continue-uri|invalid-continue-uri|missing-continue-uri|unauthorized-domain/;
async function sendLink(user) {
  const L = await authLib();
  try {
    await L.sendEmailVerification(user, { url: location.origin + location.pathname });
  } catch (e) {
    if (!LINK_ERR.test((e && e.code) || "")) throw e;
    await L.sendEmailVerification(user);
  }
  try { localStorage.setItem("eaVerifySent_" + user.uid, String(Date.now())); } catch (e) { /* ignore */ }
}
function sentAgo(uid) {
  try { return Date.now() - (Number(localStorage.getItem("eaVerifySent_" + uid)) || 0); } catch (e) { return 1e12; }
}

// Create the real profile once the email is verified
async function finish(user, info) {
  await user.getIdToken(true);                 // the new token says email_verified = true
  await setDoc(doc(db, "users", user.uid), {
    name: info.name,
    email: (user.email || info.email || "").toLowerCase(),
    role: "student",
    status: "pending",
    batchId: null,
    batchName: null,
    ieltsModule: info.ieltsModule,
    emailVerified: true,
    createdAt: serverTimestamp()
  });
  try { await deleteDoc(doc(db, "pendingSignups", user.uid)); } catch (e) { /* ignore */ }
}

function hidePendingText(sec, hide) {
  // the normal "Approval Pending" text is for after verification
  [...sec.children].forEach(el => {
    if (el.id === "eaVerifyCard" || el.id === "logoutBtn2") return;
    if (el.tagName === "BUTTON") return;
    el.style.display = hide ? "none" : "";
  });
}

async function showVerify(user) {
  const sec = $("pendingSection");
  if (!sec || !user) return;
  let info = null;
  try {
    const s = await getDoc(doc(db, "pendingSignups", user.uid));
    if (s.exists()) info = s.data();
  } catch (e) { /* ignore */ }

  // already verified (came back from the email link)?
  if (user.emailVerified && info) {
    try { await finish(user, info); location.reload(); return; } catch (e) { console.error(e); }
  }

  let card = $("eaVerifyCard");
  if (!card) {
    card = document.createElement("div");
    card.id = "eaVerifyCard";
    sec.prepend(card);
  }
  card.style.cssText = "background:#FFF3DD;border:1px solid #E8B64C;border-radius:16px;padding:16px;margin:0 0 18px;text-align:left;color:#10173A";
  hidePendingText(sec, true);
  card.innerHTML = "";
  add(card, "div", "📧 Verify your email to finish registration", "font-weight:800;font-size:17px;margin-bottom:8px");
  const p = add(card, "p", "", TXT);
  p.append("We sent a link to ");
  add(p, "b", user.email || "your email");
  p.append(". Open your email, tap the link, then come back here and press “I have verified”.");
  add(card, "p", "Can't find it? Look in Spam / Promotions. Your account is created only after the email is verified.",
    "margin:0 0 6px;font-size:12.5px;color:#5A6482;text-align:left;line-height:1.5");

  // details missing (very old sign-up or another phone): ask again
  let nameIn = null, courseIn = null;
  if (!info) {
    add(card, "p", "Please confirm your details:", "margin:10px 0 4px;font-size:13px;font-weight:700;color:#10173A;text-align:left");
    nameIn = add(card, "input", null, "width:100%;padding:11px;border:1px solid #D9DDEA;border-radius:10px;font-size:15px;margin:0 0 8px;box-sizing:border-box");
    nameIn.placeholder = "Full name";
    courseIn = add(card, "select", null, "width:100%;padding:11px;border:1px solid #D9DDEA;border-radius:10px;font-size:15px;box-sizing:border-box;background:#fff");
    add(courseIn, "option", "Select your course").value = "";
    Object.entries(COURSES).forEach(([k, t]) => { add(courseIn, "option", t).value = k; });
  }

  const msg = add(card, "p", "", "margin:8px 0 0;font-size:13px;font-weight:700;text-align:left");
  // make sure a link was really sent (and show the reason if not)
  if (sentAgo(user.uid) > 10 * 60000) {
    msg.style.color = "#5A6482";
    msg.textContent = "Sending the email…";
    sendLink(user).then(() => {
      msg.style.color = "#17724B";
      msg.textContent = "✓ Email sent to " + user.email + ".";
    }).catch(e => {
      msg.style.color = "#C8102E";
      msg.textContent = "Email not sent: " + ((e && e.code) || e.message) + ". Tap “Send the email again” in a minute.";
    });
  }
  const done = add(card, "button", "✓ I have verified", BTN + "background:#283593;color:#fff");
  done.type = "button";
  done.addEventListener("click", async () => {
    const details = info || { name: nameIn.value.trim(), ieltsModule: courseIn.value, email: user.email };
    if (!info) {
      if (details.name.length < 2) { msg.style.color = "#C8102E"; msg.textContent = "Please type your full name."; return; }
      if (!COURSES[details.ieltsModule]) { msg.style.color = "#C8102E"; msg.textContent = "Please select your course."; return; }
    }
    done.disabled = true;
    msg.style.color = "#5A6482";
    msg.textContent = "Checking…";
    try {
      await user.reload();
      const u = auth.currentUser;
      if (!u || !u.emailVerified) {
        msg.style.color = "#C8102E";
        msg.textContent = "Not verified yet. Please tap the link in the email first.";
        done.disabled = false;
        return;
      }
      msg.textContent = "Verified! Creating your account…";
      await finish(u, details);
      card.innerHTML = "";
      add(card, "div", "✅ Email verified – registration complete", "font-weight:800;font-size:17px;color:#17724B");
      card.style.background = "#E5F4EC";
      card.style.borderColor = "#9FD4B7";
      setTimeout(() => location.reload(), 1200);
    } catch (e) {
      msg.style.color = "#C8102E";
      msg.textContent = "Could not finish: " + e.message;
      done.disabled = false;
    }
  });

  const again = add(card, "button", "Send the email again", BTN + "background:#fff;color:#283593;border:1px solid #D4D9F5");
  again.type = "button";
  again.addEventListener("click", async () => {
    if (sentAgo(user.uid) < 60000) { msg.style.color = "#9A6200"; msg.textContent = "Please wait one minute before sending again."; return; }
    again.disabled = true;
    try {
      await sendLink(user);
      msg.style.color = "#17724B";
      msg.textContent = "✓ Sent again to " + user.email + ".";
    } catch (e) {
      msg.style.color = "#C8102E";
      msg.textContent = /too-many-requests/.test(e.code || "") ? "Too many tries. Please wait a few minutes." : "Could not send: " + e.message;
    }
    setTimeout(() => { again.disabled = false; }, 60000);
  });

  const other = add(card, "button", "Wrong email? Cancel and register again", BTN + "background:none;color:#5A6482;text-decoration:underline;font-weight:600;font-size:13px");
  other.type = "button";
  other.addEventListener("click", async () => {
    if (!confirm("Cancel this registration? You can register again with the right email.")) return;
    try { await deleteDoc(doc(db, "pendingSignups", user.uid)); } catch (e) { /* ignore */ }
    try { await user.delete(); } catch (e) { /* needs a fresh login – just log out */ }
    const l = $("logoutBtn");
    if (l) l.click(); else location.reload();
  });
}
window.eaShowVerify = showVerify;

async function markVerified(user) {
  try {
    await user.getIdToken(true);
    await updateDoc(doc(db, "users", user.uid), { emailVerified: true });
  } catch (e) { console.warn("emailVerified not saved:", e.message); }
}

onAuthStateChanged(auth, async user => {
  const old = $("eaVerifyCard");
  if (old) old.remove();
  const sec = $("pendingSection");
  if (sec) hidePendingText(sec, false);
  if (!user) return;
  try {
    const snap = await getDoc(doc(db, "users", user.uid));
    if (!snap.exists()) {
      // signed up, not verified yet → the verification screen
      const ps = await getDoc(doc(db, "pendingSignups", user.uid)).catch(() => null);
      if ((ps && ps.exists()) || !user.emailVerified) {
        ["authSection", "restrictedSection", "dashboardSection", "contentSection"].forEach(id => { const el = $(id); if (el) el.classList.add("hidden"); });
        if (sec) sec.classList.remove("hidden");
        showVerify(user);
      }
      return;
    }
    const p = snap.data();
    if (user.emailVerified && p.role === "student" && p.emailVerified !== true) markVerified(user);
  } catch (e) { console.error("Verify:", e); }
});

// =====================================================
// FORGOT PASSWORD – link under the login form
// Sends Firebase's password-reset email to the typed address.
// =====================================================
(function forgotPassword() {
  function build() {
    const form = $("authForm");
    const submit = $("authSubmit");
    if (!form || !submit) { setTimeout(build, 500); return; }
    if ($("eaForgot")) return;
    const box = document.createElement("div");
    box.id = "eaForgot";
    box.style.cssText = "text-align:right;margin:-4px 0 12px";
    const link = add(box, "button", "Forgot password?",
      "border:0;background:none;padding:4px 0;color:#283593;font-weight:700;font-size:13px;text-decoration:underline;cursor:pointer;font-family:inherit");
    link.type = "button";
    submit.before(box);

    const panel = document.createElement("div");
    panel.id = "eaForgotPanel";
    panel.style.cssText = "display:none;background:#F5F6FB;border:1px solid #E5E8F2;border-radius:14px;padding:14px;margin:0 0 14px;text-align:left";
    box.after(panel);
    add(panel, "div", "🔑 Reset your password", "font-weight:800;font-size:15px;color:#10173A;margin-bottom:6px");
    add(panel, "p", "Type your email. We will send a link to make a new password.",
      "margin:0 0 8px;font-size:13px;color:#5A6482;line-height:1.5");
    const em = add(panel, "input", null,
      "width:100%;padding:11px;border:1px solid #D9DDEA;border-radius:10px;font-size:15px;box-sizing:border-box;margin:0 0 8px");
    em.type = "email";
    em.placeholder = "example@email.com";
    const send = add(panel, "button", "Send reset link", BTN + "background:#283593;color:#fff;margin-top:0");
    send.type = "button";
    const msg = add(panel, "p", "", "margin:8px 0 0;font-size:13px;font-weight:700;line-height:1.5");

    link.addEventListener("click", () => {
      const open = panel.style.display === "none";
      panel.style.display = open ? "block" : "none";
      if (open) { em.value = ($("emailInput") && $("emailInput").value.trim()) || em.value; msg.textContent = ""; em.focus(); }
    });
    send.addEventListener("click", async () => {
      const email = em.value.trim().toLowerCase();
      msg.style.color = "#C8102E";
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) { msg.textContent = "Please type a correct email."; return; }
      const last = Number(sessionStorage.getItem("eaResetAt") || 0);
      if (Date.now() - last < 60000) { msg.style.color = "#9A6200"; msg.textContent = "Please wait one minute before sending again."; return; }
      send.disabled = true;
      send.textContent = "Sending…";
      try {
        const L = await authLib();
        try {
          await L.sendPasswordResetEmail(auth, email, { url: location.origin + location.pathname });
        } catch (e) {
          if (!LINK_ERR.test((e && e.code) || "")) throw e;
          await L.sendPasswordResetEmail(auth, email);
        }
        try { sessionStorage.setItem("eaResetAt", String(Date.now())); } catch (e) { /* ignore */ }
        msg.style.color = "#17724B";
        msg.textContent = "✓ If an account uses " + email + ", a reset link is on its way. Check your inbox and Spam. " +
          "Open the link, make a new password, then log in here.";
      } catch (e) {
        const code = (e && e.code) || "";
        msg.textContent = /invalid-email/.test(code) ? "This email address is not correct."
          : /too-many-requests/.test(code) ? "Too many tries. Please wait a few minutes."
          : (/network/.test(code) || /Failed to fetch/i.test(e && e.message || "")) ? "No internet. Please check your connection and try again."
          : "Could not send: " + (e.message || code);
      }
      send.disabled = false;
      send.textContent = "Send reset link";
    });

    // show only on the Login tab
    const sync = () => {
      const reg = $("registerFields");
      const isRegister = reg && !reg.classList.contains("hidden");
      box.style.display = isRegister ? "none" : "";
      if (isRegister) panel.style.display = "none";
    };
    const reg = $("registerFields");
    if (reg) new MutationObserver(sync).observe(reg, { attributes: true, attributeFilter: ["class"] });
    sync();
  }
  build();
})();

// =====================================================
// REMEMBER ME (safe version)
// - The phone/browser password manager may save the
//   password (we never store it ourselves).
// - "Remember my email" fills the email next time.
// - "Keep me logged in": off = log out when the browser
//   closes (good for shared / office computers).
// =====================================================
(function rememberMe() {
  function build() {
    const form = $("authForm"), email = $("emailInput"), pass = $("passwordInput"), submit = $("authSubmit");
    if (!form || !email || !pass || !submit) { setTimeout(build, 500); return; }
    if ($("eaRemember")) return;

    // let Chrome / Safari offer "Save password?"
    form.setAttribute("autocomplete", "on");
    email.setAttribute("autocomplete", "username");
    email.setAttribute("name", "email");
    pass.setAttribute("name", "password");
    const setPassHint = () => {
      const reg = $("registerFields");
      pass.setAttribute("autocomplete", reg && !reg.classList.contains("hidden") ? "new-password" : "current-password");
    };
    setPassHint();
    const reg = $("registerFields");
    if (reg) new MutationObserver(setPassHint).observe(reg, { attributes: true, attributeFilter: ["class"] });

    const get = k => { try { return localStorage.getItem(k); } catch (e) { return null; } };
    const put = (k, v) => { try { if (v == null) localStorage.removeItem(k); else localStorage.setItem(k, v); } catch (e) { /* ignore */ } };

    const box = document.createElement("div");
    box.id = "eaRemember";
    box.style.cssText = "display:flex;flex-direction:column;gap:8px;margin:2px 0 16px;text-align:left";
    const row = (text, on) => {
      const l = add(box, "label", null, "display:flex;align-items:center;gap:10px;font-size:13.5px;color:#10173A;font-weight:600;cursor:pointer;margin:0");
      const c = document.createElement("input");
      c.type = "checkbox";
      c.checked = on;
      c.style.cssText = "width:18px;height:18px;margin:0;flex:none;accent-color:#283593";
      l.appendChild(c);
      add(l, "span", text);
      return c;
    };
    const remEmail = row("Remember my email", get("eaRememberEmail") !== "0");
    const keep = row("Keep me logged in on this device", get("eaKeepLogin") !== "0");
    add(box, "small", "Using a shared or office computer? Untick “Keep me logged in”.", "font-size:11.5px;color:#5A6482;margin-left:28px");
    submit.before(box);                          // after "Forgot password?"

    // fill the saved email
    const saved = get("eaSavedEmail");
    if (saved && remEmail.checked && !email.value) email.value = saved;

    async function applyPersistence() {
      try {
        const L = await authLib();
        await L.setPersistence(auth, keep.checked ? L.browserLocalPersistence : L.browserSessionPersistence);
      } catch (e) { /* default stays: keep logged in */ }
    }
    keep.addEventListener("change", () => { put("eaKeepLogin", keep.checked ? "1" : "0"); applyPersistence(); });
    remEmail.addEventListener("change", () => {
      put("eaRememberEmail", remEmail.checked ? "1" : "0");
      if (!remEmail.checked) put("eaSavedEmail", null);
    });
    applyPersistence();

    // save the email when the form is sent (the password is never stored by the app)
    form.addEventListener("submit", () => {
      if (remEmail.checked && email.value.trim()) put("eaSavedEmail", email.value.trim().toLowerCase());
    }, true);

    // only on the Login tab
    const sync = () => { box.style.display = reg && !reg.classList.contains("hidden") ? "none" : "flex"; };
    if (reg) new MutationObserver(sync).observe(reg, { attributes: true, attributeFilter: ["class"] });
    sync();
  }
  build();
})();
