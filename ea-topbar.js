// =====================================================
// PHONE HEADER – one clean bar for every role
// (Admin, Teacher, Office staff, Student)
//   ☰ menu · logo ............ bell · your picture
// The page's own top row (menu, bell, profile) is hidden on a phone,
// so nothing is shown twice. "About" and "Logout" stay in the side menu.
// Bottom menu on a phone: sits on the bottom edge and the page keeps
// room for it, so it never covers the last cards.
// Only phones (under 600px) change; tablet and laptop look the same as before.
// ea-shell.js (teacher, student, staff) and admin-home.js (admin) call
// window.eaTopbar.set({...}) after login and window.eaTopbar.clear() on logout.
// =====================================================

const $ = id => document.getElementById(id);

const CSS = `
#eaTbMenu,#eaTbMe{display:none}
@media (max-width:599px){
  body.ea-tb-on .topbar{padding:10px 12px!important;gap:8px;justify-content:flex-start!important}
  body.ea-tb-on .topbar .brand{flex:1 1 auto;min-width:0}
  body.ea-tb-on .topbar .ea-head-logo{height:44px;padding:4px 8px}
  body.ea-tb-on .topbar .ea-head-logo img{height:35px}
  body.ea-tb-on .topbar .ea-head-name{flex:1 1 0;overflow:hidden}
  body.ea-tb-on .topbar .ea-head-name b{font-size:clamp(12.5px,3.72vw,17px);letter-spacing:0;overflow:hidden;text-overflow:ellipsis}
  body.ea-tb-on .topbar .ea-head-name span{font-size:clamp(10px,2.85vw,11.5px)}
  @media (max-width:345px){body.ea-tb-on .topbar .ea-head-logo{display:none}}
  body.ea-tb-on #eaTbMenu,body.ea-tb-on #eaTbMe{display:grid;place-items:center;flex:none;width:42px;height:42px;padding:0;margin:0;cursor:pointer;
    -webkit-tap-highlight-color:transparent;font-family:inherit}
  body.ea-tb-on #eaTbMenu{border-radius:12px;border:1px solid rgba(255,255,255,.22);background:rgba(255,255,255,.1);color:#fff}
  body.ea-tb-on #eaTbMe{border-radius:50%;border:2px solid #E0A93A;background:#F2F4FB center/cover no-repeat;color:#141C5E;
    font-weight:800;font-size:14px;line-height:1}
  body.ea-tb-on .topbar #ntBell{display:grid!important;margin:0 0 0 auto!important;width:42px;height:42px}
  body.ea-tb-on .topbar #eaAboutBtn,body.ea-tb-on .topbar #logoutBtn,body.ea-tb-on .topbar #eamTopMenu{display:none!important}
  /* the page's own top row would repeat the menu, bell and profile */
  body.ea-tb-on .hx-top{display:none!important}
  body.ea-tb-on .eamx-top .eam-burger,body.ea-tb-on .eamx-top .eamx-me{display:none!important}
  body.ea-tb-on .eamx-top{margin-top:0}
  /* bottom menu: on the bottom edge, with room left for it */
  html body.ea-tb-on.ea-v2 #bottomNav{left:0!important;right:0!important;bottom:0!important;border-radius:20px 20px 0 0!important;
    padding:8px 6px calc(8px + env(safe-area-inset-bottom))!important;box-shadow:0 -8px 24px rgba(12,18,56,.18)!important}
  body.ea-tb-on main.container{padding-bottom:calc(96px + env(safe-area-inset-bottom))!important}
  body.ea-tb-on.ea-v2 footer{padding-bottom:calc(96px + env(safe-area-inset-bottom))!important}
}
`;

let opts = null;

function css() {
  if ($("eaTbCss")) return;
  const s = document.createElement("style");
  s.id = "eaTbCss";
  s.textContent = CSS;
  document.head.appendChild(s);
}
const initials = n => String(n || "?").trim().split(/\s+/).slice(0, 2).map(w => w[0] || "").join("").toUpperCase() || "?";

function build() {
  const bar = document.querySelector(".topbar");
  if (!bar || !opts) return;
  css();
  let menu = $("eaTbMenu");
  if (!menu) {
    menu = document.createElement("button");
    menu.id = "eaTbMenu";
    menu.type = "button";
    menu.setAttribute("aria-label", "Open menu");
    menu.innerHTML = '<svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" aria-hidden="true"><path d="M4 6h16M4 12h16M4 18h16"/></svg>';
    menu.addEventListener("click", () => { if (opts && opts.menu) opts.menu(); });
    bar.prepend(menu);
  }
  let me = $("eaTbMe");
  if (!me) {
    me = document.createElement("button");
    me.id = "eaTbMe";
    me.type = "button";
    me.addEventListener("click", () => { if (!opts) return; (opts.profile || opts.menu || (() => {}))(); });
    bar.appendChild(me);
  }
  me.setAttribute("aria-label", (opts.name || "My account") + " – my profile");
  me.textContent = opts.photo ? "" : initials(opts.name);
  me.style.backgroundImage = opts.photo ? "url('" + String(opts.photo).replace(/['\\]/g, "") + "')" : "";
}

window.eaTopbar = {
  set(o) {
    opts = o || {};
    document.body.classList.add("ea-tb-on");
    build();
    // the bell is added a moment after login; keep the picture last in the row
    setTimeout(() => { const me = $("eaTbMe"), bar = document.querySelector(".topbar"); if (me && bar && opts) bar.appendChild(me); }, 1500);
  },
  clear() {
    opts = null;
    document.body.classList.remove("ea-tb-on");
  }
};
