// 店鋪頁 /cases 的排序（莎拉 2026-12-15 定案）：
// 一顆「排序」框，點開只有三個選項：總價、上架、建坪。
// 點一下：總價與建坪「低到高」、上架「新到舊」；再點一下反過來；第三下取消，回到預設順序。
// 純函式、不碰畫面，方便測試。
export type SortKey = 'new' | 'asc' | 'desc' | 'date_new' | 'date_old' | 'ping_asc' | 'ping_desc'

// asc／desc 是舊網址就有的（總價低到高／高到低），保留不改，傳出去的舊連結才不會壞
export const SORT_KEYS: SortKey[] = ['new', 'asc', 'desc', 'date_new', 'date_old', 'ping_asc', 'ping_desc']

export type SortButton = { id: 'price' | 'date' | 'ping'; label: string; first: SortKey; second: SortKey; firstArrow: '▲' | '▼'; secondArrow: '▲' | '▼' }

export const SORT_BUTTONS: SortButton[] = [
  { id: 'price', label: '總價', first: 'asc', second: 'desc', firstArrow: '▲', secondArrow: '▼' },
  { id: 'date', label: '上架', first: 'date_new', second: 'date_old', firstArrow: '▼', secondArrow: '▲' },
  { id: 'ping', label: '建坪', first: 'ping_asc', second: 'ping_desc', firstArrow: '▲', secondArrow: '▼' },
]

/** 點一下某個選項後的新排序：第一下 → 第二下 → 取消（回到預設） */
export function nextSort(current: SortKey, btn: SortButton): SortKey {
  if (current === btn.first) return btn.second
  if (current === btn.second) return 'new'
  return btn.first
}

/** 框上顯示的字，例如「排序：預設」「排序：總價 ▲」；只看出租時總價改叫月租 */
export function sortLabel(key: SortKey, rentOnly = false): string {
  for (const b of SORT_BUTTONS) {
    if (key === b.first || key === b.second) {
      const name = b.id === 'price' && rentOnly ? '月租' : b.label
      return `排序：${name} ${key === b.first ? b.firstArrow : b.secondArrow}`
    }
  }
  return '排序：預設'
}

export type SortCard = {
  rent: boolean // 出租案件（永遠排在出售後面）
  price: number // 總價（萬）或月租（元）；0＝價格洽詢
  ping: number | null // 卡片上顯示的坪數（建坪，沒有建坪的土地案用地坪）
  lid: number | null // 官網編號：數字越大越晚刊登；出租案件沒有
  i: number // 預設順序
}

// 缺資料的（價格洽詢、沒坪數、沒編號）一律排最後，不管升冪降冪
const byNum = (a: number | null, b: number | null, dir: 1 | -1): number => {
  const ma = a === null || a <= 0
  const mb = b === null || b <= 0
  if (ma || mb) return Number(ma) - Number(mb)
  return (a - b) * dir
}

/** 兩張卡片誰先：出售在前、出租在後；同一組裡照選的排序，一樣大就維持預設順序 */
export function compareCards(key: SortKey, a: SortCard, b: SortCard): number {
  if (key === 'new') return a.i - b.i
  const g = Number(a.rent) - Number(b.rent)
  if (g) return g
  let r = 0
  if (key === 'asc') r = byNum(a.price, b.price, 1)
  else if (key === 'desc') r = byNum(a.price, b.price, -1)
  else if (key === 'ping_asc') r = byNum(a.ping, b.ping, 1)
  else if (key === 'ping_desc') r = byNum(a.ping, b.ping, -1)
  else if (key === 'date_new') r = byNum(a.lid, b.lid, -1)
  else if (key === 'date_old') r = byNum(a.lid, b.lid, 1)
  return r || a.i - b.i
}
