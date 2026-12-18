// data/*.json を検証してから Neon に入れ直す。
// 使い方: node --env-file=.env.local tools/seed.ts
// 検証で問題があれば何も書き込まない。書き込み後、DBの年度別合計がアプリの計算と一致するか確かめる。
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { neon } from "@neondatabase/serverless";
import { validateDataset } from "../src/validate.ts";
import { fiscalYearTotals, MUNICIPALITY_LINKS, observationsFrom, pairedTotals } from "../src/fiscal.ts";
import { DANTAI, GYOMU } from "../data/tokutei-data.js";
import { EXCLUDED_PAIRS } from "../src/survey.ts";
import { checkSurveys, loadSurveys } from "./surveys.ts";

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), "..");
const read = (f: string) => JSON.parse(fs.readFileSync(path.join(root, "data", f), "utf8"));
const url = process.env.DATABASE_URL;
if (!url) throw new Error("DATABASE_URL がありません（.env.local を確認）");

const { dataset, issues } = validateDataset({
  metadata: read("metadata.json"),
  comparisons: read("comparisons.json"),
  prefectures: read("prefectures.json"),
  sources: read("sources.json"),
});
if (!dataset) {
  console.error(issues);
  throw new Error(`データに ${issues.length} 件の問題があるため中止しました`);
}

type Dantai = [string, number, string, string, string];
const munis = (DANTAI as Dantai[])
  .filter((d) => d[3] !== "都道府県")
  .map(([code, pi, name, kind, flags]) => ({ code, pref_code: String(pi + 1).padStart(2, "0"), name, kind, tokutei_flags: flags }));
if (munis.length !== 1741) throw new Error(`市区町村の数が1,741ではありません: ${munis.length}`);
for (const [id, l] of Object.entries(MUNICIPALITY_LINKS)) {
  const m = munis.find((x) => x.code === l.code);
  if (!m || m.name !== l.name) throw new Error(`${id} の団体コード ${l.code} が ${l.name} と一致しません`);
  if (!dataset.comparisons.some((c) => c.id === id)) throw new Error(`${id} が比較レコードにありません`);
}
const obs = observationsFrom(dataset.comparisons);

// 増減の根拠（都道府県データの記載）と、自治体の年度別の財政データ
const evidence = read("direction-evidence.json") as { id: string; pref_code: string; direction: string; ratio_min: number | null; ratio_max: number | null; text: string; source_ids: string[] }[];
const sourceIds = new Set(dataset.sources.map((x) => x.id));
for (const e of evidence) {
  const pref = dataset.prefectures.find((x) => x.code === e.pref_code);
  if (!pref) throw new Error(`${e.id} の都道府県 ${e.pref_code} がありません`);
  if (pref.regional_summary !== e.text) throw new Error(`${e.id} の文章が都道府県データの記載と一致しません`);
  for (const id of e.source_ids) if (!sourceIds.has(id)) throw new Error(`${e.id} の出典 ${id} がありません`);
}
const finance = read("municipal-finance.json") as {
  categories: { key: string; label: string; description: string }[];
  series: { municipality_code: string; series: string; label: string; description: string; time_series_allowed: boolean }[];
  municipalities: { municipality_code: string; summary: string; notes: string[] }[];
  rows: { id: string; municipality_code: string; status: string; amount_yen: number | null; source_url: string | null }[];
};
for (const r of finance.rows) {
  if ((r.status === "confirmed") !== (r.amount_yen !== null)) throw new Error(`${r.id}: 確認済みの行だけが金額を持てます`);
  if (r.amount_yen !== null && (!Number.isInteger(r.amount_yen) || r.amount_yen < 0)) throw new Error(`${r.id}: 金額が0以上の整数円ではありません`);
  if (!munis.some((m) => m.code === r.municipality_code)) throw new Error(`${r.id}: 団体コードがありません`);
}

// 自治体ごとの移行状況と、資料で確かめた経費（愛媛県内ほか）
const status = read("municipal-status.json") as {
  municipalities: { code: string; status_label: string; migration: string; gov_cloud: string; cost: string; unconfirmed: string; unverified: string[]; sources: { label: string; url: string; page: number | null }[] }[];
  amounts: { id: string; code: string; amount_kind: string; amount_yen: number; source_url: string; source_label: string }[];
};
const statusCodes = new Set<string>();
for (const m of status.municipalities) {
  if (!munis.some((x) => x.code === m.code)) throw new Error(`移行状況 ${m.code}: 団体コードがありません`);
  if (statusCodes.has(m.code)) throw new Error(`移行状況 ${m.code}: 重複しています`);
  statusCodes.add(m.code);
  if (!m.status_label || !(m.migration || m.unverified.length)) throw new Error(`移行状況 ${m.code}: 状況の文章がありません`);
  if (typeof m.gov_cloud !== "string") throw new Error(`移行状況 ${m.code}: gov_cloud がありません`);
  for (const s of m.sources) if (!/^https:\/\//.test(s.url) || !s.label) throw new Error(`移行状況 ${m.code}: 出典の形が不正です`);
}
for (const a of status.amounts) {
  if (!statusCodes.has(a.code)) throw new Error(`${a.id}: 移行状況にない団体です`);
  if (!Number.isInteger(a.amount_yen) || a.amount_yen <= 0) throw new Error(`${a.id}: 金額が正の整数円ではありません`);
  if (!/^https:\/\//.test(a.source_url) || !a.source_label) throw new Error(`${a.id}: 出典がありません`);
}

// 県別の市町村システム経費調査（一次速報）
const surveys = loadSurveys(root);
const surveyIssues = checkSurveys(surveys);
if (surveyIssues.length) { console.error(surveyIssues); throw new Error(`県別調査に ${surveyIssues.length} 件の問題があるため中止しました`); }
for (const e of EXCLUDED_PAIRS) {
  if (surveys.municipalities.find((m) => m.code === e.code)?.name !== e.name) throw new Error(`比較除外 ${e.name} の団体コードが一致しません`);
}
// 高崎市の決算は財政データ（municipal-finance.json）と同じ値であること
for (const r of surveys.records.filter((x) => x.municipality_code === "102024" && x.item === "情報システム経費")) {
  const f = (finance.rows as { municipality_code: string; series?: string; fiscal_year?: number; amount_yen: number | null }[])
    .find((x) => x.municipality_code === "102024" && x.series === "information_system_expense" && x.fiscal_year === r.fiscal_year);
  if (!f || f.amount_yen !== r.amount_yen) throw new Error(`${r.id}: 高崎市の財政データと金額が一致しません`);
}

const sql = neon(url);
const schema = fs.readFileSync(path.join(root, "db/schema.sql"), "utf8");
for (const stmt of schema.split(/;\s*$/m).map((s) => s.trim()).filter((s) => s && !/^(--[^\n]*\n?)*$/.test(s))) {
  await sql.query(stmt);
}

// 前の版の群馬県専用テーブル（中身は survey_* に移した）を片付ける
await sql.query("drop table if exists gunma_cost_records, gunma_municipalities, gunma_survey");

const j = (v: unknown) => JSON.stringify(v);
await sql.transaction([
  sql.query("delete from survey_year_coverage"),
  sql.query("delete from survey_funding"),
  sql.query("delete from survey_records"),
  sql.query("delete from survey_municipalities"),
  sql.query("delete from survey_prefectures"),
  sql.query("delete from municipal_status_amounts"),
  sql.query("delete from municipal_status"),
  sql.query("delete from municipal_finance"),
  sql.query("delete from finance_municipality_notes"),
  sql.query("delete from finance_series"),
  sql.query("delete from finance_categories"),
  sql.query("delete from direction_evidence"),
  sql.query("delete from cost_observations"),
  sql.query("delete from comparison_municipalities"),
  sql.query("delete from municipalities"),
  sql.query("delete from comparisons"),
  sql.query("delete from prefectures"),
  sql.query("delete from sources"),
  sql.query("delete from app_meta"),
  sql.query("insert into app_meta (key, value) values ('metadata', $1::jsonb), ('gyomu', $2::jsonb)", [j(dataset.metadata), j(GYOMU)]),
  sql.query(
    `insert into sources (id, url, title, reference_label, accessed_on, data)
     select x->>'id', x->>'url', x->>'title', x->>'reference_label', (x->>'accessed_on')::date, x
     from jsonb_array_elements($1::jsonb) x`,
    [j(dataset.sources)],
  ),
  sql.query(
    `insert into prefectures (code, name, coverage_status, data)
     select x->>'code', x->>'name', x->>'coverage_status', x from jsonb_array_elements($1::jsonb) x`,
    [j(dataset.prefectures)],
  ),
  sql.query(
    `insert into comparisons (id, name, aggregation_level, display_default, data)
     select x->>'id', x->>'name', x->>'aggregation_level', x->>'display_default', x from jsonb_array_elements($1::jsonb) x`,
    [j(dataset.comparisons)],
  ),
  sql.query(
    `insert into municipalities (code, pref_code, name, kind, tokutei_flags)
     select code, pref_code, name, kind, tokutei_flags
     from jsonb_to_recordset($1::jsonb) as t(code text, pref_code text, name text, kind text, tokutei_flags text)`,
    [j(munis)],
  ),
  sql.query(
    `insert into comparison_municipalities (comparison_id, municipality_code)
     select key, value->>'code' from jsonb_each($1::jsonb)`,
    [j(MUNICIPALITY_LINKS)],
  ),
  sql.query(
    `insert into cost_observations (comparison_id, municipality_code, pref_code, label, side, fiscal_year, amount_yen, basis)
     select comparison_id, municipality_code, pref_code, label, side, fiscal_year, amount_yen, basis
     from jsonb_to_recordset($1::jsonb) as t(comparison_id text, municipality_code text, pref_code text, label text,
       side text, fiscal_year int, amount_yen bigint, basis text)`,
    [j(obs)],
  ),
  sql.query(
    `insert into direction_evidence (id, pref_code, direction, ratio_min, ratio_max, text, source_ids)
     select id, pref_code, direction, ratio_min, ratio_max, text, array(select jsonb_array_elements_text(source_ids))
     from jsonb_to_recordset($1::jsonb) as t(id text, pref_code text, direction text, ratio_min numeric, ratio_max numeric, text text, source_ids jsonb)`,
    [j(evidence)],
  ),
  sql.query(
    `insert into finance_categories (key, label, description, sort)
     select x->>'key', x->>'label', x->>'description', o::int from jsonb_array_elements($1::jsonb) with ordinality as a(x, o)`,
    [j(finance.categories)],
  ),
  sql.query(
    `insert into finance_series (municipality_code, series, label, description, time_series_allowed)
     select municipality_code, series, label, description, time_series_allowed
     from jsonb_to_recordset($1::jsonb) as t(municipality_code text, series text, label text, description text, time_series_allowed boolean)`,
    [j(finance.series)],
  ),
  sql.query(
    `insert into finance_municipality_notes (municipality_code, summary, notes)
     select municipality_code, summary, notes from jsonb_to_recordset($1::jsonb) as t(municipality_code text, summary text, notes jsonb)`,
    [j(finance.municipalities)],
  ),
  sql.query(
    `insert into municipal_finance (id, municipality_code, series, fiscal_year, cost_category, amount_kind, amount_yen, status,
       carryover_included_yen, subsidy_revenue_yen, general_fund_yen, source_url, source_page, source_label, note)
     select id, municipality_code, series, fiscal_year, cost_category, amount_kind, amount_yen, status,
       carryover_included_yen, subsidy_revenue_yen, general_fund_yen, source_url, source_page, source_label, note
     from jsonb_to_recordset($1::jsonb) as t(id text, municipality_code text, series text, fiscal_year int, cost_category text,
       amount_kind text, amount_yen bigint, status text, carryover_included_yen bigint, subsidy_revenue_yen bigint,
       general_fund_yen bigint, source_url text, source_page int, source_label text, note text)`,
    [j(finance.rows)],
  ),
  sql.query(
    `insert into municipal_status (municipality_code, sort, status_label, migration, gov_cloud, cost, unconfirmed, unverified, sources)
     select x->>'code', o::int, x->>'status_label', x->>'migration', x->>'gov_cloud', x->>'cost', x->>'unconfirmed', x->'unverified', x->'sources'
     from jsonb_array_elements($1::jsonb) with ordinality as a(x, o)`,
    [j(status.municipalities)],
  ),
  sql.query(
    `insert into municipal_status_amounts (id, municipality_code, item, fiscal_year, amount_kind, amount_yen, source_url, source_label, source_page, note)
     select id, code, item, fiscal_year, amount_kind, amount_yen, source_url, source_label, source_page, note
     from jsonb_to_recordset($1::jsonb) as t(id text, code text, item text, fiscal_year int, amount_kind text, amount_yen bigint,
       source_url text, source_label text, source_page int, note text)`,
    [j(status.amounts)],
  ),
  sql.query(
    `insert into survey_prefectures (pref_code, name, as_of, status, summary, notes, municipality_count)
     select pref_code, name, as_of::date, status, summary, notes, municipality_count
     from jsonb_to_recordset($1::jsonb) as t(pref_code text, name text, as_of text, status text, summary text, notes jsonb, municipality_count int)`,
    [j(surveys.prefectures)],
  ),
  sql.query(
    `insert into survey_municipalities (municipality_code, pref_code, status, note, source_url)
     select code, pref_code, status, note, source_url
     from jsonb_to_recordset($1::jsonb) as t(code text, pref_code text, status text, note text, source_url text)`,
    [j(surveys.municipalities)],
  ),
  sql.query(
    `insert into survey_records (id, municipality_code, fiscal_year, fiscal_year_label, item, amount_yen, original_value, original_unit,
       basis, basis_label, flow, cost_category, aggregation_role, parent_id, period, source_url, source_page, note, exclude_reason)
     select id, municipality_code, fiscal_year, fiscal_year_label, item, amount_yen, original_value, original_unit,
       basis, basis_label, flow, cost_category, aggregation_role, parent_id, period, source_url, source_page, note, exclude_reason
     from jsonb_to_recordset($1::jsonb) as t(id text, municipality_code text, fiscal_year int, fiscal_year_label text, item text,
       amount_yen bigint, original_value text, original_unit text, basis text, basis_label text, flow text, cost_category text,
       aggregation_role text, parent_id text, period text, source_url text, source_page text, note text, exclude_reason text)`,
    [j(surveys.records)],
  ),
  sql.query(
    `insert into survey_funding (record_id, category, amount_yen, note)
     select record_id, category, amount_yen, note from jsonb_to_recordset($1::jsonb) as t(record_id text, category text, amount_yen bigint, note text)`,
    [j(surveys.funding)],
  ),
  sql.query(
    `insert into survey_year_coverage (municipality_code, fiscal_year, status)
     select municipality_code, fiscal_year, status from jsonb_to_recordset($1::jsonb) as t(municipality_code text, fiscal_year int, status text)`,
    [j(surveys.coverage)],
  ),
]);

// DBのビューとアプリの計算を突き合わせる
const dbFy = (await sql.query("select fiscal_year, total_yen::text, count from fiscal_year_totals")) as { fiscal_year: number; total_yen: string; count: number }[];
const appFy = fiscalYearTotals(obs);
const fyOk = dbFy.length === appFy.length && appFy.every((t, i) => dbFy[i].fiscal_year === t.fiscal_year && Number(dbFy[i].total_yen) === t.total_yen && dbFy[i].count === t.count);
const dbPair = (await sql.query("select before_fiscal_year, after_fiscal_year, before_yen::text, after_yen::text from paired_totals")) as { before_yen: string; after_yen: string }[];
const appPair = pairedTotals(obs);
const pairOk = dbPair.length === appPair.length && appPair.every((t, i) => Number(dbPair[i].before_yen) === t.before_yen && Number(dbPair[i].after_yen) === t.after_yen);
const counts = await sql.query(
  "select (select count(*) from sources) s, (select count(*) from prefectures) p, (select count(*) from comparisons) c, (select count(*) from municipalities) m, (select count(*) from cost_observations) o, (select count(*) from direction_evidence) e, (select count(*) from municipal_finance) f, (select count(*) from survey_prefectures) sp, (select count(*) from survey_municipalities) sm, (select count(*) from survey_records) sr, (select count(*) from survey_year_coverage) sc, (select count(*) from survey_funding) sf, (select count(*) from municipal_status) ms, (select count(*) from municipal_status_amounts) ma",
);
console.log("件数", counts[0]);
console.log("年度別合計", dbFy.map((t) => `${t.fiscal_year}年度 ${Number(t.total_yen).toLocaleString()}円（${t.count}件）`).join(" / "));
if (!fyOk || !pairOk) throw new Error("DBの合計とアプリの計算が一致しません");
console.log("DBの合計とアプリの計算は一致しました");
