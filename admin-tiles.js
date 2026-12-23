// Admin buttons as modern tiles (was inline in index.html)
(function () {
  var SUBTITLES = {
    adminStudents: "Approve, batch & course",
    adminProfiles: "Photo, contact & bands",
    adminTeachers: "Accounts & batches",
    adminBatches: "Create & manage",
    adminListening: "Tests, audio & results",
    adminReading: "Tests & results",
    adminWriting: "Questions & scoring",
    adminSpeaking: "Tests & band scores",
    adminNotices: "Notice line, pop-up, PDF",
    adminMock: "Exam days, slots & bands",
    manageMaterials: "Lessons & word lists",
    adminAcademic: "Batch statistics",
    adminHomework: "All assignments",
    adminActivities: "Live feed",
    adminAuditLogs: "Live, students, teachers, batches, accounts",
    adminTeacherActivities: "By teacher",
    adminStudentActivities: "By student",
    adminEnrollmentHistory: "Batch changes",
    adminAccountHistory: "Approvals & status",
    adminBatchProgress: "Progress by batch",
    adminReports: "Download data",
    adminBugs: "Problems sent by users",
    adminComplaints: "Complaints & feedback",
    adminPromos: "Batch, mock & offer pop-ups",
    adminEnquiries: "People who asked about a course",
    modelAnswers: "Good answers for Writing questions",
    adminAnswers: "Questions to the teachers",
    adminHolidays: "Days with no class",
    adminLeave: "Students who cannot come",
    adminExpenses: "Fees, expenses & what is left",
    adminCare: "Missed classes, homework, lower band",
    adminPayments: "Fees, payments & receipts",
    adminStaff: "Office staff & their jobs",
    adminCourses: "Name, fee & length",
    adminShortCourses: "Daily plan & enroll requests",
    adminSettings: "Name, address & phone",
    adminBackup: "Download data & month numbers",
    leaderboard: "Points by batch",
    studyFiles: "PDF, pictures & links"
  };
  var PRACTICE_ORDER = ["adminMock", "adminListening", "adminReading", "adminWriting", "adminSpeaking", "manageMaterials"];

  function tile(button) {
    if (button.dataset.tile || button.hidden) return;
    button.dataset.tile = "1";
    var label = button.querySelector("span");
    var labelText = label ? label.textContent.trim() : button.textContent.trim();
    var icon = "";
    button.childNodes.forEach(function (node) {
      if (!icon && node.nodeType === 3 && node.textContent.trim()) icon = node.textContent.trim();
    });
    if (icon === "›") icon = "";
    button.innerHTML = "";
    function part(cls, text) {
      var el = document.createElement("span");
      el.className = cls;
      el.textContent = text;
      button.appendChild(el);
    }
    part("ea-tile-icon", icon || "•");
    part("ea-tile-label", labelText);
    if (SUBTITLES[button.dataset.page]) part("ea-tile-sub", SUBTITLES[button.dataset.page]);
    part("ea-tile-arrow", "›");
  }

  function organise() {
    var admin = document.getElementById("adminDashboard");
    if (!admin) return;

    admin.querySelectorAll(".ea-tiles .tool-item").forEach(tile);

    // Keep practice tiles in a fixed order
    var box = document.getElementById("eaPracticeTiles");
    if (box) {
      var current = Array.prototype.map.call(box.children, function (b) { return b.dataset.page; });
      var wanted = current.slice().sort(function (x, y) {
        var ix = PRACTICE_ORDER.indexOf(x), iy = PRACTICE_ORDER.indexOf(y);
        if (x === "adminTestResults") return 1;
        if (y === "adminTestResults") return -1;
        return (ix < 0 ? 99 : ix) - (iy < 0 ? 99 : iy);
      });
      if (current.join() !== wanted.join()) {
        wanted.forEach(function (page) {
          var b = box.querySelector('[data-page="' + page + '"]');
          if (b) box.appendChild(b);
        });
      }
    }

    // Some tiles belong to another group
    var people = document.getElementById("eaPeopleTiles");
    var notice = admin.querySelector('#eaPracticeTiles [data-page="adminNotices"]');
    if (people && notice) people.appendChild(notice);
    var promo = admin.querySelector('#eaPracticeTiles [data-page="adminPromos"]');
    if (people && promo) people.appendChild(promo);

    // Beta problem reports sit with Reports
    var bugs = admin.querySelector('#eaPracticeTiles [data-page="adminBugs"]');
    var reports = admin.querySelector('[data-page="adminReports"]');
    if (bugs && reports && reports.parentNode) reports.parentNode.appendChild(bugs);
    var cf = admin.querySelector('#eaPracticeTiles [data-page="adminComplaints"]');
    if (cf && reports && reports.parentNode) reports.parentNode.appendChild(cf);

    // Live Online Users panel goes under the hero
    var panel = document.getElementById("adminOnlinePanel");
    var hero = admin.querySelector(".ea-hero");
    if (panel && hero && hero.nextElementSibling !== panel) hero.after(panel);
  }

  var busy = false;
  var observer = new MutationObserver(function () {
    if (busy) return;
    busy = true;
    requestAnimationFrame(function () { organise(); busy = false; });
  });

  function start() {
    var admin = document.getElementById("adminDashboard");
    if (!admin) return;
    organise();
    observer.observe(admin, { childList: true, subtree: true });
  }

  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", start);
  else start();
})();
