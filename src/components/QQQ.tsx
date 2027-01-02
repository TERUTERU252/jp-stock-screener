"use client";
import { useState, useEffect, type ReactNode } from "react";
type Day = [string, number, number | null, number | null, number | null];
type Stock = [string, string, string, boolean, ...(number | null)[]];
type Data = {
  date: string;
  groups: (number | null)[];
  stocks: Stock[];
  history: Day[];
  observed: Record<string, unknown>;
  indicators: [number, number][];
  averages: number[];
  high: number;
  vmax: number;
};
const fmt = (n: number | null | undefined, s = "") =>
  n == null ? "—" : Number(n.toFixed(2)) + s;
const labels = [
  "RSI（14日）",
  "125日線乖離率 (%)",
  "VXN",
  "50日線超え (%)",
  "200日線超え (%)",
  "25日騰落レシオ",
  "新高値 − 新安値 (%)",
  "RSI 30未満 (%)",
];
const color = (v: number) =>
  v <= 20
    ? "#2563eb"
    : v <= 45
      ? "#047857"
      : v <= 55
        ? "#475569"
        : v <= 70
          ? "#b45309"
          : "#be123c";
const zones = [
  "極度の恐怖・10以下",
  "極度の恐怖",
  "恐怖",
  "やや恐怖",
  "中立",
  "強欲",
  "過熱",
  "極度の強欲",
];
const zone = (s: number) =>
  [10, 20, 35, 45, 55, 70, 85, 100].findIndex((n) => s <= n);
const button = (on: boolean) =>
  "rounded-lg px-3 py-2 text-sm font-semibold " +
  (on
    ? "bg-slate-900 text-white"
    : "bg-slate-100 text-slate-600 hover:bg-slate-200");
export function Markets({ children }: { children: ReactNode }) {
  const [tab, set] = useState(0);
  return (
    <>
      <nav className="flex flex-wrap gap-2">
        {["日本株", "QQQ 強欲指数", "NASDAQ 100", "QQQ 売買タイミング"].map(
          (t, i) => (
            <button
              key={t}
              aria-pressed={i === tab}
              className={button(i === tab)}
              onClick={() => set(i)}
            >
              {t}
            </button>
          ),
        )}
      </nav>
      <div hidden={tab !== 0} className="space-y-5">
        {children}
      </div>
      {tab !== 0 && <Panel tab={tab} />}
    </>
  );
}
function Panel({ tab }: { tab: number }) {
  const [data, set] = useState<Data | null>(null),
    [failed, fail] = useState(false);
  useEffect(() => {
    fetch("/data/qqq.json", { cache: "no-store" })
      .then((r) => r.json())
      .then(set)
      .catch(() => fail(true));
  }, []);
  if (!data)
    return (
      <p>
        {failed
          ? "QQQデータを取得できません。更新状況を確認してください。"
          : "米国市場を読み込み中…"}
      </p>
    );
  const { stocks, history: h, indicators: i, averages: a, high } = data;
  const [, price, s] = h[h.length - 1];
  if (s == null) return <p>算出データ不足</p>;
  const dd = 100 * (price / high - 1);
  const checks = [
    s <= 20,
    i[0][0] <= 30,
    dd <= -15,
    i[2][0] >= 30,
    i[7][0] >= 30,
    [1, 2, 3].every((k) => {
      const b = h[h.length - k][2],
        p = h[h.length - k - 1][2];
      return b != null && p != null && b > p;
    }),
    price > a[0],
    i[2][0] <= data.vmax * 0.8,
  ];
  const turns = checks.slice(5).filter(Boolean).length;
  return (
    <section className="space-y-5 rounded-2xl border border-slate-200 bg-white p-4 text-sm text-slate-800 tabular-nums sm:p-6">
      <div className="flex flex-wrap justify-between gap-2 text-xs font-semibold text-slate-500">
        <span>NASDAQ 100　 /　QQQ</span>
        <span>
          米国終値 {data.date}　取得 {stocks.filter((x) => x[4] != null).length}{" "}
          / {stocks.length} 銘柄
        </span>
      </div>
      <div className="grid gap-5 sm:grid-cols-2">
        <div>
          <strong className="text-4xl" style={{ color: color(s) }}>
            {s}
          </strong>{" "}
          / 100　<b>{zones[zone(s)]}</b>
          <div className="relative my-3 h-2 rounded-full bg-linear-to-r from-blue-500 via-slate-200 to-rose-500">
            <span
              className="absolute -top-1 h-4 w-1 bg-slate-950"
              style={{ left: s + "%" }}
            />
          </div>
          {["前日", "1週前", "1か月前"].map((l, j) => (
            <span className="mr-4" key={l}>
              {l} <b>{fmt(h[h.length - 1 - [1, 5, 21][j]][2])}</b>
            </span>
          ))}
        </div>
        <div className="rounded-xl bg-slate-50 p-3 leading-7">
          <b>QQQ　＄{fmt(price)}</b>　52週高値 ＄{fmt(high)}（{fmt(dd, "%")}）
          <br />
          {a.map((v, j) => (
            <span key={j} className="mr-4">
              {[5, 20, 50, 200][j]}日線 {fmt(v)}
            </span>
          ))}
        </div>
      </div>
      {tab === 1 && (
        <>
          <div className="grid gap-x-10 gap-y-4 md:grid-cols-2">
            {i.map(([v, n], j) => (
              <div key={j}>
                <div className="flex justify-between">
                  <span>
                    {labels[j]}　{fmt(v)}
                  </span>
                  <b>
                    {Math.round(n)} 点（日次配点 {j < 4 ? 15 : 10}%）
                  </b>
                </div>
                <div className="mt-1 h-1.5 rounded bg-slate-100">
                  <div
                    className="h-full rounded"
                    style={{ width: n + "%", background: color(n) }}
                  />
                </div>
              </div>
            ))}
          </div>
          <Groups scores={data.groups} stocks={stocks} />
        </>
      )}
      {tab === 2 ? (
        <List stocks={stocks} />
      ) : (
        <>
          {tab === 3 && (
            <>
              <h3 className="font-bold">
                {
                  [
                    "分割購入を検討",
                    "積極買い候補",
                    "打診買い候補",
                    "押し目監視",
                    "様子見",
                    "保有状況を確認",
                    "新規購入に慎重",
                    "利益確定を検討",
                  ][zone(s)]
                }
                　／　反転条件 {turns} / 3
              </h3>
              <div className="grid gap-3 sm:grid-cols-2">
                {["下落の深さ", "反転の兆候"].map((t, k) => (
                  <div key={t} className="rounded-xl bg-slate-50 p-4 leading-7">
                    <b>{t}</b>
                    {[
                      "指数 20以下",
                      "RSI 30以下",
                      "52週高値から15%以上下落",
                      "VXN 30以上",
                      "RSI 30未満が30%以上",
                      "指数が3日連続改善",
                      "終値が5日線より上",
                      "VXNが5日高値から20%以上低下",
                    ].map(
                      (l, j) =>
                        (j < 5 ? 0 : 1) === k && (
                          <p
                            key={l}
                            className={
                              checks[j] ? "text-emerald-700" : "text-slate-500"
                            }
                          >
                            {checks[j] ? "✓" : "−"}　{l}
                          </p>
                        ),
                    )}
                  </div>
                ))}
              </div>
            </>
          )}
          <Chart h={h} />
          {tab === 3 && <Results data={data} />}
        </>
      )}
      <p className="text-xs leading-5 text-slate-500">
        Yahoo Finance・Slickcharts ／ 米国取引日基準。欠損は —
        。株式クラス別に集計。指数は独自の仮説であり、売買の推奨や将来の成績を保証するものではありません。
      </p>
    </section>
  );
}
function Groups({
  stocks,
  scores,
}: {
  stocks: Stock[];
  scores: (number | null)[];
}) {
  return (
    <div>
      <h3 className="font-bold">グループ別指数</h3>
      <p>QQQのRSI・乖離率とVXNは共通。残り5項目は各グループで計算。</p>
      <div className="mt-2 grid grid-cols-2 gap-2 sm:grid-cols-4">
        {["全体", "M7", "その他", "半導体・製造装置（選定）"].map((l, i) => {
          const a = stocks.filter(
            (x) => x[6] != null && (!i || (i === 3 ? x[3] : x[2] === l)),
          );
          return (
            <div key={l} className="rounded-lg bg-slate-50 p-3">
              {l} <strong>{fmt(scores[i], "点")}</strong>
              <br />
              50日線超え
              <b>
                {a.length
                  ? fmt(
                      (100 * a.filter((x) => Number(x[6]) > 0).length) /
                        a.length,
                      "%",
                    )
                  : "—"}
              </b>{" "}
              ／ {a.length}銘柄
            </div>
          );
        })}
      </div>
    </div>
  );
}
function List({ stocks }: { stocks: Stock[] }) {
  const [q, set] = useState(""),
    [key, sort] = useState(5),
    [asc, flip] = useState(true);
  return (
    <>
      <input
        className="w-full rounded-lg border border-slate-300 p-3"
        placeholder="ティッカー・社名・M7・半導体で検索"
        value={q}
        onChange={(e) => set(e.target.value)}
      />
      <div className="max-h-[65vh] overflow-auto">
        <table className="w-full text-right whitespace-nowrap">
          <thead className="sticky top-0 bg-slate-100">
            <tr>
              <th className="text-left">銘柄</th>
              {["終値 $", "RSI", "50日線乖離 %", "52週高値比 %"].map((l, j) => (
                <th key={l}>
                  <button
                    className="p-3"
                    onClick={() => {
                      sort(j + 4);
                      flip(key === j + 4 ? !asc : true);
                    }}
                  >
                    {l}
                    {key === j + 4 ? (asc ? " ↑" : " ↓") : " ↕"}
                  </button>
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {stocks
              .filter((x) =>
                (x.slice(0, 3).join(" ") + (x[3] ? " 半導体" : ""))
                  .toLowerCase()
                  .includes(q.trim().toLowerCase()),
              )
              .sort((a, b) =>
                a[key] == null
                  ? Number(b[key] != null)
                  : b[key] == null
                    ? -1
                    : (Number(a[key]) - Number(b[key])) * (asc ? 1 : -1),
              )
              .map((x) => (
                <tr className="border-b border-slate-100" key={x[0]}>
                  <td className="max-w-52 truncate py-2 text-left" title={x[1]}>
                    <b>{x[0]}</b>
                    <br />
                    {x[1]}
                  </td>
                  {[4, 5, 6, 7].map((k) => (
                    <td className="px-3" key={k}>
                      {fmt(x[k] as number | null)}
                    </td>
                  ))}
                </tr>
              ))}
          </tbody>
        </table>
      </div>
    </>
  );
}
function Chart({ h }: { h: Day[] }) {
  const [period, set] = useState(252);
  const rows = h.slice(-period),
    prices = rows.map((r) => r[1]),
    min = Math.min(...prices),
    span = Math.max(...prices) - min || 1;
  const x = (j: number) => (j * 900) / (rows.length - 1);
  return (
    <div className="space-y-2">
      <div className="flex flex-wrap gap-1">
        {[63, 126, 252, 756, 1260, 2520].map((n, j) => (
          <button
            className={button(period === n)}
            key={n}
            onClick={() => set(n)}
          >
            {["3か月", "6か月", "1年", "3年", "5年", "10年"][j]}
          </button>
        ))}
      </div>
      {([1, 2] as const).map((k) => (
        <div key={k}>
          <b>
            {k === 1
              ? "QQQ 終値 ($)　" + fmt(min) + " 〜 " + fmt(min + span)
              : "強欲指数　0 〜 100"}
          </b>
          <svg
            viewBox="0 0 900 120"
            className="w-full bg-slate-50"
            role="img"
            aria-label={k === 1 ? "QQQ終値" : "強欲指数"}
          >
            {k === 2 && (
              <>
                <rect width="900" height="18" fill="#ffe4e6" />
                <rect y="96" width="900" height="24" fill="#dbeafe" />
              </>
            )}
            <path
              fill="none"
              stroke={k === 1 ? "#0f766e" : "#334155"}
              strokeWidth="1.6"
              d={rows
                .map((r, j) =>
                  r[k] == null
                    ? ""
                    : (rows[j - 1]?.[k] == null ? "M" : "L") +
                      x(j) +
                      " " +
                      (120 -
                        120 *
                          (k === 1 ? (r[1] - min) / span : Number(r[2]) / 100)),
                )
                .join(" ")}
            />
            {k === 1 &&
              rows.map(
                (r, j) =>
                  r[2] != null &&
                  r[2] <= 20 &&
                  Number(rows[j - 1]?.[2]) > 20 && (
                    <circle
                      key={j}
                      cx={x(j)}
                      cy={120 - (120 * (r[1] - min)) / span}
                      r="4"
                      fill="#2563eb"
                    >
                      <title>
                        {r[0]}　{r[2]}点
                      </title>
                    </circle>
                  ),
              )}
          </svg>
        </div>
      ))}
      <div className="flex justify-between text-xs">
        <span>{rows[0][0]}</span>青丸 ＝ 20以下に低下
        <span>{rows.at(-1)?.[0]}</span>
      </div>
      <p className="text-xs text-slate-600">
        記録開始前は現在の構成銘柄による参考試算（生存者バイアスあり）。算出に必要な履歴が不足する期間は空白です。
      </p>
    </div>
  );
}
function Results({ data }: { data: Data }) {
  const [estimate, set] = useState(false);
  const h = data.history;
  return (
    <div className="space-y-3">
      <h3 className="font-bold">指数帯別の過去成績</h3>
      <label>
        <input
          type="checkbox"
          checked={estimate}
          onChange={(e) => set(e.target.checked)}
        />{" "}
        現在の構成銘柄による参考試算も含める（生存者バイアスあり）
      </label>
      <p>
        実測 {Object.keys(data.observed).length}{" "}
        日。各該当日の翌営業日始値から21・63・126・252営業日目の終値までの平均騰落率。期間重複あり。配当・費用・為替を除外。最大下落は購入価格から1年間の最安値まで。
      </p>
      <div className="overflow-auto">
        <table className="w-full text-right whitespace-nowrap">
          <thead>
            <tr>
              {[
                "点数",
                "該当日",
                "1か月",
                "3か月",
                "6か月",
                "1年",
                "1年標本",
                "勝率",
                "最大下落",
              ].map((t) => (
                <th key={t} className="p-2">
                  {t}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {[10, 20, 30, 40, 50, 100].map((end, j) => {
              const start = j ? j * 10 + 1 : 0;
              const ids = h.flatMap(([day, , s], idx) =>
                s != null &&
                s >= start &&
                s <= end &&
                (estimate || day in data.observed)
                  ? [idx]
                  : [],
              );
              const groups = [21, 63, 126, 252].map((n) =>
                ids.flatMap((idx) => {
                  const entry = h[idx + 1]?.[3];
                  return entry && h[idx + n]
                    ? [100 * (h[idx + n][1] / entry - 1)]
                    : [];
                }),
              );
              const losses = ids.flatMap((idx) => {
                const entry = h[idx + 1]?.[3];
                if (!entry || !h[idx + 252]) return [];
                const lows = h.slice(idx + 1, idx + 253).map((r) => r[4]);
                return lows.includes(null)
                  ? []
                  : [100 * (Math.min(...lows.map(Number)) / entry - 1)];
              });
              const y = groups[3];
              return (
                <tr key={j} className="border-t border-slate-100">
                  <td>
                    {start}〜{end}
                  </td>
                  <td>{ids.length}</td>
                  {groups.map((g, k) => (
                    <td key={k} className="p-2">
                      {g.length
                        ? fmt(g.reduce((a, b) => a + b, 0) / g.length, "%")
                        : "—"}
                    </td>
                  ))}
                  <td>{y.length}</td>
                  <td>
                    {y.length
                      ? fmt(
                          (100 * y.filter((v) => v > 0).length) / y.length,
                          "%",
                        )
                      : "—"}
                  </td>
                  <td>
                    {losses.length ? fmt(Math.min(0, ...losses), "%") : "—"}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </div>
  );
}
