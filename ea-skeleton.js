// =====================================================
// ENGLISH ACHIEVERS – LOADING SHAPES
// While a list loads, pages write "Loading questions..." and the like.
// This shows grey card shapes in its place instead (style.css .ea-skel),
// and takes them away as soon as the real content arrives.
// Only big text areas get it; small spots (buttons, menus) keep the word.
// =====================================================
(function () {
  "use strict";
  var WORD = /^\s*Loading\b[^\n]{0,45}?(\.\.\.|…)\s*$/;

  function fits(el) {
    if (!el || el.nodeType !== 1) return false;
    if (el.tagName !== "DIV" && el.tagName !== "P") return false;
    if (el.children.length) return false;
    if (!WORD.test(el.textContent || "")) return false;
    if (el.closest("button, select, .ea-dlg, .bottom-nav")) return false;
    return el.offsetWidth >= 200;
  }

  function mark(el) { if (fits(el)) el.classList.add("ea-skel"); }

  function check(root) {
    if (!root || root.nodeType !== 1) return;
    if ((root.textContent || "").indexOf("Loading") < 0) return;
    mark(root);
    var list = root.querySelectorAll("div, p");
    for (var i = 0; i < list.length && i < 400; i++) mark(list[i]);
  }

  function sweep() {
    var on = document.querySelectorAll(".ea-skel");
    for (var i = 0; i < on.length; i++) {
      var el = on[i];
      if (el.children.length || !WORD.test(el.textContent || "")) el.classList.remove("ea-skel");
    }
  }

  var queued = false, todo = [], near = [];
  function run() {
    queued = false;
    var list = todo, list2 = near; todo = []; near = [];
    sweep();
    for (var i = 0; i < list2.length; i++) mark(list2[i]);   // text changed: only that element
    for (var k = 0; k < list.length; k++) check(list[k]);    // new parts of the page: look inside
  }

  function start() {
    var obs = new MutationObserver(function (records) {
      for (var i = 0; i < records.length; i++) {
        var r = records[i];
        var t = r.type === "characterData" ? r.target.parentElement : r.target;
        if (t) near.push(t);
        for (var j = 0; j < r.addedNodes.length; j++) {
          if (r.addedNodes[j].nodeType === 1) todo.push(r.addedNodes[j]);
        }
      }
      if (!queued) { queued = true; requestAnimationFrame(run); }
    });
    obs.observe(document.body, { childList: true, subtree: true, characterData: true });
    check(document.body);
  }

  if (document.body) start();
  else document.addEventListener("DOMContentLoaded", start);
})();
