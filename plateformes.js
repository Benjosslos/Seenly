// Plateformes en France (données JustWatch, via TMDB). Ce fichier sert deux fois :
// - fonction Supabase « plateformes » : à coller en entier dans Edge Functions, avec le secret TMDB_TOKEN ;
// - ou-regarder.mjs, qui remplit les fiches du vault avec les mêmes recherches.

const env = (nom) => (globalThis.Deno ? Deno.env.get(nom) : process.env[nom]);
const SEMAINE = 7 * 24 * 3600 * 1000;
const VARIANTE = / ((standard )?with ads|amazon channel|apple tv channel)$/i;
const nomCourt = (nom) => nom.trim().replace(/^(Animation|Anime) Digital Network/, "ADN").replace(/^Paramount Plus/, "Paramount+");
// Films que TMDB ne range pas dans la saga : numéro de la saga → numéros des films.
const HORS_SAGA = {
  131635: [695721, 1300968], // Hunger Games : La Ballade du serpent, Lever de soleil sur la moisson
  86055: [479455], // Men in Black: International
};

async function tmdb(chemin, params = {}) {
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

// --- Fonction Supabase ---

const GENRES = { Films: ["movie"], Séries: ["tv"], Animés: ["tv", "movie"], "Dessins animés": ["movie", "tv"] };

/** `oeuvre.plateformes` : ce qui est déjà en base, dont le numéro TMDB à garder. Titre entre parenthèses : saga, sauf « (1984) », une année. */
export async function regarder({ id: oeuvre, type, titre, plateformes: connu }) {
  const annee = titre.match(/\(((?:19|20)\d\d)\)/)?.[1];
  const nom = titre.replace(/ *\(.*\)/, "");
  const trouve = connu?.tmdb ? { genre: connu.genre, id: connu.tmdb } : await chercher(GENRES[type], nom, { annee, animation: type.includes("nimés") });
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

/** Reçoit { oeuvres: [numéros] }, met à jour celles qui datent de plus d'une semaine et renvoie leurs lignes. */
export async function servir(demande) {
  if (demande.method === "OPTIONS") return repondre({});
  const { oeuvres } = await demande.json().catch(() => ({}));
  if (!Array.isArray(oeuvres) || !oeuvres.length || oeuvres.length > 15 || !oeuvres.every(Number.isSafeInteger)) return repondre({ erreur: "Demande non valable" }, 400);

  // Lecture au nom de l'appelant : la base refuse d'elle-même quelqu'un qui n'est pas membre.
  const api = `${env("SUPABASE_URL")}/rest/v1`;
  const lecture = await fetch(`${api}/oeuvres?select=id,type,titre,plateformes(genre,tmdb,maj)&id=in.(${oeuvres})`, {
    headers: { apikey: demande.headers.get("apikey") ?? "", Authorization: demande.headers.get("Authorization") ?? "" },
  });
  if (!lecture.ok) return repondre({ erreur: "Accès refusé" }, 401);

  const perimees = (await lecture.json()).filter((o) => !(Date.parse(o.plateformes?.maj) > Date.now() - SEMAINE));
  const essais = await Promise.allSettled(perimees.map(regarder));
  const lignes = essais.filter((e) => e.status === "fulfilled").map((e) => e.value);
  const rates = essais.filter((e) => e.status === "rejected").map((e) => e.reason);
  for (const e of rates) console.error(e.message);
  if (rates.length && !lignes.length) return repondre({ erreur: "TMDB ne répond pas" }, 502);
  if (!lignes.length) return repondre([]);

  const ecriture = await fetch(`${api}/plateformes`, {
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

globalThis.Deno?.serve(servir);
