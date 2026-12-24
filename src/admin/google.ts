import { h } from '../shared/dom';
import { glyph } from '../shared/icons';

/** One-click links into Google Search Console and Google Analytics for this site. */
export const searchConsoleUrl = (siteUrl: string, page = '') => {
  const at = `${(siteUrl || location.origin).replace(/\/$/, '')}/`;
  const id = encodeURIComponent(at);
  return `https://search.google.com/search-console${page ? `/${page}` : ''}?resource_id=${id}`;
};

export const ANALYTICS_URL = 'https://analytics.google.com/';

/** Public Google diagnostic links for this site (no sign-in needed). */
export function googleTools(siteUrl: string): HTMLElement {
  const at = `${(siteUrl || location.origin).replace(/\/$/, '')}/`;
  const host = new URL(at).host;
  const encoded = encodeURIComponent(at);
  return h(
    'div',
    { className: 'row' },
    openBtn(`https://www.google.com/search?q=${encodeURIComponent(`site:${host}`)}`, 'Indexed pages'),
    openBtn(`https://pagespeed.web.dev/analysis?url=${encoded}`, 'PageSpeed Insights'),
    openBtn(`https://search.google.com/test/rich-results?url=${encoded}`, 'Rich Results Test'),
    openBtn('https://search.google.com/search-console/welcome', 'Search Console Home'),
  );
}

const openBtn = (href: string, label: string) => h('a', { className: 'button', href, target: '_blank', rel: 'noopener' }, glyph('open'), label);

/** Row of direct shortcuts into the connected Google dashboards for this site. */
export function googleShortcuts(siteUrl: string, { compact = false, hasGa = false } = {}): HTMLElement {
  const at = `${(siteUrl || location.origin).replace(/\/$/, '')}/`;
  const host = new URL(at).host;
  const encoded = encodeURIComponent(at);
  const items = compact
    ? [
        openBtn(searchConsoleUrl(at, 'performance/search-analytics'), 'Search queries'),
        openBtn(searchConsoleUrl(at, 'index'), 'Pages'),
        openBtn(searchConsoleUrl(at, 'sitemaps'), 'Sitemaps'),
        openBtn(searchConsoleUrl(at, 'inspect'), 'URL inspection'),
        openBtn(`https://www.google.com/search?q=${encodeURIComponent(`site:${host}`)}`, 'Indexed pages'),
        openBtn(`https://pagespeed.web.dev/analysis?url=${encoded}`, 'PageSpeed'),
        ...(hasGa ? [openBtn(ANALYTICS_URL, 'Google Analytics')] : []),
      ]
    : [
        openBtn(searchConsoleUrl(at), 'Overview'),
        openBtn(searchConsoleUrl(at, 'performance/search-analytics'), 'Performance'),
        openBtn(searchConsoleUrl(at, 'index'), 'Pages'),
        openBtn(searchConsoleUrl(at, 'sitemaps'), 'Sitemaps'),
        openBtn(searchConsoleUrl(at, 'inspect'), 'URL inspection'),
        openBtn(`${at}sitemap.xml`, 'sitemap.xml'),
      ];
  return h('div', { className: 'row' }, ...items);
}
