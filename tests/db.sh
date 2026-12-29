#!/usr/bin/env bash
# Rebuilds a scratch database and runs the access tests. Uses the standard PG* variables.
set -euo pipefail
cd "$(dirname "$0")/.."
DB=${TEST_DB:-tuition_test}
psql -qd postgres -c "drop database if exists $DB" -c "create database $DB"
run() { psql -v ON_ERROR_STOP=1 -qAtd "$DB" -f "$1"; }
run tests/supabase_stub.sql
for f in supabase/migrations/*.sql; do run "$f"; done
run tests/access_test.sql
