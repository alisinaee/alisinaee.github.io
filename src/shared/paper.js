// The résumé as one plain page that is read from top to bottom. The simple mode shows it on
// the screen, and the PDF puts the same text on paper.
import { factLink, linksOf, mapLink } from './links.js';
import { logo, logoOf, logoSheet } from './logos.js';
import { familyOf, headVars, rootCss, weightOf } from './look.js';
import { bar, esc, factIcon, formatDownloads, icon, inlineIcon, itemDownloads, link, linker, mark, marketTotals, moreLinks, paragraphs, picture, points, projectLink, renderHead, safeUrl, slugs, span, to, ways, whole, workItems } from './render.js';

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

/** One job or project. @param {any} c @param {any} x @param {string} key @param {boolean} paper @param {boolean} [short] without its highlights */
const entry = (c, x, key, paper, short = false) => {
  const own = x.kind === 'project';
  const write = writer(c, paper, key);
  const code = /^[\w.-]+\/[\w.-]+$/.test(x.repo ?? '') && !paper ? `https://github.com/${x.repo}/stargazers` : '';
  const when = own ? (Number(x.stars) > 0 ? to(code, `${icon.star}${esc(x.stars)} ${Number(x.stars) === 1 ? 'star' : 'stars'} on GitHub`) : '') : esc(paper ? span(x, ' – ', 'Present') : span(x));
  const by = [...[x.company, x.type].filter(Boolean).map(whole), ...(x.place ? [to(paper ? '' : mapLink('Location', x.place), whole(x.place))] : [])].join(' · ');
  const stores = (x.markets ?? []).map((/** @type {any} */ m) => {
    const body = `${logo(logoOf(m.store, m.url) || 'store')}<strong>${esc(m.downloads || 'Live')}</strong> ${esc(m.store)}`;
    const href = safeUrl(m.url);
    return href ? `<a href="${esc(href)}" target="_blank" rel="noopener">${body}</a>` : `<span>${body}</span>`;
  });
  // On paper nobody can press a link, so it says where it leads.
  const links = [...(own && safeUrl(x.url) ? [{ label: projectLink(x.url), url: x.url }] : []), ...moreLinks(x)].map((l) => link(l.url, paper ? plain(l.url) : l.label, 'link', paper ? '' : mark(l.label, l.url)));
  // Paper is short: a single address stands behind the company, and those of a project behind its name.
  const job = [x.role && `<strong>${esc(x.role)}</strong>`, by && `<span>${by}</span>`, ...(paper && !own && !stores.length && links.length === 1 ? links.splice(0) : [])].filter(Boolean).join(' ');
  const finds = stores.length || links.length ? `<ul class="entry-finds">${[...stores, ...links].map((f) => `<li>${f}</li>`).join('')}</ul>` : '';
  const line = paper && own;
  return `<article class="entry${short ? ' is-short' : ''}" id="${esc(key)}">
      ${picture(x.icon, x.name, 'entry-icon', 48).replace(' loading="lazy"', paper ? '' : ' loading="lazy"')}
      <header${line ? ' class="is-line"' : ''}><h3>${esc(x.name)}</h3>${line ? finds : ''}${when ? `<p class="entry-when">${when}</p>` : ''}${job ? `<p class="entry-job">${job}</p>` : ''}</header>
      ${line ? '' : finds}
      <div class="prose">${paragraphs(x.summary, write)}</div>
      ${short ? '' : points(x.points, write)}
      ${x.stack?.length ? `<p class="entry-stack"><strong>Made with</strong> ${x.stack.map(esc).join(', ')}</p>` : ''}
    </article>`;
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
  const jobs = c.experience?.length ?? 0;
  const [mail, phone, ...rest] = ways(c);
  const reach = paper && /^https:/.test(home) ? [mail, phone, { label: 'Website', url: home }, ...rest].filter(Boolean) : ways(c);
  return `${logoSheet()}${paper ? '' : bar(c, true)}<main class="paper" id="top" tabindex="-1">
  <header class="top">
    ${photo ? `<img class="photo" src="${esc(photo)}" alt="Portrait of ${esc(p.name)}" width="176" height="176">` : ''}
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
  ${part('help', a.servicesTitle || 'Services', a.services?.length ? `<ul class="services">${a.services.map((/** @type {any} */ s) => `<li><h3>${esc(s.title)}</h3><p>${esc(s.text)}</p></li>`).join('')}</ul>` : '')}
  ${part('skills', c.menu.skills, c.skills?.length ? `<dl class="skills">${c.skills.map((/** @type {any} */ s) => `<div><dt>${esc(s.name)}${s.note && !paper ? ` <span>${esc(s.note)}</span>` : ''}</dt><dd>${s.items.map((/** @type {string} */ t) => skill(s, t)).join(', ')}</dd></div>`).join('')}</dl>` : '')}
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
/** @param {'simple'|'print'} kind @param {any} content @param {string} [origin] */
export const paperHead = (kind, content, origin = '') => renderHead(content, origin, { fonts: PAPER[kind].fonts(content), css: PAPER[kind].css(content) });
