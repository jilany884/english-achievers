// =====================================================
// ENGLISH ACHIEVERS – TOOLS FOR MAKING TESTS (Reading, Listening)
// - Undo / Redo: goes back or forward one step at a time while a
//   test is being made (up to 60 steps). Typing is one step after a
//   short pause; adding, moving or removing a question is one step.
//   Ctrl+Z / Ctrl+Y work too when the cursor is not in a text box
//   (inside a text box the phone or browser undoes the typing).
// - Draft: every change is also kept on this phone / browser. If the
//   app closes or the page is left before saving, the form offers
//   "Restore" the next time the same test (or a new test) is opened.
//   Saving the test removes the draft.
// - Student preview: shows the test exactly as students will see
//   it, with the form as it is now (nothing is saved, no timer runs
//   out, no answer is handed in).
// Other files use: import { editToolbar, openStudentPreview } from "./ea-editkit.js"
// =====================================================

const CSS = `
.ea-edbar{position:sticky;top:6px;z-index:7;display:flex;align-items:center;gap:6px;flex-wrap:wrap;
  margin:0 0 14px;padding:8px;border-radius:14px;background:#fff;border:1px solid #E1E6EF;
  box-shadow:0 6px 18px rgba(16,23,58,.10)}
.ea-edbar button{display:inline-flex;align-items:center;gap:5px;padding:8px 10px;border-radius:10px;
  font:700 13.5px/1.2 inherit;cursor:pointer;white-space:nowrap;border:1px solid #D5DBEA;background:#F4F6FB;color:#141C5E}
.ea-edbar button:disabled{opacity:.4;cursor:default}
.ea-edbar .ea-ed-pv{margin-left:auto;background:#283593;border-color:#283593;color:#fff}
.ea-edbar .ea-ed-note{flex-basis:100%;margin:2px 2px 0;font-size:12px;color:#5A6482;min-height:0}
.ea-edbar .ea-ed-note:empty{display:none}
.ea-ed-draft{flex-basis:100%;display:flex;align-items:center;gap:6px;flex-wrap:wrap;margin:2px 0 0;padding:9px 10px;
  border-radius:10px;background:#FFF6E3;color:#7A5A12;font-size:13px;line-height:1.4}
.ea-ed-draft span{flex:1 1 180px}
.ea-edbar .ea-ed-draft button{padding:7px 10px;font-size:13px}
.ea-edbar .ea-ed-draft .ea-ed-keep{background:#16865B;border-color:#16865B;color:#fff}
.ea-pv{position:fixed;inset:0;z-index:9000;overflow-y:auto;-webkit-overflow-scrolling:touch;background:#F5F6FB}
.ea-pv-in{max-width:1180px;margin:0 auto;padding:10px 10px 90px}
.ea-pv-tag{display:flex;align-items:center;gap:8px;margin:0 0 4px;padding:9px 12px;border-radius:12px;
  background:#FFF6E3;color:#7A5A12;font-size:13px;font-weight:700;line-height:1.4}
`;

function addCss() {
  if (document.getElementById("eaEditCss")) return;
  const s = document.createElement("style");
  s.id = "eaEditCss";
  s.textContent = CSS;
  document.head.appendChild(s);
}

function button(parent, text, cls) {
  const b = document.createElement("button");
  b.type = "button";
  b.textContent = text;
  if (cls) b.className = cls;
  parent.appendChild(b);
  return b;
}

// opts.read(): the form as plain data. opts.write(data): put that data back
// into the form. opts.preview(): open the student preview.
// opts.draftKey: where the draft is kept on this phone (left out: no draft).
// Call start(root) once the form is drawn, and clearDraft() after saving.
export function editToolbar(parent, opts) {
  addCss();
  const bar = document.createElement("div");
  bar.className = "ea-edbar";
  parent.appendChild(bar);
  const undoBtn = button(bar, "↶ Undo");
  const redoBtn = button(bar, "↷ Redo");
  const pvBtn = button(bar, "👁 Student preview", "ea-ed-pv");
  const note = document.createElement("p");
  note.className = "ea-ed-note";
  bar.appendChild(note);
  undoBtn.setAttribute("aria-label", "Undo the last change");
  redoBtn.setAttribute("aria-label", "Redo the change you undid");

  const past = [];
  const future = [];
  let last = null;
  let timer = null;
  let restoring = false;
  let noteTimer = null;
  let first = null;          // the form as it opened
  let saved = false;

  const store = {
    get() { try { return JSON.parse(localStorage.getItem(opts.draftKey) || "null"); } catch (e) { return null; } },
    set(v) { try { localStorage.setItem(opts.draftKey, JSON.stringify(v)); } catch (e) { /* phone storage full */ } },
    del() { try { localStorage.removeItem(opts.draftKey); } catch (e) { /* blocked */ } }
  };

  function keepDraft(data) {
    if (!opts.draftKey || saved) return;
    if (data === first) store.del();
    else store.set({ at: Date.now(), data });
  }

  const snap = () => {
    try { return JSON.stringify(opts.read()); } catch (e) { return last; }
  };

  function paint() {
    undoBtn.disabled = !past.length;
    redoBtn.disabled = !future.length;
  }

  function say(text) {
    note.textContent = text;
    clearTimeout(noteTimer);
    noteTimer = setTimeout(() => { note.textContent = ""; }, 2500);
  }

  // Keep the change just made as one step
  function take() {
    clearTimeout(timer);
    timer = null;
    if (restoring || last === null) return;
    const now = snap();
    if (now === last) return;
    past.push(last);
    if (past.length > 60) past.shift();
    future.length = 0;
    last = now;
    keepDraft(now);
    paint();
  }

  function soon() {
    if (restoring || last === null) return;
    clearTimeout(timer);
    timer = setTimeout(take, 500);
  }

  function put(data) {
    restoring = true;
    const y = window.scrollY;
    try {
      opts.write(JSON.parse(data));
    } finally {
      window.scrollTo(0, y);
      // the form redraws a moment later; that is not a new step
      setTimeout(() => {
        restoring = false;
        last = snap();
        keepDraft(last);
        paint();
      }, 60);
    }
  }

  function undo() {
    take();
    if (!past.length || restoring) return;
    future.push(last);
    last = past.pop();
    put(last);
    say("Undone. Tap Redo to bring it back.");
  }

  function redo() {
    take();
    if (!future.length || restoring) return;
    past.push(last);
    last = future.pop();
    put(last);
    say("Redone.");
  }

  undoBtn.addEventListener("click", undo);
  redoBtn.addEventListener("click", redo);
  pvBtn.addEventListener("click", () => { take(); opts.preview(); });

  function offerDraft() {
    const d = opts.draftKey ? store.get() : null;
    if (!d || typeof d.data !== "string" || d.data === last) return;
    const box = document.createElement("div");
    box.className = "ea-ed-draft";
    const when = new Date(d.at || Date.now());
    const span = document.createElement("span");
    span.textContent = "📝 Unsaved work from " + when.toLocaleDateString([], { day: "numeric", month: "short" }) +
      ", " + when.toLocaleTimeString([], { hour: "numeric", minute: "2-digit" }) + " was kept on this phone.";
    box.appendChild(span);
    const keep = button(box, "Restore", "ea-ed-keep");
    const drop = button(box, "Discard");
    bar.insertBefore(box, note);
    keep.addEventListener("click", () => {
      box.remove();
      past.push(last);
      future.length = 0;
      last = d.data;
      put(d.data);
      say("Draft restored. Tap Undo to go back.");
    });
    drop.addEventListener("click", () => {
      box.remove();
      store.del();
    });
  }

  return {
    clearDraft() {
      saved = true;
      if (opts.draftKey) store.del();
    },
    // saving failed after clearDraft(): keep the work on this phone again
    resumeDraft() { saved = false; },
    start(root) {
      last = snap();
      first = last;
      paint();
      offerDraft();
      // Leaving the app or the page: keep what was just typed
      const flush = () => {
        if (!root.isConnected) {
          document.removeEventListener("visibilitychange", flush);
          window.removeEventListener("pagehide", flush);
          return;
        }
        take();
      };
      document.addEventListener("visibilitychange", flush);
      window.addEventListener("pagehide", flush);
      root.addEventListener("input", soon, true);
      root.addEventListener("change", soon, true);
      new MutationObserver(soon).observe(root, { childList: true, subtree: true });

      // Laptop: Ctrl+Z / Ctrl+Y outside text boxes
      const keys = e => {
        if (!root.isConnected) { document.removeEventListener("keydown", keys); return; }
        if (!(e.ctrlKey || e.metaKey) || e.altKey) return;
        const t = e.target;
        if (t && (t.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName))) return;
        if (document.querySelector(".ea-pv, .ea-dlg")) return;
        const k = e.key.toLowerCase();
        if (k === "z" && !e.shiftKey) { e.preventDefault(); undo(); }
        else if (k === "y" || (k === "z" && e.shiftKey)) { e.preventDefault(); redo(); }
      };
      document.addEventListener("keydown", keys);
    }
  };
}

// A full screen that shows the test as students see it.
// render(box, close, scroller) draws the student screen into box.
export function openStudentPreview(render) {
  addCss();
  const old = document.querySelector(".ea-pv");
  if (old) old.remove();
  const shade = document.createElement("div");
  shade.className = "ea-pv";
  shade.setAttribute("role", "dialog");
  shade.setAttribute("aria-label", "Student preview");
  const inner = document.createElement("div");
  inner.className = "ea-pv-in";
  shade.appendChild(inner);
  const tag = document.createElement("p");
  tag.className = "ea-pv-tag";
  tag.textContent = "👁 Student preview: this is how students will see the test. Nothing is saved here.";
  inner.appendChild(tag);
  const box = document.createElement("div");
  inner.appendChild(box);
  document.body.appendChild(shade);
  const overflow = document.body.style.overflow;
  document.body.style.overflow = "hidden";

  const close = () => {
    shade.remove();
    document.body.style.overflow = overflow;
  };
  render(box, close, shade);
  return close;
}

// The form's questions as students would get them: empty choices are left
// out, everything else stays as typed (unfinished questions show too)
export function previewQuestions(list) {
  return (list || []).map(q => {
    const out = { ...q };
    if (Array.isArray(q.options)) out.options = q.options.map(o => String(o || "").trim()).filter(Boolean);
    if (Array.isArray(q.rows)) out.rows = q.rows.map(r => String(r || "").trim()).filter(Boolean);
    out.text = String(q.text || "");
    return out;
  });
}
