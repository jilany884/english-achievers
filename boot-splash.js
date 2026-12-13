// Splash and "could not connect" screen (was inline in index.html)
  // If the login design could not load, show the plain login form after 4 seconds
  setTimeout(function () { document.documentElement.classList.add("ea-login-ready"); }, 4000);
  // Never stay longer than 15 seconds, even if something goes wrong
  setTimeout(function () { var s = document.getElementById("eaSplash"); if (s) s.remove(); }, 15000);
  // The app's server files did not load at all (no internet, or the network blocks them)
  setTimeout(function () {
    if (window.eaFirebaseOk || document.getElementById("eaLoadFail")) return;
    var d = document.createElement("div");
    d.id = "eaLoadFail";
    d.setAttribute("role", "alert");
    d.style.cssText = "position:fixed;inset:0;z-index:10060;background:#F7F8FD;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:14px;padding:24px;text-align:center;font:16px/1.5 system-ui,Arial,sans-serif;color:#141A3D";
    d.innerHTML = '<div style="font-size:44px">📶</div><b style="font-size:20px">Could not connect</b>' +
      '<div style="max-width:340px;color:#4A5175">English Achievers needs the internet. Check your Wi-Fi or mobile data, then try again.</div>' +
      '<button type="button" style="border:0;border-radius:12px;padding:12px 22px;background:#1A2270;color:#fff;font:700 15px system-ui,Arial">Try again</button>';
    d.querySelector("button").addEventListener("click", function () { location.reload(); });
    document.body.appendChild(d);
  }, 16000);
