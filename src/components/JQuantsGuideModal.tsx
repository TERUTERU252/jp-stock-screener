"use client";

import React from "react";
import { X, Terminal, CalendarClock, KeyRound } from "lucide-react";

interface JQuantsGuideModalProps {
  open: boolean;
  source: "sample" | "jquants" | "yahoo";
  marketDate: string;
  updatedAt: string;
  onClose: () => void;
}

export function JQuantsGuideModal({
  open,
  source,
  marketDate,
  updatedAt,
  onClose,
}: JQuantsGuideModalProps) {
  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4 backdrop-blur-sm"
      onClick={onClose}
    >
      <div
        className="w-full max-w-2xl max-h-[90vh] overflow-y-auto rounded-2xl border border-slate-200 bg-white shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between gap-3 border-b border-slate-200 px-4 py-4 sm:px-6">
          <h2 className="text-lg font-bold text-slate-900">J-Quants API 毎日自動スクリーニング設定</h2>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-600"
            aria-label="閉じる"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="space-y-5 p-4 sm:p-6 text-sm text-slate-700">
          <div className="rounded-xl border border-slate-200 bg-slate-50 p-4">
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold text-slate-500">現在のデータソース</span>
              <span
                className={`shrink-0 whitespace-nowrap rounded-full px-2.5 py-0.5 text-xs font-bold ${
                  source === "jquants" || source === "yahoo"
                    ? "bg-emerald-100 text-emerald-800"
                    : "bg-amber-100 text-amber-800"
                }`}
              >
                {source === "jquants"
                  ? "J-Quants API 連携済み"
                  : source === "yahoo"
                    ? "Yahoo Finance 連携済み"
                    : "初期サンプルデータ表示中"}
              </span>
            </div>
            <div className="mt-2 grid grid-cols-1 gap-2 text-xs sm:grid-cols-2 text-slate-600">
              <div>基準相場日: <span className="font-mono font-semibold text-slate-900">{marketDate}</span></div>
              <div>最終更新: <span className="font-mono font-semibold text-slate-900">{new Date(updatedAt).toLocaleString("ja-JP")}</span></div>
            </div>
          </div>

          <div className="space-y-2">
            <div className="flex items-center gap-2 font-bold text-slate-900">
              <KeyRound className="h-4 w-4 shrink-0 text-indigo-600" />
              1. J-Quants API v2 キーを `.env.local` に設定
            </div>
            <p className="text-xs text-slate-600">
              J-Quants ダッシュボードの「API Keys」画面で発行した API キーを、プロジェクト直下の{" "}
              <code className="rounded bg-slate-100 px-1.5 py-0.5">.env.local</code> に設定します。
            </p>
            <pre className="overflow-x-auto rounded-lg bg-slate-900 p-3 font-mono text-xs text-slate-100">
{`JQUANTS_API_KEY=your_jquants_api_key`}
            </pre>
          </div>

          <div className="space-y-2">
            <div className="flex items-center gap-2 font-bold text-slate-900">
              <Terminal className="h-4 w-4 shrink-0 text-emerald-600" />
              2. 手動で最新データ取得（Node.js または Python）
            </div>
            <pre className="overflow-x-auto rounded-lg bg-slate-900 p-3 font-mono text-xs text-slate-100">
{`# Yahoo Finance（無料・既定／センチメント込み）
npm run screen

# J-Quants API v2（Node.js 版／センチメント込み）
npm run screen:jquants

# 指数だけ暫定再計算（既存JSONから）
npm run sentiment`}
            </pre>
            <p className="text-xs text-slate-500">
              実行すると <code className="rounded bg-slate-100 px-1">public/data/screening.json</code> が更新され、即座に画面へ反映されます。
            </p>
          </div>

          <div className="space-y-2">
            <div className="flex items-center gap-2 font-bold text-slate-900">
              <CalendarClock className="h-4 w-4 shrink-0 text-amber-600" />
              3. 毎日17:00（大引け後）の自動更新
            </div>
            <p className="text-xs text-slate-600">
              <code className="rounded bg-slate-100 px-1.5 py-0.5">.github/workflows/daily-screen.yml</code> を同梱済みです。GitHub リポジトリの Secrets に認証情報を登録するだけで、平日毎日17:00 JST に自動スクリーニングが実行されます。
            </p>
          </div>
        </div>
      </div>
    </div>
  );
}
