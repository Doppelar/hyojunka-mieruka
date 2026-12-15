import { useState } from "react";
import type { Dataset } from "../types";
import { AmountBars, ComparisonDetail, ComparisonTable, Notes, SourceLinks, type SourceMap } from "../components";
import { COVERAGE_LABEL, COVERAGE_ORDER, difference, formatOku, formatRatio, formatYen, totalRatio } from "../calc";

// C002 の「各市の平均倍率2.3倍」は comparisons.json の notes と出典 S002（中核市市長会の要望書）に記載の公表値。
// 構造化フィールド reported_ratio には入っていないため、ここで公表値として明示的に扱う。総額比とは別の統計。
const CHUKAKU_REPORTED_AVERAGE = 2.3;

export function Overview({ data, sources, go }: { data: Dataset; sources: SourceMap; go: (tab: string) => void }) {
  const c001 = data.comparisons.find((c) => c.id === "C001");
  const c002 = data.comparisons.find((c) => c.id === "C002");
  const [open, setOpen] = useState<string | null>(null);
  const counts = COVERAGE_ORDER.map((s) => ({ s, n: data.prefectures.filter((p) => p.coverage_status === s).length }));

  return (
    <section aria-labelledby="h-overview">
      <h2 id="h-overview">全国の概況</h2>
      <p className="lead-box">公開資料で確認できた費用変化です。推計・予算・実績が混在し、全国すべての自治体の確定決算ではありません。</p>

      <div className="cards3">
        {c001 ? (
          <article className="card" aria-labelledby="h-c001">
            <h3 id="h-c001">デジタル庁推計<span className="muted">（{c001.id}）</span></h3>
            <p className="tags"><span className="kind">抽出調査等の推計</span><span className="kind">{c001.period_label}</span></p>
            <div className="figs">
              <div><span className="k">移行前</span><span className="v">約{formatOku(c001.before_amount_yen)}</span></div>
              <div><span className="k">移行後</span><span className="v">約{formatOku(c001.after_amount_yen)}</span></div>
              <div><span className="k">資料記載の倍率</span><span className="v">約{c001.reported_ratio_text}倍</span></div>
            </div>
            <AmountBars rows={[c001]} selectedId={open} onSelect={(id) => setOpen(open === id ? null : id)} caption="デジタル庁推計の移行前と移行後" />
            <Notes>
              <p>{c001.notes}</p>
              <p>概数どうしの単純計算では {formatRatio(totalRatio(c001.before_amount_yen, c001.after_amount_yen), 4)}。資料の「約1.8倍」は丸めた値です。</p>
            </Notes>
            <SourceLinks ids={c001.source_ids} sources={sources} />
          </article>
        ) : <MissingCard id="C001" />}

        {c002 ? (
          <article className="card" aria-labelledby="h-c002">
            <h3 id="h-c002">中核市調査<span className="muted">（{c002.id}・{c002.sample_size}市集計）</span></h3>
            <p className="tags"><span className="kind">{c002.value_kind_label}</span><span className="kind">{c002.period_label}</span></p>
            <div className="figs">
              <div><span className="k">各市の平均倍率（資料記載）</span><span className="v">{CHUKAKU_REPORTED_AVERAGE}倍</span></div>
              <div><span className="k">費用総額の比（計算）</span><span className="v">約{formatRatio(totalRatio(c002.before_amount_yen, c002.after_amount_yen))}</span></div>
              <div><span className="k">費用総額</span><span className="v sm">{formatOku(c002.before_amount_yen)} → {formatOku(c002.after_amount_yen)}</span></div>
            </div>
            <p className="small">平均倍率は各市の倍率を平均した値、総額比は59市の合計どうしの比で、別の統計です。2.3倍を総額の比として読まないでください。</p>
            <AmountBars rows={[c002]} selectedId={open} onSelect={(id) => setOpen(open === id ? null : id)} caption="中核市59市の費用総額" />
            <Notes>
              <p>差額は計算で {formatOku(difference(c002.before_amount_yen, c002.after_amount_yen))}（{formatYen(difference(c002.before_amount_yen, c002.after_amount_yen))}）、資料記載は {formatOku(c002.reported_difference_yen)}。{data.metadata.rounding_note}。</p>
              <p>対象：{c002.cost_scope}。{c002.notes}</p>
            </Notes>
            <SourceLinks ids={c002.source_ids} sources={sources} />
          </article>
        ) : <MissingCard id="C002" />}

        <article className="card" aria-labelledby="h-cov">
          <h3 id="h-cov">データの収録状況</h3>
          <p className="tags"><span className="kind">今回の調査での確認状況</span></p>
          <div className="figs">
            <div><span className="k">都道府県</span><span className="v">{data.prefectures.length}</span></div>
            <div><span className="k">比較レコード</span><span className="v">{data.comparisons.length}</span></div>
            <div><span className="k">出典</span><span className="v">{data.sources.length}</span></div>
          </div>
          <ul className="cov-list">
            {counts.map(({ s, n }) => (
              <li key={s}><i className={`sw cov-${s}`} aria-hidden="true" />{COVERAGE_LABEL[s]}：{n}都道府県</li>
            ))}
          </ul>
          <p className="small">比較レコードには全国推計・調査集計・自治体・個別業務が混ざっています（同じ自治体の業務別の行もあります）。都道府県の件数は確認状況で、費用の増減ではありません。</p>
          <p><button type="button" className="link" onClick={() => go("prefectures")}>都道府県の確認状況を見る</button></p>
        </article>
      </div>

      {open && (() => {
        const c = data.comparisons.find((x) => x.id === open);
        return c ? <div className="card"><ComparisonDetail c={c} sources={sources} onClose={() => setOpen(null)} /></div> : null;
      })()}

      <div className="card plain">
        <h3>読み方の注意</h3>
        <ul>
          <li>全国推計と中核市の総額は重なりうるため、足し合わせていません。それぞれ独立したパネルです。</li>
          <li>国は運用経費を2018年度比で少なくとも3割削減する目標を掲げていますが、基準年度が違うため、移行前の約1,400億円の7割を目標値として描いていません。</li>
          <li>補助金・移行費は運用経費と混ぜていません。このデータの金額比較は運用関連の費用です。</li>
        </ul>
      </div>

      {c001 && c002 && <ComparisonTable rows={[c001, c002]} caption="全国の概況の数値（表）" />}
    </section>
  );
}

function MissingCard({ id }: { id: string }) {
  return (
    <article className="card">
      <h3>{id}</h3>
      <p className="warn">comparisons.json に {id} がありません。表示できません。</p>
    </article>
  );
}
