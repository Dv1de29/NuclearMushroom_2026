#!/bin/sh
set -e

python manage.py migrate --noinput

# Show the SQLite journal mode so it's easy to confirm WAL is on.
python - <<'EOF'
import os, sqlite3
db = os.path.join(os.environ.get("DJANGO_DATA_DIR", "data"), "db.sqlite3")
mode = sqlite3.connect(db).execute("PRAGMA journal_mode").fetchone()[0]
print(f"SQLite journal mode: {mode} ({db})")
EOF

exec "$@"
