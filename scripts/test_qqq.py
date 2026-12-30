import unittest
import pandas as pd
from qqq import compute, rsi, scale


class QQQ(unittest.TestCase):
    def test_scores(self):
        self.assertEqual(scale(42, (40, 23, 14)), 0)
        self.assertEqual(scale(23, (40, 23, 14)), 50)
        self.assertEqual(scale(18.5, (40, 23, 14)), 75)
        self.assertEqual(scale(75, (25, 50, 75)), 100)

    def test_wilder(self):
        c = pd.Series([*range(15), 13])
        s = rsi(c)
        self.assertTrue(pd.isna(s[13]))
        self.assertEqual(s[14], 100)
        self.assertAlmostEqual(s[15], 100 * 13 / 14)

    def test_missing(self):
        idx = pd.bdate_range("2024-01-01", periods=300)
        f = pd.DataFrame(
            {k: range(1, 301) for k in ["open", "high", "low", "close"]}, index=idx
        )
        frames = {"QQQ": f, "^VXN": f * 0 + 14, "NVDA": f}
        self.assertGreater(compute({"NVDA": "Nvidia"}, frames, True), 85)
        for t in ["NVDA", "^VXN"]:
            with self.assertRaises(ValueError):
                compute({"NVDA": "Nvidia"}, {**frames, t: f.iloc[:-1]}, True)
