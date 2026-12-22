// Lecture des métadonnées (titre, artiste, album, durée, pochette) directement dans les fichiers.
// Formats : MP3 (ID3v2), M4A/MP4 (iTunes), FLAC (Vorbis + PICTURE), WAV (durée). Le reste : nom du fichier.

const u16be = (b, o) => (b[o] << 8) | b[o + 1];
const u32be = (b, o) => b[o] * 16777216 + (b[o + 1] << 16) + (b[o + 2] << 8) + b[o + 3];
const u32le = (b, o) => b[o] + (b[o + 1] << 8) + (b[o + 2] << 16) + b[o + 3] * 16777216;
const ascii = (b, o, n) => { let s = ''; for (let i = o; i < o + n && i < b.length; i++) s += String.fromCharCode(b[i]); return s; };
const utf8 = (b) => new TextDecoder('utf-8').decode(b);

async function rd(blob, start, len) {
  return new Uint8Array(await blob.slice(start, Math.min(blob.size, start + len)).arrayBuffer());
}

export function sniffImage(b) {
  if (b.length > 3 && b[0] === 0xFF && b[1] === 0xD8) return 'image/jpeg';
  if (b.length > 7 && b[0] === 0x89 && b[1] === 0x50 && b[2] === 0x4E && b[3] === 0x47) return 'image/png';
  if (b.length > 11 && ascii(b, 0, 4) === 'RIFF' && ascii(b, 8, 4) === 'WEBP') return 'image/webp';
  if (b.length > 5 && ascii(b, 0, 3) === 'GIF') return 'image/gif';
  return '';
}

// ------------------------------------------------------------------ ID3v2 (MP3)
function synchsafe(b, o) { return (b[o] << 21) | (b[o + 1] << 14) | (b[o + 2] << 7) | b[o + 3]; }

function removeUnsync(b) {
  const out = new Uint8Array(b.length);
  let n = 0;
  for (let i = 0; i < b.length; i++) {
    out[n++] = b[i];
    if (b[i] === 0xFF && i + 1 < b.length && b[i + 1] === 0x00) i++;
  }
  return out.subarray(0, n);
}

function decodeText(bytes) {
  if (!bytes.length) return '';
  const enc = bytes[0];
  let b = bytes.subarray(1);
  let s;
  if (enc === 1 || enc === 2) {
    let le = false;
    if (enc === 1) {
      if (b.length >= 2 && b[0] === 0xFF && b[1] === 0xFE) { le = true; b = b.subarray(2); }
      else if (b.length >= 2 && b[0] === 0xFE && b[1] === 0xFF) { b = b.subarray(2); }
      else le = true;
    }
    s = new TextDecoder(le ? 'utf-16le' : 'utf-16be').decode(b);
  } else if (enc === 3) s = utf8(b);
  else s = new TextDecoder('windows-1252').decode(b);
  return s.split('\0')[0].replace(/\uFEFF/g, '').trim();
}

function parseApic(d, v22) {
  const enc = d[0];
  let p = 1, mime = '';
  if (v22) { mime = ascii(d, 1, 3).toUpperCase() === 'PNG' ? 'image/png' : 'image/jpeg'; p = 4; }
  else { let e = p; while (e < d.length && d[e] !== 0) e++; mime = ascii(d, p, e - p); p = e + 1; }
  const type = d[p]; p++;
  if (enc === 1 || enc === 2) { while (p + 1 < d.length && !(d[p] === 0 && d[p + 1] === 0)) p += 2; p += 2; }
  else { while (p < d.length && d[p] !== 0) p++; p++; }
  const data = d.subarray(p);
  if (!data.length) return null;
  return { type, mime: sniffImage(data) || (/^image\//.test(mime) ? mime : 'image/jpeg'), data };
}

async function readId3(file) {
  const h = await rd(file, 0, 10);
  if (h.length < 10 || ascii(h, 0, 3) !== 'ID3') return null;
  const ver = h[3], flags = h[5];
  const size = synchsafe(h, 6);
  let buf = await rd(file, 10, size);
  if ((flags & 0x80) && ver < 4) buf = removeUnsync(buf);
  const out = { text: {}, pic: null, end: 10 + size + ((flags & 0x10) ? 10 : 0) };
  let p = 0;
  if (flags & 0x40) p += ver === 4 ? synchsafe(buf, 0) : u32be(buf, 0) + 4; // en-tête étendu
  const hdr = ver === 2 ? 6 : 10;
  let bestPic = -1;
  while (p + hdr <= buf.length) {
    let id, len, fl = 0;
    if (ver === 2) { id = ascii(buf, p, 3); len = (buf[p + 3] << 16) | (buf[p + 4] << 8) | buf[p + 5]; }
    else { id = ascii(buf, p, 4); len = ver === 4 ? synchsafe(buf, p + 4) : u32be(buf, p + 4); fl = u16be(buf, p + 8); }
    p += hdr;
    if (!/^[A-Z0-9]{3,4}$/.test(id) || len <= 0 || p + len > buf.length) break;
    let d = buf.subarray(p, p + len);
    p += len;
    if (ver === 4) {
      if (fl & 0x0001) d = d.subarray(4);        // data length indicator
      if (fl & 0x0002) d = removeUnsync(d);
      if (fl & 0x000C) continue;                 // compressé ou chiffré : ignoré
    } else if (ver === 3 && (fl & 0x00C0)) continue;
    if (id === 'APIC' || id === 'PIC') {
      const pic = parseApic(d, id === 'PIC');
      if (pic) { const score = pic.type === 3 ? 2 : pic.type === 0 ? 1 : 0; if (score > bestPic) { bestPic = score; out.pic = pic; } }
    } else if (id[0] === 'T' && id !== 'TXXX' && id !== 'TXX') {
      if (!(id in out.text)) out.text[id] = decodeText(d);
    }
  }
  return out;
}

const BR_V1 = [0, 32, 40, 48, 56, 64, 80, 96, 112, 128, 160, 192, 224, 256, 320, 0];
const BR_V2 = [0, 8, 16, 24, 32, 40, 48, 56, 64, 80, 96, 112, 128, 144, 160, 0];
const SR = { 3: [44100, 48000, 32000], 2: [22050, 24000, 16000], 0: [11025, 12000, 8000] };

/** Durée d'un MP3 : nombre d'images du en-tête Xing/Info/VBRI, sinon estimation par le débit constant. */
async function mp3Duration(file, start) {
  const b = await rd(file, start, 16384);
  for (let i = 0; i + 4 < b.length; i++) {
    if (b[i] !== 0xFF || (b[i + 1] & 0xE0) !== 0xE0) continue;
    const ver = (b[i + 1] >> 3) & 3, layer = (b[i + 1] >> 1) & 3;
    if (ver === 1 || layer !== 1) continue;
    const bri = (b[i + 2] >> 4) & 15, sri = (b[i + 2] >> 2) & 3;
    if (bri === 0 || bri === 15 || sri === 3) continue;
    const sr = SR[ver][sri];
    const mono = ((b[i + 3] >> 6) & 3) === 3;
    const xo = i + 4 + (ver === 3 ? (mono ? 17 : 32) : (mono ? 9 : 17));
    const tag = ascii(b, xo, 4);
    const spf = ver === 3 ? 1152 : 576;
    if ((tag === 'Xing' || tag === 'Info') && (b[xo + 7] & 1)) return (u32be(b, xo + 8) * spf) / sr;
    if (ascii(b, i + 36, 4) === 'VBRI') return (u32be(b, i + 36 + 14) * spf) / sr;
    const br = (ver === 3 ? BR_V1 : BR_V2)[bri] * 1000;
    return br ? ((file.size - (start + i)) * 8) / br : 0;
  }
  return 0;
}

async function mp3(file) {
  const t = await readId3(file);
  const out = { duration: 0 };
  if (t) {
    const x = t.text;
    out.title = x.TIT2 || x.TT2;
    out.artist = x.TPE1 || x.TP1 || x.TPE2 || x.TP2;
    out.album = x.TALB || x.TAL;
    out.year = parseInt(String(x.TDRC || x.TYER || x.TYE || '').slice(0, 4), 10) || 0;
    out.track = parseInt(String(x.TRCK || x.TRK || '').split('/')[0], 10) || 0;
    out.picture = t.pic;
  }
  try { out.duration = await mp3Duration(file, t ? t.end : 0); } catch { /* */ }
  return out;
}

// ------------------------------------------------------------------ MP4 / M4A
function* boxes(b, start = 0, end = b.length) {
  let p = start;
  while (p + 8 <= end) {
    let len = u32be(b, p), hdr = 8;
    const type = ascii(b, p + 4, 4);
    if (len === 1) { len = u32be(b, p + 8) * 4294967296 + u32be(b, p + 12); hdr = 16; }
    else if (len === 0) len = end - p;
    if (len < hdr || p + len > end) break;
    yield { type, start: p + hdr, end: p + len };
    p += len;
  }
}

function parseIlst(b, start, end, out) {
  for (const it of boxes(b, start, end)) {
    for (const d of boxes(b, it.start, it.end)) {
      if (d.type !== 'data') continue;
      const flags = u32be(b, d.start) & 0xFFFFFF;
      const payload = b.subarray(d.start + 8, d.end);
      switch (it.type) {
        case '\u00A9nam': out.title = utf8(payload); break;
        case '\u00A9ART': out.artist = utf8(payload); break;
        case 'aART': if (!out.albumArtist) out.albumArtist = utf8(payload); break;
        case '\u00A9alb': out.album = utf8(payload); break;
        case '\u00A9day': out.year = parseInt(utf8(payload).slice(0, 4), 10) || 0; break;
        case 'trkn': out.track = payload.length >= 4 ? u16be(payload, 2) : 0; break;
        case 'covr': if (!out.picture && payload.length) out.picture = { type: 3, mime: sniffImage(payload) || (flags === 14 ? 'image/png' : 'image/jpeg'), data: payload }; break;
        default: break;
      }
    }
  }
}

function parseMoov(b) {
  const out = { duration: 0 };
  for (const bx of boxes(b)) {
    if (bx.type === 'mvhd') {
      const v = b[bx.start];
      const ts = v === 1 ? u32be(b, bx.start + 20) : u32be(b, bx.start + 12);
      const dur = v === 1 ? u32be(b, bx.start + 24) * 4294967296 + u32be(b, bx.start + 28) : u32be(b, bx.start + 16);
      out.duration = ts ? dur / ts : 0;
    } else if (bx.type === 'udta' || bx.type === 'meta') {
      const walk = (s, e, depth) => {
        for (const c of boxes(b, s, e)) {
          if (c.type === 'ilst') parseIlst(b, c.start, c.end, out);
          else if (c.type === 'meta' && depth < 4) walk(c.start + 4, c.end, depth + 1);
          else if (c.type === 'udta' && depth < 4) walk(c.start, c.end, depth + 1);
        }
      };
      if (bx.type === 'meta') walk(bx.start + 4, bx.end, 1); else walk(bx.start, bx.end, 1);
    }
  }
  if (!out.artist && out.albumArtist) out.artist = out.albumArtist;
  return out;
}

async function mp4(file) {
  let pos = 0;
  while (pos + 8 <= file.size) {
    const h = await rd(file, pos, 16);
    let len = u32be(h, 0), hdr = 8;
    const type = ascii(h, 4, 4);
    if (len === 1) { len = u32be(h, 8) * 4294967296 + u32be(h, 12); hdr = 16; }
    else if (len === 0) len = file.size - pos;
    if (len < hdr) break;
    if (type === 'moov') {
      if (len > 96 * 1024 * 1024) break;
      return parseMoov(await rd(file, pos + hdr, len - hdr));
    }
    pos += len;
  }
  return { duration: 0 };
}

// ------------------------------------------------------------------ FLAC
async function flac(file) {
  const out = { duration: 0 };
  let pos = 4;
  for (let n = 0; n < 200 && pos + 4 <= file.size; n++) {
    const h = await rd(file, pos, 4);
    const last = (h[0] & 0x80) !== 0, type = h[0] & 0x7F;
    const len = (h[1] << 16) | (h[2] << 8) | h[3];
    const bodyAt = pos + 4;
    if (type === 0 && len >= 18) {
      const b = await rd(file, bodyAt, 18);
      const sr = (b[10] << 12) | (b[11] << 4) | (b[12] >> 4);
      const total = (b[13] & 0x0F) * 4294967296 + u32be(b, 14);
      out.duration = sr ? total / sr : 0;
    } else if (type === 4) {
      const b = await rd(file, bodyAt, len);
      let p = 4 + u32le(b, 0);
      const cnt = u32le(b, p); p += 4;
      for (let i = 0; i < cnt && p + 4 <= b.length; i++) {
        const l = u32le(b, p); p += 4;
        const kv = utf8(b.subarray(p, p + l)); p += l;
        const eq = kv.indexOf('=');
        if (eq < 0) continue;
        const k = kv.slice(0, eq).toUpperCase(), v = kv.slice(eq + 1).trim();
        if (k === 'TITLE' && !out.title) out.title = v;
        else if (k === 'ARTIST' && !out.artist) out.artist = v;
        else if (k === 'ALBUMARTIST' && !out.albumArtist) out.albumArtist = v;
        else if (k === 'ALBUM' && !out.album) out.album = v;
        else if ((k === 'DATE' || k === 'YEAR') && !out.year) out.year = parseInt(v.slice(0, 4), 10) || 0;
        else if ((k === 'TRACKNUMBER' || k === 'TRACK') && !out.track) out.track = parseInt(v, 10) || 0;
      }
    } else if (type === 6 && len < 32 * 1024 * 1024) {
      const b = await rd(file, bodyAt, len);
      const ptype = u32be(b, 0);
      let p = 4;
      const ml = u32be(b, p); p += 4 + ml;
      const dl = u32be(b, p); p += 4 + dl;
      p += 16;
      const dataLen = u32be(b, p); p += 4;
      const data = b.subarray(p, p + dataLen);
      if (data.length && (!out.picture || ptype === 3)) out.picture = { type: ptype, mime: sniffImage(data) || 'image/jpeg', data };
    }
    pos = bodyAt + len;
    if (last) break;
  }
  if (!out.artist && out.albumArtist) out.artist = out.albumArtist;
  return out;
}

// ------------------------------------------------------------------ WAV
async function wav(file) {
  const out = { duration: 0 };
  const head = await rd(file, 0, 4096);
  let p = 12, byteRate = 0;
  while (p + 8 <= head.length) {
    const id = ascii(head, p, 4), len = u32le(head, p + 4);
    if (id === 'fmt ') byteRate = u32le(head, p + 16);
    if (id === 'data') { const dl = Math.min(len, file.size - p - 8); out.duration = byteRate ? dl / byteRate : 0; break; }
    p += 8 + len + (len & 1);
  }
  return out;
}

// ------------------------------------------------------------------ nom de fichier → titre / artiste
export function fromFileName(name) {
  let base = String(name).replace(/\.[^.]+$/, '');
  base = base.replace(/\s*\[[A-Za-z0-9_-]{11}\]\s*$/, '').replace(/_/g, ' ').trim();
  const m = /^(.{1,80}?)\s+[-–—]\s+(.+)$/.exec(base);
  if (m) return { artist: m[1].trim(), title: m[2].trim() };
  return { artist: '', title: base || 'Sans titre' };
}

export const AUDIO_EXT = new Set(['mp3', 'm4a', 'aac', 'flac', 'wav', 'ogg', 'oga', 'opus', 'mp4', 'm4b', 'caf', 'aif', 'aiff']);
export const MIME = { mp3: 'audio/mpeg', m4a: 'audio/mp4', m4b: 'audio/mp4', mp4: 'audio/mp4', aac: 'audio/aac', flac: 'audio/flac', wav: 'audio/wav', ogg: 'audio/ogg', oga: 'audio/ogg', opus: 'audio/ogg', caf: 'audio/x-caf', aif: 'audio/aiff', aiff: 'audio/aiff' };
export const extOf = (name) => { const m = /\.([A-Za-z0-9]+)$/.exec(String(name)); return m ? m[1].toLowerCase() : ''; };

/** Lit les métadonnées d'un fichier audio. Ne lève jamais d'erreur : en cas de souci, on retombe sur le nom du fichier. */
export async function readTags(file, name) {
  const ext = extOf(name);
  let t = {};
  try {
    const head = await rd(file, 0, 12);
    if (ascii(head, 0, 3) === 'ID3' || (head[0] === 0xFF && (head[1] & 0xE0) === 0xE0)) t = await mp3(file);
    else if (ascii(head, 0, 4) === 'fLaC') t = await flac(file);
    else if (ascii(head, 4, 4) === 'ftyp') t = await mp4(file);
    else if (ascii(head, 0, 4) === 'RIFF' && ascii(head, 8, 4) === 'WAVE') t = await wav(file);
    else if (ext === 'mp3') t = await mp3(file);
  } catch { t = {}; }
  const fb = fromFileName(name);
  return {
    title: (t.title || '').trim() || fb.title,
    artist: (t.artist || '').trim() || fb.artist || 'Artiste inconnu',
    album: (t.album || '').trim(),
    year: t.year || 0,
    track: t.track || 0,
    duration: isFinite(t.duration) && t.duration > 0 ? t.duration : 0,
    picture: t.picture || null,
  };
}

/** Réduit une pochette (JPEG ≈ 420 px) pour économiser la place. Renvoie un Blob ou null. */
export async function makeCover(pic) {
  if (!pic || !pic.data || !pic.data.length) return null;
  const src = new Blob([pic.data], { type: pic.mime || 'image/jpeg' });
  try {
    const bmp = await createImageBitmap(src);
    const max = 420, sc = Math.min(1, max / Math.max(bmp.width, bmp.height));
    const w = Math.max(1, Math.round(bmp.width * sc)), h = Math.max(1, Math.round(bmp.height * sc));
    const c = document.createElement('canvas');
    c.width = w; c.height = h;
    c.getContext('2d').drawImage(bmp, 0, 0, w, h);
    if (bmp.close) bmp.close();
    const out = await new Promise((r) => c.toBlob(r, 'image/jpeg', 0.82));
    if (out && out.size) return out;
  } catch { /* image illisible : on garde l'originale si elle est petite */ }
  return src.size < 600 * 1024 ? src : null;
}
