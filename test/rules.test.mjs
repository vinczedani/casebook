import test from 'node:test';
import assert from 'node:assert/strict';
import { emptyPlan, computeRooms, analyse, checkAccusation, toggleSquare, toggleWall } from '../js/rules.js';
import { defaultPeople, emptyMarks } from '../js/game.js';
import { CASE, LSHAPE, SOLUTION, TALL } from './page.mjs';

const marks = (over) => ({ ...emptyMarks(), ...over });
const people = defaultPeople(6);
const solved = Object.fromEntries(people.map((p) => [p.id, SOLUTION[p.letter]]));

test('walls split a scene into areas', () => {
  const room = computeRooms(CASE);
  assert.equal(new Set(room).size, 3);
  assert.equal(room[0], room[14]);
  assert.notEqual(room[2], room[3]);
  assert.equal(computeRooms(LSHAPE)[4], -1, 'outside is no area');
});

test('a placed person takes their row and column', () => {
  const { free } = analyse(CASE, marks({ placed: { p0: 7 } }));
  assert.equal(free[6], false, 'same row');
  assert.equal(free[13], false, 'same column');
  assert.equal(free[14], true);
  assert.equal(free[1], false, 'blocked');
});

test('two people in a line clash', () => {
  assert.deepEqual([...analyse(CASE, marks({ placed: { p0: 2, p1: 14 } })).clash].sort((a, b) => a - b), [2, 14]);
  assert.equal(analyse(CASE, marks({ placed: solved })).clash.size, 0);
});

test('points out the last square of a line, and lines with none', () => {
  const x = Object.fromEntries([0, 2, 3].map((i) => [i, 1])); // row 0 also has two blocked
  assert.ok(analyse(CASE, marks({ x })).last.includes(4));
  const full = analyse(CASE, marks({ x: { ...x, 4: 1 } }));
  assert.deepEqual(full.dead, [[0, 1, 2, 3, 4, 5]]);
});

test('a longer scene may keep as many lines empty as it has to spare', () => {
  const row = (r) => [0, 1, 2, 3, 4].map((c) => [r * 5 + c, 1]);
  const look = (...cells) => analyse(TALL, marks({ x: Object.fromEntries(cells.flat()) }));
  assert.deepEqual([look(row(0), row(1)).dead, look(row(0), row(1)).last], [[], []], '5 people, 7 rows: two may be empty');
  assert.equal(look(row(0), row(1), row(2)).dead.length, 3);
  // With both spare rows gone, a row down to one square needs its person.
  const nearly = row(3).slice(0, 4);
  assert.deepEqual(look(row(0), nearly).last, []);
  assert.deepEqual(look(row(0), row(1), nearly).last, [19]);
  const column = [0, 1, 2, 3, 4, 5, 6].map((r) => [r * 5, 1]);
  assert.equal(look(column).dead.length, 1, 'every column needs someone');
});

test('the murderer is the one person alone with the victim', () => {
  const m = marks({ placed: solved });
  const says = (id, mk = m, plan = CASE) => { const r = checkAccusation(plan, mk, people, id); return r.ok ? 'ok' : r.reason; };
  assert.equal(says('p0'), 'ok');
  assert.equal(says('p1'), 'elsewhere');
  assert.equal(says('p0', marks({ placed: { p0: 7 } })), 'no-victim');
  assert.equal(says('p0', marks({ placed: { p5: 0, p0: 7, p2: 14 } })), 'crowd', 'two are already too many');
  const open = { ...CASE, wallH: emptyPlan({ cols: 6, rows: 6 }).wallH, wallV: emptyPlan({ cols: 6, rows: 6 }).wallV };
  assert.equal(says('p0', m, open), 'crowd');
});

test('hand corrections keep the plan consistent', () => {
  const plan = emptyPlan({ cols: 4, rows: 4 });
  toggleSquare(plan, 'seat', 5);
  toggleSquare(plan, 'blocked', 5);
  assert.deepEqual([plan.seat[5], plan.blocked[5]], [false, true]);
  toggleSquare(plan, 'out', 0);
  assert.deepEqual([plan.wallV[0], plan.wallV[1], plan.wallH[0], plan.wallH[4]], [false, true, false, true], 'the outline follows');
  toggleSquare(plan, 'out', 0);
  assert.equal(plan.wallV[0], true);
});

test('a wall goes on the nearest edge, but the outline stays', () => {
  const plan = emptyPlan({ cols: 4, rows: 4 });
  toggleWall(plan, 1.95, 1.5);
  assert.equal(plan.wallV[1 * 5 + 2], true);
  toggleWall(plan, 2.1, 1.5);
  assert.equal(plan.wallV[1 * 5 + 2], false);
  toggleWall(plan, 2.5, 2.9);
  assert.equal(plan.wallH[3 * 4 + 2], true);
  toggleWall(plan, 0.05, 1.5);
  assert.equal(plan.wallV[1 * 5], true);
});
