// Draws a case as SVG. Units: one square = 100.
import { computeRooms } from './rules.js';

export const MARGIN = 0.3; // of a square, kept around the scene: art pokes out

const TINTS = ['#f4ead2', '#dfe8ee', '#e9dff0', '#e0ecd9', '#f3dcd5', '#d9e9e6', '#efe6c4', '#e3e0f0', '#eedfe6', '#dde6d0'];
const esc = (s) => String(s).replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);

function viewBox(N) {
  const m = MARGIN * 100;
  return `${-m} ${-m} ${N * 100 + 2 * m} ${N * 100 + 2 * m}`;
}

// Fractions of the board picture -> square coordinates (may be out of range).
export function toCell(N, fx, fy) {
  const span = N + 2 * MARGIN;
  return [fx * span - MARGIN, fy * span - MARGIN];
}

// The square under a point of the board picture, or -1.
export function cellAt(N, fx, fy) {
  const [x, y] = toCell(N, fx, fy).map(Math.floor);
  return x < 0 || y < 0 || x >= N || y >= N ? -1 : y * N + x;
}

// review: over the photo, for checking what was read, so no colours of its own.
export function planSVG(plan, { review = false } = {}) {
  const { N, out, blocked, seat, wallV, wallH } = plan;
  const room = computeRooms(N, out, wallV, wallH);
  let s = '';
  for (let i = 0; i < N * N; i++) {
    const x = (i % N) * 100, y = ((i / N) | 0) * 100;
    if (out[i]) {
      if (review) s += `<rect x="${x}" y="${y}" width="100" height="100" fill="#f2ecf4" fill-opacity=".82"/>`;
      continue;
    }
    if (!review) s += `<rect x="${x}" y="${y}" width="100" height="100" fill="${TINTS[room[i] % TINTS.length]}" stroke="#8a7f92" stroke-width="1.5"/>`;
    if (blocked[i]) s += `<rect x="${x + 1}" y="${y + 1}" width="98" height="98" fill="url(#hatch)"/>`;
    if (seat[i]) s += `<rect x="${x + 10}" y="${y + 10}" width="80" height="80" rx="22" fill="none" stroke="${review ? '#0b7a75' : '#8a7f92'}" stroke-width="${review ? 6 : 4}"/>`;
  }
  let d = '';
  for (let r = 0; r < N; r++) for (let c = 0; c <= N; c++) if (wallV[r * (N + 1) + c]) d += `M${c * 100} ${r * 100}v100`;
  for (let r = 0; r <= N; r++) for (let c = 0; c < N; c++) if (wallH[r * N + c]) d += `M${c * 100} ${r * 100}h100`;
  return s + `<path d="${d}" fill="none" stroke="${review ? '#c0392b' : '#2a2230'}" stroke-width="${review ? 9 : 8}" stroke-linecap="square"/>`;
}

const defs = `<defs><pattern id="hatch" width="16" height="16" patternUnits="userSpaceOnUse" patternTransform="rotate(45)"><rect width="16" height="16" fill="#6d6276" fill-opacity=".38"/><rect width="6" height="16" fill="#2a2230" fill-opacity=".34"/></pattern></defs>`;

export function marksSVG(plan, marks, info, { people, selected, dim, nudge, before }) {
  const { N, out, blocked } = plan;
  const xy = (i) => [(i % N) * 100, ((i / N) | 0) * 100];
  let s = '';
  const occupied = new Set(Object.values(marks.placed));
  for (let i = 0; i < N * N; i++) {
    if (out[i] || occupied.has(i)) continue;
    const [x, y] = xy(i);
    if (dim && !blocked[i] && !info.free[i] && !marks.x[i]) s += `<rect x="${x}" y="${y}" width="100" height="100" fill="#1d1722" fill-opacity=".5"/>`;
    if (marks.x[i]) {
      const c = before && !before.x[i] ? '#e08a00' : '#c0392b';
      s += `<path d="M${x + 24} ${y + 24}l52 52m0 -52l-52 52" stroke="#fff" stroke-width="17" stroke-linecap="round" opacity=".8"/><path d="M${x + 24} ${y + 24}l52 52m0 -52l-52 52" stroke="${c}" stroke-width="9" stroke-linecap="round"/>`;
    }
  }
  if (nudge) for (const i of info.last) { const [x, y] = xy(i); s += `<rect class="nudge" x="${x + 5}" y="${y + 5}" width="90" height="90" rx="10" fill="none" stroke="#12a150" stroke-width="9"/>`; }
  for (const cells of info.dead) {
    const [x, y] = xy(cells[0]), [x2, y2] = xy(cells[N - 1]);
    s += `<rect x="${x + 3}" y="${y + 3}" width="${x2 - x + 94}" height="${y2 - y + 94}" rx="8" fill="none" stroke="#c0392b" stroke-width="7" stroke-dasharray="20 14"/>`;
  }
  for (const [cell, ids] of Object.entries(marks.notes)) {
    const i = +cell;
    if (occupied.has(i) || marks.x[i] || (dim && !info.free[i])) continue;
    const list = people.filter((p) => ids.includes(p.id) && marks.placed[p.id] === undefined);
    const [x, y] = xy(i);
    const per = list.length > 9 ? 4 : list.length > 4 ? 3 : 2, w = 92 / per;
    list.forEach((p, k) => {
      const cx = x + 4 + w * ((k % per) + 0.5), cy = y + 4 + w * (((k / per) | 0) + 0.5);
      const on = p.id === selected;
      s += `<circle cx="${cx}" cy="${cy}" r="${w * 0.46}" fill="${on ? p.color : '#fffaf0'}" stroke="${p.color}" stroke-width="3"/><text x="${cx}" y="${cy}" class="t" font-size="${w * 0.66}" fill="${on ? '#fff' : p.color}">${esc(p.letter)}</text>`;
    });
  }
  for (const p of people) {
    const i = marks.placed[p.id];
    if (i === undefined) continue;
    const [x, y] = xy(i);
    const bad = info.clash.has(i), guess = before && before.placed[p.id] !== i;
    s += `<g data-id="${esc(p.id)}"><circle cx="${x + 50}" cy="${y + 50}" r="41" fill="${p.color}" stroke="${bad ? '#ff3b30' : guess ? '#ffb020' : '#fffaf0'}" stroke-width="${bad ? 13 : 7}" ${guess ? 'stroke-dasharray="16 9"' : ''}/><text x="${x + 50}" y="${y + 52}" class="t" font-size="${p.letter.length > 1 ? 38 : 52}" fill="#fff">${esc(p.letter)}</text>${p.id === selected ? `<circle cx="${x + 50}" cy="${y + 50}" r="49" fill="none" stroke="#12a1a0" stroke-width="5"/>` : ''}</g>`;
  }
  return s;
}

export const boardSVG = (N, content) => `<svg viewBox="${viewBox(N)}">${defs}${content}</svg>`;
