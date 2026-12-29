import { History } from './engine/history.js';
import { Pointer } from './engine/pointer.js';
import { Sound } from './engine/sound.js';
import { PLACES } from './scenes/index.js';

const $ = (id) => document.getElementById(id);
const canvas = $('stage');
const ctx = canvas.getContext('2d', { alpha: false });
const veil = $('veil');
const pointer = new Pointer(canvas);
const env = {
  sound: new Sound(),
  calm: matchMedia('(prefers-reduced-motion: reduce)').matches,
  /** Remember how things are, and return a function that makes it an undo step. */
  prepare(key) {
    const [kept, step] = [steps, { key, state: scene.capture(key) }];
    let used = false;
    return () => {
      if (used) return;
      used = true;
      kept.push(step);
    };
  },
  /** Make how things are now an undo step. Call it just before a change. */
  mark: (key) => env.prepare(key)(),
};

let view = measure();
let scene = null;
let place = null;
let visit = 0;
let steps = new History();
let leaving = false;
let hint = null;

/** World units keep the same size on every screen; the edges just move. */
function measure() {
  const w = Math.max(1, innerWidth);
  const h = Math.max(1, innerHeight);
  const scale = Math.max(h / 720, 0) * 900 <= w ? h / 720 : w / 900;
  const density = Math.min(devicePixelRatio || 1, 2);
  return { width: w / scale, height: h / scale, scale, density, w, h };
}

function fit() {
  view = measure();
  canvas.width = Math.round(view.w * view.density);
  canvas.height = Math.round(view.h * view.density);
  pointer.scale = view.scale;
  pointer.jumped = true;
  scene?.resize(view);
}

const wait = (ms) => new Promise((done) => setTimeout(done, ms));

async function go(id, { keep = false } = {}) {
  const next = PLACES.find((p) => p.id === id) ?? PLACES[0];
  const mine = ++visit;
  // Starting fresh is itself a step, so it can be undone.
  const before = keep && scene ? { key: 'all', state: scene.capture('all') } : null;
  leaving = true;
  veil.classList.add('closed');
  try {
    const [module] = await Promise.all([next.load(), wait(scene ? 380 : 0)]);
    if (mine !== visit) return;
    place = next;
    scene = module.default(env);
    if (before) steps.push(before);
    else steps = new History(module.UNDO_STEPS);
    leaving = false;
    pointer.takePresses();
    pointer.down = false;
    scene.resize(view);
    env.sound.setAmbience(scene.ambience);
    $('place').value = place.id;
    document.title = `${place.name} · Apricity`;
    if (location.hash.slice(1) !== place.id) history.replaceState(null, '', `#${place.id}`);
    say(null);
    veil.classList.remove('closed');
  } catch (error) {
    console.error(error);
    leaving = false;
    if (mine === visit) say('This place could not be opened. Reload the page to try again.');
  }
}

const touch = matchMedia('(hover: none)').matches;

function step(way) {
  // Not in the middle of a gesture, or while one place gives way to another.
  if (!scene || leaving || pointer.down) return;
  if (!steps[way](scene)) return;
  pointer.takePresses();
  pointer.jumped = true;
  env.sound.chime(way === 'undo' ? 349 : 440, 0.04);
}

function say(text) {
  if (text && touch) text = text.replace('Click', 'Tap').replace('click', 'tap').replace('the cursor', 'a finger');
  if (text === hint) return;
  hint = text;
  const el = $('hint');
  el.classList.remove('shown');
  setTimeout(() => {
    if (hint !== text || !text) return;
    el.textContent = text;
    el.classList.add('shown');
  }, 500);
}

let before = performance.now();
function frame(now) {
  requestAnimationFrame(frame);
  const dt = Math.min(0.04, Math.max(0.001, (now - before) / 1000));
  before = now;
  if (!scene) return;
  scene.update(dt, pointer);
  const k = view.scale * view.density;
  ctx.setTransform(k, 0, 0, k, 0, 0);
  scene.draw(ctx);
  canvas.style.cursor = scene.cursor?.() ?? 'default';
  $('undo').disabled = !steps.canUndo;
  say(scene.hint?.() ?? null);
}

for (const p of PLACES) $('place').add(new Option(p.name, p.id));
$('place').addEventListener('change', (e) => {
  go(e.target.value);
  e.target.blur();
});
$('again').addEventListener('click', () => go(place?.id, { keep: true }));
$('undo').addEventListener('click', () => step('undo'));
addEventListener('keydown', (e) => {
  if (!(e.metaKey || e.ctrlKey) || e.altKey || e.key.toLowerCase() !== 'z') return;
  e.preventDefault();
  step(e.shiftKey ? 'redo' : 'undo');
});
$('sound').addEventListener('click', async (e) => {
  const button = e.currentTarget;
  const on = await env.sound.toggle();
  button.textContent = on ? 'Sound on' : 'Sound off';
  button.setAttribute('aria-pressed', String(on));
});
$('calm').addEventListener('click', (e) => {
  env.calm = !env.calm;
  showCalm(e.currentTarget);
  scene?.resize(view);
});
$('save').addEventListener('click', () => {
  if (!scene) return;
  scene.draw(ctx);
  canvas.toBlob((blob) => {
    const link = document.createElement('a');
    link.href = URL.createObjectURL(blob);
    link.download = `apricity-${place.id}.png`;
    link.click();
    setTimeout(() => URL.revokeObjectURL(link.href), 1000);
  });
});
function showCalm(button) {
  button.textContent = env.calm ? 'Less motion' : 'Full motion';
  button.setAttribute('aria-pressed', String(env.calm));
}

showCalm($('calm'));
addEventListener('resize', fit);
addEventListener('hashchange', () => go(location.hash.slice(1)));
if (new URLSearchParams(location.search).has('debug')) globalThis.apricity = { get scene() { return scene; }, get view() { return view; }, get steps() { return steps; } };
fit();
go(location.hash.slice(1));
requestAnimationFrame(frame);
