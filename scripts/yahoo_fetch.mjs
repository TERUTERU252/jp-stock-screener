/** Fetch all domestic ordinary shares in JPX Prime, Standard and Growth. */
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { computeSentiment } from './lib/sentiment.mjs';

const ROOT_DIR = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const sleep = ms => new Promise(resolve => setTimeout(resolve, ms));
const num = v => v == null || !Number.isFinite(Number(v)) ? null : Number(v);
const round = (v, n = 1) => v == null ? null : Math.round(v * 10 ** n) / 10 ** n;
const pct = v => v == null ? null : round(v * 100, 1);
export const marketDay = d => new Intl.DateTimeFormat('sv-SE', {timeZone: 'Asia/Tokyo', year: 'numeric', month: '2-digit', day: '2-digit'}).format(new Date(d));

export function toStock(entry, chartRes, summaryRes) {
  const [code, name, market, sector] = entry;
  const quotes = (chartRes?.quotes ?? []).filter(q => num(q.close) > 0 && Number.isFinite(new Date(q.date).getTime())).sort((a,b) => new Date(a.date)-new Date(b.date));
  if (!quotes.length) return null;
  const latest = quotes.at(-1), prev = quotes.at(-2), close = num(latest.close);
  const highs = quotes.map(q => num(q.high)).filter(v => v != null && v > 0);
  const high = highs.length ? Math.max(...highs) : null;
  const dist = high == null ? null : (close-high)/high*100;
  const vol = num(latest.volume), vol20 = quotes.slice(-21,-1).map(q => num(q.volume));
  const avgVol = vol20.length === 20 && vol20.every(v => v != null) ? vol20.reduce((a,b)=>a+b,0)/20 : null;
  const box = quotes.slice(-60,-5);
  const boxHighs = box.map(q => num(q.high)).filter(v => v != null && v > 0);
  const boxLows = box.map(q => num(q.low)).filter(v => v != null && v > 0);
  const boxLow = boxLows.length ? Math.min(...boxLows) : null;
  const range = box.length === 55 && boxHighs.length === 55 && boxLows.length === 55 ? (Math.max(...boxHighs)-boxLow)/boxLow*100 : null;
  const price = summaryRes?.price ?? {}, detail = summaryRes?.summaryDetail ?? {}, stats = summaryRes?.defaultKeyStatistics ?? {}, fin = summaryRes?.financialData ?? {};
  const de = num(fin.debtToEquity);
  // Debt/equity-derived approximation, not an audited equity ratio. Unknown remains null.
  const equity = de != null && de >= 0 ? round(100/(1+de/100)) : null;
  const latestDate = marketDay(latest.date);
  return {code, jquantsCode: `${code}0`, name, market, sector, quoteDate: latestDate,
    price: round(close), changePct: prev ? round((close/num(prev.close)-1)*100,2) : null,
    marketCapOku: num(price.marketCap) == null ? null : round(num(price.marketCap)/1e8),
    turnoverOku: vol == null ? null : round(close*vol/1e8,2),
    high52w: high == null ? null : round(high), distanceFromHighPct: round(dist,2), is52wHighBreak: dist != null && dist>=-1.5,
    volumeRatio20d: avgVol > 0 && vol != null ? round(vol/avgVol,2) : null,
    consolidationRangePct: round(range), breakoutCount: range == null ? null : range<=22 ? 1 : 2,
    dividendYieldPct: round((num(detail.dividendYield) ?? num(detail.trailingAnnualDividendYield)) == null ? null : (num(detail.dividendYield) ?? num(detail.trailingAnnualDividendYield))*100,2),
    payoutRatioPct: pct(num(detail.payoutRatio)), equityRatioPct: equity,
    // Yahoo summary does not establish a continuous annual dividend history.
    consecutiveNonCutYears: null,
    per: round(num(detail.trailingPE) ?? num(detail.forwardPE)), pbr: round(num(stats.priceToBook),2), roePct: pct(num(fin.returnOnEquity)),
    opMarginPct: pct(num(fin.operatingMargins)), salesGrowthPct: pct(num(fin.revenueGrowth)), opProfitGrowthPct: pct(num(fin.earningsGrowth)),
    bigChangeNote: '', sparkline: quotes.slice(-30).map(q=>round(num(q.close))),
  };
}

/** 銘柄の日足系列（センチメント算出用）。row = [date, close, high, low, volume] */
export function toSeries(entry, chartRes) {
  const [code, , , sector] = entry;
  const rows = (chartRes?.quotes ?? [])
    .filter(q => q.date != null && Number.isFinite(new Date(q.date).getTime()))
    .map(q => ({date: marketDay(q.date), close: num(q.close), high: num(q.high), low: num(q.low), volume: num(q.volume)}))
    .filter(r => r.close != null && r.close > 0)
    .sort((a, b) => a.date.localeCompare(b.date));
  return {code, sector, rows};
}

export function makeSnapshot({stocks, series, universeDate, expectedCount, updatedAt = new Date().toISOString(), priorDate}) {
  if (!stocks.length) throw new Error('No valid quotes; preserving previous screening.json');
  const marketDate = stocks.reduce((date,s) => s.quoteDate>date ? s.quoteDate : date, '');
  if (priorDate && marketDate < priorDate) throw new Error(`Quotes older than previous snapshot (${marketDate} < ${priorDate}); preserving previous data`);
  if (marketDate > marketDay(updatedAt)) throw new Error('Future market date; preserving previous data');
  const freshCount = stocks.filter(s=>s.quoteDate===marketDate).length;
  // センチメントは取得できた系列全体から算出する（欠損要素は自動的に除外される）
  const sentiment = series?.length ? computeSentiment(series, {historyDays: 60}) : null;
  return {schemaVersion: 3, updatedAt, marketDate, universeDate, source:'yahoo', expectedCount,
    totalCount:stocks.length, freshCount, missingCount:expectedCount-stocks.length,
    sentiment,
    stocks:[...stocks].sort((a,b)=>a.code.localeCompare(b.code))};
}

// Publication policy: require broad quote coverage, not just one newest outlier.
export const MIN_PUBLISH_COVERAGE = 0.95;

export function validateSnapshot(snapshot, prior) {
  const {expectedCount, totalCount, freshCount, marketDate, sentiment} = snapshot;
  const reject = reason => { throw new Error(`${reason}; preserving previous screening.json`); };
  const minimum = Math.ceil(expectedCount * MIN_PUBLISH_COVERAGE);
  if (totalCount < minimum || freshCount < minimum) {
    reject(`Insufficient quote freshness or coverage: ${freshCount}/${expectedCount} same-date, ${totalCount}/${expectedCount} acquired (minimum ${minimum})`);
  }
  if (prior?.marketDate && marketDate < prior.marketDate) reject('Market date regressed');
  if (prior?.sentiment?.asOf && (!sentiment?.asOf || sentiment.asOf < prior.sentiment.asOf)) {
    reject('Sentiment date regressed or missing');
  }
  if (!sentiment || sentiment.asOf !== marketDate || !Number.isFinite(sentiment.score) || !Number.isFinite(sentiment.universeSize) || sentiment.universeSize < minimum) {
    reject(`Sentiment date/sample inconsistent with quotes: ${sentiment?.asOf ?? 'missing'}, ${sentiment?.universeSize ?? 0}/${expectedCount}`);
  }
  if (marketDate === prior?.marketDate) {
    if (snapshot.universeDate === prior.universeDate && expectedCount === prior.expectedCount &&
        (freshCount < prior.freshCount || totalCount < prior.totalCount)) {
      reject('Same-date fresh or acquired quote count regressed');
    }
    const priorDates = new Map((prior.stocks ?? []).map(s => [s.code, s.quoteDate]));
    for (const s of snapshot.stocks) {
      if (priorDates.get(s.code) && s.quoteDate < priorDates.get(s.code)) {
        reject(`Same-date quote regressed for ${s.code}`);
      }
    }
  }
  return snapshot;
}

function loadUniverse() {
  const python = process.env.PYTHON_BIN || 'python';
  const args = [path.join(ROOT_DIR,'scripts','jpx_universe.py')];
  if (process.env.JPX_WORKBOOK) args.push('--file',process.env.JPX_WORKBOOK);
  return JSON.parse(execFileSync(python,args,{encoding:'utf8',maxBuffer:4*1024*1024,timeout:120000,env:{...process.env,PYTHONUTF8:'1'}}));
}

export async function fetchAll(yf, entries, {period1,period2, concurrency=3, delayMs=750, log=console, wait=sleep}={}) {
  let cursor=0, rateLimited=false, completed=0;
  const stocks=[];
  const series=[];
  const isRateLimit = err => /429|too many requests|rate limit/i.test(String(err?.message ?? err)) || err?.status===429;
  async function request(fn) {
    if (rateLimited) throw new Error('Rate limit: stopped new requests');
    try { return await fn(); } catch(err) {
      if (isRateLimit(err)) { rateLimited=true; throw err; }
      // Retry once for transient provider failures, not for missing symbols.
      if (/timeout|ECONNRESET|ETIMEDOUT|50[0234]/i.test(String(err?.message ?? err))) {
        await wait(2000);
        if (rateLimited) throw err;
        try { return await fn(); } catch(retryError) {
          if (isRateLimit(retryError)) rateLimited=true;
          throw retryError;
        }
      }
      throw err;
    }
  }
  async function worker() {
    while (!rateLimited && cursor<entries.length) {
      const entry=entries[cursor++], symbol=`${entry[0]}.T`;
      try {
        const chart=await request(()=>yf.chart(symbol,{period1,period2,interval:'1d'}));
        // A successful quote should remain visible even if fundamentals fail.
        let summary=null;
        try { summary=await request(()=>yf.quoteSummary(symbol,{modules:['price','summaryDetail','defaultKeyStatistics','financialData']})); }
        catch(err) { log.warn(`Fundamentals unavailable ${symbol}: ${err.message}`); }
        const stock=toStock(entry,chart,summary);
        if(stock) {
          series.push(toSeries(entry,chart));
          stocks.push(stock);
        }
        else log.warn(`No usable price ${symbol}`);
      } catch(err) { log.warn(`Quote unavailable ${symbol}: ${err.message}`); }
      completed++;
      if(completed%100===0 || completed===entries.length) log.log(`Processed ${completed}/${entries.length}, quotes ${stocks.length}`);
      await wait(delayMs);
    }
  }
  await Promise.all(Array.from({length:Math.min(concurrency,entries.length)},worker));
  // Do not bypass a provider's limit or promote a systemic partial failure.
  if (rateLimited) throw new Error(`Yahoo rate limited (${completed}/${entries.length}); preserving previous snapshot`);
  return {stocks, series};
}

async function main() {
  const {default:YahooFinance}=await import('yahoo-finance2');
  const yf=new YahooFinance({suppressNotices:['yahooSurvey','ripHistorical']});
  const {universeDate, entries}=loadUniverse();
  const period2=new Date(), period1=new Date(period2.getTime()-365*86400000);
  const selected=process.env.SCREEN_TEST_SYMBOLS ? entries.filter(e=>process.env.SCREEN_TEST_SYMBOLS.split(',').includes(e[0])) : entries;
  const testMode=Boolean(process.env.SCREEN_TEST_SYMBOLS);
  if (!selected.length) throw new Error('No symbols selected');
  console.log(`JPX ${universeDate}: ${entries.length} ordinary shares; querying ${selected.length}`);
  const {stocks:result, series}=await fetchAll(yf,selected,{period1,period2});
  const outPath=path.join(ROOT_DIR,'public','data','screening.json');
  const prior=fs.existsSync(outPath) ? JSON.parse(fs.readFileSync(outPath,'utf8')) : null;
  const snapshot=makeSnapshot({stocks:result, series, universeDate, expectedCount:selected.length, priorDate:testMode?null:prior?.marketDate});
  if(testMode) { console.log(JSON.stringify(snapshot,null,2)); return; }
  validateSnapshot(snapshot, prior);
  const tmp=outPath+'.tmp';
  fs.mkdirSync(path.dirname(outPath),{recursive:true});
  // Atomic promotion. The previous file survives all earlier errors.
  fs.writeFileSync(tmp,JSON.stringify(snapshot,null,2),'utf8');
  fs.renameSync(tmp,outPath);
  console.log(`Saved ${snapshot.totalCount}/${snapshot.expectedCount} quotes; ${snapshot.marketDate}, same date ${snapshot.freshCount}`);
}

if (process.argv[1] && path.resolve(process.argv[1])===fileURLToPath(import.meta.url)) {
  main().catch(err=>{console.error(err);process.exitCode=1;});
}
