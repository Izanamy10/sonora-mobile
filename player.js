// Lecteur : un seul élément <audio> réutilisé pour tous les morceaux (indispensable sur iPhone pour la lecture
// écran verrouillé), file d'attente, aléatoire, répétition, minuterie, commandes de l'écran verrouillé.
import { get, kvGet, kvSet } from './db.js';
import { coverUrl } from './covers.js';
import { shuffled } from './util.js';
import { isZip, repairTrack } from './repair.js';

export const audio = document.createElement('audio');
audio.preload = 'auto';
audio.setAttribute('playsinline', '');
audio.style.display = 'none';

export const Q = { ids: [], orig: null, i: -1, cur: null, shuffle: false, repeat: 'off', restoreAt: 0, errStreak: 0 };
export const sleepTimer = { until: 0, endOfTrack: false };
export const bus = new EventTarget();
const emit = (n, d) => bus.dispatchEvent(new CustomEvent(n, { detail: d }));

let lookup = () => null;   // id -> fiche du morceau (fournie par l'interface)
let token = 0;             // annule les chargements obsolètes
let srcToken = 0;          // chargement auquel appartient la source en cours (une erreur n'est signalée qu'une fois)
let curUrl = '';
let prep = null;           // { id, url } : morceau suivant préparé à l'avance
let unlocked = false;
let lastSave = 0, lastPos = 0;

export function init(getTrack) {
  lookup = getTrack;
  document.body.appendChild(audio);
  audio.addEventListener('play', () => { emit('state'); setPlaybackState('playing'); });
  audio.addEventListener('pause', () => { emit('state'); setPlaybackState('paused'); saveState(true); });
  audio.addEventListener('ended', onEnded);
  audio.addEventListener('timeupdate', onTime);
  audio.addEventListener('loadedmetadata', () => { emit('time'); pushPosition(); if (Q.cur && !onSilence() && audio.duration && isFinite(audio.duration)) emit('duration', Q.cur); });
  audio.addEventListener('waiting', () => emit('state'));
  audio.addEventListener('playing', () => emit('state'));
  audio.addEventListener('error', onError);
  document.addEventListener('visibilitychange', () => { if (document.hidden) saveState(true); });
  setupMediaSession();
}

// ---- iOS : le premier play() doit venir d'un geste de l'utilisateur ; on « déverrouille » l'élément avec un silence.
let silenceUrl = '';
function silence() {
  if (silenceUrl) return silenceUrl;
  const n = 800, buf = new ArrayBuffer(44 + n * 2), v = new DataView(buf);
  const w = (o, s) => { for (let i = 0; i < s.length; i++) v.setUint8(o + i, s.charCodeAt(i)); };
  w(0, 'RIFF'); v.setUint32(4, 36 + n * 2, true); w(8, 'WAVE'); w(12, 'fmt '); v.setUint32(16, 16, true); v.setUint16(20, 1, true); v.setUint16(22, 1, true);
  v.setUint32(24, 8000, true); v.setUint32(28, 16000, true); v.setUint16(32, 2, true); v.setUint16(34, 16, true); w(36, 'data'); v.setUint32(40, n * 2, true);
  silenceUrl = URL.createObjectURL(new Blob([buf], { type: 'audio/wav' }));
  return silenceUrl;
}
export function unlock() {
  if (unlocked || curUrl) return;
  unlocked = true;
  try {
    audio.src = silence();
    const p = audio.play();
    if (p && p.catch) p.catch((e) => { if (e && e.name === 'NotAllowedError') unlocked = false; });
  } catch { unlocked = false; }
}
const onSilence = () => !curUrl || audio.src === silenceUrl;

// ---- file d'attente
export function currentId() { return Q.cur ? Q.cur.id : null; }
export function isPlaying() { return !!curUrl && !audio.paused && !audio.ended; }

export async function playList(ids, index = 0, { shuffleAll = false } = {}) {
  unlock();
  ids = ids.filter((id) => lookup(id));
  if (!ids.length) return;
  if (shuffleAll) Q.shuffle = true;
  if (Q.shuffle) {
    const first = ids[Math.min(index, ids.length - 1)];
    Q.orig = [...ids];
    Q.ids = shuffleAll ? shuffled(ids) : [first, ...shuffled(ids.filter((x) => x !== first))];
    index = 0;
  } else { Q.orig = null; Q.ids = [...ids]; }
  Q.errStreak = 0;
  emit('queue');
  await playAt(index);
}

export function enqueue(ids, next = false) {
  ids = ids.filter((id) => lookup(id));
  if (!ids.length) return 0;
  if (!Q.ids.length) { playList(ids, 0); return ids.length; }
  Q.ids.splice(next ? Q.i + 1 : Q.ids.length, 0, ...ids);
  if (Q.orig) Q.orig.push(...ids);
  emit('queue'); saveState(true);
  return ids.length;
}

export function removeFromQueue(index) {
  if (index === Q.i || index < 0 || index >= Q.ids.length) return;
  const [id] = Q.ids.splice(index, 1);
  if (Q.orig) { const k = Q.orig.indexOf(id); if (k >= 0) Q.orig.splice(k, 1); }
  if (index < Q.i) Q.i--;
  emit('queue'); saveState(true);
}

/** Retire un morceau supprimé de la file ; passe au suivant s'il était en cours de lecture. */
export async function forget(id) {
  const k = Q.ids.indexOf(id);
  if (k < 0) return;
  if (Q.cur && Q.cur.id === id) {
    const wasPlaying = isPlaying();
    Q.ids.splice(k, 1);
    if (Q.orig) Q.orig = Q.orig.filter((x) => x !== id);
    audio.pause();
    if (Q.ids.length) { Q.cur = null; await playAt(Math.min(k, Q.ids.length - 1), { autoplay: wasPlaying }); }
    else clearCurrent();
  } else removeFromQueue(k);
}

/** Remet le lecteur à zéro (ex. après « Tout supprimer »). */
export function reset() { audio.pause(); clearCurrent(); kvSet('queue', null).catch(() => {}); }

function clearCurrent() {
  token++;
  Q.cur = null; Q.i = -1; Q.ids = []; Q.orig = null;
  audio.removeAttribute('src'); audio.load();
  if (curUrl) { URL.revokeObjectURL(curUrl); curUrl = ''; }
  emit('track'); emit('queue'); emit('state');
}

export async function playAt(i, { seek = 0, autoplay = true } = {}) {
  if (i < 0 || i >= Q.ids.length) return false;
  const id = Q.ids[i];
  const t = lookup(id);
  if (!t) return skipBad(i);
  const my = ++token;
  let url = prep && prep.id === id ? prep.url : '';
  if (prep && !url) { URL.revokeObjectURL(prep.url); }
  prep = null;
  if (!url) {
    let rec = null;
    try { rec = await get('blobs', id); } catch { /* */ }
    if (my !== token) return false;
    if (!rec || !rec.blob) { emit('toast', `« ${t.title} » est introuvable dans la mémoire de l’appli.`); return skipBad(i); }
    let blob = rec.blob;
    try { if (await isZip(blob)) blob = (await repairTrack(t, blob)) || blob; } catch { /* on essaie tel quel */ }
    if (my !== token) return false;
    url = URL.createObjectURL(blob);
  }
  const old = curUrl;
  audio.src = url; curUrl = url; srcToken = my;
  if (old && old !== silenceUrl) URL.revokeObjectURL(old);
  Q.i = i; Q.cur = t; Q.restoreAt = 0;
  if (seek > 0) audio.addEventListener('loadedmetadata', () => { try { audio.currentTime = seek; } catch { /* */ } }, { once: true });
  emit('track'); emit('time');
  setMetadata(t);
  if (autoplay) {
    try { await audio.play(); Q.errStreak = 0; }
    catch (e) {
      if (my !== token) return false;
      if (e && e.name === 'NotAllowedError') { emit('toast', 'Touche ▶ pour lancer la lecture.'); emit('state'); }
      else if (e && e.name !== 'AbortError') return onPlayFail(i, t);
    }
  }
  saveState(true);
  return true;
}

function skipBad(i) {
  Q.errStreak++;
  if (Q.errStreak >= Math.min(5, Q.ids.length)) { Q.errStreak = 0; audio.pause(); emit('state'); return false; }
  return i + 1 < Q.ids.length ? playAt(i + 1) : false;
}
function onPlayFail(i, t) {
  emit('toast', `Impossible de lire « ${t.title} » (format non pris en charge par l’iPhone ?).`);
  return skipBad(i);
}
function onError() {
  const t = Q.cur;
  if (!t || !audio.src || audio.src === silenceUrl || srcToken !== token) return;
  if (audio.error) { const i = Q.i; emit('toast', `Impossible de lire « ${t.title} » (format non pris en charge par l’iPhone ?).`); skipBad(i); }
}

function nextIndex(auto) {
  const n = Q.ids.length;
  if (!n) return -1;
  if (Q.repeat === 'one' && auto) return Q.i;
  if (Q.i + 1 < n) return Q.i + 1;
  return Q.repeat === 'all' ? 0 : -1;
}

export async function next(auto = false) {
  const ni = nextIndex(auto);
  if (ni < 0) {
    if (auto) { audio.pause(); try { audio.currentTime = 0; } catch { /* */ } emit('state'); emit('time'); }
    return false;
  }
  if (ni === Q.i && auto) { audio.currentTime = 0; try { await audio.play(); } catch { /* */ } return true; }
  return playAt(ni);
}

export async function prev() {
  if (audio.currentTime > 3 || !Q.ids.length) { audio.currentTime = 0; return true; }
  if (Q.i > 0) return playAt(Q.i - 1);
  if (Q.repeat === 'all') return playAt(Q.ids.length - 1);
  audio.currentTime = 0;
  return true;
}

export async function toggle() {
  unlock();
  if (!Q.ids.length) return false;
  if (onSilence()) return playAt(Math.max(0, Q.i), { seek: Q.restoreAt });
  if (audio.paused) { try { await audio.play(); } catch (e) { emit('toast', 'Impossible de reprendre la lecture.'); } }
  else audio.pause();
  return true;
}

export function seek(t) {
  if (!isFinite(t)) return;
  const d = audio.duration;
  audio.currentTime = Math.max(0, isFinite(d) ? Math.min(t, d) : t);
  pushPosition();
}

export function toggleShuffle() {
  Q.shuffle = !Q.shuffle;
  const curId = Q.cur && Q.cur.id;
  if (Q.shuffle) {
    Q.orig = [...Q.ids];
    Q.ids = curId ? [curId, ...shuffled(Q.ids.filter((x) => x !== curId))] : shuffled(Q.ids);
    Q.i = curId ? 0 : -1;
  } else if (Q.orig) {
    Q.ids = Q.orig.filter((id) => lookup(id));
    Q.orig = null;
    Q.i = curId ? Q.ids.indexOf(curId) : -1;
  }
  emit('queue'); emit('state'); saveState(true);
  prepNext(true);
}
export function cycleRepeat() { Q.repeat = Q.repeat === 'off' ? 'all' : Q.repeat === 'all' ? 'one' : 'off'; emit('state'); saveState(true); }

export function setSleep(minutes, endOfTrack = false) {
  sleepTimer.until = minutes ? Date.now() + minutes * 60000 : 0;
  sleepTimer.endOfTrack = !!endOfTrack;
  emit('sleep');
}

// ---- événements du lecteur
function onEnded() {
  if (onSilence()) return; // fin du court silence de déverrouillage
  if (sleepTimer.endOfTrack) { sleepTimer.endOfTrack = false; sleepTimer.until = 0; emit('sleep'); emit('state'); return; }
  next(true);
}

function onTime() {
  if (onSilence()) return;
  emit('time');
  const now = Date.now();
  if (sleepTimer.until && now >= sleepTimer.until) { audio.pause(); sleepTimer.until = 0; emit('sleep'); }
  if (now - lastPos > 1000) { lastPos = now; pushPosition(); }
  if (now - lastSave > 5000 && !audio.paused) saveState(false);
  if (isFinite(audio.duration) && audio.duration - audio.currentTime < 25) prepNext(false);
}

/** Prépare le morceau suivant (lecture de la mémoire + URL) pour que l'enchaînement soit immédiat, même écran verrouillé. */
async function prepNext(force) {
  const ni = nextIndex(false);
  if (ni < 0 || ni === Q.i) { if (prep) { URL.revokeObjectURL(prep.url); prep = null; } return; }
  const id = Q.ids[ni];
  if (prep && prep.id === id) return;
  if (prep && !force && prep.busy) return;
  if (prep) { URL.revokeObjectURL(prep.url); }
  const mine = { id, url: '', busy: true };
  prep = mine;
  try {
    const rec = await get('blobs', id);
    // Un morceau encore à réparer n'est pas préparé : playAt le réparera avant de le lire.
    const ready = !!(rec && rec.blob) && !(await isZip(rec.blob));
    if (prep !== mine) return;
    if (ready) mine.url = URL.createObjectURL(rec.blob); else prep = null;
  } catch { if (prep === mine) prep = null; }
  if (prep === mine) mine.busy = false;
}

// ---- persistance de la file d'attente
export function saveState(force) {
  const now = Date.now();
  if (!force && now - lastSave < 4000) return;
  lastSave = now;
  kvSet('queue', { ids: Q.ids, orig: Q.orig, i: Q.i, t: audio.currentTime || 0, shuffle: Q.shuffle, repeat: Q.repeat }).catch(() => {});
}

export async function restore() {
  const s = await kvGet('queue');
  if (!s || !Array.isArray(s.ids)) return;
  Q.shuffle = !!s.shuffle; Q.repeat = ['off', 'all', 'one'].includes(s.repeat) ? s.repeat : 'off';
  const keep = s.ids.filter((id) => lookup(id));
  const curId = s.ids[s.i];
  Q.ids = keep;
  Q.orig = Array.isArray(s.orig) ? s.orig.filter((id) => lookup(id)) : null;
  Q.i = keep.indexOf(curId);
  if (Q.i < 0) { Q.i = keep.length ? 0 : -1; s.t = 0; }
  Q.cur = Q.i >= 0 ? lookup(keep[Q.i]) : null;
  Q.restoreAt = s.t || 0;
  emit('queue'); emit('track'); emit('state'); emit('time');
  if (Q.cur) setMetadata(Q.cur);
}

// ---- écran verrouillé / centre de contrôle
function setupMediaSession() {
  if (!('mediaSession' in navigator)) return;
  const set = (a, f) => { try { navigator.mediaSession.setActionHandler(a, f); } catch { /* action non prise en charge */ } };
  set('play', () => { unlock(); if (audio.paused) toggle(); });
  set('pause', () => { audio.pause(); });
  set('previoustrack', () => prev());
  set('nexttrack', () => next(false));
  set('seekto', (e) => { if (e && isFinite(e.seekTime)) seek(e.seekTime); });
  set('stop', () => { audio.pause(); });
}

async function setMetadata(t) {
  if (!('mediaSession' in navigator) || typeof MediaMetadata === 'undefined') return;
  try {
    navigator.mediaSession.metadata = new MediaMetadata({ title: t.title, artist: t.artist, album: t.album || '' });
    if (t.cover) {
      const u = await coverUrl(t.id);
      if (u && Q.cur && Q.cur.id === t.id) {
        navigator.mediaSession.metadata = new MediaMetadata({ title: t.title, artist: t.artist, album: t.album || '', artwork: [{ src: u, sizes: '420x420', type: 'image/jpeg' }] });
      }
    }
  } catch { /* */ }
}
function setPlaybackState(s) { if ('mediaSession' in navigator) { try { navigator.mediaSession.playbackState = s; } catch { /* */ } } }
function pushPosition() {
  if (!('mediaSession' in navigator) || !navigator.mediaSession.setPositionState) return;
  const d = audio.duration;
  if (!isFinite(d) || d <= 0) return;
  try { navigator.mediaSession.setPositionState({ duration: d, playbackRate: audio.playbackRate || 1, position: Math.min(d, Math.max(0, audio.currentTime || 0)) }); } catch { /* */ }
}
