/** 日期一律顯示成 2027/05/16；同一年的回程只寫月日：2027/05/16 – 05/21 */
export const slash = (d?: string) => (d ? d.replaceAll('-', '/') : '');
export function dateRange(start?: string, end?: string, empty = '日期未定') {
  if (!start && !end) return empty;
  if (!end) return slash(start);
  if (!start) return `– ${slash(end)}`;
  return `${slash(start)} – ${start.slice(0, 4) === end.slice(0, 4) ? slash(end.slice(5)) : slash(end)}`;
}
