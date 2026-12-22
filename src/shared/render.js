// HTML templates shared by the server (first paint, search engines, no-JS) and the
// browser (live preview in the admin panel). Every value is escaped here.
import { faceOf, lookCss } from './look.js';

export const SECTIONS = /** @type {const} */ (['about', 'skills', 'experience', 'projects', 'contact']);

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

const icon = {
  menu: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 16.5 16.5 4M7.5 20 20 7.5"/></svg>',
  home: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4.5 10.8 12 4.500l7.500 6.300v6.400a2.300 2.300 0 0 1-2.300 2.300H6.800a2.300 2.300 0 0 1-2.300-2.300Z"/></svg>',
  out: '<svg class="i-out" viewBox="0 0 24 24" aria-hidden="true"><path d="M8 16 16.5 7.5M9 7h8v8"/></svg>',
  back: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="m14.5 5.5-6.5 6.5 6.5 6.5"/></svg>',
  next: '<svg class="i-next" viewBox="0 0 24 24" aria-hidden="true"><path d="m9.5 5.5 6.5 6.5-6.5 6.5"/></svg>',
  star: '<svg class="i-star" viewBox="0 0 24 24" aria-hidden="true"><path d="m12 4.2 2.4 4.9 5.4.8-3.9 3.8.9 5.4-4.8-2.6-4.8 2.6.9-5.4-3.9-3.8 5.4-.8Z"/></svg>',
};

/** @param {string} src @param {string} name @param {string} cls @param {number} size */
const picture = (src, name, cls, size) => {
  const url = safeUrl(src);
  if (url) return `<img class="${cls}" src="${esc(url)}" alt="" width="${size}" height="${size}" loading="lazy" decoding="async">`;
  return `<span class="${cls} is-letter" aria-hidden="true">${esc((name ?? '').trim().charAt(0))}</span>`;
};

/** @param {string} url @param {string} label @param {string} [cls] */
const link = (url, label, cls = 'link') => {
  const href = safeUrl(url);
  if (!href) return '';
  const out = /^https?:/i.test(href);
  return `<a class="${cls}" href="${esc(href)}"${out ? ' target="_blank" rel="noopener"' : ''}>${esc(label)}${out ? icon.out : ''}</a>`;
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
    <dl class="brief">${rows.map((f) => `<div><dt>${esc(f.label)}</dt><dd>${esc(f.value)}</dd></div>`).join('')}</dl>
    <ul class="hero-skills" aria-label="Main skills">${(p.skills ?? []).map((/** @type {string} */ s) => `<li>${esc(s)}</li>`).join('')}</ul>
    <div class="reach">${p.status ? `<p class="status">${esc(p.status)}</p>` : ''}<p class="links">${ways.map((w) => link(w.url, w.label)).join('')}</p></div>
  </div>
</section>`;
};

/** @param {any} c */
const menu = (c) => `<nav class="menu" id="menu" aria-label="Sections">
  ${SECTIONS.map((id) => `<a href="/${id}"><span>${esc(c.menu[id])}</span></a>`).join('\n  ')}
</nav>`;

/** @param {string} id @param {string} title @param {string} main @param {string} detail @param {{list?: boolean, note?: string, label?: string}} [o] */
const section = (id, title, main, detail, o = {}) => `<section class="section${o.list ? ' is-list' : ''}" id="${id}" data-scene="${id}" aria-labelledby="${id}-title">
  <div class="pane pane-main">
    <div class="scroll" tabindex="-1">
      <header class="pane-head"><h2 id="${id}-title" tabindex="-1">${esc(title)}</h2>${o.note ? `<p>${esc(o.note)}</p>` : ''}</header>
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
  const main = `<div class="prose">${paragraphs(a.summary)}</div>
      ${facts((a.facts ?? []).map((/** @type {any} */ f) => [f.label, f.value]))}`;
  const detail = `<h3 class="lead">${esc(a.servicesTitle)}</h3>
      <ul class="services">${(a.services ?? []).map((/** @type {any} */ s) => `<li><h4>${esc(s.title)}</h4><p>${esc(s.text)}</p></li>`).join('')}</ul>`;
  return section('about', c.menu.about, main, detail);
};

/** @param {string} id @param {any[]} items @param {(x: any) => string} sub @param {(x: any) => string} meta @param {boolean} pics */
const list = (id, items, sub, meta, pics = true) => `<ul class="list" data-list="${id}">
        ${slugs(items)
          .map((key, i) => ({ key: esc(key), x: items[i], i }))
          .map(
            ({ key, x, i }) => `<li><button type="button" class="row" data-item="${key}" aria-controls="${id}-${key}"${i === 0 ? ' aria-current="true"' : ''}>
          ${pics ? picture(x.icon, x.name, 'row-icon', 40) : ''}<span class="row-text"><span class="row-title">${esc(x.name)}</span>${sub(x) ? `<span class="row-sub">${esc(sub(x))}</span>` : ''}</span>${meta(x) ? `<span class="row-meta">${meta(x)}</span>` : ''}${icon.next}
        </button></li>`,
          )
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
  return full.length ? `<dl class="facts">${full.map(([k, v]) => `<div><dt>${esc(k)}</dt><dd>${esc(v)}</dd></div>`).join('')}</dl>` : '';
};
/** The story on the left, the facts next to it where there is room. @param {string} story @param {string} side */
const spread = (story, side) => `<div class="spread"><div>${story}</div>${side.trim() ? `<div class="side">${side}</div>` : ''}</div>`;

/** @param {any} c */
const experience = (c) => {
  const items = c.experience ?? [];
  const first = items.map((/** @type {any} */ x) => year(x.start)).filter(Boolean).sort()[0];
  const detail = articles(
    'experience',
    items,
    (x) => `<header class="detail-head">${picture(x.icon, x.name, 'detail-icon', 64)}<div><h3 tabindex="-1">${esc(x.name)}</h3><p>${esc(x.role)}</p></div></header>
        ${spread(
          `<div class="prose">${paragraphs(x.summary)}</div>${points(x.points)}`,
          `${facts([['Company', x.company], ['Dates', span(x)], ['Location', x.place], ['Stack', (x.stack ?? []).join(', ')]])}
          ${x.links?.length ? `<p class="links">${x.links.map((/** @type {any} */ l) => link(l.url, l.label)).join('')}</p>` : ''}`,
        )}`,
  );
  return section('experience', c.menu.experience, list('experience', items, (x) => brief(x.company), (x) => esc(years(x))), detail, {
    list: true,
    note: items.length && first ? `${items.length} products since ${first}` : '',
  });
};

/** @param {any} c */
const projects = (c) => {
  const items = c.projects ?? [];
  const stars = (/** @type {any} */ x) => (Number(x.stars) > 0 ? `${icon.star}<span class="sr">Stars: </span>${esc(x.stars)}` : '');
  const detail = articles(
    'projects',
    items,
    (x) => `<header class="detail-head">${picture(x.icon, x.name, 'detail-icon', 64)}<div><h3 tabindex="-1">${esc(x.name)}</h3><p>${esc((x.stack ?? []).slice(0, 2).join(', '))}</p></div></header>
        ${spread(
          `<div class="prose">${paragraphs(x.summary)}</div>${points(x.points)}`,
          `${facts([['Stack', (x.stack ?? []).join(', ')], ['Stars on GitHub', Number(x.stars) > 0 ? String(x.stars) : '']])}
          <p class="links">${link(x.url, /github\.com/i.test(x.url) ? 'View on GitHub' : /pub\.dev/i.test(x.url) ? 'View on pub.dev' : 'Open project')}</p>`,
        )}`,
  );
  return section('projects', c.menu.projects, list('projects', items, (x) => (x.stack ?? []).slice(0, 2).join(', '), stars), detail, {
    list: true,
    note: 'Open source, built on my own time',
  });
};

/** @param {any} c */
const skills = (c) => {
  const items = c.skills ?? [];
  const detail = articles(
    'skills',
    items,
    (x) => `<header class="detail-head"><div><h3 tabindex="-1">${esc(x.name)}</h3>${x.note ? `<p>${esc(x.note)}</p>` : ''}</div></header>
        <ul class="words">${(x.items ?? []).map((/** @type {string} */ t) => `<li>${esc(t)}</li>`).join('')}</ul>`,
  );
  return section('skills', c.menu.skills, list('skills', items, (x) => x.note, (x) => String((x.items ?? []).length), false), detail, { list: true });
};

/** @param {any} c */
const contact = (c) => {
  const x = c.contact;
  const main = `<p class="headline">${whole(x.headline)}</p>
      <div class="prose">${paragraphs(x.text)}</div>
      ${x.email ? `<p class="mail"><a class="mail-link" href="mailto:${esc(x.email)}">${esc(x.email)}</a><button type="button" class="copy" data-copy="${esc(x.email)}">Copy email</button></p>` : ''}`;
  const tel = String(c.profile.phone ?? '').trim();
  const rows = [...(tel ? [{ label: 'Phone', note: tel, url: `tel:${tel.replace(/[^+\d]/g, '')}` }] : []), ...(x.links ?? [])];
  if (safeUrl(c.profile.resume)) rows.push({ label: 'Résumé', note: 'PDF', url: c.profile.resume, file: true });
  const detail = `<ul class="ways">${rows
    .filter((r) => safeUrl(r.url))
    .map(
      (r) =>
        `<li><a href="${esc(safeUrl(r.url))}"${/^tel:/.test(r.url) ? '' : ' target="_blank" rel="noopener"'}><span class="ways-label">${esc(r.label)}</span><span class="ways-note">${esc(r.note)}</span>${icon.out}</a></li>`,
    )
    .join('')}</ul>`;
  return section('contact', c.menu.contact, main, detail);
};

const dock = () => `<div class="dock" id="dock">
  <button type="button" class="dock-item is-round" data-dock="home" aria-label="Back to the start">${icon.home}</button>
  <button type="button" class="dock-item" data-dock="menu" aria-expanded="false" aria-controls="menu">${icon.menu}<span data-menu-label>Menu</span></button>
</div>`;

/** Section named by an address like /experience/tobank, or home. @param {string} path */
export const sceneOf = (path) => SECTIONS.find((id) => id === path.split('/')[1]) ?? 'home';

/** Everything inside #app. `first` is the box that shows before the script runs. @param {any} content @param {string} [first] */
export const renderApp = (content, first = '') =>
  `<main id="main">${hero(content, first === 'home')}${menu(content)}${[about, skills, experience, projects, contact]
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
