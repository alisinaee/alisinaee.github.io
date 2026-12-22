import { clamp, Spring } from './gl/spring';
import type { GlassDraw } from './gl/stage';
import { flexTo, lens, type View } from './glass';
import { band, unband, type Grip } from './pull';

export type BarName = 'home' | 'menu' | 'simple' | 'pdf';

/** How far the bar can be pulled at most, in px. */
const REACH = 110;

interface Item {
  name: BarName;
  el: HTMLElement;
  /** its middle and width, from the left edge of the bar */
  mid: number;
  w: number;
  /** on a bright background, where its text turns dark */
  bright: boolean;
}

/** The bar at the top: one piece of glass with all buttons on it, and a light spot that slides under them. */
export class Bar implements Grip {
  readonly slop = 18;
  private bar: HTMLElement;
  private items: Item[];
  private spot = document.createElement('span');
  private box = { x: 0, y: 0, w: 1, h: 54 };
  private radius = 27;
  private shown = new Spring(0, 1.8, 1);
  private x = new Spring(0, 2, 0.5);
  private y = new Spring(0, 2, 0.5);
  private sx = new Spring(1, 3, 0.5);
  private sy = new Spring(1, 3, 0.5);
  private glow = new Spring(0, 2.6, 1);
  private squeeze = new Spring(0, 3, 0.5);
  private pointer = { x: 0, y: 0 };
  private held = false;
  private painted = '';
  /** the button of this place, and the one under the pointer */
  private current: BarName | null = null;
  private over: Item | null = null;

  constructor(root: HTMLElement) {
    this.bar = root.querySelector<HTMLElement>('.bar')!;
    this.items = [...root.querySelectorAll<HTMLElement>('[data-dock]')].map((el) => ({ name: el.dataset.dock as BarName, el, mid: 0, w: 1, bright: false }));
    this.spot.className = 'bar-spot';
    this.bar.prepend(this.spot);
    const light = (e: PointerEvent) => {
      if (this.held || e.pointerType !== 'mouse') return;
      this.pointer = { x: e.clientX, y: e.clientY };
      this.glow.target = 0.55;
      const over = this.items.find((i) => i.el.contains(e.target as Node)) ?? null;
      if (over === this.over) return;
      this.over = over;
      this.light();
    };
    this.bar.addEventListener('pointerenter', light);
    this.bar.addEventListener('pointermove', light);
    this.bar.addEventListener('pointerleave', () => {
      if (!this.held) this.glow.target = 0;
      this.over = null;
      this.light();
    });
  }

  button(name: BarName) {
    return this.items.find((i) => i.name === name)!.el;
  }

  /** Where the bar ends, from the top of the screen. */
  get bottom() {
    return this.box.y + this.box.h;
  }

  /** Marks the button of the place that is open. */
  mark(name: BarName | null) {
    this.current = name;
    this.light();
  }

  /** Sends the light spot under the button that is pointed at, or back to the one of this place. */
  private light() {
    const item = this.over ?? this.items.find((i) => i.name === this.current);
    const on = this.spot.classList.contains('is-on');
    if (item) {
      // Without a place to come from it only fades in.
      if (!on) this.spot.style.transition = 'none';
      this.spot.style.width = `${item.w}px`;
      this.spot.style.transform = `translateX(${item.mid - item.w / 2}px)`;
      if (!on) {
        void this.spot.offsetWidth;
        this.spot.style.transition = '';
      }
      this.spot.classList.toggle('is-dark', item.bright);
    }
    this.spot.classList.toggle('is-on', Boolean(item));
  }

  measure() {
    const old = this.bar.style.transform;
    this.bar.style.transform = 'none';
    const r = this.bar.getBoundingClientRect();
    this.bar.style.transform = old;
    this.box = { x: r.left, y: r.top, w: r.width, h: r.height };
    this.radius = parseFloat(getComputedStyle(this.bar).borderTopLeftRadius) || 0;
    for (const i of this.items) {
      i.w = i.el.offsetWidth;
      i.mid = i.el.offsetLeft + i.w / 2;
    }
    this.shown.target = 1;
    this.light();
  }

  // ----------------------------------------------------------------- pulling

  get offset() {
    return { x: unband(this.x.value, REACH), y: unband(this.y.value, REACH) };
  }

  press(x: number, y: number) {
    this.held = true;
    this.pointer = { x, y };
    this.squeeze.target = 1;
    this.glow.target = 1;
  }

  pull(dx: number, dy: number) {
    this.x.to(band(dx, REACH), 6, 0.7);
    this.y.to(band(dy, REACH), 6, 0.7);
  }

  drop() {
    this.held = false;
    this.squeeze.target = 0;
    this.glow.target = 0;
    this.x.to(0, 2.2, 0.34);
    this.y.to(0, 2.2, 0.34);
  }

  /**
   * @param give how far it stretches when it is pulled, 1 is the usual setting
   * @param push how far a box is pressed into it from below, in px
   * @param brightness how bright the glass looks around a screen point, 0 to 1
   */
  update(dt: number, calm: boolean, give: number, push: number, brightness: (x: number, y: number, reach: number) => number) {
    this.shown.step(dt);
    this.glow.step(dt);
    const pushed = push > 0 && !this.held;
    if (pushed) {
      this.sx.target = 1.03;
      this.sy.target = 0.88;
      // It is long and flat, so up and down it would stretch too much for its height.
    } else flexTo(this.x, this.y, this.sx, this.sy, this.box.w, this.box.w * 0.5, give);
    for (const s of [this.x, this.y, this.squeeze]) calm ? s.snap(0) : s.step(dt);
    for (const s of [this.sx, this.sy]) calm ? s.snap(1) : s.step(dt);
    if (pushed && !calm && this.y.value > -push) {
      this.y.value = -push;
      this.y.velocity = 0;
    }
    const s = 1 + this.squeeze.value * 0.025;
    const next = `translate(${this.x.value.toFixed(2)}px,${this.y.value.toFixed(2)}px) scale(${(s * this.sx.value).toFixed(4)},${(s * this.sy.value).toFixed(4)})`;
    if (next !== this.painted) {
      this.painted = next;
      this.bar.style.transform = next === 'translate(0.00px,0.00px) scale(1.0000,1.0000)' ? '' : next;
    }
    for (const i of this.items) {
      const level = brightness(this.box.x + i.mid + this.x.value, this.box.y + this.box.h / 2 + this.y.value, i.w * 0.4);
      // Two limits, so the text does not flicker between dark and light.
      if (i.bright ? level < 0.55 : level > 0.66) {
        i.bright = !i.bright;
        i.el.classList.toggle('is-bright', i.bright);
        if (i === (this.over ?? this.items.find((x) => x.name === this.current))) this.spot.classList.toggle('is-dark', i.bright);
      }
    }
  }

  shape(view: View): GlassDraw {
    const { x, y, w, h } = this.box;
    const s = 1 + this.squeeze.value * 0.025;
    const sw = w * s * this.sx.value;
    const sh = h * s * this.sy.value;
    return {
      ...lens(view, h, h, clamp(this.shown.value, 0, 1)),
      shapes: [{ x: x + w / 2 + this.x.value - sw / 2, y: y + h / 2 + this.y.value - sh / 2, w: sw, h: sh, radius: Math.min(this.radius * s, sw / 2, sh / 2), corner: view.look.corner }],
      merge: 1,
      glow: { x: this.pointer.x, y: this.pointer.y, r: 84, k: this.glow.value * 0.4 },
    };
  }
}
