// Adresse et clé publiques : la protection vient des règles d'accès de base.sql.
const ADRESSE = "https://rdlrkoqxqfpoqkvuthhx.supabase.co";
const CLE = "sb_publishable_STPhn3dWLw2RGhkSp4iGMQ_we3W6EK5";

const TYPES = ["Films", "Séries", "Animés", "Dessins animés"]; // noms gardés dans la base et la fonction serveur
const nomType = (t) => (t === "Dessins animés" ? "Animation" : t); // nom affiché
const parmi = (t, tes) => (t === "Dessins animés" ? "en animation" : `${tes} ${t.toLowerCase()}`); // « N° 1 dans tes films »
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
/** `bouton` : [texte, action], à toucher tant que le message est là. */
function dire(texte, reste = false, bouton) {
  $("etat").replaceChildren(texte, ...(bouton ? [el("button", { onclick: () => { dire(""); bouton[1](); } }, bouton[0])] : []));
  clearTimeout(minuterie);
  if (!reste) minuterie = setTimeout(() => ($("etat").textContent = ""), bouton ? 7000 : 2500);
}
/** Eido passe la tête au-dessus du message, le temps d'un mot. Le lecteur d'écran lit son mot aussi. */
const bulle = el("div", { id: "bulle", role: "status", hidden: true });
document.body.append(bulle);
let departEido;
async function montrerEido(humeur, mot, ms = 3200) {
  clearTimeout(departEido);
  const fantome = eido(humeur);
  await Promise.all([...fantome.children].map((x) => x.decode())).catch(() => {}); // il arrive avec la bonne tête
  clearTimeout(departEido);
  bulle.replaceChildren(el("p", {}, mot), fantome);
  bulle.hidden = false;
  if (!calme.matches) bulle.animate([{ opacity: 0, translate: "0 5rem" }, { opacity: 1, translate: "0 -.5rem", offset: 0.7 }, { opacity: 1, translate: "0 0" }], { duration: 480, easing: "ease-out" });
  departEido = setTimeout(async () => {
    if (!calme.matches) await bulle.animate([{ opacity: 1, translate: "0 0" }, { opacity: 0, translate: "0 5rem" }], { duration: 260, easing: "ease-in" }).finished;
    bulle.hidden = true;
  }, ms);
}
const PALIERS = [10, 25, 50, 75, 100, 150, 200, 300, 400, 500, 750, 1000];
const MOTS = ["Miam, un de plus !", "Bon choix !", "Je fais de la place sur le canapé.", "Ça mérite un pop-corn !"];
let dernierMot = 0;
/** Après un ajout : fier à chaque palier, content sinon, mais pas plus d'une fois par minute. `avant` : nombre de titres juste avant. */
function feter(avant) {
  const palier = PALIERS.findLast((n) => avant < n && avis.size >= n);
  if (palier) return montrerEido("fier", `${palier} titres ! Eido est fier de toi.`, 5000);
  if (ici.vue === DECOUVRIR && !ici.ecran || Date.now() - dernierMot < 60000) return;
  dernierMot = Date.now();
  montrerEido("joie", MOTS[Math.floor(Math.random() * MOTS.length)]);
}
/** Écran vide : Eido dort, et le texte dit quoi faire. */
const endormi = (...corps) => el("div", { className: "sieste" }, eido("dodo"), ...corps);
const ECHEC = "Pas enregistré. Vérifie ta connexion et réessaie.";
const lire = ({ data, error }) => {
  if (error) throw error;
  return data;
};

const refusEntree = new URLSearchParams(location.hash.slice(1)).get("error_code") ?? new URLSearchParams(location.search).get("error_code"); // à lire avant que Supabase ne nettoie l'adresse
const INVITE = "seenly-invitation"; // retenu le temps d'aller chez Google, dont on revient sans le mot dans l'adresse
if (new URLSearchParams(location.search).get("invitation")) sessionStorage.setItem(INVITE, new URLSearchParams(location.search).get("invitation"));
const INVITATION = sessionStorage.getItem(INVITE); // mot secret, vérifié par invitation.sql
/** « Rester connecté » : la connexion est gardée sur l'appareil. Sinon, elle s'oublie quand on ferme Eidorys. */
const RESTER = "seenly-rester";
const coffre = {
  getItem: (cle) => sessionStorage.getItem(cle) ?? localStorage.getItem(cle),
  setItem: (cle, valeur) => {
    const [garde, oublie] = localStorage.getItem(RESTER) === "non" ? [sessionStorage, localStorage] : [localStorage, sessionStorage];
    garde.setItem(cle, valeur);
    oublie.removeItem(cle);
  },
  removeItem: (cle) => [localStorage, sessionStorage].forEach((s) => s.removeItem(cle)),
};
const base = window.supabase?.createClient(ADRESSE, CLE, { auth: { storage: coffre } });

// Langue : l'appli est écrite en français, anglais.js traduit ce qui s'affiche. Il n'est chargé que si on a choisi l'anglais.
const LANGUE = "seenly-langue";
const anglais = window.anglais;
const LIEU = anglais ? "en-US" : "fr-FR"; // dates et nombres
const local = (texte) => anglais?.traduire(texte) ?? texte; // pour ce qui ne passe pas par la page
if (anglais && base) {
  const { functions } = base, appeler = functions.invoke.bind(functions);
  const invoke = async (nom, { body }) => {
    const recu = await appeler(nom, { body: { ...body, langue: "en" } });
    anglais.apprendre(recu.data);
    return recu;
  };
  Object.defineProperty(base, "functions", { value: { invoke } });
}
function changerLangue(langue) {
  localStorage.setItem(LANGUE, langue);
  location.reload();
}
/** Les titres des œuvres en anglais. Copie pour sw.js : une notification arrive même quand l'appli est fermée. */
async function apprendreTitres() {
  if (anglais) for (const p of plateformes.values()) {
    anglais.apprendre(p.fiche);
    if (oeuvres.has(p.oeuvre)) anglais.nommer(oeuvres.get(p.oeuvre).titre, p.fiche);
  }
  try {
    const garde = await caches.open("seenly-langue");
    await (anglais ? garde.put("titres", new Response(JSON.stringify([...anglais.titres]))) : garde.delete("titres"));
  } catch (e) {
    console.error(e); // les notifications resteront en français
  }
}

let moi; // identifiant du membre connecté, null si personne
const oeuvres = new Map(); // id → œuvre du catalogue commun
const avis = new Map(); // id de l'œuvre → mon avis
const envies = new Map(); // id de l'œuvre → « Pourquoi pas », ou refus

const parPlace = (a, b) => a.place - b.place || a.oeuvre - b.oeuvre;
const mesAvis = (type) => [...avis.values()].filter((a) => oeuvres.get(a.oeuvre).type === type);
const classes = (type) => mesAvis(type).filter((a) => a.place !== null).sort(parPlace);
const enAttente = (type) => mesAvis(type).filter((a) => a.place === null);

// shortcut: Supabase renvoie 1000 lignes au plus par demande ; charger par pages si le catalogue s'en approche.
async function charger() {
  const [catalogue, miens, miennes] = await Promise.all([
    base.from("oeuvres").select().then(lire),
    base.from("avis").select().eq("membre", moi).then(lire),
    base.from("envies").select().eq("membre", moi).then(lire),
    chargerVus(),
    chargerPassees(),
  ]);
  if (aRanger.size || envoiEnCours) return; // un déplacement a eu lieu entre-temps : ne pas l'écraser
  oeuvres.clear();
  avis.clear();
  for (const o of catalogue) oeuvres.set(o.id, o);
  for (const a of miens) avis.set(a.oeuvre, a);
  envies.clear();
  for (const e of miennes) envies.set(e.oeuvre, e);
}

// --- Classement ---

const aRanger = new Set(); // catégories dont l'ordre reste à enregistrer
let envoiEnCours = false;
let aDemander = null; // titre qui vient d'être placé : proposer d'en dire un mot, une seule fois
function ranger(type, ids) {
  aDemander = ids.find((id) => avis.get(id).place === null) ?? aDemander;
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
    if (ici.vue !== VERSUS) dire("Enregistrement…", true); // pas de message à chaque duel
    while (aRanger.size) {
      [type] = aRanger;
      aRanger.delete(type);
      lire(await base.rpc("classer", { p_oeuvres: classes(type).map((a) => a.oeuvre) }));
      conseils.delete(type); // ils dépendent du classement
      epuisees.delete(type);
      trios.clear();
    }
    if (ici.vue !== VERSUS) dire("Enregistré ✓");
    if (ici.vue === DECOUVRIR && !ici.ecran) chargerConseils(ici.type);
  } catch (e) {
    console.error(e);
    aRanger.add(type);
    dire("Ordre pas enregistré. Nouvel essai au retour du réseau.", true);
  }
  envoiEnCours = false;
}

// --- Navigation : une vue, et parfois un écran ouvert par-dessus ---

const [CLASSEMENT, VERSUS, A_VOIR, ENSEMBLE, DECOUVRIR, AMIS] = ["Classement", "Versus", "À voir", "Quoi regarder", "À découvrir", "Amis"];
const VUES = { [CLASSEMENT]: "classement", [VERSUS]: "versus", [A_VOIR]: "avoir", [ENSEMBLE]: "ensemble", [DECOUVRIR]: "decouvrir", [AMIS]: "amis" }; // nom dans style.css et icône
const [FICHE, AVIS, ENVIES, PROPOSEE, AMI, RECHERCHER, PROFIL, ACCUEIL, MES_AMIS] = ["fiche", "avis", "envies", "proposee", "ami", "rechercher", "profil", "accueil", "mesamis"];
const ici = { vue: CLASSEMENT, type: TYPES[0], ecran: null, id: null, proposee: null, ami: null }; // ami : membre dont la page est ouverte
const calme = matchMedia("(prefers-reduced-motion:reduce)");
function aller(vers) {
  history.replaceState({ ...ici, y: scrollY }, ""); // défilement à retrouver au retour
  if ($("etat").querySelector("button")) dire(""); // « Annuler » ne concerne que la page quittée
  Object.assign(ici, { ecran: null, id: null, proposee: null }, vers);
  history.pushState({ ...ici }, "");
  montrer(0, Object.keys(vers).join() === "type"); // sans fondu entre catégories : il avalerait un clic rapide
}
addEventListener("popstate", ({ state }) => {
  if (!moi || !state) return;
  const { y = 0, ...etat } = state;
  Object.assign(ici, etat);
  if ($("bande").open) $("bande").close();
  if (ici.id && !oeuvres.has(ici.id)) ici.ecran = null; // titre retiré entre-temps
  montrer(y);
});
function montrer(y, direct = false) {
  arreterExtrait();
  if (ici.ecran === FICHE) {
    extraitDuTitre(fiche(ici.id).bande); // sans attendre : le son dépend du clic
    chargerReponses(ici.id);
    ouvrirSaison(ici.id, commence(ici.id) || !avis.has(ici.id) ? suivant(ici.id)?.[0] : null);
  }
  if (ici.vue === A_VOIR && !ici.ecran) ordre = [];
  if (ici.vue === DECOUVRIR && !ici.ecran) chargerConseils(ici.type);
  if (ici.ecran === PROPOSEE) {
    const c = ici.proposee;
    completerProposee(c).then(() => ici.ecran === PROPOSEE && ici.proposee.tmdb === c.tmdb && extraitDuTitre(proposee().bande));
  }
  if (ici.ecran === AMI) chargerAmi(ici.ami);
  if ([AMI, MES_AMIS].includes(ici.ecran) || ([AMIS, ENSEMBLE].includes(ici.vue) && !ici.ecran)) chargerMembres();
  const peindre = () => {
    afficher();
    scrollTo(0, y);
    document.querySelector("#appli main").focus({ preventScroll: true });
  };
  if (direct || !document.startViewTransition || calme.matches || ici.ecran === RECHERCHER) return peindre();
  document.startViewTransition(peindre).ready.catch(() => {}); // fondu interrompu : sans gravité
}

const ICONES = {
  versus: '<rect x="2.500" y="4" width="7.500" height="11" rx="1.200"/><rect x="14" y="9" width="7.500" height="11" rx="1.200"/><path d="M14 4.500 10 19.500"/>',
  classement: '<path d="M4 20V11h5v9M9.5 20V4h5v16M15 20v-6h5v6"/>', decouvrir: '<rect x="8" y="3.5" width="11" height="15" rx="1.5"/><path d="M5 7.5v11A2 2 0 0 0 7 20.500h8"/>',
  avoir: '<path d="M3 6.500h18v3.700a1.800 1.800 0 0 0 0 3.600v3.700H3v-3.700a1.800 1.800 0 0 0 0-3.600zM15 9v1.200M15 13.800V15"/>',
  amis: '<circle cx="9" cy="8" r="3.500"/><path d="M2.500 20c0-3.900 2.900-6 6.500-6s6.500 2.100 6.500 6M15.500 4.900a3.500 3.500 0 0 1 0 6.200M18 14.700c2.200.8 3.500 2.600 3.500 5.300"/>',
  ensemble: '<path d="M5 13V7.500a2.500 2.500 0 0 1 5 0V13M14 13V7.500a2.500 2.500 0 0 1 5 0V13M3 11v7h18v-7M12 11v7M3 14.500h18"/>',
  loupe: '<circle cx="10.500" cy="10.500" r="6.500"/><path d="m15.500 15.500 5 5"/>', lecture: '<path d="M8 5.500v13l10.500-6.500z"/>',
  son: '<path d="M4 9.500v5h3.500l5 4v-13l-5 4zM16 9a4 4 0 0 1 0 6M18.500 6.500a7.500 7.500 0 0 1 0 11"/>', muet: '<path d="M4 9.500v5h3.500l5 4v-13l-5 4zM16.500 9.500l5 5M21.500 9.500l-5 5"/>',
  poignee: '<path d="M5 9h14M5 15h14"/>', crayon: '<path d="M4 20h4L19 9l-4-4L4 16z"/>',
  coeur: '<path d="M12 20S4 15 4 9.300A4.300 4.300 0 0 1 12 7a4.300 4.300 0 0 1 8 2.300C20 15 12 20 12 20z"/>',
  droite: '<path d="M12 5v14M5 12h14"/>', gauche: '<path d="m6 6 12 12M18 6 6 18"/>', haut: '<path d="m5 12.500 4.500 4.500L19 7.500"/>', bas: '<path d="M9 9.200a3.200 3.200 0 1 1 4.700 2.800c-1.100.6-1.700 1.200-1.700 2.500M12 18.500v.1"/>',
};
const icone = (nom) => el("span", { className: "icone", "aria-hidden": "true", innerHTML: `<svg viewBox="0 0 24 24">${ICONES[nom]}</svg>` });

function poserVues() {
  $("vues").replaceChildren(...Object.keys(VUES).map((v) =>
    el("button", { "aria-current": v === ici.vue ? "page" : "false", onclick: () => aller({ vue: v }) }, icone(VUES[v]), v,
      ...(v === AMIS && ici.vue !== AMIS && (duNeuf() || recues().length) ? [el("i", { title: recues().length ? "Demande d'ami reçue" : "Du nouveau chez tes amis" })] : []))));
}
function afficher() {
  setTimeout(rangerSagas); // un film ajouté seul rejoint sa saga
  if (extrait && !extrait.source.isConnected) arreterExtrait(); // l'image survolée vient d'être refaite
  const { vue, type, ecran, id } = ici;
  const o = oeuvres.get(id);
  const enListe = !ecran && vue === CLASSEMENT;
  document.body.dataset.ecran = ecran ?? VUES[vue];
  $("retour").hidden = !ecran;
  $("loupe").hidden = !!ecran;
  poserVues();
  $("onglets").hidden = !!ecran || [A_VOIR, AMIS, ENSEMBLE].includes(vue);
  $("onglets").replaceChildren(...TYPES.map((t) =>
    el("button", { "aria-pressed": t === type, onclick: () => aller({ type: t }) }, nomType(t), ...(enAttente(t).length ? [el("i", { title: "Titres à placer" })] : []))));
  $("liste").hidden = !enListe;
  $("volet").hidden = enListe;
  if (enListe) afficherListe();
  else if (ecran === AVIS) afficherQuestions(o);
  else if (ecran === FICHE) $("volet").replaceChildren(...vueFiche(o));
  else if (ecran === ENVIES) $("volet").replaceChildren(...vueEnvies());
  else if (ecran === PROPOSEE) $("volet").replaceChildren(...vueProposee());
  else if (ecran === RECHERCHER) afficherRecherche();
  else if (ecran === AMI) $("volet").replaceChildren(...vueAmi());
  else if (ecran === PROFIL) $("volet").replaceChildren(...vueProfil());
  else if (ecran === MES_AMIS) $("volet").replaceChildren(...vueMesAmis());
  else if (ecran === ACCUEIL) $("volet").replaceChildren(...vueAccueil());
  else if (vue === AMIS) $("volet").replaceChildren(...vueAmis());
  else if (vue === VERSUS) $("volet").replaceChildren(...vueVersus());
  else if (vue === A_VOIR) $("volet").replaceChildren(...vueAVoir());
  else if (vue === ENSEMBLE) {
    $("volet").replaceChildren(...vueEnsemble());
    poserTrios();
  }
  else return afficherPaquet();
  affiche = ecran === AVIS ? affiche : null;
  if (ecran === PROPOSEE) {
    const c = proposee();
    projeter(c, el("h2", {}, c.titre), el("p", {}, generique(c)));
  }
  else if (ecran === AMI) projeterAmi();
  else if (ecran === PROFIL) projeterProfil();
  else if ([ENVIES, RECHERCHER, ACCUEIL, MES_AMIS].includes(ecran) || (!ecran && [AMIS, ENSEMBLE, VERSUS].includes(vue))) eclairer(null);
  else if (vue === A_VOIR && !o) enSalle ? projeterOeuvre(enSalle) : projeter({});
  else projeterOeuvre(o ?? oeuvres.get(classes(type)[0]?.oeuvre));
}
function afficherListe() {
  const { type } = ici;
  $("volet").replaceChildren();
  $("chercher").replaceChildren(icone("loupe"), { Films: "Ajouter un film", Séries: "Ajouter une série", Animés: "Ajouter un animé", "Dessins animés": "Ajouter un titre d'animation" }[type]);
  const liste = classes(type);
  const file = enAttente(type);
  const ids = liste.map((a) => a.oeuvre);
  const sansAvis = avis.get(aDemander)?.revoir === "" && oeuvres.get(aDemander);
  $("invite").hidden = sansAvis?.type !== type;
  if (sansAvis) $("invite").replaceChildren(`Qu'as-tu pensé de « ${sansAvis.titre} » ?`, el("span", { className: "choix" },
    el("button", { className: "fort", onclick: () => modifier(sansAvis.id) }, "Donner mon avis"),
    el("button", { onclick: () => { aDemander = null; $("invite").hidden = true; } }, "Passer")));
  $("vide").hidden = liste.length + file.length > 0;
  $("attente").hidden = !file.length;
  $("file").replaceChildren(...file.map((a, i) => ligne(a, i, ids)));
  $("classement").replaceChildren(...liste.map((a, i) => ligne(a, i, ids)));
}
function ligne(a, i, ids) {
  const o = oeuvres.get(a.oeuvre);
  const nom = el("button", { className: "nom", onclick: () => aller({ ecran: FICHE, id: o.id }) }, o.titre, el("small", {}, sousTitre(o)));
  const li = el("li", { className: "oeuvre", onmouseenter: () => a.place !== null && large.matches && survolerLigne(li, o) },
    ...(a.place === null ? [] : [el("b", {}, i + 1)]),
    vignette(o), nom,
    ...(a.place === null ? [choixPlace(o, ids), el("button", { "aria-label": `Supprimer ${o.titre}`, onclick: () => retirer(o) }, "Supprimer")] : []),
    el("span", { className: "poignee", "aria-hidden": "true" }, icone("poignee")));
  li.dataset.id = o.id;
  return li;
}
/** Place d'un titre, au clavier ou sans glisser. `ids` : la catégorie dans l'ordre. */
function choixPlace(o, ids) {
  const rang = ids.indexOf(o.id);
  const reste = ids.filter((id) => id !== o.id);
  const place = el("select", { "aria-label": `Place de ${o.titre}` }, ...(rang < 0 ? [new Option("Choisir sa place…", "")] : []));
  for (let k = 0; k <= reste.length; k++) place.add(new Option(k === rang ? `Place : n° ${k + 1}` : k < reste.length ? `N° ${k + 1}, avant ${oeuvres.get(reste[k]).titre}` : `N° ${k + 1}, en dernier`, k));
  if (rang >= 0) place.value = rang;
  place.onchange = () => ranger(o.type, reste.toSpliced(+place.value, 0, o.id));
  return place;
}

// --- Images et lumière : la salle prend la couleur du titre projeté ---

const large = matchMedia("(min-width:60rem)");
const adresse = (chemin, taille) => `https://image.tmdb.org/t/p/w${taille}${chemin}`;
const photo = (chemin, taille, alt = "") =>
  chemin ? el("img", { alt, draggable: false, referrerPolicy: "no-referrer", src: adresse(chemin, taille) }) : el("span", { className: "sans-image" });
const fiche = (id) => plateformes.get(id)?.fiche ?? {};
const vignette = (o) => el("span", { className: "vignette" }, photo(fiche(o.id).affiche, 154));
const generique = (f) => [f.auteur, f.annee, f.duree].filter(Boolean).join(", ");

const couleurs = new Map(); // affiche → promesse de sa couleur dominante
function couleur(chemin) {
  if (!couleurs.has(chemin))
    couleurs.set(chemin, (async () => {
      const i = Object.assign(new Image(), { crossOrigin: "anonymous", referrerPolicy: "no-referrer", src: adresse(chemin, 92) });
      await i.decode();
      const c = Object.assign(document.createElement("canvas"), { width: 20, height: 30 }).getContext("2d");
      c.drawImage(i, 0, 0, 20, 30);
      const { data } = c.getImageData(0, 0, 20, 30);
      const teintes = {}; // 18 familles de teintes, plus les gris ; la plus vive l'emporte
      for (let k = 0; k < data.length; k += 4) {
        const rvb = [data[k], data[k + 1], data[k + 2]];
        const max = Math.max(...rvb), ecart = max - Math.min(...rvb);
        const vif = max && ecart / max > 0.18;
        const [r, v, b] = rvb;
        const angle = !vif ? 0 : max === r ? ((v - b) / ecart + 6) % 6 : max === v ? (b - r) / ecart + 2 : (r - v) / ecart + 4;
        const t = (teintes[vif ? Math.floor(angle * 3) : "gris"] ??= { poids: 0, somme: [0, 0, 0] });
        const poids = vif ? (ecart / 255) + 0.05 : 0.1;
        t.poids += poids;
        rvb.forEach((x, n) => (t.somme[n] += x * poids));
      }
      const { poids, somme } = Object.values(teintes).sort((x, y) => y.poids - x.poids)[0];
      let rvb = somme.map((x) => x / poids);
      while (rvb[0] * 0.21 + rvb[1] * 0.72 + rvb[2] * 0.07 > 95) rvb = rvb.map((x) => x * 0.94); // le texte clair doit rester lisible
      return `rgb(${rvb.map(Math.round)})`;
    })().catch(() => null));
  return couleurs.get(chemin);
}
let eclairage; // affiche en cours : ignorer une couleur arrivée trop tard
async function eclairer(affiche) {
  eclairage = affiche;
  const c = affiche ? await couleur(affiche) : null;
  if (eclairage === affiche) c ? document.body.style.setProperty("--lum", c) : document.body.style.removeProperty("--lum");
}
let imagePrete; // l'image projetée est chargée
/** Projette une image sur l'écran, en fondu, avec sa légende. */
function projeter({ fond, affiche, bande }, ...legende) {
  const toile = $("toile");
  const chemin = fond ?? affiche ?? "";
  toile.bande = bande; // à jouer si la souris reste sur l'image
  if (toile.dataset.image !== chemin) {
    if (extrait?.cadre === toile && extrait.source !== document.body) arreterExtrait();
    toile.dataset.image = chemin;
    const neuve = photo(chemin, large.matches ? 1280 : 780);
    const anciennes = [...toile.querySelectorAll(".projection")];
    neuve.classList.add("projection");
    toile.prepend(...anciennes, neuve);
    const montrerImage = () => {
      neuve.classList.add("nette");
      setTimeout(() => anciennes.forEach((x) => x.remove()), 700);
    };
    imagePrete = chemin ? neuve.decode().then(montrerImage, montrerImage) : montrerImage();
  }
  toile.querySelector(".legende")?.remove();
  if (legende.length) toile.append(el("div", { className: "legende" }, ...legende));
  eclairer(affiche ?? null);
}
function projeterOeuvre(o) {
  if (!o) return projeter({}, el("h2", {}, nomType(ici.type)), el("p", {}, "Ajoute un titre pour allumer l'écran."));
  const f = fiche(o.id), place = avis.get(o.id)?.place;
  projeter(f, ...(place ? [el("p", { className: "numero" }, el("b", {}, `N° ${place}`), ` ${parmi(o.type, "dans tes")}`)] : []), el("h2", {}, o.titre.replace(/ \(saga\)$/, "")), el("p", {}, generique(f)));
}

// --- Versus : deux affiches, laquelle est la meilleure ? Le classement se fait tout seul (versus.sql) ---
// Un titre à placer rencontre celui du milieu, puis celui du milieu de la moitié qui reste : 7 duels suffisent parmi 100 titres.
// Ensuite, on vérifie les voisins du classement. Si celui du dessous gagne, il remonte de la même façon.

const versus = { duel: null, cle: "", monte: null, passes: new Set(), retour: null, occupe: false }; // `monte` : titre qui vient de battre mieux classé que lui
const bat = (x, y) => !!avis.get(x)?.duels?.includes(y);
const paire = (x, y) => [x, y].sort((a, b) => a - b).join("/");
const ecarte = (x, y) => versus.passes.has(paire(x, y));
/** Où `x` peut encore aller dans `ordre`, avant la place `fin` : de `bas` à `haut`. */
function bornes(x, ordre, fin = ordre.length) {
  const premier = ordre.findIndex((y) => bat(x, y)), haut = premier < 0 ? fin : Math.min(premier, fin);
  let bas = haut;
  while (bas > 0 && !bat(ordre[bas - 1], x)) bas--;
  return [bas, haut];
}
/** Le duel suivant, ou la place trouvée d'un titre : { x, y, reste } ou { x, place }. Rien : tout est vérifié. */
function deciderDuel(type) {
  const ordre = classes(type).map((a) => a.oeuvre), file = enAttente(type).map((a) => a.oeuvre);
  const chercherPlace = (x, autres, fin) => {
    const [bas, haut] = bornes(x, autres, fin), milieu = (bas + haut) >> 1;
    const possibles = autres.slice(bas, haut).map((_, i) => bas + i).filter((i) => !ecarte(x, autres[i])).sort((a, b) => Math.abs(a - milieu) - Math.abs(b - milieu));
    return possibles.length ? { x, y: autres[possibles[0]], reste: Math.ceil(Math.log2(haut - bas + 1)) } : { x, place: milieu };
  };
  const rang = ordre.indexOf(versus.monte);
  if (rang > 0) {
    const suite = chercherPlace(versus.monte, ordre.filter((id) => id !== versus.monte), rang);
    if (suite.y) return suite;
  }
  versus.monte = null;
  if (file.length && ordre.length) return chercherPlace(file[0], ordre);
  if (file.length > 1) return { x: file[0], y: file[1], reste: 1 };
  const aVerifier = ordre.slice(1).map((y, i) => [ordre[i], y]).filter(([x, y]) => !bat(x, y) && !bat(y, x) && !ecarte(x, y)).slice(0, 8); // le haut du classement d'abord
  const neufs = aVerifier.filter((p) => !p.some((id) => versus.derniers?.includes(id)));
  const choix = neufs.length ? neufs : aVerifier;
  const [x, y] = choix[Math.floor(Math.random() * choix.length)] ?? [];
  return x && { x, y };
}
/** Part des voisins du classement départagés par un duel, en pour cent. */
function precision(type) {
  const ordre = classes(type).map((a) => a.oeuvre), total = ordre.length + enAttente(type).length - 1;
  return total < 1 ? 0 : Math.floor((100 * ordre.slice(1).filter((y, i) => bat(ordre[i], y) || bat(y, ordre[i])).length) / total);
}
function rangerVersus(type, ids) {
  const avant = aDemander;
  ranger(type, ids);
  aDemander = avant; // pas de question sur chaque titre placé
}
const garderDuels = (ids) => (travaux = travaux.then(async () => {
  try {
    for (const id of ids) if (avis.has(id)) lire(await base.from("avis").update({ duels: avis.get(id).duels }).eq("membre", moi).eq("oeuvre", id));
  } catch (e) {
    console.error(e); // la place, elle, est enregistrée à part
  }
}));
function gagner(type, x, y) {
  const ordre = classes(type).map((a) => a.oeuvre);
  versus.retour = { type, ordre, duels: [x, y].map((id) => [id, avis.get(id).duels ?? []]), monte: versus.monte, texte: `${oeuvres.get(x).titre} devant ${oeuvres.get(y).titre}` };
  avis.get(x).duels = [...new Set([...(avis.get(x).duels ?? []), y])];
  avis.get(y).duels = (avis.get(y).duels ?? []).filter((id) => id !== x);
  garderDuels([x, y]);
  versus.derniers = [x, y];
  versus.duel = null;
  const rx = ordre.indexOf(x), ry = ordre.indexOf(y);
  if (!ordre.length) return rangerVersus(type, [x, y]);
  if (rx > ry && ry >= 0) {
    versus.monte = x;
    return rangerVersus(type, ordre.filter((id) => id !== x).toSpliced(ry, 0, x));
  }
  afficher();
}
async function annulerDuel() {
  const { type, ordre, duels, monte } = versus.retour;
  Object.assign(versus, { retour: null, duel: null, monte, occupe: true });
  for (const [id, liste] of duels) if (avis.has(id)) avis.get(id).duels = liste;
  garderDuels(duels.map(([id]) => id));
  const places = classes(type).map((a) => a.oeuvre).filter((id) => !ordre.includes(id));
  for (const id of places) avis.get(id).place = null;
  for (let i = 0; envoiEnCours && i < 50; i++) await new Promise((r) => setTimeout(r, 100)); // l'ordre d'avant part peut-être encore
  try {
    if (places.length) lire(await base.from("avis").update({ place: null }).eq("membre", moi).in("oeuvre", places));
  } catch (e) {
    console.error(e);
    dire(ECHEC, true);
  }
  versus.occupe = false;
  ordre.length ? rangerVersus(type, ordre.filter((id) => avis.has(id))) : afficher();
}
/** Le gagnant grandit, le perdant tombe, puis le duel suivant arrive. */
async function choisirDuel(gagnant) {
  const { duel } = versus, cartes = [...document.querySelectorAll(".duel button")];
  if (!duel || versus.occupe || cartes.length < 2) return;
  versus.occupe = true;
  const type = ici.type, perdant = gagnant === duel.x ? duel.y : duel.x, sens = duel.x === gagnant ? 1 : -1;
  if (navigator.vibrate) navigator.vibrate(12);
  if (!calme.matches) await Promise.all(cartes.map((c) => c.animate(+c.dataset.id === gagnant ? [{ scale: 1 }, { scale: 1.07 }, { scale: 1.04 }]
    : [{}, { translate: `${sens * 1.5}rem 5rem`, rotate: `${sens * 14}deg`, opacity: 0 }], { duration: 360, easing: "cubic-bezier(.4,0,.6,1)", fill: "forwards" }).finished.catch(() => {})));
  versus.occupe = false;
  if (avis.has(gagnant) && avis.has(perdant)) gagner(type, gagnant, perdant);
  if (ici.vue === VERSUS && !ici.ecran) document.querySelector(".duel button")?.focus({ preventScroll: true });
}
function vueVersus() {
  const { type } = ici, ids = [...classes(type), null, ...enAttente(type)].map((a) => a?.oeuvre), cle = type + ids.join();
  if (!versus.duel || versus.cle !== cle) {
    const d = deciderDuel(type);
    if (d?.place !== undefined) { // sa place est trouvée
      queueMicrotask(() => ici.vue === VERSUS && avis.get(d.x)?.place === null && rangerVersus(type, classes(type).map((a) => a.oeuvre).toSpliced(d.place, 0, d.x)));
      return [];
    }
    if (d && Math.random() < 0.5) Object.assign(d, { x: d.y, y: d.x, aPlacer: d.x });
    Object.assign(versus, { duel: d ? { aPlacer: d.x, ...d, neuf: true } : null, cle });
  }
  const { duel, retour } = versus, total = ids.length - 1, sur = precision(type);
  const bouton = (texte, action, className = "") => el("button", { className, onclick: action }, texte);
  const jauge = total > 1 ? [el("div", { className: "precision" }, el("p", {}, "Classement précis à ", el("strong", {}, `${sur} %`)), el("i", { role: "presentation" }))] : [];
  jauge[0]?.lastChild.style.setProperty("--fait", sur / 100);
  const defaire = retour?.type === type ? [bouton("Annuler le dernier choix", () => versus.occupe || annulerDuel(), "lien")] : [];
  if (!duel) return [el("h2", {}, total < 2 ? "Versus" : sur === 100 ? "Tout est départagé" : "Plus de duel pour l'instant"),
    el("p", {}, total < 2 ? "Il faut au moins deux titres de cette catégorie pour lancer un duel." : "Ajoute des titres : quelques duels suffiront pour leur trouver une place."), ...jauge,
    el("div", { className: "choix" }, bouton("Ajouter des titres déjà vus", () => { accueil.type = type; aller({ ecran: ACCUEIL }); }, "fort"), ...(total < 2 ? [] : [bouton("Voir mon classement", () => aller({ vue: CLASSEMENT }))])), ...defaire];
  const carte = (id) => {
    const o = oeuvres.get(id), b = el("button", { "aria-label": `Je préfère ${o.titre}`, onclick: () => choisirDuel(id) }, photo(fiche(id).affiche, 342), el("strong", {}, o.titre.replace(/ \(saga\)$/, "")), el("small", {}, [/\(saga\)$/.test(o.titre) ? "Saga" : fiche(id).annee].filter(Boolean).join()));
    b.dataset.id = id;
    return b;
  };
  const cartes = [carte(duel.x), carte(duel.y)];
  if (duel.neuf && !calme.matches) cartes.forEach((c, i) => c.animate([{ opacity: 0, translate: `${i ? 3 : -3}rem 0` }, { opacity: 1, translate: "0 0" }], { duration: 320, easing: "cubic-bezier(.2,.8,.2,1)" }));
  duel.neuf = false;
  return [el("h2", {}, "Lequel préfères-tu ?"), el("div", { className: "duel" }, cartes[0], el("b", { "aria-hidden": "true" }, el("i", {}, "VS")), cartes[1]),
    el("p", { className: "petit", role: "status" }, duel.reste ? `Encore ${duel.reste === 1 ? "un duel" : `${duel.reste} duels environ`} pour placer « ${oeuvres.get(duel.aPlacer).titre} ».` : "On vérifie l'ordre de ton classement."),
    bouton("Je ne sais pas", () => { if (versus.occupe) return; versus.passes.add(paire(duel.x, duel.y)); versus.duel = null; afficher(); }), ...jauge, ...defaire];
}
addEventListener("keydown", (e) => {
  const i = ["ArrowLeft", "ArrowRight"].indexOf(e.key);
  if (i < 0 || ici.vue !== VERSUS || ici.ecran || $("appli").hidden || e.repeat || e.ctrlKey || e.metaKey || e.altKey || !versus.duel || document.querySelector("dialog[open]")) return;
  e.preventDefault();
  choisirDuel([versus.duel.x, versus.duel.y][i]);
});

// --- Où regarder : plateformes en France et fiches, remplies par la fonction serveur plateformes.js ---

const plateformes = new Map(); // id de l'œuvre → ligne de la table plateformes
const JOUR = 24 * 3600 * 1000;
const SEMAINE = 7 * JOUR;
const VERSION = 6; // des fiches, la même que dans plateformes.js
async function lirePlateformes() {
  try {
    for (const p of lire(await base.from("plateformes").select())) plateformes.set(p.oeuvre, p);
    await apprendreTitres();
  } catch (e) {
    console.error(e); // le classement marche sans elles
  }
}
async function chargerPlateformes() {
  const perimee = (p) => {
    const bientot = Date.parse(p?.fiche?.prochain?.date) < Date.now() + SEMAINE; // une sortie approche ou vient d'avoir lieu
    return !(Date.parse(p?.maj) > Date.now() - (bientot ? JOUR : SEMAINE)) || (p.tmdb && p.fiche?.v !== VERSION);
  };
  try {
    const aChercher = [...new Set([...avis.keys(), ...envies.keys(), ...vus.keys()])].filter((id) => perimee(plateformes.get(id)));
    for (let i = 0; i < aChercher.length; i += 15) {
      for (const p of lire(await base.functions.invoke("plateformes", { body: { oeuvres: aChercher.slice(i, i + 15), numeros: Object.fromEntries(aChercher.slice(i, i + 15).filter((id) => numeros.has(id)).map((id) => [id, numeros.get(id)])) } }))) plateformes.set(p.oeuvre, p);
      if (anglais) await apprendreTitres();
      poserPlateformes();
    }
    const deplaces = aChercher.some((id) => { const t = plateformes.get(id)?.fiche?.type; return t && oeuvres.has(id) && t !== oeuvres.get(id).type; });
    if (deplaces && moi) { // la base vient de les changer de catégorie (categories.sql)
      await charger();
      conseils.clear();
      epuisees.clear();
      trios.clear();
      if (!ici.ecran && [CLASSEMENT, VERSUS].includes(ici.vue)) afficher();
    }
  } catch (e) {
    console.error(e);
  }
}
// Sans tout réafficher : un glisser ou une saisie peut être en cours.
function poserPlateformes() {
  setTimeout(rangerSagas);
  if (ici.ecran === ACCUEIL) return poserSuites();
  for (const li of document.querySelectorAll("#liste .oeuvre")) {
    const o = oeuvres.get(+li.dataset.id);
    li.querySelector(".vignette").replaceWith(vignette(o));
    li.querySelector("small").textContent = sousTitre(o);
  }
  if ([FICHE, ENVIES, PROFIL].includes(ici.ecran) || (ici.vue === A_VOIR && !ici.ecran && !$("volet").contains(document.activeElement?.closest("select")))) afficher();
  else if (ici.vue === CLASSEMENT && !$("toile").dataset.image) projeterOeuvre(oeuvres.get(ici.id ?? classes(ici.type)[0]?.oeuvre));
}
const texteSuite = (o) => o.suite_etat && (o.suite_texte || (o.suite_etat === "attente" ? "Suite attendue" : "Terminé"));
const texteOu = (id) => (plateformes.get(id)?.nom ? resumeOu(plateformes.get(id)) : "");
function resumeOu(p) {
  const reste = p.streaming.length - 2;
  if (p.streaming.length) return p.streaming.slice(0, 2).join(", ") + (reste > 0 ? ` et ${reste} autre${reste > 1 ? "s" : ""}` : "");
  return p.achat.length ? "Location ou achat" : "Aucune plateforme en France";
}
const sousTitre = (o) => [{ [PAS_FINI]: "Pas fini", [A_JOUR]: "Attend la suite", Abandonné: "Abandonné" }[avis.get(o.id)?.revoir], texteOu(o.id)].filter(Boolean).join(". ");
function detailOu(o) {
  const p = plateformes.get(o.id);
  if (!p || (p.tmdb && !p.nom)) return []; // pas encore cherché
  if (!p.tmdb) return [el("section", {}, el("h3", {}, "Où regarder"), el("p", {}, "Titre introuvable. Retire-le, puis ajoute-le depuis la recherche."))];
  return [vueOffres({ ...p, logos: p.fiche?.logos }, `Pour « ${p.nom} », le ${new Date(p.maj).toLocaleDateString(LIEU)}, d'après JustWatch via TMDB. `)];
}
function vueOffres({ streaming, achat, logos = {}, lien }, note) {
  const logo = (nom) => logos[nom.replace(/ \(\d+\/\d+ films\)$/, "")];
  return el("section", {}, el("h3", {}, "Où regarder"),
    streaming.length ? el("ul", { className: "logos" }, ...streaming.map((nom) => el("li", {}, ...(logo(nom) ? [photo(logo(nom), 92)] : []), nom))) : el("p", {}, "Sur aucune plateforme de streaming en France."),
    ...(achat.length ? [el("p", { className: "petit" }, `Location ou achat : ${achat.join(", ")}`)] : []),
    el("p", { className: "petit" }, note, ...(lien ? [el("a", { href: lien, target: "_blank", rel: "noopener" }, "Voir les offres")] : [])));
}
/** Genres, résumé, prochaine sortie, bande-annonce. */
function presenter(f) {
  const { prochain: p } = f;
  return [
    ...(f.genres?.length || f.resume ? [el("section", { className: "resume" }, ...(f.genres?.length ? [el("p", { className: "petit" }, f.genres.join(", "))] : []), ...(f.resume ? [el("p", {}, f.resume)] : []))] : []),
    ...(p?.date >= dateDuJour() ? [el("p", {}, `${p.saison ? nomEpisode([p.saison, p.episode]) : p.nom === f.titre ? "Sortie" : p.nom} : ${jourDe(p.date).toLocaleDateString(LIEU, { day: "numeric", month: "long", year: "numeric" })}`)] : []),
    ...(f.bande ? [boutonBande(f)] : []),
  ];
}
function boutonBande(f) {
  const image = el("span", { className: "image" }, photo(f.fond ?? f.affiche, 780));
  return survolerImage(el("button", { className: "bande", onclick: () => projeterBande(f) }, image, el("span", {}, icone("lecture"), "Bande-annonce")), large.matches ? $("toile") : image, f.bande);
}
function vuePersonnes({ personnes = [] }) {
  if (!personnes.length) return [];
  const role = (p) => p.personnage || { création: "Création", réalisation: "Réalisation", studio: "Studio", acteur: "" }[p.role];
  return [el("section", {}, el("h3", {}, personnes.some((p) => p.role === "acteur") ? "Équipe et acteurs" : "Équipe"),
    el("ul", { className: "personnes", tabIndex: 0, "aria-label": "Équipe" }, ...personnes.map((p) => el("li", {}, p.photo ? photo(p.photo, 185) : el("span", { className: "sans-image", "aria-hidden": "true" }, p.nom[0]), el("strong", {}, p.nom), el("small", {}, role(p))))))];
}
/** En entier et avec le son. */
function projeterBande(f) {
  arreterExtrait();
  $("bande").replaceChildren(
    el("button", { className: "fort", onclick: () => $("bande").close() }, "Fermer"),
    el("iframe", { title: `Bande-annonce, ${f.titre}`, allow: "autoplay; encrypted-media; fullscreen; picture-in-picture", allowFullscreen: true, referrerPolicy: "strict-origin-when-cross-origin", src: `https://www.youtube-nocookie.com/embed/${encodeURIComponent(f.bande)}?autoplay=1&playsinline=1&rel=0&hl=${anglais ? "en" : "fr"}` }));
  $("bande").showModal();
}
document.body.append(el("dialog", { id: "bande", "aria-label": "Bande-annonce", onclose: () => $("bande").replaceChildren(), onclick: (e) => e.target === e.currentTarget && e.target.close() }));

// --- Extraits : la souris reste sur un titre, sa bande-annonce tourne quelques secondes ---

const souris = matchMedia("(hover:hover) and (pointer:fine)"); // pas au doigt : rien à survoler
const YOUTUBE = "https://www.youtube-nocookie.com";
const [REPOS_SOURIS, MASQUE, COMMANDES, SECOURS, PATIENCE, DUREE_EXTRAIT] = [350, 250, 4400, 2600, 40000, 25000]; // ms ; commandes : YouTube montre les siennes quatre secondes à chaque départ, au centre : on cadre à côté ; secours : montrer un lecteur qui ne dit rien, ou parler de la pub ; patience : une pub dure souvent trente secondes
let extrait = null; // { source : élément survolé, cadre : où joue la vidéo, minuteries, lecteur, cle, joue, lance }
const DEBUT_EXTRAIT = 10; // secondes sautées : les logos des studios
/** Réglages gardés sur cet appareil, et cases à cocher dans le compte. */
const reglage = (cle, defaut) => ({ get oui() { return (localStorage.getItem(cle) ?? (defaut() ? "oui" : "non")) === "oui"; }, set oui(v) { localStorage.setItem(cle, v ? "oui" : "non"); } });
const extraits = reglage("seenly-extraits", () => !calme.matches && !navigator.connection?.saveData);
const son = reglage("seenly-avec-son", () => true);
let sonRefuse = false; // par le navigateur, sur cette page : ne plus insister sans un geste
const caseExtraits = el("input", { type: "checkbox", checked: extraits.oui, onchange: (e) => (extraits.oui = e.target.checked) });
const caseSon = el("input", { type: "checkbox", checked: son.oui, onchange: (e) => reglerSon(e.target.checked) });
$("sortir").before(el("label", {}, caseExtraits, "Extraits vidéo"), el("label", {}, caseSon, "Avec le son"));
const boutonSon = el("button", { id: "son", onclick: () => reglerSon(!extrait?.sonore) });
const noteExtrait = el("p", { id: "note-extrait", role: "status" });
$("toile").append(boutonSon, noteExtrait);
/** Le navigateur ne laisse passer le son qu'après un geste : chaque clic relance un essai. */
addEventListener("click", ({ target }) => {
  sonRefuse = false;
  if (extrait?.joue && extrait.lance && !extrait.sonore && son.oui && !boutonSon.contains(target)) monterSon(extrait);
}, true);
function reglerSon(oui) {
  son.oui = caseSon.checked = oui;
  if (extrait?.lance) oui ? monterSon(extrait) : couperSon(extrait);
}
/** Le bouton dit ce qu'on entend vraiment : le navigateur peut refuser le son. */
function noterSon(e, sonore) {
  e.sonore = sonore;
  boutonSon.replaceChildren(icone(sonore ? "son" : "muet"));
  boutonSon.ariaLabel = sonore ? "Couper le son" : "Mettre le son";
}
function couperSon(e) {
  noterSon(e, false);
  ordonner(e.lecteur, "mute");
}

// Un lecteur YouTube met une à deux secondes à se préparer. La toile et la carte agrandie gardent donc le leur, prêt pour le titre suivant.
const lecteurs = new Set(); // { cadre, boite, video, pret, cle : vidéo chargée, voulue : à lancer dès qu'il est prêt }
const envoyer = (l, message) => l.video.contentWindow?.postMessage(JSON.stringify({ ...message, id: 1, channel: "widget" }), YOUTUBE);
const ordonner = (l, func, ...args) => l.pret && envoyer(l, { event: "command", func, args });
const garde = (cadre) => cadre === $("toile") || cadre === $("ecran-apercu");
function preparerLecteur(cadre, cle, lancer = true) {
  if (cadre.lecteur) {
    lancerVideo(cadre.lecteur, cle);
    return cadre.lecteur;
  }
  const video = el("iframe", { title: "Extrait", tabIndex: -1, allow: "autoplay; encrypted-media", referrerPolicy: "strict-origin-when-cross-origin",
    src: `${YOUTUBE}/embed/${encodeURIComponent(cle)}?${new URLSearchParams({ autoplay: +lancer, mute: 1, controls: 0, start: DEBUT_EXTRAIT, playsinline: 1, rel: 0, disablekb: 1, fs: 0, iv_load_policy: 3, enablejsapi: 1, origin: location.origin })}` });
  const l = (cadre.lecteur = { cadre, video, boite: el("div", { className: "extrait", inert: true, "aria-hidden": "true" }, video), pret: false, cle, voulue: lancer && cle }); // le premier titre démarre tout seul
  lecteurs.add(l);
  cadre.append(l.boite);
  // Il ne parle qu'à qui s'est présenté, et il n'écoute pas tout de suite.
  const saluer = () => {
    if (l.pret || !l.boite.isConnected) return;
    envoyer(l, { event: "listening" });
    setTimeout(saluer, 150);
  };
  video.onload = saluer;
  return l;
}
function lancerVideo(l, cle) {
  l.voulue = cle;
  if (!l.pret) return;
  ordonner(l, "mute");
  if (l.cle === cle && !l.servi) ordonner(l, "playVideo");
  else ordonner(l, "loadVideoById", { videoId: cle, startSeconds: DEBUT_EXTRAIT });
  l.cle = cle;
  l.servi = true;
}
function jeterLecteur(l) {
  l.boite.remove();
  lecteurs.delete(l);
  delete l.cadre.lecteur;
}

function arreterExtrait() {
  noteExtrait.textContent = "";
  if (!extrait) return;
  const { minuteries, lecteur: l, cadre } = extrait;
  extrait = null;
  minuteries.forEach(clearTimeout);
  $("toile").classList.remove("joue");
  if (l) {
    l.boite.classList.remove("lance", "decadre", "incertain"); // cachée d'abord : YouTube affiche un logo en pause
    l.voulue = null;
    ordonner(l, "mute");
    ordonner(l, "pauseVideo");
    l.boite.inert = true;
    if (!garde(cadre)) jeterLecteur(l);
  }
  $("apercu").hidden = true;
}
/** `trouver` : renvoie la clé YouTube, tout de suite ou plus tard. `preparer` : appelé quand la souris est restée assez longtemps. */
function attendreExtrait(source, cadre, trouver, preparer) {
  if (!souris.matches && source !== document.body) return;
  arreterExtrait();
  if (!extraits.oui) {
    if (cadre === $("toile") && calme.matches && !localStorage.getItem("seenly-extraits")) noteExtrait.textContent = "Extraits à activer dans ton compte";
    return;
  }
  const e = (extrait = { source, cadre, minuteries: [] });
  const partir = async () => {
    preparer?.();
    const cle = await trouver();
    if (extrait !== e) return;
    if (!cle) return noter(e, "Pas de bande-annonce pour ce titre");
    e.cle = cle;
    e.neuve = !cadre.lecteur;
    e.lecteur = preparerLecteur(cadre, cle);
    if (source === document.body && e.lecteur.pret && son.oui && !sonRefuse) { // on vient de toucher le titre : le son passe s'il est demandé tout de suite
      ordonner(e.lecteur, "unMute");
      ordonner(e.lecteur, "setVolume", 60);
      noterSon(e, true);
      e.minuteries.push(setTimeout(() => {
        if (e.joue) return;
        couperSon(e); // refusé, ou très lent : repartir sans, le son reviendra au démarrage s'il est permis
        ordonner(e.lecteur, "playVideo");
      }, 2000));
    }
    if (cadre === $("toile")) noteExtrait.textContent = "L'extrait arrive…";
    e.minuteries.push(setTimeout(() => {
      if (!e.lecteur.pret) montrerExtrait(e);
      else if (!e.joue && cadre === $("toile")) noteExtrait.textContent = "L'extrait arrive, YouTube passe peut-être une pub avant…"; // l'affiche reste devant
    }, SECOURS), setTimeout(() => {
      if (e.joue) return;
      noter(e, `YouTube n'a pas lancé l'extrait (code ${e.etat ?? "aucun"})`);
      jeterLecteur(e.lecteur); // le prochain repartira de zéro
    }, PATIENCE));
  };
  if (source === document.body) partir();
  else e.minuteries.push(setTimeout(partir, REPOS_SOURIS));
}
function noter(e, texte) {
  arreterExtrait();
  if (e.cadre === $("toile")) noteExtrait.textContent = texte;
}
/** L'image reste tant que la vidéo n'a pas vraiment démarré, et revient à la fin ou en cas d'erreur. */
addEventListener("message", ({ origin, source, data }) => {
  if (origin !== YOUTUBE) return;
  const l = [...lecteurs].find((x) => x.video.contentWindow === source);
  if (!l) return;
  let m;
  try { m = JSON.parse(data); } catch { return; }
  if (!l.pret && ["initialDelivery", "onReady", "alreadyInitialized"].includes(m.event)) {
    l.pret = true;
    ordonner(l, "addEventListener", "onStateChange");
    ordonner(l, "addEventListener", "onError");
    if (l.voulue) lancerVideo(l, l.voulue);
  }
  const e = extrait;
  if (e?.lecteur !== l || l.cle !== e.cle) return;
  const etat = m.event === "onStateChange" ? m.info : m.info?.playerState;
  if (m.event === "onError") return noter(e, "YouTube bloque l'extrait de ce titre");
  if (etat === 0 && e.joue) return finirExtrait(e);
  if (etat === 2 && e.sonore && e.joue) { // le navigateur refuse le son tant qu'on n'a pas cliqué dans la page
    sonRefuse = true;
    couperSon(e);
    ordonner(l, "playVideo");
    decadrer(l); // il remontre ses commandes en repartant
    e.minuteries.push(setTimeout(() => l.boite.classList.remove("decadre"), COMMANDES));
  } else if (etat === 3 || etat === -1) e.neuve = true; // la vidéo demandée se charge : un « lecture » reçu avant parlait de la précédente
  if (etat !== undefined) e.etat = etat;
  // Une pub se dit « en lecture » elle aussi, mais son temps part de zéro : l'extrait, lui, commence à DEBUT_EXTRAIT.
  const temps = m.info?.currentTime, saut = Math.abs(temps - e.temps) > 2;
  if (e.neuve && temps !== undefined) {
    if (temps > 0.3 && temps < DEBUT_EXTRAIT - 0.5) e.pub = true;
    else if (saut) e.pub = false;
    e.temps = temps;
  }
  if (!e.joue && e.neuve && !e.pub && temps > DEBUT_EXTRAIT + 0.1) {
    e.joue = true;
    l.boite.inert = true;
    l.boite.classList.remove("incertain");
    decadrer(l);
    e.minuteries.push(setTimeout(() => l.boite.classList.remove("decadre"), COMMANDES), setTimeout(montrerExtrait, MASQUE, e), setTimeout(finirExtrait, DUREE_EXTRAIT, e));
    if (e.lance && !e.sonore && son.oui && !sonRefuse) monterSon(e);
  }
});
/** Le centre de la vidéo passe juste hors du cadre, à gauche. Zoome si elle n'est pas assez large pour ça. */
function decadrer({ boite, video }) {
  const bord = 40; // la moitié du bouton de YouTube, et un peu d'air
  const zoom = Math.max(1.34, boite.clientWidth / (video.offsetWidth / 2 - bord));
  boite.style.setProperty("--zoom", zoom);
  boite.style.setProperty("--ecart", `${-boite.clientWidth / 2 - bord * zoom}px`);
  boite.classList.add("decadre");
}
function montrerExtrait(e) {
  if (e.lance) return;
  e.lance = true;
  noteExtrait.textContent = "";
  e.lecteur.boite.classList.toggle("incertain", !e.joue);
  e.lecteur.boite.classList.add("lance");
  if (!e.joue && !souris.matches) e.lecteur.boite.inert = false; // téléphone qui refuse de démarrer seul (économie d'énergie) : un doigt sur la vidéo suffit
  if (e.cadre === $("toile")) e.cadre.classList.add("joue");
  noterSon(e, !!e.sonore);
  if (e.joue && !e.sonore && son.oui && !sonRefuse) monterSon(e);
}
/** Le son monte en une seconde, sans surprise. */
function monterSon(e) {
  ordonner(e.lecteur, "setVolume", 0);
  ordonner(e.lecteur, "unMute");
  noterSon(e, true);
  for (let n = 1; n <= 6; n++) e.minuteries.push(setTimeout(() => extrait === e && e.sonore && ordonner(e.lecteur, "setVolume", n * 10), n * 160));
}
/** Un titre s'ouvre : l'image du haut (de gauche sur ordinateur) devient l'extrait. */
function extraitDuTitre(bande) {
  attendreExtrait(document.body, $("toile"), () => bande);
}
function finirExtrait(e) {
  if (extrait !== e) return;
  ordonner(e.lecteur, "mute");
  e.lecteur.boite.animate([{ opacity: 1 }, { opacity: 0 }], { duration: e.lance ? 600 : 0 }).finished.then(() => extrait === e && arreterExtrait(), () => {});
}
/** Ligne du classement ou ticket : l'extrait passe sur la toile. Il continue si la souris va le regarder. */
function survolerLigne(ligne, o) {
  projeterOeuvre(o);
  attendreExtrait(ligne, $("toile"), () => fiche(o.id).bande);
  ligne.onmouseleave = () => extrait?.source === ligne && !extrait.lecteur && arreterExtrait();
}
$("toile").onmouseenter = () => extrait?.cadre !== $("toile") && $("toile").dataset.image && attendreExtrait($("toile"), $("toile"), () => $("toile").bande);
$("toile").onmouseleave = () => extrait?.source === $("toile") && arreterExtrait();
/** L'extrait joue dans l'image même. */
function survolerImage(image, cadre, bande) {
  image.addEventListener("mouseenter", () => bande && !(extrait?.cadre === cadre && extrait.cle === bande) && attendreExtrait(image, cadre, () => bande));
  image.addEventListener("mouseleave", () => extrait?.source === image && arreterExtrait());
  return image;
}
/** Petite affiche : une carte s'ouvre par-dessus, avec l'extrait. `trouver` : fiche du titre, tout de suite ou plus tard. */
function survolerAffiche(affiche, titre, trouver) {
  affiche.addEventListener("mouseenter", () => {
    let f;
    attendreExtrait(affiche, $("ecran-apercu"), async () => (f = await trouver())?.bande, async () => {
      f = await trouver();
      if (extrait?.source !== affiche || !f?.bande) return;
      const place = affiche.getBoundingClientRect(), carte = $("apercu");
      $("ecran-apercu").querySelector(":scope > :is(img,.sans-image)")?.remove(); // sans toucher au lecteur : déplacé, il repartirait de zéro
      $("ecran-apercu").prepend(photo(f.fond ?? f.affiche, 780));
      $("titre-apercu").replaceChildren(el("strong", {}, titre), el("small", {}, generique(f)));
      carte.hidden = false;
      const garder = (x, taille, total) => Math.max(12, Math.min(x, total - taille - 12));
      carte.style.left = `${garder(place.left + place.width / 2 - carte.offsetWidth / 2, carte.offsetWidth, innerWidth)}px`;
      carte.style.top = `${garder(place.top + place.height / 2 - carte.offsetHeight / 2, carte.offsetHeight, innerHeight)}px`;
      carte.animate([{ opacity: 0, scale: 0.8 }, { opacity: 1, scale: 1 }], { duration: calme.matches ? 0 : 220, easing: "cubic-bezier(.2,.8,.2,1)" });
    });
  });
  affiche.addEventListener("mouseleave", () => extrait?.source === affiche && arreterExtrait());
  return affiche;
}
document.body.append(el("div", { id: "apercu", hidden: true, "aria-hidden": "true" }, el("div", { id: "ecran-apercu" }), el("p", { id: "titre-apercu" })));
addEventListener("scroll", () => {
  const cachee = !large.matches && extrait?.cadre === $("toile") && scrollY > $("toile").offsetHeight;
  if (cachee || !$("apercu").hidden) arreterExtrait();
}, { passive: true });
document.addEventListener("visibilitychange", () => document.hidden && arreterExtrait());

// --- Fiche d'un titre, avec les réponses de tous les membres ---

let autres; // avis des autres membres sur le titre ouvert, ou message en attendant
async function chargerReponses(id) {
  autres = "Chargement…";
  let recu;
  try {
    if (!Array.isArray(membres)) await lireMembres();
    recu = lire(await base.from("avis").select("*, membres(pseudo)").eq("oeuvre", id).in("membre", idsAmis()).order("place"));
    if (!reactions) await chargerReactions();
  } catch (e) {
    console.error(e);
    recu = "Réponses pas chargées. Vérifie ta connexion, puis rouvre ce titre.";
  }
  if (ici.ecran !== FICHE || ici.id !== id) return; // un autre titre a été ouvert entre-temps
  autres = recu;
  $("reponses")?.replaceWith(reponses(oeuvres.get(id)));
}
/** Réponses d'un membre : [question, texte], sans les questions laissées vides. */
function lignesAvis(a) {
  const gouts = a.gouts ?? {};
  return [
    ["Le plus plu", a.forts.join(", ")],
    ["Le moins plu", a.faibles.join(", ")],
    ["Ambiance", gouts.ambiances?.join(", ")],
    ["Film préféré", nomPrefere(a)],
    ["En veut encore", gouts.encore?.join(", ")],
    ["À revoir ?", a.revoir],
    ["En est à", a.ou_en],
    ["Commentaire", a.note],
  ].filter(([, texte]) => texte);
}
const listeAvis = (lignes) => el("dl", {}, ...lignes.flatMap(([question, texte]) => [el("dt", {}, question), el("dd", {}, texte)]));
function reponses(o) {
  const carte = (a, qui) => {
    const lignes = lignesAvis(a);
    return el("article", {},
      el("h4", {}, qui, el("small", {}, a.place === null ? "Pas encore placé" : `N° ${a.place}`)),
      lignes.length ? listeAvis(lignes) : el("p", {}, "Pas encore de réponse."),
      ...vueReactions(a.membre, o),
    );
  };
  return el("section", { id: "reponses" }, el("h3", {}, "Ce qu'on en pense"),
    ...(avis.has(o.id) ? [carte(avis.get(o.id), "Toi")] : []),
    ...(typeof autres === "string" ? [el("p", {}, autres)]
      : autres.length ? autres.map((a) => carte(a, el("button", { className: "lien", onclick: () => ouvrirAmi(a.membre) }, a.membres.pseudo)))
      : [el("p", {}, "Aucun de tes amis n'a encore ce titre dans sa liste.")]),
  );
}
function vueFiche(o) {
  const mien = avis.get(o.id);
  const f = fiche(o.id);
  const bouton = (texte, action, fort) => el("button", { className: fort ? "fort" : "", onclick: action }, texte);
  const enregistrer = (action, message) => () => tenter(async () => {
    const reponse = await action();
    afficher();
    return reponse ?? message;
  });
  const actions = mien
    ? [...(mien.place ? [el("button", { className: "fort", onclick: () => modifier(o.id) }, icone("crayon"), mien.revoir || mien.note || mien.forts.length || mien.faibles.length ? "Modifier mon avis" : "Donner mon avis")] : []),
       choixPlace(o, classes(o.type).map((a) => a.oeuvre)),
       ...choixSaga(o),
       el("button", { className: "supprimer", onclick: () => retirer(o) }, "Supprimer")]
    : [bouton("Je l'ai vu", enregistrer(() => ajouterVu({ type: o.type, titre: o.titre, cle: cleDe(o.id) }), "Choisis maintenant sa place."), true),
       envies.get(o.id)?.refus === false
         ? bouton("Retirer de ma liste", () => tenter(async () => { await oterEnvie(o); history.back(); return `« ${o.titre} » retiré.`; }))
         : bouton("Pourquoi pas", enregistrer(() => noterEnvie(o, { refus: false }), "Ajouté à ta liste « Pourquoi pas » ✓"))];
  return [
    el("div", { className: "actions" }, ...actions),
    ...presenter(f),
    ...(texteSuite(o) ? [el("p", { className: "petit" }, texteSuite(o))] : []),
    ...vuePrefere(o), ...vueEpisodes(o), ...vueFilmsEnPlus(o), ...detailOu(o), ...vuePersonnes(f), reponses(o),
  ];
}

// --- À découvrir : un paquet de cartes à faire glisser. Titres aimés par les amis, puis conseils de la fonction serveur ---

const SENS = {
  gauche: { texte: "Pas intéressé", touche: "ArrowLeft", x: -1, y: 0 },
  bas: { texte: "Je ne sais pas", touche: "ArrowDown", x: 0, y: 1 },
  haut: { texte: "Déjà vu", touche: "ArrowUp", x: 0, y: -1 },
  droite: { texte: "Pourquoi pas", touche: "ArrowRight", x: 1, y: 0 },
};
const RECHERCHE = "Recherche de titres pour toi…";
let amis = []; // avis classés des autres membres
const conseils = new Map(); // catégorie → conseils reçus, ou message
const ecartees = new Set(); // cartes jouées, le temps que la base réponde
const rendues = new Set(); // cartes annulées, le temps que la base réponde
const epuisees = new Set(); // catégories où la fonction n'a plus rien de neuf

// « Je ne sais pas » : retenu dans la base (passees.sql), pour ne revenir sur aucun appareil. Gardé ici tant que la base ne l'a pas.
const PASSEES = () => `seenly-passees-${moi}`;
const locales = () => JSON.parse(localStorage.getItem(PASSEES()) ?? "{}");
const garderLocales = (cles) => localStorage.setItem(PASSEES(), JSON.stringify(cles));
let passees = new Set();
const envoyerPassees = async (cles) => {
  lire(await base.from("passees").upsert(cles.map((cle) => ({ membre: moi, cle })), { ignoreDuplicates: true }));
  garderLocales(Object.fromEntries(Object.entries(locales()).filter(([cle]) => !cles.includes(cle))));
};
async function chargerPassees() {
  const pour = moi;
  try {
    const recues = lire(await base.from("passees").select("cle").eq("membre", moi).order("quand", { ascending: false }));
    if (pour !== moi) return;
    const ici = Object.keys(locales());
    passees = new Set([...recues.map((p) => p.cle), ...ici]);
    if (ici.length) await envoyerPassees(ici);
  } catch (e) {
    console.error(e);
    if (pour === moi) for (const cle of Object.keys(locales())) passees.add(cle);
  }
}
/** Tous les noms sous lesquels une même affiche peut revenir : son numéro TMDB, l'œuvre d'un ami, sa saga. */
const clesDe = (c) => [...new Set([c.cle, ...(c.oeuvre ? [`oeuvre/${c.oeuvre}`] : []), ...(c.saga?.id ? [`saga/${c.saga.id}`] : [])])];
function passer(c, oui) {
  const cles = clesDe(c), reste = locales();
  for (const cle of cles) {
    passees[oui ? "add" : "delete"](cle);
    if (oui) reste[cle] = Date.now();
    else delete reste[cle];
  }
  garderLocales(reste);
  travaux = travaux.then(async () => {
    try {
      if (oui) await envoyerPassees(cles);
      else lire(await base.from("passees").delete().eq("membre", moi).in("cle", cles));
    } catch (e) {
      console.error(e); // gardé sur cet appareil, renvoyé à la prochaine ouverture
    }
  });
}
/** Tout ce à quoi j'ai répondu, sous tous ses noms : vu, « Pourquoi pas », « Pas intéressé ». */
function repondues() {
  const cles = new Set([...avis.values()].flatMap((a) => a.gouts?.films ?? []).map((x) => `movie/${x.id}`)); // rangés dans une saga
  for (const id of [...avis.keys(), ...envies.keys()]) {
    const cle = cleDe(id);
    if (!rendues.has(cle)) for (const x of clesDe({ cle, oeuvre: id, saga: fiche(id).saga })) cles.add(x);
  }
  return cles;
}
const dejaRepondu = (c, faites) => ecartees.has(c.cle) || clesDe(c).some((cle) => faites.has(cle) || passees.has(cle));

async function chargerConseils(type, suite = false) {
  const deja = conseils.get(type);
  if (deja === RECHERCHE || enRenfort.has(type) || (Array.isArray(deja) && deja.length && !suite)) return;
  if (suite) enRenfort.add(type);
  else conseils.set(type, RECHERCHE);
  const pour = moi;
  const connues = Array.isArray(deja) ? deja : [];
  const sauf = [...new Set([...passees, ...ecartees, ...connues.map((c) => c.tmdb)])].filter((c) => /^(movie|tv)\//.test(c)).slice(-1000);
  const [avisAmis, recus] = await Promise.allSettled([
    suite ? null : charger().then(async () => { if (!Array.isArray(membres)) await lireMembres(); }).then(() => base.from("avis").select("*, membres(pseudo)").in("membre", idsAmis()).not("place", "is", null)).then(lire),
    base.functions.invoke("plateformes", { body: { conseils: type, sauf } }).then(lire),
  ]);
  enRenfort.delete(type);
  if (pour !== moi) return; // déconnexion entre-temps
  for (const r of [avisAmis, recus]) if (r.reason) console.error(r.reason);
  if (avisAmis.value) amis = avisAmis.value;
  const neufs = (recus.value ?? []).filter((c) => !sauf.includes(c.tmdb));
  if (recus.value && !neufs.length) epuisees.add(type);
  conseils.set(type, recus.value || connues.length ? [...connues, ...neufs] : "Conseils pas chargés. Vérifie ta connexion et réessaie.");
  if (ici.vue === DECOUVRIR && !ici.ecran) afficher();
}
const enRenfort = new Set(); // catégories dont on cherche la suite

/** Numéro TMDB d'une œuvre, comme « movie/27205 » ; à défaut, le sien. */
function cleDe(id) {
  const p = plateformes.get(id);
  return p?.tmdb ? `${p.genre}/${p.tmdb}` : numeros.get(id) ?? `oeuvre/${id}`;
}
const numeros = new Map(); // id de l'œuvre → numéro TMDB choisi, tant que sa fiche n'est pas arrivée
/** Titres que je n'ai pas, dans la première moitié du classement d'un ami qui ne l'a pas abandonné : [numéro, avis des amis]. */
function aimesParAmis(type) {
  const siens = amis.filter((a) => oeuvres.get(a.oeuvre)?.type === type);
  const total = {};
  for (const a of siens) total[a.membre] = (total[a.membre] ?? 0) + 1;
  const trouves = new Map();
  for (const a of siens.sort(parPlace)) {
    if (((avis.has(a.oeuvre) || envies.has(a.oeuvre)) && !rendues.has(cleDe(a.oeuvre))) || a.place > Math.ceil(total[a.membre] / 2)) continue;
    trouves.set(a.oeuvre, [...(trouves.get(a.oeuvre) ?? []), a]);
  }
  return [...trouves].sort(([, x], [, y]) => y.length - x.length || x[0].place - y[0].place);
}
/** Cartes restantes d'une catégorie, dans l'ordre. */
function paquet(type) {
  const desAmis = aimesParAmis(type).map(([id, leurs]) => ({
    streaming: [], achat: [], genres: [], ...plateformes.get(id), ...fiche(id), cle: cleDe(id), oeuvre: id, titre: oeuvres.get(id).titre,
    raison: "Aimé par " + leurs.map((a) => `${a.membres.pseudo} (n° ${a.place})`).join(", "),
  }));
  const recus = conseils.get(type), faites = repondues(), posees = new Set();
  return [...desAmis, ...(Array.isArray(recus) ? recus : []).map((c) => ({ ...c, cle: c.tmdb }))].filter((c) => {
    const cles = clesDe(c);
    if (dejaRepondu(c, faites) || cles.some((cle) => posees.has(cle))) return false; // une affiche par saga
    for (const cle of cles) posees.add(cle);
    return true;
  }).map((c) => ({ ...c, type }));
}

const scene = el("div", { id: "scene" });
const pile = el("div", { id: "pile" });
const bilan = el("p", { id: "bilan", role: "status" });
const listeEnvies = el("button", { id: "envies", onclick: () => aller({ ecran: ENVIES }) });
scene.append(
  el("div", { id: "lueur", "aria-hidden": "true" }), el("div", { className: "tete" }, listeEnvies), pile, bilan,
  el("div", { className: "gestes" }, ...Object.entries(SENS).map(([sens, s]) => el("button", { className: sens, onclick: () => lancer(sens) }, icone(sens), s.texte))));
// Sur iPhone, la page descend avec le doigt malgré touch-action. On l'en empêche, sauf pour lire un résumé plus long que la carte.
scene.addEventListener("touchmove", (e) => {
  const texte = e.target.closest(".retournee .verso");
  if (e.cancelable && !(texte?.scrollHeight > texte?.clientHeight)) e.preventDefault();
}, { passive: false });

function afficherPaquet() {
  affiche = null;
  if ($("volet").firstChild !== scene) $("volet").replaceChildren(scene);
  const cartes = paquet(ici.type);
  const devant = cartes.slice(0, 3);
  for (const n of [...pile.children]) if (!n.classList.contains("partie") && !devant.some((c) => c.cle === n.dataset.cle)) n.remove();
  devant.forEach((c, rang) => {
    const n = [...pile.children].find((x) => x.dataset.cle === c.cle && !x.classList.contains("partie")) ?? pile.appendChild(creerCarte(c));
    n.style.setProperty("--rang", rang);
    n.style.zIndex = 3 - rang;
    n.inert = rang > 0;
  });
  const recus = conseils.get(ici.type);
  if (!devant.length) pile.append(finDuPaquet(recus));
  const voulues = [...envies.values()].filter((e) => !e.refus).length;
  listeEnvies.textContent = `Pourquoi pas (${voulues})`;
  for (const b of scene.querySelectorAll(".gestes button")) b.disabled = !devant.length;
  projeter(devant[0] ?? {});
  if (cartes.length < 5 && Array.isArray(recus) && !epuisees.has(ici.type) && classes(ici.type).length) chargerConseils(ici.type, true);
  if (devant.length) montrerGestes(pile.querySelector(".carte:not([inert],.partie)"));
}
function finDuPaquet(recus) {
  const cherche = recus === undefined || recus === RECHERCHE || enRenfort.has(ici.type);
  const texte = cherche ? RECHERCHE : typeof recus === "string" ? recus
    : classes(ici.type).length ? "Tu as fait le tour ! Place d'autres titres dans ton classement pour recevoir de nouvelles idées." : "Classe au moins un titre de cette catégorie pour recevoir des conseils.";
  const recommencer = () => {
    if (Array.isArray(recus)) {
      passees.clear();
      localStorage.removeItem(PASSEES());
      travaux = travaux.then(async () => lire(await base.from("passees").delete().eq("membre", moi))).catch((e) => { console.error(e); dire(ECHEC, true); });
    }
    epuisees.delete(ici.type);
    conseils.delete(ici.type);
    chargerConseils(ici.type);
    afficher();
  };
  return el("div", { className: "carte vide" + (cherche ? " cherche" : "") }, el("p", {}, texte),
    ...(cherche || !classes(ici.type).length || (Array.isArray(recus) && !passees.size) ? [] : [el("button", { className: "fort", onclick: recommencer }, typeof recus === "string" ? "Réessayer" : "Revoir les « Je ne sais pas »")]));
}
function creerCarte(c) {
  const carte = el("article", { className: "carte", tabIndex: 0, "aria-label": `${c.titre}. ${c.raison}. Entrée : lire le résumé. Flèches : répondre.` },
    el("div", { className: "volte" },
      el("div", { className: "recto" }, photo(c.affiche, 780),
        el("div", { className: "legende" }, el("p", {}, c.raison), el("h2", {}, c.titre), el("p", {}, [c.annee, c.duree, c.genres[0]].filter(Boolean).join(", ")), el("p", {}, resumeOu(c)))),
      el("div", { className: "verso" }, el("h2", {}, c.titre), el("p", {}, generique(c)), el("p", {}, c.resume || "Pas de résumé en français."),
        el("dl", {}, el("dt", {}, "Genres"), el("dd", {}, c.genres.join(", ")), el("dt", {}, "En streaming"), el("dd", {}, c.streaming.join(", ") || "Aucune plateforme"), ...(c.saga ? [el("dt", {}, "Saga"), el("dd", {}, c.saga.nom ?? c.saga)] : [])))),
    ...Object.entries(SENS).map(([sens, s]) => el("span", { className: `tampon ${sens}`, "aria-hidden": "true" }, s.texte)));
  carte.dataset.cle = c.cle;
  carte.titre = c; // la carte garde son titre pour lancer()
  rendreGlissante(carte);
  survolerImage(carte, carte.querySelector(".recto"), c.bande);
  return carte;
}
/** Montre où va la carte : tampon, lumière de la salle et carte suivante suivent `force`, de 0 à 1. */
function viser(sens, force) {
  if (force) scene.dataset.sens = sens;
  scene.style.setProperty("--force", force);
}
const REPOS = { translate: "0px 0px", rotate: "0deg" };
const REBOND = "linear(0,.42 12%,.86 24%,1.09 35%,1.11 42%,1.02 58%,.99 70%,1)";
const RESSORT = CSS.supports("transition-timing-function", REBOND) ? REBOND : "ease-out"; // iOS avant 17.2
function rendreGlissante(carte) {
  let g = null; // geste en cours
  const seuil = () => Math.min(130, carte.offsetWidth * 0.32);
  carte.onpointerdown = (e) => {
    if (e.button || g) return;
    arreterExtrait();
    carte.dataset.touchee = "oui"; // arrête la démonstration
    for (const a of carte.getAnimations()) a.cancel();
    const cadre = carte.getBoundingClientRect();
    g = { x: e.clientX, y: e.clientY, t: e.timeStamp, debut: e.timeStamp, dx: 0, dy: 0, vx: 0, vy: 0, prise: e.clientY < cadre.top + cadre.height / 2 ? 1 : -1 };
    carte.setPointerCapture(e.pointerId);
    scene.classList.add("en-main");
  };
  carte.onpointermove = (e) => {
    if (!g) return;
    const dx = e.clientX - g.x, dy = e.clientY - g.y, dt = Math.max(1, e.timeStamp - g.t);
    Object.assign(g, { vx: g.vx * 0.6 + ((dx - g.dx) / dt) * 0.4, vy: g.vy * 0.6 + ((dy - g.dy) / dt) * 0.4, dx, dy, t: e.timeStamp });
    if (Math.hypot(dx, dy) < 6) return;
    carte.style.translate = `${dx}px ${dy}px`;
    carte.style.rotate = `${(dx / 18) * g.prise}deg`;
    viser((carte.dataset.sens = vers(dx, dy)), Math.min(1, Math.hypot(dx, dy) / seuil()));
  };
  const vers = (dx, dy) => (Math.abs(dx) > Math.abs(dy) ? (dx > 0 ? "droite" : "gauche") : dy > 0 ? "bas" : "haut");
  const lacher = (e) => {
    if (!g) return;
    const { dx, dy, vx, vy, t, debut } = g;
    g = null;
    scene.classList.remove("en-main");
    const loin = Math.hypot(dx, dy), sens = vers(dx, dy);
    // Vitesse dans le sens du geste, en pixels par milliseconde ; nulle si la carte était tenue immobile.

    const elan = e.timeStamp - t < 120 ? vx * SENS[sens].x + vy * SENS[sens].y : 0;
    if (e.type === "pointerup" && (loin >= seuil() || (elan > 0.5 && loin > 30)) && elan > -0.2) return lancer(sens);
    viser(sens, 0);
    if (loin <= 6 && e.type === "pointerup" && t - debut < 500) return carte.classList.toggle("retournee");
    const depuis = { translate: carte.style.translate || REPOS.translate, rotate: carte.style.rotate || REPOS.rotate };
    carte.style.translate = carte.style.rotate = "";
    carte.animate([depuis, REPOS], { duration: calme.matches ? 0 : 620, easing: RESSORT });
  };
  carte.onpointerup = carte.onpointercancel = lacher;
}
// Trajectoire de sortie selon le sens. l, h : taille de la carte ; x, y : là où elle a été lâchée.
const SORTIES = {
  droite: (l, h, x, y) => [{ translate: `${l * 1.6 + innerWidth / 3}px ${y - h * 0.1}px`, rotate: "26deg" }], // s'envole
  gauche: (l, h, x, y) => [{ translate: `${Math.min(x, 0) - l * 0.35}px ${y - h * 0.05}px`, rotate: "-12deg", offset: 0.3 }, { translate: `${-l * 0.9}px ${innerHeight}px`, rotate: "-62deg", filter: "grayscale(1) brightness(.45)" }], // tombe
  haut: (l, h, x) => [{ translate: `${x * 0.3}px ${-h * 1.3}px`, scale: 0.45 }], // part dans le projecteur
  bas: (l, h, x) => [{ translate: `${x * 0.3}px ${h * 0.4}px`, scale: 0.94, zIndex: 9, opacity: 1, offset: 0.5 }, { translate: `${x * 0.2}px ${h * 0.36}px`, scale: 0.9, zIndex: 0, opacity: 1, offset: 0.52 }, { translate: "0px 34px", scale: 0.86, zIndex: 0, opacity: 0 }], // repasse sous le paquet
};
let derniere = null; // dernière carte jouée, pour « Annuler »
let travaux = Promise.resolve(); // enregistrements, un par un et dans l'ordre
function lancer(sens) {
  const carte = pile.querySelector(".carte:not(.partie,.vide,[inert])");
  if (!carte) return;
  arreterExtrait();
  const c = carte.titre;
  const depart = { translate: carte.style.translate || REPOS.translate, rotate: carte.style.rotate || REPOS.rotate, scale: 1, zIndex: 9 };
  const [x, y] = depart.translate.split(" ").map(parseFloat);
  carte.classList.add("partie");
  carte.inert = true;
  carte.dataset.sens = sens;
  carte.animate([depart, ...SORTIES[sens](carte.offsetWidth, carte.offsetHeight, x, y ?? 0)], { duration: calme.matches ? 0 : sens === "gauche" || sens === "bas" ? 620 : 460, easing: "cubic-bezier(.4,.05,.6,1)", fill: "forwards" })
    .finished.finally(() => carte.remove());
  viser(sens, 1);
  setTimeout(() => scene.classList.contains("en-main") || viser(sens, 0), 160);
  const arrivee = { droite: listeEnvies, haut: $("vues").firstChild }[sens];
  if (!calme.matches) arrivee?.animate([{ scale: 1 }, { scale: 1.22 }, { scale: 1 }], { duration: 420, delay: 260, easing: "ease-out" });
  if (navigator.vibrate) navigator.vibrate(12);
  jouer(c, sens);
}
/** Œuvre du catalogue qui correspond à une carte ou à un résultat de recherche. Même nom mais autre numéro : c'est un autre titre. */
function oeuvreDe(c) {
  const cle = c.cle ?? c.tmdb, memes = [...oeuvres.values()].filter((o) => o.type === c.type);
  return memes.find((o) => o.titre.toLowerCase() === c.titre.toLowerCase() && (!cle || [cle, `oeuvre/${o.id}`].includes(cleDe(o.id))))
    ?? memes.find((o) => cleDe(o.id) === cle && (avis.has(o.id) || envies.has(o.id) || !/\(saga\)$/i.test(o.titre)));
}
function jouer(c, sens) {
  if (sens === "bas") passer(c, true);
  else ecartees.add(c.cle);
  derniere = { c, sens };
  bilan.replaceChildren(el("span", {}, `${c.titre} : ${SENS[sens].texte.toLowerCase()}`), el("button", { onclick: annuler }, "Annuler"),
    ...(sens === "haut" && (c.saga || c.cle.startsWith("tv/")) ? [el("button", { onclick: () => tenter(preciser) }, "Tout vu ?")] : []));
  afficherPaquet();
  if (sens === "bas") return;
  travaux = travaux.then(async () => {
    try {
      await (sens === "haut" ? ajouterTitre(c.type, c.titre, c) : envier(c.type, c.titre, sens === "gauche", c));
      if (ici.vue === DECOUVRIR && !ici.ecran) afficher();
    } catch (e) {
      console.error(e);
      dire(ECHEC, true);
      if (derniere?.c === c) derniere = null;
      bilan.replaceChildren();
      rendre(c, sens);
    }
  });
}
/** Après un « Déjà vu » : où en est-on dans la série ou la saga ? */
async function preciser() {
  const { c } = derniere;
  await travaux;
  const o = oeuvreDe(c);
  if (!avis.has(o?.id)) return "";
  const message = await ajouterVu(c, o);
  if (message === RIEN) return "";
  if (derniere?.c === c) derniere = null;
  bilan.replaceChildren();
  return message ?? "C'est noté ✓";
}
function annuler() {
  if (!derniere) return;
  const { c, sens } = derniere;
  derniere = null;
  bilan.replaceChildren();
  if (sens === "bas") passer(c, false);
  else rendues.add(c.cle);
  rendre(c, sens);
  if (sens === "bas") return;
  travaux = travaux.then(async () => {
    try {
      const o = oeuvreDe(c);
      if (sens === "haut") await oterAvis(o);
      else await oterEnvie(o);
    } catch (e) {
      console.error(e);
      dire(ECHEC, true);
      ecartees.add(c.cle);
    }
    rendues.delete(c.cle);
    afficher();
  });
}
/** Remet une carte sur le dessus : elle revient par où elle est partie. */
function rendre(c, sens) {
  ecartees.delete(c.cle);
  if (ici.vue !== DECOUVRIR || ici.ecran || ici.type !== c.type) return;
  afficherPaquet();
  const carte = [...pile.children].find((n) => n.dataset.cle === c.cle && !n.classList.contains("partie"));
  carte?.animate([{ translate: `${SENS[sens].x * innerWidth}px ${SENS[sens].y * innerHeight * 0.9}px`, rotate: `${SENS[sens].x * 24}deg` }, REPOS], { duration: calme.matches ? 0 : 720, easing: RESSORT });
}
/** Première visite : la carte montre elle-même les quatre gestes. */
async function montrerGestes(carte) {
  if (calme.matches || localStorage.getItem("seenly-gestes")) return;
  localStorage.setItem("seenly-gestes", "vus");
  await new Promise((r) => setTimeout(r, 900));
  for (const sens of ["droite", "gauche", "haut", "bas"]) {
    if (carte.dataset.touchee || !carte.isConnected || carte.classList.contains("partie")) return;
    const { x, y } = SENS[sens];
    const la = { translate: `${x * 54}px ${y * 54}px`, rotate: `${x * 6}deg` };
    viser((carte.dataset.sens = sens), 1);
    await carte.animate([REPOS, { ...la, offset: 0.35 }, { ...la, offset: 0.7 }, REPOS], { duration: 1050, easing: "ease-in-out" }).finished.catch(() => {});
    if (!scene.classList.contains("en-main")) viser(sens, 0);
  }
}
addEventListener("keydown", (e) => {
  if (ici.vue !== DECOUVRIR || ici.ecran || $("appli").hidden || e.repeat || e.ctrlKey || e.metaKey || e.altKey) return;
  const carte = pile.querySelector(".carte:not(.partie,.vide,[inert])");
  const sens = Object.keys(SENS).find((s) => SENS[s].touche === e.key);
  if (sens && carte) {
    e.preventDefault();
    carte.dataset.touchee = "oui";
    lancer(sens);
  } else if (["Enter", " "].includes(e.key) && document.activeElement === carte) {
    e.preventDefault();
    carte.classList.toggle("retournee");
  }
});

// --- « Pourquoi pas » : la liste des titres à voir un jour ---

async function noterEnvie(o, valeurs) {
  envies.set(o.id, lire(await base.from("envies").upsert({ membre: moi, oeuvre: o.id, ...valeurs }).select().single()));
}
async function oterEnvie(o) {
  lire(await base.from("envies").delete().eq("membre", moi).eq("oeuvre", o.id));
  envies.delete(o.id);
  if (!avis.has(o.id)) await quitterCatalogue(o);
}
async function envier(type, titre, refus, c) {
  const o = await trouverOeuvre(type, titre, c);
  if (avis.has(o.id)) return;
  await noterEnvie(o, { refus });
  chargerPlateformes();
}
function vueEnvies() {
  const parType = (refus) => TYPES.map((t) => [t, [...envies.values()].filter((e) => e.refus === refus).map((e) => oeuvres.get(e.oeuvre)).filter((o) => o.type === t).sort((a, b) => a.titre.localeCompare(b.titre, "fr"))]).filter(([, l]) => l.length);
  const voulues = parType(false);
  const refus = parType(true).flatMap(([, l]) => l);
  const reproposer = (o) =>
    tenter(async () => {
      await oterEnvie(o);
      conseils.delete(o.type);
      epuisees.delete(o.type);
      ecartees.delete(cleDe(o.id));
      afficher();
      return `« ${o.titre} » peut à nouveau t'être proposé.`;
    });
  return [
    el("h2", {}, "Pourquoi pas"),
    ...(voulues.length ? [] : [el("p", {}, "Ta liste est vide. Dans « À découvrir », fais glisser une carte vers la droite pour la garder ici.")]),
    ...voulues.map(([type, liste]) => el("section", {}, el("h3", {}, nomType(type), el("small", {}, ` ${liste.length}`)),
      el("ul", { className: "seances" }, ...liste.map((o) => el("li", {},
        survolerAffiche(el("button", { onclick: () => aller({ ecran: FICHE, id: o.id }) }, photo(fiche(o.id).fond ?? fiche(o.id).affiche, 300), el("strong", {}, o.titre), el("small", {}, sousTitre(o))), o.titre, () => fiche(o.id))))))),
    ...(refus.length ? [el("details", {}, el("summary", {}, `Pas intéressé (${refus.length})`),
      el("ul", { className: "refus" }, ...refus.map((o) => el("li", {}, o.titre, el("button", { "aria-label": `Proposer à nouveau ${o.titre}`, onclick: () => reproposer(o) }, "Reproposer")))))] : []),
  ];
}

// --- À voir : épisode suivant de chaque série, sorties à venir. Les épisodes se cochent un par un (episodes.sql) ---

const vus = new Map(); // id de l'œuvre → { quand, saisons: Map(saison → Set des épisodes vus) }
let suivi = false; // mes épisodes vus sont chargés
let coches = 0, cochesEnCours = 0; // pour ne pas écraser une coche pas encore enregistrée
async function chargerVus() {
  const avant = coches, pour = moi;
  try {
    const lignes = lire(await base.from("progression").select("oeuvre, saison, vus, dernier").eq("membre", moi));
    if (pour !== moi || avant !== coches || cochesEnCours) return;
    vus.clear();
    for (const l of lignes) {
      const v = vusDe(l.oeuvre);
      v.saisons.set(l.saison, new Set(l.vus));
      if (l.dernier > v.quand) v.quand = l.dernier;
    }
    suivi = true;
  } catch (e) {
    console.error(e); // le reste de l'appli marche sans
  }
}
function vusDe(id) {
  if (!vus.has(id)) vus.set(id, { quand: "", saisons: new Map() });
  return vus.get(id);
}
const estVu = (id, [saison, n]) => !!vus.get(id)?.saisons.get(saison)?.has(n);
const commence = (id) => [...(vus.get(id)?.saisons.values() ?? [])].some((s) => s.size);
const dateDuJour = () => new Date().toLocaleDateString("sv"); // aaaa-mm-jj, à l'heure d'ici
/** Épisodes déjà diffusés d'une série, dans l'ordre : [saison, numéro]. */
const diffuses = (id) => sortisDe(fiche(id));
function sortisDe({ saisons = [], dernier, prochain }) {
  const fin = prochain?.saison && prochain.date <= dateDuJour() ? prochain : dernier;
  const sorti = (s, n) =>
    fin?.saison ? s < fin.saison || (s === fin.saison && n <= fin.episode)
    : fin && prochain?.saison ? s < prochain.saison || (s === prochain.saison && n < prochain.episode)
    : !!fin; // le dernier diffusé est un épisode spécial
  return saisons.flatMap(([s, premier, nombre]) => Array.from({ length: nombre }, (_, i) => [s, premier + i])).filter(([s, n]) => sorti(s, n));
}
/** Ce qui reste après le dernier épisode vu : un épisode sauté ne bloque pas la suite. */
function restants(id) {
  const tous = diffuses(id);
  return tous.slice(tous.findLastIndex((e) => estVu(id, e)) + 1);
}
const suivant = (id) => restants(id)[0];
const nomEpisode = ([s, n], id) => (fiche(id).films ? `Film ${n}` : `Saison ${s}, épisode ${n}`);

const saisonsLues = new Map(); // « 1396/2 » → épisodes, ou null tant qu'ils ne sont pas là
const cleSaison = (id, s) => !fiche(id).films && `${plateformes.get(id)?.tmdb}/${s}`;
const detailEpisode = (id, [s, n]) => fiche(id).films?.[n - 1] ?? saisonsLues.get(cleSaison(id, s))?.find((e) => e.n === n);
/** Noms et dates des épisodes. Sans eux, l'appli affiche les numéros. */
async function lireSaisons(cles) {
  const aLire = [...new Set(cles)].filter((c) => c && !saisonsLues.has(c));
  for (const c of aLire) saisonsLues.set(c, null);
  for (let i = 0; i < aLire.length; i += 20) {
    const lot = aLire.slice(i, i + 20);
    try {
      const recues = lire(await base.functions.invoke("plateformes", { body: { saisons: lot } }));
      lot.forEach((c, k) => (recues[k] ? saisonsLues.set(c, recues[k].episodes) : saisonsLues.delete(c)));
    } catch (e) {
      console.error(e);
      setTimeout(() => lot.forEach((c) => saisonsLues.delete(c)), 30000); // pas de nouvel essai en boucle
      continue;
    }
    for (const id of vuesOuvertes()) poserNoms(id);
  }
}
const vuesOuvertes = () => new Set([...document.querySelectorAll("[data-noms]")].map((n) => +n.dataset.noms.split("/")[0]));
/** Sans tout réafficher : une place est peut-être en cours de choix. */
function poserNoms(id) {
  for (const n of document.querySelectorAll(`[data-noms^="${id}/"]`)) {
    const [, s, e] = n.dataset.noms.split("/").map(Number);
    n.textContent = n.dataset.date ? texteDate(id, [s, e]) : detailEpisode(id, [s, e])?.nom ?? n.textContent;
  }
}
const texteDate = (id, e) => { const d = detailEpisode(id, e)?.date; return d ? jourDe(d).toLocaleDateString(LIEU, { day: "numeric", month: "long", year: "numeric" }) : ""; };
const jourDe = (date) => new Date(`${date}T12:00`);

/** Coche ou décoche tout de suite, puis enregistre. `quand` vide : vu avant d'être noté ici. */
function cocher(o, liste, oui, quand = new Date().toISOString()) {
  liste = liste.filter((e) => estVu(o.id, e) !== oui);
  const v = vusDe(o.id);
  const poser = (x) => liste.forEach(([s, n]) => {
    if (!v.saisons.has(s)) v.saisons.set(s, new Set());
    v.saisons.get(s)[x ? "add" : "delete"](n);
  });
  poser(oui);
  if (oui && quand) v.quand = quand;
  coches++;
  cochesEnCours++;
  const repere = document.activeElement?.dataset.coche;
  afficher();
  if (repere) document.querySelector(`[data-coche="${repere}"]`)?.focus({ preventScroll: true });
  travaux = travaux.then(async () => {
    try {
      if (oui) lire(await base.from("episodes").upsert(liste.map(([saison, episode]) => ({ membre: moi, oeuvre: o.id, saison, episode, vu_le: quand })), { ignoreDuplicates: true }));
      else for (const s of new Set(liste.map(([x]) => x)))
        lire(await base.from("episodes").delete().eq("membre", moi).eq("oeuvre", o.id).eq("saison", s).in("episode", liste.filter(([x]) => x === s).map(([, n]) => n)));
    } catch (e) {
      console.error(e);
      poser(!oui);
      dire(ECHEC, true);
      if (ici.ecran === FICHE || (ici.vue === A_VOIR && !ici.ecran)) afficher();
    }
    cochesEnCours--;
  });
}

let ordre = []; // des tickets, gardé tant qu'on reste sur la page : un ticket déchiré ne change pas de place
let toutesPerdues = false; // « Où en es-tu ? » déplié
let enSalle = null; // titre qui éclaire la page
function vueAVoir() {
  enSalle = null;
  if (!suivi) return [el("h2", {}, "À voir"), el("p", {}, "Tes épisodes ne sont pas chargés. Vérifie ta connexion et réessaie."),
    el("div", { className: "choix" }, el("button", { className: "fort", onclick: async () => { await chargerVus(); afficher(); } }, "Réessayer"))];
  const suivies = [...oeuvres.values()].filter((o) => (avis.has(o.id) || envies.get(o.id)?.refus === false || commence(o.id)) && !envies.get(o.id)?.refus && avis.get(o.id)?.revoir !== "Abandonné");
  const series = suivies.filter((o) => fiche(o.id).saisons?.length);
  const enCours = series.filter((o) => commence(o.id));
  const rang = (o) => (ordre.includes(o.id) ? ordre.indexOf(o.id) : Infinity);
  const tickets = enCours.filter((o) => suivant(o.id)).sort((a, b) => rang(a) - rang(b) || vus.get(b.id).quand.localeCompare(vus.get(a.id).quand));
  ordre = [...new Set([...ordre, ...tickets.map((o) => o.id)])];
  const finies = enCours.filter((o) => !suivant(o.id) && fiche(o.id).finie && !avis.has(o.id) && !(fiche(o.id).films && [...avis.keys()].some((id) => fiche(id).saga?.id === fiche(o.id).saga?.id))); // ses films sont déjà classés un par un
  const perdues = series.filter((o) => !commence(o.id) && [PAS_FINI, A_JOUR].includes(avis.get(o.id)?.revoir) && diffuses(o.id).length);
  const nouvelles = series.filter((o) => !commence(o.id) && !avis.has(o.id) && diffuses(o.id).length);
  const sorties = suivies.filter((o) => fiche(o.id).prochain?.date >= dateDuJour()).sort((a, b) => fiche(a.id).prochain.date.localeCompare(fiche(b.id).prochain.date));
  enSalle = tickets[0] ?? sorties[0] ?? null;
  lireSaisons(tickets.map((o) => cleSaison(o.id, suivant(o.id)[0])));
  const partie = (titre, ...corps) => el("section", {}, el("h3", {}, titre), ...corps);
  return [
    el("h2", {}, "À voir"), ...invitationNotifs(),
    tickets.length ? el("ul", { className: "tickets" }, ...tickets.map(ticket))
      : (sorties.length || perdues.length || nouvelles.length ? (x) => x : endormi)(el("p", {}, perdues.length ? "Dis où tu en es dans une série : l'épisode suivant s'affichera ici."
        : nouvelles.length || enCours.length ? "Aucun épisode en attente. Commence une série, ou reviens à la prochaine sortie."
        : "Aucune série en cours. Garde une série dans « Pourquoi pas », ou coche un épisode sur sa fiche.")),
    ...(finies.length ? [partie("Finies, à classer", el("ul", { className: "lignes" }, ...finies.map((o) => el("li", {}, titreSimple(o, "Tu as tout vu."),
      el("button", { className: "fort", "aria-label": `Classer ${o.titre}`, onclick: () => tenter(async () => { await ajouterTitre(o.type, o.titre); aller({ vue: CLASSEMENT, type: o.type }); return "Choisis maintenant sa place."; }) }, "Classer")))))] : []),
    ...(perdues.length ? [partie("Où en es-tu ?", el("p", { className: "petit" }, "Choisis le dernier épisode que tu as vu. Ceux d'avant seront cochés aussi."), el("ul", { className: "lignes" }, ...perdues.slice(0, toutesPerdues ? undefined : 3).map(situer)),
      ...(perdues.length > 3 && !toutesPerdues ? [el("button", { onclick: () => { toutesPerdues = true; afficher(); } }, `Voir les ${perdues.length} séries`)] : []))] : []),
    ...(sorties.length ? [partie("Sorties à venir", el("ol", { className: "programme" }, ...sorties.map(sortie)))] : []),
    ...(nouvelles.length ? [partie("À commencer", el("ul", { className: "seances" }, ...nouvelles.map((o) => el("li", {},
      survolerAffiche(el("button", { onclick: () => aller({ ecran: FICHE, id: o.id }) }, photo(fiche(o.id).fond ?? fiche(o.id).affiche, 300), el("strong", {}, o.titre), el("small", {}, [fiche(o.id).duree, texteOu(o.id)].filter(Boolean).join(". "))), o.titre, () => fiche(o.id))))))] : []),
  ];
}
const titreSimple = (o, ...texte) => el("button", { className: "nom", onclick: () => aller({ ecran: FICHE, id: o.id }) }, el("strong", {}, o.titre), el("small", {}, ...texte));
function ticket(o) {
  const e = suivant(o.id), reste = restants(o.id).length - 1;
  const talon = el("button", { className: "talon", "aria-label": `Vu : ${o.titre}, ${nomEpisode(e, o.id)}`, onclick: () => dechirer(o, e, talon) }, icone("haut"), "Vu");
  talon.dataset.coche = `ticket-${o.id}`;
  const nom = el("span", { className: "titre-episode" }, detailEpisode(o.id, e)?.nom ?? "");
  nom.dataset.noms = [o.id, ...e].join("/");
  return el("li", { className: "ticket", onmouseenter: (e) => large.matches && survolerLigne(e.currentTarget, o) },
    el("button", { className: "billet", onclick: () => aller({ ecran: FICHE, id: o.id }) }, vignette(o),
      el("span", {}, el("strong", {}, o.titre), el("span", {}, nomEpisode(e, o.id)), nom,
        el("small", {}, [reste ? `Encore ${reste} après` : "Le dernier sorti", plateformes.get(o.id)?.streaming[0]].filter(Boolean).join(", ")))),
    talon);
}
/** Le talon se détache et tombe ; le ticket passe à l'épisode suivant. */
function dechirer(o, e, talon) {
  if (!calme.matches) {
    const { left, top, width, height } = talon.getBoundingClientRect();
    const chute = talon.cloneNode(true);
    chute.inert = true;
    delete chute.dataset.coche;
    Object.assign(chute.style, { position: "fixed", zIndex: 25, margin: 0, left: `${left}px`, top: `${top}px`, width: `${width}px`, height: `${height}px`, pointerEvents: "none" });
    document.body.append(chute);
    chute.animate([{ transformOrigin: "0 100%", rotate: "0deg" }, { transformOrigin: "0 100%", rotate: "14deg", translate: ".5rem 0", offset: 0.3 }, { transformOrigin: "0 100%", rotate: "50deg", translate: `1rem ${innerHeight - top}px` }], { duration: 720, easing: "cubic-bezier(.5,0,.8,.6)" })
      .finished.finally(() => chute.remove());
  }
  if (navigator.vibrate) navigator.vibrate(12);
  cocher(o, [e], true);
  const suite = suivant(o.id);
  dire(suite ? `${o.titre}, ${fiche(o.id).films ? "film" : "épisode"} ${e[1]} vu ✓` : `${o.titre} : ${fiche(o.id).finie ? "tu as tout vu" : "tu es à jour"} ✓`, false, ["Annuler", () => cocher(o, [e], false)]);
}
/** Choix du dernier épisode vu, ou du dernier film d'une saga. `vusJusque()` : lui et tous ceux d'avant. */
function choixDernier(titre, tous, films, devine = tous[0]) {
  const saison = el("select", { "aria-label": `Saison, ${titre}` }, ...[...new Set(tous.map(([s]) => s))].map((s) => new Option(`Saison ${s}`, s)));
  const episode = el("select", { "aria-label": `${films ? "Film" : "Épisode"}, ${titre}` });
  const remplir = () => episode.replaceChildren(...tous.filter(([s]) => s === +saison.value).map(([, n]) => new Option(films?.[n - 1].nom ?? `Épisode ${n}`, n)));
  saison.value = devine[0];
  remplir();
  episode.value = devine[1];
  saison.onchange = remplir;
  return { champs: films ? [episode] : [saison, episode], vusJusque: () => tous.slice(0, tous.findIndex(([s, n]) => s === +saison.value && n === +episode.value) + 1) };
}
/** Dernier épisode vu, d'après la réponse au questionnaire. */
function devinerDernier(o, tous) {
  const a = avis.get(o.id), numero = (mot) => +(a.ou_en ?? "").match(new RegExp(`(?:${mot})\\s*(\\d+)`, "i"))?.[1];
  const [s0, n0] = [numero("saison|s"), numero("[ée]pisodes?|[ée]p?")];
  return a.revoir === A_JOUR ? tous.at(-1) : tous.findLast(([s, n]) => s === s0 && (!n0 || n <= n0)) ?? tous[0];
}
/** Série commencée avant d'être suivie ici : choisir le dernier épisode vu. */
function situer(o) {
  const tous = diffuses(o.id), a = avis.get(o.id), devine = devinerDernier(o, tous);
  const { champs, vusJusque } = choixDernier(o.titre, tous, fiche(o.id).films, devine);
  const noter = () => {
    const liste = vusJusque();
    cocher(o, liste, true, null);
    dire(suivant(o.id) ? "C'est noté ✓" : `${o.titre} : tu es à jour ✓`, false, ["Annuler", () => cocher(o, liste, false)]);
  };
  return el("li", {}, titreSimple(o, a.ou_en ? `Tu avais noté : ${a.ou_en}` : a.revoir === A_JOUR ? "Tu attends la suite" : "Pas fini"),
    el("div", { className: "place" }, ...champs, el("button", { className: "fort", "aria-label": `Valider pour ${o.titre}`, onclick: noter }, "Valider")));
}
function sortie(o) {
  const { prochain: p } = fiche(o.id);
  const jour = jourDe(p.date), dans = Math.round((jour - jourDe(dateDuJour())) / JOUR);
  const quand = dans === 0 ? "Aujourd'hui" : dans === 1 ? "Demain" : dans < 7 ? jour.toLocaleDateString(LIEU, { weekday: "long" }) : dans < 60 ? `Dans ${dans} jours` : jour.getFullYear() === new Date().getFullYear() ? "" : String(jour.getFullYear());
  return el("li", {}, el("time", { dateTime: p.date }, el("b", {}, jour.getDate()), jour.toLocaleDateString(LIEU, { month: "short" })),
    titreSimple(o, [p.saison ? nomEpisode([p.saison, p.episode]) : p.nom === o.titre ? "Film" : `Film : ${p.nom}`, quand && quand[0].toUpperCase() + quand.slice(1)].filter(Boolean).join(". ")), vignette(o));
}

let saisonOuverte = null; // sur la fiche affichée
function ouvrirSaison(id, s) {
  saisonOuverte = s ?? null;
  if (s) lireSaisons([cleSaison(id, s)]);
}
/** Les épisodes d'une série, sur sa fiche. */
function vueEpisodes(o) {
  const { saisons } = fiche(o.id);
  if (!suivi || !saisons?.length) return [];
  const tous = diffuses(o.id);
  const { films } = fiche(o.id);
  const bloc = ([s, premier, nombre]) => {
    const sortis = tous.filter(([x]) => x === s), faits = sortis.filter((e) => estVu(o.id, e)).length, ouverte = s === saisonOuverte;
    const tete = el("button", { className: "saison", "aria-expanded": ouverte, onclick: () => { ouvrirSaison(o.id, ouverte ? null : s); afficher(); document.querySelector(`[data-coche="saison-${s}"]`)?.focus({ preventScroll: true }); } },
      el("strong", {}, `Saison ${s}`), el("small", {}, sortis.length ? `${faits} sur ${sortis.length}` : "Pas encore sortie"), el("i", { style: `--fait:${sortis.length ? faits / sortis.length : 0}` }));
    tete.dataset.coche = `saison-${s}`;
    if (!ouverte) return el("li", {}, tete);
    const complete = faits === sortis.length;
    const tout = el("button", { onclick: () => cocher(o, sortis, !complete, null) }, complete ? "Tout décocher" : "Tout cocher");
    tout.dataset.coche = `tout-${s}`;
    return el("li", {}, tete, ...(sortis.length ? [tout] : []), el("ol", {}, ...Array.from({ length: nombre }, (_, i) => episode(o, tous, [s, premier + i], i < sortis.length))));
  };
  return [el("section", { id: "episodes" }, el("h3", {}, films ? "Films" : "Épisodes"),
    ...(commence(o.id) || !tous.length ? [] : [el("button", { onclick: () => cocher(o, tous, true, null) }, "J'ai tout vu")]),
    films ? el("ol", {}, ...films.map((_, i) => episode(o, tous, [1, i + 1], i < tous.length))) : el("ul", {}, ...saisons.map(bloc)))];
}
function episode(o, tous, e, sorti) {
  const vu = estVu(o.id, e), cle = [o.id, ...e].join("/");
  const nom = el("strong", {}, detailEpisode(o.id, e)?.nom ?? `Épisode ${e[1]}`), date = el("small", {}, texteDate(o.id, e));
  nom.dataset.noms = date.dataset.noms = cle;
  date.dataset.date = "oui";
  const basculer = () => {
    cocher(o, [e], !vu);
    const avant = tous.slice(0, tous.findIndex(([s, n]) => s === e[0] && n === e[1])).filter((x) => !estVu(o.id, x));
    if (!vu && avant.length) dire("Vu ✓", false, [avant.length > 1 ? `Cocher aussi les ${avant.length} d'avant` : "Cocher aussi celui d'avant", () => cocher(o, avant, true, null)]);
  };
  const b = el("button", { className: "episode", disabled: !sorti, "aria-pressed": vu, onclick: basculer }, el("b", {}, e[1]), el("span", {}, nom, date), el("span", { className: "coche" }, icone("haut")));
  b.dataset.coche = `episode-${cle}`;
  return el("li", {}, b);
}

// --- Quoi regarder : trois titres par catégorie, pour moi seul ou d'après les classements réunis des personnes présentes ---

let membres = null; // mes amis, ou message
let tous = []; // tous les autres membres
let liens = []; // demandes d'amis qui me concernent : { membre : qui demande, ami, acceptee }
const recues = () => tous.filter((m) => liens.some((l) => l.membre === m.id && !l.acceptee));
const envoyees = () => tous.filter((m) => liens.some((l) => l.ami === m.id && !l.acceptee));
const identites = new Map(); // id → prénom et nom, pour ceux que la base me laisse lire
const nomDe = (id) => (identites.has(id) ? `${identites.get(id).prenom} ${identites.get(id).nom}` : "");
/** La photo d'un membre, ou l'initiale de son pseudo. */
const avatar = (id, pseudo) => el("span", { className: "avatar", ariaHidden: "true" }, identites.get(id)?.photo ? el("img", { src: identites.get(id).photo, alt: "" }) : pseudo?.[0]?.toUpperCase() ?? "");
const poserMonAvatar = () => $("compte").firstElementChild.replaceChildren(avatar(moi, $("qui").textContent));
/** Carré pris au milieu de l'image, assez petit pour tenir dans la base. */
async function reduirePhoto(fichier) {
  const image = new Image(), adresse = URL.createObjectURL(fichier);
  try {
    image.src = adresse;
    await image.decode();
  } finally {
    URL.revokeObjectURL(adresse);
  }
  const cote = Math.min(image.naturalWidth, image.naturalHeight), toile = el("canvas", { width: 320, height: 320 }), c = toile.getContext("2d");
  c.fillStyle = "#fff"; // une image transparente deviendrait noire
  c.fillRect(0, 0, 320, 320);
  c.drawImage(image, (image.naturalWidth - cote) / 2, (image.naturalHeight - cote) / 2, cote, cote, 0, 0, 320, 320);
  for (const qualite of [0.85, 0.7, 0.5]) {
    const texte = toile.toDataURL("image/jpeg", qualite);
    if (texte.length <= 60000) return texte;
  }
  throw new Error("photo trop lourde");
}
async function garderPhoto(photo) {
  lire(await base.from("identites").update({ photo }).eq("membre", moi));
  identites.get(moi).photo = photo;
  poserMonAvatar();
  if (ici.ecran === PROFIL) projeterProfil();
}
const choixPhoto = el("input", { type: "file", accept: "image/jpeg,image/png,image/webp", onchange: async () => {
  const [fichier] = choixPhoto.files;
  choixPhoto.value = ""; // pour pouvoir reprendre la même
  if (!fichier) return;
  dire("Envoi de ta photo…");
  let photo;
  try {
    photo = await reduirePhoto(fichier);
  } catch (e) {
    console.error(e);
    return dire("Cette image ne s'ouvre pas. Essaie avec une photo JPEG ou PNG.");
  }
  tenter(() => garderPhoto(photo));
} });
const monPortrait = () => el("div", { className: "portrait" }, avatar(moi, $("qui").textContent),
  el("button", { onclick: () => (identites.has(moi) ? choixPhoto : $("mes-infos")).click() }, identites.get(moi)?.photo ? "Changer ma photo" : "Ajouter une photo"),
  ...(identites.get(moi)?.photo ? [el("button", { className: "lien", onclick: () => tenter(() => garderPhoto(null)) }, "Retirer")] : []));
const idsAmis = () => membres.map((m) => m.id);
async function lireMembres() {
  const pour = moi;
  const [recus, lignes, noms] = await Promise.all([base.from("membres").select("id, pseudo").neq("id", moi).order("pseudo").then(lire), base.from("amis").select("membre, ami, acceptee").then(lire), base.from("identites").select()]);
  if (pour !== moi) return;
  tous = recus;
  liens = lignes;
  if (noms.data) {
    identites.clear(); // ne rien garder d'un ami retiré
    for (const n of noms.data) identites.set(n.membre, n);
  }
  membres = recus.filter((m) => liens.some((l) => l.acceptee && [l.membre, l.ami].includes(m.id)));
}
let aPlusieurs = false; // « Quoi regarder » : solo, ou avec des amis
const invites = new Set(); // membres assis à côté de moi ; toujours vide en solo
const trios = new Map(); // catégorie et invités → { liste, debut, cherche, rate }
const cleTrio = (type) => [type, ...[...invites].sort()].join();
let motInvitation = null; // donné par amis.sql au créateur d'Eidorys seulement
function boutonInviter() {
  if (!motInvitation) return [];
  const url = `${location.origin}${location.pathname}?invitation=${motInvitation}`, text = "Rejoins-moi sur Eidorys : on y partage les films et séries qu'on a vus.";
  const envoyerLien = async () => {
    try {
      if (navigator.share) return await navigator.share({ text: local(text), url });
      await navigator.clipboard.writeText(`${text}\n${url}`);
      dire("Invitation copiée ✓ Colle-la dans un message.");
    } catch (e) {
      if (e.name !== "AbortError") prompt(local("Copie ce lien et envoie-le à ton ami :"), url); // AbortError : partage annulé
    }
  };
  return [el("button", { className: "inviter", onclick: envoyerLien }, "Inviter un ami")];
}
/** Une personne, son état et ses boutons : [nom, action, principal]. */
const personne = (m, etat, ...boutons) => el("li", {}, avatar(m.id, m.pseudo), el("span", { className: "nom" }, idsAmis().includes(m.id) || recues().includes(m) ? el("button", { className: "lien", "aria-label": `Voir le profil de ${m.pseudo}`, onclick: () => ouvrirAmi(m.id) }, m.pseudo) : el("strong", {}, m.pseudo), el("small", {}, etat)),
  el("span", { className: "choix" }, ...boutons.map(([nom, action, fort]) => el("button", { className: fort ? "fort" : "", "aria-label": `${nom} : ${m.pseudo}`, onclick: (e) => { e.currentTarget.disabled = true; tenter(action).then(afficher); } }, nom))));
const reponsesDemande = (m) => [["Accepter", () => accepterAmi(m), true], ["Refuser", () => oterLien(m, `Demande de ${m.pseudo} refusée.`)]];
const demandeRecue = (m) => personne(m, `${nomDe(m.id) ? `${nomDe(m.id)} te` : "Te"} demande en ami`, ...reponsesDemande(m));
function boutonsAmis() {
  return [...(recues().length ? [el("ul", { className: "lignes mes-amis" }, ...recues().map(demandeRecue))] : []),
    el("div", { className: "choix" }, el("button", { className: membres?.length ? "" : "fort", onclick: () => aller({ vue: AMIS, ecran: MES_AMIS }) }, membres?.length ? "Gérer mes amis" : "Ajouter un ami"), ...boutonInviter())];
}
const champAmi = el("input", { type: "search", id: "champ-ami", placeholder: "Son pseudo", autocomplete: "off", oninput: () => poserTrouvesAmis() });
const trouvesAmis = el("ul", { className: "lignes" });
/** On cherche un pseudo : la liste de tous les inscrits n'est jamais étalée. */
function poserTrouvesAmis() {
  const texte = champAmi.value.trim().toLowerCase();
  const trouves = texte.length < 2 ? [] : tous.filter((m) => m.pseudo.toLowerCase().includes(texte)).slice(0, 10);
  trouvesAmis.replaceChildren(...trouves.map((m) => idsAmis().includes(m.id) ? personne(m, nomDe(m.id) || "Dans tes amis") : recues().includes(m) ? demandeRecue(m)
    : envoyees().includes(m) ? personne(m, "Demande envoyée") : personne(m, "", ["Ajouter", () => demanderAmi(m), true])),
    ...(texte.length > 1 && !trouves.length ? [el("li", {}, `Personne ne s'appelle « ${champAmi.value.trim()} ».`)] : []));
}
function vueMesAmis() {
  if (!Array.isArray(membres)) return [el("h2", {}, "Mes amis"), el("p", {}, membres ?? "Chargement…")];
  poserTrouvesAmis();
  const partie = (titre, gens, ligne) => (gens.length ? [el("section", {}, el("h3", {}, titre), el("ul", { className: "lignes" }, ...gens.map(ligne)))] : []);
  return [el("h2", {}, "Mes amis"), el("div", { className: "mes-amis" },
    ...partie("Demandes reçues", recues(), demandeRecue),
    el("section", {}, el("h3", {}, "Ajouter un ami"), el("label", { htmlFor: "champ-ami" }, "Cherche son pseudo sur Eidorys. Vous serez amis dès que ta demande sera acceptée."), champAmi, trouvesAmis),
    ...partie("Demandes envoyées", envoyees(), (m) => personne(m, "Pas encore de réponse", ["Annuler", () => oterLien(m, "Demande annulée.")])),
    ...partie(`Amis (${membres.length})`, membres, (m) => personne(m, nomDe(m.id), ["Retirer", () => (confirm(local(`Retirer ${m.pseudo} de tes amis ?`)) ? oterLien(m, `${m.pseudo} n'est plus dans tes amis.`) : "")])))];
}
/** Relit mes liens et tout ce qui parlait de mes amis. */
async function relireAmis() {
  await lireMembres();
  for (const id of invites) if (!idsAmis().includes(id)) invites.delete(id);
  premiers = nouvelles = reactions = null;
  amis = [];
  conseils.clear();
  epuisees.clear();
  trios.clear();
  chargerNouvelles();
  chargerPremiers();
}
const prevenirAmi = (m) => base.functions.invoke("plateformes", { body: { prevenir: { ami: m.id } } }); // la demande compte même si la notification échoue
async function demanderAmi(m) {
  const { error } = await base.from("amis").insert({ ami: m.id });
  if (error && error.code !== "23505") throw error;
  await relireAmis();
  if (recues().some((x) => x.id === m.id)) return accepterAmi(m); // on s'est demandés en même temps
  prevenirAmi(m);
  champAmi.value = "";
  return `Demande envoyée à ${m.pseudo} ✓`;
}
async function accepterAmi(m) {
  lire(await base.from("amis").update({ acceptee: true }).eq("membre", m.id).eq("ami", moi));
  await relireAmis();
  if (!idsAmis().includes(m.id)) return `${m.pseudo} a annulé sa demande.`;
  prevenirAmi(m);
  return `${m.pseudo} est dans tes amis ✓`;
}
async function oterLien(m, message) {
  lire(await base.from("amis").delete().or(`membre.eq.${m.id},ami.eq.${m.id}`));
  await relireAmis();
  return message;
}
async function chargerInvitation() {
  const pour = moi;
  const { data } = await base.rpc("lien_invitation");
  if (pour !== moi || typeof data !== "string" || !data) return;
  motInvitation = data;
  if (ici.vue === AMIS && !ici.ecran) afficher();
}
async function chargerMembres() {
  const pour = moi;
  try {
    await lireMembres();
    if (pour !== moi) return;
    for (const id of invites) if (!idsAmis().includes(id)) invites.delete(id);
  } catch (e) {
    console.error(e);
    membres ??= "Membres pas chargés. Vérifie ta connexion, puis rouvre cette page.";
  }
  if (ici.ecran === MES_AMIS) return afficher();
  if (ici.ecran === AMI || (ici.vue === AMIS && !ici.ecran)) {
    if (!ici.ecran) chargerNouvelles();
    return chargerPremiers();
  }
  if (ici.vue !== ENSEMBLE || ici.ecran) return;
  afficher();
  chercherTrios();
}
function inviter(id) {
  invites.delete(id) || invites.add(id);
  clearTimeout(inviter.minuterie);
  inviter.minuterie = setTimeout(chercherTrios, 700); // le temps d'en asseoir plusieurs
  poserTrios();
}
const chercherTrios = () => (aPlusieurs && !invites.size) || TYPES.forEach((type) => trios.has(cleTrio(type)) || (!invites.size && !classes(type).length) || chargerTrio(type));
async function chargerTrio(type) {
  const cle = cleTrio(type), pour = moi;
  const trio = trios.get(cle) ?? { liste: [], debut: 0 };
  trios.set(cle, Object.assign(trio, { cherche: true, rate: false }));
  poserTrios();
  try {
    const neufs = lire(await base.functions.invoke("plateformes", { body: { conseils: type, avec: [...invites], sauf: [...(invites.size ? [] : passees), ...trio.liste.map((c) => c.tmdb)].filter((c) => /^(movie|tv)\//.test(c)).slice(-1000) } }));
    const avant = aProposer(trio).length;
    trio.liste.push(...neufs.map((c) => ({ ...c, cle: c.tmdb, type })));
    trio.debut = aProposer(trio).length > avant ? avant : 0; // plus rien de neuf : on repart du début
  } catch (e) {
    console.error(e);
    trio.rate = true;
  }
  trio.cherche = false;
  trio.neuf = true;
  if (pour === moi) poserTrios();
}
/** Ce qui reste d'un trio, sans les titres auxquels j'ai répondu depuis. À plusieurs, mes « Pourquoi pas » sont bienvenus. */
function aProposer(trio, seul = !invites.size) {
  if (!seul) return trio.liste.filter((c) => { const id = oeuvreDe(c)?.id; return !avis.has(id) && !envies.get(id)?.refus; });
  const faites = repondues();
  return trio.liste.filter((c) => !dejaRepondu(c, faites));
}
const pseudoDe = (id) => (id === moi ? "Toi" : tous.find((m) => m.id === id)?.pseudo ?? "");
function vueEnsemble() {
  const siege = (balise, nom, proprietes) => el(balise, { className: "siege", ...proprietes }, el("b", { "aria-hidden": "true" }, nom[0].toUpperCase()), nom);
  const asseoir = (m) => siege("button", m.pseudo, { "aria-pressed": invites.has(m.id), onclick: (e) => { inviter(m.id); e.currentTarget.ariaPressed = invites.has(m.id); complet(); } });
  const rangee = el("div", { className: "rangee", role: "group", "aria-label": "Qui regarde ?" }, siege("div", "Toi"), ...(Array.isArray(membres) ? membres.map(asseoir) : []));
  const complet = () => rangee.querySelectorAll("button").forEach((b) => (b.disabled = invites.size >= 6 && b.ariaPressed === "false")); // limite de la fonction serveur
  complet();
  const choisir = (oui) => {
    if (oui === aPlusieurs) return;
    aPlusieurs = oui;
    clearTimeout(inviter.minuterie);
    invites.clear();
    afficher();
    chercherTrios();
    $("volet").querySelector(".types [aria-pressed=true]").focus({ preventScroll: true });
  };
  const modes = el("div", { className: "types", role: "group", "aria-label": "Tu regardes" }, ...[["Solo", false], ["Avec des amis", true]].map(([nom, oui]) => el("button", { "aria-pressed": oui === aPlusieurs, onclick: () => choisir(oui) }, nom)));
  return [el("h2", {}, "Quoi regarder ?"), modes, ...(aPlusieurs ? [rangee] : []), el("p", { id: "consigne", role: "status" }), el("div", { id: "trios" })];
}
// Sans refaire les sièges, pour ne pas couper leur mouvement.
function poserTrios() {
  if (!$("trios")) return;
  const noms = [...invites].map(pseudoDe);
  $("consigne").textContent = noms.length
    ? `Pour toi${noms.length > 1 ? ", " + noms.slice(0, -1).join(", ") : ""} et ${noms.at(-1)}, d'après vos classements réunis. Aucun de vous n'a déjà vu ces titres. Les initiales indiquent de qui chacun est proche.`
    : !aPlusieurs ? "Trois idées par catégorie, d'après ce que tu as aimé."
    : typeof membres === "string" ? membres : !membres ? "" : membres.length ? "Choisis un ou plusieurs amis : je réunis vos classements et j'écarte ce que l'un de vous a déjà vu." : "Ajoute d'abord un ami, dans l'onglet « Amis ».";
  $("trios").replaceChildren(...(aPlusieurs && !noms.length ? [] : TYPES.map(vueTrio)));
}
function vueTrio(type) {
  const trio = trios.get(cleTrio(type)) ?? { liste: [], debut: 0, cherche: !!invites.size || classes(type).length > 0 };
  const seul = !invites.size, liste = aProposer(trio);
  if (trio.debut >= liste.length) trio.debut = 0;
  const trois = liste.slice(trio.debut, trio.debut + 3);
  const suite = () => {
    if (trio.debut + 3 < liste.length) {
      trio.debut += 3;
      trio.neuf = true;
      poserTrios();
    } else chargerTrio(type);
  };
  const carte = (c) => el("li", {}, survolerAffiche(el("button", { onclick: () => aller({ ecran: PROPOSEE, proposee: c }) },
    el("span", { className: "jaquette" }, photo(c.affiche, 342),
      el("span", { className: "pour", "aria-hidden": "true" }, ...Object.keys(c.pour ?? {}).map((id) => el("i", { title: pseudoDe(id) }, pseudoDe(id).slice(0, 1).toUpperCase())))),
    el("strong", {}, c.titre), ...(seul ? [el("small", {}, c.raison)] : []), el("small", {}, resumeOu(c))), c.titre, () => c));
  const corps = trio.cherche ? [el("ul", { className: "trio cherche", "aria-busy": "true" }, ...[1, 2, 3].map(() => el("li", {}, photo())))]
    : trio.rate ? [el("p", {}, "Titres pas chargés. "), el("button", { onclick: () => chargerTrio(type) }, "Réessayer")]
    : trois.length ? [el("ul", { className: "trio" }, ...trois.map(carte))]
    : seul && classes(type).length ? [el("p", { className: "petit" }, "Tu as fait le tour. Classe d'autres titres pour recevoir de nouvelles idées.")]
    : [el("p", { className: "petit" }, seul ? "Classe au moins un titre de cette catégorie pour recevoir des idées." : "Aucun de vous n'a encore classé de titre ici.")];
  if (trio.neuf && !calme.matches) corps[0].querySelectorAll("li").forEach((li, i) => li.animate([{ opacity: 0, translate: "0 1.6rem", scale: 0.94 }, { opacity: 1, translate: "0 0", scale: 1 }], { duration: 560, delay: TYPES.indexOf(type) * 70 + i * 70, easing: "cubic-bezier(.2,.8,.2,1)", fill: "backwards" }));
  trio.neuf = false;
  return el("section", {}, el("div", { className: "entete" }, el("h3", {}, nomType(type)), ...(trois.length && !trio.cherche ? [el("button", { "aria-label": `3 autres, ${nomType(type)}`, onclick: suite }, "3 autres")] : [])), ...corps);
}
const completes = new Map(); // numéro TMDB → fiche complète d'un titre hors catalogue
const proposee = () => ({ streaming: [], achat: [], ...ici.proposee, ...completes.get(ici.proposee.tmdb), titre: ici.proposee.titre });
async function completerProposee(c) {
  if (completes.has(c.tmdb)) return;
  try {
    completes.set(c.tmdb, lire(await base.functions.invoke("plateformes", { body: { fiche: c.tmdb } })));
  } catch (e) {
    return console.error(e); // ce qu'on sait déjà reste affiché
  }
  if (ici.ecran === PROPOSEE && ici.proposee.tmdb === c.tmdb) afficher();
}
function vueProposee() {
  const c = proposee(), o = oeuvreDe(c);
  const faire = (texte, fort, action, message) => el("button", { className: fort ? "fort" : "", onclick: () => tenter(async () => { await action(); afficher(); return message; }) }, texte);
  const garde = envies.get(o?.id)?.refus === false;
  return [
    avis.has(o?.id) ? el("p", {}, "Ce titre est dans ta liste.") : el("div", { className: "actions" },
      garde ? faire("Retirer de ma liste", true, () => oterEnvie(o), `« ${c.titre} » retiré.`) : faire("Pourquoi pas", true, () => envier(c.type, c.titre, false, c), "Ajouté à ta liste « Pourquoi pas » ✓"),
      faire("Je l'ai vu", false, () => ajouterVu(c), "Ajouté dans « À placer » ✓"),
      ...(garde || envies.get(o?.id)?.refus ? [] : [el("button", { onclick: () => tenter(async () => { await envier(c.type, c.titre, true, c); if (ici.ecran === PROPOSEE) history.back(); return `« ${c.titre} » ne te sera plus proposé.`; }) }, "Pas intéressé")])),
    ...(c.raison ? [el("p", { className: "petit" }, c.raison)] : []),
    ...presenter(c),
    ...(Object.keys(c.pour ?? {}).length ? [el("section", {}, el("h3", {}, "Proche de vos préférés"), el("dl", {}, ...Object.entries(c.pour).flatMap(([id, titre]) => [el("dt", {}, pseudoDe(id)), el("dd", {}, titre)])))] : []),
    ...(c.lien !== undefined || c.streaming.length || c.achat.length ? [vueOffres(c, "D'après JustWatch via TMDB. ")] : []), ...vuePersonnes(c),
  ];
}

// --- Amis : les membres, puis la page de chacun : classement, avis, historique ---

let premiers = null; // n° 1 de chaque membre dans chaque catégorie
const dossiers = new Map(); // membre → { avis, episodes } ; `rate` : pas chargé
const choixAmi = { partie: "Classement", type: TYPES[0] };
const HISTORIQUE = 300; // épisodes lus au plus
/** Un ami a peut-être ajouté un titre que cette page ne connaît pas encore. */
async function completer(liste) {
  if (liste.some((a) => !oeuvres.has(a.oeuvre))) await Promise.all([charger(), lirePlateformes()]);
  return liste.filter((a) => oeuvres.has(a.oeuvre));
}
async function chargerPremiers() {
  const pour = moi;
  try {
    if (!Array.isArray(membres)) return;
    const recus = await completer(lire(await base.from("avis").select("membre, oeuvre, place").eq("place", 1).in("membre", idsAmis())));
    if (pour !== moi) return;
    premiers = recus;
  } catch (e) {
    console.error(e); // la liste des membres suffit
  }
  if (ici.ecran === AMI || (ici.vue === AMIS && !ici.ecran)) afficher();
}
async function chargerAmi(id) {
  const pour = moi;
  let recu;
  try {
    const [sesAvis, episodes] = await Promise.all([
      base.from("avis").select().eq("membre", id).order("place").then(lire).then(completer),
      base.from("episodes").select("oeuvre, saison, episode, vu_le").eq("membre", id).not("vu_le", "is", null).order("vu_le", { ascending: false }).limit(HISTORIQUE).then(lire).then(completer),
    ]);
    recu = { avis: sesAvis, episodes };
  } catch (e) {
    console.error(e);
    recu = dossiers.get(id)?.avis ? dossiers.get(id) : { rate: true };
  }
  if (pour !== moi) return;
  const premiere = !dossiers.get(id)?.avis;
  dossiers.set(id, recu);
  if (ici.ecran !== AMI || ici.ami !== id) return;
  if (premiere && recu.avis && !recu.avis.some((a) => a.place && oeuvres.get(a.oeuvre).type === choixAmi.type))
    choixAmi.type = TYPES.find((t) => recu.avis.some((a) => a.place && oeuvres.get(a.oeuvre).type === t)) ?? choixAmi.type;
  afficher();
}
function ouvrirAmi(id) {
  Object.assign(choixAmi, { partie: "Classement", type: TYPES.find((t) => dossiers.get(id)?.avis?.some((a) => a.place && oeuvres.get(a.oeuvre)?.type === t)) ?? TYPES[0] });
  aller({ ecran: AMI, ami: id });
}
function vueAmis() {
  const carte = (m) => {
    const siens = TYPES.map((t) => premiers?.find((a) => a.membre === m.id && oeuvres.get(a.oeuvre)?.type === t)).filter(Boolean).map((a) => oeuvres.get(a.oeuvre));
    return el("li", {}, el("button", { onclick: () => ouvrirAmi(m.id) }, avatar(m.id, m.pseudo),
      el("strong", {}, m.pseudo),
      el("small", {}, siens.length ? "Voir son profil" : premiers ? "Aucun titre classé pour l'instant" : ""),
      el("span", { className: "numeros" }, ...siens.map((o) => survolerAffiche(el("span", {}, photo(fiche(o.id).affiche, 185), el("small", {}, o.titre)), o.titre, () => fiche(o.id))))));
  };
  return [el("h2", {}, "Amis"), ...boutonsAmis(), ...invitationNotifs(),
    ...(typeof membres === "string" ? [el("p", {}, membres)] : !membres ? [el("p", {}, "Chargement…")]
      : !membres.length ? [endormi(el("p", {}, "Tu n'as pas encore d'amis ici. Leurs listes et leurs nouvelles s'afficheront sur cette page."))]
      : [el("div", { className: "salon" }, el("section", {}, el("h3", {}, "Mes amis"), el("ul", { className: "membres" }, ...membres.map(carte))), vueNouvelles())])];
}
let nouvelles = null; // ce que les autres ont regardé, ajouté ou commenté, du plus récent au plus ancien ; `rate` : pas chargé
let montrees = 6; // nouvelles affichées
let repere = ""; // au-delà : pas encore lues en arrivant sur la page
const FIL = () => `seenly-fil-${moi}`; // date de la dernière nouvelle lue sur cet appareil
const lues = () => localStorage.getItem(FIL()) ?? "";
const duNeuf = () => nouvelles?.[0]?.quand > lues();
async function chargerNouvelles() {
  const pour = moi;
  const recents = (table, colonnes, date, n) => base.from(table).select(colonnes).in("membre", idsAmis()).not(date, "is", null).order(date, { ascending: false }).limit(n).then(lire).then(completer);
  try {
    if (!Array.isArray(membres)) await lireMembres();
    if (pour !== moi) return;
    const [episodes, ajouts, donnes] = await Promise.all([
      recents("episodes", "membre, oeuvre, saison, episode, vu_le", "vu_le", 300), recents("avis", "*", "ajoute_le", 200), recents("avis", "*", "donne_le", 60), chargerReactions()]);
    if (pour !== moi) return;
    const groupes = new Map(); // une nouvelle par jour, membre et titre
    const noter = (l, quand) => {
      const cle = [new Date(quand).toLocaleDateString("sv"), l.membre, l.oeuvre].join();
      if (!groupes.has(cle)) groupes.set(cle, { membre: l.membre, o: oeuvres.get(l.oeuvre), quand, episodes: [], avis: null, donne: false });
      const g = groupes.get(cle);
      if (quand > g.quand) g.quand = quand;
      return g;
    };
    for (const e of episodes) noter(e, e.vu_le).episodes.push([e.saison, e.episode]);
    for (const a of ajouts) noter(a, a.ajoute_le).avis = a;
    for (const a of donnes) Object.assign(noter(a, a.donne_le), { avis: a, donne: true });
    const recues = await completer([...(reactions?.values() ?? [])].flat().filter((l) => l.auteur === moi && l.membre !== moi));
    // Beaucoup d'ajouts le même jour, comme à l'arrivée d'un membre : une seule nouvelle
    const lots = new Map();
    for (const [cle, g] of groupes) if (!g.donne && !g.episodes.length) {
      const jourMembre = cle.split(",").slice(0, 2).join();
      lots.set(jourMembre, [...(lots.get(jourMembre) ?? []), [cle, g]]);
    }
    for (const lot of lots.values()) if (lot.length > 3) {
      lot.slice(1).forEach(([cle]) => groupes.delete(cle));
      lot[0][1].lot = lot.map(([, g]) => g.o.titre);
    }
    const vues = [...groupes.values(), ...recues.map((l) => ({ membre: l.membre, o: oeuvres.get(l.oeuvre), quand: l.fait_le, episodes: [], reaction: l }))].sort((a, b) => b.quand.localeCompare(a.quand)), rangs = new Map(); // « membre/œuvre » → place
    for (const a of vues.length ? lire(await base.from("avis").select("membre, oeuvre, place").in("membre", idsAmis()).not("place", "is", null).in("oeuvre", [...new Set(vues.map((n) => n.o.id))])) : []) rangs.set(`${a.membre}/${a.oeuvre}`, a.place);
    if (pour !== moi) return;
    for (const n of vues) n.place = rangs.get(`${n.membre}/${n.o.id}`);
    nouvelles = vues;
  } catch (e) {
    console.error(e);
    if (pour !== moi) return;
    nouvelles ??= Object.assign([], { rate: true });
  }
  if (ici.vue === AMIS && !ici.ecran) afficher();
  else poserVues();
}

// --- Réactions : un cœur et une courte réponse par membre, sur ce qu'un ami a regardé ou commenté ---

let reactions = null; // « auteur/œuvre » → lignes ; null : pas chargées, les boutons restent cachés
async function chargerReactions() {
  try {
    if (!Array.isArray(membres)) await lireMembres();
    const amies = new Set([moi, ...idsAmis()]);
    const lignes = lire(await base.from("reactions").select("membre, auteur, oeuvre, coeur, texte, fait_le").or("coeur.is.true,texte.neq.").order("fait_le", { ascending: false }).limit(1000));
    reactions = new Map();
    for (const l of lignes) if (amies.has(l.membre)) {
      const cle = `${l.auteur}/${l.oeuvre}`;
      reactions.set(cle, [...(reactions.get(cle) ?? []), l]);
    }
  } catch (e) {
    console.error(e); // le reste de l'appli marche sans
  }
}
async function reagir(auteur, o, valeurs) {
  const cle = `${auteur}/${o.id}`, avant = reactions.get(cle) ?? [], mienne = avant.find((l) => l.membre === moi);
  const ligne = { membre: moi, auteur, oeuvre: o.id, coeur: false, texte: "", ...mienne, ...valeurs };
  const poser = (l) => { reactions.set(cle, l); afficher(); };
  poser([...(ligne.coeur || ligne.texte ? [ligne] : []), ...avant.filter((l) => l !== mienne)]);
  travaux = travaux.then(async () => {
    try {
      const { coeur, texte } = ligne;
      lire(await base.from("reactions").upsert({ membre: moi, auteur, oeuvre: o.id, coeur, texte }));
      if (coeur || texte) base.functions.invoke("plateformes", { body: { prevenir: { auteur, oeuvre: o.id } } }); // sans attendre : la réaction est déjà enregistrée
    } catch (e) {
      console.error(e);
      poser(avant);
      dire(ECHEC, true);
    }
  });
}
/** Réactions à ce qu'a fait `auteur`, et de quoi réagir si ce n'est pas moi. */
function vueReactions(auteur, o) {
  if (!reactions || !Array.isArray(membres)) return [];
  const lignes = reactions.get(`${auteur}/${o.id}`) ?? [], mienne = lignes.find((l) => l.membre === moi);
  const coeurs = lignes.filter((l) => l.coeur), reponses = lignes.filter((l) => l.texte).toReversed();
  if (auteur === moi && !lignes.length) return [];
  const qui = coeurs.map((l) => pseudoDe(l.membre)).join(", ");
  const coeur = el(auteur === moi ? "span" : "button", { className: "coeur", title: qui, ...(auteur !== moi && { ariaPressed: !!mienne?.coeur, ariaLabel: `Cœur${qui && ` : ${qui}`}`, onclick: () => reagir(auteur, o, { coeur: !mienne?.coeur }) }) },
    icone("coeur"), ...(coeurs.length ? [auteur === moi ? qui : String(coeurs.length)] : []));
  const ecrire = async () => {
    const texte = await demanderReponse(pseudoDe(auteur), o.titre, mienne?.texte ?? "");
    if (texte !== null && texte !== (mienne?.texte ?? "")) reagir(auteur, o, { texte });
  };
  return [el("div", { className: "reactions" },
    ...reponses.map((l) => el("p", {}, el("b", {}, pseudoDe(l.membre)), " ", l.texte)),
    ...(auteur !== moi || coeurs.length ? [el("div", {}, coeur, ...(auteur !== moi ? [el("button", { className: "repondre", onclick: ecrire }, mienne?.texte ? "Modifier ma réponse" : "Répondre")] : []))] : []))];
}
/** Renvoie la réponse tapée, ou null si la fenêtre est fermée. */
function demanderReponse(pseudo, titre, valeur) {
  const fenetre = $("question"), texte = el("textarea", { value: valeur, maxLength: 200, rows: 3, ariaLabel: "Ta réponse" });
  return new Promise((repondre) => {
    let choix = null;
    fenetre.onclose = () => { fenetre.replaceChildren(); repondre(choix); };
    fenetre.replaceChildren(el("button", { className: "fermer", onclick: () => fenetre.close() }, "Fermer"), el("h2", { id: "question-titre" }, titre),
      el("p", {}, `Ta réponse à ${pseudo}, visible par vos amis. ${valeur ? "Vide-la pour la retirer." : ""}`),
      el("form", { onsubmit: (e) => { e.preventDefault(); choix = texte.value.trim(); fenetre.close(); } }, texte, el("button", { className: "fort" }, "Envoyer")));
    fenetre.showModal();
    texte.focus();
  });
}

// --- Notifications : sorties du jour et réactions des amis, même quand l'appli est fermée ---

const PUSH = "serviceWorker" in navigator && "PushManager" in window && "Notification" in window;
const IPHONE = /iPhone|iPad/.test(navigator.userAgent) || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1); // les notifications n'y marchent que depuis l'écran d'accueil
const PLUS_TARD = "seenly-notifs-plus-tard";
const caseNotifs = el("input", { type: "checkbox", onchange: (e) => tenter(e.target.checked ? activerNotifs : couperNotifs) });
if (PUSH) $("sortir").before(el("label", {}, caseNotifs, "Notifications"));
const abonnement = async () => (PUSH ? (await (await navigator.serviceWorker.getRegistration())?.pushManager.getSubscription()) ?? null : null);
async function lireNotifs() {
  caseNotifs.checked = PUSH && Notification.permission === "granted" && !!(await abonnement());
}
async function activerNotifs() {
  const accord = await Notification.requestPermission(); // tout de suite : la demande dépend du clic
  caseNotifs.checked = false;
  if (accord !== "granted") {
    afficher();
    return accord === "denied" ? "Notifications bloquées. Autorise-les pour Eidorys dans les réglages de ton navigateur ou du téléphone." : "Notifications pas activées.";
  }
  await navigator.serviceWorker.register("sw.js");
  const { pushManager } = await navigator.serviceWorker.ready;
  const { cle } = lire(await base.functions.invoke("plateformes", { body: { cle: true } }));
  const abonne = (await pushManager.getSubscription()) ?? (await pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: cle }));
  try {
    const { endpoint, keys } = abonne.toJSON();
    lire(await base.from("abonnements").upsert({ endpoint, p256dh: keys.p256dh, auth: keys.auth }));
  } catch (e) {
    await abonne.unsubscribe();
    throw e;
  }
  caseNotifs.checked = true;
  afficher();
  const { envoyees } = lire(await base.functions.invoke("plateformes", { body: { essai: true } }));
  return envoyees ? "Notifications activées ✓ Tu vas en recevoir une." : "Activées, mais l'essai n'est pas parti. Réessaie plus tard.";
}
async function couperNotifs() {
  const abonne = await abonnement();
  if (abonne) {
    lire(await base.from("abonnements").delete().eq("endpoint", abonne.endpoint));
    await abonne.unsubscribe();
  }
  return "Notifications coupées sur cet appareil.";
}
/** Proposition affichée tant qu'on n'a pas répondu. Sur iPhone hors de l'écran d'accueil : comment l'y mettre. */
function invitationNotifs() {
  if (localStorage.getItem(PLUS_TARD) || (PUSH ? Notification.permission !== "default" : !IPHONE)) return [];
  const fermer = el("button", { onclick: () => { localStorage.setItem(PLUS_TARD, "oui"); afficher(); } }, PUSH ? "Non merci" : "J'ai compris");
  return [el("aside", { className: "invitation" }, el("p", {}, el("strong", {}, "Être prévenu ?"), PUSH ? " Le soir où un épisode ou un film de ta liste sort, quand un ami te répond, et quand on te demande en ami."
    : " Pour recevoir les sorties et les réponses de tes amis sur iPhone : dans Safari, touche Partager, puis « Sur l'écran d'accueil ». Ouvre ensuite Eidorys depuis son icône."),
    el("div", { className: "choix" }, ...(PUSH ? [el("button", { className: "fort", onclick: () => tenter(activerNotifs) }, "Activer les notifications")] : []), fermer))];
}
/** Page désignée par une notification : « fiche-12 » ou « avoir ». */
async function suivreLien(lien) {
  const id = +/^fiche-(\d+)$/.exec(lien)?.[1];
  if (id && !oeuvres.has(id)) await charger();
  if (oeuvres.has(id)) aller({ ecran: FICHE, id });
  else if (lien === "amis") aller({ vue: AMIS });
  else if (id || lien === "avoir") aller({ vue: A_VOIR });
}
if (PUSH) navigator.serviceWorker.onmessage = ({ data }) => moi && !$("appli").hidden && suivreLien(data);

function ilYA(quand) {
  const min = Math.floor((Date.now() - Date.parse(quand)) / 60000);
  const jour = nomJour(new Date(quand).toLocaleDateString("sv"));
  return jour !== "Aujourd'hui" ? jour : min < 2 ? "À l'instant" : min < 60 ? `Il y a ${min} min` : `Il y a ${Math.floor(min / 60)} h`;
}
function vueNouvelles() {
  const partie = (...contenu) => el("section", {}, el("h3", {}, "Quoi de neuf ?"), ...contenu);
  if (!nouvelles) return partie(el("p", {}, "Chargement…"));
  if (nouvelles.rate) return partie(el("p", {}, "Nouvelles pas chargées. Vérifie ta connexion."), el("button", { onclick: chargerNouvelles }, "Réessayer"));
  if (!nouvelles.length) return partie(endormi(el("p", {}, "Rien pour l'instant. Ce que tes amis regardent, ajoutent ou commentent s'affichera ici.")));
  if (duNeuf()) {
    repere = lues();
    localStorage.setItem(FIL(), nouvelles[0].quand);
  }
  return partie(el("ul", { className: "fil" }, ...nouvelles.slice(0, montrees).map(({ membre, o, quand, episodes, avis: a, donne, place, reaction, lot }) => {
    const ouvrirTitre = () => (lot ? ouvrirAmi(membre) : aller({ ecran: FICHE, id: o.id }));
    return el("li", { className: quand > repere ? "neuve" : "" },
      el("button", { className: "image", tabIndex: -1, "aria-hidden": "true", onclick: ouvrirTitre }, vignette(o)),
      el("div", {},
        el("p", {}, el("button", { className: "lien", onclick: () => ouvrirAmi(membre) }, pseudoDe(membre)),
          reaction ? (reaction.texte ? " t'a répondu sur " : " t'envoie un cœur pour ") : donne ? " a donné son avis sur " : episodes.length ? " a regardé " : " a ajouté ", el("button", { className: "lien", onclick: ouvrirTitre }, lot ? `${lot.length} titres` : o.titre)),
        el("small", {}, lot ? `${ilYA(quand)}. ${lot.slice(0, 3).join(", ")}…` : [ilYA(quand), episodes.length && resumerVus(episodes, o.id), reaction ? "" : place ? `N° ${place} ${parmi(o.type, "de ses")}` : "Pas encore classé"].filter(Boolean).join(". ")),
        ...(donne && a.note ? [el("blockquote", {}, a.note)] : donne && a.forts.length ? [el("small", {}, `Le plus plu : ${a.forts.join(", ").toLowerCase()}`)] : []),
        ...(reaction ? (reaction.texte ? [el("blockquote", {}, reaction.texte)] : []) : lot ? [] : vueReactions(membre, o))));
  })),
    ...(nouvelles.length > montrees ? [el("button", { onclick: () => {
      const n = montrees;
      montrees += 20;
      afficher();
      $("volet").querySelectorAll(".fil .lien")[2 * n]?.focus({ preventScroll: true });
    } }, "Voir plus")] : []));
}
const nomAmi = () => (Array.isArray(membres) ? pseudoDe(ici.ami) : "");
function projeterAmi() {
  const siens = dossiers.get(ici.ami)?.avis ?? [];
  const places = siens.filter((a) => a.place), communs = places.filter((a) => avis.get(a.oeuvre)?.place).length;
  const premier = places.find((a) => a.place === 1 && oeuvres.get(a.oeuvre)?.type === choixAmi.type) ?? places[0];
  projeter(premier ? fiche(premier.oeuvre) : {}, avatar(ici.ami, nomAmi()), el("h2", {}, nomAmi()), ...(nomDe(ici.ami) ? [el("p", { className: "identite" }, nomDe(ici.ami))] : []),
    el("p", {}, places.length ? `${places.length} titre${places.length > 1 ? "s" : ""} classé${places.length > 1 ? "s" : ""}, dont ${communs} en commun avec toi` : ""));
}
function vueAmi() {
  const d = dossiers.get(ici.ami);
  if (!d) return [el("p", {}, "Chargement…")];
  if (d.rate) return [el("p", {}, "Sa page n'est pas chargée. Vérifie ta connexion et réessaie."), el("div", { className: "choix" }, el("button", { className: "fort", onclick: () => chargerAmi(ici.ami) }, "Réessayer"))];
  const { partie, type } = choixAmi;
  const choisir = (valeurs, n) => () => {
    Object.assign(choixAmi, valeurs);
    afficher();
    $("volet").querySelectorAll(".parties button, .types button")[n].focus({ preventScroll: true });
  };
  const PARTIES = { Classement: classementAmi, Avis: avisAmi, Historique: historiqueAmi };
  const noms = Object.keys(PARTIES);
  const siens = d.avis.filter((a) => oeuvres.get(a.oeuvre)?.type === type);
  const demande = Array.isArray(membres) && recues().find((m) => m.id === ici.ami);
  return [
    ...(demande ? [el("aside", { className: "invitation" }, el("p", {}, el("strong", {}, `${nomAmi()} te demande en ami.`), " Tu peux regarder son profil avant de répondre."),
      el("div", { className: "choix" }, ...reponsesDemande(demande).map(([nom, action, fort]) => el("button", { className: fort ? "fort" : "", onclick: () => tenter(action).then(() => (fort ? afficher() : aller({ vue: AMIS }))) }, nom))))] : []),
    el("div", { className: "parties", role: "group", "aria-label": "Afficher" }, ...noms.map((p, i) => el("button", { "aria-pressed": p === partie, onclick: choisir({ partie: p }, i) }, p))),
    ...(partie === "Historique" ? [] : [el("div", { className: "types", role: "group", "aria-label": "Catégorie" }, ...TYPES.map((t, i) => el("button", { "aria-pressed": t === type, onclick: choisir({ type: t }, noms.length + i) }, nomType(t))))]),
    PARTIES[partie](partie === "Historique" ? d : siens, d),
  ];
}
function classementAmi(siens, d) {
  const places = siens.filter((a) => a.place);
  const aClasser = [...new Set([...siens.filter((a) => !a.place), ...d.episodes].map((x) => x.oeuvre))].map((id) => oeuvres.get(id))
    .filter((o) => o?.type === choixAmi.type && !places.some((a) => a.oeuvre === o.id));
  const chezMoi = (o) => {
    const mienne = avis.get(o.id);
    return titreSimple(o, mienne?.place ? `Toi : n° ${mienne.place}` : mienne ? "Dans ta liste, à placer" : envies.get(o.id)?.refus === false ? "Dans tes « Pourquoi pas »" : "Pas dans ta liste");
  };
  return el("div", {},
    places.length ? el("ol", { className: "sien" }, ...places.map((a, i) => el("li", { className: "oeuvre" }, el("b", {}, i + 1), vignette(oeuvres.get(a.oeuvre)), chezMoi(oeuvres.get(a.oeuvre)))))
      : el("p", {}, `${nomAmi()} n'a encore rien classé ici.`),
    ...(aClasser.length ? [el("section", { className: "a-classer" }, el("h3", {}, "Pas encore classés"), el("ul", { className: "sien" }, ...aClasser.map((o) => el("li", { className: "oeuvre" }, vignette(o), chezMoi(o)))))] : []));
}
function avisAmi(siens) {
  const remplis = siens.map((a) => [a, lignesAvis(a).filter(([question]) => question !== "Commentaire")]).filter(([a, lignes]) => a.note || lignes.length);
  if (!remplis.length) return el("p", {}, `${nomAmi()} n'a pas encore donné d'avis ici.`);
  return el("ul", { className: "critiques" }, ...remplis.map(([a, lignes]) => {
    const o = oeuvres.get(a.oeuvre);
    return el("li", {}, vignette(o), el("div", {}, titreSimple(o, a.place ? `N° ${a.place}` : "Pas encore placé"),
      ...(a.note ? [el("blockquote", {}, a.note)] : []), ...(lignes.length ? [listeAvis(lignes)] : [])));
  }));
}
/** Par jour : épisodes cochés, regroupés par saison, et titres ajoutés (historique.sql). */
const nomJour = (jour) => {
  const il_y_a = Math.round((jourDe(dateDuJour()) - jourDe(jour)) / JOUR);
  return il_y_a <= 0 ? "Aujourd'hui" : il_y_a === 1 ? "Hier" : jourDe(jour).toLocaleDateString(LIEU, { day: "numeric", month: "long", ...(jour.slice(0, 4) !== dateDuJour().slice(0, 4) && { year: "numeric" }) });
};
const resumerVus = (liste, id) => {
  const { films } = fiche(id);
  if (films) return liste.length > 2 ? `${liste.length} films` : liste.map((e) => detailEpisode(id, e)?.nom).filter(Boolean).join(", ");
  if (new Set(liste.map(([x]) => x)).size > 1) return `${liste.length} épisodes`;
  const [s] = liste[0], n = liste.map(([, x]) => x).sort((a, b) => a - b);
  return n.length === 1 ? nomEpisode(liste[0]) : n.at(-1) - n[0] === n.length - 1 ? `Saison ${s}, épisodes ${n[0]} à ${n.at(-1)}` : `Saison ${s}, ${n.length} épisodes`;
};
function historiqueAmi(d) {
  const jours = new Map(); // jour → clé → { o, episodes, quand }
  const noter = (quand, cle, oeuvre, episode) => {
    const jour = new Date(quand).toLocaleDateString("sv");
    if (!jours.has(jour)) jours.set(jour, new Map());
    const j = jours.get(jour);
    if (!j.has(cle)) j.set(cle, { o: oeuvres.get(oeuvre), quand, episodes: [] });
    if (episode) j.get(cle).episodes.push(episode);
  };
  for (const e of d.episodes) noter(e.vu_le, `${e.oeuvre}/${e.saison}`, e.oeuvre, [e.saison, e.episode]);
  for (const a of d.avis) if (a.ajoute_le) noter(a.ajoute_le, `avis/${a.oeuvre}`, a.oeuvre);
  if (!jours.size) return el("p", {}, `Rien pour l'instant. Les épisodes que ${nomAmi()} coche s'afficheront ici, jour par jour.`);
  return el("div", { className: "journal" }, ...[...jours].sort(([a], [b]) => b.localeCompare(a)).map(([jour, j]) => el("section", {}, el("h3", {}, nomJour(jour)),
    el("ul", {}, ...[...j.values()].sort((a, b) => b.quand.localeCompare(a.quand)).map(({ o, episodes }) => el("li", {}, vignette(o), titreSimple(o, episodes.length ? resumerVus(episodes, o.id) : "Ajouté à sa liste")))))));
}

// --- Profil : mes chiffres, calculés ici d'après mes titres et mes épisodes cochés ---

$("qui").after(el("button", { className: "fort", onclick: () => {
  $("compte").open = false;
  aller({ ecran: PROFIL });
} }, "Ton profil"));
/** Compte les noms d'une liste : [[nom, nombre], …], du plus fréquent au moins fréquent. */
function compter(noms) {
  const n = new Map();
  for (const nom of noms) n.set(nom, (n.get(nom) ?? 0) + 1);
  return [...n].sort((a, b) => b[1] - a[1]);
}
const pluriel = (n, nom) => `${n.toLocaleString(LIEU)} ${nom}${n > 1 ? "s" : ""}`;
function dureeTotale(minutes) {
  const h = Math.round(minutes / 60), j = Math.floor(h / 24);
  return minutes < 60 ? `${minutes} min` : j < 2 ? `${h} h` : `${j} jours${h % 24 ? ` et ${h % 24} h` : ""}`;
}
function statistiques() {
  const titres = [...avis.keys()].map((id) => oeuvres.get(id));
  const fiches = titres.map((o) => fiche(o.id));
  const enFilm = (o) => plateformes.get(o.id)?.genre === "movie";
  const nbVus = (id) => [...(vus.get(id)?.saisons.values() ?? [])].reduce((n, s) => n + s.size, 0);
  const suivies = [...vus.keys()].filter((id) => nbVus(id) && plateformes.get(id)?.genre !== "movie");
  // Personnes présentes dans au moins deux titres, avec ces titres.
  const equipe = (acteur) => {
    const gens = new Map();
    titres.forEach((o, i) => {
      for (const p of fiches[i].personnes ?? []) {
        if (p.role === "studio" || (p.role === "acteur") !== acteur) continue;
        if (!gens.has(p.id)) gens.set(p.id, { ...p, titres: new Set() });
        gens.get(p.id).titres.add(o.titre);
      }
    });
    return [...gens.values()].filter((p) => p.titres.size > 1).sort((a, b) => b.titres.size - a.titres.size).slice(0, 10);
  };
  return {
    titres, suivies,
    films: titres.filter(enFilm).reduce((n, o) => n + (nbVus(o.id) ? fiche(o.id).films?.reduce((m, f, i) => m + (estVu(o.id, [1, i + 1]) ? f.minutes || 0 : 0), 0) : 0) || n + (fiche(o.id).longueur || 0), 0),
    series: suivies.reduce((n, id) => n + nbVus(id) * (fiche(id).minutes ?? 0), 0),
    episodes: suivies.reduce((n, id) => n + nbVus(id), 0),
    sansEpisode: titres.filter((o) => plateformes.get(o.id)?.genre === "tv" && !nbVus(o.id)).length,
    genres: compter(fiches.flatMap((f) => f.genres ?? [])).slice(0, 6),
    decennies: compter(fiches.filter((f) => f.annee).map((f) => `Années ${f.annee.slice(0, 3)}0`)).sort((a, b) => b[0].localeCompare(a[0])),
    forts: compter([...avis.values()].flatMap((a) => a.forts)).slice(0, 5),
    faibles: compter([...avis.values()].flatMap((a) => a.faibles).filter((x) => x !== "Rien"))[0],
    auteurs: equipe(false), acteurs: equipe(true),
  };
}
const mesPremiers = () => TYPES.map((t) => oeuvres.get(classes(t)[0]?.oeuvre)).filter(Boolean);
function projeterProfil() {
  projeter(mesPremiers()[0] ? fiche(mesPremiers()[0].id) : {}, monPortrait(), el("h2", {}, $("qui").textContent), ...(nomDe(moi) ? [el("p", { className: "identite" }, nomDe(moi))] : []), el("p", {}, avis.size ? `${pluriel(avis.size, "titre")} vu${avis.size > 1 ? "s" : ""}` : ""));
}
function vueProfil() {
  const ajouterVus = el("button", { className: "fort", onclick: () => aller({ ecran: ACCUEIL }) }, "Ajouter des titres déjà vus");
  if (!avis.size) return [ajouterVus, el("div", { className: "choix" }, el("button", { onclick: ouvrirRecherche }, "Chercher un titre")), endormi(el("p", {}, "Tes chiffres s'afficheront ici dès que tu auras ajouté des titres."))];
  const s = statistiques();
  const partie = (titre, ...contenu) => el("section", {}, el("h3", {}, titre), ...contenu);
  const barres = (lignes) => el("ul", { className: "barres" }, ...lignes.map(([nom, n]) => {
    const barre = el("i", { "aria-hidden": "true" });
    barre.style.width = `${(100 * n) / Math.max(...lignes.map((l) => l[1]))}%`;
    return el("li", {}, el("span", {}, nom), el("span", {}, barre), el("b", {}, n));
  }));
  const gens = (liste, nom) => liste.length ? [partie(nom, el("ul", { className: "personnes", tabIndex: 0, "aria-label": nom }, ...liste.map((p) => el("li", { title: [...p.titres].join(", ") },
    p.photo ? photo(p.photo, 185) : el("span", { className: "sans-image", "aria-hidden": "true" }, p.nom[0]), el("strong", {}, p.nom), el("small", {}, pluriel(p.titres.size, "titre"))))))] : [];
  const palier = PALIERS.find((n) => n > avis.size), reste = palier - avis.size;
  return [
    ajouterVus,
    ...(palier ? [el("div", { className: "palier" }, eido(), el("div", {}, el("p", {}, `Prochain trophée d'Eido à ${palier} titres. Plus que ${reste} !`), el("progress", { max: palier, value: avis.size, ariaLabel: "Titres dans ta liste" })))] : []),
    ...(s.films + s.series ? [el("div", { className: "temps" }, el("p", {}, el("strong", {}, dureeTotale(s.films + s.series)), " devant l'écran, environ"),
      el("p", { className: "petit" }, [s.films && `Films : ${dureeTotale(s.films)}`, s.series && `Épisodes : ${dureeTotale(s.series)}`].filter(Boolean).join(". ") + "."),
      ...(s.sansEpisode ? [el("p", { className: "petit" }, `Sans compter ${s.sansEpisode > 1 ? `${s.sansEpisode} séries dont tu n'as pas coché les épisodes. ` : "une série dont tu n'as pas coché les épisodes. "}`, el("button", { className: "lien", onclick: () => aller({ vue: A_VOIR }) }, "Les cocher"))] : []))] : []),
    el("dl", { className: "comptes" }, ...[...TYPES.map((t) => [nomType(t), mesAvis(t).length]), ["Épisodes", s.episodes]].filter(([, n]) => n).map(([nom, n]) => el("div", {}, el("dt", {}, nom), el("dd", {}, n.toLocaleString(LIEU))))),
    ...(mesPremiers().length ? [partie("Tes numéros 1", el("div", { className: "numeros" }, ...mesPremiers().map((o) => survolerAffiche(el("button", { onclick: () => aller({ ecran: FICHE, id: o.id }) }, photo(fiche(o.id).affiche, 185), el("small", {}, o.titre)), o.titre, () => fiche(o.id)))))] : []),
    ...(s.genres.length ? [partie("Tes genres", barres(s.genres))] : []),
    ...gens(s.auteurs, "Derrière la caméra"), ...gens(s.acteurs, "Tes acteurs et actrices"),
    ...(s.decennies.length > 1 ? [partie("Tes époques", barres(s.decennies))] : []),
    ...(s.forts.length ? [partie("Ce qui te plaît", barres(s.forts), ...(s.faibles ? [el("p", { className: "petit" }, `Ce qui te gêne le plus : ${s.faibles[0].toLowerCase()}.`)] : []))] : []),
  ];
}

// --- Recherche : tous les films et séries de TMDB, avec leur affiche ---

const recherche = { texte: "", trouves: null, etat: "" }; // `etat` : message à la place des résultats
const saisieTitre = el("input", { type: "search", placeholder: "Film, série, animé…", ariaLabel: "Rechercher un titre", maxLength: 110, autocomplete: "off", enterKeyHint: "search", oninput: () => chercherTitre(350) });
const formulaire = el("form", { role: "search", onsubmit: (e) => { e.preventDefault(); saisieTitre.blur(); chercherTitre(0); } }, saisieTitre);
const resultats = el("div", { id: "resultats" });
const ouvrirRecherche = () => {
  aller({ ecran: RECHERCHER });
  saisieTitre.focus({ preventScroll: true }); // dans le même geste : sinon l'iPhone n'ouvre pas le clavier
  saisieTitre.select();
};
$("loupe").append(icone("loupe"));
$("loupe").onclick = $("chercher").onclick = ouvrirRecherche;
function afficherRecherche() {
  if ($("volet").firstChild !== formulaire) $("volet").replaceChildren(formulaire, resultats);
  poserResultats();
}
function chercherTitre(delai) {
  const texte = saisieTitre.value.trim();
  clearTimeout(chercherTitre.minuterie);
  if (texte === recherche.texte && (recherche.trouves || recherche.etat === "Recherche…")) return;
  if (texte.length < 2) {
    Object.assign(recherche, { texte, trouves: null, etat: "" });
    return poserResultats();
  }
  chercherTitre.minuterie = setTimeout(async () => {
    Object.assign(recherche, { texte, etat: "Recherche…" }); // les résultats d'avant restent, en attendant
    poserResultats();
    let suite;
    try {
      suite = { trouves: lire(await base.functions.invoke("plateformes", { body: { recherche: texte } })), etat: "" };
    } catch (e) {
      console.error(e);
      suite = { trouves: null, etat: "Recherche impossible. Vérifie ta connexion et réessaie." };
    }
    if (recherche.texte !== texte) return; // on a continué à taper
    Object.assign(recherche, suite);
    if (ici.ecran === RECHERCHER) poserResultats();
  }, delai);
}
function poserResultats() {
  const { texte, trouves, etat } = recherche;
  resultats.classList.toggle("attend", etat === "Recherche…" && !!trouves);
  resultats.replaceChildren(
    ...(etat && !trouves ? [el("p", { role: "status" }, etat)] : []),
    ...(!texte && !etat ? [el("p", {}, "Tape un titre, en français ou dans sa langue d'origine."), el("button", { onclick: () => aller({ ecran: ACCUEIL }) }, "Choisir parmi les plus connus")] : []),
    ...(trouves ? [trouves.length ? el("ul", { className: "trouves" }, ...trouves.map(vueTrouve)) : endormi(el("p", { role: "status" }, `Aucun titre pour « ${texte} ».`))] : []),
    ...(texte.length > 1 && etat !== "Recherche…" ? [vueManuel(texte)] : []));
}
/** Film déjà coché dans une saga de ma liste. */
const dansSaga = (cle) => [...avis.keys()].some((id) => avis.get(id).gouts?.films?.some((x) => `movie/${x.id}` === cle) || fiche(id).films?.some((x, i) => `movie/${x.id}` === cle && estVu(id, [1, i + 1])));
function vueTrouve(c) {
  const o = oeuvreDe(c), mien = avis.get(o?.id);
  const ouvrir = () => aller(o ? { ecran: FICHE, id: o.id } : { ecran: PROPOSEE, proposee: c });
  const etat = mien?.place ? `N° ${mien.place} dans ton classement` : mien ? "Dans ta liste, à placer" : envies.get(o?.id)?.refus === false ? "Dans tes « Pourquoi pas »" : dansSaga(c.tmdb) ? "Vu, dans ta saga" : "";
  return el("li", {}, survolerAffiche(el("button", { className: "trouve", onclick: ouvrir }, photo(c.affiche, 185),
    el("span", {}, el("strong", {}, c.titre), el("span", {}, [{ Films: "Film", Séries: "Série", Animés: "Animé", "Dessins animés": "Animation" }[c.type], c.annee].filter(Boolean).join(", ")), ...(etat ? [el("small", {}, etat)] : []))), c.titre, async () => { await completerProposee(c); return completes.get(c.tmdb); }),
    ...(mien || dansSaga(c.tmdb) ? [] : [el("button", { "aria-label": `Je l'ai vu : ${c.titre}`, onclick: () => tenter(async () => (await ajouterVu(c)) ?? "Ajouté dans « À placer » ✓") }, "Vu")]));
}
/** Une saga entière, ou un titre absent de TMDB. */
function vueManuel(texte) {
  const nom = el("input", { value: texte, maxLength: 120, required: true, ariaLabel: "Titre" });
  const type = el("select", { "aria-label": "Catégorie" }, ...TYPES.map((t) => new Option(nomType(t), t, false, t === ici.type)));
  return el("details", {}, el("summary", {}, "Ajouter une saga ou un titre introuvable"),
    el("form", { className: "manuel", onsubmit: (e) => { e.preventDefault(); const titre = nom.value.trim(); if (titre) tenter(async () => (await ajouterManuel(type.value, titre)) ?? "Ajouté dans « À placer » ✓"); } },
      el("p", { className: "petit" }, "Pour toute une saga en une seule ligne, écris par exemple « Dune (saga) »."), nom, type, el("button", { className: "fort" }, "Ajouter")));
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
/** Œuvre du catalogue commun, ajoutée si elle n'y est pas. `c` : carte ou résultat de recherche, qui dit de quel titre exact il s'agit. */
const trouverPris = (type, nom) => [...oeuvres.values()].find((o) => o.type === type && o.titre.toLowerCase() === nom.toLowerCase());
async function trouverOeuvre(type, titre, c) {
  await charger(); // un ami vient peut-être d'ajouter ce titre
  const pris = (nom) => trouverPris(type, nom);
  const connu = c ? oeuvreDe({ ...c, type, titre }) : pris(titre);
  if (connu) return connu;
  titre = titre.slice(0, 110);
  if (pris(titre) && c?.annee) titre += ` (${c.annee})`; // même nom qu'un autre film
  const o = lire(await base.from("oeuvres").insert({ type, titre }).select().single());
  oeuvres.set(o.id, o);
  const cle = c?.cle ?? c?.tmdb;
  if (/^(movie|tv)\//.test(cle)) numeros.set(o.id, cle);
  return o;
}
/** Met un titre dans ma file d'attente, et l'enlève de « Pourquoi pas ». Renvoie un message s'il y est déjà. */
async function ajouterTitre(type, titre, c) {
  const o = await trouverOeuvre(type, titre, c);
  if (avis.has(o.id)) return `« ${o.titre} » est déjà dans ta liste.`;
  await ajouterOeuvre(o);
}
async function ajouterOeuvre(o) {
  avis.set(o.id, lire(await base.from("avis").insert({ oeuvre: o.id }).select().single()));
  feter(avis.size - 1);
  if (envies.has(o.id)) await oterEnvie(o);
  afficher();
  chargerPlateformes();
}
async function ajouterManuel(type, titre) {
  const deja = await ajouterTitre(type, titre);
  if (deja) return deja;
  await chargerPlateformes();
  const message = await ajouterVu({ type, titre }, trouverPris(type, titre));
  return message === RIEN ? undefined : message;
}

// --- « Tu as tout vu ? » : demandé quand on ajoute une série, ou un film qui fait partie d'une saga ---

const RIEN = "Rien d'ajouté.";
document.body.append(el("dialog", { id: "question", "aria-labelledby": "question-titre", onclick: (e) => { if (e.target === e.currentTarget) e.target.close(); } }));
addEventListener("popstate", () => $("question").close());
/**
 * Ajoute un titre vu, avec ce qui en a été vu. Un film d'une saga peut ajouter toute la saga, sur une seule ligne.
 * `deja` : œuvre déjà ajoutée, dont on précise seulement la suite. `rang` : « 2 sur 5 », quand plusieurs questions se suivent. Renvoie le message à afficher, ou rien.
 */
async function ajouterVu(c, deja, rang) {
  const seul = () => (deja ? undefined : ajouterTitre(c.type, c.titre, c));
  const connu = oeuvreDe(c), cle = c.cle ?? c.tmdb;
  let f = fiche((deja ?? connu)?.id);
  if (!f.saisons && (f.saga || f.v !== VERSION) && /^(movie|tv)\//.test(cle)) {
    await completerProposee({ tmdb: cle });
    f = completes.get(cle) ?? f;
  }
  const films = f.films ?? f.saga?.films, enSaga = films && !f.films;
  const tous = enSaga ? films.filter((x) => x.date <= dateDuJour()).map((_, i) => [1, i + 1]) : sortisDe(f);
  if (!suivi || tous.length < 2) return seul();

  const place = deja && avis.get(deja.id)?.place; // déjà classé : sa ligne, sa place et son avis ne bougent pas
  let o = enSaga ? [...oeuvres.values()].find((x) => x.type === c.type && fiche(x.id).films && fiche(x.id).saga?.id === f.saga.id) : deja ?? connu;
  const miens = new Set([...avis.keys()].map(cleDe)); // films de la saga déjà ajoutés un par un
  const vuAvant = tous.filter((e) => (o && estVu(o.id, e)) || (enSaga && [cle, ...miens].includes(`movie/${films[e[1] - 1].id}`)));
  if (place && !vuAvant.length && !films && avis.get(deja.id).revoir) vuAvant.push(devinerDernier(deja, tous));
  dire("");
  const choix = await demander({ titre: enSaga ? f.saga.nom : c.titre, enSaga, films, tous, vuAvant, place, rang, commencee: enSaga || place || avis.has(o?.id) && !deja });
  if (!choix) return RIEN;
  if (choix === "passer") return;
  dire("Enregistrement…", true);
  if (enSaga && !o) {
    o = await trouverOeuvre(c.type, `${f.saga.nom} (saga)`);
    if (!plateformes.get(o.id)?.tmdb) numeros.set(o.id, `movie/${films[0].id}`);
  }
  o ??= await trouverOeuvre(c.type, c.titre, c);
  if (choix === "garder") {
    await noterEnvie(o, { refus: false });
    if (avis.has(o.id)) await oterAvis(o);
  } else {
    if (!avis.has(o.id) && !place) await ajouterOeuvre(o);
    const vu = (e) => choix.includes(e);
    if (tous.some((e) => !vu(e) && estVu(o.id, e))) cocher(o, tous.filter((e) => !vu(e)), false);
    cocher(o, choix, true, null);
  }
  if (enSaga && deja && deja.id !== o.id && !place) await oterAvis(deja);
  if (films && choix !== "garder" && avis.has(o.id)) await demanderPrefere(o, choix.map(([, n]) => films[n - 1]));
  chargerPlateformes().then(() => (ici.id === o.id || ici.vue === A_VOIR) && !$("question").open && afficher());
  afficher();
  return choix === "garder" ? "Ajouté à ta liste « Pourquoi pas » ✓" : choix.length < tous.length ? "C'est noté ✓ La suite t'attend dans « À voir »." : place || avis.get(o.id).place ? `« ${o.titre} » : tout vu ✓` : enSaga ? `« ${o.titre} » ajouté dans « À placer » ✓` : rang && "C'est noté ✓";
}
/** Renvoie les épisodes ou films vus, « garder » (rien vu), ou null si la fenêtre est fermée. */
function demander({ titre, enSaga, films, tous, vuAvant, commencee, place, rang }) {
  const fenetre = $("question");
  return new Promise((repondre) => {
    let choix = null;
    const finir = (x) => { choix = x; fenetre.close(); };
    fenetre.onclose = () => { fenetre.replaceChildren(); repondre(choix); };
    const tete = (texte) => [el("button", { className: "fermer", onclick: () => fenetre.close() }, rang ? "Plus tard" : "Fermer"), el("h2", { id: "question-titre" }, titre), ...(rang ? [el("p", { className: "petit" }, rang)] : []), el("p", {}, texte)];
    const cocherFilms = () => {
      const cases = tous.map((e) => el("input", { type: "checkbox", checked: vuAvant.includes(e) }));
      return [el("ul", {}, ...tous.map(([, n], i) => el("li", {}, el("label", {}, photo(films[n - 1].affiche, 185), el("span", {}, el("strong", {}, films[n - 1].nom), el("small", {}, films[n - 1].date.slice(0, 4))), cases[i])))),
        el("button", { className: "fort", onclick: () => finir(cases.some((x) => x.checked) ? tous.filter((_, i) => cases[i].checked) : enSaga || place ? null : "garder") }, "Valider")];
    };
    const choisirDernier = () => {
      const { champs, vusJusque } = choixDernier(titre, tous, films, vuAvant.at(-1));
      return [el("div", { className: "place" }, ...champs, el("button", { className: "fort", onclick: () => finir(vusJusque()) }, "Valider"))];
    };
    const pasTout = () => {
      fenetre.replaceChildren(...tete(films ? "Coche les films que tu as vus. Les autres t'attendront dans « À voir »." : "Quel est le dernier épisode que tu as vu ?"), ...(films ? cocherFilms() : choisirDernier()));
      fenetre.querySelector("input, select").focus();
    };
    fenetre.replaceChildren(...tete(enSaga ? `Ce film fait partie d'une saga de ${tous.length} films. Tu as tout vu ?` : `${tous.length} ${films ? "films" : "épisodes"} sortis. Tu as tout vu ?`),
      el("div", { className: "reponses" },
        el("button", { className: "fort", onclick: () => finir(tous) }, "Oui, tout vu"),
        el("button", { onclick: pasTout }, "Non, pas tout"),
        ...(commencee ? [] : [el("button", { onclick: () => finir("garder") }, "Pas encore commencé")]),
        ...(enSaga ? [el("button", { onclick: () => finir(vuAvant) }, vuAvant.length > 1 ? "Seulement ceux de ma liste" : "Seulement ce film")] : []),
        ...(rang ? [el("button", { className: "lien", onclick: () => finir("passer") }, "Passer ce titre")] : [])));
    fenetre.showModal();
  });
}
// --- Une saga tient sur une seule ligne : ses films ajoutés un par un y sont rangés tout seuls ---

const sagasLaissees = new Set(); // un seul film sorti, ou serveur en panne : ne pas redemander avant la prochaine ouverture
const sagasFaites = new Set(); // œuvres dont on demandera la suite
let rangement = null;
const sagaDe = (a) => { const f = fiche(a.oeuvre); return !f.films && !f.saisons && !sagasLaissees.has(f.saga?.id) && f.saga?.id; };
/** Films que TMDB partage entre plusieurs sagas, alors qu'on n'en attend qu'une. Pour les autres cas : « Ranger dans une saga », sur la fiche. */
const FAMILLES = [[268, 364, 414, 415, 272, 155, 49026, 414906]]; // Batman : 1989 à 1997, The Dark Knight, The Batman
const familleDe = (a) => { const f = fiche(a.oeuvre).films?.map((x) => x.id) ?? [+cleDe(a.oeuvre).split("movie/")[1]]; return FAMILLES.find((l) => f.some((id) => l.includes(id))); };
/** Mes sagas, la mieux classée d'abord. */
const mesSagas = () => [...avis.values()].filter((a) => fiche(a.oeuvre).films).sort((a, b) => (a.place ?? 1e9) - (b.place ?? 1e9) || a.oeuvre - b.oeuvre);
/** La saga de ma liste qui doit accueillir ce titre d'une même famille, s'il y en a une. */
const accueillante = (a) => { const l = familleDe(a), s = l && mesSagas().find((x) => familleDe(x) === l); return s !== a && !a.trop && s; };
/** Sans danger à tout moment : ne fait rien pendant un déplacement, un duel, une question, ou sur un autre écran. */
function rangerSagas() {
  const libre = () => moi && suivi && !ici.ecran && ici.vue !== DECOUVRIR && !$("appli").hidden && !versus.occupe && !aRanger.size && !envoiEnCours && !document.querySelector("dialog[open]") && !scene.classList.contains("en-main");
  if (rangement || !libre() || ![...avis.values()].some((a) => sagaDe(a) || accueillante(a))) return rangement ?? Promise.resolve();
  return (rangement = (async () => {
    const pour = moi;
    let faits = 0;
    const familles = async () => {
      for (let a; pour === moi && libre() && (a = [...avis.values()].find(accueillante)); ) (await joindre(oeuvres.get(accueillante(a).oeuvre), a)) ? faits++ : (a.trop = true);
    };
    try {
      await travaux;
      await familles();
      for (const [id, siens] of Map.groupBy([...avis.values()].filter(sagaDe), sagaDe)) {
        const cle = cleDe(siens[0].oeuvre);
        await completerProposee({ tmdb: cle });
        await travaux;
        if (pour !== moi || !libre()) break;
        const saga = completes.get(cle)?.saga;
        const n = saga?.films?.filter((x) => x.date <= dateDuJour()).length > 1 ? await rangerSaga(saga, siens.filter((a) => avis.get(a.oeuvre) === a)) : 0;
        faits += n;
        if (!n) sagasLaissees.add(id);
      }
      if (faits) await chargerPlateformes();
      await familles();
    } catch (e) {
      console.error(e); // repris à la prochaine ouverture : un film n'est retiré qu'une fois sa saga enregistrée
      for (const a of avis.values()) {
        if (sagaDe(a)) sagasLaissees.add(sagaDe(a));
        a.trop = true;
      }
    }
    rangement = null;
    if (faits && pour === moi) {
      afficher();
      dire(`${faits} titre${faits > 1 ? "s" : ""} rangé${faits > 1 ? "s" : ""} dans ${faits > 1 ? "leur" : "sa"} saga ✓`);
    }
  })());
}
/** Les films seuls d'une saga TMDB rejoignent sa ligne, créée s'il le faut. Renvoie leur nombre. */
async function rangerSaga(saga, siens) {
  const numero = (a) => saga.films.findIndex((x) => `movie/${x.id}` === cleDe(a.oeuvre)) + 1;
  siens = siens.filter(numero);
  if (!siens.length) return 0;
  const memes = [...oeuvres.values()].filter((x) => fiche(x.id).films && fiche(x.id).saga?.id === saga.id);
  const o = memes.find((x) => avis.has(x.id)) ?? memes[0] ?? await trouverOeuvre(oeuvres.get(siens[0].oeuvre).type, `${saga.nom} (saga)`);
  if (!plateformes.get(o.id)?.tmdb) numeros.set(o.id, `movie/${saga.films[0].id}`);
  if (!(await fondre(o, siens, siens.map(numero)))) return 0;
  sagasFaites.add(o.id);
  return siens.length;
}
/** Range un film, ou une autre saga, dans une saga de ma liste dont il ne fait pas partie pour TMDB : ses films vus sont gardés dans `gouts.films`. */
async function joindre(o, a) {
  const f = fiche(a.oeuvre), id = a.oeuvre, sortis = f.films ? sortisDe(f) : [], faits = sortis.filter((e) => estVu(id, e));
  const films = f.films ? (faits.length ? faits : sortis).map(([, n]) => f.films[n - 1]) : [{ id: +cleDe(id).split("/")[1], nom: oeuvres.get(id).titre, affiche: f.affiche, date: f.annee ?? "" }];
  const siens = [...(a.gouts?.films ?? []), ...films.map((x) => ({ id: x.id, nom: x.nom, affiche: x.affiche, date: x.date }))];
  if (faits.length && faits.length === sortis.length) { // tout est vu : sinon, la suite reste dans « À voir »
    if (!(await fondre(o, [a], [], siens))) return false;
    lire(await base.from("episodes").delete().eq("membre", moi).eq("oeuvre", id));
    vus.delete(id);
    return true;
  }
  return fondre(o, [a], [], siens);
}
/** Le cœur des deux : la saga prend la meilleure place s'il lui en manque une, et garde tout ce qui a été dit. Faux, sans rien toucher, si ça ne tient pas. */
async function fondre(o, siens, numeros, films = []) {
  siens = siens.toSorted((a, b) => (a.place ?? 1e9) - (b.place ?? 1e9));
  const mien = avis.get(o.id), tous = [...(mien ? [mien] : []), ...siens], places = siens.filter((a) => a.place && oeuvres.get(a.oeuvre).type === o.type);
  const reunir = (champ) => [...new Set(tous.flatMap((a) => a[champ] ?? []))], premier = (champ) => tous.map((a) => a[champ]).find(Boolean);
  const prefere = tous.map((a) => a.gouts?.prefere).find(Boolean) ?? (places.length > 1 ? +cleDe(places[0].oeuvre).split("/")[1] : undefined); // le mieux classé
  const note = [...(mien?.note ? [mien.note] : []), ...siens.filter((a) => a.note).map((a) => `${oeuvres.get(a.oeuvre).titre} : ${a.note}`)].join("\n");
  const enPlus = [...new Map([...(mien?.gouts?.films ?? []), ...films].map((x) => [x.id, x])).values()];
  const herite = !mien?.place && places[0];
  const valeurs = {
    place: mien?.place ?? places[0]?.place ?? null, forts: reunir("forts"), faibles: reunir("faibles"), revoir: premier("revoir") ?? "", ou_en: premier("ou_en") ?? "", note,
    gouts: { ...Object.assign({}, ...tous.toReversed().map((a) => a.gouts)), ...(prefere && { prefere }), ...(enPlus.length && { films: enPlus }) },
    ...(herite?.duels?.length && { duels: herite.duels }),
  };
  if (note.length > 2000 || JSON.stringify(valeurs.gouts).length > 7000) return false; // limites de la base
  if (mien) {
    const neuves = Object.fromEntries(Object.entries(valeurs).filter(([k, v]) => JSON.stringify(v) !== JSON.stringify(mien[k])));
    if (Object.keys(neuves).length) lire(await base.from("avis").update(neuves).eq("membre", moi).eq("oeuvre", o.id));
    Object.assign(mien, neuves);
  } else avis.set(o.id, lire(await base.from("avis").insert({ oeuvre: o.id, ...valeurs, ajoute_le: siens.map((a) => a.ajoute_le).filter(Boolean).sort()[0] ?? null }).select().single())); // sa date d'origine : rien de neuf pour les amis
  if (numeros.length) {
    lire(await base.from("episodes").upsert(numeros.map((episode) => ({ membre: moi, oeuvre: o.id, saison: 1, episode, vu_le: null })), { ignoreDuplicates: true }));
    const v = vusDe(o.id);
    if (!v.saisons.has(1)) v.saisons.set(1, new Set());
    for (const n of numeros) v.saisons.get(1).add(n);
  }
  coches++;

  const types = new Set(siens.filter((a) => a.place).map((a) => oeuvres.get(a.oeuvre).type));
  for (const a of siens) await oterAvis(oeuvres.get(a.oeuvre));
  if (envies.has(o.id)) await oterEnvie(o);
  if (herite) { // ses duels gagnés ou perdus passent à la saga
    const touches = [...avis.values()].filter((a) => a.duels?.includes(herite.oeuvre));
    for (const a of touches) a.duels = [...new Set(a.duels.map((id) => (id === herite.oeuvre ? o.id : id)))];
    garderDuels(touches.map((a) => a.oeuvre));
  }
  Object.assign(versus, { duel: null, monte: null, retour: null });
  derniere = null;
  bilan.replaceChildren();
  for (const t of types) {
    const ids = classes(t).map((a) => a.oeuvre);
    if (ids.length) rangerVersus(t, ids);
  }
  for (let i = 0; envoiEnCours && i < 50; i++) await new Promise((r) => setTimeout(r, 100));
  return true;
}
/** Bouton de la fiche, pour les sagas que TMDB sépare : Spider-Man, par exemple. */
function choixSaga(o) {
  const a = avis.get(o.id), sagas = mesSagas().filter((x) => x !== a);
  if (!a || !suivi || fiche(o.id).saisons && !fiche(o.id).films || !cleDe(o.id).startsWith("movie/") || !sagas.length) return [];
  const ouvrir = () => {
    const fenetre = $("question");
    fenetre.onclose = () => fenetre.replaceChildren();
    fenetre.replaceChildren(el("button", { className: "fermer", onclick: () => fenetre.close() }, "Annuler"), el("h2", { id: "question-titre" }, "Dans quelle saga ?"), el("p", {}, `« ${o.titre} » n'aura plus sa propre place : il sera compté dans la saga.`),
      el("ul", { className: "affiches" }, ...sagas.map((x) => { const s = oeuvres.get(x.oeuvre); return afficheACocher({ affiche: fiche(s.id).affiche, titre: s.titre }, false, "", () => { fenetre.close(); tenter(async () => {
        await travaux;
        if (!(await joindre(s, a))) return "Impossible : cette saga contient déjà trop de texte.";
        Object.assign(ici, { ecran: FICHE, id: s.id });
        history.replaceState({ ...ici }, "");
        montrer(0);
        return `Rangé dans « ${s.titre} » ✓`;
      }); }); })));
    fenetre.showModal();
  };
  return [el("button", { onclick: ouvrir }, "Ranger dans une saga")];
}
/** Films rangés à la main ou par famille, sous ceux de TMDB. */
function vueFilmsEnPlus(o) {
  const a = avis.get(o.id), films = a?.gouts?.films ?? [];
  const oter = (x) => tenter(async () => {
    const { films: l, prefere, ...reste } = a.gouts, gouts = { ...reste, ...(prefere && prefere !== x.id && { prefere }), ...(l.length > 1 && { films: l.filter((y) => y.id !== x.id) }) };
    lire(await base.from("avis").update({ gouts }).eq("membre", moi).eq("oeuvre", o.id));
    a.gouts = gouts;
    afficher();
    return `« ${x.nom} » n'est plus dans cette saga.`;
  });
  return films.length ? [el("section", {}, el("h3", {}, "Aussi dans ta saga"), el("ul", { className: "lignes en-plus" }, ...films.map((x) => el("li", {}, photo(x.affiche, 92), el("span", {}, el("strong", {}, x.nom), " ", el("small", {}, String(x.date ?? "").slice(0, 4))), el("button", { "aria-label": `Retirer : ${x.nom}`, onclick: () => oter(x) }, "Retirer")))))] : [];
}

// --- Le film préféré d'une saga, facultatif ---

const nomPrefere = (a) => a.gouts?.prefere && ([...(fiche(a.oeuvre).films ?? []), ...(a.gouts.films ?? [])].find((x) => x.id === a.gouts.prefere)?.nom ?? "");
async function garderPrefere(o, id) {
  const a = avis.get(o.id), { prefere, ...gouts } = a.gouts ?? {};
  if (prefere !== id) gouts.prefere = id; // toucher le même l'enlève
  lire(await base.from("avis").update({ gouts }).eq("membre", moi).eq("oeuvre", o.id));
  a.gouts = gouts;
}
const affichesFilms = (o, films, onclick) => el("ul", { className: "affiches preferes" }, ...films.map((x) => afficheACocher({ affiche: x.affiche, titre: x.nom }, avis.get(o.id).gouts?.prefere === x.id, "♥", () => onclick(x))));
function vuePrefere(o) {
  const rien = !commence(o.id), sortis = sortisDe(fiche(o.id)).length; // rien de coché : tous ceux qui sont sortis
  const films = [...(fiche(o.id).films ?? []).filter((_, i) => (rien ? i < sortis : estVu(o.id, [1, i + 1]))), ...(avis.get(o.id)?.gouts?.films ?? [])];
  return !avis.has(o.id) || films.length < 2 ? [] : [el("section", {}, el("h3", {}, "Ton film préféré"), el("p", { className: "petit" }, "Facultatif. Touche son affiche, touche-la encore pour l'enlever."),
    affichesFilms(o, films, (x) => tenter(async () => { await garderPrefere(o, x.id); afficher(); })))];
}
/** Juste après l'ajout d'une saga. « Passer » : rien n'est enregistré. */
function demanderPrefere(o, films) {
  if (films.length < 2 || avis.get(o.id).gouts?.prefere) return;
  const fenetre = $("question");
  return new Promise((fini) => {
    fenetre.onclose = () => { fenetre.replaceChildren(); fini(); };
    fenetre.replaceChildren(el("button", { className: "fermer", onclick: () => fenetre.close() }, "Passer"), el("h2", { id: "question-titre" }, "Ton film préféré ?"), el("p", {}, `Dans « ${o.titre.replace(/ \(saga\)$/, "")} ». C'est facultatif.`),
      affichesFilms(o, films, async (x) => { fenetre.close(); await tenter(() => garderPrefere(o, x.id)); }));
    fenetre.showModal();
  });
}
/** Titres de ma liste pour lesquels on ne sait pas encore ce qui a été vu : séries, sagas, et films qui font partie d'une saga (une seule fois par saga). */
function aPreciser() {
  const connues = new Set([...oeuvres.values()].filter((o) => fiche(o.id).films && (avis.has(o.id) || commence(o.id))).map((o) => fiche(o.id).saga?.id));
  return TYPES.flatMap((t) => [...classes(t), ...enAttente(t)]).filter((a) => a.revoir !== "Abandonné").map((a) => oeuvres.get(a.oeuvre)).filter((o) => {
    const f = fiche(o.id);
    if (sagasFaites.has(o.id)) return sortisDe(f).some((e) => !estVu(o.id, e));
    if (commence(o.id)) return false;
    if (f.saisons) return sortisDe(f).length > 1;
    if (!f.saga?.id || connues.has(f.saga.id)) return false;
    return connues.add(f.saga.id);
  });
}
const SUITES_VUES = () => `seenly-suites-${moi}`; // jour où l'on a répondu « Plus tard »
let enQuestions = false;
/** À l'ouverture, pose les questions l'une après l'autre. « Plus tard » : on les repose un autre jour. */
async function demanderSuites() {
  const pour = moi;
  const libre = () => pour && pour === moi && suivi && !ici.ecran && !document.hidden && !document.querySelector("dialog[open]") && !scene.classList.contains("en-main") && !aRanger.size;
  if (enQuestions || !libre() || localStorage.getItem(SUITES_VUES()) === dateDuJour()) return;
  enQuestions = true;
  try {
    let liste = aPreciser();
    const films = liste.filter((o) => !fiche(o.id).saisons);
    for (let i = 0; i < films.length; i += 4) await Promise.all(films.slice(i, i + 4).map((o) => completerProposee({ tmdb: cleDe(o.id) })));
    const sortis = (o) => completes.get(cleDe(o.id))?.saga?.films?.filter((x) => x.date <= dateDuJour()).length > 1;
    liste = liste.filter((o) => fiche(o.id).saisons || sortis(o));
    if (!liste.length || !libre()) return;
    sagasFaites.clear();
    let faits = 0;
    for (const [i, o] of liste.entries()) {
      const reponse = await ajouterVu({ type: o.type, titre: o.titre, cle: cleDe(o.id) }, o, liste.length > 1 ? `Titre ${i + 1} sur ${liste.length} de ta liste` : "Dans ta liste");
      if (pour !== moi) return;
      if (reponse === RIEN) break;
      if (reponse) faits++;
    }
    localStorage.setItem(SUITES_VUES(), dateDuJour());
    dire(faits ? "C'est noté ✓ Ce qu'il te reste à voir est dans « À voir »." : "");
  } catch (e) {
    console.error(e);
    dire(ECHEC, true);
  } finally {
    enQuestions = false;
  }
}
document.addEventListener("visibilitychange", () => moi && !$("appli").hidden && demanderSuites());

// --- Accueil : toucher ce qu'on a déjà vu, puis ses préférés, puis où on en est ---

const ACCUEILLI = () => `seenly-accueilli-${moi}`;
const accueilVide = () => ({ etape: 1, type: TYPES[0], rayon: "", listes: new Map(), choix: new Map(), tops: new Map(), suites: new Map(), envoi: false, chargement: null });
const accueil = accueilVide(); // listes : catégorie et rayon → titres connus ; choix : titres touchés ; tops : catégorie → préférés, dans l'ordre ; suites : œuvre → ce qui en est vu
const RAYONS = ["", "Récents", "Action", "Comédie", "Drame", "Science-fiction", "Fantastique", "Policier", "Mystère", "Thriller", "Horreur", "Romance", "Aventure", "Famille", "Histoire", "Guerre", "Documentaire"]; // « » : tous. Les mêmes que dans plateformes.js
const rayonsDe = (type) => RAYONS.filter((r) => (type !== "Séries" || !["Thriller", "Horreur", "Romance", "Histoire", "Fantastique", "Aventure"].includes(r)) && (!type.includes("nimés") || r !== "Documentaire")); // TMDB n'a pas ces genres pour les séries, ou les confond avec un autre
const cleListe = () => `${accueil.type}/${accueil.rayon}`;
const cleAccueil = (c) => (c.saga ? `saga/${c.saga}` : c.tmdb);
const sagaPrise = (c) => [...oeuvres.values()].find((o) => o.type === c.type && fiche(o.id).films && fiche(o.id).saga?.id === c.saga) ?? trouverPris(c.type, c.titre);
const priseDe = (c) => (c.saga ? sagaPrise(c) : oeuvreDe(c));

async function chargerConnus() {
  const { type, rayon } = accueil, cle = cleListe();
  const l = accueil.listes.get(cle) ?? { titres: [], page: 0 };
  if (l.enCours || l.fini) return;
  l.enCours = true;
  l.rate = false;
  accueil.listes.set(cle, l);
  poserConnus();
  try {
    const avant = l.titres.length;
    do { // ceux de ma liste sont écartés : continuer tant qu'il y a peu de nouveau à montrer
      const recus = lire(await base.functions.invoke("plateformes", { body: { populaires: type, page: l.page + 1, ...(rayon && { rayon }) } }));
      l.page++;
      l.fini = !recus.length || l.page === 20;
      const deja = new Set(l.titres.map(cleAccueil));
      l.titres.push(...recus.filter((c) => !deja.has(cleAccueil(c)) && !avis.has(priseDe(c)?.id) && !dansSaga(c.tmdb)));
      poserConnus();
    } while (!l.fini && l.titres.length < avant + 12 && ici.ecran === ACCUEIL && cle === cleListe());
  } catch (e) {
    console.error(e);
    l.rate = true;
  }
  l.enCours = false;
  poserConnus();
}
const grille = el("ul", { className: "affiches" }), suiteGrille = el("div", {});
/** Une affiche qui se coche. `marque` : le texte posé dessus une fois choisie. */
const afficheACocher = (c, choisie, marque, onclick) => el("li", {}, el("button", { "aria-pressed": choisie, onclick }, photo(c.affiche, 185), el("span", {}, c.titre.replace(/ \(saga\)$/, "")), ...(c.saga ? [el("small", {}, "Saga")] : []), el("i", { "aria-hidden": "true" }, marque)));
function poserConnus() {
  if (ici.ecran !== ACCUEIL || accueil.etape !== 1) return;
  const { choix } = accueil, type = cleListe(), l = accueil.listes.get(type) ?? { titres: [] };
  if (grille.dataset.type !== type || !l.titres.length) grille.replaceChildren();
  grille.dataset.type = type;
  grille.append(...l.titres.slice(grille.children.length).map((c) => { // les affiches déjà posées ne bougent pas
    const cle = cleAccueil(c);
    return afficheACocher(c, choix.has(cle), "✓", (e) => {
      choix.has(cle) ? choix.delete(cle) : choix.set(cle, c);
      e.currentTarget.ariaPressed = choix.has(cle);
      poserBarre();
    });
  }));
  suiteGrille.replaceChildren(l.enCours ? el("p", { role: "status" }, "Chargement…")
    : l.rate ? el("div", { className: "choix" }, el("p", {}, "Titres pas chargés. Vérifie ta connexion."), el("button", { onclick: chargerConnus }, "Réessayer"))
    : l.fini ? (l.titres.length ? "" : el("p", {}, "Rien de nouveau dans ce rayon.")) : el("button", { onclick: chargerConnus }, "Voir plus de titres"));
}
const barre = el("div", { className: "barre" });
function poserBarre() {
  const n = accueil.choix.size;
  barre.replaceChildren(n ? el("button", { className: "fort", disabled: accueil.envoi, onclick: validerVus }, accueil.envoi ? "Enregistrement…" : `Ajouter ${n} titre${n > 1 ? "s" : ""}`)
    : avis.size ? "" : el("button", { onclick: quitterAccueil }, "Passer"));
}
function vueAccueil() {
  const { etape, type, rayon } = accueil;
  if (etape === 2) return vuePreferes();
  if (etape === 3) return vueSuites();
  if (!accueil.listes.has(cleListe())) queueMicrotask(chargerConnus);
  queueMicrotask(poserConnus);
  poserBarre();
  return [el("h2", {}, "Qu'as-tu déjà vu ?"), el("p", {}, "Touche tout ce que tu as vu, même en partie.", ...(avis.size ? [" Un titre manque ? ", el("button", { className: "lien", onclick: ouvrirRecherche }, "Cherche-le par son nom"), "."] : [" Le reste se cherche plus tard, par son titre."])),
    el("div", { className: "types", role: "group", "aria-label": "Catégorie" }, ...TYPES.map((t) => el("button", { "aria-pressed": t === type, onclick: () => { accueil.type = t; if (!rayonsDe(t).includes(rayon)) accueil.rayon = ""; afficher(); $("volet").querySelector(".types [aria-pressed=true]").focus({ preventScroll: true }); } }, nomType(t)))),
    el("div", { className: "rayons", role: "group", "aria-label": "Genre" }, ...rayonsDe(type).map((r) => el("button", { value: r, "aria-pressed": r === rayon, onclick: () => { // sans refaire la rangée : elle garde son défilement
      accueil.rayon = r;
      for (const b of $("volet").querySelectorAll(".rayons button")) b.ariaPressed = b.value === r;
      accueil.listes.has(cleListe()) ? poserConnus() : chargerConnus();
    } }, r || "Tous"))),
    grille, suiteGrille, barre];
}
async function validerVus() {
  if (accueil.envoi) return;
  accueil.envoi = true;
  poserBarre();
  const pour = moi;
  try {
    dire("Enregistrement…", true);
    const ids = await ajouterPlusieurs([...accueil.choix.values()]);
    if (pour !== moi) return;
    localStorage.setItem(ACCUEILLI(), "oui");
    dire("Ajouté ✓");
    accueil.suites = new Map([...ids].filter(([, c]) => c.saga || c.tmdb.startsWith("tv/")).map(([id, c]) => [id, { c, li: el("li"), partiel: null }]));
    accueil.tops = new Map(TYPES.filter((t) => !classes(t).length && enAttente(t).length).map((t) => [t, []]));
    accueil.affiches = ids;
    accueil.chargement = chargerPlateformes();
    accueil.etape = 2;
    if ([...accueil.tops.keys()].every((t) => enAttente(t).length < 2)) validerPreferes();
    else if (ici.ecran === ACCUEIL) { afficher(); scrollTo(0, 0); }
  } catch (e) {
    console.error(e);
    dire(ECHEC, true);
  }
  accueil.envoi = false;
  if (accueil.etape === 1) poserBarre();
}
/** Tous d'un coup : un par un, trente titres prendraient une minute. Renvoie œuvre → titre choisi. */
async function ajouterPlusieurs(choisis) {
  await charger();
  choisis = choisis.sort((a, b) => !!b.saga - !!a.saga || b.tmdb.startsWith("tv/") - a.tmdb.startsWith("tv/")); // leurs fiches servent dès l'étape d'après
  const manquants = choisis.filter((c) => !priseDe(c)), noms = new Set();
  const lignes = manquants.map((c) => {
    let titre = c.titre.slice(0, 110);
    if (trouverPris(c.type, titre) || noms.has(`${c.type}/${titre}`.toLowerCase())) titre += ` (${c.annee})`; // même nom qu'un autre
    noms.add(`${c.type}/${titre}`.toLowerCase());
    return { type: c.type, titre };
  });
  const crees = lignes.length ? lire(await base.from("oeuvres").insert(lignes).select()) : [];
  const ids = new Map();
  for (const o of crees) {
    oeuvres.set(o.id, o);
    const c = manquants[lignes.findIndex((l) => l.type === o.type && l.titre === o.titre)];
    numeros.set(o.id, c.tmdb);
    ids.set(o.id, c);
  }
  for (const c of choisis) if (!manquants.includes(c)) ids.set(priseDe(c).id, c);
  const nouveaux = [...ids.keys()].filter((id) => !avis.has(id));
  if (nouveaux.length) for (const a of lire(await base.from("avis").insert(nouveaux.map((oeuvre) => ({ oeuvre }))).select())) avis.set(a.oeuvre, a);
  for (const id of nouveaux) if (envies.has(id)) await oterEnvie(oeuvres.get(id));
  return ids;
}
function vuePreferes() {
  const partie = (type, top) => {
    const liste = el("ul", { className: "affiches" });
    const poser = () => liste.replaceChildren(...enAttente(type).map(({ oeuvre: id }, i) => {
      const c = accueil.affiches.get(id) ?? { titre: oeuvres.get(id).titre, affiche: fiche(id).affiche }, rang = top.indexOf(id);
      return afficheACocher(c, rang >= 0, rang + 1, () => {
        rang < 0 ? top.push(id) : top.splice(rang, 1);
        poser();
        liste.children[i].firstChild.focus({ preventScroll: true });
      });
    }));
    poser();
    return el("section", {}, el("h3", {}, nomType(type)), liste);
  };
  barre.replaceChildren(el("button", { className: "fort", onclick: validerPreferes }, "Continuer"));
  return [el("h2", {}, "Tes préférés ?"), el("p", {}, "Touche-les du meilleur au moins bon : ton classement commence. Tu placeras les autres quand tu veux."),
    ...[...accueil.tops].filter(([t]) => enAttente(t).length > 1).map(([t, top]) => partie(t, top)), barre];
}
function validerPreferes() {
  for (const [type, top] of accueil.tops) {
    const file = enAttente(type);
    if (file.length === 1) top.push(file[0].oeuvre); // seul, il est forcément premier
    if (top.length) ranger(type, top);
  }
  accueil.tops = new Map();
  aDemander = null; // les avis viendront plus tard
  if (!suivi || !accueil.suites.size) return finirAccueil();
  accueil.etape = 3;
  if (ici.ecran === ACCUEIL) { afficher(); scrollTo(0, 0); }
}
function vueSuites() {
  barre.replaceChildren(el("button", { className: "fort", onclick: finirAccueil }, "Terminer"));
  queueMicrotask(poserSuites);
  return [el("h2", {}, "Tu as tout vu ?"), el("p", {}, "Sinon, dis où tu en es : la suite t'attendra dans « À voir »."), el("ul", { className: "lignes suites" }, ...[...accueil.suites.values()].map((s) => s.li)), barre];
}
/** Remplit chaque ligne quand sa fiche arrive, sans toucher à celles déjà réglées. */
function poserSuites() {
  if (accueil.etape !== 3) return;
  for (const [id, s] of accueil.suites) {
    const tous = sortisDe(fiche(id)), pret = tous.length > 0;
    if (s.pret || (s.li.firstChild && !pret)) continue;
    s.pret = pret;
    const o = oeuvres.get(id);
    const poser = () => s.li.replaceChildren(photo(s.c.affiche, 92), el("strong", {}, o.titre.replace(/ \(saga\)$/, "")),
      ...(pret ? [el("div", { className: "choix" }, ...[["Tout vu", null], ["Pas tout", choixDernier(o.titre, tous, fiche(id).films)]].map(([nom, partiel]) =>
        el("button", { "aria-pressed": !partiel === !s.partiel, "aria-label": `${nom} : ${o.titre}`, onclick: () => { s.partiel = partiel; poser(); s.li.querySelector("[aria-pressed=true]").focus({ preventScroll: true }); } }, nom))),
        ...(s.partiel ? [el("div", { className: "dernier" }, el("small", {}, `Le dernier ${fiche(id).films ? "film" : "épisode"} que tu as vu`), el("div", { className: "choix" }, ...s.partiel.champs))] : [])] : [el("small", {}, "Chargement…")]));
    poser();
  }
}
async function finirAccueil() {
  const { suites, chargement, affiches } = accueil, pour = moi, n = affiches.size, type = oeuvres.get(affiches.keys().next().value).type;
  Object.assign(accueil, accueilVide());
  aller({ vue: CLASSEMENT, type });
  dire(`${n} titre${n > 1 ? "s" : ""} dans ta liste ✓`);
  feter(avis.size - n);
  if (!suivi) return;
  await chargement; // les fiches disent combien d'épisodes sont sortis
  if (pour !== moi) return;
  for (const [id, { partiel }] of suites) {
    const vuJusque = partiel ? partiel.vusJusque() : sortisDe(fiche(id));
    if (vuJusque.length) cocher(oeuvres.get(id), vuJusque, true, null);
  }
}
function quitterAccueil() {
  localStorage.setItem(ACCUEILLI(), "oui");
  aller({ vue: CLASSEMENT });
}

/** Le titre quitte le catalogue si je l'ai ajouté et que personne ne s'en sert : sinon la base refuse, et c'est voulu. */
async function quitterCatalogue(o) {
  if (o.ajoute_par !== moi) return;
  const { error } = await base.from("oeuvres").delete().eq("id", o.id).eq("ajoute_par", moi);
  if (!error) oeuvres.delete(o.id);
}
async function oterAvis(o) {
  lire(await base.from("avis").delete().eq("membre", moi).eq("oeuvre", o.id));
  avis.delete(o.id);
  if (!envies.has(o.id)) await quitterCatalogue(o);
}
/** Ajouté par erreur : demande confirmation, puis efface la place, l'avis et les épisodes cochés. */
function retirer(o) {
  const a = avis.get(o.id), fenetre = $("question"), rang = a.place;
  const perdu = [...(rang ? ["sa place"] : []), ...(a.note || a.revoir || a.forts.length || a.faibles.length ? ["ton avis"] : []), ...(commence(o.id) ? ["tes épisodes cochés"] : [])];
  const etat = el("p", { role: "status" });
  const oter = async (e) => {
    const bouton = e.currentTarget;
    bouton.disabled = true;
    etat.textContent = "Suppression…";
    try {
      await travaux; // une coche peut être en cours d'envoi
      if (commence(o.id)) lire(await base.from("episodes").delete().eq("membre", moi).eq("oeuvre", o.id));
      vus.delete(o.id);
      coches++;
      await oterAvis(o);
    } catch (x) {
      console.error(x);
      etat.textContent = ECHEC;
      return void (bouton.disabled = false);
    }
    brouillons.delete(o.id);
    if (affiche === o.id) affiche = null;
    if (aDemander === o.id) aDemander = null;
    fenetre.close();
    if (ici.ecran === FICHE) {
      await new Promise((suite) => { // quitter sa fiche avant de réafficher la liste
        addEventListener("popstate", () => setTimeout(suite), { once: true });
        setTimeout(suite, 500);
        history.back();
      });
      if (ici.ecran === FICHE && ici.id === o.id) aller({ vue: CLASSEMENT, type: o.type }); // rien derrière : ouverte par une notification
    }
    if (rang) ranger(o.type, classes(o.type).map((x) => x.oeuvre)); // les suivants remontent
    else afficher();
    dire(`« ${o.titre} » supprimé.`);
  };
  fenetre.onclose = () => fenetre.replaceChildren();
  fenetre.replaceChildren(el("button", { className: "fermer", onclick: () => fenetre.close() }, "Annuler"), el("h2", { id: "question-titre" }, "Supprimer ce titre ?"),
    el("p", {}, `« ${o.titre} » quittera ta liste${perdu.length ? `, avec ${perdu.length > 1 ? `${perdu.slice(0, -1).join(", ")} et ${perdu.at(-1)}` : perdu[0]}. C'est définitif` : ""}.`),
    etat, el("button", { className: "fort", onclick: oter }, "Supprimer"));
  fenetre.showModal();
}

// --- Questionnaire : une question par écran ---

const brouillons = new Map(); // id de l'œuvre → réponses en cours et question affichée
let affiche = null; // œuvre dont le questionnaire est à l'écran
const modifier = (id) => aller({ ecran: AVIS, id });
function afficherQuestions(o) {
  if (affiche === o.id) return; // ne pas effacer ce qui est en train d'être tapé
  affiche = o.id;
  const a = avis.get(o.id);
  if (!brouillons.has(o.id)) brouillons.set(o.id, { forts: a.forts, faibles: a.faibles, revoir: a.revoir, ou_en: a.ou_en, note: a.note, etape: 0 });
  poserQuestion(o);
}
function poserQuestion(o) {
  const b = brouillons.get(o.id);
  const basculer = (liste, x) => (liste.includes(x) ? liste.filter((y) => y !== x) : [...liste, x]);
  const refaire = (action) => (e) => {
    action();
    const rang = [...$("volet").querySelectorAll("button")].indexOf(e.currentTarget);
    poserQuestion(o);
    $("volet").querySelectorAll("button")[rang]?.focus({ preventScroll: true }); // les boutons viennent d'être recréés
  };
  const choix = (liste, pris, action) => el("div", { className: "choix" }, ...liste.map((x) => el("button", { "aria-pressed": pris(x), onclick: refaire(() => action(x)) }, x)));
  const plusieurs = (objet, champ, proposes, generaux) => choix([...new Set([...(proposes?.length ? proposes : generaux), ...objet[champ]])], (x) => objet[champ].includes(x), (x) => (objet[champ] = basculer(objet[champ], x)));
  const un = (objet, champ, liste) => choix(liste, (x) => objet[champ] === x, (x) => (objet[champ] = objet[champ] === x ? "" : x));
  const saisie = (balise, champ, titre, proprietes) => el("label", {}, titre, el(balise, { value: b[champ], oninput: (e) => (b[champ] = e.target.value), ...proprietes }));

  const avecOu = [A_JOUR, PAS_FINI].includes(b.revoir);
  const questions = [
    ["Ce qui t'a le plus plu", "Autant de réponses que tu veux.", plusieurs(b, "forts", o.forts, FORTS)],
    ["Ce qui t'a le moins plu", "Autant de réponses que tu veux.", plusieurs(b, "faibles", o.faibles, FAIBLES)],
    ["Tu le reverrais ?", texteSuite(o) || "Une seule réponse.", un(b, "revoir", (o.suite_etat === "fini" || (!o.suite_etat && fiche(o.id).finie)) && b.revoir !== A_JOUR ? REVOIR : [A_JOUR, ...REVOIR]),
      ...(avecOu ? [saisie("input", "ou_en", "Tu en es où ? (facultatif)", { maxLength: 200, placeholder: "ex. saison 2, épisode 5" })] : []),
      saisie("textarea", "note", "Autre chose ? (facultatif)", { rows: 2, maxLength: 2000 })],
  ];
  const n = Math.min(b.etape, questions.length - 1), fin = n === questions.length - 1;
  const [titre, aide, ...corps] = questions[n];
  const changer = (pas) => () => {
    b.etape = n + pas;
    poserQuestion(o);
    scrollTo(0, 0);
    if (!calme.matches) $("volet").querySelector(".question").animate([{ opacity: 0, translate: `${pas * 40}px 0px` }, { opacity: 1, translate: "0px 0px" }], { duration: 260, easing: "ease-out" });
    $("volet").querySelector("h2").focus({ preventScroll: true });
  };
  const envoyer = el("button", { className: "fort", onclick: () => envoyerAvis(o.id, b, envoyer) }, "Enregistrer mon avis");
  $("volet").replaceChildren(
    el("div", { className: "avance", role: "img", "aria-label": `Question ${n + 1} sur ${questions.length}` }, ...questions.map((_, i) => el("i", { className: i <= n ? "fait" : "" }))),
    el("div", { className: "question" }, el("p", { className: "petit" }, `${o.titre}, question ${n + 1} sur ${questions.length}`), el("h2", { tabIndex: -1 }, titre), el("p", { className: "petit" }, aide), ...corps),
    el("div", { className: "pied" }, el("button", { disabled: !n, onclick: changer(-1) }, "Précédent"), fin ? envoyer : el("button", { className: "fort", onclick: changer(1) }, "Suivant")));
}
async function envoyerAvis(id, { etape, ...b }, bouton) {
  bouton.disabled = true;
  const reponses = { ...b, note: b.note.trim(), ou_en: b.ou_en.trim() };
  await tenter(async () => {
    lire(await base.from("avis").update(reponses).eq("membre", moi).eq("oeuvre", id).select().single());
    if (reponses.forts.some((x) => /[ée]motion|tristesse|larmes/i.test(x)) && !avis.get(id).forts.some((x) => /[ée]motion|tristesse|larmes/i.test(x))) montrerEido("larmes", "Snif… Quelqu'un a un mouchoir ?", 4500);
    Object.assign(avis.get(id), reponses);
    brouillons.delete(id);
    aDemander = null;
    history.back();
  });
  bouton.disabled = false;
}

// --- Connexion ---

// Sur iPhone, le lien de l'e-mail ouvre Safari et non l'appli installée : le code, lui, marche partout.
// L'adresse est gardée car l'appli peut se recharger pendant qu'on lit l'e-mail.
const ATTENTE = "seenly-code-attendu";
async function entrerParPasse(email, bouton) {
  if (!$("passe").value) return $("passe").focus(), info("Tape ton mot de passe, ou reçois un code.");
  bouton.disabled = true;
  info("Connexion…");
  const { error } = await base.auth.signInWithPassword({ email, password: $("passe").value });
  bouton.disabled = false;
  if (!error) return void ($("passe").value = ""); // la suite se passe dans entrer()
  console.error(error);
  if (error.status === 429) info("Trop d'essais. Attends un peu avant de réessayer.");
  else if (error.code === "invalid_credentials") info("Adresse ou mot de passe faux. Pas encore de mot de passe ? Reçois un code.");
  else info("Connexion impossible. Vérifie ta connexion et réessaie.");
}
const POUR_PASSE = "seenly-code-pour-passe"; // le code attendu sert à changer de mot de passe
function attendreCode(email, message) {
  localStorage.setItem(ATTENTE, email);
  $("connexion").hidden = true;
  $("verification").hidden = false;
  $("code").value = "";
  $("code").focus();
  info(message);
}
$("autre-adresse").onclick = () => {
  [ATTENTE, POUR_PASSE].forEach((cle) => localStorage.removeItem(cle));
  $("verification").hidden = true;
  $("connexion").hidden = false;
  info("");
  $("email").focus();
};
/** Le bouton Google ne s'affiche que s'il est réglé dans Supabase. */
async function proposerGoogle() {
  if (!base || !$("google").hidden) return;
  if (INVITATION) $("connexion").querySelector(".champ").before($("google"));
  try {
    const reglages = await (await fetch(`${ADRESSE}/auth/v1/settings`, { headers: { apikey: CLE } })).json();
    $("google").hidden = !reglages.external?.google;
  } catch (e) {
    console.error(e); // sans lui, il reste le mot de passe et le code
  }
}
$("google").onclick = async () => {
  localStorage.setItem(RESTER, $("rester").checked ? "oui" : "non");
  $("google").disabled = true;
  info("Ouverture de Google…");
  if (INVITATION) { // Google ne transmet pas l'invitation : la montrer à la base avant de partir (google.sql)
    const { data, error } = await base.rpc("ouvrir_passage", { p_mot: INVITATION });
    if (error || !data) {
      if (error) console.error(error);
      $("google").disabled = false;
      return info(error ? "Google ne répond pas. Réessaie, ou tape ton adresse e-mail." : "Ce lien d'invitation n'est plus valable. Demande le nouveau à la personne qui t'invite.");
    }
  }
  const { error } = await base.auth.signInWithOAuth({ provider: "google", options: { redirectTo: location.origin + location.pathname, queryParams: { prompt: "select_account" } } });
  if (!error) return; // la page part chez Google
  console.error(error);
  $("google").disabled = false;
  info("Google ne répond pas. Réessaie, ou utilise ton mot de passe.");
};
addEventListener("pageshow", () => ($("google").disabled = false)); // retour en arrière depuis Google
$("oublie").onclick = async () => {
  if (!$("email").reportValidity()) return;
  const email = $("email").value.trim();
  localStorage.setItem(RESTER, $("rester").checked ? "oui" : "non");
  $("oublie").disabled = true;
  info("Envoi…");
  const { error } = await base.auth.resetPasswordForEmail(email, { redirectTo: location.origin + location.pathname });
  $("oublie").disabled = false;
  if (!error) {
    localStorage.setItem(POUR_PASSE, "oui");
    return attendreCode(email, `Si ${email} a un compte, le code vient de partir. Ensuite, tu choisiras ton nouveau mot de passe.`);
  }
  console.error(error);
  info(error.status === 429 ? "Trop de demandes. Attends un peu avant de réessayer." : "Envoi impossible. Vérifie ta connexion et réessaie.");
};
let choisirPasse = false; // vrai après un code « mot de passe oublié »
$("reprise").onsubmit = async (evenement) => {
  evenement.preventDefault();
  const bouton = evenement.submitter, id = moi;
  bouton.disabled = true;
  info("Enregistrement…");
  const refus = await changerPasse($("passe-choisi").value);
  bouton.disabled = false;
  if (refus) return info(refus);
  $("passe-choisi").value = "";
  choisirPasse = false;
  moi = undefined;
  entrer(id);
};
$("connexion").onsubmit = async (evenement) => {
  evenement.preventDefault();
  const email = $("email").value.trim();
  if (!INVITATION) localStorage.setItem(RESTER, $("rester").checked ? "oui" : "non");
  if (!INVITATION && evenement.submitter !== $("recevoir")) return entrerParPasse(email, $("entrer"));
  const bouton = $("recevoir");
  bouton.disabled = true;
  info("Envoi…");
  const { error } = await base.auth.signInWithOtp({
    email,
    options: { shouldCreateUser: !!INVITATION, data: { invitation: INVITATION }, emailRedirectTo: location.origin + location.pathname },
  });
  bouton.disabled = false;
  if (error) console.error(error);
  if (!error) {
    localStorage.removeItem(POUR_PASSE);
    attendreCode(email, `Code envoyé à ${email}. Regarde aussi dans les spams.`);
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
  const { error } = await base.auth.verifyOtp({ email: localStorage.getItem(ATTENTE), token: $("code").value.replace(/\D/g, ""), type: localStorage.getItem(POUR_PASSE) ? "recovery" : "email" });
  bouton.disabled = false;
  if (!error) return; // la suite se passe dans entrer()
  console.error(error);
  if (error.status === 429) info("Trop d'essais. Attends un peu avant de réessayer.");
  else if (error.code === "otp_expired") info("Code faux ou expiré. Vérifie-le ou demandes-en un nouveau.");
  else info("Vérification impossible. Vérifie ta connexion et réessaie.");
};
$("versus").onclick = () => aller({ vue: VERSUS });
$("connus").onclick = () => { accueil.type = ici.type; aller({ ecran: ACCUEIL }); };
$("voir-passe").onchange = (e) => ($("nouveau-passe").type = e.target.checked ? "text" : "password");
/** Renvoie un message si la base refuse, rien si c'est bon. */
async function changerPasse(password) {
  const { error } = await base.auth.updateUser({ password });
  if (!error || error.code === "same_password") return;
  console.error(error);
  return error.code === "weak_password" ? "Mot de passe trop facile à deviner. Choisis-en un plus long."
    : error.code === "reauthentication_needed" ? "Pour changer de mot de passe, déconnecte-toi, puis reviens avec un code reçu par e-mail." : ECHEC;
}
let monPseudo; // celui de la base ; vide tant que le profil n'est pas créé
/** Crée ou change mon pseudo. Renvoie un message s'il est déjà pris. */
async function garderPseudo(pseudo) {
  if (pseudo === monPseudo) return;
  const { error } = await (monPseudo ? base.from("membres").update({ pseudo }).eq("id", moi) : base.from("membres").insert({ pseudo }));
  if (error?.code === "23505") return "Ce pseudo est déjà pris.";
  if (error) throw error;
  monPseudo = pseudo;
}
$("bienvenue").onsubmit = async (evenement) => {
  evenement.preventDefault();
  const bouton = evenement.submitter, pseudo = $("pseudo"), id = moi;
  localStorage.setItem(RESTER, $("rester-inscrit").checked ? "oui" : "non");
  bouton.disabled = true;
  info("Enregistrement…");
  try {
    const refus = $("nouveau-passe").required && await changerPasse($("nouveau-passe").value);
    if (refus) return info(refus);
    const pris = await garderPseudo(pseudo.value.trim());
    if (pris) return info(pris), pseudo.focus();
    lire(await base.from("identites").insert({ prenom: $("prenom").value.trim(), nom: $("nom").value.trim() }));
    $("nouveau-passe").value = "";
    moi = undefined;
    entrer(id);
  } catch (e) {
    console.error(e);
    info(ECHEC);
  } finally {
    bouton.disabled = false;
  }
};
/** Mettre Eidorys sur l'écran d'accueil : en un geste quand le navigateur le propose, sinon pas à pas. */
const INSTALLEE = matchMedia("(display-mode: standalone)").matches || navigator.standalone === true;
let installation; // la proposition du navigateur (Chrome, Edge, Samsung), quand il en fait une
addEventListener("beforeinstallprompt", (e) => {
  e.preventDefault();
  installation = e;
});
const PARTAGER = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 15V3m-4 4 4-4 4 4M8 10H5v11h14V10h-3"/></svg>';
const TROIS_POINTS = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 5h.01M12 12h.01M12 19h.01"/></svg>';
const AJOUTER = '<svg viewBox="0 0 24 24" aria-hidden="true"><rect x="3" y="3" width="18" height="18" rx="4"/><path d="M12 8v8m-4-4h8"/></svg>';
const VALIDER = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="m5 13 5 5 9-11"/></svg>';
const LIEN = '<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="9"/><path d="M3 12h18M12 3c5 5 5 13 0 18-5-5-5-13 0-18"/></svg>';
function tutoInstaller() {
  const [appareil, etapes] = IPHONE ? ["Sur iPhone et iPad", [
    [LIEN, "Ouvre Eidorys dans Safari", "Pas depuis Messages, Instagram ou une autre appli."],
    [PARTAGER, "Touche Partager", "Le carré avec une flèche vers le haut. S'il n'est pas visible, touche d'abord les trois points."],
    [AJOUTER, "Choisis « Sur l'écran d'accueil »", "Fais défiler la liste si besoin."],
    [VALIDER, "Touche Ajouter", "Ouvre ensuite Eidorys depuis son icône."],
  ]] : /Android/.test(navigator.userAgent) ? ["Sur Android", [
    [LIEN, "Ouvre Eidorys dans Chrome", "Pas depuis Messages, Instagram ou une autre appli."],
    [TROIS_POINTS, "Touche les trois points", "En haut à droite de Chrome."],
    [AJOUTER, "Choisis « Ajouter à l'écran d'accueil »", "Sur certains téléphones : « Installer l'application »."],
    [VALIDER, "Touche Installer", "Ouvre ensuite Eidorys depuis son icône."],
  ]] : ["Sur ordinateur", [
    [LIEN, "Ouvre Eidorys dans Chrome ou Edge", "Certains navigateurs ne savent pas installer un site."],
    [AJOUTER, "Clique sur l'icône d'installation", "À droite dans la barre d'adresse."],
    [VALIDER, "Clique sur Installer", "Eidorys s'ouvre alors dans sa propre fenêtre."],
  ]];
  const fenetre = $("question");
  fenetre.onclose = () => fenetre.replaceChildren();
  fenetre.replaceChildren(el("button", { className: "fermer", onclick: () => fenetre.close() }, "Fermer"), el("h2", { id: "question-titre" }, "Eidorys sur ton écran"),
    el("p", {}, `${appareil}, en ${etapes.length} étapes.`),
    el("ol", { className: "tuto" }, ...etapes.map(([dessin, titre, detail]) => el("li", {}, el("i", { innerHTML: dessin }), el("span", {}, el("strong", {}, titre), el("small", {}, detail))))));
  fenetre.showModal();
}
for (const bouton of document.querySelectorAll(".installer")) {
  bouton.hidden = INSTALLEE;
  bouton.onclick = async () => {
    $("compte").open = false;
    if (!installation) return tutoInstaller();
    const proposition = installation;
    installation = undefined; // elle ne sert qu'une fois
    proposition.prompt();
    if ((await proposition.userChoice).outcome === "accepted") document.querySelectorAll(".installer").forEach((b) => (b.hidden = true));
  };
}
/** Corriger son prénom, son nom, ou changer de mot de passe. */
for (const b of document.querySelectorAll(".langue button")) {
  b.ariaPressed = (b.value === "en") === !!anglais;
  b.onclick = () => b.ariaPressed === "false" && changerLangue(b.value);
}
$("mes-infos").onclick = () => {
  $("compte").open = false;
  const fenetre = $("question"), { prenom = "", nom = "" } = identites.get(moi) ?? {};
  const champ = (texte, valeurs) => {
    const c = el("input", { required: true, maxLength: 40, ...valeurs });
    return [c, el("label", {}, texte, c)];
  };
  const [cp, lp] = champ("Prénom", { value: prenom, autocomplete: "given-name" }), [cn, ln] = champ("Nom", { value: nom, autocomplete: "family-name" });
  const [cq, lq] = champ("Pseudo, affiché partout sur Eidorys", { value: monPseudo, maxLength: 30, autocomplete: "nickname" });
  const [cm, lm] = champ("Nouveau mot de passe, si tu veux en changer", { type: "password", required: false, minLength: 8, maxLength: 72, autocomplete: "new-password" });
  const etat = el("p", { role: "status" });
  fenetre.onclose = () => fenetre.replaceChildren();
  fenetre.replaceChildren(el("button", { className: "fermer", onclick: () => fenetre.close() }, "Fermer"), el("h2", { id: "question-titre" }, "Mes informations"),
    el("form", { onsubmit: async (e) => {
      e.preventDefault();
      const bouton = e.submitter;
      bouton.disabled = true;
      etat.textContent = "Enregistrement…";
      try {
        const pris = await garderPseudo(cq.value.trim());
        if (pris) return void (etat.textContent = pris), cq.focus();
        $("qui").textContent = monPseudo;
        poserMonAvatar();
        const valeurs = { prenom: cp.value.trim(), nom: cn.value.trim() };
        lire(await (identites.has(moi) ? base.from("identites").update(valeurs).eq("membre", moi) : base.from("identites").insert(valeurs)));
        identites.set(moi, { ...identites.get(moi), membre: moi, ...valeurs });
        const refus = cm.value && await changerPasse(cm.value);
        if (refus) return void (etat.textContent = refus);
        fenetre.close();
        dire("Enregistré ✓");
        if (ici.ecran === PROFIL) afficher();
      } catch (x) {
        console.error(x);
        etat.textContent = ECHEC;
      } finally {
        bouton.disabled = false;
      }
    } }, lq, lp, ln, lm, etat, el("button", { className: "fort" }, "Enregistrer")));
  fenetre.showModal();
};
$("sortir").onclick = async () => {
  await couperNotifs().catch(console.error); // sinon cet appareil recevrait celles du compte quitté
  base.auth.signOut({ scope: "local" });
};
$("retour").onclick = () => history.back();
addEventListener("click", (e) => $("compte").contains(e.target) || ($("compte").open = false));

async function ouvrir() {
  await Promise.all([charger(), lirePlateformes()]);
  if (!avis.size && !envies.size && !localStorage.getItem(ACCUEILLI())) ici.ecran = ACCUEIL;
  history.replaceState({ ...ici }, "");
  info("");
  $("entree").hidden = true;
  $("appli").hidden = false;
  afficher();
  await Promise.race([imagePrete, new Promise((r) => setTimeout(r, 1500))]); // ne pas ouvrir sur un écran noir
  await rideau.pret();
  $("toile").querySelector(".nette")?.animate([{ scale: 1.2 }, { scale: 1 }], { duration: calme.matches ? 0 : 2800, easing: "cubic-bezier(.2,.7,.2,1)" });
  await lever(1, "#appli h1", "#toile .legende > *, #onglets, #chercher, #attente, #vide, #classement .oeuvre:nth-child(-n+9), #vues button");
  chargerPlateformes().then(rangerSagas).then(demanderSuites);
  chargerNouvelles();
  chargerInvitation();
  lireNotifs();
  if (/^#(fiche-\d+|avoir|amis)$/.test(location.hash)) {
    const lien = location.hash.slice(1);
    history.replaceState(history.state, "", location.pathname);
    suivreLien(lien);
  }
  setTimeout(() => { // un lecteur prêt d'avance démarre plus vite, et avec le son
    const cle = [...avis.keys()].map((id) => fiche(id).bande).find(Boolean);
    if (moi && extraits.oui && cle && !$("toile").lecteur) preparerLecteur($("toile"), cle, false);
  }, 1500);
}
/** Une appli installée reste ouverte des jours en arrière-plan : au retour dessus, elle se recharge s'il y a une nouvelle version. */
const versionDe = (page) => /app\.js\?v=(\d+)/.exec(page)?.[1];
async function mettreAJour() {
  if (document.hidden) return;
  try {
    const nouvelle = versionDe(await (await fetch(location.pathname, { cache: "reload" })).text());
    if (!nouvelle || nouvelle === versionDe(document.documentElement.outerHTML) || sessionStorage.getItem("seenly-version") === nouvelle) return;
    await travaux;
    if (document.querySelector("dialog[open]") || !$("entree").hidden && document.body.dataset.ecran === "entree" && moi || [AVIS, ACCUEIL].includes(ici.ecran) || document.activeElement?.matches("input, textarea, select") || cochesEnCours || envoiEnCours || aRanger.size) return; // rien ne doit se perdre : au prochain retour
    sessionStorage.setItem("seenly-version", nouvelle); // un seul essai par version : jamais en boucle
    location.reload();
  } catch {} // hors ligne : au prochain retour
}
document.addEventListener("visibilitychange", mettreAJour);
mettreAJour();
/** Ouvre le rideau, puis les éléments `suite` montent l'un après l'autre. */
async function lever(cible, titre, suite, couleur = document.body.style.getPropertyValue("--lum")) {
  await rideau.pret();
  const fini = rideau.ouvrir(cible, document.querySelector(titre), couleur);
  if (!calme.matches) [...document.querySelectorAll(suite)].filter((e) => e.checkVisibility()).forEach((e, i) =>
    e.animate([{ opacity: 0, translate: "0 2rem" }, { opacity: 1, translate: "0 0" }], { duration: 800, delay: 560 + i * 45, easing: "cubic-bezier(.2,.8,.2,1)", fill: "backwards" }));
  await fini;
}
const leverEntree = () => lever(0.86, "#entree h1", "#entree .ecran > :not(h1)", "rgb(246,241,234)");
/** Première visite sur cet appareil : la langue d'abord. Renvoie faux si elle est déjà choisie. */
function demanderLangue(id) {
  if (localStorage.getItem(LANGUE)) return false;
  info("");
  $("connexion").hidden = true;
  $("choix-langue").hidden = false;
  for (const b of $("choix-langue").querySelectorAll("button")) b.onclick = () => {
    if (b.value === "en") return changerLangue("en");
    localStorage.setItem(LANGUE, "fr");
    moi = undefined; // sinon entrer() croit avoir déjà fini
    entrer(id);
  };
  leverEntree();
  return true;
}
async function entrer(id) {
  if (id === moi) return;
  moi = id;
  await rideau.fermer();
  if (id !== moi) return;
  oeuvres.clear();
  avis.clear();
  envies.clear();
  vus.clear();
  suivi = false;
  brouillons.clear();
  aRanger.clear();
  Object.assign(versus, { duel: null, monte: null, passes: new Set(), retour: null, occupe: false });
  Object.assign(accueil, accueilVide());
  motInvitation = null;
  conseils.clear();
  trios.clear();
  invites.clear();
  aPlusieurs = false;
  dossiers.clear();
  numeros.clear();
  Object.assign(recherche, { texte: "", trouves: null, etat: "" });
  saisieTitre.value = "";
  premiers = null;
  membres = null;
  tous = [];
  liens = [];
  amis = [];
  ecartees.clear();
  passees.clear();
  epuisees.clear();
  nouvelles = reactions = null;
  derniere = affiche = null;
  bilan.replaceChildren();
  Object.assign(ici, { vue: CLASSEMENT, ecran: null, id: null });
  document.body.dataset.ecran = "entree";
  $("appli").hidden = true;
  $("entree").hidden = false;
  $("bienvenue").hidden = $("reprise").hidden = true;
  if (id !== null) [ATTENTE, POUR_PASSE].forEach((cle) => localStorage.removeItem(cle));
  const attendu = localStorage.getItem(ATTENTE);
  $("connexion").hidden = id !== null || !!attendu;
  $("par-passe").hidden = !!INVITATION; // un nouveau n'en a pas encore
  $("recevoir").className = INVITATION ? "fort" : "";
  $("recevoir").textContent = INVITATION ? "Recevoir mon code" : "Me connecter avec un code";
  $("rester").checked = $("rester-inscrit").checked = localStorage.getItem(RESTER) !== "non";
  identites.clear();
  $("verification").hidden = !attendu;
  if (attendu) $("email").value = attendu;
  $("code").value = "";
  $("choix-langue").hidden = true;
  if (id === null) {
    if (!attendu && !refusEntree && demanderLangue(id)) return;
    proposerGoogle();
    info(attendu ? `Code envoyé à ${attendu}. Regarde aussi dans les spams.` : refusEntree?.startsWith("otp") ? "Ce lien a expiré ou a déjà servi. Demandes-en un nouveau."
      : refusEntree ? (INVITATION ? "Google n'a pas pu créer ton compte. Réessaie, ou tape ton adresse e-mail pour recevoir un code." : "Cette adresse Google n'a pas encore de compte. Pour t'inscrire, ouvre le lien d'invitation reçu d'un ami et touche « Continuer avec Google ».")
      : INVITATION ? "Bienvenue ! Continue avec Google, ou tape ton adresse e-mail pour recevoir un code." : "");
    return leverEntree();
  }
  try {
    info("Ouverture…");
    const [membre, identite, session] = await Promise.all([base.from("membres").select("pseudo").eq("id", id).maybeSingle().then(lire), base.from("identites").select().eq("membre", id).maybeSingle(), base.auth.getSession()]);
    if (membre) sessionStorage.removeItem(INVITE);
    if (identite.data) identites.set(id, identite.data);
    monPseudo = membre?.pseudo;
    if (membre && choisirPasse && (identite.data || identite.error)) {
      info("");
      $("reprise").hidden = false;
      return leverEntree();
    }
    choisirPasse = false; // le formulaire d'inscription demande déjà un mot de passe
    if (membre && (identite.data || identite.error)) { // une panne ici ne ferme pas l'appli
      $("qui").textContent = membre.pseudo;
      poserMonAvatar();
      return await ouvrir();
    }
    info("");
    if (!membre && demanderLangue(id)) return;
    const parGoogle = !!session.data.session?.user.app_metadata?.providers?.includes("google"); // pas besoin d'un mot de passe de plus
    $("nouveau-passe").required = !parGoogle;
    $("nouveau-passe").closest("label").hidden = $("voir-passe").closest("label").hidden = parGoogle;
    $("presentation").textContent = membre ? `${membre.pseudo}, il manque ton nom${parGoogle ? "" : " et un mot de passe"}. C'est demandé une seule fois.` : "Dernière étape avant tes films et séries.";
    $("pseudo").value = membre?.pseudo ?? "";
    $("bienvenue").hidden = false;
  } catch (e) {
    console.error(e);
    info("Impossible de charger tes données. Vérifie ta connexion, puis recharge la page.");
  }
  leverEntree();
}

if (base) {
  // setTimeout : Supabase interdit d'appeler la base pendant ce signal.
  base.auth.onAuthStateChange((evenement, session) => {
    if (evenement === "PASSWORD_RECOVERY") {
      choisirPasse = true;
      moi = undefined; // déjà connecté ici : demander quand même le mot de passe
    }
    setTimeout(entrer, 0, session?.user.id ?? null);
  });

  const options = {
    group: "titres", handle: ".poignee", animation: 150, ghostClass: "fantome",
    forceFallback: true, fallbackOnBody: true, forceAutoScrollFallback: true, scrollSensitivity: 110, scrollSpeed: 16,
    onEnd: () => setTimeout(() => ranger(ici.type, [...$("classement").children].map((li) => +li.dataset.id))),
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
      chargerNouvelles();
    } catch (e) {
      console.error(e);
    }
  });
  addEventListener("online", envoyerOrdre);
} else {
  info("L'appli n'a pas pu se charger. Vérifie ta connexion, puis recharge la page.");
  leverEntree();
}
