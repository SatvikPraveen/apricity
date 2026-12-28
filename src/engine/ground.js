import { clamp, ease } from './maths.js';

/**
 * Loose material lying on a fixed base, stored as one depth per column.
 * y grows downwards, so the surface is base - depth.
 */
export class Ground {
  constructor({ width, step = 3, base, rest, steepest = 0.9 }) {
    this.step = step;
    this.count = Math.floor(width / step) + 1;
    this.base = Float32Array.from({ length: this.count }, (_, i) => base(i * step));
    this.rest = Float32Array.from({ length: this.count }, (_, i) => Math.max(0, rest(i * step)));
    this.depth = Float32Array.from(this.rest);
    this.maxDrop = steepest * step;
  }

  get width() {
    return (this.count - 1) * this.step;
  }

  sample(array, x) {
    const f = clamp(x / this.step, 0, this.count - 1);
    const i = Math.min(this.count - 2, Math.floor(f));
    return array[i] + (array[i + 1] - array[i]) * (f - i);
  }

  surface(x) {
    return this.sample(this.base, x) - this.sample(this.depth, x);
  }

  baseSlope(x) {
    return (this.sample(this.base, x + 12) - this.sample(this.base, x - 12)) / 24;
  }

  /** Height at which the centre of a circle rests, or Infinity past the end. */
  restingY(x, r) {
    const from = Math.max(0, Math.ceil((x - r) / this.step));
    const to = Math.min(this.count - 1, Math.floor((x + r) / this.step));
    let y = Infinity;
    for (let i = from; i <= to; i++) {
      const dx = i * this.step - x;
      y = Math.min(y, this.base[i] - this.depth[i] - Math.sqrt(Math.max(0, r * r - dx * dx)));
    }
    return y;
  }

  /**
   * Scrape up to `amount` of depth from the strip between two positions,
   * leaving at least `keep`. Returns the area removed.
   */
  scrape(x0, x1, amount, keep = 0) {
    const lo = Math.max(0, Math.min(x0, x1));
    const hi = Math.min(this.width, Math.max(x0, x1));
    let area = 0;
    for (let i = Math.floor(lo / this.step); i <= Math.floor(hi / this.step); i++) {
      // Only the part of the column that was crossed, so speed does not matter.
      const crossed = Math.min(hi, (i + 1) * this.step) - Math.max(lo, i * this.step);
      if (crossed <= 0) continue;
      const taken = Math.min((amount * crossed) / this.step, Math.max(0, this.depth[i] - keep));
      this.depth[i] -= taken;
      area += taken * this.step;
    }
    return area;
  }

  /** Drop an area of material around x, spread as a soft mound. */
  heap(x, area, spread) {
    const from = Math.max(0, Math.ceil((x - spread) / this.step));
    const to = Math.min(this.count - 1, Math.floor((x + spread) / this.step));
    let total = 0;
    for (let i = from; i <= to; i++) total += 1 + Math.cos((Math.PI * (i * this.step - x)) / spread);
    if (total <= 0) return;
    for (let i = from; i <= to; i++) {
      this.depth[i] += (area * (1 + Math.cos((Math.PI * (i * this.step - x)) / spread))) / (total * this.step);
    }
  }

  /** Press a strip flat, as when something heavy is set down on it. */
  level(x0, x1) {
    const from = clamp(Math.ceil(x0 / this.step), 0, this.count - 1);
    const to = clamp(Math.floor(x1 / this.step), 0, this.count - 1);
    let sum = 0;
    for (let i = from; i <= to; i++) sum += this.base[i] - this.depth[i];
    const flat = sum / (to - from + 1);
    for (let i = from; i <= to; i++) this.depth[i] = this.base[i] - flat;
  }

  /** Let slopes that are too steep slide. Moves material, never creates it. */
  settle() {
    for (let i = 0; i < this.count - 1; i++) {
      const drop = this.base[i + 1] - this.depth[i + 1] - (this.base[i] - this.depth[i]);
      const excess = Math.abs(drop) - this.maxDrop;
      if (excess <= 0) continue;
      const [high, low] = drop > 0 ? [i, i + 1] : [i + 1, i];
      const moved = Math.min(this.depth[high], excess * 0.25);
      this.depth[high] -= moved;
      this.depth[low] += moved;
    }
  }

  /** Drift back towards the untouched shape. */
  heal(rate, dt) {
    const t = ease(rate, dt);
    for (let i = 0; i < this.count; i++) this.depth[i] += (this.rest[i] - this.depth[i]) * t;
  }
}
