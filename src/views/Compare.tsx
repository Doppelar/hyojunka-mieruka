import { useMemo } from "react";
import type { AggregationLevel, Basis, Dataset } from "../types";
import { AmountBars, ComparisonDetail, ComparisonTable, RatioDots, revealDetail, type SourceMap } from "../components";
import { BASIS_LABEL, LEVEL_LABEL } from "../calc";
import { applyFilters, EMPTY_FILTERS, filterOptions, groupComparisons, groupCount, type Filters } from "../filter";
import { download, toCsv, toJson } from "../exporters";

export function Compare({
  data, sources, filters, setFilters, selectedId, setSelectedId,
}: {
  data: Dataset;
  sources: SourceMap;
  filters: Filters;
  setFilters: (f: Filters) => void;
  selectedId: string | null;
  setSelectedId: (id: string | null) => void;
}) {
  const opts = useMemo(() => filterOptions(data.comparisons), [data]);
  const rows = useMemo(() => applyFilters(data.comparisons, filters), [data, filters]);
  const g = groupComparisons(rows);
  const prefName = (code: string) => data.prefectures.find((p) => p.code === code)?.name ?? code;
  const selected = data.comparisons.find((c) => c.id === selectedId) ?? null;
  const set = (patch: Partial<Filters>) => setFilters({ ...filters, ...patch });
  const select = (id: string) => {
    const next = selectedId === id ? null : id;
    setSelectedId(next);
    if (next) revealDetail();
  };

  return (
    <section aria-labelledby="h-compare">
      <h2 id="h-compare">自治体・業務の比較</h2>
      <p className="sub">移行前と移行後の運用関連費用。行を押すと、比較単位・期間・値の種類・出典が出ます。全国推計と中核市の集計は「全国の概況」にあります。</p>

      <form className="filters" onSubmit={(e) => e.preventDefault()} aria-label="比較の絞り込み">
        <label>都道府県
          <select value={filters.pref} onChange={(e) => set({ pref: e.target.value })}>
            <option value="">すべて</option>
            {opts.prefCodes.map((c) => <option key={c} value={c}>{prefName(c)}</option>)}
          </select>
        </label>
        <label>自治体名・地域名
          <input type="search" value={filters.query} onChange={(e) => set({ query: e.target.value })} placeholder="例：横浜" />
        </label>
        <label>費用範囲（対象費目）
          <select value={filters.costScope} onChange={(e) => set({ costScope: e.target.value })}>
            <option value="">すべて</option>
            {opts.costScopes.map((s) => <option key={s} value={s}>{s}</option>)}
          </select>
        </label>
        <label>値の種類
          <select value={filters.valueKind} onChange={(e) => set({ valueKind: e.target.value as "" | Basis })}>
            <option value="">すべて</option>
            {opts.bases.map((b) => <option key={b} value={b}>{BASIS_LABEL[b]}</option>)}
          </select>
        </label>
        <label>比較単位
          <select value={filters.level} onChange={(e) => set({ level: e.target.value as "" | AggregationLevel })}>
            <option value="">すべて</option>
            {opts.levels.map((l) => <option key={l} value={l}>{LEVEL_LABEL[l]}</option>)}
          </select>
        </label>
        <label className="check">
          <input type="checkbox" checked={filters.showCounterfactual} onChange={(e) => set({ showCounterfactual: e.target.checked })} />
          旧システムを継続した場合との比較を表示
        </label>
        <button type="button" className="ghost" onClick={() => setFilters(EMPTY_FILTERS)}>条件を戻す</button>
      </form>

      <div className="result-bar" role="status">
        <span>該当 <b>{groupCount(g)}</b> 件（1資料1件で数えています）</span>
        <span className="dl">
          <button type="button" className="ghost" disabled={!rows.length} onClick={() => download("hyojunka-comparisons.json", toJson(rows), "application/json")}>表示中をJSONで保存</button>
          <button type="button" className="ghost" disabled={!rows.length} onClick={() => download("hyojunka-comparisons.csv", toCsv(rows), "text/csv")}>表示中をCSVで保存</button>
        </span>
      </div>

      <div className="split">
        <div>
          {!rows.length && <p className="empty">該当する比較資料は今回未確認</p>}

          {g.municipalAmounts.length > 0 && (
            <Panel title="金額が両方ある事例：自治体全体相当" note="自治体の運用経費全体（または資料が示す範囲）の比較。各行の値の種類と期間を確かめてください。">
              <AmountBars rows={g.municipalAmounts} selectedId={selectedId} onSelect={select} caption="自治体全体相当の移行前後" />
            </Panel>
          )}
          {g.businessAmounts.length > 0 && (
            <Panel title="金額が両方ある事例：特定業務" note="一部の業務だけの比較です。同じ市の業務を足して市全体の額にはしていません（範囲・年度・条件がそろわないため）。">
              <AmountBars rows={g.businessAmounts} selectedId={selectedId} onSelect={select} caption="特定業務の移行前後" />
            </Panel>
          )}
          {g.ratioOnly.length > 0 && (
            <Panel title="倍率・増加額のみの事例" note="移行前の金額が資料にない事例です。金額は逆算していません。">
              <RatioDots rows={g.ratioOnly} selectedId={selectedId} onSelect={select} caption="倍率・増加額のみの事例" />
            </Panel>
          )}
          {g.surveys.length > 0 && (
            <Panel title="都道府県・地域の調査" note="複数団体をまとめた調査です。自治体の事例とは単位が違います。四国の合同調査は4県にまたがる1件です。時点や条件の違う値を線で結んでいません。">
              <RatioDots rows={g.surveys} selectedId={selectedId} onSelect={select} caption="都道府県・地域の調査" />
            </Panel>
          )}
          {g.counterfactual.length > 0 && (
            <Panel title="旧システムを継続した場合との比較" note="移行前の実績ではなく、旧システムを使い続けたと仮定した試算と、移行後の予算を比べたものです。実績からの削減額ではありません。">
              <AmountBars rows={g.counterfactual} selectedId={selectedId} onSelect={select} caption="旧システム継続の仮定との比較" />
            </Panel>
          )}

        </div>

        <aside className="detail-col" aria-live="polite">
          {selected ? (
            <ComparisonDetail c={selected} sources={sources} onClose={() => setSelectedId(null)} />
          ) : (
            <p className="muted">行を選ぶと、ここに詳しい内容が出ます。</p>
          )}
        </aside>
      </div>
      {rows.length > 0 && <ComparisonTable rows={rows} caption={`表示中の${rows.length}件（グラフと同じ内容）`} />}
    </section>
  );
}

function Panel({ title, note, children }: { title: string; note: string; children: React.ReactNode }) {
  return (
    <div className="card">
      <h3>{title}</h3>
      <p className="small">{note}</p>
      {children}
    </div>
  );
}
