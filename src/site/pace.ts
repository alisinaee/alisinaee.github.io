/**
 * Keeps motion smooth on slow devices by drawing fewer pixels.
 *
 * A step that does not help is taken back: then the browser itself holds the
 * frame rate down, as phones do to save power. After a calm while it tries a
 * sharper picture once more, in case the device was only busy for a moment.
 */
export class Pace {
  /** share of the full drawing resolution, 0.4 to 1 */
  ratio = 1;
  private sum = 0;
  private count = 0;
  private before = 0;
  private calm = 0;
  private retry = true;
  private done = false;

  /** Takes the length of a frame in seconds. True when the ratio has changed. */
  tick(seconds: number): boolean {
    // Longer gaps mean the page was paused, not that drawing is slow.
    if (this.done || seconds > 0.1) return false;
    this.sum += seconds;
    if (++this.count < 90) return false;
    const mean = this.sum / this.count;
    this.sum = this.count = 0;

    if (this.before && mean > this.before * 0.88) {
      this.done = true;
      return this.step(0.2);
    }
    this.before = 0;
    if (mean > 1 / 45) {
      this.calm = 0;
      if (this.ratio < 0.5) return false;
      this.before = mean;
      return this.step(-0.2);
    }
    if (this.ratio < 1 && this.retry && ++this.calm >= 10) {
      this.calm = 0;
      this.retry = false;
      return this.step(0.2);
    }
    return false;
  }

  private step(by: number) {
    this.ratio = Math.round((this.ratio + by) * 10) / 10;
    return true;
  }
}
