// 関東（茨城・栃木・群馬・埼玉・千葉・東京・神奈川）の市区町村を1枚の地図にする。
// 元データと加工は build-geo.mjs と同じ（国土数値情報「行政区域データ」を smartnews-smri/japan-topography が簡素化したもの）。
// 使い方: node tools/build-kanto.mjs <フォルダ>（N03-21_NN_210101.json を置く）
// 出力: public/geo/kanto.json（市区町村は政令市を1つにまとめる。東京都の島しょ部は地図の外）
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { feature, merge, mesh } from "topojson-client";
import { geoMercator, geoPath } from "d3-geo";
import { DANTAI } from "../data/tokutei-data.js";

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), "..");
const src = process.argv[2];
if (!src) throw new Error("元データのフォルダを指定してください");
const PREFS = ["08", "09", "10", "11", "12", "13", "14"];
const dantaiBy5 = new Map(DANTAI.map((d) => [d[0].slice(0, 5), d]));
const designated = new Map(DANTAI.filter((d) => d[3] === "指定都市").map((d) => [`${d[1]}:${d[2]}`, d]));
const isTokyoIsland = (code5) => code5 >= "13360" && code5 <= "13421";

const feats = [];
const prefOutlines = [];
for (const nn of PREFS) {
  const file = `N03-21_${nn}_210101.json`;
  const topo = JSON.parse(fs.readFileSync(path.join(src, file), "utf8"));
  const obj = topo.objects[file.replace(/\.json$/, "")];
  const groups = new Map();
  const mainland = [];
  for (const g of obj.geometries) {
    const p = g.properties;
    if (!p.N03_007) continue;
    let d = dantaiBy5.get(p.N03_007);
    const city = p.N03_003 && designated.get(`${Number(nn) - 1}:${p.N03_003}`);
    if (city) d = city;
    if (!d) continue;
    if (!groups.has(d[0])) groups.set(d[0], []);
    groups.get(d[0]).push(g);
    if (!(nn === "13" && isTokyoIsland(d[0].slice(0, 5)))) mainland.push(g);
  }
  for (const [code, geoms] of groups) {
    feats.push({ type: "Feature", properties: { code, pref: nn, island: nn === "13" && isTokyoIsland(code.slice(0, 5)) }, geometry: merge(topo, geoms) });
  }
  // 県境の線（その県の外周）
  prefOutlines.push({ pref: nn, geometry: mesh(topo, { type: "GeometryCollection", geometries: mainland }, (a, b) => a === b) });
}

const W = 900, H = 760;
const main = feats.filter((f) => !f.properties.island);
const proj = geoMercator().fitExtent([[8, 8], [W - 8, H - 8]], { type: "FeatureCollection", features: main });
const p = geoPath(proj).digits(1);
const munis = main
  .map((f) => {
    const c = p.centroid(f);
    return { code: f.properties.code, pref: f.properties.pref, d: p(f), cx: Math.round(c[0]), cy: Math.round(c[1]) };
  })
  .sort((a, b) => a.code.localeCompare(b.code));
const offMap = feats.filter((f) => f.properties.island).map((f) => f.properties.code).sort();
const prefs = prefOutlines.map((o) => ({ pref: o.pref, d: p(o.geometry) }));
const expected = DANTAI.filter((d) => PREFS.includes(String(d[1] + 1).padStart(2, "0")) && d[3] !== "都道府県").map((d) => d[0]);
const have = new Set(feats.map((f) => f.properties.code));
const missing = expected.filter((c) => !have.has(c));
const out = { width: W, height: H, munis, prefs, offMap, missing };
fs.writeFileSync(path.join(root, "public/geo/kanto.json"), JSON.stringify(out));
console.log("kanto.json", munis.length, "団体（地図の外", offMap.length, "）", (JSON.stringify(out).length / 1024).toFixed(0), "KB", "地図にない団体:", missing.join(",") || "なし");
