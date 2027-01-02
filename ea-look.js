// =====================================================
// ENGLISH ACHIEVERS – ONE LOOK FOR EVERY PAGE
//   1. LOOK: the shared pieces (white cards, round icons, big numbers).
//      Used by the Admin home, the Student, Teacher and Office homes.
//   2. A skin for the inner pages: round back button beside the page
//      name, white cards, calm lines, no emoji in titles and buttons.
// Only the look changes: every button keeps its old job.
// Not used on Listening, Reading, Writing and Speaking practice, in any
// exam, on the money receipt, the certificate or the login page.
// =====================================================
import { icon } from "./theme.js";

export const LOOK = `
@font-face{font-family:"National Park";src:url(fonts/NationalPark-Regular.woff2) format("woff2");font-weight:400;font-display:swap}
@font-face{font-family:"National Park";src:url(fonts/NationalPark-Bold.woff2) format("woff2");font-weight:600 800;font-display:swap}
#contentSection{--bg:#fff;--ink:#141C5E;--mut:#56608A;--line:#E1E6F6;--soft:#E7EAFD;--blue:#2B3190;--red:#C41E30;--ok:#17724B;--bar:#B9C3F2;--trk:#E3E8F7;}
#eamRoot,.ah-page,.hx-root{--bg:#fff;--ink:#141C5E;--mut:#56608A;--line:#E1E6F6;--soft:#E7EAFD;--blue:#2B3190;--red:#C41E30;--ok:#17724B;--bar:#B9C3F2;--trk:#E3E8F7;
  font-family:"National Park","Inter",system-ui,-apple-system,"Segoe UI",Roboto,Arial,sans-serif;color:var(--ink);letter-spacing:0}
html.ea-dark #eamRoot,html.ea-dark .ah-page,html.ea-dark .hx-root,html.ea-dark #contentSection{--bg:#1A2142;--ink:#F1F3FF;--mut:#A8B1D8;--line:#2F3966;--soft:#2C366B;--blue:#A3ACFF;--red:#FF8FA0;--ok:#6CD6A2;--bar:#4A569C;--trk:#2F3966}
.ah-h{display:flex;justify-content:space-between;align-items:center;gap:10px;flex-wrap:wrap;min-height:44px;margin:6px 4px -6px}
.ah-h h2{margin:0!important;font-size:20px!important;font-weight:700;line-height:1.2;color:var(--ink)!important;letter-spacing:0}
.ah-h > button{border:0;background:none;color:var(--blue);font-weight:700;font-size:14px;min-height:44px;padding:0;display:flex;align-items:center;gap:3px}
.ah-c{background:var(--bg);border:0;border-radius:24px;color:var(--ink);text-align:left;min-width:0;font-size:14.5px;line-height:1.35}
.ah-c b{font-weight:700}
.ah-c small{display:block;font-size:13px;color:var(--mut)}
#eamRoot small.warn,.ah-page small.warn,.hx-root small.warn{color:var(--red);font-weight:700}
#eamRoot small.good{color:var(--ok);font-weight:700}
#eamRoot button:focus-visible{outline:3px solid var(--blue);outline-offset:2px}
.ah-g2{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:12px}
.ah-g3{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:12px}
.ah-i{width:46px;height:46px;border-radius:50%;display:grid;place-items:center;flex:none}
.ah-i.sm{width:38px;height:38px}
.ah-i.blue{background:#E8EBFB;color:#2B3190}.ah-i.green{background:#E1F4EA;color:#17724B}.ah-i.gold{background:#FFF1D2;color:#8A5A00}
.ah-i.red{background:#FCE4E7;color:#C41E30}.ah-i.violet{background:#EFE7FB;color:#6236A8}.ah-i.teal{background:#DFF2F6;color:#0C6478}
html.ea-dark .ah-i.blue{background:#2A3366;color:#AEB6FF}html.ea-dark .ah-i.green{background:#173F33;color:#7BE0AF}html.ea-dark .ah-i.gold{background:#453716;color:#F5CD6D}
html.ea-dark .ah-i.red{background:#4A2030;color:#FF9AA8}html.ea-dark .ah-i.violet{background:#392A5E;color:#C9A9FF}html.ea-dark .ah-i.teal{background:#173C48;color:#7FD9EC}
.ah-tile{padding:16px;display:flex;flex-direction:column;justify-content:flex-start}
.ah-tt{display:flex;justify-content:space-between;align-items:center;gap:6px;margin-bottom:10px}
.ah-n{font-size:32px;font-weight:700;line-height:1;color:var(--ink)}
.ah-tile > b{display:block;font-size:16px}
.ah-list{padding:4px 16px}
.ah-row{width:100%;display:flex;align-items:center;gap:13px;padding:12px 0;border:0;background:none;color:inherit;text-align:left;font-size:14.5px;line-height:1.35}
.ah-list > .ah-row + .ah-row,.ah-ap + .ah-ap{border-top:1px solid var(--line)}
.ah-t{flex:1;min-width:0}
.ah-t b{display:block;font-size:15px;overflow-wrap:anywhere}
.ah-t b span{font-weight:400}
.ah-t:not(.wrap) small{white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.ah-tag{flex:none;font-size:12.5px;font-weight:700;color:var(--red)}
.ah-ap{padding:4px 0 14px}
.ah-ap .ah-t b{font-size:17px}
.ah-bts{display:flex;gap:10px}
.ah-btn{flex:1;min-height:46px;border:0;border-radius:12px;background:var(--soft);color:var(--ink);font-weight:700;font-size:15px;display:flex;align-items:center;justify-content:center;gap:8px;padding:0 10px}
.ah-btn.red{background:#C41E30;color:#fff}
.ah-btn:disabled{opacity:.6}
.ah-face{border-radius:50%;display:grid;place-items:center;color:#fff;font-weight:700;flex:none;position:relative;width:40px;height:40px;font-size:14px}
.ah-face.big{width:52px;height:52px;font-size:17px}
.ah-face.live::after{content:"";position:absolute;right:0;bottom:0;width:14px;height:14px;border-radius:50%;background:#1FA868;border:2.5px solid var(--bg)}
.ah-empty{color:var(--mut);font-size:14px;padding:12px 0}
.ah-upd{display:flex;align-items:center;gap:4px;font-size:13.5px;color:var(--mut)}
.ah-upd button{border:0;background:none;color:var(--ink);width:44px;height:44px;display:grid;place-items:center;margin-right:-10px}
.ah-hw{width:100%;display:grid;grid-template-columns:118px minmax(0,1fr);gap:18px;align-items:center;padding:18px 16px}
.ah-hw1{text-align:center}.ah-hw1 b{display:block;margin-top:6px}
.ah-hw2 > b{display:block;margin-top:10px}
.ah-ring{position:relative;display:block;width:104px;height:104px;margin:0 auto}
.ah-ring b{position:absolute;inset:0;display:grid;place-items:center;font-size:24px;margin:0}
.ah-bars{display:flex;gap:7px;align-items:flex-end;height:66px}
.ah-bars > span{flex:1;text-align:center;font-size:12px;line-height:1.2;color:var(--mut)}
.ah-bars i{display:block;border-radius:5px;background:var(--bar);margin-bottom:4px}
.ah-bars .on{color:var(--ink);font-weight:700}.ah-bars .on i{background:#C41E30}
.ah-cell{padding:15px 16px;display:flex;flex-direction:column;justify-content:flex-start;align-items:flex-start}
.ah-cell .ah-n{display:block;font-size:26px;line-height:1.15}.ah-n.warn{color:var(--red)}
.ah-cell b{display:block}
.ah-cnt{color:var(--ok);font-weight:700;font-size:14px}
.ah-lb{padding:16px}
.ah-seg{display:flex;gap:7px;flex-wrap:wrap}
.ah-seg button{border:0;min-height:42px;padding:0 16px;border-radius:21px;font-weight:700;font-size:14px;background:var(--soft);color:var(--mut)}
.ah-seg button.on{background:#1B2478;color:#fff}
html.ea-dark .ah-seg button.on{background:#4353CF;color:#fff}
.ah-people{display:grid;grid-template-columns:repeat(auto-fill,minmax(66px,1fr));gap:12px 4px;margin-top:16px}
.ah-people button{border:0;background:none;color:inherit;padding:4px 0;min-width:0;font-size:13px;line-height:1.3;border-radius:14px}
.ah-people button.on{background:var(--soft)}
.ah-people .ah-face{margin:0 auto 5px}
.ah-people b,.ah-people small{display:block;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;font-size:13px;padding:0 2px}
.ah-people small{font-size:12px}
.ah-pick{margin-top:12px;padding-top:12px;border-top:1px solid var(--line)}
.ah-q{text-align:center;font-weight:700;font-size:14px;padding:16px 4px 13px;display:block}
.ah-q .ah-i{width:50px;height:50px;margin:0 auto 8px}
.ah-sub{display:grid;grid-template-columns:1fr 1fr;gap:10px;padding:14px;margin-top:0}
.ah-sub[hidden]{display:none}
.ah-page{display:grid;gap:12px;max-width:760px;margin:0 auto}
.ah-page button{font-family:inherit;cursor:pointer}
.ah-days{flex:none;text-align:right;font-weight:700;font-size:15px}.ah-days.warn{color:var(--red)}
.ah-live{min-width:0}.ah-live .ah-h{margin-bottom:6px}
html.ea-dark #eamRoot .eamx-bell,html.ea-dark #eamRoot .eamx-prof,html.ea-dark #eamRoot .eam-burger,html.ea-dark #eamRoot .eamx-res{background:var(--bg);border-color:var(--line);color:var(--ink)}
html.ea-dark #eamRoot .eamx-prof small,html.ea-dark #eamRoot .eamx-res small,html.ea-dark #eamRoot .eamx-none{color:var(--mut)}
html.ea-dark #eamRoot .eamx-res b{color:var(--ink)}html.ea-dark #eamRoot .eamx-res button{color:var(--blue)}
html.ea-dark #eamRoot .eamx-res button:hover{background:var(--soft)}
`;

const FONT = '"National Park","Inter",system-ui,-apple-system,"Segoe UI",Roboto,Arial,sans-serif';
// every rule below starts with this, so exams and practice pages stay as they are
const P = "#contentSection.lk #pageContent ";
const under = (list, css) => list.split("|").map(x => P + x).join(",") + "{" + css + "}\n";

const SKIN = `
#lkTitle{display:none}
#contentSection.lk{font-family:${FONT};color:var(--ink);letter-spacing:0;line-height:1.4}
#contentSection.lk button,#contentSection.lk input,#contentSection.lk select,#contentSection.lk textarea{font-family:inherit;letter-spacing:0}
#contentSection.lk > *{min-width:0}
#contentSection.lk:not(.hidden){display:grid;grid-template-columns:auto minmax(0,1fr);column-gap:12px;align-items:center}
#contentSection.lk > *{grid-column:1/-1}
#contentSection.lk > .back-btn{grid-column:1;grid-row:1;width:46px;height:46px;padding:0;margin:0 0 14px;border-radius:50%;background:var(--bg)!important;color:var(--ink);
  font-size:0;position:relative;border:0;box-shadow:none}
#contentSection.lk > .back-btn::before{content:"";position:absolute;left:19px;top:16px;width:11px;height:11px;border-left:2.6px solid var(--ink);border-bottom:2.6px solid var(--ink);transform:rotate(45deg)}
#contentSection.lk > #lkTitle{display:block;grid-column:2;grid-row:1;margin:0 0 14px;font-size:25px;font-weight:700;line-height:1.15;color:var(--ink)}
#contentSection.lk .lk-hide{display:none!important}
#contentSection > .tp-tabs,#contentSection > .eam-tabs{position:relative;z-index:2;background:none;padding:0;gap:7px;margin:0 0 14px;border-radius:0}
#contentSection > .tp-tabs button,#contentSection > .eam-tabs button{height:42px;padding:0 16px;border-radius:21px;background:var(--bg);color:var(--mut);font-size:14.5px;font-family:inherit;box-shadow:none}
#contentSection > .tp-tabs button.on,#contentSection > .eam-tabs button.on{background:#1B2478;color:#fff}
html.ea-dark #contentSection > .tp-tabs button.on,html.ea-dark #contentSection > .eam-tabs button.on{background:#4353CF!important;color:#fff!important}
#contentSection.lk button:focus-visible{outline:3px solid var(--blue);outline-offset:2px}
/* buttons of the page beside its name, when there is room */
${P}.lk-up{margin:calc(-60px - var(--tabs,0px)) 0 calc(14px + var(--tabs,0px)) auto!important;width:fit-content;height:46px;display:flex;align-items:center;position:relative;z-index:1}
` + [
  // ---------- cards
  [".ea-card|.ea-panel|.tp-card|.cl-card|.vl-box|.pay-found|.ea-nil|.ea-rows|.ea-filters|.pay-sum div|.lms-card", "background:var(--bg)!important;border:0!important;box-shadow:none!important;border-radius:24px!important;color:var(--ink)"],
  [".ea-card|.ea-panel|.tp-card|.cl-card", "padding:16px!important;margin:0 0 12px!important"],
  [".ea-card .ea-nil|.tp-card .ea-nil", "background:none!important"],
  [".ea-card .ea-card", "background:var(--soft)!important;border-radius:18px!important"],
  ["h2|h3|h4", "letter-spacing:0;font-weight:700"],
  [".ea-card h3|.ea-card h4|.ea-panel h3|.tp-card h3|.cl-card h3|.tl h3|#rpButtons ~ h3", "color:var(--ink)!important"],
  [".tp-stats div", "background:var(--bg)!important;border:0!important;border-radius:20px"],
  ["h3|.ea-panel h3|.tp-card h3|.cl-card h3", "font-size:18px!important;line-height:1.25"],
  [".tp-sub|.cl-sub|.vl-sub|.ta-sub|.ea-panel > p|.pay-note|.tl-note|.ea-phead p", "color:var(--mut)!important;font-size:14px;line-height:1.45"],
  // ---------- buttons
  [".ea-abtn|.tp-btn|.cl-btn|.vl-btn|.tp-grey|.cl-grey|.vl-grey|.ea-refresh|.pay-mini|.ea-card button:not([class]):not([role=switch])", "border-radius:14px!important;font-weight:700;font-size:14.5px!important;box-shadow:none!important;min-height:44px!important"],
  [".ea-abtn|.tp-grey|.cl-grey|.vl-grey|.ea-refresh|.pay-mini", "background:var(--soft)!important;border:0!important;color:var(--ink)!important"],
  [".ea-ahead .ea-abtn|.ea-phead .ea-refresh", "background:var(--bg)!important;border-radius:23px!important;height:46px!important;padding:0 16px!important"],
  [".ea-ahead .ea-abtn.ico|.ea-phead .ea-refresh", "width:46px!important;min-width:46px;flex:none!important;padding:0!important"],
  [".ea-phead .ea-refresh span", "display:none"],
  [".ea-abtn.pri|.ea-ahead .ea-abtn.pri|.tp-btn|.cl-btn|.vl-btn|form button[type=submit]", "background:#C41E30!important;color:#fff!important;border:0!important;box-shadow:none!important"],
  ["button[style*=\"background: rgb(40, 53, 147)\"]:not([style*=\"border-radius: 18px\"])|.tl-order", "background:#C41E30!important;color:#fff!important;box-shadow:none!important;border-radius:14px!important;border:0!important"],
  [".pay-mini.del|.vl-red", "color:var(--red)!important"],
  // ---------- key numbers: one card, a thin line between
  [".ea-stats|#srSummary.ea-chips", "display:grid!important;grid-template-columns:none!important;grid-auto-flow:column;grid-auto-columns:minmax(0,1fr);gap:0!important;background:var(--bg);border-radius:24px;padding:16px 4px;margin:0 0 12px!important;text-align:center"],
  [".ea-stats .ea-stat|#srSummary span", "display:block;min-width:0;background:none!important;border:0!important;border-radius:0!important;box-shadow:none!important;padding:0 5px!important"],
  [".ea-stats .ea-stat + .ea-stat|#srSummary span + span", "border-left:1px solid var(--line)!important"],
  [".ea-stats .ea-stat i", "display:none"],
  [".ea-stats .ea-stat b|#srSummary b", "font-size:21px;line-height:1.2;color:var(--ink)!important;display:block;font-weight:700;white-space:nowrap"],
  [".ea-stats .ea-stat.red b", "color:var(--red)!important"],
  [".ea-stats .ea-stat span|#srSummary small", "font-size:12.5px;line-height:1.25;color:var(--mut)!important;white-space:normal;text-transform:none;letter-spacing:0;font-weight:400;display:block;margin-top:2px"],
  // ---------- search, lists, pills
  [".ea-search input|.ea-tools select|.vl > input|#studentTools input:not([type=checkbox])|#studentTools select", "height:48px;border:0!important;border-radius:16px!important;background-color:var(--bg)!important;color:var(--ink)!important;font-size:15px;margin:0;box-shadow:none"],
  [".ea-count", "text-transform:none!important;letter-spacing:0!important;font-weight:400!important;color:var(--mut)!important;font-size:14px!important;margin:4px 4px 8px!important"],
  [".ea-row + .ea-row", "border-top:1px solid var(--line)!important;margin:0"],
  [".ea-rmain:hover", "background:none!important"],
  [".ea-rowh", "background:none!important;color:var(--mut);letter-spacing:0;font-weight:700;border-bottom:1px solid var(--line)"],
  [".ea-rc", "color:var(--ink);font-size:14px"],
  [".ea-rc[data-l]::before", "color:var(--mut)!important;font-weight:400!important;font-size:13px;letter-spacing:0;text-transform:capitalize"],
  [".ea-rc.main", "font-size:16px;color:var(--ink)!important"],
  [".ea-rc.main small", "color:var(--mut);font-size:13px"],
  [".ea-rchev", "background:none!important;color:var(--mut)!important"],
  [".ea-rmore", "background:none!important;border-top:1px solid var(--line)!important"],
  [".ea-pill|.tp-pill|.cl-pill|.vl-pill", "border-radius:15px;padding:5px 11px;font-size:13px;font-weight:700"],
  [".ea-pill|.cl-pill", "background:var(--soft)!important;color:var(--ink)!important"],
  [".ea-pill.ok", "background:#E1F4EA!important;color:#17724B!important"],
  [".ea-pill.warn", "background:#FCE4E7!important;color:#B3162D!important"],
  [".tp-row|.cl-row|.pay-h|.vl-row", "border-top-color:var(--line)!important;color:var(--ink)"],
  [".tp-rt b|.cl-rt b|.pay-h b", "font-size:15px;color:var(--ink);font-weight:700"],
  [".tp-rt small|.cl-rt small|.pay-h small", "font-size:13px;color:var(--mut)"],
  [".tp-rt small", "white-space:normal"],
  // ---------- tabs and filters: round pills
  [".pay-tabs button|.vl-tabs button|.ta-tabs button|.tp-sum button|.tl-chips button", "border:0!important;background:var(--bg)!important;color:var(--mut)!important;font-weight:700;font-size:14.5px!important;border-radius:21px!important;min-height:42px;box-shadow:none"],
  [".pay-tabs button.on|.vl-tabs button.on|.ta-tabs button.on|.tp-sum button.on|.tl-chips button.on", "background:#1B2478!important;color:#fff!important"],
  [".tp-sum", "display:flex!important;gap:7px;overflow-x:auto;scrollbar-width:none"],
  [".tp-sum button", "flex:none;display:flex;align-items:center;gap:7px;flex-direction:row-reverse;padding:0 14px"],
  [".tp-sum button b", "font-size:14.5px;order:0"],
  [".tp-sum button small", "font-size:14.5px;color:inherit!important;font-weight:700"],
  // ---------- forms
  ["input:not([type=checkbox]):not([type=radio]):not([type=range]):not([type=file])|textarea|select", "border-radius:14px!important;border-color:var(--line)!important;color:var(--ink)!important;font-size:15px;box-shadow:none"],
  ["label", "letter-spacing:0;text-transform:none"],
  ["label:not([class])", "color:var(--ink)!important;font-size:14px!important"],
  ["input[type=file]::file-selector-button", "background:var(--soft)!important;color:var(--ink)!important;border-radius:12px"],
  // ---------- videos
  [".vl-card", "border:0!important;border-radius:24px!important;background:var(--bg)!important;padding:10px 10px 14px!important;color:var(--ink)"],
  [".vl-th", "border-radius:18px"],
  [".vl-th .vl-play i", "width:62px;height:62px;background:#fff"],
  [".vl-th .vl-play i::after", "border-left-color:#C41E30"],
  [".vl-cb", "padding:12px 6px 0"],
  [".vl-cb b", "font-size:17px"],
  // ---------- student: payments, homework
  [".pay-bar", "height:12px;background:var(--trk);margin:0 0 12px"],
  [".pay-bar i", "background:#17724B"],
  [".pay-one .pay-bar", "margin:12px 0 9px"],
  [".pay-line .pay-bar", "height:8px;margin:0 0 6px"],
  [".pay-two small", "font-weight:400"],
  [".sh-prof ~ .ea-card:not(.ea-card ~ .ea-card)", "margin-top:12px!important"],
  // ---------- class routine
  [".cl-bar", "background:var(--trk)"],
  [".cl-bar i", "background:var(--blue)"],
  [".cl-tt > div", "border-color:var(--line)!important"],
  [".cl-tt h4", "color:var(--ink)!important;font-size:14.5px"],
  [".pay-badge", "display:inline-grid;place-items:center;min-width:20px;height:20px;line-height:1;border-radius:10px;background:#C41E30;color:#fff;font-size:12.5px;margin-left:7px;padding:0 5px"],
  ["div[style*=\"padding:5px\"]:first-child|div[style*=\"padding: 5px\"]:first-child|div[style*=\"padding: 4px 2px\"]:first-child", "padding-left:0!important;padding-right:0!important;padding-top:0!important"],
  // ---------- tests
  [".tl-search", "border:0!important;border-radius:16px!important;background:var(--bg)!important"],
  [".tl-search input", "border:0!important;background:none!important"],
  [".tl", "color:var(--ink)"],
  [".ta-new button", "border-radius:18px!important;border:0!important"]
].map(([sel, css]) => under(sel, css)).join("") + `
html.ea-dark ${P}.pay-tabs button.on,html.ea-dark ${P}.vl-tabs button.on,html.ea-dark ${P}.ta-tabs button.on,html.ea-dark ${P}.tp-sum button.on,html.ea-dark ${P}.tl-chips button.on{background:#4353CF!important;color:#fff!important}
html.ea-dark ${P}.ea-pill.ok{background:#173F33!important;color:#7BE0AF!important}
html.ea-dark ${P}.ea-pill.warn{background:#4A2030!important;color:#FF9AA8!important}
/* a person or thing in front of a row */
.lk-f{width:42px;height:42px;border-radius:50%;display:grid;place-items:center;color:#fff;font-weight:700;font-size:14px;flex:none}
${P}.ea-rc.main.lk-has{display:grid;grid-template-columns:42px minmax(0,1fr);column-gap:12px;align-items:center}
${P}.ea-rc.main.lk-has > .lk-f,${P}.ea-rc.main.lk-has > .ah-i{grid-row:1/3}
${P}.ea-rc.main.lk-has > span:not(.lk-f):not(.ah-i){align-self:end}
${P}.ea-rc.main.lk-has > small{align-self:start;grid-column:2}
${P}.ea-rc.main.lk-has > span:only-of-type{grid-row:1/3}
/* emoji of old pages shown as a round icon */
.lk-e{display:grid!important;place-items:center;width:38px!important;height:38px;border-radius:50%;flex:0 0 38px!important}
/* reports: a clean list to download */
${P}#rpButtons{background:var(--bg);border-radius:24px;padding:4px 16px}
${P}#rpButtons button{display:flex!important;align-items:center;gap:13px;width:100%;padding:11px 0!important;margin:0!important;border:0!important;border-radius:0!important;background:none!important;color:var(--ink)!important;
  font-size:15.5px!important;font-weight:700;text-align:left;box-shadow:none!important}
${P}#rpButtons button + button{border-top:1px solid var(--line)!important}
${P}#rpButtons button > span:nth-child(2){flex:1}
${P}#rpButtons button > svg{color:var(--blue)}
${P}#rpSummary > div{gap:0!important;background:var(--bg);border-radius:24px;padding:16px 4px;grid-template-columns:repeat(3,minmax(0,1fr))!important;row-gap:14px!important;text-align:center}
${P}#rpSummary > div > div{background:none!important;border:0!important;border-radius:0!important;padding:0 5px!important;margin:0!important;display:flex;flex-direction:column-reverse}
${P}#rpSummary > div > div:not(:nth-child(3n+1)){border-left:1px solid var(--line)!important}
${P}#rpSummary p{margin:0!important;color:var(--mut)!important;font-size:13px!important}
${P}#rpSummary h2{margin:0!important;font-size:22px!important}
${P}#refreshStudents{position:relative;display:block;width:46px;height:46px;min-height:0;padding:0;margin:-116px 0 70px auto!important;border-radius:50%;background:var(--bg)!important;box-shadow:none;font-size:0;color:var(--ink)!important}
${P}#refreshStudents::before{content:"↻";font-size:21px;line-height:46px}
/* admin: students as short rows, tap to open */
${P}.auth-card{background:none!important;border:0!important;box-shadow:none!important;padding:0!important;max-width:none;margin:0}
${P}#studentsList > .lk-s{background:var(--bg)!important;border:0!important;border-radius:22px!important;padding:12px 14px!important;margin:0 0 10px!important}
${P}#studentsList > .lk-s:not(.open) > *:not(.lk-sh):not(.lk-keep){display:none!important}
${P}#studentsList > .lk-s.open > .lk-dup{display:none!important}
.lk-sh{display:flex;align-items:center;gap:13px;width:100%;border:0;background:none;color:inherit;text-align:left;padding:0;cursor:pointer;min-height:46px}
.lk-sh .lk-t{flex:1;min-width:0}
.lk-sh b{display:block;font-size:16px;line-height:1.25;overflow-wrap:anywhere}
.lk-sh small{display:block;font-size:13px;color:var(--mut);overflow-wrap:anywhere}
.lk-sh small.warn{color:var(--red);font-weight:700}
.lk-sh > svg{flex:none;color:var(--mut);transition:transform .2s}
.lk-s.open .lk-sh > svg{transform:rotate(90deg)}
${P}.lk-s .lk-keep{background:none!important;padding:0!important;margin:10px 0 0!important}
${P}.lk-s:not(.open) .lk-keep > p{display:none}
${P}.lk-s .lk-keep button{flex:1;min-height:46px!important;border:0!important;border-radius:14px!important;background:var(--soft)!important;color:var(--ink)!important}
${P}.lk-s .lk-keep button:first-child{background:#C41E30!important;color:#fff!important}
/* phone: rows of the lists */
@media (max-width:899px){
  ${P}.ea-rmain{padding:13px 16px;gap:7px 12px}
}
@media (min-width:900px){ #contentSection.lk > #lkTitle{font-size:28px} ${P}.lk-has:has(> small.ea-only-phone) > span:not(.ah-i){grid-row:1/3;align-self:center!important} }
`;

// ---------- which pages
const OFF = /^(listening|reading|writing|speaking|cambridge|speakingPartner)$/;
const at = () => window.eaPage || "";      // ea-page.js
window.addEventListener("click", e => { if (e.target.closest && e.target.closest("[data-page]")) later(); }, true);
const running = pc => document.body.classList.contains("ea-exam-on") || /⏱\s*\d+:\d\d/.test(pc.textContent || "");

// ---------- page name beside the back button
const NAME = {
  "My Assignments": "Homework", "Manage Students": "Students", "Payments & Fees": "Payments", "Class Routine": "Class routine",
  "Homework Monitoring": "Homework", "Reports & Data Export": "Reports", "Notice Board": "Notices", "Manage IELTS Tests": "IELTS tests",
  "Score & Review": "Score answers", "Video Lessons": "Video lessons", "My Results": "My results", "My Payments": "My payments", "Mock Test": "Mock tests", "Need help": "Need help", "Enquiries": "Enquiries", "Questions": "Questions", "Holidays": "Holidays", "Leave": "Leave", "Leave requests": "Leave requests", "Income and expenses": "Income and expenses", "Expenses": "Expenses", "Ask my teacher": "Ask my teacher", "My study plan": "My study plan", "Model answers": "Model answers", "Model answer": "Model answer", "New enquiry": "New enquiry", "Enquiry": "Enquiry"
};
const HEAD = ".ea-ahead h2,.ea-phead h2,h2.tp-title,h2.cl-title,h2.vl-title,h2.ta-title,.auth-card > h2,.mk-hero h2";
const EMOJI = /^\s*(?:[\p{Extended_Pictographic}\u{1F1E6}-\u{1F1FF}](?:[\u{FE0F}\u{1F3FB}-\u{1F3FF}]|\u{200D}\p{Extended_Pictographic}\u{FE0F}?)*\s*)+/u;
const KEEP = /^[\s]*[✓✕✖✔←→↻⬅➡❌]/u;

function heading(sec, pc) {
  const h = pc.querySelector(HEAD);
  let t = document.getElementById("lkTitle");
  if (!t) {
    t = document.createElement("h2");
    t.id = "lkTitle";
    const back = document.getElementById("backBtn");
    back.after(t);
    back.setAttribute("aria-label", "Back to the dashboard");
  }
  const raw = h ? h.textContent.replace(EMOJI, "").trim() : "";
  const text = NAME[raw] || raw || (pc.querySelector(".sh-prof") ? "My profile" : window.eaPage === "bandCalc" ? "Band calculator" : "");
  if (t.textContent !== text) t.textContent = text;
  if (!h) return;
  h.classList.add("lk-hide");
  const known = !!NAME[raw] || /^(Teachers|Batches)$/.test(raw);
  const box = h.closest(".ea-ahead,.ea-phead");
  if (box) {
    const words = h.parentElement;
    if (words !== box) [...words.children].forEach(x => { if (x.tagName === "SMALL" || known) x.classList.add("lk-hide"); });
    const acts = [...box.children].filter(x => x !== words && x.offsetWidth);
    box.style.margin = acts.length || !known ? "" : "0";
    // beside the name when it fits, else on its own line
    const tabs = [...sec.children].filter(x => /-tabs/.test(x.className) && x.offsetHeight).reduce((n, x) => n + x.offsetHeight + 14, 0);
    sec.style.setProperty("--tabs", tabs + "px");
    const first = pc.getBoundingClientRect().top + 40 > box.getBoundingClientRect().top + (box.classList.contains("lk-up") ? 60 + tabs : 0);
    const r = document.createRange(); r.selectNodeContents(t);
    const need = r.getBoundingClientRect().width + 46 + 12 + 14 + acts.reduce((n, x) => n + x.scrollWidth, 0);
    const lines = t.offsetHeight > 40;
    box.classList.toggle("lk-up", !!acts.length && known && first && !lines && need <= sec.clientWidth);
  } else if (known) {
    const hero = h.closest(".mk-hero");
    if (hero) hero.classList.add("lk-hide");
    const next = h.nextElementSibling;
    if (next && next.tagName === "P" && /-sub$/.test(next.className)) next.classList.add("lk-hide");
    const eye = h.previousElementSibling;
    if (eye && eye.classList.contains("eyebrow")) eye.classList.add("lk-hide");
  }
}

// ---------- old emoji: a round icon, or nothing in front of a title or button
const CHIP = {
  "👤": ["user", "blue"], "📞": ["phone", "green"], "📍": ["pin", "red"], "✉️": ["user", "blue"], "👥": ["users", "blue"], "👨‍🏫": ["teacher", "green"],
  "🏫": ["school", "gold"], "📋": ["clipboard", "violet"], "📝": ["check", "teal"], "🛡️": ["shield", "red"], "🎓": ["award", "violet"], "🎂": ["calendar", "gold"]
};
function chip(el, e) {
  const [name, tone] = CHIP[e] || ["sparkles", "blue"];
  el.className = "ah-i sm lk-e " + tone;
  el.innerHTML = icon(name, 19);
}
function emoji(pc) {
  pc.querySelectorAll("#rpButtons button:not([data-lk])").forEach(b => {
    const m = b.textContent.match(EMOJI);
    if (!m) return;
    const text = b.textContent.replace(EMOJI, "");
    b.dataset.lk = "1";
    b.textContent = "";
    chip(b.appendChild(document.createElement("span")), m[0].trim());
    b.appendChild(document.createElement("span")).textContent = text;
    b.insertAdjacentHTML("beforeend", icon("download", 21));
  });
  pc.querySelectorAll("h2,h3,h4,button,label,strong,span,p").forEach(el => {
    const n = el.firstChild;
    if (!n || n.nodeType !== 3 || KEEP.test(n.data)) return;
    const m = n.data.match(EMOJI);
    if (!m) return;
    const rest = n.data.slice(m[0].length);
    if (!rest.trim() && el.childNodes.length === 1) {
      if (el.tagName === "SPAN" && CHIP[m[0].trim()]) chip(el, m[0].trim());
      return;
    }
    n.data = rest;
  });
}

// ---------- a round face or icon in front of a list row
const TONES = ["#2B3190", "#C41E30", "#6236A8", "#17724B", "#8A5A00", "#0C6B6B"];
const letters = n => String(n || "?").trim().split(/\s+/).slice(0, 2).map(w => w[0] || "").join("").toUpperCase() || "?";
export function faceFor(name) {
  const f = document.createElement("span");
  f.className = "lk-f";
  f.textContent = letters(name);
  f.style.background = TONES[[...String(name || "")].reduce((n, c) => n + c.charCodeAt(0), 0) % TONES.length];
  f.setAttribute("aria-hidden", "true");
  return f;
}
const ROW_ICON = { adminBatches: ["school", "gold"], adminHomework: ["clipboard", "blue"] };
function faces(pc) {
  const people = /^(adminTeachers|adminPayments)$/.test(at()), ic = ROW_ICON[at()];
  if (!people && !ic) return;
  pc.querySelectorAll(".ea-rc.main:not(.lk-has)").forEach(c => {
    const name = c.querySelector("span");
    if (!name) return;
    c.classList.add("lk-has");
    if (people) c.prepend(faceFor(name.textContent));
    else {
      const i = document.createElement("span");
      i.className = "ah-i " + ic[1];
      i.innerHTML = icon(ic[0], 22);
      c.prepend(i);
    }
  });
}

// ---------- Admin, Students: short rows; the rest opens with a tap
const openStudents = new Set();
function students(pc) {
  const list = pc.querySelector("#studentsList");
  if (!list) return;
  [...list.children].forEach(card => {
    if (card.classList.contains("lk-s")) return;
    const h = card.querySelector(":scope > h3");
    if (!h) return;
    const name = h.textContent.trim();
    const ps = [...card.querySelectorAll(":scope > p")];
    const val = k => { const p = ps.find(x => x.textContent.trim().startsWith(k)); return p ? p.textContent.split(":").slice(1).join(":").trim() : ""; };
    const mail = val("Email"), batch = val("Current Batch"), course = val("Course");
    const badge = card.querySelector(":scope > span");
    const state = badge ? badge.textContent : "";
    const wait = /waiting/i.test(state), no = /reject/i.test(state);
    const b = document.createElement("button");
    b.type = "button";
    b.className = "lk-sh";
    b.appendChild(faceFor(name));
    const t = b.appendChild(document.createElement("span"));
    t.className = "lk-t";
    t.appendChild(document.createElement("b")).textContent = name;
    t.appendChild(document.createElement("small")).textContent = [/not assigned/i.test(batch) ? (wait ? "" : "No batch yet") : batch, course === "Not selected" ? "" : course].filter(Boolean).join(", ") || mail;
    if (wait || no) {
      const s = t.appendChild(document.createElement("small"));
      s.textContent = wait ? "Waiting for approval" : "Rejected";
      s.className = "warn";
    }
    b.insertAdjacentHTML("beforeend", icon("chev", 18));
    card.classList.add("lk-s");
    h.classList.add("lk-dup");
    if (wait) {
      const ok = [...card.querySelectorAll(":scope > div")].find(d => /Allow this student/.test(d.textContent));
      if (ok) ok.classList.add("lk-keep");
      const tick = card.querySelector(":scope > label");
      if (tick) tick.classList.add("lk-keep");
    }
    const key = mail || name;
    const set = on => { card.classList.toggle("open", on); b.setAttribute("aria-expanded", String(on)); };
    set(openStudents.has(key));
    b.addEventListener("click", () => {
      const on = !card.classList.contains("open");
      if (on) openStudents.add(key); else openStudents.delete(key);
      set(on);
    });
    card.prepend(b);
  });
}

// ---------- run
function css() {
  if (document.getElementById("lkCss")) return;
  const s = document.createElement("style");
  s.id = "lkCss";
  s.textContent = LOOK + SKIN;
  document.head.appendChild(s);
}
function dress() {
  const sec = document.getElementById("contentSection"), pc = document.getElementById("pageContent");
  if (!sec || !pc) return;
  const on = !sec.classList.contains("hidden") && !OFF.test(at()) && !running(pc);
  if (sec.classList.contains("lk") !== on) sec.classList.toggle("lk", on);
  if (!on) return;
  try { emoji(pc); faces(pc); students(pc); heading(sec, pc); } catch (e) { console.error("Look:", e); }
}
let queued = false;
const obs = new MutationObserver(later);
function later() {
  if (queued) return;
  queued = true;
  requestAnimationFrame(() => requestAnimationFrame(() => { queued = false; obs.disconnect(); dress(); watch(); }));
}
function watch() {
  const sec = document.getElementById("contentSection"), pc = document.getElementById("pageContent");
  if (!sec || !pc) { setTimeout(watch, 500); return; }
  obs.observe(pc, { childList: true, subtree: true });
  obs.observe(sec, { attributes: true, attributeFilter: ["class"] });
}
css();
watch();
window.addEventListener("resize", later);
