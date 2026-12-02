let modeSelection = false;
let parcelleSelectionnee = null;
const btnSelection = document.getElementById("btn-selection");

btnSelection.addEventListener("click", () => {
  modeSelection = !modeSelection;
  map.getContainer().classList.toggle("mode-selection", modeSelection);
  btnSelection.textContent = modeSelection ? "Quitter le mode carte" : "Choisir sur la carte";
  if (modeSelection) map.pm.disableDraw();
});

coucheParcelles.on("click", (e) => {
  if (!modeSelection) return;
  map.closePopup();                                   // pas de popup en mode sélection

  if (parcelleSelectionnee) coucheParcelles.resetStyle(parcelleSelectionnee);
  parcelleSelectionnee = e.layer;
  parcelleSelectionnee.setStyle({ color: "#ff2d2d", weight: 4, fillOpacity: 0.4 });
  parcelleSelectionnee.bringToFront();

  ouvrirFenetreNdvi(e.layer.feature.properties.num_parcelle);
});

// ---------- Fenêtre flottante déplaçable ----------
function ouvrirFenetreNdvi(num) {
  let f = document.getElementById("fenetre-ndvi");
  if (!f) {
    f = document.createElement("div");
    f.id = "fenetre-ndvi";
    f.innerHTML = `
      <div id="fenetre-entete"><span id="fenetre-titre"></span>
        <button id="fenetre-fermer" title="Fermer">×</button></div>
      <iframe id="fenetre-iframe"></iframe>`;
    document.body.appendChild(f);

    document.getElementById("fenetre-fermer").addEventListener("click", () => {
      f.hidden = true;
      if (parcelleSelectionnee) {
        coucheParcelles.resetStyle(parcelleSelectionnee);
        parcelleSelectionnee = null;
      }
    });

    // déplacement par glisser-déposer sur l'en-tête
    const entete = document.getElementById("fenetre-entete");
    let dx = 0, dy = 0, glisse = false;
    entete.addEventListener("mousedown", (ev) => {
      if (ev.target.id === "fenetre-fermer") return;
      glisse = true;
      dx = ev.clientX - f.offsetLeft;
      dy = ev.clientY - f.offsetTop;
      ev.preventDefault();
    });
    document.addEventListener("mousemove", (ev) => {
      if (!glisse) return;
      f.style.left = (ev.clientX - dx) + "px";
      f.style.top = (ev.clientY - dy) + "px";
    });
    document.addEventListener("mouseup", () => { glisse = false; });
  }
  document.getElementById("fenetre-titre").textContent = "NDVI : parcelle " + num;
  document.getElementById("fenetre-iframe").src = "/ndvi?num=" + encodeURIComponent(num);
  f.hidden = false;
}
// ---------- Carte NDVI détaillée (F6 optionnel) ----------
map.createPane("paneNdvi");
map.getPane("paneNdvi").style.zIndex = 350;
let coucheNdvi = null;
const legendeNdvi = document.getElementById("legende-ndvi");

function afficherNdviCarte(urlImage, bornes, num) {
  if (coucheNdvi) { controleCouches.removeLayer(coucheNdvi); map.removeLayer(coucheNdvi); }
  coucheNdvi = L.imageOverlay(urlImage, bornes, { pane: "paneNdvi", opacity: 0.9 }).addTo(map);
  controleCouches.addOverlay(coucheNdvi, "NDVI parcelle " + num);
  legendeNdvi.hidden = false;
  if (parcelleSelectionnee) parcelleSelectionnee.setStyle({ fillOpacity: 0 });
  map.fitBounds(bornes, { maxZoom: 18 });
}

map.on("overlayremove", (e) => { if (e.layer === coucheNdvi) legendeNdvi.hidden = true; });
map.on("overlayadd", (e) => { if (e.layer === coucheNdvi) legendeNdvi.hidden = false; });