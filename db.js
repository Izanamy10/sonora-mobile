// Stockage hors ligne : IndexedDB (les fichiers audio sont des Blob).
const NAME = 'sonora-mobile';
const VERSION = 1;
let dbp = null;

export function db() {
  if (!dbp) {
    dbp = new Promise((resolve, reject) => {
      const r = indexedDB.open(NAME, VERSION);
      r.onupgradeneeded = () => {
        const d = r.result;
        d.createObjectStore('tracks', { keyPath: 'id' });    // fiches des morceaux (légères)
        d.createObjectStore('blobs', { keyPath: 'id' });     // fichiers audio
        d.createObjectStore('covers', { keyPath: 'id' });    // pochettes réduites
        d.createObjectStore('playlists', { keyPath: 'id' });
        d.createObjectStore('kv', { keyPath: 'k' });         // réglages, file d'attente…
      };
      r.onsuccess = () => resolve(r.result);
      r.onerror = () => reject(r.error);
      r.onblocked = () => reject(new Error('Base de données bloquée par un autre onglet.'));
    });
  }
  return dbp;
}

const req = (r) => new Promise((resolve, reject) => { r.onsuccess = () => resolve(r.result); r.onerror = () => reject(r.error); });

export async function getAll(store) { const d = await db(); return req(d.transaction(store).objectStore(store).getAll()); }
export async function get(store, key) { const d = await db(); return req(d.transaction(store).objectStore(store).get(key)); }

/** Exécute fn(tx) dans une transaction d'écriture et attend sa validation complète (durabilité). */
export async function write(stores, fn) {
  const d = await db();
  return new Promise((resolve, reject) => {
    const tx = d.transaction(stores, 'readwrite');
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
    tx.onabort = () => reject(tx.error || new Error('Écriture annulée'));
    try { fn(tx); } catch (e) { try { tx.abort(); } catch { /* */ } reject(e); }
  });
}

export const put = (store, value) => write([store], (tx) => tx.objectStore(store).put(value));
export const del = (store, key) => write([store], (tx) => tx.objectStore(store).delete(key));
export const kvGet = async (k, def = null) => { const r = await get('kv', k); return r ? r.v : def; };
export const kvSet = (k, v) => put('kv', { k, v });

export async function wipeAll() {
  const stores = ['tracks', 'blobs', 'covers', 'playlists'];
  await write(stores, (tx) => { for (const s of stores) tx.objectStore(s).clear(); });
}
