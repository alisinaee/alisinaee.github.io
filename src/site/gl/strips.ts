import { ICONS } from './shaders';
import { ICON, MOST_ICONS, type Stage, type Strip } from './stage';

/** Cap height, as a part of the lane height. */
const CAPS = 0.656;
/** Text sits a touch above the middle, which leaves room for g, p and y. */
const LIFT = 0.03;
/** Space around a phrase and the size of the separator, in cap heights. */
const GAP = 0.42;
const DOT = 0.33;
/** Space between an app icon and its name, and how round the icon is, as a part of its size. */
const LEAD = 0.28;
const ROUND = 0.24;
/** Empty px around the picture of an icon, so its edge stays smooth. */
const AIR = 4;

export interface Type {
  /** css family; the fallback fonts cover scripts it does not have */
  family: string;
  weight: number;
  /** letter size within the lane, 1 is the usual one */
  size: number;
  /** space between phrases, 1 is the usual one */
  gap: number;
  /** size of the app icons in cap heights, 0 leaves them out */
  icon: number;
}

/** One phrase on a moving row, some with an app icon in front. */
export type LaneItem = string | { text: string; icon?: string };
export const itemText = (item: LaneItem) => (typeof item === 'string' ? item : item.text);
export const itemIcon = (item: LaneItem) => (typeof item === 'string' ? '' : item.icon ?? '');

export interface StripWish {
  items: LaneItem[];
  /** lane height in device pixels */
  px: number;
  /** lane angle, so separators stand upright on screen */
  angle: number;
  /** a title: shown a single time instead of repeating along the lane */
  once: boolean;
  type: Type;
}

export const keyOf = (w: StripWish) =>
  [
    w.px,
    w.angle.toFixed(2),
    w.once,
    w.type.family,
    w.type.weight,
    w.type.size.toFixed(2),
    w.type.gap.toFixed(2),
    w.type.icon.toFixed(2),
    ...w.items.map((x) => `${itemText(x)}\u0002${itemIcon(x)}`),
  ].join('\u0001');
const fontOf = (t: Type, em: number) => `${t.weight} ${em}px "${t.family}", "Lane Mona", system-ui, sans-serif`;

/**
 * Draws lane text once and keeps it on the GPU. Moving text then only means
 * moving texture coordinates, so a running lane costs nothing extra.
 */
export class StripCache {
  private map = new Map<string, Strip>();
  private canvas!: HTMLCanvasElement;
  private ctx!: CanvasRenderingContext2D;
  /** the app icons by address; their place in the list is their layer on the GPU */
  private icons = new Map<string, { layer: number; img: HTMLImageElement; ready: boolean; broken: boolean }>();
  private caps = new Map<string, number>();
  private bytes = 0;
  private frame = 0;
  /** called when rows have to be drawn again */
  onchange: (() => void) | null = null;

  constructor(private stage: Stage, private budget: number) {
    this.paper();
  }

  /** The canvas that texts are drawn on, before the GPU gets them. */
  private paper() {
    this.canvas = document.createElement('canvas');
    this.ctx = this.canvas.getContext('2d', { alpha: false })!;
  }

  /**
   * The layer an app icon has, or -1 without one. A row keeps the place for an icon that is
   * still on its way, so nothing moves and nothing is drawn again when it arrives.
   */
  private layer(url: string): number {
    if (!url) return -1;
    const known = this.icons.get(url);
    if (known) return known.broken ? -1 : known.layer;
    if (this.icons.size >= MOST_ICONS) return -1;
    const img = new Image();
    const icon = { layer: this.icons.size, img, ready: false, broken: false };
    this.icons.set(url, icon);
    this.place();
    img.decoding = 'async';
    img.onload = () => {
      icon.ready = true;
      this.put(icon);
    };
    img.onerror = () => {
      icon.broken = true;
      for (const [key, strip] of [...this.map]) if (key.includes(`\u0002${url}`)) this.drop(key, strip);
      this.onchange?.();
    };
    img.src = url;
    return icon.layer;
  }

  /** Every icon gets its place on the GPU before a row shows it. A larger set starts empty. */
  private place(again = false) {
    if (this.stage.lost) return;
    if (this.stage.makeRoom(this.icons.size) || again) for (const icon of this.icons.values()) if (icon.ready) this.put(icon);
  }

  /** Cuts an icon to a round square and hands it to the GPU. */
  private put({ layer, img }: { layer: number; img: HTMLImageElement }) {
    if (this.stage.lost) return;
    const c = document.createElement('canvas');
    c.width = c.height = ICON;
    const g = c.getContext('2d')!;
    const size = ICON - AIR * 2;
    g.beginPath();
    g.roundRect(AIR, AIR, size, size, size * ROUND);
    g.clip();
    const k = Math.max(size / img.naturalWidth, size / img.naturalHeight);
    g.imageSmoothingQuality = 'high';
    g.drawImage(img, (ICON - img.naturalWidth * k) / 2, (ICON - img.naturalHeight * k) / 2, img.naturalWidth * k, img.naturalHeight * k);
    this.stage.putIcon(layer, c);
  }

  private drop(key: string, strip: Strip) {
    this.stage.free(strip);
    this.map.delete(key);
    this.bytes -= strip.bytes;
  }

  /** Size of one em, relative to the lane height. Every font gets capitals of the same height. */
  private em(t: Type): number {
    const key = `${t.weight} ${t.family}`;
    let cap = this.caps.get(key);
    if (!cap) {
      this.ctx.font = fontOf(t, 200);
      cap = this.ctx.measureText('H').actualBoundingBoxAscent / 200 || 0.72;
      this.caps.set(key, cap);
    }
    return (CAPS * t.size) / cap;
  }

  /** Width of a phrase relative to the lane height. */
  measure(text: string, type: Type): number {
    this.ctx.font = fontOf(type, 100);
    return (this.ctx.measureText(text).width / 100) * this.em(type);
  }

  has(w: StripWish): boolean {
    return this.map.has(keyOf(w));
  }

  get(w: StripWish): Strip {
    const key = keyOf(w);
    let strip = this.map.get(key);
    if (!strip) {
      strip = this.stage.upload(this.draw(w), key);
      this.map.set(key, strip);
      this.bytes += strip.bytes;
    }
    strip.used = this.frame;
    return strip;
  }

  /** Called once per frame with the strips on screen. Lets go of the oldest others when there are too many. */
  tick(used: Strip[]) {
    this.frame++;
    for (const s of used) s.used = this.frame;
    if (this.bytes <= this.budget) return;
    for (const [key, strip] of [...this.map].sort((a, b) => a[1].used - b[1].used)) {
      if (this.bytes <= this.budget || strip.used === this.frame) break;
      this.drop(key, strip);
    }
  }

  /** Forgets everything: after the GPU has lost it, or when a font has just arrived. */
  reset() {
    for (const s of this.map.values()) this.stage.free(s);
    this.map.clear();
    this.caps.clear();
    this.bytes = 0;
    // What takes the graphics away takes this canvas too, and then every new text would be blank.
    this.paper();
    this.place(true);
  }

  private draw({ items, px, angle, once, type }: StripWish) {
    if (this.ctx.isContextLost?.()) this.paper();
    const { ctx, canvas } = this;
    let em = px * this.em(type);
    let cap = px * CAPS * type.size;
    ctx.font = fontOf(type, em);
    let widths = items.map((t) => ctx.measureText(itemText(t)).width);
    const layers = items.map((t, i) => (type.icon > 0 && i < ICONS ? this.layer(itemIcon(t)) : -1));
    const lead = layers.map((n) => (n < 0 ? 0 : type.icon + LEAD));
    const gap = GAP * type.gap;
    const extra = once ? GAP * 2 : gap * 2 + DOT;
    let total = widths.reduce((a, w, i) => a + w + cap * (extra + lead[i]), 0);

    // Very long lanes are drawn a little smaller instead of being cut.
    const fit = Math.min(1, this.stage.maxTexture / total);
    em *= fit;
    cap *= fit;
    total *= fit;
    widths = widths.map((w) => w * fit);
    const h = Math.round(px * fit);
    canvas.width = Math.max(2, Math.round(total));
    canvas.height = h;

    ctx.fillStyle = '#000';
    ctx.fillRect(0, 0, canvas.width, h);
    ctx.fillStyle = '#fff';
    ctx.font = fontOf(type, em);
    ctx.textBaseline = 'alphabetic';
    ctx.scale(canvas.width / total, 1);
    const middle = h * (0.5 - LIFT);

    // The strip repeats in the middle of a gap, where there is nothing to cut through.
    const start = cap * (once ? GAP : gap / 2);
    let x = start;
    const starts: [number, number][] = [];
    const spans: Strip['spans'] = [];
    const air = (cap * type.icon * AIR) / (ICON - AIR * 2);
    items.forEach((item, i) => {
      if (layers[i] >= 0) starts.push([(x - air) / total, layers[i]]);
      spans.push([x / total, (x + cap * lead[i] + widths[i]) / total]);
      x += cap * lead[i];
      ctx.fillText(itemText(item), x, middle + cap / 2);
      x += widths[i];
      if (!once) this.tile(x + cap * (gap + DOT / 2), middle, cap * DOT, -angle);
      x += cap * extra;
    });
    // The air around a picture is part of it, so it is laid out a little larger.
    const size = (cap * type.icon * ICON) / (ICON - AIR * 2);
    const icons: Strip['icons'] = starts.length
      ? {
          // Places that are not used lie outside of the text.
          at: Float32Array.from({ length: ICONS * 2 }, (_, i) => starts[i >> 1]?.[i % 2] ?? 9),
          box: [size / total, (middle - size / 2) / h, size / h],
        }
      : null;
    return { canvas, icons, spans, mid: (start + (widths[0] + cap * lead[0]) / 2) / total };
  }

  /** Separator: an app-icon shape that stands upright on screen while the lane is tilted. */
  private tile(cx: number, cy: number, size: number, angle: number) {
    const { ctx } = this;
    ctx.save();
    ctx.translate(cx, cy);
    ctx.rotate(angle);
    ctx.beginPath();
    ctx.roundRect(-size / 2, -size / 2, size, size, size * 0.3);
    ctx.fill();
    ctx.restore();
  }
}
