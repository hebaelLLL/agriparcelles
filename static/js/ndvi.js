let modeSelection = false;                        // true quand le mode "Choisir sur la carte" est actif
let parcelleSelectionnee = null;                  // Parcelle actuellement en surbrillance (null = aucune) ; utilisée aussi dans le fichier de la liste déroulante
const btnSelection = document.getElementById("btn-selection"); // Bouton qui active/désactive le mode

function deselectionner() {                       // Rend son style d'origine à la parcelle sélectionnée (évite de répéter ce bloc 2 fois)
  if (!parcelleSelectionnee) return;              // Rien de sélectionné : rien à faire
  coucheParcelles.resetStyle(parcelleSelectionnee); // Remet le style jaune d'origine
  parcelleSelectionnee = null;                    // Oublie la sélection
}

btnSelection.addEventListener("click", () => {    // Clic sur le bouton de mode
  modeSelection = !modeSelection;                 // Inverse l'état (actif <-> inactif)
  map.getContainer().classList.toggle("mode-selection", modeSelection); // Ajoute/retire la classe CSS (ex. curseur en croix)
  btnSelection.textContent = modeSelection ? "Quitter le mode carte" : "Choisir sur la carte"; // Adapte le texte du bouton
  if (modeSelection) map.pm.disableDraw();        // Entrer en mode sélection annule un dessin en cours (Geoman)
});

coucheParcelles.on("click", (e) => {              // Clic sur une parcelle ; e.layer = la parcelle cliquée
  if (!modeSelection) return;                     // Hors mode sélection : on laisse le popup normal s'ouvrir
  map.closePopup();                               // pas de popup en mode sélection

  deselectionner();                               // Retire la surbrillance de l'ancienne sélection
  parcelleSelectionnee = e.layer;                 // Mémorise la nouvelle parcelle
  parcelleSelectionnee.setStyle({ color: "#ff2d2d", weight: 4, fillOpacity: 0.4 }); // Surbrillance : contour rouge épais, remplissage plus opaque
  parcelleSelectionnee.bringToFront();            // La place au-dessus des autres polygones

  ouvrirFenetreNdvi(e.layer.feature.properties.num_parcelle); // Ouvre la fenêtre NDVI pour cette parcelle
});

// ---------- Fenêtre flottante déplaçable ----------
function ouvrirFenetreNdvi(num) {                 // Ouvre (ou réutilise) la fenêtre flottante pour la parcelle num
  let f = document.getElementById("fenetre-ndvi"); // Cherche si la fenêtre existe déjà
  if (!f) {                                       // Première ouverture : on la crée
    f = document.createElement("div");            // Crée le conteneur
    f.id = "fenetre-ndvi";                        // Identifiant (sert au CSS et à la recherche ci-dessus)
    f.innerHTML = `
      <div id="fenetre-entete"><span id="fenetre-titre"></span>
        <button id="fenetre-fermer" title="Fermer">×</button></div>
      <iframe id="fenetre-iframe"></iframe>`;     // Contenu : en-tête (titre + bouton fermer) et iframe qui chargera la page /ndvi
    document.body.appendChild(f);                 // Ajoute la fenêtre à la page

    document.getElementById("fenetre-fermer").addEventListener("click", () => { // Clic sur le "×"
      f.hidden = true;                            // Masque la fenêtre (sans la supprimer, pour la réutiliser)
      deselectionner();                           // Retire la surbrillance de la parcelle
    });

    // déplacement par glisser-déposer sur l'en-tête
    const entete = document.getElementById("fenetre-entete"); // Zone de saisie pour déplacer la fenêtre
    let dx = 0, dy = 0, glisse = false;           // dx, dy = écart entre la souris et le coin de la fenêtre ; glisse = déplacement en cours
    entete.addEventListener("mousedown", (ev) => { // Bouton de souris enfoncé sur l'en-tête
      if (ev.target.id === "fenetre-fermer") return; // Clic sur "×" : ce n'est pas un déplacement
      glisse = true;                              // Démarre le déplacement
      dx = ev.clientX - f.offsetLeft;             // Écart horizontal souris / bord gauche de la fenêtre
      dy = ev.clientY - f.offsetTop;              // Écart vertical souris / bord haut de la fenêtre
      ev.preventDefault();                        // Évite la sélection de texte pendant le glissement
    });
    document.addEventListener("mousemove", (ev) => { // Mouvement de souris sur toute la page (pas seulement l'en-tête)
      if (!glisse) return;                        // Pas de déplacement en cours : on ignore
      f.style.left = (ev.clientX - dx) + "px";    // Nouvelle position horizontale (en gardant l'écart initial)
      f.style.top = (ev.clientY - dy) + "px";     // Nouvelle position verticale
    });
    document.addEventListener("mouseup", () => { glisse = false; }); // Bouton relâché : fin du déplacement
  }
  document.getElementById("fenetre-titre").textContent = "NDVI : parcelle " + num; // Titre avec le numéro de parcelle
  document.getElementById("fenetre-iframe").src = "/ndvi?num=" + encodeURIComponent(num); // Charge la page NDVI (fichier précédent) pour cette parcelle
  f.hidden = false;                               // Affiche la fenêtre (utile si elle avait été fermée)
}
// ---------- Carte NDVI détaillée (F6 optionnel) ----------
map.createPane("paneNdvi");                       // Crée un "calque" Leaflet dédié à l'image NDVI
map.getPane("paneNdvi").style.zIndex = 350;       // Ordre d'empilement : 350 est sous les polygones (400) : l'image reste en dessous des parcelles
let coucheNdvi = null;                            // Image NDVI actuellement affichée
const legendeNdvi = document.getElementById("legende-ndvi"); // Légende des couleurs NDVI

function afficherNdviCarte(urlImage, bornes, num) { // Appelée par la page /ndvi (via window.parent) avec l'image PNG, son emprise et le n° de parcelle
  if (coucheNdvi) { controleCouches.removeLayer(coucheNdvi); map.removeLayer(coucheNdvi); } // Retire l'ancienne image du menu des couches et de la carte
  coucheNdvi = L.imageOverlay(urlImage, bornes, { pane: "paneNdvi", opacity: 0.9 }).addTo(map); // Superpose l'image sur l'emprise donnée, légèrement transparente
  controleCouches.addOverlay(coucheNdvi, "NDVI parcelle " + num); // Ajoute la couche au menu des couches
  legendeNdvi.hidden = false;                     // Affiche la légende
  if (parcelleSelectionnee) parcelleSelectionnee.setStyle({ fillOpacity: 0 }); // Rend la parcelle transparente pour voir l'image dessous (contour conservé)
  map.fitBounds(bornes, { maxZoom: 18 });         // Zoome sur l'image sans dépasser le zoom 18
}

map.on("overlayadd overlayremove", (e) => {       // Un seul gestionnaire pour la coche et la décoche de la couche dans le menu
  if (e.layer === coucheNdvi) legendeNdvi.hidden = e.type === "overlayremove"; // Légende masquée si la couche est retirée, visible si elle est ajoutée
});