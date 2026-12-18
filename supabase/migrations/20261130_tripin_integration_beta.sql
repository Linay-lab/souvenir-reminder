-- =====================================================================
-- 旅點 TRIPIN 整合：Beta 測試資料庫補充 schema（草案，尚未執行）
-- 目標專案：souvenir-reminder（xxzchaewtmctplhamwwi）——只限 Beta。
-- 絕對不要在 souvenir-reminder-prod 執行。
--
-- 原則：只新增欄位、資料表與政策；不刪除資料、不改既有欄位型別。
-- 新欄位都有預設值，既有資料列不會變成無效。
-- 執行方式：Supabase Dashboard → SQL Editor，先跑「0. 唯讀檢查」，
-- 確認專案與現況後，再整段執行 1～9。整段包在一個 transaction 中，
-- 任何一步失敗會整段回滾。
-- 商品照片（A）與收藏照片（B）不在此檔，見文末說明。
-- =====================================================================

-- ---------- 0. 唯讀檢查（先單獨執行，確認結果再繼續） ----------
-- select current_database(), (select count(*) from public.trips) as trips;
-- select table_name from information_schema.tables
--   where table_schema='public' order by 1;
-- select id, public from storage.buckets order by 1;
-- select conname from pg_constraint
--   where conrelid='public.beta_feedback'::regclass and contype='c';
--   （第 10 步假設區域限制名稱是 beta_feedback_area_check）

begin;

-- ---------- 1. trips：國家、城市、備註 ----------
alter table public.trips add column if not exists country text not null default '';
alter table public.trips add column if not exists city    text not null default '';
alter table public.trips add column if not exists notes   text not null default '';

-- ---------- 2. shopping_items：商品連結、來源、國家城市 ----------
-- source_url / source_type 與正式資料庫既有欄位同名，方便日後正式遷移。
alter table public.shopping_items add column if not exists source_url  text not null default '';
alter table public.shopping_items add column if not exists source_type text not null default '';
alter table public.shopping_items add column if not exists country     text not null default '';
alter table public.shopping_items add column if not exists city        text not null default '';

-- ---------- 3. saved_collections：用途、對象、上傳照片路徑、價格 ----------
-- image_url 保留給外部網址；上傳照片改存私有 bucket 的路徑 image_path。
alter table public.saved_collections add column if not exists purpose    text not null default '';
alter table public.saved_collections add column if not exists recipient  text not null default '';
alter table public.saved_collections add column if not exists image_path text not null default '';
-- 收藏的商品也能記下價格、幣別與數量，加入旅行時一併帶入購物清單。
alter table public.saved_collections add column if not exists price numeric(14,2) not null default 0 check (price >= 0);
alter table public.saved_collections add column if not exists currency text not null default 'TWD';
alter table public.saved_collections add column if not exists quantity integer not null default 1 check (quantity >= 1);

-- ---------- 4. itinerary_stops：交通方式 ----------
alter table public.itinerary_stops add column if not exists transport_mode text not null default '';

-- ---------- 5. trip_expenses：付款人、連結購物商品 ----------
alter table public.trip_expenses add column if not exists payer text not null default '';
alter table public.trip_expenses add column if not exists shopping_item_id uuid
  references public.shopping_items(id) on delete set null;
create index if not exists trip_expenses_item_idx on public.trip_expenses(shopping_item_id);

-- 新增／修改支出時，連結的商品必須屬於同一趟旅行（收緊權限，不放寬）。
drop policy if exists "expenses_insert_owned_trip" on public.trip_expenses;
create policy "expenses_insert_owned_trip" on public.trip_expenses for insert to authenticated
with check (
  user_id=(select auth.uid())
  and exists(select 1 from public.trips t where t.id=trip_id and t.owner_id=(select auth.uid()))
  and (shopping_item_id is null or exists(
    select 1 from public.shopping_items i where i.id=shopping_item_id and i.trip_id=trip_expenses.trip_id))
);
drop policy if exists "expenses_update_owned_trip" on public.trip_expenses;
create policy "expenses_update_owned_trip" on public.trip_expenses for update to authenticated
using (user_id=(select auth.uid()) and exists(select 1 from public.trips t where t.id=trip_id and t.owner_id=(select auth.uid())))
with check (
  user_id=(select auth.uid())
  and exists(select 1 from public.trips t where t.id=trip_id and t.owner_id=(select auth.uid()))
  and (shopping_item_id is null or exists(
    select 1 from public.shopping_items i where i.id=shopping_item_id and i.trip_id=trip_expenses.trip_id))
);

-- ---------- 6. trip_info：旅行資訊（航班、住宿、交通、訂位、票券、其他） ----------
create table if not exists public.trip_info (
  id uuid primary key default gen_random_uuid(),
  trip_id uuid not null references public.trips(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  info_type text not null default '其他' check (info_type in ('航班','住宿','交通','訂位','票券','其他')),
  title text not null check (char_length(trim(title)) between 1 and 200),
  detail text not null default '' check (char_length(detail) <= 4000),
  notes text not null default '' check (char_length(notes) <= 4000),
  sort_order integer not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists trip_info_trip_idx on public.trip_info(trip_id, sort_order);
alter table public.trip_info enable row level security;
drop policy if exists "trip_info_select_own" on public.trip_info;
create policy "trip_info_select_own" on public.trip_info for select to authenticated
using (user_id=(select auth.uid()) and exists(select 1 from public.trips t where t.id=trip_id and t.owner_id=(select auth.uid())));
drop policy if exists "trip_info_insert_own" on public.trip_info;
create policy "trip_info_insert_own" on public.trip_info for insert to authenticated
with check (user_id=(select auth.uid()) and exists(select 1 from public.trips t where t.id=trip_id and t.owner_id=(select auth.uid())));
drop policy if exists "trip_info_update_own" on public.trip_info;
create policy "trip_info_update_own" on public.trip_info for update to authenticated
using (user_id=(select auth.uid()) and exists(select 1 from public.trips t where t.id=trip_id and t.owner_id=(select auth.uid())))
with check (user_id=(select auth.uid()) and exists(select 1 from public.trips t where t.id=trip_id and t.owner_id=(select auth.uid())));
drop policy if exists "trip_info_delete_own" on public.trip_info;
create policy "trip_info_delete_own" on public.trip_info for delete to authenticated
using (user_id=(select auth.uid()) and exists(select 1 from public.trips t where t.id=trip_id and t.owner_id=(select auth.uid())));

-- ---------- 7. shopping_places：GPS 分店（屬於使用者，可跨旅行重用） ----------
create table if not exists public.shopping_places (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  name text not null check (char_length(trim(name)) between 1 and 200),
  address text not null default '',
  lat double precision not null check (lat between -90 and 90),
  lng double precision not null check (lng between -180 and 180),
  google_place_id text not null default '',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists shopping_places_user_idx on public.shopping_places(user_id);
alter table public.shopping_places enable row level security;
drop policy if exists "places_select_own" on public.shopping_places;
create policy "places_select_own" on public.shopping_places for select to authenticated using (user_id=(select auth.uid()));
drop policy if exists "places_insert_own" on public.shopping_places;
create policy "places_insert_own" on public.shopping_places for insert to authenticated with check (user_id=(select auth.uid()));
drop policy if exists "places_update_own" on public.shopping_places;
create policy "places_update_own" on public.shopping_places for update to authenticated using (user_id=(select auth.uid())) with check (user_id=(select auth.uid()));
drop policy if exists "places_delete_own" on public.shopping_places;
create policy "places_delete_own" on public.shopping_places for delete to authenticated using (user_id=(select auth.uid()));

-- ---------- 8. shopping_item_places：一件商品可對應多家分店 ----------
create table if not exists public.shopping_item_places (
  item_id uuid not null references public.shopping_items(id) on delete cascade,
  place_id uuid not null references public.shopping_places(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (item_id, place_id)
);
create index if not exists shopping_item_places_place_idx on public.shopping_item_places(place_id);
alter table public.shopping_item_places enable row level security;
-- 商品必須屬於本人的旅行，分店也必須是本人的。
drop policy if exists "item_places_select_own" on public.shopping_item_places;
create policy "item_places_select_own" on public.shopping_item_places for select to authenticated
using (user_id=(select auth.uid()));
drop policy if exists "item_places_insert_own" on public.shopping_item_places;
create policy "item_places_insert_own" on public.shopping_item_places for insert to authenticated
with check (
  user_id=(select auth.uid())
  and exists(select 1 from public.shopping_items i join public.trips t on t.id=i.trip_id
             where i.id=item_id and t.owner_id=(select auth.uid()))
  and exists(select 1 from public.shopping_places p where p.id=place_id and p.user_id=(select auth.uid()))
);
drop policy if exists "item_places_delete_own" on public.shopping_item_places;
create policy "item_places_delete_own" on public.shopping_item_places for delete to authenticated
using (user_id=(select auth.uid()));
-- 不提供 UPDATE：改分店 = 刪除再新增。

-- ---------- 9. user_preferences：提醒開關與距離（跨裝置同步） ----------
create table if not exists public.user_preferences (
  user_id uuid primary key references auth.users(id) on delete cascade,
  reminder_enabled boolean not null default false,
  reminder_radius integer not null default 300 check (reminder_radius in (100,150,200,300,500,1000)),
  reminder_cooldown_minutes integer not null default 30 check (reminder_cooldown_minutes between 10 and 1440),
  updated_at timestamptz not null default now()
);
alter table public.user_preferences enable row level security;
drop policy if exists "prefs_select_own" on public.user_preferences;
create policy "prefs_select_own" on public.user_preferences for select to authenticated using (user_id=(select auth.uid()));
drop policy if exists "prefs_insert_own" on public.user_preferences;
create policy "prefs_insert_own" on public.user_preferences for insert to authenticated with check (user_id=(select auth.uid()));
drop policy if exists "prefs_update_own" on public.user_preferences;
create policy "prefs_update_own" on public.user_preferences for update to authenticated using (user_id=(select auth.uid())) with check (user_id=(select auth.uid()));

-- ---------- 10. beta_feedback：回饋區域擴充為新版頁面名稱（只增加選項） ----------
alter table public.beta_feedback drop constraint if exists beta_feedback_area_check;
alter table public.beta_feedback add constraint beta_feedback_area_check check (area in (
  '首頁','收藏庫','我的旅行','購物清單','每日行程','旅行錢包','帳號登入','其他',
  '旅行總覽','行程規劃','GPS 提醒','旅行資訊','個人中心'));

notify pgrst, 'reload schema';
commit;

-- =====================================================================
-- A. 商品照片（另外執行，順序如下）
--    1) supabase/migrations/20261025_shopping_item_photos.sql
--    2) supabase/migrations/20261025_shopping_photo_storage.sql
--    兩支都是 create if not exists／drop policy if exists，只新增。
--
-- B. 收藏照片改私有（在 Dashboard 操作，SQL 會因權限出現 must be owner）
--    1) Storage → collection-photos → Edit bucket → 關閉 Public。
--    2) Storage → Policies → 刪除 collection_photos_public_read，
--       新增 SELECT（authenticated）政策：
--       bucket_id = 'collection-photos'
--       and (storage.foldername(name))[1] = ((select auth.uid())::text)
--    目前 bucket 內 0 個物件，不影響既有資料。
--
-- 回滾（只在確認新資料不需要時）：新增的資料表可 drop；新增欄位可 drop column。
-- 回滾前先匯出新表資料。正式資料庫不受本檔影響。
-- =====================================================================
