// Reads the small plan: outline, walls, blocked squares and seats.
import { clamp, median, rectify, toGray } from './image.js';
import { computeRooms, edges, emptyPlan, outsideOf, sealOutline } from './rules.js';

const C = 48; // px per cell in the rectified plan
const M = 12; // margin

// Seats: a rounded outline inset from the cell edge. Expect it at the same
// inset on at least three of the four sides.
function findSeats(g, width, { cols, rows }) {
  const at = (x, y) => g[y * width + x];
  const seat = [];
  for (let r = 0; r < rows; r++) for (let c = 0; c < cols; c++) {
    const mx = M + c * C + C / 2, my = M + r * C + C / 2;
    const sides = [[1, 0], [-1, 0], [0, 1], [0, -1]].map(([dx, dy]) => {
      // Average along the side first: the stroke survives, paper noise does not.
      const prof = [];
      for (let d = 9; d <= 27; d++) {
        let sum = 0;
        for (let t = -7; t <= 7; t++) sum += at(mx + dx * d + dy * t, my + dy * d + dx * t);
        prof.push(sum / 15);
      }
      let best = 0;
      for (let i = 4; i <= 12; i++) {
        const lo = Math.min(Math.max(prof[i - 3], prof[i - 4]), Math.max(prof[i + 2], prof[i + 3], prof[i + 4]));
        best = Math.max(best, (lo - prof[i]) / lo);
      }
      return best;
    });
    sides.sort((a, b) => a - b);
    seat.push(sides[1]);
  }
  return seat.map((s) => s > 0.04);
}

// Ink on every edge: contrast summed across the stroke ~ width x darkness.
// Seats have an outline hugging the edge, but only along its middle; next to
// one, measure near the edge's two ends instead.
function measureInk(g, width, grid, seat) {
  const height = g.length / width;
  const at = (x, y) => g[clamp(y, 0, height - 1) * width + clamp(x, 0, width - 1)];
  const middle = [], ends = [4, 5, 6, 7, C - 7, C - 6, C - 5, C - 4];
  for (let k = 9; k < C - 9; k += 2) middle.push(k);
  return edges(grid).map((e) => {
    const upright = e.walls === 'wallV', x = M + e.c * C, y = M + e.r * C;
    const vals = (seat[e.a] || seat[e.b] ? ends : middle).map((k) => {
      const prof = [];
      for (let d = -11; d <= 11; d++) prof.push(upright ? at(x + d, y + k) : at(x + k, y + d));
      const l = (prof[0] + prof[1] + prof[2]) / 3, r = (prof[20] + prof[21] + prof[22]) / 3;
      const bg = Math.min(l, r);
      let sum = 0;
      for (let i = 3; i < 20; i++) {
        const v = (bg - prof[i]) / bg;
        if (v > 0.015) sum += v;
      }
      return sum;
    });
    return { ...e, ink: median(vals) };
  });
}

// Squares reached from off the grid through edges with no ink at all.
function findOutside(inked, count) {
  const floor = 0.3 * median(inked.map((e) => e.ink).filter((x) => x > 0.05));
  const open = inked.filter((e) => e.ink < floor), out = new Array(count).fill(false);
  const outside = outsideOf(out);
  for (let grew = true; grew;) {
    grew = false;
    for (const { a, b } of open) if (outside(a) !== outside(b)) { out[outside(a) ? b : a] = true; grew = true; }
  }
  return out;
}

// How much ink makes a wall. The outline is always one, which tells how heavy
// walls look here. Walls and hairlines form two groups; cut at the widest gap.
function wallCut(outline, inner) {
  inner = [...inner].sort((a, b) => a - b);
  const thin = Math.max(inner[Math.floor(inner.length * 0.3)] || 0, 0.01), top = median(outline);
  let cut = Math.sqrt(thin * top), gap = 1;
  for (let i = 1; i < inner.length; i++) {
    const a = Math.max(inner[i - 1], thin), b = inner[i];
    if (b > thin * 1.4 && a < top * 0.8 && b / a > gap) { gap = b / a; cut = Math.sqrt(a * b); }
  }
  return cut;
}

// Blocked squares are tinted. Compare brightness right across each shared edge,
// so page shadows (which change slowly) cancel out.
// Hard shadows do change within a square; follow the slope up to the edge.
function compareSquares(g, width, cols, seat, shared) {
  const strip = (i, side) => {
    const x0 = M + (i % cols) * C, y0 = M + ((i / cols) | 0) * C, [near, far] = seat[i] ? [14, 20] : [7, 13];
    const level = (from) => {
      const v = [];
      for (let t = 10; t < C - 10; t++) for (let d = from - 1; d <= from + 1; d++) {
        const x = side === 'l' ? d : side === 'r' ? C - 1 - d : t;
        const y = side === 't' ? d : side === 'b' ? C - 1 - d : t;
        v.push(Math.log(g[(y0 + y) * width + x0 + x]));
      }
      return median(v);
    };
    const n = level(near), slope = (n - level(far)) / (far - near);
    return n + slope * near * 0.8;
  };
  return shared.map(({ walls, a, b, wall }) => {
    const [from, to] = walls === 'wallV' ? ['r', 'l'] : ['b', 't'];
    return [a, b, strip(a, from) - strip(b, to), wall];
  });
}

export function readPlan(img, { p, cols, rows }) {
  const width = cols * C + 2 * M, height = rows * C + 2 * M;
  const g = toGray(rectify(img, p, width, height, M / (cols * C), M / (rows * C)));
  const seats = findSeats(g, width, { cols, rows });
  const inked = measureInk(g, width, { cols, rows }, seats);

  const out = findOutside(inked, cols * rows), outside = outsideOf(out);
  const seat = seats.map((x, i) => x && !out[i]);
  const outline = inked.filter((e) => outside(e.a) !== outside(e.b));
  const shared = inked.filter((e) => !outside(e.a) && !outside(e.b));
  const cut = wallCut(outline.map((e) => e.ink), shared.map((e) => e.ink));
  for (const e of shared) e.wall = e.ink > cut;
  const blocked = labelShaded(out, seat, compareSquares(g, width, cols, seat, shared));

  const plan = { ...emptyPlan({ cols, rows }), out, seat, blocked };
  for (const { walls, k, wall } of shared) plan[walls][k] = wall;
  sealOutline(plan);
  // Drop walls that do not separate anything (door marks, smudges).
  const room = computeRooms(plan);
  for (const { walls, k, a, b } of shared) if (room[a] === room[b]) plan[walls][k] = false;
  return plan;
}

function labelShaded(out, seat, pairs) {
  const n = out.length;
  const adj = Array.from({ length: n }, () => []);
  for (const [a, b, d, w] of pairs) {
    const k = w ? 0.4 : 1;
    adj[a].push([b, d, k]);
    adj[b].push([a, -d, k]);
  }
  const solve = (step) => {
    const cap = step * 0.7;
    const cost = (e) => Math.min(Math.abs(e), cap);
    // Residual of "a is darker than b by step" for every pair.
    const local = (s, i, v) => {
      let t = v ? step * 0.05 : 0;
      if (seat[i] && v) t += step * 4;
      for (const [j, d, k] of adj[i]) t += k * cost(d + step * (v - s[j]));
      return t;
    };
    const total = (s) => {
      let t = 0;
      for (const [a, b, d, w] of pairs) t += (w ? 0.4 : 1) * cost(d + step * (s[a] - s[b]));
      return t;
    };
    let best = null;
    let seed = 7;
    const rnd = () => ((seed = (seed * 1103515245 + 12345) & 0x7fffffff) / 0x7fffffff);
    for (let run = 0; run < 12; run++) {
      const s = new Array(n).fill(0).map((_, i) => (run && !out[i] && !seat[i] && rnd() < 0.3 ? 1 : 0));
      for (let T = step; T > step * 0.02; T *= 0.88) {
        for (let i = 0; i < n; i++) {
          if (out[i]) continue;
          const d = local(s, i, 1 - s[i]) - local(s, i, s[i]);
          if (d < 0 || rnd() < Math.exp(-d / T)) s[i] = 1 - s[i];
        }
      }
      for (let k = 0; k < 5; k++) for (let i = 0; i < n; i++) {
        if (!out[i] && local(s, i, 1 - s[i]) < local(s, i, s[i])) s[i] = 1 - s[i];
      }
      const t = total(s);
      if (!best || t < best.t) best = { t, s };
    }
    return best;
  };
  // The tint strength differs per chapter; keep the one that explains the most.
  const noise = median(pairs.map((q) => Math.abs(q[2])));
  let win = null;
  for (const step of [0.05, 0.08, 0.12, 0.17, 0.24]) {
    if (step < noise * 1.5) continue;
    const r = solve(step);
    let base = 0, fit = 0;
    for (const [a, b, d, w] of pairs) {
      if (w) continue;
      base += Math.min(Math.abs(d), 0.3);
      fit += Math.min(Math.abs(d + step * (r.s[a] - r.s[b])), 0.3);
    }
    if (!win || base - fit > win.gain) win = { gain: base - fit, s: r.s, step };
  }
  return win ? win.s.map(Boolean) : new Array(n).fill(false);
}
