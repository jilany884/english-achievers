// English Achievers – safety net against "script in a name / text" attacks (XSS).
// Loaded first (before every other script). Every time the app puts HTML on the
// page (innerHTML, outerHTML, insertAdjacentHTML), anything that could run code
// is removed first: <script>, <iframe>, <object>, on…="" handlers, javascript: links.
// Normal text, formatting, pictures and links keep working.
(function () {
  "use strict";
  if (window.__eaSafeHtml) return;
  window.__eaSafeHtml = true;

  // Clickjacking: another website must not show our app inside a hidden frame
  try {
    if (window.top !== window.self) {
      var sameSite = false;
      try { sameSite = window.top.location.origin === location.origin; } catch (e) { /* other site */ }
      if (!sameSite) { document.documentElement.style.visibility = "hidden"; window.top.location = location.href; }
    }
  } catch (e) { /* ignore */ }

  var BAD_TAGS = { SCRIPT: 1, IFRAME: 1, FRAME: 1, FRAMESET: 1, OBJECT: 1, EMBED: 1, APPLET: 1,
    BASE: 1, META: 1, LINK: 1, PORTAL: 1, FENCEDFRAME: 1 };
  var URL_ATTRS = { href: 1, src: 1, action: 1, formaction: 1, data: 1, poster: 1, background: 1,
    ping: 1, cite: 1, "xlink:href": 1, codebase: 1, lowsrc: 1, dynsrc: 1 };
  var RAW = { STYLE: 1, SCRIPT: 1, TEXTAREA: 1, TITLE: 1, XMP: 1, NOSCRIPT: 1, NOEMBED: 1, NOFRAMES: 1, PLAINTEXT: 1 };
  var SVG = "http://www.w3.org/2000/svg";

  function badUrl(v) {
    var s = String(v).replace(/[\u0000- \u007f- ]+/g, "").toLowerCase();
    if (/^(javascript|vbscript|livescript|mocha):/.test(s)) return true;
    if (/^data:/.test(s) && !/^data:(image\/(png|jpe?g|gif|webp|bmp|avif)|audio\/|video\/)/.test(s)) return true;
    return false;
  }

  function cleanTree(root) {
    var all = root.querySelectorAll("*");
    for (var i = all.length - 1; i >= 0; i--) {
      var el = all[i];
      var tag = (el.localName || "").toUpperCase();
      if (BAD_TAGS[tag]) { el.remove(); continue; }
      // SVG animation that rewrites links
      if ((tag === "ANIMATE" || tag === "SET" || tag === "ANIMATETRANSFORM" || tag === "ANIMATEMOTION") &&
          /href|^on/i.test(el.getAttribute("attributeName") || "")) { el.remove(); continue; }
      var attrs = el.attributes;
      for (var j = attrs.length - 1; j >= 0; j--) {
        var name = attrs[j].name.toLowerCase();
        if (name.indexOf("on") === 0 || name === "srcdoc" || name === "formaction") { el.removeAttribute(attrs[j].name); continue; }
        if (URL_ATTRS[name] && badUrl(attrs[j].value)) { el.removeAttribute(attrs[j].name); continue; }
        if (name === "srcset" && /javascript:|vbscript:/i.test(attrs[j].value)) { el.removeAttribute(attrs[j].name); continue; }
        if (name === "style" && /expression\s*\(|javascript:|behavior\s*:|-moz-binding/i.test(attrs[j].value)) { el.removeAttribute(attrs[j].name); }
      }
    }
  }

  var tplInner = Object.getOwnPropertyDescriptor(Element.prototype, "innerHTML");
  var outer = Object.getOwnPropertyDescriptor(Element.prototype, "outerHTML");
  var adjacent = Element.prototype.insertAdjacentHTML;
  if (!tplInner || !tplInner.set) return;

  // Returns safe HTML for putting inside `context`
  function clean(html, context) {
    if (html == null) return html;
    var s = String(html);
    if (s.indexOf("<") === -1 && s.indexOf("&") === -1) return s;        // plain text: nothing to do
    var t = document.createElement("template");                           // inert: nothing runs here
    var inSvg = context && context.namespaceURI === SVG && context.localName !== "foreignObject";
    if (inSvg) {
      tplInner.set.call(t, "<svg>" + s + "</svg>");
      var box = t.content.firstElementChild;
      cleanTree(t.content);
      return box ? tplInner.get.call(box) : "";
    }
    tplInner.set.call(t, s);
    cleanTree(t.content);
    return tplInner.get.call(t);
  }
  window.eaCleanHtml = function (html) { return clean(html, null); };

  Object.defineProperty(Element.prototype, "innerHTML", {
    configurable: true, enumerable: tplInner.enumerable,
    get: function () { return tplInner.get.call(this); },
    set: function (v) {
      if (RAW[(this.localName || "").toUpperCase()] && this.namespaceURI !== SVG) {
        if ((this.localName || "").toLowerCase() === "script") return;   // never write code into a <script>
        return tplInner.set.call(this, v);
      }
      return tplInner.set.call(this, clean(v, this));
    }
  });

  if (outer && outer.set) {
    Object.defineProperty(Element.prototype, "outerHTML", {
      configurable: true, enumerable: outer.enumerable,
      get: function () { return outer.get.call(this); },
      set: function (v) { return outer.set.call(this, clean(v, this.parentElement)); }
    });
  }

  if (adjacent) {
    Element.prototype.insertAdjacentHTML = function (pos, v) {
      var p = String(pos).toLowerCase();
      var ctx = (p === "beforebegin" || p === "afterend") ? this.parentElement : this;
      return adjacent.call(this, pos, clean(v, ctx));
    };
  }

  // A few other ways HTML can reach the page
  if (window.Range && Range.prototype.createContextualFragment) {
    var ccf = Range.prototype.createContextualFragment;
    Range.prototype.createContextualFragment = function (v) { return ccf.call(this, clean(v, null)); };
  }
  if (window.ShadowRoot) {
    var sr = Object.getOwnPropertyDescriptor(ShadowRoot.prototype, "innerHTML");
    if (sr && sr.set) Object.defineProperty(ShadowRoot.prototype, "innerHTML", {
      configurable: true, get: function () { return sr.get.call(this); },
      set: function (v) { return sr.set.call(this, clean(v, null)); }
    });
  }
  var dw = document.write, dwl = document.writeln;
  document.write = function () { return dw.call(document, clean(Array.prototype.join.call(arguments, ""), null)); };
  document.writeln = function () { return dwl.call(document, clean(Array.prototype.join.call(arguments, ""), null)); };
})();
