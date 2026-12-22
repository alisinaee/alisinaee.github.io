/** Something that can be pulled: a box or a button. */
export interface Grip {
  /** With the mouse, a press that moves less than this many px is still a click. */
  readonly slop: number;
  /** How far it is from its place, as the way a pointer would have to go for it. */
  readonly offset: { x: number; y: number };
  /** The pointer is down, here. */
  press(x: number, y: number): void;
  /** The pointer has moved this far since it took hold. */
  pull(dx: number, dy: number): void;
  drop(): void;
}

/** Something elastic follows closely at first, and ever less the further it is pulled. */
export const band = (way: number, reach: number) => (way * reach) / (reach + Math.abs(way));
/** The way of the pointer that belongs to a position. */
export const unband = (at: number, reach: number) => (at * reach) / Math.max(reach - Math.abs(at), 1);

interface Hold {
  id: number;
  grip: Grip;
  touch: boolean;
  /** where it was pressed */
  from: { x: number; y: number };
  /** where the pointer would be if the box were in its place */
  zero: { x: number; y: number };
  pulling: boolean;
  /** the longest way from the press */
  far: number;
  /** from how far on it moves, and from how far on it is no click any more */
  start: number;
  click: number;
  /** what a finger would scroll here */
  scroller: HTMLElement | null;
  /** 1 or -1 when the pull started at the top or the bottom of that text */
  end: number;
  top: number;
}

interface Options {
  /** what is under the pointer */
  find: (at: Element) => Grip | null;
  /** true when nothing should move */
  still: () => boolean;
  /** a pull begins */
  onpull: (grip: Grip) => void;
}

function scrollerOf(at: Element, root: Element): HTMLElement | null {
  for (let el: Element | null = at; el && el !== root; el = el.parentElement) {
    if (el.scrollHeight > el.clientHeight + 1 && /auto|scroll/.test(getComputedStyle(el).overflowY)) return el as HTMLElement;
  }
  return null;
}

/**
 * Lets every box and button be pulled, also by its links and its text. A click stays a
 * click, a double click still selects a word, and on a touch screen up and down scrolls
 * the text until it is at its end.
 */
export function bindPulls(root: HTMLElement, { find, still, onpull }: Options) {
  const page = document.documentElement;
  let hold: Hold | null = null;
  let pulledAt = -1;

  const end = () => {
    const h = hold;
    hold = null;
    page.classList.remove('is-held');
    h?.grip.drop();
    return h;
  };

  root.addEventListener('pointerdown', (e) => {
    if (e.button || !e.isPrimary || hold) return;
    const at = e.target as Element;
    const grip = find(at);
    if (!grip) return;
    const touch = e.pointerType !== 'mouse';
    const scroller = scrollerOf(at, root);
    // The scrollbar is not a part of the glass.
    if (!touch && scroller && e.clientX > scroller.getBoundingClientRect().right - Math.max(14, scroller.offsetWidth - scroller.clientWidth)) return;
    const from = { x: e.clientX, y: e.clientY };
    // A finger is less exact than a mouse, but once it pulls, the browser sends no click.
    const start = touch ? Math.min(grip.slop, 10) : 5;
    hold = { id: e.pointerId, grip, touch, from, zero: from, pulling: false, far: 0, start, click: touch ? start : grip.slop, scroller: touch ? scroller : null, end: 0, top: 0 };
    if (!hold.scroller) grip.press(from.x, from.y);
  });

  /** On a touch screen up and down belongs to the text, until it is at its end. */
  const isPull = (h: Hold, dx: number, dy: number) => {
    const s = h.scroller;
    if (!s || Math.abs(dx) > Math.abs(dy)) return true;
    const last = dy > 0 ? s.scrollTop <= 0 : s.scrollTop >= s.scrollHeight - s.clientHeight - 1;
    if (last) h.end = Math.sign(dy);
    return last;
  };

  window.addEventListener('pointermove', (e) => {
    const h = hold;
    if (!h || e.pointerId !== h.id) return;
    // The button was let go where the page could not see it.
    if (!h.touch && !e.buttons) return void end();
    const { clientX: x, clientY: y } = e;
    h.far = Math.max(h.far, Math.hypot(x - h.from.x, y - h.from.y));
    if (!h.pulling) {
      if (still() || h.far < h.start) return;
      if (!isPull(h, x - h.from.x, y - h.from.y)) return void end();
      // It is caught where it is, also while it still swings.
      const { offset } = h.grip;
      h.zero = { x: x - offset.x, y: y - offset.y };
      h.pulling = true;
      h.top = h.scroller?.scrollTop ?? 0;
      page.classList.add('is-held');
      getSelection()?.removeAllRanges();
      onpull(h.grip);
    }
    // Keeps the mouse when it leaves the window; a finger stays by itself. Whoever has the
    // pointer also gets the click, so it is only taken when there will be none.
    if (!h.touch && h.far > h.click && !root.hasPointerCapture(h.id)) root.setPointerCapture(h.id);
    let dy = y - h.zero.y;
    if (h.end && h.scroller) {
      // The finger turned round: the text scrolls again.
      const back = h.end > 0 ? Math.min(0, dy) : Math.max(0, dy);
      h.scroller.scrollTop = h.top - back;
      dy -= back;
    }
    h.grip.press(x, y);
    h.grip.pull(x - h.zero.x, dy);
  });

  for (const type of ['pointerup', 'pointercancel', 'lostpointercapture'] as const) {
    window.addEventListener(type, (e) => {
      if (e.pointerId !== hold?.id) return;
      const h = end()!;
      if (type === 'pointerup' && h.pulling && h.far > h.click) pulledAt = e.timeStamp;
    });
  }
  // The end of a pull is not a click on whatever was pulled.
  window.addEventListener(
    'click',
    (e) => {
      if (Math.abs(e.timeStamp - pulledAt) > 50) return;
      e.preventDefault();
      e.stopImmediatePropagation();
    },
    true,
  );

  root.addEventListener('mousedown', (e) => {
    if (e.button || !hold || hold.touch) return;
    if (e.detail > 1) end();
    else if (!(e.target as Element).closest('a, button')) {
      // A pull does not select text. The rest is what a click does anyway.
      e.preventDefault();
      getSelection()?.removeAllRanges();
      (document.activeElement as HTMLElement | null)?.blur();
    }
  });
  root.addEventListener('touchmove', (e) => hold?.pulling && e.cancelable && e.preventDefault(), { passive: false });
  root.addEventListener('dragstart', (e) => e.preventDefault());
}
