// HTML templates shared by the server (first paint, search engines, no-JS) and the
// browser (live preview in the admin panel). Every value is escaped here.
import { logo, logoOf, logoSheet } from './logos.js';
import { fontFile, lookCss } from './look.js';
import { factLink, linksOf, mapLink, placeOf, SECTIONS, slug, slugs, storeLink, workItems } from './links.js';

export { SECTIONS, slug, slugs, workItems };

/** @param {unknown} v */
export const esc = (v) =>
  String(v ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c] ?? c);

/** Only links a visitor can safely follow. @param {unknown} v */
export const safeUrl = (v) => {
  const url = String(v ?? '').trim();
  if (/^(https?:\/\/|mailto:|tel:)/i.test(url)) return url;
  if (/^\/(?!\/)/.test(url) || /^#[\p{L}\p{N}-]+$/u.test(url)) return url;
  return '';
};

/** Address of the PDF that is made from the content. @param {any} c */
export const pdfPath = (c) => `/${[...(String(c.profile.name ?? '').normalize('NFKD').replace(/\p{M}/gu, '').match(/[a-z0-9]+/gi) ?? []), 'Resume'].join('-')}.pdf`;
/** What the PDF buttons open: that one, or the file the owner has uploaded. @param {any} c */
export const pdfUrl = (c) => (c.look?.pdfFrom === 'file' && safeUrl(c.profile.resume)) || pdfPath(c);

/** Escaped text whose hyphenated words stay on one line. @param {unknown} v */
export const whole = (v) => esc(v).replace(/[\p{L}\p{N}]+(?:-[\p{L}\p{N}]+)+/gu, '<span class="whole">$&</span>');

/** Escaped text that breaks behind the @ of an email address, when it has to break at all. @param {unknown} v */
export const soft = (v) => esc(v).replace(/(?<=[^\s])@(?=[^\s])/, '@<wbr>');

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

/** "2024-10" becomes "Oct 2024". @param {string} v */
export const month = (v) => {
  const m = /^(\d{4})(?:-(\d{2}))?$/.exec(v ?? '');
  if (!m) return v ?? '';
  return m[2] ? `${MONTHS[Number(m[2]) - 1] ?? ''} ${m[1]}`.trim() : m[1];
};
const year = (/** @type {string} */ v) => (v ?? '').slice(0, 4);

/** "IPAAM Fintech (Gardesh Pay), for Tourism Bank" is "IPAAM Fintech" where space is short. @param {string} s */
export const brief = (s) =>
  String(s ?? '')
    .replace(/\s*\(.*?\)/g, '')
    .split(',')[0]
    .trim();

/** @param {{start: string, end: string}} x @param {string} [to] @param {string} [now] */
export const span = (x, to = ' to ', now = 'now') => (!x.start ? '' : x.start === x.end ? month(x.start) : `${month(x.start)}${to}${x.end ? month(x.end) : now}`);
/** @param {{start: string, end: string}} x */
const years = (x) => {
  const a = year(x.start);
  const b = x.end ? year(x.end) : 'now';
  return !a ? '' : a === b ? a : `${a} to ${b}`;
};

/** Opens a site of somebody else in a tab of its own. @param {string} href */
const away = (href) => (/^https?:/i.test(href) ? ' target="_blank" rel="noopener"' : '');
/** Puts a link around markup, when there is somewhere to go. @param {string} url @param {string} body @param {string} [cls] */
export const to = (url, body, cls = '') => {
  const href = safeUrl(url);
  return href ? `<a${cls ? ` class="${cls}"` : ''} href="${esc(href)}"${away(href)}>${body}</a>` : body;
};

/**
 * Escapes text and links the names in it to their pages, each page once.
 * @param {{ name: string, url: string }[]} names the longest first
 * @param {string} [here] the page that the text is on
 */
export const linker = (names, here = '') => {
  const used = new Set([here]);
  /** @param {string} text @returns {string} */
  const run = (text) => {
    for (const { name, url } of names) {
      if (used.has(url)) continue;
      const at = placeOf(text, name);
      if (at < 0) continue;
      used.add(url);
      return run(text.slice(0, at)) + to(url, esc(name)) + run(text.slice(at + name.length));
    }
    return esc(text);
  };
  return run;
};

export const paragraphs = (/** @type {string} */ text, /** @type {(text: string) => string} */ write = esc) =>
  String(text ?? '')
    .split(/\n{2,}/)
    .filter((p) => p.trim())
    .map((p) => `<p>${write(p.trim())}</p>`)
    .join('');

const svg = (d, cls = '') => `<svg${cls ? ` class="${cls}"` : ''} viewBox="0 0 24 24" aria-hidden="true">${d}</svg>`;
export const icon = {
  menu: svg('<path d="M4 16.5 16.5 4M7.5 20 20 7.5"/>'),
  home: svg('<path d="M4.5 10.8 12 4.500l7.500 6.300v6.400a2.300 2.300 0 0 1-2.300 2.300H6.800a2.300 2.300 0 0 1-2.300-2.300Z"/>'),
  out: svg('<path d="M8 16 16.5 7.5M9 7h8v8"/>', 'i-out'),
  back: svg('<path d="m14.5 5.5-6.5 6.5 6.5 6.5"/>'),
  next: svg('<path d="m9.5 5.5 6.5 6.5-6.5 6.5"/>', 'i-next'),
  go: svg('<path d="M5 12h13.500M13 6.500l5.500 5.500-5.500 5.500"/>', 'i-go'),
  close: svg('<path d="m7 7 10 10M17 7 7 17"/>'),
  simple: svg('<path d="M5 6.500h14M5 12h14M5 17.500h8.500"/>'),
  sun: svg('<circle cx="12" cy="12" r="3.800"/><path d="M12 3.200v1.800M12 19v1.800M3.200 12H5M19 12h1.800M5.800 5.800 7 7M17 17l1.200 1.200M18.200 5.800 17 7M7 17l-1.200 1.200"/>', 'i-sun'),
  moon: svg('<path d="M19.500 14.200A8 8 0 0 1 9.800 4.500a8 8 0 1 0 9.700 9.700Z"/>', 'i-moon'),
  star: svg('<path d="m12 4.2 2.4 4.9 5.4.8-3.9 3.8.9 5.4-4.8-2.6-4.8 2.6.9-5.4-3.9-3.8 5.4-.8Z"/>', 'i-star'),
  about: svg('<circle cx="12" cy="8.2" r="3.6"/><path d="M4.8 19.6a7.2 7.2 0 0 1 14.4 0"/>', 'ic-sky'),
  skills: svg('<path d="m12 4 8.5 4.5L12 13 3.5 8.5Z"/><path d="m3.5 12.6 8.5 4.5 8.5-4.5M3.5 16.5 12 21l8.5-4.5"/>', 'ic-violet'),
  experience: svg('<rect x="3.5" y="7.5" width="17" height="12" rx="2.4"/><path d="M9 7.5V6a2 2 0 0 1 2-2h2a2 2 0 0 1 2 2v1.5M3.5 12.8h17"/>', 'ic-amber'),
  contact: svg('<rect x="3.5" y="5.5" width="17" height="13" rx="2.4"/><path d="m4.5 7 7.5 6 7.5-6"/>', 'ic-green'),
  pin: svg('<path d="M12 20.8s6.5-5.6 6.5-10.8a6.5 6.5 0 1 0-13 0c0 5.2 6.5 10.8 6.5 10.8Z"/><circle cx="12" cy="10" r="2.2"/>', 'i-inline ic-coral'),
  clock: svg('<circle cx="12" cy="12" r="8.2"/><path d="M12 7.5V12l3.2 2"/>', 'i-inline ic-sky'),
  globe: svg('<circle cx="12" cy="12" r="8.2"/><path d="M3.8 12h16.4M12 3.8a12.5 12.5 0 0 1 0 16.4M12 3.8a12.5 12.5 0 0 0 0 16.4"/>', 'i-inline ic-teal'),
  edu: svg('<path d="m2.8 9.6 9.2-4.4 9.2 4.4-9.2 4.4Z"/><path d="M6.4 11.4v4.4c0 1.4 2.5 2.7 5.6 2.7s5.6-1.3 5.6-2.7v-4.4M21.2 9.6v5"/>', 'i-inline ic-indigo'),
  building: svg('<rect x="4.5" y="3.5" width="11" height="17" rx="1.6"/><path d="M15.5 9.5h2.5a1.5 1.5 0 0 1 1.5 1.5v9.5H15.5M8.2 7.8h3.6M8.2 11.5h3.6M8.2 15.2h3.6"/>', 'i-inline ic-sky'),
  code: svg('<path d="m8.2 8.2-4.2 3.8 4.2 3.8M15.8 8.2 20 12l-4.2 3.8M13.5 6l-3 12"/>', 'i-inline ic-green'),
  spark: svg('<path d="m12 3.5 1.9 5.6L19.5 11l-5.6 1.9L12 18.5l-1.9-5.6L4.5 11l5.6-1.9Z"/>', 'i-inline ic-amber'),
  phone: svg('<rect x="6.5" y="3.2" width="11" height="17.6" rx="2.4"/><path d="M10.8 17.4h2.4"/>', 'ic-sky'),
  cpu: svg('<rect x="6.5" y="6.5" width="11" height="11" rx="2"/><path d="M10 10h4v4h-4ZM9.5 3.5v3M14.5 3.5v3M9.5 17.5v3M14.5 17.5v3M3.5 9.5h3M3.5 14.5h3M17.5 9.5h3M17.5 14.5h3"/>', 'ic-violet'),
  apple: svg('<path d="M12 8c1.300-.8 2.600-1.200 3.900-1.100 2.300.2 3.700 2 3.700 4.600 0 3.900-2.500 8.700-4.900 8.700-1 0-1.700-.6-2.700-.6s-1.700.6-2.700.6c-2.400 0-4.900-4.800-4.900-8.700 0-2.600 1.400-4.400 3.700-4.600C9.400 6.800 10.700 7.200 12 8Z"/><path d="M12 8c0-2.300 1-4 2.900-4.800"/>', 'ic-grey'),
  brush: svg('<path d="M19.800 4.200c-1.500-1.200-7.700 4-9.800 7.200l2.600 2.600c3.200-2.100 8.400-8.300 7.200-9.800Z"/><path d="M9 13c-2.300 0-3.300 1.500-3.500 3.300-.1 1.300-.8 2.200-1.700 2.700 3 1.300 7.200.7 7.200-3"/>', 'ic-teal'),
  layers: svg('<path d="m12 4 8.5 4.5L12 13 3.5 8.5Z"/><path d="m3.5 12.6 8.5 4.5 8.5-4.5M3.5 16.5 12 21l8.5-4.5"/>', 'ic-indigo'),
  branch: svg('<circle cx="6.8" cy="6.5" r="2.2"/><circle cx="6.8" cy="17.5" r="2.2"/><circle cx="17.2" cy="9.2" r="2.2"/><path d="M6.8 8.7v6.6M17.2 11.4c0 3.2-3.4 4-10.4 4"/>', 'ic-green'),
  wrench: svg('<path d="M14.6 6.2a4.6 4.6 0 0 0-5.4 5.4L4.2 16.6a2.1 2.1 0 0 0 3 3l5-5a4.6 4.6 0 0 0 5.4-5.4l-2.6 2.6-2.8-.6-.6-2.8Z"/>', 'ic-amber'),
  pkg: svg('<path d="m12 3.2 8 4.2v9.2l-8 4.2-8-4.2V7.4Z"/><path d="m4 7.4 8 4.2 8-4.2M12 11.6v9.2"/>', 'ic-orange'),
  bluetooth: svg('<path d="m7.2 7.5 9.6 9L12 20.8V3.2l4.8 4.3-9.6 9"/>', 'ic-sky'),
  rocket: svg('<path d="M12 3.5c3.5 2.4 5 6.4 5 10.2l-5 3.6-5-3.6c0-3.8 1.5-7.8 5-10.2Z"/><path d="M7 13.7 4.2 16.5l2.8.8M17 13.7l2.8 2.8-2.8.8M12 17.3v3.2"/><circle cx="12" cy="10" r="1.6"/>', 'ic-orange'),
  device: svg('<rect x="3.2" y="5" width="12.6" height="9.600" rx="1.800"/><path d="M6.500 18.800h6M9.500 14.600v4.200"/><rect x="15.200" y="9" width="5.800" height="10.200" rx="1.500"/>', 'i-inline ic-violet'),
  shield: svg('<path d="M12 3.400 18.800 6v5.300c0 4.300-2.800 7.700-6.800 9.300-4-1.600-6.800-5-6.800-9.300V6Z"/><path d="m9 11.800 2.200 2.200 4-4.200"/>', 'i-inline ic-green'),
  chart: svg('<path d="M5.500 19v-6.500M12 19V5M18.500 19v-9.500"/>', 'i-inline ic-sky'),
  copy: svg('<rect x="8.5" y="8.5" width="11" height="11" rx="2"/><path d="M5.5 15.5h-1a1.5 1.5 0 0 1-1.5-1.5V5.5A1.5 1.5 0 0 1 4.5 4h8.5a1.5 1.5 0 0 1 1.5 1.5v1"/>', 'i-inline'),
  grid: svg('<rect x="4" y="4" width="6.5" height="6.5" rx="1.6"/><rect x="13.5" y="4" width="6.5" height="6.5" rx="1.6"/><rect x="4" y="13.5" width="6.5" height="6.5" rx="1.6"/><rect x="13.5" y="13.5" width="6.5" height="6.5" rx="1.6"/>', 'i-inline ic-sky'),
  download: svg('<path d="M12 4.2v10.2m0 0-3.8-3.8M12 14.4l3.8-3.8M5 18.8h14"/>', 'i-inline ic-green'),
  save: svg('<path d="M12 4.200v10.200m0 0-3.800-3.800M12 14.400l3.800-3.800M5 18.800h14"/>'),
};

export const factIcon = (/** @type {string} */ label) => {
  const s = String(label ?? '').toLowerCase();
  if (/locat|place|city/.test(s)) return icon.pin;
  if (/experienc|date|year|since/.test(s)) return icon.clock;
  if (/lang/.test(s)) return icon.globe;
  if (/edu|school|univ|degree/.test(s)) return icon.edu;
  if (/compan|org|client/.test(s)) return icon.building;
  if (/stack|tech|tool/.test(s)) return icon.code;
  if (/star/.test(s)) return icon.star;
  if (/type|kind/.test(s)) return icon.pkg;
  if (/platform/.test(s)) return icon.device;
  if (/now|current/.test(s)) return icon.spark;
  return '';
};
export const serviceIcon = (/** @type {string} */ title) => {
  const s = String(title ?? '').toLowerCase();
  if (/mvp|scratch|launch|freelanc/.test(s)) return icon.rocket;
  if (/bank|secur|verif|trust/.test(s)) return icon.shield;
  if (/achiev|award|cultur/.test(s)) return icon.star;
  if (/measur|cost|number/.test(s)) return icon.chart;
  if (/school|educat|knowledge/.test(s)) return icon.edu;
  if (/store|platform|palette/.test(s)) return icon.device;
  if (/vpn|global/.test(s)) return icon.globe;
  if (/\bai\b|llm|agent|model/.test(s)) return icon.cpu;
  if (/rescue|refactor|clean/.test(s)) return icon.wrench;
  if (/blue|\bble\b|iot|track/.test(s)) return icon.bluetooth;
  if (/now|sdui/.test(s)) return icon.clock;
  if (/logspy|debug|source/.test(s)) return icon.code;
  return icon.spark;
};
export const skillIcon = (/** @type {string} */ name) => {
  const s = String(name ?? '').toLowerCase();
  if (/\bios\b|swift|apple/.test(s)) return icon.apple;
  if (/design|\bux\b/.test(s)) return icon.brush;
  if (/mobile|app|flutter/.test(s) && !/package/.test(s)) return icon.phone;
  if (/ai|llm|agent/.test(s)) return icon.cpu;
  if (/arch|sdui|system/.test(s)) return icon.layers;
  if (/state|bloc|riverpod/.test(s)) return icon.branch;
  if (/tool|ci|cd|devops/.test(s)) return icon.wrench;
  if (/lang|code|other/.test(s)) return icon.code;
  if (/pack|lib|pub/.test(s)) return icon.pkg;
  return icon.layers;
};
/** "1.1M+", "500K" and "5,000+" as a number. Anything else, like "iOS" or a rating, is no number of installs. @param {unknown} v */
export const parseDownloads = (v) => {
  const m = /^(\d+(?:\.\d+)?)\s*([kmb]?)\s*\+?$/i.exec(
    String(v ?? '')
      .replace(/,|installs?|downloads?/gi, '')
      .trim(),
  );
  return m ? Math.round(Number(m[1]) * ({ k: 1e3, m: 1e6, b: 1e9 }[m[2].toLowerCase()] ?? 1)) : 0;
};
/** Formats a download total conservatively without overstating. @param {number} n */
export const formatDownloads = (n) => {
  if (n >= 1_000_000) return `${(Math.floor(n / 100_000) / 10).toFixed(1).replace(/\.0$/, '')}M+`;
  if (n >= 1_000) return `${Math.floor(n / 1_000)}K+`;
  return n > 0 ? `${n}+` : '';
};
/** Total installs across all market entries of one app. @param {any} x */
export const itemDownloads = (x) => (x?.markets ?? []).reduce((sum, /** @type {any} */ m) => sum + parseDownloads(m.downloads), 0);
/** Aggregated download totals per store across all experience entries. @param {any} c */
export const marketTotals = (c) => {
  /** @type {Map<string, { store: string, total: number, apps: number }>} */
  const byStore = new Map();
  let total = 0;
  for (const x of c.experience ?? []) {
    for (const m of x.markets ?? []) {
      const store = String(m?.store ?? '').trim();
      if (!store) continue;
      const key = store.toLowerCase();
      const count = parseDownloads(m.downloads);
      total += count;
      const cur = byStore.get(key) ?? { store, total: 0, apps: 0 };
      cur.total += count;
      cur.apps += 1;
      byStore.set(key, cur);
    }
  }
  const stores = [...byStore.values()].sort((a, b) => b.total - a.total || b.apps - a.apps);
  return { total, stores };
};
export const normUrl = (/** @type {unknown} */ u) => String(u ?? '').trim().replace(/\/+$/, '').toLowerCase();
/** Says where a link leads: up and away to another site, or along to another part of this one. @param {string} url */
const arrow = (url) => (/^https?:/i.test(url) ? icon.out : icon.go);
/** Stores with a number or a mark of their own, and the others, which are only named. @param {any[]} items @returns {[any[], any[]]} */
export const storesOf = (items) => {
  const main = (items ?? []).filter((m) => parseDownloads(m.downloads) || logoOf(m.store, m.url));
  return [main, (items ?? []).filter((m) => !main.includes(m))];
};
/** "Also on Sibirani, iTips and App-Star". @param {any[]} items @param {boolean} [more] there are others before them */
export const alsoOn = (items, more = true) =>
  items.length ? `<p class="also">${more ? 'Also on' : 'On'} ${items.map((m, i) => `${!i ? '' : i === items.length - 1 ? ' and ' : ', '}${to(m.url, esc(m.store))}`).join('')}</p>` : '';
/** Where an app can be found: the mark of each store, its number of installs and its name. @param {any[]} items @param {number} total @param {string} [tag] */
const stores = (items, total, tag = 'h4') => {
  if (!items?.length) return '';
  const [main, also] = storesOf(items);
  return `<div class="stores"><${tag}>${icon.download}<span>App stores</span>${total > 0 ? `<strong>${esc(formatDownloads(total))} installs</strong>` : ''}</${tag}>
        ${main.length ? `<ul>${main
          .map((m) => {
            const href = safeUrl(m.url);
            const body = `${logo(logoOf(m.store, m.url) || 'store')}<span><strong>${esc(m.downloads || 'Live')}</strong><span>${esc(m.store)}${href ? arrow(href) : ''}</span></span>`;
            return `<li>${href ? to(href, body, 'tap') : `<div>${body}</div>`}</li>`;
          })
          .join('')}</ul>` : ''}${alsoOn(also, main.length > 0)}</div>`;
};
/** The real mark of a site, or a globe for any other address. @param {string} label @param {string} url */
export const mark = (label, url) => logo(logoOf(label, url)) || icon.globe;
export const skillTone = (/** @type {string} */ name) => {
  const s = String(name ?? '').toLowerCase();
  if (/\bios\b|swift|apple/.test(s)) return 'ic-grey';
  if (/design|\bux\b/.test(s)) return 'ic-teal';
  if (/mobile|app|flutter/.test(s) && !/package/.test(s)) return 'ic-sky';
  if (/ai|llm|agent/.test(s)) return 'ic-violet';
  if (/arch|sdui|system/.test(s)) return 'ic-indigo';
  if (/state|bloc|riverpod/.test(s)) return 'ic-green';
  if (/tool|ci|cd|devops/.test(s)) return 'ic-amber';
  if (/lang|code|other/.test(s)) return 'ic-pink';
  if (/pack|lib|pub/.test(s)) return 'ic-orange';
  return 'ic-indigo';
};
export const inlineIcon = (markup) => (markup.includes('i-inline') ? markup : markup.includes('class="') ? markup.replace('class="', 'class="i-inline ') : markup.replace('<svg ', '<svg class="i-inline" '));

/** @param {string} src @param {string} name @param {string} cls @param {number} size */
export const picture = (src, name, cls, size) => {
  const url = safeUrl(src);
  if (url) return `<img class="${cls}" src="${esc(url)}" alt="" width="${size}" height="${size}" loading="lazy" decoding="async">`;
  return `<span class="${cls} is-letter" aria-hidden="true">${esc((name ?? '').trim().charAt(0))}</span>`;
};

/** @param {string} url @param {string} label @param {string} [cls] @param {string} [lead] */
export const link = (url, label, cls = 'link', lead = '') => {
  const href = safeUrl(url);
  if (!href) return '';
  return `<a class="${cls}" href="${esc(href)}"${/\.pdf$/i.test(href) ? ' target="_blank" rel="noopener"' : away(href)}>${lead}${esc(label)}${/^https?:/i.test(href) ? icon.out : ''}</a>`;
};

/** The first box. Its photo and its sentence lead to the same page as the name, so the keyboard passes them. @param {any} c @param {boolean} first */
const hero = (c, first) => {
  const p = c.profile;
  const photo = safeUrl(p.photo);
  const links = linksOf(c);
  const job = (c.experience ?? []).find((/** @type {any} */ x) => x.start && !x.end);
  const rows = [
    ...(job ? [{ label: 'Now', value: [job.name, brief(job.company)].filter(Boolean).join(' at '), url: links.entry(job.name) }] : []),
    ...(c.about.facts ?? []).slice(0, 5).map((/** @type {any} */ f) => ({ ...f, url: factLink(f.label, f.value) || '/about' })),
  ];
  const ways = [
    ...(c.contact.email ? [{ label: 'Email', url: `mailto:${c.contact.email}` }] : []),
    ...(c.contact.links ?? []).slice(0, 2),
  ];
  const installs = marketTotals(c);
  const numbers = [
    { value: installs.total, name: 'installs', pic: icon.download, url: '/experience' },
    ...installs.stores.filter((x) => x.total > 0).map((x) => ({ value: x.total, name: x.store, pic: logo(logoOf(x.store) || 'store'), url: storeLink(x.store) })),
  ];
  return `<section class="hero${first ? ' is-first' : ''}" id="home" data-scene="home" aria-labelledby="hero-name">
  <div class="hero-in">
    <div class="who">
      ${photo ? `<a class="photo-link" href="/about" tabindex="-1"><img class="photo" src="${esc(photo)}" alt="Portrait of ${esc(p.name)}" width="176" height="176" fetchpriority="high" draggable="false"></a>` : ''}
      <div>
        <h1 id="hero-name">${to('/about', esc(p.name))}</h1>
        <p class="role">${to('/experience', whole(p.role))}${p.role2 ? `<br>${to(links.group(p.role2) || '/experience', whole(p.role2))}` : ''}</p>
      </div>
    </div>
    ${p.intro ? `<p class="intro"><a href="/about" tabindex="-1">${whole(p.intro)}</a></p>` : ''}
    <dl class="brief">${rows.map((f) => `<div><dt>${factIcon(f.label)}<span>${esc(f.label)}</span></dt><dd>${to(f.url, whole(f.value))}</dd></div>`).join('')}</dl>
    ${installs.total > 0 ? `<ul class="installs" aria-label="Installs by app store">${numbers.map((n) => `<li>${to(n.url, `<strong>${esc(formatDownloads(n.value))}</strong><span>${n.pic}${esc(n.name)}</span>`, 'tap')}</li>`).join('')}</ul>` : ''}
    <ul class="hero-skills chain" aria-label="Main skills">${(p.skills ?? []).map((/** @type {string} */ s) => `<li>${to(links.group(s) || '/skills', esc(s))}</li>`).join('')}</ul>
    <div class="reach">${p.status ? `<p class="status">${to('/contact', esc(p.status))}</p>` : ''}<p class="links">${ways.map((w) => link(w.url, w.label, 'link', mark(w.label, w.url))).join('')}</p></div>
  </div>
</section>`;
};

/** @param {any} c */
const menu = (c) => `<nav class="menu" id="menu" aria-label="Sections">
  ${SECTIONS.map((id) => `<a href="/${id}"><span>${esc(c.menu[id])}</span></a>`).join('\n  ')}
</nav>`;

/** @param {string} id @param {string} title @param {string} main @param {string} detail @param {{list?: boolean, note?: string, label?: string, glyph?: string}} [o] */
const section = (id, title, main, detail, o = {}) => `<section class="section${o.list ? ' is-list' : ''}" id="${id}" data-scene="${id}" aria-labelledby="${id}-title">
  <div class="pane pane-main">
    <div class="scroll" tabindex="-1">
      <header class="pane-head"><h2 id="${id}-title" tabindex="-1"><span class="head-title">${o.glyph ?? ''}<span>${esc(title)}</span></span></h2>${o.note ? `<p>${esc(o.note)}</p>` : ''}</header>
      ${main}
    </div>
  </div>
  <div class="pane pane-detail">
    ${o.list ? `<button class="back" type="button" data-back>${icon.back}<span>${esc(title)}</span></button>` : ''}
    <div class="scroll" tabindex="-1">${detail}</div>
  </div>
</section>`;

/** What the second box of About shows: the services first, then everything else that has a title and points. @param {any} a @returns {{ title: string, items: any[] }[]} */
export const aboutParts = (a) => [{ title: a.servicesTitle || 'Services', items: a.services ?? [] }, ...(a.more ?? [])].filter((part) => part.title && part.items.length);
/** Short texts with titles, next to each other where there is room. @param {any[]} items @param {(text: string) => string} [write] */
export const notes = (items, write = esc) =>
  items?.length ? `<ul class="notes">${items.map((d) => `<li>${d.title ? `<h4>${esc(d.title)}</h4>` : ''}<p>${write(d.text)}</p></li>`).join('')}</ul>` : '';

/** @param {any} c */
const about = (c) => {
  const a = c.about;
  const links = linksOf(c);
  const installs = marketTotals(c);
  const byStore = installs.stores.map((x) => ({ store: x.store, url: storeLink(x.store), downloads: x.total > 0 ? formatDownloads(x.total) : `${x.apps} ${x.apps === 1 ? 'app' : 'apps'}` }));
  const main = `<div class="prose">${paragraphs(a.summary, linker(links.names))}</div>
      ${facts((a.facts ?? []).map((/** @type {any} */ f) => [f.label, f.value, factLink(f.label, f.value)]))}
      ${stores(storesOf(byStore)[0], installs.total, 'h3')}`;
  const parts = aboutParts(a);
  /** @param {{ title: string, items: any[] }} part @param {number} i */
  const list = (part, i) => `<ul class="services" data-part="${i}" aria-label="${esc(part.title)}"${i ? ' hidden' : ''}>${part.items
    .map((s) => {
      const url = (i ? links.about(`${s.title}, ${s.text}`) || links.topic(part.title) : links.topic(`${s.title}, ${s.text}`)) || '/contact';
      return `<li>${to(url, `<h4>${inlineIcon(serviceIcon(s.title))}<span>${esc(s.title)}</span>${icon.go}</h4><p>${esc(s.text)}</p>`, 'tap')}</li>`;
    })
    .join('')}</ul>`;
  // With several parts, each has a button, and they take turns in the box.
  const head =
    parts.length > 1
      ? `<h3 class="sr">More about me</h3><div class="filters" role="group" aria-label="More about me">${parts
          .map((part, i) => `<button type="button" class="filter" data-part="${i}" aria-pressed="${i === 0}">${inlineIcon(i ? serviceIcon(part.title) : icon.rocket)}<span>${esc(part.title)}</span></button>`)
          .join('')}</div>`
      : `<h3 class="lead">${esc(a.servicesTitle)}</h3>`;
  const detail = `${head}${parts.map(list).join('')}`;
  return section('about', c.menu.about, main, detail, { glyph: icon.about });
};

/** `sub` stands below the name, `meta` is markup for the right side. @param {string} id @param {any[]} items @param {(x: any) => string} sub @param {(x: any) => string} meta @param {(x: any) => string} pic */
const list = (id, items, sub, meta, pic) => `<ul class="list" data-list="${id}">
        ${slugs(items)
          .map((key, i) => ({ key: esc(key), x: items[i], i }))
          .map(
            ({ key, x, i }) => `<li${x.kind ? ` data-kind="${esc(x.kind)}"` : ''}><button type="button" class="row" data-item="${key}" aria-controls="${id}-${key}"${i === 0 ? ' aria-current="true"' : ''}>
          ${pic(x)}<span class="row-text"><span class="row-title">${esc(x.name)}</span>${sub(x) ? `<span class="row-sub">${esc(sub(x))}</span>` : ''}</span>${meta(x) ? `<span class="row-meta">${meta(x)}</span>` : ''}${icon.next}
        </button></li>`,
          )
          .join('\n        ')}
      </ul>`;

/** The details of a list, one article for each entry. @param {string} id @param {any[]} items @param {(x: any) => string} body */
const articles = (id, items, body) =>
  slugs(items)
    .map((key, i) => `<article class="detail${i === 0 ? ' is-on' : ''}" id="${id}-${esc(key)}" data-detail="${esc(key)}">${body(items[i])}</article>`)
    .join('');

export const points = (/** @type {string[]} */ v, /** @type {(text: string) => string} */ write = esc) => (v?.length ? `<ul class="points">${v.map((t) => `<li>${write(t)}</li>`).join('')}</ul>` : '');
/** A name, a value, and where it leads. @param {string[][]} rows */
const facts = (rows) => {
  const full = rows.filter(([, v]) => v);
  return full.length ? `<dl class="facts">${full.map(([k, v, url = '']) => `<div><dt>${factIcon(k)}<span>${esc(k)}</span></dt><dd>${to(url, whole(v))}</dd></div>`).join('')}</dl>` : '';
};
/** Where else an entry can be found. Its stores have links of their own. @param {any} x */
export const moreLinks = (x) => {
  const stores = new Set((x.markets ?? []).map((/** @type {any} */ m) => normUrl(m.url)).filter(Boolean));
  return (x.links ?? []).filter((/** @type {any} */ l) => safeUrl(l.url) && !stores.has(normUrl(l.url)));
};
/** What the main link of a project says. @param {string} url */
export const projectLink = (url) => (/github\.com/i.test(url) ? 'View on GitHub' : /pub\.dev/i.test(url) ? 'View on pub.dev' : 'Open project');
/** The end of an entry: what it is made with, and where to find it. @param {string[]} stack @param {string} ways @param {(word: string) => string} group where a skill is */
const foot = (stack, ways, group) =>
  stack?.length || ways
    ? `<div class="detail-foot">${stack?.length ? `<div class="stack"><h4>${icon.code}<span>Made with</span></h4><ul class="chain">${stack.map((s) => `<li>${to(group(s), esc(s))}</li>`).join('')}</ul></div>` : ''}${ways ? `<p class="links">${ways}</p>` : ''}</div>`
    : '';

/** What a part of Work is about, for the button that shows all of it again: the mark and name of a store, or a skill. @param {{ kind: string, name: string }} o */
export const onlyLabel = ({ kind, name }) => `${kind === 'store' ? logo(logoOf(name) || 'store') : icon.code}<span>${esc(name)}</span>`;

/** On the row of an app: its installs, or the store when there is no number. With a store it says what the app has there. @param {any} x @param {string} [there] */
export const rowInstalls = (x, there = '') => {
  const total = itemDownloads(x);
  const m = (x.markets ?? []).find((/** @type {any} */ m) => !there || slug(m.store) === there);
  if (!m) return '';
  const body =
    !there && total > 0
      ? `${icon.download}<span class="sr">Installs: </span>${esc(formatDownloads(total))}`
      : `${logo(logoOf(m.store, m.url) || 'store')}${there && m.downloads ? `<span class="sr">On ${esc(m.store)}: </span>${esc(m.downloads)}` : esc(m.store)}`;
  return `<span class="row-installs">${body}</span>`;
};

/** Jobs that say what was made there. The others only have a name, a company and dates. @param {any} c */
export const products = (c) => (c.experience ?? []).filter((/** @type {any} */ x) => x.summary).length;

/** Experience products and open-source projects merged into one section with filters. @param {any} c */
const experience = (c) => {
  const exp = c.experience ?? [];
  const proj = c.projects ?? [];
  const items = workItems(c);
  const keys = slugs(items);
  const links = linksOf(c);
  const installs = marketTotals(c);
  const stars = (/** @type {any} */ x) => `<span>${Number(x.stars) > 0 ? `${icon.star}<span class="sr">Stars: </span>${esc(x.stars)}` : `${icon.code}OSS`}</span>`;
  const detail = articles(
    'experience',
    items,
    (x) => {
      const write = linker(links.names, `/experience/${keys[items.indexOf(x)]}`);
      if (x.kind === 'project') {
        const code = /^https:\/\/github\.com\/[^/]+\/[^/]+\/?$/i.test(x.url) ? `${x.url.replace(/\/$/, '')}/stargazers` : '';
        const stars = Number(x.stars) > 0 ? ` ${to(code, `${icon.star}${esc(x.stars)}<span class="sr"> stars on GitHub</span>`)}` : '';
        return `<header class="detail-head">${picture(x.icon, x.name, 'detail-icon', 64)}<div><h3 tabindex="-1">${esc(x.name)}</h3><p>Open source${x.start ? ` since ${esc(month(x.start))}` : ''}${stars}</p></div></header>
        <div class="prose">${paragraphs(x.summary, write)}</div>${points(x.points, write)}
        ${foot(
          x.stack,
          `${link(x.url, projectLink(x.url), 'link', mark('', x.url))}${(x.links ?? []).map((/** @type {any} */ l) => link(l.url, l.label, 'link', mark(l.label, l.url))).join('')}`,
          links.group,
        )}`;
      }
      return `<header class="detail-head">${picture(x.icon, x.name, 'detail-icon', 64)}<div><h3 tabindex="-1">${esc(x.name)}</h3><p>${[x.role, x.type].filter(Boolean).map(whole).join(' · ')}</p></div></header>
        ${facts([['Company', x.company], ['Dates', span(x)], ['Location', x.place, mapLink('Location', x.place)], ['Platforms', (x.platforms ?? []).join(', ')]])}
        ${stores((x.markets ?? []).map((/** @type {any} */ m) => ({ ...m, url: links.market(m) })), itemDownloads(x))}
        ${x.summary ? `<div class="prose">${paragraphs(x.summary, write)}</div>` : ''}${points(x.points, write)}${notes(x.details, write)}
        ${foot(x.stack, moreLinks(x).map((/** @type {any} */ l) => link(l.url, l.label, 'link', mark(l.label, l.url))).join(''), links.group)}`;
    },
  );
  const filters =
    exp.length && proj.length
      ? `<div class="filters" role="group" aria-label="Filter work">
        <button type="button" class="filter" data-filter="all" aria-pressed="true">${icon.grid}<span>All</span></button>
        <button type="button" class="filter" data-filter="experience" aria-pressed="false">${inlineIcon(icon.experience)}<span>Experience</span></button>
        <button type="button" class="filter" data-filter="project" aria-pressed="false">${icon.code}<span>Projects</span></button>
        <button type="button" class="filter" data-filter="only" aria-pressed="false" hidden></button>
      </div>`
      : '';
  const main = `${filters}${list(
    'experience',
    items,
    (x) => (x.kind === 'project' ? (x.stack ?? []).slice(0, 2).join(', ') : brief(x.company)),
    (x) => (x.kind === 'project' ? stars(x) : `${years(x) ? `<span>${esc(years(x))}</span>` : ''}${rowInstalls(x)}`),
    (x) => picture(x.icon, x.name, 'row-icon', 40),
  )}`;
  const parts = [];
  const made = products(c);
  if (made) parts.push(`${made} ${made === 1 ? 'product' : 'products'}`);
  if (proj.length) parts.push(`${proj.length} open source`);
  if (installs.total > 0) parts.push(`${formatDownloads(installs.total)} installs`);
  return section('experience', c.menu.experience, main, detail, {
    list: true,
    // Each of them stays in one piece when there is only room for two lines.
    note: parts.map((part) => part.replaceAll(' ', '\u00a0')).join('\u00a0· '),
    glyph: icon.experience,
  });
};

/** @param {any} c */
const skills = (c) => {
  const items = c.skills ?? [];
  const links = linksOf(c);
  /** A skill on a line of its own, with a link to where it was used or to its page. @param {any} g @param {string} text */
  const word = (g, text) => {
    const { url, count } = links.skill(g, text);
    // A long name like "flutter_blue_plus" breaks between its parts.
    return to(url, `<span>${esc(text).replace(/_(?=.)/g, '_<wbr>')}</span>${count ? `<small><span class="sr">, used in </span>${count}<span class="sr"> ${count === 1 ? 'product' : 'products'}</span></small>` : ''}${url ? arrow(url) : ''}`, 'tap');
  };
  /** The work that a group of skills was used in. @param {any} g */
  const uses = (g) => {
    const list = links.usersOf(g);
    return list.length
      ? `<div class="uses"><h4>${inlineIcon(icon.experience)}<span>Used in</span></h4><ul>${list
          .map((u) => `<li>${to(`/experience/${u.key}`, `${picture(u.x.icon, u.x.name, 'uses-icon', 36)}<span><strong>${esc(u.x.name)}</strong><span>${esc(u.words.slice(0, 2).map((w) => w.replace(/\s+with\s.*$/, '')).join(', '))}${u.words.length > 2 ? ` +${u.words.length - 2}` : ''}</span></span>`, 'tap')}</li>`)
          .join('')}</ul></div>`
      : '';
  };
  const badge = (/** @type {any} */ x, /** @type {string} */ cls) => `<span class="${cls} is-badge ${skillTone(x.name)}" aria-hidden="true">${skillIcon(x.name)}</span>`;
  const detail = articles(
    'skills',
    items,
    (x) => `<header class="detail-head">${badge(x, 'detail-icon')}<div><h3 tabindex="-1">${esc(x.name)}</h3>${x.note ? `<p>${esc(x.note)}</p>` : ''}</div></header>
        <ul class="words${(x.items ?? []).length < 7 ? ' is-few' : ''}">${(x.items ?? []).map((/** @type {string} */ t) => `<li>${word(x, t)}</li>`).join('')}</ul>${uses(x)}`,
  );
  return section('skills', c.menu.skills, list('skills', items, (x) => x.note, (x) => `<span>${(x.items ?? []).length}</span>`, (x) => badge(x, 'row-icon')), detail, {
    list: true,
    glyph: icon.skills,
  });
};

/** Every way to reach the owner of the site. @param {any} c @returns {{ label: string, note: string, url: string }[]} */
export const ways = (c) => {
  const { email, links } = c.contact;
  const tel = String(c.profile.phone ?? '').trim();
  return [
    ...(email ? [{ label: 'Email', note: email, url: `mailto:${email}` }] : []),
    ...(tel ? [{ label: 'Phone', note: tel, url: `tel:${tel.replace(/[^+\d]/g, '')}` }] : []),
    ...(links ?? []),
  ].filter((w) => safeUrl(w.url));
};

/** @param {any} c */
const contact = (c) => {
  const x = c.contact;
  const main = `<p class="headline">${whole(x.headline)}</p>
      <div class="prose">${paragraphs(x.text)}</div>
      ${x.email ? `<p class="mail"><a class="mail-link" href="mailto:${esc(x.email)}">${logo('mail')}<span>${soft(x.email)}</span></a><button type="button" class="copy" data-copy="${esc(x.email)}">${icon.copy}<span>Copy email</span></button></p>` : ''}`;
  const detail = `<ul class="ways">${[...ways(c), { label: 'Résumé', note: 'PDF', url: pdfUrl(c) }]
    .map(
      (r) =>
        `<li><a href="${esc(safeUrl(r.url))}"${/^(tel|mailto):/.test(r.url) ? '' : ' target="_blank" rel="noopener"'}>${mark(r.label, r.url)}<span class="ways-label">${esc(r.label)}</span><span class="ways-note">${soft(r.note)}</span>${icon.out}</a></li>`,
    )
    .join('')}</ul>`;
  return section('contact', c.menu.contact, main, detail, { glyph: icon.contact });
};

/**
 * The bar at the top. The simple mode has the same one, with a short list as its menu and a
 * button for a light or dark page.
 * @param {any} c @param {boolean} [simple]
 */
export const bar = (c, simple = false) => `<nav class="dock" id="dock" aria-label="Site">
  <div class="bar${c.look?.barWords === 'icons' ? ' is-short' : ''}">
    <a class="bar-item" data-dock="home" href="/">${icon.home}<span>Home</span></a>
    ${
      simple
        ? `<details class="bar-menu" data-dock="menu"><summary class="bar-item">${icon.menu}<span class="bar-word"><span>Menu</span><span>Close</span></span></summary><ul>${SECTIONS.map((id) => `<li><a href="#${id}">${icon[id]}${esc(c.menu[id])}</a></li>`).join('')}<li><button type="button" data-dock="paper">${icon.sun}<span class="on-dark">Light page</span>${icon.moon}<span class="on-light">Dark page</span></button></li></ul></details>`
        : `<button type="button" class="bar-item" data-dock="menu" aria-expanded="false" aria-controls="menu">${icon.menu}<span class="bar-word"><span>Menu</span><span>Close</span></span></button>`
    }
    <a class="bar-item" data-dock="simple" role="switch" aria-checked="${simple}" aria-label="Simple mode" href="${simple ? '/' : '/simple/'}" draggable="false"><span class="switch"><span class="switch-knob">${icon.simple}</span></span><span>Simple</span></a>
    <a class="bar-item" data-dock="pdf" href="${esc(pdfUrl(c))}" download>${icon.save}<span>PDF</span></a>
  </div>
</nav>`;

/** Section named by an address like /experience/tobank, or home. @param {string} path */
export const sceneOf = (path) => {
  const first = path.split('/')[1];
  if (first === 'projects') return 'experience';
  return SECTIONS.find((id) => id === first) ?? 'home';
};

/** Everything inside #app. `first` is the box that shows before the script runs. @param {any} content @param {string} [first] */
export const renderApp = (content, first = '') =>
  `${logoSheet()}${bar(content)}<main id="main">${hero(content, first === 'home')}${menu(content)}${[about, skills, experience, contact]
    .map((part) => part(content))
    .join('')
    .replace(`<section class="section" id="${first}"`, `<section class="section is-first" id="${first}"`)
    .replace(`<section class="section is-list" id="${first}"`, `<section class="section is-list is-first" id="${first}"`)}</main>`;

/** Fonts that a page needs from the start. @param {string[]} fonts */
export const preload = (fonts) => [...new Set(fonts)].map((f) => `<link rel="preload" href="${fontFile(f)}" as="font" type="font/woff2" crossorigin>`).join('\n');

/** The size of the picture for shared links that LinkedIn, WhatsApp, Telegram and the others ask for. */
export const SHARE = { width: 1200, height: 630 };

/** Title, description and share data for <head>. @param {any} content @param {string} origin @param {{ first?: string, fonts?: string[], css?: string, share?: string }} [o] what the site opens with, or the fonts and rules of a page that is not the site itself, and where the wide picture for shared links is */
export const renderHead = (content, origin = '', o = {}) => {
  const { site, profile, contact: x } = content;
  const base = (site.url || origin || '').replace(/\/$/, '');
  const photo = safeUrl(profile.photo);
  const image = photo && base ? (photo.startsWith('/') ? base + photo : photo) : '';
  // Without the wide picture the photo takes its place.
  const wide = o.share && base ? base + o.share : '';
  const person = {
    '@context': 'https://schema.org',
    '@type': 'Person',
    name: profile.name,
    jobTitle: [profile.role, profile.role2].filter(Boolean).join(', '),
    description: site.description,
    ...(base ? { url: base } : {}),
    ...(image ? { image } : {}),
    sameAs: (x.links ?? []).map((/** @type {any} */ l) => l.url).filter((/** @type {string} */ u) => /^https?:/.test(u)),
    knowsAbout: profile.skills,
  };
  const { headFont, titleFont, textFont, font, smallFont } = content.look;
  // The first box has no titles.
  return `${preload(o.fonts ?? [textFont, headFont, font, smallFont, ...((o.first ?? 'home') === 'home' ? [] : [titleFont])])}
<style>${o.css ?? lookCss(content.look)}</style>
<title>${esc(site.title)}</title>
<meta name="description" content="${esc(site.description)}">
<meta property="og:type" content="profile">
<meta property="og:title" content="${esc(site.title)}">
<meta property="og:description" content="${esc(site.description)}">
${base ? `<meta property="og:url" content="${esc(base)}/">\n<link rel="canonical" href="${esc(base)}/">` : ''}
${wide || image ? `<meta property="og:image" content="${esc(wide || image)}">\n<meta property="og:image:alt" content="${esc(site.title)}">` : ''}
${wide ? `<meta property="og:image:width" content="${SHARE.width}">\n<meta property="og:image:height" content="${SHARE.height}">` : ''}
<meta name="twitter:card" content="${wide ? 'summary_large_image' : 'summary'}">
<script type="application/ld+json">${json(person)}</script>`;
};

/** JSON that is safe inside a script element. @param {unknown} v */
export const json = (v) => JSON.stringify(v).replace(/[<>&\u2028\u2029]/g, (c) => '\\u' + c.charCodeAt(0).toString(16).padStart(4, '0'));
