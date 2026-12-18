import { useEffect, useMemo, useState } from "react";
import type { AppData, DataIssue } from "./types";
import { validateApi } from "./validate";
import { EMPTY_FILTERS, isCounterfactual, type Filters } from "./filter";
import type { SourceMap } from "./components";
import { Overview } from "./views/Overview";
import { Compare } from "./views/Compare";
import { Prefectures } from "./views/Prefectures";
import { SourcesView } from "./views/SourcesView";
import { Years } from "./views/Years";
import { Survey } from "./views/Survey";
import { Kanto } from "./views/Kanto";
import { Status } from "./views/Status";
import { buildChange } from "./change";
import { MapPatterns } from "./maps";

const TABS = [
  { id: "overview", label: "全国の概況" },
  { id: "kanto", label: "関東：市町村の増減" },
  { id: "compare", label: "自治体・業務の比較" },
  { id: "prefectures", label: "増減の全国地図" },
  { id: "years", label: "年度別の集計" },
  { id: "survey", label: "県別・市町村（年度別）" },
  { id: "status", label: "自治体の移行状況" },
  { id: "sources", label: "出典とデータ" },
] as const;
type TabId = (typeof TABS)[number]["id"];
// 以前の「#gunma」へのリンクも県別の画面で開く
const tabFromHash = (): TabId => {
  const h = location.hash.slice(1) === "gunma" ? "survey" : location.hash.slice(1);
  return TABS.find((t) => t.id === h)?.id ?? "overview";
};

type LoadState =
  | { kind: "loading" }
  | { kind: "error"; issues: DataIssue[] }
  | { kind: "ready"; data: AppData };

const API = "/api/dataset";

async function loadDataset(): Promise<LoadState> {
  let res: Response;
  try {
    res = await fetch(API);
  } catch {
    return { kind: "error", issues: [{ file: API, recordId: null, field: null, message: "サーバーに接続できません" }] };
  }
  let body: unknown;
  try {
    body = await res.json();
  } catch {
    return { kind: "error", issues: [{ file: API, recordId: null, field: null, message: `JSONとして読めません（HTTP ${res.status}）` }] };
  }
  const { data, issues } = validateApi(body);
  if (!res.ok && issues.length === 0) issues.push({ file: API, recordId: null, field: null, message: `HTTP ${res.status}` });
  return data && res.ok ? { kind: "ready", data } : { kind: "error", issues };
}

export default function App() {
  const [state, setState] = useState<LoadState>({ kind: "loading" });
  const [tab, setTab] = useState<TabId>(tabFromHash);
  const [filters, setFilters] = useState<Filters>(EMPTY_FILTERS);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [prefCode, setPrefCode] = useState<string | null>(null);
  // 年度別の集計と群馬県の地図で共有する「選んだ年度」（null は全年度）
  const [year, setYear] = useState<number | null>(null);
  const [surveyPref, setSurveyPref] = useState<string | null>(null);

  useEffect(() => {
    loadDataset().then(setState);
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

  const change = useMemo(() => (state.kind === "ready" ? buildChange(state.data) : null), [state]);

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
      <MapPatterns />
      <header className="top">
        <div className="wrap">
          <h1>自治体システム標準化 費用の見える化</h1>
          <p className="asof">データ基準日 2026年12月16日 ／ データベース（Neon）に入れた47都道府県・1,741市区町村・20件の比較事例（全国全市区町村の決算の網羅ではありません）</p>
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
              <Prefectures data={state.data} sources={sources} change={change!} openComparison={openComparison} selectedCode={prefCode} setSelectedCode={setPrefCode} />
            )}
            {tab === "years" && <Years data={state.data} openComparison={openComparison} year={year} setYear={setYear} openSurvey={(p) => { setSurveyPref(p); go("survey"); }} />}
            {tab === "kanto" && <Kanto data={state.data} openSurvey={(p) => { setSurveyPref(p); go("survey"); }} />}
            {tab === "survey" && <Survey data={state.data} pref={surveyPref} setPref={setSurveyPref} year={year} setYear={setYear} />}
            {tab === "status" && <Status data={state.data} />}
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
