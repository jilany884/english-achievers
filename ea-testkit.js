// =====================================================
// ENGLISH ACHIEVERS – TEST TOOLS (Reading, Listening, Mock Test)
// Like the computer IELTS:
//   - "All questions" sheet: numbers 1–40, answered / not yet /
//     marked "Review later"; tap a number to go to that question
//   - a "Review later" flag on every question
//   - Reading: highlight words in the passage (yellow)
//   - a notice when 10 and 5 minutes are left (all timed tests)
// Flags and highlights stay only on this phone and only for this
// test; they are removed when the test is handed in. They never
// change the answers or the score.
// =====================================================
(function () {
  "use strict";

  const store = {
    get(k) { try { return localStorage.getItem(k); } catch (e) { return null; } },
    set(k, v) { try { localStorage.setItem(k, v); } catch (e) { /* full or blocked */ } },
    del(k) { try { localStorage.removeItem(k); } catch (e) { /* blocked */ } }
  };

  function css() {
    if (document.getElementById("eaKitCss")) return;
    const s = document.createElement("style");
    s.id = "eaKitCss";
    s.textContent = `
.ea-flag{float:right;margin:0 0 6px 8px;display:inline-flex;align-items:center;gap:4px;
  padding:4px 9px;border-radius:14px;font-size:12px;font-weight:bold;line-height:1.3;
  background:#F1F2F7;color:#5D667A;border:1px solid #E1E4EE;cursor:pointer;white-space:nowrap}
.ea-flag.on{background:#FDE8EB;color:#C8102E;border-color:#F3C4CC}
.ea-cell-ans:focus{border-color:#283593 !important;box-shadow:0 0 0 3px rgba(40,53,147,.15)}
html.ea-dark .ea-cell-ans{background:#1B2133 !important;color:#AFC4FF !important;border-color:#3A4466 !important}
.ea-flag.ea-flag-mini{float:none;margin:0 0 0 2px;padding:0;width:26px;height:26px;justify-content:center;
  border-radius:50%;font-size:14px;vertical-align:middle}
.ea-flagged{box-shadow:inset 3px 0 0 #C8102E;padding-left:8px !important;margin-left:-8px}
.ea-qflash{animation:eaQFlash 1.4s ease-out}
@keyframes eaQFlash{0%{background:#FFF3C4}100%{background:transparent}}
.ea-allq{display:inline-flex;align-items:center;gap:6px;background:#FFFFFF14;
  border:1px solid #FFFFFF33;border-radius:16px;padding:5px 10px;color:inherit;cursor:pointer}
.ea-qgrid-shade{position:fixed;inset:0;z-index:10040;background:rgba(10,14,35,.45);
  display:flex;align-items:flex-end;justify-content:center}
.ea-qgrid{width:100%;max-width:560px;max-height:82vh;overflow:auto;background:#fff;color:#10173A;
  border-radius:20px 20px 0 0;padding:12px 16px calc(18px + env(safe-area-inset-bottom));
  box-shadow:0 -8px 30px rgba(0,0,0,.2);animation:eaQUp .2s ease-out}
@keyframes eaQUp{from{transform:translateY(30px);opacity:.4}to{transform:none;opacity:1}}
.ea-qgrid .grab{width:40px;height:4px;border-radius:2px;background:#D5D9E6;margin:0 auto 8px}
.ea-qgrid .head{display:flex;justify-content:space-between;align-items:baseline;gap:10px}
.ea-qgrid .head b{font-size:16px}
.ea-qgrid .head span{font-size:12px;font-weight:bold;color:#C8102E}
.ea-qgrid .sub{font-size:12px;color:#65718A;margin:2px 0 4px}
.ea-qgrid .part{font-size:12px;font-weight:bold;color:#65718A;margin:10px 0 4px}
.ea-qgrid .cells{display:flex;flex-wrap:wrap;gap:7px}
.ea-qgrid .cells button{position:relative;width:34px;height:34px;border-radius:9px;font-size:13px;
  font-weight:bold;background:#fff;color:#5D667A;border:2px solid #D5D9E6;padding:0;cursor:pointer}
.ea-qgrid .cells button.done{background:#1A2270;color:#fff;border-color:#1A2270}
.ea-qgrid .cells button.flag{background:#fff;color:#C8102E;border-color:#C8102E}
.ea-qgrid .cells button.flag::after{content:"⚑";position:absolute;top:-8px;right:-6px;font-size:11px;color:#C8102E}
.ea-qgrid .cells button.now{box-shadow:0 0 0 3px #F5C46B}
.ea-qgrid .key{font-size:12px;color:#5D667A;margin-top:12px;display:flex;flex-wrap:wrap;gap:12px}
.ea-qgrid .key i{display:inline-block;width:11px;height:11px;border-radius:3px;vertical-align:-1px;margin-right:4px}
.ea-tnote{position:fixed;z-index:10030;top:calc(10px + env(safe-area-inset-top));left:12px;right:12px;
  max-width:520px;margin:0 auto;display:flex;align-items:center;gap:10px;background:#C8102E;color:#fff;
  border-radius:12px;padding:11px 12px;box-shadow:0 8px 22px rgba(200,16,46,.35);animation:eaTDown .25s ease-out}
.ea-tnote .ic{font-size:22px;line-height:1}
.ea-tnote .tx{flex:1;min-width:0}
.ea-tnote .tx b{display:block;font-size:15px}
.ea-tnote .tx span{display:block;font-size:13px;color:#FFE1E6;margin-top:1px}
.ea-tnote button{background:transparent;border:0;color:#fff;font-weight:bold;font-size:14px;
  text-decoration:underline;padding:8px 4px;cursor:pointer}
@keyframes eaTDown{from{transform:translateY(-20px);opacity:0}to{transform:none;opacity:1}}
@media (prefers-reduced-motion:reduce){.ea-tnote{animation:none}}
mark.ea-hl{background:#FFE680;color:#111A30;border-radius:2px;padding:0;cursor:pointer}
.ea-hlpop{position:fixed;z-index:9500;display:none;background:#10173A;color:#fff;border-radius:10px;
  padding:4px;box-shadow:0 4px 14px rgba(0,0,0,.3);font-size:13px;font-weight:bold}
.ea-hlpop button{background:transparent;color:#fff;border:0;padding:8px 10px;font-weight:bold;font-size:13px;cursor:pointer}
.ea-hlpop button+button{border-left:1px solid #3A4466}
.ea-hlpop .dot{display:inline-block;width:10px;height:10px;border-radius:5px;background:#FFE680;margin-right:5px;vertical-align:-1px}
html.ea-dark .ea-flag{background:#232A40;color:#C9CEDB;border-color:#3A4466}
html.ea-dark .ea-flag.on{background:#3A1B24;color:#FF9AAA;border-color:#6A2A38}
html.ea-dark .ea-qgrid{background:#161C2E;color:#E6EAF3}
html.ea-dark .ea-qgrid .cells button{background:#161C2E;color:#C9CEDB;border-color:#3A4466}
html.ea-dark .ea-qgrid .cells button.done{background:#5B6BE0;border-color:#5B6BE0;color:#fff}
html.ea-dark .ea-qgrid .cells button.flag{background:#161C2E;color:#FF9AAA;border-color:#FF9AAA}
@media (prefers-reduced-motion: reduce){.ea-qflash,.ea-qgrid{animation:none}}
`;
    document.head.appendChild(s);
  }

  // opts: { key, total, labels: [{name, from, to}], isAnswered(i), go(i) }
  function create(opts) {
    css();
    const key = opts.key + "-flags";
    let flags = new Set();
    try { (JSON.parse(store.get(key) || "[]") || []).forEach(n => flags.add(Number(n))); } catch (e) { flags = new Set(); }
    const buttons = new Map();
    let last = 0;
    let onChange = null;

    const saveFlags = () => store.set(key, JSON.stringify([...flags]));

    function paint(i) {
      const b = buttons.get(i);
      if (!b || !b.isConnected) return;
      const on = flags.has(i);
      b.classList.toggle("on", on);
      b.textContent = (on ? "⚑" : "⚐") + (b.classList.contains("ea-flag-mini") ? "" : " Review later");
      b.title = on ? "Marked to review later" : "Review later";
      b.setAttribute("aria-pressed", on ? "true" : "false");
      const row = b.closest("[data-q]") || b.parentElement;
      if (row) row.classList.toggle("ea-flagged", on);
    }

    // mini: just the flag, for table cells where room is short
    function flagButton(i, mini) {
      const b = document.createElement("button");
      b.type = "button";
      b.className = "ea-flag" + (mini ? " ea-flag-mini" : "");
      b.setAttribute("aria-label", "Review question " + (i + 1) + " later");
      b.addEventListener("click", () => {
        if (flags.has(i)) flags.delete(i); else flags.add(i);
        saveFlags();
        last = i;
        paint(i);
        if (onChange) onChange();
      });
      buttons.set(i, b);
      setTimeout(() => paint(i), 0);
      return b;
    }

    function openGrid() {
      const old = document.querySelector(".ea-qgrid-shade");
      if (old) old.remove();
      const shade = document.createElement("div");
      shade.className = "ea-qgrid-shade";
      const box = document.createElement("div");
      box.className = "ea-qgrid";
      box.setAttribute("role", "dialog");
      box.setAttribute("aria-label", "All questions");
      shade.appendChild(box);

      let done = 0;
      for (let i = 0; i < opts.total; i++) if (opts.isAnswered(i)) done++;

      const el = (tag, cls, text, parent) => {
        const e = document.createElement(tag);
        if (cls) e.className = cls;
        if (text) e.textContent = text;
        (parent || box).appendChild(e);
        return e;
      };
      el("div", "grab");
      const head = el("div", "head");
      el("b", "", "All questions", head);
      if (flags.size) el("span", "", flags.size + " to review", head);
      el("div", "sub", done + " answered · " + (opts.total - done) + " not yet · tap a number to go there");

      const close = () => { shade.remove(); document.removeEventListener("keydown", esc); };
      const esc = e => { if (e.key === "Escape") close(); };
      document.addEventListener("keydown", esc);
      shade.addEventListener("click", e => { if (e.target === shade) close(); });

      const groups = opts.labels && opts.labels.length ? opts.labels : [{ name: "", from: 0, to: opts.total - 1 }];
      groups.forEach(g => {
        if (groups.length > 1 && g.name) el("div", "part", g.name);
        const cells = el("div", "cells");
        for (let i = g.from; i <= g.to; i++) {
          const b = el("button", "", String(i + 1), cells);
          b.type = "button";
          if (flags.has(i)) b.classList.add("flag");
          else if (opts.isAnswered(i)) b.classList.add("done");
          if (i === last) b.classList.add("now");
          b.setAttribute("aria-label", "Question " + (i + 1) +
            (opts.isAnswered(i) ? ", answered" : ", not answered") + (flags.has(i) ? ", review later" : ""));
          b.addEventListener("click", () => { close(); last = i; opts.go(i); });
        }
      });

      const k = el("div", "key");
      k.innerHTML = '<span><i style="background:#1A2270"></i>Answered</span>' +
        '<span><i style="border:2px solid #D5D9E6;width:7px;height:7px"></i>Not yet</span>' +
        '<span style="color:#C8102E">⚑ Review later</span>';

      document.body.appendChild(shade);
      const first = box.querySelector("button.now") || box.querySelector(".cells button");
      if (first) first.focus({ preventScroll: true });
    }

    // Scroll to a question after the page has been drawn
    function show(root, i) {
      requestAnimationFrame(() => {
        const row = root.querySelector('[data-q="' + i + '"]');
        if (!row) return;
        row.scrollIntoView({ behavior: "smooth", block: "center" });
        row.classList.remove("ea-qflash");
        void row.offsetWidth;
        row.classList.add("ea-qflash");
      });
    }

    return {
      flagButton,
      openGrid,
      show,
      count: () => flags.size,
      seen(i) { last = i; },
      onChange(fn) { onChange = fn; },
      clear() { flags.clear(); store.del(key); }
    };
  }

  // ---------- Reading: highlight words in the passage
  // key: where the marks are kept on this phone. Each paragraph that can
  // be marked has data-hl="<section>-<paragraph>".
  function highlighter(key) {
    css();
    const hkey = key + "-hl";
    let marks = {};
    try { marks = JSON.parse(store.get(hkey) || "{}") || {}; } catch (e) { marks = {}; }
    const save = () => store.set(hkey, JSON.stringify(marks));

    const pop = document.createElement("div");
    pop.className = "ea-hlpop";
    const bHi = document.createElement("button");
    bHi.type = "button";
    bHi.innerHTML = '<span class="dot"></span>Highlight';
    const bClr = document.createElement("button");
    bClr.type = "button";
    bClr.textContent = "✕ Clear";
    pop.append(bHi, bClr);
    document.body.appendChild(pop);
    // keep the selection when a button is pressed
    pop.addEventListener("mousedown", e => e.preventDefault());
    let pressing = false;  // a finger on the buttons: keep them while the phone clears the selection
    pop.addEventListener("pointerdown", e => { e.preventDefault(); pressing = true; });
    pop.addEventListener("touchstart", () => { pressing = true; }, { passive: true });
    const unpress = () => setTimeout(() => { pressing = false; }, 400);
    pop.addEventListener("pointerup", unpress);
    pop.addEventListener("pointercancel", unpress);

    let saved = null;     // last selection inside a passage

    function paraOf(node) {
      const e = node && (node.nodeType === 1 ? node : node.parentElement);
      return e && e.closest ? e.closest("[data-hl]") : null;
    }
    function offset(p, node, off) {
      const r = document.createRange();
      r.setStart(p, 0);
      try { r.setEnd(node, off); } catch (e) { return 0; }
      return r.toString().length;
    }
    function merge(list) {
      const s = list.filter(x => x[1] > x[0]).sort((a, b) => a[0] - b[0]);
      const out = [];
      s.forEach(x => {
        const l = out[out.length - 1];
        if (l && x[0] <= l[1]) l[1] = Math.max(l[1], x[1]); else out.push([x[0], x[1]]);
      });
      return out;
    }

    function paint(p) {
      p.querySelectorAll("mark.ea-hl").forEach(m => m.replaceWith(document.createTextNode(m.textContent)));
      p.normalize();
      const list = marks[p.dataset.hl] || [];
      if (!list.length) return;
      // wrap the marked parts of each text node
      const walker = document.createTreeWalker(p, NodeFilter.SHOW_TEXT);
      const nodes = [];
      let pos = 0;
      while (walker.nextNode()) {
        const n = walker.currentNode;
        nodes.push([n, pos, pos + n.data.length]);
        pos += n.data.length;
      }
      nodes.forEach(([n, a, b]) => {
        const cuts = list.filter(([s, e]) => e > a && s < b).map(([s, e]) => [Math.max(s, a) - a, Math.min(e, b) - a]);
        if (!cuts.length) return;
        const frag = document.createDocumentFragment();
        let at = 0;
        cuts.forEach(([s, e]) => {
          if (s > at) frag.appendChild(document.createTextNode(n.data.slice(at, s)));
          const m = document.createElement("mark");
          m.className = "ea-hl";
          m.textContent = n.data.slice(s, e);
          frag.appendChild(m);
          at = e;
        });
        if (at < n.data.length) frag.appendChild(document.createTextNode(n.data.slice(at)));
        n.replaceWith(frag);
      });
    }

    function hide() { pop.style.display = "none"; }

    function place() {
      const sel = window.getSelection();
      if (!sel || sel.isCollapsed || !sel.rangeCount) { if (!pressing) hide(); return; }
      const range = sel.getRangeAt(0);
      const a = paraOf(range.startContainer);
      const b = paraOf(range.endContainer);
      if (!a || !b || !a.isConnected) { hide(); return; }
      saved = range.cloneRange();
      const rect = range.getBoundingClientRect ? range.getBoundingClientRect() : { top: 0, bottom: 0, left: 0, width: 0 };
      pop.style.display = "block";
      const w = pop.offsetWidth || 190;
      const h = pop.offsetHeight || 40;
      let top = rect.bottom + 10;                       // below: the phone's own menu sits above
      if (top + h > window.innerHeight - 70) top = Math.max(8, rect.top - h - 10);
      const left = Math.min(Math.max(8, rect.left + rect.width / 2 - w / 2), window.innerWidth - w - 8);
      pop.style.top = top + "px";
      pop.style.left = left + "px";
    }

    function change(add) {
      if (!saved) return;
      const range = saved;
      const zone = paraOf(range.commonAncestorContainer) ||
        (range.commonAncestorContainer.nodeType === 1 ? range.commonAncestorContainer : range.commonAncestorContainer.parentElement);
      const paras = zone.matches && zone.matches("[data-hl]") ? [zone] : [...zone.querySelectorAll("[data-hl]")];
      paras.forEach(p => {
        if (!range.intersectsNode(p)) return;
        const len = p.textContent.length;
        const s = p.contains(range.startContainer) ? offset(p, range.startContainer, range.startOffset) : 0;
        const e = p.contains(range.endContainer) ? offset(p, range.endContainer, range.endOffset) : len;
        if (e <= s) return;
        const id = p.dataset.hl;
        let list = marks[id] || [];
        if (add) list = merge(list.concat([[s, e]]));
        else {
          // take the chosen part out of the marks
          const out = [];
          list.forEach(([a, b]) => {
            if (b <= s || a >= e) out.push([a, b]);
            else {
              if (a < s) out.push([a, s]);
              if (b > e) out.push([e, b]);
            }
          });
          list = out;
        }
        if (list.length) marks[id] = list; else delete marks[id];
        paint(p);
      });
      save();
      saved = null;
      const sel = window.getSelection();
      if (sel) sel.removeAllRanges();
      hide();
    }

    bHi.addEventListener("click", () => change(true));
    bClr.addEventListener("click", () => change(false));

    let t = 0;
    const onSel = () => { clearTimeout(t); t = setTimeout(place, 120); };
    document.addEventListener("selectionchange", onSel);
    window.addEventListener("scroll", hide, { passive: true });

    // a tap on a yellow mark takes it away
    const onTap = e => {
      const m = e.target.closest && e.target.closest("mark.ea-hl");
      if (!m) return;
      const sel = window.getSelection();
      if (sel && !sel.isCollapsed) return;
      const p = paraOf(m);
      if (!p) return;
      const s = offset(p, m.firstChild || m, 0);
      const e2 = s + m.textContent.length;
      const id = p.dataset.hl;
      marks[id] = (marks[id] || []).flatMap(([a, b]) => {
        if (b <= s || a >= e2) return [[a, b]];
        const keep = [];
        if (a < s) keep.push([a, s]);
        if (b > e2) keep.push([e2, b]);
        return keep;
      });
      if (!marks[id].length) delete marks[id];
      save();
      paint(p);
    };
    document.addEventListener("click", onTap);

    const api = {
      // call after the passage is drawn
      apply(root) { root.querySelectorAll("[data-hl]").forEach(paint); },
      clear() { marks = {}; store.del(hkey); hide(); },
      stop() {
        document.removeEventListener("selectionchange", onSel);
        window.removeEventListener("scroll", hide);
        document.removeEventListener("click", onTap);
        pop.remove();
      }
    };
    if (active) active.stop();          // only one test runs at a time
    active = api;
    return api;
  }
  let active = null;

  // ---------------- Time notice: 10 and 5 minutes left ----------------
  // check(secondsLeft, detail) is called every second by the test timer.
  // detail() gives the second line (e.g. "9 questions not answered yet").
  let tbox = null;
  let ttimer = null;
  function hideNotice() {
    clearTimeout(ttimer);
    if (tbox) { tbox.remove(); tbox = null; }
  }
  function showNotice(title, detail) {
    css();
    hideNotice();
    tbox = document.createElement("div");
    tbox.className = "ea-tnote";
    tbox.setAttribute("role", "alert");
    const ic = document.createElement("span");
    ic.className = "ic";
    ic.textContent = "⏱";
    const tx = document.createElement("div");
    tx.className = "tx";
    const b = document.createElement("b");
    b.textContent = title;
    tx.appendChild(b);
    if (detail) {
      const d = document.createElement("span");
      d.textContent = detail;
      tx.appendChild(d);
    }
    const ok = document.createElement("button");
    ok.type = "button";
    ok.textContent = "OK";
    ok.addEventListener("click", hideNotice);
    tbox.append(ic, tx, ok);
    document.body.appendChild(tbox);
    try { if (navigator.vibrate) navigator.vibrate([180, 90, 180]); } catch (e) { /* not allowed */ }
    ttimer = setTimeout(hideNotice, 6000);
  }
  function timeNotice(marks) {
    const list = (marks || [600, 300]).slice().sort((a, b) => b - a);
    const shown = new Set();
    return function check(left, detail) {
      if (!(left > 0)) { hideNotice(); return; }
      const due = list.filter(m => left <= m && !shown.has(m));
      if (!due.length) return;
      due.forEach(m => shown.add(m));
      const mins = Math.max(1, Math.ceil(left / 60));
      let line = "";
      try { line = typeof detail === "function" ? detail() : (detail || ""); } catch (e) { line = ""; }
      showNotice(mins + (mins === 1 ? " minute left" : " minutes left"), line);
    };
  }

  window.eaTestKit = { create, highlighter, timeNotice };
})();
