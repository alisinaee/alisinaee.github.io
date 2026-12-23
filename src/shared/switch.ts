import './switch.css';

/** Turns it on or off. `still` is for a switch that nobody sees yet: then it is there at once. */
export function setSwitch(el: HTMLElement, on: boolean, still = false) {
  el.classList.toggle('is-still', still);
  el.setAttribute('aria-checked', String(on));
  if (!still) return;
  void el.offsetWidth;
  el.classList.remove('is-still');
}

/** A slide of the knob is about this long, in px. Whoever goes further pulls the bar. */
const SLIDE = [10, 64];

/**
 * A link that is a switch: besides a click it follows the space bar, and a finger or the mouse that
 * slides its knob. `flip` gets true when it was with the keyboard. When it returns false, the link
 * opens its address.
 */
export function bindSwitch(el: HTMLAnchorElement, flip: (keys: boolean) => boolean | void) {
  let slid = -1000;
  el.addEventListener('click', (e) => {
    // The end of a slide can be a click too.
    if (e.timeStamp - slid < 400) return e.preventDefault();
    if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
    if (flip(e.detail === 0) !== false) e.preventDefault();
  });
  el.addEventListener('keydown', (e) => {
    if (e.key !== ' ') return;
    e.preventDefault();
    if (!e.repeat) el.click();
  });
  el.addEventListener('pointerdown', (down) => {
    if (!down.isPrimary || down.button) return;
    const end = (e: PointerEvent) => {
      if (e.pointerId !== down.pointerId) return;
      window.removeEventListener('pointerup', end);
      window.removeEventListener('pointercancel', end);
      const dx = e.clientX - down.clientX;
      const way = Math.abs(dx);
      const on = el.getAttribute('aria-checked') === 'true';
      if (e.type !== 'pointerup' || way < SLIDE[0] || way > SLIDE[1] || way < Math.abs(e.clientY - down.clientY) || dx > 0 === on) return;
      slid = e.timeStamp;
      if (flip(false) === false) location.assign(el.href);
    };
    window.addEventListener('pointerup', end);
    window.addEventListener('pointercancel', end);
  });
}
