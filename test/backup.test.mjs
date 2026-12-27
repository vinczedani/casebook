import test from 'node:test';
import assert from 'node:assert/strict';
import { pack, unpack, newer } from '../js/backup.js';
import { createGame, newCase } from '../js/game.js';
import { CASE } from './page.mjs';

const picture = (n) => new Blob([Uint8Array.from({ length: 20_000 }, (_, i) => (i * n) % 256)], { type: 'image/jpeg' });
function full() {
  const quad = { cols: 6, rows: 6, p: new Array(14).fill(1.5), score: 0.6 };
  const c = newCase({ plan: structuredClone(CASE), board: picture(3), photo: picture(5), grids: { scene: quad, plan: quad } }, 'Árvíztűrő <b>');
  c.clues = [picture(7), picture(11)];
  const game = createGame(c, () => {});
  game.place('p0', 0);
  game.note('p1', 3);
  game.toggleCross(4);
  game.startTrial();
  c.people[1].spot = { page: 1, x: 0.5, y: 0.25 };
  c.people[1].avatar = 'data:image/jpeg;base64,AAAA';
  return c;
}
const bytes = async (b) => [b.type, Buffer.from(await b.arrayBuffer()).toString('base64')];

test('a backup brings back everything', async () => {
  const c = full();
  const [back] = await unpack(await pack([c]));
  for (const k of ['board', 'photo']) assert.deepEqual(await bytes(back[k]), await bytes(c[k]));
  assert.deepEqual(await bytes(back.clues[1]), await bytes(c.clues[1]));
  const plain = ({ board, photo, clues, ...rest }) => rest;
  assert.deepEqual(plain(back), plain(c));
});

test('backups from the first versions, and cases without a photo, still work', async () => {
  const c = full();
  delete c.photo;
  delete c.grids;
  const file = JSON.parse(await pack([c]));
  file.app = 'murdoku';
  const { cols, rows, ...plan } = file.cases[0].plan;
  Object.assign(file.cases[0], { N: 6, plan: { N: 6, ...plan } });
  assert.equal((await unpack(JSON.stringify(file))).length, 1);
});

test('other files are refused', async () => {
  for (const text of ['', 'hello', '{}', 'null', '[]', '{"app":"other","cases":[]}', '{"app":"casebook"}']) {
    await assert.rejects(unpack(text), { message: 'Not a backup from this app' }, text);
  }
});

test('damaged or tampered cases are refused', async () => {
  const good = await pack([full()]);
  const breaks = {
    'size': (c) => { c.plan.cols = 99; },
    'missing plan': (c) => { delete c.plan; },
    'short plan': (c) => { c.plan.blocked.pop(); },
    'missing people': (c) => { c.people.pop(); },
    'markup in a colour': (c) => { c.people[0].color = '"/><script>'; },
    'remote face': (c) => { c.people[0].avatar = 'https://example.com/x.png'; },
    'not a picture': (c) => { c.board = 'data:text/html;base64,AAAA'; },
    'cut off picture': (c) => { c.clues[0] = c.clues[0].slice(0, 10); },
    'nobody we know': (c) => { c.marks.placed.zz = 1; },
    'off the board': (c) => { c.marks.placed.p0 = 36; },
    'broken undo': (c) => { c.undo.push('{'); },
    'unknown page': (c) => { c.people[1].spot.page = 2; },
    'no time': (c) => { c.updated = null; },
    'not a case': (c) => { for (const k of Object.keys(c)) delete c[k]; },
  };
  for (const [name, spoil] of Object.entries(breaks)) {
    const file = JSON.parse(good);
    spoil(file.cases[0]);
    await assert.rejects(unpack(JSON.stringify(file)), { message: 'Backup is damaged' }, name);
  }
});

test('an old backup never overwrites newer progress', () => {
  const mine = [{ id: 'a', updated: 10 }, { id: 'b', updated: 10 }];
  const file = [{ id: 'a', updated: 9 }, { id: 'b', updated: 11 }, { id: 'c', updated: 1 }];
  assert.deepEqual(newer(file, mine).map((c) => c.id), ['b', 'c']);
});
