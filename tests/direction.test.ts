import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import {
  classify, evidenceFromComparisons, evidenceFromFinance, evidenceFromSummaries, statusByMunicipality, statusByPref,
  type DirectionEvidenceRow, type FinanceRow,
} from "../src/direction";
import { MUNICIPALITY_LINKS } from "../src/fiscal";
import { yoy } from "../src/views/Finance";
import type { Comparison, Prefecture } from "../src/types";

const read = (f: string) => JSON.parse(readFileSync(new URL(`../data/${f}`, import.meta.url), "utf8"));
const comparisons = read("comparisons.json") as Comparison[];
const prefectures = read("prefectures.json") as Prefecture[];
const summaries = read("direction-evidence.json") as DirectionEvidenceRow[];
const finance = read("municipal-finance.json") as { series: { municipality_code: string; series: string; label: string; time_series_allowed: boolean }[]; rows: FinanceRow[] };
const evidence = [
  ...evidenceFromComparisons(comparisons, MUNICIPALITY_LINKS),
  ...evidenceFromSummaries(summaries),
  ...evidenceFromFinance(finance.rows, finance.series, () => "10", () => "高崎市"),
];
const byPref = statusByPref(evidence, prefectures.map((p) => p.code));
const byMuni = statusByMunicipality(evidence);

describe("増減の根拠", () => {
  it("全国パネル（デジタル庁推計・中核市集計）と旧システム継続の仮定は入れない", () => {
    const ids = evidence.map((e) => e.comparison_id);
    for (const id of ["C001", "C002", "C013"]) expect(ids).not.toContain(id);
  });
  it("範囲は最小・最大で、増加額のみは符号で向きを決める", () => {
    expect(evidence.find((e) => e.comparison_id === "C018")).toMatchObject({ direction: "increase", ratio_min: 1.3, ratio_max: 2.7 });
    expect(evidence.find((e) => e.comparison_id === "C016")).toMatchObject({ direction: "increase", ratio: null });
    expect(evidence.find((e) => e.comparison_id === "C011")?.direction).toBe("decrease");
  });
  it("都道府県データの記載は文章どおりで、出典を持つ", () => {
    for (const s of summaries) {
      expect(prefectures.find((p) => p.code === s.pref_code)?.regional_summary).toBe(s.text);
      expect(s.source_ids.length).toBeGreaterThan(0);
    }
  });
});

describe("都道府県の区分", () => {
  it("神奈川県は増加（戸籍）と減少（住民情報）が混在", () => {
    expect(byPref.get("14")?.cls).toBe("mixed");
  });
  it("増加の濃さは最も小さい倍率で決める（平均ではない）", () => {
    expect(byPref.get("23")).toMatchObject({ cls: "inc1", minRatio: 1.3 }); // 西尾張9市 1.3〜2.7、一宮市 2.34
    expect(byPref.get("13")).toMatchObject({ cls: "inc2", minRatio: 1.6 });
    expect(byPref.get("42")?.cls).toBe("inc3");
    expect(byPref.get("03")).toMatchObject({ cls: "inc1", minRatio: 1.1 });
  });
  it("四国の合同調査は4県すべてに同じ根拠として付く", () => {
    for (const c of ["36", "37", "38", "39"]) expect(byPref.get(c)?.evidence.map((e) => e.key)).toEqual(["C019"]);
  });
  it("文章だけ・別費目だけの増加は倍率なしの区分", () => {
    for (const c of ["11", "15", "27", "10"]) expect(byPref.get(c)?.cls).toBe("incq");
  });
  it("根拠のない県は未確認で、0や減少にしない", () => {
    expect(byPref.get("02")).toMatchObject({ cls: "none", minRatio: null, evidence: [] });
    expect([...byPref.values()].filter((s) => s.cls === "none")).toHaveLength(47 - 19); // 根拠があるのは19都道府県
  });
  it("空の根拠は未確認", () => {
    expect(classify([]).cls).toBe("none");
  });
});

describe("市区町村の区分", () => {
  it("横浜市は混在、長崎市は2倍以上、高崎市は別費目のため倍率なしの増加", () => {
    expect(byMuni.get("141003")?.cls).toBe("mixed");
    expect(byMuni.get("422011")?.cls).toBe("inc3");
    expect(byMuni.get("102024")?.cls).toBe("incq");
  });
});

describe("高崎市の年度別データ", () => {
  const rows = finance.rows;
  it("情報システム経費の決算5年度は整数円のまま", () => {
    const s = rows.filter((r) => r.series === "information_system_expense").map((r) => [r.fiscal_year, r.amount_yen]);
    expect(s).toEqual([[2021, 647312756], [2022, 626108550], [2023, 601238201], [2024, 1076700750], [2025, 981122437]]);
  });
  it("前年度比は資料の値と一致し、2021→2025年度は約51.6％増", () => {
    const s = rows.filter((r) => r.series === "information_system_expense");
    expect(yoy(s[3], s[4])).toBeCloseTo(-8.877, 2);
    expect(yoy(s[2], s[3])).toBeCloseTo(79.0806, 3);
    expect(((s[4].amount_yen as number) / (s[0].amount_yen as number) - 1) * 100).toBeCloseTo(51.57, 1);
  });
  it("標準化対応事業費は当初予算。未確認・確認できずの年度は金額 null（0にしない）", () => {
    const sp = rows.filter((r) => r.series === "standardization_project");
    expect(sp.find((r) => r.fiscal_year === 2024)?.amount_yen).toBe(150713000);
    expect(sp.find((r) => r.fiscal_year === 2025)?.amount_yen).toBe(421803000);
    for (const r of sp.filter((x) => x.status !== "confirmed")) expect(r.amount_yen).toBeNull();
    expect(sp.find((r) => r.fiscal_year === 2026)?.status).toBe("not_found");
    expect(sp.every((r) => r.amount_kind === "initial_budget")).toBe(true);
  });
  it("2025年度の決算には前年度繰越 68,225,300円を含む。補助金・実質負担は null", () => {
    const r = rows.find((x) => x.id === "T-IS-2025") as FinanceRow;
    expect(r.carryover_included_yen).toBe(68225300);
    expect(rows.every((x) => x.subsidy_revenue_yen === null && x.general_fund_yen === null)).toBe(true);
  });
});
