// Limit the flat presentation to personal archive pages, including nested views.
export const dashboardFlatStyles = `
.yt-dashboard-content .section-head h2{font-size:19px;letter-spacing:-.015em}.yt-dashboard-content .section-head span{font-size:13px}
.yt-chapters{background:var(--bg);border-bottom:1px solid var(--line);display:flex;gap:4px;margin:-14px 0 18px;padding:4px 0;position:sticky;top:61px;z-index:20}
.yt-chapters a{align-items:center;border-radius:999px;color:var(--ink-2);display:inline-flex;font-size:14px;font-weight:650;min-height:44px;padding:6px 16px;text-decoration:none}.yt-chapters a:hover,.yt-chapters a[aria-current]{background:var(--raised);color:var(--ink)}
.yt-chapter{scroll-margin-top:120px}.yt-chapter+.yt-chapter{border-top:1px solid var(--line-strong);margin-top:46px;padding-top:34px}
.yt-chapters[data-tabs]~.yt-chapter{border-top:0;margin-top:0;padding-top:0}.yt-chapters[data-tabs]~.yt-chapter .yt-chapter-head h2{clip-path:inset(50%);height:1px;overflow:hidden;position:absolute;width:1px}.yt-chapters[data-tabs]~.yt-chapter .yt-chapter-head p{color:var(--ink);font-size:22px;font-weight:700;letter-spacing:-.015em}
.yt-chapter-head{align-items:baseline;display:flex;flex-wrap:wrap;gap:2px 14px}.yt-chapter-head h2{font-size:30px;letter-spacing:-.03em;margin:0}.yt-chapter-head p{color:var(--ink-2);margin:0}
.yt-evolution-entry{align-items:center;background:var(--surface);border:1px solid var(--line);border-radius:var(--radius);display:flex;flex-wrap:wrap;gap:14px 28px;margin:0 0 34px;padding:18px 20px}.yt-evolution-entry>div:first-child{flex:1 1 320px}.yt-evolution-entry h2{font-size:18px;margin:0 0 4px}.yt-evolution-entry p{color:var(--ink-2);font-size:14px;margin:0}.yt-lock{color:var(--muted);font-size:12px;font-weight:600;margin-left:8px}
.yt-dashboard-content .tl-hero-figure strong{font-size:44px}.yt-dashboard-content .tl-hero .eyebrow{display:none}.yt-dashboard-content .tl-hero-title{font-size:19px}
.yt-dashboard-content .cx-shift{background:none;border:0;border-bottom:1px solid var(--line);border-radius:0;padding:10px 0}
@media(max-width:560px){.yt-chapters{margin-top:-18px;top:49px}.yt-chapter{scroll-margin-top:104px}.yt-dashboard-content .yt-v3-interests[data-tag-clouds] .yt-v3-grid{gap:18px 12px;grid-template-columns:repeat(2,minmax(0,1fr))}.yt-dashboard-content .yt-v3-interests[data-tag-clouds] .yt-v3-genre{padding:0}.yt-dashboard-content .yt-v3-genre .yt-v3-cloud{justify-content:flex-start;margin:4px 0 0;min-height:0}}
.yt-more-interests{margin:18px 0}.yt-more-interests>summary{color:var(--ink-2);font-size:14px}
.yt-dashboard-content :is(.section,.card){background:transparent;border:0;border-radius:0;box-shadow:none;margin-top:26px;padding:10px 0}
.yt-dashboard-content .section-head{margin-bottom:12px}
.yt-dashboard-content :is(.ob-card,.yt-topic,.yt-short-compare-card,.yt-v3-genre,.yt-rhythm-quality,.yt-v3-processing,.yt-processing){background:transparent;border:0;border-radius:0;box-shadow:none}
.yt-dashboard-content .ob-card{padding:14px 0}
.yt-dashboard-content .yt-topic{padding:0}
.yt-dashboard-content .yt-short-compare-card{padding:8px 0}
.yt-dashboard-content .yt-v3-interests .yt-v3-genre{padding:10px 8px}
.yt-dashboard-content .yt-v3-interests[data-tag-clouds] .yt-v3-genre{padding:10px 8px}
.yt-dashboard-content .yt-v3-interests[data-tag-clouds] .yt-v3-cloud{gap:2px 12px;justify-content:flex-start;margin:4px 0 14px;min-height:0}
.yt-dashboard-content .yt-v3-scope{margin:6px 0}
.yt-dashboard-content :is(.yt-rhythm-quality,.yt-v3-processing,.yt-processing){padding:10px 0;margin-bottom:12px}
.yt-dashboard-content :is(.yt-channel-row,.yt-top-video):hover{background:transparent}
.yt-dashboard-content .yt-overview-dynamics{gap:18px}
.yt-dashboard-content .yt-keywords{align-content:start;justify-content:flex-start;min-height:0;padding:4px 0}
.yt-dashboard-content .section .section{margin-top:10px;padding:10px 0}
`;
