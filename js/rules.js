// Board logic, free of any DOM so it can be tested in Node.

export const MIN_N = 4;
export const MAX_N = 14;

// Walls sit on edges: wallV[vi] is left of square (r, c), wallH[hi] above it.
export const vi = (N, r, c) => r * (N + 1) + c;
export const hi = (N, r, c) => r * N + c;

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

export function emptyPlan(N) {
  return {
    N,
    out: new Array(N * N).fill(false),
    blocked: new Array(N * N).fill(false),
    seat: new Array(N * N).fill(false),
    wallV: Array.from({ length: N * (N + 1) }, (_, i) => i % (N + 1) === 0 || i % (N + 1) === N),
    wallH: Array.from({ length: N * (N + 1) }, (_, i) => i < N || i >= N * N),
  };
}

// Any edge between inside and outside is a wall, whatever was drawn.
export function sealOutline(plan) {
  const { N, out, wallV, wallH } = plan;
  const o = (r, c) => r < 0 || c < 0 || r >= N || c >= N || out[r * N + c];
  for (let r = 0; r < N; r++) for (let c = 0; c <= N; c++) {
    const a = o(r, c - 1), b = o(r, c);
    if (a !== b) wallV[r * (N + 1) + c] = true; else if (a) wallV[r * (N + 1) + c] = false;
  }
  for (let r = 0; r <= N; r++) for (let c = 0; c < N; c++) {
    const a = o(r - 1, c), b = o(r, c);
    if (a !== b) wallH[r * N + c] = true; else if (a) wallH[r * N + c] = false;
  }
  return plan;
}

// What the current marks imply: taken lines, free squares, clashes.
export function analyse(plan, marks) {
  const { N, out, blocked } = plan;
  const rows = {}, cols = {};
  for (const cell of Object.values(marks.placed)) {
    (rows[(cell / N) | 0] ||= []).push(cell);
    (cols[cell % N] ||= []).push(cell);
  }
  const clash = new Set();
  for (const line of [...Object.values(rows), ...Object.values(cols)]) if (line.length > 1) line.forEach((c) => clash.add(c));
  const occupied = new Set(Object.values(marks.placed));
  for (const c of occupied) if (blocked[c] || out[c]) clash.add(c);
  const free = [];
  for (let i = 0; i < N * N; i++) {
    free.push(!out[i] && !blocked[i] && !marks.x[i] && !occupied.has(i) && !rows[(i / N) | 0] && !cols[i % N]);
  }
  // Lines with nobody in them yet and exactly one (or no) square left.
  const last = [], dead = [];
  for (let k = 0; k < N; k++) {
    for (const [taken, cells] of [
      [rows[k], Array.from({ length: N }, (_, c) => k * N + c)],
      [cols[k], Array.from({ length: N }, (_, r) => r * N + k)],
    ]) {
      if (taken) continue;
      const open = cells.filter((c) => free[c]);
      if (open.length === 1) last.push(open[0]);
      if (!open.length) dead.push(cells);
    }
  }
  return { rows, cols, clash, free, last, dead };
}

// The murderer is the one person alone with the victim in the same area.
export function checkAccusation(plan, marks, people, accusedId) {
  const room = computeRooms(plan.N, plan.out, plan.wallV, plan.wallH);
  const victim = people.find((p) => p.victim);
  if (!victim || marks.placed[victim.id] === undefined) return { ok: false, reason: 'no-victim' };
  const there = room[marks.placed[victim.id]];
  const company = people.filter((p) => p.id !== victim.id && marks.placed[p.id] !== undefined && room[marks.placed[p.id]] === there);
  if (!company.some((p) => p.id === accusedId)) return { ok: false, reason: 'elsewhere', company };
  if (company.length > 1) return { ok: false, reason: 'crowd', company };
  return { ok: true, company };
}

// Corrections made by hand. A square is blocked or a seat, never both.
export function toggleSquare(plan, kind, i) {
  plan[kind][i] = !plan[kind][i];
  if (plan[kind][i] && kind !== 'out') plan[kind === 'seat' ? 'blocked' : 'seat'][i] = false;
  return sealOutline(plan);
}

// (x, y) in squares: flips the wall on the nearest edge.
export function toggleWall(plan, x, y) {
  const { N } = plan, c = Math.floor(x), r = Math.floor(y), dx = x - c, dy = y - r;
  const [, walls, k] = [
    [dx, 'wallV', vi(N, r, c)], [1 - dx, 'wallV', vi(N, r, c + 1)],
    [dy, 'wallH', hi(N, r, c)], [1 - dy, 'wallH', hi(N, r + 1, c)],
  ].sort((a, b) => a[0] - b[0])[0];
  plan[walls][k] = !plan[walls][k];
  return sealOutline(plan);
}
