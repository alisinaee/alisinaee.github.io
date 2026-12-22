import { clamp, lerp, Spring } from './spring';
import type { Face, LaneDraw, RGB, Stage, Strip } from './stage';
import { itemIcon, itemText, keyOf, StripCache, type LaneItem, type StripWish } from './strips';

export interface Paint {
  bg: RGB;
  fg: RGB;
  /** strength and brightness of the app icons, 1 and 1 when they are left out */
  tone?: [number, number];
}

/** What the lanes show. Lane 0 is in the middle; even lanes are big, odd ones small. */
export interface LaneScene {
  text: (i: number) => LaneItem[];
  color: (i: number) => Paint;
  /** the four big lanes in the middle become titles that stand still */
  menu?: boolean;
  drift: number;
}

export type Turn = 'cut' | 'roll' | 'flip';

/** How the lanes look, apart from their text. */
export interface LaneStyle {
  /** css family and weight of the big lanes, and the weight of the small ones */
  family: string;
  bold: number;
  weight: number;
  /** letter size and the space between phrases, 1 is the usual one */
  letters: number;
  gap: number;
  /** how many big lanes the screen's diagonal has room for */
  rows: number;
  /** a small lane next to a big one */
  small: number;
  /** a menu lane under the pointer next to the others */
  grow: number;
  /** scale of the four menu row heights */
  menuHeight: number;
  /** height of outer rows around the menu relative to a menu row */
  menuOuterHeight: number;
  /** size of the app icons in cap heights, 0 leaves them out */
  icon: number;
  /** their contrast, 1 is as they are */
  punch: number;
}

/** One face of a lane: its text, its colours and where the text is. */
interface Side extends Paint {
  tone: [number, number];
  items: LaneItem[];
  once: boolean;
  shift: number;
  anchor: number;
  strip: Strip | null;
  /** the look it was last checked against */
  version: number;
  /** colours it is fading to */
  to: Paint;
}

interface Lane {
  index: number;
  height: Spring;
  turn: Spring;
  wait: number;
  mode: Turn;
  a: Side;
  b: Side | null;
  /** lane heights per second, with its direction */
  pace: number;
  /** distance of its middle from the middle of the screen */
  v: number;
}

/** Lanes on each side of the middle one: enough to fill the screen around the menu, even when outer rows are small. */
const OUTER = 34;
/** The part of a lane that its letters cover. */
const INK = 0.33;
/** Half the height of a title, relative to its lane, with room for p and j. */
const TITLE = 0.4;
/** The big lanes that turn into the menu. */
export const MENU_LANES = [-2, 0, 2, 4] as const;
/** seen behind turning lanes */
const BEHIND: RGB = [0.2, 0.2, 0.21];

const even = (i: number) => i % 2 === 0;
const cycle = (i: number, n: number) => ((i % n) + n) % n;
const same = (a: LaneItem[], b: LaneItem[]) => a.length === b.length && a.every((x, i) => itemText(x) === itemText(b[i]) && itemIcon(x) === itemIcon(b[i]));
const BLANK: Paint = { bg: [0, 0, 0], fg: [0, 0, 0] };
/** app icons as they are */
const FULL: [number, number] = [1, 1];

export class LaneField {
  readonly strips: StripCache;
  readonly lanes: Lane[] = [];
  readonly boost = new Spring(0, 0.6, 1);
  readonly backdrop = BEHIND;
  angle = -Math.PI / 4;
  speed = 1;
  calm = false;
  scene: LaneScene | null = null;
  style: LaneStyle = { family: 'Lane Black', bold: 900, weight: 480, letters: 1, gap: 1, rows: 8.2, small: 0.36, grow: 1.45, menuHeight: 1, menuOuterHeight: 0.5, icon: 0.94, punch: 1 };
  /** menu lane pointed at, or null */
  active: number | null = null;
  private extent = 1;
  private width = 1;
  private height = 1;
  /** height at the top that belongs to the buttons */
  private head = 0;
  /** height of the menu lanes, of the lanes around them, and the line all titles are centred on */
  private menu = { size: 1, outer: 1, level: true, y: 0 };
  /** where the middle lane is; the menu sits a little lower, clear of the buttons */
  private middle = new Spring(0, 1.2, 0.9);
  /** counts up when texts have to be drawn again */
  private version = 1;
  private redraw = 0;

  constructor(private stage: Stage) {
    const phone = Math.min(screen.width, screen.height) < 820;
    this.strips = new StripCache(stage, (phone ? 40 : 110) * 1024 * 1024);
    this.strips.onchange = () => this.version++;
    for (let i = -OUTER; i <= OUTER; i++) {
      // Neighbours of the same size run against each other, at slightly different speeds.
      const pair = Math.floor(i / 2);
      const way = even(pair) ? 1 : -1;
      this.lanes.push({
        index: i,
        height: new Spring(0, 1.2 - Math.abs(i) * 0.02, 0.86),
        turn: new Spring(0, 1, 1),
        wait: 0,
        mode: 'cut',
        a: { items: [], once: false, shift: 0, anchor: 0, strip: null, version: 0, bg: [0, 0, 0], fg: [0, 0, 0], tone: [1, 1], to: BLANK },
        b: null,
        pace: way * (even(i) ? 0.36 + 0.06 * cycle(pair, 3) : -0.8 - 0.12 * cycle(pair, 3)),
        v: 0,
      });
    }
  }

  // ---------------------------------------------------------------- geometry

  resize(width: number, height: number, head = 0, style = this.style) {
    this.width = width;
    this.height = height;
    this.head = head;
    this.style = style;
    this.stage.punch = style.punch;
    this.version++;
    this.extent = width * Math.abs(Math.sin(this.angle)) + height * Math.abs(Math.cos(this.angle));
    this.aim(this.lanes.every((l) => l.height.value === 0));
  }

  /** Height of a big lane. */
  get big(): number {
    return this.extent / this.style.rows / (1 + this.style.small);
  }

  private sizeOf(i: number): number {
    const { big, style, menu } = this;
    if (!this.scene?.menu) return even(i) ? big : big * style.small;
    if (i < -2 || i > 5) return even(i) ? menu.outer : menu.outer * style.small;
    if (!even(i)) return 0;
    // The growing lane takes its extra height from the other three.
    return menu.size * (this.active === null ? 1 : this.active === i ? style.grow : 1 - (style.grow - 1) / 3);
  }

  /**
   * Finds the largest lanes at which all four titles are whole with their middles on
   * one straight line through the free part of the screen. On a wide screen the line
   * runs from left to right, on a tall one from top to bottom.
   */
  private fitMenu(scene: LaneScene) {
    const c = Math.abs(Math.cos(this.angle));
    const s = Math.abs(Math.sin(this.angle));
    const edge = Math.min(30, this.width * 0.045);
    const w = this.width / 2 - edge;
    const h = (this.height - this.head) / 2 - edge * 0.5;
    const { grow } = this.style;
    let level = s > 0.3 ? Infinity : 0;
    let upright = Infinity;
    MENU_LANES.forEach((i, idx) => {
      const steps = Math.abs(idx - (MENU_LANES.length - 1) / 2);
      // Checked at the size a title has while it is pointed at.
      const half = (this.strips.measure(itemText(scene.text(i)[0] ?? ''), this.type(true)) / 2) * grow;
      const x = half * c + TITLE * grow * s;
      const y = half * s + TITLE * grow * c;
      if (level) level = Math.min(level, h / y, w / (steps / s + x));
      upright = Math.min(upright, w / x, h / (steps / c + y));
    });
    const size = Math.min(Math.max(level, upright), this.extent * 0.13) * this.style.menuHeight;
    // Around them, smaller lanes fill the rest of the screen.
    this.menu = { size, outer: Math.max(8, size * this.style.menuOuterHeight), level: level >= upright, y: this.head / 2 };
  }

  /** Where on its lane a title is centred, for a lane at distance v from the middle. */
  private anchor(v: number): number {
    const c = Math.cos(this.angle);
    const s = Math.sin(this.angle);
    return this.menu.level ? (this.menu.y - v * c) / s : (v * s) / c;
  }

  /** Sends every lane towards its size for the current state. */
  private aim(instant = false, hover = false) {
    if (!this.scene) return;
    if (this.scene.menu) this.fitMenu(this.scene);
    // Keep the 4-lane menu block pinned at its visual midpoint while any row expands.
    const mid = this.scene.menu ? this.menu.y * Math.cos(this.angle) - this.menu.size * 2 + this.sizeOf(-2) + this.sizeOf(0) / 2 : 0;
    if (instant) this.middle.snap(mid);
    else if (hover) this.middle.to(mid, 2.6, 0.82);
    else this.middle.to(mid, 1.2, 0.9);
    for (const lane of this.lanes) {
      const target = this.sizeOf(lane.index);
      if (instant) lane.height.snap(target);
      else if (hover && (MENU_LANES as readonly number[]).includes(lane.index)) lane.height.to(target, 2.6, 0.78);
      else lane.height.to(target, Math.max(0.5, 1.2 - Math.abs(lane.index) * 0.02), 0.86);
    }
  }

  // ------------------------------------------------------------------- state

  /**
   * Shows another set of texts. `flip` turns every lane over, starting at lane
   * `from` and running outwards; `roll` pushes the old text out of its lane.
   */
  show(scene: LaneScene, how: Turn, from = 0) {
    this.scene = scene;
    this.active = null;
    this.aim(how === 'cut');
    if (how !== 'cut' && this.calm) how = 'roll';
    for (const lane of this.lanes) {
      const next = this.side(lane, scene);
      if (how === 'cut') {
        lane.a = next;
        lane.b = null;
        lane.turn.snap(0);
        lane.wait = 0;
        continue;
      }
      if (lane.b && lane.turn.value >= 0.5) {
        // Interrupted halfway: carry on from the side that is showing.
        lane.a = lane.b;
        lane.turn.value = lane.mode === 'flip' && how === 'flip' ? lane.turn.value - 1 : 0;
        lane.turn.velocity = 0;
      } else if (!lane.b || lane.mode !== how) lane.turn.snap(0);
      if (how === 'roll' && lane.a.once === next.once && same(lane.a.items, next.items)) {
        // Same text: it runs on, and only its colour changes.
        lane.a.to = next.to;
        lane.b = null;
        lane.turn.snap(0);
        continue;
      }
      if (next.once && !this.calm) next.shift = Math.sign(lane.pace) * 1.4;
      lane.b = next;
      lane.mode = how;
      const far = Math.abs(lane.index - from);
      lane.wait = this.calm ? 0 : far * (how === 'flip' ? 0.034 : 0.018);
      if (this.calm) lane.turn.to(1, 3, 1);
      else if (how === 'flip') lane.turn.to(1, 0.74, 0.72);
      else lane.turn.to(1, 1.05, 0.95);
    }
  }

  /** Changes only the colours, for example while they are being chosen. */
  recolor(scene: LaneScene) {
    this.scene = scene;
    for (const lane of this.lanes) (lane.b ?? lane.a).to = scene.color(lane.index);
  }

  /** Draws one text that a scene will need. True when there is nothing left to draw. */
  prepare(scene: LaneScene): boolean {
    for (const lane of this.lanes) {
      const wish = this.wish(this.side(lane, scene), lane);
      if (this.strips.has(wish)) continue;
      this.strips.get(wish);
      return false;
    }
    return true;
  }

  point(index: number | null) {
    if (this.active === index) return;
    this.active = index;
    this.aim(false, true);
  }

  /** Distance of a screen point from the middle lane. */
  private across(x: number, y: number): number {
    return -(x - this.width / 2) * Math.sin(this.angle) + (y - this.height / 2) * Math.cos(this.angle);
  }

  /** How bright the lanes are around a screen point, 0 to 1, no matter which letters are passing. */
  brightness(x: number, y: number, reach: number): number {
    const v = this.across(x, y);
    let sum = 0;
    let all = 0;
    for (const lane of this.lanes) {
      const half = lane.height.value / 2;
      const part = Math.min(lane.v + half, v + reach) - Math.max(lane.v - half, v - reach);
      if (part <= 0) continue;
      const side = lane.b && lane.turn.value > 0.5 ? lane.b : lane.a;
      sum += part * lerp(side.bg[1], side.fg[1], side.once ? 0 : INK);
      all += part;
    }
    return all ? sum / all : 0;
  }

  /** Menu lane under a screen point. */
  laneAt(x: number, y: number): number | null {
    if (!this.scene?.menu) return null;
    const v = this.across(x, y);
    return MENU_LANES.find((i) => Math.abs(v - this.lane(i).v) <= this.lane(i).height.value / 2) ?? null;
  }

  lane(index: number): Lane {
    return this.lanes[index + OUTER];
  }

  get busy(): boolean {
    return this.lanes.some((l) => l.b !== null);
  }

  private side(lane: Lane, scene: LaneScene): Side {
    const i = lane.index;
    const once = Boolean(scene.menu) && (MENU_LANES as readonly number[]).includes(i);
    const to = scene.color(i);
    return {
      items: scene.text(i),
      once,
      // Lanes start at different places, so the same text never lines up.
      shift: once ? 0 : i * 1.37,
      anchor: 0,
      strip: null,
      version: 0,
      bg: [...to.bg],
      fg: [...to.fg],
      tone: [...(to.tone ?? FULL)],
      to,
    };
  }

  private type(bold: boolean) {
    const { family, bold: heavy, weight, letters, gap, icon } = this.style;
    return bold ? { family, weight: heavy, size: letters, gap, icon } : { family: 'Lane Text', weight, size: letters, gap, icon };
  }

  /** The texture a side needs: sharp at the size it is shown at, in steps, so small changes reuse it. */
  private wish(side: Side, lane: Lane): StripWish {
    const { big, style } = this;
    const css = side.once ? this.menu.size * style.grow : even(lane.index) ? big : big * style.small;
    const type = this.type(even(lane.index));
    return {
      items: side.items,
      px: Math.max(16, Math.ceil(Math.min(css * this.stage.scale, side.once ? 480 : 288) / 16) * 16),
      angle: this.angle,
      once: side.once,
      type: side.once ? { ...type, size: 1 } : type,
    };
  }

  private face(side: Side, lane: Lane): Face {
    if (!side.strip?.tex) {
      side.strip = this.strips.get(this.wish(side, lane));
      side.version = this.version;
    } else if (side.version !== this.version) {
      // After a change of size or font the old texture stays until its new one is drawn, one per frame.
      const wish = this.wish(side, lane);
      if (side.strip.key === keyOf(wish)) side.version = this.version;
      else if (this.strips.has(wish) || this.redraw-- > 0) {
        side.strip = this.strips.get(wish);
        side.version = this.version;
      }
    }
    return side as Side & { strip: Strip };
  }

  // ------------------------------------------------------------------- frame

  update(dt: number): LaneDraw[] {
    const scene = this.scene;
    if (!scene) return [];
    this.boost.step(dt);
    this.middle.step(dt);
    this.redraw = 1;
    const drift = this.calm ? 0 : this.speed * scene.drift + this.boost.value;
    const fade = 1 - Math.exp(-dt * 7);

    for (const lane of this.lanes) {
      lane.height.step(dt);
      if (lane.b) {
        if (lane.wait > 0) lane.wait -= dt;
        else {
          lane.turn.step(dt);
          if (lane.turn.settled || (lane.mode === 'roll' && lane.turn.value > 0.9995)) {
            lane.a = lane.b;
            lane.b = null;
            lane.turn.snap(0);
          }
        }
      }
      for (const side of [lane.a, lane.b]) {
        if (!side) continue;
        // Titles glide to their place and stay there; everything else keeps running.
        if (side.once) side.shift *= Math.exp(-dt * 5.5);
        else side.shift -= drift * lane.pace * dt;
        for (let k = 0; k < 3; k++) {
          side.bg[k] = lerp(side.bg[k], side.to.bg[k], fade);
          side.fg[k] = lerp(side.fg[k], side.to.fg[k], fade);
        }
        const tone = side.to.tone ?? FULL;
        for (let k = 0; k < 2; k++) side.tone[k] = lerp(side.tone[k], tone[k], fade);
      }
    }
    this.place();

    const out: LaneDraw[] = [];
    const used: Strip[] = [];
    for (const lane of this.lanes) {
      const h = lane.height.value;
      if (h < 0.5 || Math.abs(lane.v) - h * 0.75 > this.extent / 2) continue;
      for (const side of [lane.a, lane.b]) if (side?.once) side.anchor = this.anchor(lane.v);
      const a = this.face(lane.a, lane);
      const b = lane.b && lane.wait <= 0 ? this.face(lane.b, lane) : null;
      used.push(a.strip);
      if (b) used.push(b.strip);
      const t = lane.turn.value;
      const angle = lane.mode === 'flip' && b ? t * Math.PI : 0;
      out.push({
        v: lane.v,
        height: h,
        angle,
        a,
        b,
        roll: lane.mode === 'roll' && b ? clamp(t, 0, 1) : 0,
        shade: 1 - 0.4 * Math.abs(Math.sin(angle)),
      });
    }
    this.strips.tick(used);
    return out;
  }

  /** Stacks the lanes outwards from the middle one. */
  private place() {
    const { value } = this.middle;
    this.lanes[OUTER].v = value;
    for (const side of [-1, 1]) {
      let v = value + (this.lanes[OUTER].height.value / 2) * side;
      for (let i = OUTER + side; i >= 0 && i < this.lanes.length; i += side) {
        const h = Math.max(this.lanes[i].height.value, 0);
        this.lanes[i].v = v + (h / 2) * side;
        v += h * side;
      }
    }
  }
}
