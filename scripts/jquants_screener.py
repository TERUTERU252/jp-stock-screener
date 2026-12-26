"""
日本株 毎日自動スクリーニングスクリプト（J-Quants API v2 連携）
- 新高値ブレイク投資（DUKE。式）向け指標
- 配当ちゅりおさん（高配当・増配・財務健全）向け指標
の両方を計算し、public/data/screening.json に出力します。
"""

from __future__ import annotations

import json
import os
from datetime import datetime, timedelta, timezone
from pathlib import Path
from typing import Any

import pandas as pd
import requests
from dotenv import load_dotenv

BASE_URL = "https://api.jquants.com/v2"
JST = timezone(timedelta(hours=9))
ROOT_DIR = Path(__file__).resolve().parent.parent
OUTPUT_PATH = ROOT_DIR / "public" / "data" / "screening.json"


def fetch_paginated(
    endpoint: str, headers: dict[str, str], params: dict[str, Any]
) -> list[dict[str, Any]]:
    """pagination_key を辿って全件取得する。"""
    items: list[dict[str, Any]] = []
    query = dict(params)
    while True:
        res = requests.get(f"{BASE_URL}{endpoint}", headers=headers, params=query, timeout=30)
        res.raise_for_status()
        payload = res.json()
        items.extend(payload.get("data", []))
        pagination_key = payload.get("pagination_key")
        if not pagination_key:
            break
        query["pagination_key"] = pagination_key
    return items


def to_float(val: Any) -> float | None:
    try:
        if val is None or val == "" or val == "-":
            return None
        return float(val)
    except (TypeError, ValueError):
        return None


def main() -> None:
    load_dotenv(ROOT_DIR / ".env.local")
    load_dotenv(ROOT_DIR / ".env")

    api_key = os.getenv("JQUANTS_API_KEY", "").strip()
    if not api_key:
        raise RuntimeError("JQUANTS_API_KEY を .env.local または環境変数に設定してください。")

    headers = {"x-api-key": api_key}

    print("1/3 上場銘柄一覧 (/v2/equities/master) を取得中...")
    listed = fetch_paginated("/equities/master", headers, {})
    df_listed = pd.DataFrame(listed)
    df_listed = df_listed[df_listed["MktNm"].isin(["プライム", "スタンダード", "グロース"])].copy()

    today = datetime.now(JST).date()
    from_date = (today - timedelta(days=370)).strftime("%Y-%m-%d")
    to_date = today.strftime("%Y-%m-%d")

    print(f"2/3 株価四本値を取得中 ({from_date} ~ {to_date})...")
    quotes: list[dict[str, Any]] = []
    for code in df_listed["Code"].tolist():
        try:
            q = fetch_paginated(
                "/equities/bars/daily",
                headers,
                {"code": code, "from": from_date, "to": to_date},
            )
            quotes.extend(q)
        except requests.HTTPError as err:
            print(f"  skip quotes {code}: {err}")

    if not quotes:
        raise RuntimeError("株価データを取得できませんでした。APIキー・プラン範囲をご確認ください。")

    df_quotes = pd.DataFrame(quotes)
    df_quotes["Date"] = pd.to_datetime(df_quotes["Date"])
    for col in ["AdjC", "AdjH", "AdjL", "AdjVo", "Va"]:
        if col in df_quotes.columns:
            df_quotes[col] = pd.to_numeric(df_quotes[col], errors="coerce")
    df_quotes = df_quotes.dropna(subset=["AdjC"]).sort_values(["Code", "Date"])

    print("3/3 財務情報 (/v2/fins/summary) を取得中...")
    statements_by_code: dict[str, dict[str, Any]] = {}
    for code in df_listed["Code"].tolist():
        try:
            st = fetch_paginated("/fins/summary", headers, {"code": code})
            if st:
                st_sorted = sorted(st, key=lambda x: x.get("DiscDate", ""))
                statements_by_code[code] = st_sorted[-1]
        except requests.HTTPError:
            pass

    results: list[dict[str, Any]] = []
    latest_market_date = df_quotes["Date"].max().strftime("%Y-%m-%d")

    for _, info in df_listed.iterrows():
        code = str(info["Code"])
        q = df_quotes[df_quotes["Code"] == code]
        if len(q) < 25:
            continue

        latest = q.iloc[-1]
        prev = q.iloc[-2]
        close = float(latest["AdjC"])
        prev_close = float(prev["AdjC"])
        change_pct = ((close - prev_close) / prev_close * 100) if prev_close else 0.0

        high_52w = float(q["AdjH"].max())
        dist_from_high_pct = ((close - high_52w) / high_52w * 100) if high_52w else -99.0

        vol_today = float(latest["AdjVo"] or 0)
        vol_20d = float(q.iloc[-21:-1]["AdjVo"].mean() or 0)
        volume_ratio_20d = round(vol_today / vol_20d, 2) if vol_20d > 0 else 1.0

        box_window = q.iloc[-60:-5] if len(q) >= 60 else q.iloc[:-5]
        box_high = float(box_window["AdjH"].max())
        box_low = float(box_window["AdjL"].min())
        consolidation_range_pct = (
            round((box_high - box_low) / box_low * 100, 1) if box_low > 0 else 0.0
        )

        sparkline = [round(float(x), 1) for x in q.iloc[-30:]["AdjC"].tolist()]

        st = statements_by_code.get(code, {})
        sales = to_float(st.get("Sales"))
        op_profit = to_float(st.get("OP"))
        forecast_div = to_float(st.get("FDivAnn")) or to_float(st.get("DivAnn"))
        forecast_eps = to_float(st.get("FEPS")) or to_float(st.get("EPS"))
        equity_ratio = to_float(st.get("EqAR"))
        bps = to_float(st.get("BPS"))
        shares = to_float(st.get("ShOutFY"))

        market_cap_oku = round((close * shares) / 1e8, 1) if shares else 0.0
        va = to_float(latest.get("Va")) or (close * vol_today)
        turnover_oku = round(va / 1e8, 2)
        div_yield = round((forecast_div / close) * 100, 2) if forecast_div and close > 0 else 0.0
        payout_ratio = (
            round((forecast_div / forecast_eps) * 100, 1)
            if forecast_div and forecast_eps and forecast_eps > 0
            else None
        )
        per = round(close / forecast_eps, 1) if forecast_eps and forecast_eps > 0 else None
        pbr = round(close / bps, 2) if bps and bps > 0 else None
        roe = round((forecast_eps / bps) * 100, 1) if forecast_eps and bps and bps > 0 else None
        op_margin = round((op_profit / sales) * 100, 1) if sales and op_profit and sales > 0 else 0.0

        results.append(
            {
                "code": code[:4],
                "jquantsCode": code,
                "name": str(info.get("CoName", "")),
                "market": str(info.get("MktNm", "")),
                "sector": str(info.get("S33Nm", "")),
                "price": round(close, 1),
                "changePct": round(change_pct, 2),
                "marketCapOku": market_cap_oku,
                "turnoverOku": turnover_oku,
                "high52w": round(high_52w, 1),
                "distanceFromHighPct": round(dist_from_high_pct, 2),
                "is52wHighBreak": dist_from_high_pct >= -1.5,
                "volumeRatio20d": volume_ratio_20d,
                "consolidationRangePct": consolidation_range_pct,
                "breakoutCount": 1 if consolidation_range_pct <= 22 else 2,
                "dividendYieldPct": div_yield,
                "payoutRatioPct": payout_ratio if payout_ratio is not None else 0.0,
                "equityRatioPct": (
                    round(equity_ratio * 100, 1)
                    if equity_ratio and equity_ratio <= 1
                    else (equity_ratio or 0.0)
                ),
                "consecutiveNonCutYears": 0,
                "per": per,
                "pbr": pbr,
                "roePct": roe,
                "opMarginPct": op_margin,
                "salesGrowthPct": 0.0,
                "opProfitGrowthPct": 0.0,
                "bigChangeNote": "",
                "sparkline": sparkline,
            }
        )

    OUTPUT_PATH.parent.mkdir(parents=True, exist_ok=True)
    payload = {
        "updatedAt": datetime.now(JST).isoformat(),
        "marketDate": latest_market_date,
        "source": "jquants",
        "totalCount": len(results),
        "stocks": results,
    }
    OUTPUT_PATH.write_text(json.dumps(payload, ensure_ascii=False, indent=2), encoding="utf-8")
    print(f"完了: {len(results)} 銘柄を {OUTPUT_PATH} に保存しました。")


if __name__ == "__main__":
    main()
