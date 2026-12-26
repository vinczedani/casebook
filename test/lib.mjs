// Reads a photo through ImageMagick.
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
