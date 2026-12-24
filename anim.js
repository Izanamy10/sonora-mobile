// Décors et animations de chaque style, adaptés au téléphone (le Néon garde les siens, dans fx.js).
// Tout est décoratif. Effets « Complets » : tout ; « Réduits » : plus rien en continu ; « Aucun » : rien ne bouge.
// Jamais d'analyse du son ici : sur iPhone, elle couperait la musique écran verrouillé. Les aiguilles suivent un rythme simulé.
import { bus, audio, Q, isPlaying } from './player.js';

const root = document.documentElement;
const $ = (s, c = document) => c.querySelector(s);
const $$ = (s, c = document) => [...c.querySelectorAll(s)];
const rnd = (a, b) => a + Math.random() * (b - a);
const clamp = (v, a = 0, b = 1) => Math.max(a, Math.min(b, v));
const skin = () => root.dataset.skin || '';
const effects = () => root.dataset.fx || 'full';
const moving = () => !!skin() && effects() !== 'off' && !document.hidden;
const lively = () => !!skin() && effects() === 'full' && !document.hidden;
const npOpen = () => !!$('#np')?.classList.contains('open');
const lyrOn = () => !!$('#np')?.classList.contains('lyr-on');
const EASE = 'cubic-bezier(.2,.8,.2,1)';

/* ---------------------------------------------------------------- outillage */
function make(cls, html = '') { const e = document.createElement('div'); e.className = cls; e.innerHTML = html; return e; }
function play(el, frames, opt) { return el ? el.animate(frames, opt) : null; }
const stagger = (els, frames, opt, step, base = 0) => els.forEach((e, i) => e.animate(frames, { easing: EASE, fill: 'backwards', ...opt, delay: base + i * step }));

let layer = null;
function fxLayer() { if (!layer) { layer = make(''); layer.id = 'sk-layer'; document.body.appendChild(layer); } return layer; }
/** Élément passager dans le calque des effets : retiré à la fin de son animation. */
function once(cls, html, style, frames, opt) {
  const e = make(cls, html);
  Object.assign(e.style, style);
  fxLayer().appendChild(e);
  const a = e.animate(frames, opt);
  a.onfinish = a.oncancel = () => e.remove();
  return e;
}
const box = (e) => e.getBoundingClientRect();
const mid = (e) => { const r = box(e); return [r.left + r.width / 2, r.top + r.height / 2]; };
const at = (x, y) => ({ left: `${x}px`, top: `${y}px` });
const rectStyle = (r) => ({ left: `${r.left}px`, top: `${r.top}px`, width: `${r.width}px`, height: `${r.height}px` });
function burst(x, y, n, cls, paint, { dist = [40, 100], dur = [700, 1200], gravity = 20 } = {}) {
  for (let i = 0; i < n; i++) {
    const a = (i / n) * Math.PI * 2 + rnd(-.25, .25), d = rnd(...dist), dx = Math.cos(a) * d, dy = Math.sin(a) * d;
    const e = once(cls, '', at(x, y), [
      { transform: 'translate(-50%,-50%) scale(.3) rotate(0deg)', opacity: 1 },
      { transform: `translate(calc(-50% + ${dx}px), calc(-50% + ${dy}px)) scale(1) rotate(${rnd(-80, 80)}deg)`, opacity: 1, offset: .55 },
      { transform: `translate(calc(-50% + ${dx * 1.15}px), calc(-50% + ${dy + gravity}px)) scale(.55) rotate(${rnd(-220, 220)}deg)`, opacity: 0 },
    ], { duration: rnd(...dur), easing: 'cubic-bezier(.15,.7,.3,1)' });
    paint(e, i);
  }
}
function ring(cls, x, y, scale, delay = 0, color = '') {
  once(cls, '', { ...at(x, y), ...(color ? { borderColor: color } : {}) }, [{ transform: 'translate(-50%,-50%) scale(1)', opacity: .95 }, { transform: `translate(-50%,-50%) scale(${scale})`, opacity: 0 }], { duration: 1200, delay, fill: 'backwards', easing: 'cubic-bezier(.1,.6,.3,1)' });
}
function word(text, x, y, style = {}) {
  const e = once('mx-word', '', { ...at(x, y), ...style }, [{ transform: 'translate(-50%,-50%) scale(.2) rotate(-25deg)', opacity: 0 }, { transform: 'translate(-50%,-50%) scale(1.15) rotate(-8deg)', opacity: 1, offset: .2 }, { transform: 'translate(-50%,-50%) scale(1) rotate(-10deg)', opacity: 1, offset: .75 }, { transform: 'translate(-50%,-90%) scale(1) rotate(-10deg)', opacity: 0 }], { duration: 1100 });
  e.textContent = text;
}
/* ---------------------------------------------------------------- décors posés quand on choisit un style */
const LEAF = 'M0 0C9-15 28-17 42-2 29 11 9 13 0 0Z';
const palm = 'M-4 0C6-60 10-120 30-178l8 3C22-118 18-60 14 0zM34-176c-30-30-70-26-92 2 30-12 58-8 80 4-34-2-62 20-68 52 20-28 46-40 74-44-22 14-34 40-30 66 8-30 22-50 42-62 4 26 16 42 34 52-8-24-10-44-4-62 16 6 32 22 36 42 10-30-6-56-34-62 24-12 50-6 66 10-12-34-58-42-84-14 6-22 24-36 46-40-30-14-62 6-66 56z';
function sunset() {
  const stripes = Array.from({ length: 9 }, (_, i) => `<rect y="${232 + i * 14}" width="390" height="${1 + i * .8}"/>`).join('');
  const shine = Array.from({ length: 12 }, (_, i) => `<rect x="${195 - (24 + i * 9) / 2}" y="${404 + i * 13}" width="${24 + i * 9}" height="3" rx="1.5" opacity="${.8 - i * .05}" style="animation-delay:${-i * .3}s"/>`).join('');
  return `<svg viewBox="0 0 390 844" preserveAspectRatio="xMidYMid slice"><defs>
    <linearGradient id="cpk" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#2b1e63"/><stop offset=".18" stop-color="#8a3a94"/><stop offset=".32" stop-color="#ee6f8f"/><stop offset=".42" stop-color="#ffb07c"/><stop offset=".48" stop-color="#ffd9a0"/></linearGradient>
    <linearGradient id="cps" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#fff3b0"/><stop offset="1" stop-color="#ff4f86"/></linearGradient>
    <linearGradient id="cpw" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#7a3a8e"/><stop offset="1" stop-color="#2b1e63"/></linearGradient>
    <mask id="cpm" maskUnits="userSpaceOnUse" x="0" y="0" width="390" height="844"><rect width="390" height="844" fill="#fff"/><g class="stripes" fill="#000">${stripes}</g></mask></defs>
    <rect width="390" height="844" fill="url(#cpk)"/>
    <g mask="url(#cpm)"><circle cx="195" cy="262" r="178" fill="url(#cps)"/></g>
    <rect y="396" width="390" height="448" fill="url(#cpw)"/><g class="shine" fill="#ffd9a0">${shine}</g>
    <g fill="#241047"><g transform="translate(20 430) scale(.82)"><path class="palm" d="${palm}"/></g><g transform="translate(378 424) scale(-.95 .95)"><path class="palm" d="${palm}"/></g></g></svg>`;
}
const vu = () => {
  const ticks = Array.from({ length: 11 }, (_, i) => { const a = (-42 + i * 8.4) * Math.PI / 180; return `M${(52 + Math.sin(a) * 46).toFixed(1)} ${(66 - Math.cos(a) * 46).toFixed(1)}L${(52 + Math.sin(a) * (i % 5 ? 50 : 53)).toFixed(1)} ${(66 - Math.cos(a) * (i % 5 ? 50 : 53)).toFixed(1)}`; }).join('');
  return `<svg viewBox="0 0 104 72"><rect width="104" height="72" rx="6" fill="#8b877e"/><rect x="3" y="3" width="98" height="66" rx="4" fill="#f6e3b0"/><path d="${ticks}" stroke="#2a2018" stroke-width="1.2"/><path d="M71 27A46 46 0 0 1 83 35" fill="none" stroke="#b32f19" stroke-width="4"/><text x="52" y="52" font-family="Oswald" font-size="10" fill="#2a2018" text-anchor="middle">VU</text><path class="needle" d="M52 66V18" stroke="#1d1712" stroke-width="1.6"/><circle cx="52" cy="66" r="7" fill="#2a2018"/></svg>`;
};
const wreath = () => {
  const R = 87, leaves = Array.from({ length: 40 }, (_, i) => { const a = i / 40 * Math.PI * 2, s = .62 + ((i * 7) % 5) * .07; return `<g transform="translate(${(Math.cos(a) * R).toFixed(1)} ${(Math.sin(a) * R).toFixed(1)}) rotate(${(a * 180 / Math.PI + (i % 2 ? 55 : 125)).toFixed(0)}) scale(${s.toFixed(2)})"><path d="${LEAF}" fill="${['#2c4636', '#5d7d63', '#8fae8f'][i % 3]}"/></g>`; }).join('');
  return `<svg viewBox="-110 -110 220 220">${leaves}</svg>`;
};

let decor = [];
function add(parent, cls, html = '', before = null) {
  if (!parent) return null;
  const e = make(cls, html);
  if (before) parent.insertBefore(e, before); else parent.appendChild(e);
  decor.push(e);
  return e;
}
const DECOR = {
  facea(art) {
    add(art, 'fa-disc', '<i></i>', art.firstChild);
    add(art, 'fa-arm', '<svg viewBox="0 0 60 96" fill="none"><circle cx="46" cy="12" r="10" fill="#d9ccae" stroke="#2a1f17" stroke-width="2"/><path d="M46 12 40 56 16 82" stroke="#c9b98f" stroke-width="4" stroke-linecap="round"/><rect x="6" y="76" width="16" height="11" rx="2" fill="#c4502a" transform="rotate(-45 14 81)"/></svg>');
  },
  mixtape(art) { add(art, 'mx-shell', '<span>Sonora mix · C-90</span><div class="mx-win"><i></i><i></i></div><em></em>'); },
  aurore(art, np) { add(np, 'au-sky', '<i></i><i></i><i></i>', np.firstChild); },
  ampli(art) { add(art.parentElement, 'am-vu', vu() + vu()); },
  citypop(art, np) { add(np, 'cp-scene', sunset(), np.firstChild); },
  galerie(art, np) { add(np, 'ga-beam', '', np.firstChild); },
  herbier(art) { add(art, 'hb-wreath', wreath()); },
  sakura(art) {
    add(art, 'sa-moon', '', art.firstChild);
    for (const side of ['bas', 'haut']) add(art, `sa-spray ${side}`, '<img src="sakura/sprig.svg" alt="">');
  },
  glitch() {},
};
export function decorate() {
  decor.forEach((e) => e.remove()); decor = [];
  layer?.replaceChildren();
  const art = $('#np-art'), np = $('#np');
  if (art && np && DECOR[skin()]) DECOR[skin()](art, np);
  needles(true);
}

/* ---------------------------------------------------------------- ce qui suit le rythme (seulement écran de lecture ouvert) */
const level = (t, k = 0) => clamp(.3 + .42 * Math.max(0, Math.sin(t / 159 + k * .4)) ** 3 + .17 * Math.sin(t / 97 + k * 2.3) + .12 * Math.sin(t / 53 + k * 5.1));
const angle = [-42, -42];
let boost = 0;
function needles(rest) {
  const t = performance.now();
  boost *= .93;
  $$('.am-vu .needle').forEach((n, i) => {
    const target = rest ? -42 : -42 + clamp(level(t, i * 1.7) * .92 + boost) * 80;
    angle[i] += (target - angle[i]) * (rest ? 1 : .25);
    n.style.transform = `rotate(${angle[i].toFixed(1)}deg)`;
  });
}
let raf = 0;
const wantsBeat = () => lively() && npOpen() && !lyrOn() && isPlaying() && skin() === 'ampli';
function beat() {
  if (!wantsBeat()) { raf = 0; needles(true); return; }
  needles(false);
  raf = requestAnimationFrame(beat);
}
function wake() { if (!raf && wantsBeat()) raf = requestAnimationFrame(beat); }

/* ---------------------------------------------------------------- feuilles qui tombent (Herbier, bibliothèque) */
function fall() {
  if (skin() !== 'herbier' || !lively() || npOpen() || !isPlaying()) return;
  const color = ['#8fae8f', '#c8704a', '#d9b36c', '#5d7d63'][(Math.random() * 4) | 0], size = rnd(18, 28);
  const sway = rnd(20, 50), drift = rnd(-100, 40), h = innerHeight - 120;
  once('', `<svg viewBox="-2 -16 46 32" width="${size}" height="${size * .7}"><path d="${LEAF}" fill="${color}"/></svg>`, at(rnd(60, innerWidth - 40), -24),
    [0, .25, .5, .75, 1].map((k, i) => ({ transform: `translate(${drift * k + (i % 2 ? sway : -sway / 3)}px,${k * h}px) rotate(${(i % 2 ? 40 : -35) + k * 160}deg)`, opacity: k === 1 ? 0 : .85, offset: k })), { duration: rnd(6000, 9000), easing: 'ease-in-out' });
}

/* ---------------------------------------------------------------- sous le cerisier (Sakura) */
const PETAL = 'M0 0C-12-6-30-24-27-40C-25-51-14-55-7-50L0-43L7-50C14-55 25-51 27-40C30-24 12-6 0 0Z';
const PINKS = ['#f6a9c2', '#fbc9d8', '#e9799f', '#fff1f5'];
/** Un pétale qui descend en tournoyant jusqu'au-dessus de la barre du bas. */
function petal() {
  if (skin() !== 'sakura' || !lively() || (npOpen() && lyrOn()) || $('#sheets')?.childElementCount) return;
  if (document.getElementsByClassName('sa-petal').length >= 24) return; // même en enchaînant les morceaux, jamais un rideau de pétales
  const z = rnd(.4, 1), size = 9 + z * 12, h = innerHeight - 120, drift = rnd(-150, -10), phase = rnd(0, 6.3), turn = rnd(-320, 320), a0 = rnd(0, 360);
  const frames = [0, 1, 2, 3, 4, 5, 6].map((i) => {
    const k = i / 6;
    return { transform: `translate(${(drift * k + Math.sin(k * 9 + phase) * 16).toFixed(1)}px, ${(h * k).toFixed(1)}px) rotate(${(a0 + turn * k).toFixed(0)}deg) scaleX(${Math.max(.2, Math.abs(Math.cos(k * 8 + phase))).toFixed(2)})`, opacity: i === 0 || i === 6 ? 0 : (npOpen() ? .6 : .5 + z * .45), offset: k };
  });
  once('sa-petal', `<svg viewBox="-32 -56 64 57" width="${size.toFixed(1)}" height="${size.toFixed(1)}"><path d="${PETAL}" fill="${PINKS[(Math.random() * PINKS.length) | 0]}" stroke="rgba(196,70,115,.45)" stroke-width="2"/></svg>`,
    at(rnd(innerWidth * .15, innerWidth + 70), -20), frames, { duration: rnd(10000, 7000) * (1.35 - z * .35), easing: 'linear' });
}
const flurry = (n, step = 110) => { for (let i = 0; i < n; i++) setTimeout(petal, i * step); };
/** Une fleur qui s'ouvre, tourne et s'efface. */
function blossom(x, y, r, hold = 1600) {
  let lines = '';
  for (let i = 0; i < 9; i++) { const a = i / 9 * Math.PI * 2; lines += `M0 0L${(Math.cos(a) * 19).toFixed(1)} ${(Math.sin(a) * 19).toFixed(1)}`; }
  const petals = [0, 72, 144, 216, 288].map((a, i) => `<g transform="rotate(${a})"><path d="${PETAL}" fill="${i % 2 ? '#fbd0dd' : '#f7b0c7'}" stroke="#d96a93" stroke-width="1.6"/></g>`).join('');
  const f = once('sa-bloom', `<svg viewBox="-60 -60 120 120" width="${r * 2.4}" height="${r * 2.4}">${petals}<path d="${lines}" stroke="#b83b66" stroke-width="2.4" stroke-linecap="round"/><circle r="7" fill="#d99b38"/></svg>`,
    at(x, y), [{ transform: 'translate(-50%,-50%) rotate(0deg)', opacity: 1 }, { transform: 'translate(-50%,-50%) rotate(30deg)', opacity: 1, offset: .72 }, { transform: 'translate(-50%,-50%) rotate(44deg) scale(1.12)', opacity: 0 }], { duration: hold });
  stagger($$('g > path', f), [{ transform: 'scale(.1)', opacity: 0 }, { transform: 'scale(1)', opacity: 1 }], { duration: 520, easing: 'cubic-bezier(.3,1.5,.5,1)' }, 55);
}

/* ---------------------------------------------------------------- arrivée sur une page */
const PAGE = {
  facea(h, items) {
    play(h, [{ transform: 'translateY(30px)', opacity: 0 }, { transform: 'none', opacity: 1 }], { duration: 480, easing: EASE });
    stagger(items, [{ transform: 'perspective(520px) rotateX(-88deg)', opacity: 0 }, { transform: 'perspective(520px) rotateX(14deg)', opacity: 1, offset: .68 }, { transform: 'perspective(520px) rotateX(0deg)', opacity: 1 }], { duration: 460 }, 50, 90);
  },
  mixtape(h, items) {
    play(h, [{ clipPath: 'inset(0 100% 0 0)' }, { clipPath: 'inset(0 0% 0 0)' }], { duration: 520, easing: 'cubic-bezier(.6,0,.35,1)' });
    stagger(items, [{ transform: 'translateX(-40px)', opacity: 0 }, { transform: 'translateX(5px)', opacity: 1, offset: .7 }, { transform: 'translateX(0)', opacity: 1 }], { duration: 380 }, 55, 180);
    stagger(items.map((r) => $('.cv', r)).filter(Boolean), [{ scale: '0', rotate: '-30deg' }, { scale: '1', rotate: '0deg' }], { duration: 280, easing: 'cubic-bezier(.3,1.6,.5,1)' }, 60, 320);
  },
  aurore(h, items) {
    play(h, [{ filter: 'blur(12px)', opacity: 0, transform: 'translateY(16px)' }, { filter: 'blur(0px)', opacity: 1, transform: 'none' }], { duration: 650, easing: EASE });
    stagger(items, [{ opacity: 0, filter: 'blur(8px)', transform: 'translateY(28px)' }, { opacity: 1, filter: 'blur(0px)', transform: 'translateY(0)' }], { duration: 620 }, 55, 120);
  },
  ampli(h, items) {
    play(h, [{ letterSpacing: '.6em', opacity: 0 }, { letterSpacing: '.12em', opacity: 1 }], { duration: 620, easing: EASE });
    play($('#scroller #list, #scroller .plain'), [{ filter: 'brightness(.08) saturate(.3)' }, { filter: 'brightness(.7)', offset: .2 }, { filter: 'brightness(.2)', offset: .28 }, { filter: 'brightness(1.6)', offset: .52 }, { filter: 'brightness(.82)', offset: .62 }, { filter: 'brightness(1)' }], { duration: 950 });
    stagger(items, [{ opacity: 0, textShadow: '0 0 18px #ffb04a' }, { opacity: 1, textShadow: '0 0 18px #ffb04a', offset: .3 }, { opacity: 1, textShadow: '0 0 0 rgba(255,176,74,0)' }], { duration: 600, easing: 'linear' }, 60, 420);
  },
  citypop(h, items) {
    play(h, [{ transform: 'translateX(-60px)', opacity: 0 }, { transform: 'translateX(8px)', opacity: 1, offset: .7 }, { transform: 'none', opacity: 1 }], { duration: 640, easing: EASE });
    stagger(items, [{ transform: 'translateX(90px)', opacity: 0 }, { transform: 'translateX(-6px)', opacity: 1, offset: .75 }, { transform: 'translateX(0)', opacity: 1 }], { duration: 460 }, 45, 150);
  },
  galerie(h, items) {
    play(h, [{ opacity: 0, letterSpacing: '.18em' }, { opacity: 1, letterSpacing: '-.01em' }], { duration: 1100, easing: EASE });
    stagger(items, [{ opacity: 0, transform: 'translateY(14px)' }, { opacity: 1, transform: 'none' }], { duration: 800 }, 90, 250);
    if (h) { const r = box(h); once('', '', { left: `${r.left}px`, top: `${r.bottom + 4}px`, width: `${Math.max(120, r.width)}px`, height: '1px', background: 'linear-gradient(90deg,#c8a45d,#fff0c4)', boxShadow: '0 0 8px rgba(255,226,160,.7)', transformOrigin: 'left' }, [{ transform: 'scaleX(0)', opacity: 1 }, { transform: 'scaleX(1)', opacity: 1, offset: .65 }, { transform: 'scaleX(1)', opacity: 0 }], { duration: 1500, easing: EASE }); }
  },
  herbier(h, items) {
    play(h, [{ transform: 'translateY(26px) scaleY(.2)', opacity: 0 }, { transform: 'translateY(-4px) scaleY(1.08)', opacity: 1, offset: .7 }, { transform: 'none', opacity: 1 }], { duration: 620, easing: EASE });
    stagger(items, [{ transform: 'translateY(34px) scale(.92)', opacity: 0 }, { transform: 'translateY(-4px) scale(1.012)', opacity: 1, offset: .68 }, { transform: 'translateY(0) scale(1)', opacity: 1 }], { duration: 600 }, 65, 150);
    for (let i = 0; i < 3; i++) setTimeout(fall, i * 220);
  },
  sakura(h, items) {
    play(h, [{ opacity: 0, filter: 'blur(6px)', transform: 'translate(14px,-16px) rotate(5deg)' }, { opacity: 1, filter: 'blur(0px)', transform: 'translate(0,0) rotate(0deg)' }], { duration: 720, easing: EASE });
    stagger(items, [{ opacity: 0, transform: 'translate(40px,-18px) rotate(2.2deg)' }, { opacity: 1, transform: 'translate(-4px,2px) rotate(-.3deg)', offset: .7 }, { opacity: 1, transform: 'translate(0,0) rotate(0deg)' }], { duration: 720 }, 60, 140);
    flurry(4, 130);
  },
};
export function page() {
  if (!moving() || !PAGE[skin()]) return;
  const h = $('#scroller .hd h1, #scroller .det h2, #scroller .empty h2');
  PAGE[skin()](h, $$('#scroller .row, #scroller .card, #scroller .card-set').slice(0, 10));
}

/* ---------------------------------------------------------------- changement de morceau */
const current = () => (npOpen() ? (lyrOn() ? null : $('#np-cv')) : $('#mini-cv'));
const meta = () => (npOpen() ? [$('#np-t'), $('#np-a')] : [$('#mini-t'), $('#mini-a')]);
const fadeUp = () => stagger(meta().filter(Boolean), [{ opacity: 0, transform: 'translateY(12px)' }, { opacity: 1, transform: 'translateY(0)' }], { duration: 480 }, 90, 150);
const TRACK = {
  facea(cov, big) {
    play(cov, [{ transform: 'translate(-46px,-30px) rotate(-100deg)', opacity: 0 }, { transform: 'translate(0,0) rotate(0deg)', opacity: 1 }], { duration: 640, easing: EASE });
    if (big) play($('.fa-disc'), [{ transform: 'translateX(-28%)' }, { transform: 'translateX(0)' }], { duration: 900, delay: 180, fill: 'backwards', easing: EASE });
    fadeUp();
  },
  mixtape(cov, big) {
    const art = big ? $('#np-art') : cov;
    play(art, [{ transform: 'translateY(-70px) rotate(-14deg)', opacity: 0 }, { transform: 'translateY(8px) rotate(1deg)', opacity: 1, offset: .72 }, { transform: 'translateY(-4px)', offset: .86 }, { transform: 'none', opacity: 1 }], { duration: 640, easing: 'ease-in-out' });
    if (art) setTimeout(() => { if (!art.isConnected) return; const r = box(art); word('CLAC !', Math.min(r.right - 20, innerWidth - 60), r.top, { color: '#1d2a44' }); }, 470);
    fadeUp();
  },
  aurore(cov) {
    if (cov) { const [x, y] = mid(cov); const hue = 200 + rnd(0, 140); ring('au-ring', x, y, 4, 0, `hsl(${hue} 90% 75%)`); ring('au-ring', x, y, 7, 180, `hsl(${hue + 40} 90% 75%)`); ring('au-ring', x, y, 11, 380, `hsl(${hue + 80} 90% 75%)`); }
    play(cov, [{ scale: '1' }, { scale: '.6', offset: .3 }, { scale: '1.12', offset: .65 }, { scale: '1' }], { duration: 700 });
    stagger(meta().filter(Boolean), [{ opacity: 0, filter: 'blur(8px)', transform: 'translateX(-14px)' }, { opacity: 1, filter: 'blur(0px)', transform: 'translateX(0)' }], { duration: 600 }, 90, 160);
  },
  ampli(cov) {
    boost = 1.1;
    if (cov) {
      const n = once('am-noise', '<canvas width="120" height="120"></canvas>', rectStyle(box(cov)), [{ opacity: 1 }, { opacity: .8, offset: .6 }, { opacity: 0 }], { duration: 480 });
      const g = $('canvas', n).getContext('2d'), img = g.createImageData(120, 120);
      const draw = () => { for (let i = 0; i < img.data.length; i += 4) { const v = Math.random(); img.data[i] = 255 * v; img.data[i + 1] = 170 * v; img.data[i + 2] = 70 * v; img.data[i + 3] = v > .55 ? 190 : 60; } g.putImageData(img, 0, 0); };
      draw(); [70, 140, 210, 280, 350].forEach((ms) => setTimeout(draw, ms));
    }
    stagger(meta().filter(Boolean), [{ clipPath: 'inset(0 100% 0 0)' }, { clipPath: 'inset(0 0% 0 0)' }], { duration: 600, easing: 'steps(14, end)' }, 120, 200);
  },
  citypop(cov, big) {
    const host = big ? $('#np-art') : $('#mini');
    if (host) {
      const w = once('cp-wipe', '<i></i><i></i><i></i>', rectStyle(box(host)), [{ opacity: 1 }, { opacity: 1 }], { duration: 1000 });
      $$('i', w).forEach((s, i) => s.animate([{ transform: 'translateX(-160%) skewX(-22deg)' }, { transform: 'translateX(460%) skewX(-22deg)' }], { duration: 760, delay: i * 85, fill: 'both', easing: 'cubic-bezier(.6,0,.4,1)' }));
    }
    play(cov, [{ rotate: '0deg' }, { rotate: '360deg' }], { duration: 850, easing: EASE });
    if (cov) setTimeout(() => { if (!cov.isConnected) return; const [x, y] = mid(cov); burst(x, y, 7, 'cp-bit', (e) => { e.textContent = '✦'; e.style.color = ['#e2457c', '#0f9d9a', '#ffb36b'][(Math.random() * 3) | 0]; e.style.fontSize = `${rnd(12, 24)}px`; }, { dist: [30, big ? 170 : 50], gravity: 0 }); }, 300);
    fadeUp();
  },
  galerie(cov, big) {
    play(cov, [{ filter: 'brightness(.1)' }, { filter: 'brightness(.1)', offset: .15 }, { filter: 'brightness(1.3)', offset: .55 }, { filter: 'brightness(1)' }], { duration: 1500 });
    stagger(meta().filter(Boolean), [{ opacity: 0, transform: 'translateY(10px)' }, { opacity: 1, transform: 'none' }], { duration: 800 }, 160, 350);
    if (big && cov && Q.cur) {
      const r = box(cov);
      const c = once('ga-card', '<small>Sonora · collection</small><b></b><span></span>', at(r.left + r.width / 2, r.bottom - 16), [
        { opacity: 0, transform: 'translate(-50%,-70%)' }, { opacity: 1, transform: 'translate(-50%,-100%)', offset: .12 }, { opacity: 1, transform: 'translate(-50%,-100%)', offset: .85 }, { opacity: 0, transform: 'translate(-50%,-110%)' },
      ], { duration: 3200, easing: 'ease-out' });
      $('b', c).textContent = Q.cur.title; $('span', c).textContent = Q.cur.artist;
    }
  },
  herbier(cov, big) {
    if (cov) { const [x, y] = mid(cov); bloom(x, y, big ? 60 : 22, 10, 1500); }
    play(cov, [{ scale: '1' }, { scale: '.5', offset: .25 }, { scale: '1.1', offset: .65 }, { scale: '1' }], { duration: 760 });
    if (big) stagger($$('.hb-wreath path'), [{ transform: 'scale(0)' }, { transform: 'scale(1)' }], { duration: 420, easing: 'cubic-bezier(.3,1.6,.5,1)' }, 18, 150);
    fadeUp();
  },
  sakura(cov, big) {
    if (cov) { const [x, y] = mid(cov); blossom(x, y, big ? 72 : 24, big ? 1600 : 1300); }
    play(cov, [{ scale: '1', rotate: '0deg' }, { scale: '.5', rotate: '-40deg', offset: .3 }, { scale: '1.1', rotate: '8deg', offset: .7 }, { scale: '1', rotate: '0deg' }], { duration: 760 });
    flurry(big ? 9 : 5, 90);
    fadeUp();
  },
};
function bloom(x, y, r, n = 9, hold = 1600) {
  const size = r * 2 + 40;
  const f = once('', `<svg viewBox="${-size / 2} ${-size / 2} ${size} ${size}" width="${size}" height="${size}">${Array.from({ length: n }, (_, i) => `<g transform="rotate(${i * 360 / n})"><path d="M0 ${-r * .45}C${r * .42} ${-r * .62} ${r * .34} ${-r * 1.05} 0 ${-r * 1.18}C${-r * .34} ${-r * 1.05} ${-r * .42} ${-r * .62} 0 ${-r * .45}Z" fill="${i % 2 ? '#c8704a' : '#e39a74'}"/></g>`).join('')}</svg>`,
    at(x, y), [{ transform: 'translate(-50%,-50%) rotate(0deg)', opacity: 1 }, { transform: 'translate(-50%,-50%) rotate(24deg)', opacity: 1, offset: .72 }, { transform: 'translate(-50%,-50%) rotate(34deg)', opacity: 0 }], { duration: hold });
  stagger($$('path', f), [{ transform: 'scale(.1) rotate(-60deg)', opacity: 0 }, { transform: 'scale(1) rotate(0deg)', opacity: 1 }], { duration: 520, easing: 'cubic-bezier(.3,1.6,.5,1)' }, 45);
}
export function track() {
  wake();
  if (!moving() || !TRACK[skin()]) return;
  const big = npOpen();
  TRACK[skin()](current(), big);
}

/* ---------------------------------------------------------------- favori */
const LIKE = {
  facea(x, y) {
    once('', `<svg viewBox="0 0 120 120" width="130" height="130"><defs><path id="fa-c" d="M60 60m-42 0a42 42 0 1 1 84 0a42 42 0 1 1-84 0"/></defs><circle cx="60" cy="60" r="56" fill="#f2e9d8" fill-opacity=".92" stroke="#b0431f" stroke-width="3"/><circle cx="60" cy="60" r="31" fill="none" stroke="#b0431f" stroke-width="1.5"/><text font-family="DM Sans" font-size="12.5" font-weight="700" letter-spacing="2" fill="#b0431f"><textPath href="#fa-c" textLength="260">COUP DE CŒUR ✦ COUP DE CŒUR ✦</textPath></text><path d="M60 76C38 62 41 45 52 45c5 0 7 3 8 6 1-3 3-6 8-6 11 0 14 17-8 31z" fill="#b0431f"/></svg>`,
      at(clamp(x - 60, 76, innerWidth - 76), clamp(y - 30, 90, innerHeight - 90)), [
        { transform: 'translate(-50%,-50%) scale(2.6) rotate(-50deg)', opacity: 0 },
        { transform: 'translate(-50%,-50%) scale(.88) rotate(-9deg)', opacity: 1, offset: .16 },
        { transform: 'translate(-50%,-50%) scale(1) rotate(-13deg)', opacity: 1, offset: .24 },
        { transform: 'translate(-50%,-50%) scale(1) rotate(-13deg)', opacity: 1, offset: .8 },
        { transform: 'translate(-50%,-95%) scale(.96) rotate(-13deg)', opacity: 0 },
      ], { duration: 1700 });
  },
  mixtape(x, y) {
    const s = once('mx-heart', '<svg viewBox="0 0 80 70" width="66" height="58"><path d="M40 60C14 46 3 31 8 18c5-12 23-13 32 3 8-18 29-18 33-3 4 17-12 31-35 45-20-12-28-24-27-37"/></svg>', { ...at(x, y), translate: '-50% -50%' }, [{ opacity: 1 }, { opacity: 1, offset: .8 }, { opacity: 0 }], { duration: 1800 });
    const p = $('path', s), len = p.getTotalLength();
    p.style.strokeDasharray = len;
    p.animate([{ strokeDashoffset: len }, { strokeDashoffset: 0 }], { duration: 560, easing: 'ease-in-out' });
    setTimeout(() => word('j’adore !', clamp(x - 86, 70, innerWidth - 70), y - 24), 450);
  },
  aurore(x, y) {
    ring('au-ring', x, y, 3.2); ring('au-ring', x, y, 5, 120);
    burst(x, y, 22, '', (e, i) => { const col = ['#ff6fb1', '#7b5cff', '#2fd3c9', '#ffd27a'][i % 4], s = rnd(4, 9); Object.assign(e.style, { width: `${s}px`, height: `${s}px`, borderRadius: '50%', background: col, boxShadow: `0 0 12px 3px ${col}` }); }, { dist: [30, 120], dur: [800, 1500], gravity: -26 });
  },
  ampli(x, y) {
    once('am-lamp', '', { ...at(x, y), translate: '-50% -50%' }, [{ opacity: 0 }, { opacity: 1, offset: .08 }, { opacity: .15, offset: .13 }, { opacity: .9, offset: .2 }, { opacity: .4, offset: .24 }, { opacity: 1, offset: .34 }, { opacity: .92, offset: .75 }, { opacity: 0 }], { duration: 1900 });
    boost = 1.1;
  },
  citypop(x, y) {
    burst(x, y, 18, 'cp-bit', (e, i) => { e.textContent = i % 3 === 0 ? '♥' : '✦'; e.style.color = ['#e2457c', '#0f9d9a', '#ffb36b', '#7b5cff'][i % 4]; e.style.fontSize = `${rnd(18, 32)}px`; }, { dist: [30, 100], dur: [900, 1500], gravity: -80 });
  },
  galerie(x, y) {
    ring('ga-ring', x, y, 2.6); ring('ga-ring', x, y, 3.8, 160);
    burst(x, y, 20, 'ga-flake', () => {}, { dist: [30, 100], dur: [1100, 2000], gravity: 70 });
  },
  herbier(x, y) {
    bloom(x, y, 19, 7);
    burst(x, y, 16, 'hb-petal', (e, i) => { e.style.background = ['#c8704a', '#e39a74', '#f0c4a8', '#d9b36c'][i % 4]; }, { dist: [40, 100], dur: [1000, 1800], gravity: 90 });
  },
  sakura(x, y) {
    // sceau « j'aime », comme au bas d'une estampe
    once('sa-hanko', '<b>好き</b><i>♥</i>', at(clamp(x - 62, 48, innerWidth - 48), clamp(y - 24, 90, innerHeight - 90)), [
      { transform: 'translate(-50%,-50%) scale(2.3) rotate(-18deg)', opacity: 0 },
      { transform: 'translate(-50%,-50%) scale(.9) rotate(-7deg)', opacity: 1, offset: .15 },
      { transform: 'translate(-50%,-50%) scale(1) rotate(-6deg)', opacity: 1, offset: .24 },
      { transform: 'translate(-50%,-50%) scale(1) rotate(-6deg)', opacity: 1, offset: .8 },
      { transform: 'translate(-50%,-90%) scale(.96) rotate(-6deg)', opacity: 0 },
    ], { duration: 1600 });
    blossom(x, y, 21, 1300);
    burst(x, y, 16, 'sa-bit', (e, i) => { e.style.background = PINKS[i % PINKS.length]; }, { dist: [36, 100], dur: [1000, 1800], gravity: 80 });
  },
};
export function like(el) {
  if (!moving() || !LIKE[skin()] || !el || !el.isConnected) return;
  const [x, y] = mid(el);
  LIKE[skin()](x, y);
}

/* ---------------------------------------------------------------- écran de lecture : ouverture */
export function np(open) {
  if (!open) { layer?.replaceChildren(); return; }
  wake();
  if (!moving()) return;
  const s = skin(), cov = $('#np-cv');
  if (s === 'facea') play($('.fa-disc'), [{ transform: 'translateX(-28%)' }, { transform: 'translateX(0)' }], { duration: 1000, delay: 260, fill: 'backwards', easing: EASE });
  else if (s === 'aurore') stagger([cov, $('#np-t'), $('#np-a')], [{ opacity: 0, filter: 'blur(20px)', transform: 'translateY(24px)' }, { opacity: 1, filter: 'blur(0px)', transform: 'translateY(0)' }], { duration: 750 }, 120, 100);
  else if (s === 'ampli') stagger($$('.am-vu svg'), [{ opacity: 0, filter: 'brightness(.2)' }, { opacity: 1, filter: 'brightness(1.5)', offset: .6 }, { opacity: 1, filter: 'brightness(1)' }], { duration: 900 }, 160, 250);
  else if (s === 'citypop') play($('#np-art'), [{ transform: 'translateY(60px) rotate(-7deg)', opacity: 0 }, { transform: 'none', opacity: 1 }], { duration: 800, fill: 'backwards', easing: EASE });
  else if (s === 'galerie') play($('#np-art'), [{ filter: 'brightness(.1)' }, { filter: 'brightness(.1)', offset: .2 }, { filter: 'brightness(1.3)', offset: .55 }, { filter: 'brightness(1)' }], { duration: 1600 });
  else if (s === 'herbier') stagger($$('.hb-wreath path'), [{ transform: 'scale(0)' }, { transform: 'scale(1)' }], { duration: 480, easing: 'cubic-bezier(.3,1.6,.5,1)' }, 26, 250);
  else if (s === 'mixtape') play($('#np-art'), [{ transform: 'translateY(40px) rotate(4deg)', opacity: 0 }, { transform: 'none', opacity: 1 }], { duration: 600, delay: 100, fill: 'backwards', easing: EASE });
  else if (s === 'sakura') {
    play($('.sa-moon'), [{ opacity: 0, scale: '.7' }, { opacity: 1, scale: '1' }], { duration: 1100, fill: 'backwards', easing: EASE });
    stagger($$('.sa-spray'), [{ opacity: 0, scale: '.3' }, { opacity: 1, scale: '1' }], { duration: 760, easing: 'cubic-bezier(.3,1.4,.5,1)' }, 160, 220);
    flurry(5, 160);
  }
}

export function initAnim() {
  bus.addEventListener('state', wake);
  bus.addEventListener('time', wake);
  document.addEventListener('visibilitychange', () => { if (document.hidden) layer?.replaceChildren(); else wake(); });
  setInterval(fall, 2600);
  setInterval(() => { if (Math.random() < (isPlaying() ? 1 : .4)) petal(); }, 650); // les pétales tombent même en pause, plus rares
  decorate();
}
