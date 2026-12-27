// Board logic, free of any DOM so it can be tested in Node.

export const MIN_N = 4;
export const MAX_N = 14;

// A plan is {cols, rows, out, blocked, seat, wallV, wallH}; squares are numbered
// row by row. Walls sit on edges: wallV[vi] is left of a square, wallH[hi] above.
export const vi = (cols, r, c) => r * (cols + 1) + c;
export const hi = (cols, r, c) => r * cols + c;

export const sameSize = (a, b) => a.cols === b.cols && a.rows === b.rows;
// Nobody shares a row or column, so the shorter side sets how many people there
// are. The longer side has lines that stay empty.
export const headcount = ({ cols, rows }) => Math.min(cols, rows);

export function computeRooms({ cols, rows, out, wallV, wallH }) {
  const room = new Array(cols * rows).fill(-1);
  let id = 0;
  for (let s = 0; s < room.length; s++) {
    if (out[s] || room[s] >= 0) continue;
    const q = [s];
    room[s] = id;
    while (q.length) {
      const i = q.pop(), r = (i / cols) | 0, c = i % cols;
      const go = (j, wall) => { if (!wall && !out[j] && room[j] < 0) { room[j] = id; q.push(j); } };
      if (c > 0) go(i - 1, wallV[vi(cols, r, c)]);
      if (c < cols - 1) go(i + 1, wallV[vi(cols, r, c + 1)]);
      if (r > 0) go(i - cols, wallH[hi(cols, r, c)]);
      if (r < rows - 1) go(i + cols, wallH[hi(cols, r + 1, c)]);
    }
    id++;
  }
  return room;
}

export function emptyPlan({ cols, rows }) {
  const n = cols * rows, none = () => new Array(n).fill(false);
  return {
    cols,
    rows,
    out: none(),
    blocked: none(),
    seat: none(),
    wallV: Array.from({ length: rows * (cols + 1) }, (_, i) => i % (cols + 1) === 0 || i % (cols + 1) === cols),
    wallH: Array.from({ length: cols * (rows + 1) }, (_, i) => i < cols || i >= n),
  };
}

// Any edge between inside and outside is a wall, whatever was drawn.
export function sealOutline(plan) {
  const { cols, rows, out, wallV, wallH } = plan;
  const o = (r, c) => r < 0 || c < 0 || r >= rows || c >= cols || out[r * cols + c];
  const seal = (walls, k, a, b) => { if (a !== b) walls[k] = true; else if (a) walls[k] = false; };
  for (let r = 0; r < rows; r++) for (let c = 0; c <= cols; c++) seal(wallV, vi(cols, r, c), o(r, c - 1), o(r, c));
  for (let r = 0; r <= rows; r++) for (let c = 0; c < cols; c++) seal(wallH, hi(cols, r, c), o(r - 1, c), o(r, c));
  return plan;
}

// What the current marks imply: free squares, clashes, and lines that are down
// to their last square or have none left.
export function analyse(plan, marks) {
  const { cols, rows, out, blocked } = plan;
  const inRow = {}, inCol = {};
  for (const cell of Object.values(marks.placed)) {
    (inRow[(cell / cols) | 0] ||= []).push(cell);
    (inCol[cell % cols] ||= []).push(cell);
  }
  const clash = new Set();
  for (const line of [...Object.values(inRow), ...Object.values(inCol)]) if (line.length > 1) line.forEach((c) => clash.add(c));
  const occupied = new Set(Object.values(marks.placed));
  for (const c of occupied) if (blocked[c] || out[c]) clash.add(c);
  const free = [];
  for (let i = 0; i < cols * rows; i++) {
    free.push(!out[i] && !blocked[i] && !marks.x[i] && !occupied.has(i) && !inRow[(i / cols) | 0] && !inCol[i % cols]);
  }
  const last = [], dead = [];
  const check = (count, taken, cellsOf) => {
    const spare = count - headcount(plan); // lines that stay empty anyway
    const open = [], full = [];
    for (let k = 0; k < count; k++) {
      if (taken[k]) continue;
      const cells = cellsOf(k), left = cells.filter((c) => free[c]);
      if (!left.length) full.push(cells);
      else if (left.length === 1) open.push(left[0]);
    }
    if (full.length > spare) dead.push(...full);
    if (full.length >= spare) last.push(...open); // every other line needs someone
  };
  check(rows, inRow, (r) => Array.from({ length: cols }, (_, c) => r * cols + c));
  check(cols, inCol, (c) => Array.from({ length: rows }, (_, r) => r * cols + c));
  return { clash, free, last, dead };
}

// The murderer is the one person alone with the victim in the same area.
export function checkAccusation(plan, marks, people, accusedId) {
  const room = computeRooms(plan);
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
  const { cols } = plan, c = Math.floor(x), r = Math.floor(y), dx = x - c, dy = y - r;
  const [, walls, k] = [
    [dx, 'wallV', vi(cols, r, c)], [1 - dx, 'wallV', vi(cols, r, c + 1)],
    [dy, 'wallH', hi(cols, r, c)], [1 - dy, 'wallH', hi(cols, r + 1, c)],
  ].sort((a, b) => a[0] - b[0])[0];
  plan[walls][k] = !plan[walls][k];
  return sealOutline(plan);
}
