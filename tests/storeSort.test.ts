// 店鋪排序與區域框的測試：node --test tests/
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { compareCards, nextSort, SORT_BUTTONS, sortLabel } from '../src/lib/storeSort.ts'
import type { SortCard, SortKey } from '../src/lib/storeSort.ts'
import { cityOf, isFeatured, otherGroups } from '../src/lib/region.ts'
import { decodeView, encodeView } from '../src/lib/filterUrl.ts'
import { emptySelection } from '../src/lib/caseFilter.ts'

const [price, date, ping] = SORT_BUTTONS

test('選項只有三個：總價、上架、建坪（照這個順序）', () => {
  assert.deepEqual(SORT_BUTTONS.map((b) => b.label), ['總價', '上架', '建坪'])
})

test('點一下、再點一下、第三下取消', () => {
  assert.equal(nextSort('new', price), 'asc')
  assert.equal(nextSort('asc', price), 'desc')
  assert.equal(nextSort('desc', price), 'new')
  assert.equal(nextSort('new', date), 'date_new') // 上架第一下：新到舊
  assert.equal(nextSort('date_new', date), 'date_old')
  assert.equal(nextSort('date_old', date), 'new')
  assert.equal(nextSort('new', ping), 'ping_asc')
  assert.equal(nextSort('ping_asc', ping), 'ping_desc')
  assert.equal(nextSort('asc', ping), 'ping_asc') // 換一個選項，從它的第一下開始
})

test('框上的字', () => {
  assert.equal(sortLabel('new'), '排序：預設')
  assert.equal(sortLabel('asc'), '排序：總價 ▲')
  assert.equal(sortLabel('desc', true), '排序：月租 ▼')
  assert.equal(sortLabel('date_new'), '排序：上架 ▼')
  assert.equal(sortLabel('ping_desc'), '排序：建坪 ▼')
})

const c = (o: Partial<SortCard>, i: number): SortCard => ({ rent: false, price: 1000, ping: 30, lid: 7000000, i, ...o })

test('排序：缺資料的排最後，出租永遠在出售後面', () => {
  const rows = [
    c({ price: 0 }, 0), // 價格洽詢
    c({ price: 500 }, 1),
    c({ price: 900 }, 2),
    c({ rent: true, price: 100 }, 100000),
  ]
  const ids = (k: SortKey) => [...rows].sort((a, b) => compareCards(k, a, b)).map((x) => x.i)
  assert.deepEqual(ids('asc'), [1, 2, 0, 100000])
  assert.deepEqual(ids('desc'), [2, 1, 0, 100000])
  assert.deepEqual(ids('new'), [0, 1, 2, 100000])
})

test('排序：上架看官網編號、建坪看坪數', () => {
  const rows = [c({ lid: 100, ping: 50 }, 0), c({ lid: 300, ping: null }, 1), c({ lid: 200, ping: 20 }, 2)]
  const ids = (k: SortKey) => [...rows].sort((a, b) => compareCards(k, a, b)).map((x) => x.i)
  assert.deepEqual(ids('date_new'), [1, 2, 0])
  assert.deepEqual(ids('date_old'), [0, 2, 1])
  assert.deepEqual(ids('ping_asc'), [2, 0, 1])
  assert.deepEqual(ids('ping_desc'), [0, 2, 1])
})

test('網址：新舊排序都讀得回來，亂填當預設', () => {
  const empty = { sel: emptySelection(), district: '', favOnly: false }
  for (const k of ['asc', 'desc', 'date_new', 'date_old', 'ping_asc', 'ping_desc'] as const) {
    assert.equal(decodeView(encodeView({ ...empty, sort: k })).sort, k)
  }
  assert.equal(decodeView(new URLSearchParams('sort=zzz')).sort, 'new')
})

test('地址取縣市', () => {
  assert.equal(cityOf('新北市鶯歌區鶯桃路'), '新北市')
  assert.equal(cityOf('雲林縣斗南鎮'), '雲林縣')
  assert.equal(cityOf('嘉義市嘉義市'), '嘉義市')
  assert.equal(cityOf(''), '')
})

test('其他地區：市→區，新北、桃園排前面，鶯歌與八德不列入', () => {
  const g = otherGroups([
    { city: '新北市', district: '鶯歌區' },
    { city: '桃園市', district: '八德區' },
    { city: '桃園市', district: '桃園區' },
    { city: '桃園市', district: '桃園區' },
    { city: '桃園市', district: '中壢區' },
    { city: '新北市', district: '三峽區' },
    { city: '雲林縣', district: '斗南鎮' },
    { city: '', district: '其他' },
  ])
  assert.deepEqual(g.map((x) => x.city), ['新北市', '桃園市', '雲林縣', '其他縣市'])
  assert.deepEqual(g[1].districts, ['桃園區', '中壢區'])
  assert.ok(isFeatured('鶯歌區') && isFeatured('八德區') && !isFeatured('桃園區'))
})

import { matchesQuery, queryTerms, searchText } from '../src/lib/caseSearch.ts'

test('搜尋：多個詞都要有、台臺相同、全形半形相同、空白不限', () => {
  const t = searchText(['鳳鳴重劃區學區旁深耕II全新透天', '電梯透天', '新北市鶯歌區鶯桃路', '深耕'])
  assert.ok(matchesQuery(t, queryTerms('鶯桃路')))
  assert.ok(matchesQuery(t, queryTerms('鳳鳴 電梯')))
  assert.ok(matchesQuery(t, queryTerms('深耕ｉｉ'))) // 全形英文
  assert.ok(matchesQuery(t, queryTerms('  ')))
  assert.ok(!matchesQuery(t, queryTerms('鳳鳴 公寓')))
  assert.ok(matchesQuery(searchText(['臺北市中山區']), queryTerms('台北')))
})

test('網址：搜尋關鍵字寫得進去、讀得回來，空白不寫', () => {
  const base = { sel: emptySelection(), district: '', sort: 'new' as const, favOnly: false }
  assert.equal(decodeView(encodeView({ ...base, q: '鶯桃路 電梯' })).q, '鶯桃路 電梯')
  assert.equal(encodeView({ ...base, q: '   ' }).toString(), '')
  assert.equal(decodeView(new URLSearchParams('')).q, '')
})
