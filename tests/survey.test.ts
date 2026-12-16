import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { amountText, changeClassOf, classifyPairs, compareYears, muniChanges, countable, countedAmount, formatManYen, itemSeries, recordTree, sourceHref, yearStatus, yearTotals, yoyPairs } from "../src/survey";
import { checkSurveys, loadSurveys, normalizeBasis, parseCsv } from "../tools/surveys";

const d = loadSurveys(fileURLToPath(new URL("..", import.meta.url)));
const code = (pref: string, name: string) => d.municipalities.find((m) => m.pref_code === pref && m.name === name)!.code;
const rec = (id: string) => d.records.find((r) => r.id === id)!;

describe("県別調査の取り込み", () => {
  it("6県の全市町村（茨城44・栃木25・群馬35・埼玉63・千葉54・長野77）がそろい、約束ごとに違反がない", () => {
    expect(d.prefectures.map((p) => [p.name, p.municipality_count])).toEqual([["茨城県", 44], ["栃木県", 25], ["群馬県", 35], ["埼玉県", 63], ["千葉県", 54], ["長野県", 77]]);
    expect(d.municipalities).toHaveLength(298);
    expect(d.records.filter((r) => r.id.startsWith("CB"))).toHaveLength(89);
    expect(d.coverage.filter((c) => c.municipality_code.startsWith("12"))).toHaveLength(54 * 6);
    expect(checkSurveys(d)).toEqual([]);
  });
  it("未特定の市町村は行を作らない（0円の行にしない）", () => {
    for (const [pref, name] of [["08", "牛久市"], ["20", "飯山市"], ["11", "熊谷市"], ["10", "桐生市"]]) {
      expect(d.records.some((r) => r.municipality_code === code(pref, name))).toBe(false);
      expect(d.municipalities.find((m) => m.code === code(pref, name))?.status).toBe("具体額未特定");
    }
  });
  it("資料の件数と合う：茨城は40団体・長野は52団体で額を確認、埼玉の未特定は41団体", () => {
    const withAmount = (pref: string) => d.municipalities.filter((m) => m.pref_code === pref && d.records.some((r) => r.municipality_code === m.code)).length;
    expect(withAmount("08")).toBe(40);
    expect(withAmount("20")).toBe(52);
    expect(d.municipalities.filter((m) => m.pref_code === "11" && m.status === "具体額未特定")).toHaveLength(41);
  });
  it("栃木の概数・単位保留は円にせず原数値のまま（null）", () => {
    expect(rec("TC0107")).toMatchObject({ amount_yen: null, original_value: "12億円余", basis: "決算前年度差額" });
    expect(rec("TC0108")).toMatchObject({ amount_yen: null, basis: "決算（単位保留）" });
    expect(amountText(rec("TC0108"))).toContain("円に換算していません");
  });
  it("増分・補正増額の行は年間の額の区分にしない（長野市・千曲市）", () => {
    expect(d.records.find((r) => r.municipality_code === code("20", "長野市"))?.basis).toBe("決算前年度差額");
    expect(d.records.find((r) => r.municipality_code === code("20", "千曲市"))?.basis).toBe("補正予算増額");
    expect(normalizeBasis("決算", "情報化推進費")).toBe("決算実績");
  });
  it("埼玉の「年度要確認」は年度を null にし、表記を残す", () => {
    const undated = d.records.filter((r) => r.id.startsWith("sa") && r.fiscal_year === null);
    expect(undated.map((r) => r.fiscal_year_label).sort()).toEqual(["2025(要確認)", "年度要確認", "年度要確認", "年度要確認", "年度要確認"]);
  });
  it("CSVの引用符・改行を読める", () => {
    expect(parseCsv('﻿a,b\n"x,1","y ""q"""\n')).toEqual([{ a: "x,1", b: 'y "q"' }]);
  });
});

describe("年度の状態と前年度との比較", () => {
  it("年度の状態：決算があれば決算、ほかだけならその他、なければ未確認", () => {
    expect(yearStatus(d.records, code("10", "高崎市"), 2021)).toBe("settlement");
    expect(yearStatus(d.records, code("10", "吉岡町"), 2024)).toBe("other");
    expect(yearStatus(d.records, code("10", "太田市"), 2023)).toBe("none");
  });
  it("同じ項目名・同じ区分の決算どうしで比べる（埼玉：和光市2倍、行田市は減少）", () => {
    const ps = yoyPairs(d.records, 2025).pairs;
    expect(classifyPairs(ps.filter((p) => p.code === code("11", "和光市"))).cls).toBe("inc3");
    expect(classifyPairs(ps.filter((p) => p.code === code("11", "行田市"))).cls).toBe("dec");
    expect(classifyPairs(ps.filter((p) => p.code === code("20", "木祖村"))).cls).toBe("inc1");
  });
  it("高崎市2024：決算どうし1.79倍", () => {
    const p = yoyPairs(d.records, 2024).pairs.find((x) => x.code === code("10", "高崎市"))!;
    expect(p.ratio).toBeCloseTo(1076700750 / 601238201, 10);
    expect(classifyPairs([p]).cls).toBe("inc2");
  });
  it("片品村2025年度は通常欄だけで比べない（明許繰越が別行）", () => {
    const { pairs, excluded } = yoyPairs(d.records, 2025);
    expect(pairs.some((x) => x.code === code("10", "片品村") && x.item === "情報政策事務")).toBe(false);
    expect(excluded.map((e) => e.code)).toContain(code("10", "片品村"));
  });
  it("足利市の支出0円（前払い）は減少と判定しない", () => {
    const all = [2022, 2023, 2024, 2025].map((y) => yoyPairs(d.records, y));
    const ashikaga = code("09", "足利市");
    expect(all.flatMap((x) => x.pairs).some((p) => p.code === ashikaga && (p.cur.amount_yen === 0 || p.prev.amount_yen === 0))).toBe(false);
    expect(all.flatMap((x) => x.excluded).some((e) => e.code === ashikaga && e.reason.includes("支出0円"))).toBe(true);
  });
  it("補正の増減・契約額・差額・答弁・歳入は比較に使わない", () => {
    const all = [2022, 2023, 2024, 2025, 2026].flatMap((y) => yoyPairs(d.records, y).pairs);
    expect(all.length).toBeGreaterThan(0);
    expect(all.every((p) => ["決算実績", "当初予算", "当初予算案", "予算"].includes(p.basis) && p.cur.period === "単年度" && p.cur.flow === "歳出")).toBe(true);
  });
  it("地図の色は親の行で決め、内数は表だけ（大泉町2024）", () => {
    const ps = yoyPairs(d.records, 2024).pairs.filter((x) => x.code === code("10", "大泉町"));
    expect(ps.find((p) => p.item === "基幹系システム保守委託料")?.topLevel).toBe(false);
    expect(classifyPairs(ps)).toEqual({ cls: "inc3", minRatio: 271344989 / 117140760 });
  });
  it("比べる組がなければ none", () => {
    expect(classifyPairs([]).cls).toBe("none");
  });
});

describe("表示用の整形", () => {
  it("親→内数の順に並べ、字下げの段を返す（太田市2024）", () => {
    const t = recordTree(d.records, code("10", "太田市"), 2024).map((r) => [r.id, r.depth]);
    expect(t).toEqual([["gm006", 0], ["gm007", 1], ["gm008", 2], ["gm009", 2], ["gm010", 2], ["gm011", 2], ["gm012", 1]]);
  });
  it("年度推移は、ない年度を null（未確認）のままにする", () => {
    const s = itemSeries(d.records, code("10", "吉岡町"), [2023, 2024, 2025]);
    expect(s[0].byYear.map((r) => r?.amount_yen ?? null)).toEqual([null, 155044000, 302479000]);
  });
  it("円の表示と、出典のページ付きリンク", () => {
    expect(formatManYen(1076700750)).toBe("10億7,670万750円");
    expect(formatManYen(-20000000)).toBe("−2,000万円");
    expect(sourceHref({ source_url: "https://example.jp/a.pdf", source_page: "37" })).toBe("https://example.jp/a.pdf#page=37");
    expect(sourceHref({ source_url: "https://example.jp/a.pdf#page=16", source_page: "16" })).toBe("https://example.jp/a.pdf#page=16");
    expect(sourceHref({ source_url: "https://example.jp/a.html", source_page: "3" })).toBe("https://example.jp/a.html");
  });
});

describe("全国の年度ごとの合計と年度の比較", () => {
  const totals = yearTotals(d.records, (c) => c.slice(0, 2));
  const t = (y: number) => totals.find((x) => x.year === y)!.groups;
  it("親の行だけを足し、内数・年度不明・円にできない値・歳入・差額は入れない", () => {
    for (const x of totals) for (const r of [...x.groups.settlement.rows, ...x.groups.budget.rows]) expect(countable(r)).toBe(true);
    const counted = new Set(totals.flatMap((x) => [...x.groups.settlement.rows, ...x.groups.budget.rows]).map((r) => r.id));
    expect(counted.has("gm007")).toBe(false); // 太田市の内数
    expect(counted.has("TC0107")).toBe(false); // 宇都宮市の概数
    expect([...counted].some((id) => rec(id).fiscal_year === null)).toBe(false);
  });
  it("決算と予算は別々に足す（2024年度の決算に予算の行は入らない）", () => {
    expect(t(2024).settlement.rows.every((r) => r.basis === "決算実績")).toBe(true);
    expect(t(2024).budget.rows.every((r) => r.basis !== "決算実績")).toBe(true);
  });
  it("2021年度の決算は高崎市・中之条町・足利市・松戸市など親の行の単純合計", () => {
    const sum = t(2021).settlement.rows.reduce((s, r) => s + (r.amount_yen as number), 0);
    expect(t(2021).settlement.sum).toBe(sum);
    expect(t(2021).settlement.rows.map((r) => r.id)).toContain("gm001");
  });
  it("二重計上のおそれがある行と基金積立は合計に入れない（龍ケ崎市・安曇野市・川口市・勝浦市）", () => {
    const ids = new Set(t(2024).settlement.rows.map((r) => r.id));
    const find = (pref: string, name: string, item: string) => d.records.find((r) => r.municipality_code === code(pref, name) && r.item === item)!;
    expect(ids.has(find("08", "龍ケ崎市", "情報システム経費（委託料・リース料）").id)).toBe(false);
    expect(find("20", "安曇野市", "電算管理費（情報施策費の内訳）").aggregation_role).toBe("内数");
    expect(find("11", "川口市", "情報システム費").aggregation_role).toBe("内数");
    expect(countedAmount(rec("CB0060"), d.records)).toBe(581066588 - 300000000);
  });
  it("年度の比較は両方の年度にある同じ項目だけ（2024→2025の決算）", () => {
    const c = compareYears(d.records, 2024, 2025);
    expect(c.settlement.pairs.length).toBeGreaterThan(0);
    expect(c.settlement.pairs.every((p) => p.topLevel && p.prev.fiscal_year === 2024 && p.cur.fiscal_year === 2025)).toBe(true);
    expect(c.settlement.from).toBe(c.settlement.pairs.reduce((s, p) => s + countedAmount(p.prev, d.records), 0));
    expect(c.settlement.ratio).toBeCloseTo(c.settlement.to / c.settlement.from, 12);
    expect(c.settlement.pairs.some((p) => p.code === code("10", "片品村"))).toBe(false);
  });
  it("離れた年度どうし（2021→2025）も比べられる", () => {
    const c = compareYears(d.records, 2021, 2025);
    expect(c.settlement.pairs.map((p) => p.prev.id)).toContain("gm001");
  });
});

describe("関東：市町村ごとの2年度の比較", () => {
  const kanto = d.records.filter((r) => ["08", "09", "10", "11", "12"].includes(r.municipality_code.slice(0, 2)));
  it("両方の年度にある同じ項目の合計で比べ、決算があれば決算どうし", () => {
    const m = muniChanges(kanto, 2023, 2024);
    const takasaki = m.get(code("10", "高崎市"))!;
    expect(takasaki.group).toBe("settlement");
    expect(takasaki.ratio).toBeCloseTo(1076700750 / 601238201, 10);
    expect(m.get(code("09", "足利市"))!.cls).toBe("dec");
  });
  it("決算どうしがなければ予算どうし（吉岡町2024→2025）", () => {
    expect(muniChanges(kanto, 2024, 2025).get(code("10", "吉岡町"))).toMatchObject({ group: "budget", cls: "inc2" });
  });
  it("数字がそろわない市町村は結果に入れない（0円扱いにしない）", () => {
    const m = muniChanges(kanto, 2023, 2024);
    expect(m.has(code("10", "桐生市"))).toBe(false);
    expect([...m.values()].every((c) => c.from > 0 && c.pairs.length > 0)).toBe(true);
  });
  it("倍率の段階", () => {
    expect([2, 1.5, 1.2, 1, 0.8].map(changeClassOf)).toEqual(["inc3", "inc2", "inc1", "none", "dec"]);
  });
});
