// 画面全体で使うデータを Neon から返す。年度別の合計は DB のビュー（fiscal_year_totals / paired_totals）で計算したもの。
import { neon } from "@neondatabase/serverless";

const num = (v: unknown) => (v === null || v === undefined ? null : Number(v));

export async function GET(): Promise<Response> {
  const url = process.env.DATABASE_URL;
  if (!url) return Response.json({ error: "DATABASE_URL が設定されていません" }, { status: 500 });
  const sql = neon(url);
  try {
    const [meta, sources, prefectures, comparisons, observations, fy, pairs, prefMuni, evidence, fCats, fSeries, fNotes, fRows, gSurvey, gMunis, gRecs] = await Promise.all([
      sql`select key, value from app_meta`,
      sql`select data from sources order by id`,
      sql`select data from prefectures order by code`,
      sql`select data from comparisons order by id`,
      sql`select comparison_id, label, municipality_code, pref_code, side, fiscal_year, amount_yen::text, basis
          from cost_observations order by fiscal_year, comparison_id, side`,
      sql`select fiscal_year, total_yen::text, count, by_basis, comparison_ids from fiscal_year_totals`,
      sql`select before_fiscal_year, after_fiscal_year, before_yen::text, after_yen::text, count, comparison_ids from paired_totals`,
      sql`select pref_code,
            count(*)::int as municipalities,
            count(*) filter (where tokutei_flags like '%1%')::int as tokutei_municipalities,
            coalesce(sum(length(replace(tokutei_flags, '0', ''))), 0)::int as tokutei_systems
          from municipalities group by pref_code order by pref_code`,
      sql`select id, pref_code, direction, ratio_min::text, ratio_max::text, text, source_ids from direction_evidence order by id`,
      sql`select key, label, description from finance_categories order by sort`,
      sql`select municipality_code, series, label, description, time_series_allowed from finance_series order by municipality_code, series`,
      sql`select n.municipality_code, m.name, m.pref_code, n.summary, n.notes
          from finance_municipality_notes n join municipalities m on m.code = n.municipality_code order by n.municipality_code`,
      sql`select id, municipality_code, series, fiscal_year, cost_category, amount_kind, amount_yen::text, status,
            carryover_included_yen::text, subsidy_revenue_yen::text, general_fund_yen::text, source_url, source_page, source_label, note
          from municipal_finance order by municipality_code, series, fiscal_year`,
      sql`select to_char(as_of, 'YYYY-MM-DD') as as_of, status from gunma_survey`,
      sql`select g.municipality_code as code, m.name, g.status, g.actual_fiscal_years, g.numeric_records, g.source_url, g.note
          from gunma_municipalities g join municipalities m on m.code = g.municipality_code order by g.municipality_code`,
      sql`select id, municipality_code, fiscal_year, item, amount_yen::text, basis, cost_category, aggregation_role, parent_id,
            period, tax_basis, source_url, source_page, note
          from gunma_cost_records order by municipality_code, fiscal_year, id`,
    ]);
    const m = Object.fromEntries(meta.map((r) => [r.key, r.value]));
    const body = {
      metadata: m.metadata,
      gyomu: m.gyomu,
      sources: sources.map((r) => r.data),
      prefectures: prefectures.map((r) => r.data),
      comparisons: comparisons.map((r) => r.data),
      observations: observations.map((r) => ({ ...r, amount_yen: num(r.amount_yen) })),
      fiscalTotals: fy.map((r) => ({
        ...r,
        total_yen: num(r.total_yen),
        by_basis: Object.fromEntries(Object.entries(r.by_basis ?? {}).map(([k, v]) => [k, Number(v)])),
      })),
      pairedTotals: pairs.map((r) => ({ ...r, before_yen: num(r.before_yen), after_yen: num(r.after_yen) })),
      prefMunicipalities: prefMuni,
      directionEvidence: evidence.map((r) => ({ ...r, ratio_min: num(r.ratio_min), ratio_max: num(r.ratio_max) })),
      finance: {
        categories: fCats,
        series: fSeries,
        municipalities: fNotes,
        rows: fRows.map((r) => ({
          ...r,
          amount_yen: num(r.amount_yen),
          carryover_included_yen: num(r.carryover_included_yen),
          subsidy_revenue_yen: num(r.subsidy_revenue_yen),
          general_fund_yen: num(r.general_fund_yen),
        })),
      },
      gunma: {
        as_of: gSurvey[0]?.as_of ?? null,
        status: gSurvey[0]?.status ?? null,
        municipalities: gMunis,
        records: gRecs.map((r) => ({ ...r, amount_yen: num(r.amount_yen) })),
      },
    };
    return Response.json(body, { headers: { "Cache-Control": "public, s-maxage=600, stale-while-revalidate=86400" } });
  } catch (e) {
    console.error(e);
    return Response.json({ error: "データベースから読み込めませんでした" }, { status: 502 });
  }
}
