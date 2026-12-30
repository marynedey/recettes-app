// La recette mise en pages sur un canvas (photo, temps, ingrédients, étapes, notes) : images ou PDF.

import { quantitesPartagees, ligneIngredient, temps } from './partage.js';
import { pdfImages } from './pdf.js';
import { icon, couleursVisuel, texteEtape, texteNotes } from './ui.js';

const FORMATS = {
  // Hauteur limitée à 1600 px : au-delà, les messageries (WhatsApp…) réduisent l'image et le texte
  // devient illisible. Une recette longue donne plusieurs images, équilibrées en hauteur (`hMin` au moins).
  image: { l: 1080, hMax: 1600, hMin: 1080, echelle: 1, fond: '#F6F0E6' },
  // Pages A4 : texte plus petit par rapport à la page (≈ 14 points), fond blanc (encre d'imprimante), 250 points par pouce.
  pdf: { l: 1400, hMax: 1980, hMin: 1980, echelle: 1.5, fond: '#FFFFFF' },
};
const MARGE = 72;
// Format en cours : posé au début de chaque rendu, dont la mise en pages et le dessin se font d'un seul tenant.
let F, L, UTILE;
const HAUT_SUITE = 140; // début du contenu sur les images suivantes, sous le rappel du titre
const PIED = 84;

// Toujours les couleurs claires de l'app (css/app.css), même en mode sombre : l'image part chez quelqu'un d'autre.
const C = { carte: '#FFFBF4', encre: '#2B2118', gris: '#736455', bordure: '#E7DCCB', accent: '#C9480A', texteAccent: '#B03F09', doux: '#FBE3CC' };
const SANS = "Inter, system-ui, sans-serif", SERIF = "Fraunces, Georgia, serif";

const styles = taille => ({
  normal: { font: `400 ${taille}px ${SANS}`, couleur: C.encre },
  gras: { font: `600 ${taille}px ${SANS}`, couleur: C.encre },
  italique: { font: `italic 400 ${taille}px ${SANS}`, couleur: C.encre },
  duree: { font: `600 ${taille}px ${SANS}`, couleur: C.texteAccent },
  gris: { font: `400 ${taille}px ${SANS}`, couleur: C.gris },
});

let mesure; // contexte utilisé pour mesurer les textes
const largeur = (texte, font) => { mesure.font = font; return mesure.measureText(texte).width; };

/** HTML de l'app (texteEtape, texteNotes) → morceaux { texte, style }. */
function morceaux(html) {
  const t = document.createElement('template');
  t.innerHTML = html;
  const out = [];
  const parcours = document.createTreeWalker(t.content, NodeFilter.SHOW_TEXT);
  while (parcours.nextNode()) {
    const p = parcours.currentNode.parentElement;
    const style = p?.closest('.duree') ? 'duree' : p?.closest('strong') ? 'gras' : p?.closest('em') ? 'italique' : 'normal';
    out.push({ texte: parcours.currentNode.data, style });
  }
  return out;
}

/** Coupe les morceaux en lignes d'au plus `max` px : [[{ texte, style, x }]]. */
function enLignes(liste, max, st) {
  // Mots (un mot peut mélanger des styles : « **12 min**). »), sans couper avant « : », « ? », « ! ».
  const mots = [];
  let mot = null;
  for (const { texte, style } of liste) {
    const propre = (style === 'duree' ? texte.replace(/ /g, '\u00a0') : texte).replace(/ ([:;!?»])/g, '\u00a0$1').replace(/« /g, '«\u00a0');
    for (const bout of propre.split(/([ \t\n]+)/)) {
      if (!bout) continue;
      if (/^[ \t\n]/.test(bout)) { mot = null; continue; }
      if (!mot) mots.push(mot = []);
      mot.push({ texte: bout, style: st[style], l: largeur(bout, st[style].font) });
    }
  }
  const espace = largeur(' ', st.normal.font);
  const lignes = [[]];
  let x = 0;
  const aLaLigne = () => { lignes.push([]); x = 0; };
  for (const m of mots) {
    const l = m.reduce((s, b) => s + b.l, 0);
    if (x && x + espace + l > max) aLaLigne();
    else if (x) x += espace;
    for (const b of m) {
      if (l <= max) { lignes.at(-1).push({ ...b, x }); x += b.l; continue; }
      // Plus long qu'une ligne (adresse d'un site) : coupé où il faut.
      let reste = '';
      const poser = () => { const w = largeur(reste, b.style.font); lignes.at(-1).push({ texte: reste, style: b.style, x }); x += w; reste = ''; };
      for (const c of b.texte) {
        if (reste && x + largeur(reste + c, b.style.font) > max) { poser(); aLaLigne(); }
        reste += c;
      }
      if (reste) poser();
    }
  }
  return lignes;
}

function dessinerLignes(ctx, lignes, x, y, interligne) {
  lignes.forEach((ligne, i) => ligne.forEach(b => {
    ctx.font = b.style.font;
    ctx.fillStyle = b.style.couleur;
    ctx.fillText(b.texte, x + b.x, y + i * interligne + interligne / 2);
  }));
}

function boite(ctx, x, y, l, h, rayon, fond, bord) {
  ctx.beginPath();
  ctx.roundRect(x, y, l, h, rayon);
  ctx.fillStyle = fond;
  ctx.fill();
  if (bord) { ctx.strokeStyle = bord; ctx.lineWidth = 2; ctx.stroke(); }
}

/* ---------- blocs : { h, avant (espace au-dessus), colle (jamais seul en bas), dessiner(ctx, x, y) } ---------- */

function titreBloc(texte, taille, { avant, colle = true, max = UTILE, suite = '' }) {
  const st = { normal: { font: `600 ${taille}px ${SERIF}`, couleur: C.encre }, gris: { font: `400 30px ${SANS}`, couleur: C.gris } };
  const lignes = enLignes([{ texte, style: 'normal' }, ...(suite ? [{ texte: ` ${suite}`, style: 'gris' }] : [])], max, st);
  const inter = Math.round(taille * 1.25);
  return { h: lignes.length * inter + 6, avant, colle, dessiner: (ctx, x, y) => dessinerLignes(ctx, lignes, x, y, inter) };
}

/** Texte courant ; très long, il est coupé en plusieurs blocs pour pouvoir passer d'une image à l'autre. */
function texteBlocs(liste, { taille = 34, inter = 50, avant = 24, retrait = 0, max = UTILE, puce = null }) {
  const lignes = enLignes(liste, max - retrait, styles(taille));
  const blocs = [];
  for (let i = 0; i < lignes.length; i += 16) {
    const part = lignes.slice(i, i + 16);
    blocs.push({
      h: part.length * inter, avant: i ? 0 : avant,
      dessiner(ctx, x, y) { if (!i) puce?.(ctx, x, y, inter); dessinerLignes(ctx, part, x + retrait, y, inter); },
    });
  }
  return blocs;
}

const pastille = n => (ctx, x, y, inter) => {
  ctx.beginPath();
  ctx.arc(x + 26, y + inter / 2, 26, 0, 2 * Math.PI);
  ctx.fillStyle = C.doux;
  ctx.fill();
  ctx.font = `600 ${n > 99 ? 22 : 28}px ${SANS}`;
  ctx.fillStyle = C.texteAccent;
  ctx.textAlign = 'center';
  ctx.fillText(n, x + 26, y + inter / 2 + 1);
  ctx.textAlign = 'left';
};
const point = (ctx, x, y, inter) => {
  ctx.beginPath();
  ctx.arc(x + 7, y + inter / 2, 6, 0, 2 * Math.PI);
  ctx.fillStyle = C.accent;
  ctx.fill();
};

function blocsIngredients(r, q, max) {
  return r.ingredients.flatMap(g => [
    ...(g.group ? [titreBloc(g.group, 36, { avant: 26, max })] : []),
    ...g.items.flatMap(ing => {
      const l = ligneIngredient(ing, q);
      return texteBlocs([
        ...(l.qte ? [{ texte: l.qte, style: 'duree' }, { texte: ' ', style: 'normal' }] : []), { texte: l.nom, style: 'normal' },
        ...(l.precision ? [{ texte: ` ${l.precision}`, style: 'gris' }] : []),
      ], { taille: 32, inter: 44, avant: 12, retrait: 32, max, puce: point });
    }),
  ]);
}

function blocsSuite(r, sansNotes) {
  const out = [];
  let n = 0;
  if (r.etapes.length) out.push(titreBloc('Étapes', 48, { avant: 48 }));
  for (const g of r.etapes) {
    if (g.group) out.push(titreBloc(g.group, 36, { avant: 30 }));
    for (const e of g.items) out.push(...texteBlocs(morceaux(texteEtape(e)), { retrait: 76, puce: pastille(++n) }));
  }
  if (r.notes && !sansNotes) {
    out.push(titreBloc('Notes', 48, { avant: 48 }));
    for (const l of r.notes.split('\n').filter(x => x.trim())) {
      out.push(...texteBlocs(morceaux(texteNotes(l.trim().replace(/^[-*+]\s+/, '• '))), { avant: 14 }));
    }
  }
  if (r.meta.source) {
    const source = String(r.meta.source).replace(/^https?:\/\/(www\.)?/, '').replace(/[?#].*$/, '').replace(/\/$/, '');
    out.push(...texteBlocs([{ texte: `Source : ${source}`, style: 'gris' }], { taille: 28, inter: 40, avant: 40 }));
  }
  return out;
}

/* ---------- mise en pages ---------- */

const hauteur = blocs => blocs.reduce((s, b, i) => s + b.h + (i ? b.avant : 0), 0);

/** Combien de blocs tiennent dans `h`, sans laisser un titre seul en bas. */
function combien(blocs, h) {
  let n = 0;
  while (n < blocs.length && hauteur(blocs.slice(0, n + 1)) <= h) n++;
  if (n < blocs.length) while (n && blocs[n - 1].colle) n--;
  return n;
}

/** Place les blocs (dans l'ordre) sur des images d'au plus `hMax` px : [{ poses: [{ b, x, y }], bas }] (+ `ingredientsSur` : nombre d'images prises par les ingrédients). */
function mettreEnPages(tete, ingredients, colonnes, suite, hMax) {
  const pages = [];
  let page, y;
  const fond = hMax - PIED;
  const nouvelle = haut => { page = { poses: [], bas: haut }; pages.push(page); y = haut; };
  const poser = (b, x, yy) => { page.poses.push({ b, x, y: yy }); page.bas = Math.max(page.bas, yy + b.h); };
  nouvelle(0);
  for (const b of tete) { y += b.avant; poser(b, b.x ?? MARGE, y); y += b.h; }

  const largeurColonne = (UTILE + 40) / colonnes;
  let reste = ingredients;
  while (reste.length) {
    // Une seule colonne tient dans `h` à la fois ; on cherche la plus petite hauteur où tout tient.
    const repartir = h => {
      const cols = [];
      let r = reste;
      for (let c = 0; c < colonnes; c++) { const n = combien(r, h); cols.push(r.slice(0, n)); r = r.slice(n); }
      return { cols, r };
    };
    const dispo = fond - y;
    let h = dispo;
    if (!repartir(dispo).r.length) while (h > 40 && !repartir(h - 10).r.length) h -= 10;
    const { cols, r } = repartir(h);
    if (!cols[0].length && page.poses.length) { nouvelle(HAUT_SUITE); continue; }
    cols.forEach((col, c) => {
      let yy = y;
      col.forEach((b, i) => { if (i) yy += b.avant; poser(b, MARGE + c * largeurColonne, yy); yy += b.h; });
    });
    y = page.bas;
    reste = r;
    if (reste.length) nouvelle(HAUT_SUITE);
  }

  pages.ingredientsSur = pages.length;

  let s = suite;
  while (s.length) {
    const avant = page.poses.length ? s[0].avant : 0;
    const n = combien(s, fond - y - avant);
    if (!n && page.poses.length) { nouvelle(HAUT_SUITE); continue; }
    y += avant;
    s.slice(0, Math.max(1, n)).forEach((b, i) => { if (i) y += b.avant; poser(b, MARGE, y); y += b.h; });
    s = s.slice(Math.max(1, n));
    if (s.length) nouvelle(HAUT_SUITE);
  }
  return pages;
}

/* ---------- haut de la première image ---------- */

function blocPhoto(r, photo, assiette, h) {
  return {
    h: h - 40, avant: 0, x: 0, // la feuille crème arrondie remonte de 40 px sur la photo, comme sur la fiche
    dessiner(ctx) {
      if (photo) {
        const e = Math.max(L / photo.naturalWidth, h / photo.naturalHeight);
        const [l2, h2] = [photo.naturalWidth * e, photo.naturalHeight * e];
        ctx.drawImage(photo, (L - l2) / 2, (h - h2) / 2, l2, h2);
      } else {
        const d = ctx.createLinearGradient(0, 0, L, h);
        couleursVisuel(r).forEach((c, i) => d.addColorStop(i, c));
        ctx.fillStyle = d;
        ctx.fillRect(0, 0, L, h);
        ctx.beginPath();
        ctx.arc(L / 2, (h - 40) / 2, 92, 0, 2 * Math.PI);
        ctx.fillStyle = 'rgba(255, 255, 255, .22)';
        ctx.fill();
        if (assiette) ctx.drawImage(assiette, L / 2 - 52, (h - 40) / 2 - 52, 104, 104);
      }
      ctx.beginPath();
      ctx.roundRect(0, h - 40, L, F.hMax, [56, 56, 0, 0]);
      ctx.fillStyle = F.fond;
      ctx.fill();
    },
  };
}

function blocTemps(liste) {
  return {
    h: 124, avant: 28,
    dessiner(ctx, x, y) {
      boite(ctx, x, y, UTILE, 124, 32, C.carte, C.bordure);
      const l = UTILE / liste.length;
      ctx.textAlign = 'center';
      liste.forEach((t, i) => {
        if (i) { ctx.fillStyle = C.bordure; ctx.fillRect(x + i * l - 1, y, 2, 124); }
        ctx.font = `600 36px ${SANS}`; ctx.fillStyle = C.encre;
        ctx.fillText(t.duree, x + (i + 0.5) * l, y + 46);
        ctx.font = `400 26px ${SANS}`; ctx.fillStyle = C.gris;
        ctx.fillText(t.nom, x + (i + 0.5) * l, y + 88);
      });
      ctx.textAlign = 'left';
    },
  };
}

/* ---------- images ---------- */

const chargerImage = url => new Promise(ok => {
  const img = new Image();
  img.crossOrigin = 'anonymous'; // photo d'un autre site : sans son accord, on s'en passe (canvas illisible sinon)
  img.onload = () => ok(img);
  img.onerror = () => ok(null);
  img.src = url;
});

/**
 * La recette en fichiers à partager : { fichiers: [File], pages: [Blob] } (`pages` : images de l'aperçu).
 * `format` : « image » (une ou plusieurs images JPEG) ou « pdf » (un seul fichier).
 * `choix` : quantités de la fiche ({ portions } ou { moule }), `sansNotes` ; `photoUrl` : photo principale (facultative).
 */
export async function fichiersRecette(r, choix, photoUrl, format = 'image') {
  mesure = document.createElement('canvas').getContext('2d');
  const svg = icon('plate').replace('<svg', '<svg xmlns="http://www.w3.org/2000/svg" width="104" height="104" fill="none" stroke="#fff" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"');
  const [photo, assiette] = await Promise.all([
    photoUrl ? chargerImage(photoUrl) : null,
    chargerImage(`data:image/svg+xml,${encodeURIComponent(svg)}`),
    ...[`400 34px ${SANS}`, `600 34px ${SANS}`, `600 64px ${SERIF}`].map(f => document.fonts.load(f)),
  ]);

  F = FORMATS[format];
  L = F.l;
  UTILE = L - 2 * MARGE;
  const { hMax, hMin, echelle, fond } = F;
  const q = quantitesPartagees(r, choix);
  const t = temps(r);
  const categorie = r.meta.categorie ? texteBlocs([{ texte: r.meta.categorie.toUpperCase(), style: 'duree' }], { taille: 26, inter: 36, avant: 40 }) : [];
  const titre = titreBloc(r.meta.titre, 64, { avant: categorie.length ? 6 : 36, colle: false });
  const nb = r.ingredients.reduce((s, g) => s + g.items.length, 0);
  const colonnes = nb > 5 ? 2 : 1;
  const ingredients = blocsIngredients(r, q, colonnes === 2 ? UTILE / 2 - 20 : UTILE);
  const suite = blocsSuite(r, choix.sansNotes);
  const pagesPour = (hPhoto, h) => mettreEnPages([
    blocPhoto(r, photo, assiette, hPhoto), ...categorie, titre, ...(t.length ? [blocTemps(t)] : []),
    ...(nb ? [titreBloc('Ingrédients', 48, { avant: 40, suite: q.pour }), { h: 0, avant: 16, dessiner() {} }] : []),
  ], ingredients, colonnes, suite, h);

  // Photo moins haute si cela garde tous les ingrédients sur la première image, ou évite une image de plus.
  const score = p => p.ingredientsSur * 100 + p.length;
  const hauteurs = (photo ? [620, 520, 420, 320] : [320, 260]).map(h => Math.round(h * L / 1080));
  const meilleur = Math.min(...hauteurs.map(h => score(pagesPour(h, hMax))));
  const hPhoto = hauteurs.find(h => score(pagesPour(h, hMax)) === meilleur);
  const nombre = pagesPour(hPhoto, hMax).length;
  // Plusieurs images : toutes de la même hauteur, la plus petite possible, plutôt qu'une dernière presque vide.
  let h = hMax;
  if (nombre > 1) while (h > hMin && score(pagesPour(hPhoto, h - 20)) === meilleur) h -= 20;
  const pages = pagesPour(hPhoto, h);

  const nom = r.slug || 'recette';
  const images = await Promise.all(pages.map(async (page, i) => {
    const c = document.createElement('canvas');
    c.width = L * echelle;
    // Un contenu impossible à couper (rare) peut dépasser : l'image grandit plutôt que de le rogner.
    const haut = Math.ceil(nombre > 1 || format === 'pdf' ? Math.max(h, page.bas + PIED) : page.bas + 64);
    c.height = haut * echelle;
    const ctx = c.getContext('2d');
    ctx.scale(echelle, echelle);
    ctx.textBaseline = 'middle';
    ctx.fillStyle = fond;
    ctx.fillRect(0, 0, L, haut);
    if (i) {
      const rappel = enLignes([{ texte: r.meta.titre, style: 'normal' }], UTILE, { normal: { font: `600 32px ${SERIF}`, couleur: C.gris } });
      dessinerLignes(ctx, rappel.slice(0, 1), MARGE, 44, 44);
      ctx.fillStyle = C.bordure;
      ctx.fillRect(MARGE, 104, UTILE, 2);
    }
    for (const { b, x, y } of page.poses) b.dessiner(ctx, x, y);
    if (nombre > 1) {
      ctx.font = `500 26px ${SANS}`; ctx.fillStyle = C.gris; ctx.textAlign = 'center';
      ctx.fillText(`${i + 1} / ${nombre}`, L / 2, haut - 42);
    }
    const blob = await new Promise((ok, non) => c.toBlob(b => (b ? ok(b) : non(new Error('image impossible à créer'))), 'image/jpeg', 0.92));
    return { blob, l: c.width, h: c.height };
  }));
  const blobs = images.map(i => i.blob);
  if (format === 'pdf') {
    const octets = await Promise.all(blobs.map(async b => new Uint8Array(await b.arrayBuffer())));
    const pdf = pdfImages(images.map(({ l, h }, i) => ({ octets: octets[i], l, h })), r.meta.titre);
    return { fichiers: [new File([pdf], `${nom}.pdf`, { type: 'application/pdf' })], pages: blobs };
  }
  return { fichiers: blobs.map((b, i) => new File([b], `${nom}${nombre > 1 ? `-${i + 1}` : ''}.jpg`, { type: 'image/jpeg' })), pages: blobs };
}
