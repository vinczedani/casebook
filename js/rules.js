// Board logic, free of any DOM so it can be tested in Node.

export const MIN_N = 4;
export const MAX_N = 14;

// A plan is {cols, rows, out, blocked, seat, wallV, wallH}; squares are numbered
// row by row. Walls sit on edges: wallV[vi] is left of a square, wallH[hi] above.
const vi = (cols, r, c) => r * (cols + 1) + c;
const hi = (cols, r, c) => r * cols + c;

// Every edge once, in the order of the wall lists: its wall, and the squares left
// and right of it or above and below (-1 is off the grid).
export function edges({ cols, rows }) {
  const list = [];
  for (let r = 0; r < rows; r++) for (let c = 0; c <= cols; c++) {
    const i = r * cols + c;
    list.push({ walls: 'wallV', k: vi(cols, r, c), r, c, a: c > 0 ? i - 1 : -1, b: c < cols ? i : -1 });
  }
  for (let r = 0; r <= rows; r++) for (let c = 0; c < cols; c++) {
    const i = r * cols + c;
    list.push({ walls: 'wallH', k: hi(cols, r, c), r, c, a: r > 0 ? i - cols : -1, b: r < rows ? i : -1 });
  }
  return list;
}

// Off the grid counts as outside.
export const outsideOf = (out) => (i) => i < 0 || out[i];

export const sameSize = (a, b) => a.cols === b.cols && a.rows === b.rows;
// Nobody shares a row or column, so the shorter side sets how many people there
// are. The longer side has lines that stay empty.
export const headcount = ({ cols, rows }) => Math.min(cols, rows);

// The number of the room each square is in; -1 outside.
export function computeRooms(plan) {
  const outside = outsideOf(plan.out), next = plan.out.map(() => []);
  for (const { walls, k, a, b } of edges(plan)) {
    if (!plan[walls][k] && !outside(a) && !outside(b)) { next[a].push(b); next[b].push(a); }
  }
  const room = plan.out.map(() => -1);
  let id = 0;
  for (let s = 0; s < room.length; s++) {
    if (plan.out[s] || room[s] >= 0) continue;
    const queue = [s];
    room[s] = id;
    while (queue.length) for (const j of next[queue.pop()]) if (room[j] < 0) { room[j] = id; queue.push(j); }
    id++;
  }
  return room;
}

export function emptyPlan({ cols, rows }) {
  const none = (n) => new Array(n).fill(false), n = cols * rows;
  return sealOutline({ cols, rows, out: none(n), blocked: none(n), seat: none(n), wallV: none(n + rows), wallH: none(n + cols) });
}

// Any edge between inside and outside is a wall, whatever was drawn.
export function sealOutline(plan) {
  const outside = outsideOf(plan.out);
  for (const { walls, k, a, b } of edges(plan)) {
    if (outside(a) !== outside(b)) plan[walls][k] = true;
    else if (outside(a)) plan[walls][k] = false;
  }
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
  if (!company.some((p) => p.id === accusedId)) return { ok: false, reason: 'elsewhere' };
  if (company.length > 1) return { ok: false, reason: 'crowd' };
  return { ok: true };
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
