// Plateformes en France (données JustWatch, via TMDB) et conseils personnalisés. Ce fichier sert deux fois :
// - fonction Supabase « plateformes » : à coller en entier dans Edge Functions, avec le secret TMDB_TOKEN ;
// - ou-regarder.mjs, qui remplit les fiches du vault avec les mêmes recherches.

const env = (nom) => (globalThis.Deno ? Deno.env.get(nom) : process.env[nom]);
const GENRES = { Films: ["movie"], Séries: ["tv"], Animés: ["tv", "movie"], "Dessins animés": ["movie"] };
const JOUR = 24 * 3600 * 1000;
const SEMAINE = 7 * JOUR;
const VERSION = 6; // à augmenter quand decrire() change : les fiches déjà en base sont refaites. Même numéro dans app.js.
const VARIANTE = / ((standard )?with ads|amazon channel|apple tv channel)$/i;
const aujourdhui = () => new Date().toISOString().slice(0, 10);
const nomCourt = (nom) => nom.trim().replace(/^(Animation|Anime) Digital Network/, "ADN").replace(/^Paramount Plus/, "Paramount+");
// Films que TMDB ne range pas dans la saga : numéro de la saga → numéros des films.
const HORS_SAGA = {
  131635: [695721, 1300968], // Hunger Games : La Ballade du serpent, Lever de soleil sur la moisson
  86055: [479455], // Men in Black: International
};

export async function tmdb(chemin, params = {}) {
  const url = new URL(`https://api.themoviedb.org/3/${chemin}`);
  url.search = new URLSearchParams({ language: "fr-FR", ...params });
  const r = await fetch(url, {
    headers: { Authorization: `Bearer ${env("TMDB_TOKEN")}` },
    signal: AbortSignal.timeout(15000),
  });
  if (r.status === 401) throw new Error("Jeton TMDB refusé : il faut le « jeton d'accès en lecture » (le long, qui commence par eyJ).");
  if (!r.ok) throw new Error(`TMDB a répondu ${r.status} pour ${chemin}. Réessayer plus tard.`);
  return r.json();
}

/** Cherche un titre dans les genres donnés ("movie", "tv"), dans l'ordre. */
export async function chercher(genres, titre, { annee, animation } = {}) {
  const simple = (s) => s.normalize("NFD").replace(/[^\p{L}\p{N}]/gu, "").toLowerCase();
  const listes = await Promise.all(
    genres.map(async (genre) => {
      const filtre = annee ? { [genre === "tv" ? "first_air_date_year" : "primary_release_year"]: annee } : {};
      const { results } = await tmdb(`search/${genre}`, { query: titre, ...filtre });
      return results
        .filter((r) => !animation || r.genre_ids.includes(16))
        .map((r) => ({ genre, id: r.id, noms: [r.title ?? r.name, r.original_title ?? r.original_name] }));
    }),
  );
  const trouves = listes.flat();
  const exact = trouves.find((r) => r.noms.some((n) => simple(n) === simple(titre)));
  const choix = exact ?? trouves[0];
  return choix && { genre: choix.genre, id: choix.id, nom: choix.noms[0], exact: Boolean(exact) };
}

// --- Fiche d'un titre : images, équipe, bande-annonce, saisons ---

/** L'appli reste en français dans la base ; `en` donne à côté ce que TMDB a en anglais, pour ceux qui la lisent en anglais (anglais.js). */
const EN = { language: "en-US" };
const versAnglais = (r) => Object.fromEntries(Object.entries({ titre: r.title ?? r.name, affiche: r.poster_path, resume: r.overview }).filter(([, x]) => x));
/** Ajoute `en` à des titres lus dans une liste. `chemin` : la même liste, relue en anglais. Sans elle, ils restent en français. */
async function traduire(titres, chemin, params, media_type) {
  const { results } = await tmdb(chemin, { ...params, ...EN }).catch((e) => console.error(e.message) ?? { results: [] });
  const lus = new Map(results.map((r) => [`${r.media_type ?? media_type}/${r.id}`, versAnglais(r)]));
  return titres.map((t) => (lus.has(t.tmdb) ? { ...t, en: lus.get(t.tmdb) } : t));
}
async function ficheAnglaise(cle, recu) {
  try {
    const f = await tmdb(cle, { append_to_response: "videos", ...EN }), saga = f.belongs_to_collection;
    return { en: { ...versAnglais(f), bande: (await premiereLisible(bandesDe({ videos: f.videos ?? { results: [] } }, "en"))) ?? undefined }, saga: saga && recu.belongs_to_collection && { nom: nomSaga(saga) } };
  } catch (e) {
    console.error(e.message);
    return {};
  }
}

/** Tout ce que decrire() lit, en une demande. `cle` : « movie/27205 » ou « tv/1396 ». */
const detailler = (cle) =>
  tmdb(cle, { append_to_response: "watch/providers,credits,videos" + (cle.startsWith("movie/") ? ",release_dates" : ""), include_video_language: "fr,en,null" });
const GENRES_FR = { "Action & Adventure": "Action et aventure", "Science-Fiction & Fantastique": "Science-fiction et fantastique", "War & Politics": "Guerre et politique", Kids: "Jeunesse" };
const auteurDe = (f) => f.created_by?.[0] ?? f.credits.crew.find((c) => c.job === "Director");
const nomsGenres = (f) => f.genres.filter((g) => g.id !== ANIMATION).map((g) => GENRES_FR[g.name] ?? g.name);

/** Bandes-annonces sur YouTube : en français d'abord, et les plus anciennes, qui n'en disent pas trop sur la suite d'une série. */
function bandesDe(f, langue = "fr") {
  const rang = (v) => [v.type !== "Trailer", v.iso_639_1 !== langue, !v.official].map(Number).join("") + v.published_at;
  return f.videos.results.filter((v) => v.site === "YouTube" && ["Trailer", "Teaser"].includes(v.type)).sort((a, b) => rang(a).localeCompare(rang(b))).map((v) => v.key);
}
/** Première vidéo encore en ligne et lisible hors de YouTube, parmi trois. Si YouTube ne répond pas, on la garde. */
async function premiereLisible(cles) {
  for (const cle of cles.slice(0, 3)) {
    const r = await fetch(`https://www.youtube.com/oembed?format=json&url=https://www.youtube.com/watch?v=${cle}`, { signal: AbortSignal.timeout(5000) }).catch(() => null);
    if (![400, 401, 403, 404].includes(r?.status)) return cle;
  }
  return null;
}
/** Date de sortie en France, sinon la première dans le monde. Type 1 : simple avant-première. */
function sortieDe(f) {
  const enFrance = f.release_dates?.results.find((r) => r.iso_3166_1 === "FR")?.release_dates.filter((d) => d.type !== 1).map((d) => d.release_date.slice(0, 10)).sort()[0];
  return enFrance ?? f.release_date;
}
/** Saisons et repères d'une série. `saisons` : [numéro, premier épisode, nombre d'épisodes], sans les épisodes spéciaux. */
function suivreSerie(f) {
  const reperer = (e) => e && { date: e.air_date, nom: e.name, saison: e.season_number, episode: e.episode_number };
  const saisons = f.seasons.filter((s) => s.season_number && s.episode_count);
  const repere = f.last_episode_to_air ?? f.next_episode_to_air;
  // Certaines longues séries : les numéros se suivent d'une saison à l'autre au lieu de repartir à 1.
  const continu = repere?.episode_number > (saisons.find((s) => s.season_number === repere?.season_number)?.episode_count ?? Infinity);
  let avant = 0;
  return {
    saisons: saisons.map((s) => [s.season_number, continu ? (avant += s.episode_count) - s.episode_count + 1 : 1, s.episode_count]),
    dernier: reperer(f.last_episode_to_air) ?? null, prochain: reperer(f.next_episode_to_air) ?? null,
    minutes: f.episode_run_time[0] ?? f.last_episode_to_air?.runtime ?? null, finie: ["Ended", "Canceled"].includes(f.status),
  };
}
/** Ce que l'appli affiche d'un titre. `longueur` : minutes d'un film, saisons d'une série. `prochain` : prochain épisode ou film à sortir. */
const nomSaga = ({ name }) => (name ?? "").replace(/^(la )?saga\s+|\s*[-–:(]?\s*(la )?(saga|collection)\)?$/gi, "");
export function decrire(f) {
  const anime = f.genres.some((g) => g.id === ANIMATION); // ses acteurs sont des doubleurs : proposer le studio à la place
  const auteur = auteurDe(f);
  const longueur = f.runtime || f.number_of_seasons || 0;
  const sortie = sortieDe(f);
  return {
    v: VERSION, type: typeDe({ media_type: f.seasons ? "tv" : "movie", genre_ids: f.genres.map((g) => g.id), original_language: f.original_language, id: f.id }, f.production_companies?.some((c) => c.id === GHIBLI)),
    titre: f.title ?? f.name, annee: (f.release_date ?? f.first_air_date ?? "").slice(0, 4), affiche: f.poster_path, fond: f.backdrop_path, resume: f.overview,
    genres: nomsGenres(f).slice(0, 3), auteur: auteur?.name ?? "", longueur,
    duree: !longueur ? "" : f.runtime ? `${Math.floor(longueur / 60)} h ${String(longueur % 60).padStart(2, "0")}` : `${longueur} saison${longueur > 1 ? "s" : ""}`,
    personnes: [
      ...(auteur ? [{ id: auteur.id, nom: auteur.name, photo: auteur.profile_path ?? null, role: f.created_by?.length ? "création" : "réalisation" }] : []),
      ...(anime ? f.production_companies.slice(0, 2).map((c) => ({ id: c.id, nom: c.name, role: "studio" })) : f.credits.cast.slice(0, 10).map((c) => ({ id: c.id, nom: c.name, photo: c.profile_path ?? null, role: "acteur", personnage: c.character ?? "" }))),
    ],
    bande: bandesDe(f)[0] ?? null,
    ...(f.belongs_to_collection && { saga: { id: f.belongs_to_collection.id, nom: nomSaga(f.belongs_to_collection) } }),
    ...(f.seasons ? suivreSerie(f) : { prochain: sortie >= aujourdhui() ? { date: sortie, nom: f.title } : null }),
  };
}

/** Films d'une saga dont la date est connue, dans l'ordre de sortie. Leur rang sert à les cocher, comme des épisodes. */
async function filmsDe(saga) {
  const lireFilms = (langue) => Promise.all([tmdb(`collection/${saga}`, langue), ...(HORS_SAGA[saga] ?? []).map((id) => tmdb(`movie/${id}`, langue))]);
  const [[{ parts }, ...ajouts], anglais] = await Promise.all([lireFilms(), lireFilms(EN).catch(() => [{ parts: [] }])]);
  const en = new Map([...anglais[0].parts, ...anglais.slice(1)].map((p) => [p.id, versAnglais(p)]));
  const films = [...parts, ...ajouts.filter((a) => !parts.some((p) => p.id === a.id))].filter((p) => p.release_date);
  return films.sort((a, b) => a.release_date.localeCompare(b.release_date)).map((p) => ({ id: p.id, nom: p.title, date: p.release_date, affiche: p.poster_path ?? null, ...(en.get(p.id)?.titre && { en: { nom: en.get(p.id).titre, affiche: en.get(p.id).affiche } }) }));
}
/** Offres France d'un film, d'une série, ou de chaque film sorti d'une saga. Offre undefined : rien de disponible. */
export async function lireOffres(genre, id, saga) {
  const recu = await detailler(`${genre}/${id}`);
  const [bande, { en, saga: sagaEn }] = await Promise.all([premiereLisible(bandesDe(recu)), ficheAnglaise(`${genre}/${id}`, recu)]);
  const fiche = { ...decrire(recu), bande, ...(en && { en }) };
  if (sagaEn) fiche.saga.en = sagaEn;
  const seul = { nom: fiche.titre + (fiche.annee && ` (${fiche.annee})`), offres: [recu["watch/providers"].results.FR], fiche };
  if (!saga || !recu.belongs_to_collection) return seul;

  const films = await filmsDe(recu.belongs_to_collection.id);
  const attendu = films.find((f) => f.date >= aujourdhui()), sortis = films.filter((f) => f.date <= aujourdhui());
  const recus = await Promise.all(sortis.map((f) => tmdb(`movie/${f.id}`, { append_to_response: "watch/providers" })));
  recus.forEach((f, i) => (sortis[i].minutes = f.runtime || null));
  return {
    nom: `${recu.belongs_to_collection.name}, ${sortis.length} films`, offres: recus.map((f) => f["watch/providers"].results.FR),
    // Une saga se suit comme une série d'une seule saison : un film, un « épisode ».
    fiche: { ...fiche, films, saisons: [[1, 1, films.length]], dernier: { saison: 1, episode: sortis.length }, prochain: attendu ? { date: attendu.date, nom: attendu.nom } : null, finie: !attendu },
  };
}

/** Noms des plateformes, les plus complètes d'abord : « Netflix », « Max (1/2 films) ». */
export function resumer(offres) {
  const lister = (...types) => {
    const total = new Map();
    for (const offre of offres) {
      const noms = new Set(types.flatMap((t) => offre?.[t] ?? []).map((p) => nomCourt(p.provider_name)));
      for (const nom of noms) {
        if (VARIANTE.test(nom) && noms.has(nom.replace(VARIANTE, ""))) continue;
        total.set(nom, (total.get(nom) ?? 0) + 1);
      }
    }
    return [...total].sort((a, b) => b[1] - a[1]).map(([nom, n]) => (n === offres.length ? nom : `${nom} (${n}/${offres.length} films)`));
  };
  return { streaming: lister("flatrate", "free", "ads"), achat: lister("rent", "buy"), lien: offres.find((o) => o?.link)?.link ?? null };
}

/** Logo de chaque plateforme, au nom donné par resumer(). */
const logosDe = (offres) =>
  Object.fromEntries(offres.flatMap((o) => ["flatrate", "free", "ads", "rent", "buy"].flatMap((t) => o?.[t] ?? [])).map((p) => [nomCourt(p.provider_name), p.logo_path]));

/** Épisodes d'une saison. `cle` : numéro TMDB de la série et de la saison, « 1396/2 ». */
async function lireSaison(cle, langue) {
  const [serie, saison] = cle.split("/"), chemin = `tv/${serie}/season/${saison}`;
  const [{ name, episodes }, anglais] = await Promise.all([tmdb(chemin), langue === "en" ? tmdb(chemin, EN).catch(() => null) : null]);
  const en = new Map(anglais?.episodes.map((e) => [e.episode_number, { nom: e.name, resume: e.overview }]));
  return { nom: name, episodes: episodes.map((e) => ({ ...(en.has(e.episode_number) && { en: en.get(e.episode_number) }), n: e.episode_number, nom: e.name, date: e.air_date, minutes: e.runtime, image: e.still_path, resume: e.overview })) };
}

/** Films et séries dont le nom ressemble à `texte`, chacun rangé dans sa catégorie. Ceux qui ont une affiche d'abord. */
async function rechercher(texte, langue) {
  const { results } = await tmdb("search/multi", { query: texte });
  if (results.some((r) => r.media_type === "movie" && r.original_language === "ja")) await lireGhibli();
  const trouves = results
    .filter((r) => r.media_type === "movie" || r.media_type === "tv")
    .map((r) => ({
      tmdb: `${r.media_type}/${r.id}`, type: typeDe(r), titre: r.title ?? r.name,
      annee: (r.release_date ?? r.first_air_date ?? "").slice(0, 4), affiche: r.poster_path ?? null, fond: r.backdrop_path ?? null, resume: r.overview ?? "",
    }))
    .sort((a, b) => !a.affiche - !b.affiche);
  return langue === "en" ? traduire(trouves, "search/multi", { query: texte }) : trouves;
}
/** Fiche complète d'un titre qui n'est pas forcément dans le catalogue. `cle` : « movie/27205 ». */
async function ficheSeule(cle) {
  const [genre, id] = cle.split("/");
  const { offres, fiche } = await lireOffres(genre, id);
  const films = fiche.saga && (await filmsDe(fiche.saga.id).catch((e) => console.error(e.message)));
  return { ...fiche, ...(films && { saga: { ...fiche.saga, films } }), ...resumer(offres), logos: logosDe(offres) };
}

// --- Conseils, d'après le classement : titres proches des préférés, mêmes réalisateurs, genres aimés, bien notés par le public.
// Les abandons et les « Pas intéressé » font reculer ce qui leur ressemble ---

const SUITES = new Set(Object.values(HORS_SAGA).flat().map((id) => `movie/${id}`)); // TMDB ne les relie pas à leur saga
const ANIMATION = 16;
const GHIBLI = 10342; // le studio, chez TMDB
const ghibli = new Set([81]); // numéros de ses films. 81 : Nausicaä, d'avant le studio
let ghibliLu;
/** TMDB ne dit pas le studio dans ses listes : lire une fois celle de Ghibli. Sans elle, ses films restent dans Animés. */
const lireGhibli = () => (ghibliLu ??= Promise.all([1, 2, 3].map(async (page) => {
  for (const r of (await tmdb("discover/movie", { with_companies: GHIBLI, page })).results) ghibli.add(r.id);
})).catch((e) => {
  console.error(e.message);
  ghibliLu = null;
}));
/**
 * Catégorie d'un titre. Animés : séries d'animé et leurs films. « Dessins animés », affiché « Animation » : films seulement, Ghibli compris.
 * Une série d'animation d'ailleurs, comme Les Simpson, est une série. Même règle pour les fiches : categories.sql déplace les titres mal rangés.
 */
function typeDe({ media_type, genre_ids = [], original_language, id }, deGhibli = ghibli.has(id)) {
  const serie = media_type === "tv";
  if (!genre_ids.includes(ANIMATION)) return serie ? "Séries" : "Films";
  if (serie) return ["ja", "zh", "cn", "ko"].includes(original_language) ? "Animés" : "Séries";
  return original_language === "ja" && !deGhibli && !ghibli.has(id) ? "Animés" : "Dessins animés";
}
const mots = (s) => s.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase().replace(/[^\p{L}\p{N}]+/gu, " ").trim();
const nomSeul = (titre) => titre.replace(/ *\(.*\)/, "");

/** 0 à 1 : note du public, ramenée vers 6,5 quand il y a peu de votes. */
function qualite(r) {
  const k = r.media_type === "tv" ? 500 : 2000;
  return Math.max(0, ((r.vote_count * r.vote_average + k * 6.5) / (r.vote_count + k) - 6) / 4);
}

/**
 * Note et trie les candidats, pour une ou plusieurs personnes.
 * `sources`, une par titre aimé : { titre, poids: [un par personne], genres, proches, auteur, deLui }. `populaires` : bien notés dans les genres aimés.
 * `refuser(r)` : déjà vu, ou pas la bonne catégorie. `rejets`, un par titre abandonné ou refusé : { genres, proches }.
 */
export function noter(sources, populaires, refuser, rejets = []) {
  const gouts = sources[0].poids.map((_, k) => {
    const g = new Map();
    for (const s of sources) for (const x of s.genres) g.set(x, (g.get(x) ?? 0) + s.poids[k]);
    return { poids: g, max: Math.max(...g.values()) };
  });
  const socle = gouts.length > 1 ? 0.05 : 0; // à plusieurs, un titre éloigné des préférés de l'un reste possible s'il est dans ses genres
  const candidats = new Map();
  const ajouter = (r, notes, sorte, raison, titre) => {
    if (refuser(r) || r.vote_count < 100) return;
    const cle = `${r.media_type}/${r.id}`;
    const c = candidats.get(cle) ?? { cle, r, notes: gouts.map(() => socle), pour: [], auteur: [], proche: [] };
    notes.forEach((n, k) => {
      c.notes[k] += n;
      if (n && titre) c.pour[k] ??= titre; // ce qui le rapproche des goûts de cette personne
    });
    if (sorte) c[sorte].push(raison);
    candidats.set(cle, c);
  };
  for (const s of sources) {
    s.proches.forEach((r, i) => ajouter(r, s.poids.map((p) => p * (1 - i / 40)), "proche", s.titre, s.titre)); // du plus proche au moins proche
    for (const r of s.deLui) ajouter(r, s.poids.map((p) => p * 0.8), "auteur", `${s.auteur}, comme ${s.titre}`, s.titre);
  }
  for (const r of populaires) ajouter(r, gouts.map(() => (socle ? 0 : 0.1))); // à plusieurs, la popularité seule ne départage pas
  // Part des rejets qui ont ce genre, moins sa part dans les préférés : refuser un drame ne compte pas chez qui adore les drames.
  const part = (liste, g, poids) => liste.reduce((n, x) => n + (x.genres.includes(g) ? poids(x) : 0), 0) / (liste.reduce((n, x) => n + poids(x), 0) || 1);
  const exces = (g) => Math.max(0, part(rejets, g, () => 1) - part(sources, g, (s) => s.poids[0])) * Math.min(1, rejets.length / 5); // un ou deux refus ne disent pas grand-chose
  const recul = (r) => (1 - 0.8 * (r.genre_ids.reduce((n, g) => n + exces(g), 0) / (r.genre_ids.length || 1)))
    * 0.7 ** rejets.filter((x) => x.proches.some((p) => p.id === r.id && p.media_type === r.media_type)).length;
  for (const c of candidats.values()) {
    const genres = ({ poids, max }) => c.r.genre_ids.reduce((n, g) => n + (poids.get(g) ?? 0) / max, 0) / (c.r.genre_ids.length || 1);
    // Moyenne géométrique : un titre qui ne plaît qu'à une personne du groupe ne passe pas devant.
    c.note = c.notes.reduce((n, x, k) => n * x * (0.5 + genres(gouts[k])), 1) ** (1 / gouts.length) * qualite(c.r) ** (socle ? 1 : 2) * recul(c.r); // les genres moins bien notés, comme l'horreur, gardent leur chance
  }
  return [...candidats.values()].sort((x, y) => y.note - x.note);
}

/** À plusieurs : chaque série de trois titres contient, si possible, un titre proche des préférés de chacun. */
export function partager(liste, nombre) {
  const reste = [...liste], choisis = [], servis = new Set();
  while (choisis.length < nombre && reste.length) {
    if (choisis.length % 3 === 0) servis.clear();
    const valeur = (c) => c.note * (1 + c.pour.filter((titre, k) => titre && !servis.has(k)).length);
    const c = reste.reduce((m, x) => (valeur(x) > valeur(m) ? x : m));
    c.pour.forEach((titre, k) => titre && servis.add(k));
    choisis.push(c);
    reste.splice(reste.indexOf(c), 1);
  }
  return choisis;
}

/** Seul : par séries de trois, évite de proposer trois titres venus du même préféré ou du même réalisateur. Cherche dans les huit suivants, pas plus loin. */
export function varier(liste) {
  const reste = [...liste], choisis = [];
  while (reste.length) {
    const serie = choisis.slice(choisis.length - (choisis.length % 3)).map((c) => c.source);
    const i = reste.slice(0, 8).findIndex((c) => !c.source || !serie.includes(c.source));
    choisis.push(...reste.splice(Math.max(0, i), 1));
  }
  return choisis;
}

const ABANDON = "Abandonné"; // réponse du questionnaire, comme dans app.js
/**
 * Seize conseils au plus. `avis` : tous ceux du membre, avec leur œuvre et son numéro TMDB. Sans place (envies, refus) : à ne plus proposer.
 * À plusieurs, chaque avis porte son `membre` : neuf titres au plus, que personne n'a vus, et `pour` : membre → son titre préféré le plus proche.
 * `sauf` : numéros des cartes déjà passées, comme « movie/27205 ».
 */
export async function conseiller(type, avis, sauf = [], langue) {
  const cle = (a) => a.oeuvres.plateformes?.tmdb && `${a.oeuvres.plateformes.genre}/${a.oeuvres.plateformes.tmdb}`;
  const vus = new Set([...avis.map(cle), ...SUITES, ...sauf]);
  const titres = avis.map((a) => mots(nomSeul(a.oeuvres.titre)));
  const dejaVu = (r) => {
    const nom = mots(r.title ?? r.name);
    return vus.has(`${r.media_type}/${r.id}`) || titres.some((x) => nom === x || nom.startsWith(x + " ")); // « Titre 2 » après « Titre »
  };
  const places = avis.filter((a) => a.oeuvres.type === type && a.place && a.revoir !== ABANDON && cle(a)).sort((a, b) => a.place - b.place);
  if (!places.length) return [];
  if (type.includes("nimés")) await lireGhibli();
  const membres = [...new Set(places.map((a) => a.membre))];
  const groupe = membres[0] !== undefined;
  const aimes = new Map(); // préférés de chacun, une seule fois quand ils sont communs
  membres.forEach((m, k) => {
    const siens = places.filter((a) => a.membre === m);
    // La première moitié du classement au plus : le dernier d'une liste de dix n'est pas un préféré.
    const nombre = Math.max(4, Math.min(Math.ceil(siens.length / 2), Math.ceil((groupe ? 14 : 10) / membres.length)));
    siens.slice(0, nombre).forEach((a, i) => {
      const s = aimes.get(cle(a)) ?? { titre: nomSeul(a.oeuvres.titre), poids: membres.map(() => 0) };
      s.poids[k] = 1 / (i + 4);
      aimes.set(cle(a), s);
    });
  });
  const ecartes = groupe ? [] : avis.filter((a) => a.oeuvres.type === type && (a.refus || a.revoir === ABANDON) && cle(a));

  const noms = new Map();
  const sources = await Promise.all(
    [...aimes].map(async ([numero, aime]) => {
      const fiche = await tmdb(numero, { append_to_response: "recommendations,credits" });
      for (const g of fiche.genres) noms.set(g.id, g.name);
      const auteur = auteurDe(fiche);
      const oeuvre = auteur ? await tmdb(`person/${auteur.id}/combined_credits`) : { crew: [] };
      return {
        ...aime, genres: fiche.genres.map((g) => g.id),
        proches: fiche.recommendations.results, auteur: auteur?.name, deLui: oeuvre.crew.filter((c) => ["Director", "Creator"].includes(c.job)),
      };
    }),
  );

  // Les douze derniers suffisent. L'un d'eux manque : les conseils restent bons sans lui.
  const rejets = (await Promise.all(ecartes.slice(-12).map((a) => tmdb(cle(a), { append_to_response: "recommendations" }).catch((e) => console.error(e.message)))))
    .filter(Boolean).map((f) => ({ genres: f.genres.map((g) => g.id), proches: f.recommendations?.results ?? [] }));

  const compte = new Map();
  for (const s of sources) for (const g of s.genres) if (g !== ANIMATION) compte.set(g, s.poids.reduce((n, p) => n + p, compte.get(g) ?? 0));
  const preferes = [...compte].sort((a, b) => b[1] - a[1]).slice(0, 3).map(([g]) => g);
  const filtre = type.includes("nimés") ? { with_genres: ANIMATION, ...(type === "Animés" && { with_original_language: "ja" }) } : { with_genres: preferes.join("|"), without_genres: ANIMATION };
  const populaires = (await Promise.all(
    GENRES[type].flatMap((media_type) => [1, 2, 3].map((page) => [media_type, page])).map(async ([media_type, page]) => {
      const { results } = await tmdb(`discover/${media_type}`, { sort_by: "vote_count.desc", "vote_average.gte": 7.3, page, ...filtre });
      return results.map((r) => ({ ...r, media_type }));
    }),
  )).flat();

  const notes = noter(sources, populaires, (r) => typeDe(r) !== type || dejaVu(r), rejets);
  const choisis = groupe ? partager(notes, 14) : notes.slice(0, 28);
  const fiches = await Promise.all(
    choisis.map(async (c) => {
      const f = await detailler(c.cle);
      const saga = f.belongs_to_collection;
      const { parts } = saga ? await tmdb(`collection/${saga.id}`) : { parts: [] };
      if (parts.some((p) => vus.has(`movie/${p.id}`))) return null; // sa saga est déjà dans la liste
      const communs = c.r.genre_ids.filter((g) => preferes.includes(g)).map((g) => noms.get(g));
      const { personnes, ...fiche } = decrire(f);
      return {
        source: c.auteur.length ? personnes[0]?.nom : c.pour[0], tmdb: c.cle, ...fiche, ...(groupe && { pour: Object.fromEntries(membres.map((m, k) => [m, c.pour[k]])) }),
        raison: c.auteur.length ? `De ${c.auteur[0]}` : c.proche.length ? `Proche de : ${c.proche.slice(0, 2).join(", ")}` : communs.length ? `Dans tes genres préférés : ${communs.join(", ")}` : "Très bien noté par le public",
        ...resumer([f["watch/providers"].results.FR]), logos: logosDe([f["watch/providers"].results.FR]),
      };
    }),
  );
  const sagas = new Set();
  const uniques = fiches.filter(Boolean).filter((f) => !(f.saga && sagas.has(f.saga.id)) && sagas.add(f.saga?.id));
  const choix = (groupe ? uniques.slice(0, 9) : varier(uniques.slice(0, 16))).map(({ source: _, ...f }) => f);
  return langue === "en" ? Promise.all(choix.map(async (f) => ({ ...f, en: (await ficheAnglaise(f.tmdb, {})).en }))) : choix;
}

// --- Fonction Supabase ---

/** `oeuvre.plateformes` : ce qui est déjà en base, dont le numéro TMDB à garder. Titre entre parenthèses : saga, sauf « (1984) », une année. */
export async function regarder({ id: oeuvre, type, titre, plateformes: connu }) {
  const annee = titre.match(/\(((?:19|20)\d\d)\)/)?.[1];
  const trouve = connu?.tmdb ? { genre: connu.genre, id: connu.tmdb } : await chercher(GENRES[type], nomSeul(titre), { annee, animation: type.includes("nimés") });
  const maj = new Date().toISOString();
  if (!trouve) return { oeuvre, genre: null, tmdb: null, nom: "", streaming: [], achat: [], lien: null, fiche: null, maj };
  const { nom: nomTmdb, offres, fiche } = await lireOffres(trouve.genre, trouve.id, trouve.genre === "movie" && titre.includes("(") && !annee);
  return { oeuvre, genre: trouve.genre, tmdb: trouve.id, nom: nomTmdb, ...resumer(offres), fiche: { ...fiche, logos: logosDe(offres) }, maj };
}

const CORS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type, x-retry-count, traceparent, tracestate, baggage",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};
const MEMBRE = /^[\da-f]{8}(-[\da-f]{4}){3}-[\da-f]{12}$/;
const CLE = /^(movie|tv)\/\d{1,9}$/;
const repondre = (corps, status = 200) => Response.json(corps, { status, headers: CORS });

/** Lit la base au nom de l'appelant : elle refuse d'elle-même quelqu'un qui n'est pas membre. */
const lireBase = (demande, chemin) =>
  fetch(`${env("SUPABASE_URL")}/rest/v1/${chemin}`, {
    headers: { apikey: demande.headers.get("apikey") ?? "", Authorization: demande.headers.get("Authorization") ?? "" },
  });

/**
 * { oeuvres: [numéros] } : met à jour les lignes périmées, et les renvoie. Avec { numeros: { 12: "movie/27205" } } : le titre exact choisi dans la recherche.
 * { recherche: "dune" } : renvoie les titres trouvés. { fiche: "movie/27205" } : renvoie la fiche d'un titre, et les films de sa saga.
 * { saisons: ["1396/2"] } : renvoie les épisodes de ces saisons, dans le même ordre ; null si l'une d'elles manque.
 * { conseils: "Films", sauf: ["movie/27205"] } : renvoie les conseils du membre dans cette catégorie.
 * Avec en plus { avec: [membres] } : titres à regarder ensemble.
 * Avec { langue: "en" }, les titres portent aussi `en` : { titre, affiche, resume } en anglais.
 * { cle: true } : clé publique pour s'abonner aux notifications. { essai: true } : m'envoie une notification.
 * { prevenir: { auteur, oeuvre } } : prévient cet ami de ma réaction. { prevenir: { ami } } : de ma demande, ou de mon accord. { populaires: catégorie, page, rayon } : les titres les plus connus, d'un genre ou récents si `rayon` est donné. { sorties: jeton } : annonce les sorties du jour ; appelé chaque soir par notifications.sql.
 */
export async function servir(demande) {
  if (demande.method === "OPTIONS") return repondre({});
  const { oeuvres, numeros = {}, saisons, recherche, fiche, conseils, sauf = [], avec = [], cle, essai, prevenir, sorties, populaires: type, page = 1, rayon = "", langue } = (await demande.json().catch(() => null)) ?? {};
  const saufValable = Array.isArray(sauf) && sauf.length <= 1000 && sauf.every((s) => CLE.test(s));
  const avecValable = Array.isArray(avec) && avec.length <= 6 && avec.every((m) => MEMBRE.test(m));
  if (typeof sorties === "string" && MEMBRE.test(sorties)) return servirSorties(sorties);
  if (cle === true) return servirMembre(demande, async () => ({ cle: (await mesCles()).publique }));
  if (essai === true) return servirReception(demande, async (membre) => [{ membre, titre: "C'est activé ✓", texte: "Tu seras prévenu ici.", lien: "avoir" }]);
  if (MEMBRE.test(prevenir?.ami)) return servirReception(demande, (membre) => annoncerAmi(demande, membre, prevenir.ami));
  if (MEMBRE.test(prevenir?.auteur) && Number.isSafeInteger(prevenir.oeuvre)) return servirReception(demande, (membre) => annoncerReaction(demande, membre, prevenir));
  if (Object.hasOwn(GENRES, type ?? "") && Number.isSafeInteger(page) && page > 0 && page <= 20 && (rayon === "" || Object.hasOwn(RAYONS, rayon))) return servirMembre(demande, () => populaires(type, page, rayon, langue === "en" ? "en" : ""));
  if (Object.hasOwn(GENRES, conseils ?? "") && saufValable && avecValable) return servirConseils(demande, conseils, sauf, avec, langue);
  if (Array.isArray(saisons) && saisons.length && saisons.length <= 20 && saisons.every((s) => /^\d{1,9}\/\d{1,4}$/.test(s))) return servirSaisons(demande, saisons, langue);
  if (typeof recherche === "string" && recherche.trim().length > 1 && recherche.length <= 120) return servirMembre(demande, () => rechercher(recherche.trim(), langue));
  if (typeof fiche === "string" && CLE.test(fiche)) return servirMembre(demande, () => ficheSeule(fiche));
  const numerosValables = numeros && typeof numeros === "object" && Object.values(numeros).every((n) => typeof n === "string" && CLE.test(n));
  if (!Array.isArray(oeuvres) || !oeuvres.length || oeuvres.length > 15 || !oeuvres.every(Number.isSafeInteger) || !numerosValables) return repondre({ erreur: "Demande non valable" }, 400);

  const lecture = await lireBase(demande, `oeuvres?select=id,type,titre,plateformes(genre,tmdb,maj,v:fiche->v,prochain:fiche->prochain->>date)&id=in.(${oeuvres})`);
  if (!lecture.ok) return repondre({ erreur: "Accès refusé" }, 401);

  const perimees = (await lecture.json()).filter(({ plateformes: p }) => {
    const bientot = Date.parse(p?.prochain) < Date.now() + SEMAINE; // une sortie approche ou vient d'avoir lieu : relire chaque jour
    return !(Date.parse(p?.maj) > Date.now() - (bientot ? JOUR : SEMAINE)) || (p.tmdb && p.v !== VERSION);
  });
  const lignes = await relire(perimees, numeros);
  return lignes ? repondre(lignes) : repondre({ erreur: "TMDB ou la base ne répond pas" }, 502);
}

/** Relit des fiches et les enregistre. Renvoie les lignes lues, ou null si rien n'a marché. */
async function relire(perimees, numeros = {}) {
  const essais = await Promise.allSettled(perimees.map((o) => {
    const [genre, id] = Object.hasOwn(numeros, o.id) && !o.plateformes?.tmdb ? numeros[o.id].split("/") : [];
    return regarder(id ? { ...o, plateformes: { genre, tmdb: +id } } : o);
  }));
  const lignes = essais.filter((e) => e.status === "fulfilled").map((e) => e.value);
  for (const e of essais) if (e.status === "rejected") console.error(e.reason.message);
  if (!lignes.length) return perimees.length ? null : [];
  return (await ecrire("plateformes", lignes)) && lignes;
}

/** Accès complet à la base, réservé à cette fonction. */
const baseServeur = (chemin, options = {}) =>
  fetch(`${env("SUPABASE_URL")}/rest/v1/${chemin}`, { ...options, headers: { apikey: JSON.parse(env("SUPABASE_SECRET_KEYS")).default, "Content-Type": "application/json", ...options.headers } });
async function lireServeur(chemin, options) {
  const r = await baseServeur(chemin, options);
  if (!r.ok) throw new Error(`La base a répondu ${r.status} : ${await r.text()}`);
  return r.json();
}
async function ecrire(table, lignes) {
  const r = await baseServeur(table, { method: "POST", headers: { Prefer: "resolution=merge-duplicates" }, body: JSON.stringify(lignes) });
  if (!r.ok) console.error(await r.text());
  return r.ok;
}

/** Réservé aux membres : la base refuse les autres. */
// --- Accueil d'un nouveau membre : les titres les plus connus, à toucher s'il les a vus ---

// Rayons du catalogue : numéro du genre chez TMDB, [films, séries]. Les mêmes noms que dans app.js.
const RAYONS = {
  Récents: [], Action: [28, 10759], Comédie: [35, 35], Drame: [18, 18], "Science-fiction": [878, 10765], Fantastique: [14, 10765], Policier: [80, 80], Mystère: [9648, 9648],
  Thriller: [53], Horreur: [27], Romance: [10749], Aventure: [12, 10759], Famille: [10751, 10751], Histoire: [36], Guerre: [10752, 10768], Documentaire: [99, 99],
};
const connus = new Map(); // « type/rayon/page » → titres, les mêmes pour tous, gardés un jour
async function populaires(type, page, rayon = "", langue = "") {
  const cle = `${type}/${rayon}/${page}/${langue}`;
  if (connus.get(cle)?.quand > Date.now() - JOUR) return connus.get(cle).titres;
  if (type.includes("nimés")) await lireGhibli();
  const filtre = type.includes("nimés") ? { with_genres: ANIMATION, ...(type === "Animés" && { with_original_language: "ja" }) } : type === "Films" ? { without_genres: ANIMATION } : {}; // une série peut être animée
  const ranger = (media_type) => {
    const genre = RAYONS[rayon]?.[media_type === "tv" ? 1 : 0];
    return { ...filtre, ...(genre && { with_genres: [filtre.with_genres, genre].filter(Boolean).join() }), // virgule : les deux à la fois
      ...(rayon === "Récents" && { [media_type === "tv" ? "first_air_date.gte" : "primary_release_date.gte"]: new Date(Date.now() - 730 * JOUR).toISOString().slice(0, 10) }) };
  };
  const recus = (await Promise.all(GENRES[type].filter((m) => !rayon || rayon === "Récents" || RAYONS[rayon][m === "tv" ? 1 : 0]).map(async (media_type) => (await tmdb(`discover/${media_type}`, { sort_by: "vote_count.desc", page, ...ranger(media_type) })).results.map((r) => ({ ...r, media_type })))))
    .flat().filter((r) => r.poster_path && typeDe(r) === type && !SUITES.has(`movie/${r.id}`));
  const poids = (r) => r.vote_count * (r.media_type === "tv" ? 4 : 1); // une série reçoit moins de votes qu'un film
  const sagas = new Map(); // une saga : une seule affiche
  const titres = await Promise.all(recus.sort((a, b) => poids(b) - poids(a)).map(async (r) => {
    const seul = { tmdb: `${r.media_type}/${r.id}`, type, titre: r.title ?? r.name, annee: (r.release_date ?? r.first_air_date ?? "").slice(0, 4), affiche: r.poster_path };
    const saga = r.media_type === "movie" && (await tmdb(seul.tmdb)).belongs_to_collection;
    if (!saga) return seul;
    if (!sagas.has(saga.id)) sagas.set(saga.id, tmdb(`collection/${saga.id}`));
    const { parts } = await sagas.get(saga.id);
    return parts.filter((p) => p.release_date && p.release_date <= aujourdhui()).length < 2 ? seul : { ...seul, titre: `${nomSaga(saga)} (saga)`, affiche: saga.poster_path ?? seul.affiche, saga: saga.id };
  }));
  const vues = new Set();
  let uniques = titres.filter((t) => !t.saga || (!vues.has(t.saga) && vues.add(t.saga)));
  if (langue === "en") uniques = await Promise.all(uniques.map(async (t) => {
    const f = await tmdb(t.saga ? `collection/${t.saga}` : t.tmdb, EN).catch(() => null);
    return f ? { ...t, en: { ...versAnglais(f), ...(t.saga && { titre: `${nomSaga(f)} (saga)` }) } } : t;
  }));
  connus.set(cle, { quand: Date.now(), titres: uniques });
  return uniques;
}

async function servirMembre(demande, action) {
  if (!(await lireBase(demande, "membres?select=id&limit=1")).ok) return repondre({ erreur: "Accès refusé" }, 401);
  try {
    return repondre(await action());
  } catch (e) {
    console.error(e.message);
    return repondre({ erreur: "TMDB ne répond pas" }, 502);
  }
}

async function servirSaisons(demande, saisons, langue) {
  if (!(await lireBase(demande, "membres?select=id&limit=1")).ok) return repondre({ erreur: "Accès refusé" }, 401);
  const lues = await Promise.all(saisons.map((s) => lireSaison(s, langue).catch((e) => console.error(e.message) ?? null)));
  return lues.some(Boolean) ? repondre(lues) : repondre({ erreur: "TMDB ne répond pas" }, 502);
}

/** Numéro du membre, lu dans sa session. Une session falsifiée est refusée ensuite par la base : toujours la lire à son nom avant d'agir. */
function membreDe(demande) {
  try {
    return JSON.parse(atob(demande.headers.get("Authorization").split(".")[1].replaceAll("-", "+").replaceAll("_", "/"))).sub;
  } catch {
    return null;
  }
}

async function servirConseils(demande, type, sauf, avec, langue) {
  const membre = membreDe(demande);
  if (!membre) return repondre({ erreur: "Accès refusé" }, 401);
  const moi = encodeURIComponent(membre), oeuvre = "oeuvres(titre,type,plateformes(genre,tmdb))";
  const lectures = await Promise.all([
    lireBase(demande, `avis?select=${avec.length ? "membre," : ""}place,revoir,${oeuvre}&membre=in.(${[moi, ...avec]})`),
    lireBase(demande, `envies?select=refus,${oeuvre}&membre=eq.${moi}${avec.length ? "&refus=is.true" : ""}`), // à plusieurs, mes « Pourquoi pas » sont bienvenus
  ]);
  if (!lectures.every((l) => l.ok)) return repondre({ erreur: "Accès refusé" }, 401);
  try {
    return repondre(await conseiller(type, (await Promise.all(lectures.map((l) => l.json()))).flat(), sauf, langue));
  } catch (e) {
    console.error(e.message);
    return repondre({ erreur: "TMDB ne répond pas" }, 502);
  }
}

// --- Notifications : messages chiffrés pour chaque appareil (RFC 8291), signés par nos clés (RFC 8292) ---

const octets = (texte) => new TextEncoder().encode(texte);
const enBase64 = (tampon) => btoa(String.fromCharCode(...new Uint8Array(tampon))).replaceAll("+", "-").replaceAll("/", "_").replaceAll("=", "");
const deBase64 = (texte) => Uint8Array.from(atob(texte.replaceAll("-", "+").replaceAll("_", "/")), (c) => c.charCodeAt(0));
const coller = (...morceaux) => new Uint8Array(morceaux.flatMap((m) => [...new Uint8Array(m)]));
const { subtle } = crypto;
const P256 = { name: "ECDH", namedCurve: "P-256" }, SIGNATURE = { name: "ECDSA", namedCurve: "P-256" };

/** Corps chiffré d'un message pour un appareil. `hasard` : seulement pour l'essai avec l'exemple de la norme. */
export async function chiffrer(message, { p256dh, auth }, hasard) {
  const paire = hasard?.paire ?? (await subtle.generateKey(P256, true, ["deriveBits"]));
  const sel = hasard?.sel ?? crypto.getRandomValues(new Uint8Array(16));
  const sienne = deBase64(p256dh), mienne = await subtle.exportKey("raw", paire.publicKey);
  const deriver = async (ikm, salt, info, taille) =>
    subtle.deriveBits({ name: "HKDF", hash: "SHA-256", salt, info }, await subtle.importKey("raw", ikm, "HKDF", false, ["deriveBits"]), taille * 8);
  const partage = await subtle.deriveBits({ name: "ECDH", public: await subtle.importKey("raw", sienne, P256, false, []) }, paire.privateKey, 256);
  const ikm = await deriver(partage, deBase64(auth), coller(octets("WebPush: info\0"), sienne, mienne), 32);
  const cle = await subtle.importKey("raw", await deriver(ikm, sel, octets("Content-Encoding: aes128gcm\0"), 16), "AES-GCM", false, ["encrypt"]);
  const iv = await deriver(ikm, sel, octets("Content-Encoding: nonce\0"), 12);
  const chiffre = await subtle.encrypt({ name: "AES-GCM", iv }, cle, coller(octets(message), [2]));
  return coller(sel, [0, 0, 16, 0, 65], mienne, chiffre); // 4096 : taille d'un bloc, sur quatre octets ; 65 : taille de la clé
}

/** Clés d'envoi, créées au premier usage et gardées dans la base. */
async function mesCles() {
  const lireCles = async () => (await lireServeur("reglages?select=cles"))[0].cles;
  let cles = await lireCles();
  if (!cles) {
    const { publicKey, privateKey } = await subtle.generateKey(SIGNATURE, true, ["sign", "verify"]);
    const nouvelles = { publique: enBase64(await subtle.exportKey("raw", publicKey)), privee: await subtle.exportKey("jwk", privateKey) };
    await baseServeur("reglages?cles=is.null", { method: "PATCH", body: JSON.stringify({ cles: nouvelles }) });
    cles = await lireCles(); // celles d'un autre appel arrivé juste avant, peut-être
  }
  return cles;
}

/** `messages` : { membre, titre, texte, lien }. Part vers tous les appareils de chaque membre ; ceux qui n'existent plus sont oubliés. */
async function envoyer(messages) {
  if (!messages.length) return 0;
  const appareils = await lireServeur(`abonnements?select=*&membre=in.(${[...new Set(messages.map((m) => m.membre))]})`);
  if (!appareils.length) return 0;
  const { publique, privee } = await mesCles();
  const cle = await subtle.importKey("jwk", privee, SIGNATURE, false, ["sign"]);
  const envois = messages.flatMap(({ membre, ...message }) => appareils.filter((a) => a.membre === membre).map(async (a) => {
    const jeton = [{ typ: "JWT", alg: "ES256" }, { aud: new URL(a.endpoint).origin, exp: Math.floor(Date.now() / 1000) + 12 * 3600, sub: "https://benjosslos.github.io/Seenly/" }].map((x) => enBase64(octets(JSON.stringify(x)))).join(".");
    const signature = enBase64(await subtle.sign({ name: "ECDSA", hash: "SHA-256" }, cle, octets(jeton)));
    const r = await fetch(a.endpoint, {
      method: "POST", body: await chiffrer(JSON.stringify(message), a), signal: AbortSignal.timeout(10000),
      headers: { Authorization: `vapid t=${jeton}.${signature}, k=${publique}`, "Content-Encoding": "aes128gcm", "Content-Type": "application/octet-stream", TTL: "86400" },
    });
    if ([404, 410].includes(r.status)) await baseServeur(`abonnements?endpoint=eq.${encodeURIComponent(a.endpoint)}`, { method: "DELETE" });
    else if (!r.ok) throw new Error(`Notification refusée (${r.status}) : ${await r.text()}`);
    return r.ok;
  }));
  const fins = await Promise.allSettled(envois);
  for (const f of fins) if (f.status === "rejected") console.error(f.reason.message);
  return fins.filter((f) => f.value).length;
}

/** `preparer(membre)` renvoie les messages à envoyer. Réponse : { envoyees }. */
async function servirReception(demande, preparer) {
  const membre = membreDe(demande);
  if (!membre) return repondre({ erreur: "Accès refusé" }, 401);
  return servirMembre(demande, async () => ({ envoyees: await envoyer(await preparer(membre)) }));
}

/** Au plus deux notifications par ami et par titre : une pour le cœur, une pour la réponse. */
async function annoncerReaction(demande, membre, { auteur, oeuvre }) {
  const ici = `membre=eq.${encodeURIComponent(membre)}&auteur=eq.${auteur}&oeuvre=eq.${oeuvre}`;
  const [reaction] = await (await lireBase(demande, `reactions?select=coeur,texte,qui:membres!reactions_membre_fkey(pseudo),oeuvres(titre)&${ici}`)).json();
  const sorte = reaction?.texte ? "texte" : reaction?.coeur ? "coeur" : null;
  if (!sorte) return [];
  if (!(await lireServeur(`amis?select=ami&acceptee=is.true&or=(and(membre.eq.${auteur},ami.eq.${membre}),and(membre.eq.${membre},ami.eq.${auteur}))`)).length) return []; // pas amis : il ne verrait pas sa réaction
  const aPrevenir = await lireServeur(`reactions?select=membre&${ici}&prevenu=not.in.(texte,${sorte})`, { method: "PATCH", headers: { Prefer: "return=representation" }, body: JSON.stringify({ prevenu: sorte }) });
  const { qui, oeuvres, texte } = reaction;
  return aPrevenir.map(() => ({ membre: auteur, lien: `fiche-${oeuvre}`, titre: `${qui.pseudo} ${texte ? "te répond" : "t'envoie un cœur"} : ${oeuvres.titre}`, texte: texte || "Touche pour voir sa réaction." }));
}

/** Demande envoyée, ou acceptée : prévient l'autre, une seule fois. */
async function annoncerAmi(demande, membre, ami) {
  const marquer = (qui, aQui, acceptee, prevenu) => lireServeur(`amis?select=membre&membre=eq.${qui}&ami=eq.${aQui}&acceptee=is.${acceptee}&prevenu=neq.${prevenu}`, { method: "PATCH", headers: { Prefer: "return=representation" }, body: JSON.stringify({ prevenu }) });
  const demandee = (await marquer(membre, ami, false, "demande")).length;
  if (!demandee && !(await marquer(ami, membre, true, "accepte")).length) return [];
  const [{ pseudo }] = await (await lireBase(demande, `membres?select=pseudo&id=eq.${membre}`)).json();
  return [{ membre: ami, lien: "amis", titre: demandee ? `${pseudo} te demande en ami` : `${pseudo} a accepté ta demande`, texte: demandee ? "Touche pour accepter ou refuser." : "Vous voyez maintenant vos listes." }];
}
/** Annonce à chacun ce qui sort aujourd'hui dans ses titres, une seule fois. Relit d'abord les fiches les plus anciennes des titres qui ont une suite. */
async function servirSorties(jeton) {
  if ((await lireServeur("reglages?select=jeton"))[0].jeton !== jeton) return repondre({ erreur: "Accès refusé" }, 401);
  const abonnes = new Set((await lireServeur("abonnements?select=membre")).map((a) => a.membre));
  if (!abonnes.size) return repondre({ envoyees: 0 });
  const anciennes = new Date(Date.now() - 20 * 3600 * 1000).toISOString(), jour = aujourdhui();
  await relire(await lireServeur(`oeuvres?select=id,type,titre,plateformes!inner(genre,tmdb,maj)&plateformes.tmdb=not.is.null&plateformes.maj=lt.${anciennes}&plateformes.or=(fiche->>finie.eq.false,fiche->prochain->>date.not.is.null)&order=plateformes(maj)&limit=15`));

  const sorties = await lireServeur(`plateformes?select=oeuvre,genre,prochain:fiche->prochain,dernier:fiche->dernier,oeuvres(titre)&or=(fiche->prochain->>date.eq.${jour},fiche->dernier->>date.eq.${jour})`);
  if (!sorties.length) return repondre({ envoyees: 0 });
  const [avis, envies, vus] = await Promise.all(["avis?select=membre,oeuvre,revoir", "envies?select=membre,oeuvre,refus", "progression?select=membre,oeuvre"].map((c) => lireServeur(`${c}&oeuvre=in.(${sorties.map((s) => s.oeuvre)})`)));
  const suivies = [...abonnes].flatMap((membre) => sorties.filter(({ oeuvre, genre }) => {
    const mien = (x) => x.membre === membre && x.oeuvre === oeuvre;
    if (envies.find(mien)?.refus || avis.find(mien)?.revoir === "Abandonné") return false;
    return avis.some(mien) || vus.some(mien) || (genre === "movie" && envies.some(mien)); // une série pas commencée ne dérange pas
  }).map(({ oeuvre }) => ({ membre, oeuvre, jour })));
  if (!suivies.length) return repondre({ envoyees: 0 });
  const inedites = await lireServeur("annonces?select=membre,oeuvre", { method: "POST", headers: { Prefer: "resolution=ignore-duplicates,return=representation" }, body: JSON.stringify(suivies) });
  const nommer = ({ prochain, dernier, oeuvres }) => {
    const e = prochain?.date === jour ? prochain : dernier;
    return { titre: oeuvres.titre, quoi: e.saison ? `Saison ${e.saison}, épisode ${e.episode}` : e.nom === oeuvres.titre ? "Le film" : e.nom };
  };
  return repondre({ envoyees: await envoyer([...abonnes].flatMap((membre) => {
    const siennes = sorties.filter((s) => inedites.some((i) => i.membre === membre && i.oeuvre === s.oeuvre));
    if (!siennes.length) return [];
    const noms = siennes.map(nommer);
    return [siennes.length === 1 ? { membre, titre: noms[0].titre, texte: `${noms[0].quoi} sort aujourd'hui.`, lien: `fiche-${siennes[0].oeuvre}` }
      : { membre, titre: `${siennes.length} sorties aujourd'hui`, texte: noms.map((n) => n.titre).join(", "), lien: "avoir" }];
  })) });
}

globalThis.Deno?.serve(servir);
