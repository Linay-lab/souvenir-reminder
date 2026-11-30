-- RLS checks for 20261130_tripin_integration_beta.sql.
-- Runs entirely inside one transaction and ends with ROLLBACK: no data is kept.
-- Uses simulated JWT claims (request.jwt.claim.sub) with the authenticated / anon roles.
-- Any failed check raises an exception and aborts the run.
begin;

insert into auth.users(id,email) values
 ('00000000-0000-4000-8000-00000000000a','rls-a@example.test'),
 ('00000000-0000-4000-8000-00000000000b','rls-b@example.test');

create temp table _ctx(k text primary key, v uuid);
grant all on _ctx to authenticated, anon;

create or replace function pg_temp.as_user(u text) returns void language plpgsql as $$
begin perform set_config('request.jwt.claim.sub', u, true); end $$;

create or replace function pg_temp.expect_denied(sql text, label text) returns void language plpgsql as $$
declare n int;
begin
  begin
    execute sql;
    get diagnostics n = row_count;
    if n > 0 then raise exception 'FAIL %: % row(s) affected', label, n; end if;
  exception
    when insufficient_privilege or check_violation or foreign_key_violation then null;
    when others then
      if sqlerrm like 'FAIL%' then raise; end if;
      if sqlstate = '42501' then null; else raise; end if;
  end;
  raise notice 'PASS %', label;
end $$;

-- ---------- A creates data ----------
set local role authenticated;
select pg_temp.as_user('00000000-0000-4000-8000-00000000000a');
with x as (insert into public.trips(owner_id,name,country,city) values (auth.uid(),'rls A','日本','沖繩') returning id) insert into _ctx select 'tripA', id from x;
with x as (insert into public.trips(owner_id,name) values (auth.uid(),'rls A2') returning id) insert into _ctx select 'tripA2', id from x;
with x as (insert into public.shopping_items(trip_id,created_by,name,source_url) values ((select v from _ctx where k='tripA'),auth.uid(),'護唇膏','https://example.test') returning id) insert into _ctx select 'itemA', id from x;
with x as (insert into public.shopping_items(trip_id,created_by,name) values ((select v from _ctx where k='tripA2'),auth.uid(),'other trip item') returning id) insert into _ctx select 'itemA2', id from x;
with x as (insert into public.shopping_places(user_id,name,lat,lng) values (auth.uid(),'藥妝店',26.2,127.7) returning id) insert into _ctx select 'placeA', id from x;
insert into public.shopping_item_places(item_id,place_id,user_id) values ((select v from _ctx where k='itemA'),(select v from _ctx where k='placeA'),auth.uid());
with x as (insert into public.trip_info(trip_id,user_id,info_type,title) values ((select v from _ctx where k='tripA'),auth.uid(),'航班','去程') returning id) insert into _ctx select 'infoA', id from x;
insert into public.user_preferences(user_id,reminder_enabled) values (auth.uid(),true);
with x as (insert into public.trip_expenses(trip_id,user_id,expense_date,title,amount,currency,payer,shopping_item_id)
  values ((select v from _ctx where k='tripA'),auth.uid(),current_date,'護唇膏',300,'JPY','我',(select v from _ctx where k='itemA')) returning id) insert into _ctx select 'expA', id from x;
do $$ begin raise notice 'PASS A creates trip, item, place, item-place link, info, preferences, linked expense'; end $$;

-- A cannot link an expense to an item from another of A's trips
select pg_temp.expect_denied($q$insert into public.trip_expenses(trip_id,user_id,expense_date,title,amount,shopping_item_id)
  values ((select v from _ctx where k='tripA'),auth.uid(),current_date,'x',1,(select v from _ctx where k='itemA2'))$q$,
  'expense cannot link item of a different trip');

-- A reads own rows
do $$ begin
  if (select count(*) from public.trip_info) <> 1 then raise exception 'FAIL A reads own trip_info'; end if;
  if (select count(*) from public.shopping_item_places) <> 1 then raise exception 'FAIL A reads own item places'; end if;
  if (select count(*) from public.user_preferences) <> 1 then raise exception 'FAIL A reads own prefs'; end if;
  raise notice 'PASS A reads own new-table rows';
end $$;

-- ---------- B ----------
select pg_temp.as_user('00000000-0000-4000-8000-00000000000b');
do $$ begin
  if (select count(*) from public.trip_info) <> 0 then raise exception 'FAIL B sees A trip_info'; end if;
  if (select count(*) from public.shopping_places) <> 0 then raise exception 'FAIL B sees A places'; end if;
  if (select count(*) from public.shopping_item_places) <> 0 then raise exception 'FAIL B sees A item places'; end if;
  if (select count(*) from public.user_preferences) <> 0 then raise exception 'FAIL B sees A prefs'; end if;
  if (select count(*) from public.trip_expenses) <> 0 then raise exception 'FAIL B sees A expenses'; end if;
  raise notice 'PASS B cannot read any of A new-table rows';
end $$;
select pg_temp.expect_denied($q$update public.trip_info set title='hacked' where id=(select v from _ctx where k='infoA')$q$, 'B cannot update A trip_info');
select pg_temp.expect_denied($q$delete from public.trip_info where id=(select v from _ctx where k='infoA')$q$, 'B cannot delete A trip_info');
select pg_temp.expect_denied($q$update public.shopping_places set name='hacked' where id=(select v from _ctx where k='placeA')$q$, 'B cannot update A place');
select pg_temp.expect_denied($q$delete from public.shopping_item_places where item_id=(select v from _ctx where k='itemA')$q$, 'B cannot delete A item-place link');
select pg_temp.expect_denied($q$update public.user_preferences set reminder_radius=1000 where user_id='00000000-0000-4000-8000-00000000000a'$q$, 'B cannot update A prefs');
select pg_temp.expect_denied($q$insert into public.trip_info(trip_id,user_id,title) values ((select v from _ctx where k='tripA'),auth.uid(),'x')$q$, 'B cannot add info to A trip');
select pg_temp.expect_denied($q$insert into public.trip_info(trip_id,user_id,title) values ((select v from _ctx where k='tripA'),'00000000-0000-4000-8000-00000000000a','x')$q$, 'B cannot add info as A');
select pg_temp.expect_denied($q$insert into public.user_preferences(user_id) values ('00000000-0000-4000-8000-00000000000a')$q$, 'B cannot create prefs for A');
select pg_temp.expect_denied($q$insert into public.shopping_places(user_id,name,lat,lng) values ('00000000-0000-4000-8000-00000000000a','x',0,0)$q$, 'B cannot create place as A');

-- B's own place cannot be linked to A's item; A's place cannot be linked to B's item
with x as (insert into public.trips(owner_id,name) values (auth.uid(),'rls B') returning id) insert into _ctx select 'tripB', id from x;
with x as (insert into public.shopping_items(trip_id,created_by,name) values ((select v from _ctx where k='tripB'),auth.uid(),'B item') returning id) insert into _ctx select 'itemB', id from x;
with x as (insert into public.shopping_places(user_id,name,lat,lng) values (auth.uid(),'B shop',0,0) returning id) insert into _ctx select 'placeB', id from x;
select pg_temp.expect_denied($q$insert into public.shopping_item_places(item_id,place_id,user_id) values ((select v from _ctx where k='itemA'),(select v from _ctx where k='placeB'),auth.uid())$q$, 'B cannot link own place to A item');
select pg_temp.expect_denied($q$insert into public.shopping_item_places(item_id,place_id,user_id) values ((select v from _ctx where k='itemB'),(select v from _ctx where k='placeA'),auth.uid())$q$, 'B cannot link A place to own item');
select pg_temp.expect_denied($q$insert into public.trip_expenses(trip_id,user_id,expense_date,title,amount,shopping_item_id) values ((select v from _ctx where k='tripB'),auth.uid(),current_date,'x',1,(select v from _ctx where k='itemA'))$q$, 'B cannot link expense to A item');

-- ---------- anonymous ----------
reset role; set local role anon;
select pg_temp.as_user('');
do $$ begin
  if (select count(*) from public.trip_info) + (select count(*) from public.shopping_places)
     + (select count(*) from public.user_preferences) + (select count(*) from public.shopping_item_places) <> 0
  then raise exception 'FAIL anonymous reads new tables'; end if;
  raise notice 'PASS anonymous cannot read new tables';
end $$;

reset role;
rollback;
