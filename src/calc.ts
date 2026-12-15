// 計算と表示の規則（指示書「計算と集計の規則」）。null は null のまま返し、0 で埋めない。
import type { Basis, Comparison, CoverageStatus, RatioStatistic } from "./types";

const OKU = 100_000_000;

export const yenToOku = (yen: number | null): number | null => (yen === null ? null : yen / OKU);

/** 差額 = 移行後 − 移行前。どちらかが null なら null */
export function difference(before: number | null, after: number | null): number | null {
  if (before === null || after === null) return null;
  return after - before;
}

/** 総額比 = 移行後 ÷ 移行前。移行前が null か 0 なら計算不能で null */
export function totalRatio(before: number | null, after: number | null): number | null {
  if (before === null || after === null || before === 0) return null;
  return after / before;
}

/** 増減率（％）=（総額比 − 1）× 100。2.3倍は +130％ */
export function changePct(ratio: number | null): number | null {
  return ratio === null ? null : (ratio - 1) * 100;
}

const trim = (s: string) => (s.includes(".") ? s.replace(/0+$/, "").replace(/\.$/, "") : s);

/** 億円表示。概数を精密に見せないよう、小数は最大2桁で末尾の0は落とす */
export function formatOku(yen: number | null): string {
  if (yen === null) return "記載なし";
  const v = yen / OKU;
  const digits = Math.abs(v) >= 100 ? 2 : 2;
  return `${trim(v.toLocaleString("ja-JP", { minimumFractionDigits: 0, maximumFractionDigits: digits, useGrouping: true }))}億円`;
}

export function formatYen(yen: number | null): string {
  if (yen === null) return "記載なし";
  return `${yen.toLocaleString("ja-JP")}円`;
}

export function formatRatio(r: number | null, digits = 2): string {
  if (r === null || !Number.isFinite(r)) return "計算不能";
  return `${trim(r.toFixed(digits))}倍`;
}

/** 増減率を「+183.29％（増加）」の形で。符号と文字で向きを伝える */
export function formatChange(pct: number | null, digits = 2): string {
  if (pct === null || !Number.isFinite(pct)) return "計算不能";
  const v = Number(pct.toFixed(digits));
  if (v === 0) return "±0％（変化なし）";
  return v > 0 ? `+${trim(v.toFixed(digits))}％（増加）` : `−${trim(Math.abs(v).toFixed(digits))}％（減少）`;
}

export function formatDiff(yen: number | null): string {
  if (yen === null) return "計算不能";
  if (yen === 0) return "±0円";
  return (yen > 0 ? "+" : "−") + formatOku(Math.abs(yen));
}

export const BASIS_LABEL: Record<Basis, string> = {
  actual: "実績（決算等）",
  budget: "予算",
  estimate: "見込み・試算",
  counterfactual: "旧システム継続の仮定",
  unknown: "元データで未特定",
  estimated_baseline: "推計の基準値",
  survey_baseline: "調査の基準値",
};

export const STAT_LABEL: Record<RatioStatistic, string> = {
  national_estimate_ratio: "全国推計の倍率",
  aggregate_totals: "費用総額の集計",
  reported_scope_ratio: "資料記載の倍率",
  reported_average_ratio: "公表された平均倍率（総額比ではない）",
  reported_range: "公表された倍率の範囲",
};

export const LEVEL_LABEL: Record<Comparison["aggregation_level"], string> = {
  national_estimate: "全国推計",
  sample_aggregate: "調査の集計",
  municipality: "自治体全体相当",
  municipality_business: "特定業務",
  prefecture_survey: "都道府県の調査",
  regional_survey: "地域の調査",
};

export const COVERAGE_LABEL: Record<CoverageStatus, string> = {
  regional_quantitative: "地域数値あり",
  municipal_quantitative: "個別自治体の数値あり",
  joint_regional_survey: "広域合同調査",
  qualitative_or_other_cost: "定性情報・別費目",
  not_confirmed: "今回比較値未確認",
};

export const COVERAGE_ORDER: CoverageStatus[] = [
  "regional_quantitative",
  "municipal_quantitative",
  "joint_regional_survey",
  "qualitative_or_other_cost",
  "not_confirmed",
];

/** 年度。null は「年度未確認」 */
export const fiscalYear = (y: number | null) => (y === null ? "年度未確認" : `${y}年度`);

/** 値の種類の短い説明（例：実績→予算） */
export const basisPair = (c: Comparison) => `${BASIS_LABEL[c.before_basis]} → ${BASIS_LABEL[c.after_basis]}`;

export function primaryRecordLabel(v: boolean | null): string {
  if (v === false) return "国会等で紹介された値（自治体の原資料は今回未取得）";
  if (v === true) return "一次資料を確認";
  return "一次資料の確認状況は未判定";
}

export function domainOf(url: string): string {
  try {
    return new URL(url).hostname;
  } catch {
    return url;
  }
}
