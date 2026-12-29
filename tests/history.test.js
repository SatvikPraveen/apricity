import assert from 'node:assert/strict';
import { test } from 'node:test';
import { History, Sweep } from '../src/engine/history.js';

/** A place whose whole state is one number. */
const place = (value) => ({ value, capture() { return this.value; }, restore(v) { this.value = v; } });
const change = (h, p, to) => {
  h.push({ state: p.capture() });
  p.value = to;
};

test('undo goes back one step at a time and redo comes forward again', () => {
  const [h, p] = [new History(), place(0)];
  for (const v of [1, 2, 3]) change(h, p, v);
  h.undo(p);
  h.undo(p);
  assert.equal(p.value, 1);
  h.redo(p);
  assert.equal(p.value, 2);
  h.undo(p);
  h.undo(p);
  assert.deepEqual([p.value, h.canUndo, h.undo(p)], [0, false, false]);
});

test('a new action after undo forgets what could be redone', () => {
  const [h, p] = [new History(), place(0)];
  change(h, p, 1);
  h.undo(p);
  change(h, p, 5);
  assert.equal(h.canRedo, false);
  h.undo(p);
  assert.equal(p.value, 0);
});

test('only the newest steps are kept, counting undone ones too', () => {
  const [h, p] = [new History(8), place(0)];
  for (let v = 1; v <= 30; v++) change(h, p, v);
  for (let i = 0; i < 5; i++) h.undo(p);
  assert.equal(h.past.length + h.future.length, 8);
  while (h.undo(p));
  assert.equal(p.value, 22);
});

test('a step gives its key back to the place, both ways', () => {
  const keys = [];
  const p = { capture: (k) => keys.push(`capture ${k}`), restore: (_, k) => keys.push(`restore ${k}`) };
  const h = new History();
  h.push({ key: 7, state: null });
  h.undo(p);
  h.redo(p);
  assert.deepEqual(keys, ['capture 7', 'restore 7', 'capture 7', 'restore 7']);
});

test('one long sweep is one step, and a pause starts another', () => {
  let steps = 0;
  const s = new Sweep(() => steps++, 0.8);
  for (let i = 0; i < 100; i++) {
    s.update(0.05);
    s.touch();
  }
  assert.equal(steps, 1);
  s.update(1);
  s.touch();
  assert.equal(steps, 2);
});
