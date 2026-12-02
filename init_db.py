import os
import sqlite3

DLL_DIR = os.path.join(os.path.dirname(os.path.abspath(__file__)), "libs")
os.environ["PATH"] = DLL_DIR + os.pathsep + os.environ["PATH"]

DB_PATH = os.path.join("data", "agriparcelles.sqlite")
SCHEMA_PATH = os.path.join("sql", "schema.sql")


def main():
    os.makedirs("data", exist_ok=True)
    if os.path.exists(DB_PATH):
        print("La base existe déjà, rien à faire.")
        return

    conn = sqlite3.connect(DB_PATH)
    conn.enable_load_extension(True)
    conn.load_extension("mod_spatialite")

    with open(SCHEMA_PATH, encoding="utf-8") as f:
        conn.executescript(f.read())

    conn.commit()
    conn.close()
    print("Base créée :", DB_PATH)


if __name__ == "__main__":
    main()