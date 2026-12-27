import test from 'node:test';
import assert from 'node:assert/strict';
import { prepare, findGrids, snap } from '../js/grid.js';
import { readPlan } from '../js/plan.js';
import { rectify } from '../js/image.js';
import { ascii } from './ascii.mjs';
import { CASE, LSHAPE, TALL, drawPage, sideways } from './page.mjs';

const read = (img) => {
  const { scene, plan } = findGrids(prepare(img));
  assert.ok(scene && plan, 'both grids found');
  return { scene, plan, text: ascii(readPlan(img, plan)) };
};

for (const [name, plan, options] of [
  ['a page seen straight on', CASE, {}],
  ['a page seen at an angle', CASE, { tilt: 0.05 }],
  ['a scene with a corner missing', LSHAPE, { tilt: 0.02 }],
  ['a scene with more rows than columns', TALL, { tilt: 0.03 }],
]) {
  test(`reads ${name}`, () => {
    const r = read(drawPage(plan, options));
    assert.deepEqual([r.scene.cols, r.scene.rows], [plan.cols, plan.rows]);
    assert.equal(r.text, ascii(plan));
    // The app skips the correction screen above these.
    assert.ok(r.scene.score > 0.35 && r.plan.score > 0.45, `scores ${r.scene.score} ${r.plan.score}`);
  });
}

test('finds the scene alone when the plan is out of view', () => {
  const { scene, plan } = findGrids(prepare(drawPage(CASE, { withPlan: false })));
  assert.deepEqual([scene.cols, scene.rows], [6, 6]);
  assert.equal(plan, null);
});

test('finds both grids in a sideways photo', () => {
  const { scene, plan } = findGrids(prepare(sideways(drawPage(TALL))));
  assert.deepEqual([scene.cols, scene.rows, plan.cols, plan.rows], [7, 5, 7, 5]);
});

test('finds nothing on an empty page', () => {
  const width = 600, height = 800;
  const img = { width, height, data: new Uint8ClampedArray(width * height * 4).fill(230) };
  assert.deepEqual(findGrids(prepare(img)), { scene: null, plan: null });
});

test('a corner dropped nearby snaps onto the lines', () => {
  const ctx = prepare(drawPage(CASE));
  const { p } = findGrids(ctx).scene;
  const off = p.slice();
  off[0] += 14; off[1] -= 11;
  const back = snap(ctx, { p: off, cols: 6, rows: 6 });
  assert.ok(Math.hypot(back.p[0] - p[0], back.p[1] - p[1]) < 4);
});

test('rectify straightens a region to the asked size', () => {
  const img = drawPage(CASE);
  const pic = rectify(img, findGrids(prepare(img)).scene.p, 200, 150, 0.05);
  assert.deepEqual([pic.width, pic.height, pic.data.length], [200, 150, 200 * 150 * 4]);
  assert.ok(pic.data.every((v, i) => i % 4 !== 3 || v === 255), 'no transparent holes');
});
