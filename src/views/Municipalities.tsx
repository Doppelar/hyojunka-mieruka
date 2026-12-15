// 都道府県内の市区町村ごとの表示。地図の形は public/geo/pref/NN.json、市区町村の属性は /api/municipalities。
import { useMemo, useState } from "react";
import type { AppData, MunicipalityRow, Prefecture } from "../types";
import { BASIS_LABEL, changePct, fiscalYear, formatChange, formatOku, formatRatio, totalRatio } from "../calc";
import { isCounterfactual } from "../filter";
import type { ChangeData } from "../change";
import type { SourceMap } from "../components";
import { FinancePanel } from "./Finance";
import { ChangeLegend, EvidenceList } from "./ChangeParts";
import { changeLabel, MAP_CREDIT, MuniMap, TOKUTEI_COUNT_STEPS, tokuteiCount, useJson, type MuniLayer, type PrefGeo } from "../maps";

export function Municipalities({
  pref, data, change, sources, openComparison, selected, setSelected,
}: {
  pref: Prefecture;
  data: AppData;
  change: ChangeData;
  sources: SourceMap;
  openComparison: (id: string) => void;
  selected: string | null;
  setSelected: (code: string | null) => void;
}) {
  const geo = useJson<PrefGeo>(`${import.meta.env.BASE_URL}geo/pref/${pref.code}.json`);
  const api = useJson<{ municipalities: MunicipalityRow[] }>(`/api/municipalities?pref=${pref.code}`);
  const [layer, setLayer] = useState<MuniLayer>("change");

  const rows = api.kind === "ready" ? api.value.municipalities : [];
  const info = useMemo(
    () => new Map(rows.map((m) => [m.code, { name: m.name, kind: m.kind, tokutei: tokuteiCount(m.tokutei_flags), records: m.comparison_ids.length }])),
    [rows],
  );
  const sel = rows.find((m) => m.code === selected) ?? null;
  const withRecords = rows.filter((m) => m.comparison_ids.length > 0);
  const withTokutei = rows.filter((m) => tokuteiCount(m.tokutei_flags) > 0);
  const withChange = rows.filter((m) => change.byMunicipality.has(m.code));

  return (
    <section className="card muni-section" id="muni-section" aria-labelledby="h-muni">
      <h3 id="h-muni">{pref.name}の市区町村</h3>
      {(geo.kind === "error" || api.kind === "error") && (
        <p className="error" role="alert">読み込めませんでした：{geo.kind === "error" ? geo.message : ""}{api.kind === "error" ? api.message : ""}</p>
      )}
      {(geo.kind === "loading" || api.kind === "loading") && <p role="status">市区町村のデータを読み込んでいます…</p>}
      {geo.kind === "ready" && api.kind === "ready" && (
        <>
          <p className="small">
            市区町村 {rows.length}団体のうち、費用の増減が分かるのは <b>{withChange.length}団体</b>（比較レコード {withRecords.length}団体）、
            特定移行支援システムがあるのは <b>{withTokutei.length}団体</b>です。
            比較レコードがない市区町村は「今回比較値未確認」で、費用が0円・増えていないという意味ではありません。
            地域の調査（複数の市町村をまとめたもの）は、対象の市町村名が資料にないため個々の市町村には割り当てていません。
          </p>
          <fieldset className="layer">
            <legend>地図の色</legend>
            <label><input type="radio" name="muni-layer" checked={layer === "change"} onChange={() => setLayer("change")} />費用の増減</label>
            <label><input type="radio" name="muni-layer" checked={layer === "records"} onChange={() => setLayer("records")} />費用の比較レコード</label>
            <label><input type="radio" name="muni-layer" checked={layer === "tokutei"} onChange={() => setLayer("tokutei")} />特定移行支援システムの業務数（費用ではない）</label>
          </fieldset>
          {layer === "change" ? <ChangeLegend /> : <div className="legend" aria-label="凡例">
            {layer === "records" ? (
              <>
                <span><i className="sw rec-yes" aria-hidden="true" />費用の比較レコードあり</span>
                <span><i className="sw rec-no" aria-hidden="true" />今回比較値未確認</span>
              </>
            ) : (
              TOKUTEI_COUNT_STEPS.map((s) => <span key={s.cls}><i className={`sw ${s.cls}`} aria-hidden="true" />{s.label}</span>)
            )}
          </div>}
          <div className="split">
            <div>
              <MuniMap geo={geo.value} layer={layer} info={info} change={change.byMunicipality} selected={selected} onSelect={(c) => setSelected(c === selected ? null : c)} />
              {geo.value.offMap.length > 0 && (
                <p className="small">地図の外（島しょ部）：{geo.value.offMap.map((c) => (
                  <button key={c} type="button" className="link offmap" onClick={() => setSelected(c)} aria-pressed={selected === c}>{info.get(c)?.name ?? c}</button>
                ))}</p>
              )}
              <p className="credit">{MAP_CREDIT}</p>
            </div>
            <aside className="detail-col muni-detail" aria-live="polite">
              {sel ? <MuniDetail m={sel} data={data} change={change} sources={sources} openComparison={openComparison} onClose={() => setSelected(null)} /> : <p className="muted">地図か下の表で市区町村を選ぶと、ここに内容が出ます。</p>}
            </aside>
          </div>
          <details className="notes">
            <summary>{pref.name}の市区町村の一覧（表・{rows.length}団体）</summary>
            <div className="table-wrap">
              <table>
                <caption>{pref.name}の市区町村（団体コード順）</caption>
                <thead><tr><th scope="col">団体コード</th><th scope="col">名前</th><th scope="col">区分</th><th scope="col">費用の増減</th><th scope="col">費用の比較レコード</th><th scope="col">特定移行支援の業務数</th></tr></thead>
                <tbody>
                  {rows.map((m) => (
                    <tr key={m.code}>
                      <td>{m.code}</td>
                      <th scope="row"><button type="button" className="link" onClick={() => { setSelected(m.code); document.getElementById("muni-section")?.scrollIntoView({ behavior: "smooth" }); }}>{m.name}</button></th>
                      <td>{m.kind}</td>
                      <td>{changeLabel(change.byMunicipality.get(m.code))}</td>
                      <td>{m.comparison_ids.length ? m.comparison_ids.join("、") : "今回比較値未確認"}</td>
                      <td>{tokuteiCount(m.tokutei_flags)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </details>
        </>
      )}
    </section>
  );
}

function MuniDetail({ m, data, change, sources, openComparison, onClose }: { m: MunicipalityRow; data: AppData; change: ChangeData; sources: SourceMap; openComparison: (id: string) => void; onClose: () => void }) {
  const st = change.byMunicipality.get(m.code);
  const fin = data.finance.municipalities.find((x) => x.municipality_code === m.code);
  const comps = m.comparison_ids.map((id) => data.comparisons.find((c) => c.id === id)).filter((c) => !!c);
  const obs = data.observations.filter((o) => o.municipality_code === m.code);
  const gyomu = data.gyomu.filter((_, i) => m.tokutei_flags[i] === "1");
  return (
    <article className="detail" aria-labelledby="h-muni-sel">
      <header>
        <h4 id="h-muni-sel">{m.name}</h4>
        <button type="button" className="ghost" onClick={onClose}>閉じる</button>
      </header>
      <p className="muted">{m.code}・{m.kind}</p>
      <p><span className={`badge chg-badge chg-${st?.cls ?? "none"}`}>{changeLabel(st)}</span></p>
      <h5>増減の根拠</h5>
      <EvidenceList list={st?.evidence ?? []} openComparison={openComparison} />
      {fin && <FinancePanel data={data} code={m.code} compact sources={sources} />}
      <h5>運用関連費用の比較</h5>
      {comps.length === 0 ? (
        <p>今回比較値未確認（費用が0円・増えていないという意味ではありません）</p>
      ) : (
        <ul className="plain-list">
          {comps.map((c) => {
            const r = totalRatio(c.before_amount_yen, c.after_amount_yen);
            return (
              <li key={c.id}>
                <b>{c.name}</b>（{c.period_label ?? "期間未確認"}・{c.value_kind_label}）<br />
                {formatOku(c.before_amount_yen)}（{BASIS_LABEL[c.before_basis]}）→ {formatOku(c.after_amount_yen)}（{BASIS_LABEL[c.after_basis]}）
                {isCounterfactual(c)
                  ? <><br /><small>旧システムを使い続けた場合の仮定との比較です。実績からの減少ではありません。</small></>
                  : r !== null ? <>：計算した総額比 {formatRatio(r)}・{formatChange(changePct(r))}</> : c.reported_ratio !== null ? <>：資料記載 {c.reported_ratio}倍</> : null}
                <br /><button type="button" className="link" onClick={() => openComparison(c.id)}>{c.id} の詳細・出典を見る</button>
              </li>
            );
          })}
        </ul>
      )}
      {obs.length > 0 && (
        <>
          <h5>年度が分かっている金額（DB）</h5>
          <ul className="plain-list">
            {obs.map((o) => (
              <li key={`${o.comparison_id}-${o.side}`}>{fiscalYear(o.fiscal_year)}：{formatOku(o.amount_yen)}（{BASIS_LABEL[o.basis]}・{o.label}・{o.side === "before" ? "移行前" : "移行後"}）</li>
            ))}
          </ul>
        </>
      )}
      <h5>特定移行支援システム（2026年3月末時点）</h5>
      <p>{gyomu.length === 0 ? "該当なし（一覧に記載なし）" : `${gyomu.length}業務：${gyomu.join("、")}`}</p>
      <p className="small">移行期限（2025年度末）に間に合わない見込みとして国が把握したシステムです。費用の値ではありません。出典：デジタル庁「特定移行支援システム一覧」。</p>
    </article>
  );
}
