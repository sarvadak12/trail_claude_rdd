"""Unit tests for deterioration.py (trend, repairs, forecast, zones)."""
import os, sys, tempfile
from datetime import datetime, timedelta, timezone

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
os.environ.setdefault("ROADWATCH_DB", os.path.join(tempfile.mkdtemp(), "t.db"))

import db  # noqa: E402
from deterioration import analyse, theil_sen, zone_of  # noqa: E402

T0 = datetime(2026, 6, 1, tzinfo=timezone.utc)


def series(*scores, step=30):
    return [{"date": (T0 + timedelta(days=i * step)).isoformat(), "score": s} for i, s in enumerate(scores)]


def test_theil_sen_ignores_one_outlier():
    pts = [(0, 90), (30, 80), (60, 70), (90, 20), (120, 50)]   # 90-day point is an odd photo
    m, _ = theil_sen(pts)
    assert -0.36 < m < -0.30   # ~ -10 points per 30 days, not pulled down by the outlier


def test_rate_and_forecast():
    r = analyse(series(90, 80, 70, 60), today=T0 + timedelta(days=90))
    assert abs(r["rate"] - (-10.15)) < 0.2
    assert r["status"] == "Deteriorating" and r["reliability"] == "Medium"
    days = (datetime.fromisoformat(r["forecast_date"]) - (T0 + timedelta(days=90))).days
    assert 55 <= days <= 62         # 60 -> 40 at ~10 points/month


def test_repair_restarts_trend():
    r = analyse(series(60, 52, 45, 92, 90, 88), today=T0 + timedelta(days=150))
    assert r["repaired_at"] == series(0, 0, 0, 0)[3]["date"]
    assert r["trend_reports"] == 3 and -2.2 < r["rate"] < -1.8


def test_not_enough_data():
    r = analyse(series(80, 70))
    assert r["rate"] is None and r["status"] == "Not enough data" and r["forecast_date"] is None
    same_day = [{"date": T0.isoformat(), "score": s} for s in (80, 70, 60)]
    assert analyse(same_day)["rate"] is None


def test_zone_and_road_key():
    assert db.road_key("Karve Rd.") == db.road_key("karve road") == "karve"
    assert db.road_key("Unknown Road") is None
    assert zone_of(["Karve Road, Kothrud, Pune, Maharashtra 411038", "Kothrud, Pune"], "Karve Road", "Pune") == "Kothrud"
    assert zone_of([None], None, "Unknown City") == "Other"
