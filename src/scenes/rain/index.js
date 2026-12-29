import { canvas, stipple } from '../../engine/grain.js';
import { Hand, Hints } from '../../engine/hand.js';
import { Sweep } from '../../engine/history.js';
import { clamp, ease, lerp, seeded, smoothstep } from '../../engine/maths.js';
import { Puffs } from '../../engine/particles.js';
import { disc, sheet, sky } from '../../engine/scenery.js';
import { Water } from '../../engine/water.js';

const PAPERS = [['#f6ead6', '#d9c7ae'], ['#e8a07c', '#c67c5c'], ['#a9c4c0', '#80a19f'], ['#f0ce87', '#cfa75f'], ['#cbb4cf', '#a58dac']];
const MOST = 12;
const FILL_TIME = 100; // seconds for the puddle to fill

export default function rain(env) {
  const hand = new Hand();
  const hints = new Hints({
    push: 'Move the cursor through the water to send ripples',
    fold: 'Click to fold a new boat',
    gust: 'Swipe just above the water for a gust of wind',
    sink: 'Hold a boat under the water to let it go',
  });
  const drops = new Puffs(260);
  let W, H, water, backdrop, mirror, wet;
  let boats = [];
  let streaks = [];
  let bubbles = [];
  let held = null;
  let full = 0.45;
  let folded = 0;
  let clock = 0;
  let commit = null; // makes the current press an undo step
  const sweep = new Sweep(() => env.mark('sweep'));

  const level = () => H * lerp(0.87, 0.76, full);
  const surface = (x) => level() - water.at(water.height, x);

  function resize(view) {
    const ratio = W ? view.width / W : 1;
    W = view.width;
    H = view.height;
    water = new Water(W);
    for (const b of boats) b.x *= ratio;
    streaks = Array.from({ length: Math.round((W * H) / (env.calm ? 14000 : 5200)) }, () => ({
      x: Math.random() * (W + 80), y: Math.random() * H, z: 0.4 + Math.random() * 0.6,
    }));
    backdrop = sheet(view, street);
    mirror = canvas(W, H * 0.5);
    const m = mirror.getContext('2d');
    m.scale(1, -0.75);
    m.drawImage(backdrop, 0, -H * 0.78);
    wet = stipple(W, H * 0.4, [22, 30, 48], (x, y) => 0.06 + smoothstep(0, H * 0.32, y) * 0.55);
    if (!boats.length) for (const at of [0.35, 0.62]) add(W * at, level());
  }

  function street(ctx, w, h) {
    const rand = seeded(5);
    const foot = h * 0.78;
    sky(ctx, w, h, [[0, '#2a3548'], [0.5, '#52647a'], [0.8, '#8b8f96'], [1, '#59606f']], '#c9d6df', 0.08);
    for (const [colour, lit, top, wide, chance] of [['#4a5a70', '#cfa678', 0.34, 95, 0.16], ['#344157', '#f3bd78', 0.46, 135, 0.3]]) {
      const layer = canvas(w, h);
      const c = layer.getContext('2d');
      for (let x = -40; x < w; ) {
        const bw = wide * (0.7 + rand() * 0.7);
        const by = h * (top + rand() * 0.16);
        c.fillStyle = colour;
        c.fillRect(x, by, bw, foot - by);
        if (rand() < 0.5) {
          c.beginPath();
          c.moveTo(x - 5, by);
          c.lineTo(x + bw / 2, by - 30 - rand() * 22);
          c.lineTo(x + bw + 5, by);
          c.fill();
        } else c.fillRect(x + bw * 0.65, by - 22, 13, 24);
        for (let wy = by + 20; wy < foot - 45; wy += 36) {
          for (let wx = x + 14; wx < x + bw - 18; wx += 27) {
            c.fillStyle = rand() < chance ? lit : 'rgba(24,32,48,.45)';
            c.fillRect(wx, wy, 12, 18);
          }
        }
        x += bw + 3;
      }
      c.globalCompositeOperation = 'source-atop';
      c.drawImage(stipple(w, h, [139, 146, 158], (x, y) => smoothstep(h * 0.4, foot, y) * 0.35), 0, 0);
      ctx.drawImage(layer, 0, 0);
    }
    for (let x = w * 0.16; x < w; x += w * 0.34) {
      disc(ctx, x + 26, h * 0.44, 8, '#ffdca0', 13);
      ctx.strokeStyle = '#1c2436';
      ctx.lineWidth = 5;
      ctx.beginPath();
      ctx.moveTo(x, foot);
      ctx.lineTo(x, h * 0.45);
      ctx.quadraticCurveTo(x, h * 0.42, x + 26, h * 0.425);
      ctx.stroke();
      ctx.fillStyle = '#1c2436';
      ctx.fillRect(x + 14, h * 0.415, 24, 6);
    }
    ctx.fillStyle = '#3d4659';
    ctx.fillRect(0, foot - 22, w, h);
    ctx.fillStyle = '#737b89';
    ctx.fillRect(0, foot - 24, w, 7);
    ctx.fillStyle = '#2a3244';
    for (let x = 0; x < w; x += 84) ctx.fillRect(x, foot - 17, 2, 26);
    // Cobbles under the water
    for (let y = foot + 9, row = 0; y < h; y += 20, row++) {
      for (let x = (row % 2) * -26; x < w; x += 52) {
        ctx.fillStyle = `rgba(${78 + rand() * 22},${88 + rand() * 20},${108 + rand() * 16},.75)`;
        ctx.beginPath();
        ctx.roundRect(x + 2, y, 47 + rand() * 3, 17, 6);
        ctx.fill();
      }
    }
    ctx.drawImage(stipple(w, h, [20, 27, 42], (x, y) => (y > foot - 16 ? 0.16 : 0)), 0, 0);
  }

  function add(x, y, byHand = false) {
    if (boats.filter((b) => !b.leaving && !b.sunk).length >= MOST) boats.find((b) => !b.leaving && !b.sunk).leaving = 1;
    const boat = { id: ++folded, x, y, vx: 0, vy: 0, tilt: 0, age: 0, size: 25 + Math.random() * 9, paper: PAPERS[folded % PAPERS.length], afloat: false };
    if (byHand) env.mark(boat.id); // it is not here yet, so undoing takes it away
    boats.push(boat);
    return boat;
  }

  function update(dt, pointer) {
    hand.update(pointer, dt);
    clock += dt;
    full = Math.min(1, full + dt / FILL_TIME);

    if (hand.pressed) {
      const { x, y } = hand.pressed;
      held = boats.find((b) => !b.leaving && !b.sunk && Math.hypot(b.x - x, b.y - b.size * 0.4 - y) < b.size * 1.2);
      if (held) commit = env.prepare(held.id);
      else {
        held = add(clamp(x, 40, W - 40), Math.min(y, surface(x) - 30), true);
        commit = null;
        hints.done('fold');
        env.sound.thump(0.03);
      }
    }
    sweep.update(dt);
    if (held && Math.abs(hand.x - held.x) + Math.abs(hand.vy) > 30) commit?.();
    if (held && (hand.released || !hand.down)) held = null;

    const s = surface(hand.x);
    const depth = hand.y - s;
    const over = hand.present && !held;
    // Mostly sideways movement near a boat is meant for it; passing by is not.
    const meant = over && depth > -190 && Math.abs(hand.vx) > 180 && Math.abs(hand.vx) > 2 * Math.abs(hand.vy);
    if (meant && boats.some((b) => b.afloat && Math.abs(b.x - hand.x) < 190)) sweep.touch();
    if (over && depth > -14) {
      // Pushing water: it piles up in front of the hand and drops behind.
      const soft = 1 / (1 + Math.max(0, depth) / 120);
      const vx = clamp(hand.vx, -900, 900);
      water.bump(water.speed, hand.x + Math.sign(vx) * 24, 34, Math.abs(vx) * 3.4 * soft * dt * 6);
      water.bump(water.speed, hand.x - Math.sign(vx) * 24, 34, -Math.abs(vx) * 3.4 * soft * dt * 6);
      water.bump(water.speed, hand.x, 30, clamp(-hand.vy, -500, 500) * soft * dt * 11);
      water.bump(water.current, hand.x, 95, vx * soft * dt * 4.5);
      if (hand.speed > 250) hints.done('push');
      if (Math.abs(depth) < 16 && hand.speed > 260 && Math.random() < 0.5) {
        drops.add(hand.x, s, vx * 0.25 + (Math.random() - 0.5) * 80, -60 - Math.random() * 110, 1.3 + Math.random() * 1.4, 0.7);
      }
    }
    env.sound.rub(over && depth > -14 ? clamp(hand.speed / 1500, 0, 0.6) : 0, 0.4);

    const patter = W * (env.calm ? 0.01 : 0.03) * dt * 6;
    for (let i = 0; i < Math.floor(patter + Math.random()); i++) {
      const x = Math.random() * W;
      water.bump(water.speed, x, 10, -24);
      drops.add(x, surface(x), (Math.random() - 0.5) * 30, -45 - Math.random() * 30, 1.1, 0.35, { alpha: 0.6 });
    }
    for (let i = 0; i < water.count; i++) water.current[i] = clamp(water.current[i], -260, 260);
    water.update(dt);
    drops.update(dt, 420);

    for (const b of boats) sail(b, dt, over && depth < -14 && depth > -190);
    boats = boats.filter((b) => !(b.leaving > 2.5) && !(b.sunk > 5));
    bubbles = bubbles.filter((u) => {
      u.y -= (34 + u.r * 9) * dt;
      u.x += Math.sin(u.y / 9 + u.phase) * 12 * dt;
      if (u.y > surface(u.x)) return true;
      water.bump(water.speed, u.x, 12, 14);
      return false;
    });
    for (const r of streaks) {
      r.y += (env.calm ? 300 : 820) * r.z * dt;
      r.x -= (env.calm ? 30 : 85) * r.z * dt;
      if (r.y > surface(clamp(r.x, 0, W))) {
        r.y = -30 - Math.random() * 60;
        r.x = Math.random() * (W + 80);
      }
    }
  }

  /** A boat that has filled goes down slowly, letting out its air. */
  function sink(b, dt) {
    b.sunk += dt;
    b.vx *= Math.exp(-1.5 * dt);
    b.x += b.vx * dt + Math.sin(b.sunk * 2.4) * 9 * dt;
    b.y += (22 + b.sunk * 14) * dt;
    b.tilt += (0.45 * Math.sin(b.sunk * 1.7) - b.tilt) * ease(2, dt);
    if (b.sunk < 2.6 && Math.random() < dt * 9) bubbles.push({ x: b.x + (Math.random() - 0.5) * b.size, y: b.y - 6, r: 1.2 + Math.random() * 2.6, phase: Math.random() * 7 });
  }

  function sail(b, dt, windy) {
    b.age += dt;
    if (b.sunk) {
      sink(b, dt);
      return;
    }
    if (b.leaving) b.leaving += dt;
    if (b === held) {
      const t = ease(16, dt);
      b.vx = (hand.x - b.x) * 9;
      b.vy = 0;
      b.x += (hand.x - b.x) * t;
      const s = surface(b.x);
      const deep = hand.y - s;
      b.y += (Math.min(hand.y + b.size * 0.4, s + 46) - b.y) * t;
      b.water = clamp((b.water ?? 0) + (deep > 14 ? dt / 1.1 : -dt), 0, 1);
      if (deep > 14 && Math.random() < dt * 14) bubbles.push({ x: b.x + (Math.random() - 0.5) * b.size, y: b.y - 8, r: 1 + Math.random() * 2, phase: Math.random() * 7 });
      if (b.water >= 1) {
        commit?.();
        b.sunk = 0.01;
        held = null;
        hints.done('sink');
        env.sound.thump(0.2);
        water.bump(water.speed, b.x, 60, -60);
      }
      b.tilt += (clamp(hand.vx * 0.0006, -0.5, 0.5) - b.tilt) * ease(6, dt);
      b.afloat = false;
      return;
    }
    const s = surface(b.x);
    if (!b.afloat) {
      b.vy += 650 * dt;
      b.y += b.vy * dt;
      if (b.y >= s) {
        b.afloat = true;
        water.bump(water.speed, b.x, 40, -clamp(b.vy, 40, 420) * 0.7);
        for (let i = 0; i < 9; i++) drops.add(b.x + (Math.random() - 0.5) * 40, s, (Math.random() - 0.5) * 130, -50 - Math.random() * b.vy * 0.3, 1.6, 0.7);
        env.sound.thump(0.08);
      }
    } else {
      b.y += (s - b.y) * ease(14, dt);
      b.vx += -water.slope(b.x) * 330 * dt;
      b.vx += (water.at(water.current, b.x) + Math.sin(clock * 0.2 + b.size) * 5 - b.vx) * ease(1.5, dt);
      if (windy) {
        const push = hand.near(b.x, b.y - 40, 210);
        b.vx += clamp(hand.vx, -1400, 1400) * push * dt * 1.8;
        if (push > 0.2 && Math.abs(hand.vx) > 350) hints.done('gust');
      }
    }
    b.x += b.vx * dt;
    if (b.x < 34 || b.x > W - 34) {
      b.x = clamp(b.x, 34, W - 34);
      b.vx *= -0.4;
    }
    for (const o of boats) {
      const gap = o.x - b.x;
      if (o === b || o === held || o.sunk || !o.afloat || !b.afloat || Math.abs(gap) > (b.size + o.size) * 0.85) continue;
      const dir = Math.sign(gap) || 1;
      b.vx -= dir * 60 * dt;
      o.vx += dir * 60 * dt;
    }
    const lean = -Math.atan(water.slope(b.x)) + clamp(b.vx * 0.0006, -0.12, 0.12);
    b.tilt += (lean - b.tilt) * ease(7, dt);
  }

  function drawBoat(ctx, b, strength = 1) {
    const open = smoothstep(0, 0.55, b.age);
    const [light, dark] = b.paper;
    const poly = (colour, ...p) => {
      ctx.fillStyle = colour;
      ctx.beginPath();
      for (let i = 0; i < p.length; i += 2) ctx.lineTo(p[i], p[i + 1]);
      ctx.fill();
    };
    ctx.save();
    ctx.globalAlpha = strength * (b.leaving ? clamp(2.2 - b.leaving, 0, 1) : b.sunk ? clamp((4.6 - b.sunk) / 2, 0, 1) : 1);
    ctx.translate(b.x, b.y + b.size * 0.16);
    ctx.rotate(b.tilt + (1 - open) * 0.8);
    ctx.scale(b.size, b.size * lerp(0.4, 1, open));
    const spread = lerp(0.5, 1, open);
    poly(dark, -0.46, -0.3, 0, -1.12 * open, 0, -0.3);
    poly(light, 0, -0.3, 0, -1.12 * open, 0.46, -0.3);
    poly(light, -1.15 * spread, -0.52, 0, -0.3, 1.15 * spread, -0.52, 0.62, 0.12, -0.62, 0.12);
    poly(dark, -1.15 * spread, -0.52, 0, -0.3, -0.12, 0.12, -0.62, 0.12);
    ctx.restore();
  }

  function draw(ctx) {
    ctx.drawImage(backdrop, 0, 0, W, H);
    ctx.strokeStyle = '#dfe9ee';
    for (const near of [false, true]) {
      ctx.globalAlpha = near ? 0.5 : 0.28;
      ctx.lineWidth = near ? 1.5 : 1;
      ctx.beginPath();
      for (const r of streaks) {
        if (r.z > 0.72 !== near) continue;
        ctx.moveTo(r.x, r.y);
        ctx.lineTo(r.x + 2.6 * r.z, r.y - 25 * r.z);
      }
      ctx.stroke();
    }
    ctx.globalAlpha = 1;
    const under = (b) => b.sunk || (b === held && b.y > surface(b.x) + 6);
    for (const b of boats) if (!under(b)) drawBoat(ctx, b);

    const y = level();
    ctx.save();
    ctx.beginPath();
    ctx.moveTo(0, H);
    for (let i = 0; i < water.count; i++) ctx.lineTo(i * water.step, y - water.height[i]);
    ctx.lineTo(W, H);
    ctx.clip();
    ctx.fillStyle = 'rgba(52,68,92,.62)';
    ctx.fillRect(0, y - 50, W, H);
    ctx.globalAlpha = 0.5;
    const wide = 12;
    for (let x = 0; x < W; x += wide) {
      const bend = water.slope(x) * 70;
      const sx = clamp(x + bend, 0, mirror.width - wide);
      ctx.drawImage(mirror, sx, 0, wide, mirror.height, x, y - water.at(water.height, x), wide + 0.6, mirror.height);
    }
    ctx.globalAlpha = 0.6;
    ctx.drawImage(wet, 0, y);
    // Boats that are under, seen dimly through the water
    for (const b of boats) if (under(b)) drawBoat(ctx, b, 0.55);
    // Boats reflected, softly
    ctx.globalAlpha = 1;
    for (const b of boats) {
      if (!b.afloat || b.leaving || under(b)) continue;
      ctx.save();
      ctx.translate(0, surface(b.x) * 2 + 3);
      ctx.scale(1, -1);
      ctx.beginPath();
      ctx.rect(b.x - 60, 0, 120, surface(b.x));
      ctx.clip();
      const fade = b.paper;
      b.paper = [`${fade[0]}40`, `${fade[1]}40`];
      drawBoat(ctx, b);
      b.paper = fade;
      ctx.restore();
    }
    ctx.restore();
    ctx.strokeStyle = 'rgba(224,236,240,.75)';
    ctx.lineWidth = 1.1;
    for (const u of bubbles) {
      ctx.beginPath();
      ctx.arc(u.x, u.y, u.r, 0, 7);
      ctx.stroke();
    }
    ctx.strokeStyle = 'rgba(224,236,240,.6)';
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    for (let i = 0; i < water.count; i++) ctx.lineTo(i * water.step, y - water.height[i]);
    ctx.stroke();
    drops.draw(ctx, '#e4eef2');
  }

  /** One boat by its number, where every boat is ('sweep'), or everything ('all'). */
  function capture(key) {
    const here = boats.filter((b) => !b.leaving && !b.sunk);
    if (key === 'all' || key === 'sweep') return { W, boats: structuredClone(here) };
    return { W, boat: structuredClone(here.find((b) => b.id === key) ?? null) };
  }

  function restore(state, key) {
    const k = W / state.W;
    const kept = structuredClone(state);
    for (const b of [...(kept.boats ?? []), kept.boat]) if (b) b.x *= k;
    if (key === 'all') {
      boats = kept.boats;
      folded = Math.max(folded, ...boats.map((b) => b.id)); // numbers stay unique
    } else if (key === 'sweep') {
      const was = new Map(kept.boats.map((b) => [b.id, b]));
      boats = boats.map((b) => (b.leaving || b.sunk ? b : was.get(b.id) ?? b));
    } else {
      boats = boats.filter((b) => b.id !== key);
      if (kept.boat) boats.push(kept.boat);
    }
    for (const b of boats) b.vx = b.vy = 0;
    for (const b of boats) if (!b.sunk) b.water = 0;
    water.current.fill(0); // or it would carry them straight off again
    held = null;
  }

  return {
    resize, update, draw, capture, restore,
    ambience: { frequency: 2600, volume: 0.09, wander: 0.015 },
    hint: () => hints.next(),
    cursor: () => (held ? 'grabbing' : boats.some((b) => Math.hypot(b.x - hand.x, b.y - 10 - hand.y) < b.size) ? 'grab' : 'default'),
    state: () => ({ boats, water, full, level: level() }),
  };
}
