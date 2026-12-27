"use client";

import React from "react";
import { X, ExternalLink, TrendingUp, ShieldCheck, Star, CheckCircle2, AlertCircle } from "lucide-react";
import { StockItem } from "@/types/stock";
import { computeBreakoutScore, computeDividendScore } from "@/lib/screener";
import { Sparkline } from "./Sparkline";

interface StockDetailModalProps {
  stock: StockItem | null;
  isStarred: boolean;
  onToggleStar: (code: string) => void;
  onClose: () => void;
}

export function StockDetailModal({
  stock,
  isStarred,
  onToggleStar,
  onClose,
}: StockDetailModalProps) {
  if (!stock) return null;

  const fmt = (v: number | null, digits: number, unit: string) => v == null ? "—" : `${v.toFixed(digits)}${unit}`;
  const breakoutScore = computeBreakoutScore(stock);
  const dividendScore = computeDividendScore(stock);

  const dukeChecks = [
    {
      label: "52週高値ブレイク / 高値圏 (-3%以内)",
      pass: stock.is52wHighBreak || stock.distanceFromHighPct != null && stock.distanceFromHighPct >= -3.0,
      value: fmt(stock.distanceFromHighPct, 2, "%"),
    },
    {
      label: "出来高急増 (20日平均比 1.5倍以上)",
      pass: stock.volumeRatio20d != null && stock.volumeRatio20d >= 1.5,
      value: fmt(stock.volumeRatio20d, 2, "倍"),
    },
    {
      label: "保ち合い (ボックス) の値幅が狭い (25%以下)",
      pass: stock.consolidationRangePct != null && stock.consolidationRangePct <= 25,
      value: fmt(stock.consolidationRangePct, 1, "%"),
    },
    {
      label: "ブレイク初動（簡易判定）",
      pass: stock.breakoutCount != null && stock.breakoutCount <= 2,
      value: fmt(stock.breakoutCount, 0, "回目"),
    },
    {
      label: "利益成長率（Yahoo） 二桁成長 (+10%以上)",
      pass: stock.opProfitGrowthPct != null && stock.opProfitGrowthPct >= 10,
      value: fmt(stock.opProfitGrowthPct, 1, "%"),
    },
  ];

  const churioChecks = [
    {
      label: "予想配当利回り (3.5%〜7.0%の適正水準)",
      pass: stock.dividendYieldPct != null && stock.dividendYieldPct >= 3.5 && stock.dividendYieldPct <= 7.0,
      value: fmt(stock.dividendYieldPct, 2, "%"),
    },
    {
      label: "配当性向 (50%以下で無理がない)",
      pass: stock.payoutRatioPct != null && stock.payoutRatioPct > 0 && stock.payoutRatioPct <= 50,
      value: fmt(stock.payoutRatioPct, 1, "%"),
    },
    {
      label: "自己資本比率（概算） (40%以上の財務健全性)",
      pass: stock.equityRatioPct != null && stock.equityRatioPct >= 40,
      value: fmt(stock.equityRatioPct, 1, "%"),
    },
    {
      label: "非減配・増配実績 (5年以上)",
      pass: stock.consecutiveNonCutYears != null && stock.consecutiveNonCutYears >= 5,
      value: fmt(stock.consecutiveNonCutYears, 0, "年"),
    },
    {
      label: "時価総額 (1,000億円以上の安定基盤)",
      pass: stock.marketCapOku != null && stock.marketCapOku >= 1000,
      value: stock.marketCapOku == null ? "—" : `${stock.marketCapOku.toLocaleString()}億円`,
    },
  ];

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4 backdrop-blur-sm"
      onClick={onClose}
    >
      <div
        className="w-full max-w-3xl max-h-[90vh] overflow-y-auto rounded-2xl border border-slate-200 bg-white shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="sticky top-0 z-10 flex items-start justify-between gap-3 border-b border-slate-200 bg-white/95 px-4 py-4 sm:px-6 backdrop-blur">
          <div>
            <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1">
              <span className="rounded-md bg-slate-900 px-2 py-0.5 font-mono text-xs font-semibold text-white">
                {stock.code}
              </span>
              <span className="rounded-full bg-slate-100 px-2.5 py-0.5 text-xs font-medium text-slate-700">
                東証{stock.market}
              </span>
              <span className="text-xs text-slate-500">{stock.sector}</span>
            </div>
            <h2 className="mt-1.5 text-xl font-bold text-slate-900">{stock.name}</h2>
          </div>

          <div className="flex shrink-0 items-center gap-2">
            <button
              type="button"
              onClick={() => onToggleStar(stock.code)}
              className={`inline-flex items-center gap-1.5 rounded-lg border px-3 py-1.5 text-xs font-semibold transition ${
                isStarred
                  ? "border-amber-300 bg-amber-50 text-amber-700"
                  : "border-slate-200 bg-white text-slate-600 hover:bg-slate-50"
              }`}
            >
              <Star className={`h-4 w-4 ${isStarred ? "fill-amber-400 text-amber-500" : ""}`} />
              {isStarred ? "ウォッチ中" : "ウォッチ追加"}
            </button>
            <button
              type="button"
              onClick={onClose}
              className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-600"
              aria-label="閉じる"
            >
              <X className="h-5 w-5" />
            </button>
          </div>
        </div>

        <div className="space-y-5 p-4 sm:p-6">
          {/* Price & Chart Summary */}
          <div className="grid grid-cols-1 gap-4 rounded-xl border border-slate-200 bg-slate-50/70 p-4 sm:grid-cols-3">
            <div>
              <div className="text-xs font-medium text-slate-500">株価 / 前日比 {stock.quoteDate ?? ""}</div>
              <div className="mt-1 flex items-baseline gap-2">
                <span className="text-2xl font-bold tabular-nums text-slate-900">
                  ¥{stock.price.toLocaleString()}
                </span>
                <span
                  className={`text-sm font-semibold tabular-nums ${
                    (stock.changePct ?? -1) >= 0 ? "text-emerald-600" : "text-rose-600"
                  }`}
                >
                  {(stock.changePct ?? -1) >= 0 ? "+" : ""}
                  {fmt(stock.changePct, 2, "%")}
                </span>
              </div>
              <div className="mt-1 text-xs text-slate-500">
                52週高値: {stock.high52w == null ? "—" : `¥${stock.high52w.toLocaleString()}`}（乖離 {fmt(stock.distanceFromHighPct, 2, "%")}）
              </div>
            </div>

            <div className="flex flex-col justify-center">
              <div className="text-xs font-medium text-slate-500 mb-1">直近30営業日トレンド</div>
              <Sparkline data={stock.sparkline} positive={(stock.changePct ?? -1) >= 0} width={180} height={46} />
            </div>

            <div className="grid grid-cols-2 gap-2 text-xs">
              <div className="rounded-lg bg-white p-2 border border-slate-200/80">
                <div className="text-slate-500">時価総額</div>
                <div className="font-semibold tabular-nums text-slate-900">
                  {stock.marketCapOku == null ? "—" : `${stock.marketCapOku.toLocaleString()}億円`}
                </div>
              </div>
              <div className="rounded-lg bg-white p-2 border border-slate-200/80">
                <div className="text-slate-500">売買代金</div>
                <div className="font-semibold tabular-nums text-slate-900">
                  {stock.turnoverOku == null ? "—" : `${stock.turnoverOku.toLocaleString()}億円`}
                </div>
              </div>
              <div className="rounded-lg bg-white p-2 border border-slate-200/80">
                <div className="text-slate-500">PER / PBR</div>
                <div className="font-semibold tabular-nums text-slate-900">
                  {stock.per ?? "-"}倍 / {stock.pbr ?? "-"}倍
                </div>
              </div>
              <div className="rounded-lg bg-white p-2 border border-slate-200/80">
                <div className="text-slate-500">ROE / 営利率</div>
                <div className="font-semibold tabular-nums text-slate-900">
                  {stock.roePct ?? "-"}% / {stock.opMarginPct ?? "-"}%
                </div>
              </div>
            </div>
          </div>

          {stock.bigChangeNote && (
            <div className="rounded-xl border border-indigo-200 bg-indigo-50/70 p-4">
              <div className="text-xs font-bold uppercase tracking-wide text-indigo-700">
                ビッグチェンジ・注目ポイント
              </div>
              <p className="mt-1 text-sm leading-relaxed text-slate-800">{stock.bigChangeNote}</p>
            </div>
          )}

          {/* Dual Strategy Checklists */}
          <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
            <div className="rounded-xl border border-slate-200 p-4">
              <div className="flex items-center justify-between border-b border-slate-100 pb-3">
                <div className="flex items-center gap-2 font-bold text-slate-900">
                  <TrendingUp className="h-4 w-4 shrink-0 text-emerald-600" />
                  新高値ブレイク（DUKE。式）
                </div>
                <span className="shrink-0 whitespace-nowrap rounded-full bg-emerald-100 px-2.5 py-0.5 text-xs font-bold text-emerald-800">
                  適合度 {breakoutScore}点
                </span>
              </div>
              <ul className="mt-3 space-y-2.5">
                {dukeChecks.map((item) => (
                  <li key={item.label} className="flex items-center justify-between gap-2 text-xs">
                    <span className="flex items-center gap-1.5 text-slate-700">
                      {item.pass ? (
                        <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-600" />
                      ) : (
                        <AlertCircle className="h-4 w-4 shrink-0 text-slate-300" />
                      )}
                      {item.label}
                    </span>
                    <span className="font-mono font-semibold text-slate-900 shrink-0">{item.value}</span>
                  </li>
                ))}
              </ul>
            </div>

            <div className="rounded-xl border border-slate-200 p-4">
              <div className="flex items-center justify-between border-b border-slate-100 pb-3">
                <div className="flex items-center gap-2 font-bold text-slate-900">
                  <ShieldCheck className="h-4 w-4 shrink-0 text-amber-600" />
                  配当ちゅりおさん（高配当株）
                </div>
                <span className="shrink-0 whitespace-nowrap rounded-full bg-amber-100 px-2.5 py-0.5 text-xs font-bold text-amber-800">
                  適合度 {dividendScore}点
                </span>
              </div>
              <ul className="mt-3 space-y-2.5">
                {churioChecks.map((item) => (
                  <li key={item.label} className="flex items-center justify-between gap-2 text-xs">
                    <span className="flex items-center gap-1.5 text-slate-700">
                      {item.pass ? (
                        <CheckCircle2 className="h-4 w-4 shrink-0 text-amber-600" />
                      ) : (
                        <AlertCircle className="h-4 w-4 shrink-0 text-slate-300" />
                      )}
                      {item.label}
                    </span>
                    <span className="font-mono font-semibold text-slate-900 shrink-0">{item.value}</span>
                  </li>
                ))}
              </ul>
            </div>
          </div>

          {/* External Research Links */}
          <div className="flex flex-wrap items-center justify-end gap-3 border-t border-slate-200 pt-4">
            <a
              href={`https://kabutan.jp/stock/?code=${stock.code}`}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3.5 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"
            >
              株探（業績・チャート）
              <ExternalLink className="h-3.5 w-3.5" />
            </a>
            <a
              href={`https://finance.yahoo.co.jp/quote/${stock.code}.T`}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3.5 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"
            >
              Yahoo!ファイナンス
              <ExternalLink className="h-3.5 w-3.5" />
            </a>
          </div>
        </div>
      </div>
    </div>
  );
}

