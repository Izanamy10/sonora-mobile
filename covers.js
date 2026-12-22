import { get } from './db.js';

const cache = new Map(); // id -> Promise<string|null>

/** URL (blob:) de la pochette d'un morceau, ou null s'il n'en a pas. Mise en cache. */
export function coverUrl(id) {
  if (!cache.has(id)) {
    cache.set(id, get('covers', id).then((r) => (r ? URL.createObjectURL(r.blob) : null)).catch(() => null));
  }
  return cache.get(id);
}

export async function dropCover(id) {
  const p = cache.get(id);
  cache.delete(id);
  const u = p && await p;
  if (u) URL.revokeObjectURL(u);
}

export async function clearCovers() {
  for (const id of [...cache.keys()]) await dropCover(id);
}
