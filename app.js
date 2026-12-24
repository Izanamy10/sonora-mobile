import { $, $$, esc, fmtTime, fmtBytes, norm, uid, debounce, fallbackCover } from './util.js';
import { icon } from './icons.js';
import * as DB from './db.js';
import * as P from './player.js';
import { coverUrl, dropCover, clearCovers } from './covers.js';
import { importFiles } from './importer.js';
import { repairAll } from './repair.js';
import { initFx, setFx } from './fx.js';
import { lyricsPanel, hasLyrics } from './lyrics.js';
import { findLyrics } from './lrclib.js';
import { SKINS, applySkin, currentSkin } from './skins.js';
import * as Anim from './anim.js';
import { faqList } from './help.js';
import { startTour, offerTour, closeOffer } from './tour.js';

const VERSION = '1.5.0';
const ACCENTS = ['#00e5ff', '#ff2bd6', '#ff2a55', '#9d5cff', '#b6ff3c', '#ffb81c', '#3d7bff'];
// anciennes couleurs (1.0.x) -> équivalents néon ; le violet d'origine devient le cyan par défaut
const NEON_OF = { '#8b5cf6': '#00e5ff', '#06b6d4': '#00e5ff', '#ec4899': '#ff2bd6', '#ef4444': '#ff2a55', '#f59e0b': '#ffb81c', '#10b981': '#b6ff3c', '#22c55e': '#b6ff3c', '#3b82f6': '#3d7bff' };
const FX_LEVELS = [['full', 'Complets'], ['reduced', 'Réduits'], ['off', 'Aucun']];

const S = {
  tracks: new Map(), playlists: [],
  tab: 'songs', stack: [], tabY: {},
  filter: '', sort: 'recent',
  ids: [], src: null,
  seeking: false, npOpen: false, lyrOn: false, lyrWeb: true, lyrTr: true,
  faqQ: '', faqOpen: new Set(), // questions fréquentes : recherche en cours et réponses dépliées
};
const searching = new Set(); // morceaux dont on cherche les paroles
let shownView = '', shownTrack = null; // pour n'animer que les vrais changements
let lyr = null; // panneau de paroles de l'écran de lecture

const SORTS = {
  recent: ['Récents', (a, b) => b.addedAt - a.addedAt],
  title: ['Titre', (a, b) => a.title.localeCompare(b.title, 'fr', { sensitivity: 'base', numeric: true })],
  artist: ['Artiste', (a, b) => a.artist.localeCompare(b.artist, 'fr', { sensitivity: 'base' }) || a.album.localeCompare(b.album, 'fr') || (a.track || 0) - (b.track || 0)],
};

const tracksArr = () => [...S.tracks.values()];
const getTrack = (id) => S.tracks.get(id) || null;
const view = () => (S.stack.length ? S.stack[S.stack.length - 1] : { name: S.tab });

// ====================================================================== petits composants
function toast(msg, ms = 3200) {
  const root = $('#toasts');
  const el = document.createElement('div');
  el.className = 'toast';
  el.textContent = msg;
  root.appendChild(el);
  requestAnimationFrame(() => el.classList.add('in'));
  setTimeout(() => { el.classList.remove('in'); setTimeout(() => el.remove(), 250); }, ms);
  while (root.children.length > 3) root.firstChild.remove();
}

function openSheet(html, { locked = false } = {}) {
  const back = document.createElement('div');
  back.className = 'sheet-back';
  back.innerHTML = `<div class="sheet" role="dialog" aria-modal="true"><div class="grab"></div>${html}</div>`;
  $('#sheets').appendChild(back);
  requestAnimationFrame(() => back.classList.add('in'));
  const api = { el: back.firstElementChild, back, closed: false, onClose: null };
  api.close = (v) => { if (api.closed) return; api.closed = true; back.classList.remove('in'); setTimeout(() => back.remove(), 230); if (api.onClose) api.onClose(v); };
  if (!locked) back.addEventListener('click', (e) => { if (e.target === back) api.close(null); });
  return api;
}

/** Liste de choix en feuille du bas. items: [{label, icon, value, danger, sub}] → Promise(value | null). */
function choose(title, items) {
  return new Promise((resolve) => {
    const sh = openSheet(`${title ? `<h3>${esc(title)}</h3>` : ''}<div class="opts">${items.map((it, i) => it.sep ? '<div class="sep"></div>' : `<button class="opt ${it.danger ? 'danger' : ''}" data-i="${i}">${it.icon ? icon(it.icon, 20) : '<span class="ic0"></span>'}<span class="ol"><b>${esc(it.label)}</b>${it.sub ? `<small>${esc(it.sub)}</small>` : ''}</span></button>`).join('')}</div>`);
    sh.onClose = (v) => resolve(v === undefined ? null : v);
    sh.el.addEventListener('click', (e) => { const b = e.target.closest('.opt'); if (b) sh.close(items[Number(b.dataset.i)].value); });
  });
}

function askText(title, { value = '', ok = 'OK', placeholder = '' } = {}) {
  return new Promise((resolve) => {
    const sh = openSheet(`<h3>${esc(title)}</h3><input class="txt" id="ask" type="text" maxlength="120" value="${esc(value)}" placeholder="${esc(placeholder)}" autocomplete="off"><div class="btns"><button class="btn" data-v="">Annuler</button><button class="btn pri" data-v="1">${esc(ok)}</button></div>`);
    const inp = sh.el.querySelector('#ask');
    inp.focus(); inp.select();
    const done = () => sh.close(inp.value.trim() || null);
    sh.onClose = (v) => resolve(v === undefined ? null : v);
    sh.el.addEventListener('click', (e) => { const b = e.target.closest('[data-v]'); if (b) { if (b.dataset.v) done(); else sh.close(null); } });
    inp.addEventListener('keydown', (e) => { if (e.key === 'Enter') done(); });
  });
}

function confirmSheet(title, text, ok = 'Confirmer', danger = false) {
  return new Promise((resolve) => {
    const sh = openSheet(`<h3>${esc(title)}</h3><p class="sp">${text}</p><div class="btns"><button class="btn" data-v="">Annuler</button><button class="btn ${danger ? 'danger' : 'pri'}" data-v="1">${esc(ok)}</button></div>`);
    sh.onClose = (v) => resolve(v === true);
    sh.el.addEventListener('click', (e) => { const b = e.target.closest('[data-v]'); if (b) sh.close(!!b.dataset.v); });
  });
}

// ====================================================================== pochettes (chargées à la demande)
const io = new IntersectionObserver((entries) => {
  for (const e of entries) {
    if (!e.isIntersecting) continue;
    io.unobserve(e.target);
    const el = e.target;
    coverUrl(el.dataset.cv).then((u) => { if (u && el.isConnected) el.style.backgroundImage = `url('${u}')`; });
  }
}, { rootMargin: '400px' });
function observeCovers(root = document) { $$('[data-cv][data-has="1"]', root).forEach((el) => io.observe(el)); }
const cvHtml = (t, cls = 'cv') => `<div class="${cls}" data-cv="${esc(t.id)}" data-has="${t.cover ? 1 : 0}" style="${esc(fallbackCover(t))}"></div>`;

// ====================================================================== données
async function reloadAll() {
  const [ts, pls] = await Promise.all([DB.getAll('tracks'), DB.getAll('playlists')]);
  // ordre de base : celui de la bibliothèque du PC (les morceaux venus d'ailleurs à la suite) ; les tris égaux le gardent
  ts.sort((a, b) => (a.pos ?? 1e9) - (b.pos ?? 1e9) || a.addedAt - b.addedAt);
  S.tracks = new Map(ts.map((t) => [t.id, t]));
  S.playlists = pls.sort((a, b) => a.createdAt - b.createdAt);
}

const albumKey = (t) => `${norm(t.album || 'sans album')}|${norm(t.artist)}`;
function groupBy(list, keyFn, mk) {
  const m = new Map();
  for (const t of list) { const k = keyFn(t); let g = m.get(k); if (!g) { g = mk(t, k); m.set(k, g); } g.tracks.push(t); if (!g.cover && t.cover) g.cover = t; }
  return [...m.values()];
}
const albums = () => groupBy(tracksArr(), albumKey, (t, k) => ({ key: k, album: t.album || 'Sans album', artist: t.artist, tracks: [], cover: null }));
const artists = () => groupBy(tracksArr(), (t) => norm(t.artist), (t, k) => ({ key: k, artist: t.artist, tracks: [], cover: null }));
const byAlbumOrder = (a, b) => (a.track || 999) - (b.track || 999) || a.title.localeCompare(b.title, 'fr', { numeric: true });
const totalDur = (list) => list.reduce((a, t) => a + (t.duration || 0), 0);
const fmtLong = (s) => { s = Math.round(s); if (s < 60) return `${s} s`; const h = Math.floor(s / 3600), m = Math.floor((s % 3600) / 60); return h ? `${h} h ${String(m).padStart(2, '0')} min` : `${m} min`; };
const plural = (n, a, b) => `${n} ${n > 1 ? b : a}`;

// ====================================================================== liste de morceaux
function rowHtml(t, i) {
  const cur = P.currentId() === t.id;
  return `<div class="row ${cur ? 'playing' : ''}" data-act="play-row" data-i="${i}" data-id="${esc(t.id)}">${cvHtml(t)}<div class="rt"><b>${esc(t.title)}</b><span>${esc(t.artist)}${t.album ? ' · ' + esc(t.album) : ''}</span></div>${t.fav ? `<span class="fv">${icon('heart', 14)}</span>` : ''}<span class="du">${t.duration ? fmtTime(t.duration) : ''}</span><button class="mb" data-act="menu" data-id="${esc(t.id)}" aria-label="Options">${icon('more', 20)}</button></div>`;
}

function paintList() {
  const host = $('#list');
  if (!host || !S.src) return;
  const ids = S.src.ids();
  S.ids = ids;
  if (!ids.length) {
    host.innerHTML = `<p class="none">${S.filter ? 'Aucun résultat.' : (S.src.empty || 'Aucun morceau.')}</p>`;
    return;
  }
  host.innerHTML = ids.map((id, i) => rowHtml(getTrack(id), i)).join('');
  observeCovers(host);
}

function highlightPlaying() {
  const cur = P.currentId();
  $$('.row.playing').forEach((r) => r.classList.remove('playing'));
  if (cur) $$(`.row[data-id="${CSS.escape(cur)}"]`).forEach((r) => r.classList.add('playing'));
}

// ====================================================================== vues
const importBtn = `<button class="pill" data-act="import">${icon('plus', 16)} Importer</button>`;
const header = (title, right = '') => `<div class="hd"><h1>${esc(title)}</h1><div class="hr">${right}</div></div>`;
const subHeader = (label, right = '') => `<div class="hd sub"><button class="back" data-act="back">${icon('chevron', 18, 'flip')} ${esc(label)}</button><div class="hr">${right}</div></div>`;
const playBtns = `<div class="acts"><button class="pill pri" data-act="play-all">${icon('play', 15)} Lecture</button><button class="pill" data-act="shuffle-all">${icon('shuffle', 16)} Aléatoire</button></div>`;

function emptyHtml() {
  return `<div class="empty">${icon('music', 44)}<h2>Ta bibliothèque est vide</h2>
  <ol><li>Sur ton PC, ouvre <b>Sonora</b> puis <b>Envoyer au téléphone</b>.</li><li>Scanne le QR code avec l’appareil photo, coche tes morceaux et touche <b>Télécharger la sélection</b>.</li><li>Reviens ici et touche <b>Importer</b>, puis choisis le fichier ZIP reçu (dans <b>Téléchargements</b>).</li></ol>
  <button class="btn pri big" data-act="import">${icon('download', 18)} Importer des morceaux</button>
  <button class="link" data-act="import-all">Choisir parmi tous les fichiers</button></div>`;
}

function setSrc(ids, opts = {}) { S.src = { ids, ...opts }; }

const VIEWS = {
  songs() {
    if (!S.tracks.size) { S.src = null; return { html: header('Titres', importBtn) + emptyHtml() }; }
    setSrc(() => {
      const q = norm(S.filter).split(/\s+/).filter(Boolean);
      return tracksArr().filter((t) => !q.length || q.every((w) => norm(`${t.title} ${t.artist} ${t.album}`).includes(w))).sort(SORTS[S.sort][1]).map((t) => t.id);
    });
    return {
      html: header('Titres', importBtn) + `<div class="tools"><div class="srch">${icon('search', 16)}<input id="q" type="search" placeholder="Rechercher un titre, un artiste…" value="${esc(S.filter)}" autocomplete="off" autocapitalize="off" spellcheck="false" enterkeyhint="search"></div>
      <select id="sort" aria-label="Trier par">${Object.entries(SORTS).map(([k, v]) => `<option value="${k}" ${S.sort === k ? 'selected' : ''}>${v[0]}</option>`).join('')}</select></div>${playBtns}<div id="list"></div>`,
      after: paintList,
    };
  },

  albums() {
    S.src = null;
    if (!S.tracks.size) return { html: header('Albums') + emptyHtml() };
    const list = albums().sort((a, b) => a.album.localeCompare(b.album, 'fr', { sensitivity: 'base' }));
    return {
      html: header('Albums', importBtn) + `<div class="grid">${list.map((g) => `<button class="card" data-act="open-album" data-key="${esc(g.key)}">${cvHtml(g.cover || g.tracks[0], 'cv sq')}<b>${esc(g.album)}</b><span>${esc(g.artist)}</span></button>`).join('')}</div>`,
      after: () => observeCovers($('#scroller')),
    };
  },

  artists() {
    S.src = null;
    if (!S.tracks.size) return { html: header('Artistes') + emptyHtml() };
    const list = artists().sort((a, b) => a.artist.localeCompare(b.artist, 'fr', { sensitivity: 'base' }));
    return {
      html: header('Artistes', importBtn) + `<div class="plain">${list.map((g) => `<button class="row" data-act="open-artist" data-key="${esc(g.key)}">${cvHtml(g.cover || g.tracks[0], 'cv round')}<div class="rt"><b>${esc(g.artist)}</b><span>${plural(g.tracks.length, 'titre', 'titres')}</span></div>${icon('chevron', 18, 'dim')}</button>`).join('')}</div>`,
      after: () => observeCovers($('#scroller')),
    };
  },

  playlists() {
    S.src = null;
    const favN = tracksArr().filter((t) => t.fav).length;
    return {
      html: header('Playlists', `<button class="pill" data-act="pl-new">${icon('plus', 16)} Nouvelle</button>`) + `<div class="plain">
        <button class="row" data-act="open-fav"><div class="cv ico fav">${icon('heart', 22)}</div><div class="rt"><b>Favoris</b><span>${plural(favN, 'titre', 'titres')}</span></div>${icon('chevron', 18, 'dim')}</button>
        ${S.playlists.map((p) => { const n = p.ids.filter((id) => S.tracks.has(id)).length; return `<button class="row" data-act="open-pl" data-id="${esc(p.id)}"><div class="cv ico">${icon('playlist', 22)}</div><div class="rt"><b>${esc(p.name)}</b><span>${plural(n, 'titre', 'titres')}</span></div>${icon('chevron', 18, 'dim')}</button>`; }).join('')}
      </div>${S.playlists.length ? '' : '<p class="none">Aucune playlist pour l’instant.<br>Touche « Nouvelle » ou utilise ⋯ sur un morceau.</p>'}`,
    };
  },

  album(v) {
    const g = albums().find((x) => x.key === v.key);
    if (!g) return { html: subHeader('Albums') + '<p class="none">Album introuvable.</p>' };
    const list = [...g.tracks].sort(byAlbumOrder);
    setSrc(() => list.map((t) => t.id), { empty: '' });
    return {
      html: subHeader('Albums') + `<div class="det">${cvHtml(g.cover || list[0], 'cv big')}<h2>${esc(g.album)}</h2><p>${esc(g.artist)} · ${plural(list.length, 'titre', 'titres')}${totalDur(list) ? ' · ' + fmtLong(totalDur(list)) : ''}</p></div>${playBtns}<div id="list"></div>`,
      after: paintList,
    };
  },

  artist(v) {
    const g = artists().find((x) => x.key === v.key);
    if (!g) return { html: subHeader('Artistes') + '<p class="none">Artiste introuvable.</p>' };
    const list = [...g.tracks].sort((a, b) => (a.album || '~').localeCompare(b.album || '~', 'fr', { sensitivity: 'base' }) || (a.track || 0) - (b.track || 0));
    setSrc(() => list.map((t) => t.id));
    return {
      html: subHeader('Artistes') + `<div class="det">${cvHtml(g.cover || list[0], 'cv big round')}<h2>${esc(g.artist)}</h2><p>${plural(list.length, 'titre', 'titres')}${totalDur(list) ? ' · ' + fmtLong(totalDur(list)) : ''}</p></div>${playBtns}<div id="list"></div>`,
      after: paintList,
    };
  },

  fav() {
    setSrc(() => tracksArr().filter((t) => t.fav).map((t) => t.id), { empty: 'Touche ♥ sur un morceau pour le retrouver ici.' });
    return { html: subHeader('Playlists') + `<div class="det"><div class="cv big ico fav">${icon('heart', 44)}</div><h2>Favoris</h2></div>${playBtns}<div id="list"></div>`, after: paintList };
  },

  playlist(v) {
    const p = S.playlists.find((x) => x.id === v.id);
    if (!p) return { html: subHeader('Playlists') + '<p class="none">Playlist introuvable.</p>' };
    setSrc(() => p.ids.filter((id) => S.tracks.has(id)), { plId: p.id, empty: 'Playlist vide. Utilise ⋯ sur un morceau, puis « Ajouter à une playlist ».' });
    const n = p.ids.filter((id) => S.tracks.has(id)).length;
    return {
      html: subHeader('Playlists', `<button class="ico-b" data-act="pl-menu" data-id="${esc(p.id)}" aria-label="Options de la playlist">${icon('more', 22)}</button>`) + `<div class="det"><div class="cv big ico">${icon('playlist', 44)}</div><h2>${esc(p.name)}</h2><p>${plural(n, 'titre', 'titres')}</p></div>${playBtns}<div id="list"></div>`,
      after: paintList,
    };
  },

  settings() {
    S.src = null;
    const total = tracksArr().reduce((a, t) => a + (t.size || 0), 0);
    return {
      html: header('Réglages') + `
      <div class="card-set"><h3>Ajouter de la musique</h3>
        <button class="btn pri big" data-act="import">${icon('download', 18)} Importer des morceaux</button>
        <p class="sp">Choisis le fichier <b>ZIP</b> reçu depuis Sonora PC, ou directement des fichiers audio (MP3, M4A, FLAC, WAV…) dans l’app Fichiers.</p>
        <button class="link" data-act="import-all">Les fichiers sont grisés ? Choisir parmi tous les fichiers</button></div>
      <div class="card-set" id="help-card"><h3>Aide</h3><div class="help-btns">
        <button class="btn" data-act="tour-start">${icon('play', 15)} Revoir le tutoriel</button>
        <button class="btn" data-act="faq-open">${icon('search', 16)} Questions fréquentes</button></div></div>
      <div class="card-set"><h3>Mémoire</h3>
        <div class="kv"><span>Morceaux dans l’appli</span><b>${S.tracks.size}</b></div>
        <div class="kv"><span>Taille de la musique</span><b>${fmtBytes(total)}</b></div>
        <div class="kv"><span>Espace utilisé / disponible</span><b id="st-usage">…</b></div>
        <div class="kv"><span>Stockage protégé</span><b id="st-persist">…</b></div>
        <p class="sp">Les morceaux sont copiés dans la mémoire de l’appli : ils se lisent sans Wi-Fi ni PC. Garde aussi les originaux (iCloud Drive ou PC) : si tu supprimes l’icône Sonora de l’écran d’accueil, iOS efface ces copies.</p></div>
      <div class="card-set"><h3>Apparence</h3><div class="skins">${SKINS.map((k) => `<button class="skin ${currentSkin() === k.id ? 'on' : ''}" data-act="skin" data-v="${k.id}" aria-pressed="${currentSkin() === k.id}" style="--sbg:${k.bg};--sfg:${k.fg};--c1:${k.pal[0]};--c2:${k.pal[2]}"><i></i><b>${k.name}</b><small>${k.desc}</small></button>`).join('')}</div>
        ${currentSkin() === 'glitch' ? `<div class="fxr"><span>Couleur du Néon</span><div class="sw">${ACCENTS.map((c) => `<button class="swb ${document.documentElement.dataset.accent === c ? 'on' : ''}" style="background:${c}" data-act="accent" data-c="${c}" aria-label="Couleur ${c}"></button>`).join('')}</div></div>` : ''}
        <div class="fxr"><span>Effets visuels</span><div class="seg">${FX_LEVELS.map(([v, l]) => `<button class="${(document.documentElement.dataset.fx || 'full') === v ? 'on' : ''}" data-act="fx" data-v="${v}">${l}</button>`).join('')}</div>
        <p class="sp">${currentSkin() === 'glitch' ? 'Parasites, secousses et titres dédoublés.' : 'Les animations du style.'} « Réduits » ou « Aucun » économisent la batterie.</p></div></div>
      <div class="card-set"><h3>Paroles</h3><div class="seg">${[[1, 'Chercher en ligne'], [0, 'Non']].map(([v, l]) => `<button class="${S.lyrWeb === !!v ? 'on' : ''}" data-act="lyr-web" data-v="${v}">${l}</button>`).join('')}</div>
        <p class="sp">Quand tu ouvres les paroles d’un morceau qui n’en a pas, son titre et son artiste sont envoyés à un service de paroles en ligne.</p></div>
      <div class="card-set"><h3>Données</h3><button class="btn danger" data-act="wipe">${icon('trash', 16)} Supprimer toute la musique de l’appli</button></div>
      <div class="card-set"><h3>À propos</h3><div class="kv"><span>Sonora Mobile</span><b>${VERSION}</b></div>
        <button class="btn" data-act="check-update">${icon('refresh', 16)} Rechercher une mise à jour</button><p class="sp" id="upd"></p></div>`,
      after: fillStorage,
    };
  },

  faq() {
    S.src = null;
    return {
      html: subHeader('Réglages') + `<div class="faq">${header('Questions')}
        <div class="tools"><div class="srch">${icon('search', 16)}<input id="faq-q" type="search" placeholder="Paroles, playlist, ZIP…" value="${esc(S.faqQ)}" autocomplete="off" autocapitalize="off" spellcheck="false" enterkeyhint="search"></div></div>
        <div id="faq-list">${faqList(S.faqQ, S.faqOpen)}</div></div>`,
    };
  },
};

async function fillStorage() {
  const set = (id, v) => { const el = $(id); if (el) el.textContent = v; };
  try {
    const e = await navigator.storage.estimate();
    set('#st-usage', `${fmtBytes(e.usage || 0)} / ${fmtBytes(e.quota || 0)}`);
  } catch { set('#st-usage', 'inconnu'); }
  try { set('#st-persist', (await navigator.storage.persisted()) ? 'oui' : 'non (par défaut)'); } catch { set('#st-persist', 'inconnu'); }
}

// ====================================================================== rendu principal
function render() {
  const v = view();
  const fn = VIEWS[v.name] || VIEWS.songs;
  const out = fn(v);
  const sc = $('#scroller');
  sc.innerHTML = out.html;
  $$('#tabbar [data-tab]').forEach((b) => b.classList.toggle('on', b.dataset.tab === S.tab));
  if (out.after) out.after();
  observeCovers(sc);
  highlightPlaying();
  sc.scrollTop = !S.stack.length ? (S.tabY[S.tab] || 0) : (v.y || 0);
  const key = `${v.name}|${v.key || v.id || ''}`;
  if (key !== shownView) { shownView = key; Anim.page(); }
}
function rerender() { const sc = $('#scroller'); const y = sc.scrollTop; render(); sc.scrollTop = y; }

function goTab(tab) {
  const sc = $('#scroller');
  if (S.stack.length) S.stack[S.stack.length - 1].y = sc.scrollTop; else S.tabY[S.tab] = sc.scrollTop;
  if (tab === S.tab && !S.stack.length) { sc.scrollTo({ top: 0, behavior: 'smooth' }); return; }
  S.tab = tab; S.stack = [];
  render();
}
function push(entry) {
  const sc = $('#scroller');
  if (S.stack.length) S.stack[S.stack.length - 1].y = sc.scrollTop; else S.tabY[S.tab] = sc.scrollTop;
  S.stack.push(entry);
  render(); sc.scrollTop = 0;
}
function back() { if (S.stack.length) { S.stack.pop(); render(); } }

// ====================================================================== lecteur : mini + plein écran
function buildPlayerUi() {
  $('#mini').innerHTML = `<div class="mbar"><i id="mini-p"></i></div>${cvHtml({ id: '', cover: false, title: '' }, 'cv').replace('class="cv"', 'class="cv" id="mini-cv"')}<div class="rt" data-act="np-open"><b id="mini-t"></b><span id="mini-a"></span></div><button class="ico-b" data-act="toggle" id="mini-pp" aria-label="Lecture / pause">${icon('play', 24)}</button><button class="ico-b" data-act="next" aria-label="Suivant">${icon('next', 22)}</button>`;
  $('#np').innerHTML = `<div class="np-in">
    <button class="np-x" data-act="np-close" aria-label="Réduire">${icon('down', 26)}</button>
    <div class="np-stage"><div class="np-art" id="np-art"><div class="np-cv" id="np-cv"></div></div><div class="np-lyr" id="np-lyr"></div></div>
    <div class="np-meta"><div class="np-tt"><b id="np-t"></b><span id="np-a"></span></div><button class="ico-b" id="np-fav" data-act="fav-cur" aria-label="Favori">${icon('heart', 24)}</button></div>
    <input type="range" id="np-seek" min="0" max="1000" step="1" value="0" aria-label="Position">
    <div class="np-times"><span id="np-cur">0:00</span><span id="np-dur">0:00</span></div>
    <div class="np-ctl"><button class="ico-b" id="b-shuf" data-act="shuffle" aria-label="Aléatoire">${icon('shuffle', 22)}</button><button class="ico-b" data-act="prev" aria-label="Précédent">${icon('prev', 32)}</button><button class="play" id="np-pp" data-act="toggle" aria-label="Lecture / pause">${icon('play', 32)}</button><button class="ico-b" data-act="next" aria-label="Suivant">${icon('next', 32)}</button><button class="ico-b" id="b-rep" data-act="repeat" aria-label="Répéter">${icon('repeat', 22)}</button></div>
    <div class="np-ex"><button class="ico-b" id="b-lyr" data-act="lyrics" aria-label="Paroles">${icon('lyrics', 22)}</button><button class="ico-b" data-act="queue" aria-label="File d’attente">${icon('list', 22)}</button><button class="ico-b" id="b-sleep" data-act="sleep" aria-label="Minuterie">${icon('moon', 22)}</button><button class="ico-b" data-act="np-menu" aria-label="Plus">${icon('more', 22)}</button></div></div>`;
  lyr = lyricsPanel($('#np-lyr'));
  const seek = $('#np-seek');
  seek.addEventListener('input', () => { S.seeking = true; const d = curDuration(); $('#np-cur').textContent = fmtTime((seek.value / 1000) * d); seek.style.setProperty('--p', seek.value / 10 + '%'); });
  seek.addEventListener('change', () => { const d = curDuration(); if (d) P.seek((seek.value / 1000) * d); S.seeking = false; });
}

function curDuration() {
  const d = P.audio.duration;
  return isFinite(d) && d > 0 ? d : ((P.Q.cur && P.Q.cur.duration) || 0);
}

async function updateTrackUi() {
  const t = P.Q.cur;
  $('#mini').classList.toggle('hide', !t);
  document.body.classList.toggle('has-mini', !!t);
  if (!t) { closeNp(); highlightPlaying(); return; }
  $('#mini-t').textContent = t.title; $('#mini-a').textContent = t.artist;
  $('#np-t').textContent = t.title; $('#np-a').textContent = `${t.artist}${t.album ? ' · ' + t.album : ''}`;
  for (const el of [$('#mini-cv'), $('#np-cv')]) { el.style.cssText = fallbackCover(t); }
  const cover = await coverUrl(t.id);
  if (cover && P.Q.cur && P.Q.cur.id === t.id) { $('#mini-cv').style.backgroundImage = `url('${cover}')`; $('#np-cv').style.backgroundImage = `url('${cover}')`; }
  updateLyrUi(); updateFavUi(); updateStateUi(); updateTimeUi(); highlightPlaying();
  if (shownTrack !== t.id) { const first = shownTrack === null; shownTrack = t.id; if (!first) Anim.track(); }
}

// Les paroles prennent la place de la pochette.
function updateLyrUi() {
  $('#np').classList.toggle('lyr-on', S.lyrOn);
  $('#b-lyr').classList.toggle('on', S.lyrOn);
  $('#b-lyr').setAttribute('aria-pressed', String(S.lyrOn));
  if (S.lyrOn) showLyrics();
}

/** Affiche les paroles du morceau en cours ; les cherche en ligne si le panneau est visible et qu'il n'en a pas. */
function showLyrics(force = false) {
  const t = P.Q.cur && getTrack(P.Q.cur.id);
  if (!t) { lyr.set(null); return; }
  if (!hasLyrics(t) && !searching.has(t.id) && S.npOpen && (force || (S.lyrWeb && !t.lyrMiss))) searchLyrics(t);
  lyr.set(t, searching.has(t.id) ? 'searching' : !S.lyrWeb && !t.lyrMiss ? 'off' : 'none', S.lyrTr);
  lyr.tick(P.audio.currentTime || P.Q.restoreAt || 0);
}

async function searchLyrics(t) {
  searching.add(t.id);
  let failed = false;
  try {
    const found = await findLyrics(t);
    const rec = getTrack(t.id); // le morceau a pu être supprimé, ou recevoir ses paroles du PC entre-temps
    if (rec && !hasLyrics(rec)) {
      if (found) { rec.lyrics = found; delete rec.lyrMiss; } else rec.lyrMiss = Date.now();
      await DB.put('tracks', rec);
    }
  } catch (e) { failed = true; console.warn('paroles', e); }
  searching.delete(t.id);
  if (!S.lyrOn || !P.Q.cur || P.Q.cur.id !== t.id) return;
  if (failed) lyr.set(getTrack(t.id), 'offline'); else showLyrics();
}

function updateFavUi() { const t = P.Q.cur; $('#np-fav').classList.toggle('fav-on', !!(t && getTrack(t.id) && getTrack(t.id).fav)); }

function updateStateUi() {
  const playing = P.isPlaying();
  $('#mini-pp').innerHTML = icon(playing ? 'pause' : 'play', 24);
  $('#np-pp').innerHTML = icon(playing ? 'pause' : 'play', 32);
  document.body.classList.toggle('is-playing', playing);
  $('#b-shuf').classList.toggle('on', P.Q.shuffle);
  const rep = $('#b-rep');
  rep.classList.toggle('on', P.Q.repeat !== 'off');
  rep.innerHTML = icon(P.Q.repeat === 'one' ? 'repeat1' : 'repeat', 22);
  $('#b-sleep').classList.toggle('on', !!P.sleepTimer.until || P.sleepTimer.endOfTrack);
}

function updateTimeUi() {
  const d = curDuration(), t = P.audio.currentTime || (P.Q.restoreAt || 0);
  $('#mini-p').style.width = d ? `${Math.min(100, (t / d) * 100)}%` : '0%';
  if (!S.npOpen) return;
  if (S.lyrOn) lyr.tick(t);
  $('#np-dur').textContent = d ? fmtTime(d) : '--:--';
  if (!S.seeking) { const v = d ? Math.round((t / d) * 1000) : 0; $('#np-cur').textContent = fmtTime(t); $('#np-seek').value = v; $('#np-seek').style.setProperty('--p', v / 10 + '%'); }
}

function openNp() { if (!P.Q.cur) return; S.npOpen = true; $('#np').classList.add('open'); updateLyrUi(); updateTimeUi(); Anim.np(true); }
function closeNp() { if (!S.npOpen) return; S.npOpen = false; $('#np').classList.remove('open'); Anim.np(false); }

// ====================================================================== actions sur les morceaux
async function toggleFav(id) {
  const t = getTrack(id);
  if (!t) return;
  t.fav = !t.fav;
  if (t.fav) Anim.like(S.npOpen ? $('#np-fav') : $(`.row[data-id="${CSS.escape(id)}"] .mb`));
  await DB.put('tracks', t);
  updateFavUi();
  rerender();
}

async function addToPlaylist(ids) {
  const opts = [{ label: 'Nouvelle playlist…', icon: 'plus', value: '__new' }, ...S.playlists.map((p) => ({ label: p.name, icon: 'playlist', value: p.id }))];
  const pick = await choose('Ajouter à une playlist', opts);
  if (!pick) return;
  let p;
  if (pick === '__new') {
    const name = await askText('Nouvelle playlist', { placeholder: 'Nom de la playlist', ok: 'Créer' });
    if (!name) return;
    p = { id: uid(), name, ids: [], createdAt: Date.now() };
    S.playlists.push(p);
  } else p = S.playlists.find((x) => x.id === pick);
  if (!p) return;
  let n = 0;
  for (const id of ids) if (!p.ids.includes(id)) { p.ids.push(id); n++; }
  await DB.put('playlists', p);
  toast(n ? `${plural(n, 'morceau ajouté', 'morceaux ajoutés')} à « ${p.name} ».` : 'Déjà dans cette playlist.');
  if (['playlists', 'playlist'].includes(view().name)) rerender();
}

async function deleteTrack(id) {
  const t = getTrack(id);
  if (!t) return;
  const ok = await confirmSheet('Supprimer de l’appli ?', `« ${esc(t.title)} » sera retiré de la mémoire de Sonora Mobile. Le fichier d’origine (dans Fichiers, iCloud ou sur ton PC) n’est pas touché.`, 'Supprimer', true);
  if (!ok) return;
  await P.forget(id);
  await DB.write(['tracks', 'blobs', 'covers', 'playlists'], (tx) => {
    tx.objectStore('tracks').delete(id); tx.objectStore('blobs').delete(id); tx.objectStore('covers').delete(id);
    for (const p of S.playlists) if (p.ids.includes(id)) { p.ids = p.ids.filter((x) => x !== id); tx.objectStore('playlists').put(p); }
  });
  await dropCover(id);
  S.tracks.delete(id);
  rerender();
  toast('Morceau supprimé.');
}

async function trackMenu(id) {
  const t = getTrack(id);
  if (!t) return;
  const inPl = view().name === 'playlist' && S.src && S.src.plId;
  const items = [
    { label: 'Lire ensuite', icon: 'play', value: 'next' },
    { label: 'Ajouter à la file d’attente', icon: 'list', value: 'queue' },
    { label: 'Ajouter à une playlist…', icon: 'playlist', value: 'pl' },
    { label: t.fav ? 'Retirer des favoris' : 'Ajouter aux favoris', icon: 'heart', value: 'fav' },
    { sep: true },
    ...(t.album && view().name !== 'album' ? [{ label: `Voir l’album « ${t.album} »`, icon: 'disc', value: 'album' }] : []),
    ...(view().name !== 'artist' ? [{ label: `Voir l’artiste « ${t.artist} »`, icon: 'user', value: 'artist' }] : []),
    { sep: true },
    ...(inPl ? [{ label: 'Retirer de la playlist', icon: 'x', value: 'unpl' }] : []),
    { label: 'Supprimer de l’appli', icon: 'trash', value: 'del', danger: true },
  ];
  const r = await choose(`${t.title}`, items);
  if (!r) return;
  if (r === 'next') { P.enqueue([id], true); toast('Sera lu ensuite.'); }
  else if (r === 'queue') { P.enqueue([id], false); toast('Ajouté à la file d’attente.'); }
  else if (r === 'pl') await addToPlaylist([id]);
  else if (r === 'fav') await toggleFav(id);
  else if (r === 'album') push({ name: 'album', key: albumKey(t) });
  else if (r === 'artist') push({ name: 'artist', key: norm(t.artist) });
  else if (r === 'unpl') { const p = S.playlists.find((x) => x.id === S.src.plId); if (p) { p.ids = p.ids.filter((x) => x !== id); await DB.put('playlists', p); rerender(); } }
  else if (r === 'del') await deleteTrack(id);
}

async function queueSheet() {
  const sh = openSheet('<h3>File d’attente</h3><div class="qlist" id="qlist"></div>');
  const paint = () => {
    const host = sh.el.querySelector('#qlist');
    if (!P.Q.ids.length) { host.innerHTML = '<p class="none">La file d’attente est vide.</p>'; return; }
    host.innerHTML = P.Q.ids.map((id, i) => { const t = getTrack(id); if (!t) return ''; return `<div class="row ${i === P.Q.i ? 'playing' : ''}" data-q="${i}">${cvHtml(t)}<div class="rt"><b>${esc(t.title)}</b><span>${esc(t.artist)}</span></div>${i === P.Q.i ? '' : `<button class="mb" data-rm="${i}" aria-label="Retirer">${icon('x', 18)}</button>`}</div>`; }).join('');
    observeCovers(host);
    const cur = host.querySelector('.playing'); if (cur) cur.scrollIntoView({ block: 'center' });
  };
  paint();
  sh.el.addEventListener('click', (e) => {
    const rm = e.target.closest('[data-rm]');
    if (rm) { P.removeFromQueue(Number(rm.dataset.rm)); paint(); return; }
    const row = e.target.closest('[data-q]');
    if (row) { P.playAt(Number(row.dataset.q)); sh.close(); }
  });
}

async function sleepSheet() {
  const r = await choose('Minuterie de sommeil', [
    { label: '15 minutes', value: 15 }, { label: '30 minutes', value: 30 }, { label: '45 minutes', value: 45 }, { label: '1 heure', value: 60 },
    { label: 'À la fin du morceau', value: 'eot' },
    ...(P.sleepTimer.until || P.sleepTimer.endOfTrack ? [{ sep: true }, { label: 'Désactiver la minuterie', value: 0, danger: true }] : []),
  ]);
  if (r === null) return;
  if (r === 'eot') { P.setSleep(0, true); toast('La lecture s’arrêtera à la fin du morceau.'); }
  else if (r === 0) { P.setSleep(0); toast('Minuterie désactivée.'); }
  else { P.setSleep(r); toast(`La lecture s’arrêtera dans ${r} minutes.`); }
  updateStateUi();
}

// ====================================================================== import
async function doImport(files) {
  if (!files.length) return;
  const sh = openSheet('<h3>Import en cours…</h3><div class="prog"><i id="ip"></i></div><p class="sp" id="in">Préparation…</p><p class="sp dim">Garde l’appli ouverte pendant l’import.</p>', { locked: true });
  try { if (navigator.storage && navigator.storage.persist) navigator.storage.persist(); } catch { /* */ }
  const res = await importFiles(files, ({ done, total, name }) => {
    const bar = sh.el.querySelector('#ip'), txt = sh.el.querySelector('#in');
    if (bar) bar.style.width = total ? `${(done / total) * 100}%` : '0%';
    if (txt) txt.textContent = total ? `${Math.min(done + 1, total)} / ${total}${name ? ' · ' + name : ''}` : 'Lecture des fichiers…';
  });
  sh.close();
  await reloadAll();
  render();
  const lines = [];
  if (res.added) lines.push(`<b>${plural(res.added, 'morceau ajouté', 'morceaux ajoutés')}</b>`);
  if (res.dup) lines.push(`${plural(res.dup, 'morceau déjà présent', 'morceaux déjà présents')} (ignoré${res.dup > 1 ? 's' : ''})`);
  if (res.lists.playlists || res.lists.fav) lines.push(`${plural(res.lists.playlists, 'playlist créée', 'playlists créées')} · ${plural(res.lists.fav, 'favori', 'favoris')}`);
  if (res.lyrics) lines.push(`Paroles ajoutées à ${plural(res.lyrics, 'morceau', 'morceaux')}`);
  if (res.quota) lines.push('<b>La mémoire de l’iPhone est pleine</b> : l’import s’est arrêté. Libère de la place (ou supprime des morceaux de l’appli) puis réessaie.');
  if (res.failed.length && !res.quota) lines.push(`${plural(res.failed.length, 'fichier ignoré', 'fichiers ignorés')} : ${res.failed.slice(0, 4).map((f) => `${esc(f.name)} (${esc(f.error)})`).join(', ')}${res.failed.length > 4 ? '…' : ''}`);
  if (!lines.length) lines.push('Aucun fichier audio reconnu. Choisis le ZIP envoyé par Sonora PC, ou des fichiers MP3 / M4A / FLAC / WAV.');
  if (res.failed.length || res.quota || (!res.added && !res.lyrics)) {
    const r = openSheet(`<h3>Import terminé</h3>${lines.map((l) => `<p class="sp">${l}</p>`).join('')}<div class="btns"><button class="btn pri" data-v="1">OK</button></div>`);
    r.el.addEventListener('click', (e) => { if (e.target.closest('[data-v]')) r.close(); });
  } else toast(lines.map((l) => l.replace(/<[^>]+>/g, '')).join(' · '), 4500);
  return res;
}

// ====================================================================== aide
const tourCtx = () => ({ S, P, goTab, openNp, closeNp, render, openFaq, onEnd: () => { DB.kvSet('tourSeen', true).catch(() => {}); } });
function openFaq() { goTab('settings'); push({ name: 'faq' }); }

/** Propose le tutoriel une seule fois ; il reste ensuite dans les réglages. */
async function offerHelp() {
  try {
    if (await DB.kvGet('tourSeen', false) || await DB.kvGet('tourOffered', false)) return;
    offerTour(() => startTour(tourCtx()));
    await DB.kvSet('tourOffered', true);
  } catch (e) { console.warn('tutoriel', e); }
}

// ====================================================================== actions (délégation d'événements)
const ACT = {
  tab: (el) => goTab(el.dataset.tab),
  back: () => back(),
  'tour-start': () => { closeOffer(); startTour(tourCtx()); },
  'faq-open': () => push({ name: 'faq' }),
  import: () => $('#picker').click(),
  'import-all': () => $('#picker-all').click(),
  'play-row': (el) => P.playList(S.ids, Number(el.dataset.i)),
  'play-all': () => { if (S.ids.length) P.playList(S.ids, 0); },
  'shuffle-all': () => { if (S.ids.length) P.playList(S.ids, 0, { shuffleAll: true }); },
  menu: (el) => trackMenu(el.dataset.id),
  'open-album': (el) => push({ name: 'album', key: el.dataset.key }),
  'open-artist': (el) => push({ name: 'artist', key: el.dataset.key }),
  'open-pl': (el) => push({ name: 'playlist', id: el.dataset.id }),
  'open-fav': () => push({ name: 'fav' }),
  'pl-new': async () => {
    const name = await askText('Nouvelle playlist', { placeholder: 'Nom de la playlist', ok: 'Créer' });
    if (!name) return;
    const p = { id: uid(), name, ids: [], createdAt: Date.now() };
    S.playlists.push(p); await DB.put('playlists', p); rerender();
  },
  'pl-menu': async (el) => {
    const p = S.playlists.find((x) => x.id === el.dataset.id);
    if (!p) return;
    const r = await choose(p.name, [{ label: 'Renommer', icon: 'edit', value: 'ren' }, { label: 'Supprimer la playlist', icon: 'trash', value: 'del', danger: true }]);
    if (r === 'ren') { const n = await askText('Renommer la playlist', { value: p.name, ok: 'Renommer' }); if (n) { p.name = n; await DB.put('playlists', p); rerender(); } }
    else if (r === 'del') { if (await confirmSheet('Supprimer la playlist ?', `« ${esc(p.name)} » sera supprimée (les morceaux restent dans l’appli).`, 'Supprimer', true)) { S.playlists = S.playlists.filter((x) => x.id !== p.id); await DB.del('playlists', p.id); back(); } }
  },
  'np-open': () => openNp(),
  'np-close': () => closeNp(),
  lyrics: () => { S.lyrOn = !S.lyrOn; DB.kvSet('lyrics', S.lyrOn); updateLyrUi(); updateTimeUi(); },
  'ly-search': () => showLyrics(true),
  'ly-tr': () => { S.lyrTr = !S.lyrTr; DB.kvSet('lyrTr', S.lyrTr); showLyrics(); },
  'lyr-web': (el) => { S.lyrWeb = el.dataset.v === '1'; DB.kvSet('lyrWeb', S.lyrWeb); $$('.seg button[data-act="lyr-web"]').forEach((b) => b.classList.toggle('on', b === el)); },
  skin: (el) => { applySkin(el.dataset.v); setAccent(document.documentElement.dataset.accent || ACCENTS[0]); Anim.decorate(); rerender(); Anim.page(); },
  'ly-line': (el) => { const at = lyr.lineTime(Number(el.dataset.i)); if (at != null) P.seek(at); },
  toggle: () => P.toggle(),
  next: () => { P.unlock(); P.next(false); },
  prev: () => { P.unlock(); P.prev(); },
  shuffle: () => P.toggleShuffle(),
  repeat: () => P.cycleRepeat(),
  'fav-cur': () => { if (P.Q.cur) toggleFav(P.Q.cur.id); },
  queue: () => queueSheet(),
  sleep: () => sleepSheet(),
  'np-menu': async () => {
    const t = P.Q.cur; if (!t) return;
    const r = await choose(t.title, [
      { label: 'Ajouter à une playlist…', icon: 'playlist', value: 'pl' },
      ...(t.album ? [{ label: `Voir l’album « ${t.album} »`, icon: 'disc', value: 'album' }] : []),
      { label: `Voir l’artiste « ${t.artist} »`, icon: 'user', value: 'artist' },
    ]);
    if (r === 'pl') await addToPlaylist([t.id]);
    else if (r === 'album') { closeNp(); S.tab = 'albums'; S.stack = []; push({ name: 'album', key: albumKey(t) }); }
    else if (r === 'artist') { closeNp(); S.tab = 'artists'; S.stack = []; push({ name: 'artist', key: norm(t.artist) }); }
  },
  fx: (el) => { setFx(el.dataset.v); Anim.decorate(); $$('.seg button[data-act="fx"]').forEach((b) => b.classList.toggle('on', b === el)); },
  accent: (el) => { setAccent(el.dataset.c); DB.kvSet('accent', el.dataset.c); $$('.swb').forEach((b) => b.classList.toggle('on', b === el)); },
  wipe: async () => {
    if (!await confirmSheet('Tout supprimer ?', 'Toute la musique, les playlists et les favoris de Sonora Mobile seront effacés de cet iPhone. Les fichiers d’origine ne sont pas touchés.', 'Tout supprimer', true)) return;
    P.reset();
    await DB.wipeAll(); await clearCovers();
    S.tracks.clear(); S.playlists = [];
    render(); toast('Mémoire vidée.');
  },
  'check-update': async () => {
    const out = $('#upd');
    if (!('serviceWorker' in navigator)) { out.textContent = 'Les mises à jour automatiques ne sont pas disponibles ici.'; return; }
    out.textContent = 'Recherche…';
    try {
      const reg = await navigator.serviceWorker.getRegistration();
      if (!reg) { out.textContent = 'Mode hors ligne pas encore installé.'; return; }
      await reg.update();
      out.textContent = reg.installing || reg.waiting ? 'Une nouvelle version a été téléchargée. Ferme complètement l’appli puis rouvre-la pour l’utiliser.' : 'Tu as déjà la dernière version.';
    } catch { out.textContent = 'Impossible de vérifier (pas de connexion ?).'; }
  },
};

function setAccent(c) {
  const st = document.documentElement.style;
  const m = /^#([0-9a-f]{6})$/i.exec(c) || /^#([0-9a-f]{6})$/i.exec(ACCENTS[0]);
  document.documentElement.dataset.accent = '#' + m[1];
  // les autres styles ont leurs propres couleurs : la couleur choisie ne vaut que pour le Néon
  if (currentSkin() !== 'glitch') { for (const p of ['--accent', '--accent-rgb', '--accent-soft', '--accent-fg']) st.removeProperty(p); return; }
  const n = parseInt(m[1], 16), r = n >> 16, g = (n >> 8) & 255, b = n & 255;
  st.setProperty('--accent', '#' + m[1]);
  st.setProperty('--accent-rgb', r + ', ' + g + ', ' + b);
  st.setProperty('--accent-soft', 'rgba(' + r + ',' + g + ',' + b + ',.15)');
  st.setProperty('--accent-fg', (0.299 * r + 0.587 * g + 0.114 * b) > 140 ? '#031016' : '#fff'); // texte lisible sur la couleur
}

function bind() {
  document.addEventListener('click', (e) => {
    const el = e.target.closest('[data-act]');
    if (!el) return;
    const fn = ACT[el.dataset.act];
    if (fn) { if (['play-row', 'toggle', 'next', 'prev', 'shuffle-all', 'play-all'].includes(el.dataset.act)) P.unlock(); Promise.resolve(fn(el, e)).catch((err) => { console.error(err); toast('Une erreur est survenue.'); }); }
  });
  document.addEventListener('input', (e) => {
    if (e.target.id === 'q') { S.filter = e.target.value; paintListSoon(); }
    else if (e.target.id === 'faq-q') { S.faqQ = e.target.value; $('#faq-list').innerHTML = faqList(S.faqQ, S.faqOpen); }
  });
  document.addEventListener('change', (e) => {
    if (e.target.id === 'sort') { S.sort = e.target.value; paintList(); DB.kvSet('sort', S.sort); }
  });
  document.addEventListener('keydown', (e) => { if ((e.target.id === 'q' || e.target.id === 'faq-q') && e.key === 'Enter') e.target.blur(); });
  // on retient les réponses dépliées à la main (pas celles qu'une recherche ouvre d'elle-même) ; au clic, l'état est encore l'ancien
  document.addEventListener('click', (e) => { const sm = e.target.closest('.faq summary'); if (sm) { const d = sm.parentElement; if (d.open) S.faqOpen.delete(d.dataset.faq); else S.faqOpen.add(d.dataset.faq); } });
  for (const id of ['picker', 'picker-all']) {
    const inp = $('#' + id);
    inp.addEventListener('change', () => { const files = [...inp.files]; inp.value = ''; doImport(files); });
  }
}
const paintListSoon = debounce(paintList, 120);

// ====================================================================== démarrage
function isIos() { return /iPhone|iPad|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1); }
function isStandalone() { return window.navigator.standalone === true || window.matchMedia('(display-mode: standalone)').matches; }

function showInstallScreen() {
  const el = $('#install');
  el.classList.remove('hide');
  el.innerHTML = `<div class="inst"><div class="logo"></div><h1>Installe Sonora</h1>
    <p>Pour écouter ta musique <b>hors ligne</b>, Sonora doit être installée sur l’écran d’accueil :</p>
    <ol><li>Touche le bouton <b>Partager</b> ${icon('open', 16)} en bas de Safari.</li><li>Choisis <b>Sur l’écran d’accueil</b>, puis <b>Ajouter</b>.</li><li>Ferme Safari et ouvre l’icône <b>Sonora</b>.</li></ol>
    <p class="sp">Importe ta musique seulement depuis l’icône : la version de Safari et celle de l’écran d’accueil ont chacune leur propre mémoire.</p>
    <button class="link" data-skip>Continuer dans Safari quand même</button></div>`;
  el.querySelector('[data-skip]').addEventListener('click', () => { el.classList.add('hide'); sessionStorage.setItem('skipInstall', '1'); });
}

/** Une seule fois : répare les morceaux que Safari avait mal enregistrés (voir repair.js). */
async function repairLibrary() {
  try {
    if (await DB.kvGet('fixZip', false)) return;
    const r = await repairAll(() => toast('Réparation de tes morceaux… laisse l’appli ouverte quelques instants.', 6000));
    if (r.fixed) {
      await reloadAll();
      rerender();
      updateTrackUi();
      toast(`${plural(r.fixed, 'morceau réparé', 'morceaux réparés')}.`, 6000);
    }
    if (r.lost) toast(`${plural(r.lost, 'morceau n’a pas pu être réparé', 'morceaux n’ont pas pu être réparés')} : supprime-le puis réimporte-le.`, 9000);
    if (!r.errors) await DB.kvSet('fixZip', true); // sinon, nouvel essai au prochain lancement
  } catch (e) { console.warn('réparation', e); }
}

async function init() {
  const app = $('#app');
  app.innerHTML = `<main id="scroller"></main><div id="mini" class="mini hide"></div>
    <nav id="tabbar">${[['songs', 'music', 'Titres'], ['albums', 'disc', 'Albums'], ['artists', 'user', 'Artistes'], ['playlists', 'playlist', 'Playlists'], ['settings', 'gear', 'Réglages']].map(([k, ic, l]) => `<button data-act="tab" data-tab="${k}">${icon(ic, 24)}<span>${l}</span></button>`).join('')}</nav>
    <section id="np"></section>`;
  let chosen = 'glitch';
  try { chosen = localStorage.getItem('sonora.skin') || 'glitch'; } catch { /* */ }
  applySkin(chosen);
  buildPlayerUi();
  bind();
  await initFx();
  try { Anim.initAnim(); } catch (e) { console.warn('animations', e); } // décoratif : l'appli marche sans

  P.init(getTrack);
  const b = P.bus;
  b.addEventListener('track', updateTrackUi);
  b.addEventListener('state', updateStateUi);
  b.addEventListener('time', updateTimeUi);
  b.addEventListener('sleep', updateStateUi);
  b.addEventListener('toast', (e) => toast(e.detail));
  b.addEventListener('duration', async (e) => {
    const t = e.detail; const rec = getTrack(t.id); const d = P.audio.duration;
    if (rec && (!rec.duration || Math.abs(rec.duration - d) > 2)) { rec.duration = d; try { await DB.put('tracks', rec); } catch { /* */ } }
    updateTimeUi();
  });

  try { await reloadAll(); } catch (e) { toast('Mémoire de l’appli inaccessible : ' + (e.message || e), 8000); }
  let acc = await DB.kvGet('accent', ACCENTS[0]);
  if (NEON_OF[acc]) { acc = NEON_OF[acc]; DB.kvSet('accent', acc).catch(() => {}); }
  setAccent(acc);
  const so = await DB.kvGet('sort', 'recent'); if (SORTS[so]) S.sort = so;
  S.lyrOn = !!(await DB.kvGet('lyrics', false));
  S.lyrWeb = (await DB.kvGet('lyrWeb', true)) !== false;
  S.lyrTr = (await DB.kvGet('lyrTr', true)) !== false;
  await P.restore();
  render();
  repairLibrary();

  if ('serviceWorker' in navigator && location.protocol !== 'file:') {
    navigator.serviceWorker.register('sw.js').then((reg) => {
      reg.addEventListener('updatefound', () => {
        const nw = reg.installing;
        if (nw) nw.addEventListener('statechange', () => { if (nw.state === 'installed' && navigator.serviceWorker.controller) toast('Mise à jour téléchargée : elle sera active au prochain lancement.', 5000); });
      });
    }).catch(() => {});
  }
  if (isIos() && !isStandalone() && !sessionStorage.getItem('skipInstall')) showInstallScreen();
  else offerHelp();
}

init();
window.__sm = { S, P, DB, importFiles, doImport, render, push, goTab, VERSION, openNp, closeNp, reloadAll, startTour: () => startTour(tourCtx()) };
