let dessin = null;                               // Polygone en cours de dessin (null = aucun)
const form = document.getElementById("form-parcelle"); // Formulaire de saisie des infos de la parcelle
const msg = document.getElementById("f-msg");    // Zone d'affichage des messages d'erreur du formulaire

// Fond utilisé pendant la digitalisation (fondSatellite pour voir les champs)
const FOND_DIGITALISATION = fondSatellite;       // Constante : change le fond ici pour modifier tout le comportement

function annulerDessin() {                       // Remet tout à zéro : mode dessin, polygone, formulaire
  map.pm.disableDraw();                          // Quitte le mode dessin de Geoman
  if (dessin) { map.removeLayer(dessin); dessin = null; } // Retire le polygone de la carte et oublie-le
  form.hidden = true;                            // Masque le formulaire
  form.reset();                                  // Vide tous les champs
  msg.textContent = "";                          // Efface le message d'erreur
}

document.getElementById("btn-nouvelle").addEventListener("click", () => { // Clic sur "Nouvelle parcelle"
  annulerDessin();                               // Repart d'un état propre (annule un éventuel dessin précédent)

  // 1) afficher la zone d'étude
  selectZone.value = "afficher";                 // Synchronise la liste déroulante (définie dans le 1er fichier)
  if (!map.hasLayer(coucheZone)) coucheZone.addTo(map); // Affiche le cercle de la zone s'il était masqué

  // 2) changer de fond
  [fondTerrain, fondSatellite].forEach(f => {    // Parcourt les deux fonds de carte
    if (f !== FOND_DIGITALISATION && map.hasLayer(f)) map.removeLayer(f); // Retire celui qui n'est pas le fond voulu
  });
  if (!map.hasLayer(FOND_DIGITALISATION)) FOND_DIGITALISATION.addTo(map); // Affiche le fond voulu s'il ne l'est pas déjà

  // 3) cadrer sur la zone, puis lancer le dessin
  map.fitBounds(coucheZone.getBounds());         // Zoome sur la zone d'étude
  map.pm.enableDraw("Polygon");                  // Active l'outil de dessin de polygone (Geoman)
});

document.getElementById("f-annuler").addEventListener("click", annulerDessin); // Bouton "Annuler" du formulaire

map.on("pm:create", async (e) => {               // Événement Geoman : se déclenche quand le polygone est terminé
  dessin = e.layer;                              // Mémorise le polygone dessiné
  const geometry = dessin.toGeoJSON().geometry;  // Extrait sa géométrie au format GeoJSON
  const r = await fetch("/api/superficie", {     // Demande au serveur de calculer la superficie
    method: "POST",                              // POST : on envoie des données
    headers: { "Content-Type": "application/json" }, // Corps au format JSON
    body: JSON.stringify({ geometry })           // Corps : la géométrie en texte JSON
  });
  const j = await r.json();                      // Lit la réponse du serveur
  document.getElementById("f-surf").value = r.ok ? j.superficie_ha.toFixed(2) : ""; // Remplit la superficie (ha, 2 décimales) ou laisse vide si erreur
  msg.textContent = r.ok ? "" : j.erreur;        // Affiche l'erreur serveur le cas échéant
  form.hidden = false;                           // Affiche le formulaire pour compléter les infos
});

form.addEventListener("submit", async (ev) => {  // Validation du formulaire (fonction asynchrone : utilise await)
  ev.preventDefault();                           // Empêche le rechargement de la page
  msg.textContent = "";                          // Efface l'ancien message
  const res = await fetch("/api/parcelles", {    // Envoie la nouvelle parcelle à l'API
    method: "POST",                              // POST : création d'une ressource
    headers: { "Content-Type": "application/json" }, // Corps au format JSON
    body: JSON.stringify({                       // Corps de la requête :
      num_parcelle: document.getElementById("f-num").value,     // numéro de la parcelle
      agriculteur: document.getElementById("f-agri").value,     // nom de l'agriculteur
      culture: document.getElementById("f-culture").value,      // culture
      production_t: document.getElementById("f-prod").value,    // production en tonnes
      geometry: dessin.toGeoJSON().geometry      // contour dessiné (GeoJSON)
    })
  });
  const data = await res.json();                 // Lit la réponse (la parcelle créée, ou une erreur)
  if (!res.ok) { msg.textContent = data.erreur || "Erreur serveur."; return; } // 409 : le dessin reste
  map.removeLayer(dessin);                       // Retire le polygone temporaire de dessin...
  dessin = null;                                 // ...et l'oublie
  coucheParcelles.addData(data);                 // Ajoute la parcelle enregistrée à la couche officielle (style jaune + popup)
  form.hidden = true;                            // Masque le formulaire
  form.reset();                                  // Vide ses champs
});