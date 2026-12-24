// Les styles de l'appli (les mêmes que sur Sonora PC) : liste, changement, pochettes de remplacement.
// « Néon » est l'apparence d'origine (styles.css) ; les autres sont posés par-dessus (skins.css).
export const SKINS = [
  { id: 'glitch', name: 'Néon', desc: 'L’apparence d’origine', top: '#04050a', bg: '#04050a', fg: '#e8f0ff', pal: ['#00e5ff', '#ff2bd6', '#ff2a55'] },
  { id: 'facea', name: 'Face A', desc: 'Disque vinyle', top: '#2a1f17', bg: '#f2e9d8', fg: '#2a1f17', pal: ['#c4502a', '#f2e9d8', '#e3a72f', '#24564f', '#2a1f17'] },
  { id: 'mixtape', name: 'Mixtape', desc: 'Cassette années 80', top: '#1d2a44', bg: '#e7e1d4', fg: '#1d2a44', pal: ['#e4572e', '#fbf6e8', '#f3a712', '#12908e', '#1d2a44'] },
  { id: 'aurore', name: 'Aurore', desc: 'Verre et lumières', top: '#0a0b1e', bg: '#0a0b1e', fg: '#f4f3ff', pal: ['#2a2260', '#7b5cff', '#2fd3c9', '#ff6fb1', '#ffb86b'], kind: 'orb' },
  { id: 'ampli', name: 'Ampli 74', desc: 'Bois et vumètres', top: '#4a2a15', bg: '#d9d7d2', fg: '#2a2018', pal: ['#2a2018', '#e8943a', '#f6e3b0', '#8c3b22', '#3f5a4a'] },
  { id: 'citypop', name: 'City Pop', desc: 'Coucher de soleil', top: '#2b1e63', bg: '#2b1e63', fg: '#ffffff', pal: ['#ff7a9c', '#ffe3c2', '#0f9d9a', '#3b2a78', '#ffb36b'] },
  { id: 'galerie', name: 'Galerie', desc: 'Noir, ivoire et or', top: '#15120e', bg: '#1a1611', fg: '#efe8da', pal: ['#2b3a3a', '#c8a45d', '#7a3b2e', '#e6dcc6', '#1d2435'] },
  { id: 'herbier', name: 'Herbier', desc: 'Vert et feuillages', top: '#2c4636', bg: '#e9ecdf', fg: '#24372b', pal: ['#c8704a', '#f7f2e6', '#2c4636', '#d9b36c', '#9db09a'] },
  { id: 'sakura', name: 'Sakura', desc: 'Cerisier en fleurs', top: '#52213d', bg: '#fde4ec', fg: '#45152d', pal: ['#f6b8cd', '#fff4f7', '#d9537e', '#8e2f55', '#fbd6e1'], kind: 'bloom' },
];
export const skinOf = (id) => SKINS.find((x) => x.id === id) || SKINS[0];
export const currentSkin = () => document.documentElement.dataset.skin || 'glitch';

/* ---------- pochettes de remplacement, aux couleurs du style (morceaux sans image) ---------- */
function placeholder(i, { pal, kind }) {
  const [a, b, c, d] = [0, 1, 2, 3].map((k) => pal[(i + k) % pal.length]);
  let body;
  if (kind === 'orb') {
    body = `<defs><radialGradient id="a" cx=".3" cy=".25" r=".8"><stop offset="0" stop-color="${b}"/><stop offset="1" stop-color="${b}" stop-opacity="0"/></radialGradient><radialGradient id="b" cx=".8" cy=".8" r=".75"><stop offset="0" stop-color="${c}"/><stop offset="1" stop-color="${c}" stop-opacity="0"/></radialGradient></defs><rect width="100" height="100" fill="${a}"/><rect width="100" height="100" fill="url(#a)"/><rect width="100" height="100" fill="url(#b)"/><circle cx="${40 + (i * 13) % 30}" cy="${45 + (i * 7) % 20}" r="18" fill="#fff" opacity=".22"/>`;
  } else if (kind === 'bloom') {
    const petal = 'M0 0C-12-6-30-24-27-40C-25-51-14-55-7-50L0-43L7-50C14-55 25-51 27-40C30-24 12-6 0 0Z';
    const flower = (x, y, k, color, turn) => `<g transform="translate(${x} ${y}) rotate(${turn}) scale(${k})" fill="${color}">${[0, 72, 144, 216, 288].map((r) => `<path d="${petal}" transform="rotate(${r})"/>`).join('')}<circle r="8" fill="${d}"/></g>`;
    body = `<rect width="100" height="100" fill="${a}"/>${flower(32 + (i * 17) % 38, 34 + (i * 11) % 34, .6, b, i * 23)}${flower(80 - (i * 7) % 20, 80 - (i * 5) % 16, .36, c, i * 41)}${flower(16 + (i * 5) % 12, 86, .2, b, i * 13)}`;
  } else {
    body = `<rect width="100" height="100" fill="${a}"/>` + [
      `<circle cx="50" cy="56" r="30" fill="${b}"/><circle cx="68" cy="30" r="11" fill="${c}"/>`,
      `<path d="M-10 70 70-10h20L-10 90zM10 110 110 10v20L30 110z" fill="${b}"/><circle cx="66" cy="66" r="14" fill="${c}"/>`,
      `<path d="M0 46q25-18 50 0t50 0v54H0z" fill="${b}"/><path d="M0 68q25-18 50 0t50 0v32H0z" fill="${c}"/>`,
      `<path d="M18 62a32 32 0 0 1 64 0z" fill="${b}"/><path d="M0 68h100v6H0zM8 80h84v5H8zM18 91h64v4H18z" fill="${c}"/>`,
      `<path d="M0 0a100 100 0 0 1 100 100H0z" fill="${b}"/><path d="M0 45a55 55 0 0 1 55 55H0z" fill="${c}"/>`,
      `<path d="M50 14 90 82H10z" fill="${b}"/><circle cx="50" cy="60" r="12" fill="${c}"/>`,
      `<circle cx="50" cy="50" r="40" fill="${b}"/><circle cx="50" cy="50" r="27" fill="${a}"/><circle cx="50" cy="50" r="14" fill="${c}"/>`,
      `<rect x="14" y="14" width="44" height="72" fill="${b}"/><rect x="44" y="34" width="44" height="52" fill="${c}" opacity=".9"/>`,
    ][i % 8];
  }
  return `data:image/svg+xml,${encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" width="200" height="200" viewBox="0 0 100 100">${body}</svg>`)}`;
}

/** Applique un style à la page (sans recharger). Renvoie la fiche du style appliqué. */
export function applySkin(id) {
  const skin = skinOf(id);
  const de = document.documentElement;
  const neon = skin.id === 'glitch';
  if (neon) delete de.dataset.skin; else de.dataset.skin = skin.id;
  try { localStorage.setItem('sonora.skin', skin.id); } catch { /* */ }
  for (let i = 0; i < 8; i++) {
    if (neon) de.style.removeProperty(`--ph${i}`);
    else de.style.setProperty(`--ph${i}`, `url("${placeholder(i, skin)}")`);
  }
  document.querySelector('meta[name="theme-color"]')?.setAttribute('content', skin.top);
  return skin;
}
