import '../shared/again';
import '../shared/fonts.css';
import './styles.css';
import { familyOf, lookVars, weightOf, type Look } from '../shared/look.js';
import { lend, ownEdits, ownFiles } from '../shared/own';
import { counter } from '../shared/count';
import { newest } from '../shared/newest';
import { pageOf } from '../shared/head.js';
import { linksOf, onSite } from '../shared/links.js';
import { chosenPaper, isDark, paperColour } from '../shared/night';
import { icon, onlyLabel, renderApp, rowInstalls, SECTIONS, workItems } from '../shared/render.js';
import { bindSwitch, setSwitch } from '../shared/switch';
import { MENU_LANES, LaneField, type Change, type LaneMoves, type LaneScene, type Letters } from './gl/lanes';
import { clamp, Spring } from './gl/spring';
import { Stage, type GlassDraw, type RGB } from './gl/stage';
import { Bar } from './dock';
import { thisTime } from './dynamic';
import { closest, fitText, lines, NumberRun, textIn } from './text';
import { GlassBody, through, type View } from './glass';
import { Pace } from './pace';
import { bindPulls } from './pull';
import { blank, buildScenes, empty, type SceneId, type Scenes, type SectionId } from './scenes';
import { Sheet } from './sheet';

const root = document.documentElement;
const app = document.getElementById('app')!;
const $ = <T extends Element = HTMLElement>(sel: string, from: ParentNode = document) => from.querySelector<T>(sel)!;
const $$ = <T extends Element = HTMLElement>(sel: string, from: ParentNode = document) => [...from.querySelectorAll<T>(sel)];

const preview = new URLSearchParams(location.search).has('preview') && window.parent !== window;
let content = JSON.parse(document.getElementById('content')!.textContent!);
const own = preview ? null : await ownEdits(content);
if (own) {
  content = own;
  app.innerHTML = lend(renderApp(content), ownFiles());
  for (const [key, value] of Object.entries(lookVars(content.look))) root.style.setProperty(key, value);
} else if (!app.firstElementChild) app.innerHTML = renderApp(content);

/** For the owner to see what people look at, see shared/count.ts */
const count = counter(content.site);

const isSection = (id: SceneId): id is SectionId => (SECTIONS as readonly string[]).includes(id);
const wide = matchMedia('(min-width: 820px)');
const calm = matchMedia('(prefers-reduced-motion: reduce)');

// ------------------------------------------------------------------ parts

let stage: Stage | null = null;
let field: LaneField | null = null;
try {
  if (new URLSearchParams(location.search).has('nogl')) throw new Error('Drawing is switched off by the address');
  stage = new Stage($<HTMLCanvasElement>('#stage'));
  field = new LaneField(stage);
} catch (err) {
  console.warn('Showing the plain version of the site.', err);
  stage = null;
  field = null;
}
root.classList.add('js', stage ? 'gl' : 'no-gl');
/** The rows, as long as the browser lets them draw. */
const rows = () => (stage?.lost ? null : field);

let scenes: Scenes = buildScenes(content);
let scene: SceneId = 'home';
let item: string | null = null;
let hero!: GlassBody;
let bar!: Bar;
let links: HTMLAnchorElement[] = [];
const bodies = new Map<HTMLElement, GlassBody>();
const sectionEl = (id: SceneId) => document.getElementById(id) ?? (complete(), document.getElementById(id)!);

const look = (): Look => content.look;

/** Two slabs side by side on a wide screen, one slab on a phone. */
function slabs(id: SectionId): GlassBody[] {
  const el = sectionEl(id);
  const parts = wide.matches ? $$('.pane', el) : [el];
  return parts.map((p, i) => {
    let body = bodies.get(p);
    if (!body) {
      body = new GlassBody(p, parts.length > 1 && !i ? -1 : 1);
      body.measure();
      bodies.set(p, body);
    }
    return body;
  });
}

/** The glass that belongs to a place. The menu has none. */
const boxes = (id: SceneId): GlassBody[] => (id === 'home' ? [hero] : isSection(id) ? slabs(id) : []);
/** The place whose rows lie under the simple page: where it was opened, or where it leads to. */
let below: Exclude<SceneId, 'simple'> = 'home';
/** The rows that belong to a place. Under the simple page they are as blank as its paper. */
const rowsOf = (id: SceneId): LaneScene => (id === 'simple' ? blank(rowsOf(below), rgb(paper())) : isSection(id) ? scenes.section[id] : scenes[id]);

/** Finds the elements again after the markup was replaced. */
function bind() {
  bodies.clear();
  puller = null;
  hero = new GlassBody($('.hero'));
  bodies.set(hero.el, hero);
  bar = new Bar($('#dock'));
  fitted.clear();
  links = $$<HTMLAnchorElement>('#menu a');
  bindMenu();
  bindBar();
  $$('.section').forEach(bindSection);
}

function bindSection(el: HTMLElement) {
  if (el.classList.contains('is-list')) bindList(el);
  if (el.id === 'about') bindParts();
  for (const b of $$<HTMLButtonElement>('[data-copy]', el)) {
    b.addEventListener('click', async () => {
      const label = b.textContent;
      try {
        await navigator.clipboard.writeText(b.dataset.copy!);
        b.textContent = 'Copied';
      } catch {
        b.textContent = 'Press and hold the address to copy';
      }
      setTimeout(() => (b.textContent = label), 1800);
    });
  }
}

/** Every page but the first one only comes with what it is about. */
let whole = $$('.section').length === SECTIONS.length;
/** Puts the children that are missing where they belong. */
function add(to: Element, all: Element) {
  let next: Element | null = null;
  const added: HTMLElement[] = [];
  for (const el of [...all.children].reverse() as HTMLElement[]) {
    const old: Element | null = document.getElementById(el.id);
    if (!old) {
      to.insertBefore(el, next);
      added.push(el);
    }
    next = old ?? el;
  }
  return added;
}
/** The other parts of the site come with the first move of a visitor, or when something leads to them. */
function complete() {
  if (whole) return;
  whole = true;
  const all = document.createElement('template');
  all.innerHTML = renderApp(content);
  for (const el of $$('.section.is-list', all.content)) {
    const box = document.getElementById(el.id);
    const details = '.pane-detail .scroll';
    if (box) for (const d of add($(details, box), $(details, el))) d.classList.remove('is-on');
  }
  for (const el of add($('#main'), $('#main', all.content))) {
    el.inert = true;
    bindSection(el);
  }
}
const soon = () => ('requestIdleCallback' in window ? requestIdleCallback(complete, { timeout: 600 }) : setTimeout(complete, 60));
for (const type of ['pointermove', 'pointerdown', 'keydown', 'wheel']) window.addEventListener(type, soon, { once: true, passive: true });

// ----------------------------------------------------------------- routes

interface Route {
  scene: SceneId;
  item: string | null;
  /** the part of Work that a link asks for, as it stands in the address: "store=google-play" or "with=bloc" */
  only?: string;
}
const parse = (path: string, search = '', hash = ''): Route => {
  const [a, b] = path.split('/').filter(Boolean);
  // Without the drawing the simple page opens like any other page.
  if (a === 'simple' && field) return { scene: 'simple', item: hash.slice(1) || null };
  const mapped = a === 'projects' ? 'experience' : a;
  if (!mapped || !isSection(mapped as SceneId)) return { scene: 'home', item: null };
  const only = mapped === 'experience' ? linksOf(content).only(search) : null;
  return { scene: mapped as SectionId, item: b ? decodeURIComponent(b) : null, ...(only ? { only: `${only.kind}=${only.key}` } : {}) };
};
/** The place that an address names. */
const routeOf = (url: string) => {
  const { pathname, search, hash } = new URL(url, location.href);
  return parse(pathname, search, hash);
};

/** What the history remembers of a place, besides its address. */
interface Past {
  /** the menu lies over it */
  menu?: boolean;
  /** an entry that was opened from its own list */
  detail?: boolean;
  /** the address of the page that led here */
  from?: string;
  /** how far its boxes were scrolled when it was left */
  tops?: number[];
}
const past = (): Past => history.state ?? {};
/** Everything that can scroll in a place. */
const scrollers = (id: SceneId) => (isSection(id) ? [sectionEl(id), ...$$('.scroll', sectionEl(id))] : []);
/** Somebody leaves this place, and may come back to it. */
const keepPlace = () => history.replaceState({ ...past(), tops: scrollers(scene).map((s) => s.scrollTop) }, '');
/** What a place is called, for the button that leads there. */
const nameOf = (r: Route) => {
  if (!isSection(r.scene)) return r.scene === 'simple' ? 'Simple' : 'Home';
  const row = r.item && $$('.row', sectionEl(r.scene)).find((x) => x.dataset.item === r.item);
  return row ? $('.row-title', row).textContent! : content.menu[r.scene];
};
/** The place that the address of this page names. */
const here = () => parse(location.pathname, location.search, location.hash);
const pathOf = (r: Route) => (r.scene === 'simple' ? '/simple/' : r.scene === 'home' || r.scene === 'menu' ? '/' : `/${r.scene}${r.item ? `/${encodeURIComponent(r.item)}` : ''}`);
/** What an address can say besides the place, like ?preview. It stays when the place changes. */
const flags = new URLSearchParams(location.search);
for (const key of ['store', 'with']) flags.delete(key);
const address = (r: Route) => {
  const search = [r.only, flags.toString()].filter(Boolean).join('&');
  // The pages end with a slash. Without it a reload takes a detour, and the history forgets what it knows.
  return pathOf(r).replace(/([^/])$/, '$1/') + (search && `?${search}`) + (r.scene === 'simple' && r.item ? `#${r.item}` : '');
};
/** A place as the admin panel names it: an address, or the menu, which has none. */
const toRoute = (place: string): Route => (place === 'menu' ? { scene: 'menu', item: null } : parse(place));
const laneOf = (id: SceneId) => (isSection(id) ? MENU_LANES[SECTIONS.indexOf(id)] : 0);

/** The tab says what is open. Some phones share the address in the head of the page, and not the one in their bar. */
function tell(r: Route) {
  const page = pageOf(content, isSection(r.scene) ? pathOf(r) : '/');
  document.title = page.title;
  const one = $<HTMLLinkElement>('link[rel="canonical"]');
  if (one) one.href = new URL(page.path, one.href).href;
  if (r.scene !== 'menu') count.page(pathOf(r));
}

/** Opens a place. `how` only matters for the lanes; glass and focus follow by themselves. `again` plays it from the start. */
function enter(next: Route, o: { how?: Change; from?: number; focus?: boolean; again?: boolean } = {}) {
  const prev = scene;
  const how = o.how ?? 'place';
  const cut = how === 'cut';
  // The page that somebody came to starts without the others.
  if (ticket) complete();
  scene = next.scene;
  item = next.item;
  app.dataset.scene = scene;

  for (const el of $$('[data-scene]', app)) if (el.parentElement) el.inert = el.dataset.scene !== scene;
  $('#menu').inert = scene !== 'menu';

  const leaving = boxes(prev);
  const arriving = boxes(scene);
  if (isSection(scene)) {
    const el = sectionEl(scene);
    if (prev !== scene) for (const s of scrollers(scene)) s.scrollTop = 0;
    if (scene === 'experience' && (next.only || only)) sift(el, next.only ?? 'all');
    if (el.classList.contains('is-list')) pick(el, item, prev !== scene || Boolean(o.again));
    else {
      fitSection(el);
      for (const b of arriving) b.measure();
    }
  }
  if (prev !== scene || cut || o.again) {
    for (const b of leaving) if (!arriving.includes(b)) cut ? b.snap(false) : b.hide();
    if (cut) for (const b of arriving) b.snap(true);
    else arrive(arriving, how === 'place' ? 0.4 : 0.16, o.again);
    // The menu always grows out of the lanes in the same way.
    if (how === 'place') moveLanes();
    const paged = scene === 'simple' || prev === 'simple';
    if (scene !== 'simple') below = scene;
    else if (prev !== 'simple') below = prev;
    if (prev === 'simple' && scene !== 'simple') {
      // Nobody sees the rows yet. They are paper with the texts of the next place on the back.
      if (asleep) field?.show(rowsOf('simple'), 'cut');
      wake();
      sheet.close(cut);
    }
    // Behind them is paper too, so black rows get thin on white. Somebody who wants the simple page does not want to wait.
    const like = paged ? { behind: rgb(paper()), haste: scene === 'simple' ? 1.6 : 1 } : {};
    field?.show(rowsOf(scene), how, o.from ?? laneOf(isSection(scene) ? scene : prev), o.again || paged, like);
  }
  if (scene === 'simple') {
    letGo();
    sheet.open(item ?? '', cut || calm.matches ? 0 : TURN, Boolean(o.focus));
  }
  tint();

  const button = bar.button('menu');
  button.setAttribute('aria-expanded', String(scene === 'menu'));
  scene === 'home' ? bar.button('home').setAttribute('aria-current', 'page') : bar.button('home').removeAttribute('aria-current');
  bar.mark(scene === 'home' || scene === 'menu' ? scene : null);
  // The simple mode opens at the same part. The panel shows both in one frame, and sends its settings to it.
  const simple = bar.button('simple');
  simple.setAttribute('href', `/simple/${preview ? '?preview' : ''}${isSection(scene) ? `#${scene}` : ''}`);
  setSwitch(simple, scene === 'simple');

  tell(next);
  if (preview) window.parent.postMessage({ type: 'at', place: scene === 'menu' ? 'menu' : pathOf(next) }, location.origin);

  waiting = null;
  if (switchedOff && scene !== 'simple') focusOn(simple);
  else if (o.focus) {
    if (scene === 'menu') focusOn(links[prev !== 'home' && isSection(prev) ? SECTIONS.indexOf(prev) : 0] ?? links[0]);
    else if (isSection(scene)) focusOn($(item ? '.detail.is-on h3' : 'h2', sectionEl(scene)));
    else if (scene === 'home') focusOn(prev === 'simple' ? simple : button);
  }
  if (scene !== 'simple') switchedOff = false;
}

/** The simple mode was switched off with the keyboard, so the switch keeps the focus. */
let switchedOff = false;
/** Switches the simple mode off: back to where it was switched on, or to the part of it that was opened last. */
function leaveSimple(keys: boolean) {
  const start = routeOf(past().from ?? '/simple/').scene;
  switchedOff = keys;
  if (start === (item ?? 'home')) return history.back();
  const to = parse(onSite(item));
  goto(to.item && !$$('.row').some((r) => r.dataset.item === to.item) ? { scene: 'home', item: null } : to);
}

// ------------------------------------------------------------ simple page

/** The seconds that the rows have to turn into paper before the simple page shows. */
const TURN = 0.36;
/** The simple page covers everything, so nothing is drawn below it. */
let asleep = false;
/** Its colour, as the page itself said. */
let dark: boolean | null = null;
const paper = () => paperColour(dark ?? isDark((preview ? null : chosenPaper()) ?? look().simplePaper));
const rgb = (hex: string) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255) as RGB;
/** Files that the panel lent with its last draft. */
let lent: Record<string, string> = {};

const sheet = new Sheet({
  search: preview ? '?preview' : '',
  calm: () => calm.matches,
  ready: () => preview && sheet.post({ type: 'draft', content, files: lent }),
  covered: () => {
    asleep = true;
    $('#dock').inert = true;
  },
  lost: () => location.reload(),
  leave: (to, keys) => goto(routeOf(to), { focus: keys }),
  off: leaveSimple,
  part: (id) => {
    item = id || null;
    history.replaceState(history.state, '', address({ scene: 'simple', item }));
  },
  colour: (is) => {
    dark = is;
    tint();
  },
});

/** The frame of the browser on a phone has the colour of what is open. */
const edge = $<HTMLMetaElement>('meta[name="theme-color"]');
const night = edge.content;
function tint() {
  edge.content = scene === 'simple' ? paper() : night;
}

function wake() {
  $('#dock').inert = false;
  if (!asleep) return;
  asleep = false;
  last = performance.now();
  cancelAnimationFrame(ticket);
  ticket = requestAnimationFrame(frame);
}

/** How the lanes turn and run from now on. */
function moveLanes() {
  const o = thisTime(look(), 'turn', 'turnFrom', 'flow');
  if (field) field.moves = { turn: o.turn, from: o.turnFrom, flow: o.flow } as LaneMoves;
}

/** Lets boxes come in one after the other, and their text with them. */
function arrive(list: GlassBody[], wait: number, again = false) {
  if (!list.length) return;
  const o = thisTime(look(), 'boxIn', 'textIn');
  list.forEach((b, i) => {
    const after = calm.matches ? 0 : wait + (i * o.boxDelay) / 1000;
    if (again) b.snap(false);
    b.show(after, o);
    if (calm.matches) return;
    const text = after + 0.24 / (o.boxSpeed / 100);
    textIn(lines(b.el), o, text);
    if (o.countUp === 'on') numbers.run(b.el, text + 0.1);
  });
}
const numbers = new NumberRun();

/** Glass that is still coming in cannot take the focus yet, so it gets it as soon as it can be seen. */
let waiting: HTMLElement | null = null;
function focusOn(el: HTMLElement) {
  waiting = getComputedStyle(el).visibility === 'visible' ? null : el;
  if (!waiting) el.focus({ preventScroll: true });
}

function openMenu(focus: boolean) {
  count.happens('menu');
  keepPlace();
  history.pushState({ menu: true }, '', location.href);
  enter({ scene: 'menu', item: null }, { how: 'menu', focus });
}
function closeMenu() {
  if (past().menu) history.back();
  else enter(here(), { how: 'menu', focus: true });
}
function goto(r: Route, o: { from?: number; focus?: boolean } = {}) {
  const from = location.pathname + location.search + location.hash;
  if (past().menu) history.replaceState({}, '', address(r));
  else if (address(r) !== from) {
    keepPlace();
    history.pushState({ from }, '', address(r));
  }
  enter(r, o);
}
/** Opens what a text on a row leads to: a part of the site here, anything else like a link. */
function follow(url: string) {
  const { pathname, search } = new URL(url, location.href);
  if (url.startsWith('/')) goto(parse(pathname, search));
  else if (/^https?:/i.test(url)) window.open(url, '_blank', 'noopener');
  else location.href = url;
}

window.addEventListener('popstate', () => {
  if (past().menu) return enter({ scene: 'menu', item: null }, { how: 'menu' });
  enter(here(), { how: scene === 'menu' ? 'menu' : 'place', focus: scene === 'menu' });
  // Whoever comes back finds the text where they left it.
  past().tops?.forEach((top, i) => scrollers(scene)[i]?.scrollTo(0, top));
});

// Links to other parts of the site turn the rows instead of loading a page.
app.addEventListener('click', (e) => {
  const a = (e.target as Element).closest<HTMLAnchorElement>('a[href^="/"]');
  if (!a || e.defaultPrevented || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || e.button || a.target || a.hasAttribute('download')) return;
  const { pathname, search, hash } = new URL(a.href);
  const to = parse(pathname, search, hash);
  if (to.scene === 'home' && pathname !== '/') return;
  e.preventDefault();
  goto(to, { focus: e.detail === 0 });
});

// ------------------------------------------------------------------ lists

/** What a link asked to see of Work, or nothing. */
let only = '';
/** Shows a part of Work: all of it, one kind of entry, or what a link asks for. That gets a button of its own. */
function sift(el: HTMLElement, wanted: string) {
  const asked = linksOf(content).only(wanted);
  const items = workItems(content);
  only = asked ? wanted : '';
  $$<HTMLLIElement>('.list > li[data-kind]', el).forEach((li, i) => {
    li.hidden = asked ? !asked.entries.includes($('.row', li).dataset.item!) : wanted !== 'all' && li.dataset.kind !== wanted;
    // Among the apps of one store, each says what it has there.
    const found = li.querySelector('.row-installs');
    if (found) found.outerHTML = rowInstalls(items[i], asked?.kind === 'store' ? asked.key : '') || rowInstalls(items[i]);
  });
  for (const b of $$<HTMLButtonElement>('.filter', el)) {
    b.setAttribute('aria-pressed', String(b.dataset.filter === (asked ? 'only' : wanted)));
    if (b.dataset.filter !== 'only') continue;
    b.hidden = !asked;
    if (!asked) continue;
    b.innerHTML = `${onlyLabel(asked)}${icon.close}`;
    b.setAttribute('aria-label', `${asked.name}. Show all work again`);
  }
}

/** Puts the white plate behind the open entry of a list, and keeps that entry in sight. */
function mark(el: HTMLElement, quiet = false) {
  const row = $$('.row[aria-current]', el)[0];
  if (!row) return;
  const thumb = $('.thumb', el);
  thumb.style.transform = `translateY(${row.offsetTop}px)`;
  thumb.style.height = `${row.offsetHeight}px`;
  thumb.classList.toggle('is-quiet', quiet);
  const box = $('.pane-main .scroll', el);
  const at = $('.list', el).offsetTop + row.offsetTop;
  // The text fades out at both ends of the box, so a row there is not in sight yet.
  const from = at - 40;
  const to = at + row.offsetHeight + 48;
  const top = from < box.scrollTop ? from : to > box.scrollTop + box.clientHeight ? to - box.clientHeight : box.scrollTop;
  if (top !== box.scrollTop) box.scrollTo({ top, behavior: quiet || calm.matches ? 'auto' : 'smooth' });
}

/** Shows one entry of a list section. On a phone an entry slides over the list. */
function pick(el: HTMLElement, id: string | null, quiet = false) {
  const allRows = $$('.row', el);
  const target = id ? allRows.find((r) => r.dataset.item === id) : undefined;
  // A link to an entry that is filtered out shows all of them again.
  if (target?.closest('li')?.hidden) sift(el, 'all');
  const rows = allRows.filter((r) => !r.closest('li')?.hidden);
  const chosen = target ?? rows[0];
  if (!chosen) return;
  const key = chosen.dataset.item!;
  if (!document.getElementById(`${el.id}-${key}`)) complete();
  for (const r of allRows) r === chosen ? r.setAttribute('aria-current', 'true') : r.removeAttribute('aria-current');
  for (const d of $$('.detail', el)) {
    const on = d.dataset.detail === key;
    const fresh = on && !d.classList.contains('is-on');
    if (fresh && !quiet) $('.pane-detail .scroll', el).scrollTop = 0;
    d.classList.toggle('is-on', on);
    if (fresh && !quiet && wide.matches && !calm.matches) textIn(lines(d), thisTime(look(), 'textIn'));
  }
  fitSection(el);
  mark(el, quiet);
  newest(el, (number, text) => numbers.change(number, text));
  const showing = id !== null && !wide.matches;
  el.dataset.view = showing ? 'detail' : 'list';
  // The button above an entry leads to the page before, and to the list when there is none.
  $('[data-back] span', el).textContent = nameOf(routeOf(past().from ?? `/${el.id}`));
  if (!wide.matches) {
    $('.pane-main', el).inert = showing;
    $('.pane-detail', el).inert = !showing;
  } else for (const p of $$('.pane', el)) p.inert = false;
  // Another entry needs another size, and the glass glides there.
  for (const b of slabs(el.id as SectionId)) b.measure(!quiet);
}

/** The part of the second box of About that is open. */
let part = 0;
/** The parts of that box take turns, and it gets the size that the next one needs. */
function showPart(next: number, quiet = false) {
  const el = sectionEl('about');
  const lists = $$('.services[data-part]', el);
  part = lists[next] ? next : 0;
  lists.forEach((list, i) => (list.hidden = i !== part));
  $$('.filter[data-part]', el).forEach((b, i) => b.setAttribute('aria-pressed', String(i === part)));
  if (quiet) return;
  if (wide.matches) $('.pane-detail .scroll', el).scrollTop = 0;
  if (!app.classList.contains('is-snug')) {
    fitted.delete(el);
    fitSection(el);
  }
  for (const b of slabs('about')) b.measure(true);
  if (!calm.matches) textIn(lines(lists[part]), thisTime(look(), 'textIn'));
}
function bindParts() {
  $$('#about .filter[data-part]').forEach((b, i) => b.addEventListener('click', () => i !== part && showPart(i)));
  showPart(part, true);
}

function bindList(el: HTMLElement) {
  const thumb = document.createElement('li');
  thumb.className = 'thumb';
  thumb.setAttribute('aria-hidden', 'true');
  $('.list', el).prepend(thumb);
  const id = el.id as SectionId;
  const rows = $$('.row', el);
  const filters = $$<HTMLButtonElement>('.filter', el);
  filters.forEach((btn) => {
    btn.addEventListener('click', () => {
      const asked = only;
      const focus = document.activeElement === btn && btn.dataset.filter === 'only';
      sift(el, btn.dataset.filter === 'only' ? 'all' : btn.dataset.filter!);
      if (asked) history.replaceState(history.state, '', address({ scene: id, item }));
      // The button that is pressed goes away.
      if (focus) filters[0].focus();
      const active = rows.find((r) => r.getAttribute('aria-current') === 'true');
      if (active && !active.closest('li')?.hidden) pick(el, active.dataset.item!, false);
      else {
        const first = rows.find((r) => !r.closest('li')?.hidden);
        if (first) {
          const key = first.dataset.item!;
          item = key;
          pick(el, key, false);
        }
      }
    });
  });
  rows.forEach((row, i) => {
    row.addEventListener('click', (e) => {
      // With a key held down it opens in a tab of its own, like any other link.
      if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
      e.preventDefault();
      const key = row.dataset.item!;
      const r: Route = { scene: id, item: key, only };
      if (wide.matches) {
        if (item === key) return;
        history.replaceState({}, '', address(r));
        item = key;
        tell(r);
        pick(el, key);
        slabs(id)[1]?.nudge();
      } else {
        history.pushState({ detail: true }, '', address(r));
        item = key;
        tell(r);
        pick(el, key);
        focusOn($('.detail.is-on h3', el));
      }
    });
    row.addEventListener('keydown', (e) => {
      if (e.key === ' ') {
        e.preventDefault();
        return row.click();
      }
      const step = e.key === 'ArrowDown' ? 1 : e.key === 'ArrowUp' ? -1 : 0;
      if (!step) return;
      let next = i + step;
      while (rows[next] && rows[next].closest('li')?.hidden) next += step;
      if (!rows[next]) return;
      e.preventDefault();
      rows[next].focus();
      if (wide.matches) rows[next].click();
    });
  });
  $('[data-back]', el).addEventListener('click', () => {
    const last = item;
    if (past().detail || past().from) history.back();
    else {
      history.replaceState({}, '', address({ scene: id, item: null, only }));
      item = null;
      tell({ scene: id, item });
      pick(el, null);
    }
    setTimeout(() => {
      const leadsHere = (a: HTMLAnchorElement) => a.offsetParent && parse(a.pathname).scene === id && parse(a.pathname).item === last;
      const led = scene === id ? rows.find((r) => r.dataset.item === last) : isSection(scene) ? $$<HTMLAnchorElement>('a[href^="/"]', sectionEl(scene)).find(leadsHere) : null;
      led?.focus({ preventScroll: true });
    }, 60);
  });
}

// ------------------------------------------------------------------- menu

function bindMenu() {
  const nav = $('#menu');
  let touch = false;
  let skipClick = 0;

  const open = (lane: number, focus: boolean) => goto({ scene: SECTIONS[MENU_LANES.indexOf(lane as (typeof MENU_LANES)[number])], item: null }, { from: lane, focus });
  const at = (e: PointerEvent) => rows()?.laneAt(e.clientX, e.clientY) ?? null;

  nav.addEventListener('pointerdown', (e) => {
    touch = e.pointerType !== 'mouse';
    if (touch) field?.point(at(e));
  });
  nav.addEventListener('pointermove', (e) => {
    const lane = at(e);
    field?.point(lane);
    nav.style.cursor = lane === null ? '' : 'pointer';
  });
  nav.addEventListener('pointerleave', () => field?.point(null));
  nav.addEventListener('pointercancel', () => field?.point(null));
  nav.addEventListener('pointerup', (e) => {
    // On touch a finger may slide over the lanes; the one it leaves from opens.
    if (!touch || !rows()) return;
    const lane = at(e);
    if (lane !== null) {
      skipClick = performance.now();
      open(lane, false);
    } else field!.point(null);
  });
  nav.addEventListener('click', (e) => {
    if (e.target !== nav) return;
    if (performance.now() - skipClick > 500) closeMenu();
  });
  links.forEach((a, i) => {
    a.addEventListener('click', (e) => {
      if (e.metaKey || e.ctrlKey || e.shiftKey || e.button) return;
      e.preventDefault();
      if (performance.now() - skipClick < 500) return;
      open(MENU_LANES[i], e.detail === 0);
    });
    a.addEventListener('pointerenter', (e) => {
      if (e.pointerType === 'mouse') field?.point(MENU_LANES[i]);
    });
    a.addEventListener('focus', () => a.matches(':focus-visible') && field?.point(MENU_LANES[i]));
    a.addEventListener('blur', () => field?.active === MENU_LANES[i] && field.point(null));
    a.addEventListener('keydown', (e) => {
      const step = e.key === 'ArrowDown' || e.key === 'ArrowRight' ? 1 : e.key === 'ArrowUp' || e.key === 'ArrowLeft' ? -1 : 0;
      if (!step) return;
      e.preventDefault();
      links[(i + step + links.length) % links.length].focus();
    });
  });
}

let guide = 0;
/** For the settings in the panel: the rows of the menu get big one after the other, as if a pointer went over them. */
function showHover(left: number = MENU_LANES.length) {
  clearTimeout(guide);
  const f = rows();
  if (scene !== 'menu' || !f) return;
  if (f.active === null) f.point(MENU_LANES[1]);
  guide = window.setTimeout(() => {
    if (left === 1) return f.point(null);
    f.point(MENU_LANES[(MENU_LANES.findIndex((lane) => lane === f.active) + 1) % MENU_LANES.length]);
    showHover(left - 1);
  }, 420 + 30_000 / look().growSpeed);
}

/** Keeps the real links exactly on top of the drawn lanes. */
function trackLinks() {
  const f = rows();
  if (!f || scene !== 'menu') return;
  const deg = (f.angle * 180) / Math.PI;
  MENU_LANES.forEach((lane, i) => {
    const l = f.lane(lane);
    const a = links[i];
    a.style.height = `${l.h.toFixed(1)}px`;
    a.style.transform = `translate(-50%,-50%) rotate(${deg.toFixed(2)}deg) translateY(${l.v.toFixed(1)}px)`;
  });
}

function bindBar() {
  const kb = (e: MouseEvent) => e.detail === 0;
  bar.button('menu').addEventListener('click', (e) => (scene === 'menu' ? closeMenu() : openMenu(kb(e))));
  bar.button('home').addEventListener('click', (e) => {
    if (e.metaKey || e.ctrlKey || e.shiftKey) return;
    e.preventDefault();
    if (scene !== 'home') goto({ scene: 'home', item: null }, { focus: kb(e) });
  });
  const simple = bar.button('simple') as HTMLAnchorElement;
  bindSwitch(simple, (keys) => {
    if (scene === 'simple') return leaveSimple(keys);
    if (field) return goto({ scene: 'simple', item: isSection(scene) ? scene : null }, { focus: keys });
    // Without the drawing the simple page opens like any other page.
    setSwitch(simple, true);
    return false;
  });
  // Until somebody clicks, the simple page has the time to get ready.
  if (field) for (const type of ['pointerenter', 'pointerdown', 'focus']) simple.addEventListener(type, () => sheet.near());
}

window.addEventListener('keydown', (e) => {
  if (e.key !== 'Escape') return;
  if (scene === 'menu') closeMenu();
  else if (scene === 'simple') leaveSimple(true);
  else if (isSection(scene)) {
    const back = $<HTMLButtonElement>('[data-back]', sectionEl(scene));
    if (!wide.matches && item && back) back.click();
    else goto({ scene: 'home', item: null }, { focus: true });
  }
});

// --------------------------------------------------------- pulling, light

/** The box that was pulled last. It pushes the one next to it aside. */
let puller: GlassBody | null = null;
bindPulls(app, {
  still: () => calm.matches,
  find: (at) => {
    if (at.closest('.bar')) return bar;
    const box = at.closest<HTMLElement>(wide.matches ? '.hero, .pane' : '.hero, .section');
    return (box && bodies.get(box)) ?? null;
  },
  onpull: (grip) => (puller = grip instanceof GlassBody ? grip : null),
});

const light = { x: new Spring(-0.57, 1.2, 1), y: new Spring(-0.82, 1.2, 1) };
let turned = 0;
/** how far the light has gone round, in degrees */
let orbit = 0;
/** Points the light where the settings say, turned by up to about 50 degrees towards the pointer. */
const aimLight = () => {
  const a = ((look().lightAngle - 90 + orbit) / 180) * Math.PI + turned * (look().follow / 100) * 1.4;
  light.x.target = Math.cos(a);
  light.y.target = Math.sin(a);
};
/** A soft lens that swims after the pointer. */
const pointer = { x: new Spring(0, 3.2, 0.8), y: new Spring(0, 3.2, 0.8), k: new Spring(0, 1.6, 1) };
const track = (e: PointerEvent) => {
  clearTimeout(guide);
  const fresh = pointer.k.value < 0.02;
  for (const [s, v] of [[pointer.x, e.clientX], [pointer.y, e.clientY]] as const) fresh ? s.snap(v) : (s.target = v);
  pointer.k.target = calm.matches ? 0 : 1;
  if (e.pointerType === 'mouse') {
    turned = e.clientX / innerWidth - 0.5;
    const f = rows();
    if (scene === 'menu' && f) {
      const lane = f.laneAt(e.clientX, e.clientY);
      f.point(lane);
      $('#menu').style.cursor = lane === null ? '' : 'pointer';
    }
    if (!calm.matches) {
      const shown = boxes(scene);
      const hit = shown.find((b) => b.contains(e.clientX, e.clientY));
      for (const b of bodies.values()) {
        if (b === hit) b.hoverAt(e.clientX, e.clientY, look());
        else b.hoverLeave();
      }
    }
  }
};
/** The pointer is gone, or on something above the site. */
function letGo() {
  pointer.k.target = 0;
  onRows = null;
  for (const b of bodies.values()) b.hoverLeave();
}
const lift = (e: PointerEvent) => e.pointerType !== 'mouse' && letGo();
window.addEventListener('pointermove', track, { passive: true });
window.addEventListener('pointerdown', track, { passive: true });
window.addEventListener('pointerup', lift);
window.addEventListener('pointercancel', lift);
root.addEventListener('pointerleave', () => {
  letGo();
  field?.point(null);
});
// Phones that share their tilt without asking move the light like real glass would.
if (!('requestPermission' in (window.DeviceOrientationEvent ?? {}))) {
  window.addEventListener('deviceorientation', (e) => e.gamma !== null && (turned = clamp(e.gamma / 50, -0.7, 0.7)), { passive: true });
}

/** Where the mouse is on the rows, when it is not on a box. */
let onRows: { x: number; y: number } | null = null;
function bindRows(canvas: HTMLCanvasElement) {
  canvas.addEventListener('pointermove', (e) => (onRows = e.pointerType === 'mouse' ? { x: e.clientX, y: e.clientY } : null), { passive: true });
  canvas.addEventListener('pointerleave', () => (onRows = null));
  canvas.addEventListener('click', (e) => {
    const url = scene !== 'simple' && scenes.links.get(rows()?.textAt(e.clientX, e.clientY)?.text ?? '');
    if (url) follow(url);
  });
}
if (stage) bindRows(stage.canvas);
/** A row waits while the mouse is on a text that leads somewhere, also when the text comes to the mouse. */
function holdRow() {
  const f = rows();
  if (!f) return;
  const hit = onRows && scene !== 'simple' ? f.textAt(onRows.x, onRows.y) : null;
  const leads = hit !== null && scenes.links.has(hit.text);
  f.held = leads ? hit.lane : null;
  stage!.canvas.classList.toggle('is-link', leads);
}

window.addEventListener(
  'wheel',
  (e) => {
    if (scene !== 'home' || !field || calm.matches) return;
    const push = look().wheel / 100;
    field.boost.value = clamp(field.boost.value + (e.deltaY + e.deltaX) * 0.012 * push, -14 * push, 14 * push);
  },
  { passive: true },
);

// ------------------------------------------------------------------ frame

const pace = new Pace();
let last = 0;
let ticket = 0;
let warm: (() => boolean)[] = [];

/** The drawing never gets bigger than this many pixels, whatever the screen. */
const MOST = 9e6;

function layout() {
  const w = innerWidth;
  const h = innerHeight;
  if (stage && field) {
    const o = look();
    const letters = (font: string, weight: number, size: number): Letters => ({ family: familyOf(font), weight: weightOf(font, weight), size: size / 100 });
    field.base = (o.angle * Math.PI) / 180;
    field.speed = o.speed;
    field.calm = calm.matches;
    stage.resize(w, h, Math.min(devicePixelRatio || 1, 2, Math.sqrt(MOST / (w * h))) * pace.ratio);
    field.resize(w, h, $('#dock').getBoundingClientRect().bottom + 12, {
      bold: letters(o.font, o.rowWeight, o.letters),
      little: letters(o.smallFont, o.weight, o.smallLetters),
      title: letters(o.menuFont, o.menuWeight, 100),
      gap: o.gap / 100,
      rows: o.rows,
      small: o.small / 100,
      grow: o.grow / 100,
      growPace: o.growSpeed / 100,
      growSwing: o.growBounce / 100,
      growDim: o.growDim / 100,
      menuHeight: o.menuHeight / 100,
      menuOuterHeight: o.menuOuterHeight / 100,
      icon: o.rowIconSize / 100,
      punch: o.rowIcons / 100,
      pace: o.turnSpeed / 100,
      step: o.turnStep / 1000,
      breathe: o.breathe / 100,
      away: o.away,
    });
  }
  app.classList.toggle('is-snug', look().boxFit === 'need');
  fitHero();
  fitted.clear();
  if (isSection(scene)) {
    const el = sectionEl(scene);
    fitSection(el);
    if (el.classList.contains('is-list')) mark(el, true);
  }
  for (const b of bodies.values()) b.measure();
  bar.measure();
}

/**
 * The first box is as high as its text, or as high as it is set. Its text then grows until the
 * box is full. Where the screen is too low, the text gets a little smaller at first, and then
 * the least important parts are left out. The numbers add up: "1 2 3".
 */
function fitHero() {
  const { el } = hero;
  const inner = $('.hero-in', el);
  const room = innerHeight - $('#dock').getBoundingClientRect().bottom - 20;
  const set = parseFloat(getComputedStyle(el).minHeight) || 0;
  delete el.dataset.less;
  if (set && fitText([inner], () => el.offsetHeight > set + 1, 1.5, 1)) return;
  const over = () => el.offsetHeight > room;
  if (fitText([inner], over, 1, 0.84)) return;
  for (let step = 1; step <= 6 && over(); step++) el.dataset.less = `${el.dataset.less ?? ''} ${step}`.trim();
  // What is left may have room again.
  fitText([inner], over, 1, 0.84);
}

/** Sections whose text has its size for this screen. */
const fitted = new Set<HTMLElement>();
/**
 * On a wide screen the text of a section grows until it fills its boxes, or the boxes are only as
 * big as their text. On a phone the text is as large as it is set.
 */
function fitSection(el: HTMLElement) {
  const list = el.classList.contains('is-list');
  if (fitted.has(el) && !list) return;
  const parts = $$('.pane > .scroll', el);
  if (!wide.matches) for (const p of parts) p.style.removeProperty('--fit');
  else {
    const over = (p: HTMLElement) => p.scrollHeight > p.clientHeight + 1;
    const snug = app.classList.contains('is-snug');
    // In boxes that follow their text, it only gets larger with the screen.
    const most = snug ? clamp(Math.min(innerWidth / 1440, innerHeight / 900), 1, MOST_TEXT) : MOST_TEXT;
    const widen = (k: number) => el.style.setProperty('--room', k.toFixed(3));
    widen(most);
    // A text that is too long for its box is scrolled, and then it keeps the size that is set.
    if (list) {
      // The plate still stands where the last text had it. It must not count as text that is too long.
      const rows = $('.list', el);
      rows.style.overflow = 'clip';
      for (const p of parts) fitText([p], () => over(p), most, 0.88, 1);
      rows.style.overflow = '';
    }
    else if (snug) {
      for (const p of parts) p.style.setProperty('--fit', most.toFixed(3));
      // Lines that are easy to read, and longer ones only where the screen is too low for them.
      if (!closest(widen, () => parts.some(over), most, most * 1.5)) fitText(parts, () => parts.some(over), most, 0.88, 1);
    } else {
      // Two boxes that belong together have about the same size of text: the emptier one gets a little more.
      fitText(parts, () => parts.some(over), MOST_TEXT, 0.88, 1);
      const k = Number(parts[0].style.getPropertyValue('--fit'));
      for (const p of parts) fitText([p], () => over(p), Math.min(k * 1.16, MOST_TEXT), k);
    }
  }
  fitted.add(el);
}
/** The most that text grows to fill a box. */
const MOST_TEXT = 1.22;

/** Takes over new settings while the page keeps running, from the test page or the admin panel. */
function restyle(next: Look) {
  const before = look();
  content.look = next;
  for (const [key, value] of Object.entries(lookVars(next))) root.style.setProperty(key, value);
  $('.bar').classList.toggle('is-short', next.barWords === 'icons');
  if ((['turn', 'turnFrom', 'flow'] as const).some((k) => before[k] !== next[k])) moveLanes();
  const sceneKeys = ['white', 'black', 'rowDim', 'smallDim', 'menuWhite', 'menuBlack', 'menuOuterFade', 'menuOuterShade', 'menuOuterStyle', 'menuSpeed', 'sectionSpeed'] as const;
  if (sceneKeys.some((k) => before[k] !== next[k])) {
    scenes = buildScenes(content);
    field?.recolor(rowsOf(scene));
  }
  layout();
  sheet.post({ type: 'look', look: next });
  const fonts = ['font', 'smallFont', 'menuFont', 'headFont', 'titleFont', 'textFont'] as const;
  if (fonts.some((k) => before[k] !== next[k])) loadFonts(true).then(() => (field?.strips.reset(), layout()));
}

function frame(now: number) {
  if (asleep) return;
  ticket = requestAnimationFrame(frame);
  const raw = (now - last) / 1000;
  last = now;
  const dt = clamp(raw, 0.0001, 1 / 24);

  const o = look();
  if (field) {
    field.lean.target = (turned * 2 * o.lean * Math.PI) / 180;
    field.near = { x: pointer.x.value, y: pointer.y.value, k: pointer.k.value };
  }
  holdRow();
  // Without graphics the rows stand still, and go on when they are back.
  const live = rows();
  const lanes = live?.update(dt) ?? [];
  if (!calm.matches) orbit = (orbit + o.lightSpin * dt) % 360;
  numbers.step(now);
  aimLight();
  for (const p of [light.x, light.y, pointer.x, pointer.y, pointer.k]) p.step(dt);

  for (const b of bodies.values()) b.step(dt, calm.matches, o.flex / 100, o.float);
  // What is pulled pushes the box next to it and the buttons above aside.
  const shown = boxes(scene);
  if (puller && shown.includes(puller)) for (const b of shown) if (b !== puller) puller.pushAside(b);
  for (const b of bodies.values()) b.paint();
  bar.update(dt, calm.matches, o.flex / 100, Math.max(0, ...shown.map((b) => b.into(bar.bottom))), (x, y, reach) => (live ? through(o, live.brightness(x, y, reach)) : 0));
  trackLinks();
  if (waiting) focusOn(waiting);

  if (stage?.lost) rescue(now);
  else if (stage && field) {
    const view: View = { look: o, box: hero.size, lane: field.big, time: calm.matches ? 0 : now / 1000, pointer: { x: pointer.x.value, y: pointer.y.value, k: pointer.k.value } };
    const glass: GlassDraw[] = [];
    for (const b of bodies.values()) if (b.visible) glass.push(b.shape(view));
    glass.push(bar.shape(view));
    stage.render(lanes, field.angle, field.backdrop, glass, [light.x.value, light.y.value]);
    if (!warm.length && !document.hidden && pace.tick(raw)) layout();
  }

  // Texts of the next scenes are drawn ahead, one per quiet frame.
  if (warm.length && live && !live.busy && warm[0]()) warm.shift();
}

/** When to ask for new graphics (0 while they are there), how long to wait for that, and when they came back the last time. */
const wait = { until: 0, time: 0, back: -Infinity };
/**
 * A browser can take the graphics away at any time. Most of the time it gives them back after a
 * second. If not, the rows ask for new ones, and wait longer after each try. Until they are there
 * the site has its plain look, because empty rows without a box are hard to read.
 */
function rescue(now: number) {
  const longer = () => Math.min(wait.time * 2, 60_000);
  if (!wait.until) {
    wait.time = now - wait.back > 60_000 ? 1200 : longer();
    wait.until = stage!.lostAt + wait.time;
  }
  if (now >= wait.until) {
    try {
      stage!.renew();
      return bindRows(stage!.canvas);
    } catch {
      // The browser has none to give now.
      wait.until = now + wait.time;
      wait.time = longer();
    }
  }
  if (root.classList.replace('gl', 'no-gl')) for (const a of links) a.removeAttribute('style');
}
/** The graphics are there again, and everything has to be drawn anew. */
function revived() {
  wait.until = 0;
  wait.back = performance.now();
  field!.strips.reset();
  root.classList.replace('no-gl', 'gl');
  layout();
  if (!calm.matches) stage!.canvas.animate([{ opacity: 0 }, { opacity: 1 }], 450);
  preheat();
}

function preheat() {
  if (!field) return;
  const f = field;
  warm = [scenes.menu, ...SECTIONS.map((id) => scenes.section[id])].map((s) => () => f.prepare(s));
  // The simple page is small, but not everybody wants to pay for something they may never open.
  const thrifty = (navigator as { connection?: { saveData?: boolean } }).connection?.saveData;
  if (!preview && !thrifty) warm.push(() => (sheet.load(), true));
}

/** Opens a place without a new step in the history, because the buttons for it are outside this page. */
function jump(to: Route, how?: Change) {
  if (to.scene !== 'menu' && location.pathname !== pathOf(to)) history.replaceState({}, '', address(to));
  enter(to, { how });
}

/** The admin panel and the test page send their draft here, so edits show up before they are saved. */
window.addEventListener('message', (e) => {
  if (!preview || e.origin !== location.origin || e.source !== window.parent) return;
  const { type, content: draft, look: settings, place, files } = e.data ?? {};
  if (type === 'look' && settings) return restyle(settings);
  if (type === 'go' && place) return jump(toRoute(place));
  if (type === 'replay') return scene === 'simple' ? undefined : enter({ scene, item }, { how: 'place', again: true });
  if (type === 'hover') return showHover();
  if (type !== 'draft' || !draft) return;
  const to = toRoute(place ?? pathOf({ scene, item }));
  // Every edit draws the page again; the reader stays where they are, and nothing slides in again.
  const kept = isSection(scene) && to.scene === scene && to.item === item ? $$('.scroll', sectionEl(scene)).map((s) => s.scrollTop) : [];
  content = { ...draft, look: look() };
  whole = true;
  restyle(draft.look);
  scenes = buildScenes(content);
  // Files that were just chosen may not be online yet, so the panel lends its own copy.
  lent = files ?? {};
  app.innerHTML = lend(renderApp(content), lent);
  bind();
  $('#dock').inert = asleep;
  sheet.post({ type: 'draft', content, files: lent });
  layout();
  jump(to, 'cut');
  layout();
  for (const a of app.getAnimations({ subtree: true })) a.finish();
  if (isSection(scene)) $$('.scroll', sectionEl(scene)).forEach((s, i) => (s.scrollTop = kept[i] ?? 0));
});

let settle = 0;
window.addEventListener('resize', () => {
  cancelAnimationFrame(settle);
  settle = requestAnimationFrame(() => {
    layout();
    if (isSection(scene)) {
      for (const b of bodies.values()) if (b !== hero) b.snap(slabs(scene as SectionId).includes(b));
      const el = sectionEl(scene);
      if (el.classList.contains('is-list')) pick(el, item, true);
      layout();
    }
  });
});
calm.addEventListener('change', layout);

/** Lane text is drawn into pictures, so its fonts have to be there first. The one of the titles can come a little later when the first box opens. */
function loadFonts(all = isSection(here().scene)) {
  const o = look();
  const load = (font: string) => document.fonts.load(`40px "${familyOf(font)}"`, 'Ab');
  const fonts = [o.font, o.smallFont, o.menuFont, o.headFont, o.textFont].map(load);
  const titles = load(o.titleFont);
  return Promise.race([Promise.all(all ? [...fonts, titles] : fonts), new Promise((r) => setTimeout(r, 2500))]);
}

async function start() {
  bind();
  if (stage) {
    await loadFonts();
    stage.onRestore = revived;
  }
  const route = here();
  if (past().menu) history.replaceState({}, '', location.href);
  moveLanes();
  layout();
  enter(route, { how: 'cut' });
  layout();
  // The first box, until now without the script. It is not there when this browser has its own edits.
  const first = document.querySelector('.is-first');
  const intro = field !== null && !calm.matches && !preview;
  // Somebody may be reading it already, because the script took long. Then it stays.
  const late = first !== null && Number(getComputedStyle(first).opacity) > 0;
  if (intro) {
    field!.show(empty(rowsOf(scene)), 'cut');
    if (!late) for (const b of boxes(scene)) b.snap(false);
  }
  first?.classList.remove('is-first');
  root.classList.add('is-ready');
  last = performance.now();
  ticket = requestAnimationFrame(frame);
  // The rows start as empty as they were until now. They turn and the glass comes in like at any other
  // place, but only after the first two pictures, because those take longer.
  if (intro) requestAnimationFrame(() => requestAnimationFrame(() => {
    if (scene !== route.scene) return;
    field!.show(rowsOf(scene), 'place', laneOf(scene), true);
    if (!late) arrive(boxes(scene), 0.4);
  }));
  setTimeout(preheat, 700);
  document.fonts.ready.then(layout);
  if (preview) window.parent.postMessage({ type: 'ready', page: '/', simple: field !== null }, location.origin);
}
start();
