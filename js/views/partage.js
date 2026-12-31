// Feuille « Partager la recette » : en image(s) ou en PDF, aperçu, envoi par le menu de partage du téléphone.

import * as store from '../store.js';
import { texteRecette } from '../partage.js';
import { fichiersRecette } from '../partage-image.js';
import { esc, icon, toast } from '../ui.js';

const FORMAT = 'mr.partage.format'; // dernier format choisi, repris la fois suivante

/** `choix` : quantités affichées sur la fiche ({ portions } ou { moule }). */
export function partagerRecette(r, choix) {
  let format = localStorage.getItem(FORMAT) === 'pdf' ? 'pdf' : 'image';
  const el = document.createElement('div');
  el.className = 'feuille-fond';
  el.innerHTML = `<div class="feuille feuille-partage" role="dialog" aria-label="Partager la recette">
      <div class="poignee"></div>
      <div class="feuille-tete"><h2>Partager la recette</h2><button class="btn-rond" data-a="fermer" aria-label="Fermer">${icon('x')}</button></div>
      <div class="segments deux" role="group" aria-label="Format">
        <button data-format="image" aria-pressed="${format === 'image'}">Image</button>
        <button data-format="pdf" aria-pressed="${format === 'pdf'}">PDF</button></div>
      <div class="partage-apercu" aria-live="polite"></div>
      ${r.notes ? '<label class="partage-notes"><input type="checkbox" id="partage-notes" checked>Avec les notes</label>' : ''}
      <div class="partage-boutons">
        <button class="bouton" data-a="partager" disabled>${icon('share')}<span>Partager</span></button>
        <div class="partage-autres">
          <button class="bouton secondaire petit" data-a="texte">En texte</button>
          <button class="bouton secondaire petit" data-a="enregistrer" disabled>Enregistrer</button>
        </div>
      </div>
    </div>`;
  document.body.appendChild(el);
  document.body.classList.add('sans-defilement');
  const bouton = a => el.querySelector(`[data-a="${a}"]`);
  const apercu = el.querySelector('.partage-apercu');
  let fichiers = [];
  let urls = [];
  let tour = 0; // format ou case « Avec les notes » touchés pendant la préparation : seul le dernier rendu compte
  const options = () => ({ ...choix, sansNotes: el.querySelector('#partage-notes')?.checked === false });

  // Une entrée d'historique : le retour Android ferme la feuille.
  history.pushState({ feuille: true }, '');
  const fermer = () => {
    window.removeEventListener('popstate', fermer);
    el.remove();
    document.body.classList.remove('sans-defilement');
    urls.forEach(u => URL.revokeObjectURL(u));
  };
  window.addEventListener('popstate', fermer);

  // Fichiers prêts avant qu'on touche « Partager » : le téléphone n'ouvre son menu que juste après un toucher.
  const preparer = async () => {
    const moi = ++tour;
    bouton('partager').disabled = bouton('enregistrer').disabled = true;
    apercu.classList.remove('plusieurs');
    apercu.innerHTML = '<p class="aide"><span class="spinner"></span>Préparation…</p>';
    let nouveaux;
    try {
      const photo = await store.photoUrl(r).catch(() => null);
      nouveaux = await fichiersRecette(r, options(), photo, format);
    } catch (err) {
      if (moi !== tour) return;
      console.error(err);
      apercu.innerHTML = '<p class="aide">Le fichier n\'a pas pu être créé. La recette peut quand même être envoyée en texte.</p>';
      return;
    }
    if (!el.isConnected || moi !== tour) return;
    urls.forEach(u => URL.revokeObjectURL(u));
    fichiers = nouveaux.fichiers;
    urls = nouveaux.pages.map(f => URL.createObjectURL(f));
    const n = urls.length;
    apercu.innerHTML = urls.map((u, i) => `<img src="${u}" alt="${esc(r.meta.titre)}, page ${i + 1} sur ${n}">`).join('');
    apercu.classList.toggle('plusieurs', n > 1);
    bouton('partager').querySelector('span').textContent = format === 'pdf' ? 'Partager le PDF' : n > 1 ? `Partager les ${n} images` : 'Partager l\'image';
    // Ordinateur ou navigateur sans partage de fichiers : seulement « Enregistrer ».
    const possible = !!navigator.canShare?.({ files: fichiers });
    bouton('partager').disabled = !possible;
    bouton('partager').hidden = !possible;
    bouton('enregistrer').classList.toggle('secondaire', possible);
    bouton('enregistrer').disabled = false;
  };
  preparer();
  el.querySelector('#partage-notes')?.addEventListener('change', preparer);
  el.querySelectorAll('[data-format]').forEach(b => b.addEventListener('click', () => {
    if (format === b.dataset.format) return;
    format = b.dataset.format;
    localStorage.setItem(FORMAT, format);
    el.querySelectorAll('[data-format]').forEach(x => x.setAttribute('aria-pressed', String(x === b)));
    preparer();
  }));

  /** Menu de partage du téléphone ; vrai si la recette est partie. */
  async function envoyer(donnees) {
    try { await navigator.share(donnees); return true; } catch (err) {
      if (err.name !== 'AbortError') toast('Le partage n\'a pas fonctionné.'); // AbortError : menu refermé sans rien choisir
      return false;
    }
  }

  el.addEventListener('click', async e => {
    if (e.target === el) { history.back(); return; }
    const a = e.target.closest('[data-a]')?.dataset.a;
    if (a === 'fermer') history.back();
    if (a === 'partager' && await envoyer({ files: fichiers, title: r.meta.titre }) && el.isConnected) history.back();
    if (a === 'texte') {
      const text = texteRecette(r, options());
      if (navigator.share) { if (await envoyer({ text, title: r.meta.titre }) && el.isConnected) history.back(); return; }
      try { await navigator.clipboard.writeText(text); toast('Recette copiée, à coller dans un message.'); }
      catch { toast('La copie n\'a pas fonctionné.'); }
    }
    if (a === 'enregistrer') {
      fichiers.forEach(f => {
        const lien = document.createElement('a');
        lien.href = URL.createObjectURL(f);
        lien.download = f.name;
        lien.click();
        setTimeout(() => URL.revokeObjectURL(lien.href), 60000);
      });
      toast(format === 'pdf' ? 'PDF enregistré dans les téléchargements.' : fichiers.length > 1 ? 'Images enregistrées dans les téléchargements.' : 'Image enregistrée dans les téléchargements.');
    }
  });
}
