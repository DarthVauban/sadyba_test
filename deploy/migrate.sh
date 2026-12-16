#!/bin/sh
set -eu
export LC_ALL=C

directory=${1:-/migrations}
set -- "$directory"/*.sql
if [ ! -f "$1" ]; then
    printf 'No SQL migrations found in %s.\n' "$directory" >&2
    exit 1
fi

workdir=$(mktemp -d)
plan="$workdir/plan.sql"
body="$workdir/body.sql"
trap 'rm -f "$plan" "$body"; rmdir "$workdir"' 0
trap 'exit 1' HUP INT TERM

cat > "$plan" <<'SQL'
BEGIN;
SELECT pg_advisory_xact_lock(hashtext('sadyba'), hashtext('deployment-migrations'));

CREATE SCHEMA IF NOT EXISTS deployment_private;
REVOKE ALL ON SCHEMA deployment_private FROM PUBLIC;
CREATE TABLE IF NOT EXISTS deployment_private.schema_migrations (
    name text PRIMARY KEY,
    checksum text NOT NULL,
    applied_at timestamptz NOT NULL DEFAULT statement_timestamp()
);
REVOKE ALL ON TABLE deployment_private.schema_migrations FROM PUBLIC;
ALTER TABLE deployment_private.schema_migrations ENABLE ROW LEVEL SECURITY;
SQL

for migration do
    name=${migration##*/}
    case "$name" in
        *[!A-Za-z0-9_.-]*)
            printf 'Invalid migration filename: %s\n' "$name" >&2
            exit 1
            ;;
    esac

    # Normalize line endings and strip only the outer transaction lines.
    if ! awk '
        {
            sub(/\r$/, "")
            lines[NR] = $0
            if ($0 ~ /[^[:space:]]/) {
                if (!first) first = NR
                last = NR
            }
        }
        END {
            if (!first || first >= last ||
                lines[first] !~ /^[[:space:]]*BEGIN;[[:space:]]*$/ ||
                lines[last] !~ /^[[:space:]]*COMMIT;[[:space:]]*$/) exit 1
            for (i = first + 1; i < last; i++) print lines[i]
        }
    ' "$migration" > "$body"; then
        printf 'Expected outer BEGIN; and COMMIT; in %s.\n' "$name" >&2
        exit 1
    fi

    checksum_result=$(sha256sum "$body")
    checksum=${checksum_result%% *}
    cat >> "$plan" <<SQL

SELECT count(*) > 0 AS already_applied,
       count(*) FILTER (WHERE checksum <> '$checksum') > 0 AS checksum_mismatch
FROM deployment_private.schema_migrations WHERE name = '$name'
\gset
\if :checksum_mismatch
\echo 'Migration checksum mismatch: $name'
DO \$guard\$ BEGIN RAISE EXCEPTION 'An applied migration has changed.'; END; \$guard\$;
\elif :already_applied
\echo 'Already applied: $name'
\else
\echo 'Applying: $name'
SQL
    cat "$body" >> "$plan"
    cat >> "$plan" <<SQL
INSERT INTO deployment_private.schema_migrations (name, checksum) VALUES ('$name', '$checksum');
\endif
SQL
done

printf '\nCOMMIT;\n' >> "$plan"
psql -X -v ON_ERROR_STOP=1 -f "$plan"
