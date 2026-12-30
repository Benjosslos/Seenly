// Prépare import.sql à partir de donnees.json (et des fiches du vault pour les titres sans questionnaire).
// Usage : node importer.mjs <pseudo>, puis coller import.sql dans Supabase → SQL Editor.
// À lancer quand un seul compte existe : c'est lui qui reçoit les données. Relançable : ce qui existe déjà n'est pas modifié.
import assert from "node:assert/strict";
import { readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";

const pseudo = process.argv[2];
assert(pseudo, "Usage : node importer.mjs <pseudo>");
const lire = (...chemin) => readFileSync(join(import.meta.dirname, ...chemin), "utf8");
const d = JSON.parse(lire("donnees.json"));
const VAULT = "../Vault Cinéma";

// Titres placés avant la page de classement : leurs réponses ne sont que dans la fiche.
function depuisLaFiche(type, titre, suite) {
  const liens = [...lire(VAULT, "Vus", `${type}.md`).matchAll(/\[\[([^\]|\\]+)\\?\|([^\]]+)\]\]/g)];
  const lien = liens.find((l) => l[2] === titre) ?? liens.find((l) => l[2].startsWith(titre));
  assert(lien, `Fiche introuvable pour ${titre}`);
  const fiche = lire(VAULT, "Fiches", type, `${lien[1]}.md`);
  const champ = (nom) => fiche.match(new RegExp(`^${nom}: *(.*)$`, "m"))?.[1].trim() ?? "";
  const liste = (nom) => champ(nom).replace(/^\[|\]$/g, "").split(/, */).map((x) => x.replace(/^"|"$/g, "")).filter(Boolean);
  let revoir = ""; // réponse pas claire dans la fiche : l'appli posera la question
  if (suite.etat === "fini") revoir = { oui: "Terminé, je le reverrais", non: "Terminé, une fois suffit" }[champ("a_revoir")] ?? "";
  else if (d.where[titre]?.startsWith("a jour")) revoir = "À jour, j'attends la suite";
  return { forts: liste("points_forts"), faibles: liste("points_faibles"), revoir, note: "" };
}

const lignes = Object.entries(d.ranks).flatMap(([type, titres]) =>
  titres.map((titre, i) => {
    const suite = d.q[titre]?.suite ?? d.suite[titre];
    const reponse = d.answers[titre] ?? depuisLaFiche(type, titre, suite);
    return {
      type, titre, place: i + 1,
      suite_etat: suite.etat, suite_texte: suite.texte,
      choix_forts: d.q[titre]?.forts ?? [], choix_faibles: d.q[titre]?.faibles ?? [],
      ...reponse, ou_en: d.where[titre] ?? "",
    };
  }),
);

const enAttente = Object.values(d.pending).flat();
assert.equal(enAttente.length, 0, `Titres en file d'attente non pris en charge : ${enAttente}`);
const json = JSON.stringify(lignes);
assert(!json.includes("$donnees$") && !pseudo.includes("$donnees$"));

writeFileSync(join(import.meta.dirname, "import.sql"), `do $import$
declare moi uuid;
begin
  select id into strict moi from auth.users; -- s'arrête s'il n'y a aucun compte ou s'il y en a plusieurs
  insert into public.membres (id, pseudo) values (moi, $donnees$${pseudo}$donnees$) on conflict (id) do nothing;

  create temp table source on commit drop as
  select * from jsonb_to_recordset($donnees$${json}$donnees$::jsonb) as x (
    type text, titre text, place int, suite_etat text, suite_texte text, choix_forts text[], choix_faibles text[],
    forts text[], faibles text[], revoir text, note text, ou_en text);

  insert into public.oeuvres (type, titre, suite_etat, suite_texte, forts, faibles, ajoute_par)
  select type, titre, suite_etat, suite_texte, choix_forts, choix_faibles, moi from source on conflict do nothing;

  insert into public.avis (membre, oeuvre, place, forts, faibles, revoir, ou_en, note)
  select moi, o.id, s.place, s.forts, s.faibles, s.revoir, s.ou_en, s.note
  from source s join public.oeuvres o on o.type = s.type and lower(o.titre) = lower(s.titre)
  on conflict do nothing;
end $import$;

select o.type, count(*) as titres, count(*) filter (where a.revoir = '') as a_completer
from public.avis a join public.oeuvres o on o.id = a.oeuvre group by o.type order by o.type;
`);
console.log(`import.sql prêt : ${lignes.length} titres, dont ${lignes.filter((l) => !l.revoir).length} à compléter dans l'appli :`);
console.log(lignes.filter((l) => !l.revoir).map((l) => l.titre).join(", "));
