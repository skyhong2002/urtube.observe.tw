import type { EvolutionData } from '../youtube/evolution-types.js';
import { renderEvolution } from './evolution.js';
import { type Lang, messages } from './i18n.js';
import { primaryNav, shell } from './pages.js';

interface Stamps { archive: string; data: string }

// Discard the document before it can enter the back/forward cache. A tab
// returning from the background stays hidden until the owner is verified.
function privacyGuard(stamp: Stamps): string {
  return `<script>(() => {
    let serial = 0;
    const main = document.querySelector('main');
    const refresh = main.querySelector('[data-evolution-refresh]');
    refresh.querySelector('button').addEventListener('click', () => location.reload());
    addEventListener('pagehide', () => { ++serial; main.replaceChildren(); });
    addEventListener('pageshow', event => { if (event.persisted) location.reload(); });
    const revalidate = async () => {
      const request = ++serial;
      main.style.visibility = 'hidden';
      if (document.hidden) return;
      if (!main.hasChildNodes()) { location.reload(); return; }
      try {
        const response = await fetch(location.pathname, { method: 'HEAD', cache: 'no-store' });
        if (request !== serial) return;
        if (response.ok && response.headers.get('X-Archive-Revision') === '${stamp.archive}') {
          refresh.hidden = response.headers.get('X-Evolution-Data') === '${stamp.data}';
          main.style.visibility = '';
          return;
        }
      } catch { if (request !== serial) return; }
      main.replaceChildren();
      location.reload();
    };
    document.addEventListener('visibilitychange', revalidate);
    // Two visible windows can switch focus without changing visibility.
    addEventListener('focus', revalidate);
  })();</script>`;
}

export function evolutionPage(data: EvolutionData, handle: string, stamp: Stamps, lang: Lang): string {
  const insightsPath = `/${handle}/insights`;
  const path = `${insightsPath}/evolution`;
  const params = new URLSearchParams({ range: data.range, lang: lang === 'zh' ? 'en' : 'zh' });
  if (data.topic) params.set('topic', data.topic);
  if (data.page > 1) params.set('page', String(data.page));
  const nav = primaryNav(lang, {
    active: 'dashboard', dashboardHref: `/${handle}`, languageHref: `${path}?${params}`,
  });
  const body = renderEvolution({ ...data, insightsPath, path }, messages(lang), lang);
  return shell(lang === 'zh' ? '興趣演化史' : 'Interest history', body + privacyGuard(stamp), nav, '', lang);
}
