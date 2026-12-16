// 全国（収録した県の市町村）の年度ごとの合計と、2つの年度の比較。
// 合計は決算と予算を分け、親の行だけを足す（内数・年度不明・円にできない値・歳入・基金積立・二重計上のおそれがある行は入れない）。
// 年度の比較は、両方の年度に同じ項目・同じ区分の額がある行だけで行う（顔ぶれの違う合計どうしは比べない）。
import { useMemo, useState } from "react";
import type { AppData } from "../types";
import { fiscalYear, formatOku, formatYen } from "../calc";
import {
  compareYears, countable, countedAmount, formatManYen, isFund, surveyYears, TOTAL_GROUP_LABEL, yearTotals,
  type SurveyRecord, type TotalGroup,
} from "../survey";

const GROUPS: TotalGroup[] = ["settlement", "budget"];
const CLS: Record<TotalGroup, string> = { settlement: "basis-actual", budget: "basis-budget" };
const pct = (r: number) => `${r > 1 ? "+" : r < 1 ? "−" : "±"}${Math.abs((r - 1) * 100).toFixed(1)}％`;

export function NationalTotals({ data, openSurvey }: { data: AppData; openSurvey: (pref: string) => void }) {
  const sv = data.surveys;
  const muniName = useMemo(() => new Map(sv.municipalities.map((m) => [m.code, m.name])), [sv]);
  const prefOf = (code: string) => sv.municipalities.find((m) => m.code === code)?.pref_code ?? code.slice(0, 2);
  const prefName = (p: string) => sv.prefectures.find((x) => x.pref_code === p)?.name ?? p;
  const totals = useMemo(() => yearTotals(sv.records, (c) => c.slice(0, 2)), [sv]);
  const years = surveyYears(sv.records);
  const [from, setFrom] = useState(years.includes(2024) ? 2024 : years[0]);
  const [to, setTo] = useState(years.includes(2025) ? 2025 : years[years.length - 1]);
  const cmp = useMemo(() => compareYears(sv.records, from, to), [sv, from, to]);
  const max = Math.max(1, ...totals.flatMap((t) => GROUPS.map((g) => t.groups[g].sum)));
  const surveyed = sv.municipalities.length;
  const notCounted = sv.records.filter((r) => r.exclude_reason !== null || (isFund(r) && r.aggregation_role === "独立項目"));
  const label = (r: SurveyRecord) => `${prefName(prefOf(r.municipality_code))} ${muniName.get(r.municipality_code) ?? ""}`;

  return (
    <div className="card national">
      <h3>全国の年度ごとの合計（調査した{sv.prefectures.length}県・{surveyed}市町村の収録分）</h3>
      <p className="small">
        対象は{sv.prefectures.map((p) => p.name).join("・")}の市町村調査（一次速報）に収録された額です。全国1,741市区町村のうち{surveyed}市町村を調べたもので、
        そのうち額が分かったのは一部だけです。<b>全国の自治体の実際の総額ではありません。</b>年度ごとに含まれる市町村と事業の範囲が違うため、
        下の棒どうしの大小で「全国で増えた・減った」とは読めません。年度の比較は、その下の「同じ項目どうしの比較」を使ってください。
      </p>
      <ul className="caution small">
        <li>決算と予算は別々に足しています（同じ年度の決算と予算は足しません）。</li>
        <li>足しているのは親の行だけです。内数の行、年度が確定しない額、円にできない値、歳入、補正の増減・契約額・前年度との差額・答弁の額は入れていません。</li>
        <li>基金積立は費用ではないので入れていません（勝浦市の2024年度は情報管理費から積立金3億円を除いた額）。同じ支出を別の範囲で数えた行など{notCounted.filter((r) => r.exclude_reason).length}行も、二重に数えないよう外しています（下に理由）。</li>
      </ul>

      <div className="bar-legend">
        {GROUPS.map((g) => <span key={g}><i className={`sw ${CLS[g]}`} aria-hidden="true" />{TOTAL_GROUP_LABEL[g]}</span>)}
        <span className="muted">単位：億円（ゼロ起点）</span>
      </div>
      {totals.map((t) => (
        <div className="fy-row nt-row" key={t.year}>
          <div className="bar-head"><b>{fiscalYear(t.year)}</b></div>
          {GROUPS.map((g) => {
            const x = t.groups[g];
            return (
              <div className="nt-bar" key={g}>
                <span className="nt-label">{TOTAL_GROUP_LABEL[g]}</span>
                {x.rows.length === 0 ? <span className="muted small">収録なし（0円ではありません）</span> : (
                  <>
                    <span className="bar-track" title={formatYen(x.sum)}>
                      <span className={`bar ${CLS[g]}`} style={{ width: `${(x.sum / max) * 100}%` }} />
                    </span>
                    <span className="nt-val"><b>{formatOku(x.sum)}</b> <small className="muted">{x.municipalities}市町村・{x.prefectures}県・{x.rows.length}行</small></span>
                  </>
                )}
              </div>
            );
          })}
          {GROUPS.some((g) => t.groups[g].rows.length > 0) && (
            <details className="small">
              <summary>{fiscalYear(t.year)}の合計に入れた行を見る</summary>
              <ul className="plain-list tight">
                {GROUPS.flatMap((g) => t.groups[g].rows.map((r) => (
                  <li key={r.id}>
                    {label(r)}：{r.item} {formatManYen(countedAmount(r, sv.records))}
                    {countedAmount(r, sv.records) !== r.amount_yen && <small className="muted">（資料の額 {formatManYen(r.amount_yen as number)} から基金積立を除く）</small>}
                    <small className="muted">（{r.basis_label}）</small>
                  </li>
                )))}
              </ul>
            </details>
          )}
        </div>
      ))}

      <div className="table-wrap">
        <table>
          <caption>年度ごとの合計（調査した市町村の収録分の単純合計）</caption>
          <thead><tr><th scope="col">年度</th>{GROUPS.map((g) => <th scope="col" key={g}>{TOTAL_GROUP_LABEL[g]}の合計</th>)}{GROUPS.map((g) => <th scope="col" key={`n${g}`}>{TOTAL_GROUP_LABEL[g]}の市町村数</th>)}</tr></thead>
          <tbody>
            {totals.map((t) => (
              <tr key={t.year}>
                <th scope="row">{fiscalYear(t.year)}</th>
                {GROUPS.map((g) => <td key={g}>{t.groups[g].rows.length ? formatYen(t.groups[g].sum) : "収録なし"}</td>)}
                {GROUPS.map((g) => <td key={`n${g}`}>{t.groups[g].municipalities}</td>)}
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <h3 className="nt-cmp-h">年度をくらべる（両方の年度に額がある同じ項目どうし）</h3>
      <p className="small">同じ市町村・同じ項目名・同じ区分の額が2つの年度の両方にある行だけを足して比べます。顔ぶれがそろうので、年度の合計どうしより公平に比べられます。ただし項目の中身（移行費・機器更新など）が年度で変わることがあり、保守費だけの増減ではありません。</p>
      <div className="nt-pick">
        <label>比べる元の年度 <select value={from} onChange={(e) => setFrom(Number(e.target.value))}>{years.map((y) => <option key={y} value={y}>{fiscalYear(y)}</option>)}</select></label>
        <span aria-hidden="true">→</span>
        <label>比べる先の年度 <select value={to} onChange={(e) => setTo(Number(e.target.value))}>{years.map((y) => <option key={y} value={y}>{fiscalYear(y)}</option>)}</select></label>
      </div>
      {from === to ? <p className="empty">違う年度を2つ選んでください</p> : GROUPS.map((g) => {
        const c = cmp[g];
        if (c.pairs.length === 0) return <p key={g} className="small muted">{TOTAL_GROUP_LABEL[g]}：{fiscalYear(from)}と{fiscalYear(to)}の両方に額がある同じ項目は、今回の収録にはありません。</p>;
        const m = Math.max(c.from, c.to);
        return (
          <div className="nt-cmp" key={g}>
            <h4 className="mini">{TOTAL_GROUP_LABEL[g]}どうし：{c.pairs.length}項目（{c.municipalities}市町村）</h4>
            {([[from, c.from], [to, c.to]] as const).map(([y, v]) => (
              <div className="nt-bar" key={y}>
                <span className="nt-label">{fiscalYear(y)}</span>
                <span className="bar-track"><span className={`bar ${CLS[g]}`} style={{ width: `${(v / m) * 100}%` }} /></span>
                <span className="nt-val"><b>{formatOku(v)}</b> <small className="muted">{formatYen(v)}</small></span>
              </div>
            ))}
            {c.ratio !== null && <p><b>{(Math.round(c.ratio * 100) / 100).toFixed(2)}倍（{pct(c.ratio)}）</b>　<small className="muted">合計どうしの比。平均の倍率ではありません。</small></p>}
            <details className="small">
              <summary>比べた{c.pairs.length}項目を見る</summary>
              <div className="table-wrap">
                <table>
                  <thead><tr><th scope="col">市町村</th><th scope="col">項目</th><th scope="col">{fiscalYear(from)}</th><th scope="col">{fiscalYear(to)}</th><th scope="col">倍率</th></tr></thead>
                  <tbody>
                    {c.pairs.map((p) => (
                      <tr key={p.cur.id}>
                        <td><button type="button" className="link" onClick={() => openSurvey(prefOf(p.code))}>{label(p.cur)}</button></td>
                        <td>{p.item}</td>
                        <td>{formatManYen(countedAmount(p.prev, sv.records))}</td>
                        <td>{formatManYen(countedAmount(p.cur, sv.records))}</td>
                        <td><span className={`dirtag ${p.ratio > 1 ? "increase" : p.ratio < 1 ? "decrease" : "flat"}`}>{(Math.round(p.ratio * 100) / 100).toFixed(2)}倍</span></td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </details>
          </div>
        );
      })}
      {from !== to && cmp.excluded.length > 0 && (
        <p className="small muted">比べなかった組：{cmp.excluded.map((e) => `${muniName.get(e.code)}「${e.item}」（${e.reason.split("。")[0]}）`).join("、")}</p>
      )}

      {notCounted.length > 0 && (
        <details className="small">
          <summary>合計に入れなかった行と理由（{notCounted.length}行）</summary>
          <ul className="plain-list tight">
            {notCounted.map((r) => (
              <li key={r.id}>{label(r)}・{r.fiscal_year_label}年度：{r.item} {r.amount_yen !== null ? formatManYen(r.amount_yen) : ""} — {r.exclude_reason ?? "基金積立は費用ではないため"}</li>
            ))}
          </ul>
        </details>
      )}
      <p className="small muted">合計に入れる条件を満たした行：{sv.records.filter(countable).length}行／収録 {sv.records.length}行。</p>
    </div>
  );
}
