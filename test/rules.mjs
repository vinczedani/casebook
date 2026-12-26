import assert from 'node:assert/strict';
import { emptyPlan, sealOutline, emptyMarks, analyse, checkAccusation, defaultPeople, computeRooms } from '../js/rules.js';

const plan = emptyPlan(4);
for (let r = 0; r < 4; r++) plan.wallV[r * 5 + 2] = true; // two halves
plan.blocked[0] = true;
const people = defaultPeople(4);
assert.equal(people.filter((p) => p.victim).length, 1);
assert.deepEqual([...new Set(computeRooms(4, plan.out, plan.wallV, plan.wallH))], [0, 1]);

const m = emptyMarks();
m.placed = { p0: 1, p1: 5 };
assert.deepEqual([...analyse(plan, m).clash].sort(), [1, 5], 'same column clashes');
m.placed = { p0: 1 };
let a = analyse(plan, m);
assert.equal(a.free[13], false);
assert.equal(a.free[6], true);
m.x = { 4: 1, 6: 1 };
assert.ok(analyse(plan, m).last.includes(7), 'one square left in row 2');
m.x[7] = 1;
assert.equal(analyse(plan, m).dead.length, 1);

// p0 + victim left, p1 + p2 right
m.x = {};
m.placed = { p0: 1, p3: 4, p1: 10, p2: 15 };
assert.equal(analyse(plan, m).clash.size, 0);
assert.equal(checkAccusation(plan, m, people, 'p0').ok, true);
assert.equal(checkAccusation(plan, m, people, 'p1').reason, 'elsewhere');
plan.wallV.forEach((_, i) => { if (i % 5 === 2) plan.wallV[i] = false; });
assert.equal(checkAccusation(plan, m, people, 'p0').reason, 'crowd');

plan.out[3] = true;
sealOutline(plan);
assert.equal(plan.wallV[3], true);
assert.equal(plan.wallV[4], false);
assert.equal(plan.wallH[1 * 4 + 3], true);
console.log('rules ok');
