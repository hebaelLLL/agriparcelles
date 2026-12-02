// Liste déroulante des parcelles (comme « Zone d'étude ») + filtre par culture.
// Choisir une parcelle = même effet qu'un clic sur la carte en mode sélection.
const selParcelle = document.getElementById("select-parcelle"); // Liste déroulante des parcelles
const selCulture = document.getElementById("filtre-culture");   // Liste déroulante du filtre par culture

function couchesTriees() {                       // Renvoie toutes les parcelles de la carte, triées par numéro
  return coucheParcelles.getLayers().sort((a, b) => // getLayers() = tableau des polygones ; sort() les ordonne
    a.feature.properties.num_parcelle.localeCompare( // Compare les numéros de parcelle comme du texte
      b.feature.properties.num_parcelle, undefined, { numeric: true })); // numeric:true : "P2" avant "P10" (tri naturel)
}

function ajouterOption(select, valeur, texte) {  // Ajoute une entrée <option> à une liste déroulante
  const o = document.createElement("option");    // Crée la balise <option>
  o.value = valeur;                              // Valeur interne (lue par le code)
  o.textContent = texte;                         // Texte visible par l'utilisateur
  select.appendChild(o);                         // L'insère dans la liste
}

function construireFiltre() {                    // Remplit la liste des cultures
  const actuel = selCulture.value;               // Mémorise le choix en cours pour le restaurer ensuite
  const cultures = [...new Set(couchesTriees().map(c => c.feature.properties.culture))].sort(); // Cultures sans doublons (Set), triées alphabétiquement
  selCulture.innerHTML = "";                     // Vide la liste
  ajouterOption(selCulture, "", "Toutes les cultures"); // 1re entrée : pas de filtre (valeur vide)
  cultures.forEach(c => ajouterOption(selCulture, c, c)); // Une entrée par culture
  selCulture.value = cultures.includes(actuel) ? actuel : ""; // Restaure le choix s'il existe encore, sinon "Toutes"
}

function construireListe() {                     // Remplit la liste des parcelles selon le filtre
  const actuel = selParcelle.value;              // Mémorise la parcelle choisie
  const culture = selCulture.value;              // Culture filtrée ("" = toutes)
  const couches = couchesTriees().filter(c => !culture || c.feature.properties.culture === culture); // Garde toutes les parcelles, ou seulement celles de la culture

  selParcelle.innerHTML = "";                    // Vide la liste
  ajouterOption(selParcelle, "", `— ${couches.length} parcelle(s) —`); // 1re entrée : indique le nombre de parcelles affichées
  couches.forEach(c => {                         // Une entrée par parcelle
    const p = c.feature.properties;              // Propriétés de la parcelle
    ajouterOption(selParcelle, p.num_parcelle, `${p.num_parcelle} · ${p.culture}`); // Texte : "numéro · culture"
  });
  selParcelle.value = couches.some(c => c.feature.properties.num_parcelle === actuel) ? actuel : ""; // Restaure la sélection si elle passe le filtre
}

// Surbrillance rouge + zoom + fenêtre NDVI (comme un clic en mode sélection)
function choisirParcelle(couche) {               // Sélectionne une parcelle et l'affiche
  if (parcelleSelectionnee) coucheParcelles.resetStyle(parcelleSelectionnee); // Rend son style d'origine à l'ancienne sélection
  parcelleSelectionnee = couche;                 // Mémorise la nouvelle (variable définie dans un autre fichier)
  couche.setStyle({ color: "#ff2d2d", weight: 4, fillOpacity: 0.4 }); // Style de surbrillance : contour rouge épais, remplissage plus opaque
  couche.bringToFront();                         // La place au-dessus des autres polygones
  map.fitBounds(couche.getBounds(), { maxZoom: 17 }); // Zoome sur la parcelle sans dépasser le zoom 17
  ouvrirFenetreNdvi(couche.feature.properties.num_parcelle); // Ouvre la fenêtre NDVI (fonction définie ailleurs)
}

selParcelle.addEventListener("change", () => {   // Quand l'utilisateur choisit une parcelle
  if (!selParcelle.value) return;                // Entrée vide ("— n parcelle(s) —") : rien à faire
  const couche = couchesTriees().find(c => c.feature.properties.num_parcelle === selParcelle.value); // Retrouve la couche correspondant au numéro choisi
  if (couche) choisirParcelle(couche);           // Si trouvée, la sélectionne
});

selCulture.addEventListener("change", construireListe); // Changer de culture reconstruit la liste des parcelles

// met à jour les deux listes quand des parcelles sont ajoutées ou retirées
let minuterie = null;                            // Identifiant du minuteur en attente
function planifierListe() {                      // Reconstruction différée des listes
  clearTimeout(minuterie);                       // Annule le minuteur précédent (regroupe les appels rapprochés)
  minuterie = setTimeout(() => { construireFiltre(); construireListe(); }, 50); // Reconstruit les deux listes 50 ms après le dernier appel
}
coucheParcelles.on("layeradd", planifierListe);    // Une parcelle ajoutée (ex. chargement initial, nouvelle parcelle)
coucheParcelles.on("layerremove", planifierListe); // Une parcelle retirée (suppression)
construireFiltre();                              // Remplit le filtre au chargement
construireListe();                               // Remplit la liste au chargement