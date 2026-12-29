import { clamp, ease, lerp } from '../../engine/maths.js';

export const SMALLEST = 6;
export const LARGEST = 92;
const PACKING = 1.5; // fluffy snow gained per unit scraped; tuned by feel
const FLOOR = 5; // snow always left lying in a trench
const HAND = 11; // radius of the cursor when it pushes

/**
 * Snowballs on a ground that ends at a cliff edge.
 * Lone balls roll and grow. Stacked balls stay upright and slide as one.
 */
export class Balls {
  constructor({ ground, edge, left, floor, on = {} }) {
    Object.assign(this, { ground, edge, left, floor, on });
    this.list = [];
  }

  make(x, r) {
    const ball = {
      x, y: 0, vx: 0, vy: 0, r, angle: 0, idle: 0,
      below: null, above: null, dx: 0, dy: 0, // stacking offset from the ball below
      held: false, side: 0, passed: false, rolling: 0, seed: Math.random(),
    };
    ball.y = this.ground.restingY(x, r) + r * 0.1;
    this.list.push(ball);
    return ball;
  }

  remove(ball) {
    this.unlink(ball);
    if (ball.above) this.unlink(ball.above);
    this.list = this.list.filter((b) => b !== ball);
  }

  unlink(ball) {
    if (ball.below) ball.below.above = null;
    ball.below = null;
  }

  base(ball) {
    while (ball.below) ball = ball.below;
    return ball;
  }

  at(x, y) {
    // Smallest first, so a head can be picked in front of a body.
    return [...this.list].sort((a, b) => a.r - b.r).find((b) => Math.hypot(b.x - x, b.y - y) < b.r + 5);
  }

  grab(ball) {
    if (ball.below) {
      this.unlink(ball);
      this.on.pat?.(ball);
    }
    ball.held = true;
    ball.side = 0;
  }

  release(ball) {
    ball.held = false;
    ball.vx = clamp(ball.vx, -520, 520);
    ball.vy = clamp(ball.vy, -420, 420);
    this.tryStack(ball, 1.0);
  }

  tryStack(ball, closeness) {
    for (const other of this.list) {
      if (other === ball || other.above || other.held || other.vy > 40 || this.base(other) === ball) continue;
      if (this.base(other).held || this.base(other).x > this.edge) continue;
      const reach = other.r + ball.r;
      const dx = ball.x - other.x;
      const dy = ball.y - other.y;
      if (Math.hypot(dx, dy) > reach * closeness || dy > -reach * 0.4 || ball.r > other.r * 1.35) continue;
      ball.below = other;
      other.above = ball;
      ball.dx = dx;
      ball.dy = dy;
      ball.vx = ball.vy = 0;
      this.on.stack?.(ball, other);
      return true;
    }
    return false;
  }

  /** hand: {x, y, vx, touching} is the cursor pushing through the snow. */
  step(dt, hand, target) {
    for (const b of this.list) if (!b.below) this.move(b, dt, hand, target);
    this.separate(dt);
    for (const b of this.list) {
      if (b.below) continue;
      let lower = b;
      for (let u = b.above; u; lower = u, u = u.above) {
        const t = ease(9, dt);
        u.dx = lerp(u.dx, clamp(u.dx, -0.12 * lower.r, 0.12 * lower.r), t);
        u.dy = lerp(u.dy, -(u.r + lower.r) * 0.84, t);
        u.x = lower.x + u.dx;
        u.y = lower.y + u.dy;
        u.vx = b.vx;
      }
    }
    this.list = this.list.filter((b) => {
      if (b.y > this.floor + b.r) {
        this.on.landed?.(b);
        return false;
      }
      return !(b.idle > 7 && b.r < 9);
    });
  }

  move(b, dt, hand, target) {
    const before = b.x;
    const airborneOver = b.x > this.edge && b.y > this.ground.surface(this.edge) + 4;

    if (b.held && target) {
      const k = lerp(20, 8, b.r / LARGEST);
      b.vx = (target.x - b.x) * k;
      b.vy = (target.y - b.y) * k;
      const limit = b.above ? 240 : 1400; // a whole snowman is heavy to shove
      b.vx = clamp(b.vx, -limit, limit);
      if (b.above) b.vy = 200;
    } else {
      this.push(b, dt, hand);
      b.vy += (airborneOver ? 230 : 900) * dt; // the long fall is a slow one
      if (airborneOver) b.vy = Math.min(b.vy, 330);
    }

    b.x += b.vx * dt;
    b.y += b.vy * dt;
    if (b.x < this.left + b.r) {
      b.x = this.left + b.r;
      b.vx = Math.max(0, b.vx);
    }
    // Below the lip there is rock on the left; stay out of it.
    if (b.y > this.ground.surface(this.edge) + 4 && b.x < this.edge + b.r * 0.6) b.x = this.edge + b.r * 0.6;

    const rest = this.ground.restingY(b.x, b.r) + b.r * 0.1;
    const grounded = b.y >= rest - 1.5;
    if (b.y >= rest) {
      if (b.vy > 170 && !b.held) this.on.drop?.(b, b.vy);
      b.y = b.held ? rest : lerp(b.y, rest, ease(40, dt));
      b.vy = 0;
    }

    b.rolling = 0;
    if (grounded) this.roll(b, b.x - before, dt);
    if (!grounded && !b.held && !b.above) b.angle += (b.vx / b.r) * dt * 0.6;
    b.idle = Math.abs(b.vx) > 5 || b.held ? 0 : b.idle + dt;
  }

  roll(b, moved, dt) {
    if (b.above) {
      // Sliding: it ploughs a shallow track but does not turn or grow.
      if (Math.abs(moved) > 0.01) this.ground.scrape(b.x - moved, b.x, 2, FLOOR);
      b.vx *= Math.exp(-9 * dt);
      if (b.x > this.edge - b.r * 0.1) this.topple(b);
      return;
    }
    b.angle += moved / b.r;
    b.rolling = Math.abs(moved) / dt;
    const depth = b.r * 0.1 + 3;
    const area = this.ground.scrape(b.x - moved, b.x, b.r < LARGEST ? depth : 0.6, FLOOR);
    b.r = Math.min(LARGEST, Math.sqrt(b.r * b.r + (area * PACKING) / Math.PI));
    if (b.held) return;

    const over = b.x - this.edge;
    if (over > -b.r * 0.15) {
      b.vx += 260 * dt; // the lip tips it outwards
      return;
    }
    const slope = this.ground.baseSlope(b.x);
    if (Math.abs(slope) > 0.09) b.vx += slope * 420 * dt;
    const friction = (300 + 3.4 * Math.abs(b.vx)) * dt;
    b.vx = Math.abs(b.vx) <= friction ? 0 : b.vx - Math.sign(b.vx) * friction;
  }

  /** The cursor shoves a lone ball ahead of it; big ones lag behind. */
  push(b, dt, hand) {
    if (!hand?.touching || b.above) {
      b.side = 0;
      b.passed = false;
      return;
    }
    const reach = b.r + HAND;
    const dy = hand.y - b.y;
    const near = Math.abs(dy) < reach && Math.hypot(hand.x - b.x, dy) < reach;
    if (!near) {
      b.side = 0;
      b.passed = false;
      return;
    }
    if (!b.side) b.side = Math.sign(b.x - (hand.x - hand.vx * dt * 2)) || 1;
    // A fast hand outruns a heavy ball and slips through it.
    if ((hand.x - b.x) * b.side > b.r * 0.7) b.passed = true;
    if (b.passed) return;
    const gap = (hand.x + b.side * Math.sqrt(reach * reach - dy * dy) - b.x) * b.side;
    if (gap <= 0) return;
    const speed = Math.min(gap / dt, Math.abs(hand.vx) * 1.05 + 40, lerp(1100, 300, b.r / LARGEST));
    if (b.vx * b.side >= speed) return;
    this.on.push?.(b);
    b.vx = b.side * speed;
  }

  separate(dt) {
    const loose = this.list.filter((b) => !b.below && !b.held);
    for (let i = 0; i < loose.length; i++) {
      for (let j = i + 1; j < loose.length; j++) {
        const [a, b] = [loose[i], loose[j]];
        const dx = b.x - a.x;
        const d = Math.hypot(dx, b.y - a.y);
        const overlap = (a.r + b.r) * 0.97 - d;
        if (overlap <= 0) continue;
        const [upper, lower] = a.y < b.y ? [a, b] : [b, a];
        if (upper.vy > 20 && !upper.above && this.tryStack(upper, 1)) continue;
        const wa = a.above ? 0.05 : 1 / (a.r * a.r);
        const wb = b.above ? 0.05 : 1 / (b.r * b.r);
        const shareA = a.above ? 0 : b.above ? 1 : wa / (wa + wb);
        const dir = Math.sign(dx) || 1;
        const shift = Math.min(overlap, 260 * dt + overlap * 0.12);
        a.x -= dir * shift * shareA;
        b.x += dir * shift * (1 - shareA);
        // Pass momentum on, losing some of it: snow does not bounce.
        const closing = (a.vx - b.vx) * dir;
        if (closing > 0) {
          a.vx -= dir * closing * shareA * 0.9;
          b.vx += dir * closing * (1 - shareA) * 0.9;
        }
        if (upper.y < lower.y - lower.r * 0.5) upper.vy = Math.min(upper.vy, 60);
      }
    }
  }

  topple(b) {
    let speed = 60;
    for (let part = b; part; ) {
      const next = part.above;
      this.unlink(part);
      part.held = false;
      part.vx = speed;
      part.vy = -20;
      speed += 45;
      part = next;
    }
    this.on.topple?.(b);
  }
}
