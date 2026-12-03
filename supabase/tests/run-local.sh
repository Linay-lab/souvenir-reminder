#!/usr/bin/env bash
# Apply the Beta schema + TRIPIN integration migration to a throwaway local Postgres
# and run the RLS checks. Requires PG* env vars pointing at an EMPTY local database.
set -euo pipefail
cd "$(dirname "$0")/../.."
run() { psql -v ON_ERROR_STOP=1 -q -f "$1"; }
run supabase/tests/local-supabase-shim.sql
run supabase/beta_setup_ordered.sql
run supabase/migrations/20261025_shopping_item_photos.sql
run supabase/migrations/20261025_shopping_photo_storage.sql
run supabase/migrations/20261130_tripin_integration_beta.sql
run supabase/migrations/20261130_tripin_integration_beta.sql   # must be re-runnable
psql -v ON_ERROR_STOP=1 -q -f supabase/tests/tripin_integration_rls.sql 2>&1 | tee /tmp/rls.log
grep -c 'PASS' /tmp/rls.log
