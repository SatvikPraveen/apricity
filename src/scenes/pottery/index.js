import { stipple } from '../../engine/grain.js';
import { Hand, Hints } from '../../engine/hand.js';
import { clamp, ease, lerp, seeded, smoothstep } from '../../engine/maths.js';
import { sheet, sky, disc } from '../../engine/scenery.js';

const ROWS = 72; // from the foot (0) to the rim
const SMALLEST = 17;
const WIDEST = 172;
const GLAZES = [
  { name: 'clay', colour: [190, 118, 84] },
  { name: 'cream', colour: [238, 222, 196] },
  { name: 'celadon', colour: [134, 172, 156] },
  { name: 'indigo', colour: [62, 80, 122] },
  { name: 'rust', colour: [204, 92, 52] },
];

export default function pottery(env) {
  const hand = new Hand();
  const hints = new Hints({
    shape: 'Press the side of the clay and move in or out',
    glaze: 'Choose a glaze jar, then paint the spinning pot',
    shelf: 'Click an empty place on the shelf to keep it and begin another',
    back: 'Click a pot on the shelf to bring it back to the wheel',
    drop: 'Drag a pot off the shelf to let it go',
  });
  let W, H, cx, wheel, shelfY, backdrop, grain, volume;
  let profile, colours, specks;
  let kept = []; // one pot, or nothing, for each place on the shelf
  let glaze = 0;
  let mode = null; // 'clay' or 'glaze' while the hand is down
  let side = 1;
  let turn = 0;
  let clock = 0;
  let moving = null; // a finished pot on its way to the shelf
  let coming = null; // a pot on its way back to the wheel
  let grab = null; // a pot in the hand
  let falling = [];
  let worked = 0;
  let commit = null; // makes the current press an undo step

  const rgb = (c, k = 1) => `rgb(${c.map((v) => Math.round(clamp(v * k, 0, 255))).join(',')})`;

  function lump() {
    profile = Float32Array.from({ length: ROWS }, (_, i) => {
      const t = i / (ROWS - 1);
      return 104 * Math.sqrt(Math.max(0.06, 1 - (t * 0.93) ** 2.6)) + 4;
    });
    colours = Array.from({ length: ROWS }, () => [...GLAZES[0].colour]);
    volume = area(profile) * 140;
    worked = 0;
  }

  const area = (p) => p.reduce((sum, r) => sum + r * r, 0) / ROWS;
  const height = () => clamp(volume / area(profile), 46, wheel - 135);

  function resize(view) {
    W = view.width;
    H = view.height;
    cx = W * 0.5;
    wheel = H * 0.79;
    shelfY = H * 0.36;
    if (!profile) {
      lump();
      const rand = seeded(14);
      specks = Array.from({ length: 170 }, () => ({ a: rand() * Math.PI * 2, t: rand(), w: 3 + rand() * 13, dark: rand() < 0.6 }));
    }
    grain = stipple(400, 560, [70, 36, 30], (x, y) => 0.05 + 0.5 * smoothstep(150, 400, x) ** 1.4 + 0.28 * smoothstep(110, 0, x));
    backdrop = sheet(view, paint);
  }

  const shelves = () => {
    const wide = Math.min(290, W * 0.26);
    return { x: W * 0.045, wide, slots: Math.max(3, Math.floor(wide / 62)) };
  };
  const jarX = (i) => W * 0.955 - (GLAZES.length - 1 - i) * Math.min(58, W * 0.062) - 22;
  const jarY = () => H * 0.715;

  function paint(ctx, w, h) {
    sky(ctx, w, h, [[0, '#574653'], [0.6, '#8b6660'], [1, '#6a4b4a']], '#f1c7a0', 0.06);
    // A window with evening light
    const wx = w * 0.73;
    const wy = h * 0.14;
    const [ww, wh] = [Math.min(250, w * 0.22), h * 0.35];
    ctx.save();
    ctx.beginPath();
    ctx.roundRect(wx, wy, ww, wh, [ww / 2, ww / 2, 4, 4]);
    ctx.clip();
    const g = ctx.createLinearGradient(0, wy, 0, wy + wh);
    g.addColorStop(0, '#9fb0bb');
    g.addColorStop(1, '#f5c48e');
    ctx.fillStyle = g;
    ctx.fillRect(wx, wy, ww, wh);
    disc(ctx, wx + ww * 0.62, wy + wh * 0.66, 19, '#fff0c6', 5);
    ctx.fillStyle = '#87796f';
    ctx.beginPath();
    ctx.ellipse(wx + ww * 0.25, wy + wh * 1.04, ww * 0.55, wh * 0.18, 0, 0, 7);
    ctx.ellipse(wx + ww * 0.85, wy + wh * 1.06, ww * 0.5, wh * 0.14, 0, 0, 7);
    ctx.fill();
    ctx.restore();
    ctx.strokeStyle = '#4c3539';
    ctx.lineWidth = 9;
    ctx.beginPath();
    ctx.roundRect(wx, wy, ww, wh, [ww / 2, ww / 2, 4, 4]);
    ctx.moveTo(wx + ww / 2, wy);
    ctx.lineTo(wx + ww / 2, wy + wh);
    ctx.moveTo(wx, wy + wh * 0.55);
    ctx.lineTo(wx + ww, wy + wh * 0.55);
    ctx.stroke();
    // Light falling across the wall
    ctx.drawImage(stipple(w, h, [255, 205, 148], (x, y) => {
      const d = Math.abs(x - (wx + ww / 2) + (y - h * 0.4) * 0.9);
      return 0.13 * Math.max(0, 1 - d / (w * 0.32)) * smoothstep(0, h * 0.4, y);
    }), 0, 0);
    // Shelf
    const s = shelves();
    ctx.fillStyle = '#4a3236';
    ctx.fillRect(s.x + 18, shelfY + 10, 9, 28);
    ctx.fillRect(s.x + s.wide - 27, shelfY + 10, 9, 28);
    ctx.fillStyle = '#a76d4e';
    ctx.fillRect(s.x, shelfY, s.wide, 12);
    ctx.fillStyle = '#c98c66';
    ctx.fillRect(s.x, shelfY, s.wide, 3.5);
    // Table
    const table = h * 0.72;
    ctx.fillStyle = '#7d5243';
    ctx.fillRect(0, table, w, h);
    ctx.fillStyle = '#a36e55';
    ctx.fillRect(0, table, w, 8);
    ctx.drawImage(stipple(w, h, [48, 28, 32], (x, y) => (y < table ? 0 : 0.08 + 0.42 * smoothstep(table, h, y) + 0.15 * Math.max(0, Math.sin(y / 6 + Math.sin(x / 95) * 3)))), 0, 0);
    // Wheel base
    ctx.fillStyle = '#4e4146';
    ctx.beginPath();
    ctx.ellipse(cx, wheel + 34, 232, 47, 0, 0, 7);
    ctx.fill();
    ctx.fillStyle = '#40353b';
    ctx.fillRect(cx - 46, wheel + 10, 92, h);
  }

  function update(dt, pointer) {
    hand.update(pointer, dt);
    clock += dt;
    turn += dt * (env.calm ? 1.6 : 7.5);
    if (hand.pressed && !moving && !coming) begin(hand.pressed);
    if (grab) carry(dt);
    for (const p of falling) {
      p.vy += 420 * dt;
      p.y += p.vy * dt;
      p.fade -= dt / 1.1;
    }
    falling = falling.filter((p) => p.fade > 0);
    if (!hand.down) mode = null;

    const h = height();
    const row = ((wheel - hand.y) / h) * (ROWS - 1);
    let touch = 0;
    if (mode === 'clay' && row > -6 && row < ROWS + 8) {
      commit?.();
      const want = clamp((hand.x - cx) * side, SMALLEST, WIDEST);
      const at = clamp(row, 0, ROWS - 1);
      const change = want - profile[Math.round(at)];
      // Fingers move a hand's width of clay, softly at the edges.
      const reach = 9 + Math.min(8, Math.abs(change) * 0.09);
      const t = ease(3.6, dt);
      for (let i = 0; i < ROWS; i++) {
        const d = (i - at) / reach;
        const k = Math.exp(-d * d);
        if (k > 0.01) profile[i] = clamp(profile[i] + (want - profile[i]) * k * t, SMALLEST, WIDEST);
      }
      smooth(ease(5, dt));
      touch = clamp(Math.abs(change) / 40, 0.08, 0.5);
      worked += Math.abs(change) * t;
      if (worked > 45) hints.done('shape');
    } else if (mode === 'glaze' && row > -2 && row < ROWS + 2 && Math.abs(hand.x - cx) < WIDEST + 20) {
      commit?.();
      const { colour } = GLAZES[glaze];
      for (let i = 0; i < ROWS; i++) {
        const k = Math.exp(-(((i - row) / 3.1) ** 2)) * ease(11, dt);
        if (k > 0.004) colours[i] = colours[i].map((v, c) => v + (colour[c] - v) * k);
      }
      worked = Math.max(worked, 3);
      if (glaze) hints.done('glaze');
      touch = 0.1;
    }
    env.sound.rub(touch, mode === 'clay' ? 0.75 : 0.35);

    if (coming) {
      coming.t += dt * 0.9;
      if (coming.t >= 1) coming = null;
    }
    if (moving) {
      moving.t = Math.min(1, moving.t + dt * 0.9);
      if (moving.t === 1) {
        kept[moving.slot] = moving;
        moving = null;
        env.sound.thump(0.15);
      }
    }
  }

  const slotX = (i) => {
    const s = shelves();
    return s.x + (s.wide * (i + 0.5)) / s.slots;
  };
  const slotAt = (x) => {
    const s = shelves();
    return clamp(Math.floor(((x - s.x) / s.wide) * s.slots), 0, s.slots - 1);
  };
  const overShelf = (x, y) => {
    const s = shelves();
    return x > s.x - 10 && x < s.x + s.wide + 10 && y > shelfY - 120 && y < shelfY + 45;
  };

  function shelve(slot) {
    moving = { profile, colours, volume, height: height(), slot, t: 0 };
  }

  function carry(dt) {
    const { pot: p, slot } = grab;
    if (!grab.moved && Math.hypot(hand.x - grab.x, hand.y - grab.y) > 10) {
      grab.moved = true;
      grab.commit();
      kept[slot] = null;
      Object.assign(p, { x: slotX(slot), y: shelfY - 3 });
    }
    if (grab.moved) {
      p.x += (hand.x - p.x) * ease(18, dt);
      p.y += (hand.y + 25 - p.y) * ease(18, dt);
    }
    if (hand.down && !hand.released) return;
    const { moved } = grab;
    grab = null;
    if (!moved) bringBack(p, slot);
    else if (overShelf(hand.x, hand.y)) kept[kept[slotAt(hand.x)] ? slot : slotAt(hand.x)] = p;
    else {
      falling.push(Object.assign(p, { vy: 0, fade: 1 }));
      env.sound.thump(0.12);
      hints.done('drop');
    }
  }

  /** Trade places with what is on the wheel, unless that is still a plain lump. */
  function bringBack(p, slot) {
    env.mark();
    kept[slot] = null;
    if (worked > 2) shelve(slot);
    ({ profile, colours, volume } = structuredClone(p));
    worked = 99;
    coming = { ...p, slot, t: 0 };
    hints.done('back');
  }

  function smooth(t) {
    let before = profile[0];
    for (let i = 1; i < ROWS - 1; i++) {
      const here = profile[i];
      profile[i] += ((before + profile[i + 1]) / 2 - here) * t * 0.55;
      before = here;
    }
  }

  function begin({ x, y }) {
    const jar = GLAZES.findIndex((_, i) => Math.abs(jarX(i) - x) < 27 && Math.abs(jarY() - 22 - y) < 36);
    if (jar >= 0) {
      glaze = jar;
      env.sound.chime(392 + jar * 65, 0.05);
      return;
    }
    if (overShelf(x, y)) {
      const slot = slotAt(x);
      if (kept[slot]) {
        grab = { pot: kept[slot], slot, x, y, moved: false, commit: env.prepare() };
        return;
      }
      env.mark();
      shelve(slot);
      lump();
      glaze = 0;
      hints.done('shelf');
      return;
    }
    side = x < cx ? -1 : 1;
    mode = glaze ? 'glaze' : 'clay';
    commit = env.prepare();
  }

  function outline(ctx, p, h) {
    ctx.beginPath();
    for (let i = 0; i < ROWS; i++) ctx.lineTo(-p[i], (-h * i) / (ROWS - 1));
    for (let i = ROWS - 1; i >= 0; i--) ctx.lineTo(p[i], (-h * i) / (ROWS - 1));
    ctx.ellipse(0, 0, p[0], p[0] * 0.17, 0, 0, Math.PI);
    ctx.closePath();
  }

  function pot(ctx, { profile: p, colours: c }, h, spinning) {
    const step = h / (ROWS - 1);
    ctx.save();
    outline(ctx, p, h);
    ctx.clip();
    for (let i = 0; i < ROWS; i++) {
      ctx.fillStyle = rgb(c[i]);
      // Rows curve with the pot, so bands of glaze look round.
      ctx.beginPath();
      ctx.ellipse(0, -i * step, p[i] + 1, p[i] * 0.17 + step, 0, 0, Math.PI);
      ctx.lineTo(-p[i] - 1, -(i + 1.2) * step);
      ctx.lineTo(p[i] + 1, -(i + 1.2) * step);
      ctx.fill();
    }
    if (spinning) {
      for (const s of specks) {
        const front = Math.cos(s.a + turn);
        if (front <= 0) continue;
        const r = p[Math.floor(s.t * (ROWS - 1))];
        ctx.globalAlpha = front * 0.3;
        ctx.fillStyle = s.dark ? '#5b2f28' : '#fff0d8';
        ctx.fillRect(Math.sin(s.a + turn) * r - (s.w * front) / 2, -s.t * h + front * r * 0.17, s.w * front, 1.7);
      }
      ctx.globalAlpha = 1;
    }
    ctx.globalAlpha = 0.75;
    const widest = Math.max(...p);
    ctx.drawImage(grain, -widest, -h, widest * 2, h + widest * 0.18);
    ctx.globalAlpha = 1;
    const shine = ctx.createLinearGradient(-widest, 0, widest, 0);
    shine.addColorStop(0, 'rgba(255,230,196,0)');
    shine.addColorStop(0.32, 'rgba(255,236,208,.24)');
    shine.addColorStop(0.5, 'rgba(255,230,196,0)');
    ctx.fillStyle = shine;
    ctx.fillRect(-widest, -h, widest * 2, h + 40);
    ctx.restore();
    // The rim and the hollow inside it
    const r = p[ROWS - 1];
    ctx.fillStyle = rgb(c[ROWS - 1], 1.13);
    ctx.beginPath();
    ctx.ellipse(0, -h, r, r * 0.17 + 1.5, 0, 0, 7);
    ctx.fill();
    const inside = ctx.createLinearGradient(-r, 0, r, 0);
    inside.addColorStop(0, rgb(c[ROWS - 1], 0.4));
    inside.addColorStop(1, rgb(c[ROWS - 1], 0.72));
    ctx.fillStyle = inside;
    ctx.beginPath();
    ctx.ellipse(0, -h + 0.8, r * 0.87, r * 0.13, 0, 0, 7);
    ctx.fill();
  }

  const shelfScale = (p) => Math.min(0.42, 88 / p.height, 27 / Math.max(...p.profile));

  function draw(ctx) {
    ctx.drawImage(backdrop, 0, 0, W, H);
    const small = (p, x, y) => {
      ctx.save();
      ctx.globalAlpha = 1;
      ctx.translate(x, y);
      ctx.scale(shelfScale(p), shelfScale(p));
      pot(ctx, p, p.height, false);
      ctx.restore();
    };
    kept.forEach((p, i) => p && small(p, slotX(i), shelfY - 3));

    // The turning wheel
    ctx.fillStyle = '#6d5d5e';
    ctx.beginPath();
    ctx.ellipse(cx, wheel + 13, 208, 38, 0, 0, 7);
    ctx.fill();
    ctx.fillStyle = '#97837d';
    ctx.beginPath();
    ctx.ellipse(cx, wheel + 4, 208, 37, 0, 0, 7);
    ctx.fill();
    ctx.lineWidth = 1.6;
    for (let i = 0; i < 3; i++) {
      for (let j = 0; j < 4; j++) {
        const a = turn + (i * Math.PI * 2) / 3 + j * 1.3;
        const r = 95 + j * 30;
        ctx.strokeStyle = j % 2 ? 'rgba(255,232,206,.38)' : 'rgba(58,42,48,.34)';
        ctx.beginPath();
        ctx.ellipse(cx, wheel + 4, r, r * 0.178, 0, a, a + 0.8);
        ctx.stroke();
      }
    }
    ctx.fillStyle = 'rgba(50,32,36,.35)';
    ctx.beginPath();
    ctx.ellipse(cx + 9, wheel + 6, profile[0] + 13, profile[0] * 0.17 + 5, 0, 0, 7);
    ctx.fill();

    if (coming) travel(ctx, coming, 1 - coming.t);
    ctx.save();
    const wobble = env.calm ? 0 : Math.sin(turn) * 0.8;
    ctx.translate(cx + wobble, wheel);
    if (!coming) pot(ctx, { profile, colours }, height(), true);
    ctx.restore();
    if (grab?.moved) small(grab.pot, grab.pot.x, grab.pot.y);
    for (const p of falling) {
      // Shrinks away as it falls, since a pot is drawn in many layers.
      ctx.save();
      ctx.translate(p.x, p.y);
      ctx.scale(shelfScale(p) * p.fade, shelfScale(p) * p.fade);
      pot(ctx, p, p.height, false);
      ctx.restore();
    }

    if (moving) travel(ctx, moving, moving.t);

    GLAZES.forEach((g, i) => jar(ctx, g, jarX(i), jarY() + 4, i === glaze));
    if (mode === 'glaze') brush(ctx);
  }

  /** A pot between the wheel (0) and its place on the shelf (1). */
  function travel(ctx, p, at) {
    const t = smoothstep(0, 1, at);
    const k = lerp(1, shelfScale(p), t);
    ctx.save();
    ctx.translate(lerp(cx, slotX(p.slot), t), lerp(wheel, shelfY - 3, t) - Math.sin(t * Math.PI) * 60);
    ctx.scale(k, k);
    pot(ctx, p, p.height, false);
    ctx.restore();
  }

  function jar(ctx, g, x, y, chosen) {
    ctx.save();
    ctx.translate(x, y - (chosen ? 9 : 0));
    if (chosen) {
      ctx.fillStyle = '#ffe3b4';
      ctx.beginPath();
      ctx.roundRect(-14, 13, 28, 4, 2);
      ctx.fill();
    }
    ctx.fillStyle = '#e8d5ba';
    ctx.beginPath();
    ctx.roundRect(-20, -40, 40, 45, [5, 5, 10, 10]);
    ctx.fill();
    ctx.fillStyle = rgb(g.colour);
    ctx.fillRect(-20, -26, 40, 17);
    ctx.fillStyle = rgb(g.colour, 0.85);
    ctx.beginPath();
    ctx.ellipse(0, -40, 18, 5, 0, 0, 7);
    ctx.fill();
    ctx.strokeStyle = '#c4ab8a';
    ctx.lineWidth = 2.5;
    ctx.stroke();
    ctx.restore();
  }

  function brush(ctx) {
    ctx.save();
    ctx.translate(hand.x, hand.y);
    ctx.rotate(0.6);
    ctx.fillStyle = rgb(GLAZES[glaze].colour);
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.quadraticCurveTo(-8, -12, -6, -26);
    ctx.lineTo(6, -26);
    ctx.quadraticCurveTo(8, -12, 0, 0);
    ctx.fill();
    ctx.fillStyle = '#c9a35f';
    ctx.fillRect(-6, -36, 12, 11);
    ctx.fillStyle = '#6b3f34';
    ctx.beginPath();
    ctx.roundRect(-4.5, -118, 9, 83, 4);
    ctx.fill();
    ctx.restore();
  }

  function capture() {
    const shelf = [...kept];
    if (moving) shelf[moving.slot] = moving;
    return structuredClone({ profile, colours, volume, worked, kept: shelf });
  }

  function restore(state) {
    ({ profile, colours, volume, worked, kept } = structuredClone(state));
    moving = coming = grab = null;
    mode = null;
  }

  return {
    resize, update, draw, capture, restore,
    ambience: { frequency: 170, volume: 0.13, wander: 0.02 },
    hint: () => hints.next(),
    cursor: () => (mode === 'glaze' ? 'none' : mode === 'clay' || grab ? 'grabbing' : overShelf(hand.x, hand.y) && kept[slotAt(hand.x)] ? 'grab' : 'default'),
    state: () => ({ profile, colours, kept, height: height(), volume, cx, wheel, jarX, jarY: jarY(), shelf: { ...shelves(), y: shelfY } }),
  };
}
