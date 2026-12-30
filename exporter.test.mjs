import assert from "node:assert/strict";
import { test } from "node:test";
import { classer, programmer, reporter } from "./exporter.mjs";

const vide = { forts: [], faibles: [], revoir: "", ou_en: "", note: "" };

test("ne réécrit que les réponses changées et garde le texte ajouté à la main", () => {
  const fiche = `---
titre: T
points_forts: [Humour]
statut: terminé
a_revoir: oui
tags: [film]
---
# T

## Mon appréciation
Note : 10/10
Vu : une fois. À revoir : oui.

## Ce que j'ai aimé
- Humour, « parfait »
`;
  const avant = { ...vide, forts: ["Humour"], revoir: "Terminé, je le reverrais" };
  assert.equal(reporter(fiche, avant, { ...avant }), fiche);
  const apres = { ...avant, revoir: "À jour, j'attends la suite", faibles: ["Fin", "Rythme"], note: "ligne 1\n## ligne 2" };
  assert.equal(reporter(fiche, avant, apres), `---
titre: T
points_forts: [Humour]
statut: à jour, attend la suite
points_faibles: ["Fin", "Rythme"]
tags: [film]
---
# T

## Mon appréciation
Mon avis : À jour, j'attends la suite
Ma note : ligne 1 ## ligne 2
Note : 10/10
Vu : une fois.

## Ce que j'ai aimé
- Humour, « parfait »

## Ce qui m'a moins plu
- Fin
- Rythme
`);
});

test("range l'index dans l'ordre de l'appli, sans perdre une ligne inconnue", () => {
  const index = "# I\n\n| Place | Titre | Genres |\n|:---:|---|---|\n| 🥇 1 | [[A (2000)\\|A]] | Drame |\n| 🥈 2 | [[B (2001)\\|B]] | Action |\n| 🥉 3 | [[X (1999)\\|X]] | Western |\n\nFin\n";
  assert.equal(classer(index, [{ fiche: "B (2001)", titre: "B" }, { fiche: "C (2002)", titre: "C [x]", genres: ["Crime"] }, { fiche: "A (2000)", titre: "A" }]),
    "# I\n\n| Place | Titre | Genres |\n|:---:|---|---|\n| 🥇 1 | [[B (2001)\\|B]] | Action |\n| 🥈 2 | [[C (2002)\\|C x]] | Crime |\n| 🥉 3 | [[A (2000)\\|A]] | Drame |\n| 4 | [[X (1999)\\|X]] | Western |\n\nFin\n");
});

test("réécrit les mois du programme et garde les précisions et les autres parties", () => {
  const note = "# P (janvier à juin 2027)\n\n## Janvier : finir\n- [ ] [[A (2000)|A]] : le 3e film\n- [ ] **Retiré**\n\n## Sorties à surveiller\n| Quand |\n";
  const titres = [{ titre: "Plus", quand: "Plus tard" }, { titre: "Neuf", quand: "2028-01-01" }, { titre: "A (saga)", fiche: "A (2000)", quand: "2027-02-01" }, { titre: "Vieux", ou_en: "saison 2", quand: "2027-01-01" }, { titre: "Fini ?", quand: "Commencés, pas finis" }];
  const attendu = "# P\n\n## Janvier 2027 : finir\n- [ ] **Vieux** : saison 2\n\n## Février 2027\n- [ ] [[A (2000)|A]] : le 3e film\n\n## Janvier 2028 : finir\n- [ ] **Neuf**\n\n## Commencés, pas finis\n- [ ] **Fini ?**\n\n## Plus tard\n- [ ] **Plus**\n\n## Sorties à surveiller\n| Quand |\n";
  assert.equal(programmer(note, titres), attendu);
  assert.equal(programmer(attendu, titres), attendu); // relançable
});
