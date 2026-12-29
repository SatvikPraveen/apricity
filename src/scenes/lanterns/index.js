import { canvas } from '../../engine/grain.js';
import { Hand, Hints } from '../../engine/hand.js';
import { Sweep } from '../../engine/history.js';
import { clamp, ease, lerp, seeded } from '../../engine/maths.js';
import { disc, pines, ridge, sheet, sky } from '../../engine/scenery.js';

const NOTES = [261.6, 293.7, 329.6, 392, 440, 523.3, 587.3, 659.3];
const MOST = 44;

export default function lanterns(env) {
  const hand = new Hand();
  const hints = new Hints({
    water: 'Click the water to light a lantern',
    guide: 'Move the cursor to guide them',
    sky: 'Lift one from the water, or click the sky',
    dip: 'Hold a floating lantern still to dip it under',
  });
  let W, H, shore, backdrop, glow;
  let list = [];
  let rings = [];
  let stars = [];
  let held = null;
  let clock = 0;
  let made = 0;
  let still = 0; // how long the hand has rested
  let lit = false; // this press lit the lantern it holds
  let commit = null; // makes the current press an undo step
  const sweep = new Sweep(() => env.mark('sweep'));

  // Nearer the viewer is lower on the screen and larger.
  const depth = (y) => clamp((y - shore) / (H - shore), 0, 1);
  const scaleAt = (y) => lerp(0.34, 1.35, depth(y));

  function resize(view) {
    const [rx, ry] = W ? [view.width / W, view.height / H] : [1, 1];
    W = view.width;
    H = view.height;
    shore = H * 0.55;
    for (const l of list) {
      l.x *= rx;
      l.y *= ry;
    }
    backdrop = sheet(view, (ctx, w, h) => {
      sky(ctx, w, h, [[0, '#121830'], [0.35, '#273257'], [0.55, '#5a5578'], [0.56, '#2a3455'], [1, '#10172c']], '#c8d2f0', 0.02);
      disc(ctx, w * 0.78, h * 0.18, 26, '#f5ecd6', 6);
      ctx.globalAlpha = 0.9;
      const rand = seeded(3);
      ctx.fillStyle = '#f5ecd6';
      for (let i = 0; i < w / 9; i++) {
        ctx.globalAlpha = 0.25 + rand() * 0.6;
        ctx.beginPath();
        ctx.arc(rand() * w, rand() * h * 0.44, 0.5 + rand() * 1.1, 0, 7);
        ctx.fill();
      }
      ctx.globalAlpha = 1;
      const land = canvas(w, h * 0.55);
      const l = land.getContext('2d');
      const far = { y: h * 0.545, height: 130, scale: 190, seed: 21, colour: '#343c62', light: '#6b6a8f', haze: '#59577c', reach: 90 };
      ridge(l, w, h, far);
      const near = ridge(l, w, h, { y: h * 0.553, height: 44, scale: 130, seed: 27, colour: '#1b2342', haze: '#2b3357', reach: 60 });
      pines(l, near, { from: 0, to: w, count: Math.round(w / 17), size: 40, colour: '#151c37', seed: 2 });
      ctx.drawImage(land, 0, 0);
      ctx.save();
      ctx.globalAlpha = 0.42;
      ctx.translate(0, h * 1.1);
      ctx.scale(1, -1);
      ctx.drawImage(land, 0, 0);
      ctx.restore();
      ctx.fillStyle = '#f5ecd6';
      for (let i = 0; i < 130; i++) {
        const t = rand();
        ctx.globalAlpha = 0.07 + rand() * 0.32;
        const spread = 16 + t * 70;
        ctx.fillRect(w * 0.78 + (rand() - 0.5) * spread * 2, h * 0.56 + t * h * 0.42, 6 + rand() * 34 * (0.3 + t), 1.3);
      }
      ctx.globalAlpha = 1;
    });
    glow = canvas(256, 256);
    const g = glow.getContext('2d');
    const r = g.createRadialGradient(128, 128, 4, 128, 128, 128);
    r.addColorStop(0, 'rgba(255,196,110,.85)');
    r.addColorStop(0.25, 'rgba(255,160,76,.32)');
    r.addColorStop(1, 'rgba(255,130,60,0)');
    g.fillStyle = r;
    g.fillRect(0, 0, 256, 256);
    if (!list.length) for (const [x, y] of [[0.3, 0.74], [0.42, 0.63], [0.58, 0.82], [0.68, 0.67]]) light(W * x, H * y).lit = 1;
  }

  function light(x, y) {
    if (list.length >= MOST) list.splice(list.findIndex((l) => l !== held), 1);
    const l = { id: ++made, x, y, vx: 0, vy: 0, lit: 0, sky: y < shore, size: y < shore ? 0.8 : scaleAt(y), phase: Math.random() * 7, hue: Math.random() };
    list.push(l);
    return l;
  }

  const ring = (x, y, size) => rings.length < 70 && rings.push({ x, y, size, age: 0 });

  function update(dt, pointer) {
    hand.update(pointer, dt);
    clock += dt;
    if (hand.pressed) {
      const { x, y } = hand.pressed;
      held = [...list].reverse().find((l) => Math.hypot(l.x - x, l.y - 14 * l.size - y) < 27 * l.size + 6) ?? null;
      still = 0;
      lit = !held;
      if (held) commit = env.prepare(held.id);
      else {
        env.mark(made + 1); // it is not here yet, so undoing takes it away
        commit = null;
        held = light(x, y);
        hints.done(y < shore ? 'sky' : 'water');
        if (y > shore) ring(x, y, 1);
        env.sound.chime(NOTES[Math.floor(clamp(x / W, 0, 0.999) * NOTES.length)]);
      }
    }
    sweep.update(dt);
    if (held) {
      if (hand.speed > 25) commit?.();
      still = hand.speed < 20 ? still + dt : 0;
      const dipping = !held.sky && held.y > shore + 8 && !lit && still > 0.45;
      held.dip = clamp((held.dip ?? 0) + (dipping ? dt / 1.2 : -dt * 2), 0, 1);
      if (dipping && Math.random() < dt * 3) ring(held.x, held.y, held.size * 0.5);
      held.vx = clamp((hand.x - held.x) * 11, -500, 500);
      held.vy = clamp((hand.y + 12 * held.size - held.y) * 11, -500, 500);
      if (hand.released || !hand.down) {
        const up = held.y < shore + 4;
        if (up && !held.sky) hints.done('sky');
        held.sky = up;
        if (!up) ring(held.x, held.y, 1);
        held = null;
      } else if (held.dip >= 1) {
        commit?.();
        const { id, x, y, size } = held;
        list = list.filter((l) => l.id !== id);
        held = null;
        for (const k of [1, 0.6, 0.3]) ring(x, y, size * k);
        env.sound.thump(0.1);
        hints.done('dip');
      }
    }

    if (hand.present && hand.y > shore && hand.speed > 60 && Math.random() < dt * 14) ring(hand.x, hand.y, 0.55);
    let guided = false;
    for (const l of list) {
      l.lit = Math.min(1, l.lit + dt * 0.9);
      if (l !== held && l.dip) l.dip = Math.max(0, l.dip - dt * 2);
      if (l !== held) {
        const push = hand.near(l.x, l.y - 14 * l.size, 150) * (hand.speed > 25 ? 1 : 0);
        // Mostly sideways movement is meant to guide; passing by is not.
        if (push > 0.15 && Math.abs(hand.vx) > 180 && Math.abs(hand.vx) > 2 * Math.abs(hand.vy)) sweep.touch();
        if (push > 0.1 && hand.speed > 120) guided = true;
        l.vx += clamp(hand.vx, -700, 700) * push * dt * 1.7;
        l.vy += clamp(hand.vy, -700, 700) * push * dt * (l.sky ? 1.2 : 0.8);
        if (l.sky && l.y > shore + 6) {
          l.sky = false; // blown down onto the lake
          ring(l.x, l.y, 1);
        }
        if (l.sky) {
          l.vx += (Math.sin(clock * 0.25 + l.phase) * 9 + 5 - l.vx) * ease(0.7, dt);
          l.vy += (-19 - l.vy) * ease(0.8, dt);
          l.size += (0.55 - l.size) * ease(0.05, dt);
        } else {
          l.vx += (Math.sin(clock * 0.17 + l.phase) * 7 - l.vx) * ease(0.8, dt);
          l.vy += (Math.cos(clock * 0.13 + l.phase) * 2.5 - l.vy) * ease(0.9, dt);
          if (Math.hypot(l.vx, l.vy) > 28 && Math.random() < dt * 2.5) ring(l.x, l.y, l.size * 0.8);
        }
      }
      l.x += l.vx * dt;
      l.y += l.vy * dt;
      if (l === held) l.size += ((l.y > shore ? scaleAt(l.y) : 0.8) - l.size) * ease(6, dt);
      else if (!l.sky) {
        l.y = clamp(l.y, shore + 9, H - 14);
        l.size = scaleAt(l.y);
        if (l.x < 20 || l.x > W - 20) l.vx += (l.x < 20 ? 60 : -60) * dt;
      }
    }
    if (guided) hints.done('guide');
    // Lanterns that rise out of sight stay on as stars.
    list = list.filter((l) => {
      if (!l.sky || l === held || (l.y > -40 && l.x > -60 && l.x < W + 60)) return true;
      if (stars.length > 120) stars.shift();
      stars.push({ x: Math.random(), y: Math.random() * 0.34, age: 0 });
      return false;
    });
    for (const s of stars) s.age += dt;
    for (const r of rings) r.age += dt;
    rings = rings.filter((r) => r.age < 2.4);
  }

  function lantern(ctx, l) {
    const flicker = env.calm ? 1 : 0.93 + 0.07 * Math.sin(clock * 7 + l.phase * 9) * Math.sin(clock * 3.1 + l.phase);
    const dip = l.dip ?? 0;
    const on = l.lit * flicker * (1 - dip);
    // The glow is light on the air, so the waterline does not cut it.
    ctx.globalCompositeOperation = 'lighter';
    ctx.globalAlpha = on * 0.8;
    ctx.drawImage(glow, l.x - 88 * l.size, l.y + (dip * 34 - 104) * l.size, 176 * l.size, 176 * l.size);
    ctx.globalCompositeOperation = 'source-over';
    ctx.globalAlpha = 1;
    ctx.save();
    if (dip > 0) {
      // The waterline stays where it is while the lantern goes down behind it.
      ctx.beginPath();
      ctx.rect(l.x - 200, l.y - 400, 400, 400 + 5 * l.size);
      ctx.clip();
      ctx.translate(0, dip * 34 * l.size);
    }
    ctx.translate(l.x, l.y + (l.sky || env.calm ? 0 : Math.sin(clock * 1.3 + l.phase) * 1.3));
    ctx.scale(l.size, l.size);
    ctx.rotate(clamp(l.vx * 0.0012, -0.3, 0.3));
    const paper = ctx.createLinearGradient(0, -34, 0, 2);
    paper.addColorStop(0, l.hue < 0.5 ? '#c9583a' : '#c67438');
    paper.addColorStop(1, on > 0.5 ? '#ffe0a0' : '#dba467');
    ctx.fillStyle = paper;
    ctx.beginPath();
    if (l.sky) {
      ctx.moveTo(-10, 0);
      ctx.bezierCurveTo(-15, -13, -18, -34, 0, -35);
      ctx.bezierCurveTo(18, -34, 15, -13, 10, 0);
    } else ctx.roundRect(-13, -29, 26, 29, 4);
    ctx.fill();
    if (!l.sky) {
      ctx.strokeStyle = 'rgba(102,42,32,.55)';
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      for (const x of [-4.5, 4.5]) {
        ctx.moveTo(x, -29);
        ctx.lineTo(x, 0);
      }
      ctx.stroke();
      ctx.fillStyle = '#4b2b2b';
      ctx.fillRect(-18, -1, 36, 4);
    } else {
      ctx.fillStyle = '#5a2d2a';
      ctx.fillRect(-10, -1.5, 20, 2.5);
    }
    ctx.fillStyle = `rgba(255,247,214,${on})`;
    ctx.beginPath();
    ctx.ellipse(0, -9, 4, 7, 0, 0, 7);
    ctx.fill();
    ctx.restore();
  }

  function reflection(ctx, l) {
    const y = l.sky ? shore + (shore - l.y) * 0.8 : l.y;
    if (y > H + 40) return;
    const strength = l.lit * (1 - (l.dip ?? 0)) * (l.sky ? 0.32 : 0.62);
    const long = (l.sky ? 30 : 62) * l.size;
    ctx.fillStyle = '#ffb060';
    for (let i = 0; i < 9; i++) {
      const t = i / 9;
      const sway = env.calm ? 0 : Math.sin(clock * 2.1 + i * 1.7 + l.phase) * 4.5 * l.size;
      const wide = (15 - t * 9) * l.size;
      ctx.globalAlpha = strength * (1 - t);
      ctx.fillRect(l.x - wide + sway, y + 4 * l.size + t * long, wide * 2, 2.7 * l.size);
    }
    ctx.globalAlpha = 1;
  }

  function draw(ctx) {
    ctx.drawImage(backdrop, 0, 0, W, H);
    ctx.fillStyle = '#ffdca0';
    for (const s of stars) {
      ctx.globalAlpha = Math.min(1, s.age / 3) * (0.75 + 0.25 * Math.sin(clock * 1.5 + s.x * 40));
      ctx.beginPath();
      ctx.arc(s.x * W, s.y * H, 1.9, 0, 7);
      ctx.fill();
    }
    ctx.globalCompositeOperation = 'lighter';
    for (const l of list) reflection(ctx, l);
    ctx.globalCompositeOperation = 'source-over';
    ctx.strokeStyle = '#b9c4e6';
    for (const r of rings) {
      const t = r.age / 2.4;
      const k = scaleAt(r.y) * r.size;
      ctx.globalAlpha = (1 - t) ** 2 * 0.45;
      ctx.lineWidth = 1.3;
      ctx.beginPath();
      ctx.ellipse(r.x, r.y, (8 + t * 68) * k, (2.5 + t * 19) * k, 0, 0, 7);
      ctx.stroke();
    }
    ctx.globalAlpha = 1;
    list.sort((a, b) => a.y - b.y);
    for (const l of list) if (l !== held) lantern(ctx, l);
    if (held) lantern(ctx, held);
  }

  /** One lantern by its number, where they all are ('sweep'), or everything ('all'). */
  function capture(key) {
    if (key === 'all' || key === 'sweep') return { W, H, list: structuredClone(list), stars: structuredClone(stars) };
    return { W, H, one: structuredClone(list.find((l) => l.id === key) ?? null) };
  }

  function restore(state, key) {
    const kept = structuredClone(state);
    for (const l of [...(kept.list ?? []), kept.one]) {
      if (!l) continue;
      l.x *= W / state.W;
      l.y *= H / state.H;
      l.vx = l.vy = l.dip = 0;
    }
    if (key === 'all') {
      ({ list, stars } = kept);
      made = Math.max(made, ...list.map((l) => l.id)); // numbers stay unique
    } else if (key === 'sweep') {
      const was = new Map(kept.list.map((l) => [l.id, l]));
      list = list.map((l) => was.get(l.id) ?? l);
    } else {
      list = list.filter((l) => l.id !== key);
      if (kept.one) list.push(kept.one);
    }
    held = null;
  }

  return {
    resize, update, draw, capture, restore,
    ambience: { frequency: 240, volume: 0.09, wander: 0.03 },
    hint: () => hints.next(),
    cursor: () => (held ? 'grabbing' : 'default'),
    state: () => ({ list, stars, shore }),
  };
}
