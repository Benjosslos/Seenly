// Lancer : node --test
import assert from "node:assert/strict";
import { test } from "node:test";
import { chiffrer, decrire, lireOffres, noter, partager, servir, varier } from "./plateformes.js";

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
const VIDE = { genres: [], credits: { cast: [], crew: [] }, videos: { results: [] } };
const dans = (jours) => new Date(Date.now() + jours * 24 * 3600 * 1000).toISOString();
const FR = (...noms) => ({ ...VIDE, "watch/providers": { results: { FR: { link: "https://l", flatrate: noms.map((provider_name) => ({ provider_name, logo_path: `/${provider_name.toLowerCase()}.jpg` })) } } } });

test("refuse les demandes mal formées et les inconnus, sans appeler TMDB", async (t) => {
  const appels = reseau(t, { "https://base/rest/v1/oeuvres": new Response("", { status: 401 }) });
  for (const corps of [{}, { oeuvres: [] }, { oeuvres: ["1)"] }, { oeuvres: Array(16).fill(1) }, { conseils: "Films", sauf: ["movie/1&x"] }, { saisons: [] }, { saisons: ["1/2/../3"] }, { saisons: Array(21).fill("1/1") }, { recherche: "a" }, { fiche: "movie/1/../2" }, { oeuvres: [1], numeros: { 1: "x/1" } }]) assert.equal((await demander(corps)).status, 400);
  assert.equal(appels.length, 0);
  assert.equal((await demander({ oeuvres: [1] })).status, 401);
  assert.deepEqual(appels.map((a) => a.headers), [{ apikey: "publique", Authorization: "Bearer membre" }]);
});

test("met à jour les titres périmés, garde le numéro connu, comprend « (1984) »", async (t) => {
  t.mock.method(console, "error", () => {});
  const appels = reseau(t, {
    "https://base/rest/v1/oeuvres": [
      { id: 1, type: "Films", titre: "Récent", plateformes: { genre: "movie", tmdb: 1, maj: new Date().toISOString(), v: 4 } },
      { id: 6, type: "Séries", titre: "Épisode loin", plateformes: { genre: "tv", tmdb: 6, maj: dans(-2), v: 4, prochain: dans(30) } },
      { id: 7, type: "Séries", titre: "Épisode demain", plateformes: { genre: "tv", tmdb: 77, maj: dans(-2), v: 4, prochain: dans(1) } },
      { id: 8, type: "Films", titre: "Ancienne version", plateformes: { genre: "movie", tmdb: 88, maj: new Date().toISOString(), v: 1 } },
      { id: 2, type: "Films", titre: "Connu", plateformes: { genre: "movie", tmdb: 22, maj: "1970-01-01T00:00:00+00:00" } },
      { id: 3, type: "Films", titre: "Dune (1984)", plateformes: null },
      { id: 4, type: "Séries", titre: "En panne", plateformes: null },
      { id: 5, type: "Films", titre: "Sans fiche", plateformes: { genre: "movie", tmdb: 55, maj: new Date().toISOString(), v: null } },
    ],
    "https://base/rest/v1/plateformes": {},
    "https://api.themoviedb.org/3/movie/22": { title: "Connu", release_date: "2001-01-01", ...FR("Netflix") },
    "https://api.themoviedb.org/3/movie/55": { title: "Sans fiche", release_date: "2002-01-01", poster_path: "/a.jpg", ...FR() },
    "https://api.themoviedb.org/3/tv/77": { name: "Épisode demain", first_air_date: "2020-01-01", seasons: [], episode_run_time: [], status: "Returning Series", ...FR() },
    "https://api.themoviedb.org/3/movie/88": { title: "Ancienne version", release_date: "2003-01-01", ...FR() },
    "https://api.themoviedb.org/3/search/movie": { results: [{ id: 33, title: "Dune", original_title: "Dune", genre_ids: [] }] },
    "https://api.themoviedb.org/3/movie/33": { title: "Dune", release_date: "1984-12-14", belongs_to_collection: { id: 9 }, ...FR() },
  });
  const lignes = await (await demander({ oeuvres: [1, 2, 3, 4, 5, 6, 7, 8] })).json();
  assert.deepEqual(lignes.map((l) => [l.oeuvre, l.tmdb, l.nom, l.streaming]), [[7, 77, "Épisode demain (2020)", []], [8, 88, "Ancienne version (2003)", []], [2, 22, "Connu (2001)", ["Netflix"]], [3, 33, "Dune (1984)", []], [5, 55, "Sans fiche (2002)", []]]);
  assert.equal(lignes.at(-1).fiche.affiche, "/a.jpg");
  assert.deepEqual(lignes[2].fiche.logos, { Netflix: "/netflix.jpg" });
  assert.match(appels.find((a) => a.url.includes("search/movie")).url, /query=Dune&primary_release_year=1984/);
  const ecriture = appels.at(-1);
  assert.equal(ecriture.headers.apikey, "cle-secrete");
  assert.equal(JSON.parse(ecriture.body).length, 5);
});

test("conseils : classe par goûts, qualité et réalisateur, sans ce qui est refusé", () => {
  const film = (id, note, plus = {}) => ({ id, media_type: "movie", genre_ids: [18], vote_average: note, vote_count: 5000, title: `F${id}`, ...plus });
  const sources = [
    { titre: "Préféré", poids: [0.25], genres: [18], proches: [film(1, 6.6), film(2, 8.5), film(3, 8.5, { genre_ids: [99] }), film(9, 9)], auteur: "Nolan", deLui: [film(4, 8.5)] },
    { titre: "Moins aimé", poids: [0.05], genres: [35], proches: [film(2, 8.5), film(5, 8.5)], auteur: undefined, deLui: [] },
  ];
  const liste = noter(sources, [film(6, 9, { vote_count: 50 })], (r) => r.id === 9);
  assert.deepEqual(liste.map((c) => c.r.id), [2, 4, 3, 5, 1]);
  assert.deepEqual([liste[0].proche, liste[1].auteur], [["Préféré", "Moins aimé"], ["Nolan, comme Préféré"]]);
});

test("conseils : ce qui ressemble aux refus recule, sauf dans un genre adoré", () => {
  const film = (id, genre) => ({ id, media_type: "movie", genre_ids: [genre], vote_average: 8, vote_count: 9000, title: `F${id}` });
  const sources = [{ titre: "A", poids: [0.25], genres: [18, 35], proches: [film(1, 27), film(2, 18), film(3, 18)], deLui: [] }];
  const rejets = (genre, proches = []) => Array.from({ length: 5 }, () => ({ genres: [genre], proches }));
  const ordre = (r) => noter(sources, [], () => false, r).map((c) => c.r.id);
  const note = (r, id) => noter(sources, [], () => false, r).find((c) => c.r.id === id).note;
  assert(note(rejets(27), 1) < note([], 1) / 2); // l'horreur, toujours refusée
  assert.equal(note(rejets(18), 2), note([], 2)); // le drame, refusé mais adoré
  assert.equal(note(rejets(27), 2), note([], 2));
  assert.deepEqual(ordre([]).slice(0, 2), [2, 3]);
  assert.deepEqual(ordre([{ genres: [18], proches: [film(2, 18)] }]).slice(0, 2), [3, 2]); // proche d'un seul abandon
});

test("conseils : trois titres de sources différentes quand c'est possible", () => {
  const liste = ["A", "A", "A", "B", "C", "A"].map((source, i) => ({ i, source }));
  assert.deepEqual(varier(liste).map((x) => x.i), [0, 3, 4, 1, 2, 5]);
  assert.deepEqual(varier([{ source: "A" }, { source: "A" }]).length, 2);
});

test("conseils : goûts simulés, sans titre abandonné ni bas de classement comme modèle", async (t) => {
  const session = `Bearer x.${btoa('{"sub":"moi"}')}.y`;
  const r = (id, genre) => ({ id, title: `Titre${id}`, media_type: "movie", genre_ids: [genre], vote_average: 8, vote_count: 9000 });
  const fiche = (id, genre, proches = []) => ({ title: `Titre${id}`, release_date: "2000-01-01", genres: [{ id: genre, name: `G${genre}` }], overview: "", poster_path: null, ...FR("Netflix"), credits: { crew: [], cast: [] }, recommendations: { results: proches } });
  // 1 à 10 classés (science-fiction en haut, comédie en bas), 3 abandonné ; 20 à 24 refusés (horreur).
  const vu = (id, plus) => ({ oeuvres: { titre: `Vu${id}`, type: "Films", plateformes: { genre: "movie", tmdb: id } }, ...plus });
  const fiches = {};
  for (let i = 1; i <= 10; i++) fiches[i] = fiche(i, i <= 5 ? 878 : 35, [r(100 + i, i <= 5 ? 878 : 35), r(200 + i, 27), r(20, 27)]);
  for (let i = 20; i <= 24; i++) fiches[i] = fiche(i, 27);
  for (let i = 100; i <= 210; i++) fiches[i] = fiche(i, i > 200 ? 27 : 878);
  const appels = reseau(t, {
    "https://base/rest/v1/avis": Array.from({ length: 10 }, (_, i) => vu(i + 1, { place: i + 1, revoir: i === 2 ? "Abandonné" : null })),
    "https://base/rest/v1/envies": [20, 21, 22, 23, 24].map((id) => vu(id, { refus: true })),
    ...Object.fromEntries(Object.entries(fiches).map(([id, f]) => [`https://api.themoviedb.org/3/movie/${id}?`, f])),
    "https://api.themoviedb.org/3/discover": { results: [] },
  });
  const recus = await (await servir(new Request("https://f", { method: "POST", headers: { apikey: "publique", Authorization: session }, body: '{"conseils":"Films"}' }))).json();
  const ids = recus.map((c) => +c.tmdb.split("/")[1]);
  assert.deepEqual(ids.slice(0, 3).map((id) => id < 200), [true, true, true]); // la science-fiction d'abord, pas l'horreur
  assert(!ids.includes(103) && !ids.includes(20)); // ni le voisin de l'abandon, ni un refus
  assert(ids.every((id) => ![107, 108, 109, 110].includes(id))); // rien d'après le bas du classement
  assert(!recus.some((c) => "source" in c));
  assert(appels.length > 0);
});

test("conseils : réservés à un membre, lus à son nom, sans saga ni suite déjà vues", async (t) => {
  const session = `Bearer x.${btoa('{"sub":"moi"}')}.y`;
  const demanderConseils = (Authorization) => servir(new Request("https://f", { method: "POST", headers: { apikey: "publique", ...(Authorization && { Authorization }) }, body: '{"conseils":"Films","sauf":["movie/12"]}' }));
  const r = (id, title) => ({ id, title, media_type: "movie", genre_ids: [18], vote_average: 8, vote_count: 9000 });
  const fiche = (title, plus) => ({ title, release_date: "2000-01-01", genres: [{ id: 18, name: "Drame" }], overview: "", poster_path: null, ...FR("Netflix"), ...plus });
  const appels = reseau(t, {
    "https://base/rest/v1/avis": [
      { place: 1, oeuvres: { titre: "Alien (saga)", type: "Films", plateformes: { genre: "movie", tmdb: 1 } } },
      { place: 2, oeuvres: { titre: "Second", type: "Films", plateformes: { genre: "movie", tmdb: 7 } } },
      { place: 3, oeuvres: { titre: "Vu", type: "Séries", plateformes: { genre: "tv", tmdb: 70 } } },
    ],
    "https://base/rest/v1/envies": [{ oeuvres: { titre: "Refusé", type: "Films", plateformes: { genre: "movie", tmdb: 5 } } }],
    "https://api.themoviedb.org/3/movie/1?": fiche("Alien", { credits: { crew: [] }, recommendations: { results: [r(1, "Alien"), r(2, "Alien 3"), r(3, "Prometheus"), r(4, "Blade Runner"), r(5, "Autre nom")] } }),
    "https://api.themoviedb.org/3/movie/3?": fiche("Prometheus", { belongs_to_collection: { id: 50, name: "Saga" } }),
    "https://api.themoviedb.org/3/collection/50": { parts: [{ id: 1 }, { id: 3 }] },
    "https://api.themoviedb.org/3/movie/4?": fiche("Blade Runner"),
    "https://api.themoviedb.org/3/movie/6?": fiche("Dragon", {}),
    "https://api.themoviedb.org/3/movie/7?": fiche("Second", { credits: { crew: [] }, recommendations: { results: [r(6, "Dragon"), r(12, "Déjà passé")] } }),
    "https://api.themoviedb.org/3/discover": { results: [] },
  });
  assert.equal((await demanderConseils()).status, 401);
  assert.equal(appels.length, 0);
  const conseils = await (await demanderConseils(session)).json();
  assert.deepEqual(conseils.map((c) => [c.titre, c.raison, c.streaming]), [["Blade Runner", "Proche de : Alien", ["Netflix"]], ["Dragon", "Proche de : Second", ["Netflix"]]]);
  for (const lecture of appels.slice(0, 2)) {
    assert.match(lecture.url, /membre=(eq\.moi|in\.\(moi\))$/);
    assert.equal(lecture.headers.Authorization, session);
  }
  assert.match(appels[0].url, /avis\?select=place,revoir,oeuvres/); // le classement et les abandons, sans le reste du questionnaire
  assert(!appels.some((a) => /movie\/5\?/.test(a.url)));
});

test("fiche : acteurs pour un film, studio pour un dessin animé", () => {
  const f = { ...VIDE, title: "T", release_date: "2010-07-16", runtime: 148, poster_path: "/a", backdrop_path: "/f", overview: "", genres: [{ id: 28, name: "Action" }], production_companies: [{ id: 3, name: "Pixar" }],
    credits: { cast: [{ id: 7, name: "Leo", character: "Cobb", profile_path: "/leo.jpg" }], crew: [{ id: 5, name: "Nolan", job: "Director" }] } };
  const film = decrire(f);
  assert.deepEqual([film.annee, film.duree, film.auteur, film.genres], ["2010", "2 h 28", "Nolan", ["Action"]]);
  assert.deepEqual(film.personnes.map((p) => [p.nom, p.role]), [["Nolan", "réalisation"], ["Leo", "acteur"]]);
  assert.deepEqual([film.personnes[1].photo, film.personnes[1].personnage], ["/leo.jpg", "Cobb"]);
  assert.deepEqual(decrire({ ...f, genres: [{ id: 16, name: "Animation" }] }).personnes.map((p) => p.role), ["réalisation", "studio"]);
});

test("séries : numéros qui repartent à 1 ou se suivent, prochain épisode", () => {
  const e = (season_number, episode_number, air_date) => ({ season_number, episode_number, air_date, name: "Nom", runtime: 24 });
  const serie = (plus) => decrire({ ...VIDE, name: "S", seasons: [[0, 9], [1, 61], [2, 16], [3, 0]].map(([season_number, episode_count]) => ({ season_number, episode_count })), episode_run_time: [], status: "Returning Series", ...plus });
  const suivie = serie({ last_episode_to_air: e(2, 70, "2026-01-01"), next_episode_to_air: e(2, 71, "2026-01-08") });
  assert.deepEqual(suivie.saisons, [[1, 1, 61], [2, 62, 16]]);
  assert.deepEqual(suivie.prochain, { date: "2026-01-08", nom: "Nom", saison: 2, episode: 71 });
  assert.deepEqual([suivie.minutes, suivie.finie], [24, false]);
  const classique = serie({ last_episode_to_air: e(2, 16, "2026-01-01"), next_episode_to_air: null, status: "Ended" });
  assert.deepEqual(classique.saisons, [[1, 1, 61], [2, 1, 16]]);
  assert.deepEqual([classique.prochain, classique.finie], [null, true]);
  assert.deepEqual(serie({ last_episode_to_air: null }).saisons, [[1, 1, 61], [2, 1, 16]]); // pas encore diffusée
});

test("films : date de sortie en France, bande-annonce française et officielle d'abord", () => {
  const video = (key, type, iso_639_1, official, published_at, site = "YouTube") => ({ key, type, iso_639_1, official, published_at, site });
  const film = decrire({
    ...VIDE, title: "F", release_date: "2999-01-01",
    release_dates: { results: [{ iso_3166_1: "US", release_dates: [{ type: 3, release_date: "2999-01-01T00:00:00.000Z" }] }, { iso_3166_1: "FR", release_dates: [{ type: 1, release_date: "2998-12-01T00:00:00.000Z" }, { type: 3, release_date: "2999-02-03T00:00:00.000Z" }] }] },
    videos: { results: [video("anglaise", "Trailer", "en", true, "2020"), video("ailleurs", "Trailer", "fr", true, "2019", "Vimeo"), video("extrait", "Clip", "fr", true, "2019"), video("recente", "Trailer", "fr", true, "2022"), video("bonne", "Trailer", "fr", true, "2021")] },
  });
  assert.deepEqual([film.prochain, film.bande], [{ date: "2999-02-03", nom: "F" }, "bonne"]);
  const sorti = decrire({ ...VIDE, title: "F", release_date: "2001-01-01" });
  assert.deepEqual([sorti.prochain, sorti.bande], [null, null]);
});

test("saga : le film à venir est annoncé, une bande-annonce retirée de YouTube est passée", async (t) => {
  reseau(t, {
    "https://www.youtube.com/oembed?format=json&url=https://www.youtube.com/watch?v=morte": new Response("", { status: 404 }),
    "https://www.youtube.com/oembed?format=json&url=https://www.youtube.com/watch?v=vive": {},
    "https://api.themoviedb.org/3/movie/1": { title: "Un", release_date: "2001-01-01", runtime: 90, belongs_to_collection: { id: 9, name: "Saga" }, ...FR(), videos: { results: ["morte", "vive"].map((key, i) => ({ key, site: "YouTube", type: "Trailer", published_at: `202${i}` })) } },
    "https://api.themoviedb.org/3/collection/9": { id: 9, name: "Saga", parts: [{ id: 3, title: "Sans date" }, { id: 2, title: "Deux", release_date: "2999-01-01" }, { id: 1, title: "Un", release_date: "2001-01-01" }] },
  });
  const { nom, fiche } = await lireOffres("movie", 1, true);
  assert.deepEqual([nom, fiche.prochain, fiche.bande], ["Saga, 1 films", { date: "2999-01-01", nom: "Deux" }, "vive"]);
  for (const [nom, attendu] of [["Dune - Saga", "Dune"], ["Matrix - La saga", "Matrix"], ["Saga Alien", "Alien"], ["John Wick (Collection)", "John Wick"]])
    assert.equal(decrire({ ...VIDE, title: "Un", release_date: "2001-01-01", belongs_to_collection: { id: 9, name: nom } }).saga.nom, attendu);
  assert.deepEqual(fiche.films.map((f) => f.minutes), [90, undefined]);
  assert.deepEqual([fiche.films.map((f) => f.nom), fiche.saisons, fiche.dernier.episode, fiche.finie], [["Un", "Deux"], [[1, 1, 2]], 1, false]);
});

test("épisodes d'une saison : dans l'ordre demandé, membres seulement", async (t) => {
  t.mock.method(console, "error", () => {});
  const episodes = [{ episode_number: 62, name: "Nom", air_date: "2001-03-21", runtime: 24, still_path: "/i.jpg", overview: "Texte", crew: [] }];
  const appels = reseau(t, { "https://base/rest/v1/membres": [], "https://api.themoviedb.org/3/tv/5/season/2": { name: "Saison 2", episodes } });
  const lues = await (await demander({ saisons: ["6/1", "5/2"] })).json();
  assert.deepEqual(lues, [null, { nom: "Saison 2", episodes: [{ n: 62, nom: "Nom", date: "2001-03-21", minutes: 24, image: "/i.jpg", resume: "Texte" }] }]);
  assert.equal(appels[0].headers.Authorization, "Bearer membre");
  assert.equal((await demander({ saisons: ["6/1"] })).status, 502);
});

test("épisodes : refusés à un visiteur, sans appeler TMDB", async (t) => {
  const appels = reseau(t, { "https://base/rest/v1/membres": new Response("", { status: 401 }) });
  assert.equal((await demander({ saisons: ["5/2"] })).status, 401);
  assert.equal(appels.length, 1);
});

test("à plusieurs : un titre qui plaît à tous passe devant le favori d'un seul", () => {
  const film = (id) => ({ id, media_type: "movie", genre_ids: [18], vote_average: 8, vote_count: 5000, title: `F${id}` });
  const source = (titre, poids, proches) => ({ titre, poids, genres: [18], proches, deLui: [] });
  const liste = noter([source("A", [0.25, 0], [film(1), film(2)]), source("A2", [0.2, 0], [film(1)]), source("B", [0, 0.25], [film(3), film(2)])], [], () => false);
  assert.equal(liste[0].r.id, 2);
  assert.deepEqual(liste[0].pour, ["A", "B"]);
});

test("à plusieurs : chacun a un titre pour lui dans les trois premiers", () => {
  const c = (note, ...pour) => ({ note, pour });
  assert.deepEqual(partager([c(10, "A"), c(9, "A"), c(8, "A"), c(5, undefined, "B")], 3).map((x) => x.note), [10, 5, 9]);
  assert.equal(partager([c(1, "A")], 3).length, 1);
});

test("à plusieurs : classements réunis, rien de déjà vu par l'un ou l'autre", async (t) => {
  const session = `Bearer x.${btoa('{"sub":"moi"}')}.y`, ami = "0a1b2c3d-0000-4000-8000-00000000000a";
  const ensemble = (avec) => servir(new Request("https://f", { method: "POST", headers: { apikey: "publique", Authorization: session }, body: JSON.stringify({ conseils: "Films", avec }) }));
  const r = (id, title) => ({ id, title, media_type: "movie", genre_ids: [18], vote_average: 8, vote_count: 9000 });
  const fiche = (title, plus) => ({ title, release_date: "2000-01-01", genres: [{ id: 18, name: "Drame" }], overview: "", poster_path: null, ...FR("Netflix"), ...plus });
  const vu = (membre, place, titre, tmdb) => ({ membre, place, oeuvres: { titre, type: "Films", plateformes: { genre: "movie", tmdb } } });
  const appels = reseau(t, {
    "https://base/rest/v1/avis": [vu("moi", 1, "Alien", 1), vu(ami, 1, "Seven", 2), vu(ami, 2, "Blade Runner", 4)],
    "https://base/rest/v1/envies": [],
    "https://api.themoviedb.org/3/movie/1?": fiche("Alien", { recommendations: { results: [r(4, "Blade Runner"), r(3, "Zodiac")] } }),
    "https://api.themoviedb.org/3/movie/2?": fiche("Seven", { recommendations: { results: [r(1, "Alien"), r(3, "Zodiac")] } }),
    "https://api.themoviedb.org/3/movie/4?": fiche("Blade Runner", { recommendations: { results: [] } }),
    "https://api.themoviedb.org/3/movie/3?": fiche("Zodiac"),
    "https://api.themoviedb.org/3/discover": { results: [] },
  });
  assert.equal((await ensemble(["moi),x"])).status, 400);
  assert.equal(appels.length, 0);
  const titres = await (await ensemble([ami])).json();
  assert.deepEqual(titres.map((c) => [c.titre, c.pour]), [["Zodiac", { moi: "Alien", [ami]: "Seven" }]]);
  assert.match(appels[0].url, new RegExp(`select=membre,place,revoir,.*&membre=in\\.\\(moi,${ami}\\)$`));
  assert.match(appels[1].url, /membre=eq\.moi&refus=is\.true$/);
});

test("recherche : rangée par catégorie, sans les personnes, membres seulement", async (t) => {
  const r = (id, media_type, nom, plus) => ({ id, media_type, [media_type === "movie" ? "title" : "name"]: nom, genre_ids: [], original_language: "en", poster_path: "/a.jpg", ...plus });
  const reponses = {
    "https://base/rest/v1/membres": [],
    "https://api.themoviedb.org/3/search/multi": { results: [r(9, "movie", "Sans affiche", { poster_path: null }), r(1, "movie", "Dune", { release_date: "2021-09-15" }), r(2, "person", "Dune"), r(3, "tv", "Frieren", { genre_ids: [16], original_language: "ja" }), r(4, "tv", "Arcane", { genre_ids: [16] }), r(5, "tv", "Dark")] },
  };
  const appels = reseau(t, reponses);
  const trouves = await (await demander({ recherche: " dune " })).json();
  assert.deepEqual(trouves.map((x) => [x.tmdb, x.type, x.annee]), [["movie/1", "Films", "2021"], ["tv/3", "Animés", ""], ["tv/4", "Séries", ""], ["tv/5", "Séries", ""], ["movie/9", "Films", ""]]);
  assert.match(appels[1].url, /query=dune$/);
  reponses["https://base/rest/v1/membres"] = new Response("", { status: 401 });
  assert.equal((await demander({ recherche: "dune" })).status, 401);
  assert.equal(appels.length, 3);
});

test("catégories : animés japonais et leurs films, films d'animation et Ghibli, séries d'ailleurs", async (t) => {
  const type = (plus) => decrire({ ...VIDE, title: "T", genres: [{ id: 16, name: "Animation" }], production_companies: [], ...plus }).type;
  assert.deepEqual([type({ original_language: "en" }), type({ original_language: "ja" }), type({ original_language: "ja", production_companies: [{ id: 10342, name: "Studio Ghibli" }] }), type({ genres: [] })], ["Dessins animés", "Animés", "Dessins animés", "Films"]);
  const serie = { seasons: [], episode_run_time: [], status: "Ended" };
  assert.deepEqual([type({ ...serie, original_language: "ja" }), type({ ...serie, original_language: "en" }), type({ ...serie, genres: [] })], ["Animés", "Séries", "Séries"]);
  const r = (id, title, original_language) => ({ id, media_type: "movie", title, genre_ids: [16], original_language, poster_path: "/a.jpg" });
  reseau(t, { "https://base/rest/v1/membres": [], "https://api.themoviedb.org/3/discover": { results: [{ id: 901 }] }, "https://api.themoviedb.org/3/search/multi": { results: [r(901, "Totoro", "ja"), r(902, "One Piece Red", "ja"), r(903, "Coco", "en")] } });
  assert.deepEqual((await (await demander({ recherche: "film" })).json()).map((x) => x.type), ["Dessins animés", "Animés", "Dessins animés"]);
});

test("anglais : titre, affiche et résumé à côté du français, qui reste celui de la base", async (t) => {
  const fr = { ...FR("Netflix"), title: "Le Voyage de Chihiro", poster_path: "/fr.jpg", overview: "Une fillette", release_date: "2001-07-20" }, en = { title: "Spirited Away", poster_path: "/en.jpg", overview: "A girl", videos: { results: [{ site: "YouTube", type: "Trailer", iso_639_1: "en", key: "k", published_at: "" }] } };
  const appels = [];
  t.mock.method(globalThis, "fetch", async (url) => {
    const u = String(url);
    appels.push(u);
    const f = u.includes("language=en-US") ? en : fr;
    return Response.json(u.includes("/membres") ? [] : u.includes("/search/multi") ? { results: [{ id: 129, media_type: "movie", genre_ids: [], original_language: "en", ...f }] } : f);
  });
  const { fiche } = await lireOffres("movie", 129);
  assert.deepEqual([fiche.titre, fiche.affiche, fiche.en], ["Le Voyage de Chihiro", "/fr.jpg", { titre: "Spirited Away", affiche: "/en.jpg", resume: "A girl", bande: "k" }]);
  const [trouve] = await (await demander({ recherche: "chihiro", langue: "en" })).json();
  assert.deepEqual([trouve.titre, trouve.en], ["Le Voyage de Chihiro", { titre: "Spirited Away", affiche: "/en.jpg", resume: "A girl" }]);
  appels.length = 0;
  assert.equal((await (await demander({ recherche: "chihiro" })).json())[0].en, undefined);
  assert(!appels.some((u) => u.includes("en-US"))); // rien de plus pour ceux qui restent en français
});

test("accueil : titres connus par catégorie, une affiche par saga, gardés pour le suivant", async (t) => {
  const appels = reseau(t, {
    "https://base/rest/v1/membres": [{ id: "x" }],
    "https://api.themoviedb.org/3/discover/movie": { results: [
      { id: 1, title: "Harry 1", genre_ids: [14], poster_path: "/1.jpg", release_date: "2001-01-01", vote_count: 90 },
      { id: 2, title: "Harry 2", genre_ids: [14], poster_path: "/2.jpg", release_date: "2002-01-01", vote_count: 80 },
      { id: 3, title: "Seul", genre_ids: [14], poster_path: "/3.jpg", release_date: "2003-01-01", vote_count: 95 },
      { id: 4, title: "Suite pas sortie", genre_ids: [14], poster_path: "/4.jpg", release_date: "2004-01-01", vote_count: 70 },
      { id: 695721, title: "Ballade", genre_ids: [14], poster_path: "/5.jpg", release_date: "2023-01-01", vote_count: 60 },
    ] },
    "https://api.themoviedb.org/3/movie/1?": { belongs_to_collection: { id: 9, name: "Harry - Saga", poster_path: "/s.jpg" } },
    "https://api.themoviedb.org/3/movie/2?": { belongs_to_collection: { id: 9, name: "Harry - Saga", poster_path: "/s.jpg" } },
    "https://api.themoviedb.org/3/movie/3?": { belongs_to_collection: null },
    "https://api.themoviedb.org/3/movie/4?": { belongs_to_collection: { id: 8, name: "Autre - Saga" } },
    "https://api.themoviedb.org/3/collection/9": { parts: [{ release_date: "2001-01-01" }, { release_date: "2002-01-01" }] },
    "https://api.themoviedb.org/3/collection/8": { parts: [{ release_date: "2004-01-01" }, { release_date: dans(90).slice(0, 10) }] },
  });
  const recus = await (await demander({ populaires: "Films" })).json();
  assert.deepEqual(recus.map((r) => [r.tmdb, r.titre, r.affiche, r.saga]), [["movie/3", "Seul", "/3.jpg", undefined], ["movie/1", "Harry (saga)", "/s.jpg", 9], ["movie/4", "Suite pas sortie", "/4.jpg", undefined]]);
  const n = appels.length;
  await demander({ populaires: "Films" });
  assert.equal(appels.length, n + 1); // le contrôle du membre, sans rappeler TMDB
  for (const corps of [{ populaires: "constructor" }, { populaires: "Films", page: 0 }, { populaires: "Films", page: "1" }, { populaires: "Films", page: 21 }, { populaires: "Films", rayon: "constructor" }]) assert.equal((await demander(corps)).status, 400);
});

test("catalogue : un genre ou les sorties récentes, sans mélanger les rayons", async (t) => {
  const r = (id) => ({ id, title: `T${id}`, name: `T${id}`, genre_ids: [16, 35], original_language: "en", poster_path: "/a.jpg", vote_count: 9, release_date: "2020-01-01" });
  const appels = reseau(t, { "https://base/rest/v1/membres": [{ id: "moi" }], "https://api.themoviedb.org/3/discover": { results: [r(1)] }, "https://api.themoviedb.org/3/movie/": { belongs_to_collection: null } });
  const lire = async (corps) => { appels.length = 0; const x = await (await demander(corps)).json(); return [x.length, appels.filter((a) => a.url.includes("/discover/")).map((a) => a.url)]; };
  const [, comedies] = await lire({ populaires: "Dessins animés", rayon: "Comédie" });
  assert(comedies.at(-1).includes("discover/movie") && comedies.at(-1).includes("with_genres=16,35"));
  const [, peur] = await lire({ populaires: "Dessins animés", rayon: "Horreur" });
  assert(peur.length === 1 && peur[0].includes("discover/movie"));
  const [, recents] = await lire({ populaires: "Films", rayon: "Récents" });
  assert.match(recents[0], /primary_release_date\.gte=20\d\d-/);
  assert.deepEqual((await lire({ populaires: "Films", rayon: "Récents" }))[1], []); // gardé pour le suivant
});

test("fiche seule, et numéro choisi dans la recherche plutôt que le premier titre du même nom", async (t) => {
  const appels = reseau(t, {
    "https://base/rest/v1/membres": [], "https://base/rest/v1/plateformes": {},
    "https://base/rest/v1/oeuvres": [{ id: 1, type: "Films", titre: "Dune", plateformes: null }, { id: 2, type: "Films", titre: "Connu", plateformes: { genre: "movie", tmdb: 22, maj: "1970-01-01T00:00:00+00:00" } }],
    "https://api.themoviedb.org/3/movie/841": { title: "Dune", release_date: "1984-12-14", ...FR("Netflix") },
    "https://api.themoviedb.org/3/movie/22": { title: "Connu", release_date: "2001-01-01", ...FR() },
  });
  const seule = await (await demander({ fiche: "movie/841" })).json();
  assert.deepEqual([seule.titre, seule.streaming, seule.logos], ["Dune", ["Netflix"], { Netflix: "/netflix.jpg" }]);
  const lignes = await (await demander({ oeuvres: [1, 2], numeros: { 1: "movie/841", 2: "movie/999" } })).json();
  assert.deepEqual(lignes.map((l) => l.tmdb), [841, 22]); // un numéro déjà connu ne change pas
  assert(!appels.some((a) => a.url.includes("search/")));
});

test("notifications : message chiffré comme dans l'exemple de la norme (RFC 8291)", async () => {
  const { subtle } = crypto, P256 = { name: "ECDH", namedCurve: "P-256" };
  const publique = "BP4z9KsN6nGRTbVYI_c7VJSPQTBtkgcy27mlmlMoZIIgDll6e3vCYLocInmYWAmS6TlzAC8wEqKK6PBru3jl7A8";
  const brute = Buffer.from(publique, "base64url"), b64 = (b) => Buffer.from(b).toString("base64url");
  const jwk = { kty: "EC", crv: "P-256", x: b64(brute.subarray(1, 33)), y: b64(brute.subarray(33)), d: "yfWPiYE-n46HLnH0KqZOF1fJJU3MYrct3AELtAQ-oRw", ext: true };
  const paire = { publicKey: await subtle.importKey("raw", brute, P256, true, []), privateKey: await subtle.importKey("jwk", jwk, P256, false, ["deriveBits"]) };
  const corps = await chiffrer("When I grow up, I want to be a watermelon",
    { p256dh: "BCVxsr7N_eNgVRqvHtD0zTZsEc6-VV-JvLexhqUzORcxaOzi6-AYWXvTBHm4bjyPjs7Vd8pZGH6SRpkNtoIAiw4", auth: "BTBZMqHH6r4Tts7J_aSIgg" },
    { paire, sel: new Uint8Array(Buffer.from("DGv6ra1nlYgDCS1FRnbzlw", "base64url")) });
  assert.equal(b64(corps), "DGv6ra1nlYgDCS1FRnbzlwAAEABBBP4z9KsN6nGRTbVYI_c7VJSPQTBtkgcy27mlmlMoZIIgDll6e3vCYLocInmYWAmS6TlzAC8wEqKK6PBru3jl7A_yl95bQpu6cVPTpK4Mqgkf1CXztLVBSt2Ks3oZwbuwXPXLWyouBWLVWGNWQexSgSxsj_Qulcy4a-fN");
});
