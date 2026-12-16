import { describe, expect, it } from "vitest";
import { classifyPairs, formatManYen, itemSeries, recordTree, sourceHref, yearStatus, yoyPairs } from "../src/gunma";
import { loadGunma } from "./gunma-data";

const g = loadGunma();
const code = (name: string) => g.municipalities.find((m) => m.name === name)!.code;

describe("群馬県35市町村のデータ", () => {
  it("35団体すべてに6桁の団体コードがつき、86行はどれかの団体に属する", () => {
    expect(g.municipalities).toHaveLength(35);
    expect(g.municipalities.every((m) => /^10\d{4}$/.test(m.code))).toBe(true);
    expect(g.records).toHaveLength(86);
    expect(g.records.every((r) => g.municipalities.some((m) => m.code === r.municipality_code))).toBe(true);
  });
  it("年度の状態：決算があれば決算、予算等だけならその他、なければ未確認（0円にはしない）", () => {
    expect(yearStatus(g.records, code("高崎市"), 2021)).toBe("settlement");
    expect(yearStatus(g.records, code("吉岡町"), 2024)).toBe("other");
    expect(yearStatus(g.records, code("桐生市"), 2024)).toBe("none");
    expect(yearStatus(g.records, code("太田市"), 2023)).toBe("none");
  });
});

describe("前年度との比較", () => {
  it("同じ項目名・同じ区分どうしだけを比べる（高崎市2024：決算どうし）", () => {
    const p = yoyPairs(g.records, 2024).pairs.find((x) => x.code === code("高崎市"))!;
    expect(p.ratio).toBeCloseTo(1076700750 / 601238201, 10);
    expect(classifyPairs([p]).cls).toBe("inc2");
  });
  it("区分が違う額（昭和村：移行前経費の答弁と年度途中の概算）は比べない", () => {
    expect(yoyPairs(g.records, 2025).pairs.some((x) => x.code === code("昭和村"))).toBe(false);
  });
  it("片品村2025年度は、2024年度の通常欄だけとの比較をしない（明許繰越が別行）", () => {
    const { pairs, excluded } = yoyPairs(g.records, 2025);
    expect(pairs.some((x) => x.code === code("片品村") && x.item === "情報政策事務")).toBe(false);
    expect(excluded.map((e) => e.code)).toContain(code("片品村"));
  });
  it("補正の増減・契約額は年度の比較に使わない", () => {
    const all = [2022, 2023, 2024, 2025].flatMap((y) => yoyPairs(g.records, y).pairs);
    expect(all.every((p) => ["決算実績", "当初予算", "当初予算案"].includes(p.basis) && p.cur.period === "単年度")).toBe(true);
  });
  it("地図の色は親の行で決め、内数は表だけに出す（大泉町2024）", () => {
    const ps = yoyPairs(g.records, 2024).pairs.filter((x) => x.code === code("大泉町"));
    expect(ps.find((p) => p.item === "基幹系システム保守委託料")?.topLevel).toBe(false);
    expect(classifyPairs(ps)).toEqual({ cls: "inc3", minRatio: 271344989 / 117140760 });
  });
  it("増加は最も小さい倍率で段階を決める（みなかみ町2024：基幹系3.2倍・情報系1.14倍→1.5倍未満）", () => {
    const ps = yoyPairs(g.records, 2024).pairs.filter((x) => x.code === code("みなかみ町"));
    expect(ps).toHaveLength(2);
    expect(classifyPairs(ps).cls).toBe("inc1");
  });
  it("藤岡市2024：電算管理事業は決算どうしで減少", () => {
    const ps = yoyPairs(g.records, 2024).pairs.filter((x) => x.code === code("藤岡市"));
    expect(ps.map((p) => p.item)).toEqual(["電算管理事業"]);
    expect(classifyPairs(ps).cls).toBe("dec");
  });
  it("比べる組がなければ none（2021年度は前年度のデータがない）", () => {
    expect(yoyPairs(g.records, 2021).pairs).toEqual([]);
    expect(classifyPairs([]).cls).toBe("none");
  });
});

describe("表示用の整形", () => {
  it("親→内数の順に並べ、字下げの段を返す（太田市2024）", () => {
    const t = recordTree(g.records, code("太田市"), 2024).map((r) => [r.id, r.depth]);
    expect(t).toEqual([["gm006", 0], ["gm007", 1], ["gm008", 2], ["gm009", 2], ["gm010", 2], ["gm011", 2], ["gm012", 1]]);
  });
  it("年度推移は、ない年度を null（未確認）のままにする", () => {
    const s = itemSeries(g.records, code("吉岡町"), [2023, 2024, 2025]);
    expect(s).toHaveLength(1);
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
