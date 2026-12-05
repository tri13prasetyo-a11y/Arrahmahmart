from pathlib import Path
from pglast import parse_sql

migration_dir = Path("supabase/migration-drafts")
files = sorted(migration_dir.glob("[0-9][0-9]-*.sql"))
if not files:
    raise SystemExit("No SQL migration drafts found.")

for path in files:
    source = path.read_text(encoding="utf-8")
    try:
        parse_sql(source)
    except Exception as exc:
        raise SystemExit(f"SQL parse failed in {path}: {exc}") from exc
    print(f"SQL syntax OK: {path}")

print(f"Validated {len(files)} SQL migration drafts.")
