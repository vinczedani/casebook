import { prepare, findGrids, snap } from './grid.js';
import { rectify } from './image.js';
import { readPlan } from './plan.js';

let ctx = null; // working-size photo
let full = null; // sharper copy, used only for the board picture

const handlers = {
  load({ small, large }) { ctx = prepare(small); full = large; return true; },
  find() { return findGrids(ctx); },
  snap({ p, N }) { return snap(ctx, p, N); },
  read({ p, N }) { return readPlan(ctx.img, p, N); },
  board({ p, size, margin }) {
    const k = full.width / ctx.img.width;
    return rectify(full, p.map((v, i) => (i < 12 ? v * k : v)), size, margin);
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
