# Turns a copy of the main site into the TEST site (test.englishachievers.com).
# Runs only inside the "Deploy test site" workflow. The main site is never changed.
import json, re, pathlib

TEST_CONFIG = """const firebaseConfig = {
  apiKey: "AIzaSyCQZL-KEdHnXglseXvU9DRkxy35yvcCb7w",
  authDomain: "english-achievers-test.firebaseapp.com",
  databaseURL: "https://english-achievers-test-default-rtdb.firebaseio.com",
  projectId: "english-achievers-test",
  storageBucket: "english-achievers-test.firebasestorage.app",
  messagingSenderId: "732607676572",
  appId: "1:732607676572:web:77983f113044ecc0bf2d59"
};"""

root = pathlib.Path(".")

fb = root / "firebase.js"
text = fb.read_text(encoding="utf8")
new, n = re.subn(r"const firebaseConfig = \{.*?\};", TEST_CONFIG, text, count=1, flags=re.S)
assert n == 1, "firebaseConfig not found in firebase.js"
# The App Check key belongs to the main Firebase project and the main domain,
# so it cannot work on the test site: switch App Check off there.
new, n = re.subn(r'const APP_CHECK_SITE_KEY = "[^"]*";', 'const APP_CHECK_SITE_KEY = "";', new, count=1)
assert n == 1, "APP_CHECK_SITE_KEY not found in firebase.js"
fb.write_text(new, encoding="utf8")

for f in root.glob("*.js"):
    t = f.read_text(encoding="utf8")
    if "english-achievers-33cd0" in t:
        f.write_text(t.replace("english-achievers-33cd0", "english-achievers-test"), encoding="utf8")

idx = root / "index.html"
h = idx.read_text(encoding="utf8")
h = h.replace("<head>", '<head>\n<meta name="robots" content="noindex,nofollow">', 1)
# App Check is off on the test site, so do not fetch its file early there
h, n = re.subn(r'\n *<link [^>]*data-app-check>', "", h)
assert n == 2, "App Check preload lines not found in index.html"
# a thin red line at the very top of the page (not over the bottom menu)
banner = ('<div id="eaTestStrip" style="background:#C0392B;color:#fff;text-align:center;font:bold 11px/18px sans-serif;'
          'padding-top:env(safe-area-inset-top);pointer-events:none">TEST SITE · not the real app</div>')
assert h.count("<body>") == 1, "<body> not found in index.html"
h = h.replace("<body>", "<body>\n" + banner, 1)
idx.write_text(h, encoding="utf8")

mf = root / "manifest.json"
m = json.loads(mf.read_text(encoding="utf8"))
m["name"] = "EA Test"
m["short_name"] = "EA Test"
mf.write_text(json.dumps(m, ensure_ascii=False, indent=2), encoding="utf8")

c = root / "CNAME"
if c.exists():
    c.unlink()
print("Test site ready")
