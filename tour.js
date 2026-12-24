// Visite guidée : entoure un élément du vrai écran, l'explique et change d'écran toute seule.
// Le reste de l'appli ne réagit pas pendant une explication ; sur une étape « à toi de jouer »,
// l'élément entouré reste touchable. La visite s'efface tant qu'une feuille du bas est ouverte.
import { STEPS } from './help.js';
import { $ } from './util.js';
import { icon } from './icons.js';

let run = null; // visite en cours

const PAD = 5;    // marge autour de l'élément entouré
const GAP = 12;   // entre l'élément et la bulle

export const isTouring = () => !!run;

export function startTour(ctx) {
  if (run) return;
  closeOffer();
  const steps = STEPS.filter((s) => !s.when || s.when(ctx));
  const root = document.createElement('div');
  root.id = 'tour';
  root.innerHTML = `<div class="tour-shade"></div><div class="tour-shade"></div><div class="tour-shade"></div><div class="tour-shade"></div>
    <div class="tour-lock"></div><div class="tour-hole"></div>
    <div class="tour-card" role="dialog" aria-labelledby="tour-title">
      <div class="tour-top"><span class="tour-n"></span><button class="ico-b" data-tour="quit" aria-label="Quitter le tutoriel">${icon('x', 18)}</button></div>
      <h3 id="tour-title"></h3><div class="tour-text"></div><div class="tour-try"></div>
      <button class="link" data-tour="action"></button>
      <div class="tour-btns"><button class="btn" data-tour="prev">Précédent</button><button class="btn pri" data-tour="next">Suivant</button></div>
    </div>`;
  document.body.appendChild(root);

  run = {
    ctx, steps, root, i: 0, ok: false, raf: 0, layout: '',
    before: { tab: ctx.S.tab, stack: ctx.S.stack.map((v) => ({ ...v })), np: ctx.S.npOpen },
  };
  root.addEventListener('click', (e) => {
    e.stopPropagation();
    const b = e.target.closest('[data-tour]');
    if (!b) return;
    const what = b.dataset.tour;
    if (what === 'quit') end(false);
    else if (what === 'prev') show(run.i - 1);
    else if (what === 'next') next();
    else if (what === 'action') doAction();
  });
  document.addEventListener('click', onTap, true);
  show(0);
  run.raf = requestAnimationFrame(frame);
}

function next() { if (run.i + 1 < run.steps.length) show(run.i + 1); else end(true); }

// sur une étape « à toi de jouer », on retient ce qui a été touché dans l'élément entouré
function onTap(e) {
  if (!run) return;
  const step = run.steps[run.i];
  const el = step.done && targetOf(step);
  if (el && el.contains(e.target)) run.ctx.tapped = e.target;
}

function show(i) {
  if (i < 0 || i >= run.steps.length) return;
  const { ctx, root } = run;
  const step = run.steps[i];
  run.i = i; run.ok = false; run.layout = ''; ctx.tapped = null;

  // amener le bon écran
  if (!(step.np && ctx.P.Q.cur) && ctx.S.npOpen) ctx.closeNp();
  if (step.tab && (ctx.S.tab !== step.tab || ctx.S.stack.length)) ctx.goTab(step.tab);
  if (step.np && ctx.P.Q.cur && !ctx.S.npOpen) ctx.openNp();

  const q = (s) => root.querySelector(s);
  q('h3').textContent = step.title;
  q('.tour-text').innerHTML = step.text;
  q('.tour-n').textContent = `Tutoriel · ${i + 1} / ${run.steps.length}`;
  q('[data-tour="prev"]').disabled = i === 0;
  q('[data-tour="next"]').textContent = i + 1 === run.steps.length ? 'Terminer' : 'Suivant';
  const action = q('[data-tour="action"]');
  action.textContent = step.action ? step.action.label : '';
  action.style.display = step.action ? '' : 'none';
  root.classList.toggle('try', !!step.done);
  q('.tour-card').scrollTop = 0;
  paintTry();
  // l'écran change (et peut s'animer) : on amène l'élément dans la partie visible un peu après
  for (const ms of [30, 400]) setTimeout(() => { if (run && run.steps[run.i] === step) reveal(targetOf(step)); }, ms);
}

function paintTry() {
  const step = run.steps[run.i];
  const el = run.root.querySelector('.tour-try');
  el.style.display = step.done ? '' : 'none';
  el.classList.toggle('ok', run.ok);
  el.textContent = !step.done ? '' : run.ok ? '✓ C’est ça !' : 'À toi de jouer (ou passe avec « Suivant »)';
}

function targetOf(step) {
  const el = step.target ? step.target(run.ctx) : null;
  if (!el) return null;
  const b = el.getBoundingClientRect();
  return b.width > 4 && b.height > 4 ? el : null;
}

/** Fait défiler la page si l'élément est hors champ (scrollIntoView déplacerait toute la fenêtre). */
function reveal(el) {
  const sc = $('#scroller');
  if (!el || !sc || !sc.contains(el)) return;
  const b = el.getBoundingClientRect(), s = sc.getBoundingClientRect();
  if (b.top < s.top + 8 || b.bottom > s.bottom - 8) sc.scrollTop += b.top - s.top - Math.max(12, (s.height - b.height) / 2);
  // petit écran : si la bulle ne tient ni au-dessus ni au-dessous, l'élément remonte en haut pour lui laisser la place
  const c = el.getBoundingClientRect(), need = cardHeight() + GAP + PAD;
  if (c.bottom + need > s.bottom && c.top - need < s.top) sc.scrollTop += c.top - s.top - 14;
}

/** Hauteur que prendrait la bulle avec tout son texte. */
function cardHeight() {
  const card = run.root.querySelector('.tour-card'), text = card.querySelector('.tour-text');
  return card.offsetHeight + text.scrollHeight - text.clientHeight;
}

/** À chaque image : l'élément peut avoir été redessiné, déplacé ou animé. */
function frame() {
  if (!run) return;
  const step = run.steps[run.i];
  const hidden = $('#sheets').childElementCount > 0;
  run.root.classList.toggle('off', hidden);
  if (!hidden) {
    place(targetOf(step));
    if (step.done && !run.ok && step.done(run.ctx)) { run.ok = true; run.layout = ''; paintTry(); }
  }
  run.raf = requestAnimationFrame(frame);
}

function box(el, x, y, w, h) {
  Object.assign(el.style, { left: `${x}px`, top: `${y}px`, width: `${Math.max(0, w)}px`, height: `${Math.max(0, h)}px` });
}

function place(el) {
  const W = run.root.clientWidth, H = run.root.clientHeight;
  const cs = getComputedStyle(run.root);
  const top = parseFloat(cs.paddingTop) + 8, bottom = H - parseFloat(cs.paddingBottom) - 8; // hors encoche et barre du bas
  let r = null;
  if (el) {
    const b = el.getBoundingClientRect();
    r = { l: Math.max(1, b.left - PAD), t: Math.max(1, b.top - PAD), r: Math.min(W - 1, b.right + PAD), b: Math.min(H - 1, b.bottom + PAD) };
    if (r.r - r.l < 8 || r.b - r.t < 8) r = null;
  }
  const card = run.root.querySelector('.tour-card');
  const ch = cardHeight();
  const key = JSON.stringify([r && [r.l, r.t, r.r, r.b].map(Math.round), W, H, ch]);
  if (key === run.layout) return;
  run.layout = key;

  // téléphone couché, ni place au-dessus ni au-dessous : la bulle va à droite et le cadre s'arrête avant elle
  const side = !!r && W > H && ch > bottom - r.b - GAP && ch > r.t - GAP - top;
  const cw = Math.min(380, Math.round(W / 2));
  if (side) r.r = Math.max(r.l + 8, Math.min(r.r, W - cw - 12 - GAP));
  Object.assign(card.style, side ? { left: 'auto', right: 'calc(env(safe-area-inset-right, 0px) + 12px)', width: `${cw}px`, margin: '0' } : { left: '', right: '', width: '', margin: '' });

  const [up, down, left, right] = run.root.querySelectorAll('.tour-shade');
  const hole = run.root.querySelector('.tour-hole'), lock = run.root.querySelector('.tour-lock');
  if (!r) {
    box(up, 0, 0, W, H); box(down, 0, 0, 0, 0); box(left, 0, 0, 0, 0); box(right, 0, 0, 0, 0);
    hole.style.display = 'none'; lock.style.display = 'none';
  } else {
    box(up, 0, 0, W, r.t); box(down, 0, r.b, W, H - r.b); box(left, 0, r.t, r.l, r.b - r.t); box(right, r.r, r.t, W - r.r, r.b - r.t);
    hole.style.display = ''; box(hole, r.l, r.t, r.r - r.l, r.b - r.t);
    lock.style.display = run.steps[run.i].done ? 'none' : ''; box(lock, r.l, r.t, r.r - r.l, r.b - r.t);
  }

  // la bulle : sous l'élément, sinon au-dessus ; à l'étroit, elle prend le plus grand côté et son texte défile
  let y, max = bottom - top;
  if (!r || side) y = (H - ch) / 2;
  else {
    const below = bottom - r.b - GAP, above = r.t - GAP - top;
    if (ch <= below) y = r.b + GAP;
    else if (ch <= above) y = r.t - GAP - ch;
    else if (Math.max(below, above) >= 210) { max = Math.max(below, above); y = below >= above ? r.b + GAP : top; }
    else y = (r.t + r.b) / 2 > H / 2 ? top : bottom - ch;
  }
  card.style.maxHeight = `${Math.round(max)}px`;
  card.style.top = `${Math.round(Math.max(top, Math.min(y, bottom - Math.min(ch, max))))}px`;
}

function doAction() {
  const act = run.steps[run.i].action.act;
  const { ctx } = run;
  if (act === 'faq') { end(true, { restore: false }); ctx.openFaq(); }
}

function end(completed, { restore = true } = {}) {
  if (!run) return;
  const { ctx, root, before, raf } = run;
  cancelAnimationFrame(raf);
  document.removeEventListener('click', onTap, true);
  root.remove();
  run = null;
  if (restore) {
    if (ctx.S.npOpen && !before.np) ctx.closeNp();
    ctx.S.tab = before.tab; ctx.S.stack = before.stack; ctx.render();
  }
  ctx.onEnd(completed);
}

/** Proposition discrète au premier lancement. */
export function offerTour(start) {
  if (run || $('#tour-offer')) return;
  const el = document.createElement('div');
  el.id = 'tour-offer';
  el.innerHTML = `<b>Découvrir Sonora Mobile</b><p>Un tutoriel d’une minute montre ce qui change sur le téléphone. Tu le retrouveras ensuite dans Réglages.</p>
    <div><button class="btn pri" data-o="go">Commencer</button><button class="btn" data-o="later">Plus tard</button></div>`;
  el.addEventListener('click', (e) => {
    e.stopPropagation();
    const b = e.target.closest('[data-o]');
    if (!b) return;
    el.remove();
    if (b.dataset.o === 'go') start();
  });
  document.body.appendChild(el);
}
export function closeOffer() { const el = $('#tour-offer'); if (el) el.remove(); }
