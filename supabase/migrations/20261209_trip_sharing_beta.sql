-- Beta only (souvenir-reminder / xxzchaewtmctplhamwwi). Never run on production.
-- Re-runnable. Rollback: supabase/migrations/rollback/20261209_trip_sharing_rollback.sql
--
-- Shared trips: the owner makes an invite link; a signed-in companion who opens it
-- joins the trip and can edit everything in it (shopping list and photos, itinerary,
-- wallet, trip info, budget, cover). Only the owner can delete the trip, make or
-- reset links, and remove people. Anyone can leave a trip they joined.
-- Not shared: 收藏庫 (saved_collections), GPS stores (shopping_places) and their
-- item links, reminder settings. The `budget` schema is not touched.
--
-- No data is changed or deleted. Existing rows keep their owners; owners see
-- exactly what they saw before, and nobody new sees anything until they accept
-- a link. Nothing is granted to `anon`.

-- ---------- members and invite links ----------
create table if not exists public.trip_members (
  trip_id uuid not null references public.trips(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  role text not null default 'editor' check (role in ('owner', 'editor')),
  display_name text not null default '',
  joined_at timestamptz not null default now(),
  primary key (trip_id, user_id)
);
create index if not exists trip_members_user_idx on public.trip_members(user_id);
alter table public.trip_members enable row level security;

create table if not exists public.trip_invites (
  token text primary key default (replace(gen_random_uuid()::text, '-', '') || replace(gen_random_uuid()::text, '-', '')),
  trip_id uuid not null references public.trips(id) on delete cascade,
  created_by uuid not null references auth.users(id) on delete cascade,
  created_at timestamptz not null default now(),
  expires_at timestamptz not null default now() + interval '30 days',
  revoked_at timestamptz
);
create index if not exists trip_invites_trip_idx on public.trip_invites(trip_id);
alter table public.trip_invites enable row level security;

-- ---------- who may edit a trip ----------
-- security definer so policies can ask it without recursing into trip_members' own policies.
create or replace function public.can_edit_trip(p_trip uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.trips t where t.id = p_trip and t.owner_id = (select auth.uid()))
      or exists (select 1 from public.trip_members m where m.trip_id = p_trip and m.user_id = (select auth.uid()));
$$;
revoke all on function public.can_edit_trip(uuid) from public, anon;
grant execute on function public.can_edit_trip(uuid) to authenticated;

-- Companions may edit rows, but never reassign who created them or who owns the trip.
create or replace function public.keep_creator()
returns trigger language plpgsql set search_path = '' as $$
begin
  if to_jsonb(new) ->> tg_argv[0] is distinct from to_jsonb(old) ->> tg_argv[0] then
    raise exception 'cannot change %', tg_argv[0] using errcode = '42501';
  end if;
  return new;
end $$;
drop trigger if exists keep_owner on public.trips;
create trigger keep_owner before update on public.trips for each row execute function public.keep_creator('owner_id');
drop trigger if exists keep_creator on public.shopping_items;
create trigger keep_creator before update on public.shopping_items for each row execute function public.keep_creator('created_by');
drop trigger if exists keep_creator on public.itinerary_stops;
create trigger keep_creator before update on public.itinerary_stops for each row execute function public.keep_creator('user_id');
drop trigger if exists keep_creator on public.trip_expenses;
create trigger keep_creator before update on public.trip_expenses for each row execute function public.keep_creator('user_id');
drop trigger if exists keep_creator on public.trip_info;
create trigger keep_creator before update on public.trip_info for each row execute function public.keep_creator('user_id');

-- ---------- invite functions ----------
create or replace function public.member_name(p_user uuid)
returns text language sql stable security definer set search_path = '' as $$
  select coalesce(nullif(split_part(u.email, '@', 1), ''), '旅伴') from auth.users u where u.id = p_user;
$$;
revoke all on function public.member_name(uuid) from public, anon, authenticated;

-- Owner only. Returns the trip's active link, or a new one (p_fresh = true revokes old links).
create or replace function public.create_trip_invite(p_trip uuid, p_fresh boolean default false)
returns text language plpgsql security definer set search_path = '' as $$
declare v_uid uuid := (select auth.uid()); v_token text;
begin
  if v_uid is null or not exists (select 1 from public.trips where id = p_trip and owner_id = v_uid) then
    raise exception 'only the trip owner can invite' using errcode = '42501';
  end if;
  insert into public.trip_members(trip_id, user_id, role, display_name)
    values (p_trip, v_uid, 'owner', coalesce(public.member_name(v_uid), ''))
    on conflict (trip_id, user_id) do nothing;
  if p_fresh then
    update public.trip_invites set revoked_at = now() where trip_id = p_trip and revoked_at is null;
  end if;
  select token into v_token from public.trip_invites
    where trip_id = p_trip and revoked_at is null and expires_at > now()
    order by created_at desc limit 1;
  if v_token is null then
    insert into public.trip_invites(trip_id, created_by) values (p_trip, v_uid) returning token into v_token;
  end if;
  return v_token;
end $$;

-- What the join page shows before accepting. Only for a valid, unexpired link.
create or replace function public.trip_invite_preview(p_token text)
returns table(trip_id uuid, trip_name text, start_date date, end_date date, owner_name text, already_member boolean)
language sql stable security definer set search_path = '' as $$
  select t.id, t.name, t.start_date, t.end_date, coalesce(public.member_name(t.owner_id), ''),
         (t.owner_id = (select auth.uid()) or exists (select 1 from public.trip_members m where m.trip_id = t.id and m.user_id = (select auth.uid())))
  from public.trip_invites i join public.trips t on t.id = i.trip_id
  where i.token = p_token and i.revoked_at is null and i.expires_at > now() and (select auth.uid()) is not null;
$$;

create or replace function public.accept_trip_invite(p_token text)
returns uuid language plpgsql security definer set search_path = '' as $$
declare v_uid uuid := (select auth.uid()); v_trip uuid; v_owner uuid;
begin
  if v_uid is null then raise exception 'sign in first' using errcode = '42501'; end if;
  select i.trip_id, t.owner_id into v_trip, v_owner from public.trip_invites i join public.trips t on t.id = i.trip_id
    where i.token = p_token and i.revoked_at is null and i.expires_at > now();
  if v_trip is null then raise exception '邀請連結無效或已過期' using errcode = 'P0002'; end if;
  insert into public.trip_members(trip_id, user_id, role, display_name)
    values (v_trip, v_owner, 'owner', coalesce(public.member_name(v_owner), ''))
    on conflict (trip_id, user_id) do nothing;
  if v_uid <> v_owner then
    insert into public.trip_members(trip_id, user_id, role, display_name)
      values (v_trip, v_uid, 'editor', coalesce(public.member_name(v_uid), ''))
      on conflict (trip_id, user_id) do nothing;
  end if;
  return v_trip;
end $$;

revoke all on function public.create_trip_invite(uuid, boolean) from public, anon;
revoke all on function public.trip_invite_preview(text) from public, anon;
revoke all on function public.accept_trip_invite(text) from public, anon;
grant execute on function public.create_trip_invite(uuid, boolean) to authenticated;
grant execute on function public.trip_invite_preview(text) to authenticated;
grant execute on function public.accept_trip_invite(text) to authenticated;

-- ---------- policies: members and invites ----------
drop policy if exists trip_members_select on public.trip_members;
create policy trip_members_select on public.trip_members for select to authenticated
  using (public.can_edit_trip(trip_id));
-- owner removes companions; a companion removes themselves (leave). The owner row stays.
drop policy if exists trip_members_delete on public.trip_members;
create policy trip_members_delete on public.trip_members for delete to authenticated
  using (role <> 'owner' and (user_id = (select auth.uid())
         or exists (select 1 from public.trips t where t.id = trip_members.trip_id and t.owner_id = (select auth.uid()))));
drop policy if exists trip_invites_select_owner on public.trip_invites;
create policy trip_invites_select_owner on public.trip_invites for select to authenticated
  using (exists (select 1 from public.trips t where t.id = trip_invites.trip_id and t.owner_id = (select auth.uid())));
grant select, delete on table public.trip_members to authenticated;
grant select on table public.trip_invites to authenticated;

-- ---------- policies: trips (insert/delete stay owner-only) ----------
drop policy if exists trips_select_own on public.trips;
create policy trips_select_own on public.trips for select to authenticated
  using (owner_id = (select auth.uid()) or public.can_edit_trip(id));
drop policy if exists trips_update_own on public.trips;
create policy trips_update_own on public.trips for update to authenticated
  using (public.can_edit_trip(id)) with check (public.can_edit_trip(id));

-- ---------- policies: everything inside a trip ----------
-- budgets and covers: any editor; the row records who set it last.
drop policy if exists trip_budgets_select_own on public.trip_budgets;
create policy trip_budgets_select_own on public.trip_budgets for select to authenticated using (public.can_edit_trip(trip_id));
drop policy if exists trip_budgets_insert_own on public.trip_budgets;
create policy trip_budgets_insert_own on public.trip_budgets for insert to authenticated with check (owner_id = (select auth.uid()) and public.can_edit_trip(trip_id));
drop policy if exists trip_budgets_update_own on public.trip_budgets;
create policy trip_budgets_update_own on public.trip_budgets for update to authenticated using (public.can_edit_trip(trip_id)) with check (owner_id = (select auth.uid()) and public.can_edit_trip(trip_id));
drop policy if exists trip_budgets_delete_own on public.trip_budgets;
create policy trip_budgets_delete_own on public.trip_budgets for delete to authenticated using (public.can_edit_trip(trip_id));

drop policy if exists trip_covers_select_own on public.trip_covers;
create policy trip_covers_select_own on public.trip_covers for select to authenticated using (public.can_edit_trip(trip_id));
drop policy if exists trip_covers_insert_own on public.trip_covers;
create policy trip_covers_insert_own on public.trip_covers for insert to authenticated with check (owner_id = (select auth.uid()) and public.can_edit_trip(trip_id));
drop policy if exists trip_covers_update_own on public.trip_covers;
create policy trip_covers_update_own on public.trip_covers for update to authenticated using (public.can_edit_trip(trip_id)) with check (owner_id = (select auth.uid()) and public.can_edit_trip(trip_id));
drop policy if exists trip_covers_delete_own on public.trip_covers;
create policy trip_covers_delete_own on public.trip_covers for delete to authenticated using (public.can_edit_trip(trip_id));

drop policy if exists shopping_items_select_own on public.shopping_items;
create policy shopping_items_select_own on public.shopping_items for select to authenticated using (public.can_edit_trip(trip_id));
drop policy if exists shopping_items_insert_own on public.shopping_items;
create policy shopping_items_insert_own on public.shopping_items for insert to authenticated with check (created_by = (select auth.uid()) and public.can_edit_trip(trip_id));
drop policy if exists shopping_items_update_own on public.shopping_items;
create policy shopping_items_update_own on public.shopping_items for update to authenticated using (public.can_edit_trip(trip_id)) with check (public.can_edit_trip(trip_id));
drop policy if exists shopping_items_delete_own on public.shopping_items;
create policy shopping_items_delete_own on public.shopping_items for delete to authenticated using (public.can_edit_trip(trip_id));

drop policy if exists "photo owner select" on public.shopping_item_photos;
create policy "photo owner select" on public.shopping_item_photos for select to authenticated
  using (public.can_edit_trip(trip_id) and exists (select 1 from public.shopping_items i where i.id = shopping_item_photos.item_id and i.trip_id = shopping_item_photos.trip_id));
drop policy if exists "photo owner insert" on public.shopping_item_photos;
create policy "photo owner insert" on public.shopping_item_photos for insert to authenticated
  with check (owner_id = (select auth.uid()) and public.can_edit_trip(trip_id)
              and exists (select 1 from public.shopping_items i where i.id = shopping_item_photos.item_id and i.trip_id = shopping_item_photos.trip_id));
drop policy if exists "photo owner update" on public.shopping_item_photos;
create policy "photo owner update" on public.shopping_item_photos for update to authenticated
  using (public.can_edit_trip(trip_id))
  with check (public.can_edit_trip(trip_id) and exists (select 1 from public.shopping_items i where i.id = shopping_item_photos.item_id and i.trip_id = shopping_item_photos.trip_id));
drop policy if exists "photo owner delete" on public.shopping_item_photos;
create policy "photo owner delete" on public.shopping_item_photos for delete to authenticated using (public.can_edit_trip(trip_id));

drop policy if exists stops_select_own_trip on public.itinerary_stops;
create policy stops_select_own_trip on public.itinerary_stops for select to authenticated using (public.can_edit_trip(trip_id));
drop policy if exists stops_insert_own_trip on public.itinerary_stops;
create policy stops_insert_own_trip on public.itinerary_stops for insert to authenticated
  with check (user_id = (select auth.uid()) and public.can_edit_trip(trip_id)
              and (source_collection_id is null or exists (select 1 from public.saved_collections c where c.id = itinerary_stops.source_collection_id and c.user_id = (select auth.uid()))));
drop policy if exists stops_update_own_trip on public.itinerary_stops;
create policy stops_update_own_trip on public.itinerary_stops for update to authenticated using (public.can_edit_trip(trip_id)) with check (public.can_edit_trip(trip_id));
drop policy if exists stops_delete_own_trip on public.itinerary_stops;
create policy stops_delete_own_trip on public.itinerary_stops for delete to authenticated using (public.can_edit_trip(trip_id));

drop policy if exists expenses_select_owned_trip on public.trip_expenses;
create policy expenses_select_owned_trip on public.trip_expenses for select to authenticated using (public.can_edit_trip(trip_id));
drop policy if exists expenses_insert_owned_trip on public.trip_expenses;
create policy expenses_insert_owned_trip on public.trip_expenses for insert to authenticated
  with check (user_id = (select auth.uid()) and public.can_edit_trip(trip_id)
              and (shopping_item_id is null or exists (select 1 from public.shopping_items i where i.id = trip_expenses.shopping_item_id and i.trip_id = trip_expenses.trip_id)));
drop policy if exists expenses_update_owned_trip on public.trip_expenses;
create policy expenses_update_owned_trip on public.trip_expenses for update to authenticated
  using (public.can_edit_trip(trip_id))
  with check (public.can_edit_trip(trip_id)
              and (shopping_item_id is null or exists (select 1 from public.shopping_items i where i.id = trip_expenses.shopping_item_id and i.trip_id = trip_expenses.trip_id)));
drop policy if exists expenses_delete_owned_trip on public.trip_expenses;
create policy expenses_delete_owned_trip on public.trip_expenses for delete to authenticated using (public.can_edit_trip(trip_id));

drop policy if exists trip_info_select_own on public.trip_info;
create policy trip_info_select_own on public.trip_info for select to authenticated using (public.can_edit_trip(trip_id));
drop policy if exists trip_info_insert_own on public.trip_info;
create policy trip_info_insert_own on public.trip_info for insert to authenticated with check (user_id = (select auth.uid()) and public.can_edit_trip(trip_id));
drop policy if exists trip_info_update_own on public.trip_info;
create policy trip_info_update_own on public.trip_info for update to authenticated using (public.can_edit_trip(trip_id)) with check (public.can_edit_trip(trip_id));
drop policy if exists trip_info_delete_own on public.trip_info;
create policy trip_info_delete_own on public.trip_info for delete to authenticated using (public.can_edit_trip(trip_id));

-- GPS item-store links stay per person, but may point at items in a shared trip.
drop policy if exists item_places_insert_own on public.shopping_item_places;
create policy item_places_insert_own on public.shopping_item_places for insert to authenticated
  with check (user_id = (select auth.uid())
              and exists (select 1 from public.shopping_items i where i.id = shopping_item_places.item_id and public.can_edit_trip(i.trip_id))
              and exists (select 1 from public.shopping_places p where p.id = shopping_item_places.place_id and p.user_id = (select auth.uid())));

-- ---------- storage: photos inside a shared trip ----------
drop policy if exists trip_covers_storage_select on storage.objects;
create policy trip_covers_storage_select on storage.objects for select to authenticated
  using (bucket_id = 'trip-covers' and ((storage.foldername(name))[1] = (select auth.uid())::text
         or exists (select 1 from public.trip_covers c where c.storage_path = objects.name and public.can_edit_trip(c.trip_id))));
drop policy if exists trip_covers_storage_delete on storage.objects;
create policy trip_covers_storage_delete on storage.objects for delete to authenticated
  using (bucket_id = 'trip-covers' and ((storage.foldername(name))[1] = (select auth.uid())::text
         or exists (select 1 from public.trip_covers c where c.storage_path = objects.name and public.can_edit_trip(c.trip_id))));

drop policy if exists "shopping photos read own" on storage.objects;
create policy "shopping photos read own" on storage.objects for select to authenticated
  using (bucket_id = 'shopping-item-photos' and exists (select 1 from public.shopping_items i
         where i.id::text = split_part(objects.name, '/', 3) and i.trip_id::text = split_part(objects.name, '/', 2) and public.can_edit_trip(i.trip_id)));
drop policy if exists "shopping photos upload own" on storage.objects;
create policy "shopping photos upload own" on storage.objects for insert to authenticated
  with check (bucket_id = 'shopping-item-photos' and split_part(name, '/', 1) = (select auth.uid())::text
              and exists (select 1 from public.shopping_items i
                          where i.id::text = split_part(objects.name, '/', 3) and i.trip_id::text = split_part(objects.name, '/', 2) and public.can_edit_trip(i.trip_id)));
drop policy if exists "shopping photos delete own" on storage.objects;
create policy "shopping photos delete own" on storage.objects for delete to authenticated
  using (bucket_id = 'shopping-item-photos' and exists (select 1 from public.shopping_items i
         where i.id::text = split_part(objects.name, '/', 3) and i.trip_id::text = split_part(objects.name, '/', 2) and public.can_edit_trip(i.trip_id)));
