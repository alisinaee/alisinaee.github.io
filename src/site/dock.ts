import { clamp, Spring } from './gl/spring';
import type { GlassDraw, GlassShape } from './gl/stage';
import { flexTo, lens, type View } from './glass';
import { band, unband, type Grip } from './pull';

type Name = 'home' | 'menu';

interface Drop {
  name: Name;
  el: HTMLButtonElement;
  on: Spring;
  x: Spring;
  w: Spring;
  press: Spring;
  /** how far it is pulled from its place, and how much it stretches */
  dx: Spring;
  dy: Spring;
  sx: Spring;
  sy: Spring;
  natural: number;
  /** on a bright background, where its text turns dark */
  bright: boolean;
}

const GAP = 10;
/** How far a button can be pulled at most, in px. */
const REACH = 90;

/**
 * The control bar at the top. Its buttons are drops of the same liquid: a new
 * one swells out of its neighbour and pinches off, a leaving one is pulled back in.
 */
export class Dock {
  private drops: Drop[];
  private height = 54;
  /** where the bar starts and ends, from the top of the screen */
  top = 0;
  bottom = 0;
  private width = 0;
  private radius = 27;
  private shown = new Spring(0, 1.8, 1);
  private glow = new Spring(0, 2.6, 1);
  private pointer = { x: 0, y: 0 };
  private held: Drop | null = null;
  private open: Record<Name, boolean> = { home: false, menu: true };
  private paint = new Map<HTMLElement, string>();

  constructor(private root: HTMLElement) {
    this.drops = (['home', 'menu'] as const).map((name) => ({
      name,
      el: root.querySelector<HTMLButtonElement>(`[data-dock="${name}"]`)!,
      on: new Spring(name === 'home' ? 0 : 1, 1.7, 0.86),
      x: new Spring(0, 1.7, 0.7),
      w: new Spring(54, 1.8, 0.7),
      press: new Spring(0, 3, 0.5),
      dx: new Spring(0, 2, 0.5),
      dy: new Spring(0, 2, 0.5),
      sx: new Spring(1, 3, 0.5),
      sy: new Spring(1, 3, 0.5),
      natural: 54,
      bright: false,
    }));
    for (const d of this.drops) {
      const light = (k: number) => (e: PointerEvent) => {
        if (this.held || e.pointerType !== 'mouse') return;
        this.pointer = { x: e.clientX, y: e.clientY };
        this.glow.target = k;
      };
      d.el.addEventListener('pointerenter', light(0.55));
      d.el.addEventListener('pointermove', light(0.55));
      d.el.addEventListener('pointerleave', light(0));
    }
  }

  button(name: Name) {
    return this.drops.find((d) => d.name === name)!.el;
  }

  /** One of the buttons, as something to pull. */
  grip(el: HTMLElement): Grip | null {
    const d = this.drops.find((x) => x.el === el);
    if (!d) return null;
    return {
      slop: 18,
      offset: { x: unband(d.dx.value, REACH), y: unband(d.dy.value, REACH) },
      press: (x, y) => {
        this.held = d;
        this.pointer = { x, y };
        d.press.target = 1;
        this.glow.target = 1;
      },
      pull: (dx, dy) => {
        d.dx.to(band(dx, REACH), 6, 0.7);
        d.dy.to(band(dy, REACH), 6, 0.7);
      },
      drop: () => {
        this.held = null;
        d.press.target = 0;
        this.glow.target = 0;
        d.dx.to(0, 2.2, 0.34);
        d.dy.to(0, 2.2, 0.34);
      },
    };
  }

  /** Chooses which buttons exist, then lets them flow to their places. */
  set(open: Partial<Record<Name, boolean>>, instant = false) {
    Object.assign(this.open, open);
    this.shown.target = 1;
    this.arrange(instant);
  }

  measure(instant = false) {
    const box = this.root.getBoundingClientRect();
    this.height = box.height;
    this.top = box.top;
    this.bottom = box.bottom;
    this.width = box.width;
    this.radius = parseFloat(getComputedStyle(this.drops[0].el).borderTopLeftRadius) || 0;
    this.arrange(instant);
  }

  private arrange(instant: boolean) {
    for (const d of this.drops) {
      if (d.name === 'menu') {
        // Its text is measured without the stretch it may have right now.
        const scale = d.el.getBoundingClientRect().width / (d.el.offsetWidth || 1) || 1;
        const inner = [...d.el.children].reduce((w, c) => w + c.getBoundingClientRect().width / scale, 0);
        d.natural = Math.max(this.height, inner + 8 + 42);
      } else d.natural = this.height;
    }
    const live = this.drops.filter((d) => this.open[d.name]);
    const total = live.reduce((w, d) => w + d.natural, 0) + GAP * (live.length - 1);
    let x = -total / 2;
    const at = new Map<Name, number>();
    for (const d of live) {
      at.set(d.name, x + d.natural / 2);
      x += d.natural + GAP;
    }
    const menu = at.get('menu') ?? 0;
    for (const d of this.drops) {
      const on = this.open[d.name];
      const tx = at.get(d.name) ?? menu;
      const tw = on ? d.natural : this.height * 0.7;
      if (instant) {
        d.on.snap(on ? 1 : 0);
        d.x.snap(tx);
        d.w.snap(tw);
      } else {
        // A drop is born where its neighbour is.
        if (on && d.on.value < 0.02) d.x.snap(menu);
        d.on.target = on ? 1 : 0;
        d.x.target = tx;
        d.w.target = tw;
      }
      d.el.inert = !on;
    }
  }

  /**
   * @param give how far a button stretches when it is pulled, 1 is the usual setting
   * @param push how far a box is pressed into the bar from below, in px
   * @param brightness how bright the glass looks around a screen point, 0 to 1
   */
  update(dt: number, calm: boolean, give: number, push: number, brightness: (x: number, y: number, reach: number) => number) {
    this.shown.step(dt);
    this.glow.step(dt);
    for (const d of this.drops) {
      const pushed = push > 0 && d !== this.held;
      if (pushed) {
        d.sx.target = 1.08;
        d.sy.target = 0.88;
      } else flexTo(d.dx, d.dy, d.sx, d.sy, d.w.value, this.height, give);
      for (const s of [d.on, d.x, d.w, d.press]) calm ? s.snap(s.target) : s.step(dt);
      for (const s of [d.dx, d.dy]) calm ? s.snap(0) : s.step(dt);
      for (const s of [d.sx, d.sy]) calm ? s.snap(1) : s.step(dt);
      if (pushed && !calm && d.dy.value > -push) {
        d.dy.value = -push;
        d.dy.velocity = 0;
      }
      const s = 1 + d.press.value * 0.07;
      const left = this.width / 2 + d.x.value + d.dx.value - d.w.value / 2;
      const css = `${d.w.value.toFixed(2)}|${clamp((d.on.value - 0.45) / 0.55, 0, 1).toFixed(3)}|translate(${left.toFixed(2)}px,${d.dy.value.toFixed(2)}px) scale(${(s * d.sx.value).toFixed(4)},${(s * d.sy.value).toFixed(4)})`;
      if (this.paint.get(d.el) !== css) {
        this.paint.set(d.el, css);
        const [w, o, t] = css.split('|');
        d.el.style.width = `${w}px`;
        d.el.style.opacity = o;
        d.el.style.transform = t;
      }
      const level = brightness(this.width / 2 + d.x.value + d.dx.value, this.top + this.height / 2 + d.dy.value, d.w.value * 0.4);
      // Two limits, so the text does not flicker between dark and light.
      if (d.bright ? level < 0.55 : level > 0.66) {
        d.bright = !d.bright;
        d.el.classList.toggle('is-bright', d.bright);
      }
    }
  }

  shape(view: View): GlassDraw {
    const h = this.height;
    const shapes: GlassShape[] = [];
    let near = false;
    for (const d of this.drops) {
      const k = clamp(d.on.value, 0, 1.2);
      if (k < 0.03) continue;
      const s = (0.55 + 0.45 * k) * (1 + d.press.value * 0.07);
      const w = d.w.value * s * d.sx.value;
      const hh = h * s * d.sy.value;
      shapes.push({
        x: this.width / 2 + d.x.value + d.dx.value - w / 2,
        y: this.top + h / 2 + d.dy.value - hh / 2,
        w,
        h: hh,
        radius: Math.min(this.radius * s, w / 2, hh / 2),
        corner: view.look.corner,
      });
      if (k < 0.995 || Math.abs(d.x.velocity) > 6 || Math.hypot(d.dx.value, d.dy.value) > 2) near = true;
    }
    return {
      ...lens(view, h, h, clamp(this.shown.value, 0, 1)),
      shapes,
      merge: near ? 22 : 12,
      glow: { x: this.pointer.x, y: this.pointer.y, r: 74, k: this.glow.value * 0.4 },
    };
  }
}
