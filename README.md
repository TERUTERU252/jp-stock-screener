This is a [Next.js](https://nextjs.org) project bootstrapped with [`create-next-app`](https://nextjs.org/docs/app/api-reference/cli/create-next-app).

## Getting Started

First, run the development server:

```bash
npm run dev
# or
yarn dev
# or
pnpm dev
# or
bun dev
```

Open [http://localhost:3000](http://localhost:3000) with your browser to see the result.

You can start editing the page by modifying `app/page.tsx`. The page auto-updates as you edit the file.

This project uses [`next/font`](https://nextjs.org/docs/app/building-your-application/optimizing/fonts) to automatically optimize and load [Geist](https://vercel.com/font), a new font family for Vercel.

## Learn More

To learn more about Next.js, take a look at the following resources:

- [Next.js Documentation](https://nextjs.org/docs) - learn about Next.js features and API.
- [Learn Next.js](https://nextjs.org/learn) - an interactive Next.js tutorial.

You can check out [the Next.js GitHub repository](https://github.com/vercel/next.js) - your feedback and contributions are welcome!

## Deploy on Vercel

The easiest way to deploy your Next.js app is to use the [Vercel Platform](https://vercel.com/new?utm_medium=default-template&filter=next.js&utm_source=create-next-app&utm_campaign=create-next-app-readme) from the creators of Next.js.

Check out our [Next.js deployment documentation](https://nextjs.org/docs/app/building-your-application/deploying) for more details.


## 日本株の全銘柄取得（Yahoo Finance）

固定ウォッチリストではなく、[JPX東証上場銘柄一覧](https://www.jpx.co.jp/markets/statistics-equities/misc/01.html) の最新月末ファイルからプライム・スタンダード・グロースの内国普通株式（4桁・英数字のコード）を取得します。ETF、REIT、種類株式、PRO Market等は対象外です。月次一覧のため月中の上場・廃止は次回一覧まで反映されない場合があります。

```bash
python -m pip install -r scripts/requirements-yahoo.txt
npm ci
node --test scripts/yahoo_fetch.test.mjs
npm run screen
```

- 全銘柄タブで取得できた全銘柄を確認し、100銘柄ずつページ表示します。CSV出力は全検索結果です。取得数／JPX対象数、銘柄一覧の基準日、株価基準日と未取得数を表示します。株価のみ取得できた銘柄も掲載します。
- 取得できない指標は null（未確認）とし、非減配年数を配当利回りから推測しません。自己資本比率はD/Eからの概算、利益成長率はYahooのearningsGrowthです。ブレイク回数は保ち合い幅による従来の簡易判定で、実績回数ではありません。
- スクリーニング条件の適合判定には株価基準日が一致する銘柄のみ使用し、取得不足で条件判定できない銘柄は全銘柄タブで確認できます。
- JPX取得失敗、株価全件失敗、Yahooのレート制限、取得済みデータより古い基準日では処理を失敗にして直前のJSONを保護します。一部未取得時は取得率を明示します。Yahooの無料・非公式データ取得は全銘柄の取得成功や所要時間を保証しません。日次数千件のリクエストとGitHub Actions利用分数に注意してください。
- 株価の実動作を少数で確認する場合は `SCREEN_TEST_SYMBOLS=1301,464A npm run screen`（PowerShell: `$env:SCREEN_TEST_SYMBOLS='1301,464A'; npm run screen`）で標準出力に出します。本番JSONを変更しません。
- ローカルで保管したJPX Excelを使う場合は環境変数 `JPX_WORKBOOK` にファイルパスを指定します。必要に応じて `PYTHON_BIN` でPython実行コマンドを指定できます。
