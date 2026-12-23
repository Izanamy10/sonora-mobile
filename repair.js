// Réparation des morceaux importés depuis un ZIP par les versions 1.3.0 et antérieures.
// Safari (iPhone) enregistre le fichier d'origine EN ENTIER quand on lui confie un morceau découpé dedans :
// ces morceaux contiennent donc tout le ZIP (lecture impossible, ou durée fausse). On les en ressort.
import { readZip, entryBlob } from './zip.js';
import { readTags, MIME, extOf } from './tags.js';
import { get, getAll, write } from './db.js';

/** Copie en mémoire, indépendante du fichier d'origine : la seule qui s'enregistre correctement sur iPhone. */
export async function detach(blob, type = blob.type) {
  return new Blob([await blob.arrayBuffer()], { type });
}

/** true si ce qui est enregistré est un ZIP (aucun fichier audio ne commence ainsi). */
export async function isZip(blob) {
  const b = new Uint8Array(await blob.slice(0, 4).arrayBuffer());
  return b[0] === 0x50 && b[1] === 0x4B && b[2] === 3 && b[3] === 4;
}

/** Retrouve tout le ZIP : Safari annonce la taille du morceau, mais le contenu est celui du ZIP entier. */
async function openZip(blob) {
  const ways = [() => blob.slice(0, Number.MAX_SAFE_INTEGER), () => new Response(blob).blob()];
  for (const way of ways) {
    try { const zip = await way(); return { zip, entries: await readZip(zip) }; } catch { /* essai suivant */ }
  }
  return null;
}

const baseName = (n) => n.split(/[\\/]/).pop();

/**
 * Ressort le morceau « t » du ZIP enregistré à sa place.
 * Renvoie le bon fichier, ou null s'il ne s'y trouve pas. Lève une erreur si l'écriture échoue.
 */
export async function repairTrack(t, blob) {
  const z = await openZip(blob);
  if (!z) return null;
  const sameSize = z.entries.filter((e) => e.size === t.size);
  const e = sameSize.find((x) => baseName(x.name) === t.srcName) || (sameSize.length === 1 ? sameSize[0] : null);
  if (!e) return null;
  const audio = await detach(await entryBlob(z.zip, e), MIME[extOf(baseName(e.name))] || '');
  if (audio.size !== t.size) return null;
  const tags = await readTags(audio, baseName(e.name));
  const rec = (await get('tracks', t.id)) || t; // fiche à jour : favoris, paroles…
  if (tags.duration) { rec.duration = tags.duration; t.duration = tags.duration; }
  await write(['tracks', 'blobs'], (tx) => {
    tx.objectStore('tracks').put(rec);
    tx.objectStore('blobs').put({ id: t.id, blob: audio });
  });
  return audio;
}

/** Passe en revue toute la bibliothèque. onStart() est appelé si au moins un morceau est à réparer. */
export async function repairAll(onStart = () => {}) {
  const res = { fixed: 0, lost: 0, errors: 0 };
  let started = false;
  for (const t of await getAll('tracks')) {
    try {
      const rec = await get('blobs', t.id);
      if (!rec || !rec.blob || !(await isZip(rec.blob))) continue;
      if (!started) { started = true; onStart(); }
      if (await repairTrack(t, rec.blob)) res.fixed++; else res.lost++;
    } catch { res.errors++; }
  }
  return res;
}
