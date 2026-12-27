import { prepare, findGrids, snap } from './grid.js';
import { rectify } from './image.js';
import { readPlan } from './plan.js';

let ctx = null; // working-size photo
let full = null; // sharper copy, used only for the board picture

const handlers = {
  load({ small, large }) { ctx = full = null; ctx = prepare(small); full = large; },
  find() { return findGrids(ctx); },
  snap(grid) { return snap(ctx, grid); },
  read(grid) { return readPlan(ctx.img, grid); },
  board({ p, width, height, marginX, marginY }) {
    const k = full.width / ctx.img.width;
    return rectify(full, p.map((v, i) => (i < 12 ? v * k : v)), width, height, marginX, marginY);
  },
};

self.onmessage = ({ data: { id, type, args } }) => {
  try {
    const result = handlers[type](args);
    self.postMessage({ id, result });
  } catch (e) {
    self.postMessage({ id, error: String(e && e.message || e) });
  }
};
