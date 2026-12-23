// =====================================================
// EMAIL beside the phone notification (called by send.mjs)
// note() in send.mjs marks the important notifications with mail: true.
//   Students, teachers, admins: their login email (students: only a verified one)
//   Problems of the app itself: ALERT_EMAIL (GitHub secret), once, not to the admins
// Several messages for one person go in one email. A message already read in
// the app is not mailed. Between 11 pm and 7 am mails wait (not system problems).
// "Stop these emails" opens a ready mail to MAIL_USER; the job reads it and stops.
// Data (only this job can read or write it): mailState/{uid} = { lastAt, off }
//   mailState/_hour = { hour, n }   mailState/_stop = { uid number of the last read mail }
// =====================================================
import nodemailer from "nodemailer";

export const MAIL_USER = "notify@englishachievers.com";
const HOST = "mail.englishachievers.com";
const PER_HOUR = 80;                    // the hosting allows only so many an hour
const FOOT = ["English Achievers, Mannan Super Market 3rd Floor, Amberkhana, Sylhet", "01715342286"];
const SYSTEM = /^(bug|crash|store|sitedown|siteup|backupfail)_/;

// ---------- which notifications are worth an email
export function wantsMail(id, kind) {
  if (SYSTEM.test(id)) return true;
  if (/^(cls|vid|dig)_/.test(id)) return false;       // class in 15 minutes, videos, daily numbers
  return !["video", "promo", "summary"].includes(kind);
}

// ---------- the look
const esc = s => String(s || "").replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
export const plainTitle = s => String(s || "").replace(/[\p{Extended_Pictographic}\u{FE0F}\u{200D}]/gu, "").replace(/[\r\n]+/g, " ").replace(/\s+/g, " ").trim();
export function build(items, site, uid) {
  const one = items.length === 1;
  const list = items.map(n => ({ title: plainTitle(n.title) || "English Achievers", body: String(n.body || "").trim(), page: n.page || "dashboard" }));
  const subject = one ? list[0].title : items.length + " new messages from English Achievers";
  const link = site + "?go=" + encodeURIComponent(one ? list[0].page : "dashboard");
  const stop = uid ? "mailto:" + MAIL_USER + "?subject=" + encodeURIComponent("Stop emails " + uid) + "&body=" + encodeURIComponent("Please stop these emails.") : "";
  const rows = one
    ? '<h1 style="margin:0 0 8px;font-size:21px;line-height:1.3;color:#141C5E">' + esc(list[0].title) + '</h1><p style="margin:0 0 18px;font-size:16px;line-height:1.5;color:#3A4470">' + esc(list[0].body) + "</p>"
    : '<h1 style="margin:0 0 12px;font-size:21px;line-height:1.3;color:#141C5E">' + esc(subject.replace(" from English Achievers", "")) + "</h1>" +
      list.slice(0, 15).map(x => '<div style="border-top:1px solid #E1E6F6;padding:11px 0"><b style="display:block;font-size:15.5px;color:#141C5E">' + esc(x.title) + '</b><span style="font-size:15px;line-height:1.45;color:#3A4470">' + esc(x.body) + "</span></div>").join("") +
      (list.length > 15 ? '<p style="font-size:14px;color:#56608A">and ' + (list.length - 15) + " more</p>" : "") + '<div style="height:10px"></div>';
  const html = '<!doctype html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"></head><body style="margin:0;padding:0;background:#EEF1F9">' +
    '<div style="display:none;max-height:0;overflow:hidden">' + esc(one ? list[0].body : list.map(x => x.title).join(", ")) + "</div>" +
    '<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#EEF1F9"><tr><td align="center" style="padding:18px 10px">' +
    '<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:520px;background:#fff;border-radius:16px;overflow:hidden;font-family:Arial,Helvetica,sans-serif">' +
    '<tr><td align="center" style="padding:16px;border-bottom:3px solid #C41E30"><img src="' + site + 'icons/logo-full.png" alt="English Achievers" height="58" style="height:58px;display:block;border:0;font-size:20px;font-weight:bold;color:#141C5E"></td></tr>' +
    '<tr><td style="padding:22px 20px">' + rows + '<a href="' + esc(link) + '" style="display:block;background:#2B3190;color:#fff;text-decoration:none;text-align:center;font-weight:bold;font-size:16px;padding:14px;border-radius:12px">Open the app</a></td></tr>' +
    '<tr><td align="center" style="background:#F1F4FC;color:#56608A;font-size:12.5px;line-height:1.6;padding:14px 16px">' + FOOT.map(esc).join("<br>") +
    (stop ? '<br><a href="' + esc(stop) + '" style="color:#56608A">Stop these emails</a>' : "") + "</td></tr></table></td></tr></table></body></html>";
  const text = list.map(x => x.title + (x.body ? "\n" + x.body : "")).join("\n\n") + "\n\nOpen the app: " + link + "\n\n" + FOOT.join("\n") + (stop ? "\nTo stop these emails, reply with: Stop emails " + uid : "");
  return { subject: subject.slice(0, 150), html, text, ...(stop ? { list: { unsubscribe: { url: stop, comment: "Stop these emails" } } } : {}) };
}
export const transport = () => nodemailer.createTransport({ host: HOST, port: 465, secure: true, pool: true, maxConnections: 2,
  auth: { user: MAIL_USER, pass: process.env.MAIL_PASSWORD }, connectionTimeout: 20000, greetingTimeout: 20000, socketTimeout: 40000 });
export const FROM = { name: "English Achievers", address: MAIL_USER };

// ---------- "Stop emails <uid>" mails → mailState/{uid}.off
async function inbox() {
  const { ImapFlow } = await import("imapflow");
  const box = new ImapFlow({ host: HOST, port: 993, secure: true, auth: { user: MAIL_USER, pass: process.env.MAIL_PASSWORD }, logger: false });
  box.on("error", () => {});
  await box.connect();
  return box;
}
export async function stopCheck() {       // for mail-test.mjs
  const box = await inbox();
  let n = 0;
  try {
    const i = await box.mailboxOpen("INBOX", { readOnly: true });
    if (i.exists) for await (const m of box.fetch("1:*", { envelope: true }, { uid: true })) if (m.uid && m.envelope) n++;
  } finally { await box.logout().catch(() => {}); }
  return n;
}
async function readStops(db) {
  const box = await inbox();
  try {
    const ref = db.collection("mailState").doc("_stop");
    const st = (await ref.get()).data() || {};
    const info = await box.mailboxOpen("INBOX", { readOnly: true });
    const same = String(st.validity || "") === String(info.uidValidity);
    const from = same ? (st.last || 0) + 1 : 1;
    let last = same ? st.last || 0 : 0;
    if (info.exists) for await (const m of box.fetch(from + ":*", { envelope: true }, { uid: true })) {
      if (m.uid < from) continue;
      last = Math.max(last, m.uid);
      const hit = String(m.envelope.subject || "").match(/Stop emails ([A-Za-z0-9]{10,64})\s*$/);
      if (hit) await db.collection("mailState").doc(hit[1]).set({ off: true }, { merge: true });
    }
    await ref.set({ last, validity: String(info.uidValidity) });
  } finally { await box.logout().catch(() => {}); }
}

// ---------- main part
export async function sendMails({ db, auth, now, Timestamp, site, log }) {
  if (!process.env.MAIL_PASSWORD) return;
  const ms = v => !v ? 0 : typeof v.toMillis === "function" ? v.toMillis() : Number(v) || 0;
  const S = db.collection("mailState"), N = db.collection("notifications");
  if (new Date(now).getUTCMinutes() < 10) await readStops(db).catch(e => console.error("mail stops:", e.message));

  const all = (await N.where("mail", "==", true).limit(500).get()).docs.map(d => ({ id: d.id, ...d.data() }));
  if (!all.length) return;
  const done = async l => { for (let i = 0; i < l.length; i += 400) { const w = db.batch(); l.slice(i, i + 400).forEach(n => w.update(N.doc(n.id), { mail: false })); await w.commit(); } };

  const hourId = Math.floor(now / 36e5);
  const hr = (await S.doc("_hour").get()).data() || {};
  let used = hr.hour === hourId ? hr.n || 0 : 0, mailed = 0;
  const why = {};                                         // for the log: numbers only, no names
  const T = transport();
  const post = async (to, m) => {
    used++;                                               // counted before, so a failed one counts too
    await S.doc("_hour").set({ hour: hourId, n: used });
    await T.sendMail({ from: FROM, to, ...m });
    mailed++;
  };
  try {
    // 1. problems of the app itself: one email to the developer
    const sys = all.filter(n => SYSTEM.test(n.id));
    if (sys.length) {
      const once = [...new Map(sys.map(n => [n.title + "|" + n.body, n])).values()];
      if (!process.env.ALERT_EMAIL) await done(sys);
      else if (used < PER_HOUR) { await post(process.env.ALERT_EMAIL.trim(), build(once, site, "")); await done(sys); }
    }

    // 2. people
    const h = new Date(now + 6 * 36e5).getUTCHours(), night = h >= 23 || h < 7;
    const skip = [], by = {};
    all.filter(n => !SYSTEM.test(n.id)).forEach(n => {
      if (n.read || now - ms(n.createdAt) > 24 * 36e5) skip.push(n);
      else (by[n.uid] = by[n.uid] || []).push(n);
    });
    if (skip.length) why["already read or old"] = skip.length;
    await done(skip);
    if (night) { why["waiting for the morning"] = Object.keys(by).length; return; }
    const order = Object.entries(by).sort((a, b) => Math.min(...a[1].map(n => ms(n.createdAt))) - Math.min(...b[1].map(n => ms(n.createdAt))));
    let failed = 0;
    for (const [uid, items] of order) {
      if (used >= PER_HOUR) { log("email: the rest waits for the next hour"); break; }
      const [st, pr] = await Promise.all([S.doc(uid).get(), db.collection("users").doc(uid).get()]);
      const s = st.data() || {}, u = pr.data();
      const acc = u && !s.off ? await auth.getUser(uid).catch(() => null) : null;
      const student = u && u.role === "student";
      if (!acc || !acc.email || acc.disabled || (student && (!acc.emailVerified || u.status !== "active"))) {
        const r = !u ? "no profile" : s.off ? "stopped by the person" : !acc || !acc.email ? "no email" : acc.disabled || u.status !== "active" ? "account not active" : "email not verified";
        why[r] = (why[r] || 0) + 1;
        await done(items);
        continue;
      }
      const urgent = items.some(n => n.kind === "cancel" || /^chg_/.test(n.id));
      if (!urgent && now - ms(s.lastAt) < (student ? 30 : 120) * 6e4) { why["waiting, mailed a short time ago"] = (why["waiting, mailed a short time ago"] || 0) + 1; continue; }      // together with the next ones
      items.sort((a, b) => ms(a.createdAt) - ms(b.createdAt));
      try { await post(acc.email, build(items, site, uid)); failed = 0; }
      catch (e) {
        console.error("email:", e.responseCode || e.code || "error");                  // never the address
        if (!(e.responseCode >= 500 && e.responseCode < 600 && e.command === "RCPT TO")) {
          if (++failed >= 3) break;                       // the mail server has a problem: try again next run
          continue;
        }
      }
      await done(items);
      await S.doc(uid).set({ lastAt: Timestamp.fromMillis(now) }, { merge: true });
    }
  } finally {
    T.close();
    log("email:", mailed, "sent" + Object.entries(why).map(([k, n]) => ", " + n + " " + k).join(""));
  }
}
