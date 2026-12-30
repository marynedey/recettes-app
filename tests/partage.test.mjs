import { test } from 'node:test';
import assert from 'node:assert/strict';
import { parseRecipe } from '../js/format.js';
import { quantitesPartagees, texteRecette } from '../js/partage.js';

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
