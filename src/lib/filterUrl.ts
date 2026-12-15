// 店鋪頁 /cases 的篩選條件 ⇄ 網址（莎拉 2026-12-07 定案）：
// 客人選的條件寫進網址，點進案件再按上一頁、重新整理、或把網址傳給別人，條件都還在；從首頁新進來（沒有參數）就是乾淨的。
// 純函式、不碰畫面，方便測試；只認得合法的值，網址被亂改也不會壞。其他不認識的參數（例如 act=book）原樣保留。
import { AGE_BUCKETS, LIVING_AREAS, PRICE_STEPS } from './caseFilter.ts'
import type { AgeKey, RoomKey, Selection, TypeKey } from './caseFilter.ts'
import { SORT_KEYS } from './storeSort.ts'
import type { SortKey } from './storeSort.ts'

export type ViewState = {
  sel: Selection
  district: string // ''＝全部區域；'其他地區'＝鶯歌、八德以外全部
  sort: SortKey
  favOnly: boolean // 只看「我的收藏」
  q?: string // 進階裡的搜尋關鍵字（''＝沒搜尋）
}

const ROOMS: RoomKey[] = ['2', '3', '4+']
const TYPES: TypeKey[] = ['elevator', 'apartment', 'townhouse', 'factory', 'land']
const AGES: AgeKey[] = AGE_BUCKETS.map((b) => b.key)
const AREAS = LIVING_AREAS.map((a) => a.key)
const DEALS = ['rent', 'both']

// 這些參數是店鋪篩選自己用的；寫網址時先清掉再依目前條件重寫
export const FILTER_KEYS = ['rooms', 'types', 'parking', 'deal', 'ages', 'areas', 'pmin', 'pmax', 'd', 'sort', 'fav', 'q']

const pick = <T extends string>(raw: string | null, allowed: readonly T[]): T[] =>
  (raw ?? '').split(',').filter((v): v is T => (allowed as readonly string[]).includes(v))

const price = (raw: string | null): number | null => {
  const n = Number(raw)
  return raw !== null && PRICE_STEPS.includes(n) ? n : null
}

/** 從網址參數讀出篩選條件（沒有或不合法的一律當沒選） */
export function decodeView(q: URLSearchParams, districts: readonly string[] = []): ViewState {
  const deal = q.get('deal') ?? ''
  const d = q.get('d') ?? ''
  const sort = q.get('sort')
  return {
    sel: {
      rooms: new Set(pick(q.get('rooms'), ROOMS)),
      types: new Set(pick(q.get('types'), TYPES)),
      ages: new Set(pick(q.get('ages'), AGES)),
      areas: new Set(pick(q.get('areas'), AREAS)),
      parking: q.get('parking') === '1',
      priceMin: price(q.get('pmin')),
      priceMax: price(q.get('pmax')),
      deal: (DEALS.includes(deal) ? deal : '') as Selection['deal'],
    },
    // 區域：只收清單裡有的（出租案件的區域是後來才補進下拉的，沒給清單就照單全收）
    district: d && (districts.length === 0 || districts.includes(d)) ? d : '',
    sort: SORT_KEYS.includes(sort as SortKey) ? (sort as SortKey) : 'new',
    favOnly: q.get('fav') === '1',
    q: (q.get('q') ?? '').slice(0, 40),
  }
}

/** 把目前的篩選條件寫回網址參數（保留不認識的參數；條件都清空時網址就是乾淨的） */
export function encodeView(v: ViewState, base: URLSearchParams = new URLSearchParams()): URLSearchParams {
  const q = new URLSearchParams(base)
  for (const k of FILTER_KEYS) q.delete(k)
  const { sel } = v
  if (sel.rooms.size) q.set('rooms', ROOMS.filter((k) => sel.rooms.has(k)).join(','))
  if (sel.types.size) q.set('types', TYPES.filter((k) => sel.types.has(k)).join(','))
  if (sel.parking) q.set('parking', '1')
  if (sel.deal) q.set('deal', sel.deal)
  if (sel.ages.size) q.set('ages', AGES.filter((k) => sel.ages.has(k)).join(','))
  if (sel.areas.size) q.set('areas', AREAS.filter((k) => sel.areas.has(k)).join(','))
  if (sel.priceMin !== null) q.set('pmin', String(sel.priceMin))
  if (sel.priceMax !== null) q.set('pmax', String(sel.priceMax))
  if (v.district) q.set('d', v.district)
  if (v.sort !== 'new') q.set('sort', v.sort)
  if (v.favOnly) q.set('fav', '1')
  if (v.q && v.q.trim()) q.set('q', v.q.trim().slice(0, 40))
  return q
}
