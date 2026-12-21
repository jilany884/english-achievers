// =====================================================
// SPEED: students do not download the Admin / Teacher parts.
// This phone remembers the role of the last person who logged in
// (script.js saves it). If that was a student, those parts are skipped;
// for anyone else, or before the first login, everything is fetched as
// before. (Loaded with "defer": it still runs before the app's own files.)
// If a teacher or admin then logs in here, script.js opens the app once more.
// =====================================================
(function () {
  var role = "";
  try { role = localStorage.getItem("ea-last-role") || ""; } catch (e) { /* private mode */ }
  window.eaStudentOnly = role === "student";
  if (window.eaStudentOnly) return;
  // fetch them early, together with the other app files
  ["admin-home.js", "teacher-app.js", "tests-admin.js", "admin-reports.js",
   "admin-files.js", "admin-monitor.js", "teacher-tools.js"].forEach(function (f) {
    var l = document.createElement("link");
    l.rel = "modulepreload";
    l.href = f;
    document.head.appendChild(l);
  });
})();
