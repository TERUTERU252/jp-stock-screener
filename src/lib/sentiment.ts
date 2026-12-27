import { MarketSentiment, SentimentComponent } from "@/types/stock";

export interface SentimentTone {
  label: string;
  hex: string;
  chip: string;
  bar: string;
  text: string;
}

const TONES: SentimentTone[] = [
  {
    label: "極度の恐怖",
    hex: "#1d4ed8",
    chip: "bg-blue-100 text-blue-800 border-blue-200",
    bar: "bg-blue-600",
    text: "text-blue-700",
  },
  {
    label: "恐怖",
    hex: "#3b82f6",
    chip: "bg-sky-100 text-sky-800 border-sky-200",
    bar: "bg-sky-500",
    text: "text-sky-700",
  },
  {
    label: "中立",
    hex: "#64748b",
    chip: "bg-slate-100 text-slate-700 border-slate-200",
    bar: "bg-slate-500",
    text: "text-slate-700",
  },
  {
    label: "強欲",
    hex: "#f59e0b",
    chip: "bg-amber-100 text-amber-800 border-amber-200",
    bar: "bg-amber-500",
    text: "text-amber-700",
  },
  {
    label: "極度の強欲",
    hex: "#dc2626",
    chip: "bg-rose-100 text-rose-800 border-rose-200",
    bar: "bg-rose-600",
    text: "text-rose-700",
  },
];

export function sentimentTone(score: number | null | undefined): SentimentTone {
  if (score == null || !Number.isFinite(score)) return TONES[2];
  if (score < 20) return TONES[0];
  if (score < 40) return TONES[1];
  if (score < 60) return TONES[2];
  if (score < 80) return TONES[3];
  return TONES[4];
}

export function formatComponentValue(component: SentimentComponent): string {
  if (component.raw == null) return "—";
  if (component.unit === "倍") return `${component.raw.toFixed(2)}倍`;
  return `${component.raw.toFixed(1)}%`;
}

/** 前日比（履歴が2点以上あるときのみ） */
export function sentimentDelta(sentiment: MarketSentiment): number | null {
  const history = sentiment.history ?? [];
  if (history.length < 2) return null;
  return sentiment.score - history[history.length - 2].score;
}

export function sentimentCoverageLabel(sentiment: MarketSentiment): string {
  const total = sentiment.components.length || 6;
  const available = sentiment.components.filter((c) => c.score != null).length;
  return `${available}/${total}要素`;
}
