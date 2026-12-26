// Reads the small plan: outline, walls, blocked squares and seats.
import { clamp, median, rectify, toGray } from './image.js';
import { computeRooms, hi, vi } from './rules.js';

const C = 48; // px per cell in the rectified plan
const M = 12; // margin

// Seats: a rounded outline inset from the cell edge. Expect it at the same
// inset on at least three of the four sides.
function findSeats(g, size, N) {
  const at = (x, y) => g[y * size + x];
  const seat = [];
  for (let r = 0; r < N; r++) for (let c = 0; c < N; c++) {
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

function readEdges(img, p, N) {
  const size = N * C + 2 * M;
  const flat = rectify(img, p, size, M / (N * C));
  const g = toGray(flat);
  const at = (x, y) => g[clamp(y, 0, size - 1) * size + clamp(x, 0, size - 1)];
  // Ink on one cell edge: contrast summed across the stroke ~ width x darkness.
  // Seats have an outline hugging the edge, but only along its middle; next to
  // one, measure near the edge's two ends instead.
  const middle = [], ends = [4, 5, 6, 7, C - 7, C - 6, C - 5, C - 4];
  for (let k = 9; k < C - 9; k += 2) middle.push(k);
  const ink = (vertical, line, cell, nearSeat) => {
    const base = M + line * C, from = M + cell * C;
    const vals = [];
    for (const k of nearSeat ? ends : middle) {
      const prof = [];
      for (let d = -11; d <= 11; d++) prof.push(vertical ? at(base + d, from + k) : at(from + k, base + d));
      const l = (prof[0] + prof[1] + prof[2]) / 3, r = (prof[20] + prof[21] + prof[22]) / 3;
      const bg = Math.min(l, r);
      let sum = 0;
      for (let i = 3; i < 20; i++) {
        const v = (bg - prof[i]) / bg;
        if (v > 0.015) sum += v;
      }
      vals.push(sum);
    }
    return median(vals);
  };
  const seat = findSeats(g, size, N);
  const isSeat = (r, c) => r >= 0 && c >= 0 && r < N && c < N && seat[r * N + c];
  const v = [], hz = [];
  for (let r = 0; r < N; r++) for (let c = 0; c <= N; c++) v.push(ink(true, c, r, isSeat(r, c - 1) || isSeat(r, c)));
  for (let r = 0; r <= N; r++) for (let c = 0; c < N; c++) hz.push(ink(false, r, c, isSeat(r - 1, c) || isSeat(r, c)));
  return { v, h: hz, g, size, seat };
}

export function readPlan(img, p, N) {
  const E = readEdges(img, p, N);
  const { g, size } = E;
  const all = [...E.v, ...E.h];

  // Flood in from outside through edges with no ink at all.
  const floor = 0.3 * median(all.filter((x) => x > 0.05));
  const out = new Array(N * N).fill(false);
  const queue = [];
  const mark = (r, c) => { const i = r * N + c; if (!out[i]) { out[i] = true; queue.push(i); } };
  for (let k = 0; k < N; k++) {
    if (E.v[vi(N, k, 0)] < floor) mark(k, 0);
    if (E.v[vi(N, k, N)] < floor) mark(k, N - 1);
    if (E.h[hi(N, 0, k)] < floor) mark(0, k);
    if (E.h[hi(N, N, k)] < floor) mark(N - 1, k);
  }
  while (queue.length) {
    const i = queue.pop(), r = (i / N) | 0, c = i % N;
    if (c > 0 && E.v[vi(N, r, c)] < floor) mark(r, c - 1);
    if (c < N - 1 && E.v[vi(N, r, c + 1)] < floor) mark(r, c + 1);
    if (r > 0 && E.h[hi(N, r, c)] < floor) mark(r - 1, c);
    if (r < N - 1 && E.h[hi(N, r + 1, c)] < floor) mark(r + 1, c);
  }
  const isOut = (r, c) => r < 0 || c < 0 || r >= N || c >= N || out[r * N + c];

  // The outline is always a wall, which tells us how heavy a wall looks here.
  const heavy = [], inner = [];
  const each = (fn) => {
    for (let r = 0; r < N; r++) for (let c = 0; c <= N; c++) fn('v', vi(N, r, c), isOut(r, c - 1), isOut(r, c), r, c);
    for (let r = 0; r <= N; r++) for (let c = 0; c < N; c++) fn('h', hi(N, r, c), isOut(r - 1, c), isOut(r, c), r, c);
  };
  each((k, i, a, b) => { if (a !== b) heavy.push(E[k][i]); else if (!a) inner.push(E[k][i]); });
  inner.sort((a, b) => a - b);
  // Walls and hairlines form two groups; cut at the widest gap between them.
  const thin = Math.max(inner[Math.floor(inner.length * 0.3)] || 0, 0.01);
  const top = median(heavy);
  let cut = Math.sqrt(thin * top), gap = 1;
  for (let i = 1; i < inner.length; i++) {
    const a = Math.max(inner[i - 1], thin), b = inner[i];
    if (b > thin * 1.4 && a < top * 0.8 && b / a > gap) { gap = b / a; cut = Math.sqrt(a * b); }
  }
  const wall = { v: E.v.map(() => false), h: E.h.map(() => false) };
  each((k, i, a, b) => { wall[k][i] = a !== b || (!a && E[k][i] > cut); });

  const at = (x, y) => g[Math.round(y) * size + Math.round(x)];
  const seat = E.seat.map((x, i) => x && !out[i]);

  // Blocked squares are tinted. Compare brightness right across each shared
  // edge, so page shadows (which change slowly) cancel out.
  // Hard shadows do change within a square; follow the slope up to the edge.
  const strip = (r, c, side) => {
    const [near, far] = seat[r * N + c] ? [14, 20] : [7, 13];
    const level = (from) => {
      const v = [];
      for (let t = 10; t < C - 10; t++) for (let d = from - 1; d <= from + 1; d++) {
        const x = side === 'l' ? d : side === 'r' ? C - 1 - d : t;
        const y = side === 't' ? d : side === 'b' ? C - 1 - d : t;
        v.push(Math.log(at(M + c * C + x, M + r * C + y)));
      }
      return median(v);
    };
    const n = level(near), slope = (n - level(far)) / (far - near);
    return n + slope * near * 0.8;
  };
  const pairs = [];
  for (let r = 0; r < N; r++) for (let c = 0; c < N; c++) {
    if (isOut(r, c)) continue;
    if (!isOut(r, c + 1)) pairs.push([r * N + c, r * N + c + 1, strip(r, c, 'r') - strip(r, c + 1, 'l'), wall.v[vi(N, r, c + 1)]]);
    if (!isOut(r + 1, c)) pairs.push([r * N + c, r * N + c + N, strip(r, c, 'b') - strip(r + 1, c, 't'), wall.h[hi(N, r + 1, c)]]);
  }
  const blocked = labelShaded(N, out, seat, pairs);
  const room = computeRooms(N, out, wall.v, wall.h);
  // Drop walls that do not separate anything (door marks, smudges).
  each((k, i, a, b, r, c) => {
    if (a || b || !wall[k][i]) return;
    const x = k === 'v' ? r * N + c - 1 : (r - 1) * N + c;
    if (room[x] === room[r * N + c]) wall[k][i] = false;
  });
  return { N, out, wallV: wall.v, wallH: wall.h, seat, blocked, room };
}

function labelShaded(N, out, seat, pairs) {
  const n = N * N;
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
