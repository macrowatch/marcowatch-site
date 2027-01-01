"""Read actual FOMC decisions from the Fed's official monetary-policy RSS and statements.
No market price or carried-forward monthly rate can produce a decision."""
import json
import re
import sys
import urllib.request
import xml.etree.ElementTree as ET
from datetime import datetime, timezone
from html.parser import HTMLParser
from pathlib import Path
from urllib.parse import urlsplit

FEED = "https://www.federalreserve.gov/feeds/press_monetary.xml"
FILE = Path("fed-decisions.json")
PATTERN = re.compile(r"\b(?:decided|voted)\s+to\s+(raise|lower|maintain|keep|reduce|increase)\s+(?:the\s+)?target\s+range\s+for\s+the\s+federal\s+funds\s+rate\b", re.I)
ACTIONS = {"raise":"hike","increase":"hike","lower":"cut","reduce":"cut","maintain":"hold","keep":"hold"}

class Text(HTMLParser):
    def __init__(self):
        super().__init__(convert_charrefs=True)
        self.parts=[]
    def handle_data(self, data):
        self.parts.append(data)
    def text(self):
        return " ".join(" ".join(self.parts).split())

def decision_action(html):
    parser=Text()
    parser.feed(html)
    match=PATTERN.search(parser.text())
    return ACTIONS[match.group(1).lower()] if match else None

def statements(xml):
    root=ET.fromstring(xml)
    out={}
    for item in root.iter("item"):
        title=" ".join((item.findtext("title") or "").lower().split())
        link=(item.findtext("link") or "").strip()
        if "federal reserve issues fomc statement" not in title:
            continue
        parsed=urlsplit(link)
        m=re.fullmatch(r"/newsevents/pressreleases/monetary(20\d{6})[a-z]\.htm",parsed.path)
        if parsed.scheme!="https" or parsed.netloc!="www.federalreserve.gov" or not m:
            continue
        date=datetime.strptime(m.group(1),"%Y%m%d").date().isoformat()
        out[date]=link
    return out

def download(url):
    request=urllib.request.Request(url,headers={"User-Agent":"MacroWatch/1.0 (public policy statements)"})
    with urllib.request.urlopen(request,timeout=25) as response:
        return response.read().decode("utf-8",errors="replace")

def update(file=FILE):
    old=json.loads(file.read_text())
    known={d["date"]:d for d in old["decisions"]}
    current=datetime.now(timezone.utc)
    found=statements(download(FEED))
    if not found:
        raise ValueError("No FOMC statement links found in official feed")
    unresolved=[]
    for date, url in sorted(found.items()):
        if date>current.date().isoformat():
            continue
        if date in known:
            continue
        action=decision_action(download(url))
        if not action:
            unresolved.append(date)
            continue
        known[date]={"date":date,"action":action,"url":url}
    old.update(checkedAt=current.isoformat(),decisions=[known[d] for d in sorted(known)])
    tmp=file.with_suffix(".tmp")
    tmp.write_text(json.dumps(old,indent=2)+"\n")
    tmp.replace(file)
    print("Confirmed Fed statements:", [(d["date"],d["action"]) for d in old["decisions"]])
    if unresolved:
        raise ValueError("Official statements not classified: "+", ".join(unresolved))
if __name__=="__main__":
    update()
