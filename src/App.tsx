import { useEffect, useMemo, useState } from "react";
import type { Dataset, DataIssue } from "./types";
import { validateDataset } from "./validate";
import { EMPTY_FILTERS, isCounterfactual, type Filters } from "./filter";
import type { SourceMap } from "./components";
import { Overview } from "./views/Overview";
import { Compare } from "./views/Compare";
import { Prefectures } from "./views/Prefectures";
import { SourcesView } from "./views/SourcesView";

const TABS = [
  { id: "overview", label: "全国の概況" },
  { id: "compare", label: "自治体・業務の比較" },
  { id: "prefectures", label: "都道府県の確認状況" },
  { id: "sources", label: "出典とデータ" },
] as const;
type TabId = (typeof TABS)[number]["id"];
const tabFromHash = (): TabId => TABS.find((t) => t.id === location.hash.slice(1))?.id ?? "overview";

type LoadState =
  | { kind: "loading" }
  | { kind: "error"; issues: DataIssue[] }
  | { kind: "ready"; data: Dataset };

const FILES = ["metadata.json", "comparisons.json", "prefectures.json", "sources.json"] as const;

async function loadJson(name: string): Promise<unknown> {
  const res = await fetch(`${import.meta.env.BASE_URL}data/${name}`);
  if (!res.ok) throw new Error(`読み込めません（HTTP ${res.status}）`);
  try {
    return await res.json();
  } catch {
    throw new Error("JSONとして読めません");
  }
}

export default function App() {
  const [state, setState] = useState<LoadState>({ kind: "loading" });
  const [tab, setTab] = useState<TabId>(tabFromHash);
  const [filters, setFilters] = useState<Filters>(EMPTY_FILTERS);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [prefCode, setPrefCode] = useState<string | null>(null);

  useEffect(() => {
    Promise.allSettled(FILES.map(loadJson)).then((rs) => {
      const failed: DataIssue[] = rs.flatMap((r, i) =>
        r.status === "rejected"
          ? [{ file: FILES[i], recordId: null, field: null, message: r.reason instanceof Error ? r.reason.message : String(r.reason) }]
          : [],
      );
      if (failed.length) return setState({ kind: "error", issues: failed });
      const [metadata, comparisons, prefectures, sources] = rs.map((r) => (r as PromiseFulfilledResult<unknown>).value);
      const { dataset, issues } = validateDataset({ metadata, comparisons, prefectures, sources });
      setState(dataset ? { kind: "ready", data: dataset } : { kind: "error", issues });
    });
  }, []);

  useEffect(() => {
    const on = () => setTab(tabFromHash());
    window.addEventListener("hashchange", on);
    return () => window.removeEventListener("hashchange", on);
  }, []);

  const go = (t: string) => {
    if (location.hash.slice(1) === t) setTab(tabFromHash());
    else location.hash = t;
    window.scrollTo({ top: 0 });
  };

  const sources: SourceMap = useMemo(
    () => new Map(state.kind === "ready" ? state.data.sources.map((s) => [s.id, s] as const) : []),
    [state],
  );

  const openComparison = (id: string) => {
    if (state.kind !== "ready") return;
    const c = state.data.comparisons.find((x) => x.id === id);
    if (!c) return;
    if (c.display_default === "national_panel") return go("overview");
    setFilters({ ...EMPTY_FILTERS, showCounterfactual: isCounterfactual(c) });
    setSelectedId(id);
    go("compare");
  };

  return (
    <>
      <a className="skip" href="#main">本文へ</a>
      <header className="top">
        <div className="wrap">
          <h1>自治体システム標準化 費用の見える化</h1>
          <p className="asof">データ基準日 2026年12月16日 ／ 47都道府県の公開資料の確認状況と20件の比較事例（全国全市区町村の決算の網羅ではありません）</p>
        </div>
        <nav className="tabs" aria-label="画面の切り替え">
          <div className="wrap">
            {TABS.map((t) => (
              <a key={t.id} href={`#${t.id}`} aria-current={tab === t.id ? "page" : undefined}>
                {t.label}
              </a>
            ))}
          </div>
        </nav>
      </header>
      <main className="wrap" id="main" tabIndex={-1}>
        {state.kind === "loading" && <p role="status">データを読み込んでいます…</p>}
        {state.kind === "error" && <LoadError issues={state.issues} />}
        {state.kind === "ready" && (
          <>
            {tab === "overview" && <Overview data={state.data} sources={sources} go={go} />}
            {tab === "compare" && (
              <Compare data={state.data} sources={sources} filters={filters} setFilters={setFilters} selectedId={selectedId} setSelectedId={setSelectedId} />
            )}
            {tab === "prefectures" && (
              <Prefectures data={state.data} sources={sources} openComparison={openComparison} selectedCode={prefCode} setSelectedCode={setPrefCode} />
            )}
            {tab === "sources" && <SourcesView data={state.data} sources={sources} />}
          </>
        )}
      </main>
      <footer className="foot wrap">
        <p>公開資料で確認できた費用変化を構造化したデータによる表示です。推計・予算・実績が混在しています。数値は出典の資料で確かめてください。</p>
      </footer>
    </>
  );
}

function LoadError({ issues }: { issues: DataIssue[] }) {
  return (
    <div className="error" role="alert">
      <h2>データを正しく読み込めませんでした</h2>
      <p>次の問題があるため、グラフと数値は表示していません。</p>
      <div className="table-wrap">
        <table>
          <thead><tr><th scope="col">ファイル</th><th scope="col">レコード</th><th scope="col">項目</th><th scope="col">内容</th></tr></thead>
          <tbody>
            {issues.map((x, i) => (
              <tr key={i}><td>{x.file}</td><td>{x.recordId ?? "—"}</td><td>{x.field ?? "—"}</td><td>{x.message}</td></tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
