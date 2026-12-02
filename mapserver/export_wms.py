"""Exporter la table parcelles (SpatiaLite) en GeoJSON pour MapServer.
À relancer après chaque ajout ou modification de parcelle.
Usage (depuis la racine du projet) :
    python mapserver/export_wms.py
    python mapserver/export_wms.py F:/ms4w/data/agri_parcelles.geojson
"""
import json                                  # conversion texte JSON <-> dict Python
import os                                    # chemins de fichiers, variables d'environnement, création de dossiers
import sqlite3                               # accès à la base SQLite
import sys                                   # sys.argv : arguments passés en ligne de commande

BASE = os.path.dirname(os.path.abspath(__file__))   # dossier de ce script (mapserver/)
RACINE = os.path.dirname(BASE)                      # dossier parent = racine du projet

DLL_LOCAL = os.path.join(RACINE, "libs")            # dossier libs/ du projet (livrable portable)
DLL_QGIS = r"C:\Program Files\QGIS 3.42.2\bin"      # solution de secours : le dossier de QGIS
DLL_DIR = DLL_LOCAL if os.path.exists(os.path.join(DLL_LOCAL, "mod_spatialite.dll")) else DLL_QGIS   # libs/ si la DLL y est, sinon QGIS
os.environ["PATH"] = DLL_DIR + os.pathsep + os.environ["PATH"]   # met ce dossier en tête du PATH pour que Windows trouve la DLL

DB_PATH = os.path.join(RACINE, "data", "agriparcelles.sqlite")   # chemin de la base de données
SORTIE = sys.argv[1] if len(sys.argv) > 1 else "F:/ms4w/data/agri_parcelles.geojson"
# sys.argv[0] = nom du script ; sys.argv[1] = 1er argument éventuel -> chemin de sortie, sinon chemin par défaut

conn = sqlite3.connect(DB_PATH)                     # ouvre la base
conn.enable_load_extension(True)                    # autorise le chargement d'extensions
conn.load_extension("mod_spatialite")               # charge SpatiaLite (nécessaire pour AsGeoJSON)

features = []                                       # liste des parcelles au format GeoJSON
for r in conn.execute(                              # parcourt chaque ligne du résultat (r est un tuple)
    """SELECT id, num_parcelle, agriculteur, culture, superficie_ha,
              production_t, date_saisie, AsGeoJSON(geom)
       FROM parcelles ORDER BY id"""                # AsGeoJSON(geom) : géométrie convertie en texte GeoJSON (colonne 7)
):
    features.append({                               # ajoute une Feature GeoJSON
        "type": "Feature",
        "geometry": json.loads(r[7]),               # texte GeoJSON -> dict Python (r[7] = dernière colonne)
        "properties": {                             # attributs de la parcelle, repérés par leur position dans le SELECT
            "id": r[0], "num_parcelle": r[1], "agriculteur": r[2],
            "culture": r[3], "superficie_ha": r[4],
            "production_t": r[5], "date_saisie": r[6],
        },
    })
conn.close()                                        # ferme la base (les données sont déjà en mémoire)

os.makedirs(os.path.dirname(SORTIE), exist_ok=True) # crée le dossier de sortie s'il n'existe pas (exist_ok : pas d'erreur sinon)
with open(SORTIE, "w", encoding="utf-8") as f:      # ouvre le fichier en écriture, encodage UTF-8 (accents)
    json.dump({"type": "FeatureCollection", "features": features}, f, ensure_ascii=False)
    # écrit la collection GeoJSON ; ensure_ascii=False garde les accents lisibles (é au lieu de \u00e9)

print(len(features), "parcelle(s) exportée(s) vers", SORTIE)   # message de confirmation avec le nombre de parcelles