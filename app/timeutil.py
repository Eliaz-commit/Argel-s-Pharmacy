"""Timestamps are stored as UTC ISO-8601 text; a business day is a Philippine calendar day."""
from datetime import date, datetime, timedelta, timezone

PH = timezone(timedelta(hours=8))  # the Philippines has no daylight saving time


def utcnow():
    return datetime.now(timezone.utc)


def iso(dt):
    return dt.astimezone(timezone.utc).isoformat(timespec="seconds")


def now_iso():
    return iso(utcnow())


def today_ph():
    return utcnow().astimezone(PH).date()


def ph_day_bounds(d):
    """(start, end) of a Philippine day as UTC ISO strings; use start <= t < end."""
    start = datetime(d.year, d.month, d.day, tzinfo=PH)
    return iso(start), iso(start + timedelta(days=1))


def to_ph(s):
    return datetime.fromisoformat(s).astimezone(PH)


def fmt(s):
    if not s:
        return ""
    dt = to_ph(s)
    return f"{dt.day} {dt:%b %Y}, {dt.hour % 12 or 12}:{dt:%M %p}"


def fmt_time(s):
    dt = to_ph(s)
    return f"{dt.hour % 12 or 12}:{dt:%M %p}"


def fmt_date(d):
    if isinstance(d, str):
        d = date.fromisoformat(d)
    return f"{d.day} {d:%b %Y}"


def csv_time(s):
    return to_ph(s).strftime("%Y-%m-%d %H:%M") if s else ""
