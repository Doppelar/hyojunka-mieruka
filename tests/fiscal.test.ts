import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { fiscalYearTotals, MUNICIPALITY_LINKS, observationsFrom, pairedTotals } from "../src/fiscal";
import { validateApi } from "../src/validate";
import type { Comparison } from "../src/types";
import { fileURLToPath } from "node:url";
import { loadSurveys } from "../tools/surveys";

const read = (f: string) => JSON.parse(readFileSync(new URL(`../data/${f}`, import.meta.url), "utf8"));
const comparisons = read("comparisons.json") as Comparison[];
const obs = observationsFrom(comparisons);

describe("年度別の観測値", () => {
  it("年度と金額が両方ある値だけを入れる（10件）", () => {
    expect(obs).toHaveLength(10);
    for (const o of obs) {
      expect(Number.isInteger(o.fiscal_year)).toBe(true);
      expect(Number.isInteger(o.amount_yen)).toBe(true);
    }
  });
  it("岩内町の移行前（金額なし）と横浜市・税の旧システム継続の仮定値は入れない", () => {
    expect(obs.find((o) => o.comparison_id === "C004" && o.side === "before")).toBeUndefined();
    expect(obs.find((o) => o.comparison_id === "C004" && o.side === "after")?.amount_yen).toBe(95466000);
    expect(obs.find((o) => o.comparison_id === "C013" && o.side === "before")).toBeUndefined();
    expect(obs.every((o) => o.basis !== "counterfactual")).toBe(true);
  });
  it("年度のない値（函館市・浜松市）や全国推計・地域調査は入れない", () => {
    const ids = new Set(obs.map((o) => o.comparison_id));
    for (const id of ["C001", "C002", "C003", "C005", "C014", "C018", "C019"]) expect(ids.has(id)).toBe(false);
  });
  it("自治体に結びつく値には団体コードが付く", () => {
    expect(obs.find((o) => o.comparison_id === "C006")?.municipality_code).toBe(MUNICIPALITY_LINKS.C006.code);
  });
});

describe("年度ごとの合計", () => {
  it("2018・2023・2026年度の合計", () => {
    const t = fiscalYearTotals(obs);
    expect(t.map((x) => [x.fiscal_year, x.total_yen, x.count])).toEqual([
      [2018, 614000000, 2],
      [2023, 484103000, 2],
      [2026, 2396966000, 6],
    ]);
    const y2026 = t[2];
    expect(y2026.by_basis).toEqual({ budget: 1961500000, estimate: 435466000 });
    expect(Object.values(y2026.by_basis).reduce((a, b) => a + (b ?? 0), 0)).toBe(y2026.total_yen);
  });
  it("前後がそろう組は年度の組み合わせごとに合計する", () => {
    const p = pairedTotals(obs);
    expect(p.map((x) => [x.before_fiscal_year, x.after_fiscal_year, x.before_yen, x.after_yen, x.comparison_ids.sort()])).toEqual([
      [2018, 2026, 614000000, 400000000, ["C011", "C012"]],
      [2023, 2026, 484103000, 1201500000, ["C006", "C010"]],
    ]);
  });
});

describe("/api/dataset の検証", () => {
  const base = {
    metadata: read("metadata.json"), comparisons, prefectures: read("prefectures.json"), sources: read("sources.json"),
    gyomu: ["住民基本台帳"], observations: obs, fiscalTotals: fiscalYearTotals(obs), pairedTotals: pairedTotals(obs),
    prefMunicipalities: [{ pref_code: "01", municipalities: 179, tokutei_municipalities: 50, tokutei_systems: 200 }],
    directionEvidence: read("direction-evidence.json"),
    surveys: loadSurveys(fileURLToPath(new URL("..", import.meta.url))),
    status: (({ municipalities, amounts }) => ({ municipalities: municipalities.map((m: object) => ({ ...m, name: "テスト", pref_code: "38" })), amounts }))(read("municipal-status.json")),
    finance: (({ categories, series, municipalities, rows }) => ({ categories, series, municipalities: municipalities.map((m: object) => ({ ...m, name: "高崎市", pref_code: "10" })), rows }))(read("municipal-finance.json")),
  };
  it("正しい応答は通る", () => {
    const r = validateApi(base);
    expect(r.issues).toEqual([]);
    expect(r.data?.observations).toHaveLength(10);
  });
  it("サーバーのエラーや壊れた行はエラー一覧になり、データを返さない", () => {
    expect(validateApi({ error: "データベースから読み込めませんでした" }).data).toBeNull();
    const bad = validateApi({ ...base, observations: [{ ...obs[0], amount_yen: "12" }, { ...obs[1], comparison_id: "C999" }] });
    expect(bad.data).toBeNull();
    expect(bad.issues.map((i) => i.field)).toEqual(expect.arrayContaining(["amount_yen", "comparison_id"]));
  });
  it("未確認の年度に金額（0円など）が入っていたらエラーにする", () => {
    const rows = base.finance.rows.map((r: { id: string }) => (r.id === "T-SP-2021" ? { ...r, amount_yen: 0 } : r));
    const r = validateApi({ ...base, finance: { ...base.finance, rows } });
    expect(r.data).toBeNull();
    expect(r.issues.some((i) => i.recordId === "T-SP-2021")).toBe(true);
  });
  it("移行状況の経費に0円や出典なしの行があればエラーにする", () => {
    const amounts = base.status.amounts.map((a: { id: string }) => (a.id === "MY-IS-2024" ? { ...a, amount_yen: 0 } : a.id === "TO-KK-2026" ? { ...a, source_url: "" } : a));
    const r = validateApi({ ...base, status: { ...base.status, amounts } });
    expect(r.data).toBeNull();
    expect(r.issues.map((i) => i.recordId)).toEqual(expect.arrayContaining(["MY-IS-2024", "TO-KK-2026"]));
  });
  it("県別調査の行で、金額も原数値もない行や親のない内数はエラーにする", () => {
    const records = base.surveys.records.map((r) => (r.id === "gm013" ? { ...r, amount_yen: null, original_value: null } : r.id === "gm008" ? { ...r, parent_id: null } : r));
    const r = validateApi({ ...base, surveys: { ...base.surveys, records } });
    expect(r.data).toBeNull();
    expect(r.issues.map((i) => i.recordId)).toEqual(expect.arrayContaining(["gm013", "gm008"]));
  });
});
