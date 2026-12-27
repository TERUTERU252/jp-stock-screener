/**
 * 日本株版「恐怖と強欲指数」（JP Fear & Greed Index）算出ライブラリ。
 *
 * CNN の Fear & Greed Index を日本株のデータで再構成したもので、
 * 6 つの要素を 0〜100 に正規化し、重み付き平均をスコアとします。
 *
 *  - momentum        全市場等ウェイト指数の 125 日移動平均からの乖離率
 *  - advanceDecline  騰落レシオ（25 営業日）
 *  - newHighLow      52 週高値更新銘柄 − 52 週安値更新銘柄の比率
 *  - aboveMa         終値が 25 日移動平均を上回る銘柄の割合
 *  - volatility      全市場の平均日次変動率（20 日）の 1 年レンジ内位置（逆相関）
 *  - volumeDemand    上昇日の出来高合計 ÷ 下落日の出来高合計（25 日）
 *
 * 入力データに無い要素は null として扱い、残りの要素の重みを
 * 再正規化してスコアを算出します（coverage に利用可能な重みの合計を出力）。
 *
 * 注意: 本指数は相場環境の記述を目的とした統計指標であり、投資助言ではありません。
 */

export const SENTIMENT_VERSION = 1;
export const SENTIMENT_METHOD = "jp-fear-greed-v1";

export const SENTIMENT_COMPONENT_DEFS = [
  {
    key: "momentum",
    label: "株価モメンタム",
    weight: 0.2,
    unit: "%",
    description: "全市場の等ウェイト指数が 125 日移動平均から何%上回っているか",
  },
  {
    key: "advanceDecline",
    label: "騰落レシオ（25日）",
    weight: 0.2,
    unit: "%",
    description: "直近 25 営業日の値上がり銘柄数 ÷ 値下がり銘柄数。120%超は過熱、70%割れは売られ過ぎの目安",
  },
  {
    key: "newHighLow",
    label: "新高値・新安値",
    weight: 0.2,
    unit: "%",
    description: "52 週高値を更新した銘柄と安値を更新した銘柄の差（母数比）",
  },
  {
    key: "aboveMa",
    label: "25日線上の銘柄比率",
    weight: 0.15,
    unit: "%",
    description: "終値が 25 日移動平均を上回っている銘柄の割合（ブレッドス）",
  },
  {
    key: "volatility",
    label: "ボラティリティ",
    weight: 0.15,
    unit: "%",
    description: "全市場の平均日次変動率（20日平均）が過去1年のレンジでどの水準か（高いほど恐怖）",
  },
  {
    key: "volumeDemand",
    label: "出来高需給",
    weight: 0.1,
    unit: "倍",
    description: "上昇日の出来高合計 ÷ 下落日の出来高合計（25日）。買い圧力の強さの代理指標",
  },
];

export const SENTIMENT_WEIGHTS = Object.fromEntries(
  SENTIMENT_COMPONENT_DEFS.map((def) => [def.key, def.weight])
);

/** 生の指標値 → 0〜100 スコアの変換テーブル（[指標値, スコア] の昇順アンカー） */
export const SENTIMENT_SCALES = {
  momentum: [
    [-12, 0],
    [0, 50],
    [12, 100],
  ],
  advanceDecline: [
    [70, 0],
    [100, 50],
    [135, 100],
  ],
  newHighLow: [
    [-6, 0],
    [0, 50],
    [6, 100],
  ],
  aboveMa: [
    [20, 0],
    [50, 50],
    [80, 100],
  ],
  volumeDemand: [
    [0.65, 0],
    [1, 50],
    [1.45, 100],
  ],
};

export const SENTIMENT_ZONES = [
  { key: "extreme-fear", min: 0, max: 20, label: "極度の恐怖" },
  { key: "fear", min: 20, max: 40, label: "恐怖" },
  { key: "neutral", min: 40, max: 60, label: "中立" },
  { key: "greed", min: 60, max: 80, label: "強欲" },
  { key: "extreme-greed", min: 80, max: 100, label: "極度の強欲" },
];

const DEF_BY_KEY = Object.fromEntries(SENTIMENT_COMPONENT_DEFS.map((d) => [d.key, d]));

const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));

function num(v) {
  if (v == null || v === "") return null;
  const n = Number(v);
  return Number.isFinite(n) ? n : null;
}

export function zoneForScore(score) {
  if (score == null || !Number.isFinite(score)) return null;
  const value = clamp(score, 0, 100);
  for (const zone of SENTIMENT_ZONES) {
    if (value < zone.max || zone.key === "extreme-greed") return zone;
  }
  return SENTIMENT_ZONES[SENTIMENT_ZONES.length - 1];
}

/** アンカー間を線形補間し、範囲外は端の値でクランプする */
export function scaleLinear(value, anchors) {
  if (value == null || !Number.isFinite(value)) return null;
  if (value <= anchors[0][0]) return anchors[0][1];
  for (let i = 1; i < anchors.length; i++) {
    if (value <= anchors[i][0]) {
      const [x0, y0] = anchors[i - 1];
      const [x1, y1] = anchors[i];
      const span = x1 - x0;
      if (span === 0) return y1;
      return y0 + ((value - x0) / span) * (y1 - y0);
    }
  }
  return anchors[anchors.length - 1][1];
}

function normalizeRow(row) {
  if (Array.isArray(row)) {
    return {
      date: String(row[0] ?? "").slice(0, 10),
      close: num(row[1]),
      high: num(row[2]),
      low: num(row[3]),
      volume: num(row[4]),
    };
  }
  return {
    date: String(row?.date ?? row?.Date ?? "").slice(0, 10),
    close: num(row?.close ?? row?.Close ?? row?.C ?? row?.AdjC),
    high: num(row?.high ?? row?.High ?? row?.H ?? row?.AdjH),
    low: num(row?.low ?? row?.Low ?? row?.L ?? row?.AdjL),
    volume: num(row?.volume ?? row?.Volume ?? row?.Vo ?? row?.AdjVo),
  };
}

/**
 * 銘柄ごとの日足系列を、共通の営業日グリッドに整列する。
 * @param {Array<{code:string, sector?:string, rows:Array}>} seriesList
 */
export function buildMarketSeries(seriesList = []) {
  const dateSet = new Set();
  const cleaned = [];
  for (const entry of seriesList ?? []) {
    const seen = new Map();
    for (const raw of entry?.rows ?? []) {
      const row = normalizeRow(raw);
      if (!row.date || row.close == null || row.close <= 0) continue;
      if (row.high != null && row.high <= 0) row.high = null;
      if (row.low != null && row.low <= 0) row.low = null;
      if (row.volume != null && row.volume < 0) row.volume = null;
      seen.set(row.date, row);
    }
    if (seen.size < 2) continue;
    const rows = [...seen.values()].sort((a, b) => a.date.localeCompare(b.date));
    for (const row of rows) dateSet.add(row.date);
    cleaned.push({ code: String(entry.code ?? ""), sector: String(entry.sector ?? ""), rows });
  }

  const dates = [...dateSet].sort();
  const indexOf = new Map(dates.map((d, i) => [d, i]));
  const D = dates.length;

  const stocks = cleaned.map((entry) => {
    const close = new Array(D).fill(null);
    const high = new Array(D).fill(null);
    const low = new Array(D).fill(null);
    const volume = new Array(D).fill(null);
    for (const row of entry.rows) {
      const i = indexOf.get(row.date);
      close[i] = row.close;
      high[i] = row.high;
      low[i] = row.low;
      volume[i] = row.volume;
    }
    return {
      code: entry.code,
      sector: entry.sector,
      close,
      high,
      low,
      volume,
      observations: entry.rows.length,
    };
  });

  return { dates, stocks };
}

function rollingSum(values, window) {
  const out = new Array(values.length).fill(0);
  let sum = 0;
  for (let i = 0; i < values.length; i++) {
    sum += values[i] ?? 0;
    if (i >= window) sum -= values[i - window] ?? 0;
    out[i] = sum;
  }
  return out;
}

function rollingMean(values, window) {
  const out = new Array(values.length).fill(null);
  let sum = 0;
  let count = 0;
  for (let i = 0; i < values.length; i++) {
    const v = values[i];
    if (v != null) {
      sum += v;
      count += 1;
    }
    if (i >= window) {
      const old = values[i - window];
      if (old != null) {
        sum -= old;
        count -= 1;
      }
    }
    out[i] = count > 0 ? sum / count : null;
  }
  return out;
}

/** 日付ごとのクロスセクション指標を一括計算する */
export function buildDailyMetrics({ dates, stocks }) {
  const D = dates.length;
  const adv = new Array(D).fill(0);
  const dec = new Array(D).fill(0);
  const upVol = new Array(D).fill(0);
  const downVol = new Array(D).fill(0);
  const volumeDates = new Array(D).fill(0);
  const aboveCount = new Array(D).fill(0);
  const aboveEligible = new Array(D).fill(0);
  const newHigh = new Array(D).fill(0);
  const newLow = new Array(D).fill(0);
  const hlEligible = new Array(D).fill(0);
  const absRetSum = new Array(D).fill(0);
  const absRetCount = new Array(D).fill(0);
  const ratioSum = new Array(D).fill(0);
  const ratioCount = new Array(D).fill(0);

  for (const stock of stocks) {
    const base = stock.close.find((v) => v != null) ?? null;
    let runningHigh = -Infinity;
    let runningLow = Infinity;
    let highObs = 0;
    let lowObs = 0;
    let maSum = 0;
    const maWindow = [];

    for (let d = 0; d < D; d++) {
      const close = stock.close[d];

      if (close != null && base) {
        ratioSum[d] += close / base;
        ratioCount[d] += 1;
      }

      const prevClose = d > 0 ? stock.close[d - 1] : null;
      if (close != null && prevClose != null) {
        if (close > prevClose) {
          adv[d] += 1;
          if (stock.volume[d] != null) upVol[d] += stock.volume[d];
        } else if (close < prevClose) {
          dec[d] += 1;
          if (stock.volume[d] != null) downVol[d] += stock.volume[d];
        }
        absRetSum[d] += Math.abs(close / prevClose - 1) * 100;
        absRetCount[d] += 1;
      }

      if (close != null) {
        maWindow.push(close);
        maSum += close;
        if (maWindow.length > 25) maSum -= maWindow.shift();
        if (maWindow.length === 25) {
          aboveEligible[d] += 1;
          if (close > maSum / 25) aboveCount[d] += 1;
        }
      }

      if (stock.high[d] != null) {
        runningHigh = Math.max(runningHigh, stock.high[d]);
        highObs += 1;
      }
      if (stock.low[d] != null) {
        runningLow = Math.min(runningLow, stock.low[d]);
        lowObs += 1;
      }
      if (close != null && highObs >= 200 && lowObs >= 200) {
        hlEligible[d] += 1;
        if (close >= runningHigh - 1e-9) newHigh[d] += 1;
        else if (close <= runningLow + 1e-9) newLow[d] += 1;
      }
    }
  }

  const avgAbsRet = new Array(D).fill(null);
  for (let d = 0; d < D; d++) {
    avgAbsRet[d] = absRetCount[d] > 0 ? absRetSum[d] / absRetCount[d] : null;
  }

  const indexSeries = new Array(D).fill(null);
  for (let d = 0; d < D; d++) {
    indexSeries[d] = ratioCount[d] > 0 ? (ratioSum[d] / ratioCount[d]) * 100 : null;
  }

  return {
    dates,
    advSum25: rollingSum(adv, 25),
    decSum25: rollingSum(dec, 25),
    upVolSum25: rollingSum(upVol, 25),
    downVolSum25: rollingSum(downVol, 25),
    aboveCount,
    aboveEligible,
    newHigh,
    newLow,
    hlEligible,
    indexSeries,
    avgAbsRet,
    vol20: rollingMean(avgAbsRet, 20),
  };
}

// 出来高の有無だけを記録する（全銘柄ゼロの日は需給要素を算出しない）
function hasVolume(value) {
  return value != null && Number.isFinite(value) && value > 0;
}

function percentileRank(values, target) {
  if (target == null) return null;
  let count = 0;
  let below = 0;
  for (const v of values) {
    if (v == null || !Number.isFinite(v)) continue;
    count += 1;
    if (v <= target) below += 1;
  }
  if (count < 20) return null;
  return below / count;
}

function makeComponent(key, raw, anchors) {
  const def = DEF_BY_KEY[key];
  const scaled = raw == null ? null : clamp(scaleLinear(raw, anchors), 0, 100);
  return {
    key,
    label: def.label,
    weight: def.weight,
    unit: def.unit,
    description: def.description,
    raw: raw == null ? null : Math.round(raw * 100) / 100,
    score: scaled == null ? null : Math.round(scaled),
  };
}

export function assembleSentimentScore(metrics, dayIndex) {
  const d = dayIndex;
  const components = [];

  let momentumRaw = null;
  if (d >= 124 && metrics.indexSeries[d] != null) {
    const window = metrics.indexSeries.slice(d - 124, d + 1);
    if (window.every((v) => v != null)) {
      const ma = window.reduce((a, b) => a + b, 0) / window.length;
      if (ma > 0) momentumRaw = (metrics.indexSeries[d] / ma - 1) * 100;
    }
  }
  components.push(makeComponent("momentum", momentumRaw, SENTIMENT_SCALES.momentum));

  const decSum = metrics.decSum25[d];
  const advSum = metrics.advSum25[d];
  // 値下がり銘柄ゼロ（全面高）は比率を上限側にクランプする
  const advRatio =
    decSum > 0 ? (advSum / decSum) * 100 : advSum > 0 ? 200 : null;
  components.push(makeComponent("advanceDecline", advRatio, SENTIMENT_SCALES.advanceDecline));

  const hlBase = metrics.hlEligible[d];
  const netHigh = hlBase > 0 ? ((metrics.newHigh[d] - metrics.newLow[d]) / hlBase) * 100 : null;
  components.push(makeComponent("newHighLow", netHigh, SENTIMENT_SCALES.newHighLow));

  const breadthBase = metrics.aboveEligible[d];
  const aboveRate = breadthBase > 0 ? (metrics.aboveCount[d] / breadthBase) * 100 : null;
  components.push(makeComponent("aboveMa", aboveRate, SENTIMENT_SCALES.aboveMa));

  const volRaw = metrics.vol20[d];
  let volScore = null;
  if (volRaw != null) {
    const pct = percentileRank(metrics.vol20.slice(Math.max(0, d - 249), d + 1), volRaw);
    if (pct != null) volScore = clamp(100 - pct * 100, 0, 100);
  }
  const volDef = DEF_BY_KEY.volatility;
  components.push({
    key: "volatility",
    label: volDef.label,
    weight: volDef.weight,
    unit: volDef.unit,
    description: volDef.description,
    raw: volRaw == null ? null : Math.round(volRaw * 100) / 100,
    score: volScore == null ? null : Math.round(volScore),
  });

  const downVol = metrics.downVolSum25[d];
  const upVol = metrics.upVolSum25[d];
  const volDemand = downVol > 0 ? upVol / downVol : upVol > 0 ? 2 : null;
  components.push(makeComponent("volumeDemand", volDemand, SENTIMENT_SCALES.volumeDemand));

  let weighted = 0;
  let weightTotal = 0;
  for (const c of components) {
    if (c.score == null) continue;
    weighted += c.score * c.weight;
    weightTotal += c.weight;
  }

  return {
    score: weightTotal > 0 ? Math.round(weighted / weightTotal) : null,
    coverage: Math.round(weightTotal * 100) / 100,
    components,
  };
}

/**
 * @param {Array<{code:string, sector?:string, rows:Array}>} seriesList
 * @param {{historyDays?:number, provisional?:boolean}} [options]
 */
export function computeSentiment(seriesList, options = {}) {
  const historyDays = options.historyDays ?? 60;
  const { dates, stocks } = buildMarketSeries(seriesList);
  if (dates.length === 0 || stocks.length === 0) return null;

  const metrics = buildDailyMetrics({ dates, stocks });
  const D = dates.length;
  const last = D - 1;

  const current = assembleSentimentScore(metrics, last);
  if (current.score == null) return null;
  const zone = zoneForScore(current.score);

  const history = [];
  for (let d = Math.max(0, last - historyDays + 1); d <= last; d++) {
    const s = assembleSentimentScore(metrics, d);
    if (s.score == null) continue;
    history.push({ date: dates[d], score: s.score, coverage: s.coverage });
  }

  return {
    version: SENTIMENT_VERSION,
    method: SENTIMENT_METHOD,
    asOf: dates[last],
    score: current.score,
    label: zone.label,
    zone: zone.key,
    coverage: current.coverage,
    components: current.components,
    history,
    universeSize: stocks.length,
    tradingDays: D,
    provisional: Boolean(options.provisional),
  };
}
