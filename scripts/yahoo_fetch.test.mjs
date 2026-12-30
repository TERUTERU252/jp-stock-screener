import test from 'node:test';
import assert from 'node:assert/strict';
import { toStock, makeSnapshot, fetchAll, marketDay, toSeries, validateSnapshot } from './yahoo_fetch.mjs';

const entry=['464A','QPSホールディングス','グロース','情報・通信業'];
const quote=(date, close=120)=>({date:new Date(date+'T00:00:00Z'),close,high:close+1,low:close-1,volume:10});
const log={log(){},warn(){}};
const options={period1:new Date('2025-12-28'),period2:new Date('2026-12-28'),wait:async()=>{},log};

test('Japanese market date derives from quote, not execution date',()=>{
  assert.equal(marketDay('2026-12-24T16:00:00Z'),'2026-12-25');
  const stock=toStock(entry,{quotes:[quote('2026-12-25')]},null);
  assert.equal(stock.code,'464A'); assert.equal(stock.quoteDate,'2026-12-25');
  assert.equal(stock.changePct,null); assert.equal(stock.volumeRatio20d,null); assert.equal(stock.consecutiveNonCutYears,null);
  assert.equal(stock.equityRatioPct,null);
});

test('missing first ticker and mixed dates use successful quotes, retaining all acquired rows',async()=>{
  const entries=[['1111','missing','プライム','業種'],entry,['2222','older','スタンダード','業種']];
  const yf={async chart(symbol){if(symbol==='1111.T') throw new Error('missing');return {quotes:[quote(symbol==='464A.T'?'2026-12-25':'2026-12-24')]};},async quoteSummary(){throw new Error('missing fundamentals')}};
  const {stocks}=await fetchAll(yf,entries,options);
  const out=makeSnapshot({stocks,universeDate:'2026-11-30',expectedCount:3,updatedAt:'2026-12-28T08:00:00Z'});
  assert.equal(out.marketDate,'2026-12-25'); assert.equal(out.totalCount,2); assert.equal(out.freshCount,1); assert.equal(out.missingCount,1);
  assert.equal(out.stocks.find(s=>s.code==='464A').dividendYieldPct,null);
});

test('zero quotes and stale snapshots refuse replacement',()=>{
  assert.throws(()=>makeSnapshot({stocks:[],expectedCount:60}),/preserving/);
  const stock=toStock(entry,{quotes:[quote('2026-12-25')]},null);
  assert.throws(()=>makeSnapshot({stocks:[stock],expectedCount:1,priorDate:'2026-12-28',updatedAt:'2026-12-28T08:00:00Z'}),/older/);
});

test('yield is not evidence of non-cut history',()=>{
  const stock=toStock(entry,{quotes:[quote('2026-12-25')]},{summaryDetail:{dividendYield:.045,payoutRatio:0.3}});
  assert.equal(stock.dividendYieldPct,4.5); assert.equal(stock.consecutiveNonCutYears,null);
});

test('rate limits fail without scheduling additional requests',async()=>{
  let calls=0;
  const yf={async chart(){calls++;throw new Error('429 Too Many Requests')},async quoteSummary(){throw new Error('should not run')}};
  await assert.rejects(fetchAll(yf,Array(20).fill(entry),{...options,concurrency:1}),/rate limited/);
  assert.equal(calls,1);
});

test('no fixed limit: all 3689 simulated quotes preserved',async()=>{  const entries=Array.from({length:3689},(_,i)=>[String(i+1000),'test','プライム','業種']);
  const yf={async chart(){return{quotes:[quote('2026-12-25')]};},async quoteSummary(){return {}}};
  const {stocks}=await fetchAll(yf,entries,options);
  const out=makeSnapshot({stocks,expectedCount:entries.length,updatedAt:'2026-12-28T08:00:00Z'});
  assert.equal(out.stocks.length,3689);assert.equal(out.freshCount,3689);assert.equal(out.missingCount,0);
});

test('取得した日足系列からセンチメントが付与される',()=>{
  const start=Date.UTC(2026,0,1);
  const quotes=Array.from({length:260},(_,i)=>({date:new Date(start+i*86400000),close:100+i,high:101+i,low:99+i,volume:1000+i}));
  const chart={quotes};
  const series=toSeries(entry,chart);
  const stock=toStock(entry,chart,null);
  const snap=makeSnapshot({stocks:[stock],series:[series],expectedCount:1,updatedAt:'2027-01-30T00:00:00Z'});
  assert.equal(snap.schemaVersion,3);
  assert.ok(snap.sentiment);
  assert.ok(snap.sentiment.score>=0 && snap.sentiment.score<=100);
  assert.equal(snap.sentiment.universeSize,1);
  assert.ok(snap.sentiment.components.length>0);
});

const publishFixture = ({marketDate='2026-12-29', freshCount=100, totalCount=100, asOf=marketDate, sample=100, universeDate='2026-11-30'}={}) => ({
  expectedCount:100, totalCount, freshCount, marketDate, universeDate,
  sentiment:{asOf, score:51, universeSize:sample},
  stocks:Array.from({length:totalCount}, (_,i)=>({code:String(i),quoteDate:i<freshCount?marketDate:'2026-12-28'})),
});

test('rejects a newer market date promoted by isolated quote outliers',()=>{
  const prior=publishFixture({marketDate:'2026-12-28'});
  assert.throws(()=>validateSnapshot(publishFixture({freshCount:1}),prior),/Insufficient quote freshness/);
  assert.throws(()=>validateSnapshot(publishFixture({totalCount:94,freshCount:94}),prior),/Insufficient quote freshness/);
});

test('rejects same-date coverage regression even above minimum',()=>{
  const prior=publishFixture();
  assert.throws(()=>validateSnapshot(publishFixture({freshCount:99}),prior),/Same-date fresh or acquired quote count regressed/);
  assert.throws(()=>validateSnapshot(publishFixture({freshCount:99,totalCount:99}),prior),/Same-date fresh or acquired quote count regressed/);
});

test('rejects individual same-date quote regression when total freshness matches',()=>{
  const prior=publishFixture({freshCount:99});
  const next=publishFixture({freshCount:99});
  next.stocks[0].quoteDate='2026-12-28';
  next.stocks[99].quoteDate=next.marketDate;
  assert.throws(()=>validateSnapshot(next,prior),/Same-date quote regressed/);
});

test('rejects stale or undersampled sentiment independently of quote counts',()=>{
  const prior=publishFixture();
  assert.throws(()=>validateSnapshot(publishFixture({asOf:'2026-12-28'}),prior),/Sentiment date regressed/);
  assert.throws(()=>validateSnapshot(publishFixture({marketDate:'2026-12-30',asOf:'2026-12-29'}),prior),/Sentiment date\/sample inconsistent/);
  assert.throws(()=>validateSnapshot(publishFixture({sample:94}),prior),/Sentiment date\/sample inconsistent/);
  assert.throws(()=>validateSnapshot({...publishFixture(),sentiment:null},prior),/Sentiment date regressed/);
});

test('accepts healthy same-date or newer data; permits unchanged holiday date',()=>{
  const prior=publishFixture({freshCount:98});
  const same=publishFixture({freshCount:99});
  assert.equal(validateSnapshot(same,prior),same);
  assert.equal(validateSnapshot(prior,prior),prior);
  const next=publishFixture({marketDate:'2026-12-30',freshCount:97,sample:99});
  assert.equal(validateSnapshot(next,prior),next);
  assert.equal(validateSnapshot(next,null),next);
});
