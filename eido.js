// Eido, le fantôme d'Eidorys. eido.svg est le dessin de base ; ses humeurs et ses déguisements sont des calques posés dessus, au même repère.
/** Son déguisement du moment, selon la date. */
const costume = ((d) => {
  const jour = (d.getMonth() + 1) * 100 + d.getDate();
  return jour >= 1020 && jour <= 1102 ? "halloween" : jour >= 1210 && jour <= 1226 ? "noel" : jour >= 1231 || jour <= 102 ? "fete" : "";
})(new Date());
/** `humeur` : « joie », « dodo », « larmes », « fier », ou rien. Décoratif : le texte à côté dit tout. */
function eido(humeur = "") {
  const fantome = Object.assign(document.createElement("span"), { className: "eido" });
  fantome.ariaHidden = "true";
  fantome.append(...["", humeur, costume].map((calque, i) => (calque || !i) && Object.assign(new Image(), { src: `eido${calque && "-"}${calque}.svg`, alt: "" })).filter(Boolean));
  return fantome;
}
for (const place of document.querySelectorAll("[data-eido]")) place.append(eido(place.dataset.eido));
