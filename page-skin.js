// =====================================================
// PAGE SKIN
// The older pages (assignments, submissions, progress,
// results …) were written with plain inline styles. This
// gives them the same modern look as the new pages,
// without changing how they work:
//   - page title + subtitle with the Refresh button beside it
//   - filters (Batch / Status) side by side
//   - "Students: 2 | Assignments: 1" lines become small stat chips
//   - cards, inputs, labels and buttons in the app style
//   - student cards get a round letter avatar
// Only elements WITHOUT a class are touched, so the new
// modules (which all use classes) are left alone.
// =====================================================

const CSS = `
#pageContent .ea-phead{display:flex;align-items:flex-start;gap:12px;margin:2px 0 18px}
#pageContent .ea-phead-t{flex:1;min-width:0}
#pageContent .ea-phead h2{margin:0!important;font-size:24px;line-height:1.2;color:#10173A;letter-spacing:-.2px}
#pageContent .ea-phead p{margin:6px 0 0!important;color:#5A6482!important;font-size:13.5px;line-height:1.45}
#pageContent .ea-refresh{flex:none;display:inline-flex!important;align-items:center;justify-content:center;gap:6px;width:auto!important;
  min-height:0!important;margin:0!important;padding:9px 12px!important;border-radius:12px!important;border:1px solid #E5E8F2!important;
  background:#fff!important;color:#283593!important;font-size:13px!important;font-weight:700;box-shadow:0 2px 8px rgba(26,34,112,.06)!important;cursor:pointer}
#pageContent .ea-refresh svg{display:block}
#pageContent .ea-refresh:active{transform:scale(.97)}
#pageContent .ea-filters{display:grid;grid-template-columns:repeat(auto-fit,minmax(140px,1fr));gap:10px;margin:0 0 16px;
  padding:12px;background:#fff;border:1px solid #E5E8F2;border-radius:16px}
#pageContent .ea-fld label{display:block;margin:0 0 6px!important;font-size:12.5px!important;font-weight:800;letter-spacing:.6px;
  text-transform:uppercase;color:#5A6482!important}
#pageContent .ea-fld select{margin:0!important;height:44px;padding:0 12px!important;font-size:14px!important}
#pageContent .ea-count{margin:4px 2px 10px!important;font-size:13px!important;font-weight:800!important;color:#5A6482!important;
  letter-spacing:.4px;text-transform:uppercase}
#pageContent .ea-chips{display:grid;grid-template-columns:repeat(auto-fit,minmax(92px,1fr));gap:8px;margin:6px 0 14px!important;font-size:0!important}
#pageContent .ea-chips span{display:inline-flex;flex-direction:column;min-width:86px;padding:10px 14px;border-radius:14px;
  background:#fff;border:1px solid #E5E8F2;box-shadow:0 2px 8px rgba(26,34,112,.05)}
#pageContent .ea-chips b{font-size:20px;color:#283593;line-height:1.1}
#pageContent .ea-chips small{font-size:12px;font-weight:700;color:#5A6482;margin-top:2px;text-transform:uppercase;letter-spacing:.4px}
#pageContent .ea-card .ea-chips{display:flex;flex-wrap:wrap;margin:8px 0!important;gap:6px}
#pageContent .ea-card .ea-chips span{flex-direction:row;align-items:baseline;gap:5px;min-width:0;padding:5px 10px;border-radius:999px;
  background:#F5F6FB;border:0;box-shadow:none}
#pageContent .ea-card .ea-chips b{font-size:13px;order:2}
#pageContent .ea-card .ea-chips small{font-size:12.5px;margin:0;text-transform:none;letter-spacing:0;order:1}
#pageContent .ea-card{background:#fff!important;border:1px solid #E5E8F2!important;border-radius:18px!important;
  box-shadow:0 6px 18px rgba(26,34,112,.06)!important;padding:16px!important}
#pageContent .ea-card h3,#pageContent .ea-card h4{color:#10173A}
#pageContent .ea-who{display:flex;align-items:center;gap:12px;margin:0 0 8px}
#pageContent .ea-who-t{min-width:0;flex:1}
#pageContent .ea-who-t > *{margin:0!important;overflow:hidden;text-overflow:ellipsis}
#pageContent .ea-who-t > :first-child{font-size:17px!important;font-weight:800;color:#10173A!important;line-height:1.25}
#pageContent .ea-who-t > :nth-child(2){font-size:12.5px!important;color:#5A6482!important}
#pageContent .ea-av2{width:42px;height:42px;flex:none;border-radius:50%;display:grid;place-items:center;color:#fff;font-weight:800;font-size:17px}
#pageContent label:not([class]){font-size:13px;font-weight:700;color:#3A4560}
#pageContent input:not([class]):not([type=checkbox]):not([type=radio]):not([type=file]):not([type=range]),
#pageContent select:not([class]),
#pageContent textarea:not([class]){border:1.5px solid #E3E7F1!important;border-radius:12px!important;background:#F8F9FD!important;
  color:#10173A!important;font-size:15px;outline:none;transition:border-color .15s,box-shadow .15s,background .15s}
#pageContent input:not([class]):not([type=checkbox]):not([type=radio]):not([type=file]):not([type=range]),
#pageContent select:not([class]){min-height:48px}
#pageContent input:not([class]):focus,#pageContent select:not([class]):focus,#pageContent textarea:not([class]):focus{
  border-color:#283593!important;background:#fff!important;box-shadow:0 0 0 4px rgba(40,53,147,.12)}
#pageContent input[type=file]:not([class]){border:1.5px dashed #C9CFE3!important;border-radius:12px!important;background:#F8F9FD!important;
  padding:12px!important;font-size:13px;color:#5A6482}
#pageContent input[type=file]::file-selector-button{border:0;border-radius:10px;background:#283593;color:#fff;font-weight:700;
  padding:9px 14px;margin-right:10px;cursor:pointer}
#pageContent form button[type=submit]:not([class]){border-radius:14px!important;min-height:50px;font-size:15px!important;
  background:linear-gradient(135deg,#283593,#3949AB)!important;box-shadow:0 8px 20px rgba(40,53,147,.25)}
#pageContent .ea-card button:not([class]){border-radius:12px!important;font-weight:700}
html.ea-dark #pageContent input:not([class]):not([type=checkbox]):not([type=radio]):not([type=file]):not([type=range]),
html.ea-dark #pageContent select:not([class]),
html.ea-dark #pageContent textarea:not([class]){background:#141936!important;border-color:#2A3158!important;color:#EEF0FA!important;
  -webkit-text-fill-color:#EEF0FA!important;color-scheme:dark}
html.ea-dark #pageContent input:not([class]):focus,html.ea-dark #pageContent select:not([class]):focus,
html.ea-dark #pageContent textarea:not([class]):focus{background:#1B2150!important;border-color:#7C8BFF!important}
html.ea-dark #pageContent input::placeholder,html.ea-dark #pageContent textarea::placeholder{color:#8A93C0!important;-webkit-text-fill-color:#8A93C0!important;opacity:1}
html.ea-dark #pageContent label:not([class]){color:#AEB6DA}
`;

function injectCss() {
  if (document.getElementById("eaSkinCss")) return;
  const s = document.createElement("style");
  s.id = "eaSkinCss";
  s.textContent = CSS;
  document.head.appendChild(s);
}

const REFRESH_SVG = '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M21 12a9 9 0 1 1-2.6-6.4"/><path d="M21 4v5h-5"/></svg>';
const AV = ["#283593", "#C8102E", "#1A2270", "#3949AB", "#A30D25", "#4A57C9"];
const plain = el => el && !el.getAttribute("class");

// 1. Title, subtitle and Refresh in one header row
function header(root) {
  const h2 = root.querySelector("h2:not([class])");
  if (!h2 || h2.closest(".ea-phead") || h2.closest(".ea-card")) return;
  const parent = h2.parentElement;
  for (let el = parent; el && el !== root; el = el.parentElement) if (el.getAttribute("class")) return;   // a new-style page
  const head = document.createElement("div");
  head.className = "ea-phead";
  const t = document.createElement("div");
  t.className = "ea-phead-t";
  h2.before(head);
  head.appendChild(t);
  t.appendChild(h2);
  const p = head.nextElementSibling;
  if (p && p.tagName === "P" && plain(p) && p.textContent.trim().length < 220) t.appendChild(p);
  // the first Refresh button of the page
  const r = [...parent.querySelectorAll("button")].find(b => !b.closest(".ea-card") && b.offsetParent && /^\s*[↻⟳🔄]/.test(b.textContent));
  if (r && !r.closest("form")) {
    const label = r.textContent.replace(/^[\s↻⟳🔄]+/, "").trim();
    r.classList.add("ea-refresh");
    r.setAttribute("aria-label", label || "Refresh");
    r.title = label || "Refresh";
    r.innerHTML = REFRESH_SVG + "<span>Refresh</span>";
    head.appendChild(r);
  }
}

// 2. Filters (label + select pairs outside a form) side by side
function filters(root) {
  root.querySelectorAll("select:not([class])").forEach(sel => {
    if (sel.closest("form") || sel.closest(".ea-fld") || sel.closest(".ea-card")) return;
    const lab = sel.previousElementSibling;
    if (!lab || lab.tagName !== "LABEL") return;
    const fld = document.createElement("div");
    fld.className = "ea-fld";
    lab.before(fld);
    fld.appendChild(lab);
    fld.appendChild(sel);
    const prev = fld.previousElementSibling;
    if (prev && prev.classList.contains("ea-filters")) prev.appendChild(fld);
    else {
      const box = document.createElement("div");
      box.className = "ea-filters";
      fld.before(box);
      box.appendChild(fld);
    }
  });
}

// 3. "A: 1 | B: 2" → chips · "Showing 3 …" / "Total …: 3" → small counter
const PAIRS = /^\s*[^|:]{1,30}:\s*[^|]{1,30}(\s*\|\s*[^|:]{1,30}:\s*[^|]{1,30})+\s*$/;
function textBits(root) {
  root.querySelectorAll("p:not([class]), div:not([class]), h3:not([class]), h4:not([class]), strong:not([class]), b:not([class])").forEach(el => {
    if (el.children.length) return;
    const txt = el.textContent.trim();
    if (!txt) return;
    // A clock time such as "12:33:39 AM" or "0:09" is not a "Label: value" pair
    const clockFirst = txt.split("|").some(part => /^[^:]*\d:\d/.test(part));
    if (PAIRS.test(txt) && !clockFirst) {
      el.dataset.eaSkin = "1";
      el.classList.add("ea-chips");
      el.textContent = "";
      txt.split("|").forEach(part => {
        const i = part.indexOf(":");
        const s = document.createElement("span");
        const b = document.createElement("b");
        const sm = document.createElement("small");
        sm.textContent = part.slice(0, i).trim();
        b.textContent = part.slice(i + 1).trim();
        s.append(b, sm);
        el.appendChild(s);
      });
    } else if (/^(Showing \d+|Total [a-z ]+: \d+)/i.test(txt) && txt.length < 60 && !el.closest(".ea-card")) {
      el.dataset.eaSkin = "1";
      el.classList.add("ea-count");
    }
  });
}

// 4. Bordered boxes → cards; a name followed by an e-mail → avatar row
function cards(root) {
  root.querySelectorAll("div:not([class])").forEach(el => {
    if (el.dataset.eaCard) return;
    const cs = getComputedStyle(el);
    if (parseFloat(cs.borderTopWidth) < 1 || parseFloat(cs.borderTopLeftRadius) < 6) return;
    if (el.offsetWidth < 200) return;
    el.dataset.eaCard = "1";
    el.classList.add("ea-card");
    const kids = [...el.children];
    const name = kids[0], mail = kids[1];
    if (name && mail && /@/.test(mail.textContent) && mail.textContent.trim().length < 80 && name.textContent.trim().length < 60 && !name.children.length) {
      const row = document.createElement("div");
      row.className = "ea-who";
      const n = name.textContent.trim();
      const av = document.createElement("div");
      av.className = "ea-av2";
      av.textContent = (n.charAt(0) || "?").toUpperCase();
      av.style.background = AV[n.charCodeAt(0) % AV.length];
      const t = document.createElement("div");
      t.className = "ea-who-t";
      name.before(row);
      row.append(av, t);
      t.append(name, mail);
    }
  });
}

function skin() {
  const root = document.getElementById("pageContent");
  if (!root || !root.firstElementChild) return;
  injectCss();
  try { header(root); filters(root); textBits(root); cards(root); } catch (e) { console.error("Page skin:", e); }
}

let queued = false;
const obs = new MutationObserver(() => {
  if (queued) return;
  queued = true;
  requestAnimationFrame(() => { queued = false; obs.disconnect(); skin(); watch(); });
});
function watch() {
  const root = document.getElementById("pageContent");
  if (root) obs.observe(root, { childList: true, subtree: true, characterData: true });
  else setTimeout(watch, 500);
}
watch();
