// Petit fichier PDF fait de pages en image (JPEG), sans bibliothèque.
// Sans dépendance navigateur, testé avec `node --test`.

const A4 = 595.28; // largeur d'une page A4, en points (1/72 de pouce)

/** `pages` : [{ octets (Uint8Array, JPEG), l, h (pixels) }] → Uint8Array du PDF. Chaque page fait la largeur d'un A4. */
export function pdfImages(pages, titre = '') {
  const enc = new TextEncoder();
  const morceaux = [];
  const positions = []; // début de chaque objet, pour la table à la fin du fichier
  let taille = 0;
  const ajouter = x => { const o = typeof x === 'string' ? enc.encode(x) : x; morceaux.push(o); taille += o.length; };
  const objet = (n, ...contenu) => { positions[n] = taille; ajouter(`${n} 0 obj\n`); contenu.forEach(ajouter); ajouter('\nendobj\n'); };

  ajouter('%PDF-1.4\n');
  ajouter(new Uint8Array([0x25, 0xe2, 0xe3, 0xcf, 0xd3, 0x0a])); // commentaire non ASCII : fichier binaire
  // Objets : 1 catalogue, 2 liste des pages, 3 titre, puis 3 par page (page, dessin, image).
  const no = i => 4 + 3 * i;
  // Titre en UTF-16 : accents compris.
  const hexa = [...`\ufeff${titre}`].flatMap(c => c.split('')).map(c => c.charCodeAt(0).toString(16).padStart(4, '0')).join('');
  objet(1, '<< /Type /Catalog /Pages 2 0 R /Lang (fr-FR) >>');
  objet(2, `<< /Type /Pages /Count ${pages.length} /Kids [${pages.map((_, i) => `${no(i)} 0 R`).join(' ')}] >>`);
  objet(3, `<< /Title <${hexa}> >>`);
  pages.forEach(({ octets, l, h }, i) => {
    const haut = (A4 * h / l).toFixed(2);
    const dessin = `q ${A4} 0 0 ${haut} 0 0 cm /Im Do Q`;
    objet(no(i), `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${A4} ${haut}] /Contents ${no(i) + 1} 0 R /Resources << /XObject << /Im ${no(i) + 2} 0 R >> >> >>`);
    objet(no(i) + 1, `<< /Length ${dessin.length} >>\nstream\n${dessin}\nendstream`);
    objet(no(i) + 2, `<< /Type /XObject /Subtype /Image /Width ${l} /Height ${h} /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length ${octets.length} >>\nstream\n`, octets, '\nendstream');
  });
  const table = taille;
  const total = positions.length;
  ajouter(`xref\n0 ${total}\n0000000000 65535 f \n${positions.slice(1).map(p => `${String(p).padStart(10, '0')} 00000 n \n`).join('')}`);
  ajouter(`trailer\n<< /Size ${total} /Root 1 0 R /Info 3 0 R >>\nstartxref\n${table}\n%%EOF\n`);

  const pdf = new Uint8Array(taille);
  let p = 0;
  for (const m of morceaux) { pdf.set(m, p); p += m.length; }
  return pdf;
}
