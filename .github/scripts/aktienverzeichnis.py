"""Public stock directory only. No ranking, predictions, account data or model code."""
import csv, io, json, re, sys, time
from datetime import datetime, date, timezone
from pathlib import Path
from concurrent.futures import ThreadPoolExecutor
from urllib.request import Request, urlopen
from openpyxl import load_workbook

NASDAQ="https://www.nasdaqtrader.com/dynamic/SymDir/nasdaqlisted.txt"
OTHER="https://www.nasdaqtrader.com/dynamic/SymDir/otherlisted.txt"
SPY="https://www.ssga.com/us/en/intermediary/library-content/products/fund-data/etfs/us/holdings-daily-us-en-spy.xlsx"
IWM="https://www.ishares.com/us/products/239710/ishares-russell-2000-etf/latest-holdings.csv"
MARKETS=("Nasdaq","S&P 500","Russell 2000","NYSE","NYSE American")
BOUNDS={"Nasdaq":(2500,8500),"S&P 500":(495,510),"Russell 2000":(1700,2200),"NYSE":(1000,4000),"NYSE American":(100,1000)}
SOURCES={"Nasdaq":"Nasdaq Trader Symbol Directory","S&P 500":"SPY equity holdings (index proxy)","Russell 2000":"IWM equity holdings (index proxy)","NYSE":"Nasdaq Trader Other Listed Directory","NYSE American":"Nasdaq Trader Other Listed Directory"}
SYMBOL=re.compile(r"[A-Z0-9][A-Z0-9.-]{0,13}")
NON=re.compile(r"\b(?:units?|warrants?|rights?|notes?|bonds?|debentures?)\b",re.I)
def norm(t):
    s=re.sub(r"^([A-Z0-9]+)[./ ]([A-Z])$",r"\1-\2",str(t).strip().upper())
    if not SYMBOL.fullmatch(s):raise ValueError("Invalid listed symbol")
    return s
def fetch(url):
    for attempt in range(3):
        try:
            with urlopen(Request(url,headers={"User-Agent":"Mozilla/5.0"}),timeout=45) as r:
                raw=r.read(15_000_001)
                if len(raw)>15_000_000:raise ValueError("Source too large")
                return raw
        except Exception:
            if attempt==2:raise
            time.sleep(3*(attempt+1))
def stamp(raw,key):
    lines=raw.decode("utf-8-sig").splitlines()
    m=re.fullmatch(r"File Creation Time: (\d{10}:?\d{2})\|.*",lines[-1])
    if not m:raise ValueError("Missing symbol directory date")
    return list(csv.DictReader(lines[:-1],delimiter="|")),datetime.strptime(m[1].replace(":",""),"%m%d%Y%H%M").date()
def nasdaq(raw):
    rows,d=stamp(raw,"Symbol")
    vals=[norm(r["Symbol"]) for r in rows if r["Test Issue"]=="N" and r["ETF"]=="N" and r["NextShares"]!="Y" and not NON.search(r["Security Name"].rsplit(" - ",1)[-1])]
    if len(set(vals))!=len(vals):raise ValueError("Duplicate Nasdaq ticker")
    return set(vals),d
def other(raw):
    rows,d=stamp(raw,"ACT Symbol")
    groups={"NYSE":set(),"NYSE American":set()}
    for r in rows:
        k={"N":"NYSE","A":"NYSE American"}.get(r["Exchange"])
        if not k or r["Test Issue"]!="N" or r["ETF"]!="N":continue
        name=r["Security Name"]
        # Otherlisted US stocks typically have descriptive security suffixes.
        # Exclude derivatives, debt and acquisition units, not issuer names
        # such as United, Bank of America or American Water.
        if re.search(r"\b(?:warrants?|rights?|debentures?|notes? due|bonds?|units?, each|units? consisting|units?\s*$|subscription rights)\b",name,re.I):continue
        try:t=norm(r["ACT Symbol"])
        except ValueError:continue # non-equity/complex special instruments
        if t in groups[k]:raise ValueError("Duplicate listed ticker")
        groups[k].add(t)
    return groups,d
def sp500(raw):
    ws=load_workbook(io.BytesIO(raw),read_only=True,data_only=True).active
    rows=list(ws.values)
    if rows[1][1]!="SPY" or rows[4][1]!="Ticker":raise ValueError("Invalid SPY format")
    d=datetime.strptime(str(rows[2][1]).removeprefix("As of "),"%d-%b-%Y").date()
    vals=[norm(r[1]) for r in rows[5:] if re.fullmatch(r"[A-Z]{1,6}(?:[.-][A-Z])?",str(r[1]))]
    if len(set(vals))!=len(vals):raise ValueError("Duplicate SPY symbol")
    return set(vals),d
def russell(raw):
    rows=list(csv.reader(io.StringIO(raw.decode("utf-8-sig"))))
    d=next(r[1] for r in rows if len(r)>1 and r[0].strip()=="Fund Holdings as of")
    try:d=datetime.strptime(d,"%b %d, %Y").date()
    except ValueError:d=date.fromisoformat(d)
    j=next(i for i,r in enumerate(rows) if "Ticker" in r and "Asset Class" in r)
    h=rows[j]; t=h.index("Ticker"); a=h.index("Asset Class"); n=h.index("Name"); e=h.index("Exchange")
    vals=[]
    for r in rows[j+1:]:
        if len(r)<=max(t,a,n,e) or r[a]!="Equity":continue
        m=r[e].strip().upper()
        if "NO MARKET" in m or "QUOTATION SERVICE" in m or m=="-" or re.search(r"\b(?:CVR|ESCROW|WARRANTS?|VESTING|PRVT|CONTRA RESTRI)\b",r[n],re.I) or r[t].strip() in ("","-","—"):continue
        vals.append(norm(r[t]))
    if len(set(vals))!=len(vals):raise ValueError("Duplicate IWM ticker")
    return set(vals),d
def build(fetcher=fetch,now=None):
    now=now or datetime.now(timezone.utc)
    with ThreadPoolExecutor(max_workers=4) as pool:
        n,s,r,o=pool.map(fetcher,(NASDAQ,SPY,IWM,OTHER))
    n,nd=nasdaq(n);s,sd=sp500(s);r,rd=russell(r);o,od=other(o)
    groups={"Nasdaq":n,"S&P 500":s,"Russell 2000":r,**o}
    dates=dict(zip(MARKETS,(nd,sd,rd,od,od)))
    for k,g in groups.items():
        lo,hi=BOUNDS[k]
        if not lo<=len(g)<=hi or not -1<=(now.date()-dates[k]).days<=7:raise ValueError("Incomplete or stale directory: "+k)
    rows={t:[k for k in MARKETS if t in groups[k]] for t in sorted(set.union(*groups.values()))}
    meta={k:{"source":SOURCES[k],"asof":dates[k].isoformat(),"members":len(groups[k])} for k in MARKETS}
    return {"schema":"macrowatch-stock-directory-v1","generated_at":now.isoformat(),"markets":meta,"symbols":rows}
def main():
    out=Path(sys.argv[1]);a=build()
    if out.exists():
        old=json.loads(out.read_text())
        if any(a["markets"][k]["asof"]<old["markets"][k]["asof"] for k in MARKETS):raise ValueError("Directory rollback")
    out.write_text(json.dumps(a,separators=(",",":"),ensure_ascii=False)+"\n",encoding="utf-8")
    print("Directory:",len(a["symbols"]),{k:v["members"] for k,v in a["markets"].items()})
    print("Example verification:",{t:a["symbols"].get(t) for t in ("TRX","HONA","AAPL")})
if __name__=="__main__":main()
