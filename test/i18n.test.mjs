import test from 'node:test';
import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { hu, t, explain, Problem } from '../js/i18n.js';
import { settings } from '../js/settings.js';

const dir = new URL('../js/', import.meta.url);
const literal = (re) => new RegExp(re.replace('TEXT', "'((?:[^'\\\\]|\\\\.)*)'"), 'g');
const used = new Set(), loose = [];
for (const f of readdirSync(dir).filter((f) => f !== 'i18n.js')) {
  const src = readFileSync(new URL(f, dir), 'utf8').replace(/^\s*\/\/.*$/gm, '');
  for (const re of ['\\bt\\(TEXT', '\\bnew Problem\\(TEXT']) for (const m of src.matchAll(literal(re))) used.add(m[1].replace(/\\'/g, "'"));
  const rest = src.replace(literal('\\b(?:t|new Problem)\\(TEXT'), '');
  for (const m of rest.matchAll(/'([A-Z][a-z]+(?: [^']*)?)'/g)) loose.push(m[1]);
}
used.add('Something went wrong. Please try again.');
const values = (s) => [...new Set(s.match(/\{\w+\}/g))].sort();

test('every text has Hungarian with the same values', () => {
  for (const k of used) {
    assert.ok(hu[k], 'No Hungarian for: ' + k);
    assert.deepEqual(values(hu[k]), values(k), k);
  }
  assert.deepEqual(Object.keys(hu).filter((k) => !used.has(k)), [], 'translated but unused');
});

test('no English is shown without going through t()', () => {
  const allowed = ['Escape', 'Choose a language'];
  assert.deepEqual(loose.filter((s) => !allowed.includes(s)), []);
});

test('errors the player sees are in their language', () => {
  settings.lang = 'hu';
  assert.equal(t('Case {n}', { n: 3 }), '3. ügy');
  assert.equal(explain(new Problem('Backup is damaged')), 'A mentés sérült');
  assert.equal(explain(new TypeError('x is undefined')), 'Valami hiba történt. Próbáld újra.');
  settings.lang = 'en';
  assert.equal(explain(new Problem('Backup is damaged')), 'Backup is damaged');
});
