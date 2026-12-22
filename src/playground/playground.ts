import './styles.css';
import { h } from '../shared/dom';
import { FACES, type Look } from '../shared/look.js';
import { DEFAULT_LOOK, LOOK, PRESETS, SETTINGS, withPreset, type Setting } from '../shared/settings.js';

// The playground: a slider for everything about the glass, the rows and the text, next to
// the real site. The admin panel and the test page both show it. They only differ in where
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
  frame: HTMLIFrameElement;
  /** Sends a message to the site in the preview, once it is there. */
  post: (message: object) => void;
  /** what is open in the preview */
  place: () => string;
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

const PAGES: [string, string][] = [['/', 'Start'], ['menu', 'Menu'], ['/about', 'About'], ['/skills', 'Skills'], ['/experience', 'Work'], ['/contact', 'Contact']];
const SCREENS: [string, string][] = [['desktop', 'Desktop'], ['tablet', 'Tablet'], ['phone', 'Phone']];
const SIZES: Record<string, [number, number]> = { tablet: [820, 1180], phone: [390, 844] };

/** Random glass, but within limits where text can still be read. */
const RANDOM: [Key, number, number][] = [
  ['bulge', -30, 85], ['dome', 1.5, 5], ['zoom', 0.9, 1.7], ['edge', 14, 130], ['bend', 20, 150], ['curve', 1.5, 4], ['blur', 9, 30],
  ['rimBlur', 0, 9], ['clear', 14, 130], ['wave', -30, 45], ['waveSize', 160, 600], ['gloss', 0, 50], ['rim', 50, 150],
];

export function playground(host: Host): Playground {
  /** What is open, kept in this browser tab so a reload changes nothing. */
  const at: { page: string; screen: string; groups: Record<string, boolean> } = { page: '/', screen: 'desktop', groups: {}, ...JSON.parse(sessionStorage.getItem('playground') ?? '{}') };
  const remember = () => sessionStorage.setItem('playground', JSON.stringify(at));

  // ----------------------------------------------------------------- preview

  const frame = h('iframe', { title: 'Your site', src: 'about:blank' });
  const view = h('div', { className: 'play-view' }, frame);
  let ready = false;
  let tabbed = true;
  const post = (message: object) => {
    if (ready) frame.contentWindow?.postMessage(message, location.origin);
  };

  let comparing = false;
  let waiting = 0;
  /** At most once per screen refresh, however fast a slider moves. */
  const show = () => {
    waiting ||= requestAnimationFrame(() => {
      waiting = 0;
      post({ type: 'look', look: { ...(comparing ? host.saved() : host.look()) } });
    });
  };

  const tabs = (label: string, options: [string, string][], isOpen: (key: string) => boolean, pick: (key: string) => void) => {
    const buttons = options.map(([key, name]) => h('button', { type: 'button', onclick: () => (pick(key), remember(), paint()) }, name));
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
  const pages = tabs('Page', PAGES, (key) => key === (at.page === 'menu' ? at.page : `/${at.page.split('/')[1]}`), (key) => {
    at.page = key;
    post({ type: 'go', place: key });
  });
  const screens = tabs('Screen', SCREENS, (key) => key === at.screen, (key) => {
    at.screen = key;
    fit();
  });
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
      host.ready();
    } else if (e.data?.type === 'at' && tabbed && ready) {
      // Somebody used the site in the preview: the tabs follow.
      at.page = e.data.place;
      remember();
      pages.paint();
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
  };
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
    const back = h('button', { type: 'button', className: 'play-back', 'aria-label': `Put ${f.label} back to the saved value`, title: 'Back to the saved value' }, '↺');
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
    });
    return h(
      'div',
      { className: 'play-row' },
      h('label', { htmlFor: id }, f.label),
      back,
      h('span', { className: 'play-value' }, number, h('span', { className: 'play-unit', 'aria-hidden': 'true' }, f.unit)),
      range,
      f.hint ? h('p', { className: 'play-hint', id: `${id}-hint` }, f.hint) : null,
    );
  }

  function choice(f: Setting) {
    const key = f.key as Key;
    const inputs = f.options!.map(([value, label]) => {
      const input = h('input', { type: 'radio', name: `s-${f.key}`, value });
      input.addEventListener('change', () => {
        step();
        put(key, value);
      });
      paints.push(() => (input.checked = host.look()[key] === value));
      const name = h('span', {}, label);
      // Every font shows itself.
      const face = f.key === 'font' ? FACES[value] : null;
      if (face) Object.assign(name.style, { fontFamily: `"${face.family}"`, fontWeight: String(face.weight), fontSize: `${face.size}em` });
      return h('label', {}, input, name);
    });
    return h('fieldset', { className: 'play-choice' }, h('legend', {}, f.label), ...inputs);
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

  const undoButton = h('button', { type: 'button', onclick: () => undo(past, future) }, 'Undo');
  const redoButton = h('button', { type: 'button', onclick: () => undo(future, past) }, 'Redo');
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
    'Reset',
  );
  const compare = h('button', { type: 'button', title: 'Shows the saved look while you hold it' }, 'Hold to compare');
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
  const chip = (label: string, look: () => Look, list: (() => void)[]) => {
    const button = h('button', { type: 'button', onclick: () => set(look()) }, label);
    list.push(() => button.setAttribute('aria-pressed', String(same(host.look(), look()))));
    return button;
  };
  const starts = h(
    'div',
    { className: 'play-chips' },
    chip('Saved', () => host.saved(), paints),
    ...PRESETS.map(([name, values]) => chip(name, () => withPreset(host.look(), values), paints)),
    h(
      'button',
      {
        type: 'button',
        onclick: () => {
          const next: any = { ...host.look() };
          for (const [key, a, b] of RANDOM) next[key] = tidy(SETTINGS.find((s) => s.key === key)!, a + Math.random() * (b - a));
          set(next);
        },
      },
      'Random',
    ),
  );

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

  const entries = LOOK.map((part) => {
    const items = part.fields.map((f) => ({
      el: f.type === 'choice' ? choice(f) : slider(f),
      text: `${part.title} ${f.label} ${f.hint ?? ''} ${f.key}`.toLowerCase(),
    }));
    const box = h('details', { className: 'play-group', open: at.groups[part.title] ?? part.open ?? false }, h('summary', {}, part.title), ...items.map((x) => x.el));
    box.addEventListener('toggle', () => {
      if (search.value.trim()) return;
      at.groups[part.title] = box.open;
      remember();
    });
    return { part, box, items };
  });
  const search = h('input', { type: 'search', className: 'play-search', placeholder: 'Filter settings…', 'aria-label': 'Filter settings' });
  const applyFilter = () => {
    const q = search.value.trim().toLowerCase();
    for (const { part, box, items } of entries) {
      let shown = 0;
      for (const item of items) {
        const match = !q || item.text.includes(q);
        item.el.hidden = !match;
        if (match) shown++;
      }
      box.hidden = Boolean(q) && shown === 0;
      if (q && shown > 0) box.open = true;
      else if (!q) box.open = at.groups[part.title] ?? part.open ?? false;
    }
  };
  search.addEventListener('input', applyFilter);
  const groups = entries.map((e) => e.box);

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

  const panel = h(
    'section',
    { className: 'play', 'aria-label': 'Settings' },
    h('header', { className: 'play-head' }, h('h2', {}, 'Playground'), state, h('div', { className: 'play-tools' }, undoButton, redoButton, resetButton, compare), search),
    h('div', { className: 'play-settings' }, h('div', { className: 'play-group is-plain' }, h('h3', {}, 'Start from'), starts), h('div', { className: 'play-group is-plain' }, h('h3', {}, 'My looks'), mine), ...groups),
    save ? h('footer', { className: 'play-foot' }, save) : null,
  );
  window.addEventListener('keydown', (e) => {
    if (!panel.isConnected || !(e.metaKey || e.ctrlKey) || e.key.toLowerCase() !== 'z' || (e.target as Element).matches('input[type=number]')) return;
    e.preventDefault();
    e.shiftKey ? undo(future, past) : undo(past, future);
  });
  paint();

  return {
    panel,
    stage: h('div', { className: 'play-stage' }, top, view),
    frame,
    post,
    place: () => at.page,
    paint,
    step,
    tabs: (on) => {
      tabbed = on;
      top.hidden = !on;
      pages.paint();
      fit();
    },
  };
}
