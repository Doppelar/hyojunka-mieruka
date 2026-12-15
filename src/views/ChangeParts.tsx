// 増減の凡例と根拠の一覧（都道府県・市区町村の画面で共通）
import { CHANGE_LEGEND, type Evidence } from "../direction";

const KIND_LABEL: Record<Evidence["kind"], string> = {
  comparison: "比較レコード",
  summary: "都道府県データの記載",
  other_cost: "別費目の決算",
};

export function ChangeLegend() {
  return (
    <div className="legend" aria-label="凡例（費用の増減）">
      {CHANGE_LEGEND.map((l) => <span key={l.cls}><i className={`sw chg-${l.cls}`} aria-hidden="true" />{l.label}</span>)}
    </div>
  );
}

export function EvidenceList({ list, openComparison }: { list: Evidence[]; openComparison: (id: string) => void }) {
  if (list.length === 0) return <p>増減を示す比較値は今回未確認です（0円・増えていない、という意味ではありません）。</p>;
  return (
    <ul className="plain-list evidence">
      {list.map((e) => (
        <li key={e.key}>
          <span className={`dirtag ${e.direction}`}>{e.direction === "increase" ? "▲ 増加" : e.direction === "decrease" ? "▼ 減少" : e.direction === "mixed" ? "▲▼ 範囲が1倍をまたぐ" : "横ばい"}</span>{" "}
          <b>{e.label}</b>：{e.detail} <small>（{KIND_LABEL[e.kind]}）</small>
          {e.comparison_id && <> <button type="button" className="link inline" onClick={() => openComparison(e.comparison_id as string)}>{e.comparison_id} の詳細</button></>}
        </li>
      ))}
    </ul>
  );
}

