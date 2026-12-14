/**
 * 資料自主階段 3b：店鋪清單改從「自己的資料庫」進貨（2026-12-14 莎拉說「做」）。
 *
 * 做法（方案一：只換進貨口，頁面程式不動）：
 *   1. 讀資料庫公開函式 store_listing_rows()（白名單欄位，沒有底價、屋主、門牌）。
 *   2. 屋主不要網路廣告（no_ads）的案件一律不進店鋪。
 *   3. 三道保險：
 *      ① 資料庫連不上或回傳 0 件 → 直接失敗，店鋪沿用昨天的清單。
 *      ② 件數少於 100 → 失敗。
 *      ③ 比昨天少超過 15 件 → 失敗並提示（避免資料庫半殘時店鋪大量消失）。
 *      要硬跑可用 SYNC_FORCE=1（手動）。
 *   4. 寫入 src/data/listings.json；archive.json 照舊：這次不在清單的案件封存、回來的移除。
 *
 * 用法：node scripts/sync-listings-from-db.mjs
 */
import { readFileSync, writeFileSync, existsSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { fetchRows, mapRow } from './build-listings-from-db.mjs';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.join(__dirname, '..');
const LISTINGS = path.join(ROOT, 'src', 'data', 'listings.json');
const ARCHIVE = path.join(ROOT, 'src', 'data', 'archive.json');

const MAX_DROP = 15;
const MIN_COUNT = 100;

function readJson(p, fallback) {
  try {
    return JSON.parse(readFileSync(p, 'utf8'));
  } catch {
    return fallback;
  }
}

const previous = readJson(LISTINGS, []);
const prevCount = Array.isArray(previous) ? previous.length : 0;

let rows;
try {
  rows = await fetchRows();
} catch (e) {
  console.error(`資料庫讀不到（${e.message}）→ 這次不更新，店鋪沿用昨天`);
  process.exit(1);
}

const items = rows.filter((r) => !r.no_ads).map(mapRow);
const noAdsSkipped = rows.length - items.length;
console.log(`資料庫回傳 ${rows.length} 件；屋主不要廣告 ${noAdsSkipped} 件不進店鋪；清單 ${items.length} 件（昨天 ${prevCount} 件）`);

if (items.length < MIN_COUNT) {
  console.error(`清單只有 ${items.length} 件（少於 ${MIN_COUNT}）→ 這次不更新`);
  process.exit(1);
}
if (prevCount > 0 && items.length < prevCount - MAX_DROP && process.env.SYNC_FORCE !== '1') {
  console.error(
    `清單 ${items.length} 件，比昨天 ${prevCount} 件少超過 ${MAX_DROP} 件 → 這次不更新。` +
      '（確認資料庫沒問題要硬跑，設 SYNC_FORCE=1）'
  );
  process.exit(1);
}

writeFileSync(LISTINGS, JSON.stringify(items, null, 2), 'utf8');
console.log(`已寫入 ${items.length} 件到 ${LISTINGS}`);

// 銷售頁存檔：跟舊機器人同一套規則（不在新清單的封存、回來的移除）
try {
  const archive = readJson(ARCHIVE, {});
  const nowIds = new Set(items.map((x) => x.id));
  const today = new Date().toISOString().slice(0, 10);
  for (const item of previous) {
    if (!nowIds.has(item.id) && !archive[item.id]) archive[item.id] = { ...item, archivedAt: today };
  }
  for (const id of Object.keys(archive)) if (nowIds.has(id)) delete archive[id];
  writeFileSync(ARCHIVE, JSON.stringify(archive, null, 1) + '\n', 'utf8');
  console.log(`銷售頁存檔：共 ${Object.keys(archive).length} 件`);
} catch (e) {
  console.warn('更新銷售頁存檔失敗（不影響清單）：', e.message);
}
