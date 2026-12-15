// 費用が「増えたか・減ったか」を、資料ごとの根拠から都道府県・市区町村ごとに判定する。
// 平均や合計は作らない。色分けには、増加の根拠のうち最も小さい倍率（「少なくとも何倍」）を使う。
import type { Comparison } from "./types";

export type Direction = "increase" | "decrease" | "flat";

export interface DirectionEvidenceRow {
  id: string;
  pref_code: string;
  direction: Direction;
  ratio_min: number | null;
  ratio_max: number | null;
  text: string;
  source_ids: string[];
}

export interface FinanceRow {
  id: string;
  municipality_code: string;
  series: string;
  fiscal_year: number;
  cost_category: string;
  amount_kind: "initial_budget" | "revised_budget" | "settlement";
  amount_yen: number | null;
  status: "confirmed" | "unconfirmed" | "not_found";
  carryover_included_yen: number | null;
  subsidy_revenue_yen: number | null;
  general_fund_yen: number | null;
  source_url: string | null;
  source_page: number | null;
  source_label: string | null;
  note: string | null;
}

/** 根拠の種類。comparison=比較レコード、summary=都道府県データの記載、other_cost=別費目（情報システム経費全体など） */
export type EvidenceKind = "comparison" | "summary" | "other_cost";

export interface Evidence {
  key: string;
  kind: EvidenceKind;
  label: string;
  pref_codes: string[];
  municipality_code: string | null;
  direction: Direction | "mixed";
  /** 倍率（1つの値）。範囲のときは null で min/max を使う */
  ratio: number | null;
  ratio_min: number | null;
  ratio_max: number | null;
  detail: string;
  comparison_id: string | null;
}

const dirOf = (r: number): Direction => (r > 1 ? "increase" : r < 1 ? "decrease" : "flat");
const fmt = (r: number) => `${Math.round(r * 100) / 100}倍`;

/** 比較レコードから根拠を作る。全国推計・中核市集計（全国パネル）と、旧システム継続の仮定との比較は入れない */
export function evidenceFromComparisons(comparisons: Comparison[], links: Record<string, { code: string }>): Evidence[] {
  const out: Evidence[] = [];
  for (const c of comparisons) {
    if (c.display_default === "national_panel") continue;
    if (c.before_basis === "counterfactual" || c.after_basis === "counterfactual") continue;
    const base = { kind: "comparison" as const, label: c.name, pref_codes: c.prefecture_codes, municipality_code: links[c.id]?.code ?? null, comparison_id: c.id, key: c.id };
    if (c.reported_ratio_min !== null && c.reported_ratio_max !== null) {
      const lo = c.reported_ratio_min, hi = c.reported_ratio_max;
      const d = lo > 1 ? "increase" : hi < 1 ? "decrease" : "mixed";
      out.push({ ...base, direction: d, ratio: null, ratio_min: lo, ratio_max: hi, detail: `${fmt(lo)}〜${fmt(hi)}（範囲）` });
      continue;
    }
    const r = c.calculated_total_ratio ?? c.reported_ratio;
    if (r !== null) {
      out.push({ ...base, direction: dirOf(r), ratio: r, ratio_min: null, ratio_max: null, detail: `${fmt(r)}（${c.calculated_total_ratio !== null ? "金額から計算" : "資料記載"}）` });
      continue;
    }
    if (c.reported_difference_yen !== null && c.reported_difference_yen !== 0) {
      const d: Direction = c.reported_difference_yen > 0 ? "increase" : "decrease";
      out.push({ ...base, direction: d, ratio: null, ratio_min: null, ratio_max: null, detail: `年${c.reported_difference_yen > 0 ? "+" : "−"}${Math.abs(c.reported_difference_yen / 1e8)}億円（倍率は資料になし）` });
    }
  }
  return out;
}

/** 都道府県データの記載（比較レコードにしていないもの）から根拠を作る */
export function evidenceFromSummaries(rows: DirectionEvidenceRow[]): Evidence[] {
  return rows.map((e) => ({
    key: e.id,
    kind: "summary",
    label: "都道府県データの記載",
    pref_codes: [e.pref_code],
    municipality_code: null,
    direction: e.direction,
    ratio: null,
    ratio_min: e.ratio_min,
    ratio_max: e.ratio_max,
    detail: e.text,
    comparison_id: null,
  }));
}

/** 自治体の年度別決算（時系列を認めた系列のみ）の最初と最後の年度を比べる。別費目として扱う */
export function evidenceFromFinance(
  rows: FinanceRow[],
  series: { municipality_code: string; series: string; label: string; time_series_allowed: boolean }[],
  prefOf: (municipalityCode: string) => string,
  nameOf: (municipalityCode: string) => string,
): Evidence[] {
  const out: Evidence[] = [];
  for (const s of series.filter((x) => x.time_series_allowed)) {
    const pts = rows
      .filter((r) => r.municipality_code === s.municipality_code && r.series === s.series && r.amount_kind === "settlement" && r.status === "confirmed" && r.amount_yen !== null)
      .sort((a, b) => a.fiscal_year - b.fiscal_year);
    if (pts.length < 2) continue;
    const first = pts[0], last = pts[pts.length - 1];
    const r = (last.amount_yen as number) / (first.amount_yen as number);
    out.push({
      key: `${s.municipality_code}:${s.series}`,
      kind: "other_cost",
      label: `${nameOf(s.municipality_code)}・${s.label}`,
      pref_codes: [prefOf(s.municipality_code)],
      municipality_code: s.municipality_code,
      direction: dirOf(r),
      ratio: r,
      ratio_min: null,
      ratio_max: null,
      detail: `${first.fiscal_year}年度決算→${last.fiscal_year}年度決算で${fmt(r)}（別費目。標準化の運用費とは確認できていない）`,
      comparison_id: null,
    });
  }
  return out;
}

export type ChangeClass = "inc3" | "inc2" | "inc1" | "incq" | "dec" | "mixed" | "none";

export const CHANGE_LEGEND: { cls: ChangeClass; label: string }[] = [
  { cls: "inc3", label: "増加（2倍以上）" },
  { cls: "inc2", label: "増加（1.5〜2倍未満）" },
  { cls: "inc1", label: "増加（1.5倍未満）" },
  { cls: "incq", label: "増加（倍率なし：文章・別費目）" },
  { cls: "mixed", label: "増加と減少が混在" },
  { cls: "dec", label: "減少" },
  { cls: "none", label: "増減の比較値は未確認" },
];

export interface ChangeStatus {
  cls: ChangeClass;
  /** 増加の根拠のうち最も小さい倍率（倍率がある根拠のみ）。平均ではない */
  minRatio: number | null;
  evidence: Evidence[];
}

const lowRatio = (e: Evidence) => (e.ratio !== null ? e.ratio : e.ratio_min);

/** 根拠の集まりを1つの区分にする。別費目（other_cost）の倍率は色の段階に使わない */
export function classify(evidence: Evidence[]): ChangeStatus {
  if (evidence.length === 0) return { cls: "none", minRatio: null, evidence };
  const dirs = new Set(evidence.map((e) => e.direction).filter((d) => d !== "flat"));
  if (dirs.has("mixed") || (dirs.has("increase") && dirs.has("decrease"))) return { cls: "mixed", minRatio: null, evidence };
  if (dirs.has("decrease")) return { cls: "dec", minRatio: null, evidence };
  if (!dirs.has("increase")) return { cls: "none", minRatio: null, evidence };
  const ratios = evidence
    .filter((e) => e.kind !== "other_cost" && e.direction === "increase")
    .map(lowRatio)
    .filter((r): r is number => r !== null);
  if (ratios.length === 0) return { cls: "incq", minRatio: null, evidence };
  const min = Math.min(...ratios);
  return { cls: min >= 2 ? "inc3" : min >= 1.5 ? "inc2" : "inc1", minRatio: min, evidence };
}

export function statusByPref(evidence: Evidence[], codes: string[]): Map<string, ChangeStatus> {
  return new Map(codes.map((code) => [code, classify(evidence.filter((e) => e.pref_codes.includes(code)))]));
}

export function statusByMunicipality(evidence: Evidence[]): Map<string, ChangeStatus> {
  const codes = [...new Set(evidence.map((e) => e.municipality_code).filter((c): c is string => c !== null))];
  return new Map(codes.map((code) => [code, classify(evidence.filter((e) => e.municipality_code === code))]));
}
