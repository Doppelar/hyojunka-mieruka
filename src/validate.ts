// 読み込んだ JSON の型を実行時に確かめる。問題があれば該当レコードを返し、正常なデータに見せかけない。
import type {
  AppData, Comparison, Dataset, DataIssue, Metadata, Prefecture, Source,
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

const isNum = (v: unknown): v is number => typeof v === "number" && Number.isFinite(v);
const isStrArr = (v: unknown): v is string[] => Array.isArray(v) && v.every((x) => typeof x === "string");

/** /api/dataset の応答を検証する。基本の4データに加え、年度別の観測値・合計の形と参照を確かめる */
export function validateApi(body: unknown): { data: AppData | null; issues: DataIssue[] } {
  const api = "/api/dataset";
  if (!isObj(body)) return { data: null, issues: [{ file: api, recordId: null, field: null, message: "応答がオブジェクトではありません" }] };
  if (typeof body.error === "string") return { data: null, issues: [{ file: api, recordId: null, field: null, message: body.error }] };
  const { dataset, issues } = validateDataset({
    metadata: body.metadata, comparisons: body.comparisons, prefectures: body.prefectures, sources: body.sources,
  });
  const c = new Checker(api);
  if (!isStrArr(body.gyomu)) c.fail(null, "gyomu", "業務名の配列ではありません");
  const compIds = new Set(dataset?.comparisons.map((x) => x.id) ?? []);
  const arr = (k: string) => (Array.isArray(body[k]) ? (body[k] as unknown[]) : (c.fail(null, k, "配列ではありません"), []));
  for (const o of arr("observations")) {
    if (!isObj(o)) { c.fail(null, "observations", "行がオブジェクトではありません"); continue; }
    const id = typeof o.comparison_id === "string" ? o.comparison_id : null;
    if (!id || !compIds.has(id)) c.fail(id, "comparison_id", "比較レコードに対応しません");
    if (!isNum(o.fiscal_year) || !Number.isInteger(o.fiscal_year)) c.fail(id, "fiscal_year", "年度が整数ではありません");
    if (!isNum(o.amount_yen) || !Number.isInteger(o.amount_yen) || o.amount_yen < 0) c.fail(id, "amount_yen", "金額が0以上の整数円ではありません");
    if (o.side !== "before" && o.side !== "after") c.fail(id, "side", "before / after ではありません");
    if (typeof o.basis !== "string" || !BASES.includes(o.basis) || o.basis === "counterfactual") c.fail(id, "basis", "値の種類が不正です");
  }
  for (const t of arr("fiscalTotals")) {
    if (!isObj(t) || !isNum(t.fiscal_year) || !isNum(t.total_yen) || !isNum(t.count) || !isObj(t.by_basis) || !isStrArr(t.comparison_ids))
      c.fail(null, "fiscalTotals", "年度別合計の行の形が不正です");
  }
  for (const t of arr("pairedTotals")) {
    if (!isObj(t) || !isNum(t.before_fiscal_year) || !isNum(t.after_fiscal_year) || !isNum(t.before_yen) || !isNum(t.after_yen) || !isStrArr(t.comparison_ids))
      c.fail(null, "pairedTotals", "前後がそろう組の合計の行の形が不正です");
  }
  for (const t of arr("prefMunicipalities")) {
    if (!isObj(t) || typeof t.pref_code !== "string" || !isNum(t.municipalities) || !isNum(t.tokutei_municipalities) || !isNum(t.tokutei_systems))
      c.fail(null, "prefMunicipalities", "市区町村の集計の行の形が不正です");
  }
  const prefSet = new Set(dataset?.prefectures.map((x) => x.code) ?? []);
  for (const e of arr("directionEvidence")) {
    if (!isObj(e) || typeof e.id !== "string" || typeof e.pref_code !== "string" || !prefSet.has(e.pref_code) || !["increase", "decrease", "flat"].includes(String(e.direction)) || typeof e.text !== "string" || !isStrArr(e.source_ids))
      c.fail(isObj(e) && typeof e.id === "string" ? e.id : null, "directionEvidence", "増減の根拠の行の形が不正です");
  }
  const fin = body.finance;
  if (!isObj(fin) || !Array.isArray(fin.rows) || !Array.isArray(fin.categories) || !Array.isArray(fin.series) || !Array.isArray(fin.municipalities)) {
    c.fail(null, "finance", "財政データの形が不正です");
  } else {
    const cats = new Set((fin.categories as unknown[]).map((x) => (isObj(x) ? x.key : null)));
    for (const r of fin.rows as unknown[]) {
      const id = isObj(r) && typeof r.id === "string" ? r.id : null;
      if (!isObj(r) || !id) { c.fail(null, "finance.rows", "行の形が不正です"); continue; }
      if (!isNum(r.fiscal_year)) c.fail(id, "fiscal_year", "年度が数値ではありません");
      if (!cats.has(r.cost_category)) c.fail(id, "cost_category", "費目が一覧にありません");
      if (!["initial_budget", "revised_budget", "settlement"].includes(String(r.amount_kind))) c.fail(id, "amount_kind", "金額の区分が不正です");
      if (!["confirmed", "unconfirmed", "not_found"].includes(String(r.status))) c.fail(id, "status", "確認状況が不正です");
      const hasAmount = r.amount_yen !== null;
      if (hasAmount && (!isNum(r.amount_yen) || !Number.isInteger(r.amount_yen) || r.amount_yen < 0)) c.fail(id, "amount_yen", "金額が0以上の整数円ではありません");
      if ((r.status === "confirmed") !== hasAmount) c.fail(id, "amount_yen", "確認済みの行だけが金額を持てます（未確認を0にしない）");
    }
  }
  const st = body.status;
  if (!isObj(st) || !Array.isArray(st.municipalities) || !Array.isArray(st.amounts)) {
    c.fail(null, "status", "移行状況データの形が不正です");
  } else {
    const codes = new Set<string>();
    for (const m of st.municipalities as unknown[]) {
      if (!isObj(m) || typeof m.code !== "string" || typeof m.name !== "string" || typeof m.status_label !== "string" || typeof m.gov_cloud !== "string" || !isStrArr(m.unverified) || !Array.isArray(m.sources)) {
        c.fail(isObj(m) && typeof m.code === "string" ? m.code : null, "status.municipalities", "移行状況の行の形が不正です");
        continue;
      }
      codes.add(m.code);
    }
    for (const a of st.amounts as unknown[]) {
      const id = isObj(a) && typeof a.id === "string" ? a.id : null;
      if (!isObj(a) || !id) { c.fail(null, "status.amounts", "経費の行の形が不正です"); continue; }
      if (!codes.has(String(a.code))) c.fail(id, "code", "移行状況にない団体です");
      if (!isNum(a.amount_yen) || !Number.isInteger(a.amount_yen) || a.amount_yen <= 0) c.fail(id, "amount_yen", "金額が正の整数円ではありません");
      if (!["initial_budget", "revised_budget", "settlement", "estimate", "carryover"].includes(String(a.amount_kind))) c.fail(id, "amount_kind", "金額の区分が不正です");
      if (typeof a.source_url !== "string" || !a.source_url) c.fail(id, "source_url", "出典がありません");
    }
  }
  const sv = body.surveys;
  if (!isObj(sv) || !Array.isArray(sv.prefectures) || !Array.isArray(sv.municipalities) || !Array.isArray(sv.records) || !Array.isArray(sv.coverage) || !Array.isArray(sv.funding)) {
    c.fail(null, "surveys", "県別の市町村調査データの形が不正です");
  } else {
    const prefs = new Set<unknown>();
    for (const p of sv.prefectures as unknown[]) {
      if (!isObj(p) || typeof p.pref_code !== "string" || typeof p.name !== "string" || typeof p.as_of !== "string" || !isStrArr(p.notes) || !isNum(p.municipality_count))
        c.fail(null, "surveys.prefectures", "県の行の形が不正です");
      else prefs.add(p.pref_code);
    }
    const codes = new Set<unknown>();
    for (const m of sv.municipalities as unknown[]) {
      if (!isObj(m) || typeof m.code !== "string" || typeof m.name !== "string" || typeof m.status !== "string" || !prefs.has(m.pref_code))
        c.fail(isObj(m) && typeof m.code === "string" ? m.code : null, "surveys.municipalities", "市町村の行の形が不正です");
      else codes.add(m.code);
    }
    const ids = new Set((sv.records as unknown[]).map((r) => (isObj(r) ? r.id : null)));
    for (const r of sv.records as unknown[]) {
      const id = isObj(r) && typeof r.id === "string" ? r.id : null;
      if (!isObj(r) || !id) { c.fail(null, "surveys.records", "行の形が不正です"); continue; }
      if (!codes.has(r.municipality_code)) c.fail(id, "municipality_code", "調査の市町村一覧にない団体です");
      if (r.fiscal_year !== null && !isNum(r.fiscal_year)) c.fail(id, "fiscal_year", "年度が数値でも null でもありません");
      if (r.amount_yen === null) {
        if (typeof r.original_value !== "string" || !r.original_value) c.fail(id, "amount_yen", "金額がない行は原数値が必要です（推測で埋めません）");
      } else if (!isNum(r.amount_yen) || !Number.isInteger(r.amount_yen)) c.fail(id, "amount_yen", "金額が整数円ではありません");
      else if (r.amount_yen < 0 && r.basis !== "補正予算減額") c.fail(id, "amount_yen", "負の金額は補正予算減額だけです");
      if (r.aggregation_role !== "独立項目" && r.aggregation_role !== "内数") c.fail(id, "aggregation_role", "独立項目／内数ではありません");
      if ((r.aggregation_role === "内数") !== (typeof r.parent_id === "string" && ids.has(r.parent_id))) c.fail(id, "parent_id", "内数の行は親の行を指す必要があります");
      if (r.flow !== "歳出" && r.flow !== "歳入") c.fail(id, "flow", "歳出／歳入ではありません");
      if (typeof r.source_url !== "string" || !/^https?:\/\//.test(r.source_url)) c.fail(id, "source_url", "出典URLがありません");
      if (r.exclude_reason !== null && typeof r.exclude_reason !== "string") c.fail(id, "exclude_reason", "合計から外す理由の形が不正です");
    }
    for (const f of sv.funding as unknown[]) {
      if (!isObj(f) || !ids.has(f.record_id) || typeof f.category !== "string" || !isNum(f.amount_yen)) c.fail(null, "surveys.funding", "財源内訳の行の形が不正です");
    }
  }
  const all = [...issues, ...c.issues];
  if (!dataset || all.length) return { data: null, issues: all };
  return { data: { ...dataset, ...(body as unknown as Omit<AppData, keyof Dataset>) }, issues: [] };
}
