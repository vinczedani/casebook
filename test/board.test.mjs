import test from 'node:test';
import assert from 'node:assert/strict';
import { cellAt, marksSVG, planSVG, MARGIN } from '../js/board.js';
import { analyse } from '../js/rules.js';
import { defaultPeople } from '../js/game.js';
import { CASE, LSHAPE } from './page.mjs';

test('a point on the picture maps to its square', () => {
  const at = (col, row) => cellAt(6, (col + MARGIN) / (6 + 2 * MARGIN), (row + MARGIN) / (6 + 2 * MARGIN));
  assert.equal(at(0.5, 0.5), 0);
  assert.equal(at(5.9, 0.1), 5);
  assert.equal(at(2.5, 3.5), 20);
  for (const [x, y] of [[-0.1, 1], [6.1, 1], [1, -0.1], [1, 6.1]]) assert.equal(at(x, y), -1);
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
