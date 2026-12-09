/**
 * 資料自主階段 3a：並行比對——店鋪現在用的 listings.json（官網抓的）vs 從資料庫組的清單。
 * 只讀、只印報告，不改任何檔。
 *
 * 用法：node scripts/compare-listings.mjs <listings.json> <db清單.json> [報告輸出.md]
 */
import { readFileSync, writeFileSync } from 'node:fs';

const [, , shopPath, dbPath, reportPath] = process.argv;
const shop = JSON.parse(readFileSync(shopPath, 'utf8'));
const db = JSON.parse(readFileSync(dbPath, 'utf8'));
const S = new Map(shop.map((x) => [x.id, x]));
const D = new Map(db.map((x) => [x.id, x]));

const only = (a, b) => [...a.keys()].filter((k) => !b.has(k));
const onlyShop = only(S, D);
const onlyDb = only(D, S);
const both = [...S.keys()].filter((k) => D.has(k));

const norm = (v) => (v === undefined || v === '' ? null : v);
const squash = (s) => String(s ?? '').replace(/\s+/g, '').replace(/[，,]/g, ',');

// 要比的欄位：[名稱, 取舊值, 取新值, 比較方式]
const eq = (a, b) => JSON.stringify(norm(a)) === JSON.stringify(norm(b));
// 坪數字串（例「32.96坪」）差 0.01 以內視為一致：官網與後台四捨五入位數不同
const pingEq = (a, b) => {
  if (norm(a) == null && norm(b) == null) return true;
  if (norm(a) == null || norm(b) == null) return false;
  const x = parseFloat(a), y = parseFloat(b);
  return Math.abs(x - y) < 0.0115;
};
const FIELDS = [
  ['店別代碼 store', (s) => s.store, (d) => d.store, eq],
  ['案號 caseNo', (s) => s.caseNo, (d) => d.caseNo, eq],
  ['案名 name（截斷的略過）', (s) => s.name, (d) => d.name, (a, b, s) => (/[…]|\.\.\.$/.test(a || '') ? true : eq(a, b))],
  ['地址 address', (s) => s.address, (d) => d.address, eq],
  ['型態 type', (s) => s.type, (d) => d.type, eq],
  ['屋齡 age', (s) => s.age, (d) => d.age, (a, b) => (a == null && b == null) || (a != null && b != null && Math.abs(a - b) < 0.11)],
  ['格局 rooms', (s) => s.rooms, (d) => d.rooms, eq],
  ['建坪 buildingPing', (s) => s.buildingPing, (d) => d.buildingPing, (a, b) => (a == null && b == null) || (a != null && b != null && Math.abs(a - b) < 0.011)],
  ['價格 price（萬）', (s) => s.price, (d) => d.price, eq],
  ['降價前原價 originalPrice', (s) => s.originalPrice, (d) => d.originalPrice, eq],
  ['詳情 案名 title', (s) => s.detail?.title, (d) => d.detail?.title, eq],
  ['詳情 格局 layout（官網「--房」視為空）', (s) => (/^--/.test(s.detail?.layout || '') ? null : s.detail?.layout), (d) => d.detail?.layout, eq],
  ['詳情 社區 community', (s) => s.detail?.community, (d) => d.detail?.community, eq],
  ['詳情 建坪 buildingPing', (s) => s.detail?.buildingPing, (d) => d.detail?.buildingPing, pingEq],
  ['詳情 主建物 mainPing', (s) => s.detail?.mainPing, (d) => d.detail?.mainPing, pingEq],
  ['詳情 共同使用 sharedPing', (s) => s.detail?.sharedPing, (d) => d.detail?.sharedPing, pingEq],
  ['詳情 附屬建物 annexPing', (s) => s.detail?.annexPing, (d) => d.detail?.annexPing, pingEq],
  ['詳情 土地 landPing', (s) => s.detail?.landPing, (d) => d.detail?.landPing, pingEq],
  ['詳情 用途 usage', (s) => s.detail?.usage, (d) => d.detail?.usage, eq],
  ['詳情 單價 unitPrice', (s) => s.detail?.unitPrice, (d) => d.detail?.unitPrice, eq],
  ['詳情 車位 parking', (s) => s.detail?.parking, (d) => d.detail?.parking, eq],
  ['詳情 附屬說明 annexNote', (s) => s.detail?.annexNote, (d) => d.detail?.annexNote, eq],
  ['詳情 樓層 floorText', (s) => s.detail?.floorText, (d) => d.detail?.floorText, eq],
  ['詳情 案號 caseNo', (s) => s.detail?.caseNo, (d) => d.detail?.caseNo, eq],
  ['詳情 VR vrUrl', (s) => s.detail?.vrUrl, (d) => d.detail?.vrUrl, eq],
  ['詳情 影片 introVideoId', (s) => s.detail?.introVideoId, (d) => d.detail?.introVideoId, eq],
  ['詳情 特色 features（整段去空白比）', (s) => (s.detail?.features || []).join(''), (d) => (d.detail?.features || []).join(''), (a, b) => squash(a) === squash(b)]
];

const lines = [];
const log = (t = '') => { lines.push(t); console.log(t); };

log(`# 店鋪清單並行比對（官網抓的 listings.json vs 資料庫）`);
log('');
log(`- 店鋪現用：${shop.length} 件；資料庫組出：${db.length} 件；兩邊都有：${both.length} 件`);
log(`- 只有店鋪有（資料庫沒有）：${onlyShop.length} 件`);
log(`- 只有資料庫有（店鋪沒有）：${onlyDb.length} 件`);
log('');
const nameOf = (m, k) => `${k}（${m.get(k)?.name || ''}）`;
if (onlyShop.length) {
  log('## 只有店鋪有');
  for (const k of onlyShop) log(`- ${nameOf(S, k)}`);
  log('');
}
if (onlyDb.length) {
  log('## 只有資料庫有');
  for (const k of onlyDb) log(`- ${nameOf(D, k)}${D.get(k).noAds ? '　【屋主不要網路廣告】' : ''}`);
  log('');
}

log('## 欄位比對（兩邊都有的 ' + both.length + ' 件）');
log('');
log('「資料庫補上」＝店鋪那邊是空的、資料庫有值（資料庫更齊）；「資料庫缺」＝店鋪有、資料庫空；「衝突」＝兩邊都有但不一樣。');
log('');
log('| 欄位 | 一致 | 資料庫補上 | 資料庫缺 | 衝突 | 一致率 |');
log('|---|---:|---:|---:|---:|---:|');
const details = [];
for (const [label, gs, gd, cmp] of FIELDS) {
  let ok = 0, fill = 0, miss = 0;
  const bad = [];
  for (const k of both) {
    const s = S.get(k), d = D.get(k);
    const a = gs(s), b = gd(d);
    if (cmp(a, b, s)) ok++;
    else if (norm(a) == null) fill++;
    else if (norm(b) == null) { miss++; bad.push([k, a, b]); }
    else bad.push([k, a, b]);
  }
  const conflict = bad.length - miss;
  const rate = ((ok / both.length) * 100).toFixed(1);
  log(`| ${label} | ${ok} | ${fill} | ${miss} | ${conflict} | ${rate}% |`);
  if (bad.length) details.push([label, bad]);
}
log('');
log('## 「資料庫缺」與「衝突」的例子（每個欄位最多 6 件）');
for (const [label, bad] of details) {
  log('');
  log(`### ${label}（共 ${bad.length} 件）`);
  for (const [k, a, b] of bad.slice(0, 6)) log(`- ${k}　店鋪：${JSON.stringify(a)?.slice(0, 90)}　→　資料庫：${JSON.stringify(b)?.slice(0, 90)}`);
}
if (reportPath) writeFileSync(reportPath, lines.join('\n') + '\n');
