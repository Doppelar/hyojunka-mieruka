// 年度別の集計。合計は Neon のビュー（fiscal_year_totals / paired_totals）が計算した値をそのまま表示する。
import type { AppData, Basis } from "../types";
import { BASIS_LABEL, changePct, fiscalYear, formatChange, formatOku, formatRatio, formatYen, totalRatio } from "../calc";
import { Direction } from "../components";
import { FinancePanel } from "./Finance";

const BASIS_ORDER: Basis[] = ["actual", "budget", "estimate", "unknown"];

export function Years({ data, openComparison }: { data: AppData; openComparison: (id: string) => void }) {
  const name = (id: string) => data.comparisons.find((c) => c.id === id)?.name ?? id;
  const maxFy = Math.max(1, ...data.fiscalTotals.map((t) => t.total_yen));
  const maxPair = Math.max(1, ...data.pairedTotals.flatMap((p) => [p.before_yen, p.after_yen]));
  const ids = (list: string[]) => [...new Set(list)];

  return (
    <section aria-labelledby="h-years">
      <h2 id="h-years">年度別の集計</h2>
      <div className="lead-box">
        年度と金額の両方が資料に書かれている自治体・業務の値だけを、データベースで年度ごとに足し合わせたものです。全国の合計ではありません。
      </div>
      <ul className="caution">
        <li>年度ごとに含まれる自治体・業務が違います。年度の合計どうしを比べて「全体で増えた・減った」とは読めません。同じ顔ぶれで比べるには、下の「前後がそろう組の合計」を見てください。</li>
        <li>実績（決算等）・予算・見込みが混ざっています。棒の色と表で内訳を分けています。</li>
        <li>全国推計・中核市の集計・県や地域の調査は、個別の自治体と重なるため合計に入れていません。横浜市・税の「旧システムを継続した場合」の仮定値も入れていません。</li>
        <li>年度が資料にない値（函館市、浜松市など）は、年度を推測して入れることはしていません。</li>
        <li>高崎市の「情報システム経費」（決算）と「標準化対応事業費」（当初予算）は、比較レコードとは別の系列のため、この合計には入れていません。下の「自治体の年度別の支出」で別に示します。</li>
      </ul>

      <div className="card">
        <h3>前後がそろう組の合計（同じ自治体・業務どうし）</h3>
        <p className="small">移行前と移行後の両方に年度と金額がある比較レコードを、年度の組み合わせごとに合計しました。</p>
        {data.pairedTotals.length === 0 ? <p className="empty">該当する比較資料は今回未確認</p> : (
          <div className="bars">
            <div className="bar-legend" aria-hidden="true">
              <span><i className="sw before" />移行前</span><span><i className="sw after" />移行後</span>
              <span className="muted">単位：億円（ゼロ起点）</span>
            </div>
            {data.pairedTotals.map((p) => {
              const r = totalRatio(p.before_yen, p.after_yen);
              return (
                <div className="bar-row static" key={`${p.before_fiscal_year}-${p.after_fiscal_year}`}>
                  <span className="bar-head"><b>{fiscalYear(p.before_fiscal_year)} → {fiscalYear(p.after_fiscal_year)}</b><span className="muted">{p.count}件：{p.comparison_ids.map(name).join("、")}</span></span>
                  <span className="bar-track" title={`移行前 ${formatYen(p.before_yen)}`}>
                    <span className="bar before" style={{ width: `${(p.before_yen / maxPair) * 60}%` }} />
                    <span className="bar-val">{formatOku(p.before_yen)}</span>
                  </span>
                  <span className="bar-track" title={`移行後 ${formatYen(p.after_yen)}`}>
                    <span className="bar after" style={{ width: `${(p.after_yen / maxPair) * 60}%` }} />
                    <span className="bar-val">{formatOku(p.after_yen)}</span>
                  </span>
                  <span className="bar-foot">合計どうしの比 {formatRatio(r)}・{formatChange(changePct(r))} <Direction ratio={r} /></span>
                </div>
              );
            })}
          </div>
        )}
      </div>

      <div className="card">
        <h3>年度ごとの単純合計</h3>
        <div className="bar-legend">
          {BASIS_ORDER.map((b) => <span key={b}><i className={`sw basis-${b}`} aria-hidden="true" />{BASIS_LABEL[b]}</span>)}
        </div>
        {data.fiscalTotals.map((t) => (
          <div className="fy-row" key={t.fiscal_year}>
            <div className="bar-head"><b>{fiscalYear(t.fiscal_year)}</b><span>{formatOku(t.total_yen)}</span><span className="muted">（{t.count}件）</span></div>
            <div className="stack" role="img" aria-label={`${fiscalYear(t.fiscal_year)} 合計${formatOku(t.total_yen)}。内訳 ${BASIS_ORDER.filter((b) => t.by_basis[b]).map((b) => `${BASIS_LABEL[b]} ${formatOku(t.by_basis[b] ?? 0)}`).join("、")}`}>
              {BASIS_ORDER.filter((b) => t.by_basis[b]).map((b) => (
                <span key={b} className={`seg basis-${b}`} style={{ width: `${((t.by_basis[b] ?? 0) / maxFy) * 100}%` }} title={`${BASIS_LABEL[b]} ${formatYen(t.by_basis[b] ?? 0)}`} />
              ))}
            </div>
            <p className="small">含まれるもの：{ids(t.comparison_ids).map((id) => (
              <button key={id} type="button" className="link inline" onClick={() => openComparison(id)}>{name(id)}</button>
            ))}</p>
          </div>
        ))}
      </div>

      {data.finance.municipalities.map((m) => (
        <div className="card" key={m.municipality_code}>
          <FinancePanel data={data} code={m.municipality_code} />
        </div>
      ))}

      <div className="table-wrap">
        <table>
          <caption>年度ごとの合計（データベースのビュー fiscal_year_totals）</caption>
          <thead><tr><th scope="col">年度</th><th scope="col">合計</th><th scope="col">件数</th>{BASIS_ORDER.map((b) => <th scope="col" key={b}>{BASIS_LABEL[b]}</th>)}</tr></thead>
          <tbody>
            {data.fiscalTotals.map((t) => (
              <tr key={t.fiscal_year}>
                <th scope="row">{fiscalYear(t.fiscal_year)}</th>
                <td>{formatYen(t.total_yen)}</td>
                <td>{t.count}</td>
                {BASIS_ORDER.map((b) => <td key={b}>{t.by_basis[b] !== undefined ? formatYen(t.by_basis[b] ?? 0) : "—"}</td>)}
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <div className="table-wrap">
        <table>
          <caption>年度が分かっている金額（データベースの cost_observations、{data.observations.length}行）</caption>
          <thead><tr><th scope="col">年度</th><th scope="col">自治体・業務</th><th scope="col">移行前／後</th><th scope="col">金額</th><th scope="col">値の種類</th><th scope="col">比較ID</th></tr></thead>
          <tbody>
            {data.observations.map((o) => (
              <tr key={`${o.comparison_id}-${o.side}`}>
                <td>{fiscalYear(o.fiscal_year)}</td>
                <th scope="row">{o.label}</th>
                <td>{o.side === "before" ? "移行前" : "移行後"}</td>
                <td>{formatYen(o.amount_yen)}</td>
                <td>{BASIS_LABEL[o.basis]}</td>
                <td><button type="button" className="link" onClick={() => openComparison(o.comparison_id)}>{o.comparison_id}</button></td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </section>
  );
}
