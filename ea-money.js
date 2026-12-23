// =====================================================
// ENGLISH ACHIEVERS – INCOME AND EXPENSES
//   adminExpenses   Admin: fees collected, expenses, what is left, per month
//   staffExpenses   Office staff with the Payments job: add one, see own ones only
// Optional: on or off in ea-features.js
// Data: expenses/{id} = { amount, kind, date, note, by, byName, createdAt }
//         never changed: a wrong one is deleted (Admin only) and added again
// Fees come from "payments" (the same way as the Payments page counts a month).
// =====================================================
import { FEATURES } from "./ea-features.js";
import { auth, db, doc, getDoc, setDoc, deleteDoc, collection, getDocs, query, where, onAuthStateChanged, serverTimestamp, logActivity } from "./firebase.js";
import { icon } from "./theme.js";
import * as U from "./ea-ui.js";

let me = null;
const rows = s => { const a = []; s.forEach(d => a.push({ ...d.data(), id: d.id })); return a; };
const KINDS = [["pay", "Teacher pay"], ["rent", "Rent"], ["bills", "Bills"], ["print", "Printing"], ["ads", "Marketing"], ["other", "Other"]];
const kindName = k => (KINDS.find(x => x[0] === k) || KINDS[5])[1];
const problem = e => /permission/i.test(e.message) ? "This is not allowed. The new Firebase rules may not be published yet." : "Something went wrong: " + e.message;
const monthOf = p => /^\d{4}-\d{2}/.test(p.paidOn || "") ? p.paidOn.slice(0, 7) : U.ms(p.createdAt) ? U.ymd(new Date(U.ms(p.createdAt))).slice(0, 7) : "";
const monthName = (m, y) => new Date(m + "-15T00:00").toLocaleDateString("en-GB", y ? { month: "long", year: "numeric" } : { month: "long" });
const sum = l => l.reduce((n, x) => n + (Number(x.amount) || 0), 0);
function css() {
  U.css();
  if (U.$("mnCss")) return;
  const s = document.createElement("style");
  s.id = "mnCss";
  s.textContent = `
.mn-hero{background:linear-gradient(140deg,#141C5E,#2B3190);color:#fff;border-radius:28px;padding:22px 20px}
.mn-hero span{display:block;color:#D3D9FB;font-size:14.5px}
.mn-hero > b{display:block;font-size:clamp(32px,11vw,44px);line-height:1.2;overflow-wrap:anywhere}
.mn-hero > div{display:grid;grid-template-columns:1fr 1fr;gap:12px;margin-top:14px}
.mn-hero > div b{display:block;font-size:20px}
.mn-k + .mn-k{margin-top:14px}
.mn-k > div{display:flex;justify-content:space-between;gap:10px;margin-bottom:6px}
.mn-k > i{display:block;height:12px;border-radius:6px;background:var(--trk);overflow:hidden}
.mn-k > i > i{display:block;height:100%;border-radius:6px;background:var(--blue)}
.mn-a{flex:none;font-size:15.5px}
#contentSection .ux .mn-x{flex:none;width:44px;height:44px;border:0;background:none;color:var(--mut);display:grid;place-items:center;padding:0;margin-right:-8px}
`;
  document.head.appendChild(s);
}
const label = d => { const n = -U.daysTo(d); return n === 0 ? "Today" : n === 1 ? "Yesterday" : U.shortDay(d); };

// ---------- the form (Admin and Office)
function form(root, end) {
  const add = root.parentElement.querySelector(".ea-aact");      // the Add button of the page
  if (add) add.style.display = "none";
  const done = x => { if (add) add.style.display = ""; end(x); };
  root.innerHTML = "";
  const c = U.card(root);
  const amount = U.field(c, "Amount", "number", "", { min: 1, step: "any", inputMode: "decimal", placeholder: "৳" });
  let kind = "";
  U.add(U.add(c, "div", null, "ux-f"), "b", "For").parentElement.style.marginBottom = "0";
  U.chips(c, KINDS, kind, k => { kind = k; }, "wrap").style.marginBottom = "14px";
  const date = U.field(c, "Date", "date", U.today(), { max: U.today() });
  const note = U.field(c, "Note", "text", "", { maxLength: 150, placeholder: "For example: electricity bill, November", autocomplete: "off" });
  const msg = U.add(c, "p", "", "ux-msg");
  msg.hidden = true;
  const b = U.add(c, "div", null, "ah-bts");
  U.btn(b, "Cancel", () => done());
  U.btn(b, "Save", async x => {
    const n = Math.round(Number(amount.value) * 100) / 100;
    const bad = !(n > 0) ? "Write the amount first." : n > 1e7 ? "This amount is too big." : !kind ? "Choose what it was for." : !date.value || date.value > U.today() ? "Choose the date it was paid." : "";
    msg.hidden = !bad;
    msg.textContent = bad;
    if (bad) return;
    x.disabled = true;
    const id = date.value + "_" + Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
    const d = { amount: n, kind, date: date.value, note: U.clean(note.value, 150), by: me.uid, byName: U.clean(me.name || "Office", 60), createdAt: serverTimestamp() };
    try {
      await setDoc(doc(db, "expenses", id), d);
      if (me.role === "admin") logActivity("payments", "Added expense " + U.money(n) + " for " + kindName(kind), { collection: "expenses", docId: id });
      done({ ...d, id, createdAt: Date.now() });
    } catch (e) { msg.hidden = false; msg.textContent = problem(e); x.disabled = false; }
  }, true);
  if (me.role !== "admin") U.add(root, "p", "You see only what you added. The Admin sees everything.", "ux-note");
  amount.focus();
}
function items(root, l, onDelete) {
  const c = U.list(root);
  if (!l.length) U.empty(c, "No expense yet.");
  let all = false;
  const draw = () => {
    c.innerHTML = "";
    if (!l.length) U.empty(c, "No expense yet.");
    (all ? l : l.slice(0, 15)).forEach(x => {
      const r = U.row(c, { icon: "receipt", tone: "red", title: x.note || kindName(x.kind), lines: [label(x.date) + (x.note ? ", " + kindName(x.kind) : "") + (onDelete && x.by !== me.uid ? ", added by " + (x.byName || "Office") : "")] });
      U.add(r, "b", U.money(x.amount), "mn-a");
      if (!onDelete) return;
      const d = U.add(r, "button", null, "mn-x");
      d.type = "button";
      d.setAttribute("aria-label", "Delete " + (x.note || kindName(x.kind)));
      d.innerHTML = icon("trash", 18);
      d.addEventListener("click", () => onDelete(x));
    });
    if (!all && l.length > 15) U.btn(U.add(c, "div", null, "ah-bts"), "Show all " + l.length, () => { all = true; draw(); });
  };
  draw();
}
const newest = (a, b) => b.date.localeCompare(a.date) || U.ms(b.createdAt) - U.ms(a.createdAt);

// ---------- Admin
let month = "";
async function openAdmin() {
  css();
  let D = null;
  const root = U.page("Income and expenses", { label: "Add", onClick: () => { if (D) form(root, x => { if (x) { D.ex.push(x); month = x.date.slice(0, 7); } draw(); }); } });
  U.empty(U.card(root), "Loading…");
  try {
    const [ex, pay] = (await Promise.all([getDocs(collection(db, "expenses")), getDocs(collection(db, "payments"))])).map(rows);
    D = { ex, pay };
  } catch (e) { if (U.showing(root)) { root.innerHTML = ""; U.empty(U.card(root), problem(e)); } return; }
  const now = U.today().slice(0, 7);
  month = now;
  function draw() {
    if (!U.showing(root)) return;
    root.innerHTML = "";
    const months = [...new Set([now, ...D.ex.map(x => x.date.slice(0, 7)), ...D.pay.map(monthOf)])].filter(Boolean).sort().reverse().slice(0, 12);
    if (!months.includes(month)) month = now;
    U.chips(root, months.map(m => [m, monthName(m, m.slice(0, 4) !== now.slice(0, 4))]), month, k => { month = k; draw(); });
    const l = D.ex.filter(x => x.date.slice(0, 7) === month).sort(newest), fees = sum(D.pay.filter(p => monthOf(p) === month)), spent = sum(l), left = fees - spent;
    const h = U.add(root, "div", null, "mn-hero");
    h.setAttribute("data-ea-nodark", "");
    U.add(h, "span", left < 0 ? "Spent more than collected" : "Left after expenses");
    U.add(h, "b", U.money(Math.abs(left)));
    const g = U.add(h, "div");
    [["Fees collected", fees], ["Expenses", spent]].forEach(([t, n]) => { const d = U.add(g, "div"); U.add(d, "span", t); U.add(d, "b", U.money(n)); });
    if (l.length) {
      U.h(root, "Where the money went");
      const c = U.card(root);
      const by = KINDS.map(([k, t]) => [t, sum(l.filter(x => (KINDS.some(y => y[0] === x.kind) ? x.kind : "other") === k))]).filter(x => x[1]).sort((a, b) => b[1] - a[1]);
      by.forEach(([t, n]) => {
        const r = U.add(c, "div", null, "mn-k"), top = U.add(r, "div");
        U.add(top, "span", t);
        U.add(top, "b", U.money(n));
        U.add(U.add(r, "i"), "i").style.width = Math.max(2, Math.round(n / by[0][1] * 100)) + "%";
      });
    }
    U.h(root, "Expenses in " + monthName(month));
    items(root, l, async x => {
      if (!(await eaConfirm("Delete this expense?\n" + (x.note || kindName(x.kind)) + ", " + U.money(x.amount)))) return;
      try {
        await deleteDoc(doc(db, "expenses", x.id));
        D.ex.splice(D.ex.indexOf(x), 1);
        logActivity("payments", "Deleted expense " + U.money(x.amount) + " for " + kindName(x.kind), { collection: "expenses", docId: x.id });
        draw();
      } catch (e) { alert(problem(e)); }
    });
  }
  draw();
}

// ---------- Office staff
async function openStaff() {
  css();
  let l = null;
  const root = U.page("Expenses", { label: "Add", onClick: () => { if (l) form(root, x => { if (x) l.push(x); draw(); }); } });
  U.empty(U.card(root), "Loading…");
  try { l = rows(await getDocs(query(collection(db, "expenses"), where("by", "==", me.uid)))); }
  catch (e) { if (U.showing(root)) { root.innerHTML = ""; U.empty(U.card(root), problem(e)); } return; }
  function draw() {
    if (!U.showing(root)) return;
    root.innerHTML = "";
    U.h(root, "Added by me");
    items(root, l.slice().sort(newest));
    U.add(root, "p", "To correct a mistake, ask the Admin to delete it, then add it again.", "ux-note");
  }
  draw();
}

// ---------- start
onAuthStateChanged(auth, async u => {
  me = null;
  if (!u) return;
  try {
    const s = await getDoc(doc(db, "users", u.uid));
    if (s.exists() && s.data().status === "active") me = { ...s.data(), uid: u.uid };
  } catch (e) { console.error("Income and expenses:", e); }
});
if (FEATURES.expenses) U.tile(document.querySelector('#adminDashboard [data-page="adminHolidays"]')?.parentElement, "adminExpenses", "Income & expenses");
window.addEventListener("click", e => {
  const b = FEATURES.expenses && me && e.target.closest && e.target.closest("[data-page]");
  const f = b && (me.role === "admin" && b.dataset.page === "adminExpenses" ? openAdmin
    : me.role === "staff" && (me.permissions || []).includes("payments") && b.dataset.page === "staffExpenses" ? openStaff : null);
  if (!f) return;
  e.preventDefault();
  e.stopImmediatePropagation();
  f().catch(x => console.error("Income and expenses:", x));
}, true);
