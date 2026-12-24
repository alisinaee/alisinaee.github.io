import { counterAt, EVENTS, shortUrl } from '../shared/counter.js';
import { h } from '../shared/dom';
import { glyph, type Glyph } from '../shared/icons';
import { slugs, workItems } from '../shared/links.js';
import { logo, logoOf, logoSheet } from '../shared/logos.js';
import { cleanField } from '../shared/schema.js';
import type { ApiError } from './api';
import { bars, dayChart, number, type Bar } from './chart';
import { control, isGithubKey, keyField, type FormContext } from './form';
import { readReport, type Line, type Report, type Sum } from './stats.ts';
import type { Field } from './types';

// The page that shows who came to the site and what they opened. The numbers come from
// GoatCounter. Its token stays in this browser and never becomes a part of the site.

const TOKEN = 'goatcounter-token';
const RANGES = [7, 30, 90];

export interface VisitorsContext extends FormContext {
  content: () => any;
  /** what the site uses now, without edits that wait to be saved */
  saved: () => any;
  /** the field of the counter in the content */
  field: Field;
  /** Saves when nothing else waits to be saved, and says if it did. */
  save: () => boolean;
}

let days = 30;
/** The last answer, so the page is there at once when somebody comes back to it. */
let known: { key: string; report: Report } | null = null;

const outside = (href: string, text: string) => h('a', { href, target: '_blank', rel: 'noopener' }, text);
const card = (title: string, ...body: (Node | null)[]) => h('section', { className: 'part' }, h('h3', {}, title), h('div', { className: 'card' }, ...body));
const read = () => {
  try {
    return localStorage.getItem(TOKEN) ?? '';
  } catch {
    return '';
  }
};
/** A real mark of a site. They are drawn once in a hidden sheet, like on the site itself. */
function sign(name: string) {
  if (!document.querySelector('.logo-sheet')) document.body.insertAdjacentHTML('afterbegin', logoSheet());
  return document.createRange().createContextualFragment(logo(name)).firstElementChild;
}

export function visitors(ctx: VisitorsContext): HTMLElement {
  const root = h('div', { className: 'visitors' });
  const site = () => ctx.content().site;
  /** The site counts already, so all that can be missing is the token in this browser. */
  const counts = () => !!site().counter && site().counter === ctx.saved().site.counter;
  const show = () => root.replaceChildren(...(site().counter && read() ? numbers() : guide(counts())));

  // ------------------------------------------------------------- the way there

  /** With `ready` the steps for the account and the site are done, and it says so. */
  function guide(ready: boolean): Node[] {
    const name = h('input', { type: 'text', id: 'gc-name', autocomplete: 'off', spellcheck: false, required: true, value: site().counter ?? '', placeholder: 'my-name' });
    const token = keyField('gc-token');
    const error = h('p', { className: 'error', role: 'alert' });
    const button = h('button', { type: 'submit', className: 'button is-main' }, 'Show my visitors');
    const tokenPage = h('a', { target: '_blank', rel: 'noopener' }, 'the page for tokens');
    const done = (...text: (Node | string)[]) => h('li', { className: 'is-done' }, glyph('done'), h('span', { className: 'sr' }, 'Done: '), ...text);
    const lead = () => (tokenPage.href = /^[\w-]+$/.test(name.value.trim()) ? `${counterAt(name.value.trim())}/user/api` : 'https://www.goatcounter.com/help/api');
    name.addEventListener('input', lead);
    lead();
    const connect = async (e: SubmitEvent) => {
      e.preventDefault();
      error.textContent = '';
      button.disabled = true;
      button.textContent = 'Asking GoatCounter…';
      try {
        const counter = cleanField(ctx.field as any, name.value, 'site.counter');
        if (!counter) throw new Error('Write the name of your counter first.');
        const key = token.value.trim();
        // A key never goes to somebody else than who made it.
        if (isGithubKey(key)) throw new Error('This is your GitHub token. GoatCounter needs its own one, from the page for tokens.');
        known = { key: `${counter} ${days}`, report: await readReport(counter, key, days) };
        localStorage.setItem(TOKEN, key);
        const fresh = site().counter !== counter;
        site().counter = counter;
        ctx.changed();
        show();
        if (fresh) ctx.notice(ctx.save() ? 'Connected. Your site starts to count in about a minute.' : 'Connected. Press Save, and your site starts to count.');
      } catch (err) {
        error.textContent = (err as Error).message;
        button.disabled = false;
        button.textContent = 'Show my visitors';
      }
    };
    return [
      h('header', { className: 'head' }, h('h2', {}, 'Visitors'), h('p', { className: 'intro' }, 'How many people come to your site, what they open, and where they come from. GoatCounter counts them for you. It is free, and it uses no cookies.')),
      h(
        'form',
        { className: 'card guide', onsubmit: connect },
        h(
          'ol',
          { className: 'steps' },
          ...(ready
            ? [
                done('Your account at GoatCounter is ', h('strong', {}, site().counter), '. ', h('button', { type: 'button', className: 'is-text', onclick: () => root.replaceChildren(...guide(false)) }, 'Use another one')),
                done('Your site counts its visitors.'),
                // Its own step, because GoatCounter forgets where somebody wanted to go before the sign-in.
                h('li', {}, outside(counterAt(site().counter), 'Sign in at GoatCounter'), '.'),
              ]
            : [
                h('li', {}, outside('https://www.goatcounter.com/signup', 'Make a free account at GoatCounter'), '. The “account name” there is the name of your counter. Then confirm the email that you get.'),
                h('li', {}, 'Write this name here.', h('div', { className: 'field' }, h('label', { htmlFor: 'gc-name', className: 'sr' }, 'Account name'), h('div', { className: 'with-end' }, name, h('span', {}, '.goatcounter.com')))),
              ]),
          h('li', {}, 'Open ', tokenPage, '. Write any name there, tick only “Read statistics”, and press “Add new”.', ready ? h('p', { className: 'hint' }, 'If it asks you to verify your email, press the link in GoatCounter’s email first.') : null),
          h('li', {}, 'Press “show” next to your new token, copy it, and paste it here.', h('div', { className: 'field' }, h('label', { htmlFor: 'gc-token', className: 'sr' }, 'Token'), token, h('p', { className: 'hint' }, 'It stays in this browser. It can only read numbers.'))),
        ),
        error,
        button,
      ),
    ];
  }

  // -------------------------------------------------------------- the numbers

  function numbers(): Node[] {
    const key = () => `${site().counter} ${days}`;
    const body = h('div', { className: 'numbers-body' });
    const said = h('p', { className: 'intro', role: 'status' });
    const again = h('button', { type: 'button', className: 'button is-round', title: 'Ask again', 'aria-label': 'Ask again', onclick: () => load() }, glyph('reset'));
    const ranges = h(
      'div',
      { className: 'ranges', role: 'group', 'aria-label': 'Time' },
      ...RANGES.map((n) =>
        h(
          'button',
          {
            type: 'button',
            'aria-pressed': String(n === days),
            onclick: (e: Event) => {
              days = n;
              for (const b of ranges.children) b.setAttribute('aria-pressed', String(b === e.currentTarget));
              load();
            },
          },
          `${n} days`,
        ),
      ),
    );
    let stop = new AbortController();
    const load = async () => {
      stop.abort();
      const mine = (stop = new AbortController()).signal;
      const asked = key();
      // What was there stays until the new numbers are here, so nothing jumps.
      if (known?.key === asked) fill(known.report);
      body.classList.add('is-old');
      again.disabled = true;
      said.textContent = 'Asking GoatCounter…';
      try {
        const report = await readReport(site().counter, read(), days, { stop: mine });
        if (mine.aborted) return;
        known = { key: asked, report };
        fill(report);
        said.textContent = `Compared with the ${days} days before.`;
      } catch (err) {
        if (mine.aborted) return;
        const e = err as ApiError;
        said.textContent = '';
        body.replaceChildren(h('div', { className: 'card' }, h('p', { className: 'error', role: 'alert' }, e.message), e.status === 401 || e.status === 403 ? h('button', { type: 'button', className: 'button', onclick: forget }, 'Use another token') : h('button', { type: 'button', className: 'button', onclick: () => load() }, 'Try again')));
      }
      body.classList.remove('is-old');
      again.disabled = false;
    };
    const fill = (report: Report) => body.replaceChildren(...charts(report));
    load();
    return [h('header', { className: 'head visitors-head' }, h('div', {}, h('h2', {}, 'Visitors'), said), h('div', { className: 'row' }, ranges, again)), body, connection()];
  }

  const forget = () => {
    localStorage.removeItem(TOKEN);
    known = null;
    show();
  };

  function connection() {
    return card(
      'Your counter',
      control(ctx.field, site(), 'site', ctx),
      h(
        'div',
        { className: 'row' },
        h('a', { className: 'button', href: counterAt(site().counter), target: '_blank', rel: 'noopener' }, glyph('open'), 'Open GoatCounter'),
        h('button', { type: 'button', className: 'button', onclick: forget }, 'Forget the token here'),
      ),
      h('p', { className: 'hint' }, 'Your own visits do not count in a browser where you signed in to this panel.'),
    );
  }

  function charts(r: Report): Node[] {
    const { now, before } = r;
    const home = (site().url || location.origin).replace(/\/$/, '');
    const part = (n: Sum) => (n.visitors ? Math.round((Math.min(n.stayed, n.visitors) / n.visitors) * 100) : 0);
    const tile = (label: string, value: string, change: number, unit = '') =>
      h(
        'div',
        { className: 'card tile-number' },
        h('dt', {}, label),
        h('dd', {}, h('strong', {}, value), h('span', { className: change > 0 ? 'is-up' : change < 0 ? 'is-down' : '' }, change ? glyph(change > 0 ? 'up' : 'down') : null, change ? `${number(Math.abs(change))}${unit} ${change > 0 ? 'more' : 'less'}` : 'the same')),
      );
    const names = labels(ctx.content(), home);
    const list = (title: string, lines: Line[], bar: (l: Line) => Bar, none: string) => card(title, bars(lines.map(bar), now.visitors, none));
    const none = 'Nothing in these days.';
    const some = now.visitors > 0 || now.pages > 0;
    return [
      h(
        'dl',
        { className: 'tiles' },
        tile('Visitors', number(now.visitors), now.visitors - before.visitors),
        tile('Pages opened', number(now.pages), now.pages - before.pages),
        tile('Links opened', number(now.links), now.links - before.links),
        tile('PDF downloads', number(now.pdf), now.pdf - before.pdf),
        tile('Stayed 30 seconds', `${part(now)}%`, before.visitors ? part(now) - part(before) : 0, '%'),
      ),
      some ? card('Visitors per day', dayChart(r.days)) : h('p', { className: 'card empty' }, 'Nobody was counted in these days. A new visitor shows up here after some seconds. To try it, open your site on a phone where you never signed in to this panel.'),
      some
        ? h(
            'div',
            { className: 'pair' },
            list('Pages they open', r.pages, names.page, none),
            list('What they click', r.clicks, names.click, none),
            list('Where they come from', r.from, names.from, none),
            list('Countries', r.countries, (l) => ({ name: l.key || 'Unknown', count: l.count }), none),
            list('Devices', r.devices, (l) => ({ name: l.key || 'Unknown', count: l.count, icon: glyph(({ Phone: 'phone', Tablet: 'tablet', Computer: 'desktop' } as Record<string, Glyph>)[l.key] ?? 'open') }), none),
            list('Systems', r.systems, (l) => ({ name: l.key || 'Unknown', count: l.count }), none),
          )
        : null,
      h('p', { className: 'hint tip-line' }, 'Do you want to know if one company opens your site? Send them a link with their name, like ', h('strong', {}, `${home.replace(/^https?:\/\//, '')}/?ref=acme`), '. Then “acme” stands under “Where they come from”.'),
    ].filter((n): n is HTMLElement => n !== null);
  }

  show();
  return root;
}

const plain = (part: string) => {
  try {
    return decodeURIComponent(part);
  } catch {
    return part;
  }
};

const KNOWN: Record<string, string> = { linkedin: 'LinkedIn', github: 'GitHub', pub: 'pub.dev', telegram: 'Telegram' };

/** The names on the site of what was counted. */
function labels(content: any, home: string) {
  const items = workItems(content);
  const keys = slugs(items);
  const icon = (x: any) => (x?.icon ? h('img', { src: x.icon, alt: '' }) : null);
  const groups = slugs(content.skills);
  /** Every address on the site, and whose it is. */
  const links = new Map<string, string>();
  const add = (url: string, name: string) => {
    if (url && !links.has(shortUrl(url))) links.set(shortUrl(url), name);
  };
  const siteOf = (url: string) => shortUrl(url || home).replace(/\/.*/, '').replace('github.com', 'GitHub');
  for (const x of items) {
    for (const m of x.markets ?? []) add(m.url, `${x.name} on ${m.store}`);
    add(x.url, `${x.name}: ${siteOf(x.url)}`);
    for (const l of x.links ?? []) add(l.url, `${x.name}: ${l.label}`);
  }
  for (const l of content.contact.links ?? []) links.set(shortUrl(l.url), l.label);

  const page = (l: Line): Bar => {
    const [, id = '', key = ''] = l.key.split('/').map(plain);
    const url = `${home}${l.key === '/' ? '/' : `${l.key}/`}`;
    const at = keys.indexOf(key);
    if (id === 'experience' && at >= 0) return { name: items[at].name, count: l.count, url, icon: icon(items[at]) ?? glyph('experience') };
    if (id === 'skills' && groups.includes(key)) return { name: content.skills[groups.indexOf(key)].name, count: l.count, url, icon: glyph('skills') };
    const own = { '': ['Start page', 'profile'], simple: ['Simple page', 'simple'], about: [content.menu.about, 'about'], skills: [content.menu.skills, 'skills'], experience: [content.menu.experience, 'experience'], contact: [content.menu.contact, 'contact'] }[id];
    return key || !own ? { name: l.title || l.key, count: l.count, icon: glyph('open') } : { name: own[0], count: l.count, url, icon: glyph(own[1] as Glyph) };
  };
  const click = (l: Line): Bar => {
    if (!l.key.startsWith('link/')) return { name: EVENTS[l.key as keyof typeof EVENTS] ?? l.title, count: l.count, icon: sign(l.key === 'email' ? 'mail' : l.key) };
    const to = l.key.slice(5);
    const name = links.get(to) ?? (l.title || to);
    // Anybody can send a made-up link to a counter, so only the ones on the site can be opened here.
    return { name, count: l.count, url: links.has(to) ? `https://${to}` : undefined, icon: sign(logoOf(name, `https://${to}`)) ?? glyph('open') };
  };
  const from = (l: Line): Bar => {
    const mark = l.key && logoOf(l.key, `https://${l.key}/`);
    const name = KNOWN[mark] ?? (l.key.replace(/^www\./, '') || 'Not known, or typed in');
    return { name, count: l.count, icon: (mark && sign(mark)) || glyph(/^(?:google|bing|yahoo|yandex|duckduckgo)/i.test(name) ? 'site' : 'open') };
  };
  return { page, click, from };
}
