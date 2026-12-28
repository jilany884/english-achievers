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
    let seenFn = null;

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

    // Flag or unflag a question from the number bar
    function toggle(i) {
      if (flags.has(i)) flags.delete(i); else flags.add(i);
      saveFlags();
      last = i;
      paint(i);
      document.querySelectorAll('[data-q="' + i + '"]').forEach(r => r.classList.toggle("ea-flagged", flags.has(i)));
      if (onChange) onChange();
    }

    return {
      flagButton,
      openGrid,
      show,
      toggle,
      isFlagged: i => flags.has(i),
      last: () => last,
      opts,
      count: () => flags.size,
      seen(i) { if (i !== last) { last = i; if (seenFn) seenFn(i); } },
      onSeen(fn) { seenFn = fn; },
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

  // ---------------- Exam screen (Reading and Listening) ----------------
  // The test fills the whole screen like the computer IELTS: one thin bar on
  // top, the questions (and the passage) in the middle with their own
  // scrolling, and a bar of question numbers at the bottom.
  // parts: { bar, barTop, back, pills, body, toggle, player, kit, part(), go(i), preview }
  function examCss() {
    if (document.getElementById("eaExamCss")) return;
    const s = document.createElement("style");
    s.id = "eaExamCss";
    s.textContent = `
.ea-exam{position:fixed !important;inset:0;z-index:9100;display:flex !important;flex-direction:column;
  align-items:stretch !important;
  padding:0 !important;margin:0 !important;background:#F3F5FA;
  padding-top:env(safe-area-inset-top) !important;padding-bottom:env(safe-area-inset-bottom) !important}
html.ea-dark .ea-exam{background:#0F1424}
body.ea-exam-on{overflow:hidden}
.ea-exam > *{grid-column:auto !important;grid-row:auto !important}
.ea-exam > .ea-exam-bar{position:relative !important;top:auto !important;max-height:none !important;flex:none;
  margin:0 !important;border-radius:0 !important;box-shadow:none !important;padding:7px 10px !important;
  overflow:visible !important;background:#111A30 !important}
.ea-exam .ea-exam-top{display:flex !important;flex-wrap:wrap;align-items:center;gap:6px 8px !important;
  justify-content:flex-start !important}
.ea-exam .ea-exam-top > strong{font-size:17px !important;white-space:nowrap;font-variant-numeric:tabular-nums}
.ea-exam .ea-exam-x{flex:none;width:34px;height:34px;padding:0 !important;border-radius:9px !important;
  border:1px solid #FFFFFF33 !important;background:transparent !important;color:#fff !important;
  font-size:16px !important;font-weight:bold;cursor:pointer;margin:0 !important}
.ea-exam .ea-exam-pv{font-size:11px;font-weight:bold;color:#111A30;background:#F2C45A;border-radius:6px;padding:3px 7px}
.ea-exam .ea-exam-pills{margin:0 !important;flex:1 1 100%;order:10;gap:5px !important}
.ea-exam .ea-exam-pills button{padding:6px 4px !important;font-size:12px !important}
.ea-exam .ea-exam-player{flex:1 1 100%;order:11;margin:0 !important}
.ea-exam .ea-exam-player > div{padding:5px 9px !important;border-radius:9px !important}
.ea-exam .ea-exam-player p{font-size:12px !important}
.ea-exam .ea-exam-gap{flex:1}
.ea-exam .ea-exam-size{display:flex;border:1px solid #FFFFFF33;border-radius:9px;overflow:hidden;flex:none}
.ea-exam .ea-exam-size button{background:transparent;border:0;color:#fff;font-weight:bold;padding:6px 9px;
  font-size:13px;cursor:pointer;line-height:1}
.ea-exam .ea-exam-size button+button{border-left:1px solid #FFFFFF33}
.ea-exam .ea-exam-pct{color:#fff;font-weight:bold;font-size:12px;min-width:40px;text-align:center;align-self:center;
border-left:1px solid #FFFFFF33;border-right:1px solid #FFFFFF33;padding:6px 2px}
.ea-exam .ea-allq{padding:5px 9px}
@media (max-width:430px){.ea-exam .ea-exam-top{gap:5px !important}.ea-exam .ea-exam-pct{min-width:32px;font-size:11px;padding:6px 0}
.ea-exam .ea-exam-size button{padding:6px 7px !important}.ea-exam .ea-allq{padding:5px 6px}.ea-exam .ea-exam-gap{min-width:0}}
.ea-exam .ea-exam-sub{flex:none;border:0;border-radius:9px;background:#16865B;color:#fff;font-weight:bold;
  font-size:13px;padding:7px 12px;cursor:pointer}
@media (max-width:430px){.ea-exam .ea-exam-sub{padding:7px 9px}}
@media (max-width:380px){.ea-exam .ea-allq span:first-child:not(:last-child){display:none}.ea-exam .ea-exam-top > strong{font-size:15px !important}.ea-exam .ea-exam-size button{padding:6px 5px !important}}
.ea-exam .ea-allq span:last-child{font-size:13px !important}
.ea-exam > .ea-exam-scroll{flex:1 1 auto;min-height:0;overflow-y:auto;overflow-x:hidden;
  -webkit-overflow-scrolling:touch;padding:12px 12px 20px;margin:0 !important;box-sizing:border-box}
.ea-exam > .ea-exam-scroll.ea-exam-splitmode{overflow:hidden;padding:0}
.ea-exam .ea-exam-splitmode > .ea-split{display:flex !important;height:100%;gap:0 !important;align-items:stretch}
.ea-exam .ea-exam-splitmode > .ea-split > div{flex:1 1 50%;min-width:0;height:100%;overflow-y:auto;
  -webkit-overflow-scrolling:touch;box-sizing:border-box;padding:12px 14px 24px;position:static !important;
  max-height:none !important}
.ea-exam .ea-exam-splitmode > .ea-split > .ea-split-left{border-right:4px solid #D5DBE8}
html.ea-dark .ea-exam .ea-exam-splitmode > .ea-split > .ea-split-left{border-right-color:#2A3350}
.ea-exam .ea-flag{display:none !important}
.ea-exam .ea-flagged{box-shadow:inset 3px 0 0 #E0A21B}
.ea-numbar{flex:none;display:flex;align-items:center;gap:6px;background:#111A30;color:#fff;
  padding:6px 8px;border-top:1px solid #26306A}
.ea-numbar .nums{flex:1;min-width:0;display:flex;align-items:center;gap:5px;overflow-x:auto;scrollbar-width:none}
.ea-numbar .nums::-webkit-scrollbar{display:none}
.ea-numbar .nums b{font-size:12px;white-space:nowrap;margin:0 2px 0 4px;color:#C8D0E4}
.ea-numbar .n{flex:none;position:relative;min-width:30px;height:30px;border-radius:7px;border:1.5px solid #4A5590;
  background:transparent;color:#fff;font-weight:bold;font-size:13px;padding:0 4px;cursor:pointer}
.ea-numbar .n.done{background:#3D6FE0;border-color:#3D6FE0}
.ea-numbar .n.flag{border-color:#F2C45A;color:#F2C45A}
.ea-numbar .n.done.flag{color:#fff}
.ea-numbar .n.flag::after{content:"⚑";position:absolute;top:-7px;right:-5px;font-size:10px;color:#F2C45A}
.ea-numbar .n.now{box-shadow:0 0 0 2px #fff}
.ea-numbar .part{flex:none;border:1px solid #3A4690;background:transparent;color:#C8D0E4;border-radius:7px;
  padding:6px 8px;font-size:12px;font-weight:bold;white-space:nowrap;cursor:pointer}
.ea-numbar .side{flex:none;display:flex;gap:5px}
.ea-numbar .side button{height:32px;border-radius:8px;border:1px solid #4A5590;background:transparent;color:#fff;
  font-weight:bold;font-size:13px;padding:0 10px;cursor:pointer;white-space:nowrap}
.ea-numbar .side .rv{border-color:#F2C45A;color:#F2C45A}
.ea-numbar .side .rv.on{background:#F2C45A;color:#111A30}
.ea-exam > .ea-exam-switch{flex:none;display:flex !important;gap:8px !important;margin:0 !important;
  padding:7px 8px !important;background:#0B1233 !important;border-radius:0 !important}
.ea-exam > .ea-exam-splitmode ~ .ea-exam-switch{display:none !important}
.ea-exam > .ea-exam-switch button{padding:11px 6px !important;font-size:14px !important;border-radius:10px !important}
.ea-qbox{display:inline-flex;align-items:center;max-width:100%;vertical-align:middle;margin:2px 3px;
  border:2px solid #1F3A93;border-radius:7px;background:#fff;overflow:hidden}
.ea-qbox b{flex:none;font-size:12px;color:#1F3A93;padding:0 2px 0 6px}
.ea-qbox input{border:0 !important;outline:none;margin:0 !important;height:30px !important;
  width:96px !important;min-width:0 !important;max-width:100% !important;padding:2px 6px 2px 3px !important;
  box-shadow:none !important;border-radius:0 !important;background:transparent !important;font-size:15px}
.ea-qbox:focus-within{box-shadow:0 0 0 3px rgba(40,53,147,.2)}
.ea-qbox.ok{border-color:#16865B}
html.ea-dark .ea-qbox{background:#1B2133;border-color:#7F95E8}
html.ea-dark .ea-qbox b{color:#AFC4FF}
.ea-tablewrap{overflow-x:auto;-webkit-overflow-scrolling:touch;margin:6px 0 14px}
.ea-tablewrap th{overflow-wrap:normal !important;word-break:normal !important}
@media (min-width:700px){
  .ea-exam .ea-exam-pills{flex:0 1 auto;order:0}
  .ea-exam .ea-exam-pills button{min-width:72px;padding:6px 10px !important}
  .ea-exam .ea-exam-player{flex:1 1 260px;order:0;max-width:520px}
}
@media (min-width:960px){ .ea-exam > .ea-exam-scroll:not(.ea-exam-splitmode) > *{max-width:1100px;margin-left:auto;margin-right:auto} }
`;
    document.head.appendChild(s);
  }

  function exam(wrap, parts) {
    css();
    examCss();
    const { bar, barTop, back, pills, body, toggle, player, kit } = parts;
    wrap.classList.add("ea-exam");
    document.body.classList.add("ea-exam-on");
    bar.classList.add("ea-exam-bar");
    barTop.classList.add("ea-exam-top");
    body.classList.add("ea-exam-scroll");

    // ✕ (leave) goes into the bar
    if (back) {
      back.className = "ea-exam-x";
      back.style.cssText = "";
      back.title = parts.preview ? "Close preview" : "Leave the test";
      back.setAttribute("aria-label", back.title);
      back.textContent = parts.preview ? "✕" : "←";
      barTop.insertBefore(back, barTop.firstChild);
    }
    const timer = barTop.querySelector("strong");
    if (parts.preview) {
      const tag = document.createElement("span");
      tag.className = "ea-exam-pv";
      tag.textContent = "PREVIEW";
      if (timer) timer.after(tag); else barTop.appendChild(tag);
    }
    const allq = barTop.querySelector(".ea-allq");
    const gap = document.createElement("span");
    gap.className = "ea-exam-gap";
    if (allq) barTop.insertBefore(gap, allq); else barTop.appendChild(gap);
    if (pills) { pills.classList.add("ea-exam-pills"); barTop.insertBefore(pills, gap); }
    if (player) { player.classList.add("ea-exam-player"); barTop.insertBefore(player, gap); }

    // A− / A+ : bigger or smaller text, kept on this phone
    const sizes = [0.5, 0.6, 0.7, 0.8, 0.9, 1, 1.1, 1.25, 1.4, 1.5];
    let z = Number(store.get("eaExamZoom")) || 1;
    if (!sizes.includes(z)) z = 1;
    const sz = document.createElement("div");
    sz.className = "ea-exam-size";
    const pct = document.createElement("span");
    pct.className = "ea-exam-pct";
    const applyZoom = () => { body.style.zoom = String(z); pct.textContent = Math.round(z * 100) + "%"; };
    applyZoom();
    [["A−", -1], ["A+", 1]].forEach(([t, d]) => {
      const b = document.createElement("button");
      b.type = "button";
      b.textContent = t;
      b.setAttribute("aria-label", d < 0 ? "Smaller text" : "Bigger text");
      b.addEventListener("click", () => {
        const k = Math.max(0, Math.min(sizes.length - 1, sizes.indexOf(z) + d));
        z = sizes[k];
        store.set("eaExamZoom", String(z));
        applyZoom();
      });
      sz.appendChild(b);
      if (d < 0) sz.appendChild(pct);
    });
    barTop.insertBefore(sz, allq || null);
    if (parts.submit) {
      const sb = document.createElement("button");
      sb.type = "button";
      sb.className = "ea-exam-sub";
      sb.textContent = "Submit";
      sb.addEventListener("click", () => parts.submit());
      barTop.appendChild(sb);
    }

    // Bottom: question numbers, Review, ‹ ›
    const nb = document.createElement("div");
    nb.className = "ea-numbar";
    body.after(nb);
    if (toggle) { toggle.classList.add("ea-exam-switch"); nb.after(toggle); }

    const o = kit ? kit.opts : null;
    const groups = o && o.labels && o.labels.length ? o.labels : [{ name: "", from: 0, to: (o ? o.total : 1) - 1 }];

    function update() {
      if (!kit || !nb.isConnected) return;
      const last = kit.last();
      const part = Math.max(0, Math.min(groups.length - 1, parts.part ? parts.part() : 0));
      nb.innerHTML = "";
      const nums = document.createElement("div");
      nums.className = "nums";
      nb.appendChild(nums);
      groups.forEach((g, k) => {
        let done = 0;
        for (let i = g.from; i <= g.to; i++) if (o.isAnswered(i)) done++;
        if (k !== part) {
          const b = document.createElement("button");
          b.type = "button";
          b.className = "part";
          b.textContent = (g.name || "Part " + (k + 1)) + " · " + done + "/" + (g.to - g.from + 1);
          b.addEventListener("click", () => { kit.seen(g.from); parts.go(g.from); });
          nums.appendChild(b);
          return;
        }
        if (groups.length > 1) {
          const lb = document.createElement("b");
          lb.textContent = g.name || "Part " + (k + 1);
          nums.appendChild(lb);
        }
        for (let i = g.from; i <= g.to; i++) {
          const b = document.createElement("button");
          b.type = "button";
          b.className = "n" + (o.isAnswered(i) ? " done" : "") + (kit.isFlagged(i) ? " flag" : "") + (i === last ? " now" : "");
          b.textContent = String(i + 1);
          b.setAttribute("aria-label", "Question " + (i + 1) + (o.isAnswered(i) ? ", answered" : "") +
            (kit.isFlagged(i) ? ", review later" : ""));
          b.addEventListener("click", () => { kit.seen(i); parts.go(i); update(); });
          nums.appendChild(b);
        }
      });
      const side = document.createElement("div");
      side.className = "side";
      nb.appendChild(side);
      const rv = document.createElement("button");
      rv.type = "button";
      rv.className = "rv" + (kit.isFlagged(last) ? " on" : "");
      rv.textContent = (kit.isFlagged(last) ? "⚑" : "⚐") + " Review";
      rv.title = "Mark question " + (last + 1) + " to review later";
      rv.addEventListener("click", () => { kit.toggle(last); update(); });
      side.appendChild(rv);
      [["‹", -1], ["›", 1]].forEach(([t, d]) => {
        const b = document.createElement("button");
        b.type = "button";
        b.textContent = t;
        b.setAttribute("aria-label", d < 0 ? "Previous question" : "Next question");
        b.addEventListener("click", () => {
          const i = Math.max(0, Math.min(o.total - 1, last + d));
          kit.seen(i);
          parts.go(i);
          update();
        });
        side.appendChild(b);
      });
      const now = nums.querySelector(".now");
      if (now) {
        const l = now.offsetLeft - nums.offsetLeft;
        if (l < nums.scrollLeft || l > nums.scrollLeft + nums.clientWidth - 40) nums.scrollLeft = Math.max(0, l - 60);
      }
    }

    // The question the student is on: the last one touched
    const touch = e => {
      const r = e.target && e.target.closest ? e.target.closest("[data-q]") : null;
      if (r && kit) { const i = Number(r.dataset.q); if (!isNaN(i)) kit.seen(i); }
    };
    body.addEventListener("focusin", touch);
    body.addEventListener("click", touch);
    if (kit) kit.onSeen(() => update());

    // Leaving the test (any way) gives the app its normal look back
    const done = () => { document.body.classList.remove("ea-exam-on"); };
    const watch = new MutationObserver(() => { if (!wrap.isConnected) { done(); watch.disconnect(); } });
    watch.observe(document.body, { childList: true, subtree: true });

    // (the first update comes with the test's first draw)
    return {
      update,
      // put the scroll back at the top (and both halves when side by side)
      top() {
        body.scrollTop = 0;
        body.querySelectorAll(".ea-split > div").forEach(d => { d.scrollTop = 0; });
      },
      split(on) { body.classList.toggle("ea-exam-splitmode", !!on); }
    };
  }

  window.eaTestKit = { create, highlighter, timeNotice, exam };
})();
