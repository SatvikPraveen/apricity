import assert from 'node:assert/strict';
import { test } from 'node:test';
import { Ground } from '../src/engine/ground.js';
import { Hand, Hints } from '../src/engine/hand.js';
import { Water } from '../src/engine/water.js';

const flat = () => new Ground({ width: 600, base: () => 500, rest: () => 50 });
const total = (g) => g.depth.reduce((a, d) => a + d, 0) * g.step;
const close = (a, b, by) => assert.ok(Math.abs(a - b) < by, `${a} is not within ${by} of ${b}`);

test('sand is moved by scraping, heaping, levelling and settling, never lost', () => {
  const g = flat();
  const before = total(g);
  const taken = g.scrape(100, 220, 20, 5);
  assert.ok(taken > 2000);
  close(total(g) + taken, before, 1);
  g.heap(400, taken, 15);
  g.level(380, 420);
  for (let i = 0; i < 400; i++) g.settle();
  close(total(g), before, 1);
});

test('a steep heap slumps to no more than the steepest slope', () => {
  const g = flat();
  g.heap(300, 6000, 12);
  for (let i = 0; i < 6000; i++) g.settle();
  for (let i = 1; i < g.count; i++) assert.ok(Math.abs(g.depth[i] - g.depth[i - 1]) <= g.maxDrop + 0.1);
});

test('the amount scraped does not depend on how many steps it took', () => {
  const [once, often] = [flat(), flat()];
  const a = once.scrape(90, 210, 4);
  let b = 0;
  for (let x = 90; x < 210; x += 0.5) b += often.scrape(x, x + 0.5, 4);
  close(a, b, 1);
});

test('ripples travel outwards and die down', () => {
  const w = new Water(900);
  w.bump(w.speed, 450, 40, 300);
  let far = 0;
  for (let i = 0; i < 180; i++) {
    w.update(1 / 60);
    far = Math.max(far, Math.abs(w.at(w.height, 250)));
  }
  assert.ok(far > 0.2, `the wave reached 200 units away (${far})`);
  for (let i = 0; i < 1800; i++) w.update(1 / 60);
  assert.ok(Math.max(...w.height.map(Math.abs)) < 0.2);
});

test('steady rain does not push the whole surface down', () => {
  const w = new Water(900);
  for (let i = 0; i < 900; i++) {
    for (let n = 0; n < 3; n++) w.bump(w.speed, Math.random() * 900, 10, -24);
    w.update(1 / 60);
  }
  close(w.height.reduce((a, h) => a + h, 0) / w.count, 0, 0.5);
});

test('water stays finite under violent stirring and uneven frames', () => {
  const w = new Water(900);
  for (let i = 0; i < 600; i++) {
    w.bump(w.speed, Math.random() * 900, 30, (Math.random() - 0.5) * 4000);
    w.update(i % 2 ? 0.04 : 0.004);
  }
  assert.ok(w.height.every((h) => Number.isFinite(h) && Math.abs(h) <= 45));
});

test('a tap that starts and ends between two frames is still pressed and released', () => {
  const pointer = { x: 40, y: 50, down: false, present: true, jumped: false, takePresses: () => [{ x: 40, y: 50 }] };
  const hand = new Hand();
  hand.update(pointer, 1 / 60);
  assert.deepEqual([hand.pressed.x, hand.released, hand.x], [40, true, 40]);
});

test('hints move on once something has been tried', () => {
  const h = new Hints({ a: 'one', b: 'two' });
  h.done('a');
  assert.equal(h.next(), 'two');
  h.done('b');
  assert.equal(h.next(), undefined);
});
