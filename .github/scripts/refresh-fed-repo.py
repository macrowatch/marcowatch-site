"""Publish the official daily overnight repo amount (NY Fed, distributed by FRED)."""
from __future__ import annotations
import csv
import io
import json
import math
import urllib.request
from datetime import date, datetime, timedelta, timezone
from pathlib import Path
from zoneinfo import ZoneInfo
from calendar import monthrange

SERIES = "RPONTTLD"
SOURCE = "Federal Reserve Bank of New York via FRED"
SOURCE_URL = "https://fred.stlouisfed.org/series/RPONTTLD"
CSV_URL = "https://fred.stlouisfed.org/graph/fredgraph.csv?id=RPONTTLD&cosd=2000-01-01"
FILE = Path("fed-repo.json")
SCHEMA = "macrowatch-fed-repo-v1"
NY = ZoneInfo("America/New_York")

def parse_csv(text, today):
    reader = csv.DictReader(io.StringIO(text.lstrip("\ufeff")))
    datekey = next((k for k in ("observation_date", "DATE") if k in (reader.fieldnames or [])), None)
    if not datekey or SERIES not in (reader.fieldnames or []):
        raise ValueError("Unexpected FRED CSV header")
    rows = {}
    seen = set()
    for row in reader:
        day = date.fromisoformat(row[datekey])
        if day > today:
            raise ValueError("Future observation in FRED download")
        if day in seen:
            raise ValueError(f"Duplicate observation: {day}")
        seen.add(day)
        raw = (row[SERIES] or "").strip()
        if raw in ("", "."):
            continue
        v = float(raw)
        if not math.isfinite(v) or v < 0:
            raise ValueError(f"Invalid operation amount: {day}")
        rows[day] = v
    return [[day.isoformat(), rows[day]] for day in sorted(rows)]

def nth_weekday(year, month, weekday, nth):
    first = date(year, month, 1)
    return first + timedelta(days=(weekday-first.weekday())%7+7*(nth-1))

def last_weekday(year, month, weekday):
    last = date(year, month, monthrange(year, month)[1])
    return last - timedelta(days=(last.weekday()-weekday)%7)

def holidays(year):
    # New York Fed schedule: Sunday holidays observed Monday; Saturday closed
    # already, no extra Friday closure. https://www.newyorkfed.org/aboutthefed/holiday_schedule.html
    fixed = [date(year, 1, 1), date(year, 6, 19), date(year, 7, 4), date(year, 11, 11), date(year, 12, 25)]
    if year < 2022:
        fixed.remove(date(year, 6, 19))
    result = {d+timedelta(days=1) if d.weekday()==6 else d for d in fixed}
    result.update([nth_weekday(year,1,0,3), nth_weekday(year,2,0,3),
                   last_weekday(year,5,0), nth_weekday(year,9,0,1),
                   nth_weekday(year,10,0,2), nth_weekday(year,11,3,4)])
    return result

def expected_date(now):
    local = now.astimezone(NY)
    d = local.date()
    # Allow publication time after the second daily operation.
    if local.hour < 18:
        d -= timedelta(days=1)
    while d.weekday()>=5 or d in holidays(d.year):
        d -= timedelta(days=1)
    return d.isoformat()

def download():
    req=urllib.request.Request(CSV_URL,headers={"User-Agent":"MacroWatch/1.0 (public economic data)","Accept":"text/csv"})
    with urllib.request.urlopen(req,timeout=45) as response:
        return response.read().decode("utf-8-sig")

def update(file=FILE, now=None, fetch=download):
    now=now or datetime.now(timezone.utc)
    old=json.loads(file.read_text()) if file.exists() else {}
    previous=old.get("points",[])
    check=now.isoformat()
    expected=expected_date(now)
    base={"schema":SCHEMA,"series":SERIES,"source":SOURCE,"sourceUrl":SOURCE_URL,
          "unit":"Mrd. USD","checkedAt":check,"expectedDate":expected}
    try:
        rows=parse_csv(fetch(),now.astimezone(NY).date())
        if len(rows)<1000 or rows[0][0]>"2001-01-01":
            raise ValueError("Incomplete historical dataset")
        if previous and (rows[-1][0]<previous[-1][0] or len(rows)<len(previous)*0.98):
            raise ValueError("Source response regressed or lost history")
        status="ok" if rows[-1][0]>=expected else "stale"
        result={**base,"status":status,"lastSuccessAt":check,"points":rows}
        print(f"FRED {SERIES}: {len(rows)} observations, {rows[0][0]} to {rows[-1][0]} = {rows[-1][1]} billion USD; {status}; expected {expected}")
    except Exception as exc:
        # Keep last verified snapshot; never replace it with zeros or fake data.
        result={**base,"status":"failed","lastSuccessAt":old.get("lastSuccessAt"),"points":previous}
        print("::warning::FRED repo download failed:",str(exc))
    tmp=file.with_suffix(".tmp")
    tmp.write_text(json.dumps(result,separators=(",",":"),ensure_ascii=False)+"\n")
    tmp.replace(file)
    return result

if __name__=="__main__":
    update()
