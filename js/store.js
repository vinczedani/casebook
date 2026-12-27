// Cases live in IndexedDB on this device. The database keeps the app's first
// name, so cases saved before it was renamed still open.
import { upgrade } from './game.js';

let opening = null;
function open() {
  return (opening ||= new Promise((ok, no) => {
    const r = indexedDB.open('murdoku', 1);
    r.onupgradeneeded = () => r.result.createObjectStore('cases', { keyPath: 'id' });
    r.onsuccess = () => {
      r.result.onclose = () => { opening = null; };
      ok(r.result);
    };
    r.onerror = () => { opening = null; no(r.error); };
  }));
}

async function attempt(mode, fn) {
  const db = await open();
  return new Promise((ok, no) => {
    const tx = db.transaction('cases', mode);
    const r = fn(tx.objectStore('cases'));
    tx.oncomplete = () => ok(r?.result);
    tx.onerror = tx.onabort = () => no(tx.error);
  });
}

// iOS drops the connection of apps left in the background, so a failure is
// tried once more on a new connection.
async function run(mode, fn) {
  try { return await attempt(mode, fn); } catch (e) {
    if (e?.name === 'QuotaExceededError') throw e;
    opening?.then((db) => db.close(), () => {});
    opening = null;
    return attempt(mode, fn);
  }
}

// Pictures are kept as plain bytes: WebKit cannot store blobs in private
// windows. Cases saved by earlier versions hold blobs, which still load.
const packed = new WeakMap(); // each picture is converted once, not on every save
async function toBytes(blob) {
  if (!packed.has(blob)) packed.set(blob, { type: blob.type, bytes: await blob.arrayBuffer() });
  return packed.get(blob);
}
function toBlob(v) {
  if (v instanceof Blob) return v;
  const blob = new Blob([v.bytes], { type: v.type });
  packed.set(blob, v);
  return blob;
}
const freeze = async (c) => ({ ...c, board: await toBytes(c.board), clues: await Promise.all(c.clues.map(toBytes)), ...(c.photo && { photo: await toBytes(c.photo) }) });
const thaw = (c) => ({ ...c, board: toBlob(c.board), clues: c.clues.map(toBlob), ...(c.photo && { photo: toBlob(c.photo) }) });

export const allCases = async () => (await run('readonly', (s) => s.getAll())).map((c) => upgrade(thaw(c)));
export const removeCase = (id) => run('readwrite', (s) => s.delete(id));
export const putCase = (c) => putCases([c]);
// All or nothing.
export async function putCases(list) {
  const rows = await Promise.all(list.map(freeze));
  await run('readwrite', (s) => { for (const c of rows) s.put(c); });
}

// Ask the browser not to evict our data. Installed apps are usually granted it.
export const persist = () => navigator.storage?.persist?.().catch(() => false);
