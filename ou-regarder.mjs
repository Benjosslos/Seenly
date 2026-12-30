// Ajoute ou met à jour la ligne « Où regarder » (France) dans chaque fiche du vault.
// Usage : node ou-regarder.mjs [dossier du vault]
// Mauvais titre trouvé ? Ajouter « tmdb: <numéro> » dans l'en-tête de la fiche.
import { globSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";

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
    headers: { Authorization: `Bearer ${process.env.TMDB_TOKEN}` },
    signal: AbortSignal.timeout(15000),
  });
  if (r.status === 401) throw new Error("Jeton TMDB refusé : coller dans .env le « jeton d'accès en lecture » (le long, qui commence par eyJ).");
  if (!r.ok) throw new Error(`TMDB a répondu ${r.status} pour ${chemin}. Relancer le script plus tard.`);
  return r.json();
}

export function lireFiche(texte) {
  const champ = (nom) => texte.match(new RegExp(`^${nom}: *(.*)$`, "m"))?.[1].trim().replace(/^"(.*)"$/, "$1");
  const titre = champ("titre");
  const genre = champ("format").startsWith("série") ? "tv" : "movie";
  return {
    titre: titre.replace(/ *\(.*\)/, ""),
    genre,
    annee: champ("annee"),
    tmdb: champ("tmdb"),
    // Dans le vault, les titres de film avec parenthèses regroupent plusieurs films : (saga), (trilogie), (Tom Holland).
    saga: genre === "movie" && titre.includes("("),
  };
}

async function chercher({ titre, genre, annee }) {
  const simple = (s) => s.normalize("NFD").replace(/[^\p{L}\p{N}]/gu, "").toLowerCase();
  const { results } = await tmdb(`search/${genre}`, {
    query: titre,
    [genre === "tv" ? "first_air_date_year" : "primary_release_year"]: annee,
  });
  const noms = (r) => [r.title ?? r.name, r.original_title ?? r.original_name];
  const exact = results.find((r) => noms(r).some((n) => simple(n) === simple(titre)));
  const choix = exact ?? results[0];
  return choix && { id: choix.id, nom: noms(choix)[0], exact: Boolean(exact) };
}

async function filmsDeLaSaga(id) {
  const { belongs_to_collection: collection } = await tmdb(`movie/${id}`);
  if (!collection) return [id];
  const { parts } = await tmdb(`collection/${collection.id}`);
  const aujourdhui = new Date().toISOString().slice(0, 10);
  const sortis = parts
    .filter((p) => p.release_date && p.release_date <= aujourdhui)
    .sort((a, b) => a.release_date.localeCompare(b.release_date));
  return [...sortis.map((p) => p.id), ...(HORS_SAGA[collection.id] ?? [])];
}

/** `offres` : la partie France de TMDB pour chaque film (undefined si rien n'est disponible). */
export function creerLigne(offres, date) {
  const lister = (max, ...types) => {
    const total = new Map();
    for (const offre of offres) {
      const noms = new Set(types.flatMap((t) => offre?.[t] ?? []).map((p) => nomCourt(p.provider_name)));
      for (const nom of noms) {
        if (VARIANTE.test(nom) && noms.has(nom.replace(VARIANTE, ""))) continue;
        total.set(nom, (total.get(nom) ?? 0) + 1);
      }
    }
    const noms = [...total]
      .sort((a, b) => b[1] - a[1])
      .map(([nom, n]) => (n === offres.length ? nom : `${nom} (${n}/${offres.length} films)`));
    const reste = noms.length - max;
    return noms.slice(0, max).join(", ") + (reste > 0 ? ` et ${reste} autre${reste > 1 ? "s" : ""}` : "");
  };
  const streaming = lister(Infinity, "flatrate", "free", "ads");
  const achat = lister(3, "rent", "buy");
  const texte = [streaming, achat && `location ou achat : ${achat}`].filter(Boolean).join(" ; ");
  const lien = offres.find((o) => o?.link)?.link;
  const source = lien ? `[JustWatch via TMDB](${lien})` : "JustWatch via TMDB";
  return `- Où regarder : ${texte || "aucune plateforme en France"} (${source}, ${date})`;
}

export function poserLigne(texte, ligne) {
  const ancienne = /^- Où regarder :.*$/m;
  if (ancienne.test(texte)) return texte.replace(ancienne, () => ligne);
  const finDeLigne = texte.includes("\r\n") ? "\r\n" : "\n";
  return texte.replace(/^## Infos *$/m, (titre) => titre + finDeLigne + ligne);
}

async function main() {
  try {
    process.loadEnvFile(join(import.meta.dirname, ".env"));
  } catch {}
  if (!process.env.TMDB_TOKEN) throw new Error("Jeton TMDB absent : le coller dans le fichier .env, après TMDB_TOKEN=");

  const vault = process.argv[2] ?? join(import.meta.dirname, "../Vault Cinéma");
  const fiches = globSync("Fiches/*/*.md", { cwd: vault });
  if (!fiches.length) throw new Error(`Aucune fiche trouvée dans ${vault}`);

  const date = new Date().toLocaleDateString("fr-FR");
  let faites = 0;
  for (const fiche of fiches) {
    const chemin = join(vault, fiche);
    const texte = readFileSync(chemin, "utf8");
    const infos = lireFiche(texte);
    const trouve = infos.tmdb ? { id: infos.tmdb, exact: true } : await chercher(infos);
    if (!trouve) {
      console.log(`INTROUVABLE  ${fiche}`);
      continue;
    }
    if (!trouve.exact) console.log(`À VÉRIFIER   ${fiche} → « ${trouve.nom} » (tmdb: ${trouve.id})`);

    // shortcut: pour une série, seule la série principale est cherchée (ni ses films ni ses dérivés), à revoir si ça manque.
    const ids = infos.saga ? await filmsDeLaSaga(trouve.id) : [trouve.id];
    const offres = [];
    for (const id of ids) offres.push((await tmdb(`${infos.genre}/${id}/watch/providers`)).results.FR);

    const nouveau = poserLigne(texte, creerLigne(offres, date));
    if (nouveau === texte && !texte.includes("- Où regarder :")) {
      console.log(`SANS « ## Infos »  ${fiche}`);
      continue;
    }
    writeFileSync(chemin, nouveau);
    faites++;
  }
  console.log(`${faites} fiches à jour sur ${fiches.length}.`);
}

if (import.meta.main) {
  main().catch((e) => {
    console.error(e.message);
    process.exitCode = 1;
  });
}
