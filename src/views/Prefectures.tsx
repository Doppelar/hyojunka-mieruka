import { useState } from "react";
import type { Dataset } from "../types";
import { revealDetail, SourceLinks, type SourceMap } from "../components";
import { COVERAGE_LABEL, COVERAGE_ORDER } from "../calc";

export function Prefectures({
  data, sources, openComparison, selectedCode, setSelectedCode,
}: {
  data: Dataset;
  sources: SourceMap;
  openComparison: (id: string) => void;
  selectedCode: string | null;
  setSelectedCode: (c: string | null) => void;
}) {
  const [q, setQ] = useState("");
  const prefs = [...data.prefectures].sort((a, b) => a.code.localeCompare(b.code));
  const shown = prefs.filter((p) => !q.trim() || p.name.includes(q.trim()) || p.code === q.trim());
  const sel = prefs.find((p) => p.code === selectedCode) ?? null;
  const comps = (ids: string[]) => ids.map((id) => data.comparisons.find((c) => c.id === id)).filter((c) => !!c);

  return (
    <section aria-labelledby="h-prefs">
      <h2 id="h-prefs">都道府県別の確認状況</h2>
      <p className="sub">今回の調査で、公開資料から費用の比較値を確認できたかどうかを色と文字で示します。費用の増減率の地図ではありません。県全体の平均倍率が公表されていたのは千葉県だけです。</p>

      <div className="legend" aria-label="凡例">
        {COVERAGE_ORDER.map((s) => (
          <span key={s}><i className={`sw cov-${s}`} aria-hidden="true" />{COVERAGE_LABEL[s]}</span>
        ))}
      </div>

      <label className="search">都道府県名で探す
        <input type="search" value={q} onChange={(e) => setQ(e.target.value)} placeholder="例：青森" />
      </label>

      <div className="split">
        <div>
          {shown.length === 0 && <p className="empty">該当する都道府県がありません</p>}
          <ul className="pref-grid" aria-label="47都道府県（コード順）">
            {shown.map((p) => (
              <li key={p.code}>
                <button
                  type="button"
                  className={`pref cov-${p.coverage_status}${p.code === selectedCode ? " sel" : ""}`}
                  aria-pressed={p.code === selectedCode}
                  onClick={() => {
                    const next = p.code === selectedCode ? null : p.code;
                    setSelectedCode(next);
                    if (next) revealDetail();
                  }}
                >
                  <span className="code">{p.code}</span>
                  <b>{p.name}</b>
                  <span className="st">{COVERAGE_LABEL[p.coverage_status]}</span>
                </button>
              </li>
            ))}
          </ul>
        </div>
        <aside className="detail-col" aria-live="polite">
          {sel ? (
            <article className="detail" aria-labelledby="h-pref-sel">
              <header>
                <h3 id="h-pref-sel">{sel.code} {sel.name}</h3>
                <button type="button" className="ghost" onClick={() => setSelectedCode(null)}>閉じる</button>
              </header>
              <p><span className={`badge cov-${sel.coverage_status}`}>{COVERAGE_LABEL[sel.coverage_status]}</span></p>
              <dl>
                <dt>確認の状況</dt><dd>{sel.verification_label ?? "記載なし"}</dd>
                <dt>地域全体</dt><dd>{sel.regional_summary ?? "記載なし"}</dd>
                <dt>個別の自治体</dt><dd>{sel.municipal_summary ?? "記載なし"}</dd>
                <dt>県の平均倍率</dt>
                <dd>{sel.prefecture_average_ratio !== null ? `${sel.prefecture_average_ratio}倍（${sel.prefecture_average_ratio_note ?? "注記なし"}）` : "公表値は今回未確認（市の事例や範囲を県平均として扱っていません）"}</dd>
                <dt>比較レコード</dt>
                <dd>
                  {sel.comparison_ids.length === 0 ? "今回、比較レコードなし" : (
                    <ul className="plain-list">
                      {comps(sel.comparison_ids).map((c) => (
                        <li key={c.id}><button type="button" className="link" onClick={() => openComparison(c.id)}>{c.id} {c.name}</button>{c.prefecture_codes.length > 1 && <small>（{c.prefecture_label}にまたがる1件）</small>}</li>
                      ))}
                    </ul>
                  )}
                </dd>
                <dt>調べた日・検索語</dt><dd>{sel.searched_on ?? "記載なし"}{sel.search_query && <><br /><small>{sel.search_query}</small></>}</dd>
              </dl>
              {sel.coverage_status === "not_confirmed" && (
                <p className="small">「今回比較値未確認」は、今回の調査で比較できる値が見つからなかったという意味です。費用が0円・増えていない・非公開という意味ではありません。</p>
              )}
              <SourceLinks ids={sel.source_ids} sources={sources} />
            </article>
          ) : (
            <p className="muted">都道府県を選ぶと、ここに確認内容が出ます。</p>
          )}
        </aside>
      </div>
    </section>
  );
}
