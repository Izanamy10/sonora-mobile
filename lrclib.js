// Paroles cherchées en ligne par le téléphone, dans la base gratuite LRCLIB : mêmes règles que Sonora sur PC.
// Seuls le titre et l'artiste du morceau sont envoyés ; aucun compte, aucune clé.
const API = 'https://lrclib.net/api/search?';
const DECOR = /[([{【][^)\]}】]*\b(official|officiel|officielle|lyrics?|paroles|audio|video|vidéo|clip|hd|hq|4k|visuali[sz]er|remaster(ed)?|explicit|full album|m\/?v|color coded)\b[^)\]}】]*[)\]}】]/gi;
const VERSIONS = /\b(remix|live|acoustic|acoustique|sped ?up|slowed|reverb|nightcore|cover|karaoke|instrumental|8d|mashup|edit)\b/i;

function cleanName(s) {
  return String(s || '')
    .replace(DECOR, ' ')
    .replace(/\s*[|｜].*$/, '')
    .replace(/\b(official (music )?video|official audio|official lyric video|lyric video|lyrics video|clip officiel|lyrics|paroles)\b/gi, ' ')
    .replace(/#\S+/g, ' ')
    .replace(/["“”«»]/g, ' ')
    .replace(/\s{2,}/g, ' ')
    .replace(/^[\s\-–—:]+|[\s\-–—:]+$/g, '')
    .trim();
}
const cleanArtist = (a) => String(a || '').replace(/ - Topic$/i, '').replace(/VEVO$/i, '').replace(/\bofficial\b/gi, '').trim();
const stripFeat = (s) => s.replace(/\s*[([]?\b(feat|ft)\b\.?\s+[^)\]]*[)\]]?/i, '').trim();
const stripParens = (s) => s.replace(/\s*[([{【][^)\]}】]*[)\]}】]/g, '').trim();
const words = (s) => (String(s || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/['’]/g, '').match(/[a-z0-9\u0400-\u04ff\u3040-\u30ff\u4e00-\u9fff]+/g) || []);
const share = (a, b) => { const B = new Set(b); return a.length ? a.filter((w) => B.has(w)).length / a.length : 0; };

/** Toutes les lectures possibles « artiste / titre » d'un morceau dont le nom vient souvent de YouTube. */
function candidates(track) {
  const title = cleanName(track.title);
  const artist = cleanArtist(track.artist);
  const unknown = !artist || /^artiste inconnu$/i.test(artist);
  const out = [];
  const add = (a, t) => {
    t = stripFeat(t); a = stripFeat(a || '');
    for (const tt of [t, stripParens(t)]) {
      if (tt && !out.some((x) => x.artist.toLowerCase() === a.toLowerCase() && x.title.toLowerCase() === tt.toLowerCase())) out.push({ artist: a, title: tt });
    }
  };
  const parts = title.split(/\s+[-–—]\s+/).filter(Boolean);
  if (parts.length >= 2) {
    add(parts[0], parts.slice(1).join(' - '));
    add(parts[parts.length - 1], parts.slice(0, -1).join(' - '));
  }
  if (!unknown) add(artist, parts.length >= 2 && share(words(artist), words(parts[0])) > 0.5 ? parts.slice(1).join(' - ') : title);
  if (parts.length < 2) add('', title);
  return out.slice(0, 6);
}

/** Le résultat de la base correspond-il bien à ce morceau ? Note de 0 (non) à 1. */
function score(result, cand, track) {
  const rArtist = words(result.artistName);
  let rTitle = stripFeat(cleanName(result.trackName));
  const dash = rTitle.split(/\s*[:\-–—]\s+/);
  if (dash.length >= 2 && share(words(dash[0]), rArtist) > 0.6) rTitle = dash.slice(1).join(' ');
  const a = words(cand.title), b = words(stripParens(rTitle) || rTitle);
  const full = words(rTitle);
  const title = Math.max(Math.min(share(a, b), share(b, a)), Math.min(share(a, full), share(full, a)));
  if (title < 0.75) return 0;
  const known = words(`${track.title} ${track.artist}`);
  const artist = cand.artist ? Math.max(share(words(cand.artist), rArtist), share(rArtist, words(cand.artist))) : share(rArtist, known);
  if (artist < 0.5) return 0;
  return (title + artist) / 2;
}

/** Seconde de la dernière ligne chantée d'un texte au format LRC. */
function lastSung(lrc) {
  let end = 0;
  for (const m of String(lrc || '').matchAll(/\[(\d+):(\d+(?:\.\d+)?)\][ \t]*[^\s[]/g)) end = Math.max(end, Number(m[1]) * 60 + Number(m[2]));
  return end;
}
/** La base contient des versions tronquées : on écarte celles qui s'arrêtent bien avant les autres. */
function complete(found) {
  const ends = found.map((f) => lastSung(f.r.syncedLyrics)).sort((a, b) => a - b);
  const usual = ends[Math.floor(ends.length * 0.75)]; // là où s'arrêtent les versions les plus complètes
  return found.filter((f) => lastSung(f.r.syncedLyrics) >= usual - 20);
}

async function ask(params) {
  const stop = new AbortController();
  const timer = setTimeout(() => stop.abort(), 15000);
  try {
    const r = await fetch(API + new URLSearchParams(params), { signal: stop.signal, referrerPolicy: 'no-referrer' });
    if (r.status === 404) return [];
    if (!r.ok) throw new Error(`base de paroles indisponible (${r.status})`);
    const d = await r.json();
    return Array.isArray(d) ? d : [];
  } finally { clearTimeout(timer); }
}

/** Paroles d'un morceau, ou null si la base ne l'a pas. Lève une erreur sans connexion. */
export async function findLyrics(track) {
  const found = [];
  for (const c of candidates(track)) {
    for (const r of await ask(c.artist ? { track_name: c.title, artist_name: c.artist } : { q: c.title })) {
      const s = score(r, c, track);
      if (s && (r.syncedLyrics || r.plainLyrics || r.instrumental)) found.push({ r, s });
    }
    if (found.some((f) => f.r.syncedLyrics && (!track.duration || Math.abs(f.r.duration - track.duration) <= 6))) break;
  }
  if (!found.length) return null;
  const text = (v) => String(v || '').slice(0, 100000);
  const diff = (f) => (track.duration ? Math.abs(f.r.duration - track.duration) : 0);
  const synced = found.filter((f) => f.r.syncedLyrics).sort((a, b) => diff(a) - diff(b) || b.s - a.s);
  // une autre version (remix, live, durée trop différente) : le texte peut servir, pas son minutage
  const version = String(track.title).match(VERSIONS);
  const sameVersion = (f) => !version || new RegExp(version[0], 'i').test(f.r.trackName);
  const fits = (f) => diff(f) <= 12 && sameVersion(f);
  const best = complete(synced.filter(fits))[0] || synced[0];
  if (best && fits(best)) return { synced: text(best.r.syncedLyrics), plain: text(best.r.plainLyrics), source: 'lrclib', offset: 0 };
  const any = (best || found.sort((a, b) => b.s - a.s)[0]).r;
  if (any.instrumental && !any.plainLyrics) return { synced: '', plain: '', instrumental: true, source: 'lrclib', offset: 0 };
  const plain = any.plainLyrics || String(any.syncedLyrics || '').replace(/^\[[^\]]*\] ?/gm, '');
  return { synced: '', plain: text(plain), source: 'lrclib', otherVersion: true, offset: 0 };
}
