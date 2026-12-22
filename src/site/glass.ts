import type { Look } from '../shared/look.js';
import { clamp, lerp, smooth, Spring } from './gl/spring';
import type { GlassDraw, Lens } from './gl/stage';
import { band, unband, type Grip } from './pull';

/** What every piece of glass has in common in one frame. */
export interface View {
  look: Look;
  /** shorter side of the first box in px. The settings are tuned on it, and all boxes follow it. */
  box: number;
  /** height of a big lane in px: larger letters need a wider blur */
  lane: number;
  /** seconds, for the waves */
  time: number;
  /** where the pointer is, and how present it is from 0 to 1 */
  pointer: { x: number; y: number; k: number };
}

/** The settings are made for a box of this size, on lanes of this height. */
const BOX = 420;
const LANE = 148;

/**
 * Turns the settings into what one piece of glass does. All boxes are equally thick, so
 * they bend light and throw shadows alike. A button is a thinner piece of the same glass.
 * @param size what its thickness goes by, in px
 * @param room its own shorter side: the edge never takes more than half of it
 * @param k how far it has appeared, 0 to 1. Glass comes and goes by its lens, not only by fading.
 * @param flex above 1 while it stretches
 */
export function lens({ look, lane, time, pointer }: View, size: number, room: number, k: number, flex = 1): Lens & { alpha: number } {
  const s = clamp((size / BOX) ** 0.6, 0.3, 1.2);
  const soft = clamp(lane / LANE, 0.5, 1.6) * smooth(k * 2.4);
  const come = lerp(0.15, 1, k);
  return {
    alpha: smooth(k),
    warp: [1 / lerp(1, look.zoom, k), (look.bulge / 100) * come, look.dome, (look.twist / 180) * Math.PI * k],
    wave: [look.wave * s * come * flex, (Math.PI * 2) / (look.waveSize * s), time * look.waveSpeed],
    touch: [pointer.x, pointer.y, 130 * s, (look.touch / 100) * pointer.k * k * 0.7],
    edge: [Math.min(look.edge * s, room * 0.48), look.bend * s * come * flex, look.curve, (look.reflect / 100) * k],
    blur: [look.blur * soft, look.rimBlur * soft, look.clear * s],
    body: [lerp(1, look.contrast / 100, k), (look.tint / 100) * k, look.split * 0.0008],
    light: [lerp(9, 0.7, look.spread / 100), look.far / 100],
    rim: [look.rim / 100, look.rimWidth, look.gloss / 100, look.inner / 100],
    shadow: [look.shadowY * s, Math.max(1, look.shadowSize * s), look.shadow / 100, (look.shadow / 100) * 0.45],
  };
}

/** How bright a background of this brightness is behind the glass, both 0 to 1. */
export const through = (look: Look, level: number) => lerp(clamp(0.5 + ((level - 0.5) * look.contrast) / 100, 0, 1), look.tint < 0 ? 0 : 1, Math.abs(look.tint) / 100);

/**
 * How much longer something gets along one axis: it stays stretched for as long as it is
 * pulled away from its place, and speed stretches it further.
 * @param give the setting, 1 is the usual one
 */
const stretch = (s: Spring, size: number, give: number) => Math.min(Math.hypot((Math.abs(s.value) * 0.27) / size, Math.min(Math.abs(s.velocity) / 9000, 0.13)) * give, 0.45);

/** Sends the size of something that is pulled to where its position asks for. What gets longer gets thinner. */
export function flexTo(x: Spring, y: Spring, sx: Spring, sy: Spring, w: number, h: number, give: number) {
  // Pulled at an angle, each side only takes its share, so it gets longer and not just bigger.
  const mx = (Math.abs(x.value) + Math.abs(x.velocity) * 0.03) ** 2;
  const my = (Math.abs(y.value) + Math.abs(y.velocity) * 0.03) ** 2;
  const all = mx + my || 1;
  const ax = (stretch(x, w, give) * mx) / all;
  const ay = (stretch(y, h, give) * my) / all;
  sx.target = 1 + ax - ay * 0.6;
  sy.target = 1 + ay - ax * 0.6;
}

/** How far a box can be pulled at most, in px. */
const REACH = 520;

/**
 * One slab of glass tied to an element. The element holds the text, the canvas
 * draws the slab, and both read the same springs in the same frame.
 */
export class GlassBody implements Grip {
  readonly slop = 6;
  readonly on = new Spring(0, 1.7, 1);
  readonly x = new Spring(0, 2, 0.62);
  readonly y = new Spring(0, 2, 0.62);
  readonly sx = new Spring(1, 2.3, 0.58);
  readonly sy = new Spring(1, 2.3, 0.58);
  readonly glow = new Spring(0, 2.4, 1);
  private box = { x: 0, y: 0, w: 0, h: 0 };
  private hold = 0;
  private wanted = 0;
  private pointer = { x: 0, y: 0 };
  private radius = 44;
  private painted = '';
  /** another box was pressed into it in the last frame */
  private pressed = false;

  constructor(readonly el: HTMLElement) {}

  /** Reads the resting position from the page, ignoring any running motion. */
  measure() {
    const old = this.el.style.transform;
    this.el.style.transform = 'none';
    const r = this.el.getBoundingClientRect();
    this.el.style.transform = old;
    this.box = { x: r.left, y: r.top, w: r.width, h: r.height };
    this.radius = parseFloat(getComputedStyle(this.el).borderTopLeftRadius) || 0;
  }

  /** its shorter side in px */
  get side() {
    return Math.min(this.box.w, this.box.h);
  }

  show(delay = 0) {
    this.wanted = 1;
    this.hold = delay;
    if (this.on.value < 0.02) {
      this.sx.snap(0.86);
      this.sy.snap(0.9);
      this.y.snap(10);
    }
  }

  hide() {
    this.wanted = 0;
    this.hold = 0;
    this.on.to(0, 2.6, 1);
    this.sx.target = 1.05;
    this.sy.target = 1.05;
    this.glow.target = 0;
    this.x.target = 0;
    this.y.target = 0;
  }

  snap(on: boolean) {
    this.wanted = on ? 1 : 0;
    this.hold = 0;
    this.on.snap(this.wanted);
    for (const s of [this.sx, this.sy]) s.snap(1);
    for (const s of [this.x, this.y, this.glow]) s.snap(0);
  }

  /** A short squeeze, like a drop that was tapped. */
  nudge(amount = 0.02) {
    this.sx.velocity -= amount * 14;
    this.sy.velocity += amount * 9;
  }

  get visible() {
    return this.on.value > 0.004;
  }

  // ----------------------------------------------------------------- pulling

  get offset() {
    return { x: unband(this.x.value, REACH), y: unband(this.y.value, REACH) };
  }

  press(x: number, y: number) {
    this.pointer = { x, y };
    this.glow.target = 1;
  }

  pull(dx: number, dy: number) {
    this.x.to(band(dx, REACH), 5, 0.75);
    this.y.to(band(dy, REACH), 5, 0.75);
  }

  drop() {
    this.glow.target = 0;
    this.x.to(0, 1.7, 0.42);
    this.y.to(0, 1.7, 0.42);
  }

  /** While it is pulled into its neighbour, the neighbour gives way: both are soft, and they never overlap. */
  pushAside(other: GlassBody) {
    const a = this.box;
    const b = other.box;
    const side = b.x > a.x ? 1 : -1;
    const gap = Math.abs(b.x + b.w / 2 - a.x - a.w / 2) - (a.w + b.w) / 2;
    // How far this one reaches into the place where the other one rests.
    const depth = this.x.value * side + (a.w * (this.sx.value - 1)) / 2 - gap + Math.min(gap, 8);
    other.pressed = depth > 0;
    // Pressed, it gets narrower, so its far side moves only half as much. If not, it may
    // swing towards this one, but no further than up to it.
    const way = Math.max(other.x.value * side, depth > 0 ? depth * 0.75 : depth);
    if (way !== other.x.value * side) {
      other.x.value = way * side;
      other.x.velocity = 0;
    }
    const widest = 1 + (2 * (way - depth)) / b.w;
    const wide = depth > 0 ? Math.min(widest, 1 - (depth * 0.5) / b.w) : widest;
    if (other.sx.value > wide) {
      other.sx.value = wide;
      other.sx.velocity = 0;
    }
  }

  /** How far its lower edge is pressed into what lies below it, from this height on. */
  into(top: number) {
    const { y, h } = this.box;
    return this.y.value + (h * (this.sy.value - 1)) / 2 - Math.max(0, top - y - h - 8);
  }

  // ------------------------------------------------------------------- frame

  /** @param give how far it stretches when it is pulled, 1 is the usual setting */
  step(dt: number, calm: boolean, give: number) {
    if (this.wanted && this.on.target !== 1) {
      if (this.hold > 0) this.hold -= dt;
      else {
        this.on.to(1, 1.55, 1);
        this.sx.target = 1;
        this.sy.target = 1;
        this.y.target = 0;
      }
    }
    if (this.on.target === 1 && this.on.value > 0.9) {
      if (this.pressed) {
        this.sx.target = 1;
        this.sy.target = 1 + (1 - this.sx.value) * 0.4;
      } else flexTo(this.x, this.y, this.sx, this.sy, this.box.w, this.box.h, give);
    }
    this.pressed = false;
    for (const s of [this.on, this.x, this.y, this.sx, this.sy, this.glow]) s.step(dt);
    if (calm) {
      for (const s of [this.x, this.y]) s.snap(0);
      for (const s of [this.sx, this.sy]) s.snap(1);
    }
  }

  /** Puts the element where the springs are. */
  paint() {
    const o = smooth((this.on.value - 0.4) / 0.6);
    const still = this.x.value === 0 && this.y.value === 0 && this.sx.value === 1 && this.sy.value === 1;
    const next = `${this.visible ? o.toFixed(3) : '0'}|${still ? 'none' : `translate(${this.x.value.toFixed(2)}px,${this.y.value.toFixed(2)}px) scale(${this.sx.value.toFixed(4)},${this.sy.value.toFixed(4)})`}`;
    if (next === this.painted) return;
    this.painted = next;
    const [opacity, transform] = next.split('|');
    this.el.style.opacity = opacity;
    this.el.style.visibility = this.visible ? 'visible' : 'hidden';
    this.el.style.transform = transform === 'none' ? '' : transform;
  }

  shape(view: View): GlassDraw {
    const { x, y, w, h } = this.box;
    const sw = w * this.sx.value;
    const sh = h * this.sy.value;
    const flex = 1 + clamp(Math.abs(this.sx.velocity) * 0.25, 0, 0.5);
    return {
      ...lens(view, view.box, this.side, clamp(this.on.value, 0, 1), flex),
      shapes: [
        {
          x: x + this.x.value + (w - sw) / 2,
          y: y + this.y.value + (h - sh) / 2,
          w: sw,
          h: sh,
          radius: this.radius * Math.min(this.sx.value, this.sy.value),
          corner: view.look.corner,
        },
      ],
      merge: 1,
      glow: { x: this.pointer.x, y: this.pointer.y, r: Math.max(w, h) * 0.55, k: this.glow.value * 0.2 },
    };
  }
}
