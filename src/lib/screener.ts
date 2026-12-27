import { BreakoutFilters, DividendFilters, StockItem } from "@/types/stock";

export const DEFAULT_BREAKOUT_FILTERS: BreakoutFilters = {
  market: "ALL",
  onlyHighBreak: false,
  maxDistanceFromHighPct: 5.0,
  minVolumeRatio: 1.3,
  maxConsolidationRangePct: 28,
  maxBreakoutCount: 2,
  minTurnoverOku: 3,
  minOpProfitGrowthPct: 0,
};

export const DEFAULT_DIVIDEND_FILTERS: DividendFilters = {
  market: "ALL",
  minYieldPct: 3.5,
  maxYieldPct: 7.0,
  maxPayoutRatioPct: 50,
  minEquityRatioPct: 40,
  minNonCutYears: 0,
  minMarketCapOku: 1000,
  requirePositiveGrowth: false,
};

export function filterBreakoutStocks(
  stocks: StockItem[],
  filters: BreakoutFilters,
  query: string
): StockItem[] {
  const q = query.trim().toLowerCase();
  return stocks.filter((s) => {
    if (filters.market !== "ALL" && s.market !== filters.market) return false;
    if (filters.onlyHighBreak && !s.is52wHighBreak) return false;
    if (s.distanceFromHighPct == null || s.distanceFromHighPct < -filters.maxDistanceFromHighPct) {
      return false;
    }
    if (s.volumeRatio20d == null || s.volumeRatio20d < filters.minVolumeRatio) return false;
    if (s.consolidationRangePct == null || s.consolidationRangePct > filters.maxConsolidationRangePct) return false;
    if (s.breakoutCount == null || s.breakoutCount > filters.maxBreakoutCount) return false;
    if (s.turnoverOku == null || s.turnoverOku < filters.minTurnoverOku) return false;
    if (s.opProfitGrowthPct == null || s.opProfitGrowthPct < filters.minOpProfitGrowthPct) return false;
    if (q) {
      const hit =
        s.code.toLowerCase().includes(q) ||
        s.name.toLowerCase().includes(q) ||
        s.sector.toLowerCase().includes(q);
      if (!hit) return false;
    }
    return true;
  });
}

export function filterDividendStocks(
  stocks: StockItem[],
  filters: DividendFilters,
  query: string
): StockItem[] {
  const q = query.trim().toLowerCase();
  return stocks.filter((s) => {
    if (filters.market !== "ALL" && s.market !== filters.market) return false;
    if (s.dividendYieldPct == null || s.dividendYieldPct < filters.minYieldPct) return false;
    if (s.dividendYieldPct > filters.maxYieldPct) return false;
    if (s.payoutRatioPct == null || s.payoutRatioPct <= 0 || s.payoutRatioPct > filters.maxPayoutRatioPct) return false;
    if (s.equityRatioPct == null || s.equityRatioPct < filters.minEquityRatioPct) return false;
    if (filters.minNonCutYears > 0 && (s.consecutiveNonCutYears == null || s.consecutiveNonCutYears < filters.minNonCutYears)) return false;
    if (s.marketCapOku == null || s.marketCapOku < filters.minMarketCapOku) return false;
    if (filters.requirePositiveGrowth && (s.opProfitGrowthPct == null || s.opProfitGrowthPct <= 0)) return false;
    if (q) {
      const hit =
        s.code.toLowerCase().includes(q) ||
        s.name.toLowerCase().includes(q) ||
        s.sector.toLowerCase().includes(q);
      if (!hit) return false;
    }
    return true;
  });
}

export function computeBreakoutScore(s: StockItem): number {
  let score = 0;
  if (s.is52wHighBreak) score += 30;
  else if (s.distanceFromHighPct != null && s.distanceFromHighPct >= -3) score += 18;
  score += Math.min(25, Math.round((s.volumeRatio20d ?? 0) * 8));
  if (s.consolidationRangePct != null && s.consolidationRangePct <= 18) score += 20;
  else if (s.consolidationRangePct != null && s.consolidationRangePct <= 25) score += 12;
  if (s.breakoutCount === 1) score += 15;
  else if (s.breakoutCount === 2) score += 8;
  if (s.opProfitGrowthPct != null && s.opProfitGrowthPct >= 20) score += 10;
  else if (s.opProfitGrowthPct != null && s.opProfitGrowthPct >= 10) score += 5;
  return Math.min(100, score);
}

export function computeDividendScore(s: StockItem): number {
  let score = 0;
  if (s.dividendYieldPct != null && s.dividendYieldPct >= 4.0 && s.dividendYieldPct <= 5.5) score += 28;
  else if (s.dividendYieldPct != null && s.dividendYieldPct >= 3.5) score += 22;
  if (s.payoutRatioPct != null && s.payoutRatioPct > 0 && s.payoutRatioPct <= 40) score += 22;
  else if (s.payoutRatioPct != null && s.payoutRatioPct > 0 && s.payoutRatioPct <= 50) score += 15;
  if (s.equityRatioPct != null && s.equityRatioPct >= 50) score += 20;
  else if (s.equityRatioPct != null && s.equityRatioPct >= 40) score += 14;
  score += Math.min(20, (s.consecutiveNonCutYears ?? 0) * 1.5);
  if (s.opProfitGrowthPct != null && s.opProfitGrowthPct > 0) score += 10;
  return Math.min(100, Math.round(score));
}

/** 直近 N 営業日リターン（%）。sparkline は古い順の終値配列。 */
export function trailingReturnPct(sparkline: number[] | undefined, periods = 25): number | null {
  if (!Array.isArray(sparkline) || sparkline.length < periods + 1) return null;
  const latest = sparkline[sparkline.length - 1];
  const base = sparkline[sparkline.length - 1 - periods];
  if (!Number.isFinite(latest) || !Number.isFinite(base) || base <= 0) return null;
  return ((latest - base) / base) * 100;
}

/** 市場全体の N 営業日リターン中央値（%）。相対強度の基準値。 */
export function marketMedianReturn(stocks: StockItem[], periods = 25): number | null {
  const values = stocks
    .map((s) => trailingReturnPct(s.sparkline, periods))
    .filter((v): v is number => v != null)
    .sort((a, b) => a - b);
  if (!values.length) return null;
  const mid = Math.floor(values.length / 2);
  return values.length % 2 ? values[mid] : (values[mid - 1] + values[mid]) / 2;
}

export function exportStocksToCsv(stocks: StockItem[], filename: string): void {
  const headers = [
    "コード",
    "銘柄名",
    "株価基準日",
    "市場",
    "業種",
    "株価",
    "前日比(%)",
    "時価総額(億円)",
    "売買代金(億円)",
    "52週高値乖離(%)",
    "出来高倍率(20日)",
    "保ち合い値幅(%)",
    "25日リターン(%)",
    "配当利回り(%)",
    "配当性向(%)",
    "自己資本比率（概算）(%)",
    "非減配年数",
    "PER",
    "PBR",
    "利益成長率（Yahoo）(%)",
  ];
  const rows = stocks.map((s) => [
    s.code,
    `"${s.name.replace(/"/g, '""')}"`,
    s.quoteDate ?? "",
    s.market,
    `"${s.sector}"`,
    s.price,
    s.changePct,
    s.marketCapOku,
    s.turnoverOku,
    s.distanceFromHighPct,
    s.volumeRatio20d,
    s.consolidationRangePct,
    trailingReturnPct(s.sparkline, 25) ?? "",
    s.dividendYieldPct,
    s.payoutRatioPct,
    s.equityRatioPct,
    s.consecutiveNonCutYears,
    s.per ?? "",
    s.pbr ?? "",
    s.opProfitGrowthPct,
  ]);
  const bom = "\uFEFF";
  const csvContent = bom + [headers.join(","), ...rows.map((r) => r.join(","))].join("\n");
  const blob = new Blob([csvContent], { type: "text/csv;charset=utf-8;" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  a.click();
  URL.revokeObjectURL(url);
}

