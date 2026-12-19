// =====================================================
// ENGLISH ACHIEVERS – DARK MODE
// Off until the student turns it on in Profile. The choice is kept
// on this device (localStorage) and applied before the page draws,
// so the screen never flashes white.
// Works by giving <html> the class "ea-dark" and swapping the light
// colours the app uses (also the ones set inside each page) for dark ones.
// Other files use: window.eaDark.on() and window.eaDark.set(true/false)
// =====================================================
(function () {
  "use strict";
  var KEY = "ea-dark-mode";
  var root = document.documentElement;

  function saved() {
    try { return localStorage.getItem(KEY) === "1"; } catch (e) { return false; }
  }

  // Dark colours (same family as the logo blue and red)
  var C = {
    bg: "#0E1226", card: "#1A2040", panel: "#141936", line: "#2A3158",
    text: "#EEF0FA", muted: "#9AA3C7", blueTile: "#252C5A", blue: "#A9B4FF",
    redTile: "#3A1A2A", red: "#FF7A8E", warnTile: "#3A3018", warn: "#F2D58A",
    okTile: "#16352A", ok: "#7CE0A8"
  };

  var CSS = [
    "html.ea-dark{color-scheme:dark}",
    "html.ea-dark body{background:" + C.bg + "!important;color:" + C.text + "}",
    "html.ea-dark .welcome h1,html.ea-dark .status-card h1,html.ea-dark .auth-card h2,html.ea-dark .auth-card h3," +
      "html.ea-dark .skill-card strong,html.ea-dark footer strong,html.ea-dark .dashboard-heading h1," +
      "html.ea-dark .section-heading h2,html.ea-dark #pageContent h2,html.ea-dark #pageContent h3{color:" + C.text + "}",
    "html.ea-dark .dashboard-heading h1 span#userName,html.ea-dark .batch-label{color:" + C.blue + "!important}",
    "html.ea-dark .auth-card,html.ea-dark .status-card,html.ea-dark .tab.active,html.ea-dark .tool-item{background:" + C.card + "!important;color:" + C.text + "!important}",
    "html.ea-dark #studentDashboard .skill-card{background:" + C.card + "!important;border-color:" + C.line + "!important;box-shadow:none}",
    "html.ea-dark #studentDashboard .skill-card > span:first-child{background:" + C.blueTile + ";color:" + C.blue + "}",
    "html.ea-dark #studentDashboard .skill-card[data-page=\"reading\"] > span:first-child," +
      "html.ea-dark #studentDashboard .skill-card[data-page=\"speaking\"] > span:first-child{background:" + C.redTile + ";color:" + C.red + "}",
    "html.ea-dark #studentDashboard .skill-card span,html.ea-dark #studentDashboard .skill-card small{color:" + C.muted + "}",
    "html.ea-dark .auth-tabs{background:" + C.panel + "}",
    "html.ea-dark .avatar{background-color:" + C.blueTile + "!important;color:" + C.blue + "}",
    "html.ea-dark{color-scheme:dark}",
    // phones (Android WebView/Chrome) can keep a dark text fill in boxes: set it too
    "html.ea-dark input,html.ea-dark select,html.ea-dark textarea{background:" + C.panel + "!important;color:" + C.text + "!important;-webkit-text-fill-color:" + C.text + "!important;caret-color:" + C.text + ";opacity:1!important;border-color:" + C.line + "!important}",
    "html.ea-dark input::placeholder,html.ea-dark textarea::placeholder{-webkit-text-fill-color:" + C.muted + "!important}",
    "html.ea-dark input::placeholder,html.ea-dark textarea::placeholder{color:" + C.muted + "}",
    "html.ea-dark hr{border-top-color:" + C.line + "}",
    // "More" round icons and quick actions on Home
    "html.ea-dark #studentDashboard .tools-list.ea-more .tool-item .ea-ic,html.ea-dark .ux-q i{background:" + C.card + "!important;border-color:" + C.line + ";box-shadow:none}",
    "html.ea-dark #studentDashboard .tools-list.ea-more .tool-item .ea-ic{color:" + C.blue + "}",
    "html.ea-dark #studentDashboard .tools-list.ea-more .tool-item:nth-child(even) .ea-ic,html.ea-dark .ux-q:nth-child(even) i{color:" + C.red + "}",
    "html.ea-dark .ux-q i{color:" + C.blue + "}",
    "html.ea-dark #studentDashboard .tools-list.ea-more .tool-item span,html.ea-dark .ux-q{color:" + C.text + "!important}",
    "html.ea-dark .ux-q i em{border-color:" + C.bg + "}",
    // Bottom bar (phone and tablet)
    "html.ea-dark .bottom-nav{background:" + C.panel + "!important;border-top-color:" + C.line + "!important;box-shadow:none}",
    "@media (max-width:1179px){html.ea-dark #bottomNav button.ea-active,html.ea-dark #bottomNav button.ea-active small{color:" + C.blue + "!important}}",
    "@media (min-width:1180px){html.ea-dark body:not(.ea-auth-on) #bottomNav{background:transparent!important}}",
    // Report button
    "html.ea-dark #eaBugBtn{background:" + C.card + "!important;border-color:#5A2A3A!important;color:" + C.red + "!important}"
  ].join("\n");

  function inject() {
    if (document.getElementById("eaDarkCss")) return;
    var s = document.createElement("style");
    s.id = "eaDarkCss";
    s.textContent = CSS;
    (document.head || root).appendChild(s);
  }


  // ---------- Colours set by each page and module ----------
  // The app sets many colours inside its pages and in small stylesheets of
  // its own. While dark mode is on, every light background is turned dark,
  // and dark text that ends up on a dark background is made light.
  // Strong colours (blue and red buttons, the gold Part button) stay as they are.
  var SVG_NS = "http://www.w3.org/2000/svg";
  var SKIP = ".rc-wrap,.ct-wrap,.am-wrap,#bottomNav,.topbar,[data-ea-nodark]";
  var KEEP_BG = '[class*="logo"],.brand-icon,#eaBetaBadge,img,video,canvas,iframe';
  var savedProps = new WeakMap();
  var observer = null;
  var queue = new Set();
  var scheduled = false;

  function parse(v) {
    var m = /rgba?\(([\d.]+),\s*([\d.]+),\s*([\d.]+)(?:,\s*([\d.]+))?/.exec(v || "");
    return m ? { r: +m[1], g: +m[2], b: +m[3], a: m[4] === undefined ? 1 : +m[4] } : null;
  }
  function lum(c) {
    var f = function (x) { x /= 255; return x <= 0.03928 ? x / 12.92 : Math.pow((x + 0.055) / 1.055, 2.4); };
    return 0.2126 * f(c.r) + 0.7152 * f(c.g) + 0.0722 * f(c.b);
  }
  function hsl(c) {
    var r = c.r / 255, g = c.g / 255, b = c.b / 255;
    var max = Math.max(r, g, b), min = Math.min(r, g, b), l = (max + min) / 2, h = 0, s = 0, d = max - min;
    if (d) {
      s = d / (1 - Math.abs(2 * l - 1));
      h = max === r ? ((g - b) / d) % 6 : max === g ? (b - r) / d + 2 : (r - g) / d + 4;
      h = Math.round(h * 60); if (h < 0) h += 360;
    }
    return { h: h, s: s, l: l };
  }
  function darkBg(c) {
    var x = hsl(c);
    if (x.s < 0.25 || x.l > 0.96) return x.l > 0.99 ? C.card : C.panel;
    return "hsl(" + x.h + "," + Math.round(Math.min(x.s, 0.42) * 100) + "%,22%)";
  }
  function lightText(c) {
    var x = hsl(c);
    if (x.l < 0.22) return C.text;
    if (x.s < 0.2) return C.muted;
    return "hsl(" + x.h + "," + Math.round(Math.min(x.s, 0.9) * 100) + "%,78%)";
  }

  // An element whose colours the page keeps changing back is left alone
  // after a few rounds, so the two never fight without end.
  var fights = new WeakMap();
  var gaveUp = new WeakSet();
  function fought(el) {
    var now = Date.now(), f = fights.get(el);
    if (!f || now - f.t > 5000) f = { n: 0, t: now };
    f.n += 1;
    fights.set(el, f);
    if (f.n >= 4) gaveUp.add(el);
  }

  function setProp(el, prop, val) {
    if (gaveUp.has(el)) return;
    var rec = savedProps.get(el) || {};
    if (!rec[prop]) rec[prop] = [el.style.getPropertyValue(prop), el.style.getPropertyPriority(prop)];
    var before = el.style.getPropertyValue(prop), beforeP = el.style.getPropertyPriority(prop);
    el.style.setProperty(prop, val, "important");
    var after = el.style.getPropertyValue(prop);
    if (after === before && beforeP === "important" && rec[prop][2] === after) return;   // already ours
    rec[prop][2] = after;
    savedProps.set(el, rec);
    if (!el.hasAttribute("data-ea-dk")) el.setAttribute("data-ea-dk", "");
  }
  // The page changed an element we coloured. Anything the page wrote over
  // now belongs to the page; the rest stays as we set it.
  function pageChanged(el) {
    var rec = savedProps.get(el);
    if (!rec) return;
    var lost = false;
    Object.keys(rec).forEach(function (prop) {
      if (el.style.getPropertyValue(prop) !== rec[prop][2]) { delete rec[prop]; lost = true; }
    });
    if (lost) fought(el);
  }
  function restore(el) {
    var rec = savedProps.get(el);
    if (rec) {
      Object.keys(rec).forEach(function (prop) {
        var r = rec[prop];
        if (el.style.getPropertyValue(prop) !== r[2]) return;   // the page changed it since
        if (r[0]) el.style.setProperty(prop, r[0], r[1]); else el.style.removeProperty(prop);
      });
      savedProps.delete(el);
    }
    el.removeAttribute("data-ea-dk");
  }

  function skip(el) {
    return el.namespaceURI === SVG_NS || el === root || el === document.body || !!el.closest(SKIP);
  }

  // background behind an element (its own or the nearest parent's)
  function behind(el, cache) {
    var chain = [], node = el, found = null;
    while (node && node.nodeType === 1) {
      if (cache.has(node)) { found = cache.get(node); break; }
      chain.push(node);
      var cs = getComputedStyle(node);
      var c = parse(cs.backgroundColor);
      if (c && c.a > 0.5) { found = c; break; }
      if (cs.backgroundImage && cs.backgroundImage.indexOf("gradient") >= 0) {
        found = parse(cs.backgroundImage.slice(cs.backgroundImage.indexOf("rgb")));
        if (found) break;
      }
      node = node.parentElement;
    }
    if (!found) found = { r: 14, g: 18, b: 38, a: 1 };
    chain.forEach(function (n) { cache.set(n, found); });
    return found;
  }

  function paintBg(el) {
    var cs = getComputedStyle(el);
    if (!el.matches(KEEP_BG) && cs.backgroundImage === "none") {
      var c = parse(cs.backgroundColor);
      if (c && c.a > 0.5 && lum(c) > 0.7) setProp(el, "background-color", darkBg(c));
    }
    ["top", "right", "bottom", "left"].forEach(function (side) {
      if (!(parseFloat(cs["border-" + side + "-width"]) > 0)) return;
      var b = parse(cs["border-" + side + "-color"]);
      if (b && b.a > 0.3 && lum(b) > 0.55) setProp(el, "border-" + side + "-color", C.line);
    });
  }
  function paintText(el, cache) {
    var c = parse(getComputedStyle(el).color);
    if (c && lum(c) < 0.3 && lum(behind(el, cache)) < 0.12) setProp(el, "color", lightText(c));
  }

  function flush() {
    scheduled = false;
    if (!root.classList.contains("ea-dark")) { queue.clear(); return; }
    var list = [], seen = new Set();
    queue.forEach(function (start) {
      if (!start.isConnected) return;
      [start].concat(Array.prototype.slice.call(start.querySelectorAll("*"))).forEach(function (el) {
        if (!seen.has(el) && !skip(el)) { seen.add(el); list.push(el); }
      });
    });
    queue.clear();
    list.forEach(paintBg);
    var cache = new Map();
    list.forEach(function (el) { paintText(el, cache); });
    if (observer) observer.takeRecords();   // our own changes
  }
  function later(el) {
    queue.add(el);
    if (!scheduled) { scheduled = true; requestAnimationFrame(flush); }
  }

  function startWatching() {
    if (observer || !document.body) return;
    observer = new MutationObserver(function (records) {
      records.forEach(function (m) {
        if (m.type === "childList") {
          m.addedNodes.forEach(function (n) { if (n.nodeType === 1) later(n); });
        } else if (m.target.nodeType === 1 && m.target !== root) {
          if (gaveUp.has(m.target)) return;
          if (m.attributeName === "style") pageChanged(m.target);
          later(m.target);
        }
      });
    });
    observer.observe(document.body, { childList: true, subtree: true, attributes: true, attributeFilter: ["class", "style"] });
    later(document.body);
  }
  function stopWatching() {
    if (observer) { observer.disconnect(); observer = null; }
    queue.clear();
    Array.prototype.forEach.call(document.querySelectorAll("[data-ea-dk]"), restore);
  }

  function apply(on) {
    root.classList.toggle("ea-dark", !!on);
    if (on) startWatching(); else stopWatching();
    var meta = document.querySelector('meta[name="theme-color"]');
    if (meta) meta.setAttribute("content", on ? "#0B0F2A" : "#1A2270");
  }

  // The Login page always keeps its own red design (verify.js pauses dark mode there)
  var paused = false;

  inject();
  apply(saved());
  document.addEventListener("DOMContentLoaded", function () { apply(paused ? false : saved()); });

  window.eaDark = {
    on: function () { return root.classList.contains("ea-dark"); },
    set: function (on) {
      try { localStorage.setItem(KEY, on ? "1" : "0"); } catch (e) { /* private mode: this visit only */ }
      apply(paused ? false : on);
    },
    pause: function (p) {
      if (paused === !!p) return;
      paused = !!p;
      apply(paused ? false : saved());
    }
  };
})();
