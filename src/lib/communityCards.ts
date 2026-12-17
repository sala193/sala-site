// 社區卡片需要的整理：封面照、在售件數、開價範圍。全部來自官網店鋪清單（listings.json）與社區資料，不編數字。
import listings from '../data/listings.json';
import { photosOf } from './store';
import type { Facts } from './communityFacts';
import covers from '../data/community-covers.json';

// 大樓外觀照（莎拉 2026-12-17：封面優先用大樓外觀照）：community-covers.json 填「社區名 → 圖片路徑」，有填就優先；沒填才退回第一件在售案件的照片。
// 官網沒有照片的分類標記，沒辦法自動分辨外觀與室內，所以外觀照要人放進社區資料夾、再由金山登記到這份檔案。
const exteriorOf = (name?: string): string => (name && (covers as Record<string, string>)[name]) || '';

const byId = new Map((listings as any[]).map((i) => [String(i.id), i]));

export const fmtPrice = (p: number) =>
  p >= 10000 ? `${Number((p / 10000).toFixed(2))} 億` : `${p.toLocaleString('en-US')} 萬`;

export type CardInfo = {
  items: any[]; // 目前在官網店鋪上的在售案件
  cover: string; // 第一件在售案件的封面照；沒有就空字串
  priceRange: string; // 例：1,688 萬～1,788 萬；沒有在售就空字串
};

export function cardInfoOf(f: Facts | undefined, name?: string): CardInfo {
  const items = (f?.onsale_ids ?? []).map((id) => byId.get(String(id))).filter(Boolean) as any[];
  const prices = items.map((i) => i.price).filter((p) => typeof p === 'number' && p > 0).sort((a, b) => a - b);
  const priceRange = prices.length
    ? prices[0] === prices[prices.length - 1]
      ? fmtPrice(prices[0])
      : `${fmtPrice(prices[0])}～${fmtPrice(prices[prices.length - 1])}`
    : '';
  const cover = exteriorOf(name) || (items.length ? photosOf(items[0])[0] || '' : '');
  return { items, cover, priceRange };
}

/** 卡片上的小字：戶數｜屋齡｜車位，沒有的不寫 */
export function metaLine(f: Facts | undefined): string {
  if (!f) return '';
  return [
    f.households ? `${f.households} 戶` : '',
    f.age_years != null ? (f.age_years < 1 ? '屋齡不到 1 年' : `屋齡約 ${f.age_years} 年`) : '',
    f.parking_total ? `${f.parking_total} 車位` : '',
  ]
    .filter(Boolean)
    .join('｜');
}
