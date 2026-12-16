// =====================================================
// ENGLISH ACHIEVERS – OWN POP-UPS
// The app's own "Are you sure?" and message boxes, in the app's colours,
// instead of the browser's grey box ("app.englishachievers.com says").
// A sheet rises from the bottom with a big main button.
//
// Other files use:
//   if (!(await eaConfirm("Delete this?"))) return;   → true / false
//   eaAlert("Saved.");                                → a message with OK
// window.alert(...) also shows the app's box (it no longer stops the page).
// =====================================================
(function () {
  "use strict";

  var CSS = [
    ".ea-dlg{position:fixed;inset:0;z-index:10050;display:flex;align-items:flex-end;justify-content:center;",
    "background:rgba(10,14,35,.55);opacity:0;transition:opacity .16s ease}",
    ".ea-dlg.ea-dlg-in{opacity:1}",
    ".ea-dlg-sheet{box-sizing:border-box;width:100%;max-width:520px;max-height:86vh;overflow-y:auto;background:#fff;",
    "border-radius:22px 22px 0 0;padding:14px 20px calc(18px + env(safe-area-inset-bottom));",
    "box-shadow:0 -10px 30px rgba(0,0,0,.25);transform:translateY(24px);transition:transform .18s ease;",
    "font-family:inherit;text-align:left}",
    ".ea-dlg.ea-dlg-in .ea-dlg-sheet{transform:none}",
    "@media (min-width:640px) and (min-height:561px){.ea-dlg{align-items:center}",
    ".ea-dlg-sheet{border-radius:20px;max-width:440px;padding-bottom:20px}}",
    ".ea-dlg-grip{width:40px;height:4px;border-radius:4px;background:#D8DCEB;margin:0 auto 14px}",
    ".ea-dlg-icon{width:46px;height:46px;border-radius:14px;display:flex;align-items:center;justify-content:center;",
    "font-size:22px;margin-bottom:12px;background:#E9ECFB;color:#1E2A78}",
    ".ea-dlg-danger .ea-dlg-icon{background:#FDECEF;color:#C8102E}",
    ".ea-dlg-title{margin:0 0 6px;font-size:18px;line-height:1.35;font-weight:700;color:#111A30;white-space:pre-line;overflow-wrap:anywhere}",
    ".ea-dlg-body{margin:0 0 16px;font-size:15px;line-height:1.5;color:#5A6385;white-space:pre-line;overflow-wrap:anywhere}",
    ".ea-dlg-btn{display:block;width:100%;box-sizing:border-box;min-height:48px;padding:12px 14px;border-radius:12px;",
    "font-size:16px;font-weight:700;font-family:inherit;cursor:pointer;margin-top:10px;border:2px solid transparent}",
    ".ea-dlg-main{background:#1B2070;color:#fff}",
    ".ea-dlg-main.ea-dlg-red{background:#C8102E}",
    ".ea-dlg-alt{background:#fff;color:#1B2070;border-color:#D8DCEB}",
    ".ea-dlg-alt.ea-dlg-red{color:#C8102E;border-color:#F2C2CB}",
    ".ea-dlg-btn:focus-visible{outline:3px solid #8EA0FF;outline-offset:2px}",
    ".ea-dlg-btn:disabled{opacity:.4;cursor:not-allowed}",
    ".ea-dlg-label{display:block;margin:0 0 4px;font-size:14px;font-weight:700;color:#111A30}",
    ".ea-dlg-input{display:block;width:100%;box-sizing:border-box;margin-top:6px;padding:11px 12px;border:2px solid #C8102E;",
    "border-radius:10px;font-size:16px;font-weight:700;letter-spacing:1px;font-family:inherit;color:#111A30;background:#fff}",
    "html.ea-dark .ea-dlg-label{color:#EEF0FA}",
    "html.ea-dark .ea-dlg-input{background:#141936;color:#EEF0FA;border-color:#FF7A8E}",
    "html.ea-dark .ea-dlg-sheet{background:#1A2040}",
    "html.ea-dark .ea-dlg-title{color:#EEF0FA}",
    "html.ea-dark .ea-dlg-body{color:#9AA3C7}",
    "html.ea-dark .ea-dlg-grip{background:#2A3158}",
    "html.ea-dark .ea-dlg-icon{background:#252C5A;color:#A9B4FF}",
    "html.ea-dark .ea-dlg-danger .ea-dlg-icon{background:#3A1A2A;color:#FF7A8E}",
    "html.ea-dark .ea-dlg-main{background:#3B47B8}",
    "html.ea-dark .ea-dlg-main.ea-dlg-red{background:#B3122E}",
    "html.ea-dark .ea-dlg-alt{background:transparent;color:#EEF0FA;border-color:#2A3158}",
    "html.ea-dark .ea-dlg-alt.ea-dlg-red{color:#FF7A8E;border-color:#5A2A3A}"
  ].join("");

  function addStyle() {
    if (document.getElementById("eaDialogCss")) return;
    var s = document.createElement("style");
    s.id = "eaDialogCss";
    s.textContent = CSS;
    (document.head || document.documentElement).appendChild(s);
  }

  // "Leave the test? The timer keeps running." → title "Leave the test?",
  // the rest below it in smaller grey text
  function split(message) {
    var text = String(message == null ? "" : message).trim();
    var nl = text.indexOf("\n");
    if (nl > 0) return [text.slice(0, nl).trim(), text.slice(nl + 1).trim()];
    var m = text.match(/^(.{4,90}?[?.!])\s+(\S[\s\S]*)$/);
    if (m && (text.length > 60 || /\?$/.test(m[1]))) return [m[1], m[2]];
    return [text, ""];
  }

  // What the buttons say, from the question itself
  function guess(title, kind) {
    if (kind === "alert") return { ok: "OK", icon: "ℹ" };
    if (/^leave\b/i.test(title)) return { ok: "Leave", cancel: /test/i.test(title) ? "Stay in the test" : "Stay", stayFirst: true, danger: true, icon: "⏱" };
    if (/^end the (practice )?call/i.test(title)) return { ok: /report/i.test(title) ? "End and report" : "End call", cancel: "Stay", stayFirst: true, danger: true, icon: "☎" };
    var verb = title.match(/^(Delete|Remove|Block|Reject|Cancel|Undo|Publish|Register|Approve|Reset|Start|Save|Add|Check in|Stop|Make a copy|Submit)\b/i);
    var danger = /^(delete|remove|block|reject|cancel|reset|stop)\b/i.test(title) || /for ever|cannot be undone|permanently/i.test(title);
    var ok = verb ? verb[1].charAt(0).toUpperCase() + verb[1].slice(1).toLowerCase() : (/\?$/.test(title) ? "Yes" : "OK");
    if (/^cancel\b/i.test(title)) ok = "Yes, cancel";
    if (/^make a copy/i.test(title)) ok = "Make a copy";
    if (/^check in/i.test(title)) ok = "Check in";
    return { ok: ok, cancel: /^cancel\b/i.test(title) ? "Keep it" : (!verb && /\?$/.test(title) ? "No" : "Cancel"), danger: danger, icon: danger ? "!" : "?" };
  }

  var queue = [];
  var current = null;
  var savedAlert = window.alert;

  function show(item) {
    addStyle();
    current = item;
    var parts = split(item.message);
    var g = guess(parts[0], item.opts.kind || item.kind);
    var o = item.opts;
    var okText = o.ok || g.ok;
    var cancelText = o.cancel || g.cancel;
    var danger = o.danger != null ? o.danger : g.danger;

    var back = document.createElement("div");
    back.className = "ea-dlg" + (danger ? " ea-dlg-danger" : "");
    back.id = "eaDialog";
    back.setAttribute("data-ea-dialog", "1");
    var sheet = document.createElement("div");
    sheet.className = "ea-dlg-sheet";
    sheet.setAttribute("role", item.kind === "alert" ? "alertdialog" : "dialog");
    sheet.setAttribute("aria-modal", "true");
    back.appendChild(sheet);

    var grip = document.createElement("div"); grip.className = "ea-dlg-grip"; sheet.appendChild(grip);
    var icon = document.createElement("div"); icon.className = "ea-dlg-icon"; icon.textContent = o.icon || g.icon; sheet.appendChild(icon);
    var h = document.createElement("p"); h.className = "ea-dlg-title"; h.textContent = parts[0]; sheet.appendChild(h);
    if (parts[1]) { var b = document.createElement("p"); b.className = "ea-dlg-body"; b.textContent = parts[1]; sheet.appendChild(b); }
    else h.style.marginBottom = "14px";

    function button(text, cls, value) {
      var btn = document.createElement("button");
      btn.type = "button";
      btn.className = "ea-dlg-btn " + cls;
      btn.textContent = text;
      btn.addEventListener("click", function (e) { e.stopPropagation(); close(value); });
      sheet.appendChild(btn);
      return btn;
    }

    // "Type DELETE to confirm": the main button works only once the word is typed
    var typed = null;
    if (o.typeWord) {
      var lab = document.createElement("label"); lab.className = "ea-dlg-label";
      lab.textContent = "Type " + o.typeWord + " to confirm";
      typed = document.createElement("input"); typed.className = "ea-dlg-input";
      typed.type = "text"; typed.autocomplete = "off"; typed.spellcheck = false;
      typed.setAttribute("autocapitalize", "characters");
      lab.appendChild(typed); sheet.appendChild(lab);
    }

    var first;
    if (item.kind === "alert") {
      first = button(okText, "ea-dlg-main", true);
    } else if (g.stayFirst && !o.ok) {
      // leaving a test: the big button keeps the student in the test
      first = button(cancelText, "ea-dlg-main", false);
      button(okText, "ea-dlg-alt ea-dlg-red", true);
    } else {
      first = button(okText, "ea-dlg-main" + (danger ? " ea-dlg-red" : ""), true);
      button(cancelText, "ea-dlg-alt", false);
    }

    if (typed) {
      var okBtn = sheet.querySelector(".ea-dlg-main");
      var match = function () { return typed.value.trim().toUpperCase() === String(o.typeWord).toUpperCase(); };
      var sync = function () { okBtn.disabled = !match(); };
      typed.addEventListener("input", sync);
      typed.addEventListener("keydown", function (e) { if (e.key === "Enter" && match()) { e.preventDefault(); close(true); } });
      sync();
      first = typed;
    }

    // a tap on the dark area outside = Cancel
    back.addEventListener("click", function (e) { if (e.target === back) close(item.kind === "alert" ? true : false); });
    back.addEventListener("keydown", function (e) {
      if (e.key === "Escape") { e.preventDefault(); close(item.kind === "alert" ? true : false); }
      if (e.key === "Tab") {                                   // keep the keyboard inside the box
        var btns = sheet.querySelectorAll("button");
        var a = btns[0], z = btns[btns.length - 1];
        if (e.shiftKey && document.activeElement === a) { e.preventDefault(); z.focus(); }
        else if (!e.shiftKey && document.activeElement === z) { e.preventDefault(); a.focus(); }
      }
    });

    item.prevFocus = document.activeElement;
    item.el = back;
    (document.body || document.documentElement).appendChild(back);
    requestAnimationFrame(function () { back.classList.add("ea-dlg-in"); });
    try { first.focus({ preventScroll: true }); } catch (e) { first.focus(); }
  }

  function close(value) {
    var item = current;
    if (!item) return;
    current = null;
    if (item.el && item.el.parentNode) item.el.parentNode.removeChild(item.el);
    try { if (item.prevFocus && item.prevFocus.focus) item.prevFocus.focus({ preventScroll: true }); } catch (e) { /* ignore */ }
    item.resolve(item.kind === "alert" ? undefined : value === true);
    if (queue.length) show(queue.shift());
  }

  function open(kind, message, opts) {
    return new Promise(function (resolve) {
      var item = { kind: kind, message: message, opts: opts || {}, resolve: resolve };
      if (!document.body) {                                     // too early: fall back to the browser box
        if (kind === "alert") { savedAlert.call(window, message); resolve(); }
        else resolve(window.confirm(message));
        return;
      }
      if (current) queue.push(item); else show(item);
    });
  }

  // The back button on the page asked already (phone Back during a test):
  // the next question is answered "yes" without showing it again.
  var skipOnce = false;

  window.eaConfirm = function (message, opts) {
    if (skipOnce && !(opts && opts.typeWord)) { skipOnce = false; return Promise.resolve(true); }
    return open("confirm", message, opts);
  };
  window.eaAlert = function (message, opts) { return open("alert", message, opts); };
  window.eaConfirmSkipOnce = function (on) { skipOnce = on !== false; };
  // phone Back while a box is open closes the box (as Cancel)
  window.eaDialogClose = function () {
    if (!current) return false;
    close(current.kind === "alert");
    return true;
  };
  window.alert = function (message) { open("alert", message); };
})();
