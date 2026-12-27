/**
 * 既存の screening.json から「暫定版」の日本版グリード指数を再計算して書き戻すスクリプト。
 *
 * 通常は `npm run screen`（日次取得）がセンチメントまで算出しますが、
 * 取得スクリプトを実行せずに画面だけ更新したい場合に使います。
 * 直近30営業日の終値（sparkline）しか無いため、125日モメンタム・52週新高値/新安値・
 * 出来高需給は算出できず、`provisional: true` と coverage（利用可能な重み）が付きます。
 *
 * 使い方: npm run sentiment
 */

import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { computeSentiment } from "./lib/sentiment.mjs";

const ROOT_DIR = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const DATA_PATH = path.join(ROOT_DIR, "public", "data", "screening.json");

/** 指定日から遡って count 営業日分の日付（昇順）。sparkline には日付が無いため補完する。 */
export function businessDaysEndingAt(endDate, count) {
  const out = [];
  let cursor = new Date(`${endDate}T00:00:00Z`);
  if (Number.isNaN(cursor.getTime())) throw new Error(`Invalid market date: ${endDate}`);
  while (out.length < count) {
    const day = cursor.getUTCDay();
    if (day !== 0 && day !== 6) out.push(cursor.toISOString().slice(0, 10));
    cursor = new Date(cursor.getTime() - 86400000);
  }
  return out.reverse();
}

/** sparkline（終値のみ）から、センチメント算出用の系列を作る */
export function seriesFromSparkline(stocks, marketDate) {
  return (stocks ?? [])
    .filter((s) => Array.isArray(s.sparkline) && s.sparkline.length >= 5)
    .map((s) => {
      const closes = s.sparkline
        .map((v) => (v == null ? null : Number(v)))
        .filter((v) => v != null && Number.isFinite(v) && v > 0);
      const dates = businessDaysEndingAt(marketDate, closes.length);
      return {
        code: s.code,
        sector: s.sector,
        rows: dates.map((date, i) => [date, closes[i], null, null, null]),
      };
    });
}

function main() {
  const dataset = JSON.parse(fs.readFileSync(DATA_PATH, "utf8"));
  const series = seriesFromSparkline(dataset.stocks, dataset.marketDate);
  const sentiment = computeSentiment(series, { historyDays: 60, provisional: true });
  if (!sentiment) {
    console.error("センチメントを算出できませんでした（株価系列が不足しています）。");
    process.exitCode = 1;
    return;
  }
  const next = { ...dataset, schemaVersion: Math.max(dataset.schemaVersion ?? 2, 3), sentiment };
  fs.writeFileSync(DATA_PATH, JSON.stringify(next, null, 2), "utf8");
  console.log(
    `暫定センチメント: ${sentiment.score}点（${sentiment.label}）/ 対象 ${sentiment.universeSize} 銘柄 / 利用要素 ${Math.round(
      sentiment.coverage * 100
    )}% を ${path.relative(ROOT_DIR, DATA_PATH)} に保存しました。`
  );
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main();
}
