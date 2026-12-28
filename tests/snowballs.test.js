import assert from 'node:assert/strict';
import { test } from 'node:test';
import { Ground } from '../src/engine/ground.js';
import { Balls, LARGEST } from '../src/scenes/snow/balls.js';

const EDGE = 900;
const world = (on) => {
  const ground = new Ground({ width: EDGE, base: () => 500, rest: () => 50 });
  return new Balls({ ground, edge: EDGE, left: 100, floor: 740, on });
};
const run = (balls, seconds, hand, target) => {
  for (let t = 0; t < seconds; t += 1 / 240) balls.step(1 / 240, hand?.(t), target?.(t));
};

test('a pushed ball rolls, grows and leaves a trench', () => {
  const balls = world();
  const b = balls.make(200, 8);
  run(balls, 1.5, (t) => ({ x: 170 + 250 * t, y: 445, vx: 250, touching: true }));
  assert.ok(b.x > 450 && b.r > 16, `x ${b.x}, r ${b.r}`);
  assert.ok(balls.ground.sample(balls.ground.depth, 350) < 48);
});

test('a ball never grows past the largest size', () => {
  const balls = world();
  const b = balls.make(300, LARGEST - 1);
  balls.grab(b);
  run(balls, 8, null, (t) => ({ x: 450 + Math.sin(t) * 250, y: 470 }));
  assert.ok(b.r <= LARGEST);
});

test('a ball let go above a bigger one stays there', () => {
  const balls = world();
  const body = balls.make(400, 60);
  const head = balls.make(250, 35);
  balls.grab(head);
  run(balls, 1.5, null, () => ({ x: 405, y: 320 }));
  balls.release(head);
  run(balls, 2);
  assert.equal(head.below, body);
  assert.ok(head.y < body.y - 60);
});

test('a snowman pushed over the edge comes apart, falls and is gone', () => {
  const landed = [];
  const balls = world({ landed: (b) => landed.push(b) });
  const body = balls.make(820, 60);
  const head = balls.make(300, 35);
  Object.assign(head, { below: body, dy: -80 });
  body.above = head;
  balls.grab(body);
  run(balls, 2, null, () => ({ x: 960, y: 420 }));
  run(balls, 5);
  assert.equal(landed.length, 2);
  assert.equal(balls.list.length, 0);
});

test('a ball left alone stays put', () => {
  const balls = world();
  const b = balls.make(500, 40);
  run(balls, 5);
  assert.ok(Math.abs(b.x - 500) < 1);
});
