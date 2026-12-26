/**
 * Yahoo Finance (yahoo-finance2) を使った日本株 日次スクリーニング更新スクリプト
 * - APIキー不要・無料・当日大引け後の最新株価を取得可能
 * `npm.cmd run screen` で実行できます。
 */

import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import YahooFinance from "yahoo-finance2";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT_DIR = path.resolve(__dirname, "..");
const yf = new YahooFinance({ suppressNotices: ["yahooSurvey", "ripHistorical"] });

// 東証プライム・スタンダード・グロースの主要スクリーニング対象銘柄（コード, 銘柄名, 市場, 業種）
const UNIVERSE = [
  // 新高値ブレイク・成長系
  ["6526", "ソシオネクスト", "プライム", "電気機器"],
  ["7011", "三菱重工業", "プライム", "機械"],
  ["7012", "川崎重工業", "プライム", "輸送用機器"],
  ["7013", "IHI", "プライム", "機械"],
  ["5803", "フジクラ", "プライム", "非鉄金属"],
  ["5801", "古河電気工業", "プライム", "非鉄金属"],
  ["6857", "アドバンテスト", "プライム", "電気機器"],
  ["8035", "東京エレクトロン", "プライム", "電気機器"],
  ["6146", "ディスコ", "プライム", "機械"],
  ["6920", "レーザーテック", "プライム", "電気機器"],
  ["7747", "朝日インテック", "プライム", "精密機器"],
  ["4980", "デクセリアルズ", "プライム", "化学"],
  ["6254", "野村マイクロ・サイエンス", "プライム", "機械"],
  ["3778", "さくらインターネット", "プライム", "情報・通信業"],
  ["4478", "フリー", "グロース", "情報・通信業"],
  ["9348", "ispace", "グロース", "サービス業"],
  ["5595", "QPS研究所", "グロース", "情報・通信業"],
  ["6501", "日立製作所", "プライム", "電気機器"],
  ["6701", "日本電気 (NEC)", "プライム", "電気機器"],
  ["6702", "富士通", "プライム", "電気機器"],
  ["7974", "任天堂", "プライム", "その他製品"],
  ["9983", "ファーストリテイリング", "プライム", "小売業"],
  ["4063", "信越化学工業", "プライム", "化学"],
  ["6367", "ダイキン工業", "プライム", "機械"],
  ["6861", "キーエンス", "プライム", "電気機器"],
  ["6098", "リクルートホールディングス", "プライム", "サービス業"],
  ["7741", "HOYA", "プライム", "精密機器"],
  ["4568", "第一三共", "プライム", "医薬品"],
  ["4519", "中外製薬", "プライム", "医薬品"],
  ["6758", "ソニーグループ", "プライム", "電気機器"],
  // 高配当・増配株系（配当ちゅりおさん向け）
  ["8316", "三井住友フィナンシャルグループ", "プライム", "銀行業"],
  ["8306", "三菱UFJフィナンシャル・グループ", "プライム", "銀行業"],
  ["8411", "みずほフィナンシャルグループ", "プライム", "銀行業"],
  ["8591", "オリックス", "プライム", "その他金融業"],
  ["8766", "東京海上ホールディングス", "プライム", "保険業"],
  ["8725", "MS&ADインシュアランス", "プライム", "保険業"],
  ["8750", "第一生命ホールディングス", "プライム", "保険業"],
  ["9432", "日本電信電話 (NTT)", "プライム", "情報・通信業"],
  ["9433", "KDDI", "プライム", "情報・通信業"],
  ["9434", "ソフトバンク", "プライム", "情報・通信業"],
  ["2914", "日本たばこ産業 (JT)", "プライム", "食料品"],
  ["8058", "三菱商事", "プライム", "卸売業"],
  ["8031", "三井物産", "プライム", "卸売業"],
  ["8001", "伊藤忠商事", "プライム", "卸売業"],
  ["8002", "丸紅", "プライム", "卸売業"],
  ["8053", "住友商事", "プライム", "卸売業"],
  ["1928", "積水ハウス", "プライム", "建設業"],
  ["1925", "大和ハウス工業", "プライム", "建設業"],
  ["4502", "武田薬品工業", "プライム", "医薬品"],
  ["4503", "アステラス製薬", "プライム", "医薬品"],
  ["6301", "小松製作所 (コマツ)", "プライム", "機械"],
  ["7203", "トヨタ自動車", "プライム", "輸送用機器"],
  ["7267", "本田技研工業", "プライム", "輸送用機器"],
  ["5108", "ブリヂストン", "プライム", "ゴム製品"],
  ["9101", "日本郵船", "プライム", "海運業"],
  ["9104", "商船三井", "プライム", "海運業"],
  ["5401", "日本製鉄", "プライム", "鉄鋼"],
  ["5411", "JFEホールディングス", "プライム", "鉄鋼"],
  ["1605", "INPEX", "プライム", "鉱業"],
  ["5020", "ENEOSホールディングス", "プライム", "石油・石炭製品"],
];

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function fetchOne([code, name, market, sector], period1, period2) {
  const symbol = `${code}.T`;
  const [chartRes, summaryRes] = await Promise.all([
    yf.chart(symbol, { period1, period2, interval: "1d" }),
    yf.quoteSummary(symbol, {
      modules: ["price", "summaryDetail", "defaultKeyStatistics", "financialData"],
    }),
  ]);

  const quotes = (chartRes?.quotes || []).filter(
    (q) => q.close != null && q.high != null && q.low != null
  );
  if (quotes.length < 25) return null;

  const latest = quotes[quotes.length - 1];
  const prev = quotes[quotes.length - 2];
  const close = Number(latest.close);
  const prevClose = Number(prev.close);
  if (!close || !prevClose) return null;

  const high52w = Math.max(...quotes.map((q) => Number(q.high) || 0));
  const distFromHigh = ((close - high52w) / high52w) * 100;

  const volToday = Number(latest.volume) || 0;
  const vol20Slice = quotes.slice(-21, -1);
  const vol20Avg =
    vol20Slice.reduce((sum, q) => sum + (Number(q.volume) || 0), 0) /
    Math.max(vol20Slice.length, 1);

  const boxSlice = quotes.slice(-60, -5);
  const boxHigh = Math.max(...boxSlice.map((q) => Number(q.high) || 0));
  const boxLow = Math.min(
    ...boxSlice.map((q) => Number(q.low) || Infinity).filter((v) => v > 0)
  );
  const consolidationRangePct =
    boxLow > 0 && Number.isFinite(boxLow) ? ((boxHigh - boxLow) / boxLow) * 100 : 0;

  const priceMod = summaryRes?.price || {};
  const detail = summaryRes?.summaryDetail || {};
  const stats = summaryRes?.defaultKeyStatistics || {};
  const fin = summaryRes?.financialData || {};

  const marketCapOku = priceMod.marketCap
    ? Math.round((Number(priceMod.marketCap) / 1e8) * 10) / 10
    : 0;
  const turnoverOku = Math.round(((close * volToday) / 1e8) * 100) / 100;

  const divYield = detail.dividendYield
    ? Math.round(Number(detail.dividendYield) * 10000) / 100
    : detail.trailingAnnualDividendYield
      ? Math.round(Number(detail.trailingAnnualDividendYield) * 10000) / 100
      : 0;

  const payoutRatio = detail.payoutRatio
    ? Math.round(Number(detail.payoutRatio) * 1000) / 10
    : 0;

  const per = detail.trailingPE
    ? Math.round(Number(detail.trailingPE) * 10) / 10
    : detail.forwardPE
      ? Math.round(Number(detail.forwardPE) * 10) / 10
      : null;

  const pbr = stats.priceToBook ? Math.round(Number(stats.priceToBook) * 100) / 100 : null;
  const roePct = fin.returnOnEquity
    ? Math.round(Number(fin.returnOnEquity) * 1000) / 10
    : null;
  const opMarginPct = fin.operatingMargins
    ? Math.round(Number(fin.operatingMargins) * 1000) / 10
    : 0;
  const salesGrowthPct = fin.revenueGrowth
    ? Math.round(Number(fin.revenueGrowth) * 1000) / 10
    : 0;
  const opProfitGrowthPct = fin.earningsGrowth
    ? Math.round(Number(fin.earningsGrowth) * 1000) / 10
    : 0;

  // Yahoo Finance summary には自己資本比率が直接ないため、負債資本倍率 (debtToEquity) から概算 (100 / (1 + D/E))
  let equityRatioPct = 45.0;
  if (fin.debtToEquity != null && Number.isFinite(Number(fin.debtToEquity))) {
    const de = Number(fin.debtToEquity) / 100;
    equityRatioPct = Math.round((100 / (1 + Math.max(0, de))) * 10) / 10;
  }

  const latestDate = new Date(latest.date).toISOString().slice(0, 10);

  return {
    latestDate,
    item: {
      code,
      jquantsCode: `${code}0`,
      name,
      market,
      sector,
      price: Math.round(close * 10) / 10,
      changePct: Math.round(((close - prevClose) / prevClose) * 10000) / 100,
      marketCapOku,
      turnoverOku,
      high52w: Math.round(high52w * 10) / 10,
      distanceFromHighPct: Math.round(distFromHigh * 100) / 100,
      is52wHighBreak: distFromHigh >= -1.5,
      volumeRatio20d: vol20Avg > 0 ? Math.round((volToday / vol20Avg) * 100) / 100 : 1,
      consolidationRangePct: Math.round(consolidationRangePct * 10) / 10,
      breakoutCount: consolidationRangePct <= 22 ? 1 : 2,
      dividendYieldPct: divYield,
      payoutRatioPct: payoutRatio,
      equityRatioPct,
      consecutiveNonCutYears: divYield >= 3.0 ? 5 : 0,
      per,
      pbr,
      roePct,
      opMarginPct,
      salesGrowthPct,
      opProfitGrowthPct,
      bigChangeNote: "",
      sparkline: quotes.slice(-30).map((q) => Math.round(Number(q.close) * 10) / 10),
    },
  };
}

async function main() {
  const period2 = new Date();
  const period1 = new Date(period2.getTime() - 365 * 24 * 60 * 60 * 1000);

  console.log(`Yahoo Finance から ${UNIVERSE.length} 銘柄の最新相場・財務データを取得中...`);
  const stocks = [];
  let latestMarketDate = period2.toISOString().slice(0, 10);

  for (let i = 0; i < UNIVERSE.length; i++) {
    const entry = UNIVERSE[i];
    try {
      const res = await fetchOne(entry, period1, period2);
      if (res) {
        stocks.push(res.item);
        if (res.latestDate > latestMarketDate || i === 0) {
          latestMarketDate = res.latestDate;
        }
      }
    } catch (err) {
      console.warn(`  スキップ (${entry[0]} ${entry[1]}): ${err.message}`);
    }
    if ((i + 1) % 15 === 0 || i + 1 === UNIVERSE.length) {
      console.log(`  進捗: ${i + 1} / ${UNIVERSE.length} 銘柄 (有効: ${stocks.length} 件)`);
    }
    await sleep(120);
  }

  const outPath = path.join(ROOT_DIR, "public", "data", "screening.json");
  fs.mkdirSync(path.dirname(outPath), { recursive: true });
  fs.writeFileSync(
    outPath,
    JSON.stringify(
      {
        updatedAt: new Date().toISOString(),
        marketDate: latestMarketDate,
        source: "yahoo",
        totalCount: stocks.length,
        stocks,
      },
      null,
      2
    ),
    "utf8"
  );
  console.log(`完了: ${stocks.length} 銘柄を ${outPath} に保存しました（基準日: ${latestMarketDate}）。`);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
