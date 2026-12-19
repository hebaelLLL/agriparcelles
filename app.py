import base64                      # encode le PNG (octets) en texte pour l'envoyer au navigateur
import csv                          # lecture du fichier des températures par parcelle
import io                           # fichiers temporaires en mémoire pour le ZIP Shapefile
import zipfile                      # empaquette les composants du Shapefile
import datetime as dt              # manipulation des dates, abrégé en "dt"
import json                        # conversion texte JSON <-> dict/list Python
import os                          # chemins de fichiers et variables d'environnement
import sqlite3                     # accès à la base SQLite
from functools import lru_cache    # mémorise le résultat d'une fonction (utilisé pour init_gee)

import ee                          # API Google Earth Engine
import requests                    # requêtes HTTP (téléchargement de l'image NDVI)
from dotenv import load_dotenv     # lit le fichier .env
from flask import Flask, jsonify, render_template, request, send_file   # framework web et téléchargement
from werkzeug.exceptions import HTTPException                # erreurs HTTP standard (404, 405...)

BASE_DIR = os.path.dirname(os.path.abspath(__file__))        # dossier contenant ce script

# SpatiaLite : libs/ (livrable portable) sinon QGIS
DLL_LOCAL = os.path.join(BASE_DIR, "libs")                   # dossier libs/ du projet
DLL_DIR = DLL_LOCAL if os.path.exists(os.path.join(DLL_LOCAL, "mod_spatialite.dll")) \
    else r"C:\Program Files\QGIS 3.42.2\bin"                 # libs/ si la DLL y est, sinon QGIS
os.environ["PATH"] = DLL_DIR + os.pathsep + os.environ["PATH"]   # ajoute ce dossier au début du PATH

load_dotenv()                                                # charge .env (ex. GEE_PROJECT)
app = Flask(__name__)                                        # crée l'application web
DB_PATH = os.path.join(BASE_DIR, "data", "agriparcelles.sqlite")   # chemin de la base de données

CULTURES = ["Blé dur", "Blé tendre", "Orge", "Maïs", "Betterave sucrière", "Olivier",
            "Agrumes", "Maraîchage", "Luzerne", "Jachère", "Autre"]   # cultures autorisées
COLONNES = ("id, num_parcelle, agriculteur, culture, superficie_ha, "
            "production_t, date_saisie, AsGeoJSON(geom) AS geojson")   # colonnes SQL ; géométrie -> texte GeoJSON
PALETTE_NDVI = ["#a50026", "#f46d43", "#fee08b", "#a6d96a", "#1a9850", "#006837"]   # rouge (bas) -> vert (haut)
AUCUNE_IMAGE = "Aucune image Sentinel-2 exploitable sur cette période (moins de 30 % de nuages)."   # message réutilisé
GEOM_SQL = "SetSRID(GeomFromGeoJSON(?), 4326)"               # SQL : texte GeoJSON -> géométrie WGS84


# ---------- Utilitaires ----------

class Erreur(Exception):                                     # exception personnalisée portant un code HTTP
    def __init__(self, message, code=400):                   # message + code (400 par défaut)
        super().__init__(message)                            # stocke le message dans l'exception
        self.code = code                                     # stocke le code HTTP


@app.errorhandler(Erreur)                                    # appelée quand une Erreur est levée dans une route
def _erreur(e):
    return jsonify(erreur=str(e)), e.code                    # réponse JSON {"erreur": ...} avec le bon code


@app.errorhandler(ee.EEException)                            # erreurs venant de Google Earth Engine
def _erreur_gee(e):
    return jsonify(erreur="Erreur Google Earth Engine : " + str(e)), 502   # 502 = service externe en échec


@app.errorhandler(sqlite3.IntegrityError)                    # violation de contrainte en base
def _erreur_base(e):
    if "UNIQUE" in str(e):                                   # numéro de parcelle déjà pris
        return jsonify(erreur="Ce numéro de parcelle existe déjà."), 409   # 409 = conflit
    return jsonify(erreur="Données refusées par la base : " + str(e)), 400   # autre contrainte violée


@app.errorhandler(Exception)                                 # filet de sécurité : toute autre erreur
def _erreur_serveur(e):
    if isinstance(e, HTTPException):                         # 404, 405... : laisser Flask répondre normalement
        return e
    return jsonify(erreur="Erreur serveur : " + str(e)), 500   # 500 = erreur interne


def sql(requete, params=(), ecriture=False):
    """Lecture -> liste de lignes ; écriture -> (rowcount, lastrowid)."""
    conn = sqlite3.connect(DB_PATH)                          # ouvre la base
    conn.row_factory = sqlite3.Row                           # accès aux colonnes par nom : row["culture"]
    try:
        conn.enable_load_extension(True)                     # autorise le chargement d'extensions
        conn.load_extension("mod_spatialite")                # charge SpatiaLite (fonctions ST_*, AsGeoJSON...)
        cur = conn.execute(requete, params)                  # exécute la requête paramétrée (anti-injection SQL)
        if ecriture:                                         # INSERT / UPDATE / DELETE
            conn.commit()                                    # valide la transaction
            return cur.rowcount, cur.lastrowid               # lignes touchées, id de la dernière insertion
        return cur.fetchall()                                # SELECT : toutes les lignes
    finally:
        conn.close()                                         # ferme la connexion dans tous les cas


@lru_cache(maxsize=1)
def temperatures_parcelles():
    """Charge une fois les températures MODIS agrégées par identifiant p1...p100."""
    chemin = os.path.join(BASE_DIR, "excel-base", "base_parcelles_geostat.csv")
    temperatures = {}
    try:
        with open(chemin, encoding="utf-8-sig", newline="") as fichier:
            for ligne in csv.DictReader(fichier, delimiter=";"):
                identifiant = (ligne.get("ID") or "").strip().upper()
                valeur = (ligne.get("Temp_moyenne_C") or "").strip().replace(",", ".")
                if identifiant and valeur:
                    temperatures[identifiant] = float(valeur)
    except (OSError, ValueError) as e:
        app.logger.warning("Températures par parcelle indisponibles : %s", e)
    return temperatures


def feature(row):
    props = {k: row[k] for k in row.keys() if k != "geojson"}   # toutes les colonnes sauf la géométrie
    temp = temperatures_parcelles().get(str(props.get("num_parcelle", "")).strip().upper())
    props["temperature_observee_c"] = temp                    # valeur MODIS moyenne associée à l'identifiant pN
    return {"type": "Feature",                               # objet GeoJSON de type Feature
            "geometry": json.loads(row["geojson"]),          # texte GeoJSON -> dict Python
            "properties": props}                             # attributs de la parcelle et température observée


def parcelle(pid):
    return feature(sql(f"SELECT {COLONNES} FROM parcelles WHERE id = ?", (pid,))[0])   # relit une parcelle par id


def valider_geom(data):
    """Retourne (geojson texte, superficie en ha) ou lève Erreur."""
    g = data.get("geometry")                                 # récupère la géométrie du JSON reçu
    if not g or g.get("type") != "Polygon":                  # absente ou pas un polygone
        raise Erreur("La géométrie doit être un polygone.")
    gj = json.dumps(g)                                       # dict -> texte (SQL attend du texte)
    ok, ha = sql(f"SELECT ST_IsValid({GEOM_SQL}), ST_Area({GEOM_SQL}, 1) / 10000.0", (gj, gj))[0]
    # ST_IsValid : 1 si valide ; ST_Area(...,1) : aire sur l'ellipsoïde en m², /10000 -> hectares
    if ok != 1:                                              # polygone auto-intersecté ou mal formé
        raise Erreur("Géométrie invalide (polygone auto-intersecté ou mal formé).")
    return gj, ha                                            # texte GeoJSON + superficie


def valider_champs(data):
    agriculteur = (data.get("agriculteur") or "").strip()    # "or ''" évite .strip() sur None
    culture = (data.get("culture") or "").strip()            # idem pour la culture
    if not agriculteur or culture not in CULTURES:           # vide, ou culture hors liste
        raise Erreur("Agriculteur et culture valides obligatoires.")
    try:
        production = float(data.get("production_t"))        # convertit en nombre
    except (TypeError, ValueError):                          # None (TypeError) ou "abc" (ValueError)
        raise Erreur("La production doit être un nombre.")
    if production < 0:                                       # une production négative n'a pas de sens
        raise Erreur("La production doit être supérieure ou égale à 0.")
    return agriculteur, culture, production                  # valeurs nettoyées


def valider_dates():
    try:
        debut = dt.date.fromisoformat(request.args.get("debut", ""))   # "2024-03-01" -> date
        fin = dt.date.fromisoformat(request.args.get("fin", ""))       # idem pour la fin
    except ValueError:                                       # format invalide ou paramètre absent
        raise Erreur("Dates invalides (format AAAA-MM-JJ).")
    if debut >= fin:                                         # le début doit précéder la fin
        raise Erreur("La date de début doit précéder la date de fin.")
    if debut < dt.date(2019, 1, 1):                          # pas de données Sentinel-2 SR harmonisées avant 2019
        raise Erreur("La date de début doit être postérieure au 01/01/2019.")
    if fin > dt.date.today():                                # pas d'images dans le futur
        raise Erreur("La date de fin ne peut pas être dans le futur.")
    if (fin - debut).days < 10:                              # écart minimal de 10 jours (fin - debut = timedelta)
        raise Erreur("L'écart entre les deux dates doit être d'au moins 10 jours.")
    return debut, fin                                        # deux objets date valides


def moyenne(v):
    return round(sum(v) / len(v), 3)                         # moyenne arrondie à 3 décimales


# ---------- Pages ----------

@app.route("/")                                              # URL "/"
def index():
    return render_template("index.html")                     # page d'accueil (carte)


@app.route("/ndvi")                                          # URL "/ndvi"
def page_ndvi():
    return render_template("ndvi.html")                      # page NDVI d'une parcelle



# ---------- CRUD parcelles ----------

@app.route("/api/parcelles", methods=["GET"])                # GET : liste des parcelles
def liste_parcelles():
    rows = sql(f"SELECT {COLONNES} FROM parcelles ORDER BY id")   # lit toutes les parcelles
    return jsonify(type="FeatureCollection", features=[feature(r) for r in rows])   # collection GeoJSON


@app.route("/api/superficie", methods=["POST"])              # POST : calcule la superficie d'un polygone dessiné
def calcul_superficie():
    return jsonify(superficie_ha=valider_geom(request.get_json(silent=True) or {})[1])   # [1] = superficie


@app.route("/api/parcelles/export-shp", methods=["GET"])
def exporter_shapefile():
    """Télécharge les parcelles et leurs attributs dans un Shapefile WGS84 compressé."""
    try:
        import shapefile
    except ImportError as e:
        raise Erreur("Dépendance pyshp absente : installez les dépendances de requirements.txt.", 503) from e

    rows = sql(f"SELECT {COLONNES} FROM parcelles ORDER BY id")
    shp, shx, dbf = io.BytesIO(), io.BytesIO(), io.BytesIO()
    writer = shapefile.Writer(shp=shp, shx=shx, dbf=dbf,
                              shapeType=shapefile.POLYGON, encoding="utf-8")
    writer.field("NUM_PARC", "C", size=40)
    writer.field("AGRICULTE", "C", size=80)
    writer.field("CULTURE", "C", size=40)
    writer.field("SURF_HA", "N", size=18, decimal=4)
    writer.field("PROD_T", "N", size=18, decimal=4)
    writer.field("TEMP_C", "N", size=10, decimal=2)
    writer.field("DATE_SAIS", "C", size=24)

    temperatures = temperatures_parcelles()
    for row in rows:
        geom = json.loads(row["geojson"])
        if geom["type"] != "Polygon":
            raise Erreur(f"Géométrie non prise en charge pour la parcelle {row['num_parcelle']}.")
        rings = [list(ring) for ring in geom["coordinates"]]
        for index, ring in enumerate(rings):
            area2 = sum(ring[i][0] * ring[i + 1][1] - ring[i + 1][0] * ring[i][1]
                        for i in range(len(ring) - 1))
            if (index == 0 and area2 > 0) or (index > 0 and area2 < 0):
                rings[index] = list(reversed(ring))
        writer.poly(rings)                                    # sens des anneaux conforme au format Shapefile
        temp = temperatures.get(str(row["num_parcelle"]).strip().upper())
        writer.record(row["num_parcelle"], row["agriculteur"], row["culture"],
                      row["superficie_ha"], row["production_t"], temp, row["date_saisie"] or "")
    writer.close()

    archive = io.BytesIO()
    with zipfile.ZipFile(archive, "w", zipfile.ZIP_DEFLATED) as zf:
        zf.writestr("agriparcelles.shp", shp.getvalue())
        zf.writestr("agriparcelles.shx", shx.getvalue())
        zf.writestr("agriparcelles.dbf", dbf.getvalue())
        zf.writestr("agriparcelles.prj", 'GEOGCS["GCS_WGS_1984",DATUM["D_WGS_1984",SPHEROID["WGS_1984",6378137.0,298.257223563]],PRIMEM["Greenwich",0.0],UNIT["Degree",0.0174532925199433]]')
        zf.writestr("agriparcelles.cpg", "UTF-8")
    archive.seek(0)
    return send_file(archive, mimetype="application/zip", as_attachment=True,
                     download_name="agriparcelles_shapefile.zip")


@app.route("/api/parcelles", methods=["POST"])               # POST : crée une parcelle
def creer_parcelle():
    data = request.get_json(silent=True)                     # lit le JSON (None s'il est invalide)
    if not data:
        raise Erreur("Corps JSON manquant ou invalide.")
    num = (data.get("num_parcelle") or "").strip()           # numéro de parcelle nettoyé
    if not num:
        raise Erreur("Le numéro de parcelle est obligatoire.")
    agriculteur, culture, production = valider_champs(data)  # valide agriculteur, culture, production
    gj, ha = valider_geom(data)                              # valide la géométrie et calcule la superficie

    _, pid = sql(                                            # INSERT ; on ne garde que l'id créé
        f"""INSERT INTO parcelles
              (num_parcelle, agriculteur, culture, superficie_ha, production_t, geom)
            VALUES (?, ?, ?, ?, ?, {GEOM_SQL})""",          # 5 valeurs + la géométrie construite en SQL
        (num, agriculteur, culture, ha, production, gj), ecriture=True)   # valeurs dans l'ordre des "?"
    return jsonify(parcelle(pid)), 201                       # renvoie la parcelle créée (201 = créé)


@app.route("/api/parcelles/<int:pid>", methods=["PUT"])      # PUT : modifie la parcelle d'id pid
def modifier_parcelle(pid):
    agriculteur, culture, production = valider_champs(request.get_json(silent=True) or {})   # validation
    n, _ = sql("UPDATE parcelles SET agriculteur = ?, culture = ?, production_t = ? WHERE id = ?",
               (agriculteur, culture, production, pid), ecriture=True)   # seuls 3 champs sont modifiables
    if n == 0:                                               # aucune ligne modifiée : id inexistant
        raise Erreur("Parcelle introuvable.", 404)
    return jsonify(parcelle(pid))                            # renvoie la parcelle à jour


@app.route("/api/parcelles/<int:pid>", methods=["DELETE"])   # DELETE : supprime la parcelle d'id pid
def supprimer_parcelle(pid):
    n, _ = sql("DELETE FROM parcelles WHERE id = ?", (pid,), ecriture=True)   # suppression
    if n == 0:                                               # rien supprimé : id inexistant
        raise Erreur("Parcelle introuvable.", 404)
    return jsonify(supprimee=pid)                            # confirme l'id supprimé


# ---------- Google Earth Engine ----------

@lru_cache(maxsize=None)                                     # exécutée une seule fois : le résultat est mémorisé
def init_gee():
    ee.Initialize(project=os.getenv("GEE_PROJECT"))          # connexion à GEE avec le projet du .env


def ndvi(img):
    """NDVI Sentinel-2 sur végétation / sol nu (classes SCL 4 et 5)."""
    scl = img.select("SCL")                                  # bande de classification de scène
    return (img.updateMask(scl.eq(4).Or(scl.eq(5)))          # garde végétation (4) et sol nu (5), masque le reste
            .normalizedDifference(["B8", "B4"]).rename("NDVI"))   # (PIR - Rouge) / (PIR + Rouge), bande "NDVI"


def collection_s2(geom, debut, fin):
    # filterDate exclut la borne haute : on ajoute un jour
    return (ee.ImageCollection("COPERNICUS/S2_SR_HARMONIZED")   # Sentinel-2 niveau 2A harmonisé
            .filterBounds(geom)                              # images qui couvrent la zone
            .filterDate(debut.isoformat(), (fin + dt.timedelta(days=1)).isoformat())   # période, fin incluse
            .filter(ee.Filter.lt("CLOUDY_PIXEL_PERCENTAGE", 30)))   # moins de 30 % de nuages


def geometrie_ee(geojson_texte):
    return ee.Geometry(json.loads(geojson_texte), None, False)   # texte -> dict -> géométrie GEE (arêtes planes)


def image_ndvi(moy, geom):
    """PNG base64 du NDVI moyen + bornes ; (None, None) en cas d'échec."""
    try:
        zone = geom.bounds()                                 # rectangle englobant la parcelle
        url = moy.clip(geom).getThumbURL({                   # clip : seul l'intérieur de la parcelle est dessiné
            "region": zone, "dimensions": 600, "format": "png",   # zone, largeur 600 px, format PNG
            "min": 0, "max": 0.8, "palette": PALETTE_NDVI})  # échelle NDVI 0 -> 0.8 et couleurs
        rep = requests.get(url, timeout=60)                  # télécharge l'image (60 s max)
        rep.raise_for_status()                               # lève une exception si erreur HTTP
        coords = zone.getInfo()["coordinates"][0]            # 5 coins du rectangle (récupérés depuis GEE)
        lons, lats = [c[0] for c in coords], [c[1] for c in coords]   # séparées en longitudes et latitudes
        bornes = [[min(lats), min(lons)], [max(lats), max(lons)]]     # coin sud-ouest, coin nord-est (format Leaflet)
        return "data:image/png;base64," + base64.b64encode(rep.content).decode(), bornes   # image intégrable + bornes
    except Exception as e:                                   # l'image est facultative
        print("ERREUR image_ndvi :", repr(e))                # log console
        return None, None                                    # la valeur NDVI reste affichée sans image


@app.route("/api/ndvi")                                      # GET /api/ndvi?num=...&debut=...&fin=...
def api_ndvi():
    num = (request.args.get("num") or "").strip()            # numéro de parcelle demandé
    debut, fin = valider_dates()                             # valide et convertit les dates

    rows = sql("SELECT AsGeoJSON(geom) FROM parcelles WHERE num_parcelle = ?", (num,))   # géométrie de la parcelle
    if not rows:                                             # liste vide : parcelle inconnue
        raise Erreur(f"Parcelle « {num} » introuvable.", 404)

    init_gee()                                               # initialise GEE (une seule fois)
    geom = geometrie_ee(rows[0][0])                          # [0][0] = première ligne, première colonne
    col = collection_s2(geom, debut, fin)                    # images Sentinel-2 filtrées
    nb = col.size().getInfo()                                # nombre d'images (getInfo = appel réseau à GEE)
    if nb == 0:
        raise Erreur(AUCUNE_IMAGE, 422)                      # 422 = données inexploitables

    moy = col.map(ndvi).mean()                               # NDVI de chaque image, puis moyenne pixel par pixel
    val = moy.reduceRegion(ee.Reducer.mean(), geom, 10, maxPixels=1e9).get("NDVI").getInfo()
    # moyenne spatiale sur la parcelle, résolution 10 m, limite de pixels de sécurité
    if val is None:                                          # tous les pixels étaient masqués
        raise Erreur("Aucun pixel valide sur la parcelle (nuages, ombres ou eau).", 422)

    def stats_image(img):                                    # statistiques d'UNE image (appliquée à toute la collection)
        st = ndvi(img).reduceRegion(                         # calcule sur la parcelle...
            ee.Reducer.mean().combine(ee.Reducer.minMax(), sharedInputs=True),   # ...moyenne + min + max en un passage
            geom, 10, maxPixels=1e9)
        return ee.Feature(None, {                            # Feature sans géométrie : juste des attributs
            "date": img.date().format("YYYY-MM-dd"),         # date de l'image
            "moy": st.get("NDVI_mean"), "min": st.get("NDVI_min"), "max": st.get("NDVI_max")})

    par_date = {}                                            # regroupement par date
    for f in col.map(stats_image).getInfo()["features"]:     # un seul appel GEE pour toutes les images
        p = f["properties"]                                  # attributs de la Feature
        if p.get("moy") is not None:                         # ignore les images entièrement masquées
            par_date.setdefault(p["date"], []).append(p)     # crée la liste si besoin puis ajoute (plusieurs tuiles/jour)

    serie = [{"date": d,                                     # une ligne par date, triée chronologiquement
              "moy": moyenne([p["moy"] for p in ps]),        # moyenne des moyennes
              "min": round(min(p["min"] for p in ps), 3),    # plus petit minimum
              "max": round(max(p["max"] for p in ps), 3)}    # plus grand maximum
             for d, ps in sorted(par_date.items())]

    image_png, bornes = image_ndvi(moy, geom)                # image de la carte NDVI + ses bornes
    return jsonify(num_parcelle=num, debut=debut.isoformat(), fin=fin.isoformat(),   # réponse finale
                   ndvi_moyen=round(val, 3), nb_images=nb,
                   image_png=image_png, bornes=bornes, serie=serie)


if __name__ == "__main__":                                   # vrai seulement si on lance "python app.py"
    app.run(debug=False)                                     # démarre le serveur de développement (port 5000)