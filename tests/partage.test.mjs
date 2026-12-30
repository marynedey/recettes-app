import { test } from 'node:test';
import assert from 'node:assert/strict';
import { parseRecipe } from '../js/format.js';
import { quantitesPartagees, texteRecette } from '../js/partage.js';
import { pdfImages } from '../js/pdf.js';

const R = parseRecipe(`---
titre: Tarte
portions: 4
moule: rond 20 cm
preparation: 90
cuisson: 0
source: https://exemple.fr/tarte
---
## Ingrédients
### Pâte
- 200 g farine
- Lait : 50 cL
- sel
### Garniture
- 2 pommes

## Étapes
1. Mélanger **10 min** *doucement*.
### Garniture
2. Couper.

## Notes
Avec de la **crème**.

## Carnet
- 2026-10-12 · Raté : Secret.
`, 'tarte.md');

test('partage : texte complet, sans le carnet', () => {
  assert.equal(texteRecette(R, { portions: 4 }), `Tarte
Préparation : 1 h 30

INGRÉDIENTS (pour 4 personnes · moule rond 20 cm)
Pâte :
- 200 g farine
- Lait : 50 cL
- sel

Garniture :
- 2 pommes

ÉTAPES
1. Mélanger 10 min doucement.

Garniture :
2. Couper.

NOTES
Avec de la crème.

Source : https://exemple.fr/tarte`);
  assert.doesNotMatch(texteRecette(R, { portions: 4, sansNotes: true }), /NOTES|crème/);
});

test('partage : quantités de la fiche, et précision quand l\'app n\'a pas su recalculer', () => {
  const t = texteRecette(R, { portions: 8 });
  assert.match(t, /\(pour 8 personnes\)/);
  assert.match(t, /- 400 g farine\n- Lait : 50 cL \(quantité pour 4 personnes · moule rond 20 cm\)\n- sel\n/);
});

test('partage : pour mon moule', () => {
  const q = quantitesPartagees(R, { moule: { forme: 'rond', a: 40, b: 40 } });
  assert.equal(q.facteur, 4);
  assert.equal(q.pour, 'pour un moule rond 40 cm (≈ 16 personnes)');
});

test('partage : recette sans nombre de personnes ni moule', () => {
  const q = quantitesPartagees(parseRecipe('---\ntitre: X\n---\n## Ingrédients\n- 2 œufs'), { portions: 1 });
  assert.deepEqual(q, { facteur: 1, pour: '', origine: '' });
});

test('partage : PDF bien formé (table des objets juste, une page par image, titre accentué)', () => {
  const page = { octets: new Uint8Array([0xff, 0xd8, 0x00, 0xff, 0xd9]), l: 210, h: 297 };
  const pdf = Buffer.from(pdfImages([page, page], 'Pâte'));
  const s = pdf.toString('latin1');
  assert.match(s, /\/Count 2 /);
  assert.match(s, /\/MediaBox \[0 0 595\.28 841\.90\]/);
  assert.match(s, /\/Title <feff005000e200740065>/);
  const table = Number(s.match(/startxref\n(\d+)/)[1]);
  assert.equal(s.slice(table, table + 4), 'xref');
  const positions = [...s.slice(table).matchAll(/^(\d{10}) 00000 n /gm)].map(m => Number(m[1]));
  assert.equal(positions.length, 9);
  positions.forEach((p, i) => assert.ok(s.startsWith(`${i + 1} 0 obj`, p), `objet ${i + 1}`));
});
