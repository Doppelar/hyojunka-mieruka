// 画面2の絞り込みと区分け。1レコードは1件として数える（四国合同調査は4県に属しても1件）。
import type { AggregationLevel, Basis, Comparison } from "./types";

export interface Filters {
  pref: string; // 都道府県コード。"" はすべて
  query: string; // 自治体名・地域名
  costScope: string; // 費用範囲（対象費目）
  valueKind: "" | Basis; // 値の種類（移行前・移行後のどちらかが該当）
  level: "" | AggregationLevel; // 比較単位
  showCounterfactual: boolean; // 旧システムを継続した場合との比較を出すか
}

export const EMPTY_FILTERS: Filters = {
  pref: "",
  query: "",
  costScope: "",
  valueKind: "",
  level: "",
  showCounterfactual: false,
};

export const isCounterfactual = (c: Comparison) =>
  c.before_basis === "counterfactual" || c.after_basis === "counterfactual";

/** 画面2の対象（全国推計・中核市の集計は画面1の独立パネルで扱う） */
export const compareUniverse = (all: Comparison[]) => all.filter((c) => c.display_default !== "national_panel");

export function applyFilters(all: Comparison[], f: Filters): Comparison[] {
  const q = f.query.trim().toLowerCase();
  return compareUniverse(all).filter((c) => {
    if (isCounterfactual(c) && !f.showCounterfactual) return false;
    if (f.pref && !c.prefecture_codes.includes(f.pref)) return false;
    if (q && !`${c.name} ${c.prefecture_label}`.toLowerCase().includes(q)) return false;
    if (f.costScope && c.cost_scope !== f.costScope) return false;
    if (f.valueKind && c.before_basis !== f.valueKind && c.after_basis !== f.valueKind) return false;
    if (f.level && c.aggregation_level !== f.level) return false;
    return true;
  });
}

export interface Groups {
  municipalAmounts: Comparison[]; // 金額が両方ある・自治体全体相当
  businessAmounts: Comparison[]; // 金額が両方ある・特定業務
  ratioOnly: Comparison[]; // 倍率・増加額のみの自治体事例
  surveys: Comparison[]; // 都道府県・地域の調査
  counterfactual: Comparison[]; // 旧システム継続の仮定との比較
}

export function groupComparisons(rows: Comparison[]): Groups {
  const g: Groups = { municipalAmounts: [], businessAmounts: [], ratioOnly: [], surveys: [], counterfactual: [] };
  for (const c of rows) {
    if (isCounterfactual(c)) g.counterfactual.push(c);
    else if (c.aggregation_level === "prefecture_survey" || c.aggregation_level === "regional_survey") g.surveys.push(c);
    else if (c.display_default === "municipal_amounts" && c.before_amount_yen !== null && c.after_amount_yen !== null) {
      if (c.aggregation_level === "municipality_business") g.businessAmounts.push(c);
      else g.municipalAmounts.push(c);
    } else g.ratioOnly.push(c);
  }
  return g;
}

export const groupCount = (g: Groups) =>
  g.municipalAmounts.length + g.businessAmounts.length + g.ratioOnly.length + g.surveys.length + g.counterfactual.length;

/** 絞り込みの選択肢（データにある値だけ） */
export function filterOptions(all: Comparison[]) {
  const u = compareUniverse(all);
  const uniq = <T,>(xs: T[]) => [...new Set(xs)];
  return {
    prefCodes: uniq(u.flatMap((c) => c.prefecture_codes)).sort(),
    costScopes: uniq(u.map((c) => c.cost_scope).filter((s): s is string => !!s)),
    bases: uniq(u.flatMap((c) => [c.before_basis, c.after_basis])),
    levels: uniq(u.map((c) => c.aggregation_level)),
  };
}
