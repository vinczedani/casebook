// Every text shown through t() needs Hungarian, with the same {values}, and no
// visible English may bypass t().
import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
globalThis.localStorage = { getItem: () => null, setItem() {} };
const { hu } = await import('../js/i18n.js');
const dir = new URL('../js/', import.meta.url);
const used = new Set(['Not a backup from this app', 'Backup is damaged']);
const loose = [];
for (const f of readdirSync(dir)) {
  if (['i18n.js', 'detect.js', 'worker.js', 'board.js', 'rules.js', 'store.js'].includes(f)) continue;
  const src = readFileSync(new URL(f, dir), 'utf8').replace(/^\s*\/\/.*$/gm, '');
  for (const m of src.matchAll(/\bt\('((?:[^'\\]|\\.)*)'/g)) used.add(m[1].replace(/\\'/g, "'"));
  for (const m of src.replace(/\bt\('(?:[^'\\]|\\.)*'/g, '').matchAll(/'([A-Z][a-z]+(?: [^']*)?)'/g)) loose.push(`${f}: ${m[1]}`);
}
const vars = (s) => (s.match(/\{\w+\}/g) || []).sort().join();
for (const k of used) { assert.ok(hu[k], 'No Hungarian for: ' + k); assert.deepEqual([...new Set(vars(hu[k]).split(','))], [...new Set(vars(k).split(','))], k); }
const english = loose.filter((x) => !/: (Escape|Choose a language)$/.test(x));
assert.deepEqual(english, [], 'Visible English outside t()');
const unused = Object.keys(hu).filter((k) => !used.has(k));
console.log(`i18n ok: ${used.size} texts; unused: ${unused.join(' | ') || 'none'}`);
