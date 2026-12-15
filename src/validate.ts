// 読み込んだ JSON の型を実行時に確かめる。問題があれば該当レコードを返し、正常なデータに見せかけない。
import type {
  Comparison, Dataset, DataIssue, Metadata, Prefecture, Source,
} from "./types";

const BASES = ["actual", "budget", "estimate", "counterfactual", "unknown", "estimated_baseline", "survey_baseline"];
const LEVELS = ["national_estimate", "sample_aggregate", "municipality", "municipality_business", "prefecture_survey", "regional_survey"];
const STATS = ["national_estimate_ratio", "aggregate_totals", "reported_scope_ratio", "reported_average_ratio", "reported_range"];
const DISPLAYS = ["national_panel", "municipal_amounts", "separate_reference"];
const COVERAGE = ["regional_quantitative", "municipal_quantitative", "joint_regional_survey", "qualitative_or_other_cost", "not_confirmed"];

type Rec = Record<string, unknown>;
const isObj = (v: unknown): v is Rec => typeof v === "object" && v !== null && !Array.isArray(v);

class Checker {
  issues: DataIssue[] = [];
  private file: string;
  constructor(file: string) {
    this.file = file;
  }
  private add(id: string | null, field: string | null, message: string) {
    this.issues.push({ file: this.file, recordId: id, field, message });
  }
  str(r: Rec, id: string | null, f: string) {
    if (typeof r[f] !== "string") this.add(id, f, "文字列ではありません");
  }
  strOrNull(r: Rec, id: string | null, f: string) {
    if (r[f] !== null && typeof r[f] !== "string") this.add(id, f, "文字列か null ではありません");
  }
  numOrNull(r: Rec, id: string | null, f: string, integer = false) {
    const v = r[f];
    if (v === null) return;
    if (typeof v !== "number" || !Number.isFinite(v)) this.add(id, f, "有限の数値か null ではありません");
    else if (integer && !Number.isInteger(v)) this.add(id, f, "整数ではありません（金額は整数円）");
  }
  bool(r: Rec, id: string | null, f: string) {
    if (typeof r[f] !== "boolean") this.add(id, f, "true / false ではありません");
  }
  boolOrNull(r: Rec, id: string | null, f: string) {
    if (r[f] !== null && typeof r[f] !== "boolean") this.add(id, f, "true / false / null ではありません");
  }
  oneOf(r: Rec, id: string | null, f: string, values: string[]) {
    if (!values.includes(r[f] as string)) this.add(id, f, `想定外の値「${String(r[f])}」`);
  }
  strArray(r: Rec, id: string | null, f: string) {
    const v = r[f];
    if (!Array.isArray(v) || v.some((x) => typeof x !== "string")) this.add(id, f, "文字列の配列ではありません");
  }
  fail(id: string | null, field: string | null, message: string) {
    this.add(id, field, message);
  }
}

function checkComparisons(raw: unknown, c: Checker): Comparison[] {
  if (!Array.isArray(raw)) {
    c.fail(null, null, "配列ではありません");
    return [];
  }
  const ok: Comparison[] = [];
  raw.forEach((r, i) => {
    if (!isObj(r)) return c.fail(`#${i + 1}`, null, "オブジェクトではありません");
    const id = typeof r.id === "string" ? r.id : `#${i + 1}`;
    const before = c.issues.length;
    for (const f of ["id", "name", "prefecture_label", "data_as_of"]) c.str(r, id, f);
    for (const f of ["municipality_code", "period_label", "reported_ratio_text", "value_kind_label", "cost_scope", "notes"]) c.strOrNull(r, id, f);
    for (const f of ["before_amount_yen", "after_amount_yen", "calculated_difference_yen", "reported_difference_yen"]) c.numOrNull(r, id, f, true);
    for (const f of ["before_fiscal_year", "after_fiscal_year", "sample_size"]) c.numOrNull(r, id, f, true);
    for (const f of ["reported_ratio", "calculated_total_ratio", "calculated_change_pct", "reported_ratio_min", "reported_ratio_max"]) c.numOrNull(r, id, f);
    c.strArray(r, id, "prefecture_codes");
    c.strArray(r, id, "source_ids");
    c.oneOf(r, id, "aggregation_level", LEVELS);
    c.oneOf(r, id, "before_basis", BASES);
    c.oneOf(r, id, "after_basis", BASES);
    c.oneOf(r, id, "reported_ratio_statistic", STATS);
    c.oneOf(r, id, "display_default", DISPLAYS);
    c.boolOrNull(r, id, "source_primary_record_available");
    for (const f of ["comparable_as_prefecture_average", "eligible_for_sum", "eligible_for_time_series"]) c.bool(r, id, f);
    for (const f of ["before_amount_yen", "after_amount_yen"]) {
      if (typeof r[f] === "number" && (r[f] as number) < 0) c.fail(id, f, "金額が負の値です");
    }
    if (c.issues.length === before) ok.push(r as unknown as Comparison);
  });
  return ok;
}

function checkPrefectures(raw: unknown, c: Checker): Prefecture[] {
  if (!Array.isArray(raw)) {
    c.fail(null, null, "配列ではありません");
    return [];
  }
  const ok: Prefecture[] = [];
  raw.forEach((r, i) => {
    if (!isObj(r)) return c.fail(`#${i + 1}`, null, "オブジェクトではありません");
    const id = typeof r.code === "string" ? r.code : `#${i + 1}`;
    const before = c.issues.length;
    c.str(r, id, "code");
    c.str(r, id, "name");
    if (typeof r.code === "string" && !/^(0[1-9]|[1-3]\d|4[0-7])$/.test(r.code)) c.fail(id, "code", "都道府県コード01〜47ではありません");
    c.oneOf(r, id, "coverage_status", COVERAGE);
    for (const f of ["verification_label", "regional_summary", "municipal_summary", "prefecture_average_ratio_note", "searched_on", "search_query"]) c.strOrNull(r, id, f);
    for (const f of ["prefecture_total_before_yen", "prefecture_total_after_yen"]) c.numOrNull(r, id, f, true);
    c.numOrNull(r, id, "prefecture_average_ratio");
    c.strArray(r, id, "source_ids");
    c.strArray(r, id, "comparison_ids");
    if (c.issues.length === before) ok.push(r as unknown as Prefecture);
  });
  return ok;
}

function checkSources(raw: unknown, c: Checker): Source[] {
  if (!Array.isArray(raw)) {
    c.fail(null, null, "配列ではありません");
    return [];
  }
  const ok: Source[] = [];
  raw.forEach((r, i) => {
    if (!isObj(r)) return c.fail(`#${i + 1}`, null, "オブジェクトではありません");
    const id = typeof r.id === "string" ? r.id : `#${i + 1}`;
    const before = c.issues.length;
    c.str(r, id, "id");
    c.str(r, id, "url");
    for (const f of ["accessed_on", "title", "reference_label"]) c.strOrNull(r, id, f);
    if (typeof r.url === "string" && !/^https?:\/\//.test(r.url)) c.fail(id, "url", "http(s) のURLではありません");
    if (c.issues.length === before) ok.push(r as unknown as Source);
  });
  return ok;
}

function checkMetadata(raw: unknown, c: Checker): Metadata | null {
  if (!isObj(raw)) {
    c.fail(null, null, "オブジェクトではありません");
    return null;
  }
  const before = c.issues.length;
  for (const f of ["dataset_version", "data_as_of", "created_from", "coverage", "null_semantics", "amounts", "rounding_note", "source_dates", "geography_note"]) c.str(raw, null, f);
  c.bool(raw, null, "not_for_causal_estimation");
  return c.issues.length === before ? (raw as unknown as Metadata) : null;
}

const dupes = (ids: string[]) => ids.filter((v, i) => ids.indexOf(v) !== i);

export function validateDataset(raw: {
  metadata: unknown;
  comparisons: unknown;
  prefectures: unknown;
  sources: unknown;
}): { dataset: Dataset | null; issues: DataIssue[] } {
  const cm = new Checker("metadata.json");
  const cc = new Checker("comparisons.json");
  const cp = new Checker("prefectures.json");
  const cs = new Checker("sources.json");
  const metadata = checkMetadata(raw.metadata, cm);
  const comparisons = checkComparisons(raw.comparisons, cc);
  const prefectures = checkPrefectures(raw.prefectures, cp);
  const sources = checkSources(raw.sources, cs);

  for (const d of dupes(comparisons.map((x) => x.id))) cc.fail(d, "id", "id が重複しています");
  for (const d of dupes(prefectures.map((x) => x.code))) cp.fail(d, "code", "code が重複しています");
  for (const d of dupes(sources.map((x) => x.id))) cs.fail(d, "id", "id が重複しています");
  if (prefectures.length !== 47) cp.fail(null, null, `47行ではなく${prefectures.length}行です`);

  const sourceIds = new Set(sources.map((s) => s.id));
  const compIds = new Set(comparisons.map((x) => x.id));
  const prefCodes = new Set(prefectures.map((p) => p.code));
  for (const x of comparisons) {
    for (const s of x.source_ids) if (!sourceIds.has(s)) cc.fail(x.id, "source_ids", `出典 ${s} が sources.json にありません`);
    for (const p of x.prefecture_codes) if (!prefCodes.has(p)) cc.fail(x.id, "prefecture_codes", `都道府県コード ${p} がありません`);
  }
  for (const p of prefectures) {
    for (const s of p.source_ids) if (!sourceIds.has(s)) cp.fail(p.code, "source_ids", `出典 ${s} が sources.json にありません`);
    for (const id of p.comparison_ids) if (!compIds.has(id)) cp.fail(p.code, "comparison_ids", `比較 ${id} が comparisons.json にありません`);
  }

  const issues = [...cm.issues, ...cc.issues, ...cp.issues, ...cs.issues];
  if (issues.length || !metadata) return { dataset: null, issues };
  return { dataset: { metadata, comparisons, prefectures, sources }, issues };
}
