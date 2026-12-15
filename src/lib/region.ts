// 店鋪頁 /cases 的區域框（莎拉 2026-12-15 定案）：
// 框裡只放「鶯歌區」「八德區」兩個常用的；其他地區都收在「其他地區」裡，點了再選「市 → 區」。
export const FEATURED_DISTRICTS = ['鶯歌區', '八德區'] as const
export const OTHER_KEY = '其他地區' // 網址 d 參數與選單裡「全部其他地區」的代號

/** 地址取縣市：新北市、桃園市、嘉義市…（取不到回 ''） */
export function cityOf(address?: string | null): string {
  return (address ?? '').match(/^\s*(.{2,3}?[市縣])/)?.[1] ?? ''
}

export const isFeatured = (district: string): boolean => (FEATURED_DISTRICTS as readonly string[]).includes(district)

export type OtherGroup = { city: string; districts: string[] }

/** 「其他地區」底下要列的「市 → 區」：新北市、桃園市排前面，其他縣市接著；各自依案件多寡排 */
export function otherGroups(rows: { city: string; district: string }[]): OtherGroup[] {
  const count = new Map<string, Map<string, number>>()
  for (const r of rows) {
    if (isFeatured(r.district)) continue
    const city = r.city || '其他縣市'
    const m = count.get(city) ?? new Map<string, number>()
    m.set(r.district, (m.get(r.district) ?? 0) + 1)
    count.set(city, m)
  }
  const total = (m: Map<string, number>) => [...m.values()].reduce((s, n) => s + n, 0)
  const first = ['新北市', '桃園市']
  const rank = (c: string) => (first.indexOf(c) === -1 ? first.length : first.indexOf(c))
  return [...count.entries()]
    .sort((a, b) => rank(a[0]) - rank(b[0]) || total(b[1]) - total(a[1]))
    .map(([city, m]) => ({ city, districts: [...m.entries()].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0], 'zh-Hant')).map(([d]) => d) }))
}
