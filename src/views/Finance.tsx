// 自治体の年度別の財政データ（決算・予算、費目、財源）。未確認は0にせず文字で示す。
import type { AppData } from "../types";
import type { SourceMap } from "../components";
import type { FinanceRow } from "../direction";
import { formatOku, formatYen } from "../calc";

const KIND_LABEL: Record<FinanceRow["amount_kind"], string> = {
  initial_budget: "当初予算",
  revised_budget: "補正後予算",
  settlement: "決算",
};
const STATUS_LABEL: Record<FinanceRow["status"], string> = {
  confirmed: "確認済み",
  unconfirmed: "未確認",
  not_found: "公開資料で確認できず",
};

const pctText = (p: number) => `${p > 0 ? "+" : p < 0 ? "−" : "±"}${Math.abs(p).toFixed(1)}％`;

/** 前年度比（％）。前年度・当年度のどちらかが未確認なら null */
export function yoy(prev: FinanceRow | undefined, cur: FinanceRow): number | null {
  if (!prev || prev.amount_yen === null || cur.amount_yen === null || prev.amount_yen === 0) return null;
  return (cur.amount_yen / prev.amount_yen - 1) * 100;
}

export function FinancePanel({ data, code, compact = false }: { data: AppData; code: string; compact?: boolean; sources?: SourceMap }) {
  const m = data.finance.municipalities.find((x) => x.municipality_code === code);
  if (!m) return null;
  const rows = data.finance.rows.filter((r) => r.municipality_code === code);
  const series = data.finance.series.filter((s) => s.municipality_code === code);
  const years = [...new Set(rows.map((r) => r.fiscal_year))].sort((a, b) => a - b);
  const cats = data.finance.categories.filter((c) => c.key !== "unsplit");
  const H = compact ? 120 : 180;

  return (
    <section className={`finance${compact ? " compact" : ""}`} aria-label={`${m.name}の年度別の支出`}>
      {compact ? <h5>{m.name}の年度別の支出（決算・予算）</h5> : <h3>{m.name}の年度別の支出（決算・予算）</h3>}
      <p className="lead-box small-lead">{m.summary}</p>

      {series.map((s) => {
        const pts = rows.filter((r) => r.series === s.series).sort((a, b) => a.fiscal_year - b.fiscal_year);
        const max = Math.max(1, ...pts.map((p) => p.amount_yen ?? 0));
        const kinds = [...new Set(pts.map((p) => KIND_LABEL[p.amount_kind]))].join("・");
        return (
          <div className="fin-series" key={s.series}>
            <h4 className="mini">{s.label}</h4>
            <p className="small">{s.description}。金額の区分：{kinds}。</p>
            <div className="cols" role="img" aria-label={`${s.label}：${pts.map((p) => `${p.fiscal_year}年度 ${p.amount_yen !== null ? formatOku(p.amount_yen) : STATUS_LABEL[p.status]}`).join("、")}`} style={{ height: H + 56 }}>
              {pts.map((p, i) => {
                const h = p.amount_yen !== null ? (p.amount_yen / max) * H : 0;
                const carry = p.carryover_included_yen ?? 0;
                const change = s.time_series_allowed ? yoy(pts[i - 1], p) : null;
                return (
                  <div className="col" key={p.id}>
                    <span className="col-val">{p.amount_yen !== null ? formatOku(p.amount_yen) : ""}</span>
                    {p.amount_yen !== null ? (
                      <span className={`col-bar ${s.series}`} style={{ height: h }} title={formatYen(p.amount_yen)}>
                        {carry > 0 && <span className="col-carry" style={{ height: (carry / max) * H }} title={`うち前年度繰越 ${formatYen(carry)}`} />}
                      </span>
                    ) : (
                      <span className={`col-na ${p.status}`}>{STATUS_LABEL[p.status]}</span>
                    )}
                    <span className="col-x">{p.fiscal_year}年度</span>
                    {s.time_series_allowed && (change !== null
                      ? <span className={`col-chg ${change > 0 ? "up" : "down"}`}>{change > 0 ? "▲" : "▼"} {pctText(change)}</span>
                      : <span className="col-chg" aria-hidden="true">&nbsp;</span>)}
                  </div>
                );
              })}
            </div>
            {s.time_series_allowed && <p className="small">前年度比はこのアプリで計算した値です。斜線部分は前年度からの繰越分です。この系列の増減は、標準化による効果として表示していません。</p>}
            {!s.time_series_allowed && <p className="small">年度を並べていますが、前年度比や合計は出していません（別の系列と合算・控除しない）。</p>}
          </div>
        );
      })}

      <div className="table-wrap">
        <table>
          <caption>費目・財源の年度別の内訳（{m.name}）</caption>
          <thead>
            <tr><th scope="col">項目</th>{years.map((y) => <th scope="col" key={y}>{y}年度</th>)}</tr>
          </thead>
          <tbody>
            {cats.map((c) => (
              <tr key={c.key}>
                <th scope="row">{c.label}<br /><small>{c.description}</small></th>
                {years.map((y) => {
                  const r = rows.find((x) => x.cost_category === c.key && x.fiscal_year === y);
                  return <td key={y} className={r?.amount_yen != null ? "" : "na"}>{r?.amount_yen != null ? `${formatYen(r.amount_yen)}（${KIND_LABEL[r.amount_kind]}）` : r ? STATUS_LABEL[r.status] : "未確認"}</td>;
                })}
              </tr>
            ))}
            <tr>
              <th scope="row">財源：国庫補助金など<br /><small>対応する補助金収入</small></th>
              {years.map((y) => {
                const r = rows.find((x) => x.fiscal_year === y && x.subsidy_revenue_yen !== null);
                return <td key={y} className={r ? "" : "na"}>{r ? formatYen(r.subsidy_revenue_yen) : "未確認"}</td>;
              })}
            </tr>
            <tr>
              <th scope="row">財源：市の一般財源<br /><small>実質負担額</small></th>
              {years.map((y) => {
                const r = rows.find((x) => x.fiscal_year === y && x.general_fund_yen !== null);
                return <td key={y} className={r ? "" : "na"}>{r ? formatYen(r.general_fund_yen) : "算定できず"}</td>;
              })}
            </tr>
          </tbody>
        </table>
      </div>

      <div className="table-wrap">
        <table>
          <caption>{m.name}の年度別データ（データベースの municipal_finance）</caption>
          <thead><tr><th scope="col">年度</th><th scope="col">系列</th><th scope="col">金額の区分</th><th scope="col">金額</th><th scope="col">状況</th><th scope="col">出典</th></tr></thead>
          <tbody>
            {rows.map((r) => (
              <tr key={r.id}>
                <td>{r.fiscal_year}年度</td>
                <th scope="row">{series.find((s) => s.series === r.series)?.label ?? r.series}</th>
                <td>{KIND_LABEL[r.amount_kind]}</td>
                <td>{r.amount_yen !== null ? formatYen(r.amount_yen) : "—"}{r.carryover_included_yen ? <><br /><small>うち前年度繰越 {formatYen(r.carryover_included_yen)}</small></> : null}</td>
                <td>{STATUS_LABEL[r.status]}{r.note && <><br /><small>{r.note}</small></>}</td>
                <td>{r.source_url ? <a href={r.source_url} target="_blank" rel="noopener noreferrer">{r.source_label ?? "資料"}{r.source_page ? `（p.${r.source_page}）` : ""}</a> : "—"}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <h4 className="mini">読み方の注意</h4>
      <ul className="caution">
        {m.notes.map((n) => <li key={n}>{n}</li>)}
      </ul>
    </section>
  );
}
