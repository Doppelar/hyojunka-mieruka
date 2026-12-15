// 画面で使う増減の判定（AppData から根拠を集めて区分する）
import type { AppData } from "./types";
import { MUNICIPALITY_LINKS } from "./fiscal";
import {
  evidenceFromComparisons, evidenceFromFinance, evidenceFromSummaries, statusByMunicipality, statusByPref,
  type ChangeStatus, type Evidence,
} from "./direction";

export interface ChangeData {
  evidence: Evidence[];
  byPref: Map<string, ChangeStatus>;
  byMunicipality: Map<string, ChangeStatus>;
}

export function buildChange(data: AppData): ChangeData {
  const fm = new Map(data.finance.municipalities.map((m) => [m.municipality_code, m]));
  const evidence = [
    ...evidenceFromComparisons(data.comparisons, MUNICIPALITY_LINKS),
    ...evidenceFromSummaries(data.directionEvidence),
    ...evidenceFromFinance(
      data.finance.rows,
      data.finance.series,
      (code) => fm.get(code)?.pref_code ?? code.slice(0, 2),
      (code) => fm.get(code)?.name ?? code,
    ),
  ];
  return {
    evidence,
    byPref: statusByPref(evidence, data.prefectures.map((p) => p.code)),
    byMunicipality: statusByMunicipality(evidence),
  };
}
