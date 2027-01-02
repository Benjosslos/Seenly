// Recopie Eidorys dans le vault Obsidian : classement, réponses, nouveaux titres, programme.
// Usage : node exporter.mjs [dossier du vault]. La première fois, un code de connexion arrive par e-mail.
// Seul ce qui a changé dans l'appli depuis le dernier export (export.json) est réécrit. Les fichiers modifiés sont d'abord copiés à côté du vault.
import { copyFileSync, existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { basename, dirname, join } from "node:path";
import { createInterface } from "node:readline/promises";
import { creerLigne, lireTitre } from "./ou-regarder.mjs";
import { lireOffres, tmdb } from "./plateformes.js";

const ADRESSE = "https://rdlrkoqxqfpoqkvuthhx.supabase.co";
const CLE = "sb_publishable_STPhn3dWLw2RGhkSp4iGMQ_we3W6EK5"; // publique
const TYPES = { Films: "Film", Séries: "Série", Animés: "Animé", "Dessins animés": "Dessin animé" };
const PAS_FINI = "Pas fini, je continue";
// Réponse à « Tu le reverrais ? » → champs statut et a_revoir de la fiche.
const STATUTS = {
  "Terminé, je le reverrais": ["terminé", "oui"],
  "Terminé, une fois suffit": ["terminé", "non"],
  [PAS_FINI]: ["en cours"],
  "À jour, j'attends la suite": ["à jour, attend la suite"],
  Abandonné: ["abandonné"],
};
const PROGRAMME = "Recommandations/Programme de visionnage.md";
const nomSeul = (titre) => titre.replace(/ *\(.*\)/, "");
const uneLigne = (texte) => texte.replace(/\s*\n\s*/g, " ").trim();

// --- Fiches ---

/** Change un champ de l'en-tête, l'ajoute s'il manque, le retire si la valeur est vide. */
function champ(texte, nom, valeur) {
  const ligne = new RegExp(`^${nom}:.*\\n`, "m");
  const nouvelle = valeur === undefined ? "" : `${nom}: ${valeur}\n`;
  return ligne.test(texte) ? texte.replace(ligne, () => nouvelle) : texte.replace(/^tags:/m, (tags) => nouvelle + tags);
}
/** Remplace le contenu d'une partie « ## titre », ajoutée à la fin si elle manque. */
function partie(texte, titre, changer) {
  const debut = `\n## ${titre}\n`;
  if (!texte.includes(debut)) return `${texte.trimEnd()}\n${debut}${changer("")}\n`;
  const i = texte.indexOf(debut) + debut.length;
  const fin = (texte.indexOf("\n## ", i) + 1 || texte.length + 1) - 1;
  return `${texte.slice(0, i)}${changer(texte.slice(i, fin).trim())}\n${texte.slice(fin)}`;
}
const puces = (liste) => (liste.length ? (liste.join() === "Rien" ? "Rien." : liste.map((x) => `- ${x}`).join("\n")) : "Pas précisé.");
const sansRien = (liste) => JSON.stringify(liste.filter((x) => x !== "Rien")).replaceAll('","', '", "');

/** Reporte dans une fiche les réponses qui ont changé entre `avant` et `apres`. */
export function reporter(texte, avant, apres) {
  const change = (nom) => JSON.stringify(avant?.[nom]) !== JSON.stringify(apres[nom]);
  if (change("forts")) texte = partie(champ(texte, "points_forts", sansRien(apres.forts)), "Ce que j'ai aimé", () => puces(apres.forts));
  if (change("faibles")) texte = partie(champ(texte, "points_faibles", sansRien(apres.faibles)), "Ce qui m'a moins plu", () => puces(apres.faibles));
  if (change("ou_en")) texte = champ(texte, "saisons_vues", JSON.stringify(apres.ou_en));
  if (change("revoir") && STATUTS[apres.revoir]) {
    const [statut, revoir] = STATUTS[apres.revoir];
    texte = champ(champ(texte, "statut", statut), "a_revoir", revoir);
  }
  const lignes = [["ou_en", "Où j'en suis"], ["revoir", "Mon avis"], ["note", "Ma note"]].filter(([nom]) => change(nom));
  if (!lignes.length) return texte;
  return partie(texte, "Mon appréciation", (ancien) => {
    let reste = ancien.split("\n").filter((l) => !lignes.some(([, debut]) => l.startsWith(`${debut} :`)));
    if (change("revoir")) reste = reste.map((l) => l.replace(/ ?À revoir : [^.]*\.?/, ""));
    return [...lignes.filter(([nom]) => apres[nom]).map(([nom, debut]) => `${debut} : ${uneLigne(apres[nom])}`), ...reste].filter(Boolean).join("\n");
  });
}

/** Fiche d'un titre ajouté dans l'appli : { nom, genres, texte }. Sans numéro TMDB, elle reste à compléter. */
async function creerFiche({ type, titre, suite_etat, suite_texte, plateformes: p }) {
  const annee = titre.match(/\(((?:19|20)\d\d)\)/)?.[1];
  const saga = p?.genre !== "tv" && titre.includes("(") && !annee;
  const f = p?.tmdb ? await tmdb(`${p.genre}/${p.tmdb}`, { append_to_response: "credits" }) : null;
  const an = (f?.release_date ?? f?.first_air_date ?? annee ?? "").slice(0, 4);
  const auteurs = f ? (f.created_by ?? f.credits.crew.filter((c) => c.job === "Director")).slice(0, 2).map((x) => x.name) : [];
  const genres = f ? f.genres.map((g) => g.name).filter((g) => g !== "Animation").slice(0, 3) : [];
  const acteurs = f ? f.credits.cast.slice(0, 4).map((x) => x.name) : [];
  const infos = [
    f && creerLigne((await lireOffres(p.genre, p.tmdb, saga)).offres, new Date().toLocaleDateString("fr-FR")),
    acteurs.length && `- Avec ${acteurs.join(", ")}`,
    suite_etat && `- Suite : ${suite_etat === "attente" ? "⏳" : "✅"} ${uneLigne(suite_texte) || (suite_etat === "attente" ? "Suite attendue" : "Terminé")}`,
  ].filter(Boolean);
  const texte = `---
titre: ${JSON.stringify(titre)}
type: ${TYPES[type]}
format: ${p?.genre === "tv" || type === "Séries" ? "série" : saga ? "saga" : "film"}
annee: ${an}
realisateur: ${JSON.stringify(auteurs.join(", "))}
genres: ${sansRien(genres)}
${f ? `tmdb: ${p.tmdb}\n` : ""}tags: [${TYPES[type].toLowerCase().replace(" ", "-")}]
---

# ${titre}

Index : [[${type}]]

## Infos
${infos.join("\n")}

## Synopsis
${f?.overview ? `${uneLigne(f.overview)} (Source : TMDB)` : "À compléter."}

## Mon appréciation

## Ce que j'ai aimé

## Ce qui m'a moins plu
`;
  const nom = nomSeul(titre).replace(/[\\/:*?"<>|#^[\]]/g, " ").replace(/\s+/g, " ").trim() || "Sans titre";
  return { nom: an ? `${nom} (${an})` : nom, genres, texte };
}

// --- Index et programme ---

/** Remet le tableau d'un index dans l'ordre de l'appli. `ordre` : { fiche, titre, genres }. Les lignes inconnues de l'appli restent à la fin. */
export function classer(index, ordre) {
  const lignes = index.split("\n");
  const debut = lignes.findIndex((l) => l.startsWith("|:")) + 1;
  if (!debut) throw new Error("Tableau du classement introuvable dans un index de Vus/.");
  let fin = debut;
  while (lignes[fin]?.startsWith("|")) fin++;
  const anciennes = new Map(lignes.slice(debut, fin).map((l) => [l.match(/\[\[([^\]|\\]+)/)[1], l.slice(l.indexOf("| [["))]));
  const nouvelles = ordre.map((o) => anciennes.get(o.fiche) ?? `| [[${o.fiche}\\|${o.titre.replace(/[[\]|]/g, "")}]] | ${(o.genres ?? []).join(", ")} |`);
  for (const [fiche, ligne] of anciennes) if (!ordre.some((o) => o.fiche === fiche)) nouvelles.push(ligne);
  lignes.splice(debut, fin - debut, ...nouvelles.map((l, i) => `| ${["🥇 ", "🥈 ", "🥉 "][i] ?? ""}${i + 1} ${l}`));
  return lignes.join("\n");
}

const MOIS = ["Janvier", "Février", "Mars", "Avril", "Mai", "Juin", "Juillet", "Août", "Septembre", "Octobre", "Novembre", "Décembre"];
const COMMENCES = "Commencés, pas finis";
const PLUS_TARD = "Plus tard";
/** Réécrit les mois de la note, en gardant les précisions écrites à la main. `titres` : { titre, fiche, ou_en, quand }, quand = « 2027-01-01 », COMMENCES ou PLUS_TARD. */
export function programmer(note, titres) {
  const [tete, ...parties] = note.split(/^(?=## )/m);
  const aNous = (p) => [...MOIS, COMMENCES, PLUS_TARD].some((nom) => p.slice(3).startsWith(nom));
  const anciennes = parties.filter(aNous);
  const lignes = anciennes.flatMap((p) => p.split("\n").filter((l) => /^- \[.\] /.test(l)));
  const ligne = ({ titre, fiche, ou_en }) =>
    lignes.find((l) => (fiche && l.includes(`[[${fiche}|`)) || l.includes(`**${titre}**`)) ??
    `- [ ] ${fiche ? `[[${fiche}|${nomSeul(titre)}]]` : `**${titre}**`}${ou_en ? ` : ${uneLigne(ou_en)}` : ""}`;
  const entete = (quand) => {
    const [annee, mois] = quand.split("-");
    if (!mois) return `## ${quand}`;
    const nom = MOIS[mois - 1];
    const theme = anciennes.map((p) => p.match(/^## (\p{L}+)(?: (\d{4}))?(.*)$/mu)).find((m) => m?.[1] === nom && (m[2] ?? annee) === annee)?.[3];
    return `## ${nom} ${annee}${theme ?? ""}`;
  };
  const quands = [...new Set(titres.map((t) => t.quand))].sort((a, b) => [COMMENCES, PLUS_TARD].indexOf(a) - [COMMENCES, PLUS_TARD].indexOf(b) || a.localeCompare(b));
  return [
    tete.replace(/^(# .*?) \(.*\)$/m, "$1").replace(/^Un titre déjà vu dans la liste \?.*$/m, "Ce programme se modifie dans Eidorys. Cette note est mise à jour par l'export."),
    ...quands.map((q) => `${entete(q)}\n${titres.filter((t) => t.quand === q).map(ligne).join("\n")}\n\n`),
    ...parties.filter((p) => !aNous(p)),
  ].join("");
}

// --- Export ---

/** `donnees` : { oeuvres, avis, envies } du membre. `etat` : dernier export, « Films/Titre » → { fiche, réponses }. Renvoie le nouvel état. */
export async function exporter(vault, donnees, etat) {
  const oeuvres = new Map(donnees.oeuvres.map((o) => [o.id, o]));
  const avis = new Map(donnees.avis.map((a) => [a.oeuvre, a]));
  const cle = (o) => `${o.type}/${o.titre}`;
  const miens = new Set(donnees.avis.map((a) => cle(oeuvres.get(a.oeuvre))));
  const connus = Object.keys(etat);
  if (!miens.size || connus.filter((c) => miens.has(c)).length < connus.length / 2) throw new Error("Ce compte n'a pas les titres du vault. Rien n'est modifié. Mauvais compte ? Supprime .session.json et relance.");

  const nouvelEtat = { ...etat };
  const fichiers = new Map(); // chemin → nouveau texte
  const lire = (chemin) => fichiers.get(chemin) ?? readFileSync(join(vault, chemin), "utf8").replaceAll("\r\n", "\n");
  const cheminFiche = (type, nom) => `Fiches/${type}/${nom}.md`;
  const ajoutes = [], modifies = [];

  for (const type of Object.keys(TYPES)) {
    const ordre = donnees.avis.filter((a) => oeuvres.get(a.oeuvre).type === type && a.place !== null).sort((a, b) => a.place - b.place);
    const rangs = [];
    for (const a of ordre) {
      const o = oeuvres.get(a.oeuvre);
      const { forts, faibles, revoir, ou_en, note } = a;
      const apres = { forts, faibles, revoir, ou_en, note };
      let avant = etat[cle(o)];
      let genres;
      if (avant && !existsSync(join(vault, cheminFiche(type, avant.fiche)))) throw new Error(`Fiche introuvable : ${cheminFiche(type, avant.fiche)}. Renommée ? Corrige son nom dans export.json.`);
      if (!avant) {
        const prises = new Set(Object.entries(nouvelEtat).filter(([c]) => c.startsWith(`${type}/`)).map(([, e]) => e.fiche));
        const noms = readdirSync(join(vault, "Fiches", type)).filter((f) => f.endsWith(".md")).map((f) => f.slice(0, -3));
        let fiche = noms.find((nom) => !prises.has(nom) && lireTitre(lire(cheminFiche(type, nom))) === o.titre); // fiche écrite à la main, ou export interrompu
        if (!fiche) {
          const nouvelle = await creerFiche(o);
          genres = nouvelle.genres;
          fiche = nouvelle.nom;
          for (let n = 2; noms.includes(fiche) || prises.has(fiche); n++) fiche = `${nouvelle.nom} ${n}`; // jamais par-dessus une autre fiche
          fichiers.set(cheminFiche(type, fiche), nouvelle.texte);
          ajoutes.push(o.titre);
        }
        avant = { fiche };
      }
      const chemin = cheminFiche(type, avant.fiche);
      const texte = lire(chemin);
      const nouveau = reporter(texte, avant, apres);
      if (nouveau !== texte) {
        fichiers.set(chemin, nouveau);
        if (!ajoutes.includes(o.titre)) modifies.push(o.titre);
      }
      nouvelEtat[cle(o)] = { fiche: avant.fiche, ...apres };
      rangs.push({ fiche: avant.fiche, titre: o.titre, genres });
    }
    fichiers.set(`Vus/${type}.md`, classer(lire(`Vus/${type}.md`), rangs));
  }

  const auProgramme = donnees.envies.filter((e) => !e.refus);
  const prevus = new Set(auProgramme.map((e) => e.oeuvre));
  const titres = [
    ...auProgramme.map((e) => [e.oeuvre, e.mois ?? PLUS_TARD]),
    ...donnees.avis.filter((a) => a.revoir === PAS_FINI && !prevus.has(a.oeuvre)).map((a) => [a.oeuvre, COMMENCES]),
  ].map(([id, quand]) => ({ titre: oeuvres.get(id).titre, fiche: nouvelEtat[cle(oeuvres.get(id))]?.fiche, ou_en: avis.get(id)?.ou_en, quand }));
  fichiers.set(PROGRAMME, programmer(lire(PROGRAMME), titres));

  // Tout est prêt : copier les anciens fichiers, puis écrire.
  const aEcrire = [...fichiers].filter(([chemin, texte]) => !existsSync(join(vault, chemin)) || readFileSync(join(vault, chemin), "utf8").replaceAll("\r\n", "\n") !== texte);
  const sauvegarde = join(vault, "..", `${basename(vault)} - sauvegardes`, new Date().toLocaleString("sv-SE").replaceAll(":", "-"));
  for (const [chemin] of aEcrire) {
    if (!existsSync(join(vault, chemin))) continue;
    mkdirSync(dirname(join(sauvegarde, chemin)), { recursive: true });
    copyFileSync(join(vault, chemin), join(sauvegarde, chemin));
  }
  for (const [chemin, texte] of aEcrire) writeFileSync(join(vault, chemin), texte);

  const resume = (nom, liste) => liste.length && console.log(`${nom} (${liste.length}) : ${liste.join(", ")}`);
  resume("Nouvelles fiches", ajoutes);
  resume("Fiches modifiées", modifies);
  resume("Dans ta file d'attente, à classer pour avoir une fiche", donnees.avis.filter((a) => a.place === null).map((a) => oeuvres.get(a.oeuvre).titre));
  console.log(aEcrire.length ? `${aEcrire.length} fichiers écrits. Anciennes versions : ${sauvegarde}` : "Rien de nouveau : le vault est déjà à jour.");
  return nouvelEtat;
}

// --- Connexion et lecture de la base ---

const SESSION = join(import.meta.dirname, ".session.json"); // privé : ouvre le compte, comme une appli déjà connectée
async function auth(chemin, corps) {
  const r = await fetch(`${ADRESSE}/auth/v1/${chemin}`, { method: "POST", headers: { apikey: CLE, "Content-Type": "application/json" }, body: JSON.stringify(corps) });
  if (r.status >= 500) throw new Error("Supabase ne répond pas. Réessaie plus tard.");
  return r.ok ? r.json() : null;
}
async function connecter() {
  let session = existsSync(SESSION) && (await auth("token?grant_type=refresh_token", { refresh_token: JSON.parse(readFileSync(SESSION, "utf8")).refresh_token }));
  if (!session) {
    const saisie = createInterface({ input: process.stdin, output: process.stdout });
    const email = (await saisie.question("Ton adresse e-mail Eidorys : ")).trim();
    if (!(await auth("otp", { email, create_user: false }))) throw new Error("Code pas envoyé. Vérifie l'adresse, ou attends une minute.");
    const token = (await saisie.question("Le code reçu par e-mail : ")).replace(/\D/g, "");
    saisie.close();
    session = await auth("verify", { type: "email", email, token });
    if (!session) throw new Error("Code faux ou expiré. Relance la commande.");
  }
  writeFileSync(SESSION, JSON.stringify({ refresh_token: session.refresh_token }), { mode: 0o600 });
  return session;
}

async function main() {
  try {
    process.loadEnvFile(join(import.meta.dirname, ".env"));
  } catch {}
  const vault = process.argv[2] ?? join(import.meta.dirname, "../Vault Cinéma");
  const ETAT = join(import.meta.dirname, "export.json");
  if (!existsSync(ETAT)) throw new Error("export.json manque : sans lui, l'export réécrirait toutes les fiches. Rien n'est modifié.");
  const etat = JSON.parse(readFileSync(ETAT, "utf8"));
  const { access_token, user } = await connecter();
  const lire = async (chemin) => {
    const r = await fetch(`${ADRESSE}/rest/v1/${chemin}`, { headers: { apikey: CLE, Authorization: `Bearer ${access_token}` } });
    if (!r.ok) throw new Error(`La base a répondu ${r.status}. Rien n'est modifié.`);
    return r.json();
  };
  const [oeuvres, avis, envies] = await Promise.all([lire("oeuvres?select=*,plateformes(genre,tmdb)"), lire(`avis?membre=eq.${user.id}`), lire(`envies?membre=eq.${user.id}`)]);
  writeFileSync(ETAT, JSON.stringify(await exporter(vault, { oeuvres, avis, envies }, etat), null, 1));
}

if (import.meta.main) {
  main().catch((e) => {
    console.error(e.message);
    process.exitCode = 1;
  });
}
