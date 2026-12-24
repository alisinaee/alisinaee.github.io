import './styles.css';
import { h } from '../shared/dom';
import { glyph, type Glyph } from '../shared/icons';
import { FACES, familyOf, weightOf, type Look } from '../shared/look.js';
import { AREAS, DEFAULT_LOOK, LOOK, PRESETS, SETTINGS, withPreset, type Setting } from '../shared/settings.js';

// The playground: a control for everything about the glass, the boxes, the text, the rows and
// the motion, next to the real site. The admin panel and the test page both show it. They only differ in where
// they keep the look, which is what a host is for.

type Key = keyof Look;

export interface Kept {
  name: string;
  look: Look;
}

export interface Host {
  /** the look that the site uses now */
  saved: () => Look;
  /** the look that is being tried */
  look: () => Look;
  /** Takes over a changed look. Called for every step of a slider. */
  change: (look: Look) => void;
  /** The site in the preview has loaded. */
  ready: () => void;
  /** Kept looks: all of them, with one more, and with one less. */
  kept: () => Promise<Kept[]>;
  keep: (look: Look) => Promise<Kept[]>;
  drop: (name: string) => Promise<Kept[]>;
  /** With this, the panel has a button of its own to save the look. */
  save?: () => Promise<void>;
}

export interface Playground {
  /** the settings */
  panel: HTMLElement;
  /** the site, with tabs for the page and the screen */
  stage: HTMLElement;
  /** Sends a message to the page in the preview, once it is there. */
  post: (message: object) => void;
  /** Opens the page that a place is on. True when it is there already; if not, the host hears `ready` later. */
  visit: (place: string) => boolean;
  /** what is open in the preview: the place, and the page it is on */
  place: () => string;
  page: () => string;
  /** Shows the look again after it was changed from outside. */
  paint: () => void;
  /** Call this before the look changes from outside, so Undo can bring it back. */
  step: () => void;
  /** Shows the tabs, or only the site. */
  tabs: (on: boolean) => void;
}

const same = (a: Look, b: Look) => SETTINGS.every((s) => a[s.key as Key] === b[s.key as Key]);
const tidy = (f: Setting, v: number) => {
  const n = Math.min(f.max!, Math.max(f.min!, Math.round(v / f.step!) * f.step!));
  return Number(n.toFixed(2));
};

type Area = (typeof AREAS)[number];

const PAGES: [string, string][] = [['/', 'Start'], ['menu', 'Menu'], ['/about', 'About'], ['/skills', 'Skills'], ['/experience', 'Work'], ['/contact', 'Contact'], ['/simple', 'Simple'], ['/print', 'PDF']];
/** Two parts of the settings are about pages of their own. */
const OWN: Partial<Record<Area, string>> = { Simple: '/simple', PDF: '/print' };
const pageOf = (place: string) => Object.values(OWN).find((page) => place.startsWith(page)) ?? '/';
const SCREENS: [string, string][] = [['desktop', 'Desktop'], ['tablet', 'Tablet'], ['phone', 'Phone']];
/** The signs of the parts and of the screens. */
const SIGNS: Record<string, Glyph> = { Glass: 'glass', Boxes: 'boxes', Text: 'text', Rows: 'rows', Motion: 'motion', Simple: 'simple', PDF: 'paper', desktop: 'desktop', tablet: 'tablet', phone: 'phone' };
const SIZES: Record<string, [number, number]> = { tablet: [820, 1180], phone: [390, 844] };

/** Random glass, but within limits where text can still be read. */
const RANDOM: [Key, number, number][] = [
  ['bulge', -30, 85], ['dome', 1.5, 5], ['zoom', 0.9, 1.7], ['edge', 14, 130], ['bend', 20, 150], ['curve', 1.5, 4], ['blur', 9, 30],
  ['rimBlur', 0, 9], ['clear', 14, 130], ['wave', -30, 45], ['waveSize', 160, 600], ['gloss', 0, 50], ['rim', 50, 150],
  ['prism', 0, 100], ['split', 0, 70], ['spot', 0, 90],
];
const any = <T,>(list: readonly T[]): T => list[Math.floor(Math.random() * list.length)];
const between = (key: string, a: number, b: number) => tidy(SETTINGS.find((s) => s.key === key)!, a + Math.random() * (b - a));
/** One of the choices, but not the one that changes by itself. */
const anyOf = (key: string) => any(SETTINGS.find((s) => s.key === key)!.options!.filter(([value]) => value !== 'dynamic'))[0];
const DICE: Partial<Record<Area, () => Partial<Look>>> = {
  Glass: () => Object.fromEntries(RANDOM.map(([key, a, b]) => [key, between(key, a, b)])),
  Text: () => {
    const head = any(Object.keys(FACES));
    const text = any(Object.keys(FACES).filter((k) => ['Modern', 'Round', 'Serif'].includes(FACES[k].kind) && FACES[k].thin <= 400 && FACES[k].thick >= 700));
    return { headFont: head, titleFont: head, font: head, menuFont: head, simpleHead: head, pdfHead: head, textFont: text, smallFont: text, simpleFont: text, pdfFont: text };
  },
  Motion: () => ({
    ...Object.fromEntries(['boxIn', 'textIn', 'turn', 'turnFrom', 'flow'].map((key) => [key, anyOf(key)])),
    boxSpeed: between('boxSpeed', 60, 150),
    boxBounce: between('boxBounce', 0, 65),
    boxDelay: between('boxDelay', 0, 260),
    turnSpeed: between('turnSpeed', 60, 150),
    turnStep: between('turnStep', 10, 70),
  }),
};
/** These only show when something comes in, so the preview plays it again. */
const ENTRANCE = new Set(['boxIn', 'boxSpeed', 'boxBounce', 'boxDelay', 'textIn', 'textStep', 'countUp', 'turn', 'turnFrom', 'turnSpeed', 'turnStep']);
/** These only show in the menu, and some of them only on the row under the pointer. */
const shownBy = (what: string) => new Set(LOOK.filter((p) => p.shows === what).flatMap((p) => p.fields.map((f) => f.key)));
const MENU = shownBy('menu');
const HOVER = shownBy('hover');

/** Many choices stand in two or three columns, by their longest word. A few fill one line. */
const columns = (labels: string[]) => {
  const longest = Math.max(...labels.map((l) => l.length));
  return labels.length < 5 ? '' : longest > 12 ? ' is-2' : ' is-3';
};

export function playground(host: Host): Playground {
  /** What is open, kept in this browser tab so a reload changes nothing. */
  const at: { page: string; screen: string; area: Area; groups: Record<string, boolean> } = { page: '/', screen: 'desktop', area: 'Glass', groups: {}, ...JSON.parse(sessionStorage.getItem('playground') ?? '{}') };
  const remember = () => sessionStorage.setItem('playground', JSON.stringify(at));

  // ----------------------------------------------------------------- preview

  const frame = h('iframe', { title: 'Your site', src: 'about:blank' });
  const view = h('div', { className: 'play-view' }, frame);
  let ready = false;
  let tabbed = true;
  /** the page in the frame, and the last place on the site itself */
  let loaded = '';
  let site = pageOf(at.page) === '/' ? at.page : '/';
  /** The site shows the simple page by itself, over its rows. Then that page is the one that is seen. */
  let both = false;
  let seen = '';
  const post = (message: object) => {
    if (ready) frame.contentWindow?.postMessage(message, location.origin);
  };
  function visit(place: string) {
    const page = pageOf(place);
    if (page === loaded || (both && page === OWN.Simple)) return ready;
    ready = both = false;
    loaded = seen = page;
    frame.src = `${page}?preview`;
    return false;
  }
  /** Opens a place in the preview. */
  function open(place: string) {
    if (visit(place)) post({ type: 'go', place });
    follow(place);
  }
  /** The tabs and the settings go to the place that is open. */
  function follow(place: string) {
    at.page = place;
    const own = pageOf(place);
    if (own === '/') site = place;
    if (own !== (OWN[at.area] ?? '/')) at.area = (Object.keys(OWN) as Area[]).find((a) => OWN[a] === own) ?? lastArea;
    if (!OWN[at.area]) lastArea = at.area;
    remember();
    pages.paint();
    paintArea();
  }
  let lastArea: Area = OWN[at.area] ? 'Glass' : at.area;

  let comparing = false;
  let waiting = 0;
  /** At most once per screen refresh, however fast a slider moves. */
  const show = () => {
    waiting ||= requestAnimationFrame(() => {
      waiting = 0;
      post({ type: 'look', look: { ...(comparing ? host.saved() : host.look()) } });
    });
  };

  const tabs = (label: string, options: [string, string][], isOpen: (key: string) => boolean, pick: (key: string) => void, signs?: 'with the word' | 'alone') => {
    const buttons = options.map(([key, name]) => {
      const onclick = () => (pick(key), remember(), paint());
      if (signs === 'alone') return h('button', { type: 'button', title: name, 'aria-label': name, onclick }, glyph(SIGNS[key]));
      return h('button', { type: 'button', onclick }, signs ? glyph(SIGNS[key]) : null, name);
    });
    const el = h('div', { className: 'play-tabs', role: 'group', 'aria-label': label }, ...buttons);
    const paint = () =>
      buttons.forEach((b, i) => {
        const open = isOpen(options[i][0]);
        b.setAttribute('aria-pressed', String(open));
        // On a phone the row is wider than the screen.
        if (open) el.scrollLeft = b.offsetLeft - (el.clientWidth - b.offsetWidth) / 2;
      });
    paint();
    return { el, paint };
  };
  const pages = tabs('Page', PAGES, (key) => key === (at.page === 'menu' ? at.page : `/${at.page.split('/')[1]}`), open);
  const screens = tabs('Screen', SCREENS, (key) => key === at.screen, (key) => {
    at.screen = key;
    fit();
  }, 'alone');
  screens.el.classList.add('is-screens');
  const top = h('div', { className: 'play-top' }, pages.el, screens.el);

  /**
   * Phones and tablets keep their real size and are scaled down to fit. So is the desktop,
   * where it would turn into a phone. On a real phone there is nothing to choose.
   */
  function fit() {
    const { clientWidth: w, clientHeight: high } = view;
    const choice = tabbed && innerWidth > 640;
    const device = choice ? SIZES[at.screen] : undefined;
    const size = device ?? (choice && w && w < 840 ? [1024, Math.round((1024 * high) / w)] : undefined);
    view.classList.toggle('is-device', Boolean(device));
    view.classList.toggle('is-scaled', Boolean(size));
    if (!size) return frame.removeAttribute('style');
    const room = device ? 40 : 0;
    const k = Math.min(1, (high - room) / size[1], (w - room) / size[0]);
    Object.assign(frame.style, { width: `${size[0]}px`, height: `${size[1]}px`, transform: `translate(-50%, -50%) scale(${k})` });
  }
  new ResizeObserver(fit).observe(view);

  window.addEventListener('message', (e) => {
    if (e.origin !== location.origin || e.source !== frame.contentWindow) return;
    if (e.data?.type === 'ready') {
      ready = true;
      loaded = seen = e.data.page;
      both = Boolean(e.data.simple);
      // Somebody pressed a button in the preview that leads to another page.
      if (tabbed && pageOf(at.page) !== loaded) open(loaded);
      host.ready();
    } else if (e.data?.type === 'at' && ready && loaded === '/') {
      seen = pageOf(e.data.place);
      // Somebody used the site in the preview.
      if (tabbed) follow(e.data.place);
    }
  });

  // ------------------------------------------------------------------ change

  let past: Look[] = [];
  let future: Look[] = [];
  const paints: (() => void)[] = [];
  let paintsOfMine: (() => void)[] = [];

  function paint() {
    for (const run of [...paints, ...paintsOfMine]) run();
    show();
  }
  function take(look: Look) {
    host.change(look);
    paint();
  }
  /** Everything between two calls of this is one step for Undo. */
  function step() {
    const now = host.look();
    if (past.length && same(past[past.length - 1], now)) return;
    past = [...past, { ...now }].slice(-200);
  }
  /** Changes one setting. */
  const put = (key: Key, value: unknown) => {
    future = [];
    take({ ...host.look(), [key]: value });
    if (ENTRANCE.has(key)) replay(320);
    if (MENU.has(key) || HOVER.has(key)) showMenu(HOVER.has(key));
  };
  /** Opens the menu in the preview, and lets its rows get big as if a pointer went over them. */
  function showMenu(hover: boolean) {
    if (at.page !== 'menu') open('menu');
    if (hover) post({ type: 'hover' });
  }
  let playing = 0;
  /** Lets everything in the preview come in once more. */
  function replay(wait = 0) {
    clearTimeout(playing);
    playing = window.setTimeout(() => post({ type: 'replay' }), wait);
  }
  /** Takes over a whole look. */
  const set = (look: Look) => {
    step();
    future = [];
    take({ ...host.look(), ...look });
  };
  function undo(from: Look[], to: Look[]) {
    const now = host.look();
    let next = from.pop();
    while (next && same(next, now)) next = from.pop();
    if (!next) return;
    to.push({ ...now });
    take({ ...now, ...next });
  }

  // ---------------------------------------------------------------- controls

  function slider(f: Setting) {
    const key = f.key as Key;
    const id = `s-${f.key}`;
    const range = h('input', { type: 'range', id, min: String(f.min), max: String(f.max), step: String(f.step), 'aria-describedby': f.hint ? `${id}-hint` : undefined });
    const number = h('input', { type: 'number', className: 'play-number', min: String(f.min), max: String(f.max), step: String(f.step), 'aria-label': `${f.label}, exact value` });
    const back = h('button', { type: 'button', className: 'play-back', 'aria-label': `Put ${f.label} back to the saved value`, title: 'Back to the saved value' }, glyph('reset'));
    range.addEventListener('pointerdown', step);
    range.addEventListener('keydown', (e) => /^(Arrow|Page|Home|End)/.test(e.key) && !e.repeat && step());
    range.addEventListener('input', () => put(key, tidy(f, Number(range.value))));
    number.addEventListener('focus', () => (step(), number.select()));
    number.addEventListener('change', () => (number.value === '' ? paint() : put(key, tidy(f, Number(number.value)))));
    back.addEventListener('click', () => {
      step();
      put(key, host.saved()[key]);
      range.focus();
    });
    const share = (v: number) => (v - f.min!) / (f.max! - f.min!);
    paints.push(() => {
      const v = host.look()[key] as number;
      const kept = host.saved()[key] as number;
      if (Number(range.value) !== v) range.value = String(v);
      if (document.activeElement !== number || number.value === '' || Number(number.value) !== v) number.value = String(v);
      // The filled part starts at 0, also where 0 is in the middle.
      const zero = share(Math.min(f.max!, Math.max(f.min!, 0)));
      const spot = (part: number) => (part ? `calc(var(--knob) / 2 + (100% - var(--knob)) * ${part})` : '0px');
      range.style.setProperty('--from', spot(Math.min(zero, share(v))));
      range.style.setProperty('--to', spot(Math.max(zero, share(v))));
      range.style.setProperty('--saved', String(share(kept)));
      back.hidden = v === kept;
      row.classList.toggle('is-changed', v !== kept);
    });
    const row = h(
      'div',
      { className: 'play-row' },
      h('label', { htmlFor: id }, f.label),
      back,
      h('span', { className: 'play-value' }, number, h('span', { className: 'play-unit', 'aria-hidden': 'true' }, f.unit)),
      range,
      f.hint ? h('p', { className: 'play-hint', id: `${id}-hint` }, f.hint) : null,
    );
    return row;
  }

  function option(f: Setting, value: string, label: string, list: (() => void)[]) {
    const key = f.key as Key;
    const input = h('input', { type: 'radio', name: `s-${f.key}`, value });
    input.addEventListener('change', () => {
      step();
      put(key, value);
    });
    list.push(() => (input.checked = host.look()[key] === value));
    return h('label', {}, input, h('span', {}, label));
  }
  function choice(f: Setting) {
    const hint = f.hint ? h('p', { className: 'play-hint', id: `s-${f.key}-hint` }, f.hint) : null;
    return h('fieldset', { className: 'play-choice', 'aria-describedby': hint?.id }, h('legend', {}, f.label), h('div', { className: `play-options${columns(f.options!.map((o) => o[1]))}` }, ...f.options!.map(([value, label]) => option(f, value, label, paints))), hint);
  }

  /** One font after the other with two buttons, or all of them in a list where every font shows itself. */
  function fonts(f: Setting) {
    const key = f.key as Key;
    const bold = /head|title|menu|^font$/i.test(f.key);
    const all = Object.keys(FACES);
    const face = (el: HTMLElement, value: string) => Object.assign(el.style, { fontFamily: `"${familyOf(value)}"`, fontWeight: String(weightOf(value, bold ? 760 : 460)), fontSize: `${Math.min(FACES[value].size, 1.2)}em` });
    const name = h('span', { className: 'play-face' });
    const turn = (by: number) => {
      step();
      put(key, all[(all.indexOf(String(host.look()[key])) + by + all.length) % all.length]);
    };
    const list = h('details', { className: 'play-fonts' }, h('summary', { 'aria-label': `${f.label}: all fonts` }, name));
    let mine: (() => void)[] = [];
    // The list loads every font, so it is made when somebody opens it.
    list.addEventListener('toggle', () => {
      if (!list.open || mine.length) return;
      for (const kind of new Set(all.map((k) => FACES[k].kind))) {
        const labels = all.filter((k) => FACES[k].kind === kind).map((k) => {
          const label = option(f, k, FACES[k].name, mine);
          face(label.lastElementChild as HTMLElement, k);
          return label;
        });
        list.append(h('div', { className: 'play-kind', role: 'group', 'aria-label': kind }, h('p', {}, kind), ...labels));
      }
      for (const run of mine) run();
    });
    paints.push(() => {
      const value = String(host.look()[key]);
      if (name.textContent !== FACES[value]?.name) {
        name.textContent = FACES[value]?.name ?? value;
        if (FACES[value]) face(name, value);
      }
      for (const run of mine) run();
    });
    return h(
      'div',
      { className: 'play-font', role: 'group', 'aria-label': f.label },
      h('span', { className: 'play-font-label' }, f.label),
      h('button', { type: 'button', 'aria-label': 'Font before', title: 'Font before', onclick: () => turn(-1) }, glyph('before')),
      h('button', { type: 'button', 'aria-label': 'Next font', title: 'Next font', onclick: () => turn(1) }, glyph('next')),
      list,
    );
  }

  // ------------------------------------------------------------------- panel

  const state = h('p', { className: 'play-state', role: 'status' });
  let saying = 0;
  function say(text: string) {
    state.textContent = text;
    clearTimeout(saying);
    saying = window.setTimeout(() => ((saying = 0), paintState()), 4000);
  }
  const paintState = () => {
    if (saying) return;
    const [look, saved] = [host.look(), host.saved()];
    const n = SETTINGS.filter((f) => look[f.key as Key] !== saved[f.key as Key]).length;
    state.textContent = n ? `${n} ${n === 1 ? 'setting' : 'settings'} changed, not on your site yet` : 'This is what your site uses';
  };

  const undoButton = h('button', { type: 'button', onclick: () => undo(past, future) }, glyph('undo'), 'Undo');
  const redoButton = h('button', { type: 'button', onclick: () => undo(future, past) }, glyph('redo'), 'Redo');
  const resetButton = h(
    'button',
    {
      type: 'button',
      title: 'Reset all settings to their defaults',
      onclick: () => {
        set(DEFAULT_LOOK);
        say('Reset to defaults.');
      },
    },
    glyph('reset'),
    'Reset',
  );
  const compare = h('button', { type: 'button', title: 'Hold it to see the saved look' }, glyph('compare'), 'Compare');
  const hold = (on: boolean) => {
    if (comparing === on) return;
    comparing = on;
    compare.classList.toggle('is-on', on);
    show();
  };
  compare.addEventListener('pointerdown', (e) => (compare.setPointerCapture(e.pointerId), hold(true)));
  for (const type of ['pointerup', 'pointercancel', 'lostpointercapture', 'keyup', 'blur'] as const) compare.addEventListener(type, () => hold(false));
  compare.addEventListener('keydown', (e) => [' ', 'Enter'].includes(e.key) && hold(true));

  /** A button that turns into a whole look, and shows when that look is on. */
  const chip = (label: string, look: () => Look, list: (() => void)[], then?: () => void) => {
    const button = h('button', { type: 'button', onclick: () => (set(look()), then?.()) }, label);
    list.push(() => button.setAttribute('aria-pressed', String(same(host.look(), look()))));
    return button;
  };
  /** Places to start from, for one part of the settings. The others stay as they are. */
  const starts = Object.entries(PRESETS).map(([area, { title, hint, keys, list }]) => {
    const again = area === 'Motion' ? () => replay(60) : undefined;
    const dice = DICE[area as Area];
    const back = () => ({ ...host.look(), ...Object.fromEntries(keys.map((k) => [k, host.saved()[k as Key]])) });
    const el = h(
      'div',
      { className: 'play-group is-plain' },
      h('h3', {}, title),
      h(
        'div',
        { className: `play-chips${columns(list.map(([name]) => name))}` },
        chip('Saved', back, paints, again),
        ...list.map(([name, values]) => chip(name, () => withPreset(host.look(), area, values), paints, again)),
        dice ? h('button', { type: 'button', onclick: () => (set({ ...host.look(), ...dice() }), again?.()) }, glyph('random'), 'Random') : null,
      ),
      hint ? h('p', { className: 'play-hint' }, hint) : null,
      area === 'Motion' ? h('button', { type: 'button', className: 'play-again', onclick: () => replay() }, glyph('play'), 'Play again') : null,
    );
    return { area, el };
  });

  const mine = h('div', { className: 'play-chips' });
  const keepButton = h('button', { type: 'button', className: 'is-quiet', onclick: () => keeping(host.keep(host.look())) }, '+ Keep this one');
  /** Runs a change of the kept looks and shows the new list. */
  const keeping = async (job: Promise<Kept[]>) => {
    try {
      paintMine(await job);
    } catch (err) {
      say((err as Error).message);
    }
  };
  function paintMine(kept: Kept[]) {
    paintsOfMine = [];
    mine.replaceChildren(
      ...kept.map(({ name, look }) =>
        h('span', { className: 'play-chip' }, chip(name, () => look, paintsOfMine), h('button', { type: 'button', className: 'play-drop', 'aria-label': `Remove ${name}`, onclick: () => keeping(host.drop(name)) }, '×')),
      ),
      keepButton,
      h(
        'button',
        {
          type: 'button',
          className: 'is-quiet',
          title: 'All settings as text',
          onclick: () =>
            navigator.clipboard.writeText(JSON.stringify(host.look(), null, 2)).then(
              () => say('Copied.'),
              () => say('Your browser did not allow copying.'),
            ),
        },
        'Copy values',
      ),
    );
    paintsOfMine.push(() => (keepButton.disabled = kept.some((k) => same(k.look, host.look()))));
    for (const run of paintsOfMine) run();
  }
  paintMine([]);
  keeping(host.kept());

  /** A setting that is not saved yet. Its group and its part get a dot, so it can be found again. */
  const isNew = (f: Setting) => host.look()[f.key as Key] !== host.saved()[f.key as Key];
  const entries = LOOK.map((part) => {
    const items = part.fields.map((f) => ({
      el: f.fonts ? fonts(f) : f.type === 'choice' ? choice(f) : slider(f),
      text: `${part.area} ${part.title} ${f.label} ${f.hint ?? ''} ${f.key} ${(f.options ?? []).map((o) => o[1]).join(' ')}`.toLowerCase(),
    }));
    const name = `${part.area}: ${part.title}`;
    const box = h('details', { className: 'play-group', open: at.groups[name] ?? part.open ?? false }, h('summary', {}, part.title), ...items.map((x) => x.el), part.shows === 'hover' ? h('button', { type: 'button', className: 'play-again', onclick: () => showMenu(true) }, glyph('play'), 'Show it') : null);
    box.addEventListener('toggle', () => {
      if (search.value.trim()) return;
      at.groups[name] = box.open;
      remember();
    });
    paints.push(() => box.classList.toggle('is-changed', part.fields.some(isNew)));
    return { part, name, box, items };
  });
  const areas = tabs('Settings for', AREAS.map((a) => [a, a]), (key) => key === at.area, (key) => {
    at.area = key as Area;
    if (!OWN[at.area]) lastArea = at.area;
    list.scrollTop = 0;
    // The simple page and the paper show themselves, and everything else shows on the site.
    const page = OWN[at.area] ?? '/';
    if (pageOf(at.page) !== page) open(page === '/' ? site : page);
    paintArea();
  }, 'with the word');
  areas.el.classList.add('play-areas');
  paints.push(() => AREAS.forEach((a, i) => areas.el.children[i].classList.toggle('is-changed', LOOK.some((p) => p.area === a && p.fields.some(isNew)))));
  const search = h('input', { type: 'search', className: 'play-search', placeholder: 'Find a setting…', 'aria-label': 'Find a setting' });
  /** Shows the settings of the open part, or all that have the word in them. */
  function paintArea() {
    const q = search.value.trim().toLowerCase();
    areas.paint();
    areas.el.classList.toggle('is-off', Boolean(q));
    for (const { area, el } of starts) el.hidden = Boolean(q) || area !== at.area;
    mineBox.hidden = Boolean(q);
    for (const { part, name, box, items } of entries) {
      let shown = 0;
      for (const item of items) {
        const match = !q || q.split(/\s+/).every((word) => item.text.includes(word));
        item.el.hidden = !match;
        if (match) shown++;
      }
      box.hidden = q ? shown === 0 : part.area !== at.area;
      const title = box.firstElementChild!;
      title.textContent = q ? name : part.title;
      if (q && shown > 0) box.open = true;
      else if (!q) box.open = at.groups[name] ?? part.open ?? false;
    }
  }
  search.addEventListener('input', paintArea);

  const save = host.save ? h('button', { type: 'button', className: 'is-main' }, 'Save to my site') : null;
  save?.addEventListener('click', async () => {
    save.disabled = true;
    try {
      await host.save!();
      say('Saved. Your site uses this look now.');
    } catch (err) {
      say((err as Error).message);
    }
    paint();
  });
  paints.push(() => {
    undoButton.disabled = !past.some((p) => !same(p, host.look()));
    redoButton.disabled = !future.length;
    resetButton.disabled = same(host.look(), DEFAULT_LOOK);
    if (save) save.disabled = same(host.look(), host.saved());
    paintState();
  });

  const mineBox = h('div', { className: 'play-group is-plain' }, h('h3', {}, 'My looks, all settings together'), mine);
  const list = h('div', { className: 'play-settings' }, ...starts.map((s) => s.el), ...entries.map((e) => e.box), mineBox);
  const panel = h(
    'section',
    { className: 'play', 'aria-label': 'Settings' },
    h('header', { className: 'play-head' }, h('h2', {}, 'Playground'), state, h('div', { className: 'play-tools' }, undoButton, redoButton, resetButton, compare), search, areas.el),
    list,
    save ? h('footer', { className: 'play-foot' }, save) : null,
  );
  window.addEventListener('keydown', (e) => {
    if (!panel.isConnected || !(e.metaKey || e.ctrlKey) || e.key.toLowerCase() !== 'z' || (e.target as Element).matches('input[type=number]')) return;
    e.preventDefault();
    e.shiftKey ? undo(future, past) : undo(past, future);
  });
  paintArea();
  paint();

  return {
    panel,
    stage: h('div', { className: 'play-stage' }, top, view),
    post,
    visit,
    place: () => at.page,
    page: () => seen || '/',
    paint,
    step,
    tabs: (on) => {
      tabbed = on;
      top.hidden = !on;
      pages.paint();
      fit();
      // Next to a form the preview shows the site, whatever the playground had opened.
      if (on || !seen || seen === '/') return;
      seen = '/';
      visit('/');
    },
  };
}
