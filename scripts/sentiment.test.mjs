import test from "node:test";
import assert from "node:assert/strict";
import {
  computeSentiment,
  buildMarketSeries,
  scaleLinear,
  zoneForScore,
  SENTIMENT_COMPONENT_DEFS,
} from "./lib/sentiment.mjs";

/** 直近 endDate から遡って count 営業日分の日付（昇順）を作る */
function businessDays(endDate, count) {
  const out = [];
  let cursor = new Date(`${endDate}T00:00:00Z`);
  while (out.length < count) {
    const day = cursor.getUTCDay();
    if (day !== 0 && day !== 6) out.push(cursor.toISOString().slice(0, 10));
    cursor = new Date(cursor.getTime() - 86400000);
  }
  return out.reverse();
}

function makeSeries({ count = 300, days = 260, trend = 0.002, volume = 1000, end = "2026-12-25" } = {}) {
  const dates = businessDays(end, days);
  return Array.from({ length: count }, (_, i) => {
    let price = 1000 + i * 5;
    let volumeToday = volume;
    return {
      code: String(1000 + i),
      sector: i % 2 === 0 ? "電気機器" : "食料品",
      rows: dates.map((date) => {
        // trend>0 で上昇基調、trend<0 で下落基調。銘柄ごとに小さな揺らぎを足す
        const noise = Math.sin(i * 1.7 + price) * 0.0005;
        price = price * (1 + trend + noise);
        volumeToday = volumeToday * (1 + Math.sin(i + price) * 0.01);
        return [date, Math.round(price * 100) / 100, Math.round(price * 101) / 100, Math.round(price * 99) / 100, Math.round(volumeToday)];
      }),
    };
  });
}

test("上昇相場は強欲寄り、下落相場は恐怖寄りにスコアが出る", () => {
  const rising = computeSentiment(makeSeries({ trend: 0.002 }));
  const falling = computeSentiment(makeSeries({ trend: -0.002 }));
  assert.ok(rising.score >= 60, `rising=${rising.score}`);
  assert.ok(falling.score < 40, `falling=${falling.score}`);
  assert.ok(rising.score > falling.score);
});

test("6要素すべてが算出でき、スコアは0〜100に収まる", () => {
  const result = computeSentiment(makeSeries());
  assert.equal(result.components.length, SENTIMENT_COMPONENT_DEFS.length);
  assert.equal(result.coverage, 1);
  for (const component of result.components) {
    assert.ok(component.score != null, `${component.key} score`);
    assert.ok(component.score >= 0 && component.score <= 100);
    assert.ok(component.weight > 0);
  }
  assert.ok(result.score >= 0 && result.score <= 100);
  assert.equal(result.universeSize, 300);
  assert.equal(result.provisional, false);
});

test("履歴は指定日数以内で日付昇順、最終点は現在スコアと一致する", () => {
  const result = computeSentiment(makeSeries(), { historyDays: 30 });
  assert.ok(result.history.length <= 30);
  assert.ok(result.history.length >= 20);
  const dates = result.history.map((h) => h.date);
  assert.deepEqual(dates, [...dates].sort());
  assert.equal(result.history.at(-1).score, result.score);
  assert.equal(result.history.at(-1).date, result.asOf);
});

test("日足が短いデータでは算出不能な要素をnullにし、重みを再正規化する", () => {
  const series = makeSeries({ days: 30 });
  const result = computeSentiment(series);
  const byKey = Object.fromEntries(result.components.map((c) => [c.key, c]));
  assert.equal(byKey.momentum.score, null);
  assert.equal(byKey.newHighLow.score, null);
  assert.ok(byKey.advanceDecline.score != null);
  assert.ok(byKey.aboveMa.score != null);
  // momentum(0.2) + newHighLow(0.2) が欠落 → coverage は 0.6
  assert.equal(result.coverage, 0.6);
  assert.ok(result.score != null);
});

test("指標が空なら null を返し、例外を投げない", () => {
  assert.equal(computeSentiment([]), null);
  assert.equal(computeSentiment(null), null);
  assert.equal(computeSentiment([{ code: "1", rows: [] }]), null);
});

test("整列処理は重複日付を排除し、共通営業日グリッドを作る", () => {
  const { dates, stocks } = buildMarketSeries([
    { code: "1111", rows: [["2026-12-24", 100, 101, 99, 10], ["2026-12-25", 102, 103, 101, 12]] },
    { code: "2222", rows: [["2026-12-24", 50, 51, 49, 8], ["2026-12-24", 51, 51, 49, 8], ["2026-12-25", 52, 53, 51, 9]] },
  ]);
  assert.deepEqual(dates, ["2026-12-24", "2026-12-25"]);
  assert.equal(stocks.length, 2);
  assert.equal(stocks[1].close[0], 51);
});

test("スコア変換はアンカー間を線形補間し範囲外をクランプする", () => {
  const anchors = [[70, 0], [100, 50], [135, 100]];
  assert.equal(scaleLinear(70, anchors), 0);
  assert.equal(scaleLinear(100, anchors), 50);
  assert.equal(scaleLinear(10, anchors), 0);
  assert.equal(scaleLinear(500, anchors), 100);
  assert.equal(scaleLinear(85, anchors), 25);
});

test("ゾーン境界はCNNと同様に5段階で判定する", () => {
  assert.equal(zoneForScore(0).label, "極度の恐怖");
  assert.equal(zoneForScore(19.9).label, "極度の恐怖");
  assert.equal(zoneForScore(20).label, "恐怖");
  assert.equal(zoneForScore(50).label, "中立");
  assert.equal(zoneForScore(60).label, "強欲");
  assert.equal(zoneForScore(80).label, "極度の強欲");
  assert.equal(zoneForScore(100).label, "極度の強欲");
});
