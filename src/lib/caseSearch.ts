// 店鋪「進階」裡的搜尋框（莎拉 2026-12-15）：輸入路名、社區、案名、區名等關鍵字，案件文字裡有就留下。
// 多個關鍵字用空格隔開，全部都要有（例：「鳳鳴 電梯」）。純函式、不碰畫面，方便測試。

/** 統一寫法再比對：全形轉半形、英文不分大小寫、台／臺視為同字、拿掉空格 */
export function normalizeText(s: string): string {
  return s
    .replace(/[！-～]/g, (c) => String.fromCharCode(c.charCodeAt(0) - 0xfee0))
    .replace(/　/g, ' ')
    .toLowerCase()
    .replace(/臺/g, '台')
}

/** 案件的可搜尋文字（已統一寫法，空格拿掉）；欄位空的略過 */
export function searchText(parts: (string | null | undefined)[]): string {
  return normalizeText(parts.filter(Boolean).join(' ')).replace(/\s+/g, '')
}

/** 關鍵字拆成幾個詞（空格分隔、已統一寫法）；沒輸入回空陣列 */
export function queryTerms(q: string): string[] {
  return normalizeText(q).split(/\s+/).filter(Boolean)
}

/** 這件案件符不符合：每個詞都要出現在案件文字裡；沒輸入就都符合 */
export function matchesQuery(text: string, terms: string[]): boolean {
  return terms.every((t) => text.includes(t))
}
