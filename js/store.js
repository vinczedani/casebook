// Cases live in IndexedDB on this device. The database keeps the app's first
// name, so cases saved before it was renamed still open.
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

export const allCases = () => run('readonly', (s) => s.getAll());
export const removeCase = (id) => run('readwrite', (s) => s.delete(id));
export const putCase = (c) => putCases([c]);
// All or nothing.
export const putCases = (list) => run('readwrite', (s) => { for (const c of list) s.put(c); });

// Ask the browser not to evict our data. Installed apps are usually granted it.
export const persist = () => navigator.storage?.persist?.().catch(() => false);
