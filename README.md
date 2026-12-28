# jp-stock-screener — 日本株マルチ・スクリーナー

東証プライム・スタンダード・グロースの全内国普通株式を毎日取得し、
**新高値ブレイク投資（DUKE。式）**・**配当ちゅりおさん（高配当・増配株）**の2戦略でスクリーニングする Next.js アプリです。
2026年12月のアップデートで、**日本版グリード指数（JP Fear & Greed）**・**業種別ヒートマップ**・**25日リターン／相対強度**を追加しました。

- フレームワーク: Next.js 16（App Router）/ React 19 / Tailwind CSS 4
- データソース: Yahoo Finance（毎日の自前取得・無料）または J-Quants API v2（任意）
- データファイル: `public/data/screening.json`（スキーマ v3）

---

## 1. 画面の機能

| 機能 | 内容 |
| --- | --- |
| **全銘柄タブ** | 取得できた全銘柄を100件ずつページ表示。検索（コード・銘柄名・業種）とソートに対応 |
| **新高値ブレイク投資（DUKE。式）** | 52週高値乖離・出来高倍率・保ち合い幅・売買代金・利益成長率で抽出。条件はスライダーで調整し localStorage に保存 |
| **配当ちゅりおさん（高配当株）** | 配当利回り・配当性向・自己資本比率（概算）・非減配年数・時価総額で抽出 |
| **ウォッチリスト（比較）** | ★で登録した銘柄を横断比較（localStorage 保存） |
| **日本版グリード指数** | 6要素の合成スコア（0〜100）をゲージ・要素別バー・推移グラフで表示 |
| **業種別ヒートマップ** | 東証33業種の25日平均リターンを色分け。新高値件数も併記 |
| **25日リターン／相対強度** | 各銘柄の25営業日リターンと市場中央値との差（pt）を一覧に表示・ソート可能 |
| **CSV出力** | 現在のタブ・検索条件での一覧をBOM付きUTF-8で出力（25日リターン列を含む） |
| **銘柄詳細モーダル** | 2戦略のチェックリスト（合致/未達）、指標サマリー、株探・Yahoo!ファイナンスへの外部リンク |

データの基準日（`marketDate`）が一致しない銘柄は「全銘柄」「ウォッチリスト」タブのみに表示し、スクリーニング判定には使いません。
取得できなかった指標は `null`（画面では「—」）として扱い、推測値で埋めません。

---

## 2. 日本版グリード指数（JP Fear & Greed）

CNN の Fear & Greed Index を日本株のデータで再構成した 0〜100 の合成指標です。
**0 に近いほど「極度の恐怖」、100 に近いほど「極度の強欲」**を表します。

### 2.1 6つの構成要素

| 要素 | 重み | 生の指標 | 0 / 50 / 100 のアンカー | 算出条件 |
| --- | --- | --- | --- | --- |
| 株価モメンタム `momentum` | 20% | 全市場等ウェイト指数の125日移動平均からの乖離率 | -12% / 0% / +12% | 125営業日以上の系列 |
| 騰落レシオ（25日）`advanceDecline` | 20% | 25営業日の値上がり銘柄数 ÷ 値下がり銘柄数 ×100 | 70% / 100% / 135% | 常時（値下がり0の日は上限側にクランプ） |
| 新高値・新安値 `newHighLow` | 20% | (52週高値更新 − 52週安値更新) ÷ 母数 ×100 | -6% / 0% / +6% | 200営業日以上の高安値 |
| 25日線上の銘柄比率 `aboveMa` | 15% | 終値 > 25日移動平均 の銘柄比率 | 20% / 50% / 80% | 25営業日以上の系列 |
| ボラティリティ `volatility` | 15% | 全市場の平均日次変動率（20日平均）の1年レンジ内パーセンタイル（**逆相関**） | 高位=0 / 中位=50 / 低位=100 | 20日以上の指標履歴 |
| 出来高需給 `volumeDemand` | 10% | 上昇日の出来高合計 ÷ 下落日の出来高合計（25日） | 0.65倍 / 1.00倍 / 1.45倍 | 出来高データ |

- 生値はアンカー間を**線形補間**し、範囲外は 0 / 100 にクランプします（`scripts/lib/sentiment.mjs` の `SENTIMENT_SCALES`）。
- データが無い要素は `null` とし、**残りの要素の重みを再正規化**してスコアを出します。`coverage` に利用できた重みの合計（0〜1）を記録し、画面には「利用可能 n/6 要素」として表示します。
- ゾーンは 0–20 極度の恐怖 / 20–40 恐怖 / 40–60 中立 / 60–80 強欲 / 80–100 極度の強欲 の5段階です。
- 履歴は直近60営業日分を `history` に保存します。画面の推移グラフには、最新日以上の `coverage`（利用できた要素の重み）がある日だけを描画します。

### 2.2 算出のタイミング

| 実行 | 出力される指数 |
| --- | --- |
| `npm run screen`（Yahoo・日次） | 取得した全銘柄の1年日足から6要素すべてを算出（`provisional: false`） |
| `npm run screen:jquants`（J-Quants） | 同上（取得できたユニバース基準） |
| `npm run sentiment`（暫定再計算） | 既存 `screening.json` の sparkline（直近30営業日の終値）のみから再計算（`provisional: true`）。125日モメンタム・新高値/新安値・出来高需給は算出されません |

### 2.3 限界（既知の制約）

- **プット・コール・レシオ**と**クレジット・スプレッド**は無料データで安定取得できないため、要素に含めていません（CNN の7要素のうち2つを、出来高需給とボラティリティで代替）。
- 指数は**取得ユニバース**（例: 全内国普通株式、または J-Quants 取得分）に対するブレッドスです。ユニバースが小さいほど振れが大きくなります。
- 52週高値・安値は取得期間（約1年）内の高安値で判定します。
- 本指数は相場環境を記述する統計指標であり、**投資助言ではありません**。

---

## 3. データ仕様（`public/data/screening.json` / スキーマ v3）

```jsonc
{
  "schemaVersion": 3,
  "updatedAt": "2026-12-25T09:36:24.019Z",  // 取得時刻（UTC）
  "marketDate": "2026-12-25",                // 株価基準日（JST）
  "universeDate": "2026-11-30",              // JPX 銘柄一覧の基準日（Yahoo 取得時）
  "source": "yahoo",                          // "sample" | "yahoo" | "jquants"
  "expectedCount": 3689,                      // 対象母数
  "totalCount": 3600,                         // 取得できた銘柄数
  "freshCount": 3590,                         // 基準日が一致する銘柄数
  "missingCount": 89,                         // 未取得銘柄数
  "sentiment": { "...": "§2 参照" },
  "stocks": [ { "...": "下記" } ]
}
```

### 3.1 `stocks[]`（1銘柄）

| フィールド | 型 | 説明 |
| --- | --- | --- |
| `code` / `jquantsCode` | string | 4桁コード / J-Quants 5桁コード |
| `name` / `market` / `sector` | string | 銘柄名 / 市場区分 / 東証33業種 |
| `price` / `quoteDate` / `changePct` | number / string / number\|null | 終値 / 株価日 / 前日比% |
| `marketCapOku` / `turnoverOku` | number\|null | 時価総額・売買代金（億円） |
| `high52w` / `distanceFromHighPct` / `is52wHighBreak` | number\|null / number\|null / boolean | 52週高値・乖離率・高値ブレイク判定（-1.5%以内） |
| `volumeRatio20d` | number\|null | 出来高 ÷ 20日平均出来高 |
| `consolidationRangePct` / `breakoutCount` | number\|null | 直近55日の保ち合い値幅% / 簡易ブレイク回数（1 or 2） |
| `dividendYieldPct` / `payoutRatioPct` | number\|null | 予想配当利回り% / 配当性向% |
| `equityRatioPct` | number\|null | 自己資本比率（J-Quants: 実績、Yahoo: D/E からの概算） |
| `consecutiveNonCutYears` | number\|null | 非減配年数（J-Quants のみ。Yahoo は `null`） |
| `per` / `pbr` / `roePct` / `opMarginPct` | number\|null | バリュエーション指標 |
| `salesGrowthPct` / `opProfitGrowthPct` | number\|null | 増収率・増益率（Yahoo は earningsGrowth） |
| `bigChangeNote` | string | 注目メモ（現状は空文字） |
| `sparkline` | number[] | 直近30営業日の終値（25日リターン算出にも使用） |

### 3.2 `sentiment`

```jsonc
{
  "version": 1,
  "method": "jp-fear-greed-v1",
  "asOf": "2026-12-25",
  "score": 63, "label": "強欲", "zone": "greed",
  "coverage": 1,                    // 利用できた重みの合計
  "provisional": false,
  "universeSize": 3600,
  "tradingDays": 245,
  "components": [
    { "key": "momentum", "label": "株価モメンタム", "weight": 0.2, "unit": "%",
      "raw": 4.21, "score": 68, "description": "..." }
  ],
  "history": [ { "date": "2026-09-30", "score": 55, "coverage": 1 } ]
}
```

---

## 4. セットアップ

```bash
npm ci
npm run dev     # http://localhost:3000
npm run build   # 本番ビルド（public/data/screening.json を読み込む）
```

- Node.js 22 以上。
- 画面は `public/data/screening.json` をサーバー側で読み込みます（DBなし）。差し替えれば即反映されます。

---

## 5. データ更新

### 5.1 Yahoo Finance（既定・無料）

```bash
python -m pip install -r scripts/requirements-yahoo.txt
npm run screen
```

1. `scripts/jpx_universe.py` が JPX「東証上場銘柄一覧」の最新月末ファイルから対象銘柄を取得
2. `scripts/yahoo_fetch.mjs` が全銘柄の1年日足＋サマリーを取得し、指標とセンチメントを計算
3. 検証を通った場合のみ `public/data/screening.json` をアトミックに置換（失敗時は直前のJSONを保護）

| 環境変数 | 用途 |
| --- | --- |
| `JPX_WORKBOOK` | ローカルに保存した JPX Excel を使う |
| `PYTHON_BIN` | Python 実行コマンドの指定 |
| `SCREEN_TEST_SYMBOLS` | 例 `1301,464A`。指定銘柄だけ取得して標準出力（JSONは更新しない） |

### 5.2 J-Quants API v2（任意）

```bash
echo "JQUANTS_API_KEY=xxxx" > .env.local
npm run screen:jquants          # or: npm run screen:jquants -- --limit=300
```

- `JQUANTS_API_KEY` は J-Quants ダッシュボードの「API Keys」で発行します。
- 無料プランはデータが遅延するため、基準日は `equities/master` の最新日から自動判定します。
- `scripts/jquants_screener.py` は初期の Python 実装で、増益率・非減配年数を算出しない**レガシー**です。現在は Node 版（`jquants_fetch.mjs`）を推奨します。

### 5.3 センチメントだけ再計算

```bash
npm run sentiment
```

既存 `screening.json` から暫定指数を作り直します（`provisional: true`）。画面確認用。

---

## 6. GitHub Actions

`.github/workflows/daily-screen.yml` が平日 19:00 JST（10:00 UTC）に実行します。

1. `npm ci`（+ JPX Excel 用 Python 依存）
2. `npm test`（データ保護・センチメント算出の単体テスト）
3. `npm run screen`
4. `public/data/screening.json` の差分を自動コミット

手動実行は Actions の `workflow_dispatch` から。所要時間は全銘柄で 40〜60 分程度、`timeout-minutes: 180`。

---

## 7. スクリプト一覧

| ファイル | 役割 |
| --- | --- |
| `scripts/yahoo_fetch.mjs` | Yahoo Finance から全銘柄取得 → `screening.json`（センチメント含む） |
| `scripts/jpx_universe.py` | JPX 上場銘柄一覧から対象ユニバースを生成 |
| `scripts/jquants_fetch.mjs` | J-Quants API v2 版の取得 |
| `scripts/jquants_screener.py` | レガシー Python 版（増益率等は未実装） |
| `scripts/lib/sentiment.mjs` | 日本版グリード指数の算出（純関数・テスト対象） |
| `scripts/sentiment_backfill.mjs` | 既存 JSON から暫定指数を再計算 |
| `scripts/*.test.mjs` | `node --test` による単体テスト |

## 8. テスト

```bash
npm test
```

- `scripts/yahoo_fetch.test.mjs`: 基準日判定・欠損時の保護・レート制限時の停止・全銘柄保持・非減配年数を推測しないこと
- `scripts/sentiment.test.mjs`: 上昇/下落相場のスコア方向、6要素の充足、履歴の単調性、欠損要素の再正規化、アンカー補間、ゾーン境界

---

## 9. 免責

本アプリは情報提供・個人利用を目的としたものであり、投資助言・勧誘ではありません。
Yahoo Finance は非公式の無料データであり、全銘柄の取得成功・所要時間・正確性を保証しません。
表示される指数・スコアはデータソースと取得時点に依存します。投資判断は自己責任で行ってください。
