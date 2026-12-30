// Plateformes en France (données JustWatch, via TMDB) et conseils personnalisés. Ce fichier sert deux fois :
// - fonction Supabase « plateformes » : à coller en entier dans Edge Functions, avec le secret TMDB_TOKEN ;
// - ou-regarder.mjs, qui remplit les fiches du vault avec les mêmes recherches.

const env = (nom) => (globalThis.Deno ? Deno.env.get(nom) : process.env[nom]);
const GENRES = { Films: ["movie"], Séries: ["tv"], Animés: ["tv", "movie"], "Dessins animés": ["movie", "tv"] };
const SEMAINE = 7 * 24 * 3600 * 1000;
const VARIANTE = / ((standard )?with ads|amazon channel|apple tv channel)$/i;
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

/** Offres France d'un film, d'une série, ou de chaque film sorti d'une saga. Offre undefined : rien de disponible. */
export async function lireOffres(genre, id, saga) {
  const fiche = await tmdb(`${genre}/${id}`, { append_to_response: "watch/providers" });
  const annee = (fiche.release_date ?? fiche.first_air_date ?? "").slice(0, 4);
  const seul = { nom: (fiche.title ?? fiche.name) + (annee && ` (${annee})`), offres: [fiche["watch/providers"].results.FR] };
  if (!saga || !fiche.belongs_to_collection) return seul;

  const collection = await tmdb(`collection/${fiche.belongs_to_collection.id}`);
  const aujourdhui = new Date().toISOString().slice(0, 10);
  const sortis = collection.parts
    .filter((p) => p.release_date && p.release_date <= aujourdhui)
    .sort((a, b) => a.release_date.localeCompare(b.release_date));
  const ids = [...new Set([...sortis.map((p) => p.id), ...(HORS_SAGA[collection.id] ?? [])])];
  const offres = await Promise.all(ids.map(async (film) => (await tmdb(`movie/${film}/watch/providers`)).results.FR));
  return { nom: `${collection.name}, ${ids.length} films`, offres };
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

// --- Conseils : titres proches des préférés, mêmes réalisateurs, genres aimés, bien notés par le public ---

const POIDS = { "Terminé, une fois suffit": 0.5, Abandonné: 0 }; // les autres réponses comptent en entier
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
 * Note et trie les candidats.
 * `sources`, une par titre aimé : { titre, poids, genres, proches, auteur, deLui }. `populaires` : bien notés dans les genres aimés.
 * `refuser(r)` : déjà vu, ou pas la bonne catégorie.
 */
export function noter(sources, populaires, refuser) {
  const gouts = new Map();
  for (const s of sources) for (const g of s.genres) gouts.set(g, (gouts.get(g) ?? 0) + s.poids);
  const max = Math.max(...gouts.values());
  const candidats = new Map();
  const ajouter = (r, note, sorte, raison) => {
    if (refuser(r) || r.vote_count < 100) return;
    const cle = `${r.media_type}/${r.id}`;
    const c = candidats.get(cle) ?? { cle, r, note: 0, auteur: [], proche: [] };
    c.note += note;
    if (sorte) c[sorte].push(raison);
    candidats.set(cle, c);
  };
  for (const s of sources) {
    s.proches.forEach((r, i) => ajouter(r, s.poids * (1 - i / 40), "proche", s.titre)); // du plus proche au moins proche
    for (const r of s.deLui) ajouter(r, s.poids * 0.8, "auteur", `${s.auteur}, comme ${s.titre}`);
  }
  for (const r of populaires) ajouter(r, 0.1);
  for (const c of candidats.values()) {
    const genres = c.r.genre_ids.reduce((n, g) => n + (gouts.get(g) ?? 0) / max, 0) / (c.r.genre_ids.length || 1);
    c.note *= (0.5 + genres) * qualite(c.r) ** 2;
  }
  return [...candidats.values()].sort((x, y) => y.note - x.note);
}

/** Huit conseils au plus. `avis` : tous ceux du membre, avec leur œuvre et son numéro TMDB. Sans place (programme, refus) : à ne plus proposer. */
export async function conseiller(type, avis) {
  const cle = (a) => a.oeuvres.plateformes?.tmdb && `${a.oeuvres.plateformes.genre}/${a.oeuvres.plateformes.tmdb}`;
  const vus = new Set([...avis.map(cle), ...SUITES]);
  const titres = avis.map((a) => mots(nomSeul(a.oeuvres.titre)));
  const dejaVu = (r) => {
    const nom = mots(r.title ?? r.name);
    return vus.has(`${r.media_type}/${r.id}`) || titres.some((x) => nom === x || nom.startsWith(x + " ")); // « Titre 2 » après « Titre »
  };
  const aimes = avis
    .filter((a) => a.oeuvres.type === type && a.place && cle(a) && (POIDS[a.revoir] ?? 1))
    .sort((a, b) => a.place - b.place)
    .slice(0, 10);
  if (!aimes.length) return [];

  const noms = new Map();
  const sources = await Promise.all(
    aimes.map(async (a, i) => {
      const fiche = await tmdb(cle(a), { append_to_response: "recommendations,credits" });
      for (const g of fiche.genres) noms.set(g.id, g.name);
      const auteur = fiche.created_by?.[0] ?? fiche.credits.crew.find((c) => c.job === "Director");
      const oeuvre = auteur ? await tmdb(`person/${auteur.id}/combined_credits`) : { crew: [] };
      return {
        titre: nomSeul(a.oeuvres.titre), poids: (POIDS[a.revoir] ?? 1) / (i + 4), genres: fiche.genres.map((g) => g.id),
        proches: fiche.recommendations.results, auteur: auteur?.name, deLui: oeuvre.crew.filter((c) => ["Director", "Creator"].includes(c.job)),
      };
    }),
  );

  const compte = new Map();
  for (const s of sources) for (const g of s.genres) if (g !== ANIMATION) compte.set(g, (compte.get(g) ?? 0) + s.poids);
  const preferes = [...compte].sort((a, b) => b[1] - a[1]).slice(0, 3).map(([g]) => g);
  const filtre = type.includes("nimés") ? { with_genres: ANIMATION, ...(type === "Animés" && { with_original_language: "ja" }) } : { with_genres: preferes.join("|"), without_genres: ANIMATION };
  const populaires = await Promise.all(
    GENRES[type].map(async (media_type) => {
      const { results } = await tmdb(`discover/${media_type}`, { sort_by: "vote_count.desc", "vote_average.gte": 7.3, ...filtre });
      return results.map((r) => ({ ...r, media_type }));
    }),
  );

  const choisis = noter(sources, populaires.flat(), (r) => !MEME_TYPE[type](r) || dejaVu(r)).slice(0, 14);
  const fiches = await Promise.all(
    choisis.map(async (c) => {
      const f = await tmdb(c.cle, { append_to_response: "watch/providers" });
      const saga = f.belongs_to_collection;
      const { parts } = saga ? await tmdb(`collection/${saga.id}`) : { parts: [] };
      if (parts.some((p) => vus.has(`movie/${p.id}`))) return null; // sa saga est déjà dans la liste
      const communs = c.r.genre_ids.filter((g) => preferes.includes(g)).map((g) => noms.get(g));
      return {
        tmdb: c.cle, saga: saga?.name ?? null, titre: f.title ?? f.name, annee: (f.release_date ?? f.first_air_date ?? "").slice(0, 4),
        affiche: f.poster_path, genres: f.genres.slice(0, 3).map((g) => g.name), resume: f.overview,
        raison: c.auteur.length ? `De ${c.auteur[0]}` : c.proche.length ? `Proche de : ${c.proche.slice(0, 2).join(", ")}` : communs.length ? `Dans tes genres préférés : ${communs.join(", ")}` : "Très bien noté par le public",
        ...resumer([f["watch/providers"].results.FR]),
      };
    }),
  );
  const sagas = new Set();
  return fiches.filter((f) => f && !(f.saga && sagas.has(f.saga)) && sagas.add(f.saga)).slice(0, 8);
}

// --- Fonction Supabase ---

/** `oeuvre.plateformes` : ce qui est déjà en base, dont le numéro TMDB à garder. Titre entre parenthèses : saga, sauf « (1984) », une année. */
export async function regarder({ id: oeuvre, type, titre, plateformes: connu }) {
  const annee = titre.match(/\(((?:19|20)\d\d)\)/)?.[1];
  const trouve = connu?.tmdb ? { genre: connu.genre, id: connu.tmdb } : await chercher(GENRES[type], nomSeul(titre), { annee, animation: type.includes("nimés") });
  const maj = new Date().toISOString();
  if (!trouve) return { oeuvre, genre: null, tmdb: null, nom: "", streaming: [], achat: [], lien: null, maj };
  const { nom: nomTmdb, offres } = await lireOffres(trouve.genre, trouve.id, trouve.genre === "movie" && titre.includes("(") && !annee);
  return { oeuvre, genre: trouve.genre, tmdb: trouve.id, nom: nomTmdb, ...resumer(offres), maj };
}

const CORS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type, x-retry-count, traceparent, tracestate, baggage",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};
const repondre = (corps, status = 200) => Response.json(corps, { status, headers: CORS });

/** Lit la base au nom de l'appelant : elle refuse d'elle-même quelqu'un qui n'est pas membre. */
const lireBase = (demande, chemin) =>
  fetch(`${env("SUPABASE_URL")}/rest/v1/${chemin}`, {
    headers: { apikey: demande.headers.get("apikey") ?? "", Authorization: demande.headers.get("Authorization") ?? "" },
  });

/**
 * { oeuvres: [numéros] } : met à jour les plateformes de plus d'une semaine et renvoie leurs lignes.
 * { conseils: "Films" } : renvoie les conseils du membre dans cette catégorie.
 */
export async function servir(demande) {
  if (demande.method === "OPTIONS") return repondre({});
  const { oeuvres, conseils } = (await demande.json().catch(() => null)) ?? {};
  if (Object.hasOwn(GENRES, conseils ?? "")) return servirConseils(demande, conseils);
  if (!Array.isArray(oeuvres) || !oeuvres.length || oeuvres.length > 15 || !oeuvres.every(Number.isSafeInteger)) return repondre({ erreur: "Demande non valable" }, 400);

  const lecture = await lireBase(demande, `oeuvres?select=id,type,titre,plateformes(genre,tmdb,maj)&id=in.(${oeuvres})`);
  if (!lecture.ok) return repondre({ erreur: "Accès refusé" }, 401);

  const perimees = (await lecture.json()).filter((o) => !(Date.parse(o.plateformes?.maj) > Date.now() - SEMAINE));
  const essais = await Promise.allSettled(perimees.map(regarder));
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

async function servirConseils(demande, type) {
  let membre;
  try {
    // Numéro du membre, lu dans sa session. Une session falsifiée est refusée juste après par la base.
    membre = JSON.parse(atob(demande.headers.get("Authorization").split(".")[1].replaceAll("-", "+").replaceAll("_", "/"))).sub;
  } catch {
    return repondre({ erreur: "Accès refusé" }, 401);
  }
  const a = "oeuvres(titre,type,plateformes(genre,tmdb))&membre=eq." + encodeURIComponent(membre);
  const lectures = await Promise.all([lireBase(demande, `avis?select=place,revoir,${a}`), lireBase(demande, `envies?select=${a}`)]);
  if (!lectures.every((l) => l.ok)) return repondre({ erreur: "Accès refusé" }, 401);
  try {
    return repondre(await conseiller(type, (await Promise.all(lectures.map((l) => l.json()))).flat()));
  } catch (e) {
    console.error(e.message);
    return repondre({ erreur: "TMDB ne répond pas" }, 502);
  }
}

globalThis.Deno?.serve(servir);
