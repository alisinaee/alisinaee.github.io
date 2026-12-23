// The résumé as one plain page that is read from top to bottom. The simple mode shows it on
// the screen, and the PDF puts the same text on paper.
import { renderHead } from './head.js';
import { factLink, isPackages, linksOf, mapLink } from './links.js';
import { logo, logoOf, logoSheet } from './logos.js';
import { loads, packageOf, PUB } from './pub.js';
import { familyOf, headVars, rootCss, weightOf } from './look.js';
import { aboutParts, alsoOn, bar, esc, factIcon, formatDownloads, icon, inlineIcon, itemDownloads, link, linker, mark, marketTotals, month, moreLinks, notes, paragraphs, picture, points, products, projectLink, safeUrl, slug, slugs, span, storesOf, to, ways, whole, workItems } from './render.js';

/** "https://www.linkedin.com/in/alisinaee/" is "linkedin.com/in/alisinaee" on paper. @param {string} url */
const plain = (url) => String(url).replace(/^(https?:\/\/(www\.)?|mailto:|tel:)/i, '').replace(/\/$/, '');
/** What a fact is about, for the places where only some of them belong. @param {any[]} facts @param {RegExp} what @param {boolean} [is] */
const only = (facts, what, is = true) => (facts ?? []).filter((f) => what.test(f.label) === is);
const LEARNED = /educ|degree|school|univ|lang/i;

/** Everything is on this page, so "/experience/tobank" is "#tobank" here. Other sites stay as they are. @param {string} url */
const here = (url) => url.replace(/^\/(?:experience\/)?([^/?]+).*$/, '#$1');
/** Links the names in a text, on the screen. @param {any} c @param {boolean} paper @param {string} [self] the entry that the text is about */
const writer = (c, paper, self = '') => (paper ? esc : linker(linksOf(c).names.map((n) => ({ ...n, url: here(n.url) })), self && `#${self}`));

/** @param {string} id @param {string} title @param {string} body @param {string} [note] */
const part = (id, title, body, note = '') =>
  body ? `<section class="part" id="${id}" aria-labelledby="${id}-title"><div class="part-head"><h2 id="${id}-title">${esc(title)}</h2>${note ? `<p>${esc(note)}</p>` : ''}</div><div class="part-body">${body}</div></section>` : '';
/** @param {any[]} facts @param {boolean} [paper] */
const factList = (facts, paper = false) =>
  facts.length ? `<dl class="facts">${facts.map((f) => `<div><dt>${factIcon(f.label)}<span>${esc(f.label)}</span></dt><dd>${to(paper ? '' : here(factLink(f.label, f.value)), whole(f.value))}</dd></div>`).join('')}</dl>` : '';

/** All installs, and those of every store. @param {any} c @param {boolean} paper */
const installs = (c, paper) => {
  const { total, stores } = marketTotals(c);
  if (!total) return '';
  const all = [{ value: total, name: 'installs', pic: icon.download }, ...stores.filter((s) => s.total > 0).map((s) => ({ value: s.total, name: s.store, pic: logo(logoOf(s.store) || 'store') }))];
  return `<ul class="installs" aria-label="Installs by app store">${all.map((n) => `<li>${to(paper ? '' : '#experience', `<strong>${esc(formatDownloads(n.value))}</strong> <span>${n.pic}${esc(n.name)}</span>`)}</li>`).join('')}</ul>`;
};

/** How many of these texts fit into a line of so many letters. @param {string[]} texts @param {number} letters */
const fitting = (texts, letters) => {
  let n = 0;
  for (let used = 0; n < texts.length && (used += texts[n].length + 2) <= letters; ) n++;
  return n;
};

/** One job or project. @param {any} c @param {any} x @param {string} key @param {boolean} paper @param {boolean} [short] without its highlights */
const entry = (c, x, key, paper, short = false) => {
  const own = x.kind === 'project';
  const write = writer(c, paper, key);
  const code = /^[\w.-]+\/[\w.-]+$/.test(x.repo ?? '') && !paper ? `https://github.com/${x.repo}/stargazers` : '';
  const stars = Number(x.stars) > 0 ? to(code, `${icon.star}${esc(x.stars)} ${Number(x.stars) === 1 ? 'star' : 'stars'} on GitHub`) : '';
  const when = own ? stars || (x.start && !paper ? `Since ${esc(month(x.start))}` : '') : esc(paper ? span(x, ' – ', 'Present') : span(x));
  const all = (x.platforms ?? []).join(', ');
  const long = [x.role, x.company, x.type, x.place, all, ...moreLinks(x).map((l) => plain(l.url))].join(' · ').length > 116;
  const where = paper && long ? '' : all;
  const by = [...[x.company, x.type].filter(Boolean).map(whole), ...(x.place ? [to(paper ? '' : mapLink('Location', x.place), whole(x.place))] : []), ...(where ? [esc(where)] : [])].join(' · ');
  const [main, also] = storesOf(x.markets);
  const stores = main.map((/** @type {any} */ m) => {
    const body = `${logo(logoOf(m.store, m.url) || 'store')}<strong>${esc(m.downloads || 'Live')}</strong> ${esc(m.store)}`;
    const href = safeUrl(m.url);
    return href ? `<a href="${esc(href)}" target="_blank" rel="noopener">${body}</a>` : `<span>${body}</span>`;
  });
  // A number of this moment has no place on paper.
  if (own && !paper && packageOf(x) && x.downloads) stores.push(`<a href="${PUB}/packages/${x.pub}/score" target="_blank" rel="noopener">${logo('pub')}${loads(x, 'strong')} downloads in the last 30 days</a>`);
  // On paper nobody can press a link, so it says where it leads. Many of them are only named, because their addresses would fill a page.
  const ends = [...(own && safeUrl(x.url) ? [{ label: projectLink(x.url), url: x.url }] : []), ...moreLinks(x)];
  const links = ends.map((l) => link(l.url, paper && ends.length < 4 ? plain(l.url) : l.label, 'link', paper ? '' : mark(l.label, l.url)));
  // Paper is short: a single address stands behind the company, and those of a project behind its name.
  const job = [x.role && `<strong>${esc(x.role)}</strong>`, by && `<span>${by}</span>`, ...(paper && !own && !stores.length && links.length === 1 ? links.splice(0) : [])].filter(Boolean).join(' ');
  const finds = stores.length || links.length ? `<ul class="entry-finds">${[...stores, ...links].map((f) => `<li>${f}</li>`).join('')}</ul>${paper ? '' : alsoOn(also, stores.length > 0)}` : '';
  // On paper a project, and a job with little to say, need one line for their head.
  const little = paper && !own && !finds && !x.points?.length;
  const line = (paper && own) || little;
  const about = job ? `<p class="entry-job">${job}</p>` : '';
  // Without highlights the text goes on with what the job was made with.
  const small = short || little || (paper && !own && !x.points?.length);
  // A single highlight is no list, so on paper it ends the text.
  const alone = paper && !short && x.summary && x.points?.length === 1;
  const text = alone ? `${x.summary} ${x.points[0].replace(/[.!?]?$/, '.')}` : x.summary;
  // What a small entry is made with stands in the last line of its text, as far as there is room.
  const room = small ? 110 - (String(x.summary).length % 120) : 104;
  const stack = (x.stack ?? []).slice(0, (paper && fitting(x.stack ?? [], room)) || undefined);
  return `<article class="entry${small ? ' is-short' : ''}" id="${esc(key)}">
      ${little && !x.icon ? '' : picture(x.icon, x.name, 'entry-icon', 48).replace(' loading="lazy"', paper ? '' : ' loading="lazy"')}
      <header${line ? ' class="is-line"' : ''}><h3>${esc(x.name)}</h3>${line ? finds : ''}${little ? about : ''}${when ? `<p class="entry-when">${when}</p>` : ''}${little ? '' : about}</header>
      ${line ? '' : finds}
      ${text ? `<div class="prose">${paragraphs(text, write)}</div>` : ''}
      ${short || alone ? '' : points(x.points, write)}
      ${paper || !x.details?.length ? '' : `<details class="more"><summary>More about ${esc(x.name)}</summary>${notes(x.details, write)}</details>`}
      ${stack.length ? `<p class="entry-stack"><strong>Made with</strong> ${stack.map(esc).join(', ')}</p>` : ''}
    </article>`;
};

/** A long list only shows its beginning. The rest opens on the simple page, and on paper it is counted: two lines are enough there.
 * @param {string[]} words @param {boolean} paper @param {(word: string) => string} write */
const brief = (words, paper, write) => {
  const first = paper ? fitting(words, 176) : words.length > 30 ? 18 : words.length;
  const items = words.map(write);
  const rest = items.slice(first);
  if (rest.length < 2) return items.join(', ');
  return `${items.slice(0, first).join(', ')}${paper ? ` and ${rest.length} more` : `<details class="more"><summary>${rest.length} more</summary><p>${rest.join(', ')}</p></details>`}`;
};

/** Everything inside #app. @param {any} c @param {{ paper?: boolean, home?: string }} [o] on paper, and the address of the site */
export const renderPaper = (c, { paper = false, home = '' } = {}) => {
  const p = c.profile;
  const a = c.about;
  const photo = c.look.pdfPhoto === 'off' && paper ? '' : safeUrl(p.photo);
  // The sentence of the first box often starts the text about the person as well. It is said once, and larger.
  const said = Boolean(p.intro) && a.summary.startsWith(p.intro);
  const text = said ? a.summary.slice(p.intro.length).trim() : a.summary;
  const work = workItems(c);
  const keys = slugs(work);
  /** On paper the first project has all its highlights, and the others are short. @param {string} kind */
  const entries = (kind) => work.map((x, i) => (x.kind === kind ? entry(c, x, keys[i], paper, paper && kind === 'project' && work[i - 1]?.kind === kind) : '')).join('');
  /** A package leads to its page, and a skill with its own entry to that. @param {any} g @param {string} text */
  const skill = (g, text) => to(paper || linksOf(c).skill(g, text).count ? '' : here(linksOf(c).skill(g, text).url), esc(text));
  const total = work.reduce((sum, x) => sum + itemDownloads(x), 0);
  const jobs = products(c);
  // On paper all packages share one row.
  const [pack, ...packs] = (c.skills ?? []).filter(isPackages);
  const skills = paper && packs.length ? c.skills.filter((/** @type {any} */ g) => !packs.includes(g)).map((/** @type {any} */ g) => (g === pack ? { ...g, items: [g, ...packs].flatMap((x) => x.items) } : g)) : (c.skills ?? []);
  // Paper only has room for what is offered.
  const parts = aboutParts(a).slice(0, paper ? 1 : undefined);
  const [mail, phone, ...rest] = ways(c);
  const reach = paper && /^https:/.test(home) ? [mail, phone, { label: 'Website', url: home }, ...rest].filter(Boolean) : ways(c);
  return `${logoSheet()}${paper ? '' : bar(c, true)}<main class="paper" id="top" tabindex="-1">
  <header class="top">
    ${photo ? `<img class="photo" src="${esc(photo)}" alt="${esc([p.name, p.role].filter(Boolean).join(', '))}" width="176" height="176">` : ''}
    <div class="who">
      <h1>${esc(p.name)}</h1>
      <p class="role">${whole(p.role)}${p.role2 ? `<br>${whole(p.role2)}` : ''}</p>
      ${p.status ? `<p class="status">${to(paper ? '' : '#contact', esc(p.status))}</p>` : ''}
    </div>
    <ul class="reach">${reach
      .map((w) => `<li><a href="${esc(safeUrl(w.url))}"${/^https?:/i.test(w.url) ? ' target="_blank" rel="noopener"' : ''}>${paper ? `<span class="reach-label">${esc(w.label)}</span> ` : mark(w.label, w.url)}<span>${esc(plain(w.url.startsWith('tel:') ? p.phone : w.url))}</span></a></li>`)
      .join('')}${paper ? only(a.facts, LEARNED, false).map((f) => `<li><span class="reach-label">${esc(f.label)}</span> <span>${esc(f.value)}</span></li>`).join('') : ''}</ul>
  </header>
  ${part('about', paper ? 'Summary' : c.menu.about, `${p.intro ? `<p class="lead">${whole(p.intro)}</p>` : ''}<div class="prose">${paragraphs(text, writer(c, paper))}</div>${installs(c, paper)}${paper ? '' : factList(a.facts ?? [])}`)}
  ${parts.map((x, i) => part(i || !a.services?.length ? slug(x.title) : 'help', x.title, `<ul class="services">${x.items.map((s) => `<li><h3>${esc(s.title)}</h3><p>${writer(c, paper)(s.text)}</p></li>`).join('')}</ul>`)).join('')}
  ${part('skills', c.menu.skills, skills.length ? `<dl class="skills">${skills.map((/** @type {any} */ s) => `<div><dt>${esc(s.name)}${s.note && !paper ? ` <span>${esc(s.note)}</span>` : ''}</dt><dd>${brief(s.items, paper, (t) => skill(s, t))}</dd></div>`).join('')}</dl>` : '')}
  ${paper ? part('education', 'Education and languages', factList(only(a.facts, LEARNED), true)) : ''}
  ${part('experience', paper ? 'Experience' : c.menu.experience, entries('experience'), paper ? '' : [`${jobs} ${jobs === 1 ? 'product' : 'products'}`, total ? `${formatDownloads(total)} installs` : ''].filter(Boolean).map((s) => s.replaceAll(' ', '\u00a0')).join(', '))}
  ${part('projects', paper ? 'Open-source projects' : 'Open source', entries('project'))}
  ${
    paper
      ? ''
      : part('contact', c.menu.contact, `${c.contact.headline ? `<p class="lead">${whole(c.contact.headline)}</p>` : ''}<div class="prose">${paragraphs(c.contact.text)}</div><ul class="ways">${ways(c).map((w) => `<li>${inlineIcon(mark(w.label, w.url))}<span>${esc(w.label)}</span> <a href="${esc(safeUrl(w.url))}"${/^https?:/i.test(w.url) ? ' target="_blank" rel="noopener"' : ''}>${esc(w.note || plain(w.url))}</a></li>`).join('')}</ul>`)
  }
</main>`;
};

/** @param {number} v */
const share = (v) => String(v / 100);
/** Fonts, sizes and colours of the simple mode. @param {import('./look.js').Look} look */
export const simpleVars = (look) => ({
  ...headVars('head', look.simpleHead, 760, 100),
  '--letters': `"${familyOf(look.simpleFont)}"`,
  '--letters-w': String(weightOf(look.simpleFont, 420)),
  '--k': share(look.simpleSize),
  '--page': `${look.simpleWidth}vw`,
  // The bar is the one of the site.
  '--bar': `"${familyOf(look.textFont)}"`,
  '--bar-w': String(look.textWeight + 180),
  '--bar-k': share(look.barSize),
  '--round': `${look.radius}px`,
  '--strength': `${look.simpleInk}%`,
});
/** The same for the PDF. @param {import('./look.js').Look} look */
export const printVars = (look) => ({
  ...headVars('head', look.pdfHead, 760, 100),
  '--letters': `"${familyOf(look.pdfFont)}"`,
  '--letters-w': String(weightOf(look.pdfFont, 420)),
  '--k': share(look.pdfSize),
  '--strength': `${look.pdfInk}%`,
  '--edge': `${look.pdfMargin}mm`,
});
/** A4, with the name and the number of the page below, from the second one on. The black top of the first page goes up to the edge. @param {any} c */
const sheet = ({ look, profile }) =>
  `@page{size:A4;margin:${look.pdfMargin}mm 0;@bottom-center{content:"${String(profile.name).replace(/[^\p{L}\p{N} .'-]/gu, '')}, page " counter(page) " of " counter(pages);font:7.5pt "${familyOf(look.pdfFont)}";color:#77777c}}@page :first{margin-top:0;@bottom-center{content:none}}`;

/** The two pages: which fonts they load first, their rules for the first paint, and what the root element says about them. */
export const PAPER = {
  simple: {
    fonts: (/** @type {any} */ { look }) => [look.simpleFont, look.simpleHead, look.textFont],
    css: (/** @type {any} */ { look }) => rootCss(simpleVars(look)),
    mark: (/** @type {any} */ { look }) => `data-paper="${look.simplePaper}"`,
  },
  print: {
    fonts: (/** @type {any} */ { look }) => [look.pdfFont, look.pdfHead],
    css: (/** @type {any} */ c) => rootCss(printVars(c.look)) + sheet(c),
    mark: (/** @type {any} */ { look }) => `data-top="${look.pdfTop}"`,
  },
};
/**
 * Search engines pass these two by: they say what the first page says. The site also has the simple
 * page in a frame, and its text would count as a part of every page.
 * @param {'simple'|'print'} kind @param {any} content @param {string} [origin] @param {string} [share] where the wide picture for shared links is
 */
export const paperHead = (kind, content, origin = '', share = '') => renderHead(content, origin, { fonts: PAPER[kind].fonts(content), css: PAPER[kind].css(content), share, hidden: true });
