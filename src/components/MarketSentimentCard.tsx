"use client";

import React from "react";
import { Activity, Info } from "lucide-react";
import { MarketSentiment, SentimentPoint } from "@/types/stock";
import {
  formatComponentValue,
  sentimentCoverageLabel,
  sentimentDelta,
  sentimentTone,
} from "@/lib/sentiment";

const GAUGE = { width: 260, height: 156, cx: 130, cy: 126, r: 100, stroke: 18 };

function polar(score: number) {
  const clamped = Math.min(100, Math.max(0, score));
  const angle = Math.PI + (clamped / 100) * Math.PI;
  return {
    x: GAUGE.cx + GAUGE.r * Math.cos(angle),
    y: GAUGE.cy + GAUGE.r * Math.sin(angle),
  };
}

// 目盛り全体で180度なので、どの区間も常に「短い方の弧」（large-arc-flag = 0）になる
function arcPath(from: number, to: number) {
  const start = polar(from);
  const end = polar(to);
  return `M ${start.x.toFixed(2)} ${start.y.toFixed(2)} A ${GAUGE.r} ${GAUGE.r} 0 0 1 ${end.x.toFixed(2)} ${end.y.toFixed(2)}`;
}

function Gauge({ score }: { score: number }) {
  const tone = sentimentTone(score);
  const marker = polar(score);

  return (
    <svg
      viewBox={`0 0 ${GAUGE.width} ${GAUGE.height}`}
      className="h-auto w-full max-w-[260px]"
      role="img"
      aria-label={`日本版グリード指数 ${score}点 ${tone.label}`}
    >
      {[0, 20, 40, 60, 80].map((from) => (
        <path
          key={from}
          d={arcPath(from + (from === 0 ? 0 : 0.6), from + (from === 80 ? 20 : 19.4))}
          fill="none"
          stroke={sentimentTone(from).hex}
          strokeOpacity={sentimentTone(from).label === tone.label ? 1 : 0.28}
          strokeWidth={GAUGE.stroke}
        />
      ))}
      <circle cx={marker.x} cy={marker.y} r="11" fill="#ffffff" stroke="#0f172a" strokeWidth="4" />

      <text x={GAUGE.cx} y={GAUGE.cy - 24} textAnchor="middle" fill="#0f172a" fontSize="46" fontWeight="700">
        {score}
      </text>
      <text x={GAUGE.cx} y={GAUGE.cy} textAnchor="middle" fill={tone.hex} fontSize="15" fontWeight="700">
        {tone.label}
      </text>
      <text x={GAUGE.cx - GAUGE.r} y={GAUGE.cy + 24} textAnchor="middle" fill="#64748b" fontSize="11">
        0
      </text>
      <text x={GAUGE.cx + GAUGE.r} y={GAUGE.cy + 24} textAnchor="middle" fill="#64748b" fontSize="11">
        100
      </text>
    </svg>
  );
}

function HistoryChart({ history }: { history: SentimentPoint[] }) {
  if (history.length < 2) {
    return <p className="py-4 text-center text-[11px] text-slate-500">推移を表示できるデータがまだありません</p>;
  }
  const width = 320;
  const height = 96;
  const left = 24;
  const right = 8;
  const pad = 8;
  const x = (i: number) => left + (i / (history.length - 1)) * (width - left - right);
  const y = (v: number) => height - pad - (v / 100) * (height - pad * 2);
  const points = history.map((h, i) => `${x(i).toFixed(1)},${y(h.score).toFixed(1)}`).join(" ");
  const last = history[history.length - 1];
  const tone = sentimentTone(last.score);

  return (
    <div>
      <svg viewBox={`0 0 ${width} ${height}`} className="h-auto w-full" role="img" aria-label="指数の推移">
        {[0, 50, 100].map((line) => (
          <g key={line}>
            <line x1={left} y1={y(line)} x2={width - right} y2={y(line)} stroke="#cbd5e1" strokeDasharray="3 4" />
            <text x={left - 5} y={y(line) + 3} textAnchor="end" fill="#64748b" fontSize="9">
              {line}
            </text>
          </g>
        ))}
        <polyline
          fill="none"
          stroke={tone.hex}
          strokeWidth="2"
          strokeLinejoin="round"
          strokeLinecap="round"
          points={points}
        />
        <circle cx={x(history.length - 1)} cy={y(last.score)} r="3.5" fill={tone.hex} />
      </svg>
      <div className="flex justify-between pl-6 pr-2 text-[10px] tabular-nums text-slate-500">
        <span>{history[0].date.slice(5).replace("-", "/")}</span>
        <span>{last.date.slice(5).replace("-", "/")}</span>
      </div>
    </div>
  );
}

interface MarketSentimentCardProps {
  sentiment: MarketSentiment | null | undefined;
  marketDate: string;
  totalStocks: number;
}

export function MarketSentimentCard({ sentiment, marketDate, totalStocks }: MarketSentimentCardProps) {
  if (!sentiment) {
    return (
      <section className="rounded-2xl border border-dashed border-slate-300 bg-white p-5">
        <div className="flex items-center gap-2 text-sm font-bold text-slate-800">
          <Activity className="h-4 w-4 text-indigo-600" />
          日本版グリード指数（JP Fear &amp; Greed）
        </div>
        <p className="mt-2 text-xs leading-relaxed text-slate-600">
          このデータにはセンチメント情報が含まれていません。<code className="rounded bg-slate-100 px-1.5 py-0.5">npm run screen</code>
          （全銘柄の日次取得）または <code className="rounded bg-slate-100 px-1.5 py-0.5">npm run sentiment</code>
          （既存データからの暫定再計算）を実行すると、6要素の指数が表示されます。
        </p>
      </section>
    );
  }

  const tone = sentimentTone(sentiment.score);
  const delta = sentimentDelta(sentiment);
  const available = sentiment.components.filter((c) => c.score != null);
  // 利用できた要素が少ない日のスコアは比較できないため、現在と同じ充足率の日だけを描く
  const comparableHistory = sentiment.history.filter((h) => h.coverage >= sentiment.coverage);

  return (
    <section className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-xs">
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 px-4 py-4 sm:px-5">
        <div>
          <h2 className="flex items-center gap-2 text-sm font-bold text-slate-900">
            <Activity className="h-4 w-4 text-indigo-600" />
            日本版グリード指数（JP Fear &amp; Greed）
          </h2>
          <p className="mt-0.5 text-xs text-slate-500">
            CNN の Fear &amp; Greed を日本株のデータで再構成した 6 要素の合成指標（0 = 極度の恐怖 / 100 = 極度の強欲）
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2 text-[11px]">
          <span className={`rounded-full border px-2.5 py-0.5 font-bold ${tone.chip}`}>
            {sentiment.score}点・{sentiment.label}
          </span>
          <span className="rounded-full border border-slate-200 bg-slate-50 px-2.5 py-0.5 font-medium text-slate-600">
            基準日 {sentiment.asOf}
          </span>
          <span className="rounded-full border border-slate-200 bg-slate-50 px-2.5 py-0.5 font-medium text-slate-600">
            対象 {sentiment.universeSize.toLocaleString()}銘柄 / {sentimentCoverageLabel(sentiment)}
          </span>
          {sentiment.provisional && (
            <span className="rounded-full border border-amber-200 bg-amber-50 px-2.5 py-0.5 font-bold text-amber-800">
              暫定値
            </span>
          )}
        </div>
      </div>

      <div className="grid grid-cols-1 gap-4 p-4 sm:p-5 lg:grid-cols-12">
        <div className="flex flex-col items-center justify-center gap-2 rounded-xl bg-slate-50/70 p-3 lg:col-span-4">
          <Gauge score={sentiment.score} />
          <div className="flex items-center gap-3 text-xs text-slate-600">
            <span>
              前日比{" "}
              <span
                className={`font-mono font-bold ${
                  delta == null ? "text-slate-400" : delta >= 0 ? "text-emerald-600" : "text-rose-600"
                }`}
              >
                {delta == null ? "—" : `${delta >= 0 ? "+" : ""}${delta}`}
              </span>
            </span>
            <span className="text-slate-300">|</span>
            <span>直近{comparableHistory.length}営業日の推移</span>
          </div>
          <div className="w-full max-w-sm">
            <HistoryChart history={comparableHistory} />
          </div>
        </div>

        <div className="lg:col-span-8">
          <div className="grid h-full grid-cols-2 gap-2 sm:gap-3">
            {sentiment.components.map((component) => {
              const componentTone = sentimentTone(component.score);
              return (
                <div key={component.key} className="flex min-w-0 flex-col justify-center rounded-xl border border-slate-200 p-3">
                  <div className="flex items-start justify-between gap-2">
                    <span className="text-xs font-semibold text-slate-700" title={component.description}>
                      {component.label}
                    </span>
                    <span className="shrink-0 font-mono text-sm font-bold tabular-nums text-slate-900">
                      {component.score == null ? "—" : component.score}
                    </span>
                  </div>
                  <div className="mt-2 h-1.5 w-full overflow-hidden rounded-full bg-slate-100">
                    <div
                      className={`h-full rounded-full ${component.score == null ? "bg-slate-200" : componentTone.bar}`}
                      style={{ width: `${component.score ?? 0}%` }}
                    />
                  </div>
                  <div className="mt-1.5 flex items-center justify-between text-[10px] text-slate-500">
                    <span className="tabular-nums">{formatComponentValue(component)}</span>
                    <span>重み {Math.round(component.weight * 100)}%</span>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      </div>

      <div className="flex items-start gap-2 border-t border-slate-100 bg-slate-50/60 px-4 sm:px-5 py-3 text-[11px] leading-relaxed text-slate-500">
        <Info className="mt-0.5 h-3.5 w-3.5 shrink-0" />
        <p className="min-w-0 flex-1">
          指数は {sentiment.method} で算出（利用可能 {available.length}/{sentiment.components.length} 要素、重み合計
          {" "}{Math.round(sentiment.coverage * 100)}%）。
          {sentiment.provisional
            ? "暫定値は対象銘柄の直近終値系列のみから算出（日付は平日で仮補完）しており、125日モメンタム・52週新高値/新安値・出来高需給は含まれません。"
            : "取得できた銘柄の日足（約1年）から算出しています。"}
          相場環境の記述を目的とした統計指標であり、投資助言ではありません（データ基準日 {sentiment.asOf} / 取得 {marketDate} / 対象 {totalStocks.toLocaleString()}銘柄）。
        </p>
      </div>
    </section>
  );
}
