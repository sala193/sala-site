// 從 Supabase 的公開函式抓兩份資料，存進 src/data：
//  ‧ appeal.json：莎拉在後台勾的特色亮點（官網案號 → 詞）
//  ‧ copy.json：定稿的「物件特色」一句話（官網案號 → 三個版本＋預設用哪一個）
//  ‧ community-stats.json：各社區目前在售件數（社區文章自動更新用）
//  ‧ community-facts.json：各社區可公開的基本資料與在售永慶編號（社區資料卡頁用，2026-12-17 新增）
//  ‧ notes.json：定稿的「莎拉筆記・必看重點」（官網案號 → 重點卡 [{title, text}]）
// 兩個函式都只回傳公開要用的內容，沒有任何私人資料。抓不到就保留舊檔，不讓官網壞掉。
import { writeFileSync, readFileSync, existsSync } from 'node:fs';

const BASE = 'https://dlfleszjcfeickibjcee.supabase.co/rest/v1/rpc';
const KEY = 'sb_publishable_TFAFZE-d5n0ElisMATr9rw_ku8be1xT'; // 公開的 publishable key（後台網頁本來就公開帶著）

async function grab(fn, file, label) {
  const out = new URL(`../src/data/${file}`, import.meta.url);
  try {
    const res = await fetch(`${BASE}/${fn}`, { method: 'POST', headers: { apikey: KEY, Authorization: `Bearer ${KEY}`, 'Content-Type': 'application/json' }, body: '{}' });
    if (!res.ok) throw new Error(`${res.status} ${await res.text()}`);
    const data = await res.json();
    writeFileSync(out, JSON.stringify(data, null, 1) + '\n');
    console.log(`${label}：${Object.keys(data).length} 間`);
  } catch (e) {
    console.warn(`抓不到${label}，保留舊檔：`, e.message);
    if (!existsSync(out)) writeFileSync(out, '{}\n');
  }
}

await grab('store_appeal_features', 'appeal.json', '特色亮點');
await grab('store_copy_all', 'copy.json', '定稿物件特色');
await grab('store_notes_all', 'notes.json', '定稿莎拉筆記');
await grab('store_photo_manifest', 'photo-manifest-sb.json', '雲端新增的照片備份');
await grab('store_archive_status', 'archive-status.json', '銷售頁存檔狀態');
// 最近成交：每週一（台灣時間）才更新一次，其他天保留上週的名單（2026-12-07 莎拉決定）。
// 規則在資料庫函式 store_recent_sold()：鳳鳴重劃區優先，其他區只放透天或開價 1,500 萬以上，近 6 個月、最多 20 件。
// 手動要立刻更新時：SOLD_FORCE=1 node scripts/sync-appeal.mjs；檔案不存在或是空的也會補抓。
const taiwanWeekday = new Date(Date.now() + 8 * 3600 * 1000).getUTCDay(); // 台灣時間的星期（1＝星期一）
const soldFile = new URL('../src/data/sold.json', import.meta.url);
const soldMissing = !existsSync(soldFile) || readFileSync(soldFile, 'utf8').trim().length < 3;
if (process.env.SOLD_FORCE === '1' || taiwanWeekday === 1 || soldMissing) {
  await grab('store_recent_sold', 'sold.json', '最近成交（鳳鳴優先、近 6 個月、最多 20 件）');
} else {
  console.log('最近成交：今天不是星期一，沿用上週名單');
}
await grab('store_cover_manual', 'cover-manual.json', '莎拉自選首圖');
await grab('store_community_stats', 'community-stats.json', '社區目前在售件數');
await grab('store_community_facts', 'community-facts.json', '社區資料卡（可公開基本資料＋在售編號）');
