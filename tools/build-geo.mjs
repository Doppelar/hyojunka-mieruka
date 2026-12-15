// 地図用のSVGパスを作る。
// 元データ: smartnews-smri/japan-topography（国土交通省 国土数値情報「行政区域データ」を加工、簡素化1％）
//   https://github.com/smartnews-smri/japan-topography/tree/main/data/municipality/topojson/s0010
// 使い方: node tools/build-geo.mjs <フォルダ>（N03-21_NN_210101.json と s0001/prefectures.json を置く）
// 出力: public/geo/japan.json（47都道府県）、public/geo/japan-muni.json（全国の市区町村）、public/geo/pref/NN.json（市区町村。政令市は区を合わせて1つ）
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { feature, merge } from "topojson-client";
import { geoMercator, geoPath } from "d3-geo";
import { DANTAI } from "../data/tokutei-data.js";

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), "..");
const src = process.argv[2];
if (!src) throw new Error("元データのフォルダを指定してください");
const readTopo = (f) => JSON.parse(fs.readFileSync(path.join(src, f), "utf8"));
const outDir = path.join(root, "public/geo");
fs.mkdirSync(path.join(outDir, "pref"), { recursive: true });

const PREF_NAMES = [...new Set(DANTAI.filter((d) => d[3] === "都道府県").map((d) => d[2]))];
const prefCode = (name) => String(PREF_NAMES.indexOf(name) + 1).padStart(2, "0");
const pathOf = (projection) => geoPath(projection).digits(1);

// ---- 全国（沖縄は左上に別枠） ----
{
  const W = 800, H = 820;
  const topo = JSON.parse(fs.readFileSync(path.join(src, "s0001", "prefectures.json"), "utf8")); // 全国は簡素化0.1％
  const fc = feature(topo, topo.objects.prefectures);
  // 本土の範囲（小笠原・沖縄を除く経緯度の枠）で合わせる
  const frame = { type: "Feature", geometry: { type: "Polygon", coordinates: [[[128.6, 30.9], [128.6, 45.6], [146.0, 45.6], [146.0, 30.9], [128.6, 30.9]]] } };
  const main = geoMercator().fitExtent([[10, 10], [W - 10, H - 10]], frame);
  const scale = main.scale();
  // 沖縄（那覇付近）を左上の枠に置く
  const ok = geoMercator().scale(scale).center([127.0, 26.0]).translate([150, 150]);
  const prefs = fc.features.map((f) => {
    const name = f.properties.N03_001;
    const code = prefCode(name);
    const proj = code === "47" ? ok : main;
    const c = pathOf(proj).centroid(f);
    return { code, name, d: pathOf(proj)(f), cx: Math.round(c[0]), cy: Math.round(c[1]) };
  });
  if (prefs.length !== 47 || prefs.some((p) => p.code === "00")) throw new Error("都道府県の対応が取れません");
  prefs.sort((a, b) => a.code.localeCompare(b.code));
  const out = { width: W, height: H, inset: { x: 20, y: 20, w: 260, h: 230, label: "沖縄県" }, prefs };
  fs.writeFileSync(path.join(outDir, "japan.json"), JSON.stringify(out));
  console.log("japan.json", (JSON.stringify(out).length / 1024).toFixed(0), "KB");

  // 全国の市区町村（政令市は1つ。簡素化0.1％）。都道府県の地図と同じ投影
  const mt = JSON.parse(fs.readFileSync(path.join(src, "s0001", "N03-21_210101_designated_city.json"), "utf8"));
  const mfc = feature(mt, mt.objects["N03-21_210101"]);
  const by5 = new Map(DANTAI.map((d) => [d[0].slice(0, 5), d[0]]));
  const munis = [];
  const unmatched = [];
  for (const f of mfc.features) {
    const c5 = f.properties.N03_007;
    const code = c5 && by5.get(c5);
    if (!code) { unmatched.push(f.properties.N03_004 ?? f.properties.N03_003 ?? "所属未定地"); continue; }
    const proj = code.startsWith("47") ? ok : main;
    const d = pathOf(proj)(f);
    const c = pathOf(proj).centroid(f);
    if (d) munis.push({ code, d, cx: Math.round(c[0]), cy: Math.round(c[1]) });
  }
  munis.sort((a, b) => a.code.localeCompare(b.code));
  const mout = { width: W, height: H, inset: out.inset, munis };
  fs.writeFileSync(path.join(outDir, "japan-muni.json"), JSON.stringify(mout));
  console.log("japan-muni.json", munis.length, "団体", (JSON.stringify(mout).length / 1024).toFixed(0), "KB", "対応なし:", unmatched.join("、"));
}

// ---- 都道府県ごとの市区町村 ----
const dantaiBy5 = new Map(DANTAI.map((d) => [d[0].slice(0, 5), d]));
const designated = new Map(DANTAI.filter((d) => d[3] === "指定都市").map((d) => [`${d[1]}:${d[2]}`, d]));
// 東京都の島しょ部は本土の地図が小さくなりすぎるため、地図の枠の計算から外し、別に一覧で示す
const isTokyoIsland = (code5) => code5 >= "13360" && code5 <= "13421";

let totalMissing = [];
for (let i = 1; i <= 47; i++) {
  const nn = String(i).padStart(2, "0");
  const file = `N03-21_${nn}_210101.json`;
  const topo = readTopo(file);
  const obj = topo.objects[file.replace(/\.json$/, "")];
  const groups = new Map(); // 6桁コード -> geometries
  const skipped = [];
  for (const g of obj.geometries) {
    const p = g.properties;
    if (!p.N03_007) { skipped.push(p.N03_004 ?? "所属未定地"); continue; }
    let d = dantaiBy5.get(p.N03_007);
    const city = p.N03_003 && designated.get(`${i - 1}:${p.N03_003}`);
    if (city) d = city;
    if (!d) { skipped.push(`${p.N03_004}(${p.N03_007})`); continue; }
    if (!groups.has(d[0])) groups.set(d[0], []);
    groups.get(d[0]).push(g);
  }
  const feats = [...groups].map(([code, geoms]) => ({
    type: "Feature",
    properties: { code, island: nn === "13" && isTokyoIsland(code.slice(0, 5)) },
    geometry: merge(topo, geoms),
  }));
  const W = 640, H = 560;
  const fitTo = { type: "FeatureCollection", features: feats.filter((f) => !f.properties.island) };
  const proj = geoMercator().fitExtent([[8, 8], [W - 8, H - 8]], fitTo);
  const munis = feats
    .filter((f) => !f.properties.island)
    .map((f) => {
      const c = pathOf(proj).centroid(f);
      return { code: f.properties.code, d: pathOf(proj)(f), cx: Math.round(c[0]), cy: Math.round(c[1]) };
    })
    .sort((a, b) => a.code.localeCompare(b.code));
  const offMap = feats.filter((f) => f.properties.island).map((f) => f.properties.code).sort();
  // コード表の団体で地図にないもの
  const expected = DANTAI.filter((d) => d[1] === i - 1 && d[3] !== "都道府県").map((d) => d[0]);
  const missing = expected.filter((c) => !groups.has(c));
  totalMissing.push(...missing.map((c) => `${nn}:${c}`));
  const out = { width: W, height: H, munis, offMap, missing };
  fs.writeFileSync(path.join(outDir, "pref", `${nn}.json`), JSON.stringify(out));
  if (skipped.length) console.log(nn, "地図のみの区域（対応なし）:", skipped.join("、"));
}
console.log("コード表にあって地図にない団体:", totalMissing.length ? totalMissing.join(", ") : "なし");
