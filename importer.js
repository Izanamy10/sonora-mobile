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
      else if (d && d.app === 'sonora' && d.kind === 'infos') await applyInfos(d);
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
    // traduction faite sur le PC : ligne d'origine -> ligne en français
    const fr = Object.entries(l.fr && typeof l.fr === 'object' ? l.fr : {}).filter(([, v]) => typeof v === 'string' && v).slice(0, 800).map(([k, v]) => [k.slice(0, 500), v.slice(0, 500)]);
    if (fr.length) rec.fr = Object.fromEntries(fr);
    if (JSON.stringify(t.lyrics) === JSON.stringify(rec)) continue;
    t.lyrics = rec;
    touched.push(t);
  }
  if (touched.length) await write(['tracks'], (tx) => { for (const t of touched) tx.objectStore('tracks').put(t); });
  return touched.length;
}

/** Titre, artiste, album… tels qu'ils sont affichés sur le PC (ses corrections ne sont pas écrites dans les fichiers). */
export async function applyInfos(d) {
  const items = d.items && typeof d.items === 'object' ? d.items : {};
  const text = (v) => String(v || '').slice(0, 300).trim();
  const touched = [];
  for (const t of await getAll('tracks')) {
    const i = Object.prototype.hasOwnProperty.call(items, t.srcName) ? items[t.srcName] : null;
    if (!i) continue;
    const next = {
      title: text(i.title) || t.title, artist: text(i.artist) || t.artist, album: text(i.album), year: Number(i.year) || t.year, track: Number(i.track) || t.track,
      addedAt: Number(i.added) || t.addedAt, pos: Number.isInteger(i.pos) ? i.pos : t.pos, // même ordre que sur le PC
    };
    if (Object.keys(next).every((k) => next[k] === t[k])) continue;
    touched.push(Object.assign(t, next));
  }
  if (touched.length) await write(['tracks'], (tx) => { for (const t of touched) tx.objectStore('tracks').put(t); });
  return touched.length;
}

/** Applique les favoris et playlists de Sonora PC (rapprochement par nom de fichier).
 *  Envoi « version 2 » : le téléphone suit le PC (ordre, noms, retraits, suppressions) sans toucher à ce qui a
 *  été créé ou ajouté sur le téléphone. Les champs `pc*` notent ce que le PC avait posé la fois précédente.
 *  Aucun morceau n'est jamais effacé ici. */
export async function applyLists(d) {
  const tracks = await getAll('tracks');
  const byName = new Map(tracks.map((t) => [t.srcName, t]));
  const pls = (await getAll('playlists')).sort((a, b) => a.createdAt - b.createdAt);
  const sync = d.version >= 2;
  const library = sync ? String(d.library || '') : '';
  const list = Array.isArray(d.playlists) ? d.playlists : [];
  const touchedT = new Set(), touchedP = new Set();
  let fav = 0, created = 0;

  const favNames = new Set(Array.isArray(d.favorites) ? d.favorites : []);
  for (const t of tracks) {
    if (favNames.has(t.srcName)) {
      if (!t.fav) { t.fav = true; fav++; touchedT.add(t); }
      if (sync && t.pcFav !== library) { t.pcFav = library; touchedT.add(t); }
    } else if (sync && library && t.pcFav === library) { // retiré des favoris sur ce PC
      t.fav = false; delete t.pcFav; touchedT.add(t);
    }
  }

  const matched = [], used = new Set();
  const base = Date.now();
  for (const src of list) {
    const name = String(src.name || '').slice(0, 120).trim();
    const pc = sync ? String(src.id || '') : '';
    const ids = [...new Set((Array.isArray(src.items) ? src.items : []).map((n) => byName.get(n)).filter(Boolean).map((t) => t.id))];
    if (!name) continue;
    let p = (pc && pls.find((x) => x.pc === pc)) || pls.find((x) => !used.has(x) && (!sync || !x.pc) && x.name === name);
    const before = p ? JSON.stringify(p) : '';
    if (!p) {
      if (!ids.length) continue; // aucun de ses morceaux n'est sur le téléphone
      p = { id: uid(), name, ids: [], createdAt: base + matched.length };
      pls.push(p); created++;
    }
    used.add(p);
    if (sync) {
      const had = new Set(p.pcIds || []);
      p.ids = [...ids, ...p.ids.filter((id) => !had.has(id) && !ids.includes(id))]; // ajouts faits ici : à la fin
      if (p.pcName === undefined || p.name === p.pcName) p.name = name; // renommée ici : on garde ce nom
      Object.assign(p, { pc, pcName: name, pcIds: ids, pcLib: library });
      matched.push(p);
    } else {
      for (const id of ids) if (!p.ids.includes(id)) p.ids.push(id);
    }
    if (JSON.stringify(p) !== before) touchedP.add(p);
  }

  // Même ordre que sur le PC, sans déplacer les playlists créées sur le téléphone.
  let last = 0;
  const slots = matched.map((p) => p.createdAt).sort((a, b) => a - b);
  matched.forEach((p, i) => {
    last = Math.max(slots[i], last + 1);
    if (p.createdAt !== last) { p.createdAt = last; touchedP.add(p); }
  });

  // Supprimées sur le PC : elles disparaissent, sauf si on les a complétées ou renommées ici.
  const gone = [];
  if (sync && library) {
    const known = new Set(list.map((s) => String(s.id || '')));
    for (const p of pls) {
      if (!p.pc || p.pcLib !== library || known.has(p.pc)) continue;
      const had = new Set(p.pcIds || []);
      if (p.name === p.pcName && p.ids.every((id) => had.has(id))) gone.push(p.id);
      else { delete p.pc; delete p.pcName; delete p.pcIds; delete p.pcLib; touchedP.add(p); }
    }
  }

  if (touchedT.size || touchedP.size || gone.length) {
    await write(['tracks', 'playlists'], (tx) => {
      for (const t of touchedT) tx.objectStore('tracks').put(t);
      for (const p of touchedP) tx.objectStore('playlists').put(p);
      for (const id of gone) tx.objectStore('playlists').delete(id);
    });
  }
  return { fav, playlists: created };
}
