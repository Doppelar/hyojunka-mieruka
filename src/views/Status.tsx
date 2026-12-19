// 自治体ごとの移行状況と経費。資料で確かめた額だけを表と棒で示し、照合前の調査メモは分けて書く
import type { AppData } from "../types";
import { formatOku, formatYen } from "../calc";
import { AMOUNT_KIND_LABEL, amountItems } from "../status";

const fy = (y: number | null) => (y === null ? "年度なし" : `${y}年度（令和${y - 2018}年度）`);

export function Status({ data }: { data: AppData }) {
  const prefName = (code: string) => data.prefectures.find((p) => p.code === code)?.name ?? "";
  // 県ごとにまとめる（並びはデータの順のまま）
  const groups: { pref_code: string; list: typeof data.status.municipalities }[] = [];
  for (const m of data.status.municipalities) {
    const g = groups.find((x) => x.pref_code === m.pref_code);
    if (g) g.list.push(m); else groups.push({ pref_code: m.pref_code, list: [m] });
  }
  return (
    <section aria-labelledby="status-h">
      <h2 id="status-h">自治体ごとの移行状況と経費</h2>
      <p className="lead-box">
        自治体ごとに、標準化の移行がどこまで進んだかと、資料で確かめられた経費を並べます。金額は表の「区分」の欄に、当初予算・補正後予算・決算・見込み・繰越明許費（翌年度に繰り越して使う額）のどれかを書いています。予算や見込みは支出額ではありません。標準化の分だけを切り分けられない額も多いので、増減をそのまま「標準化で増えた・減った」とは読まないでください。年度や対象範囲が自治体ごとに違うため、金額で順位を付けることもできません。
      </p>
      <p className="small">
        「調査メモ（出典の照合がまだのもの）」は、調べた内容のうち、このサイトでまだ公表資料と突き合わせていない記載です。数値の根拠リンクは未登録なので、表や棒には入れていません。データの時点：{data.metadata.data_as_of}（移行状況は2026-12-18に追加、愛媛県の20市町すべてと、高知県のうち予算額を資料で確かめられた7市町村を2026-12-19に追加）。
      </p>

      {groups.map((g) => (
        <p className="small status-jump" key={g.pref_code}>
          <strong>{prefName(g.pref_code)}</strong>（{g.list.length}）：
          {g.list.map((m, i) => <span key={m.code}>{i > 0 && "・"}<a href={`#st-${m.code}`}>{m.name}</a></span>)}
        </p>
      ))}

      {groups.map((g) => (
        <section key={g.pref_code} aria-labelledby={`stp-${g.pref_code}`}>
        <h3 id={`stp-${g.pref_code}`} className="status-pref">{prefName(g.pref_code)}（{g.list.length}）</h3>
      {g.list.map((m) => {
        const items = amountItems(data.status.amounts, m.code);
        return (
          <article className="card status-card" key={m.code} aria-labelledby={`st-${m.code}`}>
            <h4 id={`st-${m.code}`} className="status-head">
              {m.name}<small>（{prefName(m.pref_code)}）</small>
              <span className="badge gst-badge">{m.status_label}</span>
            </h4>
            <dl className="status-dl">
              {m.migration && <><dt>移行状況</dt><dd>{m.migration}</dd></>}
              {m.gov_cloud && <><dt>ガバメントクラウド</dt><dd>{m.gov_cloud}</dd></>}
              {m.cost && <><dt>経費</dt><dd>{m.cost}</dd></>}
              {m.unconfirmed && <><dt>未確認</dt><dd>{m.unconfirmed}</dd></>}
            </dl>

            {items.map((it) => {
              const max = Math.max(...it.bars.map((b) => b.amount_yen));
              return (
                <div className="fin-series" key={it.item}>
                  <h5 className="mini">{it.item}</h5>
                  {it.bars.length > 0 && (
                    <div className="cols" role="img" style={{ height: 150 }}
                      aria-label={`${it.item}（${it.barKind ? AMOUNT_KIND_LABEL[it.barKind] : ""}）：${it.bars.map((b) => `${b.fiscal_year}年度 ${formatOku(b.amount_yen)}`).join("、")}`}>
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
                <h5 className="mini">調査メモ（出典の照合がまだのもの）</h5>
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
      ))}
    </section>
  );
}
