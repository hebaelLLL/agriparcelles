import requests                          # Bibliothèque pour envoyer des requêtes HTTP (pip install requests)
URL = "http://127.0.0.1:5000/api/parcelles"  # Adresse de l'API en local (Flask tourne sur le port 5000)

valide = {                               # Parcelle de test correcte (corps JSON de la requête)
    "num_parcelle": "TEST01", "agriculteur": "Test", "culture": "Blé dur",  # Numéro, agriculteur et culture (culture de la liste autorisée)
    "production_t": 12.5,                # Production en tonnes
    "geometry": {"type": "Polygon", "coordinates": [[  # Contour au format GeoJSON : liste de coordonnées [lon, lat]
        [-5.930, 34.260], [-5.925, 34.260], [-5.925, 34.264],  # Sommets 1 à 3 du rectangle (près de Rabat)
        [-5.930, 34.264], [-5.930, 34.260]]]}  # Sommet 4, puis retour au point de départ (un polygone GeoJSON doit être fermé)
}
r = requests.post(URL, json=valide)      # Envoie la parcelle (POST) ; json= convertit le dict en JSON et fixe l'en-tête Content-Type
print(r.status_code, r.json())          # attendu : 201, superficie ≈ 20 ha  (201 = créée)

r = requests.post(URL, json=valide)      # Renvoie exactement la même parcelle : même numéro
print(r.status_code, r.json())          # attendu : 409 (doublon)  (409 = conflit, le numéro existe déjà)

noeud = dict(valide, num_parcelle="TEST02", geometry={"type": "Polygon", "coordinates": [[  # Copie de "valide" avec un autre numéro (évite un 409) et une géométrie différente
    [-5.930, 34.260], [-5.925, 34.264], [-5.925, 34.260],  # Les sommets se suivent dans un ordre croisé...
    [-5.930, 34.264], [-5.930, 34.260]]]})  # ...le contour se coupe lui-même (forme de "nœud papillon")
r = requests.post(URL, json=noeud)       # Envoie la parcelle invalide
print(r.status_code, r.json())          # attendu : 400 (géométrie invalide)  (400 = requête incorrecte)

print(requests.get(URL).json())         # TEST01 apparaît  (GET : liste des parcelles en GeoJSON ; TEST02 ne doit pas y figurer)