// 都道府県ごとの市町村システム経費調査（一次速報）の判定。DB・画面・テストで共通に使う純粋関数。
// 守ること（各県の data/surveys/NN-*/ の注意事項・指示書）：
// - 未確認・未特定は null／行なしのまま。0埋め・補間・前値の引き継ぎ・予算で決算を埋めることはしない
// - 年度推移・増減は「同じ自治体・同じ項目名・同じ区分（basis）・単年度・歳出」の組だけ
// - 補正の増減・契約額（複数年度）・前年度差額・答弁の概算・単位保留は年間額として比べない
// - 県内合計・順位は作らない。親（独立項目）と内数を足さない
import type { ChangeClass } from "./direction";

export interface SurveyPrefecture {
  pref_code: string;
  name: string;
  as_of: string;
  status: string;
  /** 調査の範囲と結果（資料の注意事項から） */
  summary: string;
  /** 読むときの注意（資料の注意事項・指示書から） */
  notes: string[];
  municipality_count: number;
}

export interface SurveyMunicipality {
  code: string; // 6桁（検査数字つき）
  pref_code: string;
  name: string;
  /** 資料に書かれた確認状況（なければ行から決めた「決算実績あり／予算・契約・答弁のみ／具体額未特定」） */
  status: string;
  note: string;
  source_url: string | null;
}

export interface SurveyRecord {
  id: string;
  municipality_code: string;
  /** null は資料から年度を確定できない額（地図・年度比較には使わない） */
  fiscal_year: number | null;
  fiscal_year_label: string;
  item: string;
  /** null は資料に値はあるが円に換算できない（概数・単位保留）。original_value を見る */
  amount_yen: number | null;
  original_value: string | null;
  original_unit: string | null;
  /** そろえた区分（比較に使う）。basis_label が資料の表記 */
  basis: string;
  basis_label: string;
  flow: "歳出" | "歳入";
  cost_category: string;
  aggregation_role: "独立項目" | "内数";
  parent_id: string | null;
  period: string;
  source_url: string | null;
  source_page: string | null;
  note: string;
  /** null なら年度の合計に入れてよい。文字があれば合計から外す理由（同じ支出の別範囲の行など） */
  exclude_reason: string | null;
}

/** 成果説明書の事業の財源（歳入決算を確かめたものではない） */
export interface SurveyFunding { record_id: string; category: string; amount_yen: number; note: string }

export interface SurveyYearCoverage { municipality_code: string; fiscal_year: number; status: string }

export interface SurveyData {
  prefectures: SurveyPrefecture[];
  municipalities: SurveyMunicipality[];
  records: SurveyRecord[];
  /** 自治体×年度の確認状況（資料に欠測管理表がある県のみ） */
  coverage: SurveyYearCoverage[];
  funding: SurveyFunding[];
}

export const SETTLEMENT = "決算実績";
/** 年度推移・増減に使ってよい区分（年間の額を表すもの） */
export const YEARLY_BASES = ["決算実績", "当初予算", "当初予算案", "予算"];

/** 指示書で、前年度との比較をしてはいけないと明記された組 */
export const EXCLUDED_PAIRS: { code: string; name: string; item: string; prev_year: number; fiscal_year: number; reason: string }[] = [
  {
    code: "104434",
    name: "片品村",
    item: "情報政策事務",
    prev_year: 2024,
    fiscal_year: 2025,
    reason: "2024年度は通常欄29,016,675円と明許繰越15,081,000円が別行（当年度執行の合計は44,097,675円）。通常欄だけで前年度と比べない",
  },
];

export const sourceHref = (r: { source_url: string | null; source_page: string | null }) =>
  !r.source_url ? null
    : r.source_page && /^\d+$/.test(r.source_page) && r.source_url.toLowerCase().includes(".pdf") && !r.source_url.includes("#")
      ? `${r.source_url}#page=${r.source_page}`
      : r.source_url;

export const isYearly = (r: SurveyRecord) =>
  r.fiscal_year !== null && r.amount_yen !== null && r.flow === "歳出" && r.period === "単年度" && YEARLY_BASES.includes(r.basis);

export type YearStatus = "settlement" | "other" | "none";
export const YEAR_STATUS_LABEL: Record<YearStatus, string> = {
  settlement: "この年度の決算額あり",
  other: "予算・契約・答弁などの額のみ",
  none: "この年度の額は未確認",
};

/** その年度に確認できた額の種類。歳出の決算額があれば決算、ほかの記載だけならその他、なければ未確認 */
export function yearStatus(records: SurveyRecord[], code: string, fy: number): YearStatus {
  const rs = records.filter((r) => r.municipality_code === code && r.fiscal_year === fy && r.flow === "歳出");
  if (rs.some((r) => r.basis === SETTLEMENT && r.amount_yen !== null)) return "settlement";
  return rs.length ? "other" : "none";
}

export interface YoyPair {
  code: string;
  item: string;
  basis: string;
  prev: SurveyRecord;
  cur: SurveyRecord;
  ratio: number;
  /** 両年度とも独立項目（親の行）なら地図の色に使う。内数を含む組は表だけ */
  topLevel: boolean;
}
export interface ExcludedPair { code: string; item: string; fiscal_year: number; reason: string }

/** 選んだ年度とその前年度で、同じ自治体・同じ項目名・同じ区分・単年度の額がそろう組 */
export const yoyPairs = (records: SurveyRecord[], fy: number) => pairsBetween(records, fy - 1, fy);

/** 年度 a と年度 b で、同じ自治体・同じ項目名・同じ区分・単年度の額がそろう組（ratio は b÷a） */
export function pairsBetween(records: SurveyRecord[], a: number, fy: number): { pairs: YoyPair[]; excluded: ExcludedPair[] } {
  const pairs: YoyPair[] = [];
  const excluded: ExcludedPair[] = [];
  for (const cur of records) {
    if (cur.fiscal_year !== fy || !isYearly(cur)) continue;
    const prevs = records.filter(
      (p) => p.municipality_code === cur.municipality_code && p.fiscal_year === a && p.item === cur.item && p.basis === cur.basis && isYearly(p),
    );
    if (prevs.length !== 1) continue; // 同名の行が複数あるときは対応がつかないので比べない
    const prev = prevs[0];
    const ex = EXCLUDED_PAIRS.find((e) => e.code === cur.municipality_code && e.item === cur.item && e.fiscal_year === fy && e.prev_year === a);
    if (ex) { excluded.push({ code: ex.code, item: ex.item, fiscal_year: fy, reason: ex.reason }); continue; }
    const x = prev.amount_yen as number, y = cur.amount_yen as number;
    if (x === 0 || y === 0) {
      excluded.push({
        code: cur.municipality_code, item: cur.item, fiscal_year: fy,
        reason: `支出0円の年度があるため比べません（費用削減とは判定しません）。${(y === 0 ? cur : prev).note}`,
      });
      continue;
    }
    if (x < 0 || y < 0) continue;
    pairs.push({
      code: cur.municipality_code,
      item: cur.item,
      basis: cur.basis,
      prev,
      cur,
      ratio: y / x,
      topLevel: prev.aggregation_role === "独立項目" && cur.aggregation_role === "独立項目",
    });
  }
  return { pairs, excluded };
}

// ---- 年度ごとの合計（収録した市町村の額の単純合計） ----
// 数えるのは：年度がある・円の額がある・歳出・単年度・親の行（内数は親に含まれるので数えない）・年間の額の区分・合計から外す理由がない行。
// 決算と予算は別々に足す（同じ年度の決算と予算を足さない）。基金積立は費用ではないので数えず、親に基金積立の内数があればその分を引く。
export type TotalGroup = "settlement" | "budget";
export const TOTAL_GROUP_LABEL: Record<TotalGroup, string> = { settlement: "決算", budget: "予算（当初予算など）" };
export const groupOf = (basis: string): TotalGroup | null =>
  basis === "決算実績" ? "settlement" : ["当初予算", "当初予算案", "予算"].includes(basis) ? "budget" : null;
export const isFund = (r: SurveyRecord) => r.cost_category === "基金積立";

export function countable(r: SurveyRecord): boolean {
  return r.fiscal_year !== null && r.amount_yen !== null && r.flow === "歳出" && r.period === "単年度"
    && r.aggregation_role === "独立項目" && groupOf(r.basis) !== null && r.exclude_reason === null && !isFund(r);
}

/** 合計に入れる額。親の行に基金積立の内数があれば、その分を除く */
export function countedAmount(r: SurveyRecord, records: SurveyRecord[]): number {
  const fund = records.filter((c) => c.parent_id === r.id && isFund(c) && c.amount_yen !== null).reduce((s, c) => s + (c.amount_yen as number), 0);
  return (r.amount_yen as number) - fund;
}

export interface GroupTotal { sum: number; rows: SurveyRecord[]; municipalities: number; prefectures: number }

export function yearTotals(records: SurveyRecord[], prefOf: (code: string) => string): { year: number; groups: Record<TotalGroup, GroupTotal> }[] {
  return surveyYears(records).map((year) => {
    const make = (g: TotalGroup): GroupTotal => {
      const rows = records.filter((r) => r.fiscal_year === year && countable(r) && groupOf(r.basis) === g);
      return {
        sum: rows.reduce((s, r) => s + countedAmount(r, records), 0),
        rows,
        municipalities: new Set(rows.map((r) => r.municipality_code)).size,
        prefectures: new Set(rows.map((r) => prefOf(r.municipality_code))).size,
      };
    };
    return { year, groups: { settlement: make("settlement"), budget: make("budget") } };
  });
}

/** 2つの年度を、両方の年度に同じ項目・同じ区分の額がある行だけで比べる（顔ぶれをそろえた比較） */
export function compareYears(records: SurveyRecord[], a: number, b: number) {
  const { pairs, excluded } = pairsBetween(records, a, b);
  const usable = pairs.filter((p) => p.topLevel && countable(p.prev) && countable(p.cur));
  const by = (g: TotalGroup) => {
    const ps = usable.filter((p) => groupOf(p.basis) === g);
    const from = ps.reduce((s, p) => s + countedAmount(p.prev, records), 0);
    const to = ps.reduce((s, p) => s + countedAmount(p.cur, records), 0);
    return { pairs: ps, from, to, ratio: from > 0 ? to / from : null, municipalities: new Set(ps.map((p) => p.code)).size };
  };
  return { settlement: by("settlement"), budget: by("budget"), excluded };
}

/** 地図の色。親の行（独立項目）の組だけで決める。平均はとらず、増加は最小の倍率で段階分け */
export function classifyPairs(pairs: YoyPair[]): { cls: ChangeClass; minRatio: number | null } {
  const top = pairs.filter((p) => p.topLevel);
  if (top.length === 0) return { cls: "none", minRatio: null };
  const up = top.filter((p) => p.ratio > 1);
  const down = top.filter((p) => p.ratio < 1);
  if (up.length && down.length) return { cls: "mixed", minRatio: null };
  if (down.length) return { cls: "dec", minRatio: null };
  if (!up.length) return { cls: "none", minRatio: null }; // 全く同額
  const min = Math.min(...up.map((p) => p.ratio));
  return { cls: min >= 2 ? "inc3" : min >= 1.5 ? "inc2" : "inc1", minRatio: min };
}

export const SURVEY_CHANGE_LEGEND: { cls: ChangeClass; label: string }[] = [
  { cls: "inc3", label: "増加（2倍以上）" },
  { cls: "inc2", label: "増加（1.5〜2倍未満）" },
  { cls: "inc1", label: "増加（1.5倍未満）" },
  { cls: "mixed", label: "増加と減少が混在" },
  { cls: "dec", label: "減少" },
  { cls: "none", label: "前年度と比べられる同じ費目の額なし" },
];

/** その自治体・その年度の行を、親→内数の順に並べる（depth は字下げの段）。fy=null は年度未確定の行 */
export function recordTree(records: SurveyRecord[], code: string, fy: number | null): (SurveyRecord & { depth: number })[] {
  const rs = records.filter((r) => r.municipality_code === code && r.fiscal_year === fy);
  const ids = new Set(rs.map((r) => r.id));
  const out: (SurveyRecord & { depth: number })[] = [];
  const walk = (parent: string | null, depth: number) => {
    for (const r of rs) {
      const isRoot = parent === null ? !r.parent_id || !ids.has(r.parent_id) : r.parent_id === parent;
      if (isRoot) { out.push({ ...r, depth }); walk(r.id, depth + 1); }
    }
  };
  walk(null, 0);
  return out;
}

/** 年度推移の表：同じ項目名・同じ区分ごとに、年度→行（ない年度は null＝未確認） */
export function itemSeries(records: SurveyRecord[], code: string, years: number[]) {
  const rs = records.filter((r) => r.municipality_code === code && r.fiscal_year !== null);
  const keys: { item: string; basis: string; period: string }[] = [];
  for (const r of rs) if (!keys.some((k) => k.item === r.item && k.basis === r.basis && k.period === r.period)) keys.push({ item: r.item, basis: r.basis, period: r.period });
  return keys.map((k) => ({
    ...k,
    byYear: years.map((y) => rs.find((r) => r.item === k.item && r.basis === k.basis && r.period === k.period && r.fiscal_year === y) ?? null),
  }));
}

export const surveyYears = (records: SurveyRecord[]) =>
  [...new Set(records.map((r) => r.fiscal_year).filter((y): y is number => y !== null))].sort((a, b) => a - b);

/** 行の金額の表示。円にできない値は原数値と単位をそのまま見せる */
export function amountText(r: Pick<SurveyRecord, "amount_yen" | "original_value" | "original_unit">): string {
  if (r.amount_yen !== null) return formatManYen(r.amount_yen);
  return `${r.original_value ?? "値なし"}（${r.original_unit ?? "単位不明"}・円に換算していません）`;
}

/** 円を「1億4,000万円」等にする。マイナス（補正減額）は「−」をつける */
export function formatManYen(yen: number): string {
  const sign = yen < 0 ? "−" : "";
  const a = Math.abs(yen);
  const oku = Math.floor(a / 1e8);
  const man = Math.floor((a % 1e8) / 1e4);
  const rest = a % 1e4;
  const parts = [oku ? `${oku}億` : "", man ? `${man.toLocaleString()}万` : "", rest ? rest.toLocaleString() : ""].join("");
  return `${sign}${parts || "0"}円`;
}

// ---- 市町村ごとの2年度の比較（関東のページ） ----
// 両方の年度にある同じ項目（親の行・同じ区分）の額を足して比べる。決算どうしで比べられればそれを使い、なければ予算どうし。
export interface MuniChange {
  code: string;
  group: TotalGroup;
  pairs: YoyPair[];
  from: number;
  to: number;
  ratio: number;
  cls: ChangeClass;
}

export const changeClassOf = (ratio: number): ChangeClass =>
  ratio >= 2 ? "inc3" : ratio >= 1.5 ? "inc2" : ratio > 1 ? "inc1" : ratio < 1 ? "dec" : "none";

export function muniChanges(records: SurveyRecord[], a: number, b: number): Map<string, MuniChange> {
  const { pairs } = pairsBetween(records, a, b);
  const usable = pairs.filter((p) => p.topLevel && countable(p.prev) && countable(p.cur));
  const out = new Map<string, MuniChange>();
  for (const code of new Set(usable.map((p) => p.code))) {
    const mine = usable.filter((p) => p.code === code);
    const group: TotalGroup = mine.some((p) => groupOf(p.basis) === "settlement") ? "settlement" : "budget";
    const ps = mine.filter((p) => groupOf(p.basis) === group);
    const from = ps.reduce((s, p) => s + countedAmount(p.prev, records), 0);
    const to = ps.reduce((s, p) => s + countedAmount(p.cur, records), 0);
    if (from <= 0) continue;
    out.set(code, { code, group, pairs: ps, from, to, ratio: to / from, cls: changeClassOf(to / from) });
  }
  return out;
}

export const KANTO_LEGEND: { cls: ChangeClass | "nodata" | "nosurvey"; label: string }[] = [
  { cls: "inc3", label: "2倍以上に増えた" },
  { cls: "inc2", label: "1.5〜2倍に増えた" },
  { cls: "inc1", label: "増えた（1.5倍未満）" },
  { cls: "dec", label: "減った" },
  { cls: "nodata", label: "比べられる数字がまだない" },
  { cls: "nosurvey", label: "調査データなし（東京都・神奈川県）" },
];
