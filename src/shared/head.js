// What search engines and other apps read about every page: its title, its text in the results,
// its one address, and who the site is about.
import { SECTIONS, slugs, workItems } from './links.js';
import { fontFile, lookCss } from './look.js';
import { brief, esc, formatDownloads, itemDownloads, json, marketTotals, products, safeUrl, sceneOf, span } from './render.js';

/** The size of the picture for shared links that LinkedIn, WhatsApp, Telegram and the others ask for. */
export const SHARE = { width: 1200, height: 630 };

/** The beginning of a text, as long as a result in a search has room for: up to the end of a sentence if it can be, else of a word. @param {unknown} text @param {number} [most] */
export const short = (text, most = 158) => {
  const all = String(text ?? '').replace(/\s+/g, ' ').trim();
  if (all.length <= most) return all;
  const room = all.slice(0, most);
  const end = Math.max(0, ...[...room.matchAll(/[.!?](?=\s)/g)].map((m) => m.index + 1));
  return end > most * 0.6 ? room.slice(0, end) : `${room.replace(/[^\p{L}\p{N})+#%]*\s\S*$/u, '')}…`;
};
/** Results cut longer titles. */
const TITLE = 60;
/** As many of these words as there is room for. @param {string[]} words @param {number} room */
const few = (words, room) => words.reduce((all, word) => (all && all.length + word.length + 2 > room ? all : all ? `${all}, ${word}` : word), '');

/** The entries of a section that have a page of their own. @param {any} c @param {string} id @returns {any[]} */
const entriesOf = (c, id) => (id === 'experience' ? workItems(c) : id === 'skills' ? (c.skills ?? []) : []);
/** The address of every page. @param {any} c */
export const pathsOf = (c) => ['/', ...SECTIONS.flatMap((id) => [`/${id}`, ...slugs(entriesOf(c, id)).map((key) => `/${id}/${key}`)])];

/**
 * What the page at an address is about. Without an entry of that name it is the section.
 * @param {any} c @param {string} [path]
 * @returns {{ path: string, title: string, text: string, trail: { name: string, path: string }[], entry?: any }}
 */
export const pageOf = (c, path = '/') => {
  const { profile: p, menu } = c;
  const id = sceneOf(path);
  if (id === 'home') return { path: '/', title: c.site.title, text: c.site.description, trail: [] };
  const by = (/** @type {string} */ what, role = p.role) => {
    const long = `${what} | ${p.name}, ${role}`;
    return role && long.length <= TITLE ? long : `${what} | ${p.name}`;
  };
  /** The words that the owner chose for a page, and the name if there is room for it. @param {string} what */
  const chosen = (what) => (what.includes(p.name) || what.length + p.name.length + 3 > TITLE + 4 ? what : `${what} | ${p.name}`);
  const items = entriesOf(c, id);
  const keys = slugs(items);
  const at = keys.indexOf(decodeURIComponent(path.split('/').filter(Boolean)[1] ?? ''));
  const x = items[at];
  const own = { path: `/${id}/`, trail: [{ name: menu[id], path: `/${id}/` }] };
  /** The title of a section. @param {string} made the one without words of the owner */
  const titled = (made) => (c.site[`${id}Title`] ? chosen(c.site[`${id}Title`]) : made);
  if (x) {
    own.path += `${encodeURIComponent(keys[at])}/`;
    own.trail.push({ name: x.name, path: own.path });
  }
  if (x && id === 'skills') {
    const words = few(x.items ?? [], TITLE - x.name.length - p.name.length - 5);
    const list = `${x.name}${x.note ? ` (${x.note.toLowerCase()})` : ''}: ${(x.items ?? []).join(', ')}.`;
    const text = list.length < 80 && (x.items ?? []).length >= 3 ? `${list} ${[p.name, p.role].filter(Boolean).join(', ')}.` : list;
    return { ...own, title: words ? `${x.name}: ${words} | ${p.name}` : by(x.name), text: short(text) };
  }
  if (x) {
    const job = [x.role, x.company && `at ${brief(x.company)}`].filter(Boolean).join(' ');
    const text = x.summary || `${[job, span(x)].filter(Boolean).join(', ')}. ${p.name}, ${p.role}.`;
    return { ...own, entry: x, title: x.what ? chosen(`${x.name}: ${x.what}`) : x.kind === 'project' ? by(`${x.name}, open source`) : by(x.name, x.role || p.role), text: short(text) };
  }
  if (id === 'skills') return { ...own, title: titled(`${menu.skills}: ${few(p.skills ?? [], 30)} | ${p.name}`), text: short(`${p.name}, ${p.role}: ${items.slice(0, 5).map((g) => g.name).join(', ')}. Each skill shows the apps it was used in.`) };
  if (id === 'experience') {
    const made = products(c);
    const code = (c.projects ?? []).length;
    const { total } = marketTotals(c);
    const best = [...items].sort((a, b) => itemDownloads(b) - itemDownloads(a)).slice(0, 3).map((i) => i.name);
    const numbers = [made && `${made} ${made === 1 ? 'product' : 'products'}${total ? ` with ${formatDownloads(total)} installs` : ''}`, code && `${code} open-source ${code === 1 ? 'project' : 'projects'}`];
    const names = best.length > 1 ? `, such as ${best.slice(0, -1).join(', ')} and ${best.at(-1)}` : '';
    return { ...own, title: titled(by(/portfolio/i.test(menu.experience) ? menu.experience : `${menu.experience} and portfolio`)), text: short(`Portfolio of ${p.name}, ${p.role}${numbers.some(Boolean) ? `: ${numbers.filter(Boolean).join(' and ')}${names}` : ''}.`) };
  }
  const offers = (c.about.services ?? []).map((/** @type {any} */ s) => s.title);
  const about = offers.length > 2 ? `${p.name}, ${p.role}${p.place ? ` in ${p.place}` : ''}: ${offers.join(', ')}.` : c.about.summary;
  return { ...own, title: titled(by(menu[id])), text: short(id === 'about' ? about : `${c.contact.headline} ${c.contact.text}`) };
};

/** The person that the site is about, in the words of schema.org. @param {any} c @param {string} base @param {string} image @param {boolean} offers with what they do for others */
const personOf = (c, base, image, offers) => {
  const { profile: p, contact } = c;
  const parts = (/** @type {unknown} */ v) => String(v ?? '').split(',').map((s) => s.trim()).filter(Boolean);
  const fact = (/** @type {RegExp} */ what) => parts((c.about.facts ?? []).find((/** @type {any} */ f) => what.test(f.label))?.value);
  const place = parts(p.place);
  const school = fact(/edu|degree|school|univ/i).find((s) => /univ|college|institut|school/i.test(s));
  const speaks = fact(/lang/i).map((s) => s.replace(/\s*\(.*?\)/g, ''));
  const now = new Set((c.experience ?? []).filter((/** @type {any} */ x) => x.start && !x.end).map((/** @type {any} */ x) => brief(x.company)).filter(Boolean));
  return {
    '@type': 'Person',
    '@id': `${base}/#person`,
    name: p.name,
    jobTitle: [p.role, p.role2].filter(Boolean).join(', '),
    description: c.site.description,
    ...(base ? { url: `${base}/` } : {}),
    ...(image ? { image } : {}),
    ...(place.length ? { address: { '@type': 'PostalAddress', addressLocality: place[0], ...(place.length > 1 ? { addressCountry: place.at(-1) } : {}) } } : {}),
    ...(now.size ? { worksFor: [...now].map((name) => ({ '@type': 'Organization', name })) } : {}),
    ...(school ? { alumniOf: { '@type': 'CollegeOrUniversity', name: school } } : {}),
    ...(speaks.length ? { knowsLanguage: speaks } : {}),
    knowsAbout: [...new Set([...(p.skills ?? []), ...(c.skills ?? []).map((/** @type {any} */ g) => g.name).filter((/** @type {string} */ n) => n && !/^(other|ui and device)/i.test(n))])],
    ...(offers && c.about.services?.length ? { makesOffer: c.about.services.map((/** @type {any} */ s) => ({ '@type': 'Offer', itemOffered: { '@type': 'Service', name: s.title, ...(s.text ? { description: s.text } : {}) } })) } : {}),
    // The page of a package is not a page about its author.
    sameAs: (contact.links ?? []).map((/** @type {any} */ l) => l.url).filter((/** @type {string} */ u) => /^https?:/.test(u) && !/\/packages?\//.test(u)),
  };
};

const KINDS = /** @type {Record<string, string>} */ ({ '/': 'ProfilePage', '/about/': 'AboutPage', '/contact/': 'ContactPage', '/skills/': 'CollectionPage', '/experience/': 'CollectionPage' });
const LANGUAGES = /^(dart|python|swift|typescript|javascript|go|kotlin|java|c\+\+|c#|php|rust)$/i;
/** What a page is, whom it is about and where it stands on the site, in the words of schema.org. @param {any} c @param {ReturnType<typeof pageOf>} page @param {string} base @param {string} image @param {string} changed */
const graphOf = (c, page, base, image, changed) => {
  const me = { '@id': `${base}/#person` };
  const list = KINDS[page.path] === 'CollectionPage';
  const x = page.entry;
  const person = personOf(c, base, image, !x && !list);
  const links = x ? [x.url, ...(x.links ?? []).map((/** @type {any} */ l) => l.url), ...(x.markets ?? []).map((/** @type {any} */ m) => m.url)].filter((u) => /^https?:/.test(u ?? '')) : [];
  const langs = x?.kind === 'project' ? (x.stack ?? []).filter((/** @type {string} */ s) => LANGUAGES.test(s)) : [];
  const work = x && {
    '@type': x.kind === 'project' ? 'SoftwareSourceCode' : 'CreativeWork',
    name: x.name,
    ...(x.what ? { alternativeHeadline: x.what } : {}),
    description: page.text,
    ...(x.kind === 'project' ? { author: me, ...(/^https:\/\/github\.com\//.test(x.url) ? { codeRepository: x.url } : {}), ...(langs.length ? { programmingLanguage: langs } : {}) } : { contributor: me }),
    ...(links.length ? { sameAs: [...new Set(links)] } : {}),
    ...(x.stack?.length ? { keywords: x.stack.join(', ') } : {}),
  };
  const trail = [{ name: 'Home', path: '/' }, ...page.trail];
  return {
    '@context': 'https://schema.org',
    '@graph': [
      {
        '@type': KINDS[page.path] ?? 'WebPage',
        '@id': `${base}${page.path}#page`,
        url: `${base}${page.path}`,
        name: page.title,
        description: page.text,
        inLanguage: 'en',
        ...(changed ? { dateModified: changed } : {}),
        isPartOf: { '@type': 'WebSite', '@id': `${base}/#site`, url: `${base}/`, name: c.profile.name, description: c.site.description, author: me },
        ...(x ? { mainEntity: work } : list ? { about: me } : { mainEntity: person }),
      },
      ...(x || list ? [person] : []),
      ...(page.trail.length ? [{ '@type': 'BreadcrumbList', itemListElement: trail.map((t, i) => ({ '@type': 'ListItem', position: i + 1, name: t.name, item: `${base}${t.path}` })) }] : []),
    ],
  };
};

/** Fonts that a page needs from the start. @param {string[]} fonts */
const preload = (fonts) => [...new Set(fonts)].map((f) => `<link rel="preload" href="${fontFile(f)}" as="font" type="font/woff2" crossorigin>`).join('\n');

/**
 * What a page needs besides its content: which address it is, the fonts and rules of a page that is
 * not the site itself, where the wide picture for shared links is, the day of the last change, and
 * whether search engines should pass it by.
 * @typedef {{ path?: string, fonts?: string[], css?: string, share?: string, changed?: string, hidden?: boolean }} HeadOptions
 */
/** @param {any} content @param {string} origin */
export const baseOf = (content, origin = '') => (content.site.url || origin || '').replace(/\/$/, '');

/** Title, description and share data for <head>. @param {any} content @param {string} origin @param {HeadOptions} [o] */
export const renderHead = (content, origin = '', o = {}) => {
  const { site, profile } = content;
  const base = baseOf(content, origin);
  const page = pageOf(content, o.path);
  const url = base && base + page.path;
  const photo = safeUrl(profile.photo);
  const image = photo && base ? (photo.startsWith('/') ? base + photo : photo) : '';
  // Without the wide picture the photo takes its place.
  const wide = o.share && base ? base + o.share : '';
  const { headFont, titleFont, textFont, font, smallFont } = content.look;
  const [firstName, ...lastParts] = String(profile.name ?? '').trim().split(/\s+/);
  const lastName = lastParts.join(' ');
  const pic = wide || image;
  // The first box has no titles.
  return `${preload(o.fonts ?? [textFont, headFont, font, smallFont, ...(page.path === '/' ? [] : [titleFont])])}
<style>${o.css ?? lookCss(content.look)}</style>
<title>${esc(page.title)}</title>
<meta name="description" content="${esc(page.text)}">
<meta name="robots" content="${o.hidden ? 'noindex' : 'max-image-preview:large'}">
${site.google && page.path === '/' ? `<meta name="google-site-verification" content="${esc(site.google)}">` : ''}
${url && !o.hidden ? `<link rel="canonical" href="${esc(url)}">` : ''}
<meta property="og:type" content="${page.path === '/' ? 'profile' : 'website'}">
<meta property="og:locale" content="en_US">
<meta property="og:site_name" content="${esc(profile.name)}">
<meta property="og:title" content="${esc(page.title)}">
<meta property="og:description" content="${esc(page.text)}">
${page.path === '/' && firstName ? `<meta property="profile:first_name" content="${esc(firstName)}">` : ''}
${page.path === '/' && lastName ? `<meta property="profile:last_name" content="${esc(lastName)}">` : ''}
${url ? `<meta property="og:url" content="${esc(url)}">` : ''}
${pic ? `<meta property="og:image" content="${esc(pic)}">\n<meta property="og:image:alt" content="${esc(site.title)}">` : ''}
${wide ? `<meta property="og:image:type" content="image/jpeg">\n<meta property="og:image:width" content="${SHARE.width}">\n<meta property="og:image:height" content="${SHARE.height}">` : ''}
<meta name="twitter:card" content="${wide ? 'summary_large_image' : 'summary'}">
<meta name="twitter:title" content="${esc(page.title)}">
<meta name="twitter:description" content="${esc(page.text)}">
${pic ? `<meta name="twitter:image" content="${esc(pic)}">\n<meta name="twitter:image:alt" content="${esc(site.title)}">` : ''}
${o.hidden ? '' : `<script type="application/ld+json">${json(graphOf(content, page, base, image, o.changed ?? ''))}</script>`}`;
};

/** The list of all pages for search engines. @param {any} c @param {string} base @param {string} [changed] the day of the last change */
export const sitemap = (c, base, changed = '') =>
  `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${pathsOf(c)
    .map((path) => `<url><loc>${esc(base + pageOf(c, path).path)}</loc>${changed ? `<lastmod>${esc(changed)}</lastmod>` : ''}</url>`)
    .join('\n')}\n</urlset>\n`;
/** Everybody may read everything, and the list of the pages is there. @param {string} base */
export const robots = (base) => `User-agent: *\nAllow: /\n${base ? `\nSitemap: ${base}/sitemap.xml\n` : ''}`;
