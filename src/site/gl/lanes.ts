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

/** What happens: nothing to see, the menu opens or closes, or another place opens. */
export type Change = 'cut' | 'menu' | 'place';
/** How one lane gets its new text. */
export type Turn = 'cut' | 'roll' | 'fade' | 'flip' | 'spin';

/** The letters of one kind of lane: css family, weight, and their size, 1 is the usual one. */
export interface Letters {
  family: string;
  weight: number;
  size: number;
}

/** How the lanes look and move, apart from their text. */
export interface LaneStyle {
  bold: Letters;
  little: Letters;
  title: Letters;
  /** the space between phrases, 1 is the usual one */
  gap: number;
  /** how many big lanes the screen's diagonal has room for */
  rows: number;
  /** a small lane next to a big one */
  small: number;
  /** a menu lane under the pointer next to the others, how fast it grows, how far it swings and how dark the others get, the last two from 0 to 1 */
  grow: number;
  growPace: number;
  growSwing: number;
  growDim: number;
  /** scale of the four menu row heights */
  menuHeight: number;
  /** height of outer rows around the menu relative to a menu row */
  menuOuterHeight: number;
  /** size of the app icons in cap heights, 0 leaves them out */
  icon: number;
  /** their contrast, 1 is as they are */
  punch: number;
  /** how fast lanes turn to another place, and the seconds from lane to lane */
  pace: number;
  step: number;
  /** how much they swell and shrink, 0 to 1 */
  breathe: number;
  /** how far they move away from the pointer, in px */
  away: number;
}

export interface LaneMoves {
  /** how lanes turn to another place, and where it begins */
  turn: Exclude<Turn, 'cut'>;
  from: 'near' | 'top' | 'bottom' | 'random';
  /** which way they run */
  flow: 'mixed' | 'left' | 'right';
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
  /** its height in this frame: the spring, and what breathing and the pointer add */
  h: number;
  turn: Spring;
  wait: number;
  mode: Turn;
  a: Side;
  b: Side | null;
  /** lane heights per second, with its direction, and how it runs in this frame: it slows down before it runs back */
  pace: number;
  run: number;
  /** distance of its middle from the middle of the screen */
  v: number;
}

/** Lanes on each side of the middle one: enough to fill the screen around the menu, even when outer rows are small. */
const OUTER = 34;
/** The part of a lane that its letters cover. */
const INK = 0.33;
/** Half the height of a title, relative to its lane, with room for p and j. */
const TITLE = 0.4;
/** All menu lanes are a little smaller when one can get bigger, up to this size. A larger one takes the room there is. */
const ROOMY = 2;
/** The space that titles keep to the edge of the screen, in px. */
const EDGE = 12;
/** The big lanes that turn into the menu. */
export const MENU_LANES = [-2, 0, 2, 4] as const;
/** seen behind turning lanes */
const BEHIND: RGB = [0.2, 0.2, 0.21];

const even = (i: number) => i % 2 === 0;
const cycle = (i: number, n: number) => ((i % n) + n) % n;
const same = (a: LaneItem[], b: LaneItem[]) => a.length === b.length && a.every((x, i) => itemText(x) === itemText(b[i]) && itemIcon(x) === itemIcon(b[i]));
const BLANK: Paint = { bg: [0, 0, 0], fg: [0, 0, 0] };
/** Half turns of a lane that spins. */
const SPIN = 3;
/** Any number from 0 to 1, always the same one for the same lane. */
const chance = (i: number) => Math.abs(Math.sin(i * 12.9898 + 4.1) * 43758.5453) % 1;
/** app icons as they are */
const FULL: [number, number] = [1, 1];

export class LaneField {
  readonly strips: StripCache;
  readonly lanes: Lane[] = [];
  readonly boost = new Spring(0, 0.6, 1);
  /** what is seen behind the lanes while they turn */
  backdrop = BEHIND;
  /** the angle that is set, and the one in this frame: it can lean towards the pointer */
  base = -Math.PI / 4;
  angle = this.base;
  readonly lean = new Spring(0, 0.7, 1);
  /** where the pointer is, and how present it is from 0 to 1 */
  near = { x: 0, y: 0, k: 0 };
  speed = 1;
  calm = false;
  scene: LaneScene | null = null;
  style: LaneStyle = {
    bold: { family: 'Lane Geist', weight: 800, size: 1 },
    little: { family: 'Lane Mona', weight: 480, size: 1 },
    title: { family: 'Lane Geist', weight: 800, size: 1 },
    gap: 1,
    rows: 10,
    small: 0.25,
    grow: 1.45,
    growPace: 1,
    growSwing: 0.22,
    growDim: 0,
    menuHeight: 1,
    menuOuterHeight: 0.5,
    icon: 0.94,
    punch: 1,
    pace: 1,
    step: 0.034,
    breathe: 0,
    away: 0,
  };
  moves: LaneMoves = { turn: 'flip', from: 'near', flow: 'mixed' };
  /** menu lane pointed at, or null */
  active: number | null = null;
  /** a running lane that waits, so its text can be hit, or null */
  held: number | null = null;
  private extent = 1;
  private width = 1;
  private height = 1;
  /** height at the top that belongs to the buttons */
  private head = 0;
  /** height of the menu lanes, of the lanes around them, and the line all titles are centred on; for each title half its length on a lane of height 1, and how much its lane grows */
  private menu = { size: 1, outer: 1, level: true, y: 0, titles: MENU_LANES.map(() => ({ half: 1, grow: 1 })) };
  /** where the middle lane is; the menu sits a little lower, clear of the buttons */
  private middle = new Spring(0, 1.2, 0.9);
  /** counts up when texts have to be drawn again */
  private version = 1;
  private redraw = 0;
  private time = 0;
  /** the point along the lanes around which they grow */
  private pivot = 0;
  /** 1 while the lanes may swell and give way, 0 around the menu */
  private loose = new Spring(0, 0.9, 1);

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
        h: 0,
        turn: new Spring(0, 1, 1),
        wait: 0,
        mode: 'cut',
        a: { items: [], once: false, shift: 0, anchor: 0, strip: null, version: 0, bg: [0, 0, 0], fg: [0, 0, 0], tone: [1, 1], to: BLANK },
        b: null,
        pace: way * (even(i) ? 0.36 + 0.06 * cycle(pair, 3) : -0.8 - 0.12 * cycle(pair, 3)),
        run: 0,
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
    this.angle = this.base + this.lean.value;
    this.extent = this.spanAt(this.base);
    this.aim(this.lanes.every((l) => l.height.value === 0), this.active !== null);
  }

  /** The way across all lanes from one corner of the screen to the other. */
  private spanAt(angle: number): number {
    return this.width * Math.abs(Math.sin(angle)) + this.height * Math.abs(Math.cos(angle));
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
    if (this.active === null) return menu.size;
    // The growing lane takes its extra height from the other three.
    const { grow } = this.title(this.active);
    return menu.size * (this.active === i ? grow : 1 - (grow - 1) / 3);
  }

  /**
   * Finds the largest lanes at which all four titles are whole with their middles on
   * one straight line through the free part of the screen. On a wide screen the line
   * runs from left to right, on a tall one from top to bottom.
   */
  private fitMenu(scene: LaneScene) {
    const c = Math.abs(Math.cos(this.base));
    const s = Math.abs(Math.sin(this.base));
    const edge = Math.min(30, this.width * 0.045);
    const w = this.width / 2 - edge;
    const h = (this.height - this.head) / 2 - edge * 0.5;
    const usual = Math.min(this.style.grow, ROOMY);
    let level = s > 0.3 ? Infinity : 0;
    let upright = Infinity;
    const titles = MENU_LANES.map((i) => ({ half: this.strips.measure(itemText(scene.text(i)[0] ?? ''), this.type('title')) / 2, grow: this.style.grow }));
    titles.forEach(({ half }, idx) => {
      const steps = Math.abs(idx - (MENU_LANES.length - 1) / 2);
      // Checked at the size a title has while it is pointed at.
      const x = (half * c + TITLE * s) * usual;
      const y = (half * s + TITLE * c) * usual;
      if (level) level = Math.min(level, h / y, w / (steps / s + x));
      upright = Math.min(upright, w / x, h / (steps / c + y));
    });
    const size = Math.min(Math.max(level, upright), this.extent * 0.13) * this.style.menuHeight;
    // Around them, smaller lanes fill the rest of the screen.
    this.menu = { size, outer: Math.max(8, size * this.style.menuOuterHeight), level: level >= upright, y: this.head / 2, titles };
    // A title that is whole at rest stays whole while it is big, so a long word grows less than a short one.
    titles.forEach((title, idx) => {
      const whole = (grow: number) => {
        // The lane also moves, because the others make room for it.
        const off = idx * (1 - (grow - 1) / 3) + grow / 2 - 2;
        const [from, to] = this.room(this.menu.y * c + off * size, size * grow, title.half, this.base);
        return from <= to;
      };
      if (whole(1)) while (title.grow > 1 && !whole(title.grow)) title.grow = Math.max(1, title.grow - 0.02);
    });
  }

  private title(lane: number) {
    return this.menu.titles[(MENU_LANES as readonly number[]).indexOf(lane)];
  }

  /** From where to where along its lane the middle of a title can be, so that it is whole on the screen. The first is larger when there is no such place. */
  private room(v: number, height: number, half: number, angle: number): [number, number] {
    const c = Math.cos(angle);
    const s = Math.sin(angle);
    const side = Math.abs(s);
    const x = this.width / 2 - EDGE - (half * c + TITLE * side) * height;
    const y = (this.height - this.head) / 2 - EDGE / 2 - (half * side + TITLE * c) * height;
    const across: [number, number] = [(v * s - x) / c, (v * s + x) / c];
    if (side < 0.05) return across;
    const middle = (this.menu.y - v * c) / s;
    return [Math.max(across[0], middle - y / side), Math.min(across[1], middle + y / side)];
  }

  /** Where on its lane a title is centred: on the line of all titles, or a little further in when it would be cut there. */
  private anchor({ index, v, h }: Lane): number {
    const c = Math.cos(this.angle);
    const s = Math.sin(this.angle);
    const at = this.menu.level ? (this.menu.y - v * c) / s : (v * s) / c;
    const [from, to] = this.room(v, h, this.title(index).half, this.angle);
    return from > to ? (from + to) / 2 : clamp(at, from, to);
  }

  /** Sends every lane towards its size for the current state. */
  private aim(instant = false, hover = false) {
    if (!this.scene) return;
    if (this.scene.menu) this.fitMenu(this.scene);
    // Keep the 4-lane menu block pinned at its visual midpoint while any row expands.
    const mid = this.scene.menu ? this.menu.y * Math.cos(this.base) - this.menu.size * 2 + this.sizeOf(-2) + this.sizeOf(0) / 2 : 0;
    // The lanes and their middle move alike, so the edge of the block stands still.
    const pace = 2.6 * this.style.growPace;
    const ratio = this.calm ? 1 : clamp(1 - this.style.growSwing, 0.15, 1);
    if (instant) this.middle.snap(mid);
    else if (hover) this.middle.to(mid, pace, ratio);
    else this.middle.to(mid, 1.2, 0.9);
    for (const lane of this.lanes) {
      const target = this.sizeOf(lane.index);
      if (instant) lane.height.snap(target);
      else if (hover && (MENU_LANES as readonly number[]).includes(lane.index)) lane.height.to(target, pace, ratio);
      else lane.height.to(target, Math.max(0.5, 1.2 - Math.abs(lane.index) * 0.02), 0.86);
    }
  }

  // ------------------------------------------------------------------- state

  /**
   * Shows another set of texts, starting at lane `from` and running outwards. The menu
   * grows out of the lanes, so there the new texts only push the old ones aside.
   * @param again lets the lanes turn even when their texts stay the same
   * @param o how much faster they turn than usual, and what is seen behind them
   */
  show(scene: LaneScene, what: Change, from = 0, again = false, o: { haste?: number; behind?: RGB } = {}) {
    const { haste = 1, behind = BEHIND } = o;
    this.backdrop = behind;
    this.scene = scene;
    this.active = null;
    this.held = null;
    this.aim(what === 'cut');
    const pace = this.style.pace * haste;
    const step = this.style.step / haste;
    const { turn, from: start } = this.moves;
    const how: Turn = what === 'cut' ? 'cut' : this.calm ? 'fade' : what === 'menu' && turn !== 'fade' ? 'roll' : turn;
    const flips = how === 'flip' || how === 'spin';
    const seen = this.lanes.filter((l) => this.inView(l)).map((l) => l.index);
    const later = (i: number) => {
      if (what === 'menu' || start === 'near') return Math.abs(i - from);
      if (start === 'top') return Math.max(0, i - seen[0]);
      if (start === 'bottom') return Math.max(0, seen[seen.length - 1] - i);
      return chance(i) * seen.length * 0.6;
    };
    for (const lane of this.lanes) {
      const next = this.side(lane, scene);
      if (how === 'cut') {
        lane.a = next;
        lane.b = null;
        lane.turn.snap(0);
        lane.wait = 0;
        lane.run = this.way(lane);
        continue;
      }
      if (lane.b && lane.turn.value >= (lane.mode === 'spin' ? 0.5 / SPIN : 0.5)) {
        // Interrupted halfway: carry on from the side that is showing.
        lane.a = lane.b;
        lane.turn.value = lane.mode === how && flips ? lane.turn.value - 1 : 0;
        lane.turn.velocity = 0;
      } else if (!lane.b || lane.mode !== how) lane.turn.snap(0);
      if (!again && !flips && lane.a.once === next.once && same(lane.a.items, next.items)) {
        // Same text: it runs on, and only its colour changes.
        lane.a.to = next.to;
        lane.b = null;
        lane.turn.snap(0);
        continue;
      }
      if (next.once && !this.calm) next.shift = Math.sign(lane.pace) * 1.4;
      lane.b = next;
      lane.mode = how;
      lane.wait = this.calm ? 0 : later(lane.index) * step * (what === 'menu' ? 0.53 : 1);
      if (this.calm) lane.turn.to(1, 1.6, 1);
      else if (how === 'flip') lane.turn.to(1, 0.74 * pace, 0.72);
      else if (how === 'spin') lane.turn.to(1, 0.46 * pace, 0.86);
      else if (how === 'fade') lane.turn.to(1, 0.7 * pace, 1);
      else lane.turn.to(1, 1.05 * pace, 0.95);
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
      const half = lane.h / 2;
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
    return MENU_LANES.find((i) => Math.abs(v - this.lane(i).v) <= this.lane(i).h / 2) ?? null;
  }

  /** The phrase under a screen point and the lane it is on. Null between two phrases, and while a lane turns. */
  textAt(x: number, y: number): { lane: number; text: string } | null {
    const v = this.across(x, y);
    const lane = this.lanes.find((l) => l.h > 0.5 && Math.abs(v - l.v) <= l.h / 2);
    if (!lane) return null;
    // A lane is as good as turned a while before its spring is still.
    const side = !lane.b ? lane.a : Math.abs(1 - lane.turn.value) < 0.02 ? lane.b : null;
    if (!side?.strip || side.once) return null;
    const { mid, aspect, spans } = side.strip;
    const u = (x - this.width / 2) * Math.cos(this.angle) + (y - this.height / 2) * Math.sin(this.angle);
    const at = mid + (side.shift + (u - side.anchor) / lane.h) / aspect;
    const part = at - Math.floor(at);
    const i = spans.findIndex(([from, to]) => part >= from && part <= to);
    return i < 0 ? null : { lane: lane.index, text: itemText(side.items[i]) };
  }

  lane(index: number): Lane {
    return this.lanes[index + OUTER];
  }

  /** How fast it runs, and which way. */
  private way({ pace }: Lane): number {
    const { flow } = this.moves;
    return flow === 'mixed' ? pace : Math.abs(pace) * (flow === 'left' ? -1 : 1);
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

  private type(kind: 'bold' | 'little' | 'title') {
    const { gap, icon } = this.style;
    return { ...this.style[kind], gap, icon };
  }

  /** The texture a side needs: sharp at the size it is shown at, in steps, so small changes reuse it. */
  private wish(side: Side, lane: Lane): StripWish {
    const { big, style } = this;
    const css = side.once ? this.menu.size * this.title(lane.index).grow : even(lane.index) ? big : big * style.small;
    return {
      items: side.items,
      px: Math.max(16, Math.ceil(Math.min(css * this.stage.scale, side.once ? 1024 : 288) / 16) * 16),
      angle: this.base,
      once: side.once,
      type: this.type(side.once ? 'title' : even(lane.index) ? 'bold' : 'little'),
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
    this.time += dt;
    // Titles are laid out for the angle that is set.
    if (scene.menu || this.calm) this.lean.target = 0;
    this.angle = this.base + this.lean.step(dt);
    const span = this.spanAt(this.angle);
    const drift = this.calm ? 0 : this.speed * scene.drift + this.boost.value;
    const fade = 1 - Math.exp(-dt * 7);
    const swing = 1 - Math.exp(-dt * 3.5);
    const dark = scene.menu && this.active !== null ? 1 - this.style.growDim : 1;

    for (const lane of this.lanes) {
      lane.height.step(dt);
      lane.run = lerp(lane.run, lane.index === this.held ? 0 : this.way(lane), lane.index === this.held ? fade : swing);
      if (lane.b) {
        if (lane.wait > 0) lane.wait -= dt;
        else {
          lane.turn.step(dt);
          if (lane.turn.settled || ((lane.mode === 'roll' || lane.mode === 'fade') && lane.turn.value > 0.9995)) {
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
        else side.shift -= drift * lane.run * dt;
        const light = lane.index === this.active ? 1 : dark;
        for (let k = 0; k < 3; k++) {
          side.bg[k] = lerp(side.bg[k], side.to.bg[k] * light, fade);
          side.fg[k] = lerp(side.fg[k], side.to.fg[k] * light, fade);
        }
        const [strength, bright] = side.to.tone ?? FULL;
        side.tone[0] = lerp(side.tone[0], strength, fade);
        side.tone[1] = lerp(side.tone[1], bright * light, fade);
      }
    }
    this.place(dt);

    const out: LaneDraw[] = [];
    const used: Strip[] = [];
    for (const lane of this.lanes) {
      const { h } = lane;
      if (!this.inView(lane, span)) continue;
      for (const side of [lane.a, lane.b]) if (side?.once) side.anchor = this.anchor(lane);
      const a = this.face(lane.a, lane);
      const b = lane.b && lane.wait <= 0 ? this.face(lane.b, lane) : null;
      used.push(a.strip);
      if (b) used.push(b.strip);
      const t = lane.turn.value;
      const angle = b && lane.mode === 'flip' ? t * Math.PI : b && lane.mode === 'spin' ? t * Math.PI * SPIN : 0;
      out.push({
        v: lane.v,
        height: h,
        angle,
        a,
        b,
        roll: b && (lane.mode === 'roll' || lane.mode === 'fade') ? clamp(t, 0, 1) : 0,
        fade: lane.mode === 'fade',
        shade: 1 - 0.4 * Math.abs(Math.sin(angle)),
      });
    }
    this.strips.tick(used);
    return out;
  }

  private inView(lane: Lane, span = this.extent): boolean {
    return lane.h >= 0.5 && Math.abs(lane.v) - lane.h * 0.75 <= span / 2;
  }

  /** Stacks the lanes outwards from the middle one. */
  private place(dt: number) {
    let { value } = this.middle;
    const { breathe, away } = this.style;
    const { x, y, k } = this.near;
    this.loose.target = this.scene?.menu || this.calm ? 0 : 1;
    const free = this.loose.step(dt);
    if (away && k > 0.01) this.turnAround((x - this.width / 2) * Math.cos(this.angle) + (y - this.height / 2) * Math.sin(this.angle), dt);
    for (const lane of this.lanes) {
      const h = Math.max(lane.height.value, 0);
      // Two slow waves that never meet in the same way, so it does not look like a machine.
      const swell = breathe && free ? breathe * free * (0.2 * Math.sin(this.time * 0.62 + lane.index * 0.8) + 0.12 * Math.sin(this.time * 0.37 - lane.index * 1.9)) : 0;
      lane.h = h * (1 + swell);
    }
    if (this.scene?.menu) value += this.steady();
    this.lanes[OUTER].v = value;
    for (const side of [-1, 1]) {
      let v = value + (this.lanes[OUTER].h / 2) * side;
      for (let i = OUTER + side; i >= 0 && i < this.lanes.length; i += side) {
        const { h } = this.lanes[i];
        this.lanes[i].v = v + (h / 2) * side;
        v += h * side;
      }
    }
    const push = away * k * free;
    if (push < 0.1) return;
    // Near the pointer both edges of a lane move away from it, and further off the lanes get closer.
    const at = this.across(x, y);
    const reach = Math.max(this.big * 1.5, push * 1.6);
    const map = (v: number) => {
      const d = (v - at) / reach;
      return v + push * 1.6 * d * Math.exp(-d * d * 0.5);
    };
    for (const lane of this.lanes) {
      const top = map(lane.v - lane.h / 2);
      const end = map(lane.v + lane.h / 2);
      lane.v = (top + end) / 2;
      lane.h = Math.max(end - top, 0);
    }
  }

  /**
   * A menu lane that swings a lot would get smaller than nothing. The other three give that
   * back, so the edges of the menu stand still. Returns how far the middle lane moves for it.
   */
  private steady(): number {
    const four = MENU_LANES.map((i) => this.lane(i));
    if (four.every((l) => l.height.value >= 0)) return 0;
    const sum = (of: (l: Lane) => number) => four.reduce((all, l) => all + of(l), 0);
    const share = sum((l) => l.height.value) / sum((l) => l.h);
    for (const l of four) l.h *= share;
    return four[0].h - four[0].height.value + (four[1].h - four[1].height.value) / 2;
  }

  /** Moves the point around which running texts grow, without moving the texts themselves. */
  private turnAround(to: number, dt: number) {
    const next = lerp(this.pivot, to, 1 - Math.exp(-dt * 9));
    for (const lane of this.lanes) {
      if (lane.h < 0.5) continue;
      for (const side of [lane.a, lane.b]) {
        if (!side || side.once) continue;
        side.shift += (next - side.anchor) / lane.h;
        side.anchor = next;
      }
    }
    this.pivot = next;
  }
}
