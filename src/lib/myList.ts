// 客人的「我的收藏」與「已看過」（莎拉 2026-12-07 定案）：
// 只記在這支手機的瀏覽器裡（localStorage），這個檔案本身不上傳、不連到後台。
// （2026-12-07 稍晚她改主意：從官方 LINE 點進來、LINE 認出身分的客人，看過／愛心／不喜歡／按「LINE 傳給莎拉」
//   會由 src/lib/visitor.ts 另外回報給莎拉；沒有認出身分的匿名客人，莎拉和系統仍然不會知道他看了哪幾間。）
// 換手機、換瀏覽器、清掉瀏覽資料就會歸零；LINE 內建瀏覽器和 Safari 各記各的。無痕模式讀寫失敗時當作沒有記錄，頁面照常。
// 跟後台的「愛心＝我有關注」沒有關係，不會連動。

const FAV_KEY = 'sala:fav:v1'
const VIEWED_KEY = 'sala:viewed:v1'
const MAX_VIEWED = 500 // 看過的最多記 500 間，超過就丟最舊的

function read(key: string): string[] {
  try {
    const v = JSON.parse(localStorage.getItem(key) || '[]')
    return Array.isArray(v) ? v.filter((x) => typeof x === 'string') : []
  } catch {
    return []
  }
}

function write(key: string, list: string[]): void {
  try {
    localStorage.setItem(key, JSON.stringify(list))
  } catch {
    /* 無痕模式、空間滿了：不影響看房 */
  }
}

// 舊版案件頁只記 `fav:/p/<官網案號>` = '1'，第一次用到時搬進新清單（搬過就不再搬）
function migrateOldFavs(): void {
  try {
    if (localStorage.getItem('sala:fav:migrated') === '1') return
    const old: string[] = []
    for (let i = 0; i < localStorage.length; i++) {
      const k = localStorage.key(i) || ''
      const m = /^fav:\/p\/([^/?#]+)/.exec(k)
      if (m && localStorage.getItem(k) === '1') old.push(m[1])
    }
    if (old.length) write(FAV_KEY, [...new Set([...read(FAV_KEY), ...old])])
    localStorage.setItem('sala:fav:migrated', '1')
  } catch {
    /* ignore */
  }
}

export function favSet(): Set<string> {
  migrateOldFavs()
  return new Set(read(FAV_KEY))
}

export const isFav = (id: string): boolean => favSet().has(id)

/** 設定收藏（on＝收藏、off＝取消），回傳設定後的狀態 */
export function setFav(id: string, on: boolean): boolean {
  const s = favSet()
  if (on) s.add(id)
  else s.delete(id)
  write(FAV_KEY, [...s])
  return on
}

/** 收藏／取消收藏，回傳切換後是不是收藏 */
export function toggleFav(id: string): boolean {
  return setFav(id, !isFav(id))
}

export function viewedSet(): Set<string> {
  return new Set(read(VIEWED_KEY))
}

/** 記下「這間看過了」（最新的放最後，超過上限丟最舊的） */
export function markViewed(id: string): void {
  const list = read(VIEWED_KEY).filter((x) => x !== id)
  list.push(id)
  write(VIEWED_KEY, list.slice(-MAX_VIEWED))
}
