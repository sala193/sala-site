// 篩選條件 ⇄ 網址 的測試：node --test tests/
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { emptySelection } from '../src/lib/caseFilter.ts'
import { decodeView, encodeView } from '../src/lib/filterUrl.ts'

const empty = () => ({ sel: emptySelection(), district: '', sort: 'new' as const, favOnly: false })

test('什麼都沒選：網址乾乾淨淨', () => {
  assert.equal(encodeView(empty()).toString(), '')
})

test('寫進網址再讀回來，條件一樣', () => {
  const v = empty()
  v.sel.rooms.add('3')
  v.sel.rooms.add('4+')
  v.sel.types.add('townhouse')
  v.sel.parking = true
  v.sel.ages.add('10')
  v.sel.areas.add('鳳鳴重劃區生活圈')
  v.sel.priceMin = 1000
  v.sel.priceMax = 2000
  v.sel.deal = 'both'
  v.district = '鶯歌區'
  const q = encodeView({ ...v, sort: 'asc', favOnly: true })
  const back = decodeView(new URLSearchParams(q.toString()), ['鶯歌區', '八德區'])
  assert.deepEqual([...back.sel.rooms], ['3', '4+'])
  assert.deepEqual([...back.sel.types], ['townhouse'])
  assert.equal(back.sel.parking, true)
  assert.deepEqual([...back.sel.ages], ['10'])
  assert.deepEqual([...back.sel.areas], ['鳳鳴重劃區生活圈'])
  assert.equal(back.sel.priceMin, 1000)
  assert.equal(back.sel.priceMax, 2000)
  assert.equal(back.sel.deal, 'both')
  assert.equal(back.district, '鶯歌區')
  assert.equal(back.sort, 'asc')
  assert.equal(back.favOnly, true)
})

test('網址被亂改：不合法的值一律當沒選，不會壞', () => {
  const back = decodeView(new URLSearchParams('rooms=9,3&types=hack&pmin=abc&pmax=777&deal=x&d=不存在&sort=zzz&fav=2&ages=1,5'), ['鶯歌區'])
  assert.deepEqual([...back.sel.rooms], ['3'])
  assert.equal(back.sel.types.size, 0)
  assert.equal(back.sel.priceMin, null)
  assert.equal(back.sel.priceMax, null) // 777 不是下拉裡的檔位
  assert.equal(back.sel.deal, '')
  assert.equal(back.district, '')
  assert.equal(back.sort, 'new')
  assert.equal(back.favOnly, false)
  assert.deepEqual([...back.sel.ages], ['5'])
})

test('其他參數（例如 act=book、追蹤碼）原樣保留，舊的篩選參數被換掉', () => {
  const v = empty()
  v.sel.parking = true
  const q = encodeView(v, new URLSearchParams('act=book&s=abc234&rooms=2&fav=1'))
  assert.equal(q.get('act'), 'book')
  assert.equal(q.get('s'), 'abc234')
  assert.equal(q.get('parking'), '1')
  assert.equal(q.get('rooms'), null)
  assert.equal(q.get('fav'), null)
})

test('區域沒給清單時照單全收（出租案件的區域是後來才補進下拉的）', () => {
  assert.equal(decodeView(new URLSearchParams('d=龜山區')).district, '龜山區')
  assert.equal(decodeView(new URLSearchParams('d=龜山區'), ['鶯歌區']).district, '')
})
