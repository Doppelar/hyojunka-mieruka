// 公開Excel（デジタル庁「特定移行支援システム一覧」・総務省「全国地方公共団体コード」）から
// data/tokutei-data.js を作る。
// 使い方: npm i --no-save xlsx && node tools/build-data.cjs
const fs = require("fs");
const path = require("path");
const X = require("xlsx");

const root = path.join(__dirname, "..");
const rows = (file, sheet) =>
  X.utils.sheet_to_json(X.readFile(path.join(root, "data/raw", file)).Sheets[sheet], { header: 1 });

// 北方領土の6村はコード表にあるが、標準化の対象団体（1,788）には入らない
const NORTHERN = new Set(["016951", "016969", "016977", "016985", "016993", "017001"]);

const codes = rows("dantai_codes_R6.xlsx", "R6.1.1現在の団体")
  .slice(1)
  .filter((r) => r[0] && !NORTHERN.has(String(r[0])));

const tk = rows("tokutei_202603.xlsx", "結果一覧");
const header = tk[2];
const GYOMU = header.slice(3).map((h) => String(h).replace(/^\d+．/, ""));
const special = new Map();
for (const r of tk.slice(3)) {
  if (!r[0]) continue;
  const flags = GYOMU.map((_, i) => (r[3 + i] === "●" ? 1 : 0));
  special.set(String(r[0]), { kind: r[2], flags });
}

const kindOf = (name) => {
  if (!name) return "都道府県";
  if (/区$/.test(name)) return "特別区";
  if (/市$/.test(name)) return "市";
  if (/町$/.test(name)) return "町";
  if (/村$/.test(name)) return "村";
  return "その他";
};

const PREFS = [];
const list = codes.map((r) => {
  const code = String(r[0]);
  const pref = r[1];
  if (!PREFS.includes(pref)) PREFS.push(pref);
  const s = special.get(code);
  const kind = s ? s.kind : kindOf(r[2]);
  // [コード, 都道府県番号, 名前, 区分, 特定移行支援の業務ビット列]
  return [code, PREFS.indexOf(pref), r[2] || pref, kind, s ? s.flags.join("") : ""];
});

const missing = [...special.keys()].filter((c) => !list.some((m) => m[0] === c));
if (missing.length) throw new Error("コード表にない団体: " + missing.join(","));
if (list.length !== 1788) throw new Error("団体数が1,788ではありません: " + list.length);

const out =
  "// tools/build-data.cjs で生成。手で編集しないこと。\n" +
  "// 出典: デジタル庁「特定移行支援システム一覧（令和8年3月末時点）」、総務省「全国地方公共団体コード（令和6年1月1日現在）」\n" +
  "export const GYOMU = " + JSON.stringify(GYOMU) + ";\n" +
  "export const PREFS = " + JSON.stringify(PREFS) + ";\n" +
  "export const DANTAI = " + JSON.stringify(list) + ";\n";
fs.writeFileSync(path.join(root, "data/tokutei-data.js"), out);
console.log("団体", list.length, "特定移行支援あり", special.size, "業務", GYOMU.length);
