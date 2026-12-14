/**
 * 對照期用：官網抓的清單 vs 資料庫組的清單，寫一頁小報告（src/data/sync-report.json）。
 * 只記件數與兩邊差哪些案件，不記整份清單，檔案很小，每天跟著清單一起提交。
 *
 * 用法：node scripts/sync-report.mjs <.sync-debug/listings-official.json> <src/data/listings.json> <src/data/sync-report.json>
 */
import { readFileSync, writeFileSync } from 'node:fs';

const [, , officialPath, dbPath, outPath] = process.argv;
if (!outPath) throw new Error('請給輸出檔路徑');

function readJson(p) {
  try {
    return JSON.parse(readFileSync(p, 'utf8'));
  } catch {
    return null;
  }
}

const official = readJson(officialPath);
const db = readJson(dbPath);
if (!Array.isArray(db)) throw new Error(`資料庫清單讀不到：${dbPath}`);

const O = new Map((official || []).map((x) => [x.id, x]));
const D = new Map(db.map((x) => [x.id, x]));
const onlyOfficial = [...O.keys()].filter((k) => !D.has(k));
const onlyDb = [...D.keys()].filter((k) => !O.has(k));

const report = {
  at: new Date().toISOString(),
  officialCount: official ? official.length : null,
  dbCount: db.length,
  bothCount: [...O.keys()].filter((k) => D.has(k)).length,
  onlyOfficial: onlyOfficial.map((id) => ({ id, name: O.get(id)?.name || null })),
  onlyDb: onlyDb.map((id) => ({ id, name: D.get(id)?.name || null, noAds: !!D.get(id)?.noAds })),
  note: '對照期：店鋪用資料庫清單；官網清單只做對照，不進店鋪。'
};
writeFileSync(outPath, JSON.stringify(report, null, 1) + '\n', 'utf8');
console.log(
  `對照報告：官網 ${report.officialCount ?? '抓取失敗'} 件、資料庫 ${report.dbCount} 件、` +
    `只有官網 ${report.onlyOfficial.length} 件、只有資料庫 ${report.onlyDb.length} 件`
);
