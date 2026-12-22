// Effets « Glitch Art » de Sonora Mobile : secousses RGB au toucher, titres dédoublés, compteur façon magnétoscope.
// Tout est décoratif : si ce module échoue, l'appli fonctionne exactement pareil. Réglage : Réglages > Apparence > Effets visuels.
import { bus, audio, Q, isPlaying } from './player.js';
import { kvGet, kvSet } from './db.js';

const root = document.documentElement;
const HITS = '.pill, .btn, .ico-b, .opt, .swb, #tabbar button, .link, .back, .row .mb, .np-ctl .play, .seg button';
const HEADS = '.hd h1, .det h2, .inst h1, .empty h2';
const LEVELS = ['full', 'reduced', 'off'];
const level = () => root.dataset.fx || 'full';

function retrigger(el, cls, ms) {
  if (!el || level() === 'off') return;
  el.classList.remove(cls);
  void el.offsetWidth; // relance l'animation
  el.classList.add(cls);
  clearTimeout(el._glT);
  el._glT = setTimeout(() => el.classList.remove(cls), ms);
}

/* ---------- titres : on duplique le texte pour les clones RGB ---------- */
function decorate(scope) {
  scope.querySelectorAll(HEADS).forEach((h) => {
    if (h.classList.contains('glitch') || h.children.length) return;
    h.classList.add('glitch');
    h.dataset.text = h.textContent;
  });
}

let lastTitle = null;
function onHeadingChange(scroller) {
  const h = scroller && scroller.querySelector('.hd h1, .det h2, .empty h2');
  const t = h ? h.textContent : null;
  if (t === lastTitle) return;
  const first = lastTitle === null;
  lastTitle = t;
  if (first || !h) return;
  retrigger(scroller, 'scan-in', 480);
  retrigger(h, 'gl-run', 520);
}

/* ---------- compteur façon magnétoscope dans l'écran de lecture ---------- */
let osd = null, osdMode = null, osdTime = null, lastOsd = '';
const pad = (n) => String(n).padStart(2, '0');
function buildOsd() {
  const x = document.querySelector('#np .np-x');
  if (!x || document.querySelector('.np-osd')) return;
  osd = document.createElement('div');
  osd.className = 'np-osd';
  osd.innerHTML = '<span class="osd-mode">■ STOP</span><span class="osd-time">00:00:00</span><span>SP</span>';
  x.after(osd);
  osdMode = osd.querySelector('.osd-mode');
  osdTime = osd.querySelector('.osd-time');
}
function updateOsd() {
  if (!osd || document.hidden) return;
  const mode = !Q.cur ? '■ STOP' : isPlaying() ? '▶ PLAY' : '❚❚ PAUSE';
  const s = Math.max(0, Math.floor(audio.currentTime || 0));
  const time = `${pad(Math.floor(s / 3600))}:${pad(Math.floor(s / 60) % 60)}:${pad(s % 60)}`;
  const key = mode + time;
  if (key === lastOsd) return;
  lastOsd = key;
  osdMode.textContent = mode;
  osdTime.textContent = time;
}

/* ---------- glitch ambiant, rare, seulement en mode complet ---------- */
function ambient() {
  setTimeout(() => {
    if (level() === 'full' && !document.hidden) {
      const np = document.getElementById('np');
      const h = np && np.classList.contains('open') ? null : document.querySelector('#scroller .hd h1, #scroller .det h2');
      if (h) retrigger(h, 'gl-run', 520);
      else if (np && np.classList.contains('open')) retrigger(document.getElementById('np-cv'), 'pulse', 620);
    }
    ambient();
  }, 7000 + Math.random() * 7000);
}

let started = false;
function start() {
  if (started) return;
  started = true;
  document.addEventListener('pointerdown', (e) => {
    const el = e.target.closest && e.target.closest(HITS);
    if (el) retrigger(el, 'gl', 400);
  }, { passive: true });

  const scroller = document.getElementById('scroller');
  const watch = (node, fn) => { if (node) new MutationObserver(fn).observe(node, { childList: true, subtree: true }); };
  watch(scroller, () => { decorate(scroller); onHeadingChange(scroller); });
  // l'écran d'installation est ajouté au <body> après coup
  new MutationObserver(() => { const i = document.getElementById('install'); if (i) decorate(i); }).observe(document.body, { childList: true });
  if (scroller) { decorate(scroller); onHeadingChange(scroller); }

  buildOsd();
  ['state', 'time'].forEach((n) => bus.addEventListener(n, updateOsd));
  bus.addEventListener('track', () => {
    updateOsd();
    retrigger(document.getElementById('mini-cv'), 'gl', 400);
    retrigger(document.getElementById('np-cv'), 'pulse', 620);
  });
  document.addEventListener('visibilitychange', updateOsd);
  updateOsd();
  ambient();
}

/* ---------- API ---------- */
export async function initFx() {
  let v = null;
  try { v = await kvGet('fx', null); } catch { /* mémoire indisponible : réglage par défaut */ }
  if (!LEVELS.includes(v)) v = matchMedia('(prefers-reduced-motion: reduce)').matches ? 'reduced' : 'full';
  root.dataset.fx = v;
  try { start(); } catch (e) { console.warn('fx', e); }
}

export function setFx(v) {
  if (!LEVELS.includes(v)) return;
  root.dataset.fx = v;
  kvSet('fx', v).catch(() => {});
}
