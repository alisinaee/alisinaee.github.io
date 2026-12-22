import '../shared/fonts.css';
import './styles.css';
import { contentHash, faceOf, lookVars, type Look } from '../shared/look.js';
import { renderApp, SECTIONS } from '../shared/render.js';
import { MENU_LANES, LaneField, type Turn } from './gl/lanes';
import { clamp, Spring } from './gl/spring';
import { Stage, type GlassDraw } from './gl/stage';
import { Dock } from './dock';
import { GlassBody, through, type View } from './glass';
import { Pace } from './pace';
import { bindPulls } from './pull';
import { buildScenes, type SceneId, type Scenes, type SectionId } from './scenes';

const root = document.documentElement;
const app = document.getElementById('app')!;
const $ = <T extends Element = HTMLElement>(sel: string, from: ParentNode = document) => from.querySelector<T>(sel)!;
const $$ = <T extends Element = HTMLElement>(sel: string, from: ParentNode = document) => [...from.querySelectorAll<T>(sel)];

const preview = new URLSearchParams(location.search).has('preview') && window.parent !== window;
let content = JSON.parse(document.getElementById('content')!.textContent!);
const pubHash = contentHash(content);
let usedLocal = false;
if (!preview) {
  try {
    const raw = localStorage.getItem('demo-content');
    const base = localStorage.getItem('demo-base');
    if (raw && base !== pubHash) {
      localStorage.removeItem('demo-content');
      localStorage.removeItem('demo-base');
      localStorage.removeItem('demo-looks');
      localStorage.removeItem('demo-media');
    } else if (raw) {
      const local = JSON.parse(raw);
      if (local && typeof local === 'object' && local.profile && local.look) {
        content = { ...local, look: { ...content.look, ...local.look } };
        usedLocal = true;
        for (const [k, v] of Object.entries(lookVars(content.look))) root.style.setProperty(k, v);
        let html = renderApp(content);
        const savedMedia = JSON.parse(localStorage.getItem('demo-media') ?? '{}');
        for (const [url, copy] of Object.entries<string>(savedMedia)) {
          if (typeof copy === 'string' && copy.startsWith('data:')) html = html.replaceAll(`"${url}"`, `"${copy}"`);
        }
        app.innerHTML = html;
      }
    }
  } catch {
    // Ignore unreadable browser-mode draft and show published content.
  }
}
if (!usedLocal && !app.firstElementChild) app.innerHTML = renderApp(content);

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

let scenes: Scenes = buildScenes(content);
let scene: SceneId = 'home';
let item: string | null = null;
let hero!: GlassBody;
let dock!: Dock;
let links: HTMLAnchorElement[] = [];
const bodies = new Map<HTMLElement, GlassBody>();
const sectionEl = (id: SceneId) => document.getElementById(id)!;

const look = (): Look => content.look;

/** Two slabs side by side on a wide screen, one slab on a phone. */
function slabs(id: SectionId): GlassBody[] {
  const el = sectionEl(id);
  const parts = wide.matches ? $$('.pane', el) : [el];
  return parts.map((p) => {
    let body = bodies.get(p);
    if (!body) {
      body = new GlassBody(p);
      body.measure();
      bodies.set(p, body);
    }
    return body;
  });
}

/** The glass that belongs to a place. The menu has none. */
const boxes = (id: SceneId): GlassBody[] => (id === 'home' ? [hero] : isSection(id) ? slabs(id) : []);

/** Finds the elements again after the markup was replaced. */
function bind() {
  bodies.clear();
  puller = null;
  hero = new GlassBody($('.hero'));
  bodies.set(hero.el, hero);
  dock = new Dock($('#dock'));
  links = $$<HTMLAnchorElement>('#menu a');
  for (const list of $$('.list')) {
    const thumb = document.createElement('li');
    thumb.className = 'thumb';
    thumb.setAttribute('aria-hidden', 'true');
    list.prepend(thumb);
  }
  bindMenu();
  bindLists();
  bindDock();
  for (const b of $$<HTMLButtonElement>('[data-copy]')) {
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

// ----------------------------------------------------------------- routes

interface Route {
  scene: SceneId;
  item: string | null;
}
const parse = (path: string): Route => {
  const [a, b] = path.split('/').filter(Boolean);
  const mapped = a === 'projects' ? 'experience' : a;
  return mapped && isSection(mapped as SceneId) ? { scene: mapped as SectionId, item: b ? decodeURIComponent(b) : null } : { scene: 'home', item: null };
};
const pathOf = (r: Route) => (r.scene === 'home' || r.scene === 'menu' ? '/' : `/${r.scene}${r.item ? `/${encodeURIComponent(r.item)}` : ''}`);
/** A place as the admin panel names it: an address, or the menu, which has none. */
const toRoute = (place: string): Route => (place === 'menu' ? { scene: 'menu', item: null } : parse(place));
const laneOf = (id: SceneId) => (isSection(id) ? MENU_LANES[SECTIONS.indexOf(id)] : 0);

/** Opens a place. `how` only matters for the lanes; glass and focus follow by themselves. */
function enter(next: Route, o: { how?: Turn; from?: number; focus?: boolean } = {}) {
  const prev = scene;
  const how = o.how ?? 'flip';
  const cut = how === 'cut';
  scene = next.scene;
  item = next.item;
  app.dataset.scene = scene;

  for (const el of $$('[data-scene]', app)) if (el.parentElement) el.inert = el.dataset.scene !== scene;
  $('#menu').inert = scene !== 'menu';

  const leaving = boxes(prev);
  const arriving = boxes(scene);
  if (prev !== scene || cut) {
    for (const b of leaving) if (!arriving.includes(b)) cut ? b.snap(false) : b.hide();
    const wait = calm.matches ? 0 : how === 'flip' ? 0.4 : 0.16;
    arriving.forEach((b, i) => (cut ? b.snap(true) : b.show(wait + i * 0.07)));
    const lanes = scene === 'home' ? scenes.home : scene === 'menu' ? scenes.menu : scenes.section[scene];
    field?.show(lanes, how, o.from ?? laneOf(isSection(scene) ? scene : prev));
  }

  if (isSection(scene)) {
    const el = sectionEl(scene);
    if (prev !== scene) for (const s of $$('.scroll', el)) s.scrollTop = 0;
    if (el.classList.contains('is-list')) pick(el, item, prev !== scene);
  }

  dock.set({ home: isSection(scene) }, cut);
  const button = dock.button('menu');
  button.setAttribute('aria-expanded', String(scene === 'menu'));
  $('[data-menu-label]').textContent = scene === 'menu' ? 'Close' : 'Menu';
  dock.measure(cut);

  const name = isSection(scene) ? `${content.menu[scene]}, ${content.profile.name}` : content.site.title;
  document.title = name;
  if (preview) window.parent.postMessage({ type: 'at', place: scene === 'menu' ? 'menu' : pathOf(next) }, location.origin);

  waiting = null;
  if (o.focus) {
    if (scene === 'menu') focusOn(links[prev !== 'home' && isSection(prev) ? SECTIONS.indexOf(prev) : 0] ?? links[0]);
    else if (isSection(scene) && !item) focusOn($('h2', sectionEl(scene)));
    else if (scene === 'home') focusOn(button);
  }
}

/** Glass that is still coming in cannot take the focus yet, so it gets it as soon as it can be seen. */
let waiting: HTMLElement | null = null;
function focusOn(el: HTMLElement) {
  waiting = getComputedStyle(el).visibility === 'visible' ? null : el;
  if (!waiting) el.focus({ preventScroll: true });
}

function openMenu(focus: boolean) {
  history.pushState({ menu: true }, '', location.href);
  enter({ scene: 'menu', item: null }, { how: 'roll', focus });
}
function closeMenu() {
  if (history.state?.menu) history.back();
  else enter(parse(location.pathname), { how: 'roll', focus: true });
}
function goto(r: Route, o: { from?: number; focus?: boolean } = {}) {
  const url = pathOf(r) + location.search;
  if (history.state?.menu) history.replaceState({}, '', url);
  else history.pushState({}, '', url);
  enter(r, o);
}

window.addEventListener('popstate', () => {
  if (history.state?.menu) return enter({ scene: 'menu', item: null }, { how: 'roll' });
  const r = parse(location.pathname);
  enter(r, { how: scene === 'menu' ? 'roll' : 'flip', focus: scene === 'menu' });
});

// ------------------------------------------------------------------ lists

/** Shows one entry of a list section. On a phone an entry slides over the list. */
function pick(el: HTMLElement, id: string | null, quiet = false) {
  const allRows = $$<HTMLButtonElement>('.row', el);
  let target = id ? allRows.find((r) => r.dataset.item === id) : undefined;
  if (target && target.closest('li')?.hidden) {
    // Deep link to a filtered-out entry: reset the filter so it is visible.
    for (const b of $$<HTMLButtonElement>('.filter', el)) b.setAttribute('aria-pressed', String(b.dataset.filter === 'all'));
    for (const li of $$<HTMLLIElement>('.list > li[data-kind]', el)) li.hidden = false;
  }
  const rows = allRows.filter((r) => !r.closest('li')?.hidden);
  const chosen = target ?? rows[0];
  if (!chosen) return;
  const key = chosen.dataset.item!;
  for (const r of allRows) r === chosen ? r.setAttribute('aria-current', 'true') : r.removeAttribute('aria-current');
  for (const d of $$('.detail', el)) {
    const on = d.dataset.detail === key;
    if (on && !d.classList.contains('is-on') && !quiet) $('.pane-detail .scroll', el).scrollTop = 0;
    d.classList.toggle('is-on', on);
  }
  const thumb = $('.thumb', el);
  thumb.style.transform = `translateY(${chosen.offsetTop}px)`;
  thumb.style.height = `${chosen.offsetHeight}px`;
  thumb.classList.toggle('is-quiet', quiet);
  const showing = id !== null && !wide.matches;
  el.dataset.view = showing ? 'detail' : 'list';
  if (!wide.matches) {
    $('.pane-main', el).inert = showing;
    $('.pane-detail', el).inert = !showing;
  } else for (const p of $$('.pane', el)) p.inert = false;
}

function bindLists() {
  for (const el of $$('.section.is-list')) {
    const id = el.id as SectionId;
    const rows = $$<HTMLButtonElement>('.row', el);
    const filters = $$<HTMLButtonElement>('.filter', el);
    filters.forEach((btn) => {
      btn.addEventListener('click', () => {
        const wanted = btn.dataset.filter ?? 'all';
        for (const b of filters) b.setAttribute('aria-pressed', String(b === btn));
        for (const li of $$<HTMLLIElement>('.list > li[data-kind]', el)) {
          li.hidden = wanted !== 'all' && li.dataset.kind !== wanted;
        }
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
      row.addEventListener('click', () => {
        const key = row.dataset.item!;
        const r: Route = { scene: id, item: key };
        if (wide.matches) {
          if (item === key) return;
          history.replaceState({}, '', pathOf(r) + location.search);
          item = key;
          pick(el, key);
          slabs(id)[1]?.nudge();
        } else {
          history.pushState({ detail: true }, '', pathOf(r) + location.search);
          item = key;
          pick(el, key);
          focusOn($('.detail.is-on h3', el));
        }
      });
      row.addEventListener('keydown', (e) => {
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
      if (history.state?.detail) history.back();
      else {
        history.replaceState({}, '', `/${id}${location.search}`);
        item = null;
        pick(el, null);
      }
      setTimeout(() => rows.find((r) => r.dataset.item === last)?.focus({ preventScroll: true }), 60);
    });
  }
}

// ------------------------------------------------------------------- menu

function bindMenu() {
  const nav = $('#menu');
  let touch = false;
  let skipClick = 0;

  const open = (lane: number, focus: boolean) => goto({ scene: SECTIONS[MENU_LANES.indexOf(lane as (typeof MENU_LANES)[number])], item: null }, { from: lane, focus });
  const at = (e: PointerEvent) => field?.laneAt(e.clientX, e.clientY) ?? null;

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
    if (!touch || !field) return;
    const lane = at(e);
    if (lane !== null) {
      skipClick = performance.now();
      open(lane, false);
    } else field.point(null);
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

/** Keeps the real links exactly on top of the drawn lanes. */
function trackLinks() {
  if (!field || scene !== 'menu') return;
  const deg = (field.angle * 180) / Math.PI;
  MENU_LANES.forEach((lane, i) => {
    const l = field!.lane(lane);
    const a = links[i];
    a.style.height = `${l.height.value.toFixed(1)}px`;
    a.style.transform = `translate(-50%,-50%) rotate(${deg.toFixed(2)}deg) translateY(${l.v.toFixed(1)}px)`;
  });
}

function bindDock() {
  const kb = (e: MouseEvent) => e.detail === 0;
  dock.button('menu').addEventListener('click', (e) => (scene === 'menu' ? closeMenu() : openMenu(kb(e))));
  dock.button('home').addEventListener('click', (e) => goto({ scene: 'home', item: null }, { focus: kb(e) }));
}

window.addEventListener('keydown', (e) => {
  if (e.key !== 'Escape') return;
  if (scene === 'menu') closeMenu();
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
    const button = at.closest<HTMLElement>('.dock-item');
    if (button) return dock.grip(button);
    const box = at.closest<HTMLElement>(wide.matches ? '.hero, .pane' : '.hero, .section');
    return (box && bodies.get(box)) ?? null;
  },
  onpull: (grip) => (puller = grip instanceof GlassBody ? grip : null),
});

const light = { x: new Spring(-0.57, 1.2, 1), y: new Spring(-0.82, 1.2, 1) };
let turned = 0;
/** Points the light where the settings say, turned by up to about 50 degrees towards the pointer. */
const aimLight = () => {
  const a = ((look().lightAngle - 90) / 180) * Math.PI + turned * (look().follow / 100) * 1.4;
  light.x.target = Math.cos(a);
  light.y.target = Math.sin(a);
};
/** A soft lens that swims after the pointer. */
const pointer = { x: new Spring(0, 3.2, 0.8), y: new Spring(0, 3.2, 0.8), k: new Spring(0, 1.6, 1) };
const track = (e: PointerEvent) => {
  const fresh = pointer.k.value < 0.02;
  for (const [s, v] of [[pointer.x, e.clientX], [pointer.y, e.clientY]] as const) fresh ? s.snap(v) : (s.target = v);
  pointer.k.target = calm.matches ? 0 : 1;
  if (e.pointerType === 'mouse') {
    turned = e.clientX / innerWidth - 0.5;
    if (scene === 'menu' && field) {
      const lane = field.laneAt(e.clientX, e.clientY);
      field.point(lane);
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
const letGo = (e: PointerEvent) => {
  if (e.pointerType !== 'mouse' || e.type === 'pointerleave') {
    pointer.k.target = 0;
    for (const b of bodies.values()) b.hoverLeave();
    if (e.type === 'pointerleave') field?.point(null);
  }
};
window.addEventListener('pointermove', track, { passive: true });
window.addEventListener('pointerdown', track, { passive: true });
window.addEventListener('pointerup', letGo);
window.addEventListener('pointercancel', letGo);
root.addEventListener('pointerleave', letGo);
// Phones that share their tilt without asking move the light like real glass would.
if (!('requestPermission' in (window.DeviceOrientationEvent ?? {}))) {
  window.addEventListener('deviceorientation', (e) => e.gamma !== null && (turned = clamp(e.gamma / 50, -0.7, 0.7)), { passive: true });
}

window.addEventListener(
  'wheel',
  (e) => {
    if (scene !== 'home' || !field || calm.matches) return;
    field.boost.value = clamp(field.boost.value + (e.deltaY + e.deltaX) * 0.012, -14, 14);
  },
  { passive: true },
);

// ------------------------------------------------------------------ frame

const pace = new Pace();
let last = 0;
let warm: (() => boolean)[] = [];

/** The drawing never gets bigger than this many pixels, whatever the screen. */
const MOST = 9e6;

function layout() {
  const w = innerWidth;
  const h = innerHeight;
  if (stage && field) {
    const o = look();
    const face = faceOf(o.font);
    field.angle = (o.angle * Math.PI) / 180;
    field.speed = o.speed;
    field.calm = calm.matches;
    stage.resize(w, h, Math.min(devicePixelRatio || 1, 2, Math.sqrt(MOST / (w * h))) * pace.ratio);
    field.resize(w, h, $('#dock').getBoundingClientRect().bottom + 12, {
      family: face.family,
      bold: face.weight,
      weight: o.weight,
      letters: o.letters / 100,
      gap: o.gap / 100,
      rows: o.rows,
      small: o.small / 100,
      grow: o.grow / 100,
      menuHeight: (o.menuHeight ?? 100) / 100,
      menuOuterHeight: (o.menuOuterHeight ?? 50) / 100,
      iconSize: (o.rowIconSize ?? 94) / 100,
      iconContrast: (o.rowIcons ?? 100) / 100,
    });
  }
  fitHero();
  for (const b of bodies.values()) b.measure();
  dock.measure(true);
}

/** Leaves out the least important parts of the first box until it fits below the buttons. */
function fitHero() {
  const { el } = hero;
  const room = innerHeight - $('#dock').getBoundingClientRect().bottom - 20;
  for (let step = 0; step <= 5; step++) {
    if (step) el.dataset.fit = String(step);
    else delete el.dataset.fit;
    if (el.offsetHeight <= room) return;
  }
}

/** Takes over new settings while the page keeps running, from the test page or the admin panel. */
function restyle(next: Look) {
  const before = look();
  content.look = next;
  for (const [key, value] of Object.entries(lookVars(next))) root.style.setProperty(key, value);
  const sceneKeys = ['white', 'black', 'rowDim', 'smallDim', 'menuOuterFade', 'menuOuterShade', 'menuOuterStyle', 'menuSpeed', 'sectionSpeed'] as const;
  if (sceneKeys.some((k) => before[k] !== next[k])) {
    scenes = buildScenes(content);
    field?.recolor(scene === 'home' ? scenes.home : scene === 'menu' ? scenes.menu : scenes.section[scene]);
  }
  layout();
  if (before.font !== next.font) loadFonts().then(() => (field?.strips.reset(), layout()));
}

function frame(now: number) {
  requestAnimationFrame(frame);
  const raw = (now - last) / 1000;
  last = now;
  const dt = clamp(raw, 0.0001, 1 / 24);

  const lanes = field?.update(dt) ?? [];
  aimLight();
  for (const p of [light.x, light.y, pointer.x, pointer.y, pointer.k]) p.step(dt);

  const o = look();
  for (const b of bodies.values()) b.step(dt, calm.matches, o.flex / 100);
  // What is pulled pushes the box next to it and the buttons above aside.
  const shown = boxes(scene);
  if (puller && shown.includes(puller)) for (const b of shown) if (b !== puller) puller.pushAside(b);
  for (const b of bodies.values()) b.paint();
  dock.update(dt, calm.matches, o.flex / 100, Math.max(0, ...shown.map((b) => b.into(dock.bottom))), (x, y, reach) => (field ? through(o, field.brightness(x, y, reach)) : 0));
  trackLinks();
  if (waiting) focusOn(waiting);

  if (stage && field) {
    const view: View = { look: o, box: hero.side, lane: field.big, time: calm.matches ? 0 : now / 1000, pointer: { x: pointer.x.value, y: pointer.y.value, k: pointer.k.value } };
    const glass: GlassDraw[] = [];
    for (const b of bodies.values()) if (b.visible) glass.push(b.shape(view));
    glass.push(dock.shape(view));
    stage.render(lanes, field.angle, field.backdrop, glass, [light.x.value, light.y.value]);
    if (!warm.length && !document.hidden && pace.tick(raw)) layout();
  }

  // Texts of the next scenes are drawn ahead, one per quiet frame.
  if (warm.length && !field?.busy && warm[0]()) warm.shift();
}

function preheat() {
  if (!field) return;
  const f = field;
  warm = [scenes.menu, ...SECTIONS.map((id) => scenes.section[id])].map((s) => () => f.prepare(s));
}

/** Opens a place without a new step in the history, because the buttons for it are outside this page. */
function jump(to: Route, how?: Turn) {
  if (to.scene !== 'menu' && location.pathname !== pathOf(to)) history.replaceState({}, '', pathOf(to) + location.search);
  enter(to, { how });
}

/** The admin panel and the test page send their draft here, so edits show up before they are saved. */
window.addEventListener('message', (e) => {
  if (!preview || e.origin !== location.origin || e.source !== window.parent) return;
  const { type, content: draft, look: settings, place, files } = e.data ?? {};
  if (type === 'look' && settings) return restyle(settings);
  if (type === 'go' && place) return jump(toRoute(place));
  if (type !== 'draft' || !draft) return;
  const to = toRoute(place ?? pathOf({ scene, item }));
  // Every edit draws the page again; the reader stays where they are, and nothing slides in again.
  const kept = isSection(scene) && to.scene === scene && to.item === item ? $$('.scroll', sectionEl(scene)).map((s) => s.scrollTop) : [];
  content = { ...draft, look: look() };
  restyle(draft.look);
  scenes = buildScenes(content);
  let html = renderApp(content);
  // Files that were just chosen may not be online yet, so the panel lends its own copy.
  for (const [url, copy] of Object.entries<string>(files ?? {})) if (copy.startsWith('blob:') || copy.startsWith('data:')) html = html.replaceAll(`"${url}"`, `"${copy}"`);
  app.innerHTML = html;
  bind();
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

/** Lane text is drawn into pictures, so its fonts have to be there first. */
function loadFonts() {
  const face = faceOf(look().font);
  const fonts = [document.fonts.load(`${face.weight} 40px "${face.family}"`, 'Ab'), document.fonts.load(`${look().weight} 40px "Lane Text"`, 'Ab')];
  return Promise.race([Promise.all(fonts), new Promise((r) => setTimeout(r, 2500))]);
}

async function start() {
  bind();
  if (stage) {
    await loadFonts();
    stage.onRestore = () => {
      field!.strips.reset();
      layout();
    };
  }
  const route = parse(location.pathname);
  if (history.state?.menu) history.replaceState({}, '', location.href);
  layout();
  enter(route, { how: 'cut' });
  layout();
  if (stage) {
    // First look: the lanes are there, then the glass condenses on top of them.
    if (!calm.matches && !preview) {
      for (const b of boxes(route.scene)) {
        b.snap(false);
        b.show(0.25);
      }
    }
  }
  $('.is-first')?.classList.remove('is-first');
  root.classList.add('is-ready');
  last = performance.now();
  requestAnimationFrame(frame);
  setTimeout(preheat, 700);
  document.fonts.ready.then(() => dock.measure(true));
  if (preview) window.parent.postMessage({ type: 'ready' }, location.origin);
}
start();
