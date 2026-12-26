// The storage keys keep the app's first name, so cases saved before it was
// renamed still open.
// Everything lives in this browser: cases in IndexedDB, settings in localStorage.
let dbp;
function db() {
  return (dbp ||= new Promise((ok, no) => {
    const r = indexedDB.open('murdoku', 1);
    r.onupgradeneeded = () => r.result.createObjectStore('cases', { keyPath: 'id' });
    r.onsuccess = () => ok(r.result);
    r.onerror = () => { dbp = null; no(r.error); };
  }));
}
async function tx(mode, fn) {
  const d = await db();
  return new Promise((ok, no) => {
    const t = d.transaction('cases', mode);
    const r = fn(t.objectStore('cases'));
    t.oncomplete = () => ok(r.result);
    t.onerror = t.onabort = () => no(t.error);
  });
}
export const allCases = () => tx('readonly', (s) => s.getAll());
export const getCase = (id) => tx('readonly', (s) => s.get(id));
export const removeCase = (id) => tx('readwrite', (s) => s.delete(id));
export const putCase = (c) => tx('readwrite', (s) => s.put(c));

// Ask the browser not to evict our data. Installed apps are usually granted it.
export const persist = () => navigator.storage?.persist?.().catch(() => false);

const DEFAULTS = { view: 'scene', dim: true, nudge: false, timer: true, helped: false, lang: '' };
export const settings = (() => {
  let s;
  try { s = { ...DEFAULTS, ...JSON.parse(localStorage.getItem('murdoku') || '{}') }; } catch { s = { ...DEFAULTS }; }
  return s;
})();
export function saveSettings() {
  try { localStorage.setItem('murdoku', JSON.stringify(settings)); } catch { /* private mode */ }
}

const toURL = (blob) => new Promise((ok, no) => {
  const r = new FileReader();
  r.onload = () => ok(r.result);
  r.onerror = () => no(r.error);
  r.readAsDataURL(blob);
});
function fromURL(url) {
  const m = /^data:(image\/(?:jpeg|png|webp));base64,(.+)$/.exec(url);
  if (!m) throw new Error('Bad picture in backup');
  const bin = atob(m[2]);
  const a = new Uint8Array(bin.length);
  for (let i = 0; i < a.length; i++) a[i] = bin.charCodeAt(i);
  return new Blob([a], { type: m[1] });
}

export async function exportAll() {
  const cases = await allCases();
  const out = [];
  for (const c of cases) out.push({ ...c, board: await toURL(c.board), clues: await Promise.all(c.clues.map(toURL)), ...(c.photo && { photo: await toURL(c.photo) }) });
  return new Blob([JSON.stringify({ app: 'casebook', version: 1, cases: out })], { type: 'application/json' });
}

export async function importAll(file) {
  const j = JSON.parse(await file.text());
  if (!['casebook', 'murdoku'].includes(j.app) || !Array.isArray(j.cases)) throw new Error('Not a backup from this app');
  const ready = j.cases.map((c) => {
    if (typeof c.id !== 'string' || !(c.N >= 4 && c.N <= 14) || !c.plan || !Array.isArray(c.people)) throw new Error('Backup is damaged');
    return { ...c, board: fromURL(c.board), clues: c.clues.map(fromURL), ...(c.photo && { photo: fromURL(c.photo) }) };
  });
  // Never let an old backup overwrite newer progress.
  let added = 0;
  for (const c of ready) {
    const mine = await getCase(c.id);
    if (!mine || mine.updated < c.updated) { await putCase(c); added++; }
  }
  return added;
}
