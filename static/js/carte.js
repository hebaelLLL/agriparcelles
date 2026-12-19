const CENTRE_MAROC = [31.8, -7.1];     // Constante : centre de la carte sur le Maroc, au format [latitude, longitude]
const ZOOM_MAROC = 6;                  // Constante : niveau de zoom initial (6 = vue du pays entier)

const map = L.map("map", { center: CENTRE_MAROC, zoom: ZOOM_MAROC }); // Crée la carte Leaflet dans la div id="map", avec centre et zoom initiaux

const fondTerrain = L.tileLayer(       // Crée un fond de carte "Terrain" (couche de tuiles raster)
  "https://server.arcgisonline.com/ArcGIS/rest/services/World_Topo_Map/MapServer/tile/{z}/{y}/{x}", // URL des tuiles Esri ; {z}=zoom, {y}=ligne, {x}=colonne
  {                                    // Début des options de la couche
    maxZoom: 19,                       // Zoom maximal autorisé pour ce fond
    attribution: "Tiles © Esri — Source : Esri, DeLorme, NAVTEQ, USGS, Intermap, NRCAN, Esri Japan, METI, Esri China (Hong Kong), Esri Korea, Esri (Thailand), TomTom, 2012" // Crédits affichés en bas de la carte (obligation légale)
  }                                    // Fin des options
);                                     // Fin de la création du fond Terrain

const fondSatellite = L.tileLayer(     // Crée un fond de carte "Satellite"
  "https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}", // URL des tuiles d'imagerie satellite Esri
  {                                    // Début des options
    maxZoom: 19,                       // Zoom maximal autorisé
    attribution: "Tiles © Esri — Source : Esri, Maxar, Earthstar Geographics et la communauté GIS" // Crédits de l'imagerie satellite
  }                                    // Fin des options
);                                     // Fin de la création du fond Satellite

fondTerrain.addTo(map);                // Ajoute le fond Terrain à la carte (fond affiché par défaut)

const controleCouches = L.control.layers( // Crée le contrôle de sélection des couches (menu en haut à droite)
  { "Terrain": fondTerrain, "Satellite": fondSatellite }, // 1er argument : fonds de carte (boutons radio, un seul actif à la fois)
  {},                                  // 2e argument : couches superposables (cases à cocher), vide pour l'instant
  { collapsed: false }                 // Option : menu toujours déplié (non replié en icône)
).addTo(map);                          // Ajoute le contrôle à la carte et garde la référence dans la variable

L.control.scale({ metric: true, imperial: false }).addTo(map); // Ajoute l'échelle graphique : en mètres/km uniquement (pas en miles)

const zoneCoords = document.getElementById("coords-curseur"); // Récupère l'élément HTML où afficher les coordonnées du curseur
map.on("mousemove", (e) => {           // Écoute le déplacement de la souris sur la carte ; e contient la position
  zoneCoords.textContent =             // Met à jour le texte de l'élément HTML
    `Lat : ${e.latlng.lat.toFixed(5)} | Lon : ${e.latlng.lng.toFixed(5)}`; // Affiche latitude et longitude arrondies à 5 décimales
});                                    // Fin du gestionnaire mousemove

document.getElementById("btn-maroc").addEventListener("click", () => { // Quand on clique sur le bouton "Maroc"...
  map.setView(CENTRE_MAROC, ZOOM_MAROC); // ...la carte revient au centre et au zoom initiaux
});                                    // Fin du gestionnaire de clic

// ---------- Couche parcelles (F2) ----------
function htmlPopup(p) {                // Fonction qui construit le contenu HTML du popup ; p = propriétés de la parcelle
  return `<b>Parcelle ${p.num_parcelle}</b><br>   
    Agriculteur : ${p.agriculteur}<br>             
    Culture : ${p.culture}<br>                     
    Superficie : ${Number(p.superficie_ha).toFixed(2)} ha<br>
    ${p.temperature_observee_c != null && Number.isFinite(Number(p.temperature_observee_c)) ? `Température observée (MODIS) : ${Number(p.temperature_observee_c).toFixed(2)} °C<br>` : ""}
    Production : ${p.production_t} t<br>           
    Saisie : ${p.date_saisie}<br>                  
    <button class="btn-modifier">Modifier</button>  
    <button class="btn-supprimer">Supprimer</button>`; // Lignes ci-dessus : titre en gras (n° parcelle), agriculteur, culture, superficie en ha (2 décimales), production en tonnes, date de saisie, puis boutons Modifier et Supprimer
}                                      // Fin de htmlPopup

const coucheParcelles = L.geoJSON(null, { // Crée une couche GeoJSON vide (les données seront ajoutées après le fetch)
  style: { color: "#ffd800", weight: 2, fillColor: "#ffd800", fillOpacity: 0.25 }, // Style des polygones : contour jaune, épaisseur 2, remplissage jaune à 25 % d'opacité
  onEachFeature: (feature, layer) => { // Fonction appelée pour chaque parcelle ; feature = données GeoJSON, layer = objet graphique
    layer.bindPopup(htmlPopup(feature.properties)); // Attache un popup contenant les infos de la parcelle
    layer.on("popupopen", (e) => {     // Quand le popup s'ouvre, on branche les boutons (ils n'existent dans le DOM qu'à ce moment)
      const el = e.popup.getElement(); // Récupère l'élément HTML du popup ouvert
      el.querySelector(".btn-modifier") // Cherche le bouton "Modifier" dans le popup
        .addEventListener("click", () => modifierParcelle(layer)); // Au clic : lance la modification de cette parcelle
      el.querySelector(".btn-supprimer") // Cherche le bouton "Supprimer" dans le popup
        .addEventListener("click", () => supprimerParcelle(layer)); // Au clic : lance la suppression de cette parcelle
    });                                // Fin du gestionnaire popupopen
  }                                    // Fin de onEachFeature
}).addTo(map);                         // Fin des options, puis ajout de la couche à la carte

controleCouches.addOverlay(coucheParcelles, "Parcelles"); // Ajoute la couche au menu des couches avec l'étiquette "Parcelles"

fetch("/api/parcelles")                // Requête HTTP GET vers l'API Flask pour récupérer les parcelles
  .then(r => r.json())                 // Convertit la réponse en objet JSON (FeatureCollection GeoJSON)
  .then(fc => coucheParcelles.addData(fc)); // Ajoute les parcelles reçues à la couche : elles s'affichent sur la carte

// ---------- Zone d'étude Z4 : Doukkala (Sidi Bennour), rayon ~10 km ----------
const CENTRE_ZONE = [32.65, -8.43];    // Centre de la zone d'étude [lat, lon] (région Sidi Bennour)
const coucheZone = L.circle(CENTRE_ZONE, { // Crée un cercle à rayon réel (en mètres) sur la carte
  radius: 10000, color: "#ff6600", weight: 2, dashArray: "6 6", // Rayon 10 km, contour orange, épaisseur 2, trait en pointillés (6 px trait / 6 px vide)
  fill: false, interactive: false      // Pas de remplissage ; non cliquable (laisse passer les clics vers la carte)
}).addTo(map);                         // Ajoute le cercle à la carte
controleCouches.addOverlay(coucheZone, "Zone d'étude (Doukkala)"); // Ajoute le cercle au menu des couches

document.getElementById("btn-zone").addEventListener("click", () => { // Clic sur le bouton "Zone"...
  map.fitBounds(coucheZone.getBounds()); // ...ajuste la vue pour que le cercle remplisse l'écran
});                                    // Fin du gestionnaire de clic

// Liste déroulante : afficher / masquer la zone
const selectZone = document.getElementById("select-zone"); // Récupère la liste déroulante HTML (valeurs "afficher" / "masquer")
selectZone.addEventListener("change", () => { // Quand l'utilisateur change la sélection...
  if (selectZone.value === "afficher") coucheZone.addTo(map); // ...si "afficher" : on remet le cercle sur la carte
  else map.removeLayer(coucheZone);    // ...sinon : on retire le cercle de la carte
});                                    // Fin du gestionnaire change
map.on("overlayadd", (e) => { if (e.layer === coucheZone) selectZone.value = "afficher"; });   // Si la zone est cochée dans le menu des couches, synchronise la liste déroulante sur "afficher"
map.on("overlayremove", (e) => { if (e.layer === coucheZone) selectZone.value = "masquer"; }); // Si elle est décochée, synchronise la liste sur "masquer"

// ---------- Limite de la région (optionnelle) ----------
// Nécessite static/data/doukkala.geojson ; sinon un simple avertissement en console
const coucheRegion = L.geoJSON(null, { // Crée une couche GeoJSON vide pour la limite de la région
  style: {                             // Style de la limite de région : trait plein vert foncé, léger remplissage
    color: "#1b5e20", weight: 3,       // Contour vert foncé, épaisseur 3, trait plein (pas de pointillés)
    fill: true, fillColor: "#1b5e20", fillOpacity: 0.06 // Remplissage vert très transparent pour laisser voir le fond
  },                                   // Fin du style
  interactive: false                   // Non cliquable
});                                    // Fin de la création (pas encore ajoutée à la carte)
fetch("/static/data/doukkala.geojson") // Tente de charger le fichier GeoJSON de la limite
  .then(r => { if (!r.ok) throw new Error("absent"); return r.json(); }) // Si le fichier est introuvable (404) : lève une erreur ; sinon convertit en JSON
  .then(g => {                         // Si tout s'est bien passé, g = données GeoJSON
    coucheRegion.addData(g).addTo(map); // Ajoute les données à la couche puis affiche la couche sur la carte
    coucheRegion.bringToBack();        // Place la région sous les autres couches (parcelles et cercle restent cliquables et visibles)
    controleCouches.addOverlay(coucheRegion, "Région Doukkala (limite)"); // Ajoute la couche au menu des couches
  })                                   // Fin du traitement en cas de succès
  .catch(() => console.warn("doukkala.geojson introuvable (optionnel)")); // En cas d'erreur : simple avertissement en console, la page continue de fonctionner

// ---------- Barre d'outils de dessin Geoman ----------
map.pm.addControls({                   // Ajoute la barre d'outils Geoman (plugin de dessin) ; "pm" = Geoman
  position: "topleft",                 // Position : en haut à gauche de la carte
  drawMarker: false, drawCircleMarker: false, drawPolyline: false, // Désactive les outils : marqueur, cercle-marqueur, ligne
  drawRectangle: false, drawCircle: false, drawText: false,        // Désactive : rectangle, cercle, texte
  cutPolygon: false, editMode: false, dragMode: false,             // Désactive : découpe de polygone, édition, déplacement
  rotateMode: false, removalMode: false // Désactive : rotation, suppression (il ne reste que le dessin de polygone)
});                                    // Fin de la configuration

// ---------- Modifier une parcelle (ajout hors sujet) ----------
async function modifierParcelle(layer) { // Fonction asynchrone (utilise await) ; layer = la parcelle cliquée
  const p = layer.feature.properties;  // Récupère les propriétés actuelles de la parcelle
  const agriculteur = prompt("Agriculteur :", p.agriculteur); // Demande le nouveau nom, prérempli avec l'ancien
  if (agriculteur === null) return;    // Si l'utilisateur clique sur "Annuler" : on arrête la fonction
  const culture = prompt("Culture (Blé dur, Blé tendre, Orge, Maïs, Betterave sucrière, Olivier, Agrumes, Maraîchage, Luzerne, Jachère, Autre) :", p.culture); // Demande la nouvelle culture (liste des valeurs acceptées), prérempli
  if (culture === null) return;        // Annulation : on arrête
  const production = prompt("Production (t) :", p.production_t); // Demande la nouvelle production en tonnes, prérempli
  if (production === null) return;     // Annulation : on arrête

  const r = await fetch("/api/parcelles/" + p.id, { // Envoie la requête à l'API pour la parcelle d'identifiant p.id, et attend la réponse
    method: "PUT",                     // Méthode PUT : mise à jour d'une ressource existante
    headers: { "Content-Type": "application/json" }, // Indique que le corps de la requête est du JSON
    body: JSON.stringify({ agriculteur, culture, production_t: production }) // Corps : les 3 champs modifiés convertis en texte JSON
  });                                  // Fin de la requête
  const j = await r.json();            // Lit la réponse du serveur en JSON
  if (!r.ok) { alert(j.erreur || "Erreur serveur."); return; } // Si le serveur renvoie une erreur : affiche le message et arrête

  layer.feature.properties = j.properties; // Remplace les anciennes propriétés par celles mises à jour par le serveur
  layer.setPopupContent(htmlPopup(j.properties)); // Régénère le contenu du popup avec les nouvelles valeurs
  map.closePopup();                    // Ferme le popup (il se rouvrira avec les données à jour)
}                                      // Fin de modifierParcelle

// ---------- Supprimer une parcelle (ajout hors sujet) ----------
async function supprimerParcelle(layer) { // Fonction asynchrone de suppression ; layer = la parcelle cliquée
  const p = layer.feature.properties;  // Récupère les propriétés de la parcelle (id, numéro...)
  if (!confirm("Supprimer définitivement la parcelle " + p.num_parcelle + " ?")) return; // Demande confirmation ; si "Annuler" : on arrête

  const r = await fetch("/api/parcelles/" + p.id, { method: "DELETE" }); // Envoie une requête DELETE à l'API pour supprimer cette parcelle
  const j = await r.json();            // Lit la réponse du serveur en JSON
  if (!r.ok) { alert(j.erreur || "Erreur serveur."); return; } // Si erreur serveur : affiche le message et arrête

  map.closePopup();                    // Ferme le popup de la parcelle
  coucheParcelles.removeLayer(layer);  // Retire la parcelle de la carte (elle a déjà été supprimée en base)
}                                      // Fin de supprimerParcelle