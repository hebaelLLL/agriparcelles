import os                                   # accès aux variables d'environnement (PATH)
import sqlite3                              # module SQLite intégré à Python

DLL_DIR = r"C:\Program Files\QGIS 3.42.2\bin"   # dossier de QGIS qui contient mod_spatialite.dll (r"..." : les \ restent littéraux)
os.environ["PATH"] = DLL_DIR + os.pathsep + os.environ["PATH"]   # met ce dossier en tête du PATH (os.pathsep = ";" sous Windows) pour que Windows trouve la DLL

conn = sqlite3.connect(":memory:")          # ouvre une base temporaire en mémoire (rien n'est écrit sur disque)
conn.enable_load_extension(True)            # autorise le chargement d'extensions (désactivé par défaut pour la sécurité)
conn.load_extension("mod_spatialite")       # charge SpatiaLite ; échoue si la DLL est introuvable ou si Python (32/64 bits) ne correspond pas
print(conn.execute("SELECT spatialite_version()").fetchone())   # demande la version de SpatiaLite ; fetchone() renvoie un tuple, ex. ('5.1.0',)