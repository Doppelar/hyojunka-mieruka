// テスト用：data/gunma の JSON を API と同じ形（6桁の団体コード）にする
import { readFileSync } from "node:fs";
import { DANTAI } from "../data/tokutei-data.js";
import type { GunmaData, GunmaRecord } from "../src/gunma";

type Raw = {
  as_of: string; status: string;
  municipalities: { municipality: string; status: string; actual_fiscal_years: string; numeric_records: number; source_url: string; note: string }[];
  records: (Omit<GunmaRecord, "municipality_code" | "parent_id" | "source_page"> & { municipality: string; parent_id: string; source_page: string })[];
};

export function loadGunma(): GunmaData {
  const raw = JSON.parse(readFileSync(new URL("../data/gunma/gunma_system_costs.json", import.meta.url), "utf8")) as Raw;
  const code = (name: string) => (DANTAI as [string, number, string][]).find((d) => d[1] === 9 && d[2] === name)?.[0] ?? "";
  return {
    as_of: raw.as_of,
    status: raw.status,
    municipalities: raw.municipalities.map((m) => ({
      code: code(m.municipality), name: m.municipality, status: m.status,
      actual_fiscal_years: m.actual_fiscal_years ? m.actual_fiscal_years.split(",").map(Number) : [],
      numeric_records: m.numeric_records, source_url: m.source_url || null, note: m.note,
    })),
    records: raw.records.map(({ municipality, ...r }) => ({ ...r, municipality_code: code(municipality), parent_id: r.parent_id || null, source_page: r.source_page || null })),
  };
}
