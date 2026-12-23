// The simple page waits in a frame above the site. So it comes out of the rows and goes back into
// them, and nobody waits for a page to load.

interface Options {
  /** what its address has besides the place, like "?preview" */
  search: string;
  /** true when nothing should move */
  calm: () => boolean;
  /** The page is there. */
  ready: () => void;
  /** It lies over everything, so the site below can rest. */
  covered: () => void;
  /** It does not come. Then it has to be opened like any other page. */
  lost: () => void;
  /** Somebody goes back to an address of the site. `keys` is true when it was with the keyboard. */
  leave: (to: string, keys: boolean) => void;
  /** Somebody switched the simple mode off. */
  off: (keys: boolean) => void;
  /** Another part of the page is open, '' for its top. */
  part: (id: string) => void;
  /** It is dark, or light. */
  colour: (dark: boolean) => void;
}

/** After this many seconds nobody should have to wait any longer. */
const PATIENCE = 6;

export class Sheet {
  private frame: HTMLIFrameElement | null = null;
  /** the page in the frame has started */
  private there = false;
  /** the part it opens at, while it is open or about to open */
  private wanted: string | null = null;
  /** it was opened with the keyboard */
  private keys = false;
  /** the rows below had their time to turn */
  private due = false;
  private shown = false;
  private timer = 0;
  private motion: Animation | null = null;

  constructor(private o: Options) {
    window.addEventListener('message', (e) => {
      if (!this.frame || e.source !== this.frame.contentWindow || e.origin !== location.origin) return;
      const { type, to, keys, part, dark } = e.data ?? {};
      if (type === 'ready') {
        this.there = true;
        o.ready();
        this.show();
      } else if (type === 'leave') o.leave(to, keys);
      else if (type === 'off') o.off(keys);
      else if (type === 'part') o.part(part);
      else if (type === 'colour') o.colour(dark);
    });
  }

  /** Loads the page where nobody sees it. It gets no layout yet, so the rows run on without a hitch. */
  load() {
    if (this.frame) return;
    const frame = Object.assign(document.createElement('iframe'), { id: 'simple-page', title: 'Simple mode', src: `/simple/${this.o.search}`, hidden: true });
    // Without a connection there is a page too, but not ours.
    frame.addEventListener('load', () => setTimeout(() => this.frame === frame && !this.there && this.fail(), 2500));
    this.frame = frame;
    this.there = false;
    document.body.append(frame);
  }

  /** Somebody is about to open it. */
  near() {
    this.load();
    this.frame!.hidden = false;
  }

  /** Opens it at one of its parts: as soon as it is there, but not before `wait` seconds are over. */
  open(part: string, wait: number, keys: boolean) {
    if (this.wanted !== null) return;
    this.wanted = part;
    this.keys = keys;
    this.due = false;
    this.near();
    this.timer = window.setTimeout(() => {
      this.due = true;
      this.timer = window.setTimeout(() => this.fail(), PATIENCE * 1000);
      this.show();
    }, wait * 1000);
  }

  private show() {
    if (this.wanted === null || !this.due || !this.there || this.shown) return;
    const frame = this.frame!;
    clearTimeout(this.timer);
    this.shown = true;
    frame.inert = false;
    frame.classList.add('is-on');
    this.post({ type: 'come', part: this.wanted, keys: this.keys });
    // The keys scroll the page that is seen.
    frame.contentWindow!.focus();
    this.fade(1, 240, this.o.covered);
  }

  close(atOnce = false) {
    clearTimeout(this.timer);
    this.wanted = null;
    if (!this.shown) return;
    const frame = this.frame!;
    this.shown = false;
    frame.inert = true;
    window.focus();
    this.fade(0, atOnce ? 0 : 200, () => frame.classList.remove('is-on'));
  }

  post(message: object) {
    if (this.there) this.frame!.contentWindow!.postMessage(message, location.origin);
  }

  private fade(to: 0 | 1, ms: number, then: () => void) {
    const frame = this.frame!;
    const { opacity } = getComputedStyle(frame);
    this.motion?.cancel();
    frame.style.opacity = String(to);
    this.motion = frame.animate([{ opacity }, { opacity: to }], { duration: this.o.calm() ? Math.min(ms, 140) : ms, easing: 'ease-out' });
    this.motion.onfinish = then;
  }

  private fail() {
    clearTimeout(this.timer);
    this.frame?.remove();
    this.frame = null;
    this.there = false;
    if (this.wanted !== null) this.o.lost();
  }
}
