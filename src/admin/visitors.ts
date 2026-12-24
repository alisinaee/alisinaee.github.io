import { counterAt, EVENTS, RANGES, shortUrl } from '../shared/counter.js';
import { h } from '../shared/dom';
import { glyph, type Glyph } from '../shared/icons';
import { slugs, workItems } from '../shared/links.js';
import { logo, logoOf, logoSheet } from '../shared/logos.js';
import { cleanField } from '../shared/schema.js';
import type { ApiError } from './api';
import { bars, dayChart, hours, number, type Bar, type Thing } from './chart';
import { control, isGithubKey, keyField, type FormContext } from './form';
import { googleShortcuts } from './google';
import { readToken, type Live } from './live.ts';
import { readReport, type Hour, type Line, type Numbers, type Report, type Sum } from './stats.ts';
import type { Field } from './types';

// The page that shows who came to the site and what they opened. The numbers come from
// GoatCounter, and new ones appear by themselves, see live.ts.

/** Where the token goes. */
const HOW = {
  all: 'You do this only once. The token can only read numbers. It goes online, locked with your password for this panel, so every browser where you sign in here is connected too.',
  later: 'You do this only once. The token can only read numbers. Your other browsers get it as soon as this one is connected to GitHub.',
  here: 'You do this only once. The token stays in this browser and can only read numbers.',
};
const HOUR = 3_600_000;
/** All numbers together are five questions, so new visits do not lead to them more often than this. */
const REST = 90_000;

export interface VisitorsContext extends FormContext {
  content: () => any;
  /** what the site uses now, without edits that wait to be saved */
  saved: () => any;
  /** the field of the counter in the content */
  field: Field;
  /** Saves when nothing else waits to be saved, and says if it did. */
  save: () => boolean;
  live: Live;
  /** How this page connects in every browser. Only the panel on GitHub Pages can do that, see vault.ts. */
  all?: {
    /** This browser was signed in before there was a key for the lock. */
    again: () => boolean;
    signIn: (name: string, password: string) => Promise<void>;
    /** The token can go online from here. */
    can: () => boolean;
    share: (token: string) => void;
  };
}

let days = 30;
/** The last answer, so the page is there at once when somebody comes back to it. */
let known: { key: string; report: Report } | null = null;
/** The numbers that came with the site, for the same reason. */
let brought: Numbers | null = null;

const outside = (href: string, text: string) => h('a', { href, target: '_blank', rel: 'noopener' }, text);
const card = (title: string, ...body: (Node | null)[]) => h('section', { className: 'part' }, h('h3', {}, title), h('div', { className: 'card' }, ...body));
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
  const show = () => root.replaceChildren(...(site().counter && readToken() ? numbers() : counts() ? counted() : noKey()));
  const noKey = () => (ctx.all?.again() ? once() : guide(counts()));

  // ------------------------------------------------------------- the way there

  /** The name and the password once more, because an older panel did not keep the key that is made from them. */
  function once(): Node[] {
    const field = (label: string, type: string, auto: AutoFill) => {
      const input = h('input', { type, id: `again-${type}`, autocomplete: auto, required: true, spellcheck: false });
      return { input, el: h('div', { className: 'field' }, h('label', { htmlFor: input.id }, label), input) };
    };
    const [name, password] = [field('Username', 'text', 'username'), field('Password', 'password', 'current-password')];
    const error = h('p', { className: 'error', role: 'alert' });
    const button = h('button', { type: 'submit', className: 'button is-main' }, 'Continue');
    const send = async (e: SubmitEvent) => {
      e.preventDefault();
      error.textContent = '';
      button.disabled = true;
      try {
        await ctx.all!.signIn(name.input.value, password.input.value);
        show();
      } catch (err) {
        error.textContent = (err as Error).message;
        button.disabled = false;
      }
    };
    return [
      h('header', { className: 'head' }, h('h2', {}, 'Visitors'), h('p', { className: 'intro' }, 'Sign in to this panel once more. After that this page connects by itself, in every browser where you sign in here.')),
      h('form', { className: 'card guide', onsubmit: send }, name.el, password.el, error, button),
    ];
  }

  /** With `ready` the site counts already. Then only the token is missing, and GoatCounter gives none before the email is confirmed. */
  function guide(ready: boolean): Node[] {
    const name = h('input', { type: 'text', id: 'gc-name', autocomplete: 'off', spellcheck: false, required: true, value: site().counter ?? '', placeholder: 'my-name' });
    const token = keyField('gc-token');
    const error = h('p', { className: 'error', role: 'alert' });
    const button = h('button', { type: 'submit', className: 'button is-main' }, 'Show my visitors');
    const tokenPage = h('a', { target: '_blank', rel: 'noopener' }, 'the page for tokens');
    const go = (href: string, text: string) => h('p', {}, h('a', { className: 'button', href, target: '_blank', rel: 'noopener' }, text));
    const gmail = /@gmail\.com$/i.test(ctx.content().contact?.email ?? '');
    const paste = h('div', { className: 'field' }, h('label', { htmlFor: 'gc-token', className: 'sr' }, 'Token'), token);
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
        const fresh = site().counter !== counter;
        site().counter = counter;
        ctx.live.token(key);
        ctx.all?.share(key);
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
      h('header', { className: 'head' }, h('h2', {}, 'Visitors'), h('p', { className: 'intro' }, ready ? 'Your site counts already. This page only needs a key from GoatCounter, one time. After that the numbers are here by themselves, live, and you never see this again.' : 'How many people come to your site, what they open, and where they come from. GoatCounter counts them for you. It is free, and it uses no cookies.')),
      h(
        'form',
        { className: 'card guide', onsubmit: connect },
        h(
          'ol',
          { className: 'steps' },
          ...(ready
            ? [
                h('li', {}, 'Press the link in the email from GoatCounter.', gmail ? go('https://mail.google.com/mail/u/0/#search/in%3Aanywhere+goatcounter', 'Find the email') : h('p', { className: 'hint' }, 'Not there? Look in your spam.')),
                h('li', {}, 'Make a token: any name, only “Read statistics”, “Add new”. Then press “show” and copy it.', go(tokenPage.href, 'Open the page for tokens'), h('p', { className: 'hint' }, 'If it asks you to sign in first, press this button once more after that.')),
                h('li', {}, 'Paste it here.', paste),
              ]
            : [
                h('li', {}, outside('https://www.goatcounter.com/signup', 'Make a free account at GoatCounter'), '. The “account name” there is the name of your counter. Then confirm the email that you get.'),
                h('li', {}, 'Write this name here.', h('div', { className: 'field' }, h('label', { htmlFor: 'gc-name', className: 'sr' }, 'Account name'), h('div', { className: 'with-end' }, name, h('span', {}, '.goatcounter.com')))),
                h('li', {}, 'Open ', tokenPage, '. Write any name there, tick only “Read statistics”, and press “Add new”.'),
                h('li', {}, 'Press “show” next to your new token, copy it, and paste it here.', paste),
              ]),
        ),
        error,
        button,
        h('p', { className: 'hint' }, HOW[ctx.all ? (ctx.all.can() ? 'all' : 'later') : 'here'], ...(ready ? [' Your account there is ', h('strong', {}, site().counter), '. ', h('button', { type: 'button', className: 'is-text', onclick: () => root.replaceChildren(...guide(false)) }, 'Use another one')] : [])),
      ),
    ];
  }

  // -------------------------------------------------------------- the numbers

  /** How many days are shown. */
  const ranges = (load: () => void) => {
    const all = RANGES.map((n) => h('button', { type: 'button', 'aria-pressed': String(n === days), onclick: () => (all.forEach((b, i) => b.setAttribute('aria-pressed', String(RANGES[i] === n))), (days = n), load()) }, `${n} days`));
    return h('div', { className: 'ranges', role: 'group', 'aria-label': 'Time' }, ...all);
  };

  /** Without a token: the numbers that the site brings along, see server/numbers.js. No browser can block them, because they come from here. */
  function counted(): Node[] {
    const body = h('div', { className: 'numbers-body' });
    const said = h('p', { className: 'intro said', role: 'status' });
    const paint = () => {
      const report = brought?.reports[days];
      said.textContent = report ? `Counted ${ago(brought!.at)}, compared with the ${days} days before.` : 'Your numbers are on their way. They come here by themselves.';
      if (report) body.replaceChildren(...parts(report, labels(ctx.content(), home())).map(([, , draw]) => draw()));
    };
    const load = async () => {
      const all = await fetch('/numbers.json', { cache: 'no-cache', signal: AbortSignal.timeout(10_000) })
        .then((res) => (res.ok ? res.json() : null))
        .catch(() => null);
      if (!body.isConnected) return;
      const fresh = all && all.at !== brought?.at;
      brought = all ?? brought;
      if (fresh || !brought) paint();
      window.setTimeout(() => body.isConnected && load(), brought ? 15 * 60_000 : 60_000);
    };
    if (brought) paint();
    load();
    return [h('header', { className: 'head visitors-head' }, h('div', {}, h('h2', {}, 'Visitors'), said), ranges(paint)), body, connection(true), ...(site().google || site().ga ? [google()] : [])];
  }

  function numbers(): Node[] {
    const key = () => `${site().counter} ${days}`;
    const body = h('div', { className: 'numbers-body' });
    const said = h('p', { className: 'intro said', role: 'status' });
    const { live } = ctx;
    /** What every part of the page shows now. Only a part with new numbers is drawn again. */
    let shown = new Map<string, { words: string; node: HTMLElement }>();
    /** What was opened in every hour, so new things can be marked. Nothing until the hours were shown once. */
    let seen: Map<string, number> | null = null;
    const things = (h: Hour, names: Names): Thing[] =>
      [...h.pages.map((l) => [l, names.page(l)] as const), ...h.clicks.map((l) => [l, names.click(l)] as const)].map(([l, bar]) => ({ ...bar, fresh: !!seen && l.count > (seen.get(`${h.at} ${l.key}`) ?? 0) }));
    const paint = () => {
      if (known?.key !== key()) return;
      const names = labels(ctx.content(), home());
      const list = [...parts(known.report, names)];
      const day = live.hours;
      const drawDay = () => {
        const rows = day!.map((h) => ({ time: when(h.at), now: h.at + HOUR > Date.now(), visitors: h.visitors, things: things(h, names) }));
        seen = new Map(day!.flatMap((h) => [...h.pages, ...h.clicks].map((l) => [`${h.at} ${l.key}`, l.count])));
        return card('The last 24 hours', rows.length ? hours(rows) : h('p', { className: 'none' }, 'Nobody was here in the last 24 hours. A new visitor shows up here by itself. To try it, open your site on a phone where you never signed in to this panel.'));
      };
      if (day) list.splice(1, 0, ['hours', [day, Math.floor(Date.now() / HOUR)], drawDay]);
      const next = new Map(
        list.map(([name, data, draw]) => {
          const words = JSON.stringify(data);
          const now = shown.get(name);
          return [name, now?.words === words ? now : { words, node: draw() }];
        }),
      );
      if ([...next.keys()].join() !== [...shown.keys()].join()) body.replaceChildren(...[...next.values()].map((p) => p.node));
      else
        for (const [name, { node }] of next) {
          const now = shown.get(name)!.node;
          if (now === node) continue;
          if (now.querySelector('details[open]')) node.querySelector('details')!.open = true;
          now.replaceWith(node);
        }
      shown = next;
    };
    /** All numbers are asked for the first time, or for other days. */
    let waiting = false;
    let failed = false;
    /** There was something new since all numbers were read. */
    let due = false;
    /** when all numbers were asked the last time */
    let asked = 0;
    let later = 0;
    let stop = new AbortController();
    const say = (words: string, state?: 'yes' | 'no') => {
      // Setting the same words again would make a screen reader say them again.
      if (said.textContent !== words) said.textContent = words;
      state ? (said.dataset.live = state) : delete said.dataset.live;
    };
    const arrive = () => {
      // The first time it waits for both answers, so nothing is pushed down later.
      if (waiting || failed || !(live.hours || live.error)) return;
      paint();
      body.classList.remove('is-old');
      if (!live.error) say(`Live. Compared with the ${days} days before.`, 'yes');
      else say(live.error.status === 401 || live.error.status === 403 ? live.error.message : 'GoatCounter does not answer now. The panel asks again by itself.', 'no');
    };
    /** With `quiet` nothing on the page says that it asks: somebody was here, and the numbers just change. */
    const load = async (quiet = false) => {
      clearTimeout(later);
      stop.abort();
      const mine = (stop = new AbortController()).signal;
      const which = key();
      asked = Date.now();
      if (!quiet) {
        // What was there stays until the new numbers are here, so nothing jumps.
        paint();
        waiting = true;
        body.classList.add('is-old');
        say('Asking GoatCounter…');
      }
      try {
        const report = await readReport(site().counter, readToken(), days, { stop: mine, old: known?.key === which ? known.report : null });
        if (mine.aborted) return;
        known = { key: which, report };
        waiting = failed = due = false;
        arrive();
      } catch (err) {
        if (mine.aborted || quiet) return;
        const e = err as ApiError;
        // This browser does not let the questions through, but it lets through what the site brings along.
        if (!e.status) return root.replaceChildren(...counted());
        waiting = false;
        failed = true;
        shown = new Map();
        say('');
        body.replaceChildren(h('div', { className: 'card' }, h('p', { className: 'error', role: 'alert' }, e.message), e.status === 401 || e.status === 403 ? h('button', { type: 'button', className: 'button', onclick: forget }, 'Use another token') : h('button', { type: 'button', className: 'button', onclick: () => load() }, 'Try again')));
        body.classList.remove('is-old');
      }
    };
    live.on(body, (news) => {
      arrive();
      // After an error the page gets well by itself when there are answers again.
      due ||= news || (failed && !live.error);
      if (!due || waiting) return;
      clearTimeout(later);
      later = window.setTimeout(() => body.isConnected && !document.hidden && load(true), Math.max(0, asked + REST - Date.now()));
    });
    live.go();
    load();
    return [h('header', { className: 'head visitors-head' }, h('div', {}, h('h2', {}, 'Visitors'), said), ranges(load)), body, connection(), ...(site().google || site().ga ? [google()] : [])];
  }

  function google() {
    return card(
      'Google',
      h('p', { className: 'intro' }, 'Jump straight to your search queries, indexing status, and sitemaps.'),
      googleShortcuts(home(), { compact: true, hasGa: Boolean(site().ga) }),
    );
  }

  const forget = () => {
    known = null;
    ctx.live.token(null);
    show();
  };

  /** `open` are the numbers without a token. */
  function connection(open = false) {
    return card(
      'Your counter',
      control(ctx.field, site(), 'site', ctx),
      h(
        'div',
        { className: 'row' },
        h('a', { className: 'button', href: counterAt(site().counter), target: '_blank', rel: 'noopener' }, glyph('open'), 'Open GoatCounter'),
        open ? null : h('button', { type: 'button', className: 'button', onclick: forget }, 'Use another token'),
      ),
      h('p', { className: 'hint' }, 'Your own visits do not count in a browser where you signed in to this panel.'),
      // Nobody has to do this, so it is the last thing on the page.
      open ? h('p', { className: 'hint' }, 'Countries, devices and live numbers are extra. ', h('button', { type: 'button', className: 'is-text', onclick: () => root.replaceChildren(...noKey()) }, 'Set them up')) : null,
    );
  }

  const home = () => (site().url || location.origin).replace(/\/$/, '');

  /** The parts of the page after their names, each with the numbers in it. */
  function parts(r: Report, names: Names): [string, unknown, () => HTMLElement][] {
    const { now, before } = r;
    const part = (n: Sum) => (n.visitors ? Math.round((Math.min(n.stayed, n.visitors) / n.visitors) * 100) : 0);
    /** Without `change` nobody knows how it was before. */
    const tile = (label: string, value: string, change: number | null, unit = '') =>
      h(
        'div',
        { className: 'card tile-number' },
        h('dt', {}, label),
        h('dd', {}, h('strong', {}, value), change === null ? null : h('span', { className: change > 0 ? 'is-up' : change < 0 ? 'is-down' : '' }, change ? glyph(change > 0 ? 'up' : 'down') : null, change ? `${number(Math.abs(change))}${unit} ${change > 0 ? 'more' : 'less'}` : 'the same')),
      );
    const list = (title: string, lines: Line[], bar: (l: Line) => Bar) => card(title, bars(title, lines.map(bar), now.visitors, 'Nothing in these days.'));
    const some = now.visitors > 0 || now.pages > 0;
    const tiles = () =>
      h(
        'dl',
        { className: r.open ? 'tiles is-four' : 'tiles' },
        tile('Visitors', number(now.visitors), now.visitors - before.visitors),
        tile('Pages opened', number(now.pages), r.open ? null : now.pages - before.pages),
        r.open ? null : tile('Links opened', number(now.links), now.links - before.links),
        tile('PDF downloads', number(now.pdf), now.pdf - before.pdf),
        tile('Stayed 30 seconds', `${part(now)}%`, before.visitors ? part(now) - part(before) : 0, '%'),
      );
    const lists = () =>
      h(
        'div',
        { className: 'pair' },
        list('Pages they open', r.pages, names.page),
        list(r.open ? 'PDF and contact' : 'What they click', r.clicks, names.click),
        ...(r.open
          ? []
          : [
              list('Where they come from', r.from, names.from),
              list('Countries', r.countries, (l) => ({ name: l.key || 'Unknown', count: l.count })),
              list('Devices', r.devices, (l) => ({ name: l.key || 'Unknown', count: l.count, icon: glyph(({ Phone: 'phone', Tablet: 'tablet', Computer: 'desktop' } as Record<string, Glyph>)[l.key] ?? 'open') })),
              list('Systems', r.systems, (l) => ({ name: l.key || 'Unknown', count: l.count })),
            ]),
      );
    const tip = () => h('p', { className: 'hint tip-line' }, 'Do you want to know if one company opens your site? Send them a link with their name, like ', h('strong', {}, `${home().replace(/^https?:\/\//, '')}/?ref=acme`), '. Then “acme” stands under “Where they come from”.');
    return [
      ['tiles', [now, before], tiles],
      ...(some
        ? ([
            ['days', r.days, () => card('Visitors per day', dayChart(r.days))],
            ['lists', [r.pages, r.clicks, r.from, r.countries, r.devices, r.systems], lists],
          ] as [string, unknown, () => HTMLElement][])
        : []),
      // It is about where people come from, and that needs a key.
      ...(r.open ? [] : ([['tip', 0, tip]] as [string, unknown, () => HTMLElement][])),
    ];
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

/** "today at 13:10" */
function ago(at: number) {
  const time = new Date(at);
  const day = time.toDateString() === new Date().toDateString() ? 'today' : time.toLocaleDateString('en-GB', { day: 'numeric', month: 'long' });
  return `${day} at ${time.toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' })}`;
}

/** "13:30–14:30", because in some time zones the full hours of GoatCounter begin at half past. */
function when(at: number) {
  const clock = (time: number) => new Date(time).toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' });
  if (at + HOUR > Date.now()) return `Since ${clock(at)}`;
  return `${new Date(at).toDateString() === new Date().toDateString() ? '' : 'Yesterday '}${clock(at)}–${clock(at + HOUR)}`;
}

type Names = ReturnType<typeof labels>;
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
