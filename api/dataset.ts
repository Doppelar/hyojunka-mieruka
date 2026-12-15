// 画面全体で使うデータを Neon から返す。年度別の合計は DB のビュー（fiscal_year_totals / paired_totals）で計算したもの。
import { neon } from "@neondatabase/serverless";

const num = (v: unknown) => (v === null || v === undefined ? null : Number(v));

export async function GET(): Promise<Response> {
  const url = process.env.DATABASE_URL;
  if (!url) return Response.json({ error: "DATABASE_URL が設定されていません" }, { status: 500 });
  const sql = neon(url);
  try {
    const [meta, sources, prefectures, comparisons, observations, fy, pairs, prefMuni] = await Promise.all([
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
    };
    return Response.json(body, { headers: { "Cache-Control": "public, s-maxage=600, stale-while-revalidate=86400" } });
  } catch (e) {
    console.error(e);
    return Response.json({ error: "データベースから読み込めませんでした" }, { status: 502 });
  }
}
