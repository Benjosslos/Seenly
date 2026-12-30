// Lancer : node --test
import assert from "node:assert/strict";
import { test } from "node:test";
import { servir } from "./plateformes.js";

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
