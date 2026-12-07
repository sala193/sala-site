// 蔡莎拉專屬店鋪：共用設定與小工具（單案頁 /p/<id> 與店鋪 /cases 共用）
import listings from '../data/listings.json';
import manifest from '../data/photo-manifest.json';
import manifestSb from '../data/photo-manifest-sb.json';
import overrides from '../data/overrides.json';
import archive from '../data/archive.json';
import archiveStatus from '../data/archive-status.json';
import sold from '../data/sold.json';
import hidden from '../data/hidden.json';
import coverIdx from '../data/cover-idx.json';
import coverManual from '../data/cover-manual.json';
import { cleanTitle } from './notes';

export { AGENT } from './agent';

// 圖庫（Cloudflare R2）公開網址；每件照片路徑 cases/yc<官網id>/NN.webp
export const PHOTO_BASE = 'https://pub-61c50068c9924c239dfb2d0e0ec9bbd2.r2.dev/cases';

// 新案件的照片備份存在 Supabase Storage（每天早上雲端自動補），路徑 yc<官網id>/NN.jpg
export const SB_PHOTO_BASE = 'https://dlfleszjcfeickibjcee.supabase.co/storage/v1/object/public/case-photos';

type Item = (typeof listings)[number] & { detail?: Record<string, any> };

// 屋主不要任何網路銷售廣告的案件（莎拉 2026-10-14）：店鋪清單、單案頁、存檔頁、最近成交、類似的房子都不放；只留後台
export const hiddenIds = new Set(Object.keys(hidden as Record<string, string>));

/** 照片優先序（目前實作第 3 層：圖庫的官網備份；沒有備份就直接用官網網址） */
export function photosOf(item: Item): string[] {
  return coverFirst(item.id, rawPhotosOf(item));
}

/** 封面避開格局圖：scripts/pick-covers.py 每天算出「第一張不是格局圖」是第幾張，把那張排到最前面，其餘順序不變 */
function coverFirst(id: string, list: string[]): string[] {
  // 莎拉在後台相簿自己選的首圖優先；沒選才用自動跳過格局圖的結果
  const k = (coverManual as Record<string, number>)[id] || (coverIdx as Record<string, number>)[id] || 0;
  if (k > 0 && k < list.length) return [list[k], ...list.slice(0, k), ...list.slice(k + 1)];
  return list;
}

function rawPhotosOf(item: Item): string[] {
  const n = (manifest as Record<string, number>)[item.id] || 0;
  if (n > 0) return Array.from({ length: n }, (_, i) => `${PHOTO_BASE}/yc${item.id}/${String(i + 1).padStart(2, '0')}.webp`);
  const m = (manifestSb as Record<string, number>)[item.id] || 0;
  if (m > 0) return Array.from({ length: m }, (_, i) => `${SB_PHOTO_BASE}/yc${item.id}/${String(i + 1).padStart(2, '0')}.jpg`);
  return item.images?.length ? item.images : item.image ? [item.image] : [];
}

/** 銷售頁存檔：官網已撤下、但我們留著凍結內容的案件（只給莎拉手動分享，不進店鋪清單、不進搜尋引擎） */
export function archivedCases(): Item[] {
  const live = new Set((listings as Item[]).map((it) => it.id));
  const out = new Map<string, Item>();
  for (const it of Object.values(archive as Record<string, Item>)) if (!live.has(it.id)) out.set(it.id, it);
  // 後台標了「已成交」（莎拉寫了成交價＝已簽約進代書）：官網還沒撤下也不用等，直接當存檔頁、不進店鋪清單
  for (const it of listings as Item[]) if (closedIds.has(it.id) && !out.has(it.id)) out.set(it.id, it);
  return [...out.values()].filter((it) => !hiddenIds.has(it.id));
}

/** 存檔頁寫「已成交」還是「已下架」：只有後台標「已成交」才寫已成交（每天同步，頁面上也會即時再查一次） */
export function archiveLabel(id: string): '已成交' | '已下架' {
  return (archiveStatus as Record<string, string>)[id] === '已成交' ? '已成交' : '已下架';
}

// 後台狀態是「已成交」的官網案號（每天同步 archive-status.json）
export const closedIds = new Set(Object.entries(archiveStatus as Record<string, string>).filter(([, s]) => s === '已成交').map(([id]) => id));

/** 最近成交：近 6 個月、最多 20 件，鳳鳴重劃區排前面，其他區只放透天或開價 1,500 萬以上（每週一同步 sold.json，已排好順序；找不到官網資料的略過） */
export function soldCases(): Item[] {
  const ids: string[] = Array.isArray(sold) ? (sold as string[]) : [];
  const pool = new Map<string, Item>();
  for (const it of archivedCases()) pool.set(it.id, it);
  return ids.map((id) => pool.get(id)).filter((it): it is Item => !!it);
}

/** 全部案件（同一個官網 id 只留一筆；後台已成交的不放進店鋪清單） */
export function allCases(): Item[] {
  const byId = new Map<string, Item>();
  for (const it of listings as Item[]) if (!byId.has(it.id) && !closedIds.has(it.id) && !hiddenIds.has(it.id)) byId.set(it.id, it);
  return [...byId.values()];
}

/** 區域：從地址取「○○區」 */
export function districtOf(item: Item): string {
  return item.address?.match(/[市縣](.{1,3}?[區鄉鎮市])/)?.[1] ?? '其他';
}

/** 粗分類，給店鋪篩選用 */
export function kindOf(item: Item): '住宅' | '透天' | '店面辦公' | '廠房' | '土地' {
  const t = item.type || '';
  if (t.includes('土地')) return '土地';
  if (t.includes('廠房')) return '廠房';
  if (t.includes('店面') || t.includes('辦公')) return '店面辦公';
  if (t.includes('透天')) return '透天';
  return '住宅';
}

export function priceText(p?: number | null): string {
  if (!p) return '價格洽詢';
  return p >= 10000 ? `${String(Number((p / 10000).toFixed(4)))} 億` : `${p.toLocaleString('en-US')} 萬`;
}

/** 路段：去掉「縣市＋區」，只留路名（地址本來就只到路段，不放門牌） */
export function roadOf(item: Item): string {
  return (item.address || '').replace(/^[^市縣]*[市縣][^區鄉鎮市]{1,3}[區鄉鎮市]/, '');
}

/** 對外顯示的案名：個別案件有莎拉親自改的（overrides.json）就用她的；否則用官網完整案名，並洗掉浮誇詞與符號 */
export function titleOf(item: Item): string {
  const o = (overrides as Record<string, { title?: string }>)[item.id]?.title;
  if (o) return o;
  const full = item.detail?.title as string | undefined;
  const n = item.name || '';
  const raw = /[…]|\.\.\.$/.test(n) && full ? full : n || full || '待售物件';
  return cleanTitle(raw);
}

/** 價格拆成大字數字與單位，例如 1598 → ['1,598','萬']，11190 → ['1.119','億'] */
export function priceParts(p?: number | null): [string, string] {
  if (!p) return ['價格洽詢', ''];
  return p >= 10000
    ? [String(Number((p / 10000).toFixed(4))), '億']
    : [p.toLocaleString('en-US'), '萬'];
}

/** 特色文字前面的項目符號（⭕●★1. 等）拿掉，版面統一用打勾圖示 */
export function cleanFeature(line: string): string {
  return line.replace(/^[\s⭕●○◎★☆■□◆◇▲△✔✅✓•・\-–—]+/, '').replace(/^\d+[.、)）]\s*/, '').trim();
}

/** 案號顯示：YC1913920 → 1913920 */
export function caseNoShort(no?: string | null): string {
  return (no || '').replace(/^YC/i, '');
}
