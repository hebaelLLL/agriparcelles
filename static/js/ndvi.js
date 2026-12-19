// Script de la page /ndvi (affichée dans la fenêtre flottante de la carte).
// Remplace static/js/ndvi.js : l'ancien fichier était une copie de selection.js.

const params = new URLSearchParams(location.search);       // lit ?num=... dans l'URL
const num = params.get("num") || "";                       // numéro de la parcelle choisie

const form = document.getElementById("form-ndvi");
const champNum = document.getElementById("n-num");
const champDebut = document.getElementById("n-debut");
const champFin = document.getElementById("n-fin");
const bouton = document.getElementById("n-btn");
const chargement = document.getElementById("n-chargement");
const erreur = document.getElementById("n-erreur");
const blocResultat = document.getElementById("n-resultat");
const blocCourbe = document.getElementById("n-courbe");

champNum.value = num;

// Dates par défaut : les 3 derniers mois (fin = hier pour éviter "date future")
function isoDate(d) { return d.toISOString().slice(0, 10); }
const hier = new Date(Date.now() - 86400000);
const il3Mois = new Date(Date.now() - 90 * 86400000);
champFin.value = isoDate(hier);
champDebut.value = isoDate(il3Mois);

function interpretation(v) {                               // texte selon la valeur du NDVI
  if (v < 0.1) return "Sol nu, eau ou surface minérale";
  if (v < 0.2) return "Végétation très faible ou sol presque nu";
  if (v < 0.4) return "Végétation clairsemée ou début de cycle";
  if (v < 0.6) return "Végétation moyenne à bonne";
  return "Végétation dense et vigoureuse";
}

let graphique = null;                                      // instance Chart.js (pour la détruire avant d'en refaire une)

function tracerCourbe(serie) {
  if (graphique) graphique.destroy();
  if (!serie || serie.length === 0) { blocCourbe.hidden = true; return; }
  blocCourbe.hidden = false;
  graphique = new Chart(document.getElementById("ndviChart"), {
    type: "line",
    data: {
      labels: serie.map(s => s.date),
      datasets: [
        { label: "Max",   data: serie.map(s => s.max), borderColor: "#1a9850", pointRadius: 2, tension: 0.2 },
        { label: "Moyen", data: serie.map(s => s.moy), borderColor: "#2b5e2b", borderWidth: 3, pointRadius: 3, tension: 0.2 },
        { label: "Min",   data: serie.map(s => s.min), borderColor: "#f46d43", pointRadius: 2, tension: 0.2 }
      ]
    },
    options: {
      responsive: true,
      scales: { y: { min: -0.2, max: 1, title: { display: true, text: "NDVI" } } },
      plugins: { legend: { position: "bottom" } }
    }
  });
}

form.addEventListener("submit", async (e) => {
  e.preventDefault();                                      // empêche le rechargement de la page
  erreur.textContent = "";
  blocResultat.hidden = true;
  blocCourbe.hidden = true;
  chargement.hidden = false;
  bouton.disabled = true;

  try {
    const url = "/api/ndvi?num=" + encodeURIComponent(num) +
                "&debut=" + champDebut.value + "&fin=" + champFin.value;
    const r = await fetch(url);
    const data = await r.json();
    if (!r.ok) throw new Error(data.erreur || "Erreur serveur");

    document.getElementById("r-ndvi").textContent = data.ndvi_moyen;
    document.getElementById("r-nb").textContent = data.nb_images;
    document.getElementById("r-interp").textContent = interpretation(data.ndvi_moyen);
    blocResultat.hidden = false;
    tracerCourbe(data.serie);

    // Affiche l'image NDVI sur la carte principale (la page est dans une iframe)
    if (data.image_png && data.bornes && window.parent && window.parent.afficherNdviCarte) {
      window.parent.afficherNdviCarte(data.image_png, data.bornes, num);
    }
  } catch (err) {
    erreur.textContent = err.message;
  } finally {
    chargement.hidden = true;
    bouton.disabled = false;
  }
});