import type { Dataset } from "../types";
import { MAP_CREDIT } from "../maps";
import { ComparisonTable, sourceName, type SourceMap } from "../components";
import { domainOf } from "../calc";
import { download, toCsv, toJson } from "../exporters";

export function SourcesView({ data }: { data: Dataset; sources: SourceMap }) {
  const m = data.metadata;
  const usedBy = (id: string) => [
    ...data.comparisons.filter((c) => c.source_ids.includes(id)).map((c) => c.id),
    ...data.prefectures.filter((p) => p.source_ids.includes(id)).map((p) => p.name),
  ];
  return (
    <section aria-labelledby="h-src">
      <h2 id="h-src">出典とデータ</h2>
      <div className="card plain">
        <h3>調査範囲</h3>
        <dl className="meta">
          <dt>データ基準日</dt><dd>{m.data_as_of}</dd>
          <dt>範囲</dt><dd>{m.coverage}</dd>
          <dt>作り方</dt><dd>{m.created_from}</dd>
          <dt>欠測（null）</dt><dd>{m.null_semantics}</dd>
          <dt>金額</dt><dd>{m.amounts}</dd>
          <dt>丸め</dt><dd>{m.rounding_note}</dd>
          <dt>日付</dt><dd>{m.source_dates}</dd>
          <dt>地域</dt><dd>{m.geography_note}</dd>
          <dt>因果の推定</dt><dd>{m.not_for_causal_estimation ? "このデータは因果の推定には使えません" : "記載なし"}</dd>
          <dt>版</dt><dd>{m.dataset_version}</dd>
        </dl>
      </div>

      <h3>出典一覧（{data.sources.length}件）</h3>
      <ol className="sources">
        {data.sources.map((s) => (
          <li key={s.id} id={`src-${s.id}`}>
            <a href={s.url} target="_blank" rel="noopener noreferrer">{sourceName(s)}</a>
            <br /><small>{domainOf(s.url)}・閲覧日 {s.accessed_on ?? "記載なし"}・公表日は今回未構造化・参照：{usedBy(s.id).join("、") || "なし"}</small>
          </li>
        ))}
      </ol>

      <h3>地図・市区町村のデータ</h3>
      <ul className="sources">
        <li><a href="https://www.soumu.go.jp/denshijiti/code.html" target="_blank" rel="noopener noreferrer">総務省「全国地方公共団体コード」（令和6年1月1日現在）</a><br /><small>市区町村1,741団体の名前・区分・団体コード</small></li>
        <li><a href="https://www.digital.go.jp/assets/contents/node/basic_page/field_ref_resources/c58162cb-92e5-4a43-9ad5-095b7c45100c/16aba408/20260630_policies_local_governments_doc_2.xlsx" target="_blank" rel="noopener noreferrer">デジタル庁「特定移行支援システム一覧（令和8年3月末時点）」（Excel）</a><br /><small>市区町村ごと・業務ごとの特定移行支援システムの該当。費用の値ではありません</small></li>
        <li><a href="https://github.com/smartnews-smri/japan-topography" target="_blank" rel="noopener noreferrer">smartnews-smri/japan-topography</a><br /><small>{MAP_CREDIT}。元データ：国土交通省「国土数値情報（行政区域データ）」</small></li>
      </ul>
      <p className="small">データはデータベース（Neon / PostgreSQL）に入っており、年度別の合計はデータベースのビューで計算しています。</p>

      <h3>収録データ（比較{data.comparisons.length}件）</h3>
      <p className="dl">
        <button type="button" className="ghost" onClick={() => download("hyojunka-comparisons-all.json", toJson(data.comparisons), "application/json")}>全件をJSONで保存</button>
        <button type="button" className="ghost" onClick={() => download("hyojunka-comparisons-all.csv", toCsv(data.comparisons), "text/csv")}>全件をCSVで保存</button>
      </p>
      <ComparisonTable rows={data.comparisons} caption="収録している比較レコード（全件）" />
    </section>
  );
}
