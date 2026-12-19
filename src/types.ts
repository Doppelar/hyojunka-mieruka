import type { DirectionEvidenceRow, FinanceRow } from "./direction";
import type { SurveyData } from "./survey";
// data/*.json の型。値の意味は data/metadata.json と同梱の指示書に従う。
// null は「未確認・記載なし・比較不能」で、0 とは別物として扱う。

export type Basis =
  | "actual"
  | "budget"
  | "estimate"
  | "counterfactual"
  | "unknown"
  | "estimated_baseline"
  | "survey_baseline";

export type AggregationLevel =
  | "national_estimate"
  | "sample_aggregate"
  | "municipality"
  | "municipality_business"
  | "prefecture_survey"
  | "regional_survey";

export type RatioStatistic =
  | "national_estimate_ratio"
  | "aggregate_totals"
  | "reported_scope_ratio"
  | "reported_average_ratio"
  | "reported_range";

export type DisplayDefault = "national_panel" | "municipal_amounts" | "separate_reference";

export type CoverageStatus =
  | "regional_quantitative"
  | "municipal_quantitative"
  | "joint_regional_survey"
  | "qualitative_or_other_cost"
  | "not_confirmed";

export interface Comparison {
  id: string;
  name: string;
  prefecture_label: string;
  prefecture_codes: string[];
  municipality_code: string | null;
  aggregation_level: AggregationLevel;
  metric_kind: string;
  cost_category: string;
  currency: string;
  amount_unit: string;
  annualization: string;
  before_amount_yen: number | null;
  after_amount_yen: number | null;
  before_basis: Basis;
  after_basis: Basis;
  before_fiscal_year: number | null;
  after_fiscal_year: number | null;
  period_label: string | null;
  reported_ratio: number | null;
  reported_ratio_text: string | null;
  reported_ratio_statistic: RatioStatistic;
  calculated_total_ratio: number | null;
  calculated_change_pct: number | null;
  calculated_difference_yen: number | null;
  reported_difference_yen: number | null;
  reported_ratio_min: number | null;
  reported_ratio_max: number | null;
  sample_size: number | null;
  value_kind_label: string | null;
  cost_scope: string | null;
  source_ids: string[];
  source_primary_record_available: boolean | null;
  notes: string | null;
  comparable_as_prefecture_average: boolean;
  display_default: DisplayDefault;
  eligible_for_sum: boolean;
  eligible_for_time_series: boolean;
  data_as_of: string;
}

export interface Prefecture {
  code: string;
  name: string;
  coverage_status: CoverageStatus;
  verification_label: string | null;
  regional_summary: string | null;
  municipal_summary: string | null;
  prefecture_total_before_yen: number | null;
  prefecture_total_after_yen: number | null;
  prefecture_average_ratio: number | null;
  prefecture_average_ratio_note: string | null;
  source_ids: string[];
  comparison_ids: string[];
  searched_on: string | null;
  search_query: string | null;
}

export interface Source {
  id: string;
  url: string;
  accessed_on: string | null;
  title: string | null;
  reference_label: string | null;
}

export interface Metadata {
  dataset_version: string;
  data_as_of: string;
  created_from: string;
  coverage: string;
  null_semantics: string;
  not_for_causal_estimation: boolean;
  amounts: string;
  rounding_note: string;
  source_dates: string;
  geography_note: string;
}

export interface Dataset {
  metadata: Metadata;
  comparisons: Comparison[];
  prefectures: Prefecture[];
  sources: Source[];
}

export interface DataIssue {
  file: string;
  recordId: string | null;
  field: string | null;
  message: string;
}

/** /api/dataset の追加分（年度別の観測値と、DBで計算した合計） */
export interface Observation {
  comparison_id: string;
  label: string;
  municipality_code: string | null;
  pref_code: string;
  side: "before" | "after";
  fiscal_year: number;
  amount_yen: number;
  basis: Basis;
}

export interface FiscalTotalRow {
  fiscal_year: number;
  total_yen: number;
  count: number;
  by_basis: Partial<Record<Basis, number>>;
  comparison_ids: string[];
}

export interface PairedTotalRow {
  before_fiscal_year: number;
  after_fiscal_year: number;
  before_yen: number;
  after_yen: number;
  count: number;
  comparison_ids: string[];
}

/** 都道府県ごとの市区町村数と、特定移行支援システム（移行期限に間に合わない見込みのシステム）の数 */
export interface PrefMunicipalitySummary {
  pref_code: string;
  municipalities: number;
  tokutei_municipalities: number;
  tokutei_systems: number;
}

export interface FinanceData {
  categories: { key: string; label: string; description: string }[];
  series: { municipality_code: string; series: string; label: string; description: string; time_series_allowed: boolean }[];
  municipalities: { municipality_code: string; name: string; pref_code: string; summary: string; notes: string[] }[];
  rows: FinanceRow[];
}

/** 自治体ごとの移行状況（文章）と、公表資料で金額・ページを確かめた経費 */
export interface StatusMunicipality {
  code: string;
  name: string;
  pref_code: string;
  status_label: string;
  migration: string;
  /** ガバメントクラウドの利用・方針・利用料（分かった範囲。空なら書かない） */
  gov_cloud: string;
  cost: string;
  unconfirmed: string;
  /** 調査メモのうち、出典の照合がまだ済んでいないもの */
  unverified: string[];
  sources: { label: string; url: string; page: number | null }[];
}

export interface StatusAmount {
  id: string;
  code: string;
  item: string;
  fiscal_year: number | null;
  amount_kind: "initial_budget" | "revised_budget" | "settlement" | "estimate" | "carryover";
  amount_yen: number;
  source_url: string;
  source_label: string;
  source_page: number | null;
  note: string | null;
}

export interface StatusData {
  municipalities: StatusMunicipality[];
  amounts: StatusAmount[];
}

export interface AppData extends Dataset {
  status: StatusData;
  directionEvidence: DirectionEvidenceRow[];
  finance: FinanceData;
  surveys: SurveyData;
  gyomu: string[];
  observations: Observation[];
  fiscalTotals: FiscalTotalRow[];
  pairedTotals: PairedTotalRow[];
  prefMunicipalities: PrefMunicipalitySummary[];
}

export interface MunicipalityRow {
  code: string;
  name: string;
  kind: string;
  tokutei_flags: string;
  comparison_ids: string[];
}
