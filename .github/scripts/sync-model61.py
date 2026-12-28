"""Deployment-only validation of the public model snapshot.
No private model computation, portfolio information or credentials."""
import json,math,re,sys
from datetime import datetime
from pathlib import Path

FIELDS={"schema","status","checked_at","attempt_date","asof","generated_at","entry_deadline","next_session",
        "source","manifest_sha256","checked","qualified","selected","observation","items"}
ROW={"ticker","trend","forecast","status","grund","handel"}
PLAN={"einstieg","limit","stoppabstand","zielabstand","gewinnwahrscheinlichkeit","fuellwahrscheinlichkeit",
      "netto_erwartung","termin","spaetester_ausstieg"}
DIRECTIONS={"ab","seit","auf"}
REASONS={"Verkürzte Sitzung","Trend und Prognose abwärts","Kein qualifizierter Handelsplan"}
TICKER=re.compile(r"[A-Z0-9][A-Z0-9.-]{0,13}")
DATE=re.compile(r"\d{4}-\d{2}-\d{2}")
def check(ok):
    if not ok:raise ValueError("Invalid public model snapshot")
def day(s):
    check(isinstance(s,str) and DATE.fullmatch(s));datetime.strptime(s,"%Y-%m-%d")
    return s
def timestamp(s):
    v=datetime.fromisoformat(s);check(v.utcoffset() is not None);return v
def number(x,lo=-math.inf,hi=math.inf):
    check(type(x) in (float,int) and math.isfinite(x) and lo<=x<=hi)
def ticker(t):
    check(isinstance(t,str) and TICKER.fullmatch(t));return t
def validate(a):
    check(set(a)==FIELDS and a["schema"]=="macrowatch-modell61-v1" and a["status"] in ("archive","live","blocked"))
    check(a["source"]=="Trend 5.4 · Prognose Meta 4.4 · Handel 6.1" and re.fullmatch(r"[a-f0-9]{64}",a["manifest_sha256"]))
    check(day(a["attempt_date"])>=day(a["asof"]));timestamp(a["checked_at"])
    if a["status"]=="live":
        check(a["attempt_date"]==a["asof"] and day(a["next_session"])>a["asof"])
        check(timestamp(a["generated_at"])<timestamp(a["entry_deadline"]))
    else:
        if a["generated_at"] is not None:timestamp(a["generated_at"])
        if a["entry_deadline"] is not None:timestamp(a["entry_deadline"])
        if a["next_session"] is not None:day(a["next_session"])
    check(a["checked"]==70 and isinstance(a["items"],list) and len(a["items"])==70)
    rows={}
    for i in a["items"]:
        check(set(i)==ROW);t=ticker(i["ticker"]);check(t not in rows and i["trend"] in DIRECTIONS and i["status"] in ("Modellidee","Abwarten"))
        f=i["forecast"];check(set(f)=={"5","20","60"})
        for r in f.values():
            check(set(r)=={"richtung","ziel","p"} and r["richtung"] in DIRECTIONS and day(r["ziel"])>a["asof"])
            p=r["p"];check(set(p)==DIRECTIONS)
            for x in p.values():number(x,0,1)
            check(abs(sum(p.values())-1)<1e-5 and p[r["richtung"]]>=max(p.values())-1e-6)
        if i["status"]=="Modellidee":
            check(i["grund"] is None and isinstance(i["handel"],dict))
            p=i["handel"];check(set(p)==PLAN and p["einstieg"] in ("Open","Limit"))
            check((p["limit"] is None)==(p["einstieg"]=="Open"))
            if p["limit"] is not None:number(p["limit"],0)
            for k in ("stoppabstand","zielabstand"):number(p[k],0)
            number(p["gewinnwahrscheinlichkeit"],.60,1)
            number(p["fuellwahrscheinlichkeit"],.25,1)
            number(p["netto_erwartung"],.002)
            check(day(p["termin"])>a["asof"] and day(p["spaetester_ausstieg"])>=p["termin"])
        else:check(i["handel"] is None and i["grund"] in REASONS)
        rows[t]=i
    count=sum(i["status"]=="Modellidee" for i in rows.values())
    check(count==a["qualified"])
    for field,n,status in (("selected",count,"Modellidee"),("observation",70-count,"Abwarten")):
        x=a[field];check(isinstance(x,list) and len(x)==len(set(x))==min(5,n) and all(ticker(t) in rows and rows[t]["status"]==status for t in x))
    return a
def forward(a,b):
    # A same-session first live result is immutable; only a later attempt can
    # mark an old snapshot blocked. Same-day archive may be upgraded to live.
    if a["asof"]<b["asof"] or a["attempt_date"]<b["attempt_date"]:return False
    if a["asof"]==b["asof"] and b["status"]=="live":
        if a["status"]=="live" or a["attempt_date"]<=b["asof"]:return False
    if a["asof"]==b["asof"] and a["attempt_date"]==b["attempt_date"] and a["status"]==b["status"] and timestamp(a["checked_at"])<=timestamp(b["checked_at"]):return False
    return True
def main():
    incoming,target=map(Path,sys.argv[1:])
    raw=incoming.read_text(encoding="utf-8")
    a=validate(json.loads(raw))
    if target.exists():
        b=validate(json.loads(target.read_text(encoding="utf-8")))
        if not forward(a,b):
            print("Already published or no forward update; no change.")
            return
    target.write_text(raw,encoding="utf-8")
    print("Validated public model date:",a["asof"],"status:",a["status"])
if __name__=="__main__":main()
