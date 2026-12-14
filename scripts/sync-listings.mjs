import { readFileSync } from 'node:fs';
/**
 * sync-listings.mjs
 * ------------------------------------------------------------
 * 抓取「永慶房仲網」門市公開物件列表頁(shop.yungching.com.tw),
 * 解析出物件基本資料,寫成 src/data/listings.json
 * 給 find.astro (待售物件頁面)在建置時讀取顯示。
 *
 * 用法: node scripts/sync-listings.mjs
 * 不需要額外安裝套件(只用 Node 18+ 內建的 fetch)。
 *
 * 支援同時抓多間門市(目前是鶯歌建國捷運店 + 鳳鳴站前店),
 * 每筆物件會標上 store / storeName,方便在頁面上分辨或篩選。
 *
 * 每筆物件除了列表頁的基本資料外,還會另外抓一次該物件的詳情頁,
 * 取得完整相簿(images 陣列),不是只有列表頁那張縮圖。
 *
 * 注意:這支程式解析的是門市「公開」列表頁,任何人不用登入都看得到,
 * 跟樂屋網後台「複製外網物件」功能做的事情一樣 —— 都是從永慶官網公開頁面取資料。
 * 沒有使用任何帳號密碼,也沒有連進後台系統。
 *
 * 每天整批重新抓取、整批覆蓋輸出檔案,所以官網上下架的物件隔天就會自動從
 * 網站消失,新上架的也會自動出現,不用另外寫上架/下架邏輯。
 *
 * 如果永慶官網改版導致抓不到資料或欄位跑掉,把 debug 資料夾裡存的原始頁面
 * 貼給 Claude 就能幫忙重新調整解析規則。
 * ------------------------------------------------------------
 */

import { writeFile, mkdir } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import { parseDetail } from './parse-detail.mjs';
import { parseNewCards } from './parse-cards-new.mjs';
import { youtubeIdFrom } from './youtube-id.mjs';
import { carryOverTransfers, normalizeTransfers, pickTransferItems } from './transfers.mjs';

const __dirname = path.dirname(fileURLToPath(import.meta.url));

// 要同步的門市清單:shopCode 是永慶房仲網門市網址代碼(通常等於電話號碼)
const STORES = [
  { shopCode: '0226776996', storeName: '鶯歌建國捷運加盟店' },
  { shopCode: '0226772282', storeName: '鶯歌鳳鳴站前加盟店' },
  // 2026-11-06 莎拉決定加入：案件搬回中路向陽公園店後，店鋪也要看得到（跟後台官網比對同一組店）
  { shopCode: '033366776', storeName: '中路向陽公園加盟店' }
];

// 2026-12-14 資料自主切換：可用 SYNC_OUTPUT 指定輸出檔（對照期寫到 .sync-debug，不進店鋪）
const OUTPUT_PATH = process.env.SYNC_OUTPUT
  ? path.resolve(process.env.SYNC_OUTPUT)
  : path.join(__dirname, '..', 'src', 'data', 'listings.json');
const DEBUG_DIR = path.join(__dirname, '..', '.sync-debug');

async function fetchPage(shopCode, pageNum) {
  const base = `https://shop.yungching.com.tw/${shopCode}/list`;
  const url = pageNum <= 1 ? base : `${base}?pg=${pageNum}`;
  const res = await fetch(url, {
    headers: {
      'User-Agent':
        'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0 Safari/537.36'
    }
  });
  if (!res.ok) {
    throw new Error(`抓取失敗 ${url} -> HTTP ${res.status}`);
  }
  return res.text();
}

function stripTags(html) {
  return html
    .replace(/<script[\s\S]*?<\/script>/gi, ' ')
    .replace(/<style[\s\S]*?<\/style>/gi, ' ')
    .replace(/<[^>]+>/g, ' ')
    .replace(/&amp;/g, '&')
    .replace(/&nbsp;/g, ' ')
    .replace(/&middot;/g, '‧')
    .replace(/&quot;/g, '"')
    .replace(/&#39;|&apos;/g, "'")
    .replace(/&lsquo;|&rsquo;/g, "'")
    .replace(/&ldquo;|&rdquo;/g, '"')
    .replace(/\s+/g, ' ')
    .trim();
}

async function fetchDetail(id) {
  const url = `https://buy.yungching.com.tw/house/${id}`;
  const res = await fetch(url, {
    headers: {
      'User-Agent':
        'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0 Safari/537.36'
    }
  });
  if (!res.ok) {
    throw new Error(`抓取詳情頁失敗 ${url} -> HTTP ${res.status}`);
  }
  const html = await res.text();

  // 詳情頁相簿的每張圖都在 block_name="buy_buydetail_photos" 的區塊裡,
  // 用這個標記精準鎖定「這個物件自己的照片」,避免抓到頁面下方推薦的其他物件圖片。
  const re = /block_name="buy_buydetail_photos"[\s\S]{0,400}?src="([^"]+)"/g;
  const seenKeys = new Set();
  const images = [];
  let m;
  while ((m = re.exec(html))) {
    let src = m[1].replace(/&amp;/g, '&');
    if (src.startsWith('//')) src = `https:${src}`;
    const key = src.match(/key=([^&]+)/)?.[1] ?? src;
    if (seenKeys.has(key)) continue;
    seenKeys.add(key);
    images.push(src);
  }
  const detail = parseDetail(html);
  // 720° VR 環景與專人導覽影片：官網公開介接（不用登入、不加密），見 fetchMedia
  applyMedia(detail, await fetchMedia(id), true);
  return { images, detail };
}

const API_UA =
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0 Safari/537.36';

// 720° VR 環景（house/vr）與專人導覽影片（house/introvideo）：都是官網公開的介接，不用登入、不加密。
// 獨立成函式，因為詳情頁偶爾會被官網擋（例如從 GitHub 機房連線會 HTTP 403），但這兩個介接仍可能抓得到。
// 回傳 { vr, video }：undefined＝連不上（沿用舊值）、null＝官網沒有、有值＝官網有。
// 影片只存 11 碼代碼（網址由頁面自己組，不信任外來字串）。
async function fetchMedia(id) {
  const base = 'https://buy.yungching.com.tw/api/v2/house';
  const out = { vr: undefined, video: undefined };
  try {
    const r = await fetch(`${base}/vr?id=${id}`, { headers: { 'User-Agent': API_UA } });
    if (r.ok) {
      const url = (await r.json())?.data?.stageInfo?.iStagingUrl;
      out.vr = url && /^https:\/\//.test(url) ? url : null;
    }
  } catch {
    /* VR 抓不到就維持原樣，不影響其他資料 */
  }
  try {
    const r = await fetch(`${base}/introvideo?id=${id}`, { headers: { 'User-Agent': API_UA } });
    if (r.ok) {
      const raw = (await r.json())?.data?.stageInfo?.introVideo;
      const vid = youtubeIdFrom(raw);
      out.video = vid ? { id: vid, shorts: /youtube\.com\/shorts\//.test(String(raw)) } : null;
    }
  } catch {
    /* 影片抓不到就維持原樣，不影響其他資料 */
  }
  return out;
}

// 把 fetchMedia 的結果寫進詳情。fresh＝詳情是剛從頁面解析出來的（只補不刪，維持原本 VR 行為）；
// 否則是沿用舊資料，官網確定沒有了（null）就一併移除。連不上（undefined）一律不動。
function applyMedia(detail, media, fresh) {
  if (!detail || !media) return;
  if (media.vr) detail.vrUrl = media.vr;
  else if (media.vr === null && !fresh) delete detail.vrUrl;
  if (media.video) {
    detail.introVideoId = media.video.id;
    if (media.video.shorts) detail.introVideoShorts = true;
    else delete detail.introVideoShorts;
  } else if (media.video === null) {
    delete detail.introVideoId;
    delete detail.introVideoShorts;
  }
}

function extractMaxPage(html) {
  const nums = [...html.matchAll(/[?&]pg=(\d+)/g)].map((m) => parseInt(m[1], 10));
  return nums.length ? Math.max(...nums) : 1;
}

const TYPE_KEYWORDS = [
  '電梯大樓',
  '電梯華廈',
  '華廈',
  '透天厝',
  '公寓',
  '辦公',
  '廠房',
  '店面',
  '土地',
  '其他'
];

// 全台 22 縣市(含新舊字寫法 台/臺),避免外縣市土地物件因為找不到前綴
// 而讓案名跟地址黏在一起、address 欄位變成 null。
const CITY_PREFIXES = [
  '新北市',
  '台北市',
  '臺北市',
  '桃園市',
  '台中市',
  '臺中市',
  '台南市',
  '臺南市',
  '高雄市',
  '基隆市',
  '新竹市',
  '新竹縣',
  '苗栗縣',
  '彰化縣',
  '南投縣',
  '雲林縣',
  '嘉義市',
  '嘉義縣',
  '屏東縣',
  '宜蘭縣',
  '花蓮縣',
  '台東縣',
  '臺東縣',
  '澎湖縣',
  '金門縣',
  '連江縣'
];

function extractImage(block) {
  const m = block.match(/<img[^>]+src="([^"]+)"/);
  if (!m) return null;
  let src = m[1].replace(/&amp;/g, '&');
  if (src.startsWith('//')) src = `https:${src}`;
  // 官網圖片是縮圖代理服務,預設寬度只有 240px,卡片/詳情頁用起來太模糊,
  // 把 width 參數加大到 640(測試過這個代理服務支援任意寬度,一樣回 200)。
  return src.replace(/([?&])width=\d+/, '$1width=640');
}

function parseBlock(id, block, store) {
  const text = stripTags(block);
  const image = extractImage(block);

  const caseNoMatch = text.match(/YC\d{6,9}/);
  const priceMatches = [...text.matchAll(/([\d,]{3,})\s*萬/g)].map((m) =>
    parseInt(m[1].replace(/,/g, ''), 10)
  );
  const price = priceMatches.length ? priceMatches[priceMatches.length - 1] : null;
  const originalPrice =
    priceMatches.length > 1 && priceMatches[0] !== price ? priceMatches[0] : null;

  const roomMatch = text.match(/(\d+)房\(室\)(\d+)廳(\d+)衛/);
  const buildingPingMatch = text.match(/建物\s*([\d.]+)\s*坪/);
  const landPingMatch = text.match(/土地\s*([\d.]+)\s*坪/);

  // 型態/屋齡在頁面上是緊鄰的兩個欄位(例如「華廈」後面接「28.4年」),
  // 用這個組合關係來定位,比單純用 TYPE_KEYWORDS.find() 找關鍵字準確。
  // 因為文案裡常出現「電梯華廈~大三房」這種行銷句子,裡面也會包含型態關鍵字,
  // 若只找第一個出現的關鍵字容易誤判成文案裡提到的型態,而不是物件真正的型態欄位。
  const typeAgeMatch = text.match(
    /(電梯大樓|電梯華廈|華廈|透天厝|公寓|辦公|廠房|店面|土地|其他)\s*([\d.]+)\s*年/
  );
  const ageMatch = text.match(/([\d.]+)\s*年/);
  const typeMatch = typeAgeMatch
    ? typeAgeMatch[1]
    : TYPE_KEYWORDS.find((t) => text.includes(t)) || null;
  const age = typeAgeMatch ? parseFloat(typeAgeMatch[2]) : ageMatch ? parseFloat(ageMatch[1]) : null;
  const isNew = /新上/.test(text);
  const isHot = /強打/.test(text);
  const discountMatch = text.match(/(\d+(?:\.\d+)?)\s*%/);

  // 標題與地址是最不穩定的欄位,採「盡量抓,抓不到就留空」的寬鬆策略。
  // h1 裡的案名(caseNo 之前那段)常被官網截斷加上「...」,
  // 但緊接在 caseNo 後面、型態關鍵字之前的那段文字是「完整未截斷」的案名,優先採用。
  const headStop = caseNoMatch ? text.indexOf(caseNoMatch[0]) : 100;
  const head = text.slice(0, Math.max(headStop, 0)).trim();

  // 地址一律取「最後一個」出現的縣市前綴,而不是第一個 —— 因為案名本身
  // 有時會用地名當開場(例如「桃園市龍潭區全新挑高店...」),真正的地址
  // 是緊接在案名後面、caseNo 之前的最後一段。
  let address = null;
  let name = head;
  let lastPrefixIdx = -1;
  for (const prefix of CITY_PREFIXES) {
    const idx = head.lastIndexOf(prefix);
    if (idx > lastPrefixIdx) lastPrefixIdx = idx;
  }
  if (lastPrefixIdx !== -1) {
    address = head.slice(lastPrefixIdx).trim();
    name = head.slice(0, lastPrefixIdx).trim();
  }

  return {
    id,
    store: store.shopCode,
    storeName: store.storeName,
    caseNo: caseNoMatch ? caseNoMatch[0] : null,
    name: name || null,
    address: address || null,
    type: typeMatch,
    age,
    rooms: roomMatch ? `${roomMatch[1]}房${roomMatch[2]}廳${roomMatch[3]}衛` : null,
    buildingPing: buildingPingMatch ? parseFloat(buildingPingMatch[1]) : null,
    landPing: landPingMatch ? parseFloat(landPingMatch[1]) : null,
    price,
    originalPrice,
    discountPercent: discountMatch ? parseFloat(discountMatch[1]) : null,
    isNew,
    isHot,
    image,
    url: `https://buy.yungching.com.tw/house/${id}`
  };
}

function parseListingsFromHtml(html, store) {
  // 2026-11 官網改版後的卡片（有就用新版；一張都沒有再走下面的舊版）
  const fresh = parseNewCards(html, store);
  if (fresh.length) return fresh;
  const linkRe = /(?:https?:)?\/\/buy\.yungching\.com\.tw\/house\/(\d+)/g;
  const seen = new Map();
  let m;
  while ((m = linkRe.exec(html))) {
    const id = m[1];
    if (!seen.has(id)) {
      // 從連結出現的位置(在 <a href="..."> 屬性中間)往後找該標籤的 ">",
      // 讓區塊從標籤結束後的乾淨內容開始,避免殘留 class/attr 字串混進標題。
      const tagEnd = html.indexOf('>', m.index);
      seen.set(id, tagEnd !== -1 ? tagEnd + 1 : m.index);
    }
  }
  const ordered = [...seen.entries()].sort((a, b) => a[1] - b[1]);

  const results = [];
  for (let i = 0; i < ordered.length; i++) {
    const [id, start] = ordered[i];
    const end = i + 1 < ordered.length ? ordered[i + 1][1] : html.length;
    results.push(parseBlock(id, html.slice(start, end), store));
  }
  return results;
}

// 單間店抓取加保護：永慶偶爾只回殘缺頁面（頁數變少、件數掉一大半），這次抓到的件數比這間店上一次少超過 15%
// 就等一下重抓，最多 3 次，留下件數最多的那一次。expected＝這間店上一次的件數（0＝不知道，不檢查）。
async function syncStore(store, expected = 0) {
  let best = null;
  let lastErr = null;
  for (let attempt = 1; attempt <= 3; attempt++) {
    try {
      const got = await syncStoreOnce(store);
      if (!best || got.listings.length > best.listings.length) best = got;
      if (!expected || best.listings.length >= expected * 0.85) return best;
      console.warn(`  ⚠ ${store.storeName} 這次只抓到 ${best.listings.length} 件（上次 ${expected} 件），${attempt < 3 ? '稍等後重抓…' : '已重試 3 次，用最多的那一次'}`);
    } catch (err) {
      lastErr = err;
      console.warn(`  ⚠ ${store.storeName} 第 ${attempt} 次抓取失敗：${err.message}`);
    }
    if (attempt < 3) await new Promise((r) => setTimeout(r, attempt * 20000));
  }
  if (best) return best;
  throw lastErr;
}

async function syncStoreOnce(store) {
  console.log(`\n== ${store.storeName} (${store.shopCode}) ==`);
  console.log('抓取第 1 頁…');
  const firstHtml = await fetchPage(store.shopCode, 1);
  const maxPage = extractMaxPage(firstHtml);
  console.log(`偵測到共 ${maxPage} 頁`);

  let all = parseListingsFromHtml(firstHtml, store);

  for (let p = 2; p <= maxPage; p++) {
    console.log(`抓取第 ${p} 頁…`);
    const html = await fetchPage(store.shopCode, p);
    all = all.concat(parseListingsFromHtml(html, store));
    await new Promise((r) => setTimeout(r, 1000)); // 放慢速度,對官網禮貌一點
  }

  return { listings: all, firstHtml };
}

async function main() {
  // 上一次存的清單：官網詳情頁抓不到（例如被擋）時，沿用舊的詳情與相簿，不要把它洗成空的
  let previous = new Map();
  try {
    const old = JSON.parse(readFileSync(new URL('../src/data/listings.json', import.meta.url), 'utf-8'));
    const arr = Array.isArray(old) ? old : old.items || old.listings || [];
    previous = new Map(arr.map((x) => [x.id, x]));
  } catch {
    /* 沒有舊檔也沒關係 */
  }
  let all = [];
  const debugPages = {};

  for (const store of STORES) {
    const expected = [...previous.values()].filter((x) => x.store === store.shopCode).length;
    const { listings, firstHtml } = await syncStore(store, expected);
    all = all.concat(listings);
    debugPages[store.shopCode] = firstHtml;
    await new Promise((r) => setTimeout(r, 1000)); // 換下一間店前也緩一下
  }

  // 「調件」案件(向永慶別間店調來的物件,清單在 src/data/transfers.json):
  // 去受託店的公開列表頁,只挑出指定案號加進來。找不到＝官網已撤下,不加(後面的銷售頁存檔會接手)。
  // 受託店整頁抓不到(網路、被擋)時沿用上一次的資料,避免誤判成撤下;這裡失敗不影響其他案件。
  try {
    const transfers = normalizeTransfers(
      JSON.parse(readFileSync(new URL('../src/data/transfers.json', import.meta.url), 'utf-8'))
    );
    for (const t of transfers) {
      try {
        const { listings: shopListings } = await syncStore(t);
        // 新版卡片沒有案號：用上一次的清單依官網編號補回來，才找得到指定案號
        for (const it of shopListings) {
          const prev = previous.get(it.id);
          if (!it.caseNo && prev?.caseNo) it.caseNo = prev.caseNo;
        }
        const hit = pickTransferItems(shopListings, t.caseNos);
        console.log(`調件店 ${t.storeName}：指定 ${t.caseNos.length} 件,官網找到 ${hit.length} 件`);
        all = all.concat(hit);
      } catch (err) {
        console.warn(`調件店 ${t.storeName} 抓取失敗,沿用上一次的資料:${err.message}`);
        all = all.concat(carryOverTransfers(previous.values(), t.caseNos));
      }
      await new Promise((r) => setTimeout(r, 1000));
    }
  } catch (err) {
    console.warn(`讀取調件清單失敗(不影響其他案件):${err.message}`);
  }

  // 新版卡片沒有案號、大樓也沒有土地坪數：用「上一次存的清單」同一個官網編號補回來（新物件之後由詳情頁補）
  for (const item of all) {
    const prev = previous.get(item.id);
    if (!prev) continue;
    if (!item.caseNo && prev.caseNo) item.caseNo = prev.caseNo;
    if (item.landPing == null && prev.landPing != null) item.landPing = prev.landPing;
  }

  // 依 id+store 去重(理論上分頁不會重複,保險起見還是做一次)
  const dedup = new Map();
  for (const item of all) dedup.set(`${item.store}-${item.id}`, item);
  const listings = [...dedup.values()];

  // 列表頁只有一張縮圖,要看到物件完整相簿要另外抓每一筆的詳情頁。
  // 這會多打 N 個請求(N = 物件數),所以每筆之間都放慢一下,對官網禮貌一點。
  // 少打永慶：每件案件的詳情頁最多每 7 天才重抓一次（新上架、價格變了、舊資料不完整的當下就抓）。
  // 沒有 detailAt 的舊資料，依官網編號末兩碼錯開成 0～6 天前，讓每天只重抓約 1/7，不要同一天全部重抓。
  // SYNC_FULL=1 可強制全部重抓。2026-12-07：永慶封鎖 GitHub 機房，每次全抓 330 件很容易被擋。
  const DAY = 86400000;
  const today = new Date().toISOString().slice(0, 10);
  const detailAgeDays = (prev) => {
    if (!prev) return Infinity;
    const at = prev.detailAt || new Date(Date.now() - (Number(String(prev.id).slice(-2)) % 7) * DAY).toISOString().slice(0, 10);
    return (Date.parse(today) - Date.parse(at)) / DAY;
  };
  const canReuse = (item, prev) =>
    process.env.SYNC_FULL !== '1' &&
    !!prev && prev.price === item.price && (prev.images || []).length > 0 &&
    !!(prev.detail && (prev.detail.title || (prev.detail.features || []).length)) &&
    detailAgeDays(prev) < 7;
  let reused = 0;
  console.log(`\n開始處理 ${listings.length} 筆物件的完整相簿…`);
  for (let i = 0; i < listings.length; i++) {
    const item = listings[i];
    const prevItem = previous.get(item.id);
    if (canReuse(item, prevItem)) {
      item.detail = prevItem.detail;
      item.images = prevItem.images;
      item.image = prevItem.image || prevItem.images[0];
      item.detailAt = prevItem.detailAt || new Date(Date.now() - (Number(String(item.id).slice(-2)) % 7) * DAY).toISOString().slice(0, 10);
      reused++;
      continue;
    }
    try {
      const { images, detail } = await fetchDetail(item.id);
      item.detailAt = today; // 這件的詳情頁今天剛重抓成功（失敗就不更新，下次再試）
      const prev = previous.get(item.id);
      const empty = !detail || (!detail.title && !(detail.features || []).length);
      item.detail = empty && prev?.detail ? prev.detail : detail;
      if (!item.caseNo && detail?.caseNo) item.caseNo = detail.caseNo; // 新物件的案號從詳情頁補 // 單案銷售頁 /p/<id> 用的詳情欄位（抓不到就沿用舊的）
      if (images.length) {
        // 詳情頁相簿的第一張不一定是外觀封面照(有些物件第一張是格局圖)。
        // 列表頁縮圖(item.image)才是永慶官網自己選定的封面照,
        // 把它對應的那張圖找出來、強制排到相簿最前面,卡片跟詳情頁大圖才會一致。
        const coverKey = item.image?.match(/key=([^&]+)/)?.[1];
        const coverIdx = coverKey ? images.findIndex((u) => u.includes(coverKey)) : -1;
        if (coverIdx > 0) {
          const [cover] = images.splice(coverIdx, 1);
          images.unshift(cover);
        }
        item.images = images;
        item.image = images[0];
      } else {
        item.images = prev?.images?.length ? prev.images : item.image ? [item.image] : [];
        if (prev?.images?.length) item.image = prev.images[0];
      }
    } catch (err) {
      console.warn(`  第 ${i + 1}/${listings.length} 筆(${item.id})相簿抓取失敗:${err.message}`);
      const prev = previous.get(item.id);
      if (prev?.detail) item.detail = prev.detail;
      item.images = prev?.images?.length ? prev.images : item.image ? [item.image] : [];
      // 詳情頁被擋時，720 環景與專人導覽影片的公開介接仍可能抓得到：照樣更新（連不上就維持舊值）
      const media = await fetchMedia(item.id);
      if (item.detail || media.vr || media.video) {
        item.detail = item.detail || {};
        applyMedia(item.detail, media, false);
      }
    }
    if ((i + 1) % 20 === 0 || i === listings.length - 1) {
      console.log(`  已完成 ${i + 1}/${listings.length}`);
    }
    await new Promise((r) => setTimeout(r, 400));
  }

  console.log(`詳情頁：沿用上次 ${reused} 件、重抓 ${listings.length - reused} 件`);

  // 保護：結果看起來不對就整個停手，不寫任何檔案、不提交，網站維持前一天的樣子
  // （2026-11-06 官網改版時，沒有這道保護，242 筆缺價格的壞資料直接上線了）
  const missing = listings.filter((l) => !l.name || !l.price).length;
  const prevCount = previous.size;
  // 第二道保護（2026-12-07）：跟「後台資料庫的在售件數」比，不是跟上一次比。
  // 因為只跟上一次比會一步一步往下掉（332→238→218 每一步都沒到 30%），今天就是這樣漏掉的。
  // 後台每天自己同步永慶且有保護，是我們自己的資料；抓到的件數少於它的 90% 就不更新。抓不到後台數字就略過這一道。
  let dbCount = 0;
  try {
    const res = await fetch('https://dlfleszjcfeickibjcee.supabase.co/rest/v1/rpc/store_onsale_count', {
      method: 'POST',
      headers: { apikey: 'sb_publishable_TFAFZE-d5n0ElisMATr9rw_ku8be1xT', Authorization: 'Bearer sb_publishable_TFAFZE-d5n0ElisMATr9rw_ku8be1xT', 'Content-Type': 'application/json' },
      body: '{}'
    });
    if (res.ok) dbCount = Number(await res.json()) || 0;
  } catch {
    /* 後台連不上就略過這一道，仍有其他保護 */
  }
  if (dbCount > 0) console.log(`後台在售件數 ${dbCount}，這次抓到 ${listings.length} 件（${Math.round((listings.length / dbCount) * 100)}%）；少於 90% 就不更新`);
  const tooFewVsDb = dbCount > 0 && listings.length < dbCount * 0.9 && process.env.SYNC_FORCE !== '1';
  if (listings.length < 100 || missing > listings.length * 0.1 || (prevCount > 0 && listings.length < prevCount * 0.7) || tooFewVsDb) {
    await mkdir(DEBUG_DIR, { recursive: true });
    for (const [shopCode, html] of Object.entries(debugPages)) {
      await writeFile(path.join(DEBUG_DIR, `${shopCode}-page1.html`), html, 'utf-8');
    }
    console.error(
      `同步停止：抓到 ${listings.length} 筆（上一次 ${prevCount} 筆），其中 ${missing} 筆缺名稱或價格。` +
        '可能是永慶官網改版。為了安全，這次沒有更新任何檔案。'
    );
    process.exit(1);
  }

  await mkdir(path.dirname(OUTPUT_PATH), { recursive: true });
  await writeFile(OUTPUT_PATH, JSON.stringify(listings, null, 2), 'utf-8');
  console.log(`\n完成:共寫入 ${listings.length} 筆物件到 ${OUTPUT_PATH}`);

  // 銷售頁存檔：官網撤下的案件（上一次有、這次沒有）把凍結內容收進 archive.json，永不刪除；
  // 之後又回到官網的就從存檔拿掉。整批抓取失敗（一間店都沒抓到）時不動存檔，避免誤封存。
  try {
    const archiveUrl = new URL('../src/data/archive.json', import.meta.url);
    let archive = {};
    try {
      archive = JSON.parse(readFileSync(archiveUrl, 'utf-8'));
    } catch {
      /* 還沒有存檔檔也沒關係 */
    }
    // 2026-12-14 切換後：官網抓取只做對照，不再動 archive.json（改由資料庫版接手）
    if (listings.length > 0 && process.env.SYNC_NO_ARCHIVE !== '1') {
      const nowIds = new Set(listings.map((x) => x.id));
      const today = new Date().toISOString().slice(0, 10);
      for (const [id, item] of previous) {
        if (!nowIds.has(id) && !archive[id]) archive[id] = { ...item, archivedAt: today };
      }
      for (const id of Object.keys(archive)) if (nowIds.has(id)) delete archive[id];
      await writeFile(archiveUrl, JSON.stringify(archive, null, 1) + '\n', 'utf-8');
      console.log(`銷售頁存檔：共 ${Object.keys(archive).length} 件`);
    }
  } catch (e) {
    console.warn('更新銷售頁存檔失敗（不影響清單）：', e.message);
  }

  // 如果解析結果看起來異常(例如名稱大量是 null),額外存原始頁面方便除錯
  const brokenCount = listings.filter((l) => !l.name || !l.price).length;
  if (brokenCount > listings.length * 0.3) {
    await mkdir(DEBUG_DIR, { recursive: true });
    for (const [shopCode, html] of Object.entries(debugPages)) {
      await writeFile(path.join(DEBUG_DIR, `${shopCode}-page1.html`), html, 'utf-8');
    }
    console.warn(
      `警告:有 ${brokenCount} 筆資料缺少關鍵欄位,可能是永慶官網改版。` +
        `已將各門市第1頁原始HTML存到 ${DEBUG_DIR}/,可以把這些檔案貼給 Claude 幫忙重新調整解析規則。`
    );
  }
}

main().catch((err) => {
  console.error('同步失敗:', err);
  process.exit(1);
});
