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
