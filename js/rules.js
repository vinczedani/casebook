// Board logic, free of any DOM so it can be tested in Node.
import { computeRooms } from './detect.js';

export { computeRooms };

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

export const emptyMarks = () => ({ placed: {}, notes: {}, x: {} });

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

const COLORS = ['#c0392b', '#1f7a8c', '#b8650a', '#5b4bb5', '#2e7d46', '#a83279', '#3a5a9b', '#7a5c1e', '#0b7a75', '#8e3b46', '#5d6d1e', '#7b3fa0', '#a0522d'];

// The book names suspects alphabetically and gives the victim a V.
export function defaultPeople(N) {
  const letters = 'ABCDEFGHIJKLMNOPQRSTU';
  return Array.from({ length: N }, (_, i) =>
    i === N - 1
      ? { id: 'p' + i, letter: 'V', name: '', victim: true, color: '#1d1722' }
      : { id: 'p' + i, letter: letters[i], name: '', victim: false, color: COLORS[i % COLORS.length] });
}
