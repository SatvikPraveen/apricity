import { Ground } from '../../engine/ground.js';
import { stipple } from '../../engine/grain.js';
import { Hand, Hints } from '../../engine/hand.js';
import { clamp, ease, lerp, noise1d, smoothstep } from '../../engine/maths.js';
import { Puffs } from '../../engine/particles.js';
import { disc, ridge, sheet, sky } from '../../engine/scenery.js';

const LOAD = 9000; // most sand a hand can carry, as an area
const BASKET = { from: 34, gap: 44, kinds: ['tower', 'keep', 'cone', 'shell', 'star', 'flag'] };
const SIZE = { tower: [58, 66], keep: [92, 60], cone: [46, 62], shell: [26, 20], star: [28, 26], flag: [10, 58] };
const isSand = (kind) => kind === 'tower' || kind === 'keep' || kind === 'cone';

export default function beach(env) {
  const hand = new Hand();
  const hints = new Hints({
    dig: 'Press and drag through the sand to scoop it up',
    pour: 'Keep holding, lift it out, and let it pour',
    mould: 'Drag a sand mould from the towel',
    dress: 'Add a shell or a flag',
    crumble: 'Double-click a tower to crumble it into sand',
  });
  const grains = new Puffs(500);
  let W, H, ground, backdrop, texture;
  let things = [];
  let held = null;
  let carried = 0;
  let wave = 9; // seconds into the wave cycle
  let clock = 0;
  let wet;
  let shore = 0;
  let fresh = false; // the held thing has only just left the towel
  let moved = false; // the held thing has been carried
  let gone = false; // this press crumbled something, so it should not dig as well
  let commit = null; // makes the current press an undo step

  const CYCLE = 26;
  const seaLevel = () => {
    // A quiet lapping, and once a cycle a longer wash up the beach.
    const wash = Math.sin(Math.PI * clamp((wave - CYCLE + 9) / 9, 0, 1)) ** 2;
    return H * 0.865 - Math.sin(clock * 0.8) * 5 - wash * H * 0.115;
  };

  function resize(view) {
    const before = ground && { W, H, depth: ground.depth };
    W = view.width;
    H = view.height;
    const bumps = noise1d(77);
    const top = (x) => lerp(H * 0.665, H * 0.73, smoothstep(0, W * 0.6, x)) + smoothstep(W * 0.55, W, x) * H * 0.2 + bumps(x / 90) * 5;
    ground = new Ground({ width: W + 6, base: () => H + 30, rest: (x) => H + 30 - top(x), steepest: 1.15 });
    if (before && before.H === H && before.depth.length === ground.count) ground.depth.set(before.depth);
    for (const t of things) {
      t.x *= W / before.W;
      t.y += H - before.H;
    }
    wet = new Float32Array(ground.count);
    backdrop = sheet(view, (ctx, w, h) => {
      sky(ctx, w, h, [[0, '#5b86a6'], [0.35, '#9dbcc0'], [0.55, '#f1d3ad'], [0.7, '#f3b98f']], '#fff2d8', 0.1);
      disc(ctx, w * 0.72, h * 0.42, 30, '#fff0c8', 7);
      ridge(ctx, w, h, { y: h * 0.575, height: 42, scale: 230, seed: 12, colour: '#8fa3ad', light: '#e9c4a4', haze: '#c6bfb4', reach: 50 });
      ctx.fillStyle = '#5f93a0';
      ctx.fillRect(0, h * 0.565, w, h);
      ctx.drawImage(stipple(w, h, [250, 224, 184], (x, y) => {
        if (y < h * 0.565) return 0;
        const near = Math.abs(x - w * 0.72) / (40 + (y - h * 0.565) * 1.3);
        return (0.05 + 0.6 * Math.exp(-near * near)) * (Math.sin(y * 0.9 + Math.sin(x / 40)) > 0 ? 1 : 0.25);
      }), 0, 0);
    });
    texture = stipple(W + 6, H * 0.62, [178, 128, 88], (x, y) => 0.1 + 0.3 * smoothstep(0, H * 0.5, y) + 0.07 * Math.sin(y / 9 + Math.sin(x / 70) * 2));
  }

  const slot = (i) => BASKET.from + 30 + i * BASKET.gap;
  const towel = () => ground.surface(BASKET.from + 130);
  const slotAt = (x, y) => (Math.abs(y - towel() + 22) < 34 ? BASKET.kinds.findIndex((_, i) => Math.abs(slot(i) - x) < BASKET.gap / 2) : -1);

  function thingAt(x, y) {
    for (let i = things.length - 1; i >= 0; i--) {
      const t = things[i];
      const [w, h] = SIZE[t.kind];
      if (Math.abs(x - t.x) < Math.max(14, w / 2) && y < t.y + 6 && y > t.y - h - 6) return t;
    }
    return null;
  }

  /** Where something dropped at x would stand: on sand, or on another tower. */
  function support(t) {
    let y = ground.surface(t.x);
    let on = null;
    if (isSand(t.kind)) y = Math.max(ground.surface(t.x - 14), ground.surface(t.x + 14), y);
    for (const o of things) {
      if (o === t || !isSand(o.kind) || o.kind === 'cone' && isSand(t.kind) || o === held) continue;
      const top = o.y - SIZE[o.kind][1] * o.firm;
      if (Math.abs(o.x - t.x) < SIZE[o.kind][0] * 0.4 && top < y && t.y < top + 22 && !leansOn(o, t)) {
        y = top + 1;
        on = o;
      }
    }
    return { y, on };
  }
  const leansOn = (a, b) => {
    for (let o = a; o; o = o.on) if (o === b) return true;
    return false;
  };

  function update(dt, pointer) {
    hand.update(pointer, dt);
    clock += dt;
    wave = (wave + dt) % CYCLE;
    if (hand.pressed) {
      const { x, y } = hand.pressed;
      commit = env.prepare();
      gone = moved = false;
      const old = hand.pressed.double && slotAt(x, y) < 0 && thingAt(x, y);
      if (old && isSand(old.kind)) crumble(old);
      const s = slotAt(x, y);
      held = s >= 0 || gone ? null : thingAt(x, y);
      fresh = s >= 0;
      if (s >= 0) {
        held = { kind: BASKET.kinds[s], x, y, vy: 0, firm: 1, on: null };
        things.push(held);
        if (things.length > 60) things.shift();
      }
      if (held) held.on = null;
    }
    if (held) {
      if (hand.speed > 25) moved = true;
      if (moved && !fresh) commit?.();
      const h = SIZE[held.kind][1];
      held.x += (clamp(hand.x, 20, W - 20) - held.x) * ease(26, dt);
      held.y += (hand.y + h / 2 - held.y) * ease(26, dt);
      if (hand.released || !hand.down) {
        if (overTowel(hand.x, hand.y)) {
          // Put back. If it only just came from here, nothing has happened.
          if (!fresh) commit?.();
          things = things.filter((o) => o !== held);
        } else if (moved || fresh) {
          commit?.();
          held.vy = 0;
          held.fresh = isSand(held.kind);
          hints.done(isSand(held.kind) ? 'mould' : 'dress');
        }
        held = null;
      }
    } else if (hand.down && !gone) dig(dt);
    if (!hand.down && carried > 0) pour(Math.max(4000 * dt, carried * ease(10, dt)));

    const digging = hand.down && !held && hand.y > ground.surface(hand.x) - 10;
    env.sound.rub(digging ? clamp(hand.speed / 700, 0, 0.8) : carried > 0 ? 0.12 : 0, digging ? 0.35 : 0);

    for (const t of things) if (t !== held) stand(t, dt);
    sea(dt);
    for (let i = 0; i < 14; i++) ground.settle();
    grains.update(dt, 700);
    for (const g of grains.items) if (g.y > ground.surface(g.x) + 3) g.age = g.life;
    things = things.filter((t) => t.firm > 0.12);
  }

  function crumble(t) {
    env.mark();
    commit = null;
    const [w, h] = SIZE[t.kind];
    ground.heap(t.x, w * h * 0.7 * t.firm, w * 0.8);
    for (let i = 0; i < 34; i++) grains.add(t.x + (Math.random() - 0.5) * w, t.y - Math.random() * h * t.firm, (Math.random() - 0.5) * 90, -Math.random() * 40, 1.2 + Math.random() * 1.6, 1, { alpha: 1 });
    things = things.filter((o) => o !== t);
    gone = true;
    env.sound.thump(0.18);
    hints.done('crumble');
  }

  const overTowel = (x, y) => x > BASKET.from - 10 && x < BASKET.from + BASKET.gap * BASKET.kinds.length + 26 && Math.abs(y - towel() + 22) < 40;

  function dig(dt) {
    const reach = 19;
    if (hand.y + reach * 0.6 > ground.surface(hand.x) && hand.speed > 15) commit?.();
    const from = Math.max(0, Math.ceil((hand.x - reach) / ground.step));
    const to = Math.min(ground.count - 1, Math.floor((hand.x + reach) / ground.step));
    let taken = 0;
    for (let i = from; i <= to; i++) {
      const dx = i * ground.step - hand.x;
      const bottom = hand.y + Math.sqrt(reach * reach - dx * dx) * 0.6;
      const extra = bottom - (ground.base[i] - ground.depth[i]);
      const room = (LOAD - carried - taken) / ground.step;
      const take = clamp(extra * ease(13, dt), 0, Math.min(Math.max(0, ground.depth[i] - 45), Math.max(0, room)));
      ground.depth[i] -= take;
      taken += take * ground.step;
    }
    carried += taken;
    if (carried > 2500) hints.done('dig');
    const clearance = ground.surface(hand.x) - hand.y;
    if (clearance > 26 && carried > 0) {
      pour(3600 * dt);
      if (clearance > 40) hints.done('pour');
    } else if (carried >= LOAD * 0.97 && Math.abs(hand.vx) > 30) {
      // A full hand pushes the rest ahead like a plough.
      const x = hand.x + Math.sign(hand.vx) * 34;
      const spare = Math.min(carried, Math.abs(hand.vx) * dt * 20);
      carried -= spare;
      ground.heap(x, spare, 22);
    }
  }

  function pour(area) {
    const amount = Math.min(area, carried);
    if (amount <= 0) return;
    carried = carried - amount < 1 ? 0 : carried - amount;
    ground.heap(hand.x, amount, 13);
    for (let i = 0; i < 3; i++) grains.add(hand.x + (Math.random() - 0.5) * 11, hand.y + 8, hand.vx * 0.1 + (Math.random() - 0.5) * 16, 60 + Math.random() * 90, 1 + Math.random() * 1.2, 1.2, { alpha: 1 });
  }

  function stand(t, dt) {
    const { y, on } = support(t);
    t.on = on;
    if (t.y < y - 1) {
      t.vy = Math.min(800, t.vy + 1500 * dt);
      t.y = Math.min(y, t.y + t.vy * dt);
    } else {
      if (t.vy > 60 || t.fresh) {
        if (t.fresh && !on) ground.level(t.x - SIZE[t.kind][0] * 0.55, t.x + SIZE[t.kind][0] * 0.55);
        grains.burst(t.x, y, 12, 90, 1.8, 0.6, { alpha: 1 });
        env.sound.thump(isSand(t.kind) ? 0.12 : 0.03);
        t.fresh = false;
      }
      t.vy = 0;
      t.y = y;
    }
  }

  function sea(dt) {
    const level = seaLevel();
    // Water comes in from the right and stops at the first sand above it,
    // so a wall really does protect what is behind.
    let i = ground.count - 1;
    while (i > 0 && ground.base[i] - ground.depth[i] > level) i--;
    shore = i * ground.step;
    for (let j = 0; j < ground.count; j++) {
      if (j <= i) {
        wet[j] = Math.max(0, wet[j] - dt * 0.09);
        continue;
      }
      wet[j] = 1;
      const s = ground.base[j] - ground.depth[j];
      const a = ground.depth[Math.max(0, j - 2)];
      const b = ground.depth[Math.min(ground.count - 1, j + 2)];
      const t = ease(clamp((s - level) / 14, 0.1, 1) * 0.7, dt);
      ground.depth[j] += ((a + b) / 2 - ground.depth[j]) * t + (ground.rest[j] - ground.depth[j]) * t * 0.16;
    }
    // The lapping edge slowly eats at a wall that stands in the water.
    if (i < ground.count - 2) {
      const bite = Math.min(5 * dt, Math.max(0, ground.depth[i] - ground.rest[i]));
      ground.depth[i] -= bite;
      ground.depth[i + 1] += bite;
    }
    for (const t of things) {
      if (t === held || t.x < shore || t.y < level + 2 || t.on) continue;
      if (!isSand(t.kind)) {
        t.x = Math.min(W - 12, t.x + (t.kind === 'flag' ? 0 : 14 * dt));
        continue;
      }
      const lost = dt * 0.13;
      ground.heap(t.x, lost * SIZE[t.kind][0] * SIZE[t.kind][1] * 0.8, SIZE[t.kind][0] * 0.7);
      t.firm -= lost;
    }
  }

  function drawThing(ctx, t, k = 1) {
    const [w, h] = SIZE[t.kind];
    ctx.save();
    ctx.translate(t.x, t.y);
    ctx.scale(k * lerp(1.18, 1, t.firm), k * t.firm);
    const sand = '#e2b47f';
    const shade = '#c99462';
    if (isSand(t.kind)) {
      ctx.beginPath();
      if (t.kind === 'cone') {
        ctx.moveTo(-w / 2, 4);
        ctx.lineTo(-3, -h);
        ctx.lineTo(3, -h);
        ctx.lineTo(w / 2, 4);
      } else {
        const top = w * (t.kind === 'keep' ? 0.46 : 0.41);
        const teeth = t.kind === 'keep' ? 4 : 3;
        ctx.moveTo(-w / 2, 4);
        ctx.lineTo(-top, -h + 11);
        const unit = (top * 2) / (teeth * 2 - 1);
        for (let i = 0; i < teeth; i++) {
          const x = -top + i * unit * 2;
          ctx.lineTo(x, -h);
          ctx.lineTo(x + unit, -h);
          ctx.lineTo(x + unit, -h + 11);
          if (i < teeth - 1) ctx.lineTo(x + unit * 2, -h + 11);
        }
        ctx.lineTo(w / 2, 4);
      }
      ctx.closePath();
      ctx.fillStyle = sand;
      ctx.fill();
      ctx.clip();
      ctx.fillStyle = shade;
      ctx.globalAlpha = 0.55;
      ctx.fillRect(-w / 2, -h, w * 0.27, h + 5);
      ctx.globalAlpha = 0.8;
      ctx.drawImage(texture, 60, 90, w, h + 5, -w / 2, -h, w, h + 5);
      ctx.globalAlpha = 1;
      ctx.fillStyle = '#9d6d48';
      if (t.kind !== 'cone') {
        ctx.beginPath();
        ctx.roundRect(-6, -21, 12, 30, 6);
        ctx.fill();
        ctx.fillRect(-w * 0.27, -h + 24, 5, 10);
        ctx.fillRect(w * 0.27 - 5, -h + 24, 5, 10);
      }
    } else if (t.kind === 'shell') {
      ctx.fillStyle = '#f7e2d3';
      ctx.beginPath();
      ctx.moveTo(-5, 1);
      ctx.bezierCurveTo(-24, -13, -9, -23, 0, -21);
      ctx.bezierCurveTo(9, -23, 24, -13, 5, 1);
      ctx.fill();
      ctx.strokeStyle = '#d99a84';
      ctx.lineWidth = 1.4;
      for (const a of [-9, -4.5, 0, 4.5, 9]) {
        ctx.beginPath();
        ctx.moveTo(a * 0.25, 0);
        ctx.lineTo(a, -18 + Math.abs(a) * 0.4);
        ctx.stroke();
      }
    } else if (t.kind === 'star') {
      ctx.translate(0, -11);
      ctx.fillStyle = '#d9694b';
      ctx.strokeStyle = '#d9694b';
      ctx.lineJoin = 'round';
      ctx.lineWidth = 4;
      ctx.beginPath();
      for (let i = 0; i < 10; i++) {
        const a = (i / 10) * Math.PI * 2 - Math.PI / 2;
        const r = i % 2 ? 4.5 : 12;
        ctx.lineTo(Math.cos(a) * r, Math.sin(a) * r);
      }
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
    } else {
      ctx.strokeStyle = '#6b4a3a';
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.moveTo(0, 8);
      ctx.lineTo(0, -h);
      ctx.stroke();
      const flap = env.calm ? 0 : Math.sin(clock * 4 + t.x) * 3;
      ctx.fillStyle = '#c9573c';
      ctx.beginPath();
      ctx.moveTo(0, -h);
      ctx.quadraticCurveTo(16, -h + 2 + flap, 33, -h + 11 + flap);
      ctx.quadraticCurveTo(14, -h + 17 - flap, 0, -h + 23);
      ctx.fill();
    }
    ctx.restore();
  }

  function draw(ctx) {
    ctx.drawImage(backdrop, 0, 0, W, H);
    const level = seaLevel();
    const trace = (c) => {
      c.beginPath();
      c.moveTo(0, H + 5);
      for (let i = 0; i < ground.count; i++) c.lineTo(i * ground.step, ground.base[i] - ground.depth[i]);
      c.lineTo(W + 6, H + 5);
    };
    const inFront = (t) => t.kind === 'shell' || t.kind === 'star';
    for (const t of things) if (t !== held && !inFront(t)) drawThing(ctx, t);
    ctx.save();
    trace(ctx);
    const g = ctx.createLinearGradient(0, H * 0.62, 0, H);
    g.addColorStop(0, '#f0c993');
    g.addColorStop(1, '#cf9a68');
    ctx.fillStyle = g;
    ctx.fill();
    ctx.clip();
    ctx.globalAlpha = 0.6;
    ctx.drawImage(texture, 0, H * 0.42);
    ctx.globalAlpha = 1;
    ctx.fillStyle = '#8a5f44';
    for (let i = 0; i < ground.count; i++) {
      if (wet[i] <= 0) continue;
      ctx.globalAlpha = wet[i] * 0.42;
      ctx.fillRect(i * ground.step - 0.2, ground.base[i] - ground.depth[i], ground.step + 0.3, 15);
    }
    ctx.restore();

    for (const t of things) if (t !== held && inFront(t)) drawThing(ctx, t);

    // The sea in front of the sand it covers
    ctx.save();
    ctx.beginPath();
    const first = Math.min(ground.count - 1, Math.ceil(shore / ground.step));
    const swell = (x) => level + Math.sin(x / 38 - clock * 1.6) * 2.4 * smoothstep(shore, shore + 90, x);
    ctx.moveTo(shore, level);
    for (let x = shore; x <= W + 6; x += 8) ctx.lineTo(x, swell(x));
    ctx.lineTo(W + 6, swell(W));
    ctx.lineTo(W + 6, H + 5);
    for (let i = ground.count - 1; i >= first; i--) ctx.lineTo(i * ground.step, Math.max(level, ground.base[i] - ground.depth[i]) + 3);
    ctx.closePath();
    ctx.fillStyle = 'rgba(82,146,158,.8)';
    ctx.fill();
    ctx.strokeStyle = '#fff7e8';
    ctx.lineWidth = 4;
    ctx.lineCap = 'round';
    ctx.beginPath();
    for (let x = shore; x <= W + 6; x += 8) ctx.lineTo(x, swell(x));
    ctx.stroke();
    ctx.restore();

    basket(ctx);
    grains.draw(ctx, '#d9a570');
    if (held) drawThing(ctx, held);
    if (carried > 60 && hand.down) {
      const r = Math.sqrt(carried) * 0.24;
      ctx.fillStyle = '#d9a570';
      ctx.beginPath();
      ctx.ellipse(hand.x, hand.y + 4, r + 4, r * 0.62 + 2, 0, 0, 7);
      ctx.fill();
    }
  }

  function basket(ctx) {
    const y = towel();
    const wide = BASKET.gap * BASKET.kinds.length + 16;
    ctx.fillStyle = '#f7ead6';
    ctx.fillRect(BASKET.from, y - 5, wide, 9);
    ctx.fillStyle = '#4f8f97';
    for (let x = 10; x < wide; x += 30) ctx.fillRect(BASKET.from + x, y - 5, 12, 9);
    BASKET.kinds.forEach((kind, i) => {
      const over = !held && slotAt(hand.x, hand.y) === i;
      const k = { tower: 0.6, keep: 0.42, cone: 0.62, shell: 1, star: 1, flag: 0.7 }[kind];
      drawThing(ctx, { kind, x: slot(i) - (kind === 'flag' ? 9 : 0), y: y - 7 - (over ? 5 : 0), firm: 1 }, k);
    });
  }

  function capture() {
    // Cloned together, so a flag still knows which tower it stands on.
    return structuredClone({ W, H, things, carried, depth: ground.depth });
  }

  function restore(state) {
    const now = { width: W, height: H };
    const kept = structuredClone(state);
    ({ W, H, things, carried } = kept);
    held = null;
    commit = null;
    if (W !== now.width || H !== now.height) resize(now);
    else ground.depth.set(kept.depth);
  }

  return {
    resize, update, draw, capture, restore,
    ambience: { frequency: 480, volume: 0.12, wander: 0.085 },
    hint: () => hints.next(),
    cursor: () => (held || (hand.down && carried) ? 'grabbing' : slotAt(hand.x, hand.y) >= 0 || thingAt(hand.x, hand.y) ? 'grab' : 'default'),
    state: () => ({ things, ground, carried, shore, setWave: (v) => { wave = v; }, towel: towel() }),
  };
}
