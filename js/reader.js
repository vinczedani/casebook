// Talks to the worker that finds and reads the grids in a photo.
import { Problem } from './i18n.js';
import { h, draw } from './ui.js';
import { makeWarp } from './image.js';
import { emptyPlan } from './rules.js';
import { MARGIN } from './board.js';

const pixels = (canvas) => {
  const { data, width, height } = canvas.getContext('2d').getImageData(0, 0, canvas.width, canvas.height);
  return { data, width, height };
};

export function startReader() {
  const worker = new Worker(new URL('./worker.js', import.meta.url), { type: 'module' });
  const waiting = new Map();
  let seq = 0;
  worker.onmessage = ({ data: { id, result, error } }) => {
    const { ok, no } = waiting.get(id);
    waiting.delete(id);
    if (error) no(new Error(error)); else ok(result);
  };
  worker.onerror = () => {
    for (const { no } of waiting.values()) no(new Problem('The scanner stopped working'));
    waiting.clear();
  };
  const call = (type, args, transfer = []) => new Promise((ok, no) => {
    waiting.set(++seq, { ok, no });
    worker.postMessage({ id: seq, type, args }, transfer);
  });
  const load = (small, large) => call('load', { small, large }, [small, large].filter(Boolean).map((i) => i.data.buffer));

  return {
    // A live camera frame: good enough to find the grids, not to read them.
    async glance(canvas) { await load(pixels(canvas), null); return call('find'); },
    // Returns the working-size picture that all grid coordinates refer to.
    async load(source, turns) {
      const canvas = draw(source, 1800, turns);
      await load(pixels(canvas), pixels(draw(source, 3200, turns)));
      return canvas;
    },
    find: () => call('find'),
    snap: ({ p, N }) => call('snap', { p, N }),
    // The plan, and the scene straightened into a board picture.
    async read({ scene: { p, N }, plan }) {
      const size = Math.round(Math.min(130, Math.floor(1500 / N)) * (N + 2 * MARGIN));
      const [read, pic] = await Promise.all([
        plan ? call('read', { p: plan.p, N }) : emptyPlan(N),
        call('board', { p, size, margin: MARGIN / N }),
      ]);
      const board = h('canvas', { width: size, height: size });
      board.getContext('2d').putImageData(new ImageData(pic.data, size, size), 0, 0);
      const { out, blocked, seat, wallV, wallH } = read;
      return { plan: { N, out, blocked, seat, wallV, wallH }, board };
    },
    stop: () => worker.terminate(),
  };
}

// Clear enough to skip the correction screen (every clean test page is well above).
export const trusted = ({ scene, plan }) => !!scene && !!plan && plan.N === scene.N && scene.score > 0.35 && plan.score > 0.45;

// A square to start from when a grid has to be placed by hand.
export const squareGrid = (x, y, side, N) => ({ N, p: [x, y, x + side, y, x + side, y + side, x, y + side, 0, 0, 0, 0, 0, 0] });

// Curved grid lines over the photo, as SVG path data.
export function gridPath({ p, N }) {
  const warp = makeWarp(p), pt = [0, 0];
  let d = '';
  for (let i = 0; i <= N; i++) for (const flip of [false, true]) {
    for (let k = 0; k <= 8; k++) {
      warp(flip ? k / 8 : i / N, flip ? i / N : k / 8, pt);
      d += (k ? 'L' : 'M') + pt[0].toFixed(1) + ' ' + pt[1].toFixed(1);
    }
  }
  return d;
}
