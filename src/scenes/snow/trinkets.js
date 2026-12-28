/**
 * Things to dress a snowman with. Each is drawn as if the ball it sits on had
 * a radius of 1, centred on its own handle.
 */
const path = (ctx, colour, points) => {
  ctx.fillStyle = colour;
  ctx.beginPath();
  points.forEach(([x, y], i) => (i ? ctx.lineTo(x, y) : ctx.moveTo(x, y)));
  ctx.closePath();
  ctx.fill();
};

export const TRINKETS = {
  hat: {
    reach: 0.55,
    draw(ctx) {
      ctx.fillStyle = '#2c2a35';
      ctx.beginPath();
      ctx.ellipse(0, 0, 0.78, 0.13, 0, 0, Math.PI * 2);
      ctx.fill();
      path(ctx, '#34323f', [[-0.5, 0], [-0.44, -0.82], [0.44, -0.82], [0.5, 0]]);
      path(ctx, '#d0704a', [[-0.5, -0.02], [-0.485, -0.23], [0.485, -0.23], [0.5, -0.02]]);
    },
    // Hats always go on top, tilted by how far off centre they were dropped.
    place: (dx) => {
      const lean = Math.max(-0.4, Math.min(0.4, dx));
      return { x: lean, y: -Math.sqrt(1 - lean * lean) + 0.12, angle: lean * 0.9 };
    },
  },
  scarf: {
    reach: 0.6,
    draw(ctx) {
      path(ctx, '#a8432f', [[0.3, 0.05], [0.62, 0.0], [0.74, 0.72], [0.44, 0.76]]);
      ctx.strokeStyle = '#c9573c';
      ctx.lineWidth = 0.27;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(-0.66, -0.1);
      ctx.quadraticCurveTo(0, 0.24, 0.66, -0.1);
      ctx.stroke();
      ctx.strokeStyle = '#f0c49a';
      ctx.lineWidth = 0.05;
      for (const x of [-0.42, -0.14, 0.14, 0.42]) {
        ctx.beginPath();
        ctx.moveTo(x, -0.08);
        ctx.lineTo(x * 1.08, 0.16);
        ctx.stroke();
      }
    },
    place: () => ({ x: 0, y: 0.72, angle: 0 }),
  },
  carrot: {
    reach: 0.32,
    draw(ctx) {
      path(ctx, '#e0803a', [[-0.08, -0.13], [0.72, 0.05], [-0.08, 0.14], [-0.14, 0]]);
      path(ctx, '#c4672a', [[0.1, 0], [0.72, 0.05], [-0.08, 0.14]]);
    },
    place: (dx, dy) => ({ ...within(dx, dy, 0.75), angle: 0 }),
  },
  twig: {
    reach: 0.5,
    draw(ctx) {
      ctx.strokeStyle = '#4d3a36';
      ctx.lineCap = 'round';
      const line = (w, ...p) => {
        ctx.lineWidth = w;
        ctx.beginPath();
        ctx.moveTo(p[0], p[1]);
        ctx.lineTo(p[2], p[3]);
        ctx.stroke();
      };
      line(0.08, -0.1, 0, 0.9, -0.06);
      line(0.06, 0.55, -0.04, 0.82, -0.32);
      line(0.05, 0.62, -0.04, 0.88, 0.17);
    },
    place: (dx, dy) => {
      const angle = Math.atan2(dy, dx);
      return { x: Math.cos(angle) * 0.86, y: Math.sin(angle) * 0.86, angle };
    },
  },
  coal: {
    reach: 0.2,
    draw(ctx) {
      path(ctx, '#2a2831', [[-0.1, -0.03], [-0.03, -0.11], [0.08, -0.08], [0.11, 0.03], [0.03, 0.1], [-0.08, 0.08]]);
      path(ctx, '#55515f', [[-0.04, -0.06], [0.03, -0.07], [0.02, -0.03]]);
    },
    place: (dx, dy) => ({ ...within(dx, dy, 0.85), angle: 0 }),
  },
};

function within(x, y, limit) {
  const d = Math.hypot(x, y);
  const k = d > limit ? limit / d : 1;
  return { x: x * k, y: y * k };
}

export const SLED = { from: 34, length: 190, slots: ['hat', 'scarf', 'carrot', 'twig', 'coal'] };
/** Resting size and tilt of each trinket as it lies on the sled. */
export const ON_SLED = {
  hat: { size: 20, dy: 0, angle: 0 },
  scarf: { size: 21, dy: -13, angle: 0 },
  carrot: { size: 27, dy: -6, angle: -0.5 },
  twig: { size: 30, dy: -5, angle: -1.0 },
  coal: { size: 50, dy: -5, angle: 0 },
};
export const slotX = (i) => SLED.from + 28 + i * 35;

export function drawSled(ctx, y, tilt) {
  ctx.save();
  ctx.translate(SLED.from + SLED.length / 2, y);
  ctx.rotate(tilt);
  ctx.translate(-SLED.length / 2, 0);
  ctx.strokeStyle = '#6d4334';
  ctx.lineWidth = 5;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(4, 0);
  ctx.lineTo(SLED.length, 0);
  ctx.quadraticCurveTo(SLED.length + 20, -2, SLED.length + 16, -26);
  ctx.stroke();
  ctx.fillStyle = '#6d4334';
  for (const x of [26, 92, 158]) ctx.fillRect(x, -18, 6, 18);
  ctx.fillStyle = '#a5694c';
  ctx.fillRect(0, -25, SLED.length + 6, 9);
  ctx.fillStyle = '#c98a66';
  ctx.fillRect(0, -25, SLED.length + 6, 3);
  ctx.restore();
}
