// Paroles : envoyées par Sonora PC avec les morceaux, affichées sur l'écran de lecture.
import { esc } from './util.js';

/** Découpe des paroles. Synchronisées (format LRC « [mm:ss.cc] texte ») ou simple texte. */
export function parseLyrics(l) {
  const synced = [];
  for (const row of String(l.synced || '').split(/\r?\n/)) {
    const times = [...row.matchAll(/\[(\d+):(\d+(?:\.\d+)?)\]/g)];
    if (!times.length) continue;
    const text = row.replace(/\[[^\]]*\]/g, '').trim();
    for (const m of times) synced.push({ t: Number(m[1]) * 60 + Number(m[2]), text });
  }
  if (synced.length) return { sync: true, lines: synced.sort((a, b) => a.t - b.t) };
  const plain = String(l.plain || '').trim();
  return { sync: false, lines: plain ? plain.split(/\r?\n/).map((text) => ({ t: null, text: text.trim() })) : [] };
}

/** Ce morceau a-t-il déjà quelque chose à montrer ? */
export const hasLyrics = (t) => !!(t && t.lyrics && (t.lyrics.synced || t.lyrics.plain || t.lyrics.instrumental));

// messages quand il n'y a pas (encore) de paroles : state vient de la recherche en ligne
const AGAIN = '<button class="pill" data-act="ly-search">Chercher en ligne</button>';
const EMPTY = {
  searching: '<p class="ly-none">Recherche des paroles…</p>',
  none: `<p class="ly-none">Pas de paroles trouvées en ligne.<br><small>Sur ton PC, dans Sonora, prépare les paroles (elles seront écrites à l’oreille), puis renvoie le morceau : il ne sera pas en double.</small><br>${AGAIN}</p>`,
  offline: `<p class="ly-none">Impossible de chercher les paroles.<br><small>Vérifie la connexion, puis réessaie.</small><br>${AGAIN}</p>`,
  off: `<p class="ly-none">Pas de paroles pour ce morceau.<br><small>La recherche en ligne est désactivée dans Réglages.</small><br>${AGAIN}</p>`,
};

/**
 * Panneau de paroles dans un conteneur défilant.
 * set(morceau, état) l'affiche ; tick(secondes) allume la ligne en cours ; lineTime(i) donne où reprendre la lecture.
 */
export function lyricsPanel(box) {
  let lines = [], sync = false, shift = 0, cur = -1, shown = null, held = 0;
  // quand on fait défiler à la main, on ne ramène pas la liste tout de suite sur la ligne en cours
  for (const ev of ['touchstart', 'touchmove', 'wheel']) box.addEventListener(ev, () => { held = Date.now() + 3500; }, { passive: true });
  return {
    set(track, state = 'none') {
      const l = track && track.lyrics;
      const key = track ? `${track.id}|${l ? (l.synced || l.plain || '').length : 0}|${l ? l.offset : 0}|${hasLyrics(track) ? '' : state}` : '';
      if (key === shown) return;
      shown = key; cur = -1; held = 0;
      ({ lines, sync } = l ? parseLyrics(l) : { lines: [], sync: false });
      shift = (l && Number(l.offset)) || 0;
      if (!lines.length) {
        box.innerHTML = l && l.instrumental ? '<p class="ly-none">Morceau instrumental : pas de paroles.</p>' : (EMPTY[state] || EMPTY.none);
      } else {
        const note = l.source === 'ear' ? 'Transcrites automatiquement : des mots peuvent être faux.' : l.otherVersion ? 'Paroles d’une autre version : elles ne défilent pas toutes seules.' : '';
        box.innerHTML = (note ? `<p class="ly-src">${note}</p>` : '')
          + lines.map((x, i) => `<p class="ly-l${sync ? ' sync' : ''}"${sync ? ` data-act="ly-line" data-i="${i}"` : ''}>${esc(x.text) || '♪'}</p>`).join('');
      }
      box.scrollTop = 0;
    },
    tick(time) {
      if (!sync) return;
      let idx = -1;
      for (let i = 0; i < lines.length; i++) { if (lines[i].t <= time - shift + 0.15) idx = i; else break; }
      if (idx === cur) return;
      cur = idx;
      const ps = box.querySelectorAll('.ly-l');
      ps.forEach((p, i) => { p.classList.toggle('on', i === idx); p.classList.toggle('past', i < idx); });
      const p = ps[idx];
      if (p && Date.now() > held) box.scrollTo({ top: box.scrollTop + p.getBoundingClientRect().top - box.getBoundingClientRect().top - (box.clientHeight - p.offsetHeight) / 2, behavior: 'smooth' });
    },
    lineTime(i) { held = 0; return lines[i] && lines[i].t != null ? Math.max(0, lines[i].t + shift) : null; },
  };
}
