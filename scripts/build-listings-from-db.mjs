/**
 * 資料自主階段 3a：從「自己的資料庫」組出店鋪清單（跟 listings.json 同樣的格式）。
 * 只讀資料庫公開函式 store_listing_rows()（白名單欄位，沒有底價、屋主、門牌、鑰匙）。
 * 這支現在「只比對、不切換」：輸出到指定路徑，不會動 src/data/listings.json。
 *
 * 用法：node scripts/build-listings-from-db.mjs <輸出檔路徑>
 */
import { writeFileSync } from 'node:fs';

const BASE = 'https://dlfleszjcfeickibjcee.supabase.co/rest/v1/rpc';
const KEY = 'sb_publishable_TFAFZE-d5n0ElisMATr9rw_ku8be1xT'; // 公開的 publishable key（後台網頁本來就公開帶著）

// 後台「店別」→ 官網門市代碼與店名（跟 sync-listings.mjs 的 STORES 同一組）
export const STORE_MAP = {
  '1號店': { shopCode: '0226776996', storeName: '鶯歌建國捷運加盟店' },
  '2號店': { shopCode: '0226772282', storeName: '鶯歌鳳鳴站前加盟店' },
  中路向陽公園店: { shopCode: '033366776', storeName: '中路向陽公園加盟店' }
};

// 後台沒有縣市欄位時，用「區」推縣市（只收我們做的區域；推不出來就留空，不猜）
const DISTRICT_CITY = {
  鶯歌區: '新北市', 三峽區: '新北市', 樹林區: '新北市', 板橋區: '新北市', 土城區: '新北市',
  桃園區: '桃園市', 八德區: '桃園市', 龜山區: '桃園市', 中壢區: '桃園市', 大溪區: '桃園市',
  平鎮區: '桃園市', 楊梅區: '桃園市', 蘆竹區: '桃園市', 龍潭區: '桃園市', 大園區: '桃園市',
  新屋區: '桃園市', 觀音區: '桃園市', 復興區: '桃園市',
  石碇區: '新北市', 新莊區: '新北市', 中和區: '新北市', 永和區: '新北市', 淡水區: '新北市',
  馬公市: '澎湖縣', 壽豐鄉: '花蓮縣', 金寧鄉: '金門縣',
  斗南鎮: '雲林縣', 草屯鎮: '南投縣', 西屯區: '台中市', 湖口鄉: '新竹縣', 竹東鎮: '新竹縣', 林口區: '新北市', 大同鄉: '宜蘭縣'
};

/** 路名只留到路段，不放門牌巷弄：後台「路」欄偶爾連門牌樓層巷弄一起填（例：國中街55號6樓、中山路329巷6弄），店鋪對外不能出現。
 *  土地的「路」欄是地段名（例：尖山堆段），原樣保留；其他取到第一個「路／街／道／段」為止。 */
function roadOnly(road, isLand) {
  if (!road) return '';
  const x = String(road).trim();
  if (isLand) return x.replace(/[\d０-９]+(?:[-－之][\d０-９]+)?\s*號.*$/, '').trim();
  const m = x.match(/^(.+?(?:[路街道][一二三四五六七八九十]+段|[路街道]|段))/);
  return (m ? m[1] : x.replace(/[\d０-９]+.*$/, '')).trim();
}

/** 後台型態寫法很多（「住宅 / 華廈」「電梯透天」「大樓」…），統一成官網的寫法，店鋪篩選才認得 */
function typeOf(t) {
  if (!t) return null;
  const x = String(t).replace(/^住宅\s*\/\s*/, '').trim();
  if (x.includes('透天')) return '透天厝';
  if (x.includes('公寓')) return '公寓';
  if (x.includes('華廈')) return '華廈';
  if (x.includes('大樓')) return '電梯大樓';
  return x;
}

/** 後台車位型式「坡道/平面」→ 官網寫法「坡道平面固定車位」（官網多數是固定車位；其他寫法原樣保留） */
function parkingOf(r) {
  const t = r.parking_type;
  if (t && /^[^/、]+[/、][^/、]+$/.test(t)) return t.replace(/[/、]/, '') + '固定車位';
  return t || r.parking || undefined;
}

const num = (v) => (v === null || v === undefined || v === '' ? null : Number(v));
const ping2 = (v) => {
  const n = num(v);
  return n && n > 0 ? `${n.toFixed(2)}坪` : null;
};
const round = (n, d) => (n === null ? null : Math.round(n * 10 ** d) / 10 ** d);

/** 後台樓層「1 ~ 4 / 4」→ 官網寫法「1~4／4樓」 */
function floorTextOf(s) {
  if (!s) return null;
  const m = String(s).match(/^\s*(地下\d+|B\d+|\d+)\s*(?:~\s*(\d+))?\s*\/\s*(\d+)\s*$/);
  if (!m) return null;
  const from = m[1];
  const to = m[2] && m[2] !== from ? `~${m[2]}` : '';
  return `${from}${to}／${m[3]}樓`;
}

/** 說明文字（官網特色）切成一段一段：後台把官網的換行存成空白，只能用編號（1. 2. ① ②）當分隔；沒編號的會是一整段 */
function featuresOf(desc) {
  if (!desc) return null;
  const parts = String(desc)
    .split(/\s+(?=(?:[①-⑩]|\d{1,2}[.、)）]))/)
    .map((x) => x.trim())
    .filter(Boolean);
  return parts.length ? parts : null;
}

/** 單價：只用後台存的官網單價文字（官網有的案件寫「單價請洽業務」，不能自己算）。目前資料庫幾乎是空的，等每日同步補。 */
function unitPriceOf(r) {
  return r.unit_price_text || undefined;
}

export function mapRow(r) {
  const shop = STORE_MAP[r.store] || null;
  const id = String(r.hid);
  const city = r.city || DISTRICT_CITY[r.district] || '';
  const address = [city, r.district || '', roadOnly(r.road, typeOf(r.type_text) === '土地' || r.category === '土地')].join('') || null;
  const rawLayout = r.layout || null;
  const lm = rawLayout && rawLayout.match(/^(\d+)房(?:\(室\))?(\d+)廳(\d+)衛$/);
  const roomM = lm && !(lm[1] === '0' && lm[2] === '0') ? lm : null;
  const layout = roomM ? `${lm[1]}房(室)${lm[2]}廳${lm[3]}衛` : null;
  const type = typeOf(r.type_text);
  const ageV = num(r.age_years);
  const age = r.age_unknown || !ageV ? null : round(ageV, 1);
  const bld = num(r.building_area);
  const land = num(r.land_area);
  const price = num(r.list_price);
  const orig = num(r.original_price);
  const detail = {
    title: r.name || undefined,
    features: featuresOf(r.description) || undefined,
    layout: layout || undefined,
    community: r.community || undefined,
    buildingPing: ping2(r.building_area) || undefined,
    mainPing: ping2(r.main_area) || undefined,
    sharedPing: ping2(r.common_area) || undefined,
    annexPing: ping2(r.attached_area) || undefined,
    landPing: ping2(r.land_area) || undefined,
    usage: r.registry_use || undefined,
    unitPrice: unitPriceOf(r),
    parking: parkingOf(r),
    annexNote: r.attached_note || undefined,
    floorText: floorTextOf(r.floor_text) || undefined,
    caseNo: r.site_case_no ? `YC${r.site_case_no}` : undefined,
    vrUrl: r.vr_url || undefined,
    introVideoId: r.intro_video_id || undefined,
    introVideoShorts: r.intro_video_shorts ? true : undefined
  };
  for (const k of Object.keys(detail)) if (detail[k] === undefined) delete detail[k];
  return {
    id,
    store: shop ? shop.shopCode : null,
    storeName: shop ? shop.storeName : null,
    caseNo: r.site_case_no ? `YC${r.site_case_no}` : null,
    name: r.name || null,
    address,
    type,
    age,
    rooms: roomM ? `${roomM[1]}房${roomM[2]}廳${roomM[3]}衛` : null,
    buildingPing: bld && bld > 0 ? round(bld, 2) : null,
    landPing: land && land > 0 ? round(land, 2) : null,
    price,
    originalPrice: orig,
    discountPercent: null,
    isNew: false,
    isHot: !!r.flag_hot,
    url: `https://buy.yungching.com.tw/house/${id}`,
    detailAt: r.official_detail_at ? String(r.official_detail_at).slice(0, 10) : null,
    photoCount: r.photo_count || 0,
    noAds: !!r.no_ads,
    detail
  };
}

export async function fetchRows() {
  const res = await fetch(`${BASE}/store_listing_rows`, {
    method: 'POST',
    headers: { apikey: KEY, Authorization: `Bearer ${KEY}`, 'Content-Type': 'application/json' },
    body: '{}'
  });
  if (!res.ok) throw new Error(`資料庫回應 ${res.status}`);
  const rows = await res.json();
  if (!Array.isArray(rows)) throw new Error('資料庫回傳格式不對');
  return rows;
}

if (process.argv[1] && process.argv[1].endsWith('build-listings-from-db.mjs')) {
  const out = process.argv[2];
  if (!out) throw new Error('請給輸出檔路徑');
  const rows = await fetchRows();
  const items = rows.map(mapRow);
  writeFileSync(out, JSON.stringify(items, null, 1));
  console.log(`從資料庫組出 ${items.length} 件 → ${out}`);
}
