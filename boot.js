// Pose le style choisi avant le premier affichage (évite un éclair de l'apparence Néon au lancement).
try {
  const s = localStorage.getItem('sonora.skin');
  if (s && /^[a-z]+$/.test(s) && s !== 'glitch') document.documentElement.dataset.skin = s;
} catch { /* mémoire indisponible : style d'origine */ }
