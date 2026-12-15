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

const sql = neon(url);
const schema = fs.readFileSync(path.join(root, "db/schema.sql"), "utf8");
for (const stmt of schema.split(/;\s*$/m).map((s) => s.trim()).filter((s) => s && !/^(--[^\n]*\n?)*$/.test(s))) {
  await sql.query(stmt);
}

const j = (v: unknown) => JSON.stringify(v);
await sql.transaction([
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
]);

// DBのビューとアプリの計算を突き合わせる
const dbFy = (await sql.query("select fiscal_year, total_yen::text, count from fiscal_year_totals")) as { fiscal_year: number; total_yen: string; count: number }[];
const appFy = fiscalYearTotals(obs);
const fyOk = dbFy.length === appFy.length && appFy.every((t, i) => dbFy[i].fiscal_year === t.fiscal_year && Number(dbFy[i].total_yen) === t.total_yen && dbFy[i].count === t.count);
const dbPair = (await sql.query("select before_fiscal_year, after_fiscal_year, before_yen::text, after_yen::text from paired_totals")) as { before_yen: string; after_yen: string }[];
const appPair = pairedTotals(obs);
const pairOk = dbPair.length === appPair.length && appPair.every((t, i) => Number(dbPair[i].before_yen) === t.before_yen && Number(dbPair[i].after_yen) === t.after_yen);
const counts = await sql.query(
  "select (select count(*) from sources) s, (select count(*) from prefectures) p, (select count(*) from comparisons) c, (select count(*) from municipalities) m, (select count(*) from cost_observations) o",
);
console.log("件数", counts[0]);
console.log("年度別合計", dbFy.map((t) => `${t.fiscal_year}年度 ${Number(t.total_yen).toLocaleString()}円（${t.count}件）`).join(" / "));
if (!fyOk || !pairOk) throw new Error("DBの合計とアプリの計算が一致しません");
console.log("DBの合計とアプリの計算は一致しました");
