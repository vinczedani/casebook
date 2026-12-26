// Finds the two grids on a Murdoku page (illustrated scene + small plan) and
// reads the plan. Pure functions on {data, width, height} RGBA images, so the
// same code runs in a Web Worker and in the Node tests.

export const MIN_N = 4;
export const MAX_N = 14;

const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
const median = (a) => {
  if (!a.length) return 0;
  const s = [...a].sort((x, y) => x - y);
  return s[s.length >> 1];
};

// ---------- pixels ----------

function toGray({ data, width, height }) {
  const g = new Float32Array(width * height);
  for (let i = 0, j = 0; i < g.length; i++, j += 4) {
    g[i] = 0.3 * data[j] + 0.59 * data[j + 1] + 0.11 * data[j + 2] + 1;
  }
  return g;
}

function boxBlur(src, w, h, r) {
  const I = new Float64Array((w + 1) * (h + 1));
  for (let y = 0; y < h; y++) {
    let row = 0;
    for (let x = 0; x < w; x++) {
      row += src[y * w + x];
      I[(y + 1) * (w + 1) + x + 1] = I[y * (w + 1) + x + 1] + row;
    }
  }
  const out = new Float32Array(w * h);
  for (let y = 0; y < h; y++) {
    const y0 = Math.max(0, y - r), y1 = Math.min(h, y + r + 1);
    for (let x = 0; x < w; x++) {
      const x0 = Math.max(0, x - r), x1 = Math.min(w, x + r + 1);
      out[y * w + x] = (I[y1 * (w + 1) + x1] - I[y0 * (w + 1) + x1] - I[y1 * (w + 1) + x0] + I[y0 * (w + 1) + x0]) / ((x1 - x0) * (y1 - y0));
    }
  }
  return out;
}

// Response to dark strokes, 0..1. dx/dy is the direction *across* the stroke.
function ridge(g, mean, w, h, dx, dy) {
  const out = new Float32Array(w * h);
  for (let y = 9; y < h - 9; y++) {
    for (let x = 9; x < w - 9; x++) {
      const i = y * w + x;
      let best = 0;
      for (const s of [3, 8]) {
        const o = s * (dx + dy * w);
        const v = Math.min(g[i - o], g[i + o]) - g[i];
        if (v > best) best = v;
      }
      // Capped: a faint thin line should count nearly as much as a thick wall.
      out[i] = Math.min(1, best / mean[i] / 0.08);
    }
  }
  return out;
}

// ---------- geometry ----------

// Homography mapping the unit square to quad [tl,tr,br,bl].
function squareToQuad(q) {
  const [[x0, y0], [x1, y1], [x2, y2], [x3, y3]] = q;
  const dx1 = x1 - x2, dx2 = x3 - x2, dx3 = x0 - x1 + x2 - x3;
  const dy1 = y1 - y2, dy2 = y3 - y2, dy3 = y0 - y1 + y2 - y3;
  const det = dx1 * dy2 - dx2 * dy1 || 1e-9;
  const g = (dx3 * dy2 - dx2 * dy3) / det;
  const h = (dx1 * dy3 - dx3 * dy1) / det;
  return [x1 - x0 + g * x1, x3 - x0 + h * x3, x0, y1 - y0 + g * y1, y3 - y0 + h * y3, y0, g, h];
}

// p = 8 corner coordinates, 4 bulges (top, right, bottom, left) in pixels, and
// 2 stretches (across, down) in 1/1000: book pages curl, so sides bow and
// squares get narrower towards the spine.
export function makeWarp(p) {
  const H = squareToQuad([[p[0], p[1]], [p[2], p[3]], [p[4], p[5]], [p[6], p[7]]]);
  const bt = p[8] || 0, br = p[9] || 0, bb = p[10] || 0, bl = p[11] || 0;
  const su = (p[12] || 0) / 1000, sv = (p[13] || 0) / 1000;
  return (u, v, out) => {
    u += su * 4 * u * (1 - u);
    v += sv * 4 * v * (1 - v);
    const d = H[6] * u + H[7] * v + 1;
    const cu = 4 * u * (1 - u), cv = 4 * v * (1 - v);
    out[0] = (H[0] * u + H[1] * v + H[2]) / d + cv * (bl * (1 - u) + br * u);
    out[1] = (H[3] * u + H[4] * v + H[5]) / d + cu * (bt * (1 - v) + bb * v);
    return out;
  };
}

export function rectify(img, p, size, margin = 0) {
  const { data, width: w, height: h } = img;
  const warp = makeWarp(p);
  const out = new Uint8ClampedArray(size * size * 4);
  const pt = [0, 0];
  const span = 1 + 2 * margin;
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      warp(((x + 0.5) / size) * span - margin, ((y + 0.5) / size) * span - margin, pt);
      const fx = clamp(pt[0], 0, w - 1.001), fy = clamp(pt[1], 0, h - 1.001);
      const x0 = fx | 0, y0 = fy | 0, ax = fx - x0, ay = fy - y0;
      const i = (y0 * w + x0) * 4, o = (y * size + x) * 4;
      const r = Math.min(4, w * 4);
      for (let c = 0; c < 3; c++) {
        out[o + c] =
          (data[i + c] * (1 - ax) + data[i + r + c] * ax) * (1 - ay) +
          (data[i + w * 4 + c] * (1 - ax) + data[i + w * 4 + r + c] * ax) * ay;
      }
      out[o + 3] = 255;
    }
  }
  return { data: out, width: size, height: size };
}

// ---------- finding grids ----------

function components(mask, w, h, minSide) {
  const label = new Int32Array(w * h);
  const stack = new Int32Array(w * h);
  const found = [];
  let id = 0;
  for (let s = 0; s < mask.length; s++) {
    if (!mask[s] || label[s]) continue;
    id++;
    let sp = 0, x0 = w, x1 = 0, y0 = h, y1 = 0;
    const px = [];
    stack[sp++] = s;
    label[s] = id;
    while (sp) {
      const i = stack[--sp];
      const x = i % w, y = (i / w) | 0;
      px.push(i);
      if (x < x0) x0 = x;
      if (x > x1) x1 = x;
      if (y < y0) y0 = y;
      if (y > y1) y1 = y;
      for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
        const nx = x + dx, ny = y + dy;
        if (nx < 0 || ny < 0 || nx >= w || ny >= h) continue;
        const j = ny * w + nx;
        if (mask[j] && !label[j]) { label[j] = id; stack[sp++] = j; }
      }
    }
    const bw = x1 - x0, bh = y1 - y0;
    if (bw > minSide && bh > minSide && bw / bh < 1.7 && bh / bw < 1.7) found.push({ px, x0, x1, y0, y1 });
  }
  return found;
}

// The outline need not be a rectangle, but it always touches all four sides of
// its bounding square, so look for a long straight run near each extreme.
function fitQuad({ px, x0, x1, y0, y1 }, w) {
  const bw = x1 - x0, bh = y1 - y0;
  const cx = (x0 + x1) / 2, cy = (y0 + y1) / 2;
  const side = (vertical, dir) => {
    const len = vertical ? bh : bw, across = vertical ? bw : bh;
    const extreme = vertical ? (dir < 0 ? x0 : x1) : (dir < 0 ? y0 : y1);
    const pad = Math.ceil(len * 0.08);
    const size = Math.ceil(across) + 2 * pad + 4;
    const base = (vertical ? x0 : y0) - pad;
    let best = { score: -1e9 };
    for (let a = -0.12; a <= 0.1201; a += 0.008) {
      const hist = new Float32Array(size);
      for (let k = 0; k < px.length; k += 2) {
        const x = px[k] % w, y = (px[k] / w) | 0;
        const o = vertical ? x - a * (y - cy) : y - a * (x - cx);
        const b = Math.round(o - base);
        if (b >= 0 && b < size) hist[b] += 2;
      }
      for (let b = 1; b < size - 1; b++) {
        const off = b + base;
        const inward = Math.abs(off - extreme) / across;
        if (inward > 0.25) continue;
        const run = Math.min(1, (hist[b - 1] + hist[b] + hist[b + 1]) / (3 * len));
        const score = run < 0.07 ? -9 : run - 2.5 * inward;
        if (score > best.score) best = { score, a, off };
      }
    }
    return best;
  };
  const L = side(true, -1), R = side(true, 1), T = side(false, -1), B = side(false, 1);
  if (Math.min(L.score, R.score, T.score, B.score) < -5) return null;
  const meet = (v, hz) => {
    // x = v.off + v.a (y-cy); y = hz.off + hz.a (x-cx)
    const y = (hz.off + hz.a * (v.off - v.a * cy - cx)) / (1 - hz.a * v.a);
    return [v.off + v.a * (y - cy), y];
  };
  return [...meet(L, T), ...meet(R, T), ...meet(R, B), ...meet(L, B)];
}

function gridScore(p, N, maps, inkOnly) {
  const { rv, rh, w, h } = maps;
  const warp = makeWarp(p);
  const pt = [0, 0];
  const at = (m, u, v) => {
    warp(u, v, pt);
    const x = (pt[0] + 0.5) | 0, y = (pt[1] + 0.5) | 0;
    return x < 0 || y < 0 || x >= w || y >= h ? 0 : m[y * w + x];
  };
  const steps = N * 4;
  // Lines must be inked, and the space between them must not be. Checking both
  // halves and thirds rejects sizes that merely divide the real one (4 vs 12).
  let on = 0, half = 0, third = 0;
  for (let i = 0; i <= N; i++) {
    for (let k = 0; k < steps; k++) {
      const t = (k + 0.5) / steps;
      on += at(rv, i / N, t) + at(rh, t, i / N);
      if (inkOnly || i === N) continue;
      half += at(rv, (i + 0.5) / N, t) + at(rh, t, (i + 0.5) / N);
      const q = (i + (k & 1 ? 1 / 3 : 2 / 3)) / N;
      third += at(rv, q, t) + at(rh, t, q);
    }
  }
  return on / (2 * (N + 1) * steps) - Math.max(half, third) / (2 * N * steps);
}

function polish(p, N, maps, steps, inkOnly) {
  p = p.slice();
  let best = gridScore(p, N, maps, inkOnly);
  for (const s of steps) {
    for (let round = 0; round < 6; round++) {
      let moved = false;
      const attempt = (idx, d) => {
        const q = p.slice();
        for (const i of idx) q[i] += d;
        const sc = gridScore(q, N, maps, inkOnly);
        if (sc > best + 1e-6) { best = sc; p = q; moved = true; return true; }
        return false;
      };
      // Whole sides first, then single corners and bulges.
      for (const idx of [[0, 6], [2, 4], [1, 3], [5, 7], [0], [1], [2], [3], [4], [5], [6], [7], [8], [9], [10], [11], [8, 10], [9, 11], [12], [13]]) {
        if (!attempt(idx, s)) attempt(idx, -s);
      }
      if (!moved) break;
    }
  }
  return { p, score: best, N };
}

function buildMaps(gray, w, h) {
  const mean = boxBlur(gray, w, h, 15);
  const rv = ridge(gray, mean, w, h, 1, 0), rh = ridge(gray, mean, w, h, 0, 1);
  const level = (r) => ({ rv: r ? boxBlur(rv, w, h, r) : rv, rh: r ? boxBlur(rh, w, h, r) : rh, w, h });
  return { mean, coarse: level(4), mid: level(2), fine: level(1) };
}

function fitGrid(quad, maps, onlyN) {
  const start = quad.length > 8 ? quad : [...quad, 0, 0, 0, 0, 0, 0];
  const tries = [];
  for (let N = onlyN || MIN_N; N <= (onlyN || MAX_N); N++) tries.push(polish(start, N, maps.coarse, [6, 3]));
  tries.sort((a, b) => b.score - a.score);
  const finals = tries.slice(0, 3).map((t) => finish(t.p, t.N, maps));
  finals.sort((a, b) => b.score - a.score);
  return finals[0];
}

// N is settled here, so only chase the ink: smoother and more precise.
function finish(p, N, maps) {
  p = polish(p, N, maps.mid, [4, 2, 1], true).p;
  p = polish(p, N, maps.fine, [3, 1.5, 0.7, 0.35], true).p;
  return { p, N, score: gridScore(p, N, maps.fine) };
}

// A shaded first row or column can be missed, so also offer the grid one
// square larger, growing towards each corner.
function grow(f, maps) {
  const res = [];
  if (f.N >= MAX_N) return res;
  const warp = makeWarp(f.p), k = 1 / f.N;
  for (const [l, t] of [[1, 1], [0, 1], [1, 0], [0, 0]]) {
    const u0 = l ? -k : 0, u1 = l ? 1 : 1 + k, v0 = t ? -k : 0, v1 = t ? 1 : 1 + k;
    const q = [[u0, v0], [u1, v0], [u1, v1], [u0, v1]].flatMap(([u, v]) => warp(u, v, [0, 0]));
    const g = finish(polish([...q, 0, 0, 0, 0, 0, 0], f.N + 1, maps.coarse, [6, 3]).p, f.N + 1, maps);
    if (g.score > f.score * 0.9) res.push(g);
  }
  return res.sort((a, b) => b.score - a.score).slice(0, 1);
}

const area = (p) => Math.abs((p[4] - p[0]) * (p[7] - p[3]) - (p[6] - p[2]) * (p[5] - p[1])) / 2;
const center = (p) => [(p[0] + p[2] + p[4] + p[6]) / 4, (p[1] + p[3] + p[5] + p[7]) / 4];

export function prepare(img) {
  const gray = toGray(img);
  return { img, gray, maps: buildMaps(gray, img.width, img.height) };
}

export function findGrids(ctx) {
  const { gray, maps, img: { width: w, height: h } } = ctx;
  const cands = [];
  for (const t of [0.05, 0.09, 0.16, 0.3]) {
    const mask = new Uint8Array(w * h);
    for (let i = 0; i < mask.length; i++) mask[i] = gray[i] < maps.mean[i] * (1 - t) ? 1 : 0;
    for (const c of components(mask, w, h, w * 0.2)) {
      const quad = fitQuad(c, w);
      if (!quad) continue;
      if (cands.some((o) => o.every((v, i) => Math.abs(v - quad[i]) < 5))) continue;
      cands.push(quad);
    }
  }
  const fits = cands.map((q) => fitGrid(q, maps)).filter((f) => f.score > 0.2).sort((a, b) => b.score - a.score);
  const distinct = [];
  const apart = (a, b) => {
    const [x, y] = center(a.p), [u, v] = center(b.p);
    return Math.hypot(u - x, v - y) > Math.sqrt(Math.max(area(a.p), area(b.p))) / 2;
  };
  for (const f of fits.flatMap((f) => [f, ...grow(f, maps)])) {
    if (!distinct.some((d) => d.N === f.N && !apart(d, f) && Math.abs(Math.log(area(d.p) / area(f.p))) < 0.3)) distinct.push(f);
  }
  // Scene and plan share the same size: prefer a pair that agrees on it.
  let best = null;
  for (const a of distinct) for (const b of distinct) {
    if (a === b || area(a.p) < area(b.p) * 1.4 || !apart(a, b)) continue;
    const sc = a.score + b.score + (a.N === b.N ? 0.5 : 0);
    if (!best || sc > best.sc) best = { sc, scene: a, plan: b };
  }
  if (best && best.scene.N !== best.plan.N) {
    const [keep, redo] = best.scene.score > best.plan.score ? ['scene', 'plan'] : ['plan', 'scene'];
    best[redo] = fitGrid(best[redo].p, maps, best[keep].N);
  }
  if (best) return { scene: best.scene, plan: best.plan };
  // Alone, trust the clearest grid: the page outline is bigger but fits badly.
  const only = distinct.sort((a, b) => b.score - a.score)[0];
  return { scene: only || null, plan: null };
}

// Re-fit after the player dragged the corners or changed the size.
export function snap(ctx, p, N) {
  const { maps } = ctx;
  const a = polish(p.length > 8 ? p : [...p, 0, 0, 0, 0, 0, 0], N, maps.coarse, [6, 3]);
  return finish(a.p, N, maps);
}

// ---------- reading the plan ----------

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

const vi = (N, r, c) => r * (N + 1) + c;
const hi = (N, r, c) => r * N + c;

export function computeRooms(N, out, wallV, wallH) {
  const room = new Array(N * N).fill(-1);
  let id = 0;
  for (let s = 0; s < N * N; s++) {
    if (out[s] || room[s] >= 0) continue;
    const q = [s];
    room[s] = id;
    while (q.length) {
      const i = q.pop(), r = (i / N) | 0, c = i % N;
      const go = (j, wall) => { if (!wall && !out[j] && room[j] < 0) { room[j] = id; q.push(j); } };
      if (c > 0) go(i - 1, wallV[vi(N, r, c)]);
      if (c < N - 1) go(i + 1, wallV[vi(N, r, c + 1)]);
      if (r > 0) go(i - N, wallH[hi(N, r, c)]);
      if (r < N - 1) go(i + N, wallH[hi(N, r + 1, c)]);
    }
    id++;
  }
  return room;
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
