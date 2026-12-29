// Remembers which page was opened last (window.eaPage). Loaded first, because
// some pages stop the click before other files can see it.
(function () {
  "use strict";
  window.eaPage = "";
  window.addEventListener("click", function (e) {
    var b = e.target.closest && e.target.closest("[data-page]");
    if (b) window.eaPage = b.dataset.page;
  }, true);
})();
