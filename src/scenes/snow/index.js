import { Ground } from '../../engine/ground.js';
import { stipple } from '../../engine/grain.js';
import { Sweep } from '../../engine/history.js';
import { clamp, ease, noise1d, smoothstep } from '../../engine/maths.js';
import { Puffs } from '../../engine/particles.js';
import { disc, pines, ridge, sheet, sky } from '../../engine/scenery.js';
import { Balls, LARGEST, SMALLEST } from './balls.js';
import { drawSled, ON_SLED, SLED, slotX, TRINKETS } from './trinkets.js';

const HINTS = {
  roll: 'Move through the snow to start a ball, and keep pushing',
  lift: 'Press and hold a ball to lift it',
  stack: 'Let go above a bigger ball to stack them',
  dress: 'Drag something from the sled',
  cliff: 'Or roll it all off the edge',
  crumble: 'Double-click a ball to crumble it back into snow',
};

export default function snow(env) {
  const done = new Set();
  const puffs = new Puffs();
  const { sound } = env;
  let W, H, edge, level, ground, balls, backdrop, mist, snowGrain, ballGrain, ballShade;
  let trinkets = [];
  let flakes = [];
  let held = null; // { ball, ox, oy } or { trinket }
  let last = { x: 0, y: 0 }; // the cursor, smoothed a little so uneven events do not kick things
  let ploughed = 0;
  let gust = 0;
  let clock = 0;
  const sweep = new Sweep(() => env.mark());

  const events = {
    push: () => sweep.touch(),
    drop(b, speed) {
      puffs.burst(b.x, b.y + b.r, 6 + b.r / 5, speed * 0.4, 3, 0.8);
      sound.thump(clamp(b.r / 200, 0.05, 0.4));
    },
    stack(b) {
      puffs.burst(b.x, b.y + b.r, 12, 60, 2.5, 0.7);
      sound.thump(0.12);
      done.add('stack').add('lift');
    },
    pat: () => sound.thump(0.05),
    topple: () => sound.thump(0.3),
    landed(b) {
      const n = env.calm ? 8 : 14 + b.r * 0.6;
      for (let i = 0; i < n; i++) {
        puffs.add(b.x + (Math.random() - 0.5) * b.r * 2, H + 10, (Math.random() - 0.5) * b.r * 4, -60 - Math.random() * b.r * 5,
          8 + Math.random() * b.r * 0.4, 2 + Math.random() * 2, { lift: 90, growth: 16, alpha: 0.35 });
      }
      sound.thump(clamp(b.r / LARGEST, 0.15, 1));
      trinkets = trinkets.filter((t) => t.ball !== b);
      if (b.r > 14) done.add('cliff');
    },
  };

  function resize(view) {
    const previous = ground && { edge, level, depth: ground.depth, rest: ground.rest };
    W = view.width;
    H = view.height;
    edge = Math.round((W * 0.77) / 3) * 3;
    level = H * 0.7;
    const roll = noise1d(11);
    const drift = noise1d(23);
    ground = new Ground({
      width: edge,
      base: (x) => level + roll(x / 210) * 9 + smoothstep(edge - 90, edge, x) * 13,
      rest: (x) => {
        const end = clamp((edge - x) / 34, 0, 1);
        return (50 + drift(x / 120) * 9 + drift(x / 37 + 50) * 3) * Math.sqrt(1 - (1 - end) ** 2);
      },
    });
    const old = balls?.list ?? [];
    balls = new Balls({ ground, edge, left: SLED.from + SLED.length + 22, floor: H + 20, on: events });
    balls.list = old;
    if (previous) {
      if (previous.depth.length === ground.count) ground.depth.set(previous.depth);
      for (const thing of [...old, ...trinkets]) {
        thing.x *= edge / previous.edge;
        thing.y += level - previous.level;
      }
    }
    flakes = Array.from({ length: Math.round((W * H) / (env.calm ? 22000 : 8000)) }, () => ({
      x: Math.random() * W, y: Math.random() * H, z: 0.35 + Math.random() * 0.65, vx: 0, phase: Math.random() * 7,
    }));
    paint(view);
  }

  function paint(view) {
    backdrop = sheet(view, (ctx, w, h) => {
      sky(ctx, w, h, [[0, '#252d49'], [0.3, '#4d5475'], [0.5, '#a57f86'], [0.62, '#e3a47e'], [0.75, '#f0c39a'], [1, '#b7a6b0']], '#ffe2c0', 0.07);
      disc(ctx, w * 0.865, level - 165, 27, '#ffe9c4', 7);
      ridge(ctx, w, h, { y: level - 40, height: 185, scale: 170, seed: 4, colour: '#8d7c92', light: '#e9b596', haze: '#d9a893', reach: 130 });
      ridge(ctx, w, h, { y: level - 5, height: 120, scale: 120, seed: 17, colour: '#655f7f', light: '#c79a94', haze: '#a98a98' });
      const near = ridge(ctx, w, h, { y: level + 78, height: 95, scale: 150, seed: 31, colour: '#474866', light: '#7d7488', haze: '#8d8197', reach: 170 });
      pines(ctx, near, { from: 0, to: w, count: Math.round(w / 21), size: 62, colour: '#34374f', seed: 8 });
      const valley = ridge(ctx, w, h, { y: level + 190, height: 60, scale: 90, seed: 44, colour: '#343850', haze: '#99909f', reach: 110 });
      pines(ctx, valley, { from: edge, to: w, count: 16, size: 58, colour: '#282d44', seed: 3 });
      const rock = cliff(ctx, w, h);
      mist = sheet(view, (m) => {
        const g = m.createLinearGradient(0, h - 90, 0, h);
        g.addColorStop(0, 'rgba(226,205,204,0)');
        g.addColorStop(1, 'rgba(226,205,204,.92)');
        m.fillStyle = g;
        m.fillRect(0, h - 90, w, 90);
        m.globalCompositeOperation = 'destination-out';
        m.drawImage(rock, 0, 0);
      });
    });
    snowGrain = stipple(edge + 4, 130, [150, 156, 186], (x, y) => {
      const patch = 0.5 + 0.5 * Math.sin(x / 83) * Math.sin(x / 31 + 2);
      return smoothstep(34, 125, y) * 0.75 + patch * smoothstep(14, 70, y) * 0.22;
    });
    const size = 200;
    ballGrain = stipple(size, size, [168, 172, 196], (x, y) => 0.09 + 0.15 * Math.max(0, Math.sin(x / 17 + Math.sin(y / 23) * 2) * Math.sin(y / 14)));
    ballShade = stipple(size, size, [128, 134, 170], (x, y) => {
      const u = (x / size) * 2 - 1;
      const v = (y / size) * 2 - 1;
      return smoothstep(0.1, 1.35, Math.hypot(u + 0.45, v + 0.5) - 0.3) * 0.85; // lit from the upper right after mirroring
    });
  }

  function cliff(ctx, w, h) {
    const jag = noise1d(61);
    const shape = document.createElement('canvas');
    shape.width = w;
    shape.height = h;
    const c = shape.getContext('2d');
    const face = (y) => edge - 8 - smoothstep(0, 180, y - level) * 46 + jag(y / 17) * 9 + jag(y / 47 + 9) * 12;
    c.fillStyle = '#3b3a52';
    c.beginPath();
    c.moveTo(0, h);
    for (let x = 0; x <= edge; x += 6) c.lineTo(x, ground.sample(ground.base, x) - 8);
    c.lineTo(edge, ground.sample(ground.base, edge) + 5);
    for (let y = level + 22; y <= h + 8; y += 8) c.lineTo(face(y), y);
    c.fill();
    c.globalCompositeOperation = 'source-atop';
    c.drawImage(stipple(w, h, [214, 150, 122], (x, y) => smoothstep(edge - 85, edge, x) * 0.42 * (0.55 + 0.45 * Math.sin(y / 11 + jag(x / 20) * 3))), 0, 0);
    c.drawImage(stipple(w, h, [28, 29, 44], (x, y) => 0.1 + smoothstep(level, h, y) * 0.5 + 0.22 * Math.max(0, Math.sin((y + jag(x / 60) * 22) / 13))), 0, 0);
    ctx.drawImage(shape, 0, 0);
    return shape;
  }

  const sizeOf = (t) => (t.ball ? t.ball.r : t.size);
  const sledY = () => ground.surface(SLED.from + SLED.length / 2) - 1;

  function pose(t) {
    if (!t.ball) return { x: t.x, y: t.y, angle: t.angle, size: t.size };
    const { ball: b } = t;
    const c = Math.cos(b.angle);
    const s = Math.sin(b.angle);
    return { x: b.x + (t.lx * c - t.ly * s) * b.r, y: b.y + (t.lx * s + t.ly * c) * b.r, angle: b.angle + t.la, size: b.r };
  }

  function trinketAt(x, y) {
    for (let i = trinkets.length - 1; i >= 0; i--) {
      const t = trinkets[i];
      const p = pose(t);
      const reach = Math.max(7, TRINKETS[t.kind].reach * p.size);
      const lift = t.kind === 'hat' ? 0.4 : 0;
      const out = t.kind === 'twig' || t.kind === 'carrot' ? 0.35 : 0;
      const cx = p.x + (Math.cos(p.angle) * out + Math.sin(p.angle) * lift) * p.size;
      const cy = p.y + (Math.sin(p.angle) * out - Math.cos(p.angle) * lift) * p.size;
      if (Math.hypot(cx - x, cy - y) < reach) return t;
    }
    return null;
  }

  function slotAt(x, y) {
    const top = sledY() - 25;
    if (y < top - 34 || y > top + 24) return -1;
    return SLED.slots.findIndex((_, i) => Math.abs(slotX(i) - x) < 17.5);
  }

  /** Back into the snow it came from. Whatever it held up or wore comes down. */
  function crumble(ball) {
    env.mark();
    for (const t of trinkets) if (t.ball === ball) Object.assign(t, pose(t), { ball: null, vy: 0 });
    for (const t of trinkets) if (!t.ball) t.size = Math.min(t.size, 46);
    if (ball.x < edge) ground.heap(Math.min(ball.x, edge - 40), ball.r * ball.r * 0.9, ball.r * 1.5 + 10);
    for (let i = 0; i < 16 + ball.r / 2; i++) {
      const a = Math.random() * Math.PI * 2;
      const d = Math.sqrt(Math.random()) * ball.r;
      puffs.add(ball.x + Math.cos(a) * d, ball.y + Math.sin(a) * d, Math.cos(a) * 50, Math.sin(a) * 35 - 30, 2 + Math.random() * 5, 0.9, { growth: 6, alpha: 0.7 });
    }
    balls.remove(ball);
    sound.thump(0.25);
    done.add('crumble');
  }

  const overSled = (x, y) => x < SLED.from + SLED.length + 14 && Math.abs(y - sledY() + 30) < 48;

  function press({ x, y, double }) {
    if (double && slotAt(x, y) < 0) {
      const ball = !trinketAt(x, y) && balls.at(x, y);
      if (ball) {
        crumble(ball);
        return;
      }
    }
    const commit = env.prepare();
    const slot = slotAt(x, y);
    let t = trinketAt(x, y);
    const fromSled = !t && slot >= 0;
    if (fromSled) {
      const kind = SLED.slots[slot];
      t = { kind, x, y, angle: ON_SLED[kind].angle, size: ON_SLED[kind].size, vy: 0, ball: null };
      trinkets.push(t);
      if (trinkets.length > 60) trinkets.splice(trinkets.findIndex((o) => !o.ball), 1);
    }
    if (t) {
      const worn = !fromSled;
      Object.assign(t, pose(t), { ball: null, vy: 0 });
      trinkets.splice(trinkets.indexOf(t), 1);
      trinkets.push(t);
      held = { trinket: t, commit, x, y, worn };
      return;
    }
    const ball = balls.at(x, y);
    if (!ball) return;
    balls.grab(ball);
    held = { ball, ox: ball.x - x, oy: ball.y - y, commit, x, y };
  }

  function letGo() {
    if (held.ball?.held) {
      if (held.ball.y < ground.surface(held.ball.x) - held.ball.r * 1.6) done.add('lift');
      balls.release(held.ball);
    }
    const t = held.trinket;
    if (t && overSled(t.x, t.y)) {
      // Put back. If it only just came from here, nothing has happened.
      trinkets.splice(trinkets.indexOf(t), 1);
      if (held.worn) held.commit();
      sound.thump(0.04);
    } else if (t) {
      held.commit();
      const ball = balls.at(t.x, t.y) ?? balls.list.find((b) => Math.hypot(b.x - t.x, b.y - t.y) < b.r * 1.45);
      if (ball && ball.r > 9) {
        const spot = TRINKETS[t.kind].place((t.x - ball.x) / ball.r, (t.y - ball.y) / ball.r);
        const c = Math.cos(-ball.angle);
        const s = Math.sin(-ball.angle);
        Object.assign(t, { ball, lx: spot.x * c - spot.y * s, ly: spot.x * s + spot.y * c, la: spot.angle - ball.angle });
        sound.thump(0.04);
        done.add('dress');
      }
    }
    held = null;
  }

  function update(dt, pointer) {
    clock += dt;
    for (const p of pointer.takePresses()) press(p);
    sweep.update(dt);
    // Only a press that moves something counts as a step.
    if (held?.ball && Math.hypot(pointer.x - held.x, pointer.y - held.y) > 4) held.commit();
    if (held && !pointer.down) letGo();
    if (pointer.jumped) last = { x: pointer.x, y: pointer.y };
    pointer.jumped = false;

    const steps = Math.max(1, Math.round(dt * 240));
    const h = dt / steps;
    const from = last;
    const t = ease(32, dt);
    const to = { x: from.x + (pointer.x - from.x) * t, y: from.y + (pointer.y - from.y) * t };
    for (let i = 1; i <= steps; i++) {
      const x = from.x + ((to.x - from.x) * i) / steps;
      const y = from.y + ((to.y - from.y) * i) / steps;
      const inSnow = pointer.present && !held && x < edge + 60 && y > ground.surface(Math.min(x, edge)) - 5 && y < level + 90;
      const hand = { x, y: Math.min(y, ground.surface(x) - 7), vx: (to.x - from.x) / dt, touching: inSnow };
      if (inSnow) plough((to.x - from.x) / steps, hand);
      balls.step(h, hand, held?.ball && { x: x + held.ox, y: y + held.oy });
    }
    last = to;
    if (!pointer.present) ploughed = 0;

    ground.settle();
    ground.settle();
    ground.heal(env.calm ? 0.012 : 0.02, dt);

    let speed = 0;
    let weight = 0;
    for (const b of balls.list) {
      if (b.r > 22) done.add('roll');
      if (b.rolling > speed) [speed, weight] = [b.rolling, b.r / LARGEST];
      if (b.rolling > 60 && Math.random() < b.rolling * dt * 0.05) {
        puffs.add(b.x - Math.sign(b.vx) * b.r * 0.5, b.y + b.r * 0.85, -b.vx * 0.15, -20 - Math.random() * 40, 1.5 + Math.random() * 2, 0.6);
      }
      if (b.y > level + 20 && Math.random() < dt * 40) {
        puffs.add(b.x + (Math.random() - 0.5) * b.r, b.y - b.r * 0.7, (Math.random() - 0.5) * 20, b.vy * 0.2, 2 + Math.random() * 3, 1.1, { growth: 4, alpha: 0.5 });
      }
    }
    sound.rub(clamp(speed / 500, 0, 1), weight);

    for (const t of trinkets) if (t !== held?.trinket && !t.ball) fall(t, dt);
    if (held?.trinket) {
      const t = held.trinket;
      const near = balls.list.find((b) => b.r > 9 && Math.hypot(b.x - pointer.x, b.y - pointer.y) < b.r * 1.45);
      t.x += (pointer.x - t.x) * ease(28, dt);
      t.y += (pointer.y - t.y) * ease(28, dt);
      t.size += ((near ? near.r : ON_SLED[t.kind].size) - t.size) * ease(12, dt);
      t.angle += (0 - t.angle) * ease(8, dt);
    }
    trinkets = trinkets.filter((t) => t.ball ? balls.list.includes(t.ball) : t.y < H + 60);

    puffs.update(dt, 150);
    snowfall(dt, pointer, (to.x - from.x) / dt);
  }

  function plough(moved, hand) {
    ploughed = Math.sign(moved) === Math.sign(ploughed) || !moved ? ploughed + moved : moved;
    const dir = Math.sign(ploughed);
    const x = hand.x + dir * (SMALLEST + 11);
    if (Math.abs(ploughed) < 28 || balls.list.length >= 16) return;
    if (x < balls.left + SMALLEST || x > edge - 25) return;
    if (balls.list.some((b) => Math.abs(b.x - x) < b.r + 34 || (b.x - x) * dir > 0 && Math.abs(b.x - x) < 170 && b.vx * dir > 5)) return;
    if (ground.sample(ground.depth, x) < 9) return;
    sweep.touch();
    balls.make(x, SMALLEST);
    ploughed = 0;
  }

  function fall(t, dt) {
    t.vy = Math.min(320, t.vy + 700 * dt);
    t.y += t.vy * dt;
    if (t.x > edge) return;
    const rest = ground.surface(t.x) - t.size * (t.kind === 'hat' ? 0.06 : 0.1);
    if (t.y > rest) {
      t.y = rest;
      t.vy = 0;
    }
  }

  function snowfall(dt, pointer, speed) {
    gust += (clamp(speed * 0.05, -60, 60) - gust) * ease(1.5, dt);
    for (const f of flakes) {
      let wind = Math.sin(clock * 0.5 + f.phase) * 9 + gust * 0.4;
      if (pointer.present && Math.hypot(f.x - pointer.x, f.y - pointer.y) < 110) wind += clamp(speed * 0.35, -260, 260);
      f.vx += (wind - f.vx) * ease(2.5, dt);
      f.x = (f.x + f.vx * f.z * dt + W) % W;
      f.y += (env.calm ? 16 : 30) * f.z * dt;
      const landed = f.x < edge && f.y > ground.surface(f.x);
      if (landed || f.y > H) {
        f.y = -5;
        f.x = Math.random() * W;
      }
    }
  }

  function drawBall(ctx, b) {
    ctx.save();
    ctx.translate(b.x, b.y);
    ctx.save();
    ctx.rotate(b.angle);
    // A slightly uneven outline, so that turning is visible.
    ctx.beginPath();
    for (let i = 0; i <= 28; i++) {
      const a = (i / 28) * Math.PI * 2;
      const r = b.r * (1 + 0.016 * Math.sin(a * 3 + b.seed * 6) + 0.011 * Math.sin(a * 7 + b.seed * 20));
      ctx.lineTo(Math.cos(a) * r, Math.sin(a) * r);
    }
    ctx.fillStyle = '#f4efec';
    ctx.fill();
    ctx.clip();
    ctx.globalAlpha = 0.75;
    ctx.drawImage(ballGrain, -b.r * 1.05, -b.r * 1.05, b.r * 2.1, b.r * 2.1);
    ctx.rotate(-b.angle);
    ctx.scale(-1, 1);
    ctx.globalAlpha = 0.8;
    ctx.drawImage(ballShade, -b.r * 1.05, -b.r * 1.05, b.r * 2.1, b.r * 2.1);
    ctx.restore();
    ctx.restore();
  }

  function drawTrinket(ctx, kind, { x, y, angle, size }) {
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(angle);
    ctx.scale(size, size);
    TRINKETS[kind].draw(ctx);
    ctx.restore();
  }

  function drawFlakes(ctx, front) {
    ctx.fillStyle = '#fff6ec';
    for (const f of flakes) {
      if (f.z > 0.8 !== front) continue;
      ctx.globalAlpha = 0.25 + f.z * 0.6;
      ctx.beginPath();
      ctx.ellipse(f.x, f.y, 2.5 * f.z, 1.9 * f.z, f.phase, 0, 7);
      ctx.fill();
    }
    ctx.globalAlpha = 1;
  }

  function drawGround(ctx) {
    ctx.save();
    ctx.beginPath();
    ctx.moveTo(0, ground.base[0] + 6);
    for (let i = 0; i < ground.count; i++) ctx.lineTo(i * ground.step, ground.base[i] - ground.depth[i]);
    ctx.quadraticCurveTo(edge + 9, ground.base[ground.count - 1] + 2, edge - 3, ground.base[ground.count - 1] + 11);
    for (let i = ground.count - 4; i >= 0; i -= 4) ctx.lineTo(i * ground.step, ground.base[i] + 6);
    const g = ctx.createLinearGradient(0, level - 65, 0, level + 12);
    g.addColorStop(0, '#fbf3ea');
    g.addColorStop(1, '#d3d3e2');
    ctx.fillStyle = g;
    ctx.fill();
    ctx.clip();
    ctx.globalAlpha = 0.7;
    ctx.drawImage(snowGrain, 0, level - 90);
    ctx.restore();
  }

  function draw(ctx) {
    ctx.drawImage(backdrop, 0, 0, W, H);
    drawFlakes(ctx, false);
    const tilt = Math.atan((ground.surface(200) - ground.surface(50)) / 150) * 0.6;
    drawSled(ctx, sledY(), tilt);
    SLED.slots.forEach((kind, i) => {
      const s = ON_SLED[kind];
      const lift = slotAt(last.x, last.y) === i && !held ? 4 : 0;
      drawTrinket(ctx, kind, { x: slotX(i), y: sledY() - 25 + s.dy - lift, angle: s.angle, size: s.size });
    });
    const falling = (b) => b.x > edge && b.y > level - 30;
    for (const b of balls.list) if (!falling(b)) drawBall(ctx, b);
    drawGround(ctx);
    for (const b of balls.list) if (falling(b)) drawBall(ctx, b);
    // Arms go behind nothing and hats go over scarves, in the order placed.
    for (const t of trinkets) if (t !== held?.trinket) drawTrinket(ctx, t.kind, pose(t));
    puffs.draw(ctx, '#fff4ea');
    ctx.drawImage(mist, 0, 0, W, H);
    if (held?.trinket) drawTrinket(ctx, held.trinket.kind, held.trinket);
    drawFlakes(ctx, true);
  }

  function capture() {
    // Cloned together, so a hat still knows which ball it sits on.
    return structuredClone({ W, H, edge, level, balls: balls.list, trinkets, depth: ground.depth });
  }

  function restore(state) {
    const now = { width: W, height: H };
    const kept = structuredClone(state);
    ({ W, H, edge, level, trinkets } = kept);
    balls.list = kept.balls;
    for (const b of balls.list) b.held = false;
    held = null;
    ploughed = 0;
    if (W !== now.width || H !== now.height) resize(now);
    else ground.depth.set(kept.depth);
  }

  return {
    resize,
    update,
    draw,
    capture,
    restore,
    ambience: { frequency: 320, volume: 0.1, wander: 0.05 },
    hint: () => {
      const next = Object.keys(HINTS).find((k) => !done.has(k));
      return next && HINTS[next];
    },
    cursor: () => {
      if (held) return 'grabbing';
      return slotAt(last.x, last.y) >= 0 || trinketAt(last.x, last.y) || balls.at(last.x, last.y) ? 'grab' : 'default';
    },
    state: () => ({ physics: balls, balls: balls.list, trinkets, edge, level, ground }),
  };
}
