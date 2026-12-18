'use client';
// Supabase-backed repository for the TRIPIN interface.
// Maps the Beta schema to TRIPIN's LocalData shape. Every query is also filtered by
// the signed-in user's id on top of RLS, and every result is discarded if the
// signed-in user changed while it was in flight (see TripinShell).

import type { SupabaseClient } from '@supabase/supabase-js';
import type { Expense, Info, InvitePreview, Item, LocalData, Plan, ShoppingPlace, Trip, TripMember } from './types';
import { planDate, planTime } from './plan-calendar';

const BUCKET = {
  cover: 'trip-covers',
  item: 'shopping-item-photos',
  collection: 'collection-photos',
} as const;
const SIGNED_SECONDS = 3600;

// saved_collections.kind <-> TRIPIN collection type
const KIND_TO_TYPE: Record<string, string> = { 商品: '商品', 景點: '景點', 美食: '餐廳', 商店: '店家', 其他: '其他' };
const TYPE_TO_KIND: Record<string, string> = { 商品: '商品', 景點: '景點', 餐廳: '美食', 店家: '商店', 其他: '其他' };
export const EXPENSE_CATEGORIES = ['交通', '住宿', '餐飲', '購物', '門票', '其他'];
export const INFO_TYPES = ['航班', '住宿', '交通', '訂位', '票券', '其他'];
const RADII = [100, 150, 200, 300, 500, 1000];

export class CloudError extends Error {}

type Row = Record<string, unknown>;
const s = (v: unknown) => (v == null ? '' : String(v));
const n = (v: unknown, d = 0) => (Number.isFinite(Number(v)) ? Number(v) : d);
const nullableDate = (v?: string) => planDate(v) || null;

function check<T>(result: { data: T; error: { message: string } | null }, what: string): T {
  if (result.error) throw new CloudError(`${what}失敗：${result.error.message}`);
  return result.data;
}

function dataUrlToBlob(dataUrl: string): Blob {
  const [head, body] = dataUrl.split(',');
  const mime = /data:([^;]+)/.exec(head)?.[1] || 'image/jpeg';
  const bin = atob(body);
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
  return new Blob([bytes], { type: mime });
}
const isDataImage = (v?: string) => !!v && /^data:image\/(jpeg|png|webp);base64,/.test(v);

export function emptyData(): LocalData {
  return { trips: [], items: [], plans: [], expenses: [], info: [], shoppingPlaces: [], shoppingReminderRadius: 300, reminderEnabled: false };
}

export function createCloudRepository(db: SupabaseClient, userId: string) {
  async function sign(bucket: string, paths: string[]): Promise<Map<string, string>> {
    const unique = [...new Set(paths.filter(Boolean))];
    const out = new Map<string, string>();
    if (!unique.length) return out;
    const { data } = await db.storage.from(bucket).createSignedUrls(unique, SIGNED_SECONDS);
    for (const entry of data || []) if (entry.path && entry.signedUrl) out.set(entry.path, entry.signedUrl);
    return out;
  }

  async function upload(bucket: string, path: string, source: string | Blob) {
    const blob = typeof source === 'string' ? dataUrlToBlob(source) : source;
    const { error } = await db.storage.from(bucket).upload(path, blob, { contentType: blob.type, upsert: false });
    if (error) throw new CloudError(`照片上傳失敗：${error.message}`);
  }
  async function removeFiles(bucket: string, paths: string[]) {
    const list = paths.filter(Boolean);
    if (list.length) await db.storage.from(bucket).remove(list); // best effort; DB rows are the source of truth
  }

  async function load(): Promise<LocalData> {
    const [trips, budgets, covers, items, photos, itemPlaces, places, collections, stops, expenses, info, prefs, members] = await Promise.all([
      db.from('trips').select('*').order('start_date', { ascending: true, nullsFirst: false }),
      db.from('trip_budgets').select('trip_id,currency,amount'),
      db.from('trip_covers').select('trip_id,storage_path,position_x,position_y,zoom'),
      db.from('shopping_items').select('*').order('created_at', { ascending: true }),
      db.from('shopping_item_photos').select('item_id,storage_path,sort_order').order('sort_order'),
      db.from('shopping_item_places').select('item_id,place_id').eq('user_id', userId),
      db.from('shopping_places').select('*').eq('user_id', userId).order('created_at'),
      db.from('saved_collections').select('*').eq('user_id', userId).order('created_at', { ascending: true }),
      db.from('itinerary_stops').select('*').order('visit_date').order('visit_time', { nullsFirst: false }).order('sort_order'),
      db.from('trip_expenses').select('*').order('expense_date').order('created_at'),
      db.from('trip_info').select('*').order('sort_order').order('created_at'),
      db.from('user_preferences').select('*').eq('user_id', userId).maybeSingle(),
      db.from('trip_members').select('trip_id,user_id,role,display_name').order('joined_at'),
    ]);
    const tripRows = check(trips, '讀取旅行') as Row[];
    const coverRows = (check(covers, '讀取封面') || []) as Row[];
    const photoRows = (check(photos, '讀取商品照片') || []) as Row[];
    const collectionRows = check(collections, '讀取收藏') as Row[];

    const [coverUrls, photoUrls, collectionUrls] = await Promise.all([
      sign(BUCKET.cover, coverRows.map(r => s(r.storage_path))),
      sign(BUCKET.item, photoRows.map(r => s(r.storage_path))),
      sign(BUCKET.collection, collectionRows.map(r => s(r.image_path))),
    ]);

    const budgetByTrip = new Map<string, number>();
    const tripCurrency = new Map(tripRows.map(r => [s(r.id), s(r.currency) || 'TWD']));
    for (const b of (check(budgets, '讀取預算') || []) as Row[]) {
      if (s(b.currency) === tripCurrency.get(s(b.trip_id))) budgetByTrip.set(s(b.trip_id), n(b.amount));
    }
    const coverByTrip = new Map(coverRows.map(r => [s(r.trip_id), r]));
    const firstPhoto = new Map<string, string>();
    for (const p of photoRows) if (!firstPhoto.has(s(p.item_id))) firstPhoto.set(s(p.item_id), s(p.storage_path));
    const placesByItem = new Map<string, string[]>();
    for (const link of (check(itemPlaces, '讀取商品分店') || []) as Row[]) {
      const list = placesByItem.get(s(link.item_id)) || [];
      list.push(s(link.place_id));
      placesByItem.set(s(link.item_id), list);
    }

    // 共享旅行的成員；資料庫尚未啟用共享時（沒有這張表）當作沒有成員
    const membersByTrip = new Map<string, TripMember[]>();
    for (const m of (members.error ? [] : (members.data || [])) as Row[]) {
      const list = membersByTrip.get(s(m.trip_id)) || [];
      list.push({ userId: s(m.user_id), name: s(m.display_name) || '旅伴', role: s(m.role) === 'owner' ? 'owner' : 'editor', me: s(m.user_id) === userId });
      membersByTrip.set(s(m.trip_id), list);
    }

    const data: LocalData = emptyData();
    data.trips = tripRows.map((r): Trip => {
      const cover = coverByTrip.get(s(r.id));
      return {
        role: s(r.owner_id) === userId ? 'owner' : 'editor', members: membersByTrip.get(s(r.id)) || [],
        id: s(r.id), name: s(r.name), country: s(r.country), city: s(r.city) || (!r.country ? s(r.destination) : ''),
        start: s(r.start_date), end: s(r.end_date), notes: s(r.notes), currency: s(r.currency) || 'TWD',
        budget: budgetByTrip.get(s(r.id)) || 0,
        cover: cover ? coverUrls.get(s(cover.storage_path)) || undefined : undefined,
        coverX: cover ? n(cover.position_x, 50) : 50, coverY: cover ? n(cover.position_y, 50) : 50,
        coverZoom: cover ? n(cover.zoom, 1.35) : 1.35,
      };
    });
    const shopping: Item[] = (check(items, '讀取購物清單') as Row[]).map(r => {
      const placeIds = placesByItem.get(s(r.id)) || [];
      return {
        id: s(r.id), origin: 'shopping', type: '商品', trip: s(r.trip_id), name: s(r.name),
        qty: n(r.quantity, 1), recipient: s(r.recipient), category: s(r.category) || '自用',
        price: n(r.price), currency: s(r.currency) || 'TWD', place: s(r.place_name), note: s(r.note),
        bought: Boolean(r.bought), source: s(r.source_url), country: s(r.country), city: s(r.city),
        image: photoUrls.get(firstPhoto.get(s(r.id)) || '') || '', placeIds, shoppingPlaceId: placeIds[0] || '',
      };
    });
    const saved: Item[] = collectionRows.map(r => ({
      id: s(r.id), origin: 'collection', type: KIND_TO_TYPE[s(r.kind)] || '其他', trip: '', name: s(r.title),
      country: s(r.country), city: s(r.city), place: s(r.place_name), source: s(r.source_url), note: s(r.notes),
      category: s(r.purpose), recipient: s(r.recipient), price: n(r.price), qty: n(r.quantity, 1), bought: false, currency: s(r.currency) || 'TWD',
      image: (r.image_path ? collectionUrls.get(s(r.image_path)) : s(r.image_url)) || '',
    }));
    data.items = [...saved, ...shopping];
    data.plans = (check(stops, '讀取行程') as Row[]).map((r): Plan => ({
      id: s(r.id), trip: s(r.trip_id), name: s(r.title), date: s(r.visit_date), time: s(r.visit_time).slice(0, 5),
      place: s(r.place_name), address: s(r.address), note: s(r.notes), transport: s(r.transport_mode), sort: n(r.sort_order),
    }));
    data.expenses = (check(expenses, '讀取支出') as Row[]).map((r): Expense => ({
      id: s(r.id), trip: s(r.trip_id), name: s(r.title), amount: n(r.amount), currency: s(r.currency) || 'TWD',
      payer: s(r.payer), date: s(r.expense_date), category: s(r.category) || '其他', itemId: s(r.shopping_item_id),
    }));
    data.info = (check(info, '讀取旅行資訊') as Row[]).map((r): Info => ({
      id: s(r.id), trip: s(r.trip_id), type: s(r.info_type), name: s(r.title), value: s(r.detail), note: s(r.notes),
    }));
    data.shoppingPlaces = (check(places, '讀取分店') as Row[]).map((r): ShoppingPlace => ({
      id: s(r.id), name: s(r.name), lat: n(r.lat), lng: n(r.lng), address: s(r.address),
    }));
    const pref = check(prefs, '讀取設定') as Row | null;
    data.reminderEnabled = Boolean(pref?.reminder_enabled);
    data.shoppingReminderRadius = pref ? n(pref.reminder_radius, 300) : 300;
    return data;
  }

  // ---------- trips ----------
  async function saveTrip(trip: Trip, editing: boolean) {
    const row = {
      id: trip.id, name: s(trip.name).trim() || '我的旅行',
      destination: [trip.country, trip.city].filter(Boolean).join(' ') || null,
      country: s(trip.country), city: s(trip.city), notes: s(trip.notes),
      start_date: nullableDate(trip.start), end_date: nullableDate(trip.end),
    };
    if (editing) check(await db.from('trips').update(row).eq('id', trip.id), '更新旅行');
    else check(await db.from('trips').insert({ ...row, owner_id: userId, currency: 'TWD' }), '新增旅行');
    const currency = trip.currency || 'TWD';
    check(await db.from('trip_budgets').upsert({ trip_id: trip.id, owner_id: userId, currency, amount: Math.max(0, n(trip.budget)) }, { onConflict: 'trip_id,currency' }), '儲存預算');

    const existing = await db.from('trip_covers').select('storage_path').eq('trip_id', trip.id).maybeSingle();
    const oldPath = existing.data ? s(existing.data.storage_path) : '';
    const position = { position_x: n(trip.coverX, 50), position_y: n(trip.coverY, 50), zoom: n(trip.coverZoom, 1.35) };
    if (isDataImage(trip.cover)) {
      const path = `${userId}/${trip.id}/${crypto.randomUUID()}.jpg`;
      await upload(BUCKET.cover, path, trip.cover!);
      check(await db.from('trip_covers').upsert({ trip_id: trip.id, owner_id: userId, storage_path: path, ...position, updated_at: new Date().toISOString() }, { onConflict: 'trip_id' }), '儲存封面');
      if (oldPath) await removeFiles(BUCKET.cover, [oldPath]);
    } else if (!trip.cover && oldPath) {
      check(await db.from('trip_covers').delete().eq('trip_id', trip.id), '移除封面');
      await removeFiles(BUCKET.cover, [oldPath]);
    } else if (oldPath) {
      check(await db.from('trip_covers').update({ ...position, updated_at: new Date().toISOString() }).eq('trip_id', trip.id), '更新封面位置');
    }
  }

  async function removeTrip(id: string) {
    const [cover, photos] = await Promise.all([
      db.from('trip_covers').select('storage_path').eq('trip_id', id),
      db.from('shopping_item_photos').select('storage_path').eq('trip_id', id),
    ]);
    check(await db.from('trips').delete().eq('id', id).eq('owner_id', userId), '刪除旅行');
    await removeFiles(BUCKET.cover, ((cover.data || []) as Row[]).map(r => s(r.storage_path)));
    await removeFiles(BUCKET.item, ((photos.data || []) as Row[]).map(r => s(r.storage_path)));
  }

  // ---------- items (shopping_items + saved_collections) ----------
  function shoppingRow(item: Item) {
    return {
      trip_id: item.trip, name: s(item.name).trim(), quantity: Math.max(1, Math.round(n(item.qty, 1))),
      recipient: s(item.recipient).trim() || '自己', category: s(item.category) || '自用',
      price: Math.max(0, n(item.price)), currency: s(item.currency) || 'TWD',
      place_name: s(item.place) || null, note: s(item.note) || null, bought: Boolean(item.bought),
      source_url: s(item.source), country: s(item.country), city: s(item.city),
    };
  }
  async function setItemPlaces(itemId: string, placeIds: string[]) {
    check(await db.from('shopping_item_places').delete().eq('item_id', itemId).eq('user_id', userId), '更新商品分店');
    const wanted = [...new Set(placeIds.filter(Boolean))];
    if (wanted.length) check(await db.from('shopping_item_places').insert(wanted.map(place_id => ({ item_id: itemId, place_id, user_id: userId }))), '更新商品分店');
  }
  async function addItemPhoto(itemId: string, tripId: string, source: string | Blob) {
    const path = `${userId}/${tripId}/${itemId}/${crypto.randomUUID()}.jpg`;
    await upload(BUCKET.item, path, source);
    const { error } = await db.from('shopping_item_photos').insert({ item_id: itemId, trip_id: tripId, owner_id: userId, storage_path: path, sort_order: 0 });
    if (error) { await removeFiles(BUCKET.item, [path]); throw new CloudError(`儲存商品照片失敗：${error.message}`); }
  }
  async function insertShopping(item: Item, id: string) {
    check(await db.from('shopping_items').insert({ id, created_by: userId, ...shoppingRow(item) }), '新增商品');
    if (isDataImage(item.image)) await addItemPhoto(id, s(item.trip), item.image!);
    await setItemPlaces(id, item.placeIds || (item.shoppingPlaceId ? [item.shoppingPlaceId] : []));
  }

  /**
   * shopping origin: edits shopping_items.
   * collection origin: edits saved_collections; choosing a trip copies a 商品 into that
   * trip's shopping list and keeps the collection (收藏不會因加入旅行而消失).
   */
  async function saveItem(item: Item, editing: boolean, previous?: Item): Promise<string> {
    if (!s(item.name).trim()) throw new CloudError('請填寫名稱');
    if (item.origin === 'shopping') {
      if (!item.trip) throw new CloudError('購物清單的商品必須屬於一趟旅行');
      if (!editing) { await insertShopping(item, item.id); return '已新增到購物清單'; }
      check(await db.from('shopping_items').update(shoppingRow(item)).eq('id', item.id), '更新商品');
      if (isDataImage(item.image)) await addItemPhoto(item.id, s(item.trip), item.image!);
      await setItemPlaces(item.id, item.placeIds || (item.shoppingPlaceId ? [item.shoppingPlaceId] : []));
      return '已更新商品';
    }
    // collection
    const row: Row = {
      title: s(item.name).trim(), kind: TYPE_TO_KIND[s(item.type)] || '其他', country: s(item.country), city: s(item.city),
      place_name: s(item.place), source_url: s(item.source), notes: s(item.note), purpose: s(item.category), recipient: s(item.recipient),
      price: Math.max(0, n(item.price)), currency: s(item.currency) || 'TWD', quantity: Math.max(1, Math.round(n(item.qty, 1))),
    };
    if (isDataImage(item.image)) {
      const path = `${userId}/${item.id}/${crypto.randomUUID()}.jpg`;
      await upload(BUCKET.collection, path, item.image!);
      row.image_path = path;
    }
    if (editing) {
      const old = await db.from('saved_collections').select('image_path').eq('id', item.id).eq('user_id', userId).maybeSingle();
      check(await db.from('saved_collections').update(row).eq('id', item.id).eq('user_id', userId), '更新收藏');
      if (row.image_path && old.data?.image_path) await removeFiles(BUCKET.collection, [s(old.data.image_path)]);
    } else {
      check(await db.from('saved_collections').insert({ id: item.id, user_id: userId, ...row }), '新增收藏');
    }
    if (item.trip && previous?.trip !== item.trip) {
      if (item.type === '商品') {
        const copy: Item = { ...item, origin: 'shopping', bought: false };
        const copyId = crypto.randomUUID();
        await insertShopping(copy, copyId);
        // 收藏的照片（已存在雲端）也複製一份給購物清單商品；失敗不影響加入清單
        if (!isDataImage(item.image) && item.image?.startsWith('https://')) {
          try {
            const response = await fetch(item.image);
            if (response.ok) await addItemPhoto(copyId, s(item.trip), await response.blob());
          } catch { /* photo copy is best effort */ }
        }
        return '已儲存收藏，並加入這趟旅行的購物清單';
      }
      return '已儲存收藏。景點、餐廳與店家請到「行程規劃」從收藏加入。';
    }
    return editing ? '已更新收藏' : '已新增收藏';
  }

  async function toggleItem(item: Item) {
    if (item.origin !== 'shopping') return;
    check(await db.from('shopping_items').update({ bought: !item.bought }).eq('id', item.id), '更新購買狀態');
  }

  async function removeItem(item: Item) {
    if (item.origin === 'shopping') {
      const photos = await db.from('shopping_item_photos').select('storage_path').eq('item_id', item.id);
      check(await db.from('shopping_items').delete().eq('id', item.id), '刪除商品');
      await removeFiles(BUCKET.item, ((photos.data || []) as Row[]).map(r => s(r.storage_path)));
    } else {
      const old = await db.from('saved_collections').select('image_path').eq('id', item.id).eq('user_id', userId).maybeSingle();
      check(await db.from('saved_collections').delete().eq('id', item.id).eq('user_id', userId), '刪除收藏');
      if (old.data?.image_path) await removeFiles(BUCKET.collection, [s(old.data.image_path)]);
    }
  }

  // ---------- plans ----------
  async function savePlan(plan: Plan, editing: boolean, sourceCollectionId?: string) {
    const date = planDate(plan.date);
    if (!date) throw new CloudError('請選擇行程日期');
    if (!s(plan.name).trim()) throw new CloudError('請填寫行程名稱');
    const time = plan.time ? planTime(plan.time) : '';
    if (plan.time && !time) throw new CloudError('請輸入有效時間，例如 09:30');
    const row = {
      trip_id: plan.trip, visit_date: date, visit_time: time || null, title: s(plan.name).trim(),
      place_name: s(plan.place), address: s(plan.address), notes: s(plan.note), transport_mode: s(plan.transport),
      sort_order: Math.round(n(plan.sort)),
    };
    if (editing) check(await db.from('itinerary_stops').update(row).eq('id', plan.id), '更新行程');
    else check(await db.from('itinerary_stops').insert({ id: plan.id, user_id: userId, source_collection_id: sourceCollectionId || null, ...row }), '新增行程');
  }
  async function removePlan(id: string) {
    check(await db.from('itinerary_stops').delete().eq('id', id), '刪除行程');
  }
  async function reorderPlans(ids: string[]) {
    for (const [index, id] of ids.entries()) {
      check(await db.from('itinerary_stops').update({ sort_order: index }).eq('id', id), '調整行程順序');
    }
  }

  // ---------- expenses ----------
  async function saveExpense(expense: Expense, editing: boolean) {
    const date = planDate(expense.date) || new Date().toISOString().slice(0, 10);
    const amount = n(expense.amount, -1);
    if (!s(expense.name).trim() || amount < 0) throw new CloudError('請填寫支出項目與有效金額');
    const row = {
      trip_id: expense.trip, expense_date: date, title: s(expense.name).trim(), amount,
      currency: s(expense.currency) || 'TWD', payer: s(expense.payer),
      category: EXPENSE_CATEGORIES.includes(s(expense.category)) ? s(expense.category) : '其他',
      shopping_item_id: expense.itemId || null,
    };
    if (editing) check(await db.from('trip_expenses').update(row).eq('id', expense.id), '更新支出');
    else check(await db.from('trip_expenses').insert({ id: expense.id, user_id: userId, ...row }), '新增支出');
  }
  async function removeExpense(id: string) {
    check(await db.from('trip_expenses').delete().eq('id', id), '刪除支出');
  }

  // ---------- trip info ----------
  async function saveInfo(info: Info, editing: boolean) {
    if (!s(info.name).trim()) throw new CloudError('請填寫標題');
    const row = {
      trip_id: info.trip, info_type: INFO_TYPES.includes(s(info.type)) ? s(info.type) : '其他',
      title: s(info.name).trim(), detail: s(info.value), notes: s(info.note),
    };
    if (editing) check(await db.from('trip_info').update(row).eq('id', info.id), '更新旅行資訊');
    else check(await db.from('trip_info').insert({ id: info.id, user_id: userId, ...row }), '新增旅行資訊');
  }
  async function removeInfo(id: string) {
    check(await db.from('trip_info').delete().eq('id', id), '刪除旅行資訊');
  }

  // ---------- GPS places & preferences ----------
  async function savePlace(place: ShoppingPlace, editing: boolean) {
    if (!s(place.name).trim()) throw new CloudError('請填寫店家名稱');
    if (!(Math.abs(place.lat) <= 90 && Math.abs(place.lng) <= 180)) throw new CloudError('座標不正確');
    const row = { name: s(place.name).trim(), lat: place.lat, lng: place.lng, address: s(place.address) };
    if (editing) check(await db.from('shopping_places').update({ ...row, updated_at: new Date().toISOString() }).eq('id', place.id).eq('user_id', userId), '更新店家');
    else check(await db.from('shopping_places').insert({ id: place.id, user_id: userId, ...row }), '新增店家');
  }
  async function removePlace(id: string) {
    check(await db.from('shopping_places').delete().eq('id', id).eq('user_id', userId), '刪除店家');
  }
  async function savePreferences(prefs: { reminderEnabled: boolean; radius: number }) {
    const radius = RADII.includes(prefs.radius) ? prefs.radius : 300;
    check(await db.from('user_preferences').upsert({ user_id: userId, reminder_enabled: prefs.reminderEnabled, reminder_radius: radius, updated_at: new Date().toISOString() }, { onConflict: 'user_id' }), '儲存提醒設定');
  }

  /**
   * 匯入 TRIPIN 本機版備份：全部建立成「新的」雲端資料，不覆蓋、不刪除任何既有資料。
   * 沒有有效日期的行程無法存入雲端（雲端行程需要日期），會略過並計數。
   */
  async function importBackup(local: {
    trips: Trip[]; items: Item[]; plans: Plan[]; expenses: Expense[]; info: Info[]; shoppingPlaces?: ShoppingPlace[];
  }) {
    const count = { trips: 0, collections: 0, shopping: 0, plans: 0, expenses: 0, info: 0, places: 0, skipped: 0 };
    const tripIds = new Map<string, string>(), placeIds = new Map<string, string>();
    for (const trip of local.trips) {
      const id = crypto.randomUUID();
      await saveTrip({ ...trip, id }, false);
      tripIds.set(trip.id, id); count.trips++;
    }
    for (const place of local.shoppingPlaces || []) {
      const id = crypto.randomUUID();
      await savePlace({ ...place, id }, false);
      placeIds.set(place.id, id); count.places++;
    }
    for (const item of local.items) {
      const trip = item.trip ? tripIds.get(item.trip) : undefined;
      const places = item.shoppingPlaceId && placeIds.get(item.shoppingPlaceId) ? [placeIds.get(item.shoppingPlaceId)!] : [];
      if (trip && (item.type || '商品') === '商品') {
        await insertShopping({ ...item, origin: 'shopping', trip, placeIds: places }, crypto.randomUUID()); count.shopping++;
      } else {
        await saveItem({ ...item, id: crypto.randomUUID(), origin: 'collection', trip: '' }, false); count.collections++;
      }
    }
    for (const plan of local.plans) {
      const trip = plan.trip ? tripIds.get(plan.trip) : undefined;
      if (!trip || !planDate(plan.date) || (plan.time && !planTime(plan.time))) { count.skipped++; continue; }
      await savePlan({ ...plan, id: crypto.randomUUID(), trip }, false); count.plans++;
    }
    for (const expense of local.expenses) {
      const trip = expense.trip ? tripIds.get(expense.trip) : undefined;
      if (!trip) { count.skipped++; continue; }
      await saveExpense({ ...expense, id: crypto.randomUUID(), trip, itemId: undefined }, false); count.expenses++;
    }
    for (const entry of local.info) {
      const trip = entry.trip ? tripIds.get(entry.trip) : undefined;
      if (!trip) { count.skipped++; continue; }
      await saveInfo({ ...entry, id: crypto.randomUUID(), trip, type: entry.type === '機票' ? '航班' : entry.type }, false); count.info++;
    }
    return count;
  }

  // ---------- welcome screen photo: one file in the user's own folder, no table needed ----------
  const welcomePath = `${userId}/welcome.jpg`;
  async function welcomePhoto(): Promise<string | null> {
    return (await sign(BUCKET.cover, [welcomePath])).get(welcomePath) || null;
  }
  async function setWelcomePhoto(dataUrl: string) {
    await removeFiles(BUCKET.cover, [welcomePath]);
    await upload(BUCKET.cover, welcomePath, dataUrl);
    return welcomePhoto();
  }
  async function clearWelcomePhoto() {
    const { error } = await db.storage.from(BUCKET.cover).remove([welcomePath]);
    if (error) throw new CloudError(`移除照片失敗：${error.message}`);
  }

  // ---------- sharing ----------
  function sharingError(error: { code?: string; message?: string }, action: string): never {
    if (error.code === 'PGRST202' || error.code === '42883' || error.code === 'PGRST205') throw new CloudError('共享功能還沒有在資料庫啟用。');
    throw new CloudError(`${action}失敗：${error.message || '請稍後再試'}`);
  }
  async function inviteLink(tripId: string, fresh = false) {
    const { data, error } = await db.rpc('create_trip_invite', { p_trip: tripId, p_fresh: fresh });
    if (error) sharingError(error, '建立邀請連結');
    return s(data);
  }
  async function previewInvite(token: string): Promise<InvitePreview | null> {
    const { data, error } = await db.rpc('trip_invite_preview', { p_token: token });
    if (error) sharingError(error, '讀取邀請');
    const r = ((data || []) as Row[])[0];
    return r ? { tripId: s(r.trip_id), name: s(r.trip_name), start: s(r.start_date), end: s(r.end_date), owner: s(r.owner_name), joined: Boolean(r.already_member) } : null;
  }
  async function acceptInvite(token: string) {
    const { data, error } = await db.rpc('accept_trip_invite', { p_token: token });
    if (error) sharingError(error, '加入旅行');
    return s(data);
  }
  /** 擁有者移除旅伴，或旅伴自己離開 */
  async function removeMember(tripId: string, memberId: string) {
    check(await db.from('trip_members').delete().eq('trip_id', tripId).eq('user_id', memberId), '移除旅伴');
  }

  return {
    inviteLink, previewInvite, acceptInvite, removeMember, welcomePhoto, setWelcomePhoto, clearWelcomePhoto,
    load, saveTrip, removeTrip, saveItem, toggleItem, removeItem, savePlan, removePlan, reorderPlans,
    saveExpense, removeExpense, saveInfo, removeInfo, savePlace, removePlace, savePreferences, importBackup,
  };
}
export type CloudRepository = ReturnType<typeof createCloudRepository>;
