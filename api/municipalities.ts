// 都道府県内の市区町村（総務省コード表）と、特定移行支援システムの該当業務、関連する比較レコードを返す。
import { neon } from "@neondatabase/serverless";

export async function GET(request: Request): Promise<Response> {
  const pref = new URL(request.url).searchParams.get("pref") ?? "";
  if (!/^(0[1-9]|[1-3][0-9]|4[0-7])$/.test(pref)) {
    return Response.json({ error: "pref は 01〜47 で指定してください" }, { status: 400 });
  }
  const url = process.env.DATABASE_URL;
  if (!url) return Response.json({ error: "DATABASE_URL が設定されていません" }, { status: 500 });
  const sql = neon(url);
  try {
    const rows = await sql`
      select m.code, m.name, m.kind, m.tokutei_flags,
        coalesce(array_agg(cm.comparison_id order by cm.comparison_id) filter (where cm.comparison_id is not null), '{}') as comparison_ids
      from municipalities m
      left join comparison_municipalities cm on cm.municipality_code = m.code
      where m.pref_code = ${pref}
      group by m.code
      order by m.code`;
    return Response.json(
      { pref, municipalities: rows },
      { headers: { "Cache-Control": "public, s-maxage=600, stale-while-revalidate=86400" } },
    );
  } catch (e) {
    console.error(e);
    return Response.json({ error: "データベースから読み込めませんでした" }, { status: 502 });
  }
}
