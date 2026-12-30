// Ajoute ou met à jour la ligne « Où regarder » (France) dans chaque fiche du vault.
// Usage : node ou-regarder.mjs [dossier du vault]
// Mauvais titre trouvé ? Ajouter « tmdb: <numéro> » dans l'en-tête de la fiche.
import { globSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { chercher, lireOffres, resumer } from "./plateformes.js";

const champDe = (texte) => (nom) => texte.match(new RegExp(`^${nom}: *(.*)$`, "m"))?.[1].trim().replace(/^"(.*)"$/, "$1");
export const lireTitre = (texte) => champDe(texte)("titre");

export function lireFiche(texte) {
  const champ = champDe(texte);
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

/** `offres` : la partie France de TMDB pour chaque film (undefined si rien n'est disponible). */
export function creerLigne(offres, date) {
  const { streaming, achat, lien } = resumer(offres);
  const reste = achat.length - 3;
  const boutiques = achat.slice(0, 3).join(", ") + (reste > 0 ? ` et ${reste} autre${reste > 1 ? "s" : ""}` : "");
  const texte = [streaming.join(", "), achat.length && `location ou achat : ${boutiques}`].filter(Boolean).join(" ; ");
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
    const trouve = infos.tmdb ? { id: infos.tmdb, exact: true } : await chercher([infos.genre], infos.titre, infos);
    if (!trouve) {
      console.log(`INTROUVABLE  ${fiche}`);
      continue;
    }
    if (!trouve.exact) console.log(`À VÉRIFIER   ${fiche} → « ${trouve.nom} » (tmdb: ${trouve.id})`);

    // shortcut: pour une série, seule la série principale est cherchée (ni ses films ni ses dérivés), à revoir si ça manque.
    const { offres } = await lireOffres(infos.genre, trouve.id, infos.saga);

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
