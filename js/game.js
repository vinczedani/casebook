// One case: what is saved, and every move the player can make. No DOM here.
import { headcount, sameSize } from './rules.js';

const UNDO_LIMIT = 300;
const COLORS = ['#c0392b', '#1f7a8c', '#b8650a', '#5b4bb5', '#2e7d46', '#a83279', '#3a5a9b', '#7a5c1e', '#0b7a75', '#8e3b46', '#5d6d1e', '#7b3fa0', '#a0522d'];

// The book names suspects alphabetically and gives the victim a V.
export function defaultPeople(count) {
  const letters = 'ABCDEFGHIJKLMNOPQRSTU';
  return Array.from({ length: count }, (_, i) =>
    i === count - 1
      ? { id: 'p' + i, letter: 'V', name: '', victim: true, color: '#1d1722' }
      : { id: 'p' + i, letter: letters[i], name: '', victim: false, color: COLORS[i % COLORS.length] });
}

export const emptyMarks = () => ({ placed: {}, notes: {}, x: {} });
const freshStart = (people) => ({ people, marks: emptyMarks(), undo: [], redo: [], trial: null, solved: null });

// scene = { plan, board, photo?, grids? }
export function newCase(scene, title, now = Date.now()) {
  return { id: crypto.randomUUID(), title, clues: [], elapsed: 0, created: now, updated: now, ...freshStart(defaultPeople(headcount(scene.plan))), ...scene };
}

// The same case with `fn` applied to each of its pictures.
export async function mapPictures(c, fn) {
  const [board, photo, ...clues] = await Promise.all([c.board, c.photo, ...c.clues].map((v) => v && fn(v)));
  return { ...c, board, clues, ...(photo && { photo }) };
}

// Boards used to be square, with one size N. Cases saved then still open.
export function upgrade({ N, ...c }) {
  if (N === undefined) return c;
  const sized = (o) => { if (!o) return o; const { N: n, ...rest } = o; return { cols: n, rows: n, ...rest }; };
  return { ...c, plan: sized(c.plan), ...(c.grids && { grids: { scene: sized(c.grids.scene), plan: sized(c.grids.plan) } }) };
}

// Marks only make sense on a board of the same size, the same way up.
export const startsOver = (c, plan, turns = 0) => turns % 4 !== 0 || !sameSize(c.plan, plan);

// Swap in a corrected scene, turned by `turns` quarters. Nobody stays on a
// square that turned out to be blocked.
export function withScene(c, scene, turns = 0, now = Date.now()) {
  if (startsOver(c, scene.plan, turns)) {
    const count = headcount(scene.plan);
    return { ...c, ...freshStart(c.people.length === count ? c.people : defaultPeople(count)), ...scene, updated: now };
  }
  const ok = (i) => !scene.plan.out[i] && !scene.plan.blocked[i];
  const keep = (o, at) => Object.fromEntries(Object.entries(o).filter(([k, v]) => ok(at(k, v))));
  const clean = ({ placed, notes, x }) => ({ placed: keep(placed, (_, i) => i), notes: keep(notes, (i) => i), x: keep(x, (i) => i) });
  // Undo, redo and a theory must not bring anyone back there either.
  const saved = (s) => JSON.stringify(clean(JSON.parse(s)));
  return { ...c, ...scene, marks: clean(c.marks), undo: c.undo.map(saved), redo: c.redo.map(saved), trial: c.trial && saved(c.trial), updated: now };
}

// Runs only while started; `elapsed` is in seconds.
export function stopwatch(elapsed, now = Date.now) {
  let since = 0;
  const read = () => elapsed + (since && (now() - since) / 1000);
  return {
    read,
    start() { since ||= now(); },
    pause() { elapsed = read(); since = 0; },
  };
}

// Moves on a case. `changed` runs after each one, to redraw and save.
export function createGame(c, changed) {
  const { people, plan } = c;
  const snapshot = () => JSON.stringify(c.marks);
  // Makes everything since `before` one move to undo. False if nothing changed.
  const record = (before) => {
    if (before === snapshot()) return false;
    c.undo.push(before);
    if (c.undo.length > UNDO_LIMIT) c.undo.shift();
    c.redo = [];
    return true;
  };
  const edit = (fn) => { const before = snapshot(); fn(c.marks); return record(before); };
  const commit = (fn) => { if (edit(fn)) changed(); };
  const step = (from, to) => {
    if (!c[from].length || c.solved) return;
    c[to].push(snapshot());
    c.marks = JSON.parse(c[from].pop());
    changed();
  };
  const usable = (i) => i >= 0 && !plan.out[i] && !plan.blocked[i];
  const personAt = (i) => people.find((p) => c.marks.placed[p.id] === i);
  const lift = (m, i) => { const p = personAt(i); if (p) delete m.placed[p.id]; };
  let stroke = null;

  return {
    case: c,
    usable,
    personAt,
    person: (id) => people.find((p) => p.id === id),
    notesAt: (i) => c.marks.notes[i] || [],

    // Puts someone on a square, or takes them off if they are already there.
    place: (id, i) => commit((m) => {
      if (m.placed[id] === i) { delete m.placed[id]; return; }
      lift(m, i);
      m.placed[id] = i;
      delete m.x[i];
    }),
    note: (id, i) => commit((m) => {
      const list = m.notes[i] || [];
      const next = list.includes(id) ? list.filter((x) => x !== id) : [...list, id];
      if (!next.length) { delete m.notes[i]; return; }
      m.notes[i] = next;
      delete m.x[i];
    }),
    toggleCross: (i) => commit((m) => {
      lift(m, i);
      if (m.x[i]) delete m.x[i]; else m.x[i] = 1;
    }),
    clear: (i) => commit((m) => { if (personAt(i)) lift(m, i); else delete m.notes[i]; }),

    // Dragging crosses over many squares is one move to undo. The first square
    // decides whether the stroke adds or removes crosses.
    startStroke(i) { stroke = { before: snapshot(), on: i < 0 || !c.marks.x[i] }; },
    paint(i) {
      if (!usable(i) || personAt(i) || !!c.marks.x[i] === stroke.on) return false;
      if (stroke.on) c.marks.x[i] = 1; else delete c.marks.x[i];
      return true;
    },
    endStroke() { if (stroke && record(stroke.before)) changed(); stroke = null; },

    undo: () => step('undo', 'redo'),
    redo: () => step('redo', 'undo'),

    startTrial() { c.trial = snapshot(); changed(); },
    endTrial(keep) {
      const before = JSON.parse(c.trial);
      c.trial = null;
      if (!keep) edit((m) => Object.assign(m, before));
      changed();
    },

    solve(id, at = Date.now()) { c.solved = { by: id, at }; changed(); },
    reopen() { c.solved = null; changed(); },
    clearAll() {
      c.solved = null;
      c.trial = null;
      edit((m) => Object.assign(m, emptyMarks()));
      changed();
    },
  };
}
