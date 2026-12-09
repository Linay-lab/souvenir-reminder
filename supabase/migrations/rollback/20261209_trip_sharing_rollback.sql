-- Beta only. Undoes 20261209_trip_sharing_beta.sql.
-- The policies below were copied from Beta (pg_policies) on 2026-12-09, before the change.
-- Running this removes every companion's access and deletes all invite links and memberships
-- (trip_members, trip_invites). Rows companions created inside a trip stay, and become
-- visible to the trip owner only where the old rules allow (old rules required creator = owner).

drop policy if exists stops_delete_own_trip on public.itinerary_stops;
create policy stops_delete_own_trip on public.itinerary_stops as PERMISSIVE for DELETE to authenticated using (((user_id = ( SELECT auth.uid() AS uid)) AND (EXISTS ( SELECT 1
   FROM trips t
  WHERE ((t.id = itinerary_stops.trip_id) AND (t.owner_id = ( SELECT auth.uid() AS uid)))))));
drop policy if exists stops_insert_own_trip on public.itinerary_stops;
create policy stops_insert_own_trip on public.itinerary_stops as PERMISSIVE for INSERT to authenticated with check (((user_id = ( SELECT auth.uid() AS uid)) AND (EXISTS ( SELECT 1
   FROM trips t
  WHERE ((t.id = itinerary_stops.trip_id) AND (t.owner_id = ( SELECT auth.uid() AS uid))))) AND ((source_collection_id IS NULL) OR (EXISTS ( SELECT 1
   FROM saved_collections c
  WHERE ((c.id = itinerary_stops.source_collection_id) AND (c.user_id = ( SELECT auth.uid() AS uid))))))));
drop policy if exists stops_select_own_trip on public.itinerary_stops;
create policy stops_select_own_trip on public.itinerary_stops as PERMISSIVE for SELECT to authenticated using (((user_id = ( SELECT auth.uid() AS uid)) AND (EXISTS ( SELECT 1
   FROM trips t
  WHERE ((t.id = itinerary_stops.trip_id) AND (t.owner_id = ( SELECT auth.uid() AS uid)))))));
drop policy if exists stops_update_own_trip on public.itinerary_stops;
create policy stops_update_own_trip on public.itinerary_stops as PERMISSIVE for UPDATE to authenticated using (((user_id = ( SELECT auth.uid() AS uid)) AND (EXISTS ( SELECT 1
   FROM trips t
  WHERE ((t.id = itinerary_stops.trip_id) AND (t.owner_id = ( SELECT auth.uid() AS uid))))))) with check (((user_id = ( SELECT auth.uid() AS uid)) AND (EXISTS ( SELECT 1
   FROM trips t
  WHERE ((t.id = itinerary_stops.trip_id) AND (t.owner_id = ( SELECT auth.uid() AS uid))))) AND ((source_collection_id IS NULL) OR (EXISTS ( SELECT 1
   FROM saved_collections c
  WHERE ((c.id = itinerary_stops.source_collection_id) AND (c.user_id = ( SELECT auth.uid() AS uid))))))));
drop policy if exists "photo owner delete" on public.shopping_item_photos;
create policy "photo owner delete" on public.shopping_item_photos as PERMISSIVE for DELETE to authenticated using (((owner_id = auth.uid()) AND (EXISTS ( SELECT 1
   FROM (shopping_items i
     JOIN trips t ON ((t.id = i.trip_id)))
  WHERE ((i.id = shopping_item_photos.item_id) AND (i.trip_id = shopping_item_photos.trip_id) AND (t.owner_id = auth.uid()))))));
drop policy if exists "photo owner insert" on public.shopping_item_photos;
create policy "photo owner insert" on public.shopping_item_photos as PERMISSIVE for INSERT to authenticated with check (((owner_id = auth.uid()) AND (EXISTS ( SELECT 1
   FROM (shopping_items i
     JOIN trips t ON ((t.id = i.trip_id)))
  WHERE ((i.id = shopping_item_photos.item_id) AND (i.trip_id = shopping_item_photos.trip_id) AND (t.owner_id = auth.uid()))))));
drop policy if exists "photo owner select" on public.shopping_item_photos;
create policy "photo owner select" on public.shopping_item_photos as PERMISSIVE for SELECT to authenticated using (((owner_id = auth.uid()) AND (EXISTS ( SELECT 1
   FROM (shopping_items i
     JOIN trips t ON ((t.id = i.trip_id)))
  WHERE ((i.id = shopping_item_photos.item_id) AND (i.trip_id = shopping_item_photos.trip_id) AND (t.owner_id = auth.uid()))))));
drop policy if exists "photo owner update" on public.shopping_item_photos;
create policy "photo owner update" on public.shopping_item_photos as PERMISSIVE for UPDATE to authenticated using (((owner_id = auth.uid()) AND (EXISTS ( SELECT 1
   FROM (shopping_items i
     JOIN trips t ON ((t.id = i.trip_id)))
  WHERE ((i.id = shopping_item_photos.item_id) AND (i.trip_id = shopping_item_photos.trip_id) AND (t.owner_id = auth.uid())))))) with check (((owner_id = auth.uid()) AND (EXISTS ( SELECT 1
   FROM (shopping_items i
     JOIN trips t ON ((t.id = i.trip_id)))
  WHERE ((i.id = shopping_item_photos.item_id) AND (i.trip_id = shopping_item_photos.trip_id) AND (t.owner_id = auth.uid()))))));
drop policy if exists item_places_insert_own on public.shopping_item_places;
create policy item_places_insert_own on public.shopping_item_places as PERMISSIVE for INSERT to authenticated with check (((user_id = ( SELECT auth.uid() AS uid)) AND (EXISTS ( SELECT 1
   FROM (shopping_items i
     JOIN trips t ON ((t.id = i.trip_id)))
  WHERE ((i.id = shopping_item_places.item_id) AND (t.owner_id = ( SELECT auth.uid() AS uid))))) AND (EXISTS ( SELECT 1
   FROM shopping_places p
  WHERE ((p.id = shopping_item_places.place_id) AND (p.user_id = ( SELECT auth.uid() AS uid)))))));
drop policy if exists shopping_items_delete_own on public.shopping_items;
create policy shopping_items_delete_own on public.shopping_items as PERMISSIVE for DELETE to authenticated using ((EXISTS ( SELECT 1
   FROM trips t
  WHERE ((t.id = shopping_items.trip_id) AND (t.owner_id = ( SELECT auth.uid() AS uid))))));
drop policy if exists shopping_items_insert_own on public.shopping_items;
create policy shopping_items_insert_own on public.shopping_items as PERMISSIVE for INSERT to authenticated with check (((created_by = ( SELECT auth.uid() AS uid)) AND (EXISTS ( SELECT 1
   FROM trips t
  WHERE ((t.id = shopping_items.trip_id) AND (t.owner_id = ( SELECT auth.uid() AS uid)))))));
drop policy if exists shopping_items_select_own on public.shopping_items;
create policy shopping_items_select_own on public.shopping_items as PERMISSIVE for SELECT to authenticated using ((EXISTS ( SELECT 1
   FROM trips t
  WHERE ((t.id = shopping_items.trip_id) AND (t.owner_id = ( SELECT auth.uid() AS uid))))));
drop policy if exists shopping_items_update_own on public.shopping_items;
create policy shopping_items_update_own on public.shopping_items as PERMISSIVE for UPDATE to authenticated using ((EXISTS ( SELECT 1
   FROM trips t
  WHERE ((t.id = shopping_items.trip_id) AND (t.owner_id = ( SELECT auth.uid() AS uid)))))) with check (((created_by = ( SELECT auth.uid() AS uid)) AND (EXISTS ( SELECT 1
   FROM trips t
  WHERE ((t.id = shopping_items.trip_id) AND (t.owner_id = ( SELECT auth.uid() AS uid)))))));
drop policy if exists trip_budgets_delete_own on public.trip_budgets;
create policy trip_budgets_delete_own on public.trip_budgets as PERMISSIVE for DELETE to authenticated using (((owner_id = ( SELECT auth.uid() AS uid)) AND (EXISTS ( SELECT 1
   FROM trips t
  WHERE ((t.id = trip_budgets.trip_id) AND (t.owner_id = ( SELECT auth.uid() AS uid)))))));
drop policy if exists trip_budgets_insert_own on public.trip_budgets;
create policy trip_budgets_insert_own on public.trip_budgets as PERMISSIVE for INSERT to authenticated with check (((owner_id = ( SELECT auth.uid() AS uid)) AND (EXISTS ( SELECT 1
   FROM trips t
  WHERE ((t.id = trip_budgets.trip_id) AND (t.owner_id = ( SELECT auth.uid() AS uid)))))));
drop policy if exists trip_budgets_select_own on public.trip_budgets;
create policy trip_budgets_select_own on public.trip_budgets as PERMISSIVE for SELECT to authenticated using (((owner_id = ( SELECT auth.uid() AS uid)) AND (EXISTS ( SELECT 1
   FROM trips t
  WHERE ((t.id = trip_budgets.trip_id) AND (t.owner_id = ( SELECT auth.uid() AS uid)))))));
drop policy if exists trip_budgets_update_own on public.trip_budgets;
create policy trip_budgets_update_own on public.trip_budgets as PERMISSIVE for UPDATE to authenticated using (((owner_id = ( SELECT auth.uid() AS uid)) AND (EXISTS ( SELECT 1
   FROM trips t
  WHERE ((t.id = trip_budgets.trip_id) AND (t.owner_id = ( SELECT auth.uid() AS uid))))))) with check (((owner_id = ( SELECT auth.uid() AS uid)) AND (EXISTS ( SELECT 1
   FROM trips t
  WHERE ((t.id = trip_budgets.trip_id) AND (t.owner_id = ( SELECT auth.uid() AS uid)))))));
drop policy if exists trip_covers_delete_own on public.trip_covers;
create policy trip_covers_delete_own on public.trip_covers as PERMISSIVE for DELETE to authenticated using (((owner_id = ( SELECT auth.uid() AS uid)) AND (EXISTS ( SELECT 1
   FROM trips t
  WHERE ((t.id = trip_covers.trip_id) AND (t.owner_id = ( SELECT auth.uid() AS uid)))))));
drop policy if exists trip_covers_insert_own on public.trip_covers;
create policy trip_covers_insert_own on public.trip_covers as PERMISSIVE for INSERT to authenticated with check (((owner_id = ( SELECT auth.uid() AS uid)) AND (EXISTS ( SELECT 1
   FROM trips t
  WHERE ((t.id = trip_covers.trip_id) AND (t.owner_id = ( SELECT auth.uid() AS uid)))))));
drop policy if exists trip_covers_select_own on public.trip_covers;
create policy trip_covers_select_own on public.trip_covers as PERMISSIVE for SELECT to authenticated using (((owner_id = ( SELECT auth.uid() AS uid)) AND (EXISTS ( SELECT 1
   FROM trips t
  WHERE ((t.id = trip_covers.trip_id) AND (t.owner_id = ( SELECT auth.uid() AS uid)))))));
drop policy if exists trip_covers_update_own on public.trip_covers;
create policy trip_covers_update_own on public.trip_covers as PERMISSIVE for UPDATE to authenticated using (((owner_id = ( SELECT auth.uid() AS uid)) AND (EXISTS ( SELECT 1
   FROM trips t
  WHERE ((t.id = trip_covers.trip_id) AND (t.owner_id = ( SELECT auth.uid() AS uid))))))) with check (((owner_id = ( SELECT auth.uid() AS uid)) AND (EXISTS ( SELECT 1
   FROM trips t
  WHERE ((t.id = trip_covers.trip_id) AND (t.owner_id = ( SELECT auth.uid() AS uid)))))));
drop policy if exists expenses_delete_owned_trip on public.trip_expenses;
create policy expenses_delete_owned_trip on public.trip_expenses as PERMISSIVE for DELETE to authenticated using (((user_id = ( SELECT auth.uid() AS uid)) AND (EXISTS ( SELECT 1
   FROM trips t
  WHERE ((t.id = trip_expenses.trip_id) AND (t.owner_id = ( SELECT auth.uid() AS uid)))))));
drop policy if exists expenses_insert_owned_trip on public.trip_expenses;
create policy expenses_insert_owned_trip on public.trip_expenses as PERMISSIVE for INSERT to authenticated with check (((user_id = ( SELECT auth.uid() AS uid)) AND (EXISTS ( SELECT 1
   FROM trips t
  WHERE ((t.id = trip_expenses.trip_id) AND (t.owner_id = ( SELECT auth.uid() AS uid))))) AND ((shopping_item_id IS NULL) OR (EXISTS ( SELECT 1
   FROM shopping_items i
  WHERE ((i.id = trip_expenses.shopping_item_id) AND (i.trip_id = trip_expenses.trip_id)))))));
drop policy if exists expenses_select_owned_trip on public.trip_expenses;
create policy expenses_select_owned_trip on public.trip_expenses as PERMISSIVE for SELECT to authenticated using (((user_id = ( SELECT auth.uid() AS uid)) AND (EXISTS ( SELECT 1
   FROM trips t
  WHERE ((t.id = trip_expenses.trip_id) AND (t.owner_id = ( SELECT auth.uid() AS uid)))))));
drop policy if exists expenses_update_owned_trip on public.trip_expenses;
create policy expenses_update_owned_trip on public.trip_expenses as PERMISSIVE for UPDATE to authenticated using (((user_id = ( SELECT auth.uid() AS uid)) AND (EXISTS ( SELECT 1
   FROM trips t
  WHERE ((t.id = trip_expenses.trip_id) AND (t.owner_id = ( SELECT auth.uid() AS uid))))))) with check (((user_id = ( SELECT auth.uid() AS uid)) AND (EXISTS ( SELECT 1
   FROM trips t
  WHERE ((t.id = trip_expenses.trip_id) AND (t.owner_id = ( SELECT auth.uid() AS uid))))) AND ((shopping_item_id IS NULL) OR (EXISTS ( SELECT 1
   FROM shopping_items i
  WHERE ((i.id = trip_expenses.shopping_item_id) AND (i.trip_id = trip_expenses.trip_id)))))));
drop policy if exists trip_info_delete_own on public.trip_info;
create policy trip_info_delete_own on public.trip_info as PERMISSIVE for DELETE to authenticated using (((user_id = ( SELECT auth.uid() AS uid)) AND (EXISTS ( SELECT 1
   FROM trips t
  WHERE ((t.id = trip_info.trip_id) AND (t.owner_id = ( SELECT auth.uid() AS uid)))))));
drop policy if exists trip_info_insert_own on public.trip_info;
create policy trip_info_insert_own on public.trip_info as PERMISSIVE for INSERT to authenticated with check (((user_id = ( SELECT auth.uid() AS uid)) AND (EXISTS ( SELECT 1
   FROM trips t
  WHERE ((t.id = trip_info.trip_id) AND (t.owner_id = ( SELECT auth.uid() AS uid)))))));
drop policy if exists trip_info_select_own on public.trip_info;
create policy trip_info_select_own on public.trip_info as PERMISSIVE for SELECT to authenticated using (((user_id = ( SELECT auth.uid() AS uid)) AND (EXISTS ( SELECT 1
   FROM trips t
  WHERE ((t.id = trip_info.trip_id) AND (t.owner_id = ( SELECT auth.uid() AS uid)))))));
drop policy if exists trip_info_update_own on public.trip_info;
create policy trip_info_update_own on public.trip_info as PERMISSIVE for UPDATE to authenticated using (((user_id = ( SELECT auth.uid() AS uid)) AND (EXISTS ( SELECT 1
   FROM trips t
  WHERE ((t.id = trip_info.trip_id) AND (t.owner_id = ( SELECT auth.uid() AS uid))))))) with check (((user_id = ( SELECT auth.uid() AS uid)) AND (EXISTS ( SELECT 1
   FROM trips t
  WHERE ((t.id = trip_info.trip_id) AND (t.owner_id = ( SELECT auth.uid() AS uid)))))));
drop policy if exists trips_select_own on public.trips;
create policy trips_select_own on public.trips as PERMISSIVE for SELECT to authenticated using ((owner_id = ( SELECT auth.uid() AS uid)));
drop policy if exists trips_update_own on public.trips;
create policy trips_update_own on public.trips as PERMISSIVE for UPDATE to authenticated using ((owner_id = ( SELECT auth.uid() AS uid))) with check ((owner_id = ( SELECT auth.uid() AS uid)));
drop policy if exists "shopping photos delete own" on storage.objects;
create policy "shopping photos delete own" on storage.objects as PERMISSIVE for DELETE to authenticated using (((bucket_id = 'shopping-item-photos'::text) AND (split_part(name, '/'::text, 1) = (auth.uid())::text) AND (EXISTS ( SELECT 1
   FROM (shopping_items i
     JOIN trips t ON ((t.id = i.trip_id)))
  WHERE (((i.id)::text = split_part(objects.name, '/'::text, 3)) AND ((i.trip_id)::text = split_part(objects.name, '/'::text, 2)) AND (t.owner_id = auth.uid()))))));
drop policy if exists "shopping photos read own" on storage.objects;
create policy "shopping photos read own" on storage.objects as PERMISSIVE for SELECT to authenticated using (((bucket_id = 'shopping-item-photos'::text) AND (split_part(name, '/'::text, 1) = (auth.uid())::text) AND (EXISTS ( SELECT 1
   FROM (shopping_items i
     JOIN trips t ON ((t.id = i.trip_id)))
  WHERE (((i.id)::text = split_part(objects.name, '/'::text, 3)) AND ((i.trip_id)::text = split_part(objects.name, '/'::text, 2)) AND (t.owner_id = auth.uid()))))));
drop policy if exists "shopping photos upload own" on storage.objects;
create policy "shopping photos upload own" on storage.objects as PERMISSIVE for INSERT to authenticated with check (((bucket_id = 'shopping-item-photos'::text) AND (split_part(name, '/'::text, 1) = (auth.uid())::text) AND (EXISTS ( SELECT 1
   FROM (shopping_items i
     JOIN trips t ON ((t.id = i.trip_id)))
  WHERE (((i.id)::text = split_part(objects.name, '/'::text, 3)) AND ((i.trip_id)::text = split_part(objects.name, '/'::text, 2)) AND (t.owner_id = auth.uid()))))));
drop policy if exists trip_covers_storage_delete on storage.objects;
create policy trip_covers_storage_delete on storage.objects as PERMISSIVE for DELETE to authenticated using (((bucket_id = 'trip-covers'::text) AND ((storage.foldername(name))[1] = (( SELECT auth.uid() AS uid))::text)));
drop policy if exists trip_covers_storage_select on storage.objects;
create policy trip_covers_storage_select on storage.objects as PERMISSIVE for SELECT to authenticated using (((bucket_id = 'trip-covers'::text) AND ((storage.foldername(name))[1] = (( SELECT auth.uid() AS uid))::text)));

drop trigger if exists keep_owner on public.trips;
drop trigger if exists keep_creator on public.shopping_items;
drop trigger if exists keep_creator on public.itinerary_stops;
drop trigger if exists keep_creator on public.trip_expenses;
drop trigger if exists keep_creator on public.trip_info;
drop function if exists public.keep_creator();
drop function if exists public.accept_trip_invite(text);
drop function if exists public.trip_invite_preview(text);
drop function if exists public.create_trip_invite(uuid, boolean);
drop function if exists public.member_name(uuid);
drop table if exists public.trip_invites;
drop table if exists public.trip_members;
drop function if exists public.can_edit_trip(uuid);
