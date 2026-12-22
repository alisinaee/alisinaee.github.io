// HTML templates shared by the server (first paint, search engines, no-JS) and the
// browser (live preview in the admin panel). Every value is escaped here.
import { faceOf, lookCss } from './look.js';

export const SECTIONS = /** @type {const} */ (['about', 'skills', 'experience', 'contact']);

/** Experience jobs and open-source projects together, in one list. @param {any} c */
export const workItems = (c) => [
  ...(c.experience ?? []).map((/** @type {any} */ x) => ({ ...x, kind: 'experience' })),
  ...(c.projects ?? []).map((/** @type {any} */ x) => ({ ...x, kind: 'project' })),
];

/** @param {unknown} v */
export const esc = (v) =>
  String(v ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c] ?? c);

/** Only links a visitor can safely follow. @param {unknown} v */
export const safeUrl = (v) => {
  const url = String(v ?? '').trim();
  if (/^(https?:\/\/|mailto:|tel:)/i.test(url)) return url;
  if (/^\/(?!\/)/.test(url)) return url;
  return '';
};

/** Escaped text whose hyphenated words stay on one line. @param {unknown} v */
const whole = (v) => esc(v).replace(/[\p{L}\p{N}]+(?:-[\p{L}\p{N}]+)+/gu, '<span class="whole">$&</span>');

/** @param {string} name */
export const slug = (name) =>
  String(name ?? '')
    .toLowerCase()
    .normalize('NFKD')
    .replace(/[^\p{L}\p{N}]+/gu, '-')
    .replace(/^-+|-+$/g, '') || 'item';

/** One address for every entry of a list; a second "Freelance" becomes "freelance-2". @param {{ name: string }[]} items @returns {string[]} */
export const slugs = (items) => {
  /** @type {Set<string>} */
  const used = new Set();
  return (items ?? []).map((x) => {
    const base = slug(x.name);
    let s = base;
    for (let n = 2; used.has(s); n++) s = `${base}-${n}`;
    used.add(s);
    return s;
  });
};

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

/** @param {{start: string, end: string}} x */
const span = (x) => (x.start ? `${month(x.start)} to ${x.end ? month(x.end) : 'now'}` : '');
/** @param {{start: string, end: string}} x */
const years = (x) => {
  const a = year(x.start);
  const b = x.end ? year(x.end) : 'now';
  return !a ? '' : a === b ? a : `${a} to ${b}`;
};

const paragraphs = (/** @type {string} */ text) =>
  String(text ?? '')
    .split(/\n{2,}/)
    .filter((p) => p.trim())
    .map((p) => `<p>${esc(p.trim())}</p>`)
    .join('');

const svg = (d, cls = '') => `<svg${cls ? ` class="${cls}"` : ''} viewBox="0 0 24 24" aria-hidden="true">${d}</svg>`;
const icon = {
  menu: svg('<path d="M4 16.5 16.5 4M7.5 20 20 7.5"/>'),
  home: svg('<path d="M4.5 10.8 12 4.500l7.500 6.300v6.400a2.300 2.300 0 0 1-2.300 2.300H6.800a2.300 2.300 0 0 1-2.300-2.300Z"/>'),
  out: svg('<path d="M8 16 16.5 7.5M9 7h8v8"/>', 'i-out'),
  back: svg('<path d="m14.5 5.5-6.5 6.5 6.5 6.5"/>'),
  next: svg('<path d="m9.5 5.5 6.5 6.5-6.5 6.5"/>', 'i-next'),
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
  layers: svg('<path d="m12 4 8.5 4.5L12 13 3.5 8.5Z"/><path d="m3.5 12.6 8.5 4.5 8.5-4.5M3.5 16.5 12 21l8.5-4.5"/>', 'ic-indigo'),
  branch: svg('<circle cx="6.8" cy="6.5" r="2.2"/><circle cx="6.8" cy="17.5" r="2.2"/><circle cx="17.2" cy="9.2" r="2.2"/><path d="M6.8 8.7v6.6M17.2 11.4c0 3.2-3.4 4-10.4 4"/>', 'ic-green'),
  wrench: svg('<path d="M14.6 6.2a4.6 4.6 0 0 0-5.4 5.4L4.2 16.6a2.1 2.1 0 0 0 3 3l5-5a4.6 4.6 0 0 0 5.4-5.4l-2.6 2.6-2.8-.6-.6-2.8Z"/>', 'ic-amber'),
  pkg: svg('<path d="m12 3.2 8 4.2v9.2l-8 4.2-8-4.2V7.4Z"/><path d="m4 7.4 8 4.2 8-4.2M12 11.6v9.2"/>', 'ic-orange'),
  bluetooth: svg('<path d="m7.2 7.5 9.6 9L12 20.8V3.2l4.8 4.3-9.6 9"/>', 'ic-bluetooth'),
  rocket: svg('<path d="M12 3.5c3.5 2.4 5 6.4 5 10.2l-5 3.6-5-3.6c0-3.8 1.5-7.8 5-10.2Z"/><path d="M7 13.7 4.2 16.5l2.8.8M17 13.7l2.8 2.8-2.8.8M12 17.3v3.2"/><circle cx="12" cy="10" r="1.6"/>', 'ic-orange'),
  mail: svg('<rect x="3.5" y="5.5" width="17" height="13" rx="2.4"/><path d="m4.5 7 7.5 6 7.5-6"/>', 'i-inline ic-mail'),
  copy: svg('<rect x="8.5" y="8.5" width="11" height="11" rx="2"/><path d="M5.5 15.5h-1a1.5 1.5 0 0 1-1.5-1.5V5.5A1.5 1.5 0 0 1 4.5 4h8.5a1.5 1.5 0 0 1 1.5 1.5v1"/>', 'i-inline'),
  doc: svg('<path d="M7 3.5h6.6L18.5 8.4V19a1.8 1.8 0 0 1-1.8 1.8H7A1.8 1.8 0 0 1 5.2 19V5.3A1.8 1.8 0 0 1 7 3.5Z"/><path d="M13.5 3.5v5h5M8.6 13h6.8M8.6 16.5h4.5"/>', 'ic-pdf'),
  github: svg('<path d="M9.5 19.2c-4 .9-4-2-5.6-2.4m11.2 4.8v-3a2.6 2.6 0 0 0-.8-2c2.5-.3 5.2-1.2 5.2-5.6a4.4 4.4 0 0 0-1.2-3 4 4 0 0 0-.1-3s-1-.3-3.1 1.2a10.6 10.6 0 0 0-5.6 0C7.4 4.7 6.4 5 6.4 5a4 4 0 0 0-.1 3 4.4 4.4 0 0 0-1.2 3c0 4.4 2.7 5.3 5.2 5.6a2.6 2.6 0 0 0-.8 2v3"/>', 'ic-github'),
  linkedin: svg('<rect x="3.8" y="3.8" width="16.4" height="16.4" rx="2.6"/><path d="M8.2 10.2v6M8.2 7.4v.1M12 16.2v-3.5a2.3 2.3 0 0 1 4.6 0v3.5M12 10.2v6"/>', 'ic-linkedin'),
  instagram: svg('<rect x="3.8" y="3.8" width="16.4" height="16.4" rx="4.4"/><circle cx="12" cy="12" r="3.6"/><path d="M16.8 7.2v.1"/>', 'ic-instagram'),
  grid: svg('<rect x="4" y="4" width="6.5" height="6.5" rx="1.6"/><rect x="13.5" y="4" width="6.5" height="6.5" rx="1.6"/><rect x="4" y="13.5" width="6.5" height="6.5" rx="1.6"/><rect x="13.5" y="13.5" width="6.5" height="6.5" rx="1.6"/>', 'i-inline ic-sky'),
  tel: svg('<path d="M6.4 4.5h3.2l1.4 3.8-2 1.4a11.5 11.5 0 0 0 5.3 5.3l1.4-2 3.8 1.4v3.2a1.8 1.8 0 0 1-2 1.8A15.4 15.4 0 0 1 4.6 6.5a1.8 1.8 0 0 1 1.8-2Z"/>', 'ic-phone'),
  download: svg('<path d="M12 4.2v10.2m0 0-3.8-3.8M12 14.4l3.8-3.8M5 18.8h14"/>', 'i-inline ic-green'),
  bazaar: svg('<path d="M5.5 8.5h13l-1 11h-11l-1-11Z"/><path d="M9 8.5V6.8a3 3 0 0 1 6 0v1.7"/>', 'ic-bazaar'),
  myket: svg('<rect x="4" y="4" width="16" height="16" rx="4.5"/><path d="m10 8.5 5.5 3.5-5.5 3.5Z"/>', 'ic-myket'),
  play: svg('<path d="M6.2 4.5 18.8 12 6.2 19.5Z"/><path d="m6.2 4.5 8.4 7.5-8.4 7.5"/>', 'ic-play'),
  apple: svg('<path d="M15.4 12.6c0-2 1.6-3 1.7-3.1-1-1.4-2.4-1.6-2.9-1.6-1.2-.1-2.4.7-3 .7-.6 0-1.6-.7-2.6-.7-1.3 0-2.5.8-3.2 2-1.4 2.4-.3 6 1 7.9.6.9 1.4 2 2.4 1.9 1 0 1.3-.6 2.5-.6 1.2 0 1.5.6 2.5.6 1 0 1.7-1 2.3-1.9.7-1 1-2.1 1-2.1 0-.1-1.7-.7-1.7-3.1Z"/><path d="M13.6 6.4c.5-.6.9-1.5.8-2.4-.8 0-1.7.5-2.2 1.2-.5.5-.9 1.4-.8 2.3.9.1 1.7-.4 2.2-1.1Z"/>', 'ic-apple'),
  sibapp: svg('<path d="M12 4.5c2.2 0 4 1.8 4 4s-1.8 4-4 4-4-1.8-4-4 1.8-4 4-4Z"/><path d="M5.5 19.5c1.5-2.8 3.9-4.2 6.5-4.2s5 1.4 6.5 4.2"/>', 'ic-sibapp'),
  sibche: svg('<circle cx="12" cy="13" r="6.2"/><path d="M12 6.8c0-1.8 1.2-3 2.8-3.3-.2 1.7-1.2 2.9-2.8 3.3Z"/>', 'ic-sibche'),
  store: svg('<path d="M4.5 9.5 6 4.5h12l1.5 5"/><path d="M4.5 9.5a2.5 2.5 0 0 0 5 0 2.5 2.5 0 0 0 5 0 2.5 2.5 0 0 0 5 0"/><path d="M6 12v7.5h12V12"/>', 'ic-sky'),
};

const factIcon = (/** @type {string} */ label) => {
  const s = String(label ?? '').toLowerCase();
  if (/locat|place|city/.test(s)) return icon.pin;
  if (/experienc|date|year|since/.test(s)) return icon.clock;
  if (/lang/.test(s)) return icon.globe;
  if (/edu|school|univ|degree/.test(s)) return icon.edu;
  if (/compan|org|client/.test(s)) return icon.building;
  if (/stack|tech|tool/.test(s)) return icon.code;
  if (/star/.test(s)) return icon.star;
  if (/type|kind/.test(s)) return icon.pkg;
  if (/now|current/.test(s)) return icon.spark;
  return '';
};
const serviceIcon = (/** @type {string} */ title) => {
  const s = String(title ?? '').toLowerCase();
  if (/mvp|scratch|launch/.test(s)) return icon.rocket;
  if (/ai|llm|agent|model/.test(s)) return icon.cpu;
  if (/rescue|refactor|sdui|clean/.test(s)) return icon.wrench;
  if (/blue|ble|iot|track/.test(s)) return icon.bluetooth;
  return icon.spark;
};
const skillIcon = (/** @type {string} */ name) => {
  const s = String(name ?? '').toLowerCase();
  if (/mobile|app|flutter/.test(s) && !/package/.test(s)) return icon.phone;
  if (/ai|llm|agent/.test(s)) return icon.cpu;
  if (/arch|sdui|system/.test(s)) return icon.layers;
  if (/state|bloc|riverpod/.test(s)) return icon.branch;
  if (/tool|ci|cd|devops/.test(s)) return icon.wrench;
  if (/lang|code|other/.test(s)) return icon.code;
  if (/pack|lib|pub/.test(s)) return icon.pkg;
  return icon.layers;
};
const storeIcon = (/** @type {string} */ name) => {
  const s = String(name ?? '').toLowerCase();
  if (/bazaar|bazar/.test(s)) return icon.bazaar;
  if (/myket/.test(s)) return icon.myket;
  if (/google\s*play|play\.google/.test(s)) return icon.play;
  if (/app\s*store|apps\.apple|apple/.test(s)) return icon.apple;
  if (/sibapp/.test(s)) return icon.sibapp;
  if (/sibche/.test(s)) return icon.sibche;
  return icon.store;
};
const storeTone = (/** @type {string} */ name) => {
  const s = String(name ?? '').toLowerCase();
  if (/bazaar|bazar/.test(s)) return 'ic-bazaar';
  if (/myket/.test(s)) return 'ic-myket';
  if (/google\s*play|play\.google/.test(s)) return 'ic-play';
  if (/app\s*store|apps\.apple|apple/.test(s)) return 'ic-apple';
  if (/sibapp/.test(s)) return 'ic-sibapp';
  if (/sibche/.test(s)) return 'ic-sibche';
  return 'ic-sky';
};
/** Parses strings like "1.1M+", "500K+", "5K+" into numeric floor values. @param {unknown} v */
export const parseDownloads = (v) => {
  const m = String(v ?? '').replace(/,/g, '').match(/(\d+(?:\.\d+)?)\s*([kmb])?\+?/i);
  if (!m) return 0;
  const suffix = (m[2] ?? '').toLowerCase();
  if (suffix === 'b') return Math.round(Number(m[1]) * 1_000_000_000);
  if (suffix === 'm') return Math.round(Number(m[1]) * 1_000_000);
  if (suffix === 'k') return Math.round(Number(m[1]) * 1_000);
  return 0;
};
/** Formats a download total conservatively without overstating. @param {number} n */
export const formatDownloads = (n) => {
  if (n >= 1_000_000) return `${(Math.floor(n / 100_000) / 10).toFixed(1).replace(/\.0$/, '')}M+`;
  if (n >= 1_000) return `${Math.floor(n / 1_000)}K+`;
  return n > 0 ? `${n}+` : '';
};
/** Total installs across all market entries of one app. @param {any} x */
const itemDownloads = (x) => (x?.markets ?? []).reduce((sum, /** @type {any} */ m) => sum + parseDownloads(m.downloads), 0);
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
const normUrl = (/** @type {unknown} */ u) => String(u ?? '').trim().replace(/\/+$/, '').toLowerCase();
/** Store-by-store cards for Work detail or About summary. @param {any[]} items @param {number} total @param {string} [heading] @param {boolean} [summary] */
const marketCards = (items, total, heading = 'App markets', summary = false) => {
  if (!items?.length) return '';
  return `<div class="markets${summary ? ' is-summary' : ''}">
    <div class="markets-head"><h4>${icon.download}<span>${esc(heading)}</span></h4>${total > 0 ? `<span class="markets-total">${esc(formatDownloads(total))} installs</span>` : ''}</div>
    <ul class="market-grid">${items
      .map((m) => {
        const href = safeUrl(m.url);
        const body = `<span class="market-icon ${storeTone(m.store)}" aria-hidden="true">${storeIcon(m.store)}</span><span class="market-info"><span class="market-val">${esc(m.downloads || 'Live')}</span><span class="market-store">${esc(m.store)}${m.note ? ` <span class="market-note">· ${esc(m.note)}</span>` : ''}</span></span>${href ? icon.out : ''}`;
        return `<li>${href ? `<a class="market-card ${storeTone(m.store)}" href="${esc(href)}" target="_blank" rel="noopener">${body}</a>` : `<div class="market-card ${storeTone(m.store)}">${body}</div>`}</li>`;
      })
      .join('')}</ul>
  </div>`;
};
const wayIcon = (/** @type {string} */ label, /** @type {string} */ url) => {
  const s = `${label ?? ''} ${url ?? ''}`.toLowerCase();
  if (/mailto:|email/.test(s)) return icon.contact;
  if (/tel:|phone/.test(s)) return icon.tel;
  if (/cafebazaar|bazaar|bazar/.test(s)) return icon.bazaar;
  if (/myket/.test(s)) return icon.myket;
  if (/play\.google|google\s*play/.test(s)) return icon.play;
  if (/apps\.apple|app\s*store/.test(s)) return icon.apple;
  if (/sibapp/.test(s)) return icon.sibapp;
  if (/sibche/.test(s)) return icon.sibche;
  if (/github/.test(s)) return icon.github;
  if (/linkedin/.test(s)) return icon.linkedin;
  if (/instagram/.test(s)) return icon.instagram;
  if (/r[eé]sum[eé]|cv|\.pdf/.test(s)) return icon.doc;
  return icon.globe;
};
const skillTone = (/** @type {string} */ name) => {
  const s = String(name ?? '').toLowerCase();
  if (/mobile|app|flutter/.test(s) && !/package/.test(s)) return 'ic-sky';
  if (/ai|llm|agent/.test(s)) return 'ic-violet';
  if (/arch|sdui|system/.test(s)) return 'ic-indigo';
  if (/state|bloc|riverpod/.test(s)) return 'ic-green';
  if (/tool|ci|cd|devops/.test(s)) return 'ic-amber';
  if (/lang|code|other/.test(s)) return 'ic-pink';
  if (/pack|lib|pub/.test(s)) return 'ic-orange';
  return 'ic-indigo';
};
const wayTone = (/** @type {string} */ label, /** @type {string} */ url) => {
  const s = `${label ?? ''} ${url ?? ''}`.toLowerCase();
  if (/mailto:|email/.test(s)) return 'ic-mail';
  if (/tel:|phone/.test(s)) return 'ic-phone';
  if (/github/.test(s)) return 'ic-github';
  if (/linkedin/.test(s)) return 'ic-linkedin';
  if (/instagram/.test(s)) return 'ic-instagram';
  if (/r[eé]sum[eé]|cv|\.pdf/.test(s)) return 'ic-pdf';
  return 'ic-teal';
};
const inlineIcon = (markup) => (markup.includes('i-inline') ? markup : markup.includes('class="') ? markup.replace('class="', 'class="i-inline ') : markup.replace('<svg ', '<svg class="i-inline" '));

/** @param {string} src @param {string} name @param {string} cls @param {number} size */
const picture = (src, name, cls, size) => {
  const url = safeUrl(src);
  if (url) return `<img class="${cls}" src="${esc(url)}" alt="" width="${size}" height="${size}" loading="lazy" decoding="async">`;
  return `<span class="${cls} is-letter" aria-hidden="true">${esc((name ?? '').trim().charAt(0))}</span>`;
};

/** @param {string} url @param {string} label @param {string} [cls] @param {string} [lead] */
const link = (url, label, cls = 'link', lead = '') => {
  const href = safeUrl(url);
  if (!href) return '';
  const out = /^https?:/i.test(href);
  return `<a class="${cls}" href="${esc(href)}"${out ? ' target="_blank" rel="noopener"' : ''}>${lead}${esc(label)}${out ? icon.out : ''}</a>`;
};

/** @param {any} c @param {boolean} first */
const hero = (c, first) => {
  const p = c.profile;
  const photo = safeUrl(p.photo);
  const job = (c.experience ?? []).find((/** @type {any} */ x) => x.start && !x.end);
  const rows = [
    ...(job ? [{ label: 'Now', value: [job.name, brief(job.company)].filter(Boolean).join(' at ') }] : []),
    ...(c.about.facts ?? []).slice(0, 5),
  ];
  const ways = [
    ...(c.contact.email ? [{ label: 'Email', url: `mailto:${c.contact.email}` }] : []),
    ...(c.contact.links ?? []).slice(0, 2),
    ...(safeUrl(p.resume) ? [{ label: 'Résumé', url: p.resume }] : []),
  ];
  const mt = marketTotals(c);
  const storePills = mt.stores.filter((s) => s.total > 0);
  const heroMarkets =
    mt.total > 0
      ? `<div class="hero-markets" aria-label="App market downloads"><span class="hero-markets-total">${icon.download}<strong>${esc(formatDownloads(mt.total))}</strong><span>installs</span></span>${storePills
          .map((s) => `<span class="hero-store ${storeTone(s.store)}">${inlineIcon(storeIcon(s.store))}<span>${esc(s.store)}</span><strong>${esc(formatDownloads(s.total))}</strong></span>`)
          .join('')}</div>`
      : '';
  return `<section class="hero${first ? ' is-first' : ''}" id="home" data-scene="home" aria-labelledby="hero-name">
  <div class="hero-in">
    <div class="who">
      ${photo ? `<img class="photo" src="${esc(photo)}" alt="Portrait of ${esc(p.name)}" width="176" height="176" fetchpriority="high" draggable="false">` : ''}
      <div>
        <h1 id="hero-name">${esc(p.name)}</h1>
        <p class="role">${whole(p.role)}${p.role2 ? `<br>${whole(p.role2)}` : ''}</p>
      </div>
    </div>
    ${p.intro ? `<p class="intro">${whole(p.intro)}</p>` : ''}
    <dl class="brief">${rows.map((f) => `<div><dt>${factIcon(f.label)}<span>${esc(f.label)}</span></dt><dd>${esc(f.value)}</dd></div>`).join('')}</dl>
    ${heroMarkets}
    <ul class="hero-skills" aria-label="Main skills">${(p.skills ?? []).map((/** @type {string} */ s) => `<li>${esc(s)}</li>`).join('')}</ul>
    <div class="reach">${p.status ? `<p class="status">${esc(p.status)}</p>` : ''}<p class="links">${ways.map((w) => link(w.url, w.label, 'link', inlineIcon(wayIcon(w.label, w.url)))).join('')}</p></div>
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

/** @param {any} c */
const about = (c) => {
  const a = c.about;
  const mt = marketTotals(c);
  const storeSummary = mt.stores.length
    ? marketCards(
        mt.stores.map((s) => ({
          store: s.store,
          downloads: s.total > 0 ? formatDownloads(s.total) : 'iOS',
          note: `${s.apps} ${s.apps === 1 ? 'app' : 'apps'}`,
          url: '',
        })),
        mt.total,
        'App markets',
        true,
      )
    : '';
  const main = `<div class="prose">${paragraphs(a.summary)}</div>
      ${storeSummary}
      ${facts((a.facts ?? []).map((/** @type {any} */ f) => [f.label, f.value]))}`;
  const detail = `<h3 class="lead">${esc(a.servicesTitle)}</h3>
      <ul class="services">${(a.services ?? []).map((/** @type {any} */ s) => `<li><h4>${inlineIcon(serviceIcon(s.title))}<span>${esc(s.title)}</span></h4><p>${esc(s.text)}</p></li>`).join('')}</ul>`;
  return section('about', c.menu.about, main, detail, { glyph: icon.about });
};

/** @param {string} id @param {any[]} items @param {(x: any) => string} sub @param {(x: any) => string} meta @param {(x: any) => string} pic @param {(x: any) => string} [badge] */
const list = (id, items, sub, meta, pic, badge) => `<ul class="list" data-list="${id}">
        ${slugs(items)
          .map((key, i) => ({ key: esc(key), x: items[i], i }))
          .map(({ key, x, i }) => {
            const subText = sub(x);
            const b = badge ? badge(x) : '';
            const subHtml =
              subText || b
                ? `<span class="row-sub">${subText ? `<span>${esc(subText)}</span>` : ''}${b ? `<span class="row-dl">${b.startsWith('<') ? b : `${icon.download}${esc(b)}`}</span>` : ''}</span>`
                : '';
            return `<li${x.kind ? ` data-kind="${esc(x.kind)}"` : ''}><button type="button" class="row" data-item="${key}" aria-controls="${id}-${key}"${i === 0 ? ' aria-current="true"' : ''}>
          ${pic(x)}<span class="row-text"><span class="row-title">${esc(x.name)}</span>${subHtml}</span>${meta(x) ? `<span class="row-meta">${meta(x)}</span>` : ''}${icon.next}
        </button></li>`;
          })
          .join('\n        ')}
      </ul>`;

/** The details of a list, one article for each entry. @param {string} id @param {any[]} items @param {(x: any) => string} body */
const articles = (id, items, body) =>
  slugs(items)
    .map((key, i) => `<article class="detail${i === 0 ? ' is-on' : ''}" id="${id}-${esc(key)}" data-detail="${esc(key)}">${body(items[i])}</article>`)
    .join('');

const points = (/** @type {string[]} */ v) => (v?.length ? `<ul class="points">${v.map((t) => `<li>${esc(t)}</li>`).join('')}</ul>` : '');
/** @param {[string, string][]} rows */
const facts = (rows) => {
  const full = rows.filter(([, v]) => v);
  return full.length ? `<dl class="facts">${full.map(([k, v]) => `<div><dt>${factIcon(k)}<span>${esc(k)}</span></dt><dd>${esc(v)}</dd></div>`).join('')}</dl>` : '';
};
/** The story on the left, the facts next to it where there is room. @param {string} story @param {string} side */
const spread = (story, side) => `<div class="spread"><div>${story}</div>${side.trim() ? `<div class="side">${side}</div>` : ''}</div>`;

/** Experience products and open-source projects merged into one section with filters. @param {any} c */
const experience = (c) => {
  const exp = c.experience ?? [];
  const proj = c.projects ?? [];
  const items = workItems(c);
  const mt = marketTotals(c);
  const stars = (/** @type {any} */ x) => (Number(x.stars) > 0 ? `${icon.star}<span class="sr">Stars: </span>${esc(x.stars)}` : `${icon.code}<span>OSS</span>`);
  const detail = articles(
    'experience',
    items,
    (x) => {
      if (x.kind === 'project') {
        return `<header class="detail-head">${picture(x.icon, x.name, 'detail-icon', 64)}<div><h3 tabindex="-1">${esc(x.name)}</h3><p>${esc((x.stack ?? []).slice(0, 2).join(', '))}</p></div></header>
        ${spread(
          `<div class="prose">${paragraphs(x.summary)}</div>${points(x.points)}`,
          `${facts([['Type', 'Open source'], ['Stack', (x.stack ?? []).join(', ')], ['Stars on GitHub', Number(x.stars) > 0 ? String(x.stars) : '']])}
          <p class="links">${link(x.url, /github\.com/i.test(x.url) ? 'View on GitHub' : /pub\.dev/i.test(x.url) ? 'View on pub.dev' : 'Open project', 'link', inlineIcon(wayIcon('', x.url)))}</p>`,
        )}`;
      }
      const marketUrls = new Set((x.markets ?? []).map((/** @type {any} */ m) => normUrl(m.url)).filter(Boolean));
      const extraLinks = (x.links ?? []).filter((/** @type {any} */ l) => !marketUrls.has(normUrl(l.url)));
      const dl = itemDownloads(x);
      return `<header class="detail-head">${picture(x.icon, x.name, 'detail-icon', 64)}<div><h3 tabindex="-1">${esc(x.name)}</h3><p>${esc(x.role)}</p></div></header>
        ${x.markets?.length ? marketCards(x.markets, dl, 'App markets', false) : ''}
        ${spread(
          `<div class="prose">${paragraphs(x.summary)}</div>${points(x.points)}`,
          `${facts([['Company', x.company], ['Dates', span(x)], ['Location', x.place], ['Stack', (x.stack ?? []).join(', ')]])}
          ${extraLinks.length ? `<p class="links">${extraLinks.map((/** @type {any} */ l) => link(l.url, l.label, 'link', inlineIcon(wayIcon(l.label, l.url)))).join('')}</p>` : ''}`,
        )}`;
    },
  );
  const filters =
    exp.length && proj.length
      ? `<div class="filters" role="group" aria-label="Filter work">
        <button type="button" class="filter" data-filter="all" aria-pressed="true">${icon.grid}<span>All</span><span class="filter-count">${items.length}</span></button>
        <button type="button" class="filter" data-filter="experience" aria-pressed="false">${inlineIcon(icon.experience)}<span>Experience</span><span class="filter-count">${exp.length}</span></button>
        <button type="button" class="filter" data-filter="project" aria-pressed="false">${icon.code}<span>Projects</span><span class="filter-count">${proj.length}</span></button>
      </div>`
      : '';
  const main = `${filters}${list(
    'experience',
    items,
    (x) => (x.kind === 'project' ? (x.stack ?? []).slice(0, 2).join(', ') : brief(x.company)),
    (x) => (x.kind === 'project' ? stars(x) : esc(years(x))),
    (x) => picture(x.icon, x.name, 'row-icon', 40),
    (x) => {
      if (x.kind === 'project') return '';
      const dl = itemDownloads(x);
      if (dl > 0) return formatDownloads(dl);
      return x.markets?.length ? `${inlineIcon(storeIcon(x.markets[0].store))}${esc(x.markets[0].store)}` : '';
    },
  )}`;
  const parts = [];
  if (exp.length) parts.push(`${exp.length} ${exp.length === 1 ? 'product' : 'products'}`);
  if (proj.length) parts.push(`${proj.length} open-source ${proj.length === 1 ? 'project' : 'projects'}`);
  if (mt.total > 0) parts.push(`${formatDownloads(mt.total)} store downloads`);
  return section('experience', c.menu.experience, main, detail, {
    list: true,
    note: parts.join(' · '),
    glyph: icon.experience,
  });
};

/** @param {any} c */
const skills = (c) => {
  const items = c.skills ?? [];
  const badge = (/** @type {any} */ x, /** @type {string} */ cls) => `<span class="${cls} is-badge ${skillTone(x.name)}" aria-hidden="true">${skillIcon(x.name)}</span>`;
  const detail = articles(
    'skills',
    items,
    (x) => `<header class="detail-head">${badge(x, 'detail-icon')}<div><h3 tabindex="-1">${esc(x.name)}</h3>${x.note ? `<p>${esc(x.note)}</p>` : ''}</div></header>
        <ul class="words">${(x.items ?? []).map((/** @type {string} */ t) => `<li>${esc(t)}</li>`).join('')}</ul>`,
  );
  return section('skills', c.menu.skills, list('skills', items, (x) => x.note, (x) => String((x.items ?? []).length), (x) => badge(x, 'row-icon')), detail, {
    list: true,
    glyph: icon.skills,
  });
};

/** @param {any} c */
const contact = (c) => {
  const x = c.contact;
  const main = `<p class="headline">${whole(x.headline)}</p>
      <div class="prose">${paragraphs(x.text)}</div>
      ${x.email ? `<p class="mail"><a class="mail-link" href="mailto:${esc(x.email)}">${icon.mail}<span>${esc(x.email)}</span></a><button type="button" class="copy" data-copy="${esc(x.email)}">${icon.copy}<span>Copy email</span></button></p>` : ''}`;
  const tel = String(c.profile.phone ?? '').trim();
  const rows = [...(tel ? [{ label: 'Phone', note: tel, url: `tel:${tel.replace(/[^+\d]/g, '')}` }] : []), ...(x.links ?? [])];
  if (safeUrl(c.profile.resume)) rows.push({ label: 'Résumé', note: 'PDF', url: c.profile.resume, file: true });
  const detail = `<ul class="ways">${rows
    .filter((r) => safeUrl(r.url))
    .map(
      (r) =>
        `<li><a href="${esc(safeUrl(r.url))}"${/^tel:/.test(r.url) ? '' : ' target="_blank" rel="noopener"'}><span class="way-icon ${wayTone(r.label, r.url)}" aria-hidden="true">${wayIcon(r.label, r.url)}</span><span class="ways-label">${esc(r.label)}</span><span class="ways-note">${esc(r.note)}</span>${icon.out}</a></li>`,
    )
    .join('')}</ul>`;
  return section('contact', c.menu.contact, main, detail, { glyph: icon.contact });
};

const dock = () => `<div class="dock" id="dock">
  <button type="button" class="dock-item is-round" data-dock="home" aria-label="Back to the start">${icon.home}</button>
  <button type="button" class="dock-item" data-dock="menu" aria-expanded="false" aria-controls="menu">${icon.menu}<span data-menu-label>Menu</span></button>
</div>`;

/** Section named by an address like /experience/tobank, or home. @param {string} path */
export const sceneOf = (path) => {
  const first = path.split('/')[1];
  if (first === 'projects') return 'experience';
  return SECTIONS.find((id) => id === first) ?? 'home';
};

/** Everything inside #app. `first` is the box that shows before the script runs. @param {any} content @param {string} [first] */
export const renderApp = (content, first = '') =>
  `<main id="main">${hero(content, first === 'home')}${menu(content)}${[about, skills, experience, contact]
    .map((part) => part(content))
    .join('')
    .replace(`<section class="section" id="${first}"`, `<section class="section is-first" id="${first}"`)
    .replace(`<section class="section is-list" id="${first}"`, `<section class="section is-list is-first" id="${first}"`)}</main>${dock()}`;

/** Title, description and share data for <head>. @param {any} content @param {string} origin */
export const renderHead = (content, origin = '') => {
  const { site, profile, contact: x } = content;
  const base = (site.url || origin || '').replace(/\/$/, '');
  const photo = safeUrl(profile.photo);
  const image = photo && base ? (photo.startsWith('/') ? base + photo : photo) : '';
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
  return `<link rel="preload" href="/fonts/${faceOf(content.look?.font).file}.woff2" as="font" type="font/woff2" crossorigin>
<style>${lookCss(content.look)}</style>
<title>${esc(site.title)}</title>
<meta name="description" content="${esc(site.description)}">
<meta property="og:type" content="profile">
<meta property="og:title" content="${esc(site.title)}">
<meta property="og:description" content="${esc(site.description)}">
${base ? `<meta property="og:url" content="${esc(base)}/">\n<link rel="canonical" href="${esc(base)}/">` : ''}
${image ? `<meta property="og:image" content="${esc(image)}">` : ''}
<meta name="twitter:card" content="summary">
<script type="application/ld+json">${json(person)}</script>`;
};

/** JSON that is safe inside a script element. @param {unknown} v */
export const json = (v) => JSON.stringify(v).replace(/[<>&\u2028\u2029]/g, (c) => '\\u' + c.charCodeAt(0).toString(16).padStart(4, '0'));
