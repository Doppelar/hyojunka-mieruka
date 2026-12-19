// 自治体ごとの移行状況：経費の行を項目ごとにまとめる（年度の推測や0埋めはしない）
import type { StatusAmount } from "./types";

export const AMOUNT_KIND_LABEL: Record<StatusAmount["amount_kind"], string> = {
  initial_budget: "当初予算",
  revised_budget: "補正後予算",
  settlement: "決算",
  estimate: "見込み",
  carryover: "繰越明許費",
};

export interface AmountItem {
  item: string;
  rows: StatusAmount[];
  /** 同じ区分（当初予算、なければ決算）で年度が2つ以上あるときだけ棒で並べる（区分の違う額は混ぜない） */
  bars: StatusAmount[];
  /** 棒にした区分 */
  barKind: StatusAmount["amount_kind"] | null;
}

/** 1団体の経費を、項目の出てくる順にまとめる。各項目の行は年度順（年度なしは最後）、同じ年度は当初→補正→決算→見込み→繰越 */
export function amountItems(amounts: StatusAmount[], code: string): AmountItem[] {
  const order = Object.keys(AMOUNT_KIND_LABEL);
  const items = new Map<string, StatusAmount[]>();
  for (const a of amounts) {
    if (a.code !== code) continue;
    const list = items.get(a.item) ?? [];
    list.push(a);
    items.set(a.item, list);
  }
  return [...items].map(([item, rows]) => {
    rows.sort((a, b) => (a.fiscal_year ?? 9999) - (b.fiscal_year ?? 9999) || order.indexOf(a.amount_kind) - order.indexOf(b.amount_kind));
    for (const kind of ["initial_budget", "settlement"] as const) {
      const bars = rows.filter((r) => r.amount_kind === kind && r.fiscal_year !== null);
      if (bars.length >= 2) return { item, rows, bars, barKind: kind };
    }
    return { item, rows, bars: [], barKind: null };
  });
}
