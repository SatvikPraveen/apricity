export const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));
export const lerp = (a, b, t) => a + (b - a) * t;
export const smoothstep = (a, b, v) => {
  const t = clamp((v - a) / (b - a), 0, 1);
  return t * t * (3 - 2 * t);
};
/** Fraction to move towards a target this step, independent of frame rate. */
export const ease = (rate, dt) => 1 - Math.exp(-rate * dt);

/** Repeatable random numbers, so scenery is the same after a resize. */
export function seeded(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Smooth one-dimensional noise in the range -1 to 1. */
export function noise1d(seed) {
  const rand = seeded(seed);
  const table = Float32Array.from({ length: 512 }, () => rand() * 2 - 1);
  return (x) => {
    const i = Math.floor(x);
    const f = x - i;
    return lerp(table[i & 511], table[(i + 1) & 511], f * f * (3 - 2 * f));
  };
}
