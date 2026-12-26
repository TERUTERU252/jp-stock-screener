export type MarketType = "プライム" | "スタンダード" | "グロース";

export interface StockItem {
  code: string;
  jquantsCode: string;
  name: string;
  market: MarketType | string;
  sector: string;
  price: number;
  changePct: number;
  marketCapOku: number;
  turnoverOku: number;
  // 新高値ブレイク投資（DUKE。式）向け指標
  high52w: number;
  distanceFromHighPct: number;
  is52wHighBreak: boolean;
  volumeRatio20d: number;
  consolidationRangePct: number;
  breakoutCount: number;
  // 配当ちゅりおさん向け指標
  dividendYieldPct: number;
  payoutRatioPct: number;
  equityRatioPct: number;
  consecutiveNonCutYears: number;
  // 共通ファンダメンタル指標
  per: number | null;
  pbr: number | null;
  roePct: number | null;
  opMarginPct: number;
  salesGrowthPct: number;
  opProfitGrowthPct: number;
  bigChangeNote: string;
  sparkline: number[];
}

export interface ScreeningDataset {
  updatedAt: string;
  marketDate: string;
  source: "sample" | "jquants" | "yahoo";
  totalCount: number;
  stocks: StockItem[];
}

export type ScreenerTabId = "breakout" | "dividend" | "watchlist";

export interface BreakoutFilters {
  market: "ALL" | MarketType;
  onlyHighBreak: boolean;
  maxDistanceFromHighPct: number;
  minVolumeRatio: number;
  maxConsolidationRangePct: number;
  maxBreakoutCount: number;
  minTurnoverOku: number;
  minOpProfitGrowthPct: number;
}

export interface DividendFilters {
  market: "ALL" | MarketType;
  minYieldPct: number;
  maxYieldPct: number;
  maxPayoutRatioPct: number;
  minEquityRatioPct: number;
  minNonCutYears: number;
  minMarketCapOku: number;
  requirePositiveGrowth: boolean;
}

export type SortDirection = "asc" | "desc";
