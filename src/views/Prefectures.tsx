import { useMemo, useState } from "react";
import type { AppData, CoverageStatus, PrefMunicipalitySummary } from "../types";
import { revealDetail, SourceLinks, type SourceMap } from "../components";
import { COVERAGE_LABEL, COVERAGE_ORDER } from "../calc";
import { CHANGE_LEGEND } from "../direction";
import { ChangeLegend, EvidenceList } from "./ChangeParts";
import type { ChangeData } from "../change";
import { MUNICIPALITY_LINKS } from "../fiscal";
import { changeLabel, JapanMap, JapanMuniMap, MAP_CREDIT, pct, TOKUTEI_SHARE_STEPS, type PrefLayer } from "../maps";
import { Municipalities } from "./Municipalities";

export function Prefectures({
  data, sources, change, openComparison, selectedCode, setSelectedCode,
}: {
  data: AppData;
  sources: SourceMap;
  change: ChangeData;
  openComparison: (id: string) => void;
  selectedCode: string | null;
  setSelectedCode: (c: string | null) => void;
}) {
  const [q, setQ] = useState("");
  const [layer, setLayer] = useState<PrefLayer>("change");
  const [scope, setScope] = useState<"pref" | "muni">("pref");
  const [muniSel, setMuniSel] = useState<string | null>(null);
  const prefs = useMemo(() => [...data.prefectures].sort((a, b) => a.code.localeCompare(b.code)), [data]);
  const coverage = useMemo(() => new Map<string, CoverageStatus>(prefs.map((p) => [p.code, p.coverage_status])), [prefs]);
  const summary = useMemo(() => new Map<string, PrefMunicipalitySummary>(data.prefMunicipalities.map((s) => [s.pref_code, s])), [data]);
  const muniNames = useMemo(() => {
    const m = new Map<string, string>(Object.values(MUNICIPALITY_LINKS).map((l) => [l.code, l.name]));
    for (const f of data.finance.municipalities) m.set(f.municipality_code, f.name);
    return m;
  }, [data]);
  const shown = prefs.filter((p) => !q.trim() || p.name.includes(q.trim()) || p.code === q.trim());
  const sel = prefs.find((p) => p.code === selectedCode) ?? null;
  const selSum = sel ? summary.get(sel.code) : undefined;
  const selChange = sel ? change.byPref.get(sel.code) : undefined;
  const comps = (ids: string[]) => ids.map((id) => data.comparisons.find((c) => c.id === id)).filter((c) => !!c);
  const choose = (code: string) => {
    const next = code === selectedCode ? null : code;
    setSelectedCode(next);
    setMuniSel(null);
    if (next) revealDetail();
  };
  const chooseMuni = (code: string) => {
    setSelectedCode(code.slice(0, 2));
    setMuniSel(code);
    requestAnimationFrame(() => document.getElementById("muni-section")?.scrollIntoView({ behavior: "smooth" }));
  };
  const counts = CHANGE_LEGEND.map((l) => ({ ...l, n: prefs.filter((p) => (change.byPref.get(p.code)?.cls ?? "none") === l.cls).length }));

  return (
    <section aria-labelledby="h-prefs">
      <h2 id="h-prefs">費用は増えたか・減ったか（全国地図）</h2>
      <p className="sub">
        公開資料で確認できた移行前→移行後の運用関連費用の比較から、都道府県・市区町村ごとに「増加」「減少」を色で示します。
        増加の濃さは、その地域の根拠のうち<b>最も小さい倍率</b>（少なくとも何倍か）で分けています。平均・合計ではありません。
        根拠の種類（個別の自治体・県や地域の調査・文章での記載）が地域によって違うため、地域どうしの順位としては読めません。
      </p>

      <div className="layer-row">
        <fieldset className="layer">
          <legend>単位</legend>
          <label><input type="radio" name="scope" checked={scope === "pref"} onChange={() => setScope("pref")} />都道府県</label>
          <label><input type="radio" name="scope" checked={scope === "muni"} onChange={() => { setScope("muni"); setLayer("change"); }} />市区町村（全国）</label>
        </fieldset>
        {scope === "pref" && (
          <fieldset className="layer">
            <legend>地図の色</legend>
            <label><input type="radio" name="pref-layer" checked={layer === "change"} onChange={() => setLayer("change")} />費用の増減</label>
            <label><input type="radio" name="pref-layer" checked={layer === "coverage"} onChange={() => setLayer("coverage")} />費用データの確認状況</label>
            <label><input type="radio" name="pref-layer" checked={layer === "tokutei"} onChange={() => setLayer("tokutei")} />移行が期限に間に合わない市区町村の割合</label>
          </fieldset>
        )}
      </div>

      {scope === "muni" || layer === "change" ? <ChangeLegend /> : (
        <div className="legend" aria-label="凡例">
          {layer === "coverage"
            ? COVERAGE_ORDER.map((s) => <span key={s}><i className={`sw cov-${s}`} aria-hidden="true" />{COVERAGE_LABEL[s]}</span>)
            : TOKUTEI_SHARE_STEPS.map((s) => <span key={s.cls}><i className={`sw ${s.cls}`} aria-hidden="true" />{s.label}</span>)}
        </div>
      )}
      {scope === "pref" && layer === "change" && (
        <p className="small">都道府県：{counts.filter((c) => c.n > 0).map((c) => `${c.label} ${c.n}`).join("、")}。灰色は「増減の比較値が今回見つからなかった」という意味で、増えていない・0円という意味ではありません。</p>
      )}
      {scope === "pref" && layer === "tokutei" && (
        <p className="small">デジタル庁「特定移行支援システム一覧（令和8年3月末時点）」で、1業務以上が特定移行支援システム（移行期限に間に合わない見込み）とされた市区町村の割合です。<b>費用の値ではありません。</b></p>
      )}
      {scope === "muni" && (
        <p className="small">色のある市区町村は、費用の比較値（または年度別の決算）がある {change.byMunicipality.size} 団体です。残りの市区町村は「増減の比較値は未確認」です。県や地域の調査は対象の市町村名が資料にないため、市区町村には割り当てていません（都道府県の地図で確認できます）。全国図では小さな島の8団体（利島村など）が表示されません。</p>
      )}

      <div className="split">
        <div>
          {scope === "pref"
            ? <JapanMap coverage={coverage} summary={summary} change={change.byPref} layer={layer} selected={selectedCode} onSelect={choose} />
            : <JapanMuniMap change={change.byMunicipality} names={muniNames} selected={muniSel} onSelect={chooseMuni} />}
          <p className="credit">{MAP_CREDIT}</p>
        </div>
        <aside className="detail-col" aria-live="polite">
          {sel ? (
            <article className="detail" aria-labelledby="h-pref-sel">
              <header>
                <h3 id="h-pref-sel">{sel.code} {sel.name}</h3>
                <button type="button" className="ghost" onClick={() => setSelectedCode(null)}>閉じる</button>
              </header>
              <p><span className={`badge chg-badge chg-${selChange?.cls ?? "none"}`}>{changeLabel(selChange)}</span></p>
              <h4 className="mini">増減の根拠</h4>
              <EvidenceList list={selChange?.evidence ?? []} openComparison={openComparison} />
              <dl>
                <dt>確認の状況</dt><dd><span className={`badge cov-${sel.coverage_status}`}>{COVERAGE_LABEL[sel.coverage_status]}</span> {sel.verification_label ?? ""}</dd>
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
              <SourceLinks ids={sel.source_ids} sources={sources} />
              <p><a href="#muni-section">{sel.name}の市区町村を見る ↓</a></p>
            </article>
          ) : (
            <p className="muted">地図か下の一覧で選ぶと、ここに増減の根拠と確認内容が出ます。</p>
          )}
        </aside>
      </div>

      <details className="notes">
        <summary>都道府県別の増減（表・47都道府県）</summary>
        <div className="table-wrap">
          <table>
            <caption>都道府県別の費用の増減（コード順）</caption>
            <thead><tr><th scope="col">コード</th><th scope="col">都道府県</th><th scope="col">増減</th><th scope="col">確認できた最小の倍率</th><th scope="col">根拠の数</th></tr></thead>
            <tbody>
              {prefs.map((p) => {
                const st = change.byPref.get(p.code);
                return (
                  <tr key={p.code}>
                    <td>{p.code}</td>
                    <th scope="row"><button type="button" className="link" onClick={() => choose(p.code)}>{p.name}</button></th>
                    <td>{CHANGE_LEGEND.find((l) => l.cls === (st?.cls ?? "none"))?.label}</td>
                    <td>{st?.minRatio != null ? `${Math.round(st.minRatio * 100) / 100}倍` : "—"}</td>
                    <td>{st?.evidence.length ?? 0}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </details>

      <label className="search">都道府県名で探す
        <input type="search" value={q} onChange={(e) => setQ(e.target.value)} placeholder="例：青森" />
      </label>
      {shown.length === 0 && <p className="empty">該当する都道府県がありません</p>}
      <ul className="pref-grid" aria-label="47都道府県（コード順）">
        {shown.map((p) => {
          const st = change.byPref.get(p.code);
          return (
            <li key={p.code}>
              <button
                type="button"
                className={`pref chg-card chg-${st?.cls ?? "none"}${p.code === selectedCode ? " sel" : ""}`}
                aria-pressed={p.code === selectedCode}
                onClick={() => choose(p.code)}
              >
                <span className="code">{p.code}</span>
                <b>{p.name}</b>
                <span className="st">{CHANGE_LEGEND.find((l) => l.cls === (st?.cls ?? "none"))?.label}</span>
              </button>
            </li>
          );
        })}
      </ul>

      {sel && (
        <Municipalities
          key={sel.code}
          pref={sel}
          data={data}
          change={change}
          sources={sources}
          openComparison={openComparison}
          selected={muniSel}
          setSelected={setMuniSel}
        />
      )}
    </section>
  );
}
