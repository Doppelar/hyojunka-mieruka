// 表示中レコードの JSON / CSV 出力。CSV は欠測を空欄にし、0 で埋めない。
import type { Comparison } from "./types";

/** 表計算ソフトで式として解釈されうる文字列の頭に ' を付ける（数式注入対策） */
export function csvCell(v: unknown): string {
  if (v === null || v === undefined) return "";
  let s: string;
  if (Array.isArray(v)) s = v.join(";");
  else if (typeof v === "number") s = Number.isFinite(v) ? String(v) : "";
  else if (typeof v === "boolean") s = v ? "true" : "false";
  else {
    s = String(v);
    if (/^[=+\-@\t\r]/.test(s)) s = "'" + s;
  }
  return /[",\r\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

export const COMPARISON_COLUMNS: (keyof Comparison)[] = [
  "id", "name", "prefecture_label", "prefecture_codes", "aggregation_level", "cost_scope",
  "before_amount_yen", "after_amount_yen", "before_basis", "after_basis",
  "before_fiscal_year", "after_fiscal_year", "period_label",
  "reported_ratio", "reported_ratio_text", "reported_ratio_statistic",
  "calculated_total_ratio", "calculated_change_pct", "calculated_difference_yen", "reported_difference_yen",
  "reported_ratio_min", "reported_ratio_max", "sample_size", "value_kind_label",
  "source_ids", "source_primary_record_available", "notes", "data_as_of",
];

export function toCsv(rows: Comparison[]): string {
  const head = COMPARISON_COLUMNS.join(",");
  const body = rows.map((r) => COMPARISON_COLUMNS.map((k) => csvCell(r[k])).join(","));
  // Excel で文字化けしないよう BOM を付ける
  return "﻿" + [head, ...body].join("\r\n") + "\r\n";
}

export const toJson = (rows: Comparison[]) => JSON.stringify(rows, null, 2) + "\n";

export function download(name: string, text: string, type: string) {
  const url = URL.createObjectURL(new Blob([text], { type }));
  const a = document.createElement("a");
  a.href = url;
  a.download = name;
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
