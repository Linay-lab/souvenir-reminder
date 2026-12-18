-- RLS checks for 20261209_trip_sharing_beta.sql. One transaction, ends with ROLLBACK.
-- A owns a trip, B joins through a link, C is a stranger.
begin;

insert into auth.users(id,email) values
 ('00000000-0000-4000-8000-0000000000a1','owner-a@example.test'),
 ('00000000-0000-4000-8000-0000000000b1','friend-b@example.test'),
 ('00000000-0000-4000-8000-0000000000c1','stranger-c@example.test');

create temp table _s(k text primary key, v text);
grant all on _s to authenticated, anon;

create or replace function pg_temp.as_user(u text) returns void language plpgsql as $$
begin perform set_config('request.jwt.claim.sub', u, true); end $$;
create or replace function pg_temp.ok(cond boolean, label text) returns void language plpgsql as $$
begin if not coalesce(cond,false) then raise exception 'FAIL %', label; end if; raise notice 'PASS %', label; end $$;
create or replace function pg_temp.denied(sql text, label text) returns void language plpgsql as $$
declare n int;
begin
  begin
    execute sql; get diagnostics n = row_count;
    if n > 0 then raise exception 'FAIL %: % row(s) affected', label, n; end if;
  exception
    when insufficient_privilege or check_violation or raise_exception or no_data_found then
      if sqlerrm like 'FAIL%' then raise; end if;
  end;
  raise notice 'PASS %', label;
end $$;
create or replace function pg_temp.v(k text) returns uuid language sql as $$ select v::uuid from _s where _s.k = $1 $$;

set local role authenticated;

-- ---------- A builds a trip ----------
select pg_temp.as_user('00000000-0000-4000-8000-0000000000a1');
with x as (insert into public.trips(owner_id,name,country,city) values (auth.uid(),'福岡','日本','福岡') returning id) insert into _s select 'trip', id from x;
with x as (insert into public.trips(owner_id,name) values (auth.uid(),'A 私人旅行') returning id) insert into _s select 'private', id from x;
with x as (insert into public.shopping_items(trip_id,created_by,name) values (pg_temp.v('trip'),auth.uid(),'明太子') returning id) insert into _s select 'item', id from x;
insert into public.shopping_items(trip_id,created_by,name) values (pg_temp.v('private'),auth.uid(),'私人清單');
insert into public.trip_expenses(trip_id,user_id,expense_date,title,amount,currency) values (pg_temp.v('trip'),auth.uid(),current_date,'機票',8000,'TWD');
insert into public.trip_info(trip_id,user_id,info_type,title) values (pg_temp.v('trip'),auth.uid(),'航班','去程');
insert into public.itinerary_stops(trip_id,user_id,visit_date,title) values (pg_temp.v('trip'),auth.uid(),current_date,'太宰府');
insert into public.trip_budgets(trip_id,owner_id,currency,amount) values (pg_temp.v('trip'),auth.uid(),'TWD',30000);
insert into public.trip_covers(trip_id,owner_id,storage_path) values (pg_temp.v('trip'),auth.uid(),'00000000-0000-4000-8000-0000000000a1/cover.jpg');
insert into public.shopping_item_photos(item_id,trip_id,owner_id,storage_path) values (pg_temp.v('item'),pg_temp.v('trip'),auth.uid(),'00000000-0000-4000-8000-0000000000a1/'||pg_temp.v('trip')||'/'||pg_temp.v('item')||'/p.jpg');
insert into public.saved_collections(user_id,title) values (auth.uid(),'A 的收藏');
reset role;  -- storage objects are written by the storage service, not by the user's SQL
insert into storage.objects(bucket_id,name) values
 ('trip-covers','00000000-0000-4000-8000-0000000000a1/cover.jpg'),
 ('shopping-item-photos','00000000-0000-4000-8000-0000000000a1/'||pg_temp.v('trip')||'/'||pg_temp.v('item')||'/p.jpg');
set local role authenticated;

-- ---------- before any link: B and C see nothing ----------
select pg_temp.as_user('00000000-0000-4000-8000-0000000000b1');
select pg_temp.ok((select count(*) from public.trips) = 0 and (select count(*) from public.shopping_items) = 0
  and (select count(*) from public.trip_expenses) = 0 and (select count(*) from storage.objects) = 0, 'before joining, B sees no trips, items, spending or photos');
select pg_temp.denied($q$select public.create_trip_invite(pg_temp.v('trip'))$q$, 'B cannot make an invite link for A''s trip');
select pg_temp.denied($q$select public.accept_trip_invite('not-a-real-token')$q$, 'a made-up link does not let B in');
select pg_temp.ok((select count(*) from public.trip_invite_preview('not-a-real-token')) = 0, 'a made-up link previews nothing');

-- ---------- A makes a link ----------
select pg_temp.as_user('00000000-0000-4000-8000-0000000000a1');
insert into _s select 'token', public.create_trip_invite(pg_temp.v('trip'));
select pg_temp.ok((select v from _s where k='token') = public.create_trip_invite(pg_temp.v('trip')), 'asking again returns the same active link');
select pg_temp.ok(length((select v from _s where k='token')) = 64, 'link token is 64 random hex characters');

-- ---------- B opens it ----------
select pg_temp.as_user('00000000-0000-4000-8000-0000000000b1');
select pg_temp.ok((select trip_name from public.trip_invite_preview((select v from _s where k='token'))) = '福岡'
  and (select owner_name from public.trip_invite_preview((select v from _s where k='token'))) = 'owner-a', 'B previews trip name and owner before joining');
select pg_temp.ok(public.accept_trip_invite((select v from _s where k='token')) = pg_temp.v('trip'), 'B joins with the link');
select pg_temp.ok(public.accept_trip_invite((select v from _s where k='token')) = pg_temp.v('trip'), 'opening the link again is harmless');
select pg_temp.ok((select count(*) from public.trips) = 1 and (select name from public.trips) = '福岡', 'B sees the shared trip only, not A''s private trip');
select pg_temp.ok((select count(*) from public.shopping_items) = 1, 'B sees the shared shopping list only');
select pg_temp.ok((select count(*) from public.trip_expenses) = 1 and (select count(*) from public.trip_info) = 1
  and (select count(*) from public.itinerary_stops) = 1 and (select count(*) from public.trip_budgets) = 1
  and (select count(*) from public.trip_covers) = 1 and (select count(*) from public.shopping_item_photos) = 1, 'B sees wallet, info, itinerary, budget, cover and photos');
select pg_temp.ok((select count(*) from storage.objects where bucket_id='trip-covers') = 1
  and (select count(*) from storage.objects where bucket_id='shopping-item-photos') = 1, 'B can open the cover and item photo files');
select pg_temp.ok((select count(*) from public.saved_collections) = 0, 'A''s 收藏庫 stays private');
select pg_temp.ok((select count(*) from public.trip_members) = 2, 'B sees the member list (A and B)');
select pg_temp.ok((select count(*) from public.trip_invites) = 0, 'B cannot read invite links');

-- ---------- B edits ----------
insert into public.shopping_items(trip_id,created_by,name) values (pg_temp.v('trip'),auth.uid(),'B 想買的');
update public.shopping_items set bought = true where id = pg_temp.v('item');
update public.trips set name = '福岡五日' where id = pg_temp.v('trip');
insert into public.trip_expenses(trip_id,user_id,expense_date,title,amount,currency,payer) values (pg_temp.v('trip'),auth.uid(),current_date,'拉麵',1200,'JPY','B');
update public.trip_budgets set amount = 35000, owner_id = auth.uid() where trip_id = pg_temp.v('trip');
select pg_temp.ok((select count(*) from public.shopping_items where trip_id = pg_temp.v('trip')) = 2
  and (select bought from public.shopping_items where id = pg_temp.v('item'))
  and (select name from public.trips where id = pg_temp.v('trip')) = '福岡五日', 'B adds and ticks items, renames the trip, adds spending, changes budget');
select pg_temp.denied($q$update public.trips set owner_id = auth.uid() where id = pg_temp.v('trip')$q$, 'B cannot take over the trip');
select pg_temp.denied($q$update public.shopping_items set created_by = auth.uid() where id = pg_temp.v('item')$q$, 'B cannot rewrite who created A''s item');
select pg_temp.denied($q$delete from public.trips where id = pg_temp.v('trip')$q$, 'B cannot delete the trip');
select pg_temp.denied($q$delete from public.trip_members where trip_id = pg_temp.v('trip') and role = 'owner'$q$, 'B cannot remove the owner');
select pg_temp.denied($q$insert into public.trip_members(trip_id,user_id) values (pg_temp.v('trip'),'00000000-0000-4000-8000-0000000000c1')$q$, 'B cannot add people directly');
select pg_temp.denied($q$insert into public.shopping_items(trip_id,created_by,name) values (pg_temp.v('private'),auth.uid(),'x')$q$, 'B cannot write into A''s private trip');

-- ---------- C, a stranger ----------
select pg_temp.as_user('00000000-0000-4000-8000-0000000000c1');
select pg_temp.ok((select count(*) from public.trips) = 0 and (select count(*) from public.trip_members) = 0 and (select count(*) from storage.objects) = 0, 'C still sees nothing');

-- ---------- A sees B's work, resets the link, removes B ----------
select pg_temp.as_user('00000000-0000-4000-8000-0000000000a1');
select pg_temp.ok((select count(*) from public.trip_expenses where trip_id = pg_temp.v('trip')) = 2
  and (select count(*) from public.shopping_items where trip_id = pg_temp.v('trip')) = 2, 'A sees what B added');
insert into _s select 'token2', public.create_trip_invite(pg_temp.v('trip'), true);
select pg_temp.ok((select v from _s where k='token2') <> (select v from _s where k='token'), 'reset makes a new link');
select pg_temp.as_user('00000000-0000-4000-8000-0000000000c1');
select pg_temp.denied($q$select public.accept_trip_invite((select v from _s where k='token'))$q$, 'the old link stops working after reset');
select pg_temp.as_user('00000000-0000-4000-8000-0000000000a1');
delete from public.trip_members where trip_id = pg_temp.v('trip') and user_id = '00000000-0000-4000-8000-0000000000b1';
select pg_temp.as_user('00000000-0000-4000-8000-0000000000b1');
select pg_temp.ok((select count(*) from public.trips) = 0 and (select count(*) from public.trip_expenses) = 0, 'after removal B sees nothing again');

-- ---------- leaving ----------
select pg_temp.as_user('00000000-0000-4000-8000-0000000000c1');
select public.accept_trip_invite((select v from _s where k='token2'));
select pg_temp.ok((select count(*) from public.trips) = 1, 'C joins with the new link');
delete from public.trip_members where trip_id = pg_temp.v('trip') and user_id = auth.uid();
select pg_temp.ok((select count(*) from public.trips) = 0, 'C leaves the trip');

-- ---------- signed out ----------
reset role; set local role anon; select pg_temp.as_user('');
select pg_temp.denied($q$select public.accept_trip_invite((select v from _s where k='token2'))$q$, 'signed-out visitors cannot use a link');
select pg_temp.ok((select count(*) from public.trips) = 0, 'signed-out visitors see no trips');

rollback;
