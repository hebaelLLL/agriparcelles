// Emprise du Maroc imposée par le sujet
const LIMITES = { xMin: -17.5, xMax: -0.9, yMin: 20.5, yMax: 36.1 }; // x = longitude (Ouest-Est), y = latitude (Sud-Nord)

let marqueur = null;                             // Garde le marqueur actuel pour pouvoir le supprimer à la recherche suivante

function lireNombre(texte) {                     // Convertit le texte saisi en nombre ; renvoie NaN si invalide
  const t = texte.trim().replace(",", ".");      // Retire les espaces autour ; accepte la virgule française
  if (t === "") return NaN;                      // Number("") vaut 0 : à éviter, on force NaN pour un champ vide
  return Number(t);                              // Conversion en nombre (NaN si le texte n'est pas numérique)
}

document.getElementById("btn-aller").addEventListener("click", () => { // Au clic sur le bouton "Aller à"
  const msg = document.getElementById("msg-coords");                   // Zone d'affichage des messages d'erreur
  const x = lireNombre(document.getElementById("champ-x").value);      // Longitude saisie, convertie en nombre
  const y = lireNombre(document.getElementById("champ-y").value);      // Latitude saisie, convertie en nombre
  msg.textContent = "";                          // Efface le message précédent

  // 1) valeurs numériques
  if (!Number.isFinite(x) || !Number.isFinite(y)) { // Rejette NaN et Infinity
    msg.textContent = "X et Y doivent être des nombres (ex. -5.93 et 34.26).";
    return;                                      // Arrête : rien n'est affiché sur la carte
  }
  // 2) valeurs dans l'emprise du Maroc
  if (x < LIMITES.xMin || x > LIMITES.xMax) {    // Longitude hors des bornes
    msg.textContent =
      `Longitude (X) hors du Maroc : elle doit être comprise entre ${LIMITES.xMin} et ${LIMITES.xMax}.`; // Message avec les bornes valides
    return;                                      // Arrête
  }
  if (y < LIMITES.yMin || y > LIMITES.yMax) {    // Latitude hors des bornes
    msg.textContent =
      `Latitude (Y) hors du Maroc : elle doit être comprise entre ${LIMITES.yMin} et ${LIMITES.yMax}.`; // Message avec les bornes valides
    return;                                      // Arrête
  }

  // 3) bascule automatique sur le fond Satellite
  if (map.hasLayer(fondTerrain)) map.removeLayer(fondTerrain);   // Retire le fond Terrain s'il est affiché
  if (!map.hasLayer(fondSatellite)) fondSatellite.addTo(map);    // Affiche le Satellite s'il ne l'est pas déjà

  // 4) centrage au zoom 17 et marqueur (Leaflet attend [lat, lon] = [y, x])
  map.setView([y, x], 17);                       // Centre la carte sur le point ; zoom 17 = vue très détaillée
  if (marqueur) map.removeLayer(marqueur);       // Supprime l'ancien marqueur pour n'en garder qu'un
  marqueur = L.marker([y, x]).addTo(map)         // Crée le marqueur, l'ajoute à la carte et le mémorise
    .bindPopup(`X = ${x.toFixed(5)}<br>Y = ${y.toFixed(5)}`).openPopup(); // Popup avec les coordonnées (5 décimales), ouvert directement
});