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
    expect(masaki.map((x) => x.item)).toHaveLength(2);
    expect(masaki.every((x) => x.rows.length === 2)).toBe(true);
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
