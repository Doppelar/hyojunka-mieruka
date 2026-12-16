// 関東の市町村：2つの年度を選び、市町村ごとに費用が増えたか減ったかを地図と一覧で見る。
// 比べるのは、両方の年度にある同じ項目（決算どうし、なければ予算どうし）の額の合計。数字がない市町村は灰色（0円ではない）。
import { useMemo, useState, type KeyboardEvent } from "react";
import type { AppData } from "../types";
import { fiscalYear } from "../calc";
import { centeredLabels, MAP_CREDIT, useJson } from "../maps";
import { countedAmount, formatManYen, KANTO_LEGEND, muniChanges, surveyYears, type MuniChange } from "../survey";

const KANTO = ["08", "09", "10", "11", "12", "13", "14"];
const PREF_NAME: Record<string, string> = { "08": "茨城県", "09": "栃木県", "10": "群馬県", "11": "埼玉県", "12": "千葉県", "13": "東京都", "14": "神奈川県" };

interface KantoGeo {
  width: number;
  height: number;
  munis: { code: string; pref: string; d: string; cx: number; cy: number }[];
  prefs: { pref: string; d: string }[];
  offMap: string[];
}

const times = (r: number) => `${(Math.round(r * 100) / 100).toFixed(2)}倍`;
const pct = (r: number) => `${r > 1 ? "+" : r < 1 ? "−" : "±"}${Math.abs(Math.round((r - 1) * 100))}％`;

export function Kanto({ data, openSurvey }: { data: AppData; openSurvey: (pref: string) => void }) {
  const sv = data.surveys;
  const geo = useJson<KantoGeo>(`${import.meta.env.BASE_URL}geo/kanto.json`);
  const records = useMemo(() => sv.records.filter((r) => KANTO.includes(r.municipality_code.slice(0, 2))), [sv]);
  const surveyedPrefs = new Set(sv.prefectures.map((p) => p.pref_code));
  const names = useMemo(() => new Map(data.surveys.municipalities.map((m) => [m.code, m.name])), [data]);
  const years = surveyYears(records).filter((y) => y <= 2025);
  const [a, setA] = useState(2023);
  const [b, setB] = useState(2024);
  const [sel, setSel] = useState<string | null>(null);
  const changes = useMemo(() => muniChanges(records, a, b), [records, a, b]);
  const list = [...changes.values()].sort((x, y) => x.code.localeCompare(y.code));
  const up = list.filter((c) => c.ratio > 1);
  const down = list.filter((c) => c.ratio < 1);
  const nameOf = (code: string) => names.get(code) ?? code;
  const classOf = (code: string) => {
    const c = changes.get(code);
    if (c) return `chg-${c.cls}`;
    return surveyedPrefs.has(code.slice(0, 2)) ? "kt-nodata" : "kt-nosurvey";
  };
  const labelOf = (code: string) => {
    const c = changes.get(code);
    const n = `${PREF_NAME[code.slice(0, 2)]} ${nameOf(code)}`;
    if (c) return `${n}：${fiscalYear(a)} ${formatManYen(c.from)} → ${fiscalYear(b)} ${formatManYen(c.to)}（${times(c.ratio)}）`;
    return `${n}：${surveyedPrefs.has(code.slice(0, 2)) ? "比べられる数字がまだありません" : "調査データなし"}`;
  };
  const selected = sel ? changes.get(sel) ?? null : null;

  return (
    <section aria-labelledby="h-kanto">
      <h2 id="h-kanto">関東の市町村：費用は増えた？減った？</h2>
      <div className="kt-pick">
        <label>くらべる年度 <select value={a} onChange={(e) => setA(Number(e.target.value))}>{years.map((y) => <option key={y} value={y}>{fiscalYear(y)}</option>)}</select></label>
        <span className="kt-arrow" aria-hidden="true">→</span>
        <label><span className="sr-only">くらべる先の年度</span><select value={b} onChange={(e) => setB(Number(e.target.value))} aria-label="くらべる先の年度">{years.map((y) => <option key={y} value={y}>{fiscalYear(y)}</option>)}</select></label>
      </div>

      {a === b ? <p className="empty">違う年度を2つ選んでください。</p> : (
        <>
          <p className="kt-summary">
            <span className="kt-chip up">増えた <b>{up.length}</b>市町村</span>
            <span className="kt-chip down">減った <b>{down.length}</b>市町村</span>
            <span className="kt-chip none">比べられる数字がまだない <b>{sv.municipalities.filter((m) => KANTO.includes(m.pref_code)).length - list.length}</b>市町村</span>
          </p>
          <p className="small">
            同じ市町村の同じ項目が両方の年度にある場合だけ、その額を比べています（決算どうし。決算がなければ予算どうし）。
            灰色の市町村は、調べた資料にまだ両年度の数字がないだけで、0円という意味ではありません。
          </p>

          <div className="split">
            <div>
              {geo.kind === "loading" && <p role="status" className="map-ph">地図を読み込んでいます…</p>}
              {geo.kind === "error" && <p className="error">地図を表示できません：{geo.message}（下の一覧で見られます）</p>}
              {geo.kind === "ready" && (
                <svg className="map kanto" viewBox={`0 0 ${geo.value.width} ${geo.value.height}`} role="group" aria-label={`関東の市町村の地図（${fiscalYear(a)}→${fiscalYear(b)}）`}>
                  {geo.value.munis.map((m) => {
                    const known = changes.has(m.code);
                    return (
                      <path
                        key={m.code}
                        d={m.d}
                        className={`area ${classOf(m.code)}${known ? "" : " bg"}`}
                        {...(known ? {
                          role: "button", tabIndex: 0, "aria-label": labelOf(m.code), "aria-pressed": sel === m.code,
                          onClick: () => setSel(sel === m.code ? null : m.code),
                          onKeyDown: (e: KeyboardEvent) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); setSel(m.code); } },
                        } : {})}
                      >
                        <title>{labelOf(m.code)}</title>
                      </path>
                    );
                  })}
                  {geo.value.prefs.map((p) => <path key={p.pref} d={p.d} className="kt-pref" aria-hidden="true" />)}
                  {sel && (() => {
                    const q = geo.value.munis.find((x) => x.code === sel);
                    return q ? <path d={q.d} className="sel-outline" aria-hidden="true" /> : null;
                  })()}
                  {/* 小さい市町村も見つけられるよう、色つきの点と名前を付ける（名前は点の下、重なればずらす） */}
                  <g className="gm-names" aria-hidden="true">
                    {centeredLabels(geo.value.munis.filter((m) => changes.has(m.code)).map((m) => ({ ...m, cy: m.cy + 16, name: nameOf(m.code) })), 15).map((m) => (
                      <g key={m.code} onClick={() => setSel(m.code)}>
                        <circle cx={m.cx} cy={m.cy - 16} r={sel === m.code ? 8 : 6} className={`kt-dot chg-${changes.get(m.code)?.cls}`} />
                        {m.ly !== m.cy && <line x1={m.cx} y1={m.cy - 10} x2={m.cx} y2={m.ly - 10} className="leader" />}
                        <text x={m.cx} y={m.ly} style={{ fontSize: 15 }}>{m.name}</text>
                      </g>
                    ))}
                  </g>
                </svg>
              )}
              <div className="legend" aria-label="凡例">
                {KANTO_LEGEND.map((l) => <span key={l.cls}><i className={`sw ${l.cls === "nodata" ? "kt-nodata" : l.cls === "nosurvey" ? "kt-nosurvey" : `chg-${l.cls}`}`} aria-hidden="true" />{l.label}</span>)}
              </div>
              <p className="credit">{MAP_CREDIT}</p>
            </div>
            <aside className="detail-col muni-detail" aria-live="polite">
              {selected ? <KantoDetail c={selected} a={a} b={b} name={`${PREF_NAME[selected.code.slice(0, 2)]} ${nameOf(selected.code)}`} records={records} onClose={() => setSel(null)} openSurvey={openSurvey} />
                : <p className="muted">色のついた市町村を選ぶと、比べた金額と項目がここに出ます。</p>}
            </aside>
          </div>

          <div className="kt-lists">
            <ChangeList title={`増えた市町村（${up.length}）`} items={up} a={a} b={b} nameOf={nameOf} onPick={setSel} />
            <ChangeList title={`減った市町村（${down.length}）`} items={down} a={a} b={b} nameOf={nameOf} onPick={setSel} />
          </div>
          <p className="small muted">
            データ：茨城・栃木・群馬・埼玉・千葉の市町村調査（一次速報）。東京都・神奈川県はまだ調査データがありません。
            項目には移行の作業費や機器の更新が含まれることがあり、増えた分がすべて保守・運用の費用とは限りません。
          </p>
        </>
      )}
    </section>
  );
}

function ChangeList({ title, items, a, b, nameOf, onPick }: { title: string; items: MuniChange[]; a: number; b: number; nameOf: (c: string) => string; onPick: (c: string) => void }) {
  return (
    <div className="table-wrap">
      <table>
        <caption>{title}</caption>
        <thead><tr><th scope="col">市町村</th><th scope="col">{fiscalYear(a)}</th><th scope="col">{fiscalYear(b)}</th><th scope="col">増減</th><th scope="col">比べた項目</th></tr></thead>
        <tbody>
          {items.length === 0 && <tr><td colSpan={5} className="muted">なし</td></tr>}
          {items.map((c) => (
            <tr key={c.code}>
              <th scope="row"><button type="button" className="link" onClick={() => { onPick(c.code); document.getElementById("h-kanto")?.scrollIntoView({ behavior: "smooth" }); }}>{nameOf(c.code)}</button><br /><small className="muted">{PREF_NAME[c.code.slice(0, 2)]}</small></th>
              <td>{formatManYen(c.from)}</td>
              <td>{formatManYen(c.to)}</td>
              <td><span className={`dirtag ${c.ratio > 1 ? "increase" : "decrease"}`}>{c.ratio > 1 ? "▲" : "▼"} {times(c.ratio)}（{pct(c.ratio)}）</span></td>
              <td><small>{c.pairs.map((p) => p.item).join("、")}{c.group === "budget" ? "（予算どうし）" : ""}</small></td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function KantoDetail({ c, a, b, name, records, onClose, openSurvey }: { c: MuniChange; a: number; b: number; name: string; records: AppData["surveys"]["records"]; onClose: () => void; openSurvey: (pref: string) => void }) {
  return (
    <article className="detail" aria-labelledby="h-kt-sel">
      <header>
        <h4 id="h-kt-sel">{name}</h4>
        <button type="button" className="ghost" onClick={onClose}>閉じる</button>
      </header>
      <p className="kt-big">
        {fiscalYear(a)} <b>{formatManYen(c.from)}</b><br />→ {fiscalYear(b)} <b>{formatManYen(c.to)}</b><br />
        <span className={`dirtag ${c.ratio > 1 ? "increase" : "decrease"}`}>{c.ratio > 1 ? "▲ 増えた" : "▼ 減った"} {times(c.ratio)}（{pct(c.ratio)}）</span>
      </p>
      <h5>比べた項目（{c.group === "settlement" ? "決算どうし" : "予算どうし"}）</h5>
      <ul className="plain-list">
        {c.pairs.map((p) => (
          <li key={p.cur.id}>
            <b>{p.item}</b>：{formatManYen(countedAmount(p.prev, records))} → {formatManYen(countedAmount(p.cur, records))}（{times(p.ratio)}）
            {p.cur.note && <div className="small muted">{p.cur.note}</div>}
            {p.cur.source_url && <div className="small"><a href={p.cur.source_url} target="_blank" rel="noreferrer">出典</a></div>}
          </li>
        ))}
      </ul>
      <p className="small"><button type="button" className="link" onClick={() => openSurvey(c.code.slice(0, 2))}>この県の市町村の詳しいデータを見る</button></p>
    </article>
  );
}
