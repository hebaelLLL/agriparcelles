// F7 — Chargement des GeoTIFF, affichage indépendant et interrogation au clic.
(() => {
  // Définit la projection utilisée par les GeoTIFF (Merchich / Nord Maroc).
  proj4.defs("EPSG:26191", "+proj=lcc +lat_1=33.3 +lat_0=33.3 +lon_0=-5.4 +k_0=0.999625769 +x_0=500000 +y_0=300000 +ellps=clrk80ign +towgs84=31,146,47,0,0,0,0 +units=m +no_defs +type=crs");
  const bouton = document.getElementById("btn-geostat");
  const legende = document.getElementById("legende-geostat");
  const info = document.getElementById("info-geostat");
  // Noms, chemins et palettes des deux rasters à afficher.
  const definitions = [
    { key: "temperature", label: "Température estimée", url: "/static/data/temperature_krigeage1.tif", colors: ["#313695", "#74add1", "#ffffbf", "#fdae61", "#a50026"] },
    { key: "erreur", label: "Erreur d'estimation", url: "/static/data/error_temperature1.tif", colors: ["#ffffcc", "#a1dab4", "#41b6c4", "#2c7fb8", "#253494"] }
  ];
  const couches = {};
  const rasters = {};
  let chargement;

  // Repère NoData même si sa valeur float32 diffère légèrement de la valeur TIFF décodée.
  function estNoData(valeur, raster) {
    const noData = raster.noDataValue;
    if (noData == null) return false;
    const tolerance = Math.max(1e-6, Math.abs(noData) * 1e-7);
    return valeur === noData || Math.abs(valeur - noData) <= tolerance || valeur < -1e30;
  }
  // Extrait les vraies cellules de la première bande et ignore les sentinelles NoData.
  function valides(raster) {
    const valeurs = [];
    if (!raster.values?.[0]) return valeurs;
    for (const ligne of raster.values[0]) {
      for (const valeur of ligne) {
        if (Number.isFinite(valeur) && !estNoData(valeur, raster)) valeurs.push(valeur);
      }
    }
    return valeurs;
  }
  // Calcule les bornes à partir des valeurs valides pour exclure NoData des couleurs et de la légende.
  function bornes(raster) {
    const vals = valides(raster);
    if (vals.length) return [Math.min(...vals), Math.max(...vals)];
    const min = raster.mins?.[0];
    const max = raster.maxs?.[0];
    if (Number.isFinite(min) && Number.isFinite(max) && min > -1e30 && max > -1e30) return [min, max];
    throw new Error("Le raster ne contient aucune valeur numérique valide.");
  }
  // Associe une valeur à une couleur selon sa position entre min et max.
  function couleur(val, min, max, palette) {
    if (!Number.isFinite(val)) return null;
    const t = max === min ? 0 : Math.max(0, Math.min(0.999999, (val - min) / (max - min)));
    return palette[Math.floor(t * palette.length)];
  }
  // Construit la légende avec le nom, le dégradé et les valeurs min, médiane et max.
  function creerLegende(def, raster) {
    const [min, max] = bornes(raster);
    legende.innerHTML = `<strong>${def.label}</strong><div class="geostat-gradient" style="background:linear-gradient(to right,${def.colors.join(",")})"></div><div class="geostat-graduations"><span>${min.toFixed(2)}</span><span>${((min + max) / 2).toFixed(2)}</span><span>${max.toFixed(2)}</span></div><small>Valeurs du raster</small>`;
    legende.hidden = false;
  }
  // Synchronise la légende avec les couches actuellement visibles.
  function actualiserLegende() {
    const active = definitions.find(d => couches[d.key] && map.hasLayer(couches[d.key]));
    if (active) creerLegende(active, rasters[active.key]);
    else legende.hidden = true;
  }
  // Télécharge et décode les GeoTIFF, puis crée une couche Leaflet pour chacun.
  async function charger() {
    if (chargement) return chargement;
    bouton.disabled = true;
    bouton.textContent = "Chargement des rasters…";
    chargement = Promise.all(definitions.map(async def => {
      const response = await fetch(def.url);
      if (!response.ok) throw new Error(`Impossible de lire ${def.url} (${response.status}).`);
      const raster = await parseGeoraster(await response.arrayBuffer());
      const [min, max] = bornes(raster);
      const layer = new GeoRasterLayer({
        georaster: raster,
        proj4,
        opacity: 0.72,
        resolution: 256,
        pixelValuesToColorFn: values => {
          const valeur = values?.[0];
          return !Number.isFinite(valeur) || estNoData(valeur, raster) ? null : couleur(valeur, min, max, def.colors);
        }
      });
      rasters[def.key] = raster;
      couches[def.key] = layer;
      controleCouches.addOverlay(layer, def.label); // Ajoute une case indépendante au contrôle Leaflet.
      layer.on("add", actualiserLegende);
      layer.on("remove", actualiserLegende);
    })).then(() => {
      couches.temperature.addTo(map); // Affiche la température après le chargement.
      map.fitBounds(couches.temperature.getBounds()); // Centre la vue sur le raster.
      bouton.textContent = "Résultats géostatistiques chargés";
      bouton.disabled = false;
    }).catch(error => {
      chargement = null; // Autorise une nouvelle tentative après une erreur.
      bouton.textContent = "Réessayer le chargement des résultats";
      bouton.disabled = false;
      alert(`${error.message}\nVérifie que les bibliothèques GeoTIFF sont accessibles et que les fichiers sont présents dans static/data.`);
      throw error;
    });
    return chargement;
  }
  // Le bouton charge les résultats ; le contrôle Leaflet gère leur visibilité.
  bouton.addEventListener("click", () => charger().catch(() => {}));
  map.on("overlayadd overlayremove", actualiserLegende);
  // Au clic, transforme la position en EPSG:26191 et lit les cellules des couches visibles.
  map.on("click", async event => {
    if (!Object.keys(rasters).length) return;
    await charger().catch(() => {});
    const present = definitions.filter(d => couches[d.key] && map.hasLayer(couches[d.key]));
    if (!present.length) return;
    const resultats = [];
    for (const def of present) {
      const r = rasters[def.key];
      const [x, y] = proj4("EPSG:4326", `EPSG:${r.projection}`, [event.latlng.lng, event.latlng.lat]);
      const col = Math.floor((x - r.xmin) / r.pixelWidth); // Colonne depuis le bord gauche.
      const row = Math.floor((r.ymax - y) / r.pixelHeight); // Ligne depuis le bord supérieur.
      if (row < 0 || col < 0 || row >= r.height || col >= r.width) continue;
      const value = r.values[0][row][col];
      if (Number.isFinite(value) && !estNoData(value, r)) resultats.push(`${def.label} : ${value.toFixed(3)}`);
    }
    // Affiche les valeurs actives ou indique que le clic ne recouvre aucune cellule valide.
    if (resultats.length) {
      info.textContent = resultats.join(" | ");
      info.hidden = false;
    } else {
      info.textContent = "Aucune valeur raster à cet endroit.";
      info.hidden = false;
    }
  });
})();
