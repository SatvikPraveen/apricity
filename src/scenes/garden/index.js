import { canvas, stipple } from '../../engine/grain.js';
import { Hand, Hints } from '../../engine/hand.js';
import { clamp, ease, seeded, smoothstep } from '../../engine/maths.js';

const TINES = 7;
const GAP = 10;
const DETAIL = 1.5; // pixels of raked sand per world unit
const SAND = '#e3d5bd';

/** Each step keeps a picture of the sand, so fewer of them fit in memory. */
export const UNDO_STEPS = 8;

export default function garden(env) {
  const hand = new Hand();
  const hints = new Hints({
    rake: 'Press and drag to rake the sand',
    stone: 'Move a stone, and rings will settle around it',
    petals: 'Wave the cursor to blow the petals about',
    smooth: 'Double-click the sand to smooth a patch',
    aside: 'Carry a stone onto the moss to set it aside',
  });
  let W, H, bed, sand, raked, grain, frame;
  let stones = [];
  let petals = [];
  let held = null;
  let last = null;
  let angle = 0;
  let clock = 0;
  let commit = null; // makes the current press an undo step

  function resize(view) {
    const old = raked && { raked, W, H };
    W = view.width;
    H = view.height;
    const top = 84;
    bed = { x: 34, y: top, w: W - 68, h: H - top - 40 };
    raked = canvas(W * DETAIL, H * DETAIL);
    sand = raked.getContext('2d');
    if (old) {
      sand.drawImage(old.raked, 0, 0, raked.width, raked.height);
      for (const s of stones) {
        s.x *= W / old.W;
        s.y *= H / old.H;
      }
    }
    sand.scale(DETAIL, DETAIL);
    grain = stipple(W, H, [166, 142, 112], () => 0.085);
    frame = canvas(W, H);
    paintFrame(frame.getContext('2d'));
    if (old) return;
    sand.fillStyle = SAND;
    sand.fillRect(0, 0, W, H);
    // Start with calm, straight lines across the bed.
    const wide = TINES * GAP;
    for (let y = bed.y + wide / 2; y < bed.y + bed.h + wide; y += wide) stroke(bed.x - 10, y, bed.x + bed.w + 10, y, 0);
    const rand = seeded(12);
    stones = [[0.27, 0.42, 50, 0], [0.335, 0.53, 26, 1], [0.7, 0.62, 62, 2], [0.61, 0.26, 21, 3]].map(([x, y, r, seed]) => makeStone(bed.x + bed.w * x, bed.y + bed.h * y, r, seed));
    for (const s of stones) for (let i = 1; i <= 5; i++) ring(s, i);
    petals = Array.from({ length: env.calm ? 14 : 30 }, () => ({ x: rand() * W, y: rand() * H, vx: 0, vy: 0, a: rand() * 7, h: 0, s: 0.7 + rand() * 0.5 }));
  }

  function paintFrame(ctx) {
    ctx.fillStyle = '#4b433f';
    ctx.fillRect(0, 0, W, H);
    ctx.drawImage(stipple(W, H, [112, 123, 92], (x, y) => 0.3 + 0.25 * Math.sin(x / 29) * Math.sin(y / 23)), 0, 0);
    ctx.drawImage(stipple(W, H, [43, 48, 43], () => 0.25), 0, 0);
    ctx.fillStyle = '#6e4c3b';
    ctx.fillRect(bed.x - 13, bed.y - 13, bed.w + 26, bed.h + 26);
    ctx.globalCompositeOperation = 'source-atop';
    ctx.fillStyle = 'rgba(38,22,20,.28)';
    ctx.fillRect(bed.x - 13, bed.y + bed.h + 6, bed.w + 26, 7);
    ctx.fillStyle = 'rgba(240,190,140,.22)';
    ctx.fillRect(bed.x - 13, bed.y - 13, bed.w + 26, 3);
    ctx.globalCompositeOperation = 'source-over';
    ctx.clearRect(bed.x, bed.y, bed.w, bed.h);
  }

  function makeStone(x, y, r, seed) {
    const rand = seeded(seed * 77 + 5);
    const outline = Array.from({ length: 9 }, (_, i) => {
      const a = (i / 9) * Math.PI * 2;
      const k = 0.86 + rand() * 0.2;
      return [Math.cos(a) * r * 1.12 * k, Math.sin(a) * r * 0.9 * k];
    });
    const size = Math.ceil(r * 2.8);
    const picture = canvas(size * 2, size * 2);
    const c = picture.getContext('2d');
    c.scale(2, 2);
    c.translate(size / 2, size / 2);
    c.beginPath();
    for (let i = 0; i <= 9; i++) {
      const [ax, ay] = outline[i % 9];
      const [bx, by] = outline[(i + 1) % 9];
      if (i === 0) c.moveTo((ax + bx) / 2, (ay + by) / 2);
      else c.quadraticCurveTo(ax, ay, (ax + bx) / 2, (ay + by) / 2);
    }
    c.fillStyle = ['#6f7377', '#85807b', '#5f666b', '#918a80'][seed % 4];
    c.fill();
    c.globalCompositeOperation = 'source-atop';
    c.drawImage(stipple(size, size, [228, 222, 208], (px, py) => 0.55 * (1 - smoothstep(0.1, 0.85, Math.hypot(px - size * 0.36, py - size * 0.32) / (r * 1.3)))), -size / 2, -size / 2);
    c.drawImage(stipple(size, size, [38, 42, 50], (px, py) => 0.75 * smoothstep(0.5, 1.35, Math.hypot(px - size * 0.36, py - size * 0.32) / (r * 1.3))), -size / 2, -size / 2);
    if (seed % 2 === 0) c.drawImage(stipple(size, size, [118, 139, 84], (px, py) => 0.6 * (1 - smoothstep(0.1, 0.55, Math.hypot(px - size * 0.68, py - size * 0.4) / r))), -size / 2, -size / 2);
    return { x, y, r, picture, size, growing: 0, lift: 0 };
  }

  /** One furrow is a shadow and a lit edge, side by side. */
  function furrow(trace, dx, dy) {
    sand.lineCap = 'butt';
    for (const [colour, width, shift] of [['#b79f7d', 3.4, 0], ['#f6ecd9', 2.2, 2.9]]) {
      sand.strokeStyle = colour;
      sand.lineWidth = width;
      sand.beginPath();
      trace(dx * shift, dy * shift);
      sand.stroke();
    }
  }

  function stroke(x0, y0, x1, y1, a) {
    const nx = -Math.sin(a);
    const ny = Math.cos(a);
    // Smooth the band first, reaching back slightly so joins do not show.
    const half = (TINES * GAP) / 2;
    const bx = Math.cos(a) * 1.5;
    const by = Math.sin(a) * 1.5;
    sand.fillStyle = SAND;
    sand.beginPath();
    sand.moveTo(x0 + nx * half - bx, y0 + ny * half - by);
    sand.lineTo(x1 + nx * half + bx, y1 + ny * half + by);
    sand.lineTo(x1 - nx * half + bx, y1 - ny * half + by);
    sand.lineTo(x0 - nx * half - bx, y0 - ny * half - by);
    sand.fill();
    for (let i = 0; i < TINES; i++) {
      const o = (i - (TINES - 1) / 2) * GAP;
      furrow((sx, sy) => {
        sand.moveTo(x0 + nx * o - bx + sx, y0 + ny * o - by + sy);
        sand.lineTo(x1 + nx * o + bx + sx, y1 + ny * o + by + sy);
      }, 0.45, 0.9);
    }
  }

  function ring(s, i, from = 0, to = Math.PI * 2) {
    const rx = s.r * 1.1 + i * GAP;
    const ry = s.r * 0.9 + i * GAP;
    sand.strokeStyle = SAND;
    sand.lineWidth = GAP + 1;
    sand.beginPath();
    sand.ellipse(s.x, s.y, rx, ry, 0, from, to);
    sand.stroke();
    furrow((sx, sy) => sand.ellipse(s.x + sx, s.y + sy, rx, ry, 0, from, to), 0.45, 0.9);
  }

  /** A stone set aside on the moss is drawn smaller, to fit the border. */
  const shrink = (s) => 1 - (s.aside ?? 0) * (1 - 15 / s.r);
  const stoneAt = (x, y) => stones.find((s) => Math.hypot((x - s.x) / 1.1, (y - s.y) / 0.9) < s.r * shrink(s) + 3);

  function smooth(x, y) {
    commit?.();
    sand.fillStyle = SAND;
    sand.beginPath();
    for (let i = 0; i <= 40; i++) {
      const a = (i / 40) * Math.PI * 2;
      const r = 66 + Math.sin(a * 5 + x) * 3 + Math.sin(a * 9 + y) * 2;
      sand.lineTo(x + Math.cos(a) * r, y + Math.sin(a) * r * 0.9);
    }
    sand.fill();
    env.sound.rub(0.5, 0.2);
    hints.done('smooth');
  }
  const inBed = (x, y, m = 0) => x > bed.x + m && x < bed.x + bed.w - m && y > bed.y + m && y < bed.y + bed.h - m;

  /** The nearest place on the moss, at the sides or below. */
  function border(x, y) {
    const mid = bed.y + bed.h + 26;
    if (y > bed.y + bed.h - 4) return { x: clamp(x, 18, W - 18), y: mid };
    return { x: x < W / 2 ? 11 : W - 11, y: clamp(y, bed.y + 20, mid) };
  }

  function update(dt, pointer) {
    hand.update(pointer, dt);
    clock += dt;
    if (hand.pressed) {
      const { x, y } = hand.pressed;
      commit = env.prepare();
      held = stoneAt(x, y) ?? null;
      if (!held && hand.pressed.double && inBed(x, y)) smooth(x, y);
      if (held) {
        if (!held.aside) commit(); // even a touch draws its rings afresh
        held.growing = 0;
        held.ox = held.x - x;
        held.oy = held.y - y;
        // The stone leaves smooth sand where it lay.
        held.bare = !held.aside;
        sand.fillStyle = SAND;
        sand.beginPath();
        sand.ellipse(held.x, held.y, held.r * 1.1 + 5, held.r * 0.9 + 5, 0, 0, 7);
        if (held.bare) sand.fill();
      } else last = null;
    }
    let raking = 0;
    if (held) {
      if (hand.speed > 25) commit?.();
      const m = held.r * 0.9;
      const moss = !inBed(hand.x, Math.max(hand.y, bed.y + 1), 4);
      const [x, y] = [hand.x + held.ox, hand.y + held.oy];
      const goal = moss ? border(hand.x, hand.y) : { x: clamp(x, bed.x + m, bed.x + bed.w - m), y: clamp(y, bed.y + m, bed.y + bed.h - m) };
      held.x += (goal.x - held.x) * ease(15, dt);
      held.y += (goal.y - held.y) * ease(15, dt);
      held.aside = (held.aside ?? 0) + ((moss ? 1 : 0) - (held.aside ?? 0)) * ease(11, dt);
      if (hand.released || !hand.down) {
        const moss = !inBed(hand.x, Math.max(hand.y, bed.y + 1), 4);
        held.growing = moss ? 0 : 0.01;
        held.aside = moss ? 1 : 0;
        if (moss) Object.assign(held, border(hand.x, hand.y));
        hints.done(moss ? 'aside' : 'stone');
        held = null;
        env.sound.thump(0.2);
      }
    } else if (hand.down && inBed(hand.x, hand.y, -20)) {
      last ??= { x: hand.x, y: hand.y, first: true };
      const dx = hand.x - last.x;
      const dy = hand.y - last.y;
      const d = Math.hypot(dx, dy);
      if (d > 2.5) {
        commit?.();
        const want = Math.atan2(dy, dx);
        // The rake turns with the hand, but not instantly, so curves are round.
        const turn = Math.atan2(Math.sin(want - angle), Math.cos(want - angle));
        const before = angle;
        angle = last.first ? want : angle + turn * Math.min(1, d / 16);
        const parts = Math.max(1, Math.ceil(Math.abs(angle - before) / 0.05));
        for (let i = 0; i < parts; i++) {
          const a = last.first ? angle : before + ((angle - before) * (i + 1)) / parts;
          stroke(last.x + (dx * i) / parts, last.y + (dy * i) / parts, last.x + (dx * (i + 1)) / parts, last.y + (dy * (i + 1)) / parts, a);
        }
        last = { x: hand.x, y: hand.y, far: (last.far ?? 0) + d };
        if (last.far > 260) hints.done('rake');
      }
      raking = clamp(hand.speed / 700, 0, 0.7);
    } else last = null;
    env.sound.rub(raking, 0.15);

    for (const s of stones) {
      s.lift += ((s === held ? 1 : 0) - s.lift) * ease(14, dt);
      if (s.growing > 0 && s.growing < 5) {
        const before = s.growing;
        s.growing = Math.min(5, s.growing + dt * 2.2);
        for (let i = Math.floor(before); i < s.growing; i++) {
          const from = Math.max(0, before - i) * Math.PI * 2;
          const to = Math.min(1, s.growing - i) * Math.PI * 2;
          if (to > from) ring(s, i + 1, from - 0.03, to);
        }
        if (Math.floor(before) !== Math.floor(s.growing)) env.sound.chime(330 + 55 * Math.floor(s.growing), 0.03);
      }
    }
    for (const p of petals) {
      const push = hand.down ? 0 : hand.near(p.x, p.y, 105) * clamp(hand.speed / 350, 0, 2.5);
      if (push > 0.4) hints.done('petals');
      p.vx += hand.vx * push * dt * 2.5 + Math.sin(clock * 0.3 + p.s * 9) * 1.5 * dt;
      p.vy += hand.vy * push * dt * 2.5 + 1.2 * dt;
      p.h += (Math.min(1, push) - p.h) * ease(3, dt);
      const drag = Math.exp(-(2.4 - p.h * 1.4) * dt);
      p.vx *= drag;
      p.vy *= drag;
      p.a += (p.vx + p.vy) * 0.02 * dt;
      p.x = (p.x + p.vx * dt + W) % W;
      p.y = (p.y + p.vy * dt + H) % H;
    }
  }

  function draw(ctx) {
    ctx.drawImage(raked, 0, 0, W, H);
    ctx.drawImage(grain, 0, 0, W, H);
    for (const s of stones) if (!(s.aside > 0.02) && s !== held) drawStone(ctx, s);
    ctx.drawImage(frame, 0, 0, W, H);
    for (const s of stones) if (s.aside > 0.02 || s === held) drawStone(ctx, s);
    drawPetals(ctx);
    if (hand.down && !held && last) rake(ctx);
  }

  function drawStone(ctx, s) {
    const up = s.lift * 12;
    const k = shrink(s);
    ctx.save();
    ctx.translate(s.x, s.y);
    ctx.scale(k, k);
    ctx.fillStyle = `rgba(72,54,44,${0.38 - s.lift * 0.12})`;
    ctx.beginPath();
    ctx.ellipse(6 + up * 0.8, 8 + up, s.r * 1.08, s.r * 0.88, 0, 0, 7);
    ctx.fill();
    ctx.drawImage(s.picture, -s.size / 2, -s.size / 2 - up * 0.5, s.size, s.size);
    ctx.restore();
  }

  function drawPetals(ctx) {
    for (const p of petals) {
      ctx.save();
      ctx.translate(p.x + 2 + p.h * 9, p.y + 2 + p.h * 9);
      ctx.rotate(p.a);
      ctx.fillStyle = 'rgba(72,48,44,.25)';
      petal(ctx, p.s);
      ctx.restore();
      ctx.save();
      ctx.translate(p.x, p.y);
      ctx.rotate(p.a);
      ctx.fillStyle = '#efb3b0';
      petal(ctx, p.s);
      ctx.restore();
    }
  }

  function petal(ctx, s) {
    ctx.beginPath();
    ctx.moveTo(-6 * s, 0);
    ctx.quadraticCurveTo(-1 * s, -6 * s, 6 * s, -2.4 * s);
    ctx.lineTo(4.4 * s, 0);
    ctx.lineTo(6 * s, 2.4 * s);
    ctx.quadraticCurveTo(-1 * s, 6 * s, -6 * s, 0);
    ctx.fill();
  }

  function rake(ctx) {
    ctx.save();
    ctx.translate(hand.x, hand.y);
    ctx.rotate(angle);
    ctx.strokeStyle = '#8a5a3c';
    ctx.lineCap = 'round';
    ctx.lineWidth = 7;
    const half = (TINES * GAP) / 2;
    ctx.beginPath();
    ctx.moveTo(4, -half);
    ctx.lineTo(4, half);
    ctx.moveTo(4, 0);
    ctx.lineTo(150, 0);
    ctx.stroke();
    ctx.lineWidth = 3;
    ctx.beginPath();
    for (let i = 0; i < TINES; i++) {
      const y = (i - (TINES - 1) / 2) * GAP;
      ctx.moveTo(4, y);
      ctx.lineTo(-4, y);
    }
    ctx.stroke();
    ctx.restore();
  }

  function capture() {
    const picture = canvas(raked.width, raked.height);
    picture.getContext('2d').drawImage(raked, 0, 0);
    return { W, H, picture, stones: stones.map((s) => ({ ...s, growing: s.growing > 0 ? 5 : 0 })), growing: stones.map((s) => s.growing) };
  }

  function restore(state) {
    held = last = commit = null;
    stones = state.stones.map((s) => ({ ...s, x: (s.x * W) / state.W, y: (s.y * H) / state.H }));
    sand.drawImage(state.picture, 0, 0, W, H);
    // Rings that were still being drawn are finished at once.
    stones.forEach((s, i) => {
      if (state.growing[i] > 0 && state.growing[i] < 5) for (let n = 1; n <= 5; n++) ring(s, n);
    });
  }

  return {
    resize, update, draw, capture, restore,
    ambience: { frequency: 420, volume: 0.045, wander: 0.025 },
    hint: () => hints.next(),
    cursor: () => (held ? 'grabbing' : hand.down && last ? 'none' : stoneAt(hand.x, hand.y) ? 'grab' : 'default'),
    state: () => ({ stones, petals, bed, sand: raked }),
  };
}
