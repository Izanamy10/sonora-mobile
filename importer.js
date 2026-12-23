// Import : fichiers audio choisis dans « Fichiers » (ou contenus dans un ZIP envoyé par Sonora PC).
import { readZip, entryBlob } from './zip.js';
import { readTags, makeCover, AUDIO_EXT, MIME, extOf } from './tags.js';
import { getAll, write } from './db.js';
import { hash53, uid } from './util.js';
import { detach } from './repair.js';

const JUNK = /(^|\/)(__MACOSX|\.DS_Store)(\/|$)|(^|\/)\._/;

/** Importe une liste de File. onProgress({done, total, name}). Ne lève pas d'erreur : le bilan est dans le résultat. */
export async function importFiles(files, onProgress = () => {}) {
  const res = { added: 0, dup: 0, failed: [], quota: false, lists: { fav: 0, playlists: 0 }, lyrics: 0 };
  const jobs = [], jsons = [];

  for (const f of files) {
    const ext = extOf(f.name);
    if (ext === 'zip' || f.type === 'application/zip' || f.type === 'application/x-zip-compressed') {
      try {
        for (const e of await readZip(f)) {
          if (e.name.endsWith('/') || JUNK.test(e.name)) continue;
          const nm = e.name.split(/[\\/]/).pop();
          const x = extOf(nm);
          if (AUDIO_EXT.has(x)) jobs.push({ name: nm, size: e.size, get: () => entryBlob(f, e, MIME[x]) });
          else if (x === 'json' && e.size < 5 * 1024 * 1024) jsons.push(async () => (await entryBlob(f, e)).text());
        }
      } catch (err) { res.failed.push({ name: f.name, error: err.message || 'ZIP illisible' }); }
    } else if (AUDIO_EXT.has(ext)) {
      jobs.push({ name: f.name, size: f.size, get: async () => f.slice(0, f.size, MIME[ext]) });
    } else if (ext === 'json' && f.size < 5 * 1024 * 1024) {
      jsons.push(() => f.text());
    } else {
      res.failed.push({ name: f.name, error: 'format non pris en charge' });
    }
  }

  const existing = new Set((await getAll('tracks')).map((t) => t.id));
  const base = Date.now();
  let done = 0;
  for (const j of jobs) {
    onProgress({ done, total: jobs.length, name: j.name });
    const id = 't' + hash53(`${j.name}|${j.size}`);
    if (existing.has(id)) { res.dup++; done++; continue; }
    try {
      const blob = await detach(await j.get()); // jamais une tranche de fichier : voir repair.js
      const tags = await readTags(blob, j.name);
      const cover = await makeCover(tags.picture);
      const rec = {
        id, title: tags.title, artist: tags.artist, album: tags.album, year: tags.year, track: tags.track,
        duration: tags.duration, fav: false, addedAt: base + done, srcName: j.name, size: blob.size, ext: extOf(j.name), cover: !!cover,
      };
      await write(['tracks', 'blobs', 'covers'], (tx) => {
        tx.objectStore('tracks').put(rec);
        tx.objectStore('blobs').put({ id, blob });
        if (cover) tx.objectStore('covers').put({ id, blob: cover });
      });
      existing.add(id);
      res.added++;
    } catch (err) {
      if (err && err.name === 'QuotaExceededError') { res.quota = true; res.failed.push({ name: j.name, error: 'plus assez de place' }); break; }
      res.failed.push({ name: j.name, error: (err && err.message) || 'fichier illisible' });
    }
    done++;
  }
  onProgress({ done, total: jobs.length, name: '' });

  for (const get of jsons) {
    try {
      const d = JSON.parse(await get());
      if (d && d.app === 'sonora' && d.kind === 'lists') {
        const r = await applyLists(d);
        res.lists.fav += r.fav; res.lists.playlists += r.playlists;
      } else if (d && d.app === 'sonora' && d.kind === 'lyrics') res.lyrics += await applyLyrics(d);
    } catch { /* JSON étranger : ignoré */ }
  }
  return res;
}

/** Range les paroles envoyées par Sonora PC sur les morceaux (rapprochement par nom de fichier). */
export async function applyLyrics(d) {
  const items = d.items && typeof d.items === 'object' ? d.items : {};
  const text = (v) => (typeof v === 'string' ? v.slice(0, 100000) : '');
  const touched = [];
  for (const t of await getAll('tracks')) {
    const l = Object.prototype.hasOwnProperty.call(items, t.srcName) ? items[t.srcName] : null;
    if (!l) continue;
    const rec = { synced: text(l.synced), plain: text(l.plain), source: text(l.source).slice(0, 20), offset: Number(l.offset) || 0 };
    if (!rec.synced && !rec.plain) continue;
    if (JSON.stringify(t.lyrics) === JSON.stringify(rec)) continue;
    t.lyrics = rec;
    touched.push(t);
  }
  if (touched.length) await write(['tracks'], (tx) => { for (const t of touched) tx.objectStore('tracks').put(t); });
  return touched.length;
}

/** Applique les favoris et playlists envoyés par Sonora PC (rapprochement par nom de fichier). */
export async function applyLists(d) {
  const tracks = await getAll('tracks');
  const byName = new Map(tracks.map((t) => [t.srcName, t]));
  const pls = await getAll('playlists');
  const touchedT = new Set(), touchedP = new Set();
  let fav = 0, created = 0;
  for (const n of Array.isArray(d.favorites) ? d.favorites : []) {
    const t = byName.get(n);
    if (t && !t.fav) { t.fav = true; touchedT.add(t); fav++; }
  }
  for (const src of Array.isArray(d.playlists) ? d.playlists : []) {
    const name = String(src.name || '').slice(0, 120).trim();
    const ids = (Array.isArray(src.items) ? src.items : []).map((n) => byName.get(n)).filter(Boolean).map((t) => t.id);
    if (!name || !ids.length) continue;
    let p = pls.find((x) => x.name === name);
    if (!p) { p = { id: uid(), name, ids: [], createdAt: Date.now() }; pls.push(p); created++; touchedP.add(p); }
    for (const id of ids) if (!p.ids.includes(id)) { p.ids.push(id); touchedP.add(p); }
  }
  if (touchedT.size || touchedP.size) {
    await write(['tracks', 'playlists'], (tx) => {
      for (const t of touchedT) tx.objectStore('tracks').put(t);
      for (const p of touchedP) tx.objectStore('playlists').put(p);
    });
  }
  return { fav, playlists: created };
}
