import { useMemo, useState } from "react";
import type { AppData, CoverageStatus, PrefMunicipalitySummary } from "../types";
import { revealDetail, SourceLinks, type SourceMap } from "../components";
import { COVERAGE_LABEL, COVERAGE_ORDER } from "../calc";
import { JapanMap, MAP_CREDIT, pct, TOKUTEI_SHARE_STEPS, type PrefLayer } from "../maps";
import { Municipalities } from "./Municipalities";

export function Prefectures({
  data, sources, openComparison, selectedCode, setSelectedCode,
}: {
  data: AppData;
  sources: SourceMap;
  openComparison: (id: string) => void;
  selectedCode: string | null;
  setSelectedCode: (c: string | null) => void;
}) {
  const [q, setQ] = useState("");
  const [layer, setLayer] = useState<PrefLayer>("coverage");
  const prefs = useMemo(() => [...data.prefectures].sort((a, b) => a.code.localeCompare(b.code)), [data]);
  const coverage = useMemo(() => new Map<string, CoverageStatus>(prefs.map((p) => [p.code, p.coverage_status])), [prefs]);
  const summary = useMemo(() => new Map<string, PrefMunicipalitySummary>(data.prefMunicipalities.map((s) => [s.pref_code, s])), [data]);
  const shown = prefs.filter((p) => !q.trim() || p.name.includes(q.trim()) || p.code === q.trim());
  const sel = prefs.find((p) => p.code === selectedCode) ?? null;
  const selSum = sel ? summary.get(sel.code) : undefined;
  const comps = (ids: string[]) => ids.map((id) => data.comparisons.find((c) => c.id === id)).filter((c) => !!c);
  const choose = (code: string) => {
    const next = code === selectedCode ? null : code;
    setSelectedCode(next);
    if (next) revealDetail();
  };

  return (
    <section aria-labelledby="h-prefs">
      <h2 id="h-prefs">都道府県・市区町村の状況</h2>
      <p className="sub">地図の県を選ぶと、その県の確認内容と市区町村ごとの地図が出ます。色は「費用の比較値を確認できたか」で、費用の増減率ではありません。県全体の平均倍率が公表されていたのは千葉県だけです。</p>

      <fieldset className="layer">
        <legend>地図の色</legend>
        <label><input type="radio" name="pref-layer" checked={layer === "coverage"} onChange={() => setLayer("coverage")} />費用データの確認状況</label>
        <label><input type="radio" name="pref-layer" checked={layer === "tokutei"} onChange={() => setLayer("tokutei")} />移行期限に間に合わないシステムがある市区町村の割合</label>
      </fieldset>

      <div className="legend" aria-label="凡例">
        {layer === "coverage"
          ? COVERAGE_ORDER.map((s) => <span key={s}><i className={`sw cov-${s}`} aria-hidden="true" />{COVERAGE_LABEL[s]}</span>)
          : TOKUTEI_SHARE_STEPS.map((s) => <span key={s.cls}><i className={`sw ${s.cls}`} aria-hidden="true" />{s.label}</span>)}
      </div>
      {layer === "tokutei" && (
        <p className="small">デジタル庁「特定移行支援システム一覧（令和8年3月末時点）」で、1業務以上が特定移行支援システム（2025年度末の移行期限に間に合わない見込み）とされた市区町村の割合です。<b>費用の値ではありません。</b></p>
      )}

      <div className="split">
        <div>
          <JapanMap coverage={coverage} summary={summary} layer={layer} selected={selectedCode} onSelect={choose} />
          <p className="credit">{MAP_CREDIT}</p>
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
                {selSum && (
                  <>
                    <dt>移行の遅れ</dt>
                    <dd>特定移行支援システムがある市区町村 {selSum.tokutei_municipalities}／{selSum.municipalities}（{pct(selSum)}％）、システム数 {selSum.tokutei_systems.toLocaleString()}<br /><small>2026年3月末時点。費用ではありません</small></dd>
                  </>
                )}
                <dt>調べた日・検索語</dt><dd>{sel.searched_on ?? "記載なし"}{sel.search_query && <><br /><small>{sel.search_query}</small></>}</dd>
              </dl>
              {sel.coverage_status === "not_confirmed" && (
                <p className="small">「今回比較値未確認」は、今回の調査で比較できる値が見つからなかったという意味です。費用が0円・増えていない・非公開という意味ではありません。</p>
              )}
              <SourceLinks ids={sel.source_ids} sources={sources} />
              <p><a href="#muni-section">{sel.name}の市区町村を見る ↓</a></p>
            </article>
          ) : (
            <p className="muted">地図か下の一覧で都道府県を選ぶと、ここに確認内容が出ます。</p>
          )}
        </aside>
      </div>

      <label className="search">都道府県名で探す
        <input type="search" value={q} onChange={(e) => setQ(e.target.value)} placeholder="例：青森" />
      </label>
      {shown.length === 0 && <p className="empty">該当する都道府県がありません</p>}
      <ul className="pref-grid" aria-label="47都道府県（コード順）">
        {shown.map((p) => (
          <li key={p.code}>
            <button
              type="button"
              className={`pref cov-${p.coverage_status}${p.code === selectedCode ? " sel" : ""}`}
              aria-pressed={p.code === selectedCode}
              onClick={() => choose(p.code)}
            >
              <span className="code">{p.code}</span>
              <b>{p.name}</b>
              <span className="st">{COVERAGE_LABEL[p.coverage_status]}</span>
            </button>
          </li>
        ))}
      </ul>

      {sel && <Municipalities key={sel.code} pref={sel} data={data} openComparison={openComparison} />}
    </section>
  );
}
