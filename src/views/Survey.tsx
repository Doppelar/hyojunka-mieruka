// 県別の市町村システム経費調査（一次速報）。県と年度を1つずつ選び、市町村の地図で「その年度に何が確認できたか」と
// 「前年度からの増減（同じ費目・同じ区分どうし）」を見る。未確認の年度は0にせず「未確認」と書く。県内合計・順位は作らない。
import { useMemo, useState } from "react";
import type { AppData } from "../types";
import { fiscalYear, formatYen } from "../calc";
import { MAP_CREDIT, useJson, type PrefGeo } from "../maps";
import {
  amountText, classifyPairs, itemSeries, recordTree, sourceHref, SURVEY_CHANGE_LEGEND, surveyYears,
  YEAR_STATUS_LABEL, yearStatus, yoyPairs, type ExcludedPair, type SurveyMunicipality, type SurveyRecord, type YearStatus, type YoyPair,
} from "../survey";

type Layer = "status" | "change";
const STATUS_ORDER: YearStatus[] = ["settlement", "other", "none"];

const pctText = (r: number) => {
  const p = (r - 1) * 100;
  return `${p > 0 ? "+" : p < 0 ? "−" : "±"}${Math.abs(p).toFixed(1)}％`;
};
const ratioText = (r: number) => `${(Math.round(r * 100) / 100).toFixed(2)}倍`;
const dateJa = (d: string) => d.replace(/^(\d+)-0?(\d+)-0?(\d+)$/, "$1年$2月$3日");

export function Survey({
  data, pref, setPref, year, setYear,
}: {
  data: AppData;
  pref: string | null;
  setPref: (p: string) => void;
  year: number | null;
  setYear: (y: number) => void;
}) {
  const sv = data.surveys;
  const p = sv.prefectures.find((x) => x.pref_code === pref) ?? sv.prefectures.find((x) => x.pref_code === "10") ?? sv.prefectures[0];
  const munis = useMemo(() => sv.municipalities.filter((m) => m.pref_code === p.pref_code), [sv, p]);
  const records = useMemo(() => {
    const codes = new Set(munis.map((m) => m.code));
    return sv.records.filter((r) => codes.has(r.municipality_code));
  }, [sv, munis]);
  const years = useMemo(() => surveyYears(records), [records]);
  const fy = year !== null && years.includes(year) ? year : years.includes(2024) ? 2024 : years[years.length - 1];
  const [layer, setLayer] = useState<Layer>("status");
  const [selected, setSelected] = useState<string | null>(null);
  const geo = useJson<PrefGeo>(`${import.meta.env.BASE_URL}geo/pref/${p.pref_code}.json`);

  const { pairs, excluded } = useMemo(() => yoyPairs(records, fy), [records, fy]);
  const byCode = useMemo(() => {
    const m = new Map<string, { st: YearStatus; pairs: YoyPair[]; cls: ReturnType<typeof classifyPairs> }>();
    for (const x of munis) {
      const ps = pairs.filter((q) => q.code === x.code);
      m.set(x.code, { st: yearStatus(records, x.code, fy), pairs: ps, cls: classifyPairs(ps) });
    }
    return m;
  }, [munis, records, fy, pairs]);
  const count = (st: YearStatus) => munis.filter((m) => byCode.get(m.code)?.st === st).length;
  const withAmount = munis.filter((m) => records.some((r) => r.municipality_code === m.code)).length;
  const withSettlement = munis.filter((m) => records.some((r) => r.municipality_code === m.code && r.basis === "決算実績" && r.amount_yen !== null)).length;
  const sel = munis.find((m) => m.code === selected) ?? null;
  const changeCount = munis.filter((m) => byCode.get(m.code)?.cls.cls !== "none").length;
  const name = (code: string) => munis.find((x) => x.code === code)?.name ?? code;

  const mapLabel = (code: string) => {
    const b = byCode.get(code);
    if (!b) return name(code);
    if (layer === "status") return `${name(code)}：${fiscalYear(fy)} ${YEAR_STATUS_LABEL[b.st]}`;
    const item = SURVEY_CHANGE_LEGEND.find((l) => l.cls === b.cls.cls);
    return `${name(code)}：${fiscalYear(fy - 1)}→${fiscalYear(fy)} ${item?.label ?? ""}${b.cls.minRatio !== null ? `（最小 ${ratioText(b.cls.minRatio)}）` : ""}`;
  };
  const areaClass = (code: string) => {
    const b = byCode.get(code);
    return layer === "status" ? `gst-${b?.st ?? "none"}` : `chg-${b?.cls.cls ?? "none"}`;
  };
  const choosePref = (code: string) => { setPref(code); setSelected(null); };

  return (
    <section aria-labelledby="h-survey">
      <h2 id="h-survey">県別・市町村の情報システム経費（県と年度を選んで見る）</h2>
      <fieldset className="layer year-pick">
        <legend>県を選ぶ</legend>
        {sv.prefectures.map((x) => (
          <label key={x.pref_code} className={x.pref_code === p.pref_code ? "on" : ""}>
            <input type="radio" name="survey-pref" checked={x.pref_code === p.pref_code} onChange={() => choosePref(x.pref_code)} />
            {x.name}<small className="muted">（{x.municipality_count}）</small>
          </label>
        ))}
      </fieldset>

      <div className="lead-box">
        {p.summary}（{dateJa(p.as_of)}時点・{p.status}）<br />
        {p.municipality_count}団体のうち、何らかの額を確認できたのは{withAmount}団体（決算の額があるのは{withSettlement}団体）、
        具体的な額を特定できていないのは{p.municipality_count - withAmount}団体です。特定できていないのは0円という意味ではなく、非公表と決まったわけでもありません。
        収録した{records.length}件の額を足しても{p.name}内のIT経費の総額にはならないため、合計と順位は出していません。
      </div>
      <ul className="caution">
        <li>前年度との比較は、<b>同じ市町村・同じ項目名・同じ区分（決算どうし、予算どうし）</b>の単年度の額がそろうときだけです。名前が同じでも中身が同じとは限りません。混合の経費が増えていても「標準化で保守費が増えた」とは言えません。</li>
        {p.notes.map((n) => <li key={n}>{n}</li>)}
      </ul>

      <div className="card">
        <fieldset className="layer year-pick">
          <legend>年度を選ぶ（1年度ずつ）</legend>
          {years.map((y) => (
            <label key={y} className={y === fy ? "on" : ""}>
              <input type="radio" name="survey-year" checked={y === fy} onChange={() => setYear(y)} />
              {fiscalYear(y)}
              <small className="muted">（{records.filter((r) => r.fiscal_year === y).length}件）</small>
            </label>
          ))}
        </fieldset>
        <fieldset className="layer">
          <legend>地図の色</legend>
          <label><input type="radio" name="survey-layer" checked={layer === "status"} onChange={() => setLayer("status")} />{fiscalYear(fy)}に確認できた額の種類</label>
          <label><input type="radio" name="survey-layer" checked={layer === "change"} onChange={() => setLayer("change")} />前年度（{fiscalYear(fy - 1)}）からの増減</label>
        </fieldset>
        {layer === "status" ? (
          <div className="legend" aria-label="凡例（確認できた額の種類）">
            {STATUS_ORDER.map((s) => <span key={s}><i className={`sw gst-${s}`} aria-hidden="true" />{YEAR_STATUS_LABEL[s]}（{count(s)}団体）</span>)}
          </div>
        ) : (
          <div className="legend" aria-label="凡例（前年度からの増減）">
            {SURVEY_CHANGE_LEGEND.map((l) => <span key={l.cls}><i className={`sw chg-${l.cls}`} aria-hidden="true" />{l.label}</span>)}
          </div>
        )}
        <p className="small">
          {layer === "status"
            ? <>{fiscalYear(fy)}：決算の額あり {count("settlement")}団体・予算等の額のみ {count("other")}団体・未確認 {count("none")}団体。灰色は「0円」ではなく、この年度の額をまだ確認できていないという意味です。</>
            : <>{fiscalYear(fy - 1)}と{fiscalYear(fy)}で同じ費目・同じ区分の額がそろい、増減を色にできたのは{changeCount}団体です。色は内数（親の行の一部）を除いた親の行で決め、倍率は平均ではなく最も小さいものです。</>}
        </p>

        <div className="split">
          <div>
            {geo.kind === "loading" && <p role="status" className="map-ph">地図を読み込んでいます…</p>}
            {geo.kind === "error" && <p className="error">地図を表示できません：{geo.message}（下の表から選べます）</p>}
            {geo.kind === "ready" && (
              <svg className="map muni gunma" viewBox={`0 0 ${geo.value.width} ${geo.value.height}`} role="group" aria-label={`${p.name}の市町村の地図（${fiscalYear(fy)}）。選ぶと詳細が出ます`}>
                {geo.value.munis.map((m) => (
                  <path
                    key={m.code}
                    d={m.d}
                    className={`area ${areaClass(m.code)}${selected === m.code ? " sel" : ""}`}
                    role="button"
                    tabIndex={0}
                    aria-label={mapLabel(m.code)}
                    aria-pressed={selected === m.code}
                    onClick={() => setSelected(selected === m.code ? null : m.code)}
                    onKeyDown={(e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); setSelected(m.code); } }}
                  >
                    <title>{mapLabel(m.code)}</title>
                  </path>
                ))}
                {selected && (() => {
                  const q = geo.value.munis.find((x) => x.code === selected);
                  return q ? <path d={q.d} className="sel-outline" aria-hidden="true" /> : null;
                })()}
                <g aria-hidden="true" className="gm-names">
                  {centeredLabels(geo.value.munis.map((m) => ({ code: m.code, cx: m.cx, cy: m.cy, name: name(m.code) })), munis.length > 50 ? 9 : 11).map((m) => (
                    <g key={m.code} onClick={() => setSelected(m.code)}>
                      {m.ly !== m.cy && <line x1={m.cx} y1={m.cy} x2={m.cx} y2={m.ly + (m.ly > m.cy ? -8 : 2)} className="leader" />}
                      <text x={m.cx} y={m.ly + 4} style={munis.length > 50 ? { fontSize: 9 } : undefined}>{m.name}</text>
                    </g>
                  ))}
                </g>
              </svg>
            )}
            {geo.kind === "ready" && geo.value.offMap.length > 0 && (
              <p className="small">地図の外：{geo.value.offMap.map((c) => <button key={c} type="button" className="link offmap" onClick={() => setSelected(c)}>{name(c)}</button>)}</p>
            )}
            <p className="credit">{MAP_CREDIT}</p>
          </div>
          <aside className="detail-col muni-detail" aria-live="polite">
            {sel
              ? <SurveyDetail data={data} m={sel} records={records} fy={fy} pairs={byCode.get(sel.code)?.pairs ?? []} excluded={excluded.filter((e) => e.code === sel.code)} years={years} onClose={() => setSelected(null)} />
              : <p className="muted">地図か下の表で市町村を選ぶと、{fiscalYear(fy)}の額と年度ごとの推移がここに出ます。</p>}
          </aside>
        </div>
      </div>

      <div className="table-wrap">
        <table className="gunma-table">
          <caption>{p.name}・{fiscalYear(fy)}の{munis.length}市町村（団体コード順。合計・順位はつけていません）</caption>
          <thead>
            <tr>
              <th scope="col">市町村</th>
              <th scope="col">調査全体の確認状況</th>
              <th scope="col">{fiscalYear(fy)}に確認できた額</th>
              <th scope="col">前年度からの増減（同じ費目・同じ区分）</th>
            </tr>
          </thead>
          <tbody>
            {munis.map((m) => {
              const b = byCode.get(m.code);
              const tops = recordTree(records, m.code, fy).filter((r) => r.depth === 0);
              return (
                <tr key={m.code} className={selected === m.code ? "sel-row" : undefined}>
                  <th scope="row"><button type="button" className="link" onClick={() => { setSelected(m.code); document.getElementById("h-survey")?.scrollIntoView({ behavior: "smooth" }); }}>{m.name}</button></th>
                  <td>{m.status}</td>
                  <td>
                    {tops.length === 0 ? <span className="muted">未確認</span> : (
                      <ul className="plain-list tight">
                        {tops.map((r) => <li key={r.id}>{r.item}：{amountText(r)} <small className="muted">（{r.basis_label}{r.flow === "歳入" ? "・歳入" : ""}{r.period !== "単年度" ? `・契約期間 ${r.period}` : ""}）</small></li>)}
                      </ul>
                    )}
                  </td>
                  <td>
                    {b && b.pairs.filter((q) => q.topLevel).length > 0 ? (
                      <ul className="plain-list tight">
                        {b.pairs.filter((q) => q.topLevel).map((q) => (
                          <li key={q.cur.id}><span className={`dirtag ${q.ratio > 1 ? "increase" : q.ratio < 1 ? "decrease" : "flat"}`}>{q.ratio > 1 ? "▲" : q.ratio < 1 ? "▼" : "＝"} {pctText(q.ratio)}</span> {q.item}</li>
                        ))}
                      </ul>
                    ) : <span className="muted">比べられる額なし</span>}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      <p className="small">出典：各市町村の決算書・主要施策の成果・予算資料・議会会議録など（行ごとに表示）。データファイル：data/surveys/（県ごとのCSV・JSON・注意事項）。</p>
    </section>
  );
}

/** 中央ぞろえの市町村名が重ならないよう、近いものは上下にずらす（線で元の位置につなぐ） */
function centeredLabels<T extends { cx: number; cy: number; name: string }>(items: T[], W = 11): (T & { ly: number })[] {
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

function RecordList({ rows }: { rows: (SurveyRecord & { depth: number })[] }) {
  return (
    <ul className="plain-list gm-tree">
      {rows.map((r) => {
        const href = sourceHref(r);
        return (
          <li key={r.id} style={{ paddingLeft: r.depth * 16 }} className={r.depth ? "inner" : undefined}>
            {r.depth > 0 && <span className="muted" aria-label="内数">└ </span>}
            <b>{r.item}</b>：{amountText(r)}
            {r.amount_yen !== null && <small className="muted"> {formatYen(r.amount_yen)}</small>}
            <div className="small">
              <span className="tag">{r.basis_label}</span>
              {r.flow === "歳入" && <span className="tag">歳入（費用ではありません）</span>}
              {r.cost_category && <span className="tag">{r.cost_category}</span>}
              {r.aggregation_role === "内数" && <span className="tag">内数（上の行に含まれる）</span>}
              {r.period !== "単年度" && <span className="tag">契約期間 {r.period}（年間額ではありません）</span>}
              {r.amount_yen !== null && r.original_unit && r.original_unit !== "円" && <span className="tag">原文 {r.original_value}{r.original_unit}</span>}
              {" "}{href && <a href={href} target="_blank" rel="noreferrer">出典{r.source_page ? `（${/^\d+$/.test(r.source_page) ? `p.${r.source_page}` : r.source_page}）` : ""}</a>}
            </div>
            {r.note && <div className="small muted">{r.note}</div>}
          </li>
        );
      })}
    </ul>
  );
}

function SurveyDetail({
  data, m, records, fy, pairs, excluded, years, onClose,
}: {
  data: AppData;
  m: SurveyMunicipality;
  records: SurveyRecord[];
  fy: number;
  pairs: YoyPair[];
  excluded: ExcludedPair[];
  years: number[];
  onClose: () => void;
}) {
  const tree = recordTree(records, m.code, fy);
  const undated = recordTree(records, m.code, null);
  const series = itemSeries(records, m.code, years);
  const cov = data.surveys.coverage.filter((c) => c.municipality_code === m.code);
  return (
    <article className="detail" aria-labelledby="h-sv-sel">
      <header>
        <h4 id="h-sv-sel">{m.name}</h4>
        <button type="button" className="ghost" onClick={onClose}>閉じる</button>
      </header>
      <p><span className="badge gst-badge">{m.status}</span></p>
      {(m.note || m.source_url) && <p className="small">{m.note}{m.source_url && <> <a href={m.source_url} target="_blank" rel="noreferrer">確認した資料</a></>}</p>}

      <h5>{fiscalYear(fy)}の額</h5>
      {tree.length === 0 ? <p>{fiscalYear(fy)}の額は今回未確認です（0円という意味ではありません）。</p> : <RecordList rows={tree} />}

      <h5>前年度（{fiscalYear(fy - 1)}）との比較</h5>
      {pairs.length === 0 && excluded.length === 0 ? (
        <p className="small">同じ項目名・同じ区分の額が{fiscalYear(fy - 1)}と{fiscalYear(fy)}の両方にそろっていないため、比べていません。</p>
      ) : (
        <ul className="plain-list evidence">
          {pairs.map((q) => (
            <li key={q.cur.id}>
              <span className={`dirtag ${q.ratio > 1 ? "increase" : q.ratio < 1 ? "decrease" : "flat"}`}>{q.ratio > 1 ? "▲ 増加" : q.ratio < 1 ? "▼ 減少" : "横ばい"}</span>{" "}
              <b>{q.item}</b>（{q.basis}）：{amountText(q.prev)} → {amountText(q.cur)}、{ratioText(q.ratio)}（{pctText(q.ratio)}）
              {!q.topLevel && <small className="muted">（内数を含む組のため地図の色には使っていません）</small>}
            </li>
          ))}
          {excluded.map((e) => (
            <li key={e.item}><span className="dirtag flat">比較しない</span> <b>{e.item}</b>：{e.reason}</li>
          ))}
        </ul>
      )}
      {pairs.length > 0 && <p className="small muted">混合の経費を含むため、この増減を「標準化による保守費の増減」とは読めません。</p>}

      <h5>年度ごとの推移（同じ項目名・同じ区分）</h5>
      <div className="table-wrap">
        <table className="gm-series">
          <thead>
            <tr><th scope="col">項目（区分）</th>{years.map((y) => <th scope="col" key={y} className={y === fy ? "cur" : undefined}>{y}</th>)}</tr>
          </thead>
          <tbody>
            {cov.length > 0 && (
              <tr>
                <th scope="row"><small>資料の確認状況</small></th>
                {years.map((y) => <td key={y} className={y === fy ? "cur" : undefined}><small className="muted">{cov.find((c) => c.fiscal_year === y)?.status ?? "—"}</small></td>)}
              </tr>
            )}
            {series.map((s) => (
              <tr key={`${s.item}|${s.basis}|${s.period}`}>
                <th scope="row">{s.item}<br /><small className="muted">{s.basis}{s.period !== "単年度" ? `・${s.period}` : ""}</small></th>
                {s.byYear.map((r, i) => (
                  <td key={years[i]} className={years[i] === fy ? "cur" : undefined}>
                    {r ? amountText(r) : <span className="muted">未確認</span>}
                  </td>
                ))}
              </tr>
            ))}
            {series.length === 0 && <tr><td colSpan={years.length + 1} className="muted">具体的な額は今回未特定です。</td></tr>}
          </tbody>
        </table>
      </div>

      {undated.length > 0 && (
        <>
          <h5>年度を確定できていない額（地図・比較には使っていません）</h5>
          <RecordList rows={undated} />
        </>
      )}
    </article>
  );
}
