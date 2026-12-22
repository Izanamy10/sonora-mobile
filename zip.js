// Lecture d'un fichier ZIP choisi par l'utilisateur (sans le charger en mémoire).
// Prend en charge « stocké » (envoi depuis Sonora PC) et « deflate » (ZIP créés ailleurs).
const u16 = (b, o) => b[o] | (b[o + 1] << 8);
const u32 = (b, o) => (b[o] | (b[o + 1] << 8) | (b[o + 2] << 16)) + b[o + 3] * 16777216;

function decodeName(bytes, utf8Flag) {
  try { return new TextDecoder('utf-8', { fatal: true }).decode(bytes); } catch { /* pas de l'UTF-8 */ }
  return new TextDecoder(utf8Flag ? 'utf-8' : 'windows-1252').decode(bytes);
}

export async function readZip(file) {
  const tailLen = Math.min(file.size, 65557);
  const tail = new Uint8Array(await file.slice(file.size - tailLen).arrayBuffer());
  let i = tail.length - 22;
  for (; i >= 0; i--) if (u32(tail, i) === 0x06054b50) break;
  if (i < 0) throw new Error('Ce fichier n’est pas un ZIP lisible.');
  const total = u16(tail, i + 10), cdSize = u32(tail, i + 12), cdOff = u32(tail, i + 16);
  if (cdSize === 0xFFFFFFFF || cdOff === 0xFFFFFFFF || total === 0xFFFF) throw new Error('ZIP trop volumineux (ZIP64) : envoie la musique en plusieurs fois.');
  const cd = new Uint8Array(await file.slice(cdOff, cdOff + cdSize).arrayBuffer());
  const entries = [];
  let p = 0;
  for (let n = 0; n < total && p + 46 <= cd.length; n++) {
    if (u32(cd, p) !== 0x02014b50) break;
    const flags = u16(cd, p + 8), method = u16(cd, p + 10);
    const csize = u32(cd, p + 20), size = u32(cd, p + 24);
    const nlen = u16(cd, p + 28), elen = u16(cd, p + 30), clen = u16(cd, p + 32);
    const lho = u32(cd, p + 42);
    const name = decodeName(cd.subarray(p + 46, p + 46 + nlen), !!(flags & 0x800));
    entries.push({ name, method, csize, size, lho, encrypted: !!(flags & 1) });
    p += 46 + nlen + elen + clen;
  }
  return entries;
}

/** Contenu d'une entrée sous forme de Blob (pour « stocké » : simple tranche du fichier, sans copie). */
export async function entryBlob(file, e, type = '') {
  if (e.encrypted) throw new Error('ZIP protégé par un mot de passe.');
  const lh = new Uint8Array(await file.slice(e.lho, e.lho + 30).arrayBuffer());
  if (u32(lh, 0) !== 0x04034b50) throw new Error('ZIP endommagé.');
  const start = e.lho + 30 + u16(lh, 26) + u16(lh, 28);
  const raw = file.slice(start, start + e.csize, type);
  if (e.method === 0) return raw;
  if (e.method === 8 && typeof DecompressionStream === 'function') {
    return new Response(raw.stream().pipeThrough(new DecompressionStream('deflate-raw'))).blob().then((b) => (type ? b.slice(0, b.size, type) : b));
  }
  throw new Error('Méthode de compression ZIP non prise en charge.');
}
