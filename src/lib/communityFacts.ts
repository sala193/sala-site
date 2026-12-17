// 社區資料卡：資料來自後台資料庫公開函式 store_community_facts()，由 scripts/sync-appeal.mjs 每天抓進 community-facts.json。
// 只放有來源、可公開的欄位；沒有資料的欄位整列不顯示（不寫「資料待確認」，頁面才不會一堆空格）。
import facts from '../data/community-facts.json';

export type Facts = {
  district?: string;
  households?: number;
  age_years?: number;
  license_no?: string;
  address?: string;
  parking_total?: number;
  lat?: number;
  lng?: number;
  facilities?: string[];
  p?: Record<string, { v: string; est: boolean }>;
  onsale_ids: string[];
};

export const allFacts = facts as Record<string, Facts>;

/** 網址代號：社區名直接當網址（中文），名稱裡有斜線或空白的換成減號 */
export const slugOf = (name: string) => name.replace(/[\/\s]+/g, '-');

/** 資料太少的社區不做獨立頁面（只有名稱、沒內容的頁面對客人沒用）：戶數、屋齡、車位、建商／營造、樓高，至少有 3 項 */
export function isRich(f: Facts): boolean {
  let n = 0;
  if (f.households) n++;
  if (f.age_years != null) n++;
  if (f.parking_total) n++;
  if (f.p?.developer || f.p?.builder) n++;
  if (f.p?.floors_up) n++;
  return n >= 3;
}

const unclear = /591|永慶|樂屋|後台|待確認|推算：/;
/** 取 profile 的值：夾帶多來源或內部說明的不輸出 */
export function pv(f: Facts, key: string, cutParen = false): { v: string; est: boolean } | null {
  const o = f.p?.[key];
  if (!o?.v) return null;
  const v = (cutParen ? o.v.split('（')[0] : o.v).trim();
  if (!v || unclear.test(v)) return null;
  return { v, est: o.est };
}

export type Row = { label: string; value: string };

/** 資料卡的列：照客人看房的順序排；沒資料的不出現 */
export function rowsOf(f: Facts): Row[] {
  const rows: Row[] = [];
  const add = (label: string, value?: string | null) => value && rows.push({ label, value });
  add('區域', f.district);
  add('戶數', f.households ? `${f.households} 戶` : null);
  add('屋齡', f.age_years != null ? (f.age_years < 1 ? '不到 1 年' : `約 ${f.age_years} 年`) : null);
  add('建商', pv(f, 'developer')?.v);
  add('營造', pv(f, 'builder')?.v);
  add('建築師', pv(f, 'architect')?.v);
  const up = pv(f, 'floors_up')?.v;
  const down = pv(f, 'floors_down')?.v;
  add('樓層', up ? `地上 ${up}${down ? `、地下 ${down}` : ''}` : null);
  add('棟數', pv(f, 'buildings')?.v);
  add('基地面積', pv(f, 'base_area')?.v);
  add('電梯', pv(f, 'elevators')?.v ? `${pv(f, 'elevators')!.v} 部` : null);
  add('每層戶數', pv(f, 'per_floor')?.v);
  add('車位', f.parking_total ? `${f.parking_total} 個` : null);
  const pr = pv(f, 'public_ratio');
  add('公設比', pr ? `${pr.v}${pr.est ? '（推算，非謄本公告）' : ''}` : null);
  const mf = pv(f, 'mgmt_fee', true);
  add('管理費', mf ? `${mf.v}${mf.est ? '（依在售案件推算，非管委會公告）' : ''}` : null);
  add('使用執照', f.license_no);
  add('社區門牌', f.address);
  return rows;
}

/** 生活機能的列 */
export function lifeRowsOf(f: Facts): Row[] {
  const rows: Row[] = [];
  const add = (label: string, key: string) => {
    const v = pv(f, key)?.v;
    if (v) rows.push({ label, value: v });
  };
  add('國小學區', 'life_school');
  add('國中學區', 'life_school_junior');
  add('公園', 'life_park');
  add('市場', 'life_market');
  add('公車站', 'life_bus');
  return rows;
}

/** 一句話摘要，給網頁描述與頁首用；只用有資料的欄位 */
export function summaryOf(name: string, f: Facts): string {
  const parts = [
    f.district ? `位於${f.district}` : '',
    f.households ? `${f.households} 戶` : '',
    f.age_years != null ? (f.age_years < 1 ? '屋齡不到 1 年' : `屋齡約 ${f.age_years} 年`) : '',
    f.parking_total ? `${f.parking_total} 個車位` : '',
  ].filter(Boolean);
  return `${name}社區資料：${parts.join('、')}。目前在售案件、建商營造與生活機能一頁看完。`;
}

/** 莎拉開箱文的社區名（例：森睦）對應資料庫裡的社區名（例：森聯LIFE森睦）：名稱相同，或資料庫名稱包含它 */
export function factsKeyFor(name: string): string | undefined {
  if (allFacts[name]) return name;
  return Object.keys(allFacts).find((k) => k.includes(name));
}
