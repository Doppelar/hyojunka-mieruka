import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import { validateDataset } from "../src/validate";
import { changePct, difference, formatChange, formatOku, formatRatio, totalRatio, yenToOku } from "../src/calc";
import { applyFilters, compareUniverse, EMPTY_FILTERS, groupComparisons, groupCount } from "../src/filter";
import { csvCell, toCsv } from "../src/exporters";
import { AmountBars, ComparisonDetail, RatioDots, sourceName, type SourceMap } from "../src/components";
import type { Comparison, Dataset } from "../src/types";

const read = (f: string) => JSON.parse(readFileSync(new URL(`../public/data/${f}`, import.meta.url), "utf8"));
const raw = {
  metadata: read("metadata.json"),
  comparisons: read("comparisons.json"),
  prefectures: read("prefectures.json"),
  sources: read("sources.json"),
};
const { dataset, issues } = validateDataset(raw);
const data = dataset as Dataset;
const byId = (id: string) => data.comparisons.find((c) => c.id === id) as Comparison;
const sources: SourceMap = new Map(data.sources.map((s) => [s.id, s]));
const noop = () => {};

describe("1. 読み込みと参照の解決", () => {
  it("47・20・25件を読み込み、検証エラーがない", () => {
    expect(issues).toEqual([]);
    expect(data.prefectures).toHaveLength(47);
    expect(data.comparisons).toHaveLength(20);
    expect(data.sources).toHaveLength(25);
  });
  it("すべての source_id が解決できる", () => {
    const ids = new Set(data.sources.map((s) => s.id));
    for (const c of data.comparisons) for (const s of c.source_ids) expect(ids.has(s)).toBe(true);
    for (const p of data.prefectures) for (const s of p.source_ids) expect(ids.has(s)).toBe(true);
  });
  it("壊れたデータはエラーとして返し、データセットを返さない", () => {
    const broken = structuredClone(raw) as typeof raw;
    (broken.comparisons as Comparison[])[0].source_ids = ["S999"];
    (broken.prefectures as unknown[]).pop();
    const r = validateDataset(broken);
    expect(r.dataset).toBeNull();
    expect(r.issues.some((i) => i.message.includes("S999") || i.field === "source_ids")).toBe(true);
    expect(r.issues.length).toBeGreaterThanOrEqual(2);
  });
});

describe("2. 岩内町の移行前は null のまま", () => {
  it("移行前を逆算せず、0の棒を描かない", () => {
    const c = byId("C004");
    expect(c.before_amount_yen).toBeNull();
    expect(totalRatio(c.before_amount_yen, c.after_amount_yen)).toBeNull();
    expect(difference(c.before_amount_yen, c.after_amount_yen)).toBeNull();
    const g = groupComparisons(applyFilters(data.comparisons, EMPTY_FILTERS));
    expect(g.municipalAmounts.map((x) => x.id)).not.toContain("C004");
    expect(g.ratioOnly.map((x) => x.id)).toContain("C004");
    const html = renderToStaticMarkup(<RatioDots rows={[c]} onSelect={noop} selectedId={null} caption="t" />);
    expect(html).toContain("5.51");
    expect(html).not.toMatch(/0億円/);
  });
});

describe("3. 長崎市", () => {
  it("304,103,000円→861,500,000円、資料記載2.83、増加率約183.29%", () => {
    const c = byId("C006");
    expect(c.before_amount_yen).toBe(304103000);
    expect(c.after_amount_yen).toBe(861500000);
    expect(c.reported_ratio).toBe(2.83);
    const r = totalRatio(c.before_amount_yen, c.after_amount_yen) as number;
    expect(changePct(r)).toBeCloseTo(183.29, 2);
    expect(formatChange(changePct(r))).toBe("+183.29％（増加）");
    const html = renderToStaticMarkup(<ComparisonDetail c={c} sources={sources} />);
    expect(html).toContain("決算");
    expect(html).toContain("予算");
    expect(html).toContain("2.83");
  });
});

describe("4. 中核市調査", () => {
  it("総額比は約2.02で、2.3を総額比にしない", () => {
    const c = byId("C002");
    expect(c.reported_ratio).toBeNull();
    expect(c.sample_size).toBe(59);
    expect(formatRatio(totalRatio(c.before_amount_yen, c.after_amount_yen))).toBe("2.02倍");
    expect(formatOku(c.before_amount_yen)).toBe("199.47億円");
    expect(formatOku(c.after_amount_yen)).toBe("403.35億円");
  });
  it("差額は計算203.88億円、資料203.87億円", () => {
    const c = byId("C002");
    expect(yenToOku(difference(c.before_amount_yen, c.after_amount_yen))).toBeCloseTo(203.88, 2);
    expect(yenToOku(c.reported_difference_yen)).toBeCloseTo(203.87, 2);
  });
});

describe("5. 横浜市・税の比較（旧システム継続との比較）", () => {
  it("初期表示に含まれず、選んだときだけ別の群に出る", () => {
    const def = applyFilters(data.comparisons, EMPTY_FILTERS);
    expect(def.map((c) => c.id)).not.toContain("C013");
    const on = groupComparisons(applyFilters(data.comparisons, { ...EMPTY_FILTERS, showCounterfactual: true }));
    expect(on.counterfactual.map((c) => c.id)).toEqual(["C013"]);
    for (const k of ["municipalAmounts", "businessAmounts", "ratioOnly", "surveys"] as const)
      expect(on[k].map((c) => c.id)).not.toContain("C013");
  });
});

describe("6. 四国の調査は1件", () => {
  it("4県にまたがっても1件として数える", () => {
    const c = byId("C019");
    expect(c.prefecture_codes).toEqual(["36", "37", "38", "39"]);
    const rows = applyFilters(data.comparisons, EMPTY_FILTERS);
    expect(rows.filter((r) => r.id === "C019")).toHaveLength(1);
    for (const code of ["36", "37", "38", "39"]) {
      expect(applyFilters(data.comparisons, { ...EMPTY_FILTERS, pref: code }).map((r) => r.id)).toContain("C019");
    }
  });
});

describe("7. 範囲の注記が詳細に残る", () => {
  it("京都市は移行済5業務、特定業務の群に入る", () => {
    const c = byId("C010");
    const g = groupComparisons(applyFilters(data.comparisons, EMPTY_FILTERS));
    expect(g.businessAmounts.map((x) => x.id)).toContain("C010");
    expect(g.municipalAmounts.map((x) => x.id)).not.toContain("C010");
    const bars = renderToStaticMarkup(<AmountBars rows={[c]} onSelect={noop} selectedId={null} caption="t" />);
    expect(bars).toContain("移行済5業務");
  });
  it("函館市と広島9町は原票未取得の注記が詳細に出る", () => {
    for (const id of ["C003", "C020"]) {
      const html = renderToStaticMarkup(<ComparisonDetail c={byId(id)} sources={sources} />);
      expect(byId(id).source_primary_record_available).toBe(false);
      expect(html).toContain(byId(id).notes as string);
    }
  });
});

describe("8. 東京都を時系列にしない", () => {
  it("合計・時系列の対象はない", () => {
    expect(data.comparisons.every((c) => c.eligible_for_sum === false && c.eligible_for_time_series === false)).toBe(true);
  });
});

describe("9. 未確認の都道府県", () => {
  it("26件が未確認で、0や増加なしとして扱わない", () => {
    const nc = data.prefectures.filter((p) => p.coverage_status === "not_confirmed");
    expect(nc).toHaveLength(26);
    for (const p of nc) expect(p.prefecture_average_ratio).toBeNull();
  });
  it("県平均があるのは千葉県だけ", () => {
    expect(data.prefectures.filter((p) => p.prefecture_average_ratio !== null).map((p) => p.code)).toEqual(["12"]);
  });
});

describe("10. 件数とラベル", () => {
  it("絞り込みの件数と群の合計が一致する", () => {
    for (const f of [EMPTY_FILTERS, { ...EMPTY_FILTERS, showCounterfactual: true }, { ...EMPTY_FILTERS, pref: "13" }]) {
      const rows = applyFilters(data.comparisons, f);
      expect(groupCount(groupComparisons(rows))).toBe(rows.length);
    }
    expect(compareUniverse(data.comparisons).some((c) => c.display_default === "national_panel")).toBe(false);
  });
  it("すべての比較に値の種類と出典がある", () => {
    for (const c of data.comparisons) {
      expect(c.value_kind_label).toBeTruthy();
      expect(c.source_ids.length).toBeGreaterThan(0);
    }
  });
  it("題名がない出典はIDと参照名で示す", () => {
    const s = data.sources.find((x) => x.title === null);
    if (s) expect(sourceName(s)).toContain(s.id);
  });
});

describe("11. null・0・空文字・NaN", () => {
  it("移行前が null または 0 なら倍率は計算しない", () => {
    expect(totalRatio(null, 100)).toBeNull();
    expect(totalRatio(0, 100)).toBeNull();
    expect(difference(100, null)).toBeNull();
    expect(changePct(null)).toBeNull();
    expect(formatOku(null)).toBe("記載なし");
    expect(formatOku(0)).toBe("0億円");
    expect(formatRatio(null)).toBe("計算不能");
  });
  it("CSVは null を空欄にし、式として読まれる文字を無害化する", () => {
    expect(csvCell(null)).toBe("");
    expect(csvCell("")).toBe("");
    expect(csvCell(0)).toBe("0");
    expect(csvCell("=HYPERLINK(1)")).toBe("'=HYPERLINK(1)");
    expect(csvCell("@SUM(A1)")).toBe("'@SUM(A1)");
    expect(csvCell(-5)).toBe("-5");
    expect(csvCell("a,b")).toBe('"a,b"');
  });
  it("どの画面部品にも NaN や undefined が出ない", () => {
    const rows = data.comparisons;
    const g = groupComparisons(applyFilters(rows, { ...EMPTY_FILTERS, showCounterfactual: true }));
    const html =
      renderToStaticMarkup(<AmountBars rows={g.municipalAmounts} onSelect={noop} selectedId={null} caption="t" />) +
      renderToStaticMarkup(<RatioDots rows={[...g.ratioOnly, ...g.surveys]} onSelect={noop} selectedId={null} caption="t" />) +
      rows.map((c) => renderToStaticMarkup(<ComparisonDetail c={c} sources={sources} />)).join("") +
      toCsv(rows);
    expect(html).not.toMatch(/NaN|undefined|Infinity/);
  });
  it("西尾張の範囲は中点を平均と呼ばない", () => {
    const c = byId("C018");
    expect([c.reported_ratio_min, c.reported_ratio_max]).toEqual([1.3, 2.7]);
    const html = renderToStaticMarkup(<RatioDots rows={[c]} onSelect={noop} selectedId={null} caption="t" />);
    expect(html).toContain("中点は平均ではない");
  });
});
