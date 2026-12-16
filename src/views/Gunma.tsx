// 群馬県35市町村の情報システム経費（一次速報）。年度を1つ選び、市町村の地図で「その年度に何が確認できたか」と
// 「前年度からの増減（同じ費目・同じ区分どうし）」を見る。未確認の年度は0にせず「未確認」と書く。県内合計・順位は作らない。
import { useMemo, useState } from "react";
import type { AppData } from "../types";
import { fiscalYear, formatYen } from "../calc";
import { MAP_CREDIT, useJson, type PrefGeo } from "../maps";
import {
  classifyPairs, formatManYen, GUNMA_CHANGE_LEGEND, gunmaYears, itemSeries, recordTree, sourceHref,
  YEAR_STATUS_LABEL, yearStatus, yoyPairs, type GunmaMunicipality, type YearStatus, type YoyPair,
} from "../gunma";

type Layer = "status" | "change";
const STATUS_ORDER: YearStatus[] = ["settlement", "other", "none"];

const pctText = (r: number) => {
  const p = (r - 1) * 100;
  return `${p > 0 ? "+" : p < 0 ? "−" : "±"}${Math.abs(p).toFixed(1)}％`;
};
const ratioText = (r: number) => `${(Math.round(r * 100) / 100).toFixed(2)}倍`;

export function Gunma({ data, year, setYear }: { data: AppData; year: number | null; setYear: (y: number) => void }) {
  const g = data.gunma;
  const years = useMemo(() => gunmaYears(g.records), [g.records]);
  const fy = year !== null && years.includes(year) ? year : years.includes(2024) ? 2024 : years[years.length - 1];
  const [layer, setLayer] = useState<Layer>("status");
  const [selected, setSelected] = useState<string | null>(null);
  const geo = useJson<PrefGeo>(`${import.meta.env.BASE_URL}geo/pref/10.json`);

  const { pairs, excluded } = useMemo(() => yoyPairs(g.records, fy), [g.records, fy]);
  const byCode = useMemo(() => {
    const m = new Map<string, { st: YearStatus; pairs: YoyPair[]; cls: ReturnType<typeof classifyPairs> }>();
    for (const x of g.municipalities) {
      const ps = pairs.filter((p) => p.code === x.code);
      m.set(x.code, { st: yearStatus(g.records, x.code, fy), pairs: ps, cls: classifyPairs(ps) });
    }
    return m;
  }, [g, fy, pairs]);
  const count = (st: YearStatus) => g.municipalities.filter((m) => byCode.get(m.code)?.st === st).length;
  const overall = (s: string) => g.municipalities.filter((m) => m.status === s).length;
  const sel = g.municipalities.find((m) => m.code === selected) ?? null;
  const changeCount = g.municipalities.filter((m) => byCode.get(m.code)?.cls.cls !== "none").length;

  const mapLabel = (code: string) => {
    const m = g.municipalities.find((x) => x.code === code);
    const b = byCode.get(code);
    if (!m || !b) return code;
    if (layer === "status") return `${m.name}：${fiscalYear(fy)} ${YEAR_STATUS_LABEL[b.st]}`;
    const item = GUNMA_CHANGE_LEGEND.find((l) => l.cls === b.cls.cls);
    return `${m.name}：${fiscalYear(fy - 1)}→${fiscalYear(fy)} ${item?.label ?? ""}${b.cls.minRatio !== null ? `（最小 ${ratioText(b.cls.minRatio)}）` : ""}`;
  };
  const areaClass = (code: string) => {
    const b = byCode.get(code);
    return layer === "status" ? `gst-${b?.st ?? "none"}` : `chg-${b?.cls.cls ?? "none"}`;
  };

  return (
    <section aria-labelledby="h-gunma">
      <h2 id="h-gunma">群馬県35市町村の情報システム経費（年度を選んで見る）</h2>
      <div className="lead-box">
        {g.as_of.replace(/^(\d+)-0?(\d+)-0?(\d+)$/, "$1年$2月$3日")}確認の<b>{g.status}</b>です。35団体を調べ、決算の額が分かったのは{overall("決算実績あり")}団体、
        予算・契約・議会答弁の額だけが分かったのは{overall("予算・契約・答弁のみ")}団体、具体的な額を特定できていないのは{overall("具体額未特定")}団体です（非公表と決まったわけではありません）。
        収録した{g.records.length}件の額を足しても群馬県内のIT経費の総額にはならないため、合計と順位は出していません。
      </div>
      <ul className="caution">
        <li>「情報システム経費」などは保守だけでなく、移行・機器更新・制度改修・新しいデジタル化事業なども含む混合の経費です。増えていても「標準化で保守費が増えた」とは言えません。</li>
        <li>前年度との比較は、<b>同じ市町村・同じ項目名・同じ区分（決算どうし、当初予算どうし）</b>の単年度の額がそろうときだけです。名前が同じでも中身が同じとは限りません。</li>
        <li>補正予算の増減、複数年度にわたる契約額、議会答弁の概算は年間の額として比べていません。予算の額で決算の欠けを埋めることもしていません。</li>
        <li>歳入（国の補助金など）は集めきれていないため、市町村の実質負担は計算していません。</li>
      </ul>

      <div className="card">
        <fieldset className="layer year-pick">
          <legend>年度を選ぶ（1年度ずつ）</legend>
          {years.map((y) => (
            <label key={y} className={y === fy ? "on" : ""}>
              <input type="radio" name="gunma-year" checked={y === fy} onChange={() => setYear(y)} />
              {fiscalYear(y)}
              <small className="muted">（{g.records.filter((r) => r.fiscal_year === y).length}件）</small>
            </label>
          ))}
        </fieldset>
        <fieldset className="layer">
          <legend>地図の色</legend>
          <label><input type="radio" name="gunma-layer" checked={layer === "status"} onChange={() => setLayer("status")} />{fiscalYear(fy)}に確認できた額の種類</label>
          <label><input type="radio" name="gunma-layer" checked={layer === "change"} onChange={() => setLayer("change")} />前年度（{fiscalYear(fy - 1)}）からの増減</label>
        </fieldset>
        {layer === "status" ? (
          <div className="legend" aria-label="凡例（確認できた額の種類）">
            {STATUS_ORDER.map((s) => <span key={s}><i className={`sw gst-${s}`} aria-hidden="true" />{YEAR_STATUS_LABEL[s]}（{count(s)}団体）</span>)}
          </div>
        ) : (
          <div className="legend" aria-label="凡例（前年度からの増減）">
            {GUNMA_CHANGE_LEGEND.map((l) => <span key={l.cls}><i className={`sw chg-${l.cls}`} aria-hidden="true" />{l.label}</span>)}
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
              <svg className="map muni gunma" viewBox={`0 0 ${geo.value.width} ${geo.value.height}`} role="group" aria-label={`群馬県の市町村の地図（${fiscalYear(fy)}）。選ぶと詳細が出ます`}>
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
                  const p = geo.value.munis.find((x) => x.code === selected);
                  return p ? <path d={p.d} className="sel-outline" aria-hidden="true" /> : null;
                })()}
                <g aria-hidden="true" className="gm-names">
                  {centeredLabels(geo.value.munis.map((m) => ({ code: m.code, cx: m.cx, cy: m.cy, name: g.municipalities.find((x) => x.code === m.code)?.name ?? "" }))).map((m) => (
                    <g key={m.code} onClick={() => setSelected(m.code)}>
                      {m.ly !== m.cy && <line x1={m.cx} y1={m.cy} x2={m.cx} y2={m.ly + (m.ly > m.cy ? -9 : 2)} className="leader" />}
                      <text x={m.cx} y={m.ly + 4}>{m.name}</text>
                    </g>
                  ))}
                </g>
              </svg>
            )}
            <p className="credit">{MAP_CREDIT}</p>
          </div>
          <aside className="detail-col muni-detail" aria-live="polite">
            {sel
              ? <GunmaDetail data={data} m={sel} fy={fy} pairs={byCode.get(sel.code)?.pairs ?? []} excluded={excluded.filter((e) => e.code === sel.code)} years={years} onClose={() => setSelected(null)} />
              : <p className="muted">地図か下の表で市町村を選ぶと、{fiscalYear(fy)}の額と年度ごとの推移がここに出ます。</p>}
          </aside>
        </div>
      </div>

      <div className="table-wrap">
        <table className="gunma-table">
          <caption>{fiscalYear(fy)}の35市町村（団体コード順。合計・順位はつけていません）</caption>
          <thead>
            <tr>
              <th scope="col">市町村</th>
              <th scope="col">調査全体の確認状況</th>
              <th scope="col">{fiscalYear(fy)}に確認できた額</th>
              <th scope="col">前年度からの増減（同じ費目・同じ区分）</th>
            </tr>
          </thead>
          <tbody>
            {g.municipalities.map((m) => {
              const b = byCode.get(m.code);
              const tops = recordTree(g.records, m.code, fy).filter((r) => r.depth === 0);
              return (
                <tr key={m.code} className={selected === m.code ? "sel-row" : undefined}>
                  <th scope="row"><button type="button" className="link" onClick={() => { setSelected(m.code); document.getElementById("h-gunma")?.scrollIntoView({ behavior: "smooth" }); }}>{m.name}</button></th>
                  <td>{m.status}</td>
                  <td>
                    {tops.length === 0 ? <span className="muted">未確認</span> : (
                      <ul className="plain-list tight">
                        {tops.map((r) => <li key={r.id}>{r.item}：{formatManYen(r.amount_yen)} <small className="muted">（{r.basis}{r.period !== "単年度" ? `・契約期間 ${r.period}` : ""}）</small></li>)}
                      </ul>
                    )}
                  </td>
                  <td>
                    {b && b.pairs.filter((p) => p.topLevel).length > 0 ? (
                      <ul className="plain-list tight">
                        {b.pairs.filter((p) => p.topLevel).map((p) => (
                          <li key={p.cur.id}><span className={`dirtag ${p.ratio > 1 ? "increase" : p.ratio < 1 ? "decrease" : "flat"}`}>{p.ratio > 1 ? "▲" : p.ratio < 1 ? "▼" : "＝"} {pctText(p.ratio)}</span> {p.item}</li>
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
      <p className="small">出典：各市町村の決算書・主要施策の成果・予算資料・議会会議録など（行ごとに表示）。データファイル：data/gunma/（CSV・JSON・調査範囲の説明）。</p>
    </section>
  );
}

/** 中央ぞろえの市町村名が重ならないよう、近いものは上下にずらす（線で元の位置につなぐ） */
function centeredLabels<T extends { cx: number; cy: number; name: string }>(items: T[]): (T & { ly: number })[] {
  const W = 11, H = 13;
  const placed: (T & { ly: number })[] = [];
  const hits = (x: number, y: number, w: number) => placed.some((p) => Math.abs(p.ly - y) < H && Math.abs(p.cx - x) < (w + p.name.length * W) / 2 + 2);
  for (const m of [...items].sort((a, b) => a.cy - b.cy || a.cx - b.cx)) {
    const w = m.name.length * W;
    const ly = [0, 13, -13, 26, -26, 39, -39].map((d) => m.cy + d).find((y) => !hits(m.cx, y, w)) ?? m.cy;
    placed.push({ ...m, ly });
  }
  return placed;
}

function GunmaDetail({
  data, m, fy, pairs, excluded, years, onClose,
}: {
  data: AppData;
  m: GunmaMunicipality;
  fy: number;
  pairs: YoyPair[];
  excluded: { item: string; reason: string }[];
  years: number[];
  onClose: () => void;
}) {
  const recs = data.gunma.records;
  const tree = recordTree(recs, m.code, fy);
  const series = itemSeries(recs, m.code, years);
  return (
    <article className="detail" aria-labelledby="h-gm-sel">
      <header>
        <h4 id="h-gm-sel">{m.name}</h4>
        <button type="button" className="ghost" onClick={onClose}>閉じる</button>
      </header>
      <p><span className="badge gst-badge">{m.status}</span>{m.actual_fiscal_years.length > 0 && <small className="muted"> 決算の額がある年度：{m.actual_fiscal_years.map((y) => `${y}`).join("・")}</small>}</p>
      <p className="small">{m.note}{m.source_url && <> <a href={m.source_url} target="_blank" rel="noreferrer">確認した資料</a></>}</p>

      <h5>{fiscalYear(fy)}の額</h5>
      {tree.length === 0 ? (
        <p>{fiscalYear(fy)}の額は今回未確認です（0円という意味ではありません）。</p>
      ) : (
        <ul className="plain-list gm-tree">
          {tree.map((r) => (
            <li key={r.id} style={{ paddingLeft: r.depth * 16 }} className={r.depth ? "inner" : undefined}>
              {r.depth > 0 && <span className="muted" aria-label="内数">└ </span>}
              <b>{r.item}</b>：{formatManYen(r.amount_yen)}
              <small className="muted"> {formatYen(r.amount_yen)}</small>
              <div className="small">
                <span className="tag">{r.basis}</span> <span className="tag">{r.cost_category}</span>
                {r.aggregation_role === "内数" && <span className="tag">内数（上の行に含まれる）</span>}
                {r.period !== "単年度" && <span className="tag">契約期間 {r.period}（年間額ではありません）</span>}
                {r.tax_basis !== "資料表記による" && <span className="tag">{r.tax_basis}</span>}
                {" "}<a href={sourceHref(r)} target="_blank" rel="noreferrer">出典{r.source_page ? `（${/^\d+$/.test(r.source_page) ? `p.${r.source_page}` : r.source_page}）` : ""}</a>
              </div>
              {r.note && <div className="small muted">{r.note}</div>}
            </li>
          ))}
        </ul>
      )}

      <h5>前年度（{fiscalYear(fy - 1)}）との比較</h5>
      {pairs.length === 0 && excluded.length === 0 ? (
        <p className="small">同じ項目名・同じ区分の額が{fiscalYear(fy - 1)}と{fiscalYear(fy)}の両方にそろっていないため、比べていません。</p>
      ) : (
        <ul className="plain-list evidence">
          {pairs.map((p) => (
            <li key={p.cur.id}>
              <span className={`dirtag ${p.ratio > 1 ? "increase" : p.ratio < 1 ? "decrease" : "flat"}`}>{p.ratio > 1 ? "▲ 増加" : p.ratio < 1 ? "▼ 減少" : "横ばい"}</span>{" "}
              <b>{p.item}</b>（{p.basis}）：{formatManYen(p.prev.amount_yen)} → {formatManYen(p.cur.amount_yen)}、{ratioText(p.ratio)}（{pctText(p.ratio)}）
              {!p.topLevel && <small className="muted">（内数を含む組のため地図の色には使っていません）</small>}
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
            {series.map((s) => (
              <tr key={`${s.item}|${s.basis}|${s.period}`}>
                <th scope="row">{s.item}<br /><small className="muted">{s.basis}{s.period !== "単年度" ? `・${s.period}` : ""}</small></th>
                {s.byYear.map((r, i) => (
                  <td key={years[i]} className={years[i] === fy ? "cur" : undefined}>
                    {r ? formatManYen(r.amount_yen) : <span className="muted">未確認</span>}
                  </td>
                ))}
              </tr>
            ))}
            {series.length === 0 && <tr><td colSpan={years.length + 1} className="muted">具体的な額は今回未特定です。</td></tr>}
          </tbody>
        </table>
      </div>
    </article>
  );
}
