import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { amountItems } from "../src/status";
import type { StatusAmount } from "../src/types";

const data = JSON.parse(readFileSync(new URL("../data/municipal-status.json", import.meta.url), "utf8")) as { amounts: StatusAmount[]; municipalities: { code: string; sources: { url: string }[]; unverified: string[] }[] };

describe("自治体ごとの移行状況", () => {
  it("経費は項目ごとに年度順で並び、当初予算だけを棒にする（補正後は棒に混ぜない）", () => {
    const toon = amountItems(data.amounts, "382159");
    expect(toon).toHaveLength(1);
    expect(toon[0].rows.map((r) => `${r.fiscal_year}:${r.amount_kind}`)).toEqual(["2024:initial_budget", "2025:initial_budget", "2025:revised_budget", "2026:initial_budget"]);
    expect(toon[0].bars.map((r) => r.amount_yen)).toEqual([71111000, 257207000, 137266000]);
  });
  it("別計上の項目は合算せず別の項目として持つ", () => {
    const masaki = amountItems(data.amounts, "384011");
    expect(masaki.map((x) => x.rows.length)).toEqual([2, 2, 1]);
  });
  it("当初予算が1年だけなら棒にせず、決算が2年あれば決算の棒にする。区分の違う額（決算と見込み）は棒に混ぜない", () => {
    const ainan = amountItems(data.amounts, "385069");
    expect(ainan[0].barKind).toBe("settlement");
    expect(ainan[0].bars.map((r) => r.amount_yen)).toEqual([174350222, 209835358]);
    const kihoku = amountItems(data.amounts, "384887");
    expect(kihoku[0].rows.map((r) => r.amount_kind)).toEqual(["settlement", "estimate"]);
    expect(kihoku[0].bars).toEqual([]);
    expect(amountItems(data.amounts, "382078").every((x) => x.bars.length === 0)).toBe(true);
  });
  it("高知県は予算額を確かめられた市町村だけを載せ、どれも金額の行を持つ", () => {
    const kochi = data.municipalities.filter((m) => m.code.startsWith("39"));
    expect(kochi).toHaveLength(7);
    for (const m of kochi) expect(data.amounts.some((a) => a.code === m.code)).toBe(true);
  });
  it("愛媛県の20市町がすべて載り、各団体に出典か調査メモがある", () => {
    const ehime = data.municipalities.filter((m) => m.code.startsWith("38"));
    expect(ehime).toHaveLength(20);
    for (const m of data.municipalities) expect(m.sources.length + m.unverified.length).toBeGreaterThan(0);
  });
  it("松山市の令和8年度は資料の2行（本体＋新規分）の合計", () => {
    const r = data.amounts.find((a) => a.id === "MY-IS-2026");
    expect(r?.amount_yen).toBe((1935495 + 101547) * 1000);
  });
  it("金額はすべて出典URLを持ち、0円はない。出典リンクのない団体は調査メモだけを持つ", () => {
    for (const a of data.amounts) {
      expect(a.amount_yen).toBeGreaterThan(0);
      expect(a.source_url).toMatch(/^https:\/\//);
    }
    for (const m of data.municipalities) if (m.sources.length === 0) expect(m.unverified.length).toBeGreaterThan(0);
  });
});
