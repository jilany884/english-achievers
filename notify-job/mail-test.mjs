// One test email to ALERT_EMAIL (Actions > Email test > Run workflow)
import { build, transport, FROM, stopCheck } from "./mail.mjs";
const site = "https://app.englishachievers.com/";
if (!process.env.MAIL_PASSWORD || !process.env.ALERT_EMAIL) { console.error("Secret missing:", process.env.MAIL_PASSWORD ? "ALERT_EMAIL" : "MAIL_PASSWORD"); process.exit(1); }
const T = transport();
try {
  const to = process.env.ALERT_EMAIL.trim();
  await T.sendMail({ from: FROM, to, ...build([{ title: "Your teacher checked your writing", body: "This is a test. Public transport, Task 2. Your band is 6.5.", page: "results" }], site, "") });
  await T.sendMail({ from: FROM, to, ...build([
    { title: "New student: Sadia Rahman", body: "This is a test. Waiting for your approval." },
    { title: "Question from Fahim", body: "Can I write numbers as words?" },
    { title: "Sakib sent homework", body: "Essay: living in a big city" }], site, "") });
  console.log("2 test emails were accepted by the mail server");
} catch (e) { console.error("NOT SENT:", e.code, e.responseCode || "", e.command || ""); process.exitCode = 1; }
T.close();
try { console.log("inbox can be read, letters:", await stopCheck()); } catch (e) { console.error("INBOX:", e.code || e.message); process.exitCode = 1; }
