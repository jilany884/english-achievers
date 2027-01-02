// =====================================================
// ENGLISH ACHIEVERS – PREMIUM LOOK (v2)
// One look for Student, Teacher and Admin, with its own layout
// for each screen size:
//   - phone (under 600px):  floating dark menu at the bottom
//   - tablet (600–1023px):  icon menu down the left side
//   - laptop (1024px+):     dark side menu with words
// Also: deep blue cards with gold, a gold ring with the estimated
// band on the student home, white cards with a soft edge and the
// Inter font.
// Only the look changes: every button keeps its old job.
// Turn it off on one device: localStorage "ea-v2-off" = "1".
// =====================================================

const OFF = (() => { try { return localStorage.getItem("ea-v2-off") === "1"; } catch (e) { return false; } })();

const GOLD = "linear-gradient(135deg,#F7D774,#E0A93A)";

const CSS = `
body.ea-v2{font-family:"Inter",system-ui,-apple-system,"Segoe UI",Roboto,Arial,sans-serif;background:#F4F6FB;letter-spacing:-.1px}
body.ea-v2 button,body.ea-v2 input,body.ea-v2 select,body.ea-v2 textarea{font-family:inherit}

/* ---------- header ---------- */
body.ea-v2 .topbar{background:linear-gradient(120deg,#151D57,#1F2B7A 60%,#283593)!important;box-shadow:0 2px 0 #E0A93A!important}

/* ---------- big blue cards (student, teacher) ---------- */
body.ea-v2 #studentDashboard .hero-card,body.ea-v2 #teacherDashboard .hero-card{position:relative;overflow:hidden;border-radius:22px!important;
  background:linear-gradient(135deg,#1F2B7A 0%,#151D57 55%,#0C1238 100%)!important;box-shadow:0 14px 30px rgba(12,18,56,.28)!important}
body.ea-v2 #studentDashboard .hero-card::before,body.ea-v2 #teacherDashboard .hero-card::before{content:"";position:absolute;width:230px;height:230px;
  border-radius:50%;right:-80px;top:-100px;background:rgba(242,196,90,.12);pointer-events:none}
body.ea-v2 #studentDashboard .hero-card::after,body.ea-v2 #teacherDashboard .hero-card::after{content:"";position:absolute;width:150px;height:150px;
  border-radius:50%;right:30px;bottom:-90px;background:rgba(255,255,255,.06);pointer-events:none}
body.ea-v2 #studentDashboard .hero-card > *,body.ea-v2 #teacherDashboard .hero-card > *{position:relative;z-index:1}
body.ea-v2 .hero-card .hero-tag{color:#F2C45A!important;letter-spacing:.12em}
body.ea-v2 .ux-strip{background:rgba(255,255,255,.08)!important;border-color:rgba(255,255,255,.14)!important}
body.ea-v2 .ux-strip > div:nth-child(2) b{color:#F2C45A}
body.ea-v2 .ux-hero-btn{background:${GOLD}!important;color:#3A2600!important;box-shadow:0 2px 0 #B9862A}

/* gold ring with the estimated band (student) */
.v2-ring{position:absolute!important;top:16px;right:16px;width:96px;height:96px;z-index:2!important;pointer-events:none}
.v2-ring svg{display:block;width:96px;height:96px}
.v2-ring b{position:absolute;inset:0;display:flex;flex-direction:column;align-items:center;justify-content:center;line-height:1;
  font-size:24px;font-weight:800;color:#fff;letter-spacing:-.5px}
.v2-ring small{display:block;margin-top:4px;font-size:9px;font-weight:700;letter-spacing:.12em;color:#AEB7E6}
@media (max-width:420px){.v2-ring{width:80px;height:80px;top:14px;right:14px}.v2-ring svg{width:80px;height:80px}.v2-ring b{font-size:20px}
  body.ea-v2 #studentDashboard .hero-card.v2-has-ring .hero-tag,body.ea-v2 #studentDashboard .hero-card.v2-has-ring h2{padding-right:90px}}
body.ea-v2 #studentDashboard .hero-card.v2-has-ring .hero-tag,
body.ea-v2 #studentDashboard .hero-card.v2-has-ring h2{padding-right:108px}

/* ---------- white cards: round corners and a soft edge at the bottom ---------- */
html:not(.ea-dark) body.ea-v2 #studentDashboard .skill-card,
html:not(.ea-dark) body.ea-v2 #clHome:not(.live),
html:not(.ea-dark) body.ea-v2 #eaMyTests,
html:not(.ea-dark) body.ea-v2 .ea-box,
html:not(.ea-dark) body.ea-v2 .ea-tcard,
html:not(.ea-dark) body.ea-v2 .tp-card,
html:not(.ea-dark) body.ea-v2 .eam-card,
html:not(.ea-dark) body.ea-v2 .eam-kpi{background:#fff!important;border:1px solid #E7EBF3!important;border-bottom:3px solid #DDE3EE!important;
  box-shadow:0 8px 22px rgba(15,26,61,.06)!important;border-radius:18px!important}
body.ea-v2 #studentDashboard .skill-card .ea-band{background:${GOLD}!important;color:#3A2600!important;font-weight:800}
body.ea-v2 #studentDashboard .skill-card strong{font-weight:700}
body.ea-v2 .section-heading h2{font-weight:800;letter-spacing:-.3px}
body.ea-v2 .section-heading span{color:#B9862A!important}

/* next online class */
html:not(.ea-dark) body.ea-v2 #clHome:not(.live){background:linear-gradient(135deg,#FFFFFF,#F6F3E8)!important}
body.ea-v2 #clHome.live{background:linear-gradient(135deg,#1F2B7A,#0C1238)!important;border-color:#E0A93A!important}
body.ea-v2 #clHome .cl-eye{color:#B9862A}
body.ea-v2 #clHome.live .cl-eye{color:#F2C45A}
body.ea-v2 #clHome .cl-btn{background:${GOLD}!important;color:#3A2600!important;border:0!important;box-shadow:0 2px 0 #B9862A}

/* today's goal: white card, gold days */
html:not(.ea-dark) body.ea-v2 .ea-goal{background:#fff!important;color:#0F1A3D;border:1px solid #E7EBF3;border-bottom:3px solid #DDE3EE;
  box-shadow:0 8px 22px rgba(15,26,61,.06)}
html:not(.ea-dark) body.ea-v2 .ea-goal-top small,html:not(.ea-dark) body.ea-v2 .ea-goal-week small,html:not(.ea-dark) body.ea-v2 .ea-goal p{color:#6B7590}
html:not(.ea-dark) body.ea-v2 .ea-goal-streak b{color:#B9862A}
html:not(.ea-dark) body.ea-v2 .ea-goal-week span{background:#EEF1F7;color:#9AA3B8;border-radius:10px}
body.ea-v2 .ea-goal-week span.on{background:${GOLD}!important;color:#3A2600!important;border-radius:10px}
html:not(.ea-dark) body.ea-v2 .ea-goal-week span.today{background:transparent;border:2px dashed #E0A93A;color:#B9862A}
body.ea-v2 .ea-goal button{background:${GOLD}!important;color:#3A2600!important;box-shadow:0 2px 0 #B9862A}

/* round quick icons and the More grid */
html:not(.ea-dark) body.ea-v2 .ux-q i,html:not(.ea-dark) body.ea-v2 #studentDashboard .tools-list.ea-more .tool-item .ea-ic{
  border:1px solid #E7EBF3;border-bottom:3px solid #DDE3EE;box-shadow:0 6px 16px rgba(15,26,61,.07)}

/* admin */
html:not(.ea-dark) body.ea-v2 .eam-kpi .eam-kn{color:#0F1A3D}
body.ea-v2 .eam-side{background:linear-gradient(180deg,#151D57,#0C1238)!important}
body.ea-v2 .eam-nav h4{color:#8F99C9!important}
body.ea-v2 .eam-nav button.on{background:rgba(242,196,90,.14)!important;color:#F2C45A!important;box-shadow:inset 3px 0 0 #F2C45A}
body.ea-v2 .eam-foot div{color:#F2C45A!important;border-color:rgba(242,196,90,.25)!important;background:rgba(242,196,90,.08)}
body.ea-v2 .eam-foot button{color:#AEB7E6!important}
body.ea-v2 .eam-brand small{color:#F2C45A!important}
body.ea-v2 .eam-seg button.on,body.ea-v2 .eam-tabs button.on{background:#151D57!important;border-color:#151D57!important}

/* ---------- PHONE: floating dark menu at the bottom ---------- */
@media (max-width:599px){
  body.ea-v2 #bottomNav{left:12px!important;right:12px!important;bottom:calc(10px + env(safe-area-inset-bottom))!important;width:auto!important;
    max-width:none!important;transform:none!important;border:0!important;border-radius:22px!important;background:#0F1A3D!important;
    padding:8px 4px!important;box-shadow:0 12px 30px rgba(12,18,56,.35)!important;z-index:900}
  body.ea-v2 #bottomNav button{color:#8F99C9!important;flex:1 1 0;min-width:0}
  body.ea-v2 #bottomNav button small{color:inherit!important;white-space:nowrap}
  html body.ea-v2 #bottomNav button.ea-active,html body.ea-v2 #bottomNav button.ea-active small{color:#F2C45A!important;font-weight:700}
  body.ea-v2 footer{padding-bottom:110px!important}
}

/* ---------- TABLET + LAPTOP: the bottom menu becomes a side menu ---------- */
@media (min-width:600px){
  html body.ea-v2.ea-v2-rail:not(.ea-auth-on) #bottomNav{position:fixed!important;top:0!important;bottom:0!important;left:0!important;right:auto!important;
    transform:none!important;width:88px!important;max-width:none!important;display:flex;flex-direction:column!important;justify-content:flex-start!important;
    align-items:stretch!important;gap:4px!important;padding:84px 8px 16px!important;border:0!important;border-radius:0!important;
    background:linear-gradient(180deg,#151D57,#0C1238)!important;box-shadow:none!important;z-index:900;overflow-y:auto}
  html body.ea-v2.ea-v2-rail:not(.ea-auth-on) #bottomNav::before{content:"";position:absolute;top:18px;left:50%;width:46px;height:46px;margin-left:-23px;
    border-radius:14px;background:#fff url(icons/icon-192.png) center/86% no-repeat;box-shadow:0 0 0 2px #E0A93A}
  body.ea-v2.ea-v2-rail #bottomNav button{flex:none!important;flex-direction:column!important;gap:3px!important;padding:10px 2px!important;border-radius:14px!important;
    background:transparent!important;color:#8F99C9!important;font-size:11px}
  body.ea-v2.ea-v2-rail #bottomNav button small{font-size:11px!important;color:inherit!important;font-weight:600!important;line-height:1.2;white-space:nowrap}
  body.ea-v2.ea-v2-rail #bottomNav button .ea-nav-ic{margin:0 auto!important}
  body.ea-v2.ea-v2-rail #bottomNav button:hover{color:#fff!important;background:rgba(255,255,255,.06)!important}
  body.ea-v2.ea-v2-rail #bottomNav button.ea-active,body.ea-v2.ea-v2-rail #bottomNav button.ea-active small{background:rgba(242,196,90,.14)!important;color:#F2C45A!important;font-weight:700!important}
  body.ea-v2.ea-v2-rail{padding-left:88px}
  body.ea-v2.ea-v2-rail footer{padding-bottom:24px!important}
}
/* phone turned sideways: little height, so no logo */
@media (min-width:600px) and (max-height:560px){
  html body.ea-v2.ea-v2-rail:not(.ea-auth-on) #bottomNav{padding-top:10px!important}
  html body.ea-v2.ea-v2-rail:not(.ea-auth-on) #bottomNav::before{display:none}
  body.ea-v2.ea-v2-rail #bottomNav button{padding:6px 2px!important}
}
/* tablet: student home in two columns */
@media (min-width:768px){
  body.ea-v2 .skills-grid{grid-template-columns:repeat(2,1fr)}
  body.ea-v2 #studentDashboard{display:grid;grid-template-columns:minmax(0,1.15fr) minmax(0,1fr);column-gap:18px;align-items:start}
  body.ea-v2 #studentDashboard > *{grid-column:1;min-width:0}
  body.ea-v2 #studentDashboard > .hero-card{grid-row:1 / span 2}
  body.ea-v2 #studentDashboard > #clHome{grid-column:2;grid-row:1}
  body.ea-v2 #studentDashboard > #eaMyTests{grid-column:2;grid-row:2 / span 30}
  body.ea-v2 #studentDashboard:not(:has(> #clHome)) > #eaMyTests{grid-row:1 / span 30}
  body.ea-v2.ea-v2-rail .container{max-width:none!important;padding-left:22px;padding-right:22px}
}
/* laptop: side menu with words */
@media (min-width:1024px){
  html body.ea-v2.ea-v2-rail:not(.ea-auth-on) #bottomNav{width:232px!important;padding:92px 14px 16px!important}
  html body.ea-v2.ea-v2-rail:not(.ea-auth-on) #bottomNav::before{left:18px;margin-left:0;top:22px;width:42px;height:42px;border-radius:12px}
  html body.ea-v2.ea-v2-rail:not(.ea-auth-on) #bottomNav::after{content:"English Achievers";position:absolute;top:24px;left:72px;color:#fff;font-weight:800;font-size:15px;
    line-height:1.2;white-space:nowrap}
  body.ea-v2.ea-v2-rail #bottomNav button{flex-direction:row!important;justify-content:flex-start!important;gap:12px!important;padding:11px 14px!important;
    border-radius:12px!important;font-size:14px}
  body.ea-v2.ea-v2-rail #bottomNav button small{font-size:14px!important}
  body.ea-v2.ea-v2-rail #bottomNav button .ea-nav-ic{margin:0!important}
  body.ea-v2.ea-v2-rail #bottomNav button.ea-active{box-shadow:inset 3px 0 0 #F2C45A}
  body.ea-v2.ea-v2-rail{padding-left:232px}
  body.ea-v2.ea-v2-rail .topbar .brand{visibility:hidden}
  body.ea-v2.ea-v2-rail .container{max-width:1200px!important;padding-left:28px;padding-right:28px}
  body.ea-v2 .skills-grid{grid-template-columns:repeat(4,1fr)}
  body.ea-v2 #studentDashboard{grid-template-columns:minmax(0,1.9fr) minmax(0,1fr);column-gap:22px}
}

/* ---------- ADMIN on tablet and laptop: its own side menu stays open ---------- */
@media (min-width:600px){
  body.ea-v2.ea-v2-adside #bottomNav{display:none!important}
  body.ea-v2.ea-v2-adside .eam-side{transform:none!important;box-shadow:none!important;z-index:900!important}
  body.ea-v2.ea-v2-adside .eam-shade{display:none!important}
  body.ea-v2.ea-v2-adside .eam-topmenu,body.ea-v2.ea-v2-adside .eam-burger{display:none!important}
}
@media (min-width:600px) and (max-width:1023px){
  body.ea-v2.ea-v2-adside{padding-left:92px!important}
  body.ea-v2.ea-v2-adside .container{max-width:none!important;padding-left:22px;padding-right:22px}
  body.ea-v2.ea-v2-adside .eam-side{width:92px!important}
  body.ea-v2.ea-v2-adside .eam-brand{padding:16px 10px!important;border-bottom:0!important}
  body.ea-v2.ea-v2-adside .eam-logo{width:46px;height:46px;padding:0!important;margin:0 auto;border-radius:14px!important;
    background:#fff url(icons/icon-192.png) center/86% no-repeat!important;box-shadow:0 0 0 2px #E0A93A}
  body.ea-v2.ea-v2-adside .eam-logo img,body.ea-v2.ea-v2-adside .eam-brand small,body.ea-v2.ea-v2-adside .eam-nav h4,
  body.ea-v2.ea-v2-adside .eam-foot div{display:none!important}
  body.ea-v2.ea-v2-adside .eam-nav{padding:4px 8px!important}
  body.ea-v2.ea-v2-adside .eam-nav button,body.ea-v2.ea-v2-adside .eam-foot button{flex-direction:column!important;gap:3px!important;padding:9px 2px!important;
    font-size:10.5px!important;text-align:center!important;justify-content:center}
  body.ea-v2.ea-v2-adside .eam-nav button span,body.ea-v2.ea-v2-adside .eam-foot button span{display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical;
    overflow:hidden;line-height:1.2;max-width:100%}
  body.ea-v2.ea-v2-adside .eam-nav button.on{box-shadow:none}
}
@media (min-width:1024px){
  body.ea-v2.ea-v2-adside{padding-left:250px!important}
  body.ea-v2.ea-v2-adside .container{max-width:1280px}
  body.ea-v2.ea-v2-adside .topbar .brand{visibility:hidden}
}

/* ---------- EVERY SCREEN: boxes and tabs ---------- */
  /* boxes: a little round, not a pill */
  html body.ea-v2 :is(#eamRoot,.hx-root,.ah-page) :is(.ah-c,.hx-mon,.hx-pb,.hx-tile,.hx-qa > button,.sh-rings,.aw-cls,.eamx-search){border-radius:13px!important}
  html body.ea-v2 :is(#eamRoot,.hx-root) :is(.aw,.sh-hero){border-radius:16px!important}
  html body.ea-v2 #contentSection#contentSection#contentSection :is(.ea-card,.ea-panel,.tp-card,.cl-card,.vl-box,.vl-card,.ea-nil,.ea-rows,.ea-filters,.ea-stats,.ah-c,.lms-card,.lk-s,.ea-acc-card,.tp-head,.sh-prof,.pay-found,#rpButtons,#rpSummary > div){border-radius:13px!important}
  html body.ea-v2 #contentSection#contentSection#contentSection :is(input:not([type=checkbox]):not([type=radio]):not([type=range]):not([type=file]),select,textarea,.tl-search,.ea-abtn:not(.ico),.ta-new button){border-radius:11px!important}
  html body.ea-v2 #contentSection#contentSection#contentSection #studentTools button[style*="18px"]{border-radius:10px!important}
  /* tabs: raised keys; the chosen one is blue, a tap presses it down */
  html body.ea-v2 #contentSection#contentSection#contentSection :is(.tp-tabs,.eam-tabs,.pay-tabs,.vl-tabs,.ta-tabs,.tl-chips,.ux-tabs,div:has(> button.on)){padding-bottom:7px!important;padding-top:2px}
  html body.ea-v2 #contentSection#contentSection#contentSection :is(div:has(> button.on) > button,.tl-chip),html body.ea-v2 #eamRoot#eamRoot .ah-seg button,html:not(.ea-dark) body.ea-v2 #contentSection#contentSection#contentSection #studentTools button[style*="18px"]{border-radius:10px!important;border:1px solid #A9B6DE!important;background:linear-gradient(#FFFFFF,#E4E9F8)!important;color:#1B2478!important;
    box-shadow:inset 0 1px 0 #fff,0 3px 0 #A9B6DE,0 6px 10px rgba(26,34,112,.16)!important;transition:transform .08s,box-shadow .08s}
  html body.ea-v2 #contentSection#contentSection#contentSection :is(div:has(> button.on) > button,.tl-chip):hover,html body.ea-v2 #eamRoot#eamRoot .ah-seg button:hover{background:linear-gradient(#FFFFFF,#D5DDF5)!important}
  html body.ea-v2 #contentSection#contentSection#contentSection :is(div:has(> button.on) > button,.tl-chip).on,html body.ea-v2 #eamRoot#eamRoot .ah-seg button.on,html:not(.ea-dark) body.ea-v2 #contentSection#contentSection#contentSection #studentTools button[style*="18px"][style*="rgb(40, 53, 147)"]{background:linear-gradient(#3F4FCB,#1B2478)!important;border-color:#141B5C!important;color:#fff!important;
    box-shadow:inset 0 1px 0 rgba(255,255,255,.35),0 3px 0 #0D1346,0 6px 12px rgba(26,34,112,.30)!important}
  html body.ea-v2 #contentSection#contentSection#contentSection :is(div:has(> button.on) > button,.tl-chip):active,html body.ea-v2 #eamRoot#eamRoot .ah-seg button:active{transform:translateY(2px);box-shadow:0 1px 0 #7F8DC0!important}
  html.ea-dark body.ea-v2 #contentSection#contentSection#contentSection :is(div:has(> button.on) > button,.tl-chip):not(.on),html.ea-dark body.ea-v2 #eamRoot#eamRoot .ah-seg button:not(.on){background:linear-gradient(#2C366B,#1D2550)!important;border-color:#3A4680!important;color:#DDE2FF!important;box-shadow:0 3px 0 #0A0E22,0 6px 10px rgba(0,0,0,.35)!important}

/* the parts of one page (Teachers: Manage, Profiles) are headings on a line, not buttons */
html body.ea-v2 #contentSection#contentSection#contentSection#contentSection > :is(.eam-tabs,.tp-tabs){gap:26px!important;padding:0!important;margin:0 0 16px!important;border-bottom:2px solid #B4C0E3!important;border-radius:0!important;background:none!important}
html body.ea-v2 #contentSection#contentSection#contentSection#contentSection > :is(.eam-tabs,.tp-tabs) > button{height:44px!important;padding:0 2px!important;border:0!important;border-radius:0!important;background:none!important;box-shadow:none!important;transform:none!important;
  color:#4A5480!important;font-size:18px!important;font-weight:700!important;box-shadow:none!important}
html body.ea-v2 #contentSection#contentSection#contentSection#contentSection > :is(.eam-tabs,.tp-tabs) > button:hover{color:#1B2478!important;background:none!important}
html body.ea-v2 #contentSection#contentSection#contentSection#contentSection > :is(.eam-tabs,.tp-tabs) > button.on{color:#141C5E!important;background:none!important;box-shadow:inset 0 -4px 0 #C41E30!important}
html body.ea-v2 #contentSection#contentSection#contentSection#contentSection > :is(.eam-tabs,.tp-tabs) > button:focus-visible{outline:2px solid #2B3190;outline-offset:-2px}
html.ea-dark body.ea-v2 #contentSection#contentSection#contentSection#contentSection > :is(.eam-tabs,.tp-tabs){border-bottom-color:#2F3966!important}
html.ea-dark body.ea-v2 #contentSection#contentSection#contentSection#contentSection > :is(.eam-tabs,.tp-tabs) > button{color:#A8B1D8!important;background:none!important;box-shadow:none!important}
html.ea-dark body.ea-v2 #contentSection#contentSection#contentSection#contentSection > :is(.eam-tabs,.tp-tabs) > button.on{color:#F1F3FF!important;box-shadow:inset 0 -4px 0 #FF6B80!important}
@media (max-width:599px){html body.ea-v2 #contentSection#contentSection#contentSection#contentSection > :is(.eam-tabs,.tp-tabs){gap:20px!important}html body.ea-v2 #contentSection#contentSection#contentSection#contentSection > :is(.eam-tabs,.tp-tabs) > button{font-size:16.5px!important}}

/* ---------- LAPTOP / DESKTOP, every role: use the width, and make each box stand out
   (old office monitors show a very light grey and white as the same colour) ---------- */
@media (min-width:1024px){
  html body.ea-v2.ea-v2-adside .container,html body.ea-v2.ea-hx-on .container{max-width:1560px!important}
  /* home: the top row (search or title, bell, profile) sits in the blue band */
  html body.ea-v2:is(.ea-v2-adside,.ea-hx-on):has(#dashboardSection:not(.hidden)) .container{margin-top:-82px;padding-top:17px!important;position:relative}
  html body.ea-v2 #eamRoot .eamx-top,html body.ea-v2 .hx-root .hx-top{margin-top:0!important;margin-bottom:36px!important;min-height:48px}
  html body.ea-v2 .hx-root .hx-top .hx-title b{color:#fff!important}
  html body.ea-v2 .hx-root .hx-top .hx-title small{color:#D5DBFA!important}
  html:not(.ea-dark) body.ea-v2:is(.ea-v2-adside,.ea-hx-on){background:#D9E0F3!important}
  html:not(.ea-dark) body.ea-v2 :is(#eamRoot,.hx-root,.ah-page,#contentSection){--mut:#3C4672;--line:#CCD5EE;--trk:#CFD7F0}
  html:not(.ea-dark) body.ea-v2 :is(#eamRoot,.hx-root,.ah-page) .ah-c{border:1px solid #B4C0E3;box-shadow:0 4px 12px rgba(26,34,112,.10)}
  html:not(.ea-dark) body.ea-v2 .hx-root :is(.hx-mon,.hx-pb:not(:has(> .hx-qa,> .hx-mons,> .hx-tiles)),.hx-qa > button,.hx-tile){box-shadow:0 0 0 1px #B4C0E3,0 4px 12px rgba(26,34,112,.10)}
  html:not(.ea-dark) body.ea-v2 :is(#eamRoot,.hx-root,.ah-page) button.ah-c:hover{border-color:#2B3190;box-shadow:0 6px 18px rgba(26,34,112,.18)}
  html:not(.ea-dark) body.ea-v2:is(.ea-v2-adside,.ea-hx-on) footer,html:not(.ea-dark) body.ea-v2:is(.ea-v2-adside,.ea-hx-on) footer *{color:#3C4672!important;opacity:1!important}
  html:not(.ea-dark) body.ea-v2 #contentSection :is(.ea-panel,.ah-c):not(:is(.ea-panel,.ah-c) *){box-shadow:0 0 0 1px #B4C0E3,0 4px 12px rgba(26,34,112,.10)!important}
  html:not(.ea-dark) body.ea-v2 .ah-i.blue{background:#2F3AA8;color:#fff}
  html:not(.ea-dark) body.ea-v2 .ah-i.green{background:#17724B;color:#fff}
  html:not(.ea-dark) body.ea-v2 .ah-i.gold{background:#F2B632;color:#3A2600}
  html:not(.ea-dark) body.ea-v2 .ah-i.red{background:#C41E30;color:#fff}
  html:not(.ea-dark) body.ea-v2 .ah-i.violet{background:#6A3DB3;color:#fff}
  html:not(.ea-dark) body.ea-v2 .ah-i.teal{background:#0C6F84;color:#fff}
}
`;

function injectCss() {
  if (document.getElementById("eaV2Css")) return;
  const font = document.createElement("link");
  font.rel = "stylesheet";
  font.href = "https://fonts.googleapis.com/css2?family=Inter:wght@400;500;600;700;800&display=swap";
  document.head.appendChild(font);
  const s = document.createElement("style");
  s.id = "eaV2Css";
  s.textContent = CSS;
  document.head.appendChild(s);
}

// The side menu is shown only when the bottom menu is (not on the login page)
// and not for the admin, who has a side menu of their own.
function syncRail() {
  const nav = document.getElementById("bottomNav");
  const on = !!nav && !nav.classList.contains("hidden") && !document.body.classList.contains("ea-admin-on") &&
    !document.body.classList.contains("ea-auth-on");
  document.body.classList.toggle("ea-v2-rail", on);
  // admin: keep its own side menu open on tablet/laptop, only once it exists
  document.body.classList.toggle("ea-v2-adside", document.body.classList.contains("ea-admin-on") && !!document.getElementById("eamSide"));
}

// Gold ring on the student's big card: the estimated band out of 9
function ring() {
  const hero = document.querySelector("#studentDashboard .hero-card");
  if (!hero) return;
  const score = hero.querySelector(".hero-score");
  // only after the real band is filled in (the page starts with a sample number)
  const shown = score && hero.querySelector(".ux-strip") && score.style.display !== "none" &&
    /^\d+(\.\d+)?$/.test((score.textContent || "").trim());
  let r = hero.querySelector(".v2-ring");
  if (!shown) {
    if (r) r.remove();
    hero.classList.remove("v2-has-ring");
    return;
  }
  const band = Math.max(0, Math.min(9, parseFloat(score.textContent)));
  const sig = String(band);
  if (r && r.dataset.sig === sig) return;
  if (!r) {
    r = document.createElement("div");
    r.className = "v2-ring";
    r.setAttribute("aria-hidden", "true");
    hero.appendChild(r);
  }
  r.dataset.sig = sig;
  const R = 41, C = 2 * Math.PI * R, len = C * band / 9;
  r.innerHTML =
    '<svg viewBox="0 0 96 96"><defs><linearGradient id="v2g" x1="0" y1="0" x2="1" y2="1">' +
    '<stop offset="0" stop-color="#F7D774"/><stop offset="1" stop-color="#E0A93A"/></linearGradient></defs>' +
    '<circle cx="48" cy="48" r="' + R + '" fill="none" stroke="rgba(255,255,255,.15)" stroke-width="9"/>' +
    '<circle cx="48" cy="48" r="' + R + '" fill="none" stroke="url(#v2g)" stroke-width="9" stroke-linecap="round" ' +
    'stroke-dasharray="' + len.toFixed(1) + " " + C.toFixed(1) + '" transform="rotate(-90 48 48)"/></svg>' +
    "<b>" + (Number.isInteger(band) ? band.toFixed(1) : String(band)) + "<small>BAND</small></b>";
  hero.classList.add("v2-has-ring");
}

let busy = false;
function tick() {
  if (busy) return;
  busy = true;
  requestAnimationFrame(() => {
    busy = false;
    syncRail();
    ring();
  });
}

function start() {
  document.body.classList.add("ea-v2");
  tick();
  new MutationObserver(tick).observe(document.body, { childList: true, subtree: true, attributes: true, attributeFilter: ["class", "style"] });
}

if (!OFF) {
  injectCss();
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", start);
  else start();
}
