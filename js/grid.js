// Finds the two grids on a book page: the illustrated scene and the small plan.
import { boxBlur, makeWarp, toGray } from './image.js';
import { MIN_N, MAX_N } from './rules.js';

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
