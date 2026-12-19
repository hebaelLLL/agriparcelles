# AgriParcelles

Application web de gestion et de visualisation de parcelles agricoles, réalisée dans le cadre d’un projet de géostatistique. Elle associe une base de données spatiale, une interface cartographique et des données satellitaires pour explorer les parcelles et suivre la végétation.

## Fonctionnalités

- Visualisation et gestion des parcelles : création, modification et suppression.
- Calcul de la superficie des polygones dessinés.
- Affichage de rasters de température estimée par krigeage et d’erreur d’estimation.
- Consultation du NDVI à partir de données Sentinel-2 via Google Earth Engine.
- Export des parcelles au format Shapefile et export GeoJSON pour MapServer.

## Technologies

Python, Flask, SQLite/SpatiaLite, JavaScript, HTML/CSS, Google Earth Engine, GeoJSON et GeoTIFF.

## Organisation du projet

```text
app.py                 # Application Flask et API
static/                # Styles, scripts et données cartographiques
templates/             # Pages HTML
sql/                   # Schéma de la base spatiale
data/                  # Base de données locale (non publiée)
mapserver/             # Export pour MapServer
export-parcelles.py    # Export des données de parcelles
requirements.txt       # Dépendances Python
```

## Installation locale

1. Cloner le dépôt et ouvrir un terminal à sa racine.
2. Créer et activer un environnement virtuel Python.
3. Installer les dépendances : `pip install -r requirements.txt`.
4. Installer SpatiaLite (extension `mod_spatialite`) et adapter son chemin dans `app.py` si nécessaire. Le projet utilise un chemin QGIS sous Windows par défaut.
5. Préparer la base spatiale locale à partir du schéma `sql/schema.sql` et configurer l’accès aux données.
6. Pour le NDVI, configurer un projet Google Earth Engine autorisé et renseigner `GEE_PROJECT` dans un fichier `.env` local. S’authentifier auprès de Google Earth Engine.
7. Lancer `python app.py` et ouvrir l’adresse locale indiquée dans le terminal.

## Données et configuration

Les données de parcelles et les identifiants de connexion ne doivent pas être publiés sans autorisation. Les fichiers de configuration secrets, la base locale et l’environnement virtuel sont à conserver hors du dépôt. Les données raster de démonstration sont à vérifier avant publication.

## Contexte

Projet de groupe en géostatistique appliquée à l’agriculture. Le projet relie gestion de données spatiales, interpolation et télédétection dans une interface web.
