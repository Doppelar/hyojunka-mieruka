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

-- 都道府県データの記載（比較レコードにしていないもの）のうち、増減の向きが書かれているもの
create table if not exists direction_evidence (
  id text primary key,
  pref_code char(2) not null references prefectures(code),
  direction text not null check (direction in ('increase', 'decrease', 'flat')),
  ratio_min numeric,
  ratio_max numeric,
  text text not null,
  source_ids text[] not null
);

-- 自治体の年度別の財政データ（費目・金額の区分・財源つき）
create table if not exists finance_categories (
  key text primary key,
  label text not null,
  description text not null,
  sort int not null
);

create table if not exists finance_series (
  municipality_code char(6) not null references municipalities(code),
  series text not null,
  label text not null,
  description text not null,
  time_series_allowed boolean not null,
  primary key (municipality_code, series)
);

create table if not exists finance_municipality_notes (
  municipality_code char(6) primary key references municipalities(code),
  summary text not null,
  notes jsonb not null
);

-- amount_yen が null の行は「未確認」または「公開資料で確認できず」。0 は入れない
create table if not exists municipal_finance (
  id text primary key,
  municipality_code char(6) not null,
  series text not null,
  fiscal_year int not null check (fiscal_year between 2000 and 2100),
  cost_category text not null references finance_categories(key),
  amount_kind text not null check (amount_kind in ('initial_budget', 'revised_budget', 'settlement')),
  amount_yen bigint check (amount_yen >= 0),
  status text not null check (status in ('confirmed', 'unconfirmed', 'not_found')),
  carryover_included_yen bigint check (carryover_included_yen >= 0),
  subsidy_revenue_yen bigint check (subsidy_revenue_yen >= 0),
  general_fund_yen bigint check (general_fund_yen >= 0),
  source_url text,
  source_page int,
  source_label text,
  note text,
  check ((status = 'confirmed') = (amount_yen is not null)),
  check (status <> 'confirmed' or source_url is not null),
  foreign key (municipality_code, series) references finance_series(municipality_code, series),
  unique (municipality_code, series, fiscal_year, cost_category, amount_kind)
);

-- 県別の市町村システム経費調査（一次速報）。data/surveys/ から tools/surveys.ts でそろえて入れる
create table if not exists survey_prefectures (
  pref_code char(2) primary key,
  name text not null,
  as_of date not null,
  status text not null,
  summary text not null,
  notes jsonb not null,
  municipality_count int not null
);

create table if not exists survey_municipalities (
  municipality_code char(6) primary key references municipalities(code),
  pref_code char(2) not null references survey_prefectures(pref_code),
  status text not null,
  note text not null,
  source_url text
);

-- 金額は資料で確かめられた行だけ。円にできない値は amount_yen を null にして原数値を残す（0や推測で埋めない）
create table if not exists survey_records (
  id text primary key,
  municipality_code char(6) not null references survey_municipalities(municipality_code),
  fiscal_year int check (fiscal_year between 2000 and 2100),
  fiscal_year_label text not null,
  item text not null,
  amount_yen bigint,
  original_value text,
  original_unit text,
  basis text not null,
  basis_label text not null,
  flow text not null check (flow in ('歳出', '歳入')),
  cost_category text not null,
  aggregation_role text not null check (aggregation_role in ('独立項目', '内数')),
  parent_id text references survey_records(id) deferrable initially deferred,
  period text not null,
  source_url text not null,
  source_page text,
  note text not null,
  check (amount_yen is not null or original_value is not null),
  check (amount_yen is null or amount_yen >= 0 or basis = '補正予算減額'),
  check ((aggregation_role = '内数') = (parent_id is not null))
);

alter table survey_records add column if not exists exclude_reason text;

-- 成果説明書の事業の財源（歳入決算を確かめたものではない）
create table if not exists survey_funding (
  record_id text not null references survey_records(id),
  category text not null,
  amount_yen bigint not null check (amount_yen >= 0),
  note text not null
);

create table if not exists survey_year_coverage (
  municipality_code char(6) not null references survey_municipalities(municipality_code),
  fiscal_year int not null,
  status text not null,
  primary key (municipality_code, fiscal_year)
);

-- 自治体ごとの移行状況（文章）と、公表資料で金額・ページを確かめた経費。調査メモ（出典未照合）は unverified に分けて持つ
create table if not exists municipal_status (
  municipality_code char(6) primary key references municipalities(code),
  sort int not null,
  status_label text not null,
  migration text not null,
  cost text not null,
  unconfirmed text not null,
  unverified jsonb not null,
  sources jsonb not null
);

alter table municipal_status add column if not exists gov_cloud text not null default '';

-- amount_yen は確認できた金額だけ（0 や推測値は入れない）。出典URLは必須
create table if not exists municipal_status_amounts (
  id text primary key,
  municipality_code char(6) not null references municipal_status(municipality_code),
  item text not null,
  fiscal_year int check (fiscal_year between 2000 and 2100),
  amount_kind text not null check (amount_kind in ('initial_budget', 'revised_budget', 'settlement', 'estimate', 'carryover')),
  amount_yen bigint not null check (amount_yen > 0),
  source_url text not null,
  source_label text not null,
  source_page int,
  note text
);

-- 既にあるテーブルにも区分「繰越明許費」を許す
alter table municipal_status_amounts drop constraint if exists municipal_status_amounts_amount_kind_check;
alter table municipal_status_amounts add constraint municipal_status_amounts_amount_kind_check check (amount_kind in ('initial_budget', 'revised_budget', 'settlement', 'estimate', 'carryover'));
