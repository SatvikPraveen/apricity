import { clamp } from './maths.js';

/** A water surface seen from the side: a row of springs tied to each other. */
export class Water {
  constructor(width, step = 6) {
    this.step = step;
    this.count = Math.ceil(width / step) + 1;
    this.height = new Float32Array(this.count); // up is positive
    this.speed = new Float32Array(this.count);
    this.current = new Float32Array(this.count); // sideways flow
  }

  at(array, x) {
    const f = clamp(x / this.step, 0, this.count - 1.001);
    const i = Math.floor(f);
    return array[i] + (array[i + 1] - array[i]) * (f - i);
  }

  slope(x) {
    return (this.at(this.height, x + 8) - this.at(this.height, x - 8)) / 16;
  }

  /** Add to an array in a soft bump around x. */
  bump(array, x, reach, amount) {
    const from = Math.max(0, Math.floor((x - reach) / this.step));
    const to = Math.min(this.count - 1, Math.ceil((x + reach) / this.step));
    for (let i = from; i <= to; i++) {
      const d = (i * this.step - x) / reach;
      if (Math.abs(d) < 1) array[i] += amount * (1 - d * d) ** 2;
    }
  }

  update(dt) {
    const { height: h, speed: v, current: c, count } = this;
    const steps = Math.ceil(dt * 240);
    const s = dt / steps;
    const pull = (170 / this.step) ** 2; // waves travel 170 units a second
    for (let n = 0; n < steps; n++) {
      for (let i = 0; i < count; i++) {
        const l = h[Math.max(0, i - 1)];
        const r = h[Math.min(count - 1, i + 1)];
        v[i] += ((l + r - 2 * h[i]) * pull - h[i] * 1.2 - v[i] * 0.9) * s;
      }
      for (let i = 0; i < count; i++) h[i] = clamp(h[i] + v[i] * s, -45, 45);
    }
    // Waves move water about; they never add or remove any.
    for (const array of [h, v]) {
      let mean = 0;
      for (let i = 0; i < count; i++) mean += array[i] / count;
      for (let i = 0; i < count; i++) array[i] -= mean;
    }
    for (let i = 0; i < count; i++) h[i] = clamp(h[i], -45, 45);
    const fade = Math.exp(-1.1 * dt);
    let left = c[0];
    for (let i = 0; i < count; i++) {
      const here = c[i];
      c[i] = (here * 0.8 + (left + c[Math.min(count - 1, i + 1)]) * 0.1) * fade;
      left = here;
    }
  }
}
