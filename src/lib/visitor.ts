// 店鋪來訪（客人從官方 LINE 點進店鋪、用 LINE 登入認出身分之後）：
// 客人手機裡存一組「通行碼」（/liff 頁登入成功時拿到），之後每一頁的動作帶著它回報給後台：
// 進店鋪、看某一間、按愛心、按不喜歡、按「LINE 傳給莎拉」。
// 沒有通行碼（沒從官方 LINE 進來，或客人沒按允許）＝匿名，什麼都不回報，頁面照常。
import { STORE_VISIT_URL } from './agent';

const VK_KEY = 'sala:vk:v1';
const NO_KEY = 'sala:no:v1';

export type VisitAct = 'visit' | 'view' | 'like' | 'no' | 'ask';

/** 通行碼長相：48 碼小寫英數（跟 Edge Function store-visit 一致） */
export const isVk = (v: unknown): v is string => typeof v === 'string' && /^[a-f0-9]{48}$/.test(v);

export function getVk(): string | null {
  try {
    const v = localStorage.getItem(VK_KEY);
    return isVk(v) ? v : null;
  } catch {
    return null;
  }
}

export function setVk(vk: string): void {
  try {
    if (isVk(vk)) localStorage.setItem(VK_KEY, vk);
  } catch {
    /* 無痕模式：當匿名 */
  }
}

function clearVk(): void {
  try {
    localStorage.removeItem(VK_KEY);
  } catch {
    /* ignore */
  }
}

// 流量統計（Google 分析）：收藏、按「LINE 傳給莎拉」記成事件，方便看哪些房子最吸引人。
// 沒載入 Google 分析（沒填編號、客人專屬頁、莎拉自己的裝置）時 gtag 不存在，什麼都不做；不管有沒有通行碼都會記。
function gaEvent(act: VisitAct, house?: string): void {
  const g = (window as unknown as { gtag?: (...a: unknown[]) => void }).gtag;
  if (typeof g !== 'function' || !house) return;
  if (act === 'like') g('event', 'add_to_wishlist', { items: [{ item_id: house }] });
  else if (act === 'ask') g('event', 'generate_lead', { items: [{ item_id: house }] });
}

/** 回報一個動作；沒有通行碼就什麼都不做。失敗不影響看房 */
export function track(act: VisitAct, house?: string): void {
  gaEvent(act, house);
  const vk = getVk();
  if (!vk) return;
  void fetch(STORE_VISIT_URL, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ vk, act, house }),
    keepalive: true, // 按了「LINE 傳給莎拉」馬上跳去 LINE 也送得出去
  })
    .then((r) => {
      if (r.status === 401) clearVk(); // 通行碼失效（資料庫那邊已清掉）：回到匿名，客人下次從官方 LINE 進來會重新認人
    })
    .catch(() => {
      /* 記錄失敗不影響看房 */
    });
}

// 「不喜歡」只記在這支手機（客人自己看得到狀態）；有通行碼時另外回報給莎拉
function readNo(): string[] {
  try {
    const v = JSON.parse(localStorage.getItem(NO_KEY) || '[]');
    return Array.isArray(v) ? v.filter((x) => typeof x === 'string') : [];
  } catch {
    return [];
  }
}

export const isNo = (id: string): boolean => readNo().includes(id);

export function setNo(id: string, on: boolean): void {
  const s = new Set(readNo());
  if (on) s.add(id);
  else s.delete(id);
  try {
    localStorage.setItem(NO_KEY, JSON.stringify([...s].slice(-500)));
  } catch {
    /* ignore */
  }
}
