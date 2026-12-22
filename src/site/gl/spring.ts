/**
 * Damped spring with an exact solution per step, so motion looks the same at
 * 60, 90, 120 or 144 Hz and never explodes after a dropped frame.
 */
export class Spring {
  value: number;
  target: number;
  velocity = 0;

  /** @param freq oscillations per second. @param ratio 1 = no overshoot. */
  constructor(value = 0, public freq = 2.4, public ratio = 1) {
    this.value = value;
    this.target = value;
  }

  /** Jump without animating. */
  snap(value: number): this {
    this.value = value;
    this.target = value;
    this.velocity = 0;
    return this;
  }

  to(target: number, freq = this.freq, ratio = this.ratio): this {
    this.target = target;
    this.freq = freq;
    this.ratio = ratio;
    return this;
  }

  get settled(): boolean {
    return this.velocity === 0 && this.value === this.target;
  }

  step(dt: number): number {
    const x0 = this.value - this.target;
    const v0 = this.velocity;
    if (Math.abs(x0) < 1e-4 && Math.abs(v0) < 1e-3) {
      this.value = this.target;
      this.velocity = 0;
      return this.value;
    }
    const w = this.freq * Math.PI * 2;
    const z = this.ratio;
    if (z < 1) {
      const wd = w * Math.sqrt(1 - z * z);
      const e = Math.exp(-z * w * dt);
      const c = Math.cos(wd * dt);
      const s = Math.sin(wd * dt);
      this.value = this.target + e * (x0 * c + ((v0 + z * w * x0) / wd) * s);
      this.velocity = e * (v0 * c - ((z * w * v0 + w * w * x0) / wd) * s);
    } else {
      const e = Math.exp(-w * dt);
      const k = v0 + w * x0;
      this.value = this.target + e * (x0 + k * dt);
      this.velocity = e * (v0 - w * k * dt);
    }
    return this.value;
  }
}

export const clamp = (v: number, lo: number, hi: number) => (v < lo ? lo : v > hi ? hi : v);
export const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
export const smooth = (t: number) => {
  const x = clamp(t, 0, 1);
  return x * x * (3 - 2 * x);
};
