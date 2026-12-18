import Data from '../data/tripin-data.cjs';

// TRIPIN data shapes, extended with the cloud-only fields the Supabase schema adds.
export type TripMember = { userId: string; name: string; role: 'owner' | 'editor'; me: boolean };
/** role：我在這趟旅行的身分（owner 建立者、editor 受邀的旅伴）；members：共享後的成員名單 */
export type Trip = Data.Trip & { currency?: string; role?: 'owner' | 'editor'; members?: TripMember[] };
export type InvitePreview = { tripId: string; name: string; start: string; end: string; owner: string; joined: boolean };
export type Item = Data.Item & {
  /** collection = saved_collections (收藏庫); shopping = shopping_items (某趟旅行的購物清單) */
  origin?: 'collection' | 'shopping';
  /** GPS 分店（一件商品可對應多家） */
  placeIds?: string[];
};
export type Plan = Data.Plan & { address?: string; transport?: string; sort?: number };
export type Expense = Data.Expense & { category?: string; itemId?: string };
export type Info = Data.Info;
export type ShoppingPlace = Data.ShoppingPlace & { address?: string };
export type LocalData = {
  trips: Trip[];
  items: Item[];
  plans: Plan[];
  expenses: Expense[];
  info: Info[];
  shoppingPlaces: ShoppingPlace[];
  shoppingReminderRadius: number;
  reminderEnabled: boolean;
};
export { Data };
