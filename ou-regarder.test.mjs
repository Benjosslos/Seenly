// Lancer : node --test
import assert from "node:assert/strict";
import { test } from "node:test";
import { creerLigne, lireFiche, poserLigne } from "./ou-regarder.mjs";

const p = (...noms) => noms.map((provider_name) => ({ provider_name }));

test("lit l'en-tête d'une saga et d'une série", () => {
  assert.deepEqual(lireFiche('---\r\ntitre: "Dune (saga)"\r\nformat: saga\r\nannee: 2021\r\n---\r\n'), {
    titre: "Dune", genre: "movie", annee: "2021", tmdb: undefined, saga: true,
  });
  assert.deepEqual(lireFiche('---\ntitre: "Heroes (+ Heroes Reborn)"\nformat: série\nannee: 2006\ntmdb: 1639\n---\n'), {
    titre: "Heroes", genre: "tv", annee: "2006", tmdb: "1639", saga: false,
  });
});

test("liste les plateformes sans les variantes en double", () => {
  const offre = { link: "https://x", flatrate: p("Netflix", "Netflix Standard with Ads", "OCS Amazon Channel "), rent: p("Apple TV"), buy: p("Apple TV") };
  assert.equal(
    creerLigne([offre], "30/12/2026"),
    "- Où regarder : Netflix, OCS Amazon Channel ; location ou achat : Apple TV ([JustWatch via TMDB](https://x), 30/12/2026)",
  );
});

test("compte les films d'une saga et accepte l'absence d'offre", () => {
  assert.match(creerLigne([{ flatrate: p("Max") }, { flatrate: p("Netflix", "Max") }], "j"), /: Max, Netflix \(1\/2 films\) \(/);
  assert.equal(creerLigne([undefined], "j"), "- Où regarder : aucune plateforme en France (JustWatch via TMDB, j)");
});

test("ajoute la ligne une seule fois, sans toucher au reste", () => {
  const fiche = "# T\r\n\r\n## Infos\r\n- Suite : fini\r\n\r\n## Synopsis\r\nTexte\r\n";
  const une = poserLigne(fiche, "- Où regarder : A");
  assert.equal(une, "# T\r\n\r\n## Infos\r\n- Où regarder : A\r\n- Suite : fini\r\n\r\n## Synopsis\r\nTexte\r\n");
  assert.equal(poserLigne(une, "- Où regarder : B"), une.replace(": A", ": B"));
});
