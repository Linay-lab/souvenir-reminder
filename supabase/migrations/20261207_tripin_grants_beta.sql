-- Beta only (souvenir-reminder / xxzchaewtmctplhamwwi). Never run on production.
--
-- 20261130_tripin_integration_beta.sql created four tables with RLS and policies,
-- but this project does not grant new public tables to the `authenticated` role
-- automatically, so signed-in users got "permission denied for table ...".
--
-- These grants only let signed-in users reach the tables at all; the existing RLS
-- policies still limit every row to its owner. Each grant matches the commands
-- that table has policies for. Nothing is granted to `anon`. No data changes.
-- The `budget` schema is not touched.

grant select, insert, update, delete on table public.shopping_places to authenticated;
grant select, insert, delete on table public.shopping_item_places to authenticated;
grant select, insert, update, delete on table public.trip_info to authenticated;
grant select, insert, update on table public.user_preferences to authenticated;

-- Rollback (if ever needed):
-- revoke all on table public.shopping_places, public.shopping_item_places,
--   public.trip_info, public.user_preferences from authenticated;
