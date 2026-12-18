import type { Info } from './types';

/** 航班資料存在旅行資訊的內容欄位，以 "flight:" 開頭的 JSON；舊的純文字內容照常顯示 */
export type Flight = {
  no: string; date: string; from: string; to: string; dep: string; arr: string;
  terminal: string; booking: string; seat: string;
};
export const EMPTY_FLIGHT: Flight = { no: '', date: '', from: '', to: '', dep: '', arr: '', terminal: '', booking: '', seat: '' };
const PREFIX = 'flight:';

export function readFlight(info?: Pick<Info, 'value'> | null): Flight | null {
  const value = info?.value || '';
  if (!value.startsWith(PREFIX)) return null;
  try {
    const parsed = JSON.parse(value.slice(PREFIX.length)) as Partial<Flight>;
    const out = { ...EMPTY_FLIGHT };
    for (const key of Object.keys(EMPTY_FLIGHT) as (keyof Flight)[]) out[key] = typeof parsed[key] === 'string' ? parsed[key]!.slice(0, 120) : '';
    return out;
  } catch {
    return null;
  }
}

export function writeFlight(flight: Flight) {
  const clean = Object.fromEntries(Object.entries(flight).map(([k, v]) => [k, String(v || '').trim()]).filter(([, v]) => v));
  return PREFIX + JSON.stringify(clean);
}

/** 機場欄位常寫成「TPE 桃園」：分成代碼與名稱 */
export function airport(text: string) {
  const m = text.trim().match(/^([A-Za-z]{3})\b\s*(.*)$/);
  return m ? { code: m[1].toUpperCase(), name: m[2] } : { code: '', name: text.trim() };
}

/** 一行摘要（總覽、全部旅行清單用）：CI110 · 5/16 08:30 TPE → FUK 11:40 */
export function flightSummary(f: Flight, title = '') {
  const from = airport(f.from), to = airport(f.to);
  const date = f.date ? `${Number(f.date.slice(5, 7))}/${Number(f.date.slice(8, 10))} ` : '';
  const route = [from.code || from.name, to.code || to.name].filter(Boolean).join(' → ');
  const routeInTitle = Boolean(title && (from.code || from.name) && title.includes(from.code || from.name));
  const when = `${date}${f.dep}${f.arr ? ` → ${f.arr}` : ''}`.trim();
  return [title.includes(f.no) ? '' : f.no, routeInTitle ? '' : route, when].filter(Boolean).join(' · ');
}

/** 一行文字；給了標題就不重複標題裡已有的航班號碼與航線 */
export function infoText(info: Info, title = '') {
  const flight = readFlight(info);
  return flight ? flightSummary(flight, title) : info.value || '';
}
