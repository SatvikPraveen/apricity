import { canvas, stipple } from '../../engine/grain.js';
import { Hand, Hints } from '../../engine/hand.js';
import { clamp, seeded, smoothstep } from '../../engine/maths.js';
import { sheet, sky } from '../../engine/scenery.js';

const RETURN = 0.55; // seconds between thin new layers of fog

/** Each step keeps a picture of the glass, so fewer of them fit in memory. */
export const UNDO_STEPS = 8;

export default function misty(env) {
  const hand = new Hand();
  const hints = new Hints({
    draw: 'Press and draw on the misty glass',
    wipe: 'Move faster to wipe with your whole hand',
    breathe: 'Hold still to breathe the mist back',
  });
  let W, H, city, mist, fog, glass, breath, frame;
  let last = null;
  let width = 13;
  let drips = [];
  let beads = [];
  let still = 0;
  let since = 0;
  let clock = 0;

  function resize(view) {
    const old = glass;
    W = view.width;
    H = view.height;
    city = sheet(view, paintCity);
    // Blur by shrinking and enlarging, which every browser supports.
    mist = canvas(W, H);
    const m = mist.getContext('2d');
    let small = city;
    for (const k of [0.4, 0.15, 0.06]) {
      const next = canvas(W * k, H * k);
      next.getContext('2d').drawImage(small, 0, 0, next.width, next.height);
      small = next;
    }
    m.imageSmoothingQuality = 'high';
    m.drawImage(small, 0, 0, W, H);
    m.fillStyle = 'rgba(158,178,190,.62)';
    m.fillRect(0, 0, W, H);
    m.globalAlpha = 0.6;
    m.drawImage(stipple(W, H, [214, 226, 230], (x, y) => 0.13 + 0.1 * smoothstep(0, H, y)), 0, 0);
    glass = canvas(W * 1.5, H * 1.5);
    fog = glass.getContext('2d');
    if (old) fog.drawImage(old, 0, 0, glass.width, glass.height);
    else fog.drawImage(mist, 0, 0, glass.width, glass.height);
    fog.scale(1.5, 1.5);
    breath = canvas(320, 320);
    beads = Array.from({ length: Math.round(W / (env.calm ? 26 : 13)) }, () => bead(true));
    frame = sheet(view, paintFrame);
  }

  function paintCity(ctx, w, h) {
    const rand = seeded(19);
    sky(ctx, w, h, [[0, '#18223c'], [0.6, '#3b4867'], [1, '#6c6880']], '#a9b9d6', 0.05);
    for (const [colour, top, wide, chance] of [['#33405f', 0.26, 85, 0.3], ['#232d49', 0.4, 120, 0.42], ['#161e35', 0.6, 170, 0.35]]) {
      for (let x = -30; x < w; ) {
        const bw = wide * (0.6 + rand() * 0.8);
        const by = h * (top + rand() * 0.2);
        ctx.fillStyle = colour;
        ctx.fillRect(x, by, bw, h - by);
        if (rand() < 0.35) ctx.fillRect(x + bw / 2, by - 36, 3, 36);
        for (let wy = by + 14; wy < h; wy += 24) {
          for (let wx = x + 9; wx < x + bw - 14; wx += 19) {
            if (rand() > chance) continue;
            ctx.fillStyle = ['#ffce7e', '#ffb562', '#f7e3b5', '#8fc1cf'][Math.floor(rand() ** 1.6 * 4)];
            ctx.fillRect(wx, wy, 9, 13);
          }
        }
        x += bw + 5;
      }
    }
    for (let i = 0; i < w / 24; i++) {
      const [r, g, b] = [[255, 178, 92], [255, 116, 92], [122, 204, 206], [255, 222, 150]][Math.floor(rand() * 4)];
      const x = rand() * w;
      const y = h * (0.66 + rand() * 0.24);
      const size = 7 + rand() * 17;
      ctx.fillStyle = `rgba(${r},${g},${b},.5)`;
      ctx.beginPath();
      ctx.arc(x, y, size, 0, 7);
      ctx.fill();
      ctx.fillStyle = `rgba(${r},${g},${b},.9)`;
      ctx.beginPath();
      ctx.arc(x, y, size * 0.35, 0, 7);
      ctx.fill();
    }
  }

  function paintFrame(ctx, w, h) {
    const sill = h - 74;
    ctx.fillStyle = '#5a3d35';
    ctx.fillRect(0, 0, 20, h);
    ctx.fillRect(w - 20, 0, 20, h);
    ctx.fillRect(0, 0, w, 16);
    ctx.fillStyle = '#6f4b3e';
    ctx.fillRect(0, sill, w, 80);
    ctx.fillStyle = '#96674f';
    ctx.fillRect(0, sill, w, 8);
    ctx.globalCompositeOperation = 'source-atop';
    ctx.drawImage(stipple(w, h, [40, 24, 28], (x, y) => 0.12 + 0.22 * Math.max(0, Math.sin(y / 5 + Math.sin(x / 80) * 2))), 0, 0);
    ctx.globalCompositeOperation = 'source-over';
    // A plant on the left, a mug on the right
    const px = w * 0.13;
    ctx.strokeStyle = '#3f5c4a';
    ctx.lineWidth = 3;
    for (let i = 0; i < 9; i++) {
      const a = -Math.PI / 2 + (i - 4) * 0.27;
      const l = 105 - Math.abs(i - 4) * 9;
      const [tx, ty] = [px + Math.cos(a) * l, sill - 34 + Math.sin(a) * l];
      ctx.beginPath();
      ctx.moveTo(px, sill - 34);
      ctx.quadraticCurveTo(px + Math.cos(a) * l * 0.3, sill - 34 - l * 0.6, tx, ty);
      ctx.stroke();
      ctx.save();
      ctx.translate(tx, ty);
      ctx.rotate(a + (i - 4) * 0.12);
      ctx.fillStyle = i % 2 ? '#5f8463' : '#4c6f56';
      ctx.beginPath();
      ctx.moveTo(-26, 0);
      ctx.quadraticCurveTo(-4, -17, 24, 0);
      ctx.quadraticCurveTo(-4, 17, -26, 0);
      ctx.fill();
      ctx.restore();
    }
    ctx.fillStyle = '#c4694a';
    ctx.beginPath();
    ctx.moveTo(px - 32, sill - 42);
    ctx.lineTo(px + 32, sill - 42);
    ctx.lineTo(px + 24, sill + 12);
    ctx.lineTo(px - 24, sill + 12);
    ctx.fill();
    ctx.fillStyle = '#a85439';
    ctx.fillRect(px - 35, sill - 48, 70, 12);
    const mx = w * 0.86;
    ctx.strokeStyle = '#d9c7ab';
    ctx.lineWidth = 7;
    ctx.beginPath();
    ctx.arc(mx + 27, sill - 13, 13, -1.4, 1.5);
    ctx.stroke();
    ctx.fillStyle = '#efe0c6';
    ctx.beginPath();
    ctx.roundRect(mx - 27, sill - 40, 54, 54, [3, 3, 13, 13]);
    ctx.fill();
    ctx.fillStyle = '#c4694a';
    ctx.fillRect(mx - 27, sill - 22, 54, 7);
  }

  const bead = (anywhere) => ({
    x: 20 + Math.random() * (W - 40), y: anywhere ? Math.random() * H : -10, r: 1.2 + Math.random() * 2.6,
    speed: 0, wait: Math.random() * 14, wander: Math.random() * 7,
  });

  function clear(x0, y0, x1, y1, w) {
    fog.globalCompositeOperation = 'destination-out';
    fog.lineCap = 'round';
    // A soft edge, then the clear middle.
    for (const [k, a] of [[1.25, 0.35], [1, 1]]) {
      fog.strokeStyle = `rgba(0,0,0,${a})`;
      fog.lineWidth = w * k;
      fog.beginPath();
      fog.moveTo(x0, y0);
      fog.lineTo(x1 + 0.01, y1);
      fog.stroke();
    }
    fog.globalCompositeOperation = 'source-over';
  }

  function breathe(dt) {
    const b = breath.getContext('2d');
    b.globalCompositeOperation = 'source-over';
    b.clearRect(0, 0, 320, 320);
    b.drawImage(mist, 160 - hand.x, 160 - hand.y);
    b.globalCompositeOperation = 'destination-in';
    const g = b.createRadialGradient(160, 160, 10, 160, 160, 155);
    g.addColorStop(0, 'rgba(0,0,0,1)');
    g.addColorStop(1, 'rgba(0,0,0,0)');
    b.fillStyle = g;
    b.fillRect(0, 0, 320, 320);
    fog.globalAlpha = clamp(dt * 3.5, 0.03, 1);
    fog.drawImage(breath, hand.x - 160, hand.y - 160);
    fog.globalAlpha = 1;
  }

  function update(dt, pointer) {
    hand.update(pointer, dt);
    clock += dt;
    since += dt;
    if (since > RETURN) {
      since = 0;
      fog.globalAlpha = 0.02;
      fog.drawImage(mist, 0, 0);
      fog.globalAlpha = 1;
    }
    let rubbing = 0;
    if (hand.down) {
      if (hand.pressed || !last) {
        last = { x: hand.x, y: hand.y, far: 0 };
        env.mark();
        width = 13;
        still = 0;
      }
      const d = Math.hypot(hand.x - last.x, hand.y - last.y);
      still = hand.speed < 14 ? still + dt : 0;
      const want = 13 + smoothstep(650, 1700, hand.speed) * 62;
      width += (want - width) * Math.min(1, dt * 7);
      if (still > 0.7) {
        breathe(dt);
        if (still > 1.6) hints.done('breathe');
      } else if (d > 0.4 || hand.pressed) {
        clear(last.x, last.y, hand.x, hand.y, width);
        last.far += d;
        if (last.far > 180) hints.done('draw');
        if (width > 42) hints.done('wipe');
        // Water gathers under the finger and sometimes runs.
        if (drips.length < 40 && Math.random() < d * 0.0045) {
          drips.push({ x: hand.x + (Math.random() - 0.5) * width * 0.6, y: hand.y + width * 0.4, r: 1.8 + Math.random() * 1.8, wait: 0.4 + Math.random() * 2.5, left: 40 + Math.random() * 190, wander: Math.random() * 7 });
        }
        rubbing = clamp(hand.speed / 1100, 0, 0.45);
      }
      last.x = hand.x;
      last.y = hand.y;
    } else last = null;
    env.sound.rub(rubbing, 0);

    for (const p of drips) {
      p.wait -= dt;
      if (p.wait > 0) continue;
      const step = (24 + 55 * Math.abs(Math.sin(clock * 0.9 + p.wander))) * dt;
      const x = p.x + Math.sin(p.y / 23 + p.wander) * 13 * dt;
      clear(p.x, p.y, x, p.y + step, p.r * 1.7);
      p.x = x;
      p.y += step;
      p.left -= step;
    }
    drips = drips.filter((p) => p.left > 0 && p.y < H - 74);
    for (const b of beads) {
      b.wait -= dt;
      if (b.wait > 0) continue;
      b.speed += ((env.calm ? 50 : 60 + b.r * 65) - b.speed) * dt * 1.4;
      b.y += b.speed * dt * (0.35 + 0.65 * Math.abs(Math.sin(b.y / 40 + b.wander)));
      b.x += Math.sin(b.y / 31 + b.wander) * 9 * dt;
      if (b.y > H - 74) Object.assign(b, bead(false), { wait: Math.random() * 3 });
    }
  }

  function drop(ctx, x, y, r, long) {
    ctx.fillStyle = 'rgba(20,30,52,.35)';
    ctx.beginPath();
    ctx.ellipse(x, y, r, r * long, 0, 0, 7);
    ctx.fill();
    ctx.fillStyle = 'rgba(236,244,246,.85)';
    ctx.beginPath();
    ctx.ellipse(x - r * 0.25, y + r * 0.3 * long, r * 0.42, r * 0.42 * long, 0, 0, 7);
    ctx.fill();
  }

  function draw(ctx) {
    ctx.drawImage(city, 0, 0, W, H);
    ctx.lineCap = 'round';
    for (const b of beads) {
      if (b.speed > 8) {
        ctx.strokeStyle = 'rgba(216,230,238,.2)';
        ctx.lineWidth = b.r * 0.9;
        ctx.beginPath();
        ctx.moveTo(b.x, b.y);
        ctx.lineTo(b.x - Math.sin(b.y / 31 + b.wander) * 3, b.y - 15 - b.speed * 0.17);
        ctx.stroke();
      }
      drop(ctx, b.x, b.y, b.r, 1.35);
    }
    ctx.drawImage(glass, 0, 0, W, H);
    for (const p of drips) drop(ctx, p.x, p.y, p.r, 1.3);
    ctx.drawImage(frame, 0, 0, W, H);
    // Steam from the mug
    ctx.strokeStyle = '#eef3f2';
    ctx.lineWidth = 5;
    for (const o of [-9, 7]) {
      ctx.globalAlpha = 0.15;
      ctx.beginPath();
      for (let i = 0; i <= 12; i++) {
        const sway = env.calm ? 0 : clock * 1.3;
        ctx.lineTo(W * 0.86 + o + Math.sin(i * 0.55 - sway + o) * i * 0.75, H - 122 - i * 5);
      }
      ctx.stroke();
    }
    ctx.globalAlpha = 1;
  }

  function capture() {
    const picture = canvas(glass.width, glass.height);
    picture.getContext('2d').drawImage(glass, 0, 0);
    return { W, H, picture, drips: structuredClone(drips) };
  }

  function restore(state) {
    last = null;
    fog.clearRect(0, 0, W, H);
    fog.drawImage(state.picture, 0, 0, W, H);
    drips = structuredClone(state.drips);
    for (const p of drips) {
      p.x *= W / state.W;
      p.y *= H / state.H;
    }
  }

  return {
    resize, update, draw, capture, restore,
    ambience: { frequency: 1100, volume: 0.075, wander: 0.015 },
    hint: () => hints.next(),
    cursor: () => (hand.y > H - 74 ? 'default' : 'crosshair'),
    state: () => ({ drips, fog: glass }),
  };
}
