import { canvas, stipple } from '../../engine/grain.js';
import { Hand, Hints } from '../../engine/hand.js';
import { Sweep } from '../../engine/history.js';
import { clamp, ease, lerp, noise1d, seeded, smoothstep } from '../../engine/maths.js';
import { disc, ridge, sheet, sky } from '../../engine/scenery.js';

const SEEDS = 38;
const GROW = 24; // seconds from landing to a full clock of seeds
const MOST = 30;

export default function dandelions(env) {
  const hand = new Hand();
  const hints = new Hints({
    blow: 'Sweep the cursor past a dandelion to blow its seeds away',
    guide: 'Keep moving to carry the seeds on the wind',
    grow: 'Wait and watch: new flowers grow where they land',
    pick: 'Press a stem and pull up to pick the flower',
  });
  let W, H, backdrop, soil, blades;
  let flowers = [];
  let seeds = [];
  let clock = 0;
  let sprouted = 0;
  let pull = null; // { f, x, y, commit }: the stem in the hand
  const sweep = new Sweep(() => env.mark());

  const groundAt = (x) => soil[clamp(Math.round(x), 0, soil.length - 1)];

  function resize(view) {
    const ratio = W ? view.width / W : 1;
    W = view.width;
    H = view.height;
    const n = noise1d(33);
    soil = Float32Array.from({ length: Math.ceil(W) + 1 }, (_, x) => H * 0.87 + n(x / 170) * 12);
    for (const f of flowers) f.x *= ratio;
    const rand = seeded(7);
    blades = Array.from({ length: Math.round(W / 6) }, () => {
      const x = rand() * W;
      return { x, h: 22 + rand() * 52, lean: (rand() - 0.5) * 17, bend: 0, tone: Math.floor(rand() * 3) };
    });
    backdrop = sheet(view, (ctx, w, h) => {
      sky(ctx, w, h, [[0, '#57749a'], [0.35, '#a3aebd'], [0.62, '#f2d5a8'], [0.8, '#f5bd86']], '#fff3d6', 0.09);
      disc(ctx, w * 0.24, h * 0.5, 36, '#fff3cd', 8);
      ridge(ctx, w, h, { y: h * 0.72, height: 85, scale: 260, seed: 18, colour: '#8c9c8a', light: '#ecc88f', haze: '#d6c396', reach: 90, rough: 0.4 });
      ridge(ctx, w, h, { y: h * 0.8, height: 62, scale: 200, seed: 29, colour: '#697f64', light: '#cdb16e', haze: '#a8a873', reach: 90, rough: 0.3 });
      const land = canvas(w, h);
      const l = land.getContext('2d');
      l.fillStyle = '#3f5a45';
      l.beginPath();
      l.moveTo(0, h);
      soil.forEach((y, x) => l.lineTo(x, y));
      l.lineTo(w, h);
      l.fill();
      l.globalCompositeOperation = 'source-atop';
      l.drawImage(stipple(w, h, [183, 174, 98], (x, y) => 0.42 * (1 - smoothstep(0, 40, y - groundAt(x)))), 0, 0);
      l.drawImage(stipple(w, h, [27, 44, 40], (x, y) => 0.08 + 0.6 * smoothstep(h * 0.87, h, y)), 0, 0);
      ctx.drawImage(land, 0, 0);
      const field = seeded(52);
      for (let i = 0; i < w / 7; i++) {
        ctx.fillStyle = field() < 0.6 ? '#f0c552' : '#f4ecd9';
        ctx.globalAlpha = 0.75;
        ctx.beginPath();
        ctx.ellipse(field() * w, h * (0.79 + field() * 0.05), 2 + field() * 1.6, 1.4 + field(), 0, 0, 7);
        ctx.fill();
      }
      ctx.globalAlpha = 1;
    });
    if (!flowers.length) {
      const count = Math.round(clamp(W / 120, 7, 14));
      for (let i = 0; i < count; i++) plant(((i + 0.5 + (Math.random() - 0.5) * 0.6) / count) * W, i % 5 === 3 ? 0.55 : 1);
    }
  }

  function plant(x, age = 0) {
    const f = { x, age, height: 145 + Math.random() * Math.min(175, H * 0.22), lean: (Math.random() - 0.5) * 46, bend: 0, swing: 0, gone: 0, phase: Math.random() * 7, r: 27 + Math.random() * 9, spokes: null };
    flowers.push(f);
    return f;
  }

  function spokesFor(f) {
    f.spokes ??= Array.from({ length: SEEDS }, (_, i) => {
      const golden = i * 2.39996;
      const out = Math.sqrt((i + 0.6) / SEEDS);
      return { a: golden, d: out, here: true };
    });
    return f.spokes;
  }

  function stemAt(x, y) {
    return flowers.find((f) => {
      const top = head(f);
      const t = (groundAt(f.x) + 4 - y) / top.up;
      if (f.picked || top.up < 40 || t < 0 || t > 0.82) return false;
      return Math.abs(f.x + (top.x - f.x) * t ** 1.6 - x) < 13;
    });
  }

  function tug(dt) {
    const { f, x, y } = pull;
    if (!f.picked) {
      const up = Math.max(0, y - hand.y);
      // It gives a little, then comes free.
      f.oy = -Math.min(14, up * 0.3);
      if (up > 48) {
        pull.commit();
        f.picked = true;
        env.sound.thump(0.08);
        hints.done('pick');
      }
    } else {
      f.ox = (f.ox ?? 0) + (hand.x - x - (f.ox ?? 0)) * ease(16, dt);
      f.oy += (hand.y - y - f.oy) * ease(16, dt);
    }
    if (hand.released || !hand.down) {
      if (f.picked) f.fade = 1;
      pull = null;
    }
  }

  /** Top of the stem, following its curve. */
  function head(f) {
    const up = f.height * smoothstep(0, 0.6, f.age) * (1 - 0.35 * smoothstep(0, 1, f.gone));
    return { x: f.x + (f.lean + f.bend) * (up / f.height), y: groundAt(f.x) + 4 - up + Math.abs(f.bend) * 0.16, up }; // before any picking
  }

  function update(dt, pointer) {
    hand.update(pointer, dt);
    clock += dt;
    let loosened = 0;
    sweep.update(dt);
    const blowing = (hand.down ? 1.5 : 1) * clamp((hand.speed - 90) / 700, 0, 1.6);
    if (hand.pressed) {
      const f = stemAt(hand.pressed.x, hand.pressed.y);
      if (f) pull = { f, x: hand.pressed.x, y: hand.pressed.y, commit: env.prepare() };
      else hand.puff = 0.35;
    }
    if (pull) tug(dt);
    hand.puff = Math.max(0, (hand.puff ?? 0) - dt);

    for (const f of flowers) {
      if (f.age < 1) f.age = Math.min(1, f.age + dt / GROW);
      if (!f.picked && f !== pull?.f && f.oy) f.oy *= Math.exp(-14 * dt);
      if (f.fade !== undefined) {
        // Let go: it drifts down and fades.
        f.fade -= dt / 1.5;
        f.oy += 70 * dt;
      }
      if (f.picked || f === pull?.f) continue;
      const top = head(f);
      const near = hand.near(top.x, top.y, 130);
      const breeze = Math.sin(clock * 0.8 + f.x / 130) * 5 + Math.sin(clock * 1.9 + f.phase) * 2;
      const push = clamp(hand.vx, -1300, 1300) * near * 0.1;
      f.swing += ((env.calm ? 0 : breeze) + push - f.bend) * 38 * dt - f.swing * 3.4 * dt;
      f.bend = clamp(f.bend + f.swing * dt, -105, 105);
      if (f.age < 1) continue;
      const spokes = spokesFor(f);
      const power = Math.max(near * blowing, hand.puff ? hand.near(top.x, top.y, 95) * 0.9 : 0);
      let left = 0;
      for (const s of spokes) {
        if (!s.here) continue;
        const loose = power > 0.12 ? power * 5.5 * dt : 0.0009 * dt;
        if (Math.random() < loose) {
          if (power > 0.12) sweep.touch();
          s.here = false;
          loosened++;
          const away = hand.puff ? Math.atan2(top.y - hand.y, top.x - hand.x) : 0;
          seeds.push({
            x: top.x + Math.cos(s.a) * s.d * f.r, y: top.y + Math.sin(s.a) * s.d * f.r,
            vx: hand.puff ? Math.cos(away) * 170 : hand.vx * 0.32 * near, vy: (hand.puff ? Math.sin(away) * 120 : hand.vy * 0.2 * near) - 25 - Math.random() * 45,
            a: s.a, phase: Math.random() * 7, size: 0.8 + Math.random() * 0.4,
          });
        } else left++;
      }
      if (!left) f.gone += dt / 9;
    }
    if (loosened > 0) env.sound.rub(0.35, 0);
    else env.sound.rub(blowing > 0.4 ? 0.08 : 0, 0.1);
    if (loosened > 3) hints.done('blow');

    let carried = 0;
    seeds = seeds.filter((s) => {
      const near = hand.near(s.x, s.y, 170);
      const push = near * clamp(hand.speed / 260, 0, 2.6);
      if (push > 0.5) carried++;
      const wind = 13 + Math.sin(clock * 0.35 + s.y / 120) * 17;
      s.vx += (wind - s.vx) * ease(0.75, dt) + hand.vx * push * dt * 1.7;
      s.vy += (15 + Math.sin(clock * 0.9 + s.phase) * 15 - s.vy) * ease(0.9, dt) + hand.vy * push * dt * 1.7;
      s.x += s.vx * dt;
      s.y += s.vy * dt;
      s.a += (clamp(s.vx * 0.004, -0.8, 0.8) - Math.PI / 2 - s.a) * ease(1.6, dt);
      if (s.x < -40) s.x = W + 30;
      if (s.x > W + 40) s.x = -30;
      if (s.y < groundAt(clamp(s.x, 0, W)) - 3) return true;
      const free = s.x > 25 && s.x < W - 25 && flowers.length < MOST && !flowers.some((f) => Math.abs(f.x - s.x) < 34);
      if (free && Math.random() < 0.6) {
        plant(s.x);
        if (++sprouted > 2) hints.done('grow');
        env.sound.chime(520 + Math.random() * 280, 0.025);
      }
      return false;
    });
    if (carried > 5) hints.done('guide');
    if (seeds.length > 700) seeds.splice(0, seeds.length - 700);
    flowers = flowers.filter((f) => f.gone < 1 && !(f.fade <= 0));
    // The field never stays empty.
    if (flowers.length < 5 && Math.random() < dt * 0.4) plant(40 + Math.random() * (W - 80));

    for (const b of blades) {
      const near = hand.near(b.x, groundAt(b.x) - b.h * 0.6, 95);
      const aim = clamp(hand.vx * 0.05, -38, 38) * near * 1.6 + (env.calm ? 0 : Math.sin(clock * 1.1 + b.x / 85) * 4);
      b.bend += (aim - b.bend) * ease(5, dt);
    }
  }

  function tuft(ctx, x, y, a, stalk, r) {
    const c = Math.cos(a);
    const s = Math.sin(a);
    const tx = x + c * stalk;
    const ty = y + s * stalk;
    ctx.moveTo(x, y);
    ctx.lineTo(tx, ty);
    for (const o of [-1.05, -0.55, 0, 0.55, 1.05]) {
      ctx.moveTo(tx, ty);
      ctx.lineTo(tx + Math.cos(a + o) * r, ty + Math.sin(a + o) * r);
    }
  }

  function drawFlower(ctx, f) {
    const { x, y, up } = head(f);
    if (up < 1) return;
    const fade = 1 - smoothstep(0.55, 1, f.gone);
    const base = groundAt(f.x) + 6;
    ctx.save();
    ctx.translate(f.ox ?? 0, f.oy ?? 0);
    ctx.globalAlpha = fade * clamp(f.fade ?? 1, 0, 1);
    ctx.strokeStyle = f.gone > 0 ? '#8c8354' : '#6d8450';
    ctx.lineWidth = 3.6;
    ctx.beginPath();
    ctx.moveTo(f.x, base);
    ctx.quadraticCurveTo(f.x + (x - f.x) * 0.15, base - up * 0.6, x, y);
    ctx.stroke();
    if (f.age > 0.12 && !f.picked) {
      const g = smoothstep(0.12, 0.45, f.age);
      ctx.fillStyle = '#5a7a4b';
      for (const side of [-1, 1]) {
        ctx.beginPath();
        ctx.moveTo(f.x, base);
        ctx.quadraticCurveTo(f.x + side * 26 * g, base - 38 * g, f.x + side * 66 * g, base - 30 * g);
        ctx.quadraticCurveTo(f.x + side * 28 * g, base - 14 * g, f.x, base);
        ctx.fill();
      }
    }
    if (f.age < 1) {
      const bloom = smoothstep(0.38, 0.55, f.age) * (1 - smoothstep(0.78, 0.92, f.age));
      ctx.fillStyle = '#5d7d49';
      ctx.beginPath();
      ctx.ellipse(x, y, 5 + f.age * 3, 7 + f.age * 4, 0, 0, 7);
      ctx.fill();
      if (bloom > 0) {
        for (const [k, colour] of [[1, '#e0a032'], [0.7, '#f3c548'], [0.4, '#fbdc72']]) {
          ctx.fillStyle = colour;
          ctx.beginPath();
          for (let i = 0; i <= 36; i++) {
            const r = (i % 2 ? 0.8 : 1) * 21 * bloom * k;
            const a = (i / 36) * Math.PI * 2;
            ctx.lineTo(x + Math.cos(a) * r, y - 5 * bloom + Math.sin(a) * r * 0.8);
          }
          ctx.fill();
        }
      }
    } else {
      const spokes = spokesFor(f);
      const open = f.open = Math.min(1, (f.open ?? (f.age === 1 && clock < 1 ? 1 : 0)) + 0.012);
      const r = f.r * open;
      const full = spokes.reduce((n, s) => n + s.here, 0) / SEEDS;
      ctx.fillStyle = `rgba(255,250,236,${0.2 * full})`;
      ctx.beginPath();
      ctx.arc(x, y, r * 1.35, 0, 7);
      ctx.fill();
      ctx.strokeStyle = '#fffaf0';
      ctx.lineWidth = 0.9;
      ctx.beginPath();
      for (const s of spokes) if (s.here) tuft(ctx, x, y, s.a, r * lerp(0.35, 1, s.d), r * 0.36);
      ctx.stroke();
      ctx.fillStyle = '#8d7146';
      ctx.beginPath();
      ctx.arc(x, y, 5, 0, 7);
      ctx.fill();
    }
    ctx.restore();
  }

  function draw(ctx) {
    ctx.drawImage(backdrop, 0, 0, W, H);
    ctx.lineCap = 'round';
    ctx.lineWidth = 2.6;
    const tones = ['#4d6b49', '#64804f', '#8a9355'];
    const grass = (tone) => {
      ctx.strokeStyle = tones[tone];
      ctx.beginPath();
      for (const b of blades) {
        if (b.tone !== tone) continue;
        const y = groundAt(b.x) + 7;
        ctx.moveTo(b.x, y);
        ctx.quadraticCurveTo(b.x + b.lean * 0.2, y - b.h * 0.6, b.x + b.lean + b.bend, y - b.h + Math.abs(b.bend) * 0.25);
      }
      ctx.stroke();
    };
    grass(0);
    for (const f of flowers) drawFlower(ctx, f);
    ctx.lineWidth = 2.6;
    grass(1);
    grass(2);
    ctx.strokeStyle = '#fffaf0';
    ctx.lineWidth = 1.05;
    ctx.beginPath();
    for (const s of seeds) tuft(ctx, s.x, s.y, s.a, 13 * s.size, 8.5 * s.size);
    ctx.stroke();
    ctx.fillStyle = '#7b5d3d';
    for (const s of seeds) {
      ctx.beginPath();
      ctx.arc(s.x, s.y, 1.5, 0, 7);
      ctx.fill();
    }
  }

  const capture = () => structuredClone({ W, H, flowers, seeds });

  function restore(state) {
    const kept = structuredClone(state);
    ({ flowers, seeds } = kept);
    for (const f of flowers) f.x *= W / kept.W;
    for (const s of seeds) {
      s.x *= W / kept.W;
      s.y *= H / kept.H;
    }
    hand.puff = 0;
    pull = null;
  }

  return {
    resize, update, draw, capture, restore,
    ambience: { frequency: 520, volume: 0.06, wander: 0.04 },
    hint: () => hints.next(),
    cursor: () => (pull ? 'grabbing' : stemAt(hand.x, hand.y) ? 'grab' : 'default'),
    state: () => ({ flowers, seeds, head, age: (s) => flowers.forEach((f) => { f.age = Math.min(1, f.age + s / GROW); }) }),
  };
}
