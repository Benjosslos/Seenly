// Lancer : node --test
import assert from "node:assert/strict";
import { test } from "node:test";
import { noter, servir } from "./plateformes.js";

Object.assign(process.env, { SUPABASE_URL: "https://base", SUPABASE_SECRET_KEYS: '{"default":"cle-secrete"}', TMDB_TOKEN: "jeton" });
const demander = (corps) => servir(new Request("https://f", { method: "POST", headers: { apikey: "publique", Authorization: "Bearer membre" }, body: JSON.stringify(corps) }));

/** Remplace le réseau : `reponses` associe un début d'adresse à une réponse. */
function reseau(t, reponses) {
  const appels = [];
  t.mock.method(globalThis, "fetch", async (url, options = {}) => {
    appels.push({ url: decodeURIComponent(url), ...options });
    const cle = Object.keys(reponses).find((debut) => String(url).startsWith(debut));
    if (!cle) return new Response("{}", { status: 500 });
    return reponses[cle] instanceof Response ? reponses[cle].clone() : Response.json(reponses[cle]);
  });
  return appels;
}
const FR = (...noms) => ({ "watch/providers": { results: { FR: { link: "https://l", flatrate: noms.map((provider_name) => ({ provider_name })) } } } });

test("refuse les demandes mal formées et les inconnus, sans appeler TMDB", async (t) => {
  const appels = reseau(t, { "https://base/rest/v1/oeuvres": new Response("", { status: 401 }) });
  for (const corps of [{}, { oeuvres: [] }, { oeuvres: ["1)"] }, { oeuvres: Array(16).fill(1) }]) assert.equal((await demander(corps)).status, 400);
  assert.equal(appels.length, 0);
  assert.equal((await demander({ oeuvres: [1] })).status, 401);
  assert.deepEqual(appels.map((a) => a.headers), [{ apikey: "publique", Authorization: "Bearer membre" }]);
});

test("met à jour les titres périmés, garde le numéro connu, comprend « (1984) »", async (t) => {
  t.mock.method(console, "error", () => {});
  const appels = reseau(t, {
    "https://base/rest/v1/oeuvres": [
      { id: 1, type: "Films", titre: "Récent", plateformes: { genre: "movie", tmdb: 1, maj: new Date().toISOString() } },
      { id: 2, type: "Films", titre: "Connu", plateformes: { genre: "movie", tmdb: 22, maj: "1970-01-01T00:00:00+00:00" } },
      { id: 3, type: "Films", titre: "Dune (1984)", plateformes: null },
      { id: 4, type: "Séries", titre: "En panne", plateformes: null },
    ],
    "https://base/rest/v1/plateformes": {},
    "https://api.themoviedb.org/3/movie/22": { title: "Connu", release_date: "2001-01-01", ...FR("Netflix") },
    "https://api.themoviedb.org/3/search/movie": { results: [{ id: 33, title: "Dune", original_title: "Dune", genre_ids: [] }] },
    "https://api.themoviedb.org/3/movie/33": { title: "Dune", release_date: "1984-12-14", belongs_to_collection: { id: 9 }, ...FR() },
  });
  const lignes = await (await demander({ oeuvres: [1, 2, 3, 4] })).json();
  assert.deepEqual(lignes.map((l) => [l.oeuvre, l.tmdb, l.nom, l.streaming]), [[2, 22, "Connu (2001)", ["Netflix"]], [3, 33, "Dune (1984)", []]]);
  assert.match(appels.find((a) => a.url.includes("search/movie")).url, /query=Dune&primary_release_year=1984/);
  const ecriture = appels.at(-1);
  assert.equal(ecriture.headers.apikey, "cle-secrete");
  assert.equal(JSON.parse(ecriture.body).length, 2);
});

test("conseils : classe par goûts, qualité et réalisateur, sans ce qui est refusé", () => {
  const film = (id, note, plus = {}) => ({ id, media_type: "movie", genre_ids: [18], vote_average: note, vote_count: 5000, title: `F${id}`, ...plus });
  const sources = [
    { titre: "Préféré", poids: 0.25, genres: [18], proches: [film(1, 6.6), film(2, 8.5), film(3, 8.5, { genre_ids: [99] }), film(9, 9)], auteur: "Nolan", deLui: [film(4, 8.5)] },
    { titre: "Moins aimé", poids: 0.05, genres: [35], proches: [film(2, 8.5), film(5, 8.5)], auteur: undefined, deLui: [] },
  ];
  const liste = noter(sources, [film(6, 9, { vote_count: 50 })], (r) => r.id === 9);
  assert.deepEqual(liste.map((c) => c.r.id), [2, 4, 3, 5, 1]);
  assert.deepEqual([liste[0].proche, liste[1].auteur], [["Préféré", "Moins aimé"], ["Nolan, comme Préféré"]]);
});

test("conseils : réservés à un membre, lus à son nom, sans saga ni suite déjà vues", async (t) => {
  const session = `Bearer x.${btoa('{"sub":"moi"}')}.y`;
  const demanderConseils = (Authorization) => servir(new Request("https://f", { method: "POST", headers: { apikey: "publique", ...(Authorization && { Authorization }) }, body: '{"conseils":"Films"}' }));
  const r = (id, title) => ({ id, title, media_type: "movie", genre_ids: [18], vote_average: 8, vote_count: 9000 });
  const fiche = (title, plus) => ({ title, release_date: "2000-01-01", genres: [{ id: 18, name: "Drame" }], overview: "", poster_path: null, ...FR("Netflix"), ...plus });
  const appels = reseau(t, {
    "https://base/rest/v1/avis": [
      { place: 1, revoir: "Terminé, je le reverrais", oeuvres: { titre: "Alien (saga)", type: "Films", plateformes: { genre: "movie", tmdb: 1 } } },
      { place: 2, revoir: "Abandonné", oeuvres: { titre: "Raté", type: "Films", plateformes: { genre: "movie", tmdb: 7 } } },
    ],
    "https://base/rest/v1/envies": [{ oeuvres: { titre: "Refusé", type: "Films", plateformes: { genre: "movie", tmdb: 5 } } }],
    "https://api.themoviedb.org/3/movie/1?": fiche("Alien", { credits: { crew: [] }, recommendations: { results: [r(1, "Alien"), r(2, "Alien 3"), r(3, "Prometheus"), r(4, "Blade Runner"), r(5, "Autre nom")] } }),
    "https://api.themoviedb.org/3/movie/3?": fiche("Prometheus", { belongs_to_collection: { id: 50, name: "Saga" } }),
    "https://api.themoviedb.org/3/collection/50": { parts: [{ id: 1 }, { id: 3 }] },
    "https://api.themoviedb.org/3/movie/4?": fiche("Blade Runner"),
    "https://api.themoviedb.org/3/discover": { results: [] },
  });
  assert.equal((await demanderConseils()).status, 401);
  assert.equal(appels.length, 0);
  const conseils = await (await demanderConseils(session)).json();
  assert.deepEqual(conseils.map((c) => [c.titre, c.raison, c.streaming]), [["Blade Runner", "Proche de : Alien", ["Netflix"]]]);
  for (const lecture of appels.slice(0, 2)) {
    assert.match(lecture.url, /membre=eq\.moi/);
    assert.equal(lecture.headers.Authorization, session);
  }
  assert(!appels.some((a) => /movie\/[57]\?/.test(a.url)));
});
