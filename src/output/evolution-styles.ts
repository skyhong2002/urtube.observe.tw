export const evolutionStyles = `
  .ev{margin:auto;max-width:960px;overflow-wrap:anywhere;font-variant-numeric:tabular-nums}
  .ev :is(h1,h2,h3,p,ol){margin:0}
  .ev h1{font-size:clamp(28px,5vw,42px);letter-spacing:-.035em;margin:12px 0 4px}
  .ev h2{font-size:19px;line-height:1.35}
  .ev h3{font-size:14px}
  .ev p,.ev small{color:var(--ink-2)}
  .ev small{display:block;font-size:12px;margin-top:3px}
  .ev ol{list-style:none;padding:0}
  .ev a{align-items:center;display:inline-flex;min-height:44px;min-width:44px;text-underline-offset:4px}
  .ev-top,.ev-head,.ev-pages{align-items:center;color:var(--ink-2);display:flex;flex-wrap:wrap;gap:8px 14px;justify-content:space-between;font-size:13px}
  .ev-top span{display:flex;align-items:center;gap:6px}
  .ev-top a{color:var(--ink);text-decoration:none}
  .ev-top a:hover{text-decoration:underline}
  .ev-refresh:not([hidden]){display:flex;align-items:center;gap:6px 16px;flex-wrap:wrap;font-size:14px;margin-top:12px}
  .ev-refresh button{font:inherit;color:var(--accent-text);cursor:pointer;border:0;background:transparent;text-decoration:underline;min-height:44px}
  .ev-filter{align-items:end;display:grid;gap:12px;grid-template-columns:minmax(160px,1fr) minmax(180px,1.35fr) auto;margin:24px 0 20px}
  .ev-filter label{display:grid;gap:5px;font-size:13px;color:var(--ink-2);min-width:0}
  .ev-filter select,.ev-filter button,.ev-pages a{border:1px solid var(--line-strong);border-radius:9px;color:var(--ink);background:var(--raised);font:inherit;min-height:46px;padding:8px 14px;cursor:pointer}
  .ev-filter select{font-size:16px;width:100%;min-width:0}
  .ev-filter button,.ev-pages a{border-radius:999px}
  .ev-filter button{background:var(--ink);color:var(--bg);font-size:15px;font-weight:650;padding-inline:22px}
  .ev-filter :is(select,button):hover,.ev-pages a:hover{border-color:var(--accent-text)}
  .ev-dates,.ev-alert{font-size:13px}
  .ev .ev-alert{color:var(--accent-text);margin-top:8px}
  .ev-overview{background:var(--surface);border:1px solid var(--line);border-radius:var(--radius);margin:20px 0 30px;padding:20px 24px 8px}
  .ev-overview h2 span{color:var(--accent-text)}
  .ev-first{align-items:center;display:flex;flex-wrap:wrap;gap:0 16px;font-size:14px}
  .ev-card,#evolution-timeline{scroll-margin-top:18px}
  .ev-overview p,.ev-detail p,#evolution-timeline>p{font-size:14px;margin:6px 0 12px}
  .ev-overview details{border-top:1px solid var(--line)}
  .ev-overview summary{font-size:14px;font-weight:600}
  .ev-overview summary::marker{color:var(--accent-text)}
  .ev-overview details[open]{padding-bottom:8px}
  .ev-head h2{color:var(--ink)}
  .ev-timeline>li{position:relative;padding:0 0 12px 26px}
  .ev-timeline>li::before{content:"";position:absolute;top:27px;left:1px;border:3px solid var(--bg);border-radius:50%;height:9px;width:9px;background:var(--accent-text);z-index:1}
  .ev-timeline>li:not(:last-child)::after{content:"";position:absolute;top:34px;bottom:-34px;left:8px;border-left:1px solid var(--line-strong)}
  .ev-card{background:var(--surface);border-radius:12px;border:1px solid var(--line)}
  .ev-card[open]{border-color:var(--line-strong)}
  .ev-card>summary{align-items:center;display:grid;grid-template-columns:100px minmax(0,1fr) auto 14px;gap:8px 16px;padding:16px 20px;min-height:68px;list-style:none}
  .ev-card>summary::-webkit-details-marker{display:none}
  .ev-card>summary::after{content:"";border-right:2px solid currentColor;border-bottom:2px solid currentColor;width:8px;height:8px;transform:rotate(45deg);justify-self:center}
  .ev-card[open]>summary::after{transform:rotate(225deg)}
  .ev-card>summary:hover,.ev-overview summary:hover{color:var(--accent-text)}
  .ev-card time,.ev-shares{font-size:13px;color:var(--ink-2)}
  .ev-shares{display:flex;gap:14px}.ev-shares small{display:inline;margin:0}.ev-shares span{white-space:nowrap}.ev-shares .ev-to{height:1px;margin:-1px;overflow:hidden;position:absolute;width:1px}
  .ev-shares i{background:linear-gradient(0deg,var(--data) var(--h),var(--raised) var(--h));border-radius:4px;display:inline-block;height:30px;margin-right:6px;vertical-align:middle;width:10px}
  .ev-map{margin:24px 0 26px}.ev-map h2{margin:0 0 12px}.ev-map-row{align-items:center;display:grid;gap:4px 18px;grid-template-columns:170px minmax(0,1fr);margin-bottom:10px}.ev-map-row b{display:block;font-size:14px}.ev-map-row small{margin:0}
  .ev-map-row>div{display:flex;height:34px}.ev-map i{background:color-mix(in srgb,var(--data) calc(var(--s)*100%),#1d1c1a);flex:1 1 0;min-width:0}.ev-map i.none{background:repeating-linear-gradient(135deg,#34322e 0 1px,transparent 1px 5px)}
  .ev-map-row>div i:first-child{border-radius:6px 0 0 6px}.ev-map-row>div i:last-child{border-radius:0 6px 6px 0}
  .ev-map-axis{color:var(--muted);display:flex;font-size:12px;justify-content:space-between;margin-left:188px}.ev-map-key{align-items:center;display:flex;flex-wrap:wrap;font-size:12px;gap:4px 6px;margin:12px 0 0}.ev-map-key i{border-radius:3px;flex:0 0 16px;height:12px}.ev-map-key i.none+i,.ev-map-key i:nth-of-type(2){margin-left:12px}
  .ev-name{display:flex;align-items:center;gap:5px 12px;flex-wrap:wrap}
  .ev-name strong{font-size:17px}
  .ev-name span{font-size:13px;color:var(--accent-text);font-weight:600}
  .ev-detail{padding:0 20px 20px}
  .ev-detail>p{margin-top:0}
  .ev-month{align-items:center;font-size:13px;display:grid;grid-template-columns:minmax(110px,.6fr) minmax(0,1fr) minmax(0,1.4fr);gap:6px 18px;padding:12px 0;border-top:1px solid var(--line-strong)}
  .ev-month strong{font-size:14px}
  .ev-month>div>span{color:var(--ink-2);font-size:12px}
  .ev-month b{color:var(--ink)}
  .ev-bar{height:8px;background:var(--line-strong);border-radius:4px;overflow:hidden;margin:3px 0 5px}
  .ev-bar i{display:block;height:100%;background:var(--accent-text);border-radius:4px}
  .ev-sources{margin-top:6px;padding-top:18px;border-top:1px solid var(--line-strong)}
  .ev-sources>p{font-size:13px}
  .ev-sources>div{display:grid;gap:20px;grid-template-columns:minmax(0,1fr) minmax(0,1.4fr)}
  .ev-sources li{font-size:14px;border-top:1px solid var(--line);margin-top:8px;padding:4px 0}
  .ev-sources li a{display:inline-block;max-width:100%;padding:11px 0}
  .ev-sources li small{margin-top:0}
  .ev-pages{margin:12px 0}
  .ev-pages a{justify-content:center;text-decoration:none}
  @media(max-width:760px){
    .ev-card>summary{grid-template-columns:minmax(0,1fr) 15px;gap:5px 10px;padding:12px 16px}
    .ev-card>summary::after{grid-column:2;grid-row:1 / 4}
    .ev-detail{padding:0 16px 16px}
    .ev-month{grid-template-columns:minmax(0,1fr)}
    .ev-month>div:first-child{display:flex;flex-wrap:wrap;gap:4px 12px}
    .ev-month small{margin-top:1px}
    .ev-sources>div{grid-template-columns:minmax(0,1fr)}
  }
  @media(max-width:560px){
    .ev-map-row{grid-template-columns:minmax(0,1fr)}.ev-map-row>span{display:flex;gap:10px;align-items:baseline;justify-content:space-between}.ev-map-row>div{height:26px}.ev-map-axis{margin-left:0}
    .ev-filter{grid-template-columns:repeat(2,minmax(0,1fr));margin-top:16px}.ev-filter button{grid-column:1/-1}
    .ev-overview{padding:16px 14px 4px}
    .ev-timeline>li{padding-left:19px}
    .ev-timeline>li::before{left:-3px;top:19px}
    .ev-timeline>li:not(:last-child)::after{left:4px;top:26px;bottom:-26px}
    .ev-pages{justify-content:center}
  }
`;
