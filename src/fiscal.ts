// 年度が分かっている金額を「年度×自治体（業務）」の観測値に分け、年度ごとに足し合わせる。
// DB（cost_observations と fiscal_year_totals ビュー）にも同じ規則で入れ、seed 時に結果が一致するか確かめる。
import type { Basis, Comparison } from "./types";

/** 合計の対象にする比較単位。全国推計・中核市集計・県や地域の調査は個別の自治体と重なるため入れない */
export const SUMMABLE_LEVELS = new Set<Comparison["aggregation_level"]>(["municipality", "municipality_business"]);

/** 比較レコードと自治体（6桁の団体コード）の対応。名前とコードはseedで総務省コード表と照合する */
export const MUNICIPALITY_LINKS: Record<string, { code: string; name: string }> = {
  C003: { code: "012025", name: "函館市" },
  C004: { code: "014028", name: "岩内町" },
  C005: { code: "221309", name: "浜松市" },
  C006: { code: "422011", name: "長崎市" },
  C007: { code: "232033", name: "一宮市" },
  C008: { code: "182095", name: "越前市" },
  C009: { code: "182052", name: "大野市" },
  C010: { code: "261009", name: "京都市" },
  C011: { code: "141003", name: "横浜市" },
  C012: { code: "141003", name: "横浜市" },
  C013: { code: "141003", name: "横浜市" },
  C016: { code: "132047", name: "三鷹市" },
};

export interface CostObservation {
  comparison_id: string;
  label: string;
  municipality_code: string | null;
  pref_code: string;
  side: "before" | "after";
  fiscal_year: number;
  amount_yen: number;
  basis: Basis;
}

/** 年度・金額がどちらも資料にある値だけを観測値にする。年度の推測、移行前の逆算、仮定値（旧システム継続）はしない */
export function observationsFrom(comparisons: Comparison[]): CostObservation[] {
  const out: CostObservation[] = [];
  for (const c of comparisons) {
    if (!SUMMABLE_LEVELS.has(c.aggregation_level)) continue;
    const base = {
      comparison_id: c.id,
      label: c.name,
      municipality_code: MUNICIPALITY_LINKS[c.id]?.code ?? null,
      pref_code: c.prefecture_codes[0],
    };
    if (c.before_fiscal_year !== null && c.before_amount_yen !== null && c.before_basis !== "counterfactual")
      out.push({ ...base, side: "before", fiscal_year: c.before_fiscal_year, amount_yen: c.before_amount_yen, basis: c.before_basis });
    if (c.after_fiscal_year !== null && c.after_amount_yen !== null && c.after_basis !== "counterfactual")
      out.push({ ...base, side: "after", fiscal_year: c.after_fiscal_year, amount_yen: c.after_amount_yen, basis: c.after_basis });
  }
  return out;
}

export interface FiscalYearTotal {
  fiscal_year: number;
  total_yen: number;
  count: number;
  by_basis: Partial<Record<Basis, number>>;
  comparison_ids: string[];
}

/** 年度ごとの単純合計。年度によって含まれる自治体・業務が違う点は画面で必ず併記する */
export function fiscalYearTotals(obs: CostObservation[]): FiscalYearTotal[] {
  const m = new Map<number, FiscalYearTotal>();
  for (const o of obs) {
    const t = m.get(o.fiscal_year) ?? { fiscal_year: o.fiscal_year, total_yen: 0, count: 0, by_basis: {}, comparison_ids: [] };
    t.total_yen += o.amount_yen;
    t.count += 1;
    t.by_basis[o.basis] = (t.by_basis[o.basis] ?? 0) + o.amount_yen;
    t.comparison_ids.push(o.comparison_id);
    m.set(o.fiscal_year, t);
  }
  return [...m.values()].sort((a, b) => a.fiscal_year - b.fiscal_year);
}

export interface PairTotal {
  before_fiscal_year: number;
  after_fiscal_year: number;
  before_yen: number;
  after_yen: number;
  count: number;
  comparison_ids: string[];
}

/** 移行前・移行後の両方に年度と金額がある組だけを、年度の組み合わせごとに合計する（同じ顔ぶれ同士の比較） */
export function pairedTotals(obs: CostObservation[]): PairTotal[] {
  const byId = new Map<string, { before?: CostObservation; after?: CostObservation }>();
  for (const o of obs) {
    const e = byId.get(o.comparison_id) ?? {};
    e[o.side] = o;
    byId.set(o.comparison_id, e);
  }
  const m = new Map<string, PairTotal>();
  for (const [id, { before, after }] of byId) {
    if (!before || !after) continue;
    const k = `${before.fiscal_year}-${after.fiscal_year}`;
    const t = m.get(k) ?? {
      before_fiscal_year: before.fiscal_year, after_fiscal_year: after.fiscal_year,
      before_yen: 0, after_yen: 0, count: 0, comparison_ids: [],
    };
    t.before_yen += before.amount_yen;
    t.after_yen += after.amount_yen;
    t.count += 1;
    t.comparison_ids.push(id);
    m.set(k, t);
  }
  return [...m.values()].sort((a, b) => a.before_fiscal_year - b.before_fiscal_year || a.after_fiscal_year - b.after_fiscal_year);
}
