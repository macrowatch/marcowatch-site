"""Conservative public HTML ingestion. Never replace historical releases or guess values."""
from datetime import datetime, timezone
from html.parser import HTMLParser
from pathlib import Path
import calendar
import json
import re
import sys
import urllib.request

URLS = {"td": "https://economics.td.com/us-forecast-tables", "ing": "https://think.ing.com/forecasts/"}
MONTHS = {m.lower(): i for i, m in enumerate(calendar.month_name) if m}

def clean(s):
    return " ".join(s.split())

class Tables(HTMLParser):
    def __init__(self, html):
        super().__init__(convert_charrefs=True)
        self.tables, self.context, self.rows = [], [], None
        self.row, self.cell, self.span = None, None, 1
        self.caption = []
        self.in_caption = False
        self.feed(html)
    def handle_starttag(self, tag, attrs):
        if tag == "table":
            self.rows = []
            self.caption = []
        elif tag == "caption" and self.rows is not None:
            self.in_caption = True
        elif tag == "tr" and self.rows is not None:
            self.row = []
        elif tag in ("td", "th") and self.row is not None:
            self.cell = []
            self.span = int(dict(attrs).get("colspan", "1"))
            if not 1 <= self.span <= 30:
                raise ValueError("Invalid column span")
    def handle_data(self, data):
        if self.cell is not None:
            self.cell.append(data)
        elif self.in_caption:
            self.caption.append(data)
        elif self.rows is None:
            self.context.append(data)
    def handle_endtag(self, tag):
        if tag in ("td", "th") and self.cell is not None:
            self.row.extend([clean(" ".join(self.cell))] * self.span)
            self.cell = None
        elif tag == "tr" and self.row is not None:
            self.rows.append(self.row)
            self.row = None
        elif tag == "caption":
            self.in_caption = False
        elif tag == "table" and self.rows is not None:
            self.tables.append((clean(" ".join(self.context + self.caption)), self.rows))
            self.rows = None

def numeric(s):
    if not re.fullmatch(r"[−+-]?\d+(?:\.\d+)?%?", s):
        raise ValueError("Non-numeric forecast")
    v = float(s.replace("−", "-").rstrip("%"))
    if not -20 <= v <= 50:
        raise ValueError("Forecast out of range")
    return v

def parse_td(html, now):
    t = Tables(html)
    matches = []
    for context, rows in t.tables:
        labels = [r for r in rows if r and r[0].lower() == "cons. price index (y/y)"]
        # The quarterly US table alone has year groups and a QnF header;
        # the annual and Canadian tables must never be treated as US data.
        if len(labels) != 1 or len(labels[0]) < 13:
            continue
        header = next((r for r in rows if len(r) in (len(labels[0]), len(labels[0])-1) and sum(bool(re.fullmatch(r"Q[1-4]F?", s)) for s in r) >= 8), None)
        # TD uses rowspan=2 on the indicator label. The second row therefore
        # has one fewer explicit cell than the CPI values row.
        if header and len(header)==len(labels[0])-1 and re.fullmatch(r"Q[1-4]F?",header[0]):
            header=[""]+header
        groups = next((r for r in rows if len(r) == len(labels[0]) and sum(bool(re.fullmatch(r"20\d{2}", s)) for s in r) >= 8), None)
        if not header or len(header)!=len(labels[0]) or not groups:
            continue
        dates = re.findall(r"Forecast by TD Economics,\s*([A-Za-z]+)\s+(20\d{2})", context, re.I)
        if not dates:
            continue
        month, year = dates[-1]
        date = f"{year}-{MONTHS[month.lower()]:02d}"
        q = {f"{groups[i]}-{h[:2]}": numeric(labels[0][i]) for i, h in enumerate(header) if re.fullmatch(r"Q[1-4]F",h) and re.fullmatch(r"20\d{2}", groups[i])}
        if len(q) >= 4:
            annual = {}
            for i, h in enumerate(header):
                if groups[i].lower() == "annual average" and re.fullmatch(r"\d{2}F",h):
                    annual["20"+h[:2]] = numeric(labels[0][i])
            matches.append((date,q,annual))
    if len(matches) != 1:
        raise ValueError("TD US quarterly table ambiguous or missing")
    return matches[0]

def parse_ing(html, now):
    matches=[]
    for context, rows in Tables(html).tables:
        # Distinguish GDP tables and ensure the inflation CPI heading is the last section.
        if not re.search(r"Inflation\s*\(CPI\)\s*Last updated:",context,re.I):
            continue
        dates=list(re.finditer(r"Inflation\s*\(CPI\)\s*Last updated:\s*(\d{1,2})\s+([A-Za-z]+)(?:\s+(20\d{2}))?",context,re.I))
        if not dates:
            continue
        hdr=next((r for r in rows if r and r[0].lower().replace(" ","") == "yoy%(avg)"),None)
        row=next((r for r in rows if r and r[0] == "US"),None)
        if not hdr or not row or len(hdr)!=len(row):
            continue
        day,month,year=dates[-1].groups()
        m=MONTHS[month.lower()]
        y=int(year) if year else now.year-(m>now.month)
        date=datetime(y,m,int(day),tzinfo=timezone.utc).date().isoformat()
        q={}
        for i,k in enumerate(hdr):
            matched=re.fullmatch(r"([1-4])Q(\d{2})F",k)
            if matched:
                quarter,yy=matched.groups()
                q[f"20{yy}-Q{quarter}"]=numeric(row[i])
        if len(q)>=4:
            annual={k[:4]:numeric(row[i]) for i,k in enumerate(hdr) if re.fullmatch(r"20\d{2}F",k)}
            matches.append((date,q,annual))
    if len(matches)!=1:
        raise ValueError("ING CPI table ambiguous or missing")
    return matches[0]

def apply(source, date, quarters, url, now, annual=None):
    today=now.date().isoformat()
    if date > today[:len(date)]:
        raise ValueError("Future publication")
    releases=source["releases"]
    current={}
    for release in releases:
        current.update(release["quarters"])
    latest=releases[-1]["date"] if releases else ""
    if date[:7]<latest[:7] or (len(latest)==10 and len(date)==10 and date<latest):
        raise ValueError("Source older than stored forecast")
    # Same values and same month do not create a fictitious release. A new
    # publication month is logged even if the published values are unchanged.
    changed=any(current.get(k)!=v for k,v in quarters.items())
    if changed or date[:7]>latest[:7] or (len(latest)==10 and date>latest):
        releases.append({"date":max(date,latest) if date[:7]==latest[:7] else date,"url":url,"quarters":quarters,"recordedAt":now.isoformat()})
    if annual:
        observations=source.setdefault("observations",[])
        for period,value in annual.items():
            previous=sorted((r for r in observations if r["metric"]=="cpi_annual" and r["period"]==period),key=lambda r:(r["date"],r.get("recordedAt","")))
            last=previous[-1] if previous else None
            if last and date[:7]<last["date"][:7]:
                raise ValueError("Annual forecast older than stored observation")
            if not last or last["value"]!=value or date[:7]>last["date"][:7] or (len(last["date"])==10 and date>last["date"]):
                observations.append({"metric":"cpi_annual","period":period,"value":value,"date":max(date,last["date"]) if last and date[:7]==last["date"][:7] else date,"url":url,"recordedAt":now.isoformat()})
                changed=True
        observations.sort(key=lambda r:(r["date"],r.get("recordedAt","")))
    source["check"]="verified"
    if source.get("checkedAt","")[:10]!=today or changed or source.get("directCheck")!="ok":
        source["checkedAt"]=now.isoformat()
    source["directCheck"]="ok"
    source.pop("directError",None)

def fetch(url):
    req=urllib.request.Request(url,headers={"User-Agent":"MacroWatch economic forecast monitor/1.0"})
    with urllib.request.urlopen(req,timeout=25) as response:
        return response.read(4_000_000).decode("utf-8",errors="replace")

def main():
    path=Path("inflation-consensus.json")
    data=json.loads(path.read_text())
    now=datetime.now(timezone.utc)
    for source in data["sources"]:
        sid=source["id"]
        if sid not in URLS:
            continue
        try:
            date,quarters,annual={"td":parse_td,"ing":parse_ing}[sid](fetch(URLS[sid]),now)
            apply(source,date,quarters,URLS[sid],now,annual)
            print(f"{sid}: verified {date} {len(quarters)} quarters; {len(annual)} annual values")
        except Exception as e:
            source["directCheck"]="failed"
            source["directError"]=str(e)[:160]
            print(f"::warning::{sid}: {e}",file=sys.stderr)
    path.write_text(json.dumps(data,ensure_ascii=False,indent=2)+"\n")
if __name__=="__main__":
    main()
