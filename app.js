// Adresse et clé publiques : la protection vient des règles d'accès de base.sql.
const ADRESSE = "https://rdlrkoqxqfpoqkvuthhx.supabase.co";
const CLE = "sb_publishable_STPhn3dWLw2RGhkSp4iGMQ_we3W6EK5";

const TYPES = ["Films", "Séries", "Animés", "Dessins animés"];
const A_JOUR = "À jour, j'attends la suite";
const PAS_FINI = "Pas fini, je continue";
const REVOIR = ["Terminé, je le reverrais", "Terminé, une fois suffit", PAS_FINI, "Abandonné"];
// Choix proposés quand un titre n'a pas les siens.
const FORTS = ["Histoire et univers", "Personnages", "Animation et visuel", "Émotion ou musique", "Intrigue et suspense", "Ambiance et réalisation", "Humour", "Combats et action"];
const FAIBLES = ["Longueurs ou remplissage", "Rythme", "Scénario trop prévisible", "Personnages", "Animation ou visuel", "Fin", "Saisons de trop", "Rien"];

const $ = (id) => document.getElementById(id);
const info = (texte) => ($("info").textContent = texte);
function el(balise, proprietes = {}, ...enfants) {
  const e = document.createElement(balise);
  for (const [nom, valeur] of Object.entries(proprietes)) nom in e ? (e[nom] = valeur) : e.setAttribute(nom, valeur);
  e.append(...enfants);
  return e;
}
let minuterie;
function dire(texte, reste = false) {
  $("etat").textContent = texte;
  clearTimeout(minuterie);
  if (!reste) minuterie = setTimeout(() => ($("etat").textContent = ""), 2500);
}
const ECHEC = "Pas enregistré. Vérifie ta connexion et réessaie.";
const lire = ({ data, error }) => {
  if (error) throw error;
  return data;
};

const lienPerime = location.hash.includes("error_code="); // à lire avant que Supabase ne nettoie l'adresse
const INVITATION = new URLSearchParams(location.search).get("invitation"); // mot secret, vérifié par invitation.sql
const base = window.supabase?.createClient(ADRESSE, CLE);

let moi; // identifiant du membre connecté, null si personne
const oeuvres = new Map(); // id → œuvre du catalogue commun
const avis = new Map(); // id de l'œuvre → mon avis
let onglet = TYPES[0];

const parPlace = (a, b) => a.place - b.place || a.oeuvre - b.oeuvre;
const mesAvis = (type) => [...avis.values()].filter((a) => oeuvres.get(a.oeuvre).type === type);
const classes = (type) => mesAvis(type).filter((a) => a.place !== null).sort(parPlace);
const enAttente = (type) => mesAvis(type).filter((a) => a.place === null);

// shortcut: Supabase renvoie 1000 lignes au plus par demande ; charger par pages si le catalogue s'en approche.
async function charger() {
  const [catalogue, miens] = await Promise.all([
    base.from("oeuvres").select().then(lire),
    base.from("avis").select().eq("membre", moi).then(lire),
  ]);
  if (aRanger.size || envoiEnCours) return; // un déplacement a eu lieu entre-temps : ne pas l'écraser
  oeuvres.clear();
  avis.clear();
  for (const o of catalogue) oeuvres.set(o.id, o);
  for (const a of miens) avis.set(a.oeuvre, a);
}

// --- Classement ---

const aRanger = new Set(); // catégories dont l'ordre reste à enregistrer
let envoiEnCours = false;
function ranger(type, ids) {
  ids.forEach((id, i) => (avis.get(id).place = i + 1));
  aRanger.add(type);
  afficher();
  envoyerOrdre();
}
async function envoyerOrdre() {
  if (envoiEnCours || !aRanger.size) return;
  envoiEnCours = true;
  let type;
  try {
    dire("Enregistrement…", true);
    while (aRanger.size) {
      [type] = aRanger;
      aRanger.delete(type);
      lire(await base.rpc("classer", { p_oeuvres: classes(type).map((a) => a.oeuvre) }));
    }
    dire("Enregistré ✓");
  } catch (e) {
    console.error(e);
    aRanger.add(type);
    dire("Ordre pas enregistré. Nouvel essai au retour du réseau.", true);
  }
  envoiEnCours = false;
}

const texteSuite = (o) => o.suite_etat && (o.suite_etat === "attente" ? "⏳ " : "✅ ") + (o.suite_texte || (o.suite_etat === "attente" ? "Suite attendue" : "Terminé"));

function ligne(a, i, ids) {
  const o = oeuvres.get(a.oeuvre);
  const classe = a.place !== null;
  const nom = el("button", { className: "nom", "aria-expanded": o.id === ouverte, onclick: () => basculer(o.id) }, o.titre);
  if (o.suite_etat) nom.append(el("small", {}, texteSuite(o)));
  if (a.ou_en) nom.append(el("small", {}, "Où tu en es : " + a.ou_en));
  const li = el("li", { className: "oeuvre" }, el("span", { className: "poignee", "aria-hidden": "true" }, "☰"));
  li.dataset.id = o.id;
  if (classe) {
    const bouger = (vers) => () => ranger(o.type, ids.with(i, ids[vers]).with(vers, o.id));
    li.append(
      el("span", { className: "rang" }, ["🥇", "🥈", "🥉"][i] ?? String(i + 1)),
      nom,
      el("button", { "aria-label": `Modifier mon avis sur ${o.titre}`, onclick: () => modifier(o.id) }, "✎"),
      el("button", { "aria-label": `Monter ${o.titre}`, disabled: i === 0, onclick: bouger(i - 1) }, "↑"),
      el("button", { "aria-label": `Descendre ${o.titre}`, disabled: i === ids.length - 1, onclick: bouger(i + 1) }, "↓"),
    );
  } else {
    const place = el("select", { "aria-label": `Choisir la place de ${o.titre}` }, new Option("Choisir sa place…", ""));
    ids.forEach((id, k) => place.add(new Option(`${k + 1} (avant ${oeuvres.get(id).titre})`, k)));
    place.add(new Option(ids.length ? `${ids.length + 1} (en dernier)` : "1", ids.length));
    place.onchange = () => ranger(o.type, ids.toSpliced(+place.value, 0, o.id));
    li.append(nom, place, el("button", { "aria-label": `Retirer ${o.titre}`, onclick: () => retirer(o) }, "Retirer"));
  }
  li.append(el("small", { className: "ou" }, texteOu(o.id)));
  if (o.id === ouverte) li.append(reponses(o));
  return li;
}

function afficher() {
  afficherAvis();
  $("onglets").replaceChildren(
    ...TYPES.map((t) =>
      el("button", { "aria-pressed": t === onglet, onclick: () => montrer(t, decouvrir) }, t + (enAttente(t).length ? " •" : "")),
    ),
  );
  $("vues").replaceChildren(
    ...[false, true].map((v) => el("button", { "aria-pressed": v === decouvrir, onclick: () => montrer(onglet, v) }, v ? "À découvrir" : "Mon classement")),
  );
  $("liste").hidden = decouvrir;
  $("decouvrir").hidden = !decouvrir;
  if (decouvrir) afficherConseils();
  $("titre").placeholder = $("titre").ariaLabel = `Ajouter un titre (${onglet})`;
  $("connus").replaceChildren(...[...oeuvres.values()].filter((o) => o.type === onglet && !avis.has(o.id)).map((o) => el("option", { value: o.titre })));
  const liste = classes(onglet);
  const file = enAttente(onglet);
  const ids = liste.map((a) => a.oeuvre);
  $("categorie").textContent = `${onglet} (${liste.length})`;
  $("vide").hidden = liste.length + file.length > 0;
  $("aide").hidden = !liste.length;
  $("attente").hidden = !file.length;
  $("file").replaceChildren(...file.map((a, i) => ligne(a, i, ids)));
  $("classement").replaceChildren(...liste.map((a, i) => ligne(a, i, ids)));
}

// --- Où regarder : plateformes en France, remplies par la fonction serveur plateformes.js ---

const plateformes = new Map(); // id de l'œuvre → ligne de la table plateformes
const SEMAINE = 7 * 24 * 3600 * 1000;
async function chargerPlateformes() {
  try {
    for (const p of lire(await base.from("plateformes").select())) plateformes.set(p.oeuvre, p);
    poserPlateformes();
    const aChercher = [...avis.keys()].filter((id) => !(Date.parse(plateformes.get(id)?.maj) > Date.now() - SEMAINE));
    for (let i = 0; i < aChercher.length; i += 15) {
      for (const p of lire(await base.functions.invoke("plateformes", { body: { oeuvres: aChercher.slice(i, i + 15) } }))) plateformes.set(p.oeuvre, p);
      poserPlateformes();
    }
  } catch (e) {
    console.error(e); // le classement marche sans elles
  }
}
// Sans tout réafficher : un glisser ou une saisie peut être en cours.
function poserPlateformes() {
  for (const li of document.querySelectorAll(".oeuvre")) li.querySelector(".ou").textContent = texteOu(+li.dataset.id);
  if (ouverte !== null) $("reponses")?.replaceWith(reponses(oeuvres.get(ouverte)));
}
const texteOu = (id) => (plateformes.get(id)?.nom ? resumeOu(plateformes.get(id)) : "");
function resumeOu(p) {
  const reste = p.streaming.length - 3;
  if (p.streaming.length) return "📺 " + p.streaming.slice(0, 3).join(", ") + (reste > 0 ? ` et ${reste} autre${reste > 1 ? "s" : ""}` : "");
  return p.achat.length ? "📺 Seulement en location ou achat" : "📺 Aucune plateforme en France";
}
function detailOu(o) {
  const p = plateformes.get(o.id);
  if (!p || (p.tmdb && !p.nom)) return []; // pas encore cherché
  const titre = el("h3", {}, "Où regarder en France");
  if (!p.tmdb) return [el("article", {}, titre, el("p", {}, "Titre introuvable. Vérifie son orthographe, ou retire-le et ajoute-le avec son année, par exemple « Dune (1984) »."))];
  return [
    el("article", {}, titre,
      el("dl", {},
        el("dt", {}, "En streaming"), el("dd", {}, p.streaming.join(", ") || "Aucune plateforme"),
        el("dt", {}, "Location, achat"), el("dd", {}, p.achat.join(", ") || "Aucune boutique")),
      el("p", {}, `Pour « ${p.nom} », le ${new Date(p.maj).toLocaleDateString("fr-FR")}, d'après JustWatch via TMDB. `,
        ...(p.lien ? [el("a", { href: p.lien, target: "_blank", rel: "noopener" }, "Voir les offres")] : [])),
    ),
  ];
}

// --- Réponses de tous les membres sous un titre ---

let ouverte = null; // œuvre dont les réponses sont affichées
let autres; // avis des autres membres sur elle, ou message en attendant
async function basculer(id) {
  ouverte = ouverte === id ? null : id;
  autres = "Chargement…";
  afficher();
  document.querySelector(`[data-id="${id}"] .nom`).focus(); // l'affichage vient de recréer ce bouton
  if (ouverte === null) return;
  let recu;
  try {
    recu = lire(await base.from("avis").select("*, membres(pseudo)").eq("oeuvre", id).neq("membre", moi).order("place"));
  } catch (e) {
    console.error(e);
    recu = "Réponses pas chargées. Vérifie ta connexion, puis referme et rouvre ce titre.";
  }
  if (ouverte !== id) return; // un autre titre a été ouvert entre-temps
  autres = recu;
  $("reponses")?.replaceWith(reponses(oeuvres.get(id)));
}
function reponses(o) {
  const carte = (a, qui) => {
    const lignes = [
      ["Le plus plu", a.forts.join(", ")],
      ["Le moins plu", a.faibles.join(", ")],
      ["À revoir ?", a.revoir],
      ["En est à", a.ou_en],
      ["Commentaire", a.note],
    ].filter(([, texte]) => texte);
    return el("article", {},
      el("h3", {}, qui, el("small", {}, a.place === null ? "En file d'attente" : `N° ${a.place} en ${o.type.toLowerCase()}`)),
      lignes.length ? el("dl", {}, ...lignes.flatMap(([question, texte]) => [el("dt", {}, question), el("dd", {}, texte)])) : el("p", {}, "Pas encore de réponse."),
    );
  };
  return el("section", { id: "reponses", "aria-label": `Réponses sur ${o.titre}` },
    ...detailOu(o),
    ...(avis.has(o.id) ? [carte(avis.get(o.id), "Toi")] : []),
    ...(typeof autres === "string" ? [el("p", {}, autres)]
      : autres.length ? autres.map((a) => carte(a, a.membres.pseudo))
      : [el("p", {}, "Personne d'autre n'a encore ce titre dans sa liste.")]),
  );
}

// --- À découvrir : titres aimés par les amis, puis conseils de la fonction serveur ---

const RECHERCHE = "Recherche de titres pour toi…";
let decouvrir = false; // vue affichée : mon classement ou mes conseils
let amis = []; // avis classés des autres membres
const conseils = new Map(); // catégorie → conseils reçus, ou message
function montrer(type, conseil) {
  onglet = type;
  decouvrir = conseil;
  ouverte = null;
  if (conseil) chargerConseils(type);
  afficher();
}
async function chargerConseils(type) {
  const deja = conseils.get(type);
  if (deja === RECHERCHE || (Array.isArray(deja) && deja.length)) return;
  conseils.set(type, RECHERCHE);
  const pour = moi;
  const [avisAmis, recus] = await Promise.allSettled([
    charger().then(() => base.from("avis").select("*, membres(pseudo)").neq("membre", moi).not("place", "is", null)).then(lire),
    base.functions.invoke("plateformes", { body: { conseils: type } }).then(lire),
  ]);
  if (pour !== moi) return; // déconnexion entre-temps
  for (const r of [avisAmis, recus]) if (r.reason) console.error(r.reason);
  if (avisAmis.value) amis = avisAmis.value;
  conseils.set(type, recus.value ?? "Conseils pas chargés. Vérifie ta connexion, puis touche « À découvrir » pour réessayer.");
  if (decouvrir) afficher();
}
/** Titres que je n'ai pas, dans la première moitié du classement d'un ami qui ne l'a pas abandonné : [numéro, avis des amis]. */
function aimesParAmis(type) {
  const siens = amis.filter((a) => oeuvres.get(a.oeuvre)?.type === type);
  const total = {};
  for (const a of siens) total[a.membre] = (total[a.membre] ?? 0) + 1;
  const trouves = new Map();
  for (const a of siens.sort(parPlace)) {
    if (avis.has(a.oeuvre) || a.revoir === "Abandonné" || a.place > Math.ceil(total[a.membre] / 2)) continue;
    trouves.set(a.oeuvre, [...(trouves.get(a.oeuvre) ?? []), a]);
  }
  return [...trouves].sort(([, x], [, y]) => y.length - x.length || x[0].place - y[0].place);
}
const boutonVu = (type, titre, apres) =>
  el("button", {
    "aria-label": `J'ai déjà vu ${titre}`,
    onclick: () =>
      tenter(async () => {
        const message = await ajouterTitre(type, titre);
        apres?.();
        afficher();
        return message ?? `« ${titre} » est dans ta file d'attente ✓`;
      }),
  }, "Déjà vu");
function afficherConseils() {
  const type = onglet;
  const desAmis = aimesParAmis(type);
  const listeAmis = desAmis.map(([id, leurs]) => {
    const o = oeuvres.get(id);
    const li = el("li", { className: "oeuvre" },
      el("button", { className: "nom", "aria-expanded": id === ouverte, onclick: () => basculer(id) }, o.titre,
        el("small", {}, "Aimé par " + leurs.map((a) => `${a.membres.pseudo} (n° ${a.place})`).join(", "))),
      boutonVu(type, o.titre),
      el("small", { className: "ou" }, texteOu(id)));
    li.dataset.id = id;
    if (id === ouverte) li.append(reponses(o));
    return li;
  });

  const recus = conseils.get(type);
  const pris = new Set([...avis.keys(), ...desAmis.map(([id]) => id)].map((id) => plateformes.get(id)).map((p) => p?.tmdb && `${p.genre}/${p.tmdb}`));
  const cartes = !Array.isArray(recus) ? [] : recus.filter((c) => !pris.has(c.tmdb)).map((c) =>
    el("li", { className: "conseil" },
      c.affiche ? el("img", { alt: "", loading: "lazy", referrerPolicy: "no-referrer", src: `https://image.tmdb.org/t/p/w185${c.affiche}` }) : el("span"),
      el("div", {},
        el("h3", {}, c.titre, el("small", {}, ` ${c.annee}`)),
        el("p", { className: "raison" }, c.raison),
        el("p", {}, [c.genres.join(", "), c.saga].filter(Boolean).join(". ")),
        el("p", {}, resumeOu(c)),
        ...(c.resume ? [el("details", {}, el("summary", {}, "Synopsis"), el("p", {}, c.resume))] : []),
        boutonVu(type, c.titre, () => conseils.set(type, recus.filter((x) => x !== c)))),
    ));
  const message = typeof recus === "string" ? recus : classes(type).length ? "Rien d'autre à te proposer pour l'instant." : "Classe au moins un titre de cette catégorie pour recevoir des conseils.";
  $("decouvrir").replaceChildren(
    ...(listeAmis.length ? [el("h2", {}, "Aimés par tes amis"), el("ul", {}, ...listeAmis)] : []),
    el("h2", {}, "Selon tes goûts"),
    cartes.length ? el("ul", {}, ...cartes) : el("p", {}, message),
  );
}

// --- Ajouter ou retirer un titre ---

async function tenter(action) {
  try {
    dire("Enregistrement…", true);
    dire((await action()) ?? "Enregistré ✓");
  } catch (e) {
    console.error(e);
    dire(ECHEC, true);
  }
}
$("ajout").onsubmit = (evenement) => {
  evenement.preventDefault();
  const type = onglet;
  const titre = $("titre").value.trim();
  if (!titre) return;
  tenter(async () => {
    const message = await ajouterTitre(type, titre, $("suite").value || null);
    if (!message) $("ajout").reset();
    return message;
  });
};
/** Met un titre dans ma file d'attente. Renvoie un message s'il y est déjà. */
async function ajouterTitre(type, titre, suite_etat = null) {
  await charger(); // un ami vient peut-être d'ajouter ce titre
  const connu = [...oeuvres.values()].find((o) => o.type === type && o.titre.toLowerCase() === titre.toLowerCase());
  if (connu && avis.has(connu.id)) return `« ${connu.titre} » est déjà dans ta liste.`;
  const o = connu ?? lire(await base.from("oeuvres").insert({ type, titre, suite_etat }).select().single());
  oeuvres.set(o.id, o);
  avis.set(o.id, lire(await base.from("avis").insert({ oeuvre: o.id }).select().single()));
  afficher();
  chargerPlateformes();
}
const retirer = (o) =>
  tenter(async () => {
    lire(await base.from("avis").delete().eq("membre", moi).eq("oeuvre", o.id));
    avis.delete(o.id);
    // Le titre quitte aussi le catalogue si je l'ai ajouté et que personne d'autre ne l'a : sinon la base refuse, et c'est voulu.
    const { error } = await base.from("oeuvres").delete().eq("id", o.id).eq("ajoute_par", moi);
    if (!error && o.ajoute_par === moi) oeuvres.delete(o.id);
    afficher();
    return `« ${o.titre} » retiré.`;
  });

// --- Questionnaire ---

const brouillons = new Map();
let edition = null; // œuvre dont je modifie l'avis
let affiche = null; // œuvre dont le questionnaire est à l'écran
function modifier(id) {
  edition = id;
  affiche = null;
  afficher();
  scrollTo({ top: 0, behavior: "smooth" });
}
function afficherAvis() {
  const id = edition ?? TYPES.flatMap(classes).find((a) => !a.revoir)?.oeuvre ?? null;
  $("avis").hidden = id === null;
  if (id === affiche) return; // ne pas effacer ce qui est en train d'être tapé
  affiche = id;
  if (id === null) return $("avis").replaceChildren();

  const o = oeuvres.get(id);
  const a = avis.get(id);
  if (!brouillons.has(id)) brouillons.set(id, { forts: a.forts, faibles: a.faibles, revoir: a.revoir, ou_en: a.ou_en, note: a.note });
  const b = brouillons.get(id);

  const question = (titre, choix, champ, unique, ...avant) => {
    const boutons = choix.map((c) =>
      el("button", {
        type: "button",
        onclick() {
          if (unique) b[champ] = c;
          else b[champ] = b[champ].includes(c) ? b[champ].filter((x) => x !== c) : [...b[champ], c];
          rafraichir();
        },
      }, c),
    );
    const rafraichir = () => {
      for (const x of boutons) x.setAttribute("aria-pressed", unique ? b[champ] === x.textContent : b[champ].includes(x.textContent));
      valider.disabled = !b.revoir;
      ouEn.hidden = ![A_JOUR, PAS_FINI].includes(b.revoir);
    };
    rafraichir();
    return el("fieldset", {}, el("legend", {}, titre), ...avant, el("div", { className: "choix" }, ...boutons));
  };
  const saisie = (balise, champ, titre, proprietes) =>
    el("fieldset", {}, el("legend", {}, titre), el(balise, { "aria-label": titre, value: b[champ], oninput: (e) => (b[champ] = e.target.value), ...proprietes }));
  const choix = (proposes, generaux, pris) => [...new Set([...(proposes.length ? proposes : generaux), ...pris])];

  const valider = el("button", { className: "fort", onclick: () => envoyerAvis(id, b, valider) }, "Valider mes réponses");
  const annuler = el("button", { onclick: () => fermerAvis(id) }, "Annuler");
  const ouEn = saisie("input", "ou_en", "Tu en es où ? (facultatif)", { maxLength: 200, placeholder: "ex. saison 2, épisode 5" });
  $("avis").replaceChildren(
    el("h2", {}, `${o.titre} : ton avis`),
    question("Ce qui t'a le plus plu", choix(o.forts, FORTS, b.forts), "forts"),
    question("Ce qui t'a le moins plu", choix(o.faibles, FAIBLES, b.faibles), "faibles"),
    question("Tu le reverrais ?", o.suite_etat === "fini" && b.revoir !== A_JOUR ? REVOIR : [A_JOUR, ...REVOIR], "revoir", true, ...(o.suite_etat ? [el("p", {}, texteSuite(o))] : [])),
    ouEn,
    saisie("textarea", "note", "Autre chose ? (facultatif)", { rows: 2, maxLength: 2000 }),
    el("div", { className: "actions" }, valider, ...(edition === null ? [] : [annuler])),
  );
}
function fermerAvis(id) {
  brouillons.delete(id);
  edition = affiche = null;
  afficher();
}
async function envoyerAvis(id, b, bouton) {
  bouton.disabled = true;
  const reponses = { ...b, note: b.note.trim(), ou_en: b.ou_en.trim() };
  await tenter(async () => {
    lire(await base.from("avis").update(reponses).eq("membre", moi).eq("oeuvre", id).select().single());
    Object.assign(avis.get(id), reponses);
    fermerAvis(id);
  });
  bouton.disabled = false;
}

// --- Connexion ---

// Sur iPhone, le lien de l'e-mail ouvre Safari et non l'appli installée : le code, lui, marche partout.
// L'adresse est gardée car l'appli peut se recharger pendant qu'on lit l'e-mail.
const ATTENTE = "seenly-code-attendu";
$("connexion").onsubmit = async (evenement) => {
  evenement.preventDefault();
  const bouton = evenement.submitter;
  const email = $("email").value.trim();
  bouton.disabled = true;
  info("Envoi…");
  const { error } = await base.auth.signInWithOtp({
    email,
    options: { shouldCreateUser: !!INVITATION, data: { invitation: INVITATION }, emailRedirectTo: location.origin + location.pathname },
  });
  bouton.disabled = false;
  if (error) console.error(error);
  if (!error) {
    localStorage.setItem(ATTENTE, email);
    $("verification").hidden = false;
    $("code").value = "";
    $("code").focus();
    info("E-mail envoyé. Tape le code qu'il contient. Regarde aussi dans les spams.");
  } else if (error.status === 429) info("Trop de demandes. Attends un peu avant de réessayer.");
  else if (error.status === 403) info("Ce lien d'invitation n'est plus valable. Demande le nouveau à la personne qui t'invite.");
  else if (["otp_disabled", "signup_disabled", "email_address_not_authorized"].includes(error.code)) info("Cette adresse n'a pas encore de compte. Ouvre d'abord ton lien d'invitation.");
  else info("Envoi impossible. Vérifie ta connexion et réessaie.");
};
$("verification").onsubmit = async (evenement) => {
  evenement.preventDefault();
  const bouton = evenement.submitter;
  bouton.disabled = true;
  info("Vérification…");
  const { error } = await base.auth.verifyOtp({ email: localStorage.getItem(ATTENTE), token: $("code").value.replace(/\D/g, ""), type: "email" });
  bouton.disabled = false;
  if (!error) return; // la suite se passe dans entrer()
  console.error(error);
  if (error.status === 429) info("Trop d'essais. Attends un peu avant de réessayer.");
  else if (error.code === "otp_expired") info("Code faux ou expiré. Vérifie-le ou demandes-en un nouveau.");
  else info("Vérification impossible. Vérifie ta connexion et réessaie.");
};
$("bienvenue").onsubmit = async (evenement) => {
  evenement.preventDefault();
  const { error } = await base.from("membres").insert({ pseudo: $("pseudo").value.trim() });
  if (!error) {
    const id = moi;
    moi = undefined;
    return entrer(id);
  }
  console.error(error);
  info(error.code === "23505" ? "Ce pseudo est déjà pris." : ECHEC);
};
$("sortir").onclick = () => base.auth.signOut({ scope: "local" });

async function ouvrir() {
  await charger();
  info("");
  $("entree").hidden = true;
  $("appli").hidden = false;
  afficher();
  chargerPlateformes();
}
async function entrer(id) {
  if (id === moi) return;
  moi = id;
  oeuvres.clear();
  avis.clear();
  brouillons.clear();
  aRanger.clear();
  conseils.clear();
  amis = [];
  decouvrir = false;
  edition = affiche = ouverte = null;
  $("appli").hidden = true;
  $("entree").hidden = false;
  $("bienvenue").hidden = true;
  if (id !== null) localStorage.removeItem(ATTENTE);
  const attendu = localStorage.getItem(ATTENTE);
  $("connexion").hidden = id !== null;
  $("verification").hidden = !attendu;
  if (attendu) $("email").value = attendu;
  $("code").value = "";
  if (id === null) return info(lienPerime ? "Ce lien a expiré ou a déjà servi. Demandes-en un nouveau." : INVITATION && !attendu ? "Bienvenue ! Tape ton adresse e-mail pour créer ton compte." : "");
  try {
    info("Ouverture…");
    const membre = lire(await base.from("membres").select("pseudo").eq("id", id).maybeSingle());
    if (membre) return await ouvrir();
    info("");
    $("bienvenue").hidden = false;
  } catch (e) {
    console.error(e);
    info("Impossible de charger tes données. Vérifie ta connexion, puis recharge la page.");
  }
}

if (base) {
  // setTimeout : Supabase interdit d'appeler la base pendant ce signal.
  base.auth.onAuthStateChange((_, session) => setTimeout(entrer, 0, session?.user.id ?? null));

  const options = {
    group: "titres", handle: ".poignee", animation: 150, ghostClass: "fantome",
    forceFallback: true, fallbackOnBody: true, forceAutoScrollFallback: true, scrollSensitivity: 110, scrollSpeed: 16,
    onEnd: () => setTimeout(() => ranger(onglet, [...$("classement").children].map((li) => +li.dataset.id))),
  };
  Sortable.create($("classement"), options);
  Sortable.create($("file"), { ...options, sort: false, group: { name: "titres", put: false } });

  // Retour sur l'appli : récupérer ce qui a été fait sur un autre appareil.
  document.addEventListener("visibilitychange", async () => {
    if (document.hidden || $("appli").hidden) return;
    if (aRanger.size) return envoyerOrdre();
    try {
      await charger();
      afficher();
    } catch (e) {
      console.error(e);
    }
  });
  addEventListener("online", envoyerOrdre);
} else info("L'appli n'a pas pu se charger. Vérifie ta connexion, puis recharge la page.");
