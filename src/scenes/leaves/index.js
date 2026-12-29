import { canvas, stipple } from '../../engine/grain.js';
import { Hand, Hints } from '../../engine/hand.js';
import { Sweep } from '../../engine/history.js';
import { clamp, ease, noise1d, seeded, smoothstep } from '../../engine/maths.js';
import { disc, ridge, sheet, sky } from '../../engine/scenery.js';

const COLOURS = ['#d9622f', '#e8953c', '#c23f2e', '#eab54a', '#a5552f', '#d97b3a'];
const BIN = 13;
const LAYER = 2.6; // height each leaf adds to a pile
const LIFT = 620; // hand speed above which leaves fly instead of slide

export default function leaves(env) {
  const hand = new Hand();
  const hints = new Hints({
    sweep: 'Move slowly along the ground to sweep the leaves together',
    scatter: 'Now swipe through the pile, fast',
    gust: 'Click for a burst of wind',
    away: 'Sweep leaves off the side to clear them away',
  });
  let W, H, backdrop, ground, bins, total, sprites;
  let list = [];
  let clock = 0;
  let shed = 0;
  let fallen = 0;
  let cleared = 0;
  const sweep = new Sweep(() => env.mark());

  const most = () => clamp(Math.round(W / 3.2), 240, 460);
  const soil = (x) => ground[clamp(Math.round(x), 0, ground.length - 1)];
  const bin = (x) => clamp(Math.floor(x / BIN), 0, bins.length - 1);

  function resize(view) {
    const ratio = W ? view.width / W : 1;
    const shift = H ? view.height - H : 0;
    W = view.width;
    H = view.height;
    const n = noise1d(9);
    ground = Float32Array.from({ length: Math.ceil(W) + 1 }, (_, x) => H * 0.83 + n(x / 190) * 13);
    bins = new Float32Array(Math.ceil(W / BIN));
    total = new Float32Array(bins.length);
    sprites = COLOURS.flatMap((c) => [0, 1, 2].map((shape) => sprite(c, shape)));
    backdrop = sheet(view, paint);
    for (const l of list) {
      l.x *= ratio;
      l.y += shift;
    }
    while (list.length < most() * 0.75) {
      const l = fresh();
      l.y = soil(l.x);
      l.rest = true;
    }
  }

  function sprite(colour, shape) {
    const c = canvas(44, 44);
    const x = c.getContext('2d');
    x.translate(22, 22);
    x.fillStyle = colour;
    x.beginPath();
    if (shape === 0) {
      x.moveTo(-17, 0);
      x.quadraticCurveTo(-2, -15, 17, 0);
      x.quadraticCurveTo(-2, 15, -17, 0);
    } else if (shape === 1) {
      // Maple: five points with notches between them
      for (let i = 0; i < 11; i++) {
        const a = -2.35 + (i / 10) * 4.7;
        const r = i % 2 ? 8 : 18 - Math.abs(i - 5) * 0.9;
        x.lineTo(Math.cos(a) * r, Math.sin(a) * r);
      }
      x.lineTo(-7, 0);
    } else {
      for (let i = 0; i <= 24; i++) {
        const t = (i / 24) * Math.PI * 2;
        const r = 1 + 0.17 * Math.cos(t * 6);
        x.lineTo(Math.cos(t) * 16 * r, Math.sin(t) * 8.5 * r);
      }
    }
    x.fill();
    x.globalCompositeOperation = 'source-atop';
    x.drawImage(stipple(44, 44, [92, 34, 26], (_, y) => 0.05 + smoothstep(18, 40, y) * 0.5), -22, -22);
    x.globalCompositeOperation = 'source-over';
    x.strokeStyle = 'rgba(84,34,26,.7)';
    x.lineWidth = 1.4;
    x.beginPath();
    x.moveTo(-21, 1);
    x.lineTo(11, 0);
    x.stroke();
    return c;
  }

  function paint(ctx, w, h) {
    const rand = seeded(41);
    sky(ctx, w, h, [[0, '#7b6d83'], [0.35, '#c99488'], [0.65, '#f3c98e'], [1, '#e8b377']], '#fff0cf', 0.09);
    disc(ctx, w * 0.3, h * 0.42, 32, '#fff0c4', 8);
    ridge(ctx, w, h, { y: h * 0.7, height: 90, scale: 210, seed: 6, colour: '#c08569', light: '#f0b678', haze: '#eebe8d', reach: 90 });
    ridge(ctx, w, h, { y: h * 0.78, height: 75, scale: 140, seed: 15, colour: '#9a5f52', light: '#d98d58', haze: '#d79c74', reach: 90 });
    for (const [at, size] of [[0.04, 1.2], [0.2, 0.75], [0.55, 0.7], [0.78, 1], [0.97, 1.25]]) {
      const x = w * at;
      const y = h * 0.86;
      const reach = h * 0.62 * size;
      ctx.strokeStyle = size > 0.9 ? '#4b3039' : '#7a4c47';
      ctx.lineCap = 'round';
      const twig = (x0, y0, angle, length, width) => {
        const x1 = x0 + Math.cos(angle) * length;
        const y1 = y0 + Math.sin(angle) * length;
        ctx.lineWidth = width;
        ctx.beginPath();
        ctx.moveTo(x0, y0);
        ctx.quadraticCurveTo(x0 + Math.cos(angle) * length * 0.5 + 5, y0 + Math.sin(angle) * length * 0.5, x1, y1);
        ctx.stroke();
        if (width > 2.2) for (const turn of [-0.52, 0.06, 0.55]) twig(x1, y1, angle + turn * (0.75 + rand() * 0.6), length * (0.58 + rand() * 0.18), width * 0.55);
        else crown.push([x1, y1]);
      };
      const crown = [];
      twig(x, y, -Math.PI / 2, reach * 0.42, 24 * size);
      const canopy = canvas(w, h);
      const c = canopy.getContext('2d');
      for (const [cx, cy] of crown) {
        for (let i = 0; i < 26; i++) {
          c.fillStyle = COLOURS[Math.floor(rand() * COLOURS.length)];
          c.globalAlpha = size > 0.9 ? 0.92 : 0.6;
          const a = rand() * 7;
          const r = Math.sqrt(rand()) * 46 * size;
          c.beginPath();
          c.ellipse(cx + Math.cos(a) * r, cy + Math.sin(a) * r * 0.75, 6 * size, 3.4 * size, rand() * 3, 0, 7);
          c.fill();
        }
      }
      ctx.drawImage(canopy, 0, 0);
    }
    const land = canvas(w, h);
    const l = land.getContext('2d');
    l.fillStyle = '#8b5a40';
    l.beginPath();
    l.moveTo(0, h);
    ground.forEach((y, x) => l.lineTo(x, y - 3));
    l.lineTo(w, h);
    l.fill();
    l.globalCompositeOperation = 'source-atop';
    l.drawImage(stipple(w, h, [240, 178, 104], (x, y) => 0.4 * (1 - smoothstep(0, 34, y - soil(x)))), 0, 0);
    l.drawImage(stipple(w, h, [62, 35, 36], (x, y) => 0.08 + smoothstep(h * 0.83, h, y) * 0.55), 0, 0);
    ctx.drawImage(land, 0, 0);
  }

  function fresh() {
    const l = {
      id: ++fallen, x: Math.random() * W, y: -20 - Math.random() * 60, vx: 0, vy: 0, angle: Math.random() * 7, spin: 0,
      flip: Math.random() * 7, size: 0.42 + Math.random() * 0.24, look: Math.floor(Math.random() * sprites.length), rest: false, still: 0,
    };
    list.push(l);
    return l;
  }

  function update(dt, pointer) {
    hand.update(pointer, dt);
    clock += dt;
    shed += dt * (env.calm ? 0.7 : 2);
    if (shed > 1) {
      shed = 0;
      if (list.length < most()) fresh();
    }
    sweep.update(dt);
    if (hand.pressed) {
      const { x, y } = hand.pressed;
      if (list.some((l) => Math.hypot(l.x - x, l.y - y - 25) < 190)) env.mark();
      let moved = 0;
      for (const l of list) {
        const dx = l.x - x;
        const dy = l.y - y - 25;
        const d = Math.hypot(dx, dy);
        const power = Math.max(0, 1 - d / 190);
        if (!power) continue;
        l.rest = false;
        l.still = 0;
        l.vx += (dx / (d + 20)) * 620 * power + (Math.random() - 0.5) * 120;
        l.vy += -260 * power - Math.random() * 230 * power;
        moved++;
      }
      if (moved > 8) hints.done('gust');
      env.sound.thump(0.35);
    }

    // Count what is lying where, so that leaves lie on top of one another.
    total.set(bins); // heights a moment ago
    bins.fill(0);
    let sliding = 0;
    let thrown = 0;
    for (const l of list) {
      if (!l.rest) continue;
      const i = bin(l.x);
      const under = bins[i];
      // Leaves above a lower neighbour slide down to it, which rounds the pile.
      const [l0, r0] = [total[i - 1] ?? Infinity, total[i + 1] ?? Infinity];
      const lower = Math.min(l0, r0);
      if (total[i] > lower + BIN * 0.62 && under > Math.max(lower, total[i] - LAYER * 5)) {
        // Only the top few go at once; a whole column would leap back and forth.
        // With room on both sides, leave by the nearer one, or it would dither.
        const both = Math.max(l0, r0) < total[i] - BIN * 0.62;
        const left = both ? l.x < (i + 0.5) * BIN : l0 < r0;
        l.x += (left ? -1 : 1) * (120 + Math.min(700, (total[i] - lower) * 14)) * dt;
      }
      bins[i] += LAYER;
      l.y += (soil(l.x) - under - l.y) * ease(14, dt);

      const low = hand.present && hand.y > soil(l.x) - total[i] - 34 && hand.y < H;
      const dx = l.x - hand.x;
      // A tall pile is pushed from further away than a thin scatter.
      const reach = 34 + total[i] * 0.8;
      if (low && Math.abs(dx) < reach && Math.abs(hand.vx) > 12) {
        const dir = Math.sign(hand.vx);
        sweep.touch();
        if (Math.abs(hand.vx) > LIFT) {
          if (Math.random() < dt * 26) {
            l.rest = false;
            l.still = 0;
            l.vx = hand.vx * (0.25 + Math.random() * 0.5);
            l.vy = -120 - Math.random() * Math.min(520, Math.abs(hand.vx) * 0.42);
            thrown++;
          }
        } else if (dx * dir > -26) {
          const before = l.x;
          const side = dir < 0 ? hand.x : W - hand.x;
          // Right at the side, the whole armful goes over the edge.
          const push = dx * dir < 0 || side < 60 ? 1.12 : 1.12 * (1 - (dx * dir) / reach);
          l.x += hand.vx * dt * push;
          if (l.x < 4 || l.x > W - 4) l.away = true;
          l.angle += (l.x - before) * 0.03;
          sliding++;
        }
      }
    }
    const before = list.length;
    list = list.filter((l) => !l.away);
    cleared += before - list.length;
    if (cleared > 20) hints.done('away');
    if (sliding > 25) hints.done('sweep');
    if (thrown > 6) hints.done('scatter');
    env.sound.rub(sliding ? clamp(hand.speed / 800, 0, 0.7) * Math.min(1, sliding / 12) : clamp(thrown / 8, 0, 0.8), 0.1);

    for (const l of list) if (!l.rest) fly(l, dt);
    // Old leaves crumble away once the ground is full, so new ones can fall.
    if (list.length >= most() && Math.random() < dt * 0.5) list.splice(list.findIndex((l) => l.rest), 1);
  }

  function fly(l, dt) {
    const breeze = Math.sin(clock * 0.4 + l.y / 150) * 18;
    const near = hand.near(l.x, l.y, 125);
    const push = near * clamp(hand.speed / 300, 0, 3);
    l.vx += (breeze - l.vx) * ease(1.1, dt) + hand.vx * push * dt * 2.4;
    l.vy += hand.vy * push * dt * 2.4;
    l.flip += dt * (2.4 + Math.abs(l.vx) * 0.012);
    // Flutter: leaves rock from side to side as they come down.
    l.vx += Math.cos(l.flip) * 95 * dt;
    l.vy += (62 + Math.sin(l.flip * 2) * 26 - l.vy) * ease(l.vy < 0 ? 1.5 : 2.6, dt);
    l.angle += (Math.cos(l.flip) * 1.3 + l.vx * 0.008) * dt;
    l.x += l.vx * dt;
    l.y += l.vy * dt;
    if (l.x < 6 || l.x > W - 6) {
      // Thrown leaves leave; drifting ones are kept in.
      if (Math.abs(l.vx) > 170) l.away = l.x < -25 || l.x > W + 25;
      else {
        l.x = clamp(l.x, 6, W - 6);
        l.vx *= -0.3;
      }
    }
    if (l.vy > 0 && l.y > soil(l.x) - bins[bin(l.x)]) {
      l.rest = true;
      l.vx = l.vy = 0;
    }
  }

  function draw(ctx) {
    ctx.drawImage(backdrop, 0, 0, W, H);
    for (const l of list) {
      const turn = l.rest ? 0.62 : 0.25 + 0.75 * Math.abs(Math.sin(l.flip));
      ctx.save();
      ctx.translate(l.x, l.y - 2);
      if (l.rest) ctx.scale(1, turn);
      ctx.rotate(l.angle);
      if (!l.rest) ctx.scale(1, turn);
      ctx.drawImage(sprites[l.look], -22 * l.size, -22 * l.size, 44 * l.size, 44 * l.size);
      ctx.restore();
    }
  }

  const capture = () => ({ W, H, list: structuredClone(list) });

  function restore(state, key) {
    const now = { width: W, height: H };
    const kept = structuredClone(state.list);
    // Leaves that have come down since then stay: that was the weather.
    const known = new Set(kept.map((l) => l.id));
    const since = key === 'all' ? [] : list.filter((l) => !known.has(l.id));
    fallen = Math.max(fallen, ...known); // numbers stay unique
    list = [...kept, ...since.slice(0, Math.max(0, most() - kept.length))];
    if (state.W === W && state.H === H) return;
    ({ W, H } = state);
    resize(now);
  }

  return {
    resize, update, draw, capture, restore,
    ambience: { frequency: 620, volume: 0.07, wander: 0.045 },
    hint: () => hints.next(),
    state: () => ({ list, highest: Math.max(...bins), flying: list.filter((l) => !l.rest).length, soil }),
  };
}
