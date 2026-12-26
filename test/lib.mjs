import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
export function load(file, max = 1800) {
  const buf = execFileSync('magick', [file, '-auto-orient', '-resize', `${max}x${max}`, '-depth', '8', 'PPM:-'], { maxBuffer: 1 << 28 });
  let pos = 0; const tok = () => { while (buf[pos] <= 32) pos++; let s = ''; while (buf[pos] > 32) s += String.fromCharCode(buf[pos++]); return s; };
  tok(); const width = +tok(), height = +tok(); tok(); pos++;
  const data = new Uint8ClampedArray(width * height * 4);
  for (let i = 0, j = pos; i < data.length; i += 4) { data[i] = buf[j++]; data[i + 1] = buf[j++]; data[i + 2] = buf[j++]; data[i + 3] = 255; }
  return { data, width, height };
}
export function save(img, file) {
  execFileSync('magick', ['-size', `${img.width}x${img.height}`, '-depth', '8', 'RGBA:-', file], { input: Buffer.from(img.data.buffer) });
}
export function ascii({ N, out, wallV, wallH, seat, blocked }) {
  let s = '';
  for (let r = 0; r <= N; r++) {
    for (let c = 0; c < N; c++) s += '+' + (wallH[r * N + c] ? '--' : '  ');
    s += '+\n'; if (r === N) break;
    for (let c = 0; c <= N; c++) { s += wallV[r * (N + 1) + c] ? '|' : ' '; if (c < N) { const i = r * N + c; s += out[i] ? '  ' : blocked[i] ? '##' : seat[i] ? 'o ' : '. '; } }
    s += '\n';
  }
  return s;
}
