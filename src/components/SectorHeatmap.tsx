"use client";

import React from "react";
import { LayoutGrid } from "lucide-react";

export interface SectorStat {
  sector: string;
  count: number;
  avgRet25Pct: number | null;
  highBreakCount: number;
  avgChangePct: number | null;
}

interface SectorHeatmapProps {
  rows: SectorStat[];
  marketDate: string;
}

function tileClass(value: number | null): string {
  if (value == null) return "bg-slate-100 text-slate-500 border-slate-200";
  if (value >= 8) return "bg-rose-600 text-white border-rose-700";
  if (value >= 4) return "bg-rose-400 text-white border-rose-500";
  if (value >= 1.5) return "bg-rose-200 text-rose-900 border-rose-300";
  if (value > -1.5) return "bg-slate-100 text-slate-700 border-slate-200";
  if (value > -4) return "bg-sky-200 text-sky-900 border-sky-300";
  if (value > -8) return "bg-sky-400 text-white border-sky-500";
  return "bg-sky-700 text-white border-sky-800";
}

function formatPct(value: number | null): string {
  if (value == null) return "—";
  return `${value >= 0 ? "+" : ""}${value.toFixed(1)}%`;
}

export function SectorHeatmap({ rows, marketDate }: SectorHeatmapProps) {
  if (!rows.length) return null;
  const sorted = [...rows].sort((a, b) => (b.avgRet25Pct ?? -999) - (a.avgRet25Pct ?? -999));
  const strongest = sorted.slice(0, 3).filter((r) => r.avgRet25Pct != null);
  const weakest = sorted
    .slice(-3)
    .filter((r) => r.avgRet25Pct != null)
    .reverse();

  return (
    <section className="rounded-2xl border border-slate-200 bg-white p-4 shadow-xs sm:p-5">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div>
          <h2 className="flex items-center gap-2 text-sm font-bold text-slate-900">
            <LayoutGrid className="h-4 w-4 text-indigo-600" />
            業種別ヒートマップ（25日リターン）
          </h2>
          <p className="mt-0.5 text-xs text-slate-500">
            東証33業種を25営業日の平均リターンで色分け。相場の物色がどこに向かっているかを俯瞰できます（基準日 {marketDate}）
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[10px] text-slate-500">
          <span className="inline-flex items-center gap-1">
            <span className="h-3 w-3 rounded-sm border border-sky-700 bg-sky-700" />-8%以下
          </span>
          <span className="inline-flex items-center gap-1">
            <span className="h-3 w-3 rounded-sm border border-slate-200 bg-slate-100" />±1.5%以内
          </span>
          <span className="inline-flex items-center gap-1">
            <span className="h-3 w-3 rounded-sm border border-rose-700 bg-rose-600" />+8%以上
          </span>
        </div>
      </div>

      <div className="mt-4 grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-6">
        {sorted.map((row) => (
          <div
            key={row.sector}
            className={`rounded-xl border px-2.5 py-2 ${tileClass(row.avgRet25Pct)}`}
            title={`${row.sector}: 25日平均 ${formatPct(row.avgRet25Pct)} / ${row.count}銘柄 / 新高値 ${row.highBreakCount}件`}
          >
            <div className="truncate text-[11px] font-semibold">{row.sector}</div>
            <div className="mt-0.5 flex items-baseline justify-between gap-1">
              <span className="font-mono text-sm font-bold tabular-nums">{formatPct(row.avgRet25Pct)}</span>
              <span className="text-[10px] opacity-80">{row.count}銘柄</span>
            </div>
            {row.highBreakCount > 0 && (
              <div className="mt-0.5 text-[10px] font-semibold opacity-90">新高値 {row.highBreakCount}</div>
            )}
          </div>
        ))}
      </div>

      {strongest.length > 0 && weakest.length > 0 && (
        <div className="mt-3 grid grid-cols-1 gap-2 text-[11px] text-slate-600 sm:grid-cols-2">
          <div>
            <span className="font-semibold text-rose-700">強い業種: </span>
            {strongest.map((r) => `${r.sector} ${formatPct(r.avgRet25Pct)}`).join(" / ")}
          </div>
          <div>
            <span className="font-semibold text-sky-700">弱い業種: </span>
            {weakest.map((r) => `${r.sector} ${formatPct(r.avgRet25Pct)}`).join(" / ")}
          </div>
        </div>
      )}
    </section>
  );
}
