// Plateformes en France (données JustWatch, via TMDB) et conseils personnalisés. Ce fichier sert deux fois :
// - fonction Supabase « plateformes » : à coller en entier dans Edge Functions, avec le secret TMDB_TOKEN ;
// - ou-regarder.mjs, qui remplit les fiches du vault avec les mêmes recherches.

const env = (nom) => (globalThis.Deno ? Deno.env.get(nom) : process.env[nom]);
const GENRES = { Films: ["movie"], Séries: ["tv"], Animés: ["tv", "movie"], "Dessins animés": ["movie", "tv"] };
const JOUR = 24 * 3600 * 1000;
const SEMAINE = 7 * JOUR;
const VERSION = 4; // à augmenter quand decrire() change : les fiches déjà en base sont refaites. Même numéro dans app.js.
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

/** Tout ce que decrire() lit, en une demande. `cle` : « movie/27205 » ou « tv/1396 ». */
const detailler = (cle) =>
  tmdb(cle, { append_to_response: "watch/providers,credits,videos" + (cle.startsWith("movie/") ? ",release_dates" : ""), include_video_language: "fr,en,null" });
const GENRES_FR = { "Action & Adventure": "Action et aventure", "Science-Fiction & Fantastique": "Science-fiction et fantastique", "War & Politics": "Guerre et politique", Kids: "Jeunesse" };
const auteurDe = (f) => f.created_by?.[0] ?? f.credits.crew.find((c) => c.job === "Director");
const nomsGenres = (f) => f.genres.filter((g) => g.id !== ANIMATION).map((g) => GENRES_FR[g.name] ?? g.name);

/** Bandes-annonces sur YouTube : en français d'abord, et les plus anciennes, qui n'en disent pas trop sur la suite d'une série. */
function bandesDe(f) {
  const rang = (v) => [v.type !== "Trailer", v.iso_639_1 !== "fr", !v.official].map(Number).join("") + v.published_at;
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
export function decrire(f) {
  const anime = f.genres.some((g) => g.id === ANIMATION); // ses acteurs sont des doubleurs : proposer le studio à la place
  const auteur = auteurDe(f);
  const longueur = f.runtime || f.number_of_seasons || 0;
  const sortie = sortieDe(f);
  return {
    v: VERSION, titre: f.title ?? f.name, annee: (f.release_date ?? f.first_air_date ?? "").slice(0, 4), affiche: f.poster_path, fond: f.backdrop_path, resume: f.overview,
    genres: nomsGenres(f).slice(0, 3), auteur: auteur?.name ?? "", longueur,
    duree: !longueur ? "" : f.runtime ? `${Math.floor(longueur / 60)} h ${String(longueur % 60).padStart(2, "0")}` : `${longueur} saison${longueur > 1 ? "s" : ""}`,
    personnes: [
      ...(auteur ? [{ id: auteur.id, nom: auteur.name, photo: auteur.profile_path ?? null, role: f.created_by?.length ? "création" : "réalisation" }] : []),
      ...(anime ? f.production_companies.slice(0, 2).map((c) => ({ id: c.id, nom: c.name, role: "studio" })) : f.credits.cast.slice(0, 10).map((c) => ({ id: c.id, nom: c.name, photo: c.profile_path ?? null, role: "acteur", personnage: c.character ?? "" }))),
    ],
    bande: bandesDe(f)[0] ?? null,
    ...(f.belongs_to_collection && { saga: { id: f.belongs_to_collection.id, nom: (f.belongs_to_collection.name ?? "").replace(/^(la )?saga\s+|\s*[-–:(]?\s*(la )?(saga|collection)\)?$/gi, "") } }),
    ...(f.seasons ? suivreSerie(f) : { prochain: sortie > aujourdhui() ? { date: sortie, nom: f.title } : null }),
  };
}

/** Films d'une saga dont la date est connue, dans l'ordre de sortie. Leur rang sert à les cocher, comme des épisodes. */
async function filmsDe(saga) {
  const [{ parts }, ...ajouts] = await Promise.all([tmdb(`collection/${saga}`), ...(HORS_SAGA[saga] ?? []).map((id) => tmdb(`movie/${id}`))]);
  const films = [...parts, ...ajouts.filter((a) => !parts.some((p) => p.id === a.id))].filter((p) => p.release_date);
  return films.sort((a, b) => a.release_date.localeCompare(b.release_date)).map((p) => ({ id: p.id, nom: p.title, date: p.release_date, affiche: p.poster_path ?? null }));
}
/** Offres France d'un film, d'une série, ou de chaque film sorti d'une saga. Offre undefined : rien de disponible. */
export async function lireOffres(genre, id, saga) {
  const recu = await detailler(`${genre}/${id}`);
  const fiche = { ...decrire(recu), bande: await premiereLisible(bandesDe(recu)) };
  const seul = { nom: fiche.titre + (fiche.annee && ` (${fiche.annee})`), offres: [recu["watch/providers"].results.FR], fiche };
  if (!saga || !recu.belongs_to_collection) return seul;

  const films = await filmsDe(recu.belongs_to_collection.id);
  const attendu = films.find((f) => f.date > aujourdhui()), sortis = films.filter((f) => f.date <= aujourdhui());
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
async function lireSaison(cle) {
  const [serie, saison] = cle.split("/");
  const { name, episodes } = await tmdb(`tv/${serie}/season/${saison}`);
  return { nom: name, episodes: episodes.map((e) => ({ n: e.episode_number, nom: e.name, date: e.air_date, minutes: e.runtime, image: e.still_path, resume: e.overview })) };
}

/** Films et séries dont le nom ressemble à `texte`, chacun rangé dans sa catégorie. Ceux qui ont une affiche d'abord. */
async function rechercher(texte) {
  const { results } = await tmdb("search/multi", { query: texte });
  return results
    .filter((r) => r.media_type === "movie" || r.media_type === "tv")
    .map((r) => ({
      tmdb: `${r.media_type}/${r.id}`, type: Object.keys(MEME_TYPE).find((t) => MEME_TYPE[t]({ genre_ids: [], ...r })), titre: r.title ?? r.name,
      annee: (r.release_date ?? r.first_air_date ?? "").slice(0, 4), affiche: r.poster_path ?? null, fond: r.backdrop_path ?? null, resume: r.overview ?? "",
    }))
    .sort((a, b) => !a.affiche - !b.affiche);
}
/** Fiche complète d'un titre qui n'est pas forcément dans le catalogue. `cle` : « movie/27205 ». */
async function ficheSeule(cle) {
  const [genre, id] = cle.split("/");
  const { offres, fiche } = await lireOffres(genre, id);
  const films = fiche.saga && (await filmsDe(fiche.saga.id).catch((e) => console.error(e.message)));
  return { ...fiche, ...(films && { saga: { ...fiche.saga, films } }), ...resumer(offres), logos: logosDe(offres) };
}

// --- Conseils, d'après le classement seul : titres proches des préférés, mêmes réalisateurs, genres aimés, bien notés par le public ---

const SUITES = new Set(Object.values(HORS_SAGA).flat().map((id) => `movie/${id}`)); // TMDB ne les relie pas à leur saga
const ANIMATION = 16;
const estAnime = (r) => r.genre_ids.includes(ANIMATION);
const MEME_TYPE = {
  Films: (r) => r.media_type === "movie" && !estAnime(r),
  Séries: (r) => r.media_type === "tv" && !estAnime(r),
  Animés: (r) => estAnime(r) && r.original_language === "ja",
  "Dessins animés": (r) => estAnime(r) && r.original_language !== "ja",
};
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
 * `refuser(r)` : déjà vu, ou pas la bonne catégorie.
 */
export function noter(sources, populaires, refuser) {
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
  for (const c of candidats.values()) {
    const genres = ({ poids, max }) => c.r.genre_ids.reduce((n, g) => n + (poids.get(g) ?? 0) / max, 0) / (c.r.genre_ids.length || 1);
    // Moyenne géométrique : un titre qui ne plaît qu'à une personne du groupe ne passe pas devant.
    c.note = c.notes.reduce((n, x, k) => n * x * (0.5 + genres(gouts[k])), 1) ** (1 / gouts.length) * qualite(c.r) ** (socle ? 1 : 2); // les genres moins bien notés, comme l'horreur, gardent leur chance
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

/**
 * Seize conseils au plus. `avis` : tous ceux du membre, avec leur œuvre et son numéro TMDB. Sans place (envies, refus) : à ne plus proposer.
 * À plusieurs, chaque avis porte son `membre` : neuf titres au plus, que personne n'a vus, et `pour` : membre → son titre préféré le plus proche.
 * `sauf` : numéros des cartes déjà passées, comme « movie/27205 ».
 */
export async function conseiller(type, avis, sauf = []) {
  const cle = (a) => a.oeuvres.plateformes?.tmdb && `${a.oeuvres.plateformes.genre}/${a.oeuvres.plateformes.tmdb}`;
  const vus = new Set([...avis.map(cle), ...SUITES, ...sauf]);
  const titres = avis.map((a) => mots(nomSeul(a.oeuvres.titre)));
  const dejaVu = (r) => {
    const nom = mots(r.title ?? r.name);
    return vus.has(`${r.media_type}/${r.id}`) || titres.some((x) => nom === x || nom.startsWith(x + " ")); // « Titre 2 » après « Titre »
  };
  const places = avis.filter((a) => a.oeuvres.type === type && a.place && cle(a)).sort((a, b) => a.place - b.place);
  if (!places.length) return [];
  const membres = [...new Set(places.map((a) => a.membre))];
  const groupe = membres[0] !== undefined;
  const aimes = new Map(); // préférés de chacun, une seule fois quand ils sont communs
  membres.forEach((m, k) => places.filter((a) => a.membre === m).slice(0, Math.max(4, Math.ceil((groupe ? 14 : 10) / membres.length))).forEach((a, i) => {
    const s = aimes.get(cle(a)) ?? { titre: nomSeul(a.oeuvres.titre), poids: membres.map(() => 0) };
    s.poids[k] = 1 / (i + 4);
    aimes.set(cle(a), s);
  }));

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

  const compte = new Map();
  for (const s of sources) for (const g of s.genres) if (g !== ANIMATION) compte.set(g, s.poids.reduce((n, p) => n + p, compte.get(g) ?? 0));
  const preferes = [...compte].sort((a, b) => b[1] - a[1]).slice(0, 3).map(([g]) => g);
  const filtre = type.includes("nimés") ? { with_genres: ANIMATION, ...(type === "Animés" && { with_original_language: "ja" }) } : { with_genres: preferes.join("|"), without_genres: ANIMATION };
  const populaires = (await Promise.all(
    GENRES[type].map(async (media_type) => {
      const { results } = await tmdb(`discover/${media_type}`, { sort_by: "vote_count.desc", "vote_average.gte": 7.3, ...filtre });
      return results.map((r) => ({ ...r, media_type }));
    }),
  )).flat();

  const notes = noter(sources, populaires, (r) => !MEME_TYPE[type](r) || dejaVu(r));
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
        tmdb: c.cle, ...fiche, ...(groupe && { pour: Object.fromEntries(membres.map((m, k) => [m, c.pour[k]])) }),
        raison: c.auteur.length ? `De ${c.auteur[0]}` : c.proche.length ? `Proche de : ${c.proche.slice(0, 2).join(", ")}` : communs.length ? `Dans tes genres préférés : ${communs.join(", ")}` : "Très bien noté par le public",
        ...resumer([f["watch/providers"].results.FR]), logos: logosDe([f["watch/providers"].results.FR]),
      };
    }),
  );
  const sagas = new Set();
  return fiches.filter(Boolean).filter((f) => !(f.saga && sagas.has(f.saga.id)) && sagas.add(f.saga?.id)).slice(0, groupe ? 9 : 16);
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
 */
export async function servir(demande) {
  if (demande.method === "OPTIONS") return repondre({});
  const { oeuvres, numeros = {}, saisons, recherche, fiche, conseils, sauf = [], avec = [] } = (await demande.json().catch(() => null)) ?? {};
  const saufValable = Array.isArray(sauf) && sauf.length <= 1000 && sauf.every((s) => CLE.test(s));
  const avecValable = Array.isArray(avec) && avec.length <= 6 && avec.every((m) => /^[\da-f]{8}(-[\da-f]{4}){3}-[\da-f]{12}$/.test(m));
  if (Object.hasOwn(GENRES, conseils ?? "") && saufValable && avecValable) return servirConseils(demande, conseils, sauf, avec);
  if (Array.isArray(saisons) && saisons.length && saisons.length <= 20 && saisons.every((s) => /^\d{1,9}\/\d{1,4}$/.test(s))) return servirSaisons(demande, saisons);
  if (typeof recherche === "string" && recherche.trim().length > 1 && recherche.length <= 120) return servirMembre(demande, () => rechercher(recherche.trim()));
  if (typeof fiche === "string" && CLE.test(fiche)) return servirMembre(demande, () => ficheSeule(fiche));
  const numerosValables = numeros && typeof numeros === "object" && Object.values(numeros).every((n) => typeof n === "string" && CLE.test(n));
  if (!Array.isArray(oeuvres) || !oeuvres.length || oeuvres.length > 15 || !oeuvres.every(Number.isSafeInteger) || !numerosValables) return repondre({ erreur: "Demande non valable" }, 400);

  const lecture = await lireBase(demande, `oeuvres?select=id,type,titre,plateformes(genre,tmdb,maj,v:fiche->v,prochain:fiche->prochain->>date)&id=in.(${oeuvres})`);
  if (!lecture.ok) return repondre({ erreur: "Accès refusé" }, 401);

  const perimees = (await lecture.json()).filter(({ plateformes: p }) => {
    const bientot = Date.parse(p?.prochain) < Date.now() + SEMAINE; // une sortie approche ou vient d'avoir lieu : relire chaque jour
    return !(Date.parse(p?.maj) > Date.now() - (bientot ? JOUR : SEMAINE)) || (p.tmdb && p.v !== VERSION);
  });
  const essais = await Promise.allSettled(perimees.map((o) => {
    const [genre, id] = Object.hasOwn(numeros, o.id) && !o.plateformes?.tmdb ? numeros[o.id].split("/") : [];
    return regarder(id ? { ...o, plateformes: { genre, tmdb: +id } } : o);
  }));
  const lignes = essais.filter((e) => e.status === "fulfilled").map((e) => e.value);
  const rates = essais.filter((e) => e.status === "rejected").map((e) => e.reason);
  for (const e of rates) console.error(e.message);
  if (rates.length && !lignes.length) return repondre({ erreur: "TMDB ne répond pas" }, 502);
  if (!lignes.length) return repondre([]);

  const ecriture = await fetch(`${env("SUPABASE_URL")}/rest/v1/plateformes`, {
    method: "POST",
    headers: { apikey: JSON.parse(env("SUPABASE_SECRET_KEYS")).default, "Content-Type": "application/json", Prefer: "resolution=merge-duplicates" },
    body: JSON.stringify(lignes),
  });
  if (!ecriture.ok) {
    console.error(await ecriture.text());
    return repondre({ erreur: "Écriture refusée" }, 500);
  }
  return repondre(lignes);
}

/** Réservé aux membres : la base refuse les autres. */
async function servirMembre(demande, action) {
  if (!(await lireBase(demande, "membres?select=id&limit=1")).ok) return repondre({ erreur: "Accès refusé" }, 401);
  try {
    return repondre(await action());
  } catch (e) {
    console.error(e.message);
    return repondre({ erreur: "TMDB ne répond pas" }, 502);
  }
}

async function servirSaisons(demande, saisons) {
  if (!(await lireBase(demande, "membres?select=id&limit=1")).ok) return repondre({ erreur: "Accès refusé" }, 401);
  const lues = await Promise.all(saisons.map((s) => lireSaison(s).catch((e) => console.error(e.message) ?? null)));
  return lues.some(Boolean) ? repondre(lues) : repondre({ erreur: "TMDB ne répond pas" }, 502);
}

async function servirConseils(demande, type, sauf, avec) {
  let membre;
  try {
    // Numéro du membre, lu dans sa session. Une session falsifiée est refusée juste après par la base.
    membre = JSON.parse(atob(demande.headers.get("Authorization").split(".")[1].replaceAll("-", "+").replaceAll("_", "/"))).sub;
  } catch {
    return repondre({ erreur: "Accès refusé" }, 401);
  }
  const moi = encodeURIComponent(membre), oeuvre = "oeuvres(titre,type,plateformes(genre,tmdb))";
  const lectures = await Promise.all([
    lireBase(demande, `avis?select=${avec.length ? "membre," : ""}place,${oeuvre}&membre=in.(${[moi, ...avec]})`),
    lireBase(demande, `envies?select=${oeuvre}&membre=eq.${moi}${avec.length ? "&refus=is.true" : ""}`), // à plusieurs, mes « Pourquoi pas » sont bienvenus
  ]);
  if (!lectures.every((l) => l.ok)) return repondre({ erreur: "Accès refusé" }, 401);
  try {
    return repondre(await conseiller(type, (await Promise.all(lectures.map((l) => l.json()))).flat(), sauf));
  } catch (e) {
    console.error(e.message);
    return repondre({ erreur: "TMDB ne répond pas" }, 502);
  }
}

globalThis.Deno?.serve(servir);
