import { useId, type ReactNode } from "react";
import type { Comparison, Source } from "./types";
import {
  BASIS_LABEL, LEVEL_LABEL, STAT_LABEL, basisPair, changePct, difference, domainOf, fiscalYear,
  formatChange, formatDiff, formatOku, formatRatio, formatYen, primaryRecordLabel, totalRatio,
} from "./calc";

export type SourceMap = Map<string, Source>;

export function sourceName(s: Source): string {
  // title が null なら推測せず、出典キー・参照ラベル・ドメインを出す
  if (s.title) return s.title;
  return `${s.id}：${s.reference_label ?? "参照ラベルなし"}（${domainOf(s.url)}）`;
}

export function SourceLinks({ ids, sources, label = "出典" }: { ids: string[]; sources: SourceMap; label?: string }) {
  if (!ids.length) return <p className="src-line">{label}：今回の確認資料なし</p>;
  return (
    <p className="src-line">
      {label}：
      {ids.map((id, i) => {
        const s = sources.get(id);
        return (
          <span key={id}>
            {i > 0 && "、"}
            {s ? (
              <a href={s.url} target="_blank" rel="noopener noreferrer">
                {sourceName(s)}
              </a>
            ) : (
              <span className="warn">{id}（出典が見つかりません）</span>
            )}
          </span>
        );
      })}
    </p>
  );
}

export function Notes({ summary = "注記", children }: { summary?: string; children: ReactNode }) {
  return (
    <details className="notes">
      <summary>{summary}</summary>
      <div>{children}</div>
    </details>
  );
}

export function KindTag({ c }: { c: Comparison }) {
  return (
    <span className="kind" title={`値の種類：${basisPair(c)}`}>
      {c.value_kind_label ?? basisPair(c)}
    </span>
  );
}

export function Direction({ ratio }: { ratio: number | null }) {
  if (ratio === null) return <span className="dir">増減の計算不能</span>;
  if (ratio > 1) return <span className="dir up">▲ 増加</span>;
  if (ratio < 1) return <span className="dir down">▼ 減少</span>;
  return <span className="dir">変化なし</span>;
}

/** 移行前・移行後の横棒2本。ゼロ起点、パネル内で共通の軸 */
export function AmountBars({
  rows, onSelect, selectedId, caption,
}: {
  rows: Comparison[];
  onSelect: (id: string) => void;
  selectedId: string | null;
  caption: string;
}) {
  const max = Math.max(...rows.flatMap((c) => [c.before_amount_yen ?? 0, c.after_amount_yen ?? 0]));
  const ticks = niceTicks(max / 1e8);
  const axisMax = ticks[ticks.length - 1] * 1e8;
  // 棒の領域はトラック幅の60%。軸目盛りも同じ60%幅に置く
  const w = (y: number) => `${(y / axisMax) * 60}%`;
  return (
    <div className="bars" role="group" aria-label={caption}>
      <div className="bar-legend" aria-hidden="true">
        <span><i className="sw before" />移行前</span>
        <span><i className="sw after" />移行後</span>
        <span className="muted">単位：億円（ゼロ起点）</span>
      </div>
      {rows.map((c) => {
        const r = totalRatio(c.before_amount_yen, c.after_amount_yen);
        return (
          <button
            type="button"
            key={c.id}
            className={`bar-row${selectedId === c.id ? " sel" : ""}`}
            onClick={() => onSelect(c.id)}
            aria-pressed={selectedId === c.id}
            aria-label={`${c.name}：移行前${formatOku(c.before_amount_yen)}（${BASIS_LABEL[c.before_basis]}）、移行後${formatOku(c.after_amount_yen)}（${BASIS_LABEL[c.after_basis]}）、計算した総額比${formatRatio(r)}。詳細を表示`}
          >
            <span className="bar-head">
              <b>{c.name}</b>
              <span className="muted">{c.period_label ?? "期間未確認"}</span>
              <KindTag c={c} />
            </span>
            <span className="bar-track" title={`移行前 ${formatYen(c.before_amount_yen)}（${BASIS_LABEL[c.before_basis]}）`}>
              <span className="bar before" style={{ width: w(c.before_amount_yen ?? 0) }} />
              <span className="bar-val">{formatOku(c.before_amount_yen)}<small>（{BASIS_LABEL[c.before_basis]}）</small></span>
            </span>
            <span className="bar-track" title={`移行後 ${formatYen(c.after_amount_yen)}（${BASIS_LABEL[c.after_basis]}）`}>
              <span className="bar after" style={{ width: w(c.after_amount_yen ?? 0) }} />
              <span className="bar-val">{formatOku(c.after_amount_yen)}<small>（{BASIS_LABEL[c.after_basis]}）</small></span>
            </span>
            <span className="bar-foot">
              計算した総額比 {formatRatio(r)}・{formatChange(changePct(r))} <Direction ratio={r} />
              {c.reported_ratio !== null && <> ／ 資料記載 {c.reported_ratio_text ?? c.reported_ratio}倍</>}
            </span>
          </button>
        );
      })}
      <div className="axis" aria-hidden="true">
        {ticks.map((t) => (
          <span key={t} style={{ left: `${(t * 1e8 / axisMax) * 100}%` }}>{t}</span>
        ))}
      </div>
    </div>
  );
}

export function niceTicks(maxOku: number): number[] {
  if (maxOku <= 0) return [0, 1];
  const raw = maxOku / 4;
  const mag = 10 ** Math.floor(Math.log10(raw));
  const step = [1, 2, 2.5, 5, 10].map((m) => m * mag).find((s) => s >= raw) ?? 10 * mag;
  const out: number[] = [];
  for (let t = 0; t < maxOku + step * 0.999; t += step) out.push(Number(t.toFixed(6)));
  if (out[out.length - 1] < maxOku) out.push(Number((out[out.length - 1] + step).toFixed(6)));
  return out;
}

/** 倍率だけの事例・調査。点（または範囲）を 1倍の基準線つきの軸に置く */
export function RatioDots({
  rows, onSelect, selectedId, caption, max = 6,
}: {
  rows: Comparison[];
  onSelect: (id: string) => void;
  selectedId: string | null;
  caption: string;
  max?: number;
}) {
  const pos = (v: number) => `${(Math.min(v, max) / max) * 100}%`;
  return (
    <div className="dots" role="group" aria-label={caption}>
      {rows.map((c) => {
        const hasRange = c.reported_ratio_min !== null && c.reported_ratio_max !== null;
        const text = hasRange
          ? `${c.reported_ratio_text}倍（範囲。中点は平均ではない）`
          : c.reported_ratio !== null
            ? `${c.reported_ratio_text ?? c.reported_ratio}倍（${STAT_LABEL[c.reported_ratio_statistic]}）`
            : c.reported_difference_yen !== null
              ? `年 ${formatDiff(c.reported_difference_yen)}（資料記載の増加額。移行前後の額・倍率は不明）`
              : "倍率は資料に記載なし";
        return (
          <button
            type="button"
            key={c.id}
            className={`dot-row${selectedId === c.id ? " sel" : ""}`}
            onClick={() => onSelect(c.id)}
            aria-pressed={selectedId === c.id}
            aria-label={`${c.name}（${c.prefecture_label}）：${text}。詳細を表示`}
          >
            <span className="bar-head">
              <b>{c.name}</b>
              <span className="muted">{c.prefecture_label}・{c.period_label ?? "期間未確認"}</span>
              <KindTag c={c} />
            </span>
            <span className="dot-track" aria-hidden="true">
              <span className="one" style={{ left: pos(1) }} />
              {hasRange && (
                <span className="range" style={{ left: pos(c.reported_ratio_min!), width: `calc(${pos(c.reported_ratio_max!)} - ${pos(c.reported_ratio_min!)})` }} />
              )}
              {!hasRange && c.reported_ratio !== null && <span className="dot" style={{ left: pos(c.reported_ratio) }} />}
            </span>
            <span className="bar-foot">{text}</span>
          </button>
        );
      })}
      <div className="axis" aria-hidden="true">
        {Array.from({ length: max + 1 }, (_, i) => (
          <span key={i} style={{ left: `${(i / max) * 100}%` }}>{i}倍</span>
        ))}
      </div>
    </div>
  );
}

/** グラフと同じ内容を読み上げ可能な表で */
export function ComparisonTable({ rows, caption }: { rows: Comparison[]; caption: string }) {
  const id = useId();
  return (
    <div className="table-wrap" role="region" aria-labelledby={id} tabIndex={0}>
      <table>
        <caption id={id}>{caption}</caption>
        <thead>
          <tr>
            <th scope="col">ID</th>
            <th scope="col">名称</th>
            <th scope="col">比較単位</th>
            <th scope="col">期間</th>
            <th scope="col">移行前</th>
            <th scope="col">移行後</th>
            <th scope="col">資料記載倍率</th>
            <th scope="col">計算した総額比</th>
            <th scope="col">出典</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((c) => {
            const r = totalRatio(c.before_amount_yen, c.after_amount_yen);
            return (
              <tr key={c.id}>
                <td>{c.id}</td>
                <th scope="row">{c.name}</th>
                <td>{LEVEL_LABEL[c.aggregation_level]}</td>
                <td>{c.period_label ?? "期間未確認"}</td>
                <td>{formatOku(c.before_amount_yen)}<br /><small>{BASIS_LABEL[c.before_basis]}</small></td>
                <td>{formatOku(c.after_amount_yen)}<br /><small>{BASIS_LABEL[c.after_basis]}</small></td>
                <td>
                  {c.reported_ratio_min !== null && c.reported_ratio_max !== null
                    ? `${c.reported_ratio_min}〜${c.reported_ratio_max}倍（範囲）`
                    : c.reported_ratio !== null
                      ? `${c.reported_ratio_text ?? c.reported_ratio}倍`
                      : c.reported_difference_yen !== null
                        ? `倍率記載なし（増加額 ${formatDiff(c.reported_difference_yen)}）`
                        : "記載なし"}
                </td>
                <td>{formatRatio(r)}</td>
                <td>{c.source_ids.join("、")}</td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}

export function ComparisonDetail({ c, sources, onClose }: { c: Comparison; sources: SourceMap; onClose?: () => void }) {
  const r = totalRatio(c.before_amount_yen, c.after_amount_yen);
  const diff = difference(c.before_amount_yen, c.after_amount_yen);
  return (
    <article className="detail" aria-labelledby={`d-${c.id}`}>
      <header>
        <h3 id={`d-${c.id}`}>{c.name}</h3>
        {onClose && <button type="button" className="ghost" onClick={onClose}>閉じる</button>}
      </header>
      <p className="muted">{c.id}・{c.prefecture_label}・{LEVEL_LABEL[c.aggregation_level]}</p>
      <dl>
        <dt>比較単位</dt><dd>{LEVEL_LABEL[c.aggregation_level]}{c.sample_size !== null && `（${c.sample_size}団体）`}</dd>
        <dt>対象業務・費目</dt><dd>{c.cost_scope ?? "記載なし"}</dd>
        <dt>比較期間</dt><dd>{c.period_label ?? "期間未確認"}（移行前 {fiscalYear(c.before_fiscal_year)}、移行後 {fiscalYear(c.after_fiscal_year)}）</dd>
        <dt>移行前</dt><dd>{formatOku(c.before_amount_yen)}{c.before_amount_yen !== null && <small>（{formatYen(c.before_amount_yen)}）</small>}<br /><span className="kind">{BASIS_LABEL[c.before_basis]}</span></dd>
        <dt>移行後</dt><dd>{formatOku(c.after_amount_yen)}{c.after_amount_yen !== null && <small>（{formatYen(c.after_amount_yen)}）</small>}<br /><span className="kind">{BASIS_LABEL[c.after_basis]}</span></dd>
        <dt>資料記載の倍率</dt>
        <dd>
          {c.reported_ratio_min !== null && c.reported_ratio_max !== null
            ? `${c.reported_ratio_min}〜${c.reported_ratio_max}倍（範囲）`
            : c.reported_ratio !== null
              ? `${c.reported_ratio_text ?? c.reported_ratio}倍`
              : c.reported_ratio_text
                ? `記載なし（元表の表記「${c.reported_ratio_text}」は金額からの計算値）`
                : "記載なし"}
          <br /><small>{STAT_LABEL[c.reported_ratio_statistic]}</small>
        </dd>
        <dt>計算した総額比</dt>
        <dd>
          {formatRatio(r, 4)}（移行後÷移行前、元の金額から計算）
          {r !== null && <><br />増減率 {formatChange(changePct(r))}</>}
          {r !== null && c.reported_ratio !== null && Math.abs(Number(r.toFixed(2)) - c.reported_ratio) >= 0.005 && (
            <><br /><small>資料記載の{c.reported_ratio}倍は資料側の丸めまたは別の算出。どちらも書き換えずに並べています。</small></>
          )}
        </dd>
        <dt>差額</dt>
        <dd>
          計算 {formatDiff(diff)}
          {c.reported_difference_yen !== null && <><br />資料記載 {formatDiff(c.reported_difference_yen)}（{formatYen(c.reported_difference_yen)}）</>}
          {diff !== null && c.reported_difference_yen !== null && diff !== c.reported_difference_yen && (
            <><br /><small>計算値と資料記載値の差 {formatYen(Math.abs(diff - c.reported_difference_yen))} は丸めによるもの。</small></>
          )}
        </dd>
        <dt>値の確認</dt><dd>{primaryRecordLabel(c.source_primary_record_available)}</dd>
        <dt>注記</dt><dd>{c.notes || "注記なし"}</dd>
      </dl>
      <SourceLinks ids={c.source_ids} sources={sources} />
    </article>
  );
}

/** 詳細欄が下に積まれる狭い画面では、選択後に詳細欄までスクロールする */
export function revealDetail() {
  if (!window.matchMedia("(max-width: 900px)").matches) return;
  requestAnimationFrame(() => document.querySelector(".detail-col")?.scrollIntoView({ behavior: "smooth", block: "start" }));
}
