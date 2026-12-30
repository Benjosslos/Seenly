// Plateformes en France (données JustWatch, via TMDB) et conseils personnalisés. Ce fichier sert deux fois :
// - fonction Supabase « plateformes » : à coller en entier dans Edge Functions, avec le secret TMDB_TOKEN ;
// - ou-regarder.mjs, qui remplit les fiches du vault avec les mêmes recherches.

const env = (nom) => (globalThis.Deno ? Deno.env.get(nom) : process.env[nom]);
const GENRES = { Films: ["movie"], Séries: ["tv"], Animés: ["tv", "movie"], "Dessins animés": ["movie", "tv"] };
const JOUR = 24 * 3600 * 1000;
const SEMAINE = 7 * JOUR;
const VERSION = 2; // à augmenter quand decrire() change : les fiches déjà en base sont refaites. Même numéro dans app.js.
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

// --- Fiche d'un titre : images, équipe, thèmes ---

/** Tout ce que decrire() lit, en une demande. `cle` : « movie/27205 » ou « tv/1396 ». */
const detailler = (cle) =>
  tmdb(cle, { append_to_response: "watch/providers,keywords,credits,videos" + (cle.startsWith("movie/") ? ",release_dates" : ""), include_video_language: "fr,en,null" });
// Nom affiché dans le questionnaire → thèmes TMDB (en anglais) qu'il regroupe.
const THEMES = {
  "Rêves et subconscient": ["dreams", "dream", "dream world", "subconscious", "nightmare"],
  "Casse et arnaque": ["heist", "bank robbery", "robbery", "bank heist", "con artist", "con man", "thief", "theft", "scam"],
  "Manipulation et trahison": ["manipulation", "betrayal", "deception", "blackmail", "mind game", "mind games", "lie", "psychological warfare"],
  "Complot et société secrète": ["conspiracy", "secret society", "secret organization", "conspiracy theory", "cult"],
  "Souvenirs et mémoire": ["memory", "amnesia", "memory loss", "memories", "lost memory"],
  "Espionnage": ["spy", "espionage", "secret agent", "undercover", "undercover agent", "cia", "secret mission", "assassin", "hitman"],
  "Mondes parallèles": ["parallel world", "parallel universe", "multiverse", "alternate reality", "alternate universe", "alternate dimension", "portal"],
  "Réalité virtuelle et jeux vidéo": ["virtual reality", "simulated reality", "video game", "based on video game", "gamer", "mmorpg", "simulation"],
  "Voyage dans le temps": ["time travel", "time loop", "time-manipulation", "time warp", "alternate timeline", "time machine", "changing the past or future"],
  "Espace": ["space travel", "space", "spacecraft", "astronaut", "space station", "space opera", "planet", "outer space", "space adventure", "spaceship"],
  "Extraterrestres": ["alien", "alien invasion", "alien life-form", "alien planet", "alien race", "extraterrestrial"],
  "Robots et intelligence artificielle": ["artificial intelligence (a.i.)", "robot", "giant robot", "man vs machine", "android", "mecha", "cyborg", "killer robot"],
  "Monde en ruine ou totalitaire": ["dystopia", "post-apocalyptic future", "post-apocalyptic", "apocalypse", "end of the world", "totalitarian regime", "totalitarianism"],
  "Survie": ["survival", "survival horror", "race against time", "island", "deserted island", "airplane crash", "isolation"],
  "Jeu mortel": ["survival game", "death game", "deadly game", "death match", "battle royale", "survival competition", "social experiment", "game"],
  "Huis clos et prise d'otages": ["trapped", "hostage situation", "hostage", "phone call", "emergency", "huis clos", "stockholm syndrome", "boat", "airplane", "flight", "one night"],
  "Addiction": ["drug addiction", "addiction", "drug use", "alcoholism"],
  "Médecine": ["hospital", "medical drama", "doctor", "medicine", "surgeon"],
  "Clones et corps modifiés": ["human clone", "clone", "genetics", "body swap", "shrinking", "transhumanism"],
  "Vengeance": ["revenge", "vengeance"],
  "Enquête": ["investigation", "detective", "murder investigation", "police", "mystery", "private detective", "whodunit", "police detective", "missing person", "fbi"],
  "Tueurs et psychopathes": ["serial killer", "psychopath", "sadism", "murder", "sociopath", "psychological thriller"],
  "Folie et double identité": ["split personality", "dual identity", "alter ego", "dissociative identity disorder", "insanity", "mental illness", "schizophrenia", "mental institution", "paranoia", "hallucination", "insomnia"],
  "Récit à puzzle": ["plot twist", "twist", "nonlinear timeline", "surprise ending", "multiple storylines", "unreliable narrator", "flashback", "high concept"],
  "Super-héros": ["superhero", "superhero team", "secret identity", "teen superhero", "marvel cinematic universe (mcu)", "masked superhero", "dc universe", "hero"],
  "Super-pouvoirs": ["super power", "superhuman", "superhuman abilities", "superhuman strength", "telekinesis", "mutant", "powers", "transformation"],
  "Antihéros et hors-la-loi": ["anti hero", "outlaw", "vigilante", "bounty hunter", "fugitive"],
  "Grands méchants": ["villain", "super villain", "supervillain"],
  "Magie": ["magic", "wizard", "witch", "sorcery", "spell", "witchcraft", "magical creature", "sorcerer"],
  "Magiciens et illusions": ["magician", "magic trick", "illusion", "illusionist", "magic show"],
  "Démons et esprits": ["demon", "youkai", "spirit", "ghost", "exorcism", "curse", "demon hunter", "undead", "devil", "possession", "demon slayer", "hell", "spirits"],
  "Vampires et loups-garous": ["vampire", "werewolf"],
  "Zombies": ["zombie", "zombie apocalypse"],
  "Monstres et créatures": ["monster", "kaiju", "giant monster", "creature", "dinosaur", "giant", "man eating monster", "cannibal"],
  "Dragons": ["dragon"],
  "Univers fantastique": ["fantasy world", "sword and sorcery", "high fantasy", "fantasy", "urban fantasy", "elves", "fairy tale", "kingdom"],
  "Fantasy sombre": ["dark fantasy"],
  "Renaître dans un autre monde": ["isekai", "reincarnation"],
  "Dieux et mythologie": ["mythology", "japanese mythology", "greek mythology", "norse mythology", "gods", "god", "olympus"],
  "Arts martiaux": ["martial arts", "kung fu", "karate", "martial arts tournament"],
  "Combats": ["fighting", "battle", "combat", "fight", "warrior", "final showdown"],
  "Sabres et épées": ["swordplay", "katana", "sword", "samurai", "sword fight", "swordsman", "ninja"],
  "Tournois et rivalités": ["tournament", "rivalry", "competition", "high school rivalry", "rival"],
  "Sport": ["sports", "volleyball", "football (soccer)", "basketball", "boxing", "team sports", "sport"],
  "Se dépasser": ["training", "underdog", "self improvement", "overcoming obstacles", "mentor", "self-discovery", "perseverance"],
  "Guerre": ["war", "world war ii", "military", "soldier", "army", "nazi", "rebellion", "revolution"],
  "Pouvoir et politique": ["politics", "corruption", "empire", "political intrigue", "royalty", "government", "power struggle", "class differences"],
  "Mafia et trafics": ["organized crime", "gangster", "mafia", "criminal", "crime boss", "drug dealer", "drug trafficking", "drugs", "drug cartel", "yakuza", "gang", "crime family"],
  "Prison et évasion": ["prison", "prison escape", "prison break", "escape", "escape from prison", "prisoner"],
  "Voitures et courses": ["street race", "car race", "racing", "fast car", "illegal racing", "car", "cars", "car chase", "motorsport"],
  "Western": ["western", "spaghetti western", "cowboy", "wild west"],
  "Injustice et racisme": ["slavery", "racism", "social injustice", "slave", "bullying", "discrimination", "seven deadly sins"],
  "Mer et trésors": ["pirate", "ship", "ocean", "sea", "treasure", "treasure hunt", "sea monster", "underwater"],
  "Grande aventure": ["adventure", "travel", "expedition", "quest", "journey", "road trip", "adventurer", "exploration", "jungle"],
  "Amitié": ["friendship", "friends", "best friend", "buddy", "group of friends", "male friendship", "imaginary friend"],
  "Famille": ["family", "family relationships", "dysfunctional family", "brother sister relationship", "sibling relationship", "father daughter relationship", "parent child relationship", "brother brother relationship", "father son relationship", "mother daughter relationship", "mother son relationship", "orphan", "adoption", "single father"],
  "Histoire d'amour": ["romance", "love", "love triangle", "first love", "falling in love", "romantic", "forbidden love", "love at first sight"],
  "Grandir": ["coming of age", "teenage girl", "growing up", "adolescence", "teenager", "childhood", "running away"],
  "Vie d'école": ["school", "school life", "high school", "japanese high school", "high school student", "elementary school", "boarding school", "teacher", "college"],
  "Tragédie et deuil": ["tragedy", "death", "grief", "loss of loved one", "sadness", "sacrifice", "depression", "suicide"],
  "Sens de la vie": ["philosophical", "philosophy", "existentialism", "meaning of life", "life after death", "nihilism", "religion", "afterlife", "psychological"],
  "Satire et humour noir": ["satire", "dark comedy", "parody", "black humor", "social satire", "satirical", "adult animation"],
  "Musique": ["musical", "musician", "music", "singer", "singing", "band", "jazz", "rock music"],
  "Animaux": ["pets", "cat", "dog", "anthropomorphism", "talking animal", "animals", "panda", "insect", "bee", "ant", "animal", "fish"],
  "Horreur": ["horror", "body horror", "haunted house", "psychological horror"],
  "Violence crue": ["gore", "violence", "brutality", "mutilation", "cruelty", "extreme violence", "graphic violence", "torture", "blood"],
  "Époque historique": ["historical", "period drama", "medieval", "middle ages", "historical fiction", "taisho period", "feudal japan", "edo period", "19th century", "ancient greece"],
  "Science et inventions": ["scientist", "science", "invention", "inventor", "quantum mechanics", "experiment", "nasa", "mad scientist", "human experimentation", "alchemy"],
  "Cyberpunk et steampunk": ["cyberpunk", "steampunk", "hacker"],
  "Élu et destin": ["chosen one", "destiny", "prophecy", "saving the world", "savior"],
  "Vie quotidienne": ["slice of life", "iyashikei", "neighbor", "roommates"],
  "Histoire vraie": ["based on true story", "biography", "true crime"],
};
const THEME_DE = new Map(Object.entries(THEMES).flatMap(([nom, motsCles]) => motsCles.map((m) => [m, nom])));
// Ambiance du questionnaire → mots TMDB qui la décrivent.
const AMBIANCES = {
  Tendue: ["suspenseful", "intense", "tense", "anxious", "aggressive", "psychological thriller", "thriller", "suspense", "exciting"],
  Sombre: ["dark", "somber", "depressing", "disheartening", "neo-noir", "tragedy", "dark fantasy", "ominous", "grim", "disturbed", "cynical", "sinister"],
  Spectaculaire: ["bold", "awestruck", "audacious", "excited", "exhilarated", "grand", "epic", "wonder", "admiring"],
  Émouvante: ["sentimental", "sincere", "gentle", "empathetic", "compassionate", "hopeful", "inspirational", "nostalgic", "tearjerker", "adoring", "bittersweet", "melodramatic"],
  Drôle: ["hilarious", "amused", "playful", "lighthearted", "cheerful", "joyful", "joyous", "comedy", "witty", "absurd", "parody"],
  Étrange: ["whimsical", "bewildered", "surreal", "surrealism", "ambiguous", "complex", "philosophical", "questioning", "mind-bending", "mysterious", "allegory", "psychological"],
};
const GENRES_FR = { "Action & Adventure": "Action et aventure", "Science-Fiction & Fantastique": "Science-fiction et fantastique", "War & Politics": "Guerre et politique", Kids: "Jeunesse" };
const motsCles = (f) => f.keywords.keywords ?? f.keywords.results;
const auteurDe = (f) => f.created_by?.[0] ?? f.credits.crew.find((c) => c.job === "Director");
const nomsGenres = (f) => f.genres.filter((g) => g.id !== ANIMATION).map((g) => GENRES_FR[g.name] ?? g.name);

/** Thèmes d'une fiche TMDB, puis ses genres : [[nom affiché, numéros TMDB], …]. */
function themesDe(f) {
  const themes = new Map();
  for (const { id, name } of motsCles(f)) if (THEME_DE.has(name)) themes.set(THEME_DE.get(name), [...(themes.get(THEME_DE.get(name)) ?? []), id]);
  for (const nom of nomsGenres(f)) if (!themes.has(nom)) themes.set(nom, []);
  return [...themes];
}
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
      ...(auteur ? [{ id: auteur.id, nom: auteur.name, role: f.created_by?.length ? "création" : "réalisation" }] : []),
      ...(anime ? f.production_companies.slice(0, 2).map((c) => ({ id: c.id, nom: c.name, role: "studio" })) : f.credits.cast.slice(0, 5).map((c) => ({ id: c.id, nom: c.name, role: "acteur" }))),
    ],
    themes: themesDe(f).slice(0, 8), bande: bandesDe(f)[0] ?? null,
    ...(f.seasons ? suivreSerie(f) : { prochain: sortie > aujourdhui() ? { date: sortie, nom: f.title } : null }),
  };
}

/** Offres France d'un film, d'une série, ou de chaque film sorti d'une saga. Offre undefined : rien de disponible. */
export async function lireOffres(genre, id, saga) {
  const recu = await detailler(`${genre}/${id}`);
  const fiche = { ...decrire(recu), bande: await premiereLisible(bandesDe(recu)) };
  const seul = { nom: fiche.titre + (fiche.annee && ` (${fiche.annee})`), offres: [recu["watch/providers"].results.FR], fiche };
  if (!saga || !recu.belongs_to_collection) return seul;

  const collection = await tmdb(`collection/${recu.belongs_to_collection.id}`);
  const dates = collection.parts.filter((p) => p.release_date).sort((a, b) => a.release_date.localeCompare(b.release_date));
  const sortis = dates.filter((p) => p.release_date <= aujourdhui());
  const attendu = dates[sortis.length];
  if (attendu) fiche.prochain = { date: attendu.release_date, nom: attendu.title };
  const ids = [...new Set([...sortis.map((p) => p.id), ...(HORS_SAGA[collection.id] ?? [])])];
  const offres = await Promise.all(ids.map(async (film) => (await tmdb(`movie/${film}/watch/providers`)).results.FR));
  return { nom: `${collection.name}, ${ids.length} films`, offres, fiche };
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
 * Goûts tirés des questionnaires : thèmes, ambiances et personnes → poids (plus fort pour un titre mieux classé, négatif pour « Assez »).
 * `tropLong` : longueur du plus court titre de cette catégorie jugé trop long.
 */
export function relever(avis, type) {
  const g = { themes: new Map(), numeros: new Map(), ambiances: new Map(), personnes: new Map(), tropLong: Infinity };
  const ajouter = (carte, cle, poids) => carte.set(cle, (carte.get(cle) ?? 0) + poids);
  for (const { place, gouts, oeuvres } of avis) {
    if (!gouts) continue;
    const poids = 4 / ((place ?? 20) + 3);
    const { themes = [], longueur } = oeuvres.plateformes ?? {};
    for (const [nom, numeros] of themes ?? []) g.numeros.set(nom, [...new Set([...(g.numeros.get(nom) ?? []), ...numeros])]);
    for (const t of gouts.encore ?? []) ajouter(g.themes, t, poids);
    for (const t of gouts.assez ?? []) ajouter(g.themes, t, -1);
    for (const x of gouts.ambiances ?? []) ajouter(g.ambiances, x, poids);
    for (const p of gouts.personnes ?? []) g.personnes.set(`${p.role === "studio"}/${p.id}`, { ...p, poids: (g.personnes.get(`${p.role === "studio"}/${p.id}`)?.poids ?? 0) + poids });
    if (gouts.duree === "Trop long" && oeuvres.type === type && longueur) g.tropLong = Math.min(g.tropLong, longueur);
  }
  return g;
}
/** Multiplicateur d'un candidat selon les goûts relevés : au-dessus de 1, il leur ressemble. */
export function accord(f, gouts) {
  const noms = new Set(motsCles(f).map((m) => m.name));
  let n = 1;
  for (const [nom] of themesDe(f)) {
    const poids = gouts.themes.get(nom) ?? 0;
    n *= poids < 0 ? 0.4 : 1 + Math.min(poids, 1) * 0.35;
  }
  for (const [nom, poids] of gouts.ambiances) if (AMBIANCES[nom]?.some((m) => noms.has(m))) n *= 1 + Math.min(poids, 1) * 0.2;
  return (f.runtime || f.number_of_seasons || 0) >= gouts.tropLong ? n * 0.6 : n;
}

/**
 * Note et trie les candidats.
 * `sources`, une par titre aimé : { titre, poids, genres, proches, auteur, deLui }. `populaires` : bien notés dans les genres aimés.
 * `pistes`, tirées du questionnaire : { poids, raison, films }.
 * `refuser(r)` : déjà vu, ou pas la bonne catégorie.
 */
export function noter(sources, populaires, refuser, pistes = []) {
  const gouts = new Map();
  for (const s of sources) for (const g of s.genres) gouts.set(g, (gouts.get(g) ?? 0) + s.poids);
  const max = Math.max(...gouts.values());
  const candidats = new Map();
  const ajouter = (r, note, sorte, raison) => {
    if (refuser(r) || r.vote_count < 100) return;
    const cle = `${r.media_type}/${r.id}`;
    const c = candidats.get(cle) ?? { cle, r, note: 0, piste: [], auteur: [], proche: [] };
    c.note += note;
    if (sorte) c[sorte].push(raison);
    candidats.set(cle, c);
  };
  for (const s of sources) {
    s.proches.forEach((r, i) => ajouter(r, s.poids * (1 - i / 40), "proche", s.titre)); // du plus proche au moins proche
    for (const r of s.deLui) ajouter(r, s.poids * 0.8, "auteur", `${s.auteur}, comme ${s.titre}`);
  }
  for (const p of pistes) p.films.forEach((r, i) => ajouter(r, p.poids * (1 - i / 40), "piste", p.raison));
  for (const r of populaires) ajouter(r, 0.1);
  for (const c of candidats.values()) {
    const genres = c.r.genre_ids.reduce((n, g) => n + (gouts.get(g) ?? 0) / max, 0) / (c.r.genre_ids.length || 1);
    c.note *= (0.5 + genres) * qualite(c.r) ** 2;
  }
  return [...candidats.values()].sort((x, y) => y.note - x.note);
}

/**
 * Seize conseils au plus. `avis` : tous ceux du membre, avec leur œuvre et son numéro TMDB. Sans place (envies, refus) : à ne plus proposer.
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
  const aimes = avis
    .filter((a) => a.oeuvres.type === type && a.place && cle(a) && (POIDS[a.revoir] ?? 1))
    .sort((a, b) => a.place - b.place)
    .slice(0, 10);
  if (!aimes.length) return [];

  const gouts = relever(avis, type);
  const noms = new Map();
  const sources = await Promise.all(
    aimes.map(async (a, i) => {
      const fiche = await tmdb(cle(a), { append_to_response: "recommendations,credits" });
      for (const g of fiche.genres) noms.set(g.id, g.name);
      const auteur = auteurDe(fiche);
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
  const decouvrir = async (criteres) =>
    (await Promise.all(
      GENRES[type].map(async (media_type) => {
        const { results } = await tmdb(`discover/${media_type}`, { sort_by: "vote_count.desc", "vote_average.gte": 7.3, ...criteres });
        return results.map((r) => ({ ...r, media_type }));
      }),
    )).flat();
  const lesPlusForts = (carte, n) => [...carte].filter(([, poids]) => (poids.poids ?? poids) > 0).sort(([, x], [, y]) => (y.poids ?? y) - (x.poids ?? x)).slice(0, n);
  const themesAimes = lesPlusForts(gouts.themes, 4).filter(([nom]) => gouts.numeros.get(nom)?.length);
  const [populaires, ...pistes] = await Promise.all([
    decouvrir(filtre),
    ...themesAimes.map(async ([nom, poids]) => ({
      poids: poids * 0.3, raison: `Thème que tu aimes : ${nom.toLowerCase()}`,
      films: await decouvrir({ "vote_average.gte": 6.8, with_keywords: gouts.numeros.get(nom).join("|"), ...(type.includes("nimés") && filtre) }),
    })),
    ...lesPlusForts(gouts.personnes, 6).map(async ([, { id, nom, role, poids }]) => {
      if (role === "studio") return { poids: poids * 0.3, raison: `Du studio ${nom}`, films: await decouvrir({ with_companies: id, "vote_average.gte": 6.8, ...(type.includes("nimés") && filtre) }) };
      const { cast, crew } = await tmdb(`person/${id}/combined_credits`);
      const films = role === "acteur" ? cast.filter((c) => (c.order ?? 9) < 5 || c.episode_count > 5) : crew.filter((c) => ["Director", "Creator"].includes(c.job));
      return { poids: poids * 0.3, raison: `${role === "acteur" ? "Avec" : "De"} ${nom}`, films: films.sort((x, y) => y.vote_count - x.vote_count).slice(0, 20) };
    }),
  ]);

  const choisis = noter(sources, populaires, (r) => !MEME_TYPE[type](r) || dejaVu(r), pistes).slice(0, 28);
  const fiches = await Promise.all(
    choisis.map(async (c) => {
      const f = await detailler(c.cle);
      const saga = f.belongs_to_collection;
      const { parts } = saga ? await tmdb(`collection/${saga.id}`) : { parts: [] };
      if (parts.some((p) => vus.has(`movie/${p.id}`))) return null; // sa saga est déjà dans la liste
      const communs = c.r.genre_ids.filter((g) => preferes.includes(g)).map((g) => noms.get(g));
      const { personnes, themes, ...fiche } = decrire(f);
      return {
        note: c.note * accord(f, gouts), tmdb: c.cle, saga: saga?.name ?? null, ...fiche,
        raison: c.auteur.length ? `De ${c.auteur[0]}` : c.piste.length ? c.piste[0] : c.proche.length ? `Proche de : ${c.proche.slice(0, 2).join(", ")}` : communs.length ? `Dans tes genres préférés : ${communs.join(", ")}` : "Très bien noté par le public",
        ...resumer([f["watch/providers"].results.FR]), logos: logosDe([f["watch/providers"].results.FR]),
      };
    }),
  );
  const sagas = new Set();
  return fiches.filter(Boolean).sort((x, y) => y.note - x.note).filter((f) => !(f.saga && sagas.has(f.saga)) && sagas.add(f.saga)).slice(0, 16);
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
const repondre = (corps, status = 200) => Response.json(corps, { status, headers: CORS });

/** Lit la base au nom de l'appelant : elle refuse d'elle-même quelqu'un qui n'est pas membre. */
const lireBase = (demande, chemin) =>
  fetch(`${env("SUPABASE_URL")}/rest/v1/${chemin}`, {
    headers: { apikey: demande.headers.get("apikey") ?? "", Authorization: demande.headers.get("Authorization") ?? "" },
  });

/**
 * { oeuvres: [numéros] } : met à jour les lignes périmées, et les renvoie.
 * { saisons: ["1396/2"] } : renvoie les épisodes de ces saisons, dans le même ordre ; null si l'une d'elles manque.
 * { conseils: "Films", sauf: ["movie/27205"] } : renvoie les conseils du membre dans cette catégorie.
 */
export async function servir(demande) {
  if (demande.method === "OPTIONS") return repondre({});
  const { oeuvres, saisons, conseils, sauf = [] } = (await demande.json().catch(() => null)) ?? {};
  const saufValable = Array.isArray(sauf) && sauf.length <= 1000 && sauf.every((s) => /^(movie|tv)\/\d{1,9}$/.test(s));
  if (Object.hasOwn(GENRES, conseils ?? "") && saufValable) return servirConseils(demande, conseils, sauf);
  if (Array.isArray(saisons) && saisons.length && saisons.length <= 20 && saisons.every((s) => /^\d{1,9}\/\d{1,4}$/.test(s))) return servirSaisons(demande, saisons);
  if (!Array.isArray(oeuvres) || !oeuvres.length || oeuvres.length > 15 || !oeuvres.every(Number.isSafeInteger)) return repondre({ erreur: "Demande non valable" }, 400);

  const lecture = await lireBase(demande, `oeuvres?select=id,type,titre,plateformes(genre,tmdb,maj,v:fiche->v,prochain:fiche->prochain->>date)&id=in.(${oeuvres})`);
  if (!lecture.ok) return repondre({ erreur: "Accès refusé" }, 401);

  const perimees = (await lecture.json()).filter(({ plateformes: p }) => {
    const bientot = Date.parse(p?.prochain) < Date.now() + SEMAINE; // une sortie approche ou vient d'avoir lieu : relire chaque jour
    return !(Date.parse(p?.maj) > Date.now() - (bientot ? JOUR : SEMAINE)) || (p.tmdb && p.v !== VERSION);
  });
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

async function servirSaisons(demande, saisons) {
  if (!(await lireBase(demande, "membres?select=id&limit=1")).ok) return repondre({ erreur: "Accès refusé" }, 401);
  const lues = await Promise.all(saisons.map((s) => lireSaison(s).catch((e) => console.error(e.message) ?? null)));
  return lues.some(Boolean) ? repondre(lues) : repondre({ erreur: "TMDB ne répond pas" }, 502);
}

async function servirConseils(demande, type, sauf) {
  let membre;
  try {
    // Numéro du membre, lu dans sa session. Une session falsifiée est refusée juste après par la base.
    membre = JSON.parse(atob(demande.headers.get("Authorization").split(".")[1].replaceAll("-", "+").replaceAll("_", "/"))).sub;
  } catch {
    return repondre({ erreur: "Accès refusé" }, 401);
  }
  const a = "oeuvres(titre,type,plateformes(genre,tmdb,themes:fiche->themes,longueur:fiche->longueur))&membre=eq." + encodeURIComponent(membre);
  const lectures = await Promise.all([lireBase(demande, `avis?select=place,revoir,gouts,${a}`), lireBase(demande, `envies?select=${a}`)]);
  if (!lectures.every((l) => l.ok)) return repondre({ erreur: "Accès refusé" }, 401);
  try {
    return repondre(await conseiller(type, (await Promise.all(lectures.map((l) => l.json()))).flat(), sauf));
  } catch (e) {
    console.error(e.message);
    return repondre({ erreur: "TMDB ne répond pas" }, 502);
  }
}

globalThis.Deno?.serve(servir);
