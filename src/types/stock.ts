export type MarketType = "プライム" | "スタンダード" | "グロース";

export interface StockItem {
  code: string;
  jquantsCode: string;
  name: string;
  market: MarketType | string;
  sector: string;
  price: number;
  quoteDate?: string;
  changePct: number | null;
  marketCapOku: number | null;
  turnoverOku: number | null;
  // 新高値ブレイク投資（DUKE。式）向け指標
  high52w: number | null;
  distanceFromHighPct: number | null;
  is52wHighBreak: boolean;
  volumeRatio20d: number | null;
  consolidationRangePct: number | null;
  breakoutCount: number | null;
  // 配当ちゅりおさん向け指標
  dividendYieldPct: number | null;
  payoutRatioPct: number | null;
  equityRatioPct: number | null;
  consecutiveNonCutYears: number | null;
  // 共通ファンダメンタル指標
  per: number | null;
  pbr: number | null;
  roePct: number | null;
  opMarginPct: number | null;
  salesGrowthPct: number | null;
  opProfitGrowthPct: number | null;
  bigChangeNote: string;
  sparkline: number[];
}

export interface SentimentComponent {
  key: string;
  label: string;
  weight: number;
  unit: string;
  description: string;
  raw: number | null;
  score: number | null;
}

export interface SentimentPoint {
  date: string;
  score: number;
  coverage: number;
}

export interface MarketSentiment {
  version: number;
  method: string;
  asOf: string;
  score: number;
  label: string;
  zone: string;
  coverage: number;
  components: SentimentComponent[];
  history: SentimentPoint[];
  universeSize: number;
  tradingDays: number;
  provisional: boolean;
}

export interface ScreeningDataset {
  updatedAt: string;
  marketDate: string;
  source: "sample" | "jquants" | "yahoo";
  totalCount: number;
  schemaVersion?: number;
  universeDate?: string;
  expectedCount?: number;
  freshCount?: number;
  missingCount?: number;
  sentiment?: MarketSentiment | null;
  stocks: StockItem[];
}

export type ScreenerTabId = "all" | "breakout" | "dividend" | "watchlist";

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

