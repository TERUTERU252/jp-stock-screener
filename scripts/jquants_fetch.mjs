/**
 * Node.js 標準 fetch を使った J-Quants API v2 日次スクリーニング更新スクリプト
 * `npm.cmd run screen` で実行できます。
 * オプション: `--limit=300` で先頭300銘柄のみ高速取得することも可能です。
 */

import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { computeSentiment } from "./lib/sentiment.mjs";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT_DIR = path.resolve(__dirname, "..");
const BASE_URL = "https://api.jquants.com/v2";

function loadEnvFile(filePath) {
  if (!fs.existsSync(filePath)) return;
  const lines = fs.readFileSync(filePath, "utf8").split(/\r?\n/);
  for (const line of lines) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith("#")) continue;
    const eqIdx = trimmed.indexOf("=");
    if (eqIdx === -1) continue;
    const key = trimmed.slice(0, eqIdx).trim();
    const val = trimmed.slice(eqIdx + 1).trim().replace(/^["']|["']$/g, "");
    if (!process.env[key]) process.env[key] = val;
  }
}

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function fetchPaginated(endpoint, apiKey, params, retries = 3) {
  const items = [];
  let paginationKey = null;
  do {
    const url = new URL(`${BASE_URL}${endpoint}`);
    for (const [k, v] of Object.entries(params)) {
      if (v !== undefined && v !== null) url.searchParams.set(k, String(v));
    }
    if (paginationKey) url.searchParams.set("pagination_key", paginationKey);

    let res;
    for (let attempt = 0; attempt <= retries; attempt++) {
      res = await fetch(url, {
        headers: { "x-api-key": apiKey },
      });
      if (res.status === 429 && attempt < retries) {
        await sleep(12000 * (attempt + 1));
        continue;
      }
      break;
    }

    if (!res.ok) {
      const body = await res.text();
      throw new Error(`J-Quants API v2 Error (${endpoint}): ${res.status} ${body}`);
    }
    const payload = await res.json();
    const list = payload.data || [];
    if (Array.isArray(list)) items.push(...list);
    paginationKey = payload.pagination_key || null;
  } while (paginationKey);
  return items;
}

function latestNonEmpty(statements, field) {
  for (let i = statements.length - 1; i >= 0; i--) {
    const v = Number(statements[i]?.[field]);
    if (Number.isFinite(v) && v > 0) return v;
  }
  return 0;
}

function calcYoYGrowth(statements, field) {
  if (statements.length < 2) return 0;
  const latest = statements[statements.length - 1];
  const latestVal = Number(latest?.[field]);
  if (!Number.isFinite(latestVal) || latestVal === 0) return 0;

  for (let i = statements.length - 2; i >= 0; i--) {
    const prev = statements[i];
    if (prev.CurPerType === latest.CurPerType && prev.CurFYEn !== latest.CurFYEn) {
      const prevVal = Number(prev?.[field]);
      if (Number.isFinite(prevVal) && prevVal > 0) {
        return Math.round(((latestVal - prevVal) / Math.abs(prevVal)) * 1000) / 10;
      }
    }
  }
  return 0;
}

function calcNonCutYears(statements) {
  const fyDivs = statements
    .filter((s) => s.CurPerType === "FY" && Number(s.DivAnn) > 0)
    .map((s) => ({ fy: s.CurFYEn || s.DiscDate, div: Number(s.DivAnn) }));
  if (fyDivs.length < 2) return fyDivs.length;
  let streak = 1;
  for (let i = fyDivs.length - 1; i > 0; i--) {
    if (fyDivs[i].div >= fyDivs[i - 1].div) streak += 1;
    else break;
  }
  return streak;
}

async function processStock(info, apiKey, fromDate, toDate) {
  const quotes = await fetchPaginated("/equities/bars/daily", apiKey, {
    code: info.Code,
    from: fromDate,
    to: toDate,
  });
  if (quotes.length < 25) return null;
  quotes.sort((a, b) => a.Date.localeCompare(b.Date));

  const latest = quotes[quotes.length - 1];
  const prev = quotes[quotes.length - 2];
  const close = Number(latest.AdjC ?? latest.C);
  const prevClose = Number(prev.AdjC ?? prev.C);
  if (!close || !prevClose) return null;

  const high52w = Math.max(...quotes.map((q) => Number(q.AdjH ?? q.H) || 0));
  const distFromHigh = ((close - high52w) / high52w) * 100;
  const volToday = Number(latest.AdjVo ?? latest.Vo) || 0;
  const vol20Slice = quotes.slice(-21, -1);
  const vol20Avg =
    vol20Slice.reduce((sum, q) => sum + (Number(q.AdjVo ?? q.Vo) || 0), 0) /
    Math.max(vol20Slice.length, 1);

  const boxSlice = quotes.slice(-60, -5);
  const boxHigh = Math.max(...boxSlice.map((q) => Number(q.AdjH ?? q.H) || 0));
  const boxLow = Math.min(
    ...boxSlice.map((q) => Number(q.AdjL ?? q.L) || Infinity).filter((v) => v > 0)
  );
  const consolidationRangePct =
    boxLow > 0 && Number.isFinite(boxLow) ? ((boxHigh - boxLow) / boxLow) * 100 : 0;

  const statements = await fetchPaginated("/fins/summary", apiKey, {
    code: info.Code,
  });
  statements.sort((a, b) => (a.DiscDate || "").localeCompare(b.DiscDate || ""));
  const st = statements[statements.length - 1] || {};

  const forecastDiv =
    latestNonEmpty(statements, "FDivAnn") || latestNonEmpty(statements, "DivAnn");
  const forecastEps =
    latestNonEmpty(statements, "FEPS") || latestNonEmpty(statements, "EPS");
  const bps = latestNonEmpty(statements, "BPS");
  const equityRatioRaw = Number(st.EqAR || 0);
  const shares = latestNonEmpty(statements, "ShOutFY");
  const sales = Number(st.Sales || 0);
  const op = Number(st.OP || 0);
  const turnoverYen = Number(latest.Va) || close * volToday;
  const mktCapMillion = Number(latest.MktCap) || 0;

  return {
    latestDate: latest.Date,
    series: {
      code: String(info.Code).slice(0, 4),
      sector: info.S33Nm || "",
      rows: quotes.map((q) => [
        q.Date,
        Number(q.AdjC ?? q.C),
        Number(q.AdjH ?? q.H),
        Number(q.AdjL ?? q.L),
        Number(q.AdjVo ?? q.Vo),
      ]),
    },
    item: {
      code: String(info.Code).slice(0, 4),
      jquantsCode: String(info.Code),
      name: info.CoName || "",
      market: info.MktNm || "",
      sector: info.S33Nm || "",
      price: Math.round(close * 10) / 10,
      changePct: Math.round(((close - prevClose) / prevClose) * 10000) / 100,
      marketCapOku:
        mktCapMillion > 0
          ? Math.round(mktCapMillion / 10) / 10
          : shares
            ? Math.round((close * shares) / 1e7) / 10
            : 0,
      turnoverOku: Math.round(turnoverYen / 1e6) / 100,
      high52w: Math.round(high52w * 10) / 10,
      distanceFromHighPct: Math.round(distFromHigh * 100) / 100,
      is52wHighBreak: distFromHigh >= -1.5,
      volumeRatio20d: vol20Avg > 0 ? Math.round((volToday / vol20Avg) * 100) / 100 : 1,
      consolidationRangePct: Math.round(consolidationRangePct * 10) / 10,
      breakoutCount: consolidationRangePct <= 22 ? 1 : 2,
      dividendYieldPct:
        forecastDiv && close ? Math.round((forecastDiv / close) * 10000) / 100 : 0,
      payoutRatioPct:
        forecastDiv && forecastEps > 0 ? Math.round((forecastDiv / forecastEps) * 1000) / 10 : 0,
      equityRatioPct:
        equityRatioRaw <= 1
          ? Math.round(equityRatioRaw * 1000) / 10
          : Math.round(equityRatioRaw * 10) / 10,
      consecutiveNonCutYears: calcNonCutYears(statements),
      per: forecastEps > 0 ? Math.round((close / forecastEps) * 10) / 10 : null,
      pbr: bps > 0 ? Math.round((close / bps) * 100) / 100 : null,
      roePct: forecastEps > 0 && bps > 0 ? Math.round((forecastEps / bps) * 1000) / 10 : null,
      opMarginPct: sales > 0 ? Math.round((op / sales) * 1000) / 10 : 0,
      salesGrowthPct: calcYoYGrowth(statements, "Sales"),
      opProfitGrowthPct: calcYoYGrowth(statements, "OP"),
      bigChangeNote: "",
      sparkline: quotes.slice(-30).map((q) => Math.round(Number(q.AdjC ?? q.C) * 10) / 10),
    },
  };
}

async function main() {
  loadEnvFile(path.join(ROOT_DIR, ".env.local"));
  loadEnvFile(path.join(ROOT_DIR, ".env"));

  const apiKey = (process.env.JQUANTS_API_KEY || "").trim();
  if (!apiKey || apiKey === "your_jquants_api_key") {
    throw new Error(
      "JQUANTS_API_KEY が未設定です。.env.local に J-Quants ダッシュボードで発行した API キーを設定してください。"
    );
  }

  const limitArg = process.argv.find((a) => a.startsWith("--limit="));
  const limit = limitArg ? Number(limitArg.split("=")[1]) : 0;
  const delayArg = process.argv.find((a) => a.startsWith("--delay="));
  const delayMs = delayArg ? Number(delayArg.split("=")[1]) : 6500;

  console.log("1/3 上場銘柄一覧 (/v2/equities/master) を取得中...");
  const master = await fetchPaginated("/equities/master", apiKey, {});
  let targets = master.filter((item) =>
    ["プライム", "スタンダード", "グロース"].includes(item.MktNm)
  );
  // 大型・中型・流動性の高い銘柄を優先順に並べる
  const scalePriority = {
    "TOPIX Core30": 1,
    "TOPIX Large70": 2,
    "TOPIX Mid400": 3,
    "TOPIX Small 1": 4,
    "TOPIX Small 2": 5,
  };
  targets.sort(
    (a, b) => (scalePriority[a.ScaleCat] || 9) - (scalePriority[b.ScaleCat] || 9)
  );
  if (limit > 0) {
    targets = targets.slice(0, limit);
  }

  // サブスクリプションの最新基準日を master から自動取得（Freeプランの12週遅延にも対応）
  const toDate = master[0]?.Date || new Date().toISOString().slice(0, 10);
  const toObj = new Date(`${toDate}T00:00:00Z`);
  const fromDate = new Date(toObj.getTime() - 365 * 24 * 60 * 60 * 1000)
    .toISOString()
    .slice(0, 10);

  console.log(`2/3 株価・財務データを取得中 (対象: ${targets.length} 銘柄, 期間: ${fromDate} ~ ${toDate})...`);
  const stocks = [];
  const series = [];
  let latestMarketDate = toDate;
  const CONCURRENCY = 1;
  let index = 0;

  async function worker() {
    while (index < targets.length) {
      const current = index++;
      const info = targets[current];
      if ((current + 1) % 25 === 0 || current + 1 === targets.length) {
        console.log(`  進捗: ${current + 1} / ${targets.length} 銘柄 (有効: ${stocks.length} 件)`);
      }
      try {
        const res = await processStock(info, apiKey, fromDate, toDate);
        if (res) {
          stocks.push(res.item);
          series.push(res.series);
          if (res.latestDate > latestMarketDate) latestMarketDate = res.latestDate;
        }
      } catch (err) {
        if (current < 5) {
          console.warn(`  警告 (${info.Code}): ${err.message}`);
        }
      }
      await sleep(delayMs);
    }
  }

  await Promise.all(Array.from({ length: CONCURRENCY }, () => worker()));

  stocks.sort((a, b) => a.code.localeCompare(b.code));

  const outPath = path.join(ROOT_DIR, "public", "data", "screening.json");
  fs.mkdirSync(path.dirname(outPath), { recursive: true });
  fs.writeFileSync(
    outPath,
    JSON.stringify(
      {
        schemaVersion: 3,
        updatedAt: new Date().toISOString(),
        marketDate: latestMarketDate,
        source: "jquants",
        totalCount: stocks.length,
        sentiment: series.length ? computeSentiment(series, { historyDays: 60 }) : null,
        stocks,
      },
      null,
      2
    ),
    "utf8"
  );
  console.log(`3/3 完了: ${stocks.length} 銘柄を ${outPath} に出力しました。`);
}

main().catch((err) => {
  console.error(err.message || err);
  process.exit(1);
});
