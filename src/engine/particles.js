/** Soft puffs of powder. Kept in one array and reused, with a fixed limit. */
export class Puffs {
  constructor(limit = 420) {
    this.limit = limit;
    this.items = [];
  }

  add(x, y, vx, vy, size, life, { lift = 0, growth = 0, alpha = 0.8 } = {}) {
    if (this.items.length >= this.limit) return;
    this.items.push({ x, y, vx, vy, size, life, age: 0, lift, growth, alpha });
  }

  burst(x, y, count, speed, size, life, options) {
    for (let i = 0; i < count; i++) {
      const a = -Math.PI * Math.random();
      const v = speed * (0.25 + Math.random() * 0.75);
      this.add(x, y, Math.cos(a) * v, Math.sin(a) * v, size * (0.5 + Math.random()), life * (0.6 + Math.random() * 0.6), options);
    }
  }

  update(dt, gravity) {
    const drag = Math.exp(-1.8 * dt);
    let kept = 0;
    for (const p of this.items) {
      p.age += dt;
      if (p.age >= p.life) continue;
      p.vx *= drag;
      p.vy = p.vy * drag + (gravity - p.lift) * dt;
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.size += p.growth * dt;
      this.items[kept++] = p;
    }
    this.items.length = kept;
  }

  draw(ctx, colour) {
    ctx.fillStyle = colour;
    for (const p of this.items) {
      const t = p.age / p.life;
      ctx.globalAlpha = p.alpha * (1 - t) * Math.min(1, p.age * 12);
      ctx.beginPath();
      ctx.arc(p.x, p.y, p.size, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.globalAlpha = 1;
  }
}
