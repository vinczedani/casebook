import test from 'node:test';
import assert from 'node:assert/strict';
import { createGame, defaultPeople, newCase, stopwatch, upgrade, withScene } from '../js/game.js';
import { emptyPlan, MAX_N, MIN_N } from '../js/rules.js';
import { CASE, TALL } from './page.mjs';

const start = () => {
  const c = newCase({ plan: structuredClone(CASE), board: null }, 'Test', 1000);
  let calls = 0;
  const game = createGame(c, () => calls++);
  return { c, game, changes: () => calls };
};

test('there is one person per row, with one victim', () => {
  for (let N = MIN_N; N <= MAX_N; N++) {
    const people = defaultPeople(N);
    assert.equal(new Set(people.map((p) => p.letter)).size, N);
    assert.deepEqual(people.filter((p) => p.victim).map((p) => p.letter), ['V']);
  }
});

test('a longer scene has as many people as its shorter side', () => {
  assert.equal(newCase({ plan: TALL, board: null }, '').people.length, 5);
});

test('cases saved when every board was square still open', () => {
  const { cols, rows, ...plan } = structuredClone(CASE), p = [1, 2];
  const old = { id: 'x', N: 6, plan: { N: 6, ...plan }, grids: { scene: { N: 6, p }, plan: null } };
  assert.deepEqual(upgrade(old), { id: 'x', plan: CASE, grids: { scene: { cols: 6, rows: 6, p }, plan: null } });
  const { c } = start();
  assert.deepEqual(upgrade(c), c);
});

test('placing moves, replaces and lifts people', () => {
  const { c, game } = start();
  game.place('p0', 0);
  game.place('p0', 2);
  assert.deepEqual(c.marks.placed, { p0: 2 });
  game.place('p1', 2);
  assert.deepEqual(c.marks.placed, { p1: 2 }, 'the newcomer takes the square');
  game.place('p1', 2);
  assert.deepEqual(c.marks.placed, {});
});

test('crosses, notes and people make room for each other', () => {
  const { c, game } = start();
  game.toggleCross(3);
  game.note('p0', 3);
  game.note('p1', 3);
  assert.deepEqual(c.marks, { placed: {}, notes: { 3: ['p0', 'p1'] }, x: {} });
  game.note('p0', 3);
  game.note('p1', 3);
  assert.deepEqual(c.marks.notes, {});
  game.toggleCross(3);
  game.place('p0', 3);
  assert.deepEqual(c.marks, { placed: { p0: 3 }, notes: {}, x: {} });
  game.toggleCross(3);
  assert.deepEqual(c.marks, { placed: {}, notes: {}, x: { 3: 1 } });
});

test('every move can be undone and redone', () => {
  const { c, game } = start();
  game.place('p0', 0);
  game.note('p1', 3);
  game.toggleCross(4);
  const end = structuredClone(c.marks);
  for (let i = 0; i < 5; i++) game.undo(); // more than there are moves
  assert.deepEqual(c.marks, { placed: {}, notes: {}, x: {} });
  for (let i = 0; i < 5; i++) game.redo();
  assert.deepEqual(c.marks, end);
  game.undo();
  game.place('p2', 9);
  assert.equal(c.redo.length, 0, 'a new move drops the undone ones');
});

test('undo history stays limited', () => {
  const { c, game } = start();
  for (let i = 0; i < 700; i++) game.toggleCross(3);
  assert.equal(c.undo.length, 300);
});

test('dragging crosses is one move and skips people and furniture', () => {
  const { c, game } = start();
  game.place('p0', 2);
  game.startStroke(0);
  for (const i of [0, 1, 2, 3, 3, -1]) game.paint(i);
  game.endStroke();
  assert.deepEqual(c.marks.x, { 0: 1, 3: 1 });
  assert.equal(c.undo.length, 2);
  game.startStroke(0); // starting on a cross erases
  for (const i of [0, 3]) game.paint(i);
  game.endStroke();
  assert.deepEqual(c.marks.x, {});
  game.endStroke(); // a cancelled gesture may end twice
});

test('a theory can be discarded or kept', () => {
  const { c, game } = start();
  game.place('p0', 0);
  game.startTrial();
  game.place('p1', 9);
  game.endTrial(false);
  assert.deepEqual(c.marks.placed, { p0: 0 });
  assert.equal(c.trial, null);
  game.undo();
  assert.deepEqual(c.marks.placed, { p0: 0, p1: 9 }, 'even discarding can be undone');
  game.startTrial();
  game.place('p2', 15);
  game.endTrial(true);
  assert.deepEqual(c.marks.placed, { p0: 0, p1: 9, p2: 15 });
});

test('a solved case is locked until reopened', () => {
  const { c, game } = start();
  game.place('p0', 0);
  game.solve('p0', 5);
  assert.deepEqual(c.solved, { by: 'p0', at: 5 });
  game.undo();
  assert.deepEqual(c.marks.placed, { p0: 0 });
  game.reopen();
  game.clearAll();
  assert.deepEqual(c.marks.placed, {});
  game.undo();
  assert.deepEqual(c.marks.placed, { p0: 0 });
});

test('every change is reported, so it is drawn and saved', () => {
  const { game, changes } = start();
  let seen = 0;
  for (const move of [() => game.place('p0', 0), () => game.note('p1', 3), () => game.toggleCross(4), () => game.clear(0), game.undo, game.redo, game.startTrial, () => game.endTrial(true), () => game.solve('p0'), game.reopen, game.clearAll]) {
    move();
    assert.ok(changes() > seen, String(move));
    seen = changes();
  }
});

test('correcting the scene keeps marks, except on squares now blocked', () => {
  const { c, game } = start();
  game.place('p0', 0);
  game.place('p1', 9);
  game.note('p2', 3);
  game.toggleCross(4);
  const plan = structuredClone(CASE);
  plan.blocked[0] = plan.blocked[3] = true;
  const fixed = withScene(c, { plan, board: null }, 0, 2000);
  assert.deepEqual(fixed.marks, { placed: { p1: 9 }, notes: {}, x: { 4: 1 } });
  assert.deepEqual([fixed.id, fixed.title, fixed.updated], [c.id, 'Test', 2000]);
  // Undo and a theory cannot put anyone back on a blocked square.
  const again = createGame(fixed, () => {});
  while (fixed.undo.length) { again.undo(); assert.equal(fixed.marks.placed.p0, undefined); }
  const bigger = withScene(c, { plan: emptyPlan({ cols: 7, rows: 7 }), board: null });
  assert.equal(bigger.people.length, 7);
  assert.deepEqual([bigger.marks.placed, bigger.undo, bigger.id], [{}, [], c.id]);
});

test('a scene that was turned or resized starts over, but keeps the names', () => {
  const { c, game } = start();
  game.place('p0', 0);
  c.people[0].name = 'Zoe';
  const turned = withScene(c, { plan: structuredClone(CASE), board: null }, 1);
  assert.deepEqual([turned.marks.placed, turned.people[0].name], [{}, 'Zoe']);
  const longer = withScene(c, { plan: emptyPlan({ cols: 6, rows: 8 }), board: null });
  assert.deepEqual([longer.marks.placed, longer.people[0].name], [{}, 'Zoe']);
  assert.deepEqual(withScene(c, { plan: structuredClone(CASE), board: null }, 4).marks.placed, { p0: 0 });
});

test('every move is reported once', () => {
  const { c } = start();
  let calls = 0;
  const game = createGame(c, () => calls++);
  const once = (move) => { calls = 0; move(); assert.equal(calls, 1); };
  once(() => game.startTrial());
  once(() => game.place('p0', 0));
  once(() => game.endTrial(false));
  once(() => { game.startStroke(8); game.paint(8); game.paint(9); game.endStroke(); });
  once(() => game.clearAll());
});

test('the clock only counts while running', () => {
  let now = 10_000;
  const w = stopwatch(5, () => now);
  now += 3000;
  assert.equal(w.read(), 5);
  w.start();
  now += 2000;
  w.start(); // again: no restart
  now += 1000;
  assert.equal(w.read(), 8);
  w.pause();
  w.pause();
  now += 60_000;
  assert.equal(w.read(), 8);
  w.start();
  now += 1000;
  assert.equal(w.read(), 9);
});
