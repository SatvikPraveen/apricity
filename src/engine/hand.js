import { ease } from './maths.js';

/** The cursor as a scene feels it: slightly smoothed, with a velocity. */
export class Hand {
  constructor() {
    Object.assign(this, { x: 0, y: 0, vx: 0, vy: 0, speed: 0, present: false, down: false, pressed: null, released: false });
  }

  update(pointer, dt) {
    const presses = pointer.takePresses();
    this.pressed = presses.at(-1) ?? null;
    this.released = this.down && !pointer.down;
    // A quick tap can start and end between two frames.
    if (this.pressed && !pointer.down) this.released = true;
    this.down = pointer.down;
    this.present = pointer.present;
    // A press starts exactly where it happened, not where smoothing had got to.
    if (pointer.jumped || this.pressed) {
      this.x = pointer.x;
      this.y = pointer.y;
      this.vx = this.vy = 0;
      pointer.jumped = false;
    }
    const t = ease(30, dt);
    const dx = (pointer.x - this.x) * t;
    const dy = (pointer.y - this.y) * t;
    this.x += dx;
    this.y += dy;
    const settle = ease(24, dt);
    this.vx += (dx / dt - this.vx) * settle;
    this.vy += (dy / dt - this.vy) * settle;
    if (!this.present) this.vx = this.vy = 0;
    this.speed = Math.hypot(this.vx, this.vy);
  }

  near(x, y, reach) {
    return this.present ? Math.max(0, 1 - Math.hypot(x - this.x, y - this.y) / reach) : 0;
  }
}

/** Shows one suggestion at a time, dropping each once it has been tried. */
export class Hints {
  constructor(texts) {
    this.left = new Map(Object.entries(texts));
  }
  done(...keys) {
    keys.forEach((k) => this.left.delete(k));
  }
  next() {
    return this.left.values().next().value;
  }
}
