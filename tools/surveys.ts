// data/surveys/ の県別調査（形式がばらばら）を、1つの形（src/survey.ts の SurveyData）にそろえる。
// seed とテストで使う。値は変えない：金額は資料の値、ないものは null、未特定の市町村は行を作らない。
import fs from "node:fs";
import path from "node:path";
import { DANTAI } from "../data/tokutei-data.js";
import type { SurveyData, SurveyFunding, SurveyMunicipality, SurveyPrefecture, SurveyRecord, SurveyYearCoverage } from "../src/survey.ts";

interface Meta {
  pref_code: string; dir: string; format: "simple_json" | "itemized" | "gunma" | "saitama"; file: string;
  status_file?: string; coverage_file?: string; funding_file?: string; report_file?: string; id_prefix?: string; unspecified_note?: string;
  /** 資料の項目名から内数と分かるのに親の指定がない行（親を指定する） */
  contained?: { municipality: string; fiscal_year: number; item: string; parent_item: string }[];
  /** 合計に入れない行（同じ支出を別の範囲で数えた行など）と理由 */
  exclude_from_total?: { municipality: string; fiscal_year: number; item: string; reason: string }[];
  as_of: string; status: string; summary: string; notes: string[];
}

/** 引用符つきCSV（UTF-8、BOMあり可）を行の配列にする */
export function parseCsv(text: string): Record<string, string>[] {
  const rows: string[][] = [];
  let row: string[] = [], cell = "", q = false;
  const s = text.replace(/^﻿/, "");
  for (let i = 0; i < s.length; i++) {
    const ch = s[i];
    if (q) {
      if (ch === '"' && s[i + 1] === '"') { cell += '"'; i++; }
      else if (ch === '"') q = false;
      else cell += ch;
    } else if (ch === '"') q = true;
    else if (ch === ",") { row.push(cell); cell = ""; }
    else if (ch === "\n" || ch === "\r") {
      if (ch === "\r" && s[i + 1] === "\n") i++;
      row.push(cell); cell = "";
      if (row.some((c) => c !== "")) rows.push(row);
      row = [];
    } else cell += ch;
  }
  row.push(cell);
  if (row.some((c) => c !== "")) rows.push(row);
  const [head, ...body] = rows;
  return body.map((r) => Object.fromEntries(head.map((h, i) => [h.trim(), (r[i] ?? "").trim()])));
}

type Dantai = [string, number, string, string, string];
const munisOf = (pref: string) => (DANTAI as Dantai[]).filter((d) => d[1] + 1 === Number(pref) && d[3] !== "都道府県");
const prefName = (pref: string) => (DANTAI as Dantai[]).find((d) => d[1] + 1 === Number(pref) && d[3] === "都道府県")?.[2] ?? pref;

/** 資料の区分の書き方を、比較に使う区分にそろえる（表記は basis_label に残す） */
export function normalizeBasis(label: string, item: string): string {
  if (/増分/.test(item)) return "決算前年度差額";
  if (/補正増額|補正予算増額/.test(item) || label === "補正予算増額") return "補正予算増額";
  if (label === "補正予算減額") return "補正予算減額";
  if (/^決算前年度差額/.test(label)) return "決算前年度差額";
  if (/換算保留/.test(label)) return "決算（単位保留）";
  if (label === "決算" || label === "決算実績") return "決算実績";
  if (/^答弁|答弁$|議会答弁/.test(label)) return "答弁";
  return label; // 予算・当初予算・当初予算案・予算現額・契約額 など
}

const str = (v: unknown) => (v === null || v === undefined ? "" : String(v).trim());

export function loadSurveys(root: string): SurveyData {
  const base = path.join(root, "data", "surveys");
  const metas = JSON.parse(fs.readFileSync(path.join(base, "surveys.json"), "utf8")) as Meta[];
  const prefectures: SurveyPrefecture[] = [];
  const municipalities: SurveyMunicipality[] = [];
  const records: SurveyRecord[] = [];
  const coverage: SurveyYearCoverage[] = [];
  const funding: SurveyFunding[] = [];

  for (const m of metas) {
    const dir = path.join(base, m.dir);
    const readText = (f: string) => fs.readFileSync(path.join(dir, f), "utf8");
    const readJson = (f: string) => JSON.parse(readText(f).replace(/^﻿/, ""));
    const all = munisOf(m.pref_code);
    const codeOf = (name: string) => {
      const d = all.find((x) => x[2] === name);
      if (!d) throw new Error(`${prefName(m.pref_code)}に「${name}」がありません`);
      return d[0];
    };
    const recs: SurveyRecord[] = [];
    const status = new Map<string, { status?: string; note: string[]; url: string | null }>();
    const st = (code: string) => {
      if (!status.has(code)) status.set(code, { note: [], url: null });
      return status.get(code)!;
    };
    const rec = (r: Partial<SurveyRecord> & Pick<SurveyRecord, "id" | "municipality_code" | "item" | "basis_label">): SurveyRecord => ({
      fiscal_year: null, fiscal_year_label: "", amount_yen: null, original_value: null, original_unit: null,
      basis: normalizeBasis(r.basis_label, r.item), flow: "歳出", cost_category: "", aggregation_role: r.parent_id ? "内数" : "独立項目",
      parent_id: null, period: "単年度", source_url: null, source_page: null, note: "", exclude_reason: null, ...r,
    });

    if (m.format === "gunma") {
      const raw = readJson(m.file) as { municipalities: Record<string, string>[]; records: Record<string, unknown>[] };
      for (const g of raw.municipalities) {
        const code = codeOf(g.municipality);
        if (code.slice(0, 5) !== g.municipality_code_5) throw new Error(`${g.municipality} の団体コード ${g.municipality_code_5} が一致しません`);
        Object.assign(st(code), { status: g.status, url: g.source_url || null });
        st(code).note.push(g.note);
      }
      for (const r of raw.records) {
        recs.push(rec({
          id: str(r.id), municipality_code: codeOf(str(r.municipality)), fiscal_year: Number(r.fiscal_year), fiscal_year_label: str(r.fiscal_year),
          item: str(r.item), amount_yen: r.amount_yen as number, original_value: str(r.amount_yen), original_unit: "円",
          basis_label: str(r.basis), cost_category: str(r.cost_category), parent_id: str(r.parent_id) || null,
          aggregation_role: str(r.aggregation_role) as SurveyRecord["aggregation_role"], period: str(r.period),
          source_url: str(r.source_url) || null, source_page: str(r.source_page) || null,
          note: [str(r.note), str(r.tax_basis) !== "資料表記による" ? str(r.tax_basis) : ""].filter(Boolean).join(" "),
        }));
      }
    } else if (m.format === "simple_json") {
      const raw = readJson(m.file) as Record<string, unknown>[];
      let n = 0;
      for (const r of raw) {
        const code = codeOf(str(r["市町村"]));
        const amount = r["金額（円）"];
        if (str(r["資料種別"]) === "未特定" || amount === null || amount === "") {
          if (amount !== null && amount !== "") throw new Error(`${r["市町村"]}: 未特定の行に金額があります`);
          st(code).note.push(`${str(r["確認できた項目"])}（${str(r["年度"])}年度）：${str(r["備考"])}`);
          st(code).url ??= str(r["出典URL"]) || null;
          continue;
        }
        n++;
        recs.push(rec({
          id: `${m.id_prefix}${String(n).padStart(3, "0")}`, municipality_code: code,
          fiscal_year: Number(r["年度"]), fiscal_year_label: str(r["年度"]), item: str(r["確認できた項目"]),
          amount_yen: Number(amount), original_value: str(amount), original_unit: "円",
          basis_label: str(r["資料種別"]),
          // 決算審議の答弁で示された決算額（資料の「決算実績か」が「はい」）は決算として扱う
          ...(str(r["決算実績か"]) === "はい" && normalizeBasis(str(r["資料種別"]), str(r["確認できた項目"])) === "答弁" ? { basis: "決算実績" } : {}),
          source_url: str(r["出典URL"]) || null, note: str(r["備考"]),
        }));
      }
    } else if (m.format === "itemized") {
      const raw = readJson(m.file) as Record<string, unknown>[];
      for (const r of raw) {
        if (str(r.prefecture) !== prefName(m.pref_code)) throw new Error(`${str(r.record_id)}: ${prefName(m.pref_code)}の行ではありません`);
        const rel = str(r.standardization_relation) === "明示" ? "標準化との関係が資料に明示されています。" : "";
        recs.push(rec({
          id: str(r.record_id), municipality_code: codeOf(str(r.municipality)),
          fiscal_year: Number(r.fiscal_year), fiscal_year_label: str(r.fiscal_year), item: str(r.item_name),
          amount_yen: r.amount_yen === null || r.amount_yen === "" ? null : Number(r.amount_yen),
          original_value: str(r.original_value) || null, original_unit: str(r.original_unit) || null,
          basis_label: str(r.amount_type), flow: str(r.flow) === "歳入" ? "歳入" : "歳出",
          cost_category: str(r.cost_category), parent_id: str(r.parent_id) || null,
          source_url: str(r.source_url) || null, source_page: str(r.pdf_page) || null,
          note: [rel, str(r.notes), str(r.precision) && str(r.precision) !== "原資料の円単位" ? `${str(r.precision)}（円の桁まで正確ではありません）。` : "", str(r.source_document) ? `資料：${str(r.source_document)}` : ""].filter(Boolean).join(" "),
        }));
      }
      for (const s of parseCsv(readText(m.status_file!))) {
        const code = codeOf(s.municipality);
        Object.assign(st(code), { status: s.status, url: s.latest_source_url || s.source_url || null });
        if (s.remaining) st(code).note.push(`残る確認：${s.remaining}`);
      }
      for (const c of parseCsv(readText(m.coverage_file!))) {
        if (c.amount_yen) throw new Error(`欠測管理表に金額があります：${c.municipality} ${c.fiscal_year}`);
        coverage.push({ municipality_code: codeOf(c.municipality), fiscal_year: Number(c.fiscal_year), status: c.coverage_status ?? c.status });
      }
      if (m.funding_file) {
        for (const x of parseCsv(readText(m.funding_file))) {
          if (!/^\d+$/.test(x.amount_yen)) throw new Error(`財源内訳 ${x.record_id}: 金額が整数円ではありません`);
          funding.push({ record_id: x.record_id, category: x.funding_category, amount_yen: Number(x.amount_yen), note: x.notes });
        }
      }
    } else if (m.format === "saitama") {
      let n = 0;
      for (const r of parseCsv(readText(m.file))) {
        n++;
        const fyText = r["年度"];
        const fy = /^\d{4}$/.test(fyText) ? Number(fyText) : /^(\d{4})\(参考\)$/.test(fyText) ? Number(fyText.slice(0, 4)) : null;
        const amount = r["金額(円)"];
        if (!/^-?\d+$/.test(amount)) throw new Error(`${r["市町村"]} ${r["項目"]}: 金額が整数円ではありません`);
        recs.push(rec({
          id: `${m.id_prefix}${String(n).padStart(3, "0")}`, municipality_code: codeOf(r["市町村"]),
          fiscal_year: fy, fiscal_year_label: fyText, item: r["項目"], amount_yen: Number(amount),
          original_value: amount, original_unit: "円", basis_label: r["区分"], source_url: r["出典URL"] || null,
          note: [fy === null ? `資料の年度表記「${fyText}」のため年度を確定していません。` : fyText !== String(fy) ? `年度の表記は「${fyText}」。` : "", r["備考"]].filter(Boolean).join(""),
        }));
      }
      // 未特定の市町村は報告書の一覧から（行は作らない）
      const md = readText(m.report_file!);
      const list = md.split(/## 未特定の\d+市町村/)[1]?.trim().split(/[、\s]+/).filter(Boolean) ?? [];
      for (const name of list) st(codeOf(name)).note.push(m.unspecified_note ?? "");
    }

    // 内数の指定と、合計から外す行（surveys.json に理由つきで書いたもの）
    const find = (x: { municipality: string; fiscal_year: number; item: string }) => {
      const hits = recs.filter((r) => r.municipality_code === codeOf(x.municipality) && r.fiscal_year === x.fiscal_year && r.item === x.item);
      if (hits.length !== 1) throw new Error(`${x.municipality} ${x.fiscal_year} 「${x.item}」が1行に決まりません（${hits.length}行）`);
      return hits[0];
    };
    for (const c of m.contained ?? []) {
      const child = find(c), parent = find({ ...c, item: c.parent_item });
      Object.assign(child, { parent_id: parent.id, aggregation_role: "内数" });
    }
    for (const x of m.exclude_from_total ?? []) find(x).exclude_reason = x.reason;

    // 市町村の一覧（県の全市町村）。資料に状態がなければ行から決める
    for (const d of all) {
      const code = d[0];
      const s = status.get(code);
      const mine = recs.filter((r) => r.municipality_code === code);
      const derived = mine.some((r) => r.basis === "決算実績" && r.amount_yen !== null && r.flow === "歳出")
        ? "決算実績あり" : mine.length ? "予算・契約・答弁のみ" : "具体額未特定";
      if (!s && mine.length === 0) throw new Error(`${prefName(m.pref_code)}${d[2]} が資料に出てきません（調査対象の漏れ）`);
      municipalities.push({
        code, pref_code: m.pref_code, name: d[2], status: s?.status ?? derived,
        note: (s?.note ?? []).filter(Boolean).join(" "), source_url: s?.url ?? null,
      });
    }
    prefectures.push({
      pref_code: m.pref_code, name: prefName(m.pref_code), as_of: m.as_of, status: m.status,
      summary: m.summary, notes: m.notes, municipality_count: all.length,
    });
    records.push(...recs);
  }
  return { prefectures, municipalities, records, coverage, funding };
}

/** 取り込んだデータの約束ごとを確かめる。問題の一覧を返す（空なら合格） */
export function checkSurveys(d: SurveyData): string[] {
  const out: string[] = [];
  const ids = new Set<string>();
  const byId = new Map(d.records.map((r) => [r.id, r]));
  const codes = new Set(d.municipalities.map((m) => m.code));
  for (const r of d.records) {
    if (ids.has(r.id)) out.push(`${r.id}: IDが重複しています`);
    ids.add(r.id);
    if (!codes.has(r.municipality_code)) out.push(`${r.id}: 市町村が一覧にありません`);
    if (r.amount_yen === null && !r.original_value) out.push(`${r.id}: 金額も原数値もありません`);
    if (r.amount_yen !== null && !Number.isInteger(r.amount_yen)) out.push(`${r.id}: 金額が整数円ではありません`);
    if (r.amount_yen !== null && r.amount_yen < 0 && r.basis !== "補正予算減額") out.push(`${r.id}: 負の金額は補正予算減額だけです`);
    if ((r.aggregation_role === "内数") !== (r.parent_id !== null)) out.push(`${r.id}: 内数の行だけが親を持ちます`);
    if (r.parent_id) {
      const p = byId.get(r.parent_id);
      if (!p) out.push(`${r.id}: 親 ${r.parent_id} がありません`);
      else if (p.municipality_code !== r.municipality_code || p.fiscal_year !== r.fiscal_year) out.push(`${r.id}: 親と市町村・年度が違います`);
    }
    if (!r.source_url) out.push(`${r.id}: 出典URLがありません`);
  }
  for (const f of d.funding) if (!byId.has(f.record_id)) out.push(`財源内訳: ${f.record_id} がありません`);
  for (const p of d.prefectures) {
    const n = d.municipalities.filter((m) => m.pref_code === p.pref_code).length;
    if (n !== p.municipality_count) out.push(`${p.name}: 市町村数が一致しません`);
  }
  return out;
}
