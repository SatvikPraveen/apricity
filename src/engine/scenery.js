import { canvas, stipple } from './grain.js';
import { lerp, noise1d, seeded, smoothstep } from './maths.js';

const rgb = (hex) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));

/** A painted sheet the size of the view, at one dot per world unit. */
export function sheet(view, paint) {
  const c = canvas(view.width, view.height);
  paint(c.getContext('2d'), c.width, c.height);
  return c;
}

export function sky(ctx, w, h, stops, grain = '#ffffff', amount = 0.05) {
  const g = ctx.createLinearGradient(0, 0, 0, h);
  stops.forEach(([at, colour]) => g.addColorStop(at, colour));
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, w, h);
  ctx.globalAlpha = 0.5;
  ctx.drawImage(stipple(w, h, rgb(grain), (x, y) => amount * (0.4 + y / h)), 0, 0);
  ctx.globalAlpha = 1;
}

/** Sun or moon with a halo that breaks up into dots. */
export function disc(ctx, x, y, r, colour, halo = 4) {
  const size = r * halo;
  const [cr, cg, cb] = rgb(colour);
  const glow = ctx.createRadialGradient(x, y, r * 0.8, x, y, size);
  glow.addColorStop(0, `rgba(${cr},${cg},${cb},.38)`);
  glow.addColorStop(1, `rgba(${cr},${cg},${cb},0)`);
  ctx.fillStyle = glow;
  ctx.fillRect(x - size, y - size, size * 2, size * 2);
  ctx.globalAlpha = 0.55;
  ctx.drawImage(
    stipple(size * 2, size * 2, [cr, cg, cb], (px, py) => {
      const d = Math.hypot(px - size, py - size) / size;
      return d < 1 ? (1 - d) ** 2 * 0.45 : 0;
    }),
    x - size,
    y - size,
  );
  ctx.globalAlpha = 1;
  ctx.fillStyle = colour;
  ctx.beginPath();
  ctx.arc(x, y, r, 0, Math.PI * 2);
  ctx.fill();
}

/**
 * One range of hills: a flat shape, dotted light on its crest and dotted
 * haze towards its foot.
 */
export function ridge(ctx, w, h, { y, height, scale, seed, colour, light, haze, rough = 1, reach = 160 }) {
  const n = noise1d(seed);
  const crest = Float32Array.from({ length: w + 1 }, (_, x) =>
    y - height * (0.5 + 0.5 * n(x / scale)) - rough * (n(x / 41 + 90) * height * 0.13 + n(x / 13 + 200) * height * 0.04));
  const layer = canvas(w, h);
  const c = layer.getContext('2d');
  c.fillStyle = colour;
  c.beginPath();
  c.moveTo(0, h);
  crest.forEach((cy, x) => c.lineTo(x, cy));
  c.lineTo(w, h);
  c.fill();
  c.globalCompositeOperation = 'source-atop';
  if (light) {
    c.drawImage(stipple(w, h, rgb(light), (x, py) => {
      const down = py - crest[x];
      if (down < 0 || down > height) return 0;
      // Follow the slope sideways so that lit faces run down at an angle.
      const at = Math.max(0, Math.min(w, Math.round(x + down * 0.55)));
      const facing = smoothstep(-3, 7, crest[Math.min(w, at + 7)] - crest[Math.max(0, at - 7)]);
      return (1 - down / height) ** 2 * (0.12 + 0.6 * facing);
    }), 0, 0);
  }
  if (haze) {
    c.drawImage(stipple(w, h, rgb(haze), (x, py) => smoothstep(0, reach, py - crest[x] - height * 0.3) * 0.75), 0, 0);
  }
  ctx.drawImage(layer, 0, 0);
  return crest;
}

export function pine(ctx, x, y, size, colour) {
  ctx.fillStyle = colour;
  ctx.fillRect(x - size * 0.03, y - size * 0.15, size * 0.06, size * 0.18);
  for (let i = 0; i < 4; i++) {
    const top = y - size * (1 - i * 0.2);
    const half = size * lerp(0.13, 0.29, i / 3);
    ctx.beginPath();
    ctx.moveTo(x, top);
    ctx.lineTo(x + half, top + size * 0.31);
    ctx.quadraticCurveTo(x, top + size * 0.25, x - half, top + size * 0.31);
    ctx.fill();
  }
}

export function pines(ctx, crest, { from, to, count, size, colour, seed, sink = 6 }) {
  const rand = seeded(seed);
  for (let i = 0; i < count; i++) {
    const x = Math.floor(lerp(from, to, rand()));
    if (x < 0 || x >= crest.length) continue;
    pine(ctx, x, crest[x] + sink, size * (0.55 + rand() * 0.6), colour);
  }
}
