// Backup files: JSON with the pictures inside. A file may come from anywhere,
// so everything the app later relies on is checked before it is let in.
import { Problem } from './i18n.js';
import { upgrade } from './game.js';
import { headcount, MIN_N, MAX_N } from './rules.js';

async function toURL(blob) {
  const a = new Uint8Array(await blob.arrayBuffer());
  let s = '';
  for (let i = 0; i < a.length; i += 8192) s += String.fromCharCode(...a.subarray(i, i + 8192));
  return `data:${blob.type};base64,${btoa(s)}`;
}

const PICTURE = /^data:(image\/(?:jpeg|png|webp));base64,([A-Za-z0-9+/=]+)$/;
function fromURL(url) {
  const [, type, body] = PICTURE.exec(url);
  return new Blob([Uint8Array.from(atob(body), (ch) => ch.charCodeAt(0))], { type });
}

export async function pack(cases) {
  const out = [];
  for (const c of cases) {
    out.push({ ...c, board: await toURL(c.board), clues: await Promise.all(c.clues.map(toURL)), ...(c.photo && { photo: await toURL(c.photo) }) });
  }
  return JSON.stringify({ app: 'casebook', version: 1, cases: out });
}

const text = (v, max) => typeof v === 'string' && v.length <= max;
const list = (v, n, ok) => Array.isArray(v) && (n < 0 || v.length === n) && v.every(ok);
const flag = (v) => typeof v === 'boolean';
const dict = (v) => !!v && typeof v === 'object' && !Array.isArray(v);

function validCase(c) {
  const { plan } = c, { cols, rows } = plan, cells = cols * rows;
  const sized = (o) => [o.cols, o.rows].every((n) => Number.isInteger(n) && n >= MIN_N && n <= MAX_N);
  if (!sized(plan) || !text(c.id, 100) || !text(c.title, 200)) return false;
  if (![c.created, c.updated, c.elapsed].every(Number.isFinite)) return false;

  const planOk = ['out', 'blocked', 'seat'].every((k) => list(plan[k], cells, flag)) && list(plan.wallV, rows * (cols + 1), flag) && list(plan.wallH, cols * (rows + 1), flag);
  const picture = (v) => typeof v === 'string' && PICTURE.test(v);
  const picturesOk = picture(c.board) && list(c.clues, -1, picture) && (!c.photo || picture(c.photo));

  const fraction = (v) => v >= 0 && v <= 1;
  const spotOk = (s) => !s || (Number.isInteger(s.page) && s.page >= 0 && s.page < c.clues.length && fraction(s.x) && fraction(s.y));
  const peopleOk = list(c.people, headcount(plan), (p) => text(p.id, 20) && text(p.letter, 8) && text(p.name, 100) && /^#[0-9a-f]{6}$/i.test(p.color) && (!p.avatar || picture(p.avatar)) && spotOk(p.spot));
  if (!planOk || !picturesOk || !peopleOk) return false;

  const ids = new Set(c.people.map((p) => p.id));
  const cell = (i) => Number.isInteger(+i) && +i >= 0 && +i < cells;
  const marksOk = (m) => [m.placed, m.notes, m.x].every(dict)
    && Object.entries(m.placed).every(([id, i]) => ids.has(id) && Number.isInteger(i) && cell(i))
    && Object.entries(m.notes).every(([i, who]) => cell(i) && list(who, -1, (id) => ids.has(id)))
    && Object.keys(m.x).every(cell);
  const saved = (s) => typeof s === 'string' && marksOk(JSON.parse(s));
  const quad = (g) => sized(g) && list(g.p, 14, Number.isFinite);
  return ids.size === c.people.length && marksOk(c.marks) && list(c.undo, -1, saved) && list(c.redo, -1, saved)
    && (c.trial === null || saved(c.trial)) && (c.solved === null || ids.has(c.solved.by))
    && (!c.photo || (quad(c.grids.scene) && (!c.grids.plan || quad(c.grids.plan))));
}

export function unpack(json) {
  let file;
  try { file = JSON.parse(json); } catch { /* not JSON at all */ }
  // 'murdoku' is what the app called itself in its first backups.
  if (!['casebook', 'murdoku'].includes(file?.app) || !Array.isArray(file.cases)) throw new Problem('Not a backup from this app');
  return file.cases.map((saved) => {
    let c, ok = false;
    try { c = upgrade(saved); ok = validCase(c); } catch { /* a part is missing */ }
    if (!ok) throw new Problem('Backup is damaged');
    return { ...c, board: fromURL(c.board), clues: c.clues.map(fromURL), ...(c.photo && { photo: fromURL(c.photo) }) };
  });
}

// An old backup never overwrites newer progress.
export function newer(incoming, mine) {
  const have = new Map(mine.map((c) => [c.id, c.updated]));
  return incoming.filter((c) => !(have.get(c.id) >= c.updated));
}
