// Partager une recette avec quelqu'un qui n'a pas l'app : quantités affichées et version texte.
// Sans dépendance navigateur, testé avec `node --test`. (Images : js/partage-image.js.)

import { formatQty, nomIngredient, nonRecalcule, formatDuree, lireMoule, texteMoule, facteurMoule } from './format.js';

const personnes = n => `${n} personne${n > 1 ? 's' : ''}`;

/**
 * Ce qui est partagé = ce qu'affiche la fiche : { portions } ou { moule } (mon moule).
 * Renvoie { facteur, pour (« pour 8 personnes »), origine (« pour 6 personnes » : la recette écrite) }.
 */
export function quantitesPartagees(r, { portions, moule } = {}) {
  const base = Number(r.meta.portions) || 0;
  const mouleRecette = lireMoule(r.meta.moule);
  const origine = [base && `pour ${personnes(base)}`, mouleRecette && `moule ${texteMoule(mouleRecette)}`].filter(Boolean).join(' · ');
  if (moule && mouleRecette) {
    const facteur = facteurMoule(mouleRecette, moule);
    const environ = base ? ` (≈ ${personnes(Math.max(1, Math.round(base * facteur)))})` : '';
    return { facteur, pour: `pour un moule ${texteMoule(moule)}${environ}`, origine };
  }
  const facteur = base && portions ? portions / base : 1;
  // Le moule d'origine ne correspond plus quand on change le nombre de personnes.
  return { facteur, pour: facteur === 1 ? origine : `pour ${personnes(portions)}`, origine };
}

/** Un ingrédient : { qte, nom, precision }. `precision` : quantité que l'app n'a pas su recalculer. */
export function ligneIngredient(ing, { facteur, origine }) {
  return {
    qte: formatQty(ing, facteur),
    nom: nomIngredient(ing, facteur),
    precision: facteur !== 1 && nonRecalcule(ing) ? `(quantité ${origine})` : '',
  };
}

export const temps = r => [['Préparation', r.meta.preparation], ['Cuisson', r.meta.cuisson], ['Repos', r.meta.repos]]
  .filter(([, v]) => Number(v)).map(([nom, v]) => ({ nom, duree: formatDuree(Number(v)) }));

const sansMarques = t => t.replace(/\*\*(.+?)\*\*/g, '$1').replace(/(^|[^*])\*([^*]+)\*/g, '$1$2');

/** La recette en texte simple, à coller dans un message ou un mail. `sansNotes` ; le carnet, personnel, n'y est jamais. */
export function texteRecette(r, choix = {}) {
  const q = quantitesPartagees(r, choix);
  const out = [r.meta.titre];
  const t = temps(r);
  if (t.length) out.push(t.map(x => `${x.nom} : ${x.duree}`).join(' · '));
  if (r.ingredients.length) {
    out.push('', `INGRÉDIENTS${q.pour ? ` (${q.pour})` : ''}`);
    r.ingredients.forEach((g, i) => {
      if (g.group) out.push(...(i ? [''] : []), `${g.group} :`);
      for (const ing of g.items) {
        const l = ligneIngredient(ing, q);
        out.push(`- ${[l.qte, l.nom, l.precision].filter(Boolean).join(' ')}`);
      }
    });
  }
  if (r.etapes.length) {
    let n = 0;
    out.push('', 'ÉTAPES');
    r.etapes.forEach((g, i) => {
      if (g.group) out.push(...(i ? [''] : []), `${g.group} :`);
      for (const e of g.items) out.push(`${++n}. ${sansMarques(e)}`);
    });
  }
  if (r.notes && !choix.sansNotes) out.push('', 'NOTES', sansMarques(r.notes));
  if (r.meta.source) out.push('', `Source : ${r.meta.source}`);
  return out.join('\n');
}
