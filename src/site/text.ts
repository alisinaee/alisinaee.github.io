// What the text in the boxes does by itself: it gets its size, comes in line by line, and counts.
import type { Look } from '../shared/look.js';

/** Sets the value closest to `best` with which everything fits. It goes as far as `last`, and the answer is false when that is not enough. */
export function closest(set: (k: number) => void, over: () => boolean, best: number, last: number): boolean {
  set(best);
  if (!over()) return true;
  set(last);
  if (over()) return false;
  let good = last;
  let bad = best;
  for (let i = 0; i < 6; i++) {
    const mid = (good + bad) / 2;
    set(mid);
    if (over()) bad = mid;
    else good = mid;
  }
  set(good);
  return true;
}
/**
 * Gives some parts of the page the largest text that still fits, between `most` and `least`
 * times the size that is set. When even the smallest one is too large it gets the size `long`,
 * and the answer is false.
 */
export function fitText(parts: HTMLElement[], over: () => boolean, most: number, least: number, long = least): boolean {
  const set = (k: number) => parts.forEach((p) => p.style.setProperty('--fit', k.toFixed(3)));
  const fits = closest(set, over, most, least);
  if (!fits) set(long);
  return fits;
}

/** Parts that are made of several lines. */
const GROUPS = '.scroll, .hero-in, .list, .services, .notes, .ways, .brief, .installs, .points, .prose, .stores, .stores ul, .facts, .words, .uses, .uses ul, .detail, .detail-foot, .mail, .pane';
/** The visible lines of a box from top to bottom, as many as the eye can follow. */
export const lines = (box: Element): Element[] => {
  const all = (el: Element): Element[] => [...el.children].flatMap((c) => (c.matches(GROUPS) ? all(c) : c.matches('.thumb') || !c.getClientRects().length ? [] : [c]));
  return all(box).slice(0, 36);
};

const FROM: Record<string, Keyframe> = {
  fade: { opacity: 0 },
  rise: { opacity: 0, transform: 'translateY(26px)' },
  slide: { opacity: 0, transform: 'translateX(44px)' },
  blur: { opacity: 0, filter: 'blur(12px)' },
  grow: { opacity: 0, transform: 'scale(0.8)' },
};
/** Lets lines come in one after the other. @param wait in seconds */
export function textIn(list: Element[], look: Look, wait = 0) {
  const from = FROM[look.textIn];
  if (!from) return;
  list.forEach((el, i) => {
    // Without an offset a single keyframe would be the end.
    const play = (what: Element, first: Keyframe) =>
      what.animate([{ ...first, offset: 0 }], { duration: 560, delay: wait * 1000 + i * look.textStep, easing: 'cubic-bezier(0.2, 0.8, 0.2, 1)', fill: 'backwards' });
    play(el, from);
    // The white plate of the chosen row comes with its text.
    const plate = el.querySelector(':scope > [aria-current]') && el.parentElement!.querySelector('.thumb');
    if (plate) play(plate, { opacity: 0 });
  });
}

/** Numbers that count up to what they are. */
export class NumberRun {
  private list: { el: HTMLElement; text: string; head: string; to: number; digits: number; tail: string; from: number }[] = [];

  run(box: HTMLElement, wait: number) {
    for (const el of box.querySelectorAll<HTMLElement>('.stores strong, .installs strong')) {
      const running = this.list.find((n) => n.el === el);
      const text = running?.text ?? el.textContent ?? '';
      const [, head, number, tail] = /^(\D*)(\d[\d.,]*)(.*)$/s.exec(text) ?? [];
      if (!number) continue;
      this.list = this.list.filter((n) => n !== running);
      this.list.push({ el, text, head, to: Number(number.replaceAll(',', '')), digits: number.split('.')[1]?.length ?? 0, tail, from: performance.now() + wait * 1000 });
    }
  }

  /** Writes another number. One that still counts goes on to it. */
  change(el: HTMLElement, text: string) {
    const running = this.list.find((n) => n.el === el);
    if (running) Object.assign(running, { text, to: Number(text.replaceAll(',', '')) });
    else el.textContent = text;
  }

  step(now: number) {
    this.list = this.list.filter((n) => {
      const t = Math.min(Math.max((now - n.from) / 1300, 0), 1);
      const next = t === 1 ? n.text : `${n.head}${(n.to * (1 - (1 - t) ** 4)).toLocaleString('en-US', { minimumFractionDigits: n.digits, maximumFractionDigits: n.digits })}${n.tail}`;
      if (n.el.textContent !== next) n.el.textContent = next;
      return t < 1 && n.el.isConnected;
    });
  }
}
