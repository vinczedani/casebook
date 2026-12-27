import test from 'node:test';
import assert from 'node:assert/strict';
import { cellAt, marksSVG, planSVG, MARGIN } from '../js/board.js';
import { analyse } from '../js/rules.js';
import { defaultPeople } from '../js/game.js';
import { CASE, LSHAPE, TALL } from './page.mjs';

test('a point on the picture maps to its square', () => {
  const at = (col, row) => cellAt(CASE, (col + MARGIN) / (6 + 2 * MARGIN), (row + MARGIN) / (6 + 2 * MARGIN));
  assert.equal(at(0.5, 0.5), 0);
  assert.equal(at(5.9, 0.1), 5);
  assert.equal(at(2.5, 3.5), 20);
  for (const [x, y] of [[-0.1, 1], [6.1, 1], [1, -0.1], [1, 6.1]]) assert.equal(at(x, y), -1);
});

test('squares are numbered row by row on a longer board', () => {
  const at = (col, row) => cellAt(TALL, (col + MARGIN) / (5 + 2 * MARGIN), (row + MARGIN) / (7 + 2 * MARGIN));
  assert.deepEqual([at(4.5, 0.5), at(0.5, 1.5), at(4.5, 6.5), at(5.1, 1), at(1, 7.1)], [4, 5, 34, -1, -1]);
});

test('names typed by the player cannot break the drawing', () => {
  const people = defaultPeople(6);
  people[0].letter = '<&';
  const marks = { placed: { p0: 0 }, notes: { 3: ['p1'] }, x: { 4: 1 } };
  const s = marksSVG(CASE, marks, analyse(CASE, marks), { people, selected: 'p0', dim: true, nudge: true, before: null });
  assert.ok(s.includes('&#60;&#38;') && !s.includes('<&'));
});

test('squares outside the scene are only drawn while reviewing', () => {
  const count = (s) => s.split('fill-opacity=".82"').length - 1;
  assert.equal(count(planSVG(LSHAPE)), 0);
  assert.equal(count(planSVG(LSHAPE, { review: true })), 4);
});
