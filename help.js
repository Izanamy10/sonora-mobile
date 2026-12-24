// Aide du téléphone : les étapes du tutoriel (court : celui du PC est supposé déjà suivi) et les questions fréquentes.
// Chaque affirmation décrit ce que fait l'application : à relire avec toute modification d'une fonction.
import { $, esc, norm } from './util.js';
import { icon } from './icons.js';

/* ---------------------------------------------------------------- tutoriel
   Une étape : title, text, et au besoin
     tab      onglet à afficher                 np       lecture en grand ouverte (s'il y a un morceau)
     target   élément à entourer                when     étape montrée seulement si…
     done     « à toi de jouer » : l'élément reste touchable, l'étape est réussie quand done() est vrai
     action   bouton dans la bulle                                                                      */
const hasTracks = (c) => c.S.tracks.size > 0;

export const STEPS = [
  { tab: 'songs', title: 'Sonora sur ton téléphone', text: 'Tu connais déjà Sonora sur ton PC. Voici seulement ce qui change ici : faire venir ta musique, la retrouver et l’écouter.' },
  { tab: 'songs', target: () => $('#scroller [data-act="import"]'), title: 'Importer', text: 'Après l’envoi depuis le PC (QR code, puis « Télécharger la sélection »), touche <b>Importer</b> et choisis le fichier <b>ZIP</b> dans <b>Téléchargements</b>.<br><br>Pochettes, paroles, playlists et favoris arrivent avec les morceaux, qui se lisent ensuite sans Wi-Fi.' },
  { tab: 'songs', target: () => $('#tabbar'), title: 'Tes rangements', text: '<b>Titres</b> (recherche et tri), <b>Albums</b>, <b>Artistes</b> et <b>Playlists</b>, avec tes <b>Favoris</b>.<br><br>Les playlists du PC se mettent à jour à chaque envoi. Une playlist créée ici reste sur le téléphone.' },
  { tab: 'songs', when: hasTracks, target: () => $('#list .row'), done: (c) => !!c.tapped && !c.tapped.closest('.mb') && !!c.P.Q.cur, title: 'À toi : lance un morceau', text: `Touche ce morceau.<br><br>Au bout de la ligne, ${icon('more', 16)} permet de le lire ensuite, de le mettre dans une playlist ou dans les favoris, ou de le retirer de l’appli.` },
  { tab: 'songs', when: hasTracks, target: (c) => (c.S.npOpen ? $('.np-cv') : c.P.Q.cur ? $('#mini') : null), done: (c) => c.S.npOpen, title: 'À toi : ouvre le lecteur', text: 'Le morceau en cours reste en bas de l’écran. Touche son titre pour l’ouvrir en grand.' },
  { tab: 'songs', np: true, target: () => $('.np-ex'), title: 'Paroles et options', text: `Dans le lecteur en grand, sous les boutons de lecture : ${icon('lyrics', 16)} <b>paroles</b>, ${icon('list', 16)} <b>file d’attente</b>, ${icon('moon', 16)} <b>minuterie de sommeil</b> et ${icon('more', 16)}.<br><br>Les paroles viennent du PC ; sinon Sonora les cherche en ligne. Une traduction faite sur le PC les accompagne.` },
  { tab: 'settings', target: () => $('#help-card'), action: { label: 'Voir les questions', act: 'faq' }, title: 'C’est tout !', text: 'Ce tutoriel et les <b>questions fréquentes</b> restent ici, dans <b>Réglages → Aide</b>.<br><br>Un dernier conseil : ne supprime pas l’icône Sonora de l’écran d’accueil, iOS effacerait la musique copiée dans l’appli.' },
];

/* ---------------------------------------------------------------- questions fréquentes : [question, réponse] */
export const FAQ = [
  ['Faire venir ma musique', [
    ['Comment envoyer ma musique du PC au téléphone ?', 'Sur le PC, dans Sonora, clique sur <b>Téléphone</b>. Scanne le QR code avec l’appareil photo (même Wi-Fi), coche les morceaux et touche <b>Télécharger la sélection</b>. Reviens ici, touche <b>Importer</b> et choisis le fichier ZIP.'],
    ['Où est le fichier ZIP ?', 'Dans l’app <b>Fichiers</b> de l’iPhone, dossier <b>Téléchargements</b> : « Sonora- » suivi de la date.'],
    ['Les fichiers sont grisés, je ne peux pas les choisir', 'Si ton ZIP ou tes morceaux sont grisés, va dans <b>Réglages</b> → « Les fichiers sont grisés ? Choisir parmi tous les fichiers ».'],
    ['Puis-je importer des fichiers qui ne viennent pas du PC ?', 'Oui : MP3, M4A, AAC, FLAC, WAV, AIFF, OGG, Opus, depuis l’app Fichiers. L’iPhone ne lit pas forcément tous les formats, surtout OGG et Opus.'],
    ['Si je renvoie un morceau, sera-t-il en double ?', 'Non : un fichier de même nom et de même taille est reconnu et ignoré. Ses paroles, elles, sont mises à jour.'],
    ['La page du QR code ne s’ouvre pas', 'Le téléphone doit être sur le <b>même Wi-Fi</b> que le PC (ni 4G, ni réseau « invité »). Si Windows a demandé une autorisation, elle doit couvrir les <b>réseaux privés</b>. L’envoi s’arrête seul après 15 minutes sans activité : sur le PC, rouvre « Téléphone ».'],
    ['L’import s’est arrêté : mémoire pleine', 'Libère de la place sur l’iPhone, ou supprime des morceaux de l’appli, puis importe de nouveau le même ZIP : ceux déjà là sont ignorés.'],
    ['J’ai beaucoup de musique à envoyer', 'Un envoi est limité à 3,9 Go : fais-le en plusieurs fois.'],
    ['Pourquoi mes vidéos ne sont pas proposées ?', 'Seul le son est envoyé. Sur le PC, fais d’abord <b>Extraire le son en MP3</b>.'],
  ]],
  ['Du téléphone vers le PC', [
    ['Comment envoyer quelque chose au PC ?', 'Par le Wi-Fi, uniquement des <b>captures d’écran</b> d’une liste de musiques : sur le PC, <b>Ajouter → Captures d’écran → Depuis le téléphone</b>, puis scanne le code.'],
    ['Et des fichiers de musique ?', 'Copie-les sur le PC par câble ou iCloud Drive, puis, dans Sonora, <b>Ajouter → Fichiers du PC</b>.'],
    ['Mes playlists et favoris du téléphone reviennent-ils sur le PC ?', 'Non. Ce que tu crées ou ajoutes ici reste sur le téléphone. Un morceau retiré ici d’une playlist du PC y revient au prochain envoi.'],
  ]],
  ['Écouter', [
    ['Comment ouvrir la lecture en grand ?', 'Touche le titre dans la barre en bas de l’écran. La flèche en haut la referme.'],
    ['Aléatoire et répétition', 'En haut des listes, <b>Aléatoire</b> mélange la liste. En grand, les deux boutons autour des commandes activent l’aléatoire et la répétition (toute la liste, ou un seul morceau).'],
    ['La musique continue-t-elle écran verrouillé ?', 'Sonora Mobile est prévue pour, avec les commandes sur l’écran verrouillé. Si la lecture s’arrête, rouvre l’appli et touche ▶ : elle reprend où tu en étais.'],
    ['Comment régler le volume ?', 'Avec les boutons de volume de l’iPhone.'],
    ['Comment voir ou changer ce qui va suivre ?', 'En grand, le bouton <b>file d’attente</b> montre la suite et permet d’en retirer des morceaux. Pour en ajouter : ⋯ sur un morceau → « Lire ensuite » ou « Ajouter à la file d’attente ».'],
    ['Comment arrêter la musique au bout d’un moment ?', 'En grand, bouton <b>lune</b> : 15, 30, 45 minutes, 1 heure, ou à la fin du morceau.'],
    ['Un morceau refuse de se lire', 'Son format n’est sans doute pas pris en charge par l’iPhone. Sur le PC, télécharge-le ou convertis-le en MP3 ou M4A, puis renvoie-le.'],
  ]],
  ['Ranger', [
    ['Comment mettre un morceau en favori ?', 'Touche ♥ en grand, ou ⋯ sur le morceau. Les favoris sont en haut de l’onglet <b>Playlists</b>.'],
    ['Comment créer et remplir une playlist ?', 'Onglet Playlists → <b>Nouvelle</b>. Puis ⋯ sur un morceau → « Ajouter à une playlist ».'],
    ['Comment renommer ou supprimer une playlist ?', 'Ouvre-la, puis ⋯ en haut à droite. Les morceaux restent dans l’appli.'],
    ['Les playlists du PC restent-elles à jour ici ?', 'Oui, à chaque envoi avec « Inclure mes playlists et favoris » : noms, ordre, ajouts, retraits et suppressions faits sur le PC arrivent ici. Un seul morceau coché suffit. Ce que tu as créé ou ajouté sur le téléphone est gardé.'],
    ['Si je retire quelque chose sur le PC, disparaît-il ici ?', 'Un favori retiré, ou un morceau retiré d’une playlist : oui, au prochain envoi avec « Inclure mes playlists et favoris ». Un morceau supprimé sur le PC : non, il reste dans l’appli ; retire-le ici avec ⋯.'],
    ['Comment retrouver un morceau ?', 'Onglet <b>Titres</b> : la recherche porte sur le titre, l’artiste et l’album. À côté, le tri : récents, titre ou artiste.'],
  ]],
  ['Paroles', [
    ['Comment avoir les paroles sur le téléphone ?', 'Envoie tes morceaux depuis le PC avec « Télécharger la sélection » (pas avec le bouton ⬇ d’un seul morceau) : leurs paroles suivent. Pour les autres, Sonora les cherche en ligne quand tu les ouvres.'],
    ['Des paroles sont fausses ou coupées, que faire ?', 'Corrige-les sur le PC : en lecture en grand, « Paroles… » → « Vérifier avec le son » ou « Transcrire à l’oreille ». Puis renvoie le morceau avec « Télécharger la sélection » : il n’est pas doublé et ses paroles sont remplacées. Celles trouvées en ligne par le téléphone ne sont pas vérifiées.'],
    ['Elles sont en avance ou en retard', 'Sur le PC, utilise « Plus tôt » ou « Plus tard », puis renvoie le morceau.'],
    ['Comment aller à un passage ?', 'Quand les paroles défilent, touche une ligne.'],
    ['Et la traduction ?', 'Elle se fait sur le PC. Les morceaux <b>déjà traduits là-bas</b> l’emportent avec leurs paroles (« Télécharger la sélection ») ; le bouton <b>Traduction</b>, au-dessus des paroles, l’affiche ou la masque. Traduit après coup ? Renvoie le morceau : il ne sera pas en double.'],
    ['Comment couper la recherche en ligne ?', '<b>Réglages → Paroles → Non</b>.'],
  ]],
  ['Mémoire et mises à jour', [
    ['Faut-il internet ou le PC pour écouter ?', 'Non : les morceaux sont copiés dans l’appli. Internet ne sert qu’à chercher des paroles et à mettre l’appli à jour.'],
    ['Que se passe-t-il si je supprime l’icône Sonora ?', 'iOS efface la musique, les playlists et les favoris de l’appli. Garde les originaux sur le PC.'],
    ['Pourquoi ma musique n’apparaît-elle pas dans Safari ?', 'Safari et l’icône de l’écran d’accueil ont chacun leur mémoire. Importe et écoute toujours depuis l’icône.'],
    ['« Stockage protégé : non », est-ce grave ?', 'C’est iOS qui décide de cette protection. Garde les originaux sur le PC : tu pourras toujours les renvoyer.'],
    ['Comment libérer de la place ?', '⋯ sur un morceau → <b>Supprimer de l’appli</b>, ou Réglages → Données pour tout effacer. Le PC n’est pas touché.'],
    ['Comment mettre l’appli à jour ?', '<b>Réglages → À propos → Rechercher une mise à jour</b>, puis ferme complètement l’appli et rouvre-la. Ta musique est conservée.'],
    ['Je change de téléphone', 'Installe Sonora Mobile sur le nouveau (Safari → Partager → Sur l’écran d’accueil), puis renvoie ta musique depuis le PC avec les playlists. Celles créées seulement sur l’ancien ne suivent pas.'],
  ]],
  ['Apparence et aide', [
    ['Comment changer de style ?', '<b>Réglages → Apparence</b>. Le style Néon propose aussi ses couleurs.'],
    ['L’appli chauffe ou vide la batterie', 'Réglages → Apparence → Effets visuels : « Réduits » ou « Aucun ».'],
    ['Comment revoir le tutoriel ?', '<b>Réglages → Aide → Revoir le tutoriel</b>.'],
  ]],
  ['Vie privée', [
    ['Qu’est-ce qui quitte mon téléphone ?', 'Uniquement le titre et l’artiste d’un morceau quand Sonora cherche ses paroles en ligne (cela se coupe dans les réglages). Ta musique reste sur l’appareil, et aucun compte n’est nécessaire.'],
  ]],
];

const plain = (html) => html.replace(/<[^>]+>/g, ' ');

/** La liste des questions, filtrée : tous les mots cherchés doivent s'y trouver, sans tenir compte des accents. */
export function faqList(query, open) {
  const words = norm(query).split(/[^\p{L}\p{N}]+/u).filter((w) => w.length > 1);
  const match = ([q, a]) => { const hay = norm(`${q} ${plain(a)}`); return words.every((w) => hay.includes(w)); };
  const groups = FAQ.map(([cat, items]) => [cat, words.length ? items.filter(match) : items]).filter(([, items]) => items.length);
  if (!groups.length) return '<p class="none">Aucune question ne correspond. Essaie un autre mot.</p>';
  const few = words.length && groups.reduce((n, [, items]) => n + items.length, 0) <= 3; // peu de résultats : on les ouvre
  return groups.map(([cat, items]) => `<h4>${esc(cat)}</h4>` + items.map(([q, a]) => `<details data-faq="${esc(q)}"${few || open.has(q) ? ' open' : ''}><summary>${esc(q)}</summary><div class="a">${a}</div></details>`).join('')).join('');
}
