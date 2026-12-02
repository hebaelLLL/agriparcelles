import sqlite3

c = sqlite3.connect("data/agriparcelles.sqlite")

tables = c.execute("""
    SELECT name, sql
    FROM sqlite_master
    WHERE type = 'table'
      AND sql NOT LIKE 'CREATE VIRTUAL TABLE%'
""").fetchall()

for name, sql in tables:
    print(sql)
    row = c.execute(f'SELECT * FROM "{name}" LIMIT 1').fetchone()
    print("exemple :", str(row)[:300], "\n")