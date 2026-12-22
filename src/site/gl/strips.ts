import type { Stage, Strip } from './stage';

/** Cap height, as a part of the lane height. */
const CAPS = 0.656;
/** Text sits a touch above the middle, which leaves room for g, p and y. */
const LIFT = 0.03;
/** Space around a phrase and the size of the separator, in cap heights. */
const GAP = 0.42;
const DOT = 0.33;

export interface Type {
  /** css family; the fallback fonts cover scripts it does not have */
  family: string;
  weight: number;
  /** letter size within the lane, 1 is the usual one */
  size: number;
  /** space between phrases, 1 is the usual one */
  gap: number;
  /** icon size relative to cap height (0 hides icons) */
  iconSize?: number;
  /** monochrome icon contrast multiplier */
  iconContrast?: number;
}

/** One phrase on a moving row, with an optional icon URL. */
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
    (w.type.iconSize ?? 0.94).toFixed(2),
    (w.type.iconContrast ?? 1.15).toFixed(2),
    ...w.items.map((x) => `${itemText(x)}\u0002${itemIcon(x)}`),
  ].join('\u0001');
const fontOf = (t: Type, em: number) => `${t.weight} ${em}px "${t.family}", "Lane Text", system-ui, sans-serif`;

/**
 * Draws lane text once and keeps it on the GPU. Moving text then only means
 * moving texture coordinates, so a running lane costs nothing extra.
 */
export class StripCache {
  private map = new Map<string, Strip>();
  private canvas = document.createElement('canvas');
  private ctx = this.canvas.getContext('2d', { alpha: false })!;
  private iconCanvas = document.createElement('canvas');
  private iconCtx = this.iconCanvas.getContext('2d', { willReadFrequently: true })!;
  private icons = new Map<string, HTMLImageElement | 'loading' | 'error'>();
  private caps = new Map<string, number>();
  private bytes = 0;
  private frame = 0;
  onIconLoad: (() => void) | null = null;

  constructor(private stage: Stage, private budget: number) {}

  private loadIcon(url: string): HTMLImageElement | null {
    const cached = this.icons.get(url);
    if (cached instanceof HTMLImageElement) return cached;
    if (cached) return null;
    this.icons.set(url, 'loading');
    const img = new Image();
    img.decoding = 'async';
    img.onload = () => {
      this.icons.set(url, img);
      for (const [key, strip] of [...this.map]) {
        if (!key.includes(`\u0002${url}`)) continue;
        this.stage.free(strip);
        this.map.delete(key);
        this.bytes -= strip.bytes;
      }
      this.onIconLoad?.();
    };
    img.onerror = () => {
      this.icons.set(url, 'error');
    };
    img.src = url;
    return null;
  }

  /** Converts a loaded logo/icon into a monochrome RG bitmap (R = luminance, G = icon mask). */
  private monoIcon(img: HTMLImageElement, size: number, contrast = 1.15) {
    const px = Math.max(8, Math.round(size));
    const c = this.iconCanvas;
    const g = this.iconCtx;
    c.width = px;
    c.height = px;
    g.fillStyle = '#f2f2f2';
    g.fillRect(0, 0, px, px);
    const ratio = Math.min(img.naturalWidth / px, img.naturalHeight / px) || 1;
    const sw = px * ratio;
    const sh = px * ratio;
    const sx = (img.naturalWidth - sw) / 2;
    const sy = (img.naturalHeight - sh) / 2;
    g.drawImage(img, sx, sy, sw, sh, 0, 0, px, px);
    const image = g.getImageData(0, 0, px, px);
    const d = image.data;
    for (let i = 0; i < d.length; i += 4) {
      const l = 0.299 * d[i] + 0.587 * d[i + 1] + 0.114 * d[i + 2];
      const out = Math.min(255, Math.max(0, (l - 128) * contrast + 128));
      d[i] = out;
      d[i + 1] = 255;
      d[i + 2] = 0;
      d[i + 3] = 255;
    }
    g.putImageData(image, 0, 0);
    return c;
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
      this.stage.free(strip);
      this.map.delete(key);
      this.bytes -= strip.bytes;
    }
  }

  /** Forgets everything: after the GPU has lost it, or when a font has just arrived. */
  reset() {
    for (const s of this.map.values()) this.stage.free(s);
    this.map.clear();
    this.caps.clear();
    this.bytes = 0;
  }

  private draw({ items, px, angle, once, type }: StripWish) {
    const { ctx, canvas } = this;
    let em = px * this.em(type);
    let cap = px * CAPS * type.size;
    ctx.font = fontOf(type, em);
    let widths = items.map((t) => ctx.measureText(itemText(t)).width);
    const iconScale = type.iconSize ?? 0.94;
    const iconContrast = type.iconContrast ?? 1.15;
    const loaded = items.map((t) => {
      if (iconScale <= 0) return null;
      const url = itemIcon(t);
      return url ? this.loadIcon(url) : null;
    });
    const iconUnit = loaded.map((img) => (img ? iconScale + 0.28 : 0));
    const gap = GAP * type.gap;
    const extra = once ? GAP * 2 : gap * 2 + DOT;
    let total = widths.reduce((a, w, i) => a + w + cap * (extra + iconUnit[i]), 0);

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
    ctx.fillStyle = '#f00';
    ctx.strokeStyle = '#f00';
    ctx.font = fontOf(type, em);
    ctx.textBaseline = 'alphabetic';
    ctx.scale(canvas.width / total, 1);
    const middle = h * (0.5 - LIFT);

    // The strip repeats in the middle of a gap, where there is nothing to cut through.
    const start = cap * (once ? GAP : gap / 2);
    let x = start;
    items.forEach((item, i) => {
      const img = loaded[i];
      if (img) {
        const size = cap * iconScale;
        const y = middle - size / 2;
        const r = size * 0.24;
        ctx.save();
        ctx.beginPath();
        ctx.roundRect(x, y, size, size, r);
        ctx.clip();
        ctx.drawImage(this.monoIcon(img, size, iconContrast), x, y, size, size);
        ctx.restore();
        ctx.save();
        ctx.strokeStyle = '#f00';
        ctx.lineWidth = Math.max(1.5, cap * 0.045);
        ctx.beginPath();
        ctx.roundRect(x, y, size, size, r);
        ctx.stroke();
        ctx.restore();
        x += cap * iconUnit[i];
      }
      ctx.fillStyle = '#f00';
      ctx.fillText(itemText(item), x, middle + cap / 2);
      x += widths[i];
      if (!once) this.tile(x + cap * (gap + DOT / 2), middle, cap * DOT, -angle);
      x += cap * extra;
    });
    return { canvas, mid: (start + (widths[0] + cap * iconUnit[0]) / 2) / total };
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
