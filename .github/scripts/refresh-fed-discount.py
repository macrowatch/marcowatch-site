"""Publish weekly Wednesday balances of the three Fed Discount Window programs."""
from __future__ import annotations
import csv, io, json, math, urllib.request
from datetime import date, datetime, timedelta, timezone
from pathlib import Path
from zoneinfo import ZoneInfo

SERIES = ["WLCFLPCL", "WLCFLSCL", "WLCFLSECL"]
CSV_URL = "https://fred.stlouisfed.org/graph/fredgraph.csv?id=" + ",".join(SERIES) + "&cosd=2003-01-08"
START = date(2003, 1, 8)
FILE = Path("fed-discount.json")
NY = ZoneInfo("America/New_York")

def expected_date(now):
    # H.4.1 normally posts Thursday at 16:30 ET. Allow through Friday
    # evening for holiday schedules and FRED ingestion.
    local = now.astimezone(NY)
    d = local.date()
    wed = d - timedelta(days=(d.weekday()-2)%7)
    if d < wed + timedelta(days=2) or (d == wed + timedelta(days=2) and local.hour < 20):
        wed -= timedelta(days=7)
    return wed.isoformat()

def parse_csv(raw, today):
    reader = csv.DictReader(io.StringIO(raw.lstrip("\ufeff")))
    datekey = next((k for k in ("observation_date", "DATE") if k in (reader.fieldnames or [])), None)
    if not datekey or not set(SERIES).issubset(reader.fieldnames or []):
        raise ValueError("Unexpected FRED CSV header")
    rows = {}
    for row in reader:
        d = date.fromisoformat(row[datekey])
        if d < START:
            continue
        if d > today or d.weekday() != 2 or d in rows:
            raise ValueError(f"Unexpected or duplicate observation {d}")
        vals = []
        for key in SERIES:
            raw = (row[key] or "").strip()
            if raw in ("", "."):
                raise ValueError(f"Missing {key} at {d}; no incomplete total")
            v = float(raw)
            if not math.isfinite(v) or v < 0:
                raise ValueError(f"Invalid {key} at {d}")
            vals.append(v)
        rows[d] = vals
    ds = sorted(rows)
    if len(ds) < 1000 or ds[0] != START or any(b-a != timedelta(days=7) for a,b in zip(ds,ds[1:])):
        raise ValueError("Incomplete weekly history")
    # Keep integer/million USD source units, no premature rounding.
    return [[d.isoformat(), *(int(v) if v.is_integer() else v for v in rows[d])] for d in ds]

def download():
    req = urllib.request.Request(CSV_URL, headers={"User-Agent":"MacroWatch/1.0 (public economic data)","Accept":"text/csv"})
    with urllib.request.urlopen(req,timeout=45) as response:
        return response.read().decode("utf-8-sig")

def update(file=FILE, now=None, fetch=download):
    now = now or datetime.now(timezone.utc)
    old = json.loads(file.read_text()) if file.exists() else {}
    previous = old.get("points", [])
    check = now.isoformat()
    expected = expected_date(now)
    base = {"schema":"macrowatch-fed-discount-v1","series":SERIES,"unit":"Mio. USD","source":"Federal Reserve Board H.4.1 via FRED","sourceUrl":"https://www.federalreserve.gov/releases/h41/","checkedAt":check,"expectedDate":expected}
    try:
        rows = parse_csv(fetch(),now.astimezone(NY).date())
        if previous and (rows[-1][0] < previous[-1][0] or len(rows)<len(previous)):
            raise ValueError("Source response regressed")
        status = "ok" if rows[-1][0] >= expected else "stale"
        result = {**base,"status":status,"lastSuccessAt":check,"points":rows}
        print(f"FRED: {len(rows)} weekly observations, {rows[0][0]} to {rows[-1][0]}, latest total {sum(rows[-1][1:])/1000:.3f} billion USD; {status}; expected {expected}")
    except Exception as exc:
        result = {**base,"status":"failed","lastSuccessAt":old.get("lastSuccessAt"),"points":previous}
        print("::warning::FRED Discount Window download failed:",str(exc))
    tmp = file.with_suffix(".tmp")
    tmp.write_text(json.dumps(result,separators=(",",":"),ensure_ascii=False)+"\n")
    tmp.replace(file)
    return result

if __name__ == "__main__":
    update()
