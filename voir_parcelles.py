import os, sqlite3
os.environ["PATH"] = r"C:\Program Files\QGIS 3.42.2\bin" + os.pathsep + os.environ["PATH"]

con = sqlite3.connect("data/agriparcelles.sqlite")
con.enable_load_extension(True)
con.load_extension("mod_spatialite")
for r in con.execute("SELECT num_parcelle, agriculteur, culture, ROUND(superficie_ha,2), production_t FROM parcelles ORDER BY id"):
    print(r)
print(con.execute("SELECT COUNT(*) FROM parcelles").fetchone()[0], "parcelle(s)")
con.close()