// 日本地図（都道府県）と都道府県内の市区町村地図。形は public/geo/ の事前計算済みSVGパス。
import { useEffect, useState, type KeyboardEvent } from "react";
import type { CoverageStatus, PrefMunicipalitySummary } from "./types";
import { COVERAGE_LABEL } from "./calc";
import { CHANGE_LEGEND, type ChangeStatus } from "./direction";

/** 斜線・しま模様の塗り（倍率なしの増加、混在、未確認）。ページに1回だけ置く */
export function MapPatterns() {
  return (
    <svg width="0" height="0" style={{ position: "absolute" }} aria-hidden="true" focusable="false">
      <defs>
        <pattern id="pat-incq" width="6" height="6" patternUnits="userSpaceOnUse" patternTransform="rotate(45)">
          <rect width="6" height="6" fill="#fbe3cc" />
          <rect width="2.4" height="6" fill="#e8893a" />
        </pattern>
        <pattern id="pat-mixed" width="8" height="8" patternUnits="userSpaceOnUse" patternTransform="rotate(45)">
          <rect width="4" height="8" fill="#e8893a" />
          <rect x="4" width="4" height="8" fill="#1f8a87" />
        </pattern>
      </defs>
    </svg>
  );
}

export const changeLabel = (st: ChangeStatus | undefined) => {
  const item = CHANGE_LEGEND.find((l) => l.cls === (st?.cls ?? "none"));
  const min = st?.minRatio != null ? `・確認できた最小の倍率 ${Math.round(st.minRatio * 100) / 100}倍` : "";
  return `${item?.label ?? ""}${min}`;
};

export const MAP_CREDIT = "地図：「国土数値情報（行政区域データ）」（国土交通省）をもとに smartnews-smri/japan-topography が簡素化したものを加工して作成";

interface JapanGeo {
  width: number;
  height: number;
  inset: { x: number; y: number; w: number; h: number; label: string };
  prefs: { code: string; name: string; d: string; cx: number; cy: number }[];
}
export interface PrefGeo {
  width: number;
  height: number;
  munis: { code: string; d: string; cx: number; cy: number }[];
  offMap: string[];
  missing: string[];
}

type Loaded<T> = { kind: "loading" } | { kind: "error"; message: string } | { kind: "ready"; value: T };

const geoCache = new Map<string, Promise<unknown>>();
export function loadJson<T>(url: string): Promise<T> {
  if (!geoCache.has(url)) {
    geoCache.set(
      url,
      fetch(url).then((r) => {
        if (!r.ok) throw new Error(`${url} を読み込めません（HTTP ${r.status}）`);
        return r.json();
      }),
    );
  }
  const p = geoCache.get(url) as Promise<T>;
  p.catch(() => geoCache.delete(url));
  return p;
}

export function useJson<T>(url: string | null): Loaded<T> {
  const [state, setState] = useState<{ url: string | null; v: Loaded<T> }>({ url: null, v: { kind: "loading" } });
  useEffect(() => {
    if (!url) return;
    let live = true;
    loadJson<T>(url).then(
      (value) => live && setState({ url, v: { kind: "ready", value } }),
      (e: unknown) => live && setState({ url, v: { kind: "error", message: e instanceof Error ? e.message : String(e) } }),
    );
    return () => { live = false; };
  }, [url]);
  return state.url === url ? state.v : { kind: "loading" };
}

const onKey = (fn: () => void) => (e: KeyboardEvent) => {
  if (e.key === "Enter" || e.key === " ") { e.preventDefault(); fn(); }
};

export type PrefLayer = "change" | "coverage" | "tokutei";

/** 特定移行支援の市区町村の割合（％）の段階。0％も実データ（該当なし）なので「未確認」とは別の色 */
export const TOKUTEI_SHARE_STEPS = [
  { min: 0, max: 0, label: "0％", cls: "seq0" },
  { min: 0.0001, max: 40, label: "40％未満", cls: "seq1" },
  { min: 40, max: 60, label: "40〜60％未満", cls: "seq2" },
  { min: 60, max: 80, label: "60〜80％未満", cls: "seq3" },
  { min: 80, max: 101, label: "80％以上", cls: "seq4" },
];
export const shareClass = (pct: number) =>
  (TOKUTEI_SHARE_STEPS.find((s) => (s.min === 0 && s.max === 0 ? pct === 0 : pct >= s.min && pct < s.max)) ?? TOKUTEI_SHARE_STEPS[0]).cls;

export function JapanMap({
  coverage, summary, change, layer, selected, onSelect,
}: {
  coverage: Map<string, CoverageStatus>;
  change: Map<string, ChangeStatus>;
  summary: Map<string, PrefMunicipalitySummary>;
  layer: PrefLayer;
  selected: string | null;
  onSelect: (code: string) => void;
}) {
  const geo = useJson<JapanGeo>(`${import.meta.env.BASE_URL}geo/japan.json`);
  if (geo.kind === "loading") return <p role="status" className="map-ph">地図を読み込んでいます…</p>;
  if (geo.kind === "error") return <p className="error">地図を表示できません：{geo.message}（下の一覧から選べます）</p>;
  const g = geo.value;
  const label = (code: string, name: string) => {
    const s = summary.get(code);
    const cov = COVERAGE_LABEL[coverage.get(code) ?? "not_confirmed"];
    const tk = s ? `特定移行支援の市区町村 ${s.tokutei_municipalities}／${s.municipalities}（${pct(s)}％）` : "";
    if (layer === "change") return `${name}：${changeLabel(change.get(code))}`;
    return layer === "coverage" ? `${name}：${cov}` : `${name}：${tk}`;
  };
  return (
    <svg className="map japan" viewBox={`0 0 ${g.width} ${g.height}`} role="group" aria-label="日本地図。都道府県を選ぶと詳細が出ます">
      <rect className="inset" x={g.inset.x} y={g.inset.y} width={g.inset.w} height={g.inset.h} rx="6" />
      <text className="inset-label" x={g.inset.x + 8} y={g.inset.y + 18}>{g.inset.label}</text>
      {g.prefs.map((p) => {
        const s = summary.get(p.code);
        const cls = layer === "change" ? `chg-${change.get(p.code)?.cls ?? "none"}` : layer === "coverage" ? `cov-${coverage.get(p.code) ?? "not_confirmed"}` : s ? shareClass(pct(s)) : "seq0";
        return (
          <path
            key={p.code}
            d={p.d}
            className={`area ${cls}${selected === p.code ? " sel" : ""}`}
            role="button"
            tabIndex={0}
            aria-label={label(p.code, p.name)}
            aria-pressed={selected === p.code}
            onClick={() => onSelect(p.code)}
            onKeyDown={onKey(() => onSelect(p.code))}
          >
            <title>{label(p.code, p.name)}</title>
          </path>
        );
      })}
      {/* 選択中の県を最前面に縁取り */}
      {selected && (() => {
        const p = g.prefs.find((x) => x.code === selected);
        return p ? <path d={p.d} className="sel-outline" aria-hidden="true" /> : null;
      })()}
    </svg>
  );
}

export const pct = (s: PrefMunicipalitySummary) => (s.municipalities ? Math.round((s.tokutei_municipalities / s.municipalities) * 1000) / 10 : 0);

export type MuniLayer = "change" | "records" | "tokutei";

export const TOKUTEI_COUNT_STEPS = [
  { min: 0, max: 0, label: "0業務（該当なし）", cls: "seq0" },
  { min: 1, max: 2, label: "1〜2業務", cls: "seq1" },
  { min: 3, max: 5, label: "3〜5業務", cls: "seq2" },
  { min: 6, max: 10, label: "6〜10業務", cls: "seq3" },
  { min: 11, max: 99, label: "11業務以上", cls: "seq4" },
];
export const countClass = (n: number) => (TOKUTEI_COUNT_STEPS.find((s) => n >= s.min && n <= s.max) ?? TOKUTEI_COUNT_STEPS[0]).cls;
export const tokuteiCount = (flags: string) => [...flags].filter((f) => f === "1").length;

export function MuniMap({
  geo, layer, info, change, selected, onSelect,
}: {
  geo: PrefGeo;
  layer: MuniLayer;
  change: Map<string, ChangeStatus>;
  info: Map<string, { name: string; kind: string; tokutei: number; records: number }>;
  selected: string | null;
  onSelect: (code: string) => void;
}) {
  const label = (code: string) => {
    const m = info.get(code);
    if (!m) return code;
    if (layer === "change") return `${m.name}：${changeLabel(change.get(code))}`;
    return layer === "records"
      ? `${m.name}：${m.records ? `費用の比較レコード ${m.records}件` : "今回比較値未確認"}`
      : `${m.name}：特定移行支援 ${m.tokutei}業務`;
  };
  return (
    <svg className="map muni" viewBox={`0 0 ${geo.width} ${geo.height}`} role="group" aria-label="市区町村の地図。選ぶと詳細が出ます">
      {geo.munis.map((m) => {
        const i = info.get(m.code);
        const cls = layer === "change" ? `chg-${change.get(m.code)?.cls ?? "none"}` : layer === "records" ? (i && i.records ? "rec-yes" : "rec-no") : countClass(i?.tokutei ?? 0);
        return (
          <path
            key={m.code}
            d={m.d}
            className={`area ${cls}${selected === m.code ? " sel" : ""}`}
            role="button"
            tabIndex={0}
            aria-label={label(m.code)}
            aria-pressed={selected === m.code}
            onClick={() => onSelect(m.code)}
            onKeyDown={onKey(() => onSelect(m.code))}
          >
            <title>{label(m.code)}</title>
          </path>
        );
      })}
      {selected && (() => {
        const p = geo.munis.find((x) => x.code === selected);
        return p ? <path d={p.d} className="sel-outline" aria-hidden="true" /> : null;
      })()}
    </svg>
  );
}

interface JapanMuniGeo {
  width: number;
  height: number;
  inset: { x: number; y: number; w: number; h: number; label: string };
  munis: { code: string; d: string; cx: number; cy: number }[];
}

/** 全国の市区町村を増減で塗る地図。名前は市区町村データ（names）から引く */
export function JapanMuniMap({
  change, names, selected, onSelect,
}: {
  change: Map<string, ChangeStatus>;
  names: Map<string, string>;
  selected: string | null;
  onSelect: (code: string) => void;
}) {
  const geo = useJson<JapanMuniGeo>(`${import.meta.env.BASE_URL}geo/japan-muni.json`);
  if (geo.kind === "loading") return <p role="status" className="map-ph">全国の市区町村の地図を読み込んでいます…</p>;
  if (geo.kind === "error") return <p className="error">地図を表示できません：{geo.message}</p>;
  const g = geo.value;
  // 色のついた団体だけを操作できるようにし、残りは背景として描く（1,700団体以上のフォーカス移動を避ける）
  const known = g.munis.filter((m) => change.has(m.code));
  const label = (code: string) => `${names.get(code) ?? code}：${changeLabel(change.get(code))}`;
  return (
    <svg className="map japan muni-all" viewBox={`0 0 ${g.width} ${g.height}`} role="group" aria-label="全国の市区町村の地図。色のついた市区町村を選ぶと詳細が出ます">
      <rect className="inset" x={g.inset.x} y={g.inset.y} width={g.inset.w} height={g.inset.h} rx="6" />
      <text className="inset-label" x={g.inset.x + 8} y={g.inset.y + 18}>{g.inset.label}</text>
      <g aria-hidden="true">
        {g.munis.filter((m) => !change.has(m.code)).map((m) => <path key={m.code} d={m.d} className="area bg chg-none" />)}
      </g>
      {known.map((m) => (
        <path
          key={m.code}
          d={m.d}
          className={`area chg-${change.get(m.code)?.cls}${selected === m.code ? " sel" : ""}`}
          role="button"
          tabIndex={0}
          aria-label={label(m.code)}
          aria-pressed={selected === m.code}
          onClick={() => onSelect(m.code)}
          onKeyDown={onKey(() => onSelect(m.code))}
        >
          <title>{label(m.code)}</title>
        </path>
      ))}
      {known.map((m) => <path key={`o${m.code}`} d={m.d} className="known-outline" aria-hidden="true" />)}
      {/* 小さい市町村も見つけられるよう、位置に印と名前を付ける（印も押せる） */}
      {placeLabels(known, names).map((m) => (
        <g key={`m${m.code}`} className="muni-marker" onClick={() => onSelect(m.code)} aria-hidden="true">
          <circle cx={m.cx} cy={m.cy} r={selected === m.code ? 7 : 5} className={`chg-${change.get(m.code)?.cls}`} />
          {m.ly !== m.cy + 4 && <line x1={m.cx + 4} y1={m.cy} x2={m.cx + 8} y2={m.ly - 4} className="leader" />}
          <text x={m.cx + 8} y={m.ly}>{names.get(m.code) ?? ""}</text>
        </g>
      ))}
    </svg>
  );
}

/** 名前の文字が重ならないよう、近い印どうしは下へずらす（上から順に置く） */
export function placeLabels<T extends { code: string; cx: number; cy: number }>(items: T[], names: Map<string, string>): (T & { ly: number })[] {
  const placed: (T & { ly: number })[] = [];
  for (const m of [...items].sort((a, b) => a.cy - b.cy || a.cx - b.cx)) {
    let ly = m.cy + 4;
    const w = (names.get(m.code)?.length ?? 2) * 12 + 8;
    for (let k = 0; k < 10; k++) {
      const hit = placed.some((p) => Math.abs(p.ly - ly) < 13 && m.cx < p.cx + ((names.get(p.code)?.length ?? 2) * 12 + 8) && p.cx < m.cx + w);
      if (!hit) break;
      ly += 13;
    }
    placed.push({ ...m, ly });
  }
  return placed;
}

/** 中央ぞろえの市町村名が重ならないよう、近いものは上下にずらす（線で元の位置につなぐ） */
export function centeredLabels<T extends { cx: number; cy: number; name: string }>(items: T[], W = 11): (T & { ly: number })[] {
  const H = W + 2;
  const placed: (T & { ly: number })[] = [];
  const hits = (x: number, y: number, w: number) => placed.some((q) => Math.abs(q.ly - y) < H && Math.abs(q.cx - x) < (w + q.name.length * W) / 2 + 2);
  for (const m of [...items].sort((a, b) => a.cy - b.cy || a.cx - b.cx)) {
    const w = m.name.length * W;
    const ly = [0, H, -H, 2 * H, -2 * H, 3 * H, -3 * H].map((d) => m.cy + d).find((y) => !hits(m.cx, y, w)) ?? m.cy;
    placed.push({ ...m, ly });
  }
  return placed;
}

