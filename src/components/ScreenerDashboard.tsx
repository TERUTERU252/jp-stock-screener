"use client";

import React, { useEffect, useMemo, useState } from "react";
import {
  TrendingUp,
  Coins,
  Star,
  Search,
  RotateCcw,
  Download,
  Database,
  SlidersHorizontal,
  ArrowUpDown,
  ChevronUp,
  ChevronDown,
  Sparkles,
} from "lucide-react";
import {
  BreakoutFilters,
  DividendFilters,
  MarketType,
  ScreenerTabId,
  ScreeningDataset,
  SortDirection,
  StockItem,
} from "@/types/stock";
import {
  DEFAULT_BREAKOUT_FILTERS,
  DEFAULT_DIVIDEND_FILTERS,
  computeBreakoutScore,
  computeDividendScore,
  exportStocksToCsv,
  filterBreakoutStocks,
  filterDividendStocks,
  marketMedianReturn,
  trailingReturnPct,
} from "@/lib/screener";
import { sentimentTone } from "@/lib/sentiment";
import { Sparkline } from "./Sparkline";
import { StockDetailModal } from "./StockDetailModal";
import { JQuantsGuideModal } from "./JQuantsGuideModal";
import { MarketSentimentCard } from "./MarketSentimentCard";
import { Markets } from "./QQQ";
import { SectorHeatmap } from "./SectorHeatmap";

interface ScreenerDashboardProps {
  dataset: ScreeningDataset;
}

type SortKey =
  | "score"
  | "price"
  | "changePct"
  | "distanceFromHighPct"
  | "volumeRatio20d"
  | "consolidationRangePct"
  | "opProfitGrowthPct"
  | "dividendYieldPct"
  | "payoutRatioPct"
  | "equityRatioPct"
  | "consecutiveNonCutYears"
  | "marketCapOku"
  | "ret25Pct";

const WATCHLIST_STORAGE_KEY = "jp-screener-watchlist-v1";
const BREAKOUT_FILTERS_KEY = "jp-screener-breakout-filters-v1";
const DIVIDEND_FILTERS_KEY = "jp-screener-dividend-filters-v1";

function readFromStorage<T>(key: string, fallback: T): T {
  if (typeof window === "undefined") return fallback;
  try {
    const raw = window.localStorage.getItem(key);
    return raw ? (JSON.parse(raw) as T) : fallback;
  } catch {
    return fallback;
  }
}

export function ScreenerDashboard({ dataset }: ScreenerDashboardProps) {
  const [activeTab, setActiveTab] = useState<ScreenerTabId>("all");
  const [query, setQuery] = useState("");
  const [pageIndex, setPageIndex] = useState(0);
  const [showFilters, setShowFilters] = useState(true);
  const [breakoutFilters, setBreakoutFilters] = useState<BreakoutFilters>(() =>
    readFromStorage(BREAKOUT_FILTERS_KEY, DEFAULT_BREAKOUT_FILTERS)
  );
  const [dividendFilters, setDividendFilters] = useState<DividendFilters>(() =>
    readFromStorage(DIVIDEND_FILTERS_KEY, DEFAULT_DIVIDEND_FILTERS)
  );
  const [watchlistCodes, setWatchlistCodes] = useState<string[]>(() =>
    readFromStorage(WATCHLIST_STORAGE_KEY, ["6526", "8316", "2914"])
  );
  const [sortKey, setSortKey] = useState<SortKey>("price");
  const [sortDir, setSortDir] = useState<SortDirection>("desc");
  const [selectedStock, setSelectedStock] = useState<StockItem | null>(null);
  const [showJQuantsModal, setShowJQuantsModal] = useState(false);

  useEffect(() => {
    try {
      localStorage.setItem(WATCHLIST_STORAGE_KEY, JSON.stringify(watchlistCodes));
    } catch {
      // ignore
    }
  }, [watchlistCodes]);

  useEffect(() => {
    try {
      localStorage.setItem(BREAKOUT_FILTERS_KEY, JSON.stringify(breakoutFilters));
    } catch {
      // ignore
    }
  }, [breakoutFilters]);

  useEffect(() => {
    try {
      localStorage.setItem(DIVIDEND_FILTERS_KEY, JSON.stringify(dividendFilters));
    } catch {
      // ignore
    }
  }, [dividendFilters]);

  const toggleStar = (code: string) => {
    setWatchlistCodes((prev) =>
      prev.includes(code) ? prev.filter((c) => c !== code) : [...prev, code]
    );
  };

  const freshStocks = useMemo(() => dataset.stocks.filter(s => !s.quoteDate || s.quoteDate === dataset.marketDate), [dataset.stocks, dataset.marketDate]);

  // 25営業日リターン（sparkline から算出）と市場中央値。相対強度の基準に使う。
  const ret25Map = useMemo(() => {
    const map = new Map<string, number>();
    for (const s of dataset.stocks) {
      const ret = trailingReturnPct(s.sparkline, 25);
      if (ret != null) map.set(s.code, ret);
    }
    return map;
  }, [dataset.stocks]);

  const marketRet25 = useMemo(() => marketMedianReturn(freshStocks, 25), [freshStocks]);

  const sectorStats = useMemo(() => {
    type Acc = { sector: string; count: number; retSum: number; retCount: number; highBreak: number };
    const map = new Map<string, Acc>();
    for (const s of freshStocks) {
      const key = s.sector || "不明";
      const row = map.get(key) ?? { sector: key, count: 0, retSum: 0, retCount: 0, highBreak: 0 };
      row.count += 1;
      if (s.is52wHighBreak) row.highBreak += 1;
      const ret = ret25Map.get(s.code);
      if (ret != null) {
        row.retSum += ret;
        row.retCount += 1;
      }
      map.set(key, row);
    }
    return [...map.values()].map((row) => ({
      sector: row.sector,
      count: row.count,
      highBreakCount: row.highBreak,
      avgRet25Pct: row.retCount ? row.retSum / row.retCount : null,
      avgChangePct: null,
    }));
  }, [freshStocks, ret25Map]);
  const allHits = useMemo(() => {
    const q = query.trim().toLowerCase();
    return dataset.stocks.filter(s => !q || [s.code, s.name, s.sector].some(x => x.toLowerCase().includes(q)));
  }, [dataset.stocks, query]);
  const breakoutHits = useMemo(
    () => filterBreakoutStocks(freshStocks, breakoutFilters, query),
    [freshStocks, breakoutFilters, query]
  );

  const dividendHits = useMemo(
    () => filterDividendStocks(freshStocks, dividendFilters, query),
    [freshStocks, dividendFilters, query]
  );

  const watchlistHits = useMemo(() => {
    const q = query.trim().toLowerCase();
    return dataset.stocks.filter((s) => {
      if (!watchlistCodes.includes(s.code)) return false;
      if (!q) return true;
      return (
        s.code.toLowerCase().includes(q) ||
        s.name.toLowerCase().includes(q) ||
        s.sector.toLowerCase().includes(q)
      );
    });
  }, [dataset.stocks, watchlistCodes, query]);

  const currentList = useMemo(() => {
    const base =
      activeTab === "breakout"
        ? breakoutHits
        : activeTab === "dividend"
          ? dividendHits
          : activeTab === "all" ? allHits : watchlistHits;

    const sorted = [...base].sort((a, b) => {
      const getValue = (item: StockItem): number | null => {
        if (sortKey === "score") {
          return activeTab === "dividend"
            ? computeDividendScore(item)
            : computeBreakoutScore(item);
        }
        if (sortKey === "ret25Pct") return ret25Map.get(item.code) ?? null;
        return (item as unknown as Record<string, number | null>)[sortKey] ?? null;
      };
      const av = getValue(a), bv = getValue(b);
      if (av == null || bv == null) return av == null ? (bv == null ? 0 : 1) : -1;
      const diff = av - bv;
      return sortDir === "asc" ? diff : -diff;
    });
    return sorted;
  }, [activeTab, breakoutHits, dividendHits, watchlistHits, allHits, sortKey, sortDir, ret25Map]);

  const pageSize = 100;
  const pageCount = Math.max(1, Math.ceil(currentList.length / pageSize));
  const page = Math.min(pageIndex, pageCount - 1);
  const pageRows = currentList.slice(page * pageSize, (page + 1) * pageSize);

  const handleSort = (key: SortKey) => {
    setPageIndex(0);
    if (sortKey === key) {
      setSortDir((prev) => (prev === "desc" ? "asc" : "desc"));
    } else {
      setSortKey(key);
      setSortDir("desc");
    }
  };

  const sectorSummary = useMemo(() => {
    const counts = new Map<string, number>();
    for (const s of currentList) {
      counts.set(s.sector, (counts.get(s.sector) || 0) + 1);
    }
    return [...counts.entries()]
      .sort((a, b) => b[1] - a[1])
      .slice(0, 3);
  }, [currentList]);

  const avgMetric = useMemo(() => {
    if (currentList.length === 0) return { label: "-", value: "-" };
    if (activeTab === "breakout") {
      const avgVol =
        currentList.reduce((sum, s) => sum + (s.volumeRatio20d ?? 0), 0) / currentList.length;
      return { label: "平均出来高倍率", value: `${avgVol.toFixed(2)}倍` };
    }
    const yields = currentList.map(s => s.dividendYieldPct).filter((v): v is number => v != null);
    const avgYield = yields.length ? yields.reduce((sum, v) => sum + v, 0) / yields.length : null;
    return { label: "平均配当利回り", value: avgYield == null ? "-" : `${avgYield.toFixed(2)}%` };
  }, [currentList, activeTab]);

  const renderSortIcon = (key: SortKey) => {
    if (sortKey !== key) return <ArrowUpDown className="h-3.5 w-3.5 opacity-40" />;
    return sortDir === "desc" ? (
      <ChevronDown className="h-3.5 w-3.5 text-indigo-600" />
    ) : (
      <ChevronUp className="h-3.5 w-3.5 text-indigo-600" />
    );
  };

  return (
    <div className="min-h-screen bg-slate-50 text-slate-900">
      {/* Top Header */}
      <header className="border-b border-slate-800 bg-slate-950 text-white">
        <div className="mx-auto flex max-w-7xl flex-col gap-4 px-4 py-5 sm:px-6 lg:flex-row lg:items-center lg:justify-between">
          <div>
            <div className="flex items-center gap-2.5">
              <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-gradient-to-br from-emerald-400 to-indigo-500 text-slate-950 shadow-sm">
                <Sparkles className="h-5 w-5" />
              </div>
              <div>
                <h1 className="text-lg font-bold tracking-tight sm:text-xl">
                  日本株マルチ・スクリーナー
                </h1>
                <p className="text-xs text-slate-400">
                  東証3市場を毎日スクリーニング
                </p>
              </div>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {dataset.sentiment && (
              <span
                className={`inline-flex items-center gap-1.5 rounded-lg border px-3 py-2 text-xs font-semibold ${
                  sentimentTone(dataset.sentiment.score).chip
                }`}
                title="日本版グリード指数（JP Fear & Greed）"
              >
                <Sparkles className="h-3.5 w-3.5" />
                地合い {dataset.sentiment.score}・{dataset.sentiment.label}
              </span>
            )}
            <button
              type="button"
              onClick={() => setShowJQuantsModal(true)}
              className="order-last lg:order-none inline-flex flex-wrap items-center gap-x-2 gap-y-1 rounded-lg border border-slate-700 bg-slate-900 px-3 py-2 text-xs font-medium text-slate-200 transition hover:bg-slate-800"
            >
              <Database className="h-3.5 w-3.5 text-emerald-400" />
              <span>基準日: {dataset.marketDate}</span>
              <span>取得 {dataset.stocks.length.toLocaleString()}{dataset.expectedCount != null ? ` / ${dataset.expectedCount.toLocaleString()}` : ""}銘柄</span>
              <span
                className={`rounded-full px-2 py-0.5 text-[10px] font-bold ${
                  dataset.source === "jquants" || dataset.source === "yahoo"
                    ? "bg-emerald-500/20 text-emerald-300"
                    : "bg-amber-500/20 text-amber-300"
                }`}
              >
                {dataset.source === "jquants"
                  ? "J-Quants"
                  : dataset.source === "yahoo"
                    ? "Yahoo Finance"
                    : "サンプル"}
              </span>
            </button>

            <button
              type="button"
              onClick={() =>
                exportStocksToCsv(
                  currentList,
                  `screening-${activeTab}-${dataset.marketDate}.csv`
                )
              }
              disabled={currentList.length === 0}
              className="inline-flex items-center gap-1.5 rounded-lg bg-indigo-600 px-3.5 py-2 text-xs font-semibold text-white transition hover:bg-indigo-500 disabled:cursor-not-allowed disabled:opacity-40"
            >
              <Download className="h-3.5 w-3.5" />
              CSV出力
            </button>
          </div>
        </div>

        {/* Strategy Tabs */}
        <div className="mx-auto max-w-7xl px-4 sm:px-6">
          <nav className="-mb-px grid grid-cols-4 sm:flex sm:gap-2 sm:overflow-x-auto" aria-label="スクリーニング戦略タブ">
            <button type="button" onClick={() => { setActiveTab("all"); setSortKey("price"); setSortDir("desc"); setPageIndex(0); }} className={`flex min-w-0 flex-col items-center gap-1 whitespace-nowrap border-b-2 px-1 py-2.5 text-[11px] font-semibold sm:shrink-0 sm:flex-row sm:gap-2 sm:px-4 sm:py-3 sm:text-sm ${activeTab === "all" ? "border-indigo-400 text-indigo-300" : "border-transparent text-slate-400"}`}>
              <Database className="hidden h-4 w-4 sm:block" /> 全銘柄
              <span className="rounded-full bg-slate-800 px-2 py-0.5 text-xs tabular-nums text-slate-200">{allHits.length.toLocaleString()}</span>
            </button>
            <button
              type="button"
              onClick={() => {
                setActiveTab("breakout");
                setPageIndex(0);
                setSortKey("score");
                setSortDir("desc");
              }}
              className={`flex min-w-0 flex-col items-center gap-1 whitespace-nowrap border-b-2 px-1 py-2.5 text-[11px] font-semibold sm:shrink-0 sm:flex-row sm:gap-2 sm:px-4 sm:py-3 sm:text-sm transition ${
                activeTab === "breakout"
                  ? "border-emerald-400 text-emerald-300"
                  : "border-transparent text-slate-400 hover:border-slate-700 hover:text-slate-200"
              }`}
            >
              <TrendingUp className="hidden h-4 w-4 sm:block" />
              <span>新高値ブレイク<span className="hidden lg:inline">投資（DUKE。式）</span></span>
              <span className="rounded-full bg-slate-800 px-2 py-0.5 text-xs tabular-nums text-slate-200">
                {breakoutHits.length}
              </span>
            </button>

            <button
              type="button"
              onClick={() => {
                setActiveTab("dividend");
                setPageIndex(0);
                setSortKey("score");
                setSortDir("desc");
              }}
              className={`flex min-w-0 flex-col items-center gap-1 whitespace-nowrap border-b-2 px-1 py-2.5 text-[11px] font-semibold sm:shrink-0 sm:flex-row sm:gap-2 sm:px-4 sm:py-3 sm:text-sm transition ${
                activeTab === "dividend"
                  ? "border-amber-400 text-amber-300"
                  : "border-transparent text-slate-400 hover:border-slate-700 hover:text-slate-200"
              }`}
            >
              <Coins className="hidden h-4 w-4 sm:block" />
              <span><span className="hidden lg:inline">配当ちゅりおさん（</span>高配当株<span className="hidden lg:inline">）</span></span>
              <span className="rounded-full bg-slate-800 px-2 py-0.5 text-xs tabular-nums text-slate-200">
                {dividendHits.length}
              </span>
            </button>

            <button
              type="button"
              onClick={() => {
                setActiveTab("watchlist");
                setPageIndex(0);
                setSortKey("score");
                setSortDir("desc");
              }}
              className={`flex min-w-0 flex-col items-center gap-1 whitespace-nowrap border-b-2 px-1 py-2.5 text-[11px] font-semibold sm:shrink-0 sm:flex-row sm:gap-2 sm:px-4 sm:py-3 sm:text-sm transition ${
                activeTab === "watchlist"
                  ? "border-indigo-400 text-indigo-300"
                  : "border-transparent text-slate-400 hover:border-slate-700 hover:text-slate-200"
              }`}
            >
              <Star className="hidden h-4 w-4 sm:block" />
              <span>ウォッチリスト<span className="hidden lg:inline">（比較）</span></span>
              <span className="rounded-full bg-slate-800 px-2 py-0.5 text-xs tabular-nums text-slate-200">
                {watchlistHits.length}
              </span>
            </button>
          </nav>
        </div>
      </header>

      <main className="mx-auto max-w-7xl space-y-5 px-4 py-6 sm:px-6">
        <Markets>
        {dataset.source === "yahoo" && dataset.expectedCount == null && <div className="rounded-lg border border-amber-200 bg-amber-50 p-3 text-xs text-amber-900">旧形式の取得データです。全銘柄の新しい取得結果は日次更新が完了した後に表示されます。</div>}
        {dataset.expectedCount != null && <div className="rounded-lg border border-slate-200 bg-white p-3 text-xs text-slate-600">JPX銘柄一覧: {dataset.universeDate}　取得 {dataset.stocks.length.toLocaleString()} / {dataset.expectedCount.toLocaleString()}　未取得 {dataset.missingCount?.toLocaleString()}　基準日一致 {dataset.freshCount?.toLocaleString()}。基準日が異なる銘柄は全銘柄・ウォッチリストのみ表示します。未確認の指標は「—」で表示します。</div>}

        <MarketSentimentCard
          sentiment={dataset.sentiment ?? null}
          marketDate={dataset.marketDate}
          totalStocks={dataset.stocks.length}
        />

        <SectorHeatmap rows={sectorStats} marketDate={dataset.marketDate} />
        {/* KPI Strip + Search */}
        <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:col-span-7">
            <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-xs">
              <div className="text-xs font-medium text-slate-500">抽出銘柄数</div>
              <div className="mt-1 text-2xl font-bold tabular-nums text-slate-900">
                {currentList.length.toLocaleString()}
                <span className="ml-1 text-xs font-normal text-slate-400">
                  / {dataset.stocks.length.toLocaleString()}社
                </span>
              </div>
            </div>

            <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-xs">
              <div className="text-xs font-medium text-slate-500">{avgMetric.label}</div>
              <div className="mt-1 text-2xl font-bold tabular-nums text-slate-900">
                {avgMetric.value}
              </div>
            </div>

            <div className="col-span-2 rounded-xl border border-slate-200 bg-white p-4 shadow-xs sm:col-span-1">
              <div className="text-xs font-medium text-slate-500">上位セクター</div>
              <div className="mt-1.5 flex flex-wrap gap-1">
                {sectorSummary.length > 0 ? (
                  sectorSummary.map(([sector, count]) => (
                    <span
                      key={sector}
                      className="rounded-md bg-slate-100 px-1.5 py-0.5 text-[11px] font-medium text-slate-700"
                    >
                      {sector} ({count})
                    </span>
                  ))
                ) : (
                  <span className="text-xs text-slate-400">該当なし</span>
                )}
              </div>
            </div>
          </div>

          <div className="flex items-center gap-2 lg:col-span-5">
            <div className="relative min-w-0 flex-1">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
              <input
                type="text"
                value={query}
                onChange={(e) => { setQuery(e.target.value); setPageIndex(0); }}
                placeholder="銘柄コード・銘柄名・業種で絞り込み..."
                className="w-full rounded-xl border border-slate-200 bg-white py-2.5 pl-9 pr-4 text-sm text-slate-900 shadow-xs outline-none transition focus:border-indigo-500 focus:ring-2 focus:ring-indigo-500/20"
              />
            </div>

            {(activeTab === "breakout" || activeTab === "dividend") && (
              <button
                type="button"
                onClick={() => setShowFilters((v) => !v)}
                className={`inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-xl border px-3.5 py-2.5 text-xs font-semibold shadow-xs transition ${
                  showFilters
                    ? "border-indigo-200 bg-indigo-50 text-indigo-700"
                    : "border-slate-200 bg-white text-slate-700 hover:bg-slate-50"
                }`}
              >
                <SlidersHorizontal className="h-4 w-4" />
                条件調整
              </button>
            )}
          </div>
        </div>

        {/* Filter Controls */}
        {showFilters && activeTab === "breakout" && (
          <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs">
            <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
              <div>
                <h2 className="text-sm font-bold text-slate-900">
                  新高値ブレイク投資（DUKE。式）スクリーニング条件
                </h2>
                <p className="text-xs text-slate-500">
                  52週高値付近・出来高急増・保ち合いからの初動ブレイク＋業績成長銘柄を抽出します
                </p>
              </div>
              <button
                type="button"
                onClick={() => setBreakoutFilters(DEFAULT_BREAKOUT_FILTERS)}
                className="inline-flex items-center gap-1 rounded-lg border border-slate-200 px-2.5 py-1.5 text-xs font-medium text-slate-600 hover:bg-slate-50"
              >
                <RotateCcw className="h-3.5 w-3.5" />
                初期条件に戻す
              </button>
            </div>

            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
              <div>
                <label className="block text-xs font-semibold text-slate-700">市場区分</label>
                <select
                  value={breakoutFilters.market}
                  onChange={(e) =>
                    setBreakoutFilters((f) => ({
                      ...f,
                      market: e.target.value as "ALL" | MarketType,
                    }))
                  }
                  className="mt-1.5 w-full rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-xs font-medium text-slate-800"
                >
                  <option value="ALL">すべて（プライム/スタンダード/グロース）</option>
                  <option value="プライム">プライム</option>
                  <option value="スタンダード">スタンダード</option>
                  <option value="グロース">グロース</option>
                </select>
              </div>

              <div>
                <div className="flex justify-between text-xs font-semibold text-slate-700">
                  <span>52週高値からの乖離</span>
                  <span className="font-mono text-emerald-700">
                    -{breakoutFilters.maxDistanceFromHighPct.toFixed(1)}%以内
                  </span>
                </div>
                <input
                  type="range"
                  min={0.5}
                  max={15}
                  step={0.5}
                  value={breakoutFilters.maxDistanceFromHighPct}
                  onChange={(e) =>
                    setBreakoutFilters((f) => ({
                      ...f,
                      maxDistanceFromHighPct: Number(e.target.value),
                    }))
                  }
                  className="mt-2 w-full accent-emerald-600"
                />
              </div>

              <div>
                <div className="flex justify-between text-xs font-semibold text-slate-700">
                  <span>出来高倍率 (20日平均比)</span>
                  <span className="font-mono text-emerald-700">
                    {breakoutFilters.minVolumeRatio.toFixed(1)}倍以上
                  </span>
                </div>
                <input
                  type="range"
                  min={1.0}
                  max={4.0}
                  step={0.1}
                  value={breakoutFilters.minVolumeRatio}
                  onChange={(e) =>
                    setBreakoutFilters((f) => ({
                      ...f,
                      minVolumeRatio: Number(e.target.value),
                    }))
                  }
                  className="mt-2 w-full accent-emerald-600"
                />
              </div>

              <div>
                <div className="flex justify-between text-xs font-semibold text-slate-700">
                  <span>保ち合い値幅上限</span>
                  <span className="font-mono text-emerald-700">
                    {breakoutFilters.maxConsolidationRangePct}%以下
                  </span>
                </div>
                <input
                  type="range"
                  min={10}
                  max={40}
                  step={1}
                  value={breakoutFilters.maxConsolidationRangePct}
                  onChange={(e) =>
                    setBreakoutFilters((f) => ({
                      ...f,
                      maxConsolidationRangePct: Number(e.target.value),
                    }))
                  }
                  className="mt-2 w-full accent-emerald-600"
                />
              </div>

              <div>
                <div className="flex justify-between text-xs font-semibold text-slate-700">
                  <span>最低売買代金</span>
                  <span className="font-mono text-emerald-700">
                    {breakoutFilters.minTurnoverOku}億円以上
                  </span>
                </div>
                <input
                  type="range"
                  min={0}
                  max={100}
                  step={1}
                  value={breakoutFilters.minTurnoverOku}
                  onChange={(e) =>
                    setBreakoutFilters((f) => ({
                      ...f,
                      minTurnoverOku: Number(e.target.value),
                    }))
                  }
                  className="mt-2 w-full accent-emerald-600"
                />
              </div>

              <div>
                <div className="flex justify-between text-xs font-semibold text-slate-700">
                  <span>最低利益成長率（Yahoo）</span>
                  <span className="font-mono text-emerald-700">
                    +{breakoutFilters.minOpProfitGrowthPct}%以上
                  </span>
                </div>
                <input
                  type="range"
                  min={-20}
                  max={50}
                  step={5}
                  value={breakoutFilters.minOpProfitGrowthPct}
                  onChange={(e) =>
                    setBreakoutFilters((f) => ({
                      ...f,
                      minOpProfitGrowthPct: Number(e.target.value),
                    }))
                  }
                  className="mt-2 w-full accent-emerald-600"
                />
              </div>

              <div className="flex items-end pb-1">
                <label className="inline-flex cursor-pointer items-center gap-2 text-xs font-semibold text-slate-700">
                  <input
                    type="checkbox"
                    checked={breakoutFilters.onlyHighBreak}
                    onChange={(e) =>
                      setBreakoutFilters((f) => ({ ...f, onlyHighBreak: e.target.checked }))
                    }
                    className="h-4 w-4 rounded border-slate-300 text-emerald-600 focus:ring-emerald-500"
                  />
                  52週高値ブレイク銘柄のみ
                </label>
              </div>
            </div>
          </section>
        )}

        {showFilters && activeTab === "dividend" && (
          <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs">
            <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
              <div>
                <h2 className="text-sm font-bold text-slate-900">
                  配当ちゅりおさん（高配当・増配・財務健全）スクリーニング条件
                </h2>
                <p className="text-xs text-slate-500">
                  減配リスクの低い優良高配当株を「利回り・配当性向・自己資本比率（概算）・時価総額」で抽出します
                </p>
              </div>
              <button
                type="button"
                onClick={() => setDividendFilters(DEFAULT_DIVIDEND_FILTERS)}
                className="inline-flex items-center gap-1 rounded-lg border border-slate-200 px-2.5 py-1.5 text-xs font-medium text-slate-600 hover:bg-slate-50"
              >
                <RotateCcw className="h-3.5 w-3.5" />
                初期条件に戻す
              </button>
            </div>

            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
              <div>
                <label className="block text-xs font-semibold text-slate-700">市場区分</label>
                <select
                  value={dividendFilters.market}
                  onChange={(e) =>
                    setDividendFilters((f) => ({
                      ...f,
                      market: e.target.value as "ALL" | MarketType,
                    }))
                  }
                  className="mt-1.5 w-full rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-xs font-medium text-slate-800"
                >
                  <option value="ALL">すべて</option>
                  <option value="プライム">プライム</option>
                  <option value="スタンダード">スタンダード</option>
                  <option value="グロース">グロース</option>
                </select>
              </div>

              <div>
                <div className="flex justify-between text-xs font-semibold text-slate-700">
                  <span>最低配当利回り</span>
                  <span className="font-mono text-amber-700">
                    {dividendFilters.minYieldPct.toFixed(1)}%以上
                  </span>
                </div>
                <input
                  type="range"
                  min={2.0}
                  max={5.5}
                  step={0.1}
                  value={dividendFilters.minYieldPct}
                  onChange={(e) =>
                    setDividendFilters((f) => ({
                      ...f,
                      minYieldPct: Number(e.target.value),
                    }))
                  }
                  className="mt-2 w-full accent-amber-700"
                />
              </div>

              <div>
                <div className="flex justify-between text-xs font-semibold text-slate-700">
                  <span>配当性向の上限</span>
                  <span className="font-mono text-amber-700">
                    {dividendFilters.maxPayoutRatioPct}%以下
                  </span>
                </div>
                <input
                  type="range"
                  min={25}
                  max={80}
                  step={5}
                  value={dividendFilters.maxPayoutRatioPct}
                  onChange={(e) =>
                    setDividendFilters((f) => ({
                      ...f,
                      maxPayoutRatioPct: Number(e.target.value),
                    }))
                  }
                  className="mt-2 w-full accent-amber-700"
                />
              </div>

              <div>
                <div className="flex justify-between text-xs font-semibold text-slate-700">
                  <span>最低自己資本比率（概算）</span>
                  <span className="font-mono text-amber-700">
                    {dividendFilters.minEquityRatioPct}%以上
                  </span>
                </div>
                <input
                  type="range"
                  min={20}
                  max={70}
                  step={5}
                  value={dividendFilters.minEquityRatioPct}
                  onChange={(e) =>
                    setDividendFilters((f) => ({
                      ...f,
                      minEquityRatioPct: Number(e.target.value),
                    }))
                  }
                  className="mt-2 w-full accent-amber-700"
                />
              </div>

              <div>
                <div className="flex justify-between text-xs font-semibold text-slate-700">
                  <span>最低非減配年数</span>
                  <span className="font-mono text-amber-700">
                    {dividendFilters.minNonCutYears}年以上
                  </span>
                </div>
                <input
                  type="range"
                  min={0}
                  max={15}
                  step={1}
                  value={dividendFilters.minNonCutYears}
                  onChange={(e) =>
                    setDividendFilters((f) => ({
                      ...f,
                      minNonCutYears: Number(e.target.value),
                    }))
                  }
                  className="mt-2 w-full accent-amber-700"
                />
              </div>

              <div>
                <div className="flex justify-between text-xs font-semibold text-slate-700">
                  <span>最低時価総額</span>
                  <span className="font-mono text-amber-700">
                    {dividendFilters.minMarketCapOku.toLocaleString()}億円以上
                  </span>
                </div>
                <input
                  type="range"
                  min={100}
                  max={5000}
                  step={100}
                  value={dividendFilters.minMarketCapOku}
                  onChange={(e) =>
                    setDividendFilters((f) => ({
                      ...f,
                      minMarketCapOku: Number(e.target.value),
                    }))
                  }
                  className="mt-2 w-full accent-amber-700"
                />
              </div>

              <div className="flex items-end pb-1">
                <label className="inline-flex cursor-pointer items-center gap-2 text-xs font-semibold text-slate-700">
                  <input
                    type="checkbox"
                    checked={dividendFilters.requirePositiveGrowth}
                    onChange={(e) =>
                      setDividendFilters((f) => ({
                        ...f,
                        requirePositiveGrowth: e.target.checked,
                      }))
                    }
                    className="h-4 w-4 rounded border-slate-300 text-amber-600 focus:ring-amber-500"
                  />
                  利益成長プラスのみ
                </label>
              </div>
            </div>
          </section>
        )}

        {/* Screening Results Table */}
        <section className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-xs">
          <div className="overflow-x-auto">
            <table className="w-full border-collapse text-left text-sm">
              <thead className="whitespace-nowrap border-b border-slate-200 bg-slate-50/90 text-xs font-semibold text-slate-600">
                <tr>
                  <th className="w-10 px-3 py-3.5 text-center">★</th>
                  <th className="px-3 py-3.5">銘柄</th>
                  <th className="px-3 py-3.5 text-right">
                    <button
                      type="button"
                      onClick={() => handleSort("price")}
                      className="inline-flex items-center gap-1 hover:text-slate-900"
                    >
                      株価 / 前日比 {renderSortIcon("price")}
                    </button>
                  </th>
                  <th className="px-3 py-3.5">30日推移</th>
                  <th className="px-3 py-3.5 text-right">
                    <button
                      type="button"
                      onClick={() => handleSort("ret25Pct")}
                      className="inline-flex items-center gap-1 hover:text-slate-900"
                    >
                      25日リターン {renderSortIcon("ret25Pct")}
                    </button>
                  </th>

                  {activeTab === "breakout" && (
                    <>
                      <th className="px-3 py-3.5 text-right">
                        <button
                          type="button"
                          onClick={() => handleSort("distanceFromHighPct")}
                          className="inline-flex items-center gap-1 hover:text-slate-900"
                        >
                          52週高値乖離 {renderSortIcon("distanceFromHighPct")}
                        </button>
                      </th>
                      <th className="px-3 py-3.5 text-right">
                        <button
                          type="button"
                          onClick={() => handleSort("volumeRatio20d")}
                          className="inline-flex items-center gap-1 hover:text-slate-900"
                        >
                          出来高倍率 {renderSortIcon("volumeRatio20d")}
                        </button>
                      </th>
                      <th className="px-3 py-3.5 text-right">
                        <button
                          type="button"
                          onClick={() => handleSort("consolidationRangePct")}
                          className="inline-flex items-center gap-1 hover:text-slate-900"
                        >
                          保ち合い幅 {renderSortIcon("consolidationRangePct")}
                        </button>
                      </th>
                      <th className="px-3 py-3.5 text-right">
                        <button
                          type="button"
                          onClick={() => handleSort("opProfitGrowthPct")}
                          className="inline-flex items-center gap-1 hover:text-slate-900"
                        >
                          利益成長率（Yahoo） {renderSortIcon("opProfitGrowthPct")}
                        </button>
                      </th>
                    </>
                  )}

                  {activeTab === "dividend" && (
                    <>
                      <th className="px-3 py-3.5 text-right">
                        <button
                          type="button"
                          onClick={() => handleSort("dividendYieldPct")}
                          className="inline-flex items-center gap-1 hover:text-slate-900"
                        >
                          配当利回り {renderSortIcon("dividendYieldPct")}
                        </button>
                      </th>
                      <th className="px-3 py-3.5 text-right">
                        <button
                          type="button"
                          onClick={() => handleSort("payoutRatioPct")}
                          className="inline-flex items-center gap-1 hover:text-slate-900"
                        >
                          配当性向 {renderSortIcon("payoutRatioPct")}
                        </button>
                      </th>
                      <th className="px-3 py-3.5 text-right">
                        <button
                          type="button"
                          onClick={() => handleSort("equityRatioPct")}
                          className="inline-flex items-center gap-1 hover:text-slate-900"
                        >
                          自己資本比率（概算） {renderSortIcon("equityRatioPct")}
                        </button>
                      </th>
                      <th className="px-3 py-3.5 text-right">
                        <button
                          type="button"
                          onClick={() => handleSort("consecutiveNonCutYears")}
                          className="inline-flex items-center gap-1 hover:text-slate-900"
                        >
                          非減配年数（実績） {renderSortIcon("consecutiveNonCutYears")}
                        </button>
                      </th>
                    </>
                  )}

                  {(activeTab === "watchlist" || activeTab === "all") && (
                    <>
                      <th className="px-3 py-3.5 text-right">52週高値乖離</th>
                      <th className="px-3 py-3.5 text-right">出来高倍率</th>
                      <th className="px-3 py-3.5 text-right">配当利回り</th>
                      <th className="px-3 py-3.5 text-right">自己資本比率（概算）</th>
                    </>
                  )}

                  <th className="px-3 py-3.5 text-right">
                    <button
                      type="button"
                      onClick={() => handleSort("score")}
                      className="inline-flex items-center gap-1 hover:text-slate-900"
                    >
                      適合度 {renderSortIcon("score")}
                    </button>
                  </th>
                </tr>
              </thead>

              <tbody className="divide-y divide-slate-100">
                {currentList.length === 0 ? (
                  <tr>
                    <td colSpan={10} className="px-6 py-12 text-center text-sm text-slate-500">
                      条件に一致する銘柄がありません。条件スライダーを緩めるか検索ワードを変更してください。
                    </td>
                  </tr>
                ) : (
                  pageRows.map((stock) => {
                    const isStarred = watchlistCodes.includes(stock.code);
                    const score =
                      activeTab === "dividend"
                        ? computeDividendScore(stock)
                        : computeBreakoutScore(stock);

                    return (
                      <tr
                        key={stock.code}
                        onClick={() => setSelectedStock(stock)}
                        className="cursor-pointer transition hover:bg-indigo-50/40"
                      >
                        <td
                          className="px-3 py-3.5 text-center"
                          onClick={(e) => {
                            e.stopPropagation();
                            toggleStar(stock.code);
                          }}
                        >
                          <button
                            type="button"
                            aria-label="ウォッチリスト切替"
                            className="rounded p-1 hover:bg-slate-100"
                          >
                            <Star
                              className={`h-4 w-4 ${
                                isStarred
                                  ? "fill-amber-400 text-amber-500"
                                  : "text-slate-300 hover:text-slate-500"
                              }`}
                            />
                          </button>
                        </td>

                        <td className="min-w-40 px-3 sm:min-w-52 py-3.5">
                          <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
                            <span className="rounded bg-slate-900 px-1.5 py-0.5 font-mono text-xs font-semibold text-white">
                              {stock.code}
                            </span>
                            <span className="font-bold text-slate-900">{stock.name}</span>
                            {stock.is52wHighBreak && activeTab !== "dividend" && (
                              <span className="rounded-full bg-emerald-100 px-2 py-0.5 text-[10px] font-bold text-emerald-800">
                                新高値
                              </span>
                            )}
                          </div>
                          <div className="mt-0.5 text-xs text-slate-500">
                            {stock.market} ・ {stock.sector} ・ 時価総額 {stock.marketCapOku == null ? "—" : `${stock.marketCapOku.toLocaleString()}億円`}
                          </div>
                          {stock.quoteDate && stock.quoteDate !== dataset.marketDate && <div className="text-xs font-semibold text-amber-700">株価日: {stock.quoteDate}（基準日と異なる）</div>}
                        </td>

                        <td className="whitespace-nowrap px-3 py-3.5 text-right tabular-nums">
                          <div className="font-bold text-slate-900">
                            ¥{stock.price.toLocaleString()}
                          </div>
                          <div
                            className={`text-xs font-semibold ${
                              (stock.changePct ?? -1) >= 0 ? "text-emerald-600" : "text-rose-600"
                            }`}
                          >
                            {(stock.changePct ?? -1) >= 0 ? "+" : ""}
                            {stock.changePct == null ? "—" : `${stock.changePct.toFixed(2)}%`}
                          </div>
                        </td>

                        <td className="px-3 py-3.5">
                          <Sparkline data={stock.sparkline} positive={(stock.changePct ?? -1) >= 0} />
                        </td>

                        <td className="whitespace-nowrap px-3 py-3.5 text-right font-mono text-xs tabular-nums">
                          {(() => {
                            const ret = ret25Map.get(stock.code);
                            if (ret == null) return <span className="text-slate-400">—</span>;
                            const rs = marketRet25 == null ? null : ret - marketRet25;
                            return (
                              <div>
                                <span className={`font-bold ${ret >= 0 ? "text-emerald-600" : "text-rose-600"}`}>
                                  {ret >= 0 ? "+" : ""}
                                  {ret.toFixed(1)}%
                                </span>
                                {rs != null && (
                                  <div className="text-[10px] text-slate-400">
                                    市場比 {rs >= 0 ? "+" : ""}
                                    {rs.toFixed(1)}pt
                                  </div>
                                )}
                              </div>
                            );
                          })()}
                        </td>

                        {activeTab === "breakout" && (
                          <>
                            <td className="whitespace-nowrap px-3 py-3.5 text-right font-mono text-xs font-semibold tabular-nums">
                              <span
                                className={
                                  (stock.distanceFromHighPct ?? -Infinity) >= -1.5
                                    ? "text-emerald-700"
                                    : "text-slate-700"
                                }
                              >
                                {stock.distanceFromHighPct == null ? "—" : `${stock.distanceFromHighPct.toFixed(2)}%`}
                              </span>
                            </td>
                            <td className="whitespace-nowrap px-3 py-3.5 text-right font-mono text-xs font-semibold tabular-nums">
                              <span
                                className={
                                  (stock.volumeRatio20d ?? 0) >= 2.0
                                    ? "rounded bg-emerald-100 px-1.5 py-0.5 text-emerald-800"
                                    : "text-slate-700"
                                }
                              >
                                {stock.volumeRatio20d == null ? "—" : `${stock.volumeRatio20d.toFixed(2)}倍`}
                              </span>
                            </td>
                            <td className="whitespace-nowrap px-3 py-3.5 text-right font-mono text-xs tabular-nums text-slate-700">
                              {stock.consolidationRangePct == null ? "—" : `${stock.consolidationRangePct.toFixed(1)}%`}
                              <span className="ml-1 text-[10px] text-slate-400">
                                ({stock.breakoutCount == null ? "—" : `${stock.breakoutCount}回目`})
                              </span>
                            </td>
                            <td className="whitespace-nowrap px-3 py-3.5 text-right font-mono text-xs font-semibold tabular-nums text-emerald-700">
                              {(stock.opProfitGrowthPct ?? -1) >= 0 ? "+" : ""}
                              {stock.opProfitGrowthPct == null ? "—" : `${stock.opProfitGrowthPct.toFixed(1)}%`}
                            </td>
                          </>
                        )}

                        {activeTab === "dividend" && (
                          <>
                            <td className="whitespace-nowrap px-3 py-3.5 text-right font-mono text-sm font-bold tabular-nums text-amber-700">
                              {stock.dividendYieldPct == null ? "—" : `${stock.dividendYieldPct.toFixed(2)}%`}
                            </td>
                            <td className="whitespace-nowrap px-3 py-3.5 text-right font-mono text-xs tabular-nums text-slate-700">
                              {stock.payoutRatioPct == null ? "—" : `${stock.payoutRatioPct.toFixed(1)}%`}
                            </td>
                            <td className="whitespace-nowrap px-3 py-3.5 text-right font-mono text-xs tabular-nums text-slate-700">
                              {stock.equityRatioPct == null ? "—" : `${stock.equityRatioPct.toFixed(1)}%`}
                            </td>
                            <td className="whitespace-nowrap px-3 py-3.5 text-right font-mono text-xs font-semibold tabular-nums text-slate-800">
                              {stock.consecutiveNonCutYears == null ? "—" : `${stock.consecutiveNonCutYears}年`}
                            </td>
                          </>
                        )}

                        {(activeTab === "watchlist" || activeTab === "all") && (
                          <>
                            <td className="whitespace-nowrap px-3 py-3.5 text-right font-mono text-xs tabular-nums text-slate-700">
                              {stock.distanceFromHighPct == null ? "—" : `${stock.distanceFromHighPct.toFixed(2)}%`}
                            </td>
                            <td className="whitespace-nowrap px-3 py-3.5 text-right font-mono text-xs tabular-nums text-slate-700">
                              {stock.volumeRatio20d == null ? "—" : `${stock.volumeRatio20d.toFixed(2)}倍`}
                            </td>
                            <td className="whitespace-nowrap px-3 py-3.5 text-right font-mono text-xs font-bold tabular-nums text-amber-700">
                              {stock.dividendYieldPct == null ? "—" : `${stock.dividendYieldPct.toFixed(2)}%`}
                            </td>
                            <td className="whitespace-nowrap px-3 py-3.5 text-right font-mono text-xs tabular-nums text-slate-700">
                              {stock.equityRatioPct == null ? "—" : `${stock.equityRatioPct.toFixed(1)}%`}
                            </td>
                          </>
                        )}

                        <td className="whitespace-nowrap px-3 py-3.5 text-right">
                          <span
                            className={`inline-flex items-center rounded-full px-2.5 py-0.5 font-mono text-xs font-bold tabular-nums ${
                              score >= 80
                                ? "bg-emerald-100 text-emerald-800"
                                : score >= 60
                                  ? "bg-indigo-100 text-indigo-800"
                                  : "bg-slate-100 text-slate-700"
                            }`}
                          >
                            {score}点
                          </span>
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>
          <div className="flex items-center justify-between gap-3 border-t border-slate-200 p-3 text-xs sm:text-sm">
            <span>{currentList.length ? page * pageSize + 1 : 0}–{Math.min((page + 1) * pageSize, currentList.length)} / {currentList.length.toLocaleString()}銘柄</span>
            <div className="flex gap-2 items-center"><button type="button" disabled={page===0} onClick={()=>setPageIndex(page-1)} className="rounded border px-3 py-1 disabled:opacity-40">前へ</button><span>{page+1} / {pageCount}</span><button type="button" disabled={page+1>=pageCount} onClick={()=>setPageIndex(page+1)} className="rounded border px-3 py-1 disabled:opacity-40">次へ</button></div>
          </div>
        </section>
        </Markets>
      </main>

      <StockDetailModal
        stock={selectedStock}
        isStarred={selectedStock ? watchlistCodes.includes(selectedStock.code) : false}
        onToggleStar={toggleStar}
        onClose={() => setSelectedStock(null)}
      />

      <JQuantsGuideModal
        open={showJQuantsModal}
        source={dataset.source}
        marketDate={dataset.marketDate}
        updatedAt={dataset.updatedAt}
        onClose={() => setShowJQuantsModal(false)}
      />
    </div>
  );
}

