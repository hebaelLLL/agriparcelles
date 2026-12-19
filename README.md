# AgriParcelles

**Projet fédérateur de cartographie agricole, de géostatistique et de valorisation des données spatiales.**

AgriParcelles est une application web interactive développée dans le cadre du cycle ingénieur à l’IAV Hassan II (2026–2027). Elle rassemble progressivement les travaux de plusieurs modules autour d’un même objectif : digitaliser les parcelles agricoles, explorer leurs caractéristiques et restituer des analyses spatiales dans une interface cartographique.

## Modules du projet

| Module | Contribution | État |
|---|---|---|
| Web Mapping | Digitalisation, gestion et visualisation interactive des parcelles | Développé |
| Géostatistique | Analyse de la variabilité spatiale des températures et intégration des cartes de krigeage | Volet intégré |
| Big Data et NoSQL | Extension du stockage et du traitement des données | Prévu |

## Fonctionnalités

- **Gestion des parcelles** : création, modification, suppression, sélection et filtrage par culture.
- **Cartographie interactive** : navigation, recherche par coordonnées et visualisation de la zone d’étude de Doukkala.
- **Données spatiales** : stockage avec SQLite/SpatiaLite et export des parcelles au format Shapefile.
- **Télédétection** : consultation du NDVI à partir de Sentinel-2 via Google Earth Engine, avec visualisation temporelle et cartographique.
- **Géostatistique** : chargement des rasters de température estimée et d’erreur d’estimation, contrôle des couches, légende et interrogation cartographique.

## Volet géostatistique

Le projet étend la base initiale à 100 parcelles dans la zone d’étude. L’analyse porte sur les températures de surface issues de MODIS LST (MOD11A2), pour octobre 2026, ainsi que sur la caractérisation géographique des parcelles.

La démarche du module comprend :

1. La constitution d’une base spatialisée (coordonnées, altitude, température moyenne).
2. L’analyse exploratoire et l’étude de la dépendance spatiale.
3. L’ajustement et la comparaison de variogrammes, avec examen de l’anisotropie.
4. L’interpolation par krigeage et la validation croisée.
5. La production et l’intégration des cartes de température et d’incertitude.

Le modèle présenté dans l’interface est un krigeage ordinaire gaussien anisotrope. Les cartes sont des estimations, et non des mesures directes en chaque point.

## Technologies

- **Backend** : Python, Flask, API HTTP.
- **Frontend** : HTML, CSS, JavaScript, Leaflet, Leaflet-Geoman, Chart.js.
- **Données spatiales** : SQLite, SpatiaLite, GeoJSON, Shapefile, GeoTIFF.
- **Cartographie et télédétection** : MapServer (export cartographique), Google Earth Engine, Sentinel-2, MODIS.

## Organisation du dépôt

```text
app.py                   # Application Flask et API
templates/               # Interfaces HTML
static/                  # Styles, scripts et données cartographiques
  js/                    # Carte, parcelles, NDVI et géostatistique
  data/                  # Couches et rasters de démonstration
sql/                     # Schéma de la base spatiale
mapserver/               # Outils d’export cartographique
init_db.py               # Initialisation de la base
export-parcelles.py      # Export des parcelles
requirements.txt         # Dépendances Python
```

## Installation locale

1. Cloner le dépôt et ouvrir un terminal à sa racine.
2. Créer et activer un environnement virtuel Python.
3. Installer les dépendances :

```bash
pip install -r requirements.txt
```

4. Installer l’extension SpatiaLite et adapter le chemin de son répertoire dans `app.py` à votre environnement.
5. Initialiser la base locale à l’aide de `init_db.py` et du schéma SQL.
6. Pour le NDVI, configurer un projet Google Earth Engine autorisé et renseigner `GEE_PROJECT` dans un fichier `.env` local. S’authentifier auprès de Google Earth Engine.
7. Démarrer l’application :

```bash
python app.py
```

Ouvrir ensuite l’adresse locale affichée dans le terminal.

## Perspectives

Le projet sera poursuivi dans le cadre des modules Big Data et NoSQL. Les pistes envisagées comprennent l’évolution du stockage des données, l’intégration de nouvelles sources et l’amélioration du traitement des données agricoles à plus grande échelle. Ces extensions ne sont pas encore présentées comme des fonctionnalités disponibles.

## Données et confidentialité

Les identifiants, clés, fichiers `.env` et bases locales contenant des informations sensibles ne doivent pas être publiés. Vérifier également les droits de diffusion des données géographiques avant tout partage.

## Contexte académique

IAV Hassan II — Ingénierie Data Sciences en Agriculture, année universitaire 2026–2027. Projet de groupe réunissant Web Mapping et Géostatistique, avec des extensions prévues en Big Data et NoSQL.
