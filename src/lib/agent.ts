// 經紀人固定資料（店鋪頁、配案卡共用；不含大型資料，方便前端腳本引用）
// 固定標蔡莎拉（跟永慶工具分享頁一致：不管哪一店接的案子，一律標這組）
export const AGENT = {
  lineUrl: 'https://lin.ee/OlzHqpA', // 莎拉的 LINE 連結（LINE 通話／加好友）
  name: '蔡茹儀',
  brand: '蔡莎拉',
  phone: '0986-793-193',
  tel: '0986793193',
  line: 'https://line.me/ti/p/@saLa193',
  lineId: '@saLa193',
  headshot: '/images/sala-headshot.png',
  bio: '我是莎拉，深耕鶯歌、鳳鳴與八德生活圈。這間房子的細節、周邊行情與看屋安排，都可以直接問我。',
  store: '永慶鶯歌建國捷運加盟店',
  company: '廣輝不動產有限公司',
  // 依不動產經紀業管理條例第21條第2項，廣告需標示經紀業與人員登記資料
  broker: '經紀人：簡梅芳（111）新北經字第003924號',
  agent: '營業員：蔡茹儀（100）登字第181761號',
};


export const LIFF_ID = '2011832527-Bl1V96Jn';

// 配案卡客人動作回報（Supabase Edge Function，只收有效追蹤短碼）
export const SHARE_EVENT_URL = 'https://dlfleszjcfeickibjcee.supabase.co/functions/v1/share-event';

// 店鋪來訪（2026-12-07 莎拉決定方案二）：客人從官方 LINE 點進店鋪時，用 LINE 登入（LIFF）認出是誰，
// 記他最近有沒有來、看了哪幾間、按了愛心／不喜歡／LINE 傳給莎拉，莎拉在後台和 Discord 看得到。
// 店鋪專用 LIFF 編號（不是祕密）：LINE 開發者網站「莎拉配案」頻道 → LIFF 分頁 → 「莎拉店鋪」。
// 空字串＝還沒設定，/liff 頁會直接放行進店鋪（客人當匿名，其他功能照常）。
export const STORE_LIFF_ID = '2011832527-zMNwJ1ef';
export const STORE_VISIT_URL = 'https://dlfleszjcfeickibjcee.supabase.co/functions/v1/store-visit';
