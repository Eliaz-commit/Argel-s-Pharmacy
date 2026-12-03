from datetime import date, datetime, timezone

from app import timeutil


def test_day_bounds_are_philippine_midnights():
    start, end = timeutil.ph_day_bounds(date(2026, 12, 3))
    assert start == "2026-12-02T16:00:00+00:00"
    assert end == "2026-12-03T16:00:00+00:00"


def test_late_utc_falls_on_next_ph_day():
    t = timeutil.iso(datetime(2026, 12, 3, 16, 30, tzinfo=timezone.utc))  # 00:30 on 4 Dec in Manila
    start3, end3 = timeutil.ph_day_bounds(date(2026, 12, 3))
    start4, end4 = timeutil.ph_day_bounds(date(2026, 12, 4))
    assert not (start3 <= t < end3)
    assert start4 <= t < end4


def test_fmt():
    assert timeutil.fmt("2026-12-03T06:05:00+00:00") == "3 Dec 2026, 2:05 PM"
    assert timeutil.fmt("2026-12-02T16:00:00+00:00") == "3 Dec 2026, 12:00 AM"
    assert timeutil.csv_time("2026-12-03T06:05:00+00:00") == "2026-12-03 14:05"
