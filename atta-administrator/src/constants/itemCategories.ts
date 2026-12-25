// 拾得物のカテゴリー（固定の一覧）。
export const ITEM_CATEGORIES = [
  "モバイル機器",
  "周辺機器",
  "時計",
  "文具",
  "書籍・書類",
  "衣類・靴下",
  "イヤホン",
  "日用品・雑貨",
  "飲食物",
  "貴重品",
] as const;

export type ItemCategory = (typeof ITEM_CATEGORIES)[number];
