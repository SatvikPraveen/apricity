/**
 * Undo and redo. A step is { key, state }: what a gesture touched, and how it
 * was before. The place decides what a key means; history only keeps order.
 */
export class History {
  constructor(limit = 20) {
    this.limit = limit;
    this.past = [];
    this.future = [];
  }

  get canUndo() {
    return this.past.length > 0;
  }

  get canRedo() {
    return this.future.length > 0;
  }

  push(step) {
    this.past.push(step);
    if (this.past.length > this.limit) this.past.shift();
    this.future = [];
  }

  undo(place) {
    return this.swap(this.past, this.future, place);
  }

  redo(place) {
    return this.swap(this.future, this.past, place);
  }

  /** Put back the newest step of one list, keeping how things are now in the other. */
  swap(from, to, place) {
    const step = from.pop();
    if (!step) return false;
    to.push({ key: step.key, state: place.capture(step.key) });
    place.restore(step.state, step.key);
    return true;
  }

  clear() {
    this.past = [];
    this.future = [];
  }
}

/**
 * Turns continuous movement without a press into single steps: the first
 * effect after a pause begins a new one.
 */
export class Sweep {
  constructor(begin, pause = 0.8) {
    this.begin = begin;
    this.pause = pause;
    this.quiet = Infinity;
  }

  update(dt) {
    this.quiet += dt;
  }

  /** Call just before movement changes something. */
  touch() {
    if (this.quiet > this.pause) this.begin();
    this.quiet = 0;
  }
}
