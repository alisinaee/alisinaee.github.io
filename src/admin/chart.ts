import { h } from '../shared/dom';
import type { Day } from './stats.ts';

// The drawings of the visitors page. Every number in them can also be read without pointing at anything.

const svg = (tag: string, about: Record<string, string | number>, ...inside: (Node | string)[]) => {
  const el = document.createElementNS('http://www.w3.org/2000/svg', tag);
  for (const [k, v] of Object.entries(about)) el.setAttribute(k, String(v));
  el.append(...inside);
  return el;
};
export const number = (n: number) => n.toLocaleString('en');
export const people = (n: number) => `${number(n)} ${n === 1 ? 'visitor' : 'visitors'}`;
const date = (day: string, how: Intl.DateTimeFormatOptions) => new Date(`${day}T12:00`).toLocaleDateString('en-GB', how);

/** Round numbers from 0 to the highest one or a little more. */
const steps = (max: number) => {
  const rough = Math.max(1, max) / 4;
  const ten = 10 ** Math.floor(Math.log10(rough));
  const step = Math.max(1, [1, 2, 5, 10].map((k) => k * ten).find((k) => k >= rough)!);
  return Array.from({ length: Math.ceil(Math.max(1, max) / step) + 1 }, (_, i) => i * step);
};

const HEIGHT = 236;
const EDGE = { top: 14, right: 14, bottom: 28, left: 34 };

/** The visitors of every day as a line. Pointing at it, or the arrow keys, show one day. */
export function dayChart(days: Day[]): HTMLElement {
  const best = days.reduce((a, b) => (b.visitors > a.visitors ? b : a), days[0]);
  const all = days.reduce((n, d) => n + d.visitors, 0);
  const tip = h('div', { className: 'tip', role: 'status', hidden: true });
  const plot = h('div', { className: 'plot' });
  const box = h(
    'div',
    { className: 'chart', tabIndex: 0, role: 'group', 'aria-label': `${people(all)} in ${days.length} days, the most on ${date(best.day, { day: 'numeric', month: 'long' })}: ${number(best.visitors)}. The arrow keys show one day after the other.` },
    plot,
    tip,
  );
  let at = -1;
  let point = (_: number) => {};

  const draw = () => {
    const width = box.clientWidth;
    if (!width) return;
    const ticks = steps(best.visitors);
    const top = ticks.at(-1)!;
    const right = width - EDGE.right;
    const low = HEIGHT - EDGE.bottom;
    const x = (i: number) => EDGE.left + (i * (right - EDGE.left)) / Math.max(1, days.length - 1);
    const y = (v: number) => low - (v / top) * (low - EDGE.top);
    const line = days.map((d, i) => `${i ? 'L' : 'M'}${x(i).toFixed(1)} ${y(d.visitors).toFixed(1)}`).join('');
    // As many dates as there is room for, counted back from today.
    const every = Math.ceil(days.length / Math.max(1, Math.floor((right - EDGE.left) / 62)));
    const dates = days.flatMap((d, i) => ((days.length - 1 - i) % every ? [] : [svg('text', { x: x(i), y: HEIGHT - 7, 'text-anchor': i === days.length - 1 ? 'end' : 'middle', ...(i === days.length - 1 ? { dx: EDGE.right - 2 } : {}) }, date(d.day, days.length > 7 ? { day: 'numeric', month: 'short' } : { weekday: 'short' }))]));
    const cross = svg('g', { class: 'cross', visibility: 'hidden' }, svg('path', { class: 'cross-line', d: `M0 ${EDGE.top}V${low}` }), svg('circle', { class: 'dot', r: 5 }));
    const end = days.length - 1;
    plot.replaceChildren(
      svg(
        'svg',
        { width, height: HEIGHT, 'aria-hidden': 'true' },
        ...ticks.map((t) => svg('path', { class: 'grid', d: `M${EDGE.left} ${Math.round(y(t)) + 0.5}H${right}` })),
        ...ticks.map((t) => svg('text', { x: EDGE.left - 10, y: y(t) + 4, 'text-anchor': 'end' }, number(t))),
        ...dates,
        svg('path', { class: 'wash', d: `${line}L${x(end)} ${low}L${x(0)} ${low}Z` }),
        svg('path', { class: 'line', d: line }),
        svg('circle', { class: 'dot', cx: x(end), cy: y(days[end].visitors), r: 5 }),
        cross,
      ),
    );
    point = (i) => {
      at = i;
      cross.setAttribute('visibility', i < 0 ? 'hidden' : 'visible');
      tip.hidden = i < 0;
      if (i < 0) return;
      const d = days[i];
      cross.querySelector('path')!.setAttribute('transform', `translate(${Math.round(x(i)) + 0.5} 0)`);
      cross.querySelector('circle')!.setAttribute('cx', String(x(i)));
      cross.querySelector('circle')!.setAttribute('cy', String(y(d.visitors)));
      tip.replaceChildren(
        h('span', {}, date(d.day, { weekday: 'short', day: 'numeric', month: 'short' })),
        h('strong', {}, people(d.visitors)),
        h('span', {}, `${number(d.pages)} ${d.pages === 1 ? 'page' : 'pages'} opened`),
      );
      const left = x(i) + 14;
      tip.style.left = `${left + tip.offsetWidth > width ? x(i) - 14 - tip.offsetWidth : left}px`;
    };
    point(Math.min(at, end));
  };

  const find = (e: PointerEvent) => {
    const inner = box.clientWidth - EDGE.left - EDGE.right;
    const i = Math.round(((e.clientX - box.getBoundingClientRect().left - EDGE.left) / inner) * (days.length - 1));
    point(Math.min(days.length - 1, Math.max(0, i)));
  };
  box.addEventListener('pointermove', find);
  box.addEventListener('pointerdown', find);
  box.addEventListener('pointerleave', () => point(-1));
  box.addEventListener('blur', () => point(-1));
  box.addEventListener('keydown', (e) => {
    const end = days.length - 1;
    const to = { ArrowLeft: at < 0 ? end : Math.max(0, at - 1), ArrowRight: at < 0 ? end : Math.min(end, at + 1), Home: 0, End: end, Escape: -1 }[e.key];
    if (to === undefined) return;
    e.preventDefault();
    point(to);
  });
  new ResizeObserver(draw).observe(box);

  const cell = (text: string) => h('td', {}, text);
  return h(
    'div',
    {},
    box,
    h(
      'details',
      { className: 'numbers' },
      h('summary', {}, 'All numbers'),
      h(
        'div',
        { className: 'table', tabIndex: 0, role: 'region', 'aria-label': 'Numbers of every day' },
        h('table', {}, h('thead', {}, h('tr', {}, ...['Day', 'Visitors', 'Pages opened'].map((t) => h('th', { scope: 'col' }, t)))), h('tbody', {}, ...[...days].reverse().map((d) => h('tr', {}, cell(date(d.day, { weekday: 'short', day: 'numeric', month: 'long' })), cell(number(d.visitors)), cell(number(d.pages)))))),
      ),
    ),
  );
}

export interface Bar {
  name: string;
  count: number;
  icon?: Node | null;
  url?: string;
}
const FIRST = 7;
/** Lists that were opened completely. They stay open when new numbers come. */
const opened = new Set<string>();

/** Shows the first lines, and a button for the others. */
function folded(name: string, list: HTMLElement, first: number): HTMLElement {
  const rows = [...list.children] as HTMLElement[];
  const out = h('div', {}, list);
  if (rows.length <= first || opened.has(name)) return out;
  rows.slice(first).forEach((r) => (r.hidden = true));
  const more = h(
    'button',
    {
      type: 'button',
      className: 'button more',
      onclick: () => {
        opened.add(name);
        rows.forEach((r) => (r.hidden = false));
        more.remove();
        rows[first].querySelector<HTMLElement>('a')?.focus();
      },
    },
    `Show ${rows.length - first} more`,
  );
  out.append(more);
  return out;
}

/** What somebody opened. `fresh` marks what was not there a moment ago. */
export interface Thing extends Bar {
  fresh?: boolean;
}
export interface HourRow {
  time: string;
  now: boolean;
  visitors: number;
  things: Thing[];
}

/** The hours in which somebody was here, and what they opened. */
export function hours(rows: HourRow[]): HTMLElement {
  const thing = (t: Thing) => {
    const inside = [t.icon ? h('span', { className: 'thing-icon', 'aria-hidden': 'true' }, t.icon) : null, h('span', { className: 'thing-name' }, t.name), t.count > 1 ? h('b', {}, `×${number(t.count)}`) : null];
    const className = `thing${t.fresh ? ' is-fresh' : ''}`;
    return h('li', {}, t.url ? h('a', { className, href: t.url, target: '_blank', rel: 'noopener' }, ...inside) : h('span', { className }, ...inside));
  };
  const row = (r: HourRow) => h('li', { className: `hour${r.now ? ' is-now' : ''}` }, h('p', { className: 'hour-time' }, r.time, r.visitors ? h('strong', {}, people(r.visitors)) : null), h('ul', { className: 'things' }, ...r.things.map(thing)));
  return folded('hours', h('ol', { className: 'hours' }, ...rows.map(row)), 8);
}

/** One bar for each line, the longest first. `whole` is everybody who came, for the share of a line. `name` is only for remembering that all lines are shown. */
export function bars(name: string, list: Bar[], whole: number, none: string): HTMLElement {
  if (!list.length) return h('p', { className: 'none' }, none);
  const most = list[0].count;
  const share = (n: number) => (whole ? `${Math.min(100, Math.round((n / whole) * 100))}% of your visitors` : '');
  const row = (b: Bar) => {
    const fill = h('span', { className: 'fill' });
    fill.style.width = `${Math.max(1, (b.count / most) * 100)}%`;
    const inside = [b.icon ? h('span', { className: 'bar-icon', 'aria-hidden': 'true' }, b.icon) : null, h('span', { className: 'bar-name' }, b.name), h('span', { className: 'bar-count' }, number(b.count)), h('span', { className: 'bar-track', 'aria-hidden': 'true' }, fill), h('span', { className: 'tip' }, share(b.count))];
    return h('li', {}, b.url ? h('a', { className: 'bar-row', href: b.url, target: '_blank', rel: 'noopener' }, ...inside) : h('div', { className: 'bar-row' }, ...inside));
  };
  return folded(name, h('ol', { className: `bars${list.some((b) => b.icon) ? ' has-icons' : ''}` }, ...list.map(row)), FIRST);
}
