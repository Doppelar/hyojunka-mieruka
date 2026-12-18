// 自治体ごとの移行状況と経費。資料で確かめた額だけを表と棒で示し、照合前の調査メモは分けて書く
import type { AppData } from "../types";
import { formatOku, formatYen } from "../calc";
import { AMOUNT_KIND_LABEL, amountItems } from "../status";

const fy = (y: number | null) => (y === null ? "年度なし" : `${y}年度（令和${y - 2018}年度）`);

export function Status({ data }: { data: AppData }) {
  const prefName = (code: string) => data.prefectures.find((p) => p.code === code)?.name ?? "";
  return (
    <section aria-labelledby="status-h">
      <h2 id="status-h">自治体ごとの移行状況と経費</h2>
      <p className="lead-box">
        自治体ごとに、標準化の移行がどこまで進んだかと、資料で確かめられた経費を並べます。金額はすべて予算額か積算で、支出額（決算）ではありません。標準化の分だけを切り分けられない額もあるので、増減をそのまま「標準化で増えた・減った」とは読まないでください。
      </p>
      <p className="small">
        「調査メモ（出典の照合がまだのもの）」は、調べた内容のうち、このサイトでまだ公表資料と突き合わせていない記載です。数値の根拠リンクは未登録なので、表や棒には入れていません。データの時点：{data.metadata.data_as_of}（移行状況は2026-12-18に追加）。
      </p>

      {data.status.municipalities.map((m) => {
        const items = amountItems(data.status.amounts, m.code);
        return (
          <article className="card status-card" key={m.code} aria-labelledby={`st-${m.code}`}>
            <h3 id={`st-${m.code}`} className="status-head">
              {m.name}<small>（{prefName(m.pref_code)}）</small>
              <span className="badge gst-badge">{m.status_label}</span>
            </h3>
            <dl className="status-dl">
              {m.migration && <><dt>移行状況</dt><dd>{m.migration}</dd></>}
              {m.cost && <><dt>経費</dt><dd>{m.cost}</dd></>}
              {m.unconfirmed && <><dt>未確認</dt><dd>{m.unconfirmed}</dd></>}
            </dl>

            {items.map((it) => {
              const max = Math.max(...it.bars.map((b) => b.amount_yen));
              return (
                <div className="fin-series" key={it.item}>
                  <h4 className="mini">{it.item}</h4>
                  {it.bars.length > 0 && (
                    <div className="cols" role="img" style={{ height: 150 }}
                      aria-label={`${it.item}（当初予算）：${it.bars.map((b) => `${b.fiscal_year}年度 ${formatOku(b.amount_yen)}`).join("、")}`}>
                      {it.bars.map((b) => (
                        <div className="col" key={b.id}>
                          <span className="col-val">{formatOku(b.amount_yen)}</span>
                          <span className="col-bar status-bar" style={{ height: (b.amount_yen / max) * 100 }} title={formatYen(b.amount_yen)} />
                          <span className="col-x">{b.fiscal_year}年度</span>
                        </div>
                      ))}
                    </div>
                  )}
                  <div className="table-wrap">
                    <table>
                      <caption className="sr-only">{m.name}：{it.item}</caption>
                      <thead><tr><th scope="col">年度</th><th scope="col">区分</th><th scope="col">金額</th><th scope="col">出典</th></tr></thead>
                      <tbody>
                        {it.rows.map((r) => (
                          <tr key={r.id}>
                            <th scope="row">{fy(r.fiscal_year)}</th>
                            <td>{AMOUNT_KIND_LABEL[r.amount_kind]}</td>
                            <td>{formatYen(r.amount_yen)}{r.note && <><br /><small>{r.note}</small></>}</td>
                            <td><a href={r.source_url} target="_blank" rel="noopener noreferrer">{r.source_label}{r.source_page ? `（p.${r.source_page}）` : ""}</a></td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>
              );
            })}

            {m.unverified.length > 0 && (
              <>
                <h4 className="mini">調査メモ（出典の照合がまだのもの）</h4>
                <ul className="caution">{m.unverified.map((u) => <li key={u}>{u}</li>)}</ul>
              </>
            )}
            {m.sources.length > 0 && (
              <p className="small">
                移行状況の出典：{m.sources.map((s, i) => (
                  <span key={s.url}>{i > 0 && "／"}<a href={s.url} target="_blank" rel="noopener noreferrer">{s.label}{s.page ? `（p.${s.page}）` : ""}</a></span>
                ))}
              </p>
            )}
          </article>
        );
      })}
    </section>
  );
}
