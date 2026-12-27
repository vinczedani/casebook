// Talks to the worker that finds and reads the grids in a photo.
import { Problem } from './i18n.js';
import { h, draw } from './ui.js';
import { makeWarp } from './image.js';
import { emptyPlan, sameSize } from './rules.js';
import { MARGIN, span } from './board.js';

const pixels = (canvas) => {
  const { data, width, height } = canvas.getContext('2d').getImageData(0, 0, canvas.width, canvas.height);
  return { data, width, height };
};

export function startReader() {
  const worker = new Worker(new URL('./worker.js', import.meta.url), { type: 'module' });
  const waiting = new Map();
  let seq = 0, broken = null;
  worker.onmessage = ({ data: { id, result, error } }) => {
    const { ok, no } = waiting.get(id);
    waiting.delete(id);
    if (error) no(new Error(error)); else ok(result);
  };
  worker.onerror = () => {
    broken = new Problem('The scanner stopped working');
    for (const { no } of waiting.values()) no(broken);
    waiting.clear();
  };
  const call = (type, args, transfer = []) => new Promise((ok, no) => {
    if (broken) { no(broken); return; }
    waiting.set(++seq, { ok, no });
    worker.postMessage({ id: seq, type, args }, transfer);
  });
  // Calls are handled in order, so nobody waits for this one. If it fails, there
  // is no photo and the next call says so.
  const load = (small, large) => { call('load', { small, large }, [small, large].filter(Boolean).map((i) => i.data.buffer)).catch(() => {}); };

  return {
    // A live camera frame: good enough to find the grids, not to read them.
    glance(canvas) { load(pixels(canvas), null); return call('find'); },
    // Returns the working-size picture that all grid coordinates refer to.
    load(source, turns) {
      const canvas = draw(source, 1800, turns);
      load(pixels(canvas), pixels(draw(source, 3200, turns)));
      return canvas;
    },
    find: () => call('find'),
    snap: ({ p, cols, rows }) => call('snap', { p, cols, rows }),
    // The plan, and the scene straightened into a board picture.
    async read({ scene: { p, cols, rows }, plan }) {
      const square = Math.min(130, Math.floor(1500 / Math.max(cols, rows)));
      const [width, height] = span({ cols, rows }).map((n) => Math.round(n * square));
      const [read, pic] = await Promise.all([
        plan ? call('read', { p: plan.p, cols, rows }) : emptyPlan({ cols, rows }),
        call('board', { p, width, height, marginX: MARGIN / cols, marginY: MARGIN / rows }),
      ]);
      const board = h('canvas', { width, height });
      board.getContext('2d').putImageData(new ImageData(pic.data, width, height), 0, 0);
      return { plan: read, board };
    },
    stop: () => worker.terminate(),
  };
}

// Clear enough to skip the correction screen (every clean test page is well above).
export const trusted = ({ scene, plan }) => !!scene && !!plan && sameSize(plan, scene) && scene.score > 0.35 && plan.score > 0.45;

// Quarter turns clockwise that bring the small plan below the scene, where the
// book always has it.
export function turnsNeeded({ scene, plan }) {
  if (!scene || !plan) return 0;
  const middle = ({ p }, k) => p[k] + p[k + 2] + p[k + 4] + p[k + 6];
  const x = middle(plan, 0) - middle(scene, 0), y = middle(plan, 1) - middle(scene, 1);
  if (Math.abs(y) >= Math.abs(x)) return y > 0 ? 0 : 2;
  return x > 0 ? 1 : 3;
}

// Something to start from when a grid has to be placed by hand.
export function straightGrid(x, y, width, { cols, rows }) {
  const right = x + width, bottom = y + (width * rows) / cols;
  return { cols, rows, p: [x, y, right, y, right, bottom, x, bottom, 0, 0, 0, 0, 0, 0] };
}

// Curved grid lines over the photo, as SVG path data.
export function gridPath({ p, cols, rows }) {
  const warp = makeWarp(p), pt = [0, 0];
  let d = '';
  const line = (at) => {
    for (let k = 0; k <= 8; k++) {
      warp(...at(k / 8), pt);
      d += (k ? 'L' : 'M') + pt[0].toFixed(1) + ' ' + pt[1].toFixed(1);
    }
  };
  for (let i = 0; i <= cols; i++) line((t) => [i / cols, t]);
  for (let i = 0; i <= rows; i++) line((t) => [t, i / rows]);
  return d;
}
