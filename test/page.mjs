// Draws a made-up book page: an illustrated scene with its small plan below.
// The real pages are copyrighted, so the tests cannot ship them.
import { deflateSync, crc32 } from 'node:zlib';
import { makeWarp } from '../js/image.js';
import { emptyPlan, sealOutline } from '../js/rules.js';

// '#' blocked, 'o' seat, '.' free, ' ' outside. Digits in `rooms` are areas.
export function planFrom(squares, rooms) {
  const rows = squares.length, cols = squares[0].length, plan = emptyPlan({ cols, rows });
  const room = (r, c) => rooms[r]?.[c];
  for (let r = 0; r < rows; r++) for (let c = 0; c < cols; c++) {
    const i = r * cols + c, ch = squares[r][c];
    plan.blocked[i] = ch === '#';
    plan.seat[i] = ch === 'o';
    plan.out[i] = ch === ' ';
    if (c && room(r, c) !== room(r, c - 1)) plan.wallV[r * (cols + 1) + c] = true;
    if (r && room(r, c) !== room(r - 1, c)) plan.wallH[i] = true;
  }
  return sealOutline(plan);
}

// Three areas. SOLUTION fits it: A is alone with the victim.
export const CASE = planFrom(
  ['.#...#', '.o..#.', '#..o.o', '..o.#.', '.#....', '#...o.'],
  ['111222', '111222', '111222', '333333', '333333', '333333'],
);
export const SOLUTION = { V: 0, A: 7, B: 15, C: 20, D: 28, E: 35 };
export const LSHAPE = planFrom(
  ['....  ', '.#..  ', '...o#.', '#.....', '..#..o', '.o..#.'],
  ['1111  ', '1111  ', '111222', '333222', '333222', '333222'],
);

// Longer than it is wide: five people, so two rows stay empty.
export const TALL = planFrom(
  ['.#..o', '....#', '#.o..', '..#..', 'o...#', '.#...', '..o.#'],
  ['11222', '11222', '11222', '33333', '33333', '33344', '33344'],
);

const TINTS = [[236, 214, 160], [178, 200, 226], [214, 190, 216], [190, 214, 178]];

export function drawPage(plan, { width = 1200, height = 1700, tilt = 0, withPlan = true } = {}) {
  const flat = new Float32Array(width * height * 3).fill(238);
  const rect = (x0, y0, x1, y1, [r, g, b], a = 1) => {
    for (let y = Math.round(y0); y < Math.round(y1); y++) for (let x = Math.round(x0); x < Math.round(x1); x++) {
      const i = (y * width + x) * 3;
      flat[i] += (r - flat[i]) * a; flat[i + 1] += (g - flat[i + 1]) * a; flat[i + 2] += (b - flat[i + 2]) * a;
    }
  };
  const { cols, rows, out, blocked, seat, wallV, wallH } = plan;
  const ink = [40, 34, 44];
  const grid = (left, top, side, scene) => {
    const s = side / Math.max(cols, rows), line = side / 260, wall = side / 65;
    for (let i = 0; i < cols * rows; i++) {
      if (out[i]) continue;
      const x = left + (i % cols) * s, y = top + Math.floor(i / cols) * s;
      if (scene) rect(x, y, x + s, y + s, TINTS[(i * 7 + (i >> 2)) % 2 + (Math.floor(i / cols) >= rows / 2 ? 2 : 0)]);
      else if (blocked[i]) rect(x, y, x + s, y + s, [196, 192, 200]);
      if (scene && blocked[i]) rect(x + s * 0.2, y + s * 0.2, x + s * 0.8, y + s * 0.8, [110, 84, 70]);
      if (!scene && seat[i]) ring(x + s / 2, y + s / 2, s * 0.36, s * 0.12, Math.max(1.6, line * 1.1));
    }
    const stroke = (x0, y0, x1, y1, w) => rect(Math.min(x0, x1) - w / 2, Math.min(y0, y1) - w / 2, Math.max(x0, x1) + w / 2, Math.max(y0, y1) + w / 2, ink);
    const outside = (r, c) => r < 0 || c < 0 || r >= rows || c >= cols || out[r * cols + c];
    for (let r = 0; r < rows; r++) for (let c = 0; c <= cols; c++) {
      if (!(outside(r, c - 1) && outside(r, c))) stroke(left + c * s, top + r * s, left + c * s, top + (r + 1) * s, wallV[r * (cols + 1) + c] ? wall : line);
    }
    for (let r = 0; r <= rows; r++) for (let c = 0; c < cols; c++) {
      if (!(outside(r - 1, c) && outside(r, c))) stroke(left + c * s, top + r * s, left + (c + 1) * s, top + r * s, wallH[r * cols + c] ? wall : line);
    }
  };
  // Rounded outline, the plan's sign for a seat.
  const ring = (cx, cy, half, round, w) => {
    for (let y = Math.floor(cy - half - 2); y <= cy + half + 2; y++) for (let x = Math.floor(cx - half - 2); x <= cx + half + 2; x++) {
      const qx = Math.abs(x + 0.5 - cx) - half + round, qy = Math.abs(y + 0.5 - cy) - half + round;
      const d = Math.hypot(Math.max(qx, 0), Math.max(qy, 0)) + Math.min(Math.max(qx, qy), 0) - round;
      if (Math.abs(d) < w / 2) rect(x, y, x + 1, y + 1, ink);
    }
  };
  grid(width * 0.12, height * 0.07, width * 0.76, true);
  if (withPlan) grid(width * 0.3, height * 0.66, width * 0.4, false);

  // Photographed at an angle, with a soft shadow and some sensor noise.
  const t = tilt * width;
  const warp = makeWarp([-t, 0, width + t, t * 0.4, width, height, 0, height - t * 0.3]);
  const data = new Uint8ClampedArray(width * height * 4), pt = [0, 0];
  let seed = 11;
  const noise = () => ((seed = (seed * 1103515245 + 12345) & 0x7fffffff) / 0x7fffffff - 0.5) * 6;
  for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) {
    warp((x + 0.5) / width, (y + 0.5) / height, pt);
    const sx = pt[0] | 0, sy = pt[1] | 0, inside = pt[0] >= 0 && pt[1] >= 0 && sx < width && sy < height;
    const light = 0.82 + 0.18 * (x / width), n = noise();
    for (let k = 0; k < 3; k++) data[(y * width + x) * 4 + k] = (inside ? flat[(sy * width + sx) * 3 + k] : 90) * light + n;
    data[(y * width + x) * 4 + 3] = 255;
  }
  return { data, width, height };
}

// The same photo with the phone held sideways: a quarter turn anticlockwise.
export function sideways({ data, width, height }) {
  const from = new Uint32Array(data.buffer), to = new Uint32Array(from.length);
  for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) to[(width - 1 - x) * height + y] = from[y * width + x];
  return { data: new Uint8ClampedArray(to.buffer), width: height, height: width };
}

export function png({ data, width, height }) {
  const rows = Buffer.alloc((width * 4 + 1) * height);
  for (let y = 0; y < height; y++) Buffer.from(data.buffer, y * width * 4, width * 4).copy(rows, y * (width * 4 + 1) + 1);
  const chunk = (type, body) => {
    const b = Buffer.concat([Buffer.from(type), body]), len = Buffer.alloc(4), crc = Buffer.alloc(4);
    len.writeUInt32BE(body.length);
    crc.writeUInt32BE(crc32(b));
    return Buffer.concat([len, b, crc]);
  };
  const head = Buffer.alloc(13);
  head.writeUInt32BE(width, 0); head.writeUInt32BE(height, 4); head.set([8, 6, 0, 0, 0], 8);
  return Buffer.concat([Buffer.from('89504e470d0a1a0a', 'hex'), chunk('IHDR', head), chunk('IDAT', deflateSync(rows, { level: 1 })), chunk('IEND', Buffer.alloc(0))]);
}
