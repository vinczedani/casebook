import test from 'node:test';
import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { fingerprint, listed, stamped } from '../tools/stamp.mjs';
import { VERSION } from '../js/version.js';

const root = new URL('..', import.meta.url);

test('the offline copy holds every file of the app', () => {
  const files = ['index.html', 'manifest.webmanifest', ...['css', 'icons', 'js'].flatMap((d) => readdirSync(new URL(d, root)).filter((f) => !f.startsWith('.')).map((f) => `${d}/${f}`))];
  assert.deepEqual(listed().sort(), files.sort());
});

test('sw.js is stamped, so phones notice the new version', () => {
  assert.equal(stamped(), fingerprint(), 'Files changed: run `npm run stamp`');
});

test('the version shown in the app is the released one', () => {
  assert.equal(VERSION, JSON.parse(readFileSync(new URL('package.json', root))).version);
});
