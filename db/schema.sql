-- 自治体システム標準化 費用の見える化 のテーブル（Neon / PostgreSQL）
-- 元データは data/*.json。tools/seed.ts が検証してから入れ直す。

create table if not exists app_meta (
  key text primary key,
  value jsonb not null
);

create table if not exists sources (
  id text primary key,
  url text not null,
  title text,
  reference_label text,
  accessed_on date,
  data jsonb not null
);

create table if not exists prefectures (
  code char(2) primary key,
  name text not null,
  coverage_status text not null,
  data jsonb not null
);

create table if not exists comparisons (
  id text primary key,
  name text not null,
  aggregation_level text not null,
  display_default text not null,
  data jsonb not null
);

-- 総務省「全国地方公共団体コード」の市区町村（1,741）と、
-- デジタル庁「特定移行支援システム一覧（令和8年3月末時点）」の業務ごとの該当（'1'=該当）
create table if not exists municipalities (
  code char(6) primary key,
  pref_code char(2) not null references prefectures(code),
  name text not null,
  kind text not null,
  tokutei_flags text not null default ''
);

create table if not exists comparison_municipalities (
  comparison_id text not null references comparisons(id),
  municipality_code char(6) not null references municipalities(code),
  primary key (comparison_id, municipality_code)
);

-- 年度と金額がどちらも資料にある値だけ（1行＝1比較レコードの移行前または移行後）
create table if not exists cost_observations (
  id serial primary key,
  comparison_id text not null references comparisons(id),
  municipality_code char(6) references municipalities(code),
  pref_code char(2) not null references prefectures(code),
  label text not null,
  side text not null check (side in ('before', 'after')),
  fiscal_year int not null check (fiscal_year between 2000 and 2100),
  amount_yen bigint not null check (amount_yen >= 0),
  basis text not null check (basis <> 'counterfactual'),
  unique (comparison_id, side)
);

-- 年度ごとの単純合計（含まれる自治体・業務は年度で異なる）
create or replace view fiscal_year_totals as
with b as (
  select fiscal_year, basis, sum(amount_yen) as s
  from cost_observations group by fiscal_year, basis
)
select
  o.fiscal_year,
  sum(o.amount_yen)::bigint as total_yen,
  count(*)::int as count,
  (select jsonb_object_agg(b.basis, b.s) from b where b.fiscal_year = o.fiscal_year) as by_basis,
  array_agg(o.comparison_id order by o.comparison_id) as comparison_ids
from cost_observations o
group by o.fiscal_year
order by o.fiscal_year;

-- 移行前・移行後がそろう組だけの、年度の組み合わせごとの合計
create or replace view paired_totals as
select
  b.fiscal_year as before_fiscal_year,
  a.fiscal_year as after_fiscal_year,
  sum(b.amount_yen)::bigint as before_yen,
  sum(a.amount_yen)::bigint as after_yen,
  count(*)::int as count,
  array_agg(b.comparison_id order by b.comparison_id) as comparison_ids
from cost_observations b
join cost_observations a on a.comparison_id = b.comparison_id and a.side = 'after'
where b.side = 'before'
group by b.fiscal_year, a.fiscal_year
order by b.fiscal_year, a.fiscal_year;
