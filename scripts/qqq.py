"""Daily US close. No imputation across sessions."""

import json
import time
from io import BytesIO
from pathlib import Path
from urllib.request import Request, urlopen
from urllib.parse import quote
import numpy as np
import pandas as pd

OUT = Path("public/data/qqq.json")
MAG = set("AAPL MSFT AMZN GOOGL GOOG META NVDA TSLA".split())
CHIPS = set(
    "NVDA AMD AVGO ASML INTC MU QCOM TXN AMAT ARM LRCX KLAC ADI MRVL MPWR NXPI ALAB TER MCHP ON".split()
)
ANCHORS = [
    (25, 50, 75),
    (-15, 0, 15),
    (40, 23, 14),
    (10, 50, 90),
    (15, 50, 85),
    (65, 100, 140),
    (-10, 0, 10),
    (40, 10, 0),
]
WEIGHTS = [0.15, 0.15, 0.15, 0.15, 0.10, 0.10, 0.10, 0.10]


def get(url):
    with urlopen(Request(url, headers={"User-Agent": "Mozilla/5.0"}), timeout=25) as r:
        return r.read()


def prices(ticker):
    for host in ("query2", "query1"):
        try:
            data = json.loads(
                get(
                    f"https://{host}.finance.yahoo.com/v8/finance/chart/{quote(ticker)}?interval=1d&range=10y"
                )
            )
            return parse(data, ticker)
        except Exception as e:
            print(ticker, e)
            time.sleep(2)
    return pd.DataFrame(columns=["open", "close", "high", "low"], dtype=float)


def parse(data, ticker):
    obj = data["chart"]["result"][0]
    if obj["meta"]["symbol"] != ticker:
        raise ValueError(ticker)
    idx = pd.to_datetime(obj["timestamp"], unit="s").normalize()
    frame = pd.DataFrame(obj["indicators"]["quote"][0], index=idx)
    return frame[~idx.duplicated(keep="last")].sort_index().dropna(subset=["close"])


def rsi(c):
    d = c.diff()

    def smooth(x):
        x = x.dropna()
        if len(x) < 14:
            return pd.Series(index=c.index, dtype=float)
        y = x.iloc[13:].copy()
        y.iloc[0] = x.iloc[:14].mean()
        return y.ewm(alpha=1 / 14, adjust=False).mean().reindex(c.index)

    u, v = smooth(d.clip(lower=0)), smooth((-d).clip(lower=0))
    return (100 * u / (u + v)).mask(u + v == 0, 50)


def scale(x, anchors):
    points = [0, 50, 100]
    if anchors[0] > anchors[-1]:
        points.reverse()
    return np.interp(x, sorted(anchors), points)


def table(frame):
    return json.loads(frame.to_json(orient="values", double_precision=4))


def compute(names, frames, subset=False):
    q = frames["QQQ"]
    c = q.close
    vol = frames["^VXN"].close.reindex(c.index)

    def matrix(k):
        return pd.DataFrame(
            {t: frames[t][k].reindex(c.index) for t in names}, index=c.index
        )

    close = matrix("close")
    high, low = matrix("high"), matrix("low")
    top = high.rolling(252).max()
    bottom = low.rolling(252).min()
    rs = close.apply(rsi)
    diff = close.diff()
    ma = {n: close.rolling(n).mean() for n in [50, 200]}
    valid = close.notna()

    def pct(flag, mask):
        return flag.where(mask).mean(axis=1) * 100

    adv = (diff > 0).sum(axis=1).rolling(25).sum()
    dec = (diff < 0).sum(axis=1).rolling(25).sum()
    ratio = (100 * adv / dec.replace(0, np.nan)).mask((dec == 0) & (adv > 0), 140)
    breadth = [pct(close > m, m.notna()) for m in ma.values()]
    hl = pct(
        (high == top).astype(int) - (low == bottom).astype(int),
        top.notna() & bottom.notna(),
    )
    raw = pd.concat(
        [
            rsi(c),
            100 * (c / c.rolling(125).mean() - 1),
            vol,
            *breadth,
            ratio,
            hl,
            pct(rs < 30, rs.notna()),
        ],
        axis=1,
    )
    scores = np.column_stack([scale(raw.iloc[:, i], a) for i, a in enumerate(ANCHORS)])
    coverage = valid.mean(axis=1)
    ok = (coverage.rolling(26).min() >= 0.9) & (
        (top.notna() & bottom.notna() & ma[200].notna()).mean(axis=1) >= 0.8
    )
    score = pd.Series(scores @ WEIGHTS, index=c.index).where(ok).round()
    if len(c) < 253 or not np.isfinite(score.iloc[-1]):
        raise ValueError("Incomplete QQQ, VXN or breadth")
    if subset:
        return int(score.iloc[-1])
    groups = [int(score.iloc[-1])]
    for tickers in (MAG, set(names) - MAG, CHIPS):
        members = {k: v for k, v in names.items() if k in tickers}
        try:
            groups.append(compute(members, frames, True))
        except ValueError:
            groups.append(None)
    rows = pd.concat(
        [
            close.iloc[-1],
            rs.iloc[-1],
            100 * (close.iloc[-1] / ma[50].iloc[-1] - 1),
            100 * (close.iloc[-1] / top.iloc[-1] - 1),
        ],
        axis=1,
    )

    def group(t):
        return "M7" if t in MAG else "その他"

    stocks = [
        [t, names[t], group(t), t in CHIPS, *values]
        for t, values in zip(rows.index, table(rows))
    ]
    return dict(
        groups=groups,
        date=c.index[-1].strftime("%Y-%m-%d"),
        stocks=stocks,
        indicators=table(
            pd.DataFrame({"value": raw.iloc[-1].values, "score": scores[-1]})
        ),
        averages=[c.tail(n).mean() for n in [5, 20, 50, 200]],
        high=q.high.tail(252).max(),
        vmax=vol.tail(5).max(),
        history=table(
            pd.DataFrame(
                dict(
                    day=c.index.strftime("%Y-%m-%d"),
                    price=c,
                    score=score,
                    opening=q.open,
                    low=q.low,
                )
            )
        ),
    )


def save(result):
    old = json.loads(OUT.read_text()) if OUT.exists() else {}
    if old.get("date", "") > result["date"]:
        raise ValueError("Date regression")
    # Record only observed daily universes. Never overwrite earlier observed scores with backfills.
    observed = old.get("observed", {})
    observed[result["date"]] = [
        result["history"][-1][2],
        [s[0] for s in result["stocks"] if s[4] is not None],
    ]
    for row in result["history"]:
        if row[0] in observed:
            row[2] = observed[row[0]][0]
    result["observed"] = observed
    temp = OUT.with_suffix(".tmp")
    temp.write_text(json.dumps(result, allow_nan=False, separators=(",", ":")))
    temp.replace(OUT)


if __name__ == "__main__":
    members = pd.read_html(
        BytesIO(get("https://www.slickcharts.com/nasdaq100")), flavor="lxml"
    )[0]
    names = dict(zip(members.Symbol, members.Company))
    if not 98 <= len(names) <= 106 or not MAG <= names.keys():
        raise ValueError("Check Nasdaq universe")
    frames = {}
    for t in ["QQQ", "^VXN", *names]:
        frames[t] = prices(t)
        time.sleep(1)
    save(compute(names, frames))
