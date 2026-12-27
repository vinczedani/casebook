// Runs the detector on the book photos (kept out of git) and compares with the
// hand-checked readings. `npm run test:photos -- --update` rewrites them.
// Pages are independent, so they run in a few parallel processes.
import { readdirSync, readFileSync, writeFileSync, existsSync } from 'node:fs';
import { execFile } from 'node:child_process';
import { availableParallelism } from 'node:os';
import { fileURLToPath } from 'node:url';
import { load } from './lib.mjs';
import { ascii } from './ascii.mjs';
import { prepare, findGrids } from '../js/grid.js';
import { readPlan } from '../js/plan.js';

const self = fileURLToPath(import.meta.url);
const root = fileURLToPath(new URL('..', import.meta.url));
const file = root + 'test/golden.json';

if (process.argv[2] === '--one') {
  const img = load(root + process.argv[3], +process.argv[4]);
  const g = findGrids(prepare(img));
  const plan = g.plan ? ascii(readPlan(img, g.plan)) : 'no plan';
  process.stdout.write(JSON.stringify({ plan, sizes: [g.scene, g.plan].map((x) => x && `${x.cols}x${x.rows}`) }));
} else {
  const golden = existsSync(file) ? JSON.parse(readFileSync(file)) : {};
  const update = process.argv.includes('--update');
  const photos = readdirSync(root).filter((f) => /\.jpe?g$/i.test(f)).sort();
  const jobs = (update ? [1800] : [1800, 1600]).flatMap((size) => photos.map((f) => [f, size]));
  let bad = 0;
  const run = ([f, size]) => new Promise((done) => {
    execFile(process.execPath, [self, '--one', f, size], { maxBuffer: 1 << 24 }, (err, out) => {
      const got = err ? { plan: String(err), sizes: [0, 1] } : JSON.parse(out);
      if (update) golden[f] = got.plan;
      const ok = !err && got.plan === golden[f] && got.sizes[0] === got.sizes[1];
      if (!ok) { bad++; console.log(got.plan); }
      console.log(ok ? 'ok  ' : 'FAIL', size, f);
      done();
    });
  });
  const lane = async () => { while (jobs.length) await run(jobs.shift()); };
  await Promise.all(Array.from({ length: Math.min(4, availableParallelism()) }, lane));
  if (update) writeFileSync(file, JSON.stringify(golden, null, 1));
  process.exit(bad ? 1 : 0);
}
