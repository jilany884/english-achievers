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

  // Light colours set inside pages, as the browser writes them in style=""
  var rgb = function (h) {
    h = h.replace("#", "");
    if (h.length === 3) h = h.split("").map(function (c) { return c + c; }).join("");
    return "rgb(" + parseInt(h.slice(0, 2), 16) + ", " + parseInt(h.slice(2, 4), 16) + ", " + parseInt(h.slice(4, 6), 16) + ")";
  };
  // Some pages write style="" as plain text (background:#fff;...), so both forms are matched
  function bgSel(list) {
    var out = [];
    list.forEach(function (h) {
      [h].concat(h === "#fff" ? ["#ffffff", "white"] : []).forEach(function (raw) {
        out.push('html.ea-dark [style*="background:' + raw + ';" i]');
        out.push('html.ea-dark [style$="background:' + raw + '" i]');
      });
      out.push('html.ea-dark [style*="background: ' + rgb(h) + '"]');
      out.push('html.ea-dark [style*="background-color: ' + rgb(h) + '"]');
    });
    return out.join(",\n");
  }
  function colorSel(list) {
    var out = [];
    list.forEach(function (h) {
      out.push('html.ea-dark [style^="color:' + h + '" i]');
      out.push('html.ea-dark [style*=";color:' + h + '" i]');
      out.push('html.ea-dark [style^="color: ' + rgb(h) + '"]');
      out.push('html.ea-dark [style*=" color: ' + rgb(h) + '"]');
    });
    return out.join(",\n");
  }
  function lineSel(list) {
    var out = [];
    list.forEach(function (h) { out.push('html.ea-dark [style*="solid ' + rgb(h) + '"]'); });
    return out.join(",\n");
  }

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
    "html.ea-dark input,html.ea-dark select,html.ea-dark textarea{background:" + C.panel + "!important;color:" + C.text + "!important;border-color:" + C.line + "!important}",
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
    "html.ea-dark #eaBugBtn{background:" + C.card + "!important;border-color:#5A2A3A!important;color:" + C.red + "!important}",
    // Colours set inside pages
    bgSel(["#fff", "#FAFBFD"]) + "{background:" + C.card + "!important}",
    bgSel(["#F5F7FB", "#F6F7FB", "#F7F8FC", "#F5F6FB", "#F1F3F8", "#F7F8FD", "#F8F9FD", "#F3F6FF", "#F4F6FA"]) + "{background:" + C.panel + "!important}",
    bgSel(["#ECEEFB", "#E8EDFF", "#EEF1F7", "#E6EEFF", "#EEF2FF", "#E5E8F2", "#E9EBF3", "#EEF0FA", "#E1E6EF"]) + "{background:" + C.blueTile + "!important}",
    bgSel(["#FDE8EB", "#FDECEC", "#FFF1EB"]) + "{background:" + C.redTile + "!important}",
    bgSel(["#FFF6E3", "#FFF8EC", "#FFF4E0", "#FFFCF4", "#FFF5E2"]) + "{background:" + C.warnTile + "!important}",
    bgSel(["#E7F8EF", "#EAF7F0", "#E4F5EC"]) + "{background:" + C.okTile + "!important}",
    colorSel(["#111A30", "#10173A", "#17233B", "#202941", "#1A2270", "#141C5E", "#000"]) + "{color:" + C.text + "!important}",
    colorSel(["#5A6482", "#65718A", "#3A4560", "#45506A", "#8992A5", "#4A5175", "#8A94AA", "#888"]) + "{color:" + C.muted + "!important}",
    colorSel(["#283593", "#1746A2", "#344A9A"]) + "{color:" + C.blue + "!important}",
    colorSel(["#C8102E", "#C0392B", "#A30D25", "#9B1C1C", "#B0421F"]) + "{color:" + C.red + "!important}",
    colorSel(["#7A5A12", "#9A6A00", "#7A5300", "#B7791F"]) + "{color:" + C.warn + "!important}",
    colorSel(["#16865B", "#17724B", "#17603F"]) + "{color:" + C.ok + "!important}",
    lineSel(["#E1E6EF", "#E5E8F2", "#E6EAF2", "#D9DDEA", "#EEF0F6", "#F0F2F6", "#DDD", "#F0F2F7", "#EEF1F6",
      "#D5DCE8", "#E7E9F4", "#D5DAE5", "#C9D1E0", "#E3E7EF", "#EBEDF2", "#EEF0F8", "#E6E9F0"]) + "{border-color:" + C.line + "!important}",
    lineSel(["#F5C2C2", "#F3C4CC"]) + "{border-color:#5A2A3A!important}",
    lineSel(["#CFC4A8"]) + "{border-color:#5A4A2A!important}"
  ].join("\n");

  function inject() {
    if (document.getElementById("eaDarkCss")) return;
    var s = document.createElement("style");
    s.id = "eaDarkCss";
    s.textContent = CSS;
    (document.head || root).appendChild(s);
  }

  function apply(on) {
    root.classList.toggle("ea-dark", !!on);
    var meta = document.querySelector('meta[name="theme-color"]');
    if (meta) meta.setAttribute("content", on ? "#0B0F2A" : "#1A2270");
  }

  inject();
  apply(saved());
  document.addEventListener("DOMContentLoaded", function () { apply(saved()); });

  window.eaDark = {
    on: function () { return root.classList.contains("ea-dark"); },
    set: function (on) {
      try { localStorage.setItem(KEY, on ? "1" : "0"); } catch (e) { /* private mode: this visit only */ }
      apply(on);
    }
  };
})();
