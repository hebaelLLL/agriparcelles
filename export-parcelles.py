"""Extrait les données géographiques de la table SpatiaLite `parcelles`
et produit un classeur Excel pour le projet AgriParcelles.

À lancer depuis la racine du projet, où se trouve `data/agriparcelles.sqlite`.
Dépendances : pip install earthengine-api geemap geopandas pandas openpyxl python-dotenv
"""

import os
from pathlib import Path

import ee
import geemap
import geopandas as gpd
import pandas as pd
from dotenv import load_dotenv

# Configuration
BASE = Path.cwd()
BASE_SQLITE = BASE / "data" / "agriparcelles.sqlite"
TABLE = "parcelles"
ID_COL = "num_parcelle"
CRS_METRIQUE = "EPSG:26191"  # À confirmer selon la position des parcelles
DATE_DEBUT = "2026-10-01"
DATE_FIN = "2026-11-01"  # date de fin exclue
PROJET_GEE = None
SORTIE = BASE / "base_parcelles_geostat.xlsx"

load_dotenv(BASE / ".env")
PROJET_GEE = os.getenv("GEE_PROJECT", PROJET_GEE or "my-project-agriparcelle")

# Authentifier et initialiser Earth Engine avant tout appel à geemap.gdf_to_ee.
# Après la première authentification réussie, ee.Authenticate() peut être commenté.
ee.Authenticate()
ee.Initialize(project=PROJET_GEE)

if not BASE_SQLITE.is_file():
    raise FileNotFoundError(
        f"Base introuvable : {BASE_SQLITE}\n"
        "Lancez ce script depuis la racine du projet contenant le dossier data."
    )

# Lire directement la couche SpatiaLite depuis SQLite, sans créer de GeoJSON.
gdf = gpd.read_file(str(BASE_SQLITE), layer=TABLE)
if gdf.empty:
    raise ValueError(f"La couche {TABLE!r} ne contient aucune parcelle.")
if gdf.crs is None:
    # Le registre SpatiaLite indique normalement EPSG:4326 pour cette couche.
    gdf = gdf.set_crs("EPSG:4326")
if ID_COL not in gdf.columns:
    raise KeyError(f"Champ identifiant {ID_COL!r} absent. Champs : {list(gdf.columns)}")
if gdf.geometry.isna().any() or gdf.geometry.is_empty.any():
    raise ValueError("Certaines parcelles n'ont pas de géométrie valide.")

gdf = gdf.reset_index(drop=True)
gdf["ID"] = gdf[ID_COL].astype(str)

# Coordonnées des centroïdes dans le SCR métrique choisi.
gdf_m = gdf.to_crs(CRS_METRIQUE)
centroides_m = gdf_m.geometry.centroid
gdf["X"] = centroides_m.x.to_numpy()
gdf["Y"] = centroides_m.y.to_numpy()

# Envoyer les parcelles et centroïdes à Earth Engine en longitude/latitude.
polys = gdf[["ID", "geometry"]].to_crs("EPSG:4326")
pts = gpd.GeoDataFrame(
    {"ID": gdf["ID"].to_numpy()},
    geometry=centroides_m.set_crs(CRS_METRIQUE).to_crs("EPSG:4326"),
    crs="EPSG:4326",
)
fc_polys = geemap.gdf_to_ee(polys)
fc_pts = geemap.gdf_to_ee(pts)

# Température MODIS Terra : LST de jour, composites de 8 jours.
def preparer_temperature(img):
    qualite_ok = img.select("QC_Day").bitwiseAnd(3).lte(1)
    lst_c = img.select("LST_Day_1km").multiply(0.02).subtract(273.15)
    return lst_c.updateMask(qualite_ok).rename("LST_C").copyProperties(
        img, ["system:time_start"]
    )


def feature_collection_to_df(collection):
    """Convertit les propriétés d'une FeatureCollection sans geemap.ee_to_df."""
    features = collection.getInfo().get("features", [])
    return pd.DataFrame([feature.get("properties", {}) for feature in features])

collection = (
    ee.ImageCollection("MODIS/061/MOD11A2")
    .filterDate(DATE_DEBUT, DATE_FIN)
    .map(preparer_temperature)
)
n_composites = collection.size().getInfo()
if n_composites == 0:
    raise ValueError(
        f"Aucun composite MODIS entre {DATE_DEBUT} et {DATE_FIN} (date de fin exclue)."
    )

image_temperature = collection.mean()
df_t = feature_collection_to_df(
    image_temperature.reduceRegions(fc_pts, ee.Reducer.mean(), scale=1000)
)
if df_t.empty or "mean" not in df_t.columns:
    raise ValueError("Earth Engine n'a renvoyé aucune température exploitable.")
df_t = df_t[["ID", "mean"]].rename(columns={"mean": "Temp_moyenne_C"})

# Altitude SRTM moyenne par parcelle.
srtm = ee.Image("USGS/SRTMGL1_003")
df_a = feature_collection_to_df(
    srtm.reduceRegions(fc_polys, ee.Reducer.mean(), scale=30)
)
if df_a.empty or "mean" not in df_a.columns:
    raise ValueError("Earth Engine n'a renvoyé aucune altitude exploitable.")
df_a = df_a[["ID", "mean"]].rename(columns={"mean": "Altitude_m"})

# Assemblage, contrôle et export Excel.
final = (
    gdf[["ID", "X", "Y"]]
    .merge(df_a, on="ID", how="left", validate="one_to_one")
    .merge(df_t, on="ID", how="left", validate="one_to_one")
    [["ID", "X", "Y", "Altitude_m", "Temp_moyenne_C"]]
    .round({"X": 2, "Y": 2, "Altitude_m": 1, "Temp_moyenne_C": 2})
)

# Tri naturel des identifiants : p1, p2, ..., p10, ..., p100.
final["_ordre_id"] = pd.to_numeric(
    final["ID"].str.extract(r"(\d+)", expand=False), errors="coerce"
)
final = (
    final.sort_values(["_ordre_id", "ID"], kind="stable", na_position="last")
    .drop(columns="_ordre_id")
    .reset_index(drop=True)
)

metadonnees = pd.DataFrame(
    {
        "Information": [
            "Base source", "Couche source", "Identifiant", "SCR des coordonnées X, Y",
            "Température : source", "Produit / bande", "Résolution spatiale",
            "Période", "Nombre de composites de 8 jours", "Calcul température",
            "Altitude : source",
        ],
        "Valeur": [
            str(BASE_SQLITE), TABLE, ID_COL, CRS_METRIQUE,
            "NASA MODIS Terra LST", "MOD11A2 v6.1, LST_Day_1km", "1 km",
            f"{DATE_DEBUT} au {DATE_FIN} (date de fin exclue)", n_composites,
            "Moyenne des composites, facteur 0,02, conversion K vers °C, pixels QC acceptés",
            "SRTM 30 m, moyenne sur la parcelle",
        ],
    }
)

with pd.ExcelWriter(SORTIE, engine="openpyxl") as writer:
    final.to_excel(writer, sheet_name="Parcelles", index=False)
    metadonnees.to_excel(writer, sheet_name="Metadonnees", index=False)

print(f"Fichier créé : {SORTIE}")
print(final.describe(include="all"))
print("Valeurs manquantes :", final.isna().sum().to_dict())
print(
    "Températures distinctes :",
    final["Temp_moyenne_C"].nunique(),
    "sur",
    len(final),
)