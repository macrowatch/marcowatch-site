"""Deployment-only validation of the public model snapshot.
No private model computation, portfolio information or credentials."""
import argparse,base64,gzip,io,json,math,re,sys
from datetime import datetime
from pathlib import Path

FIELDS={"schema","status","checked_at","attempt_date","asof","generated_at","entry_deadline","next_session",
        "source","manifest_sha256","checked","qualified","selected","observation","items"}
ROW={"ticker","trend","forecast","status","grund","handel"}
PLAN={"einstieg","limit","stoppabstand","zielabstand","gewinnwahrscheinlichkeit","fuellwahrscheinlichkeit",
      "netto_erwartung","termin","spaetester_ausstieg"}
DIRECTIONS={"ab","seit","auf"}
MISSING_REASONS={"short_price_history","price_data","finra_data","fundamental_data","model_features","time_limit"}
PRIMARY={"Nasdaq","S&P 500","Russell 2000"}
EXPANDED=PRIMARY|{"NYSE","NYSE American"}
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
def normal(t):return re.sub(r"^([A-Z0-9]+)[.]([A-Z])$",r"\1-\2",t)
def validate_forecast(f,asof):
    check(set(f)=={"5","20","60"})
    for r in f.values():
        check(set(r)=={"richtung","ziel","p"} and r["richtung"] in DIRECTIONS and day(r["ziel"])>asof)
        p=r["p"];check(set(p)==DIRECTIONS)
        for x in p.values():number(x,0,1)
        check(abs(sum(p.values())-1)<1e-5 and p[r["richtung"]]>=max(p.values())-1e-6)
def validate_trade(p,asof):
    check(isinstance(p,dict) and set(p)==PLAN and p["einstieg"] in ("Open","Limit"))
    check((p["limit"] is None)==(p["einstieg"]=="Open"))
    if p["limit"] is not None:number(p["limit"],0)
    for k in ("stoppabstand","zielabstand"):number(p[k],0)
    number(p["gewinnwahrscheinlichkeit"],.60,1)
    number(p["fuellwahrscheinlichkeit"],.25,1)
    number(p["netto_erwartung"],.002)
    check(day(p["termin"])>asof and day(p["spaetester_ausstieg"])>=p["termin"])
def ck(ok,message):check(ok)
def validate_option_charts(o,feed):
    # A future independently supplied option valuation can be visualized as
    # research. This interface cannot release an options order or use an
    # underlying price as an option premium. The current model emits no ideas.
    ck(isinstance(o,dict) and set(o)=={"status","ideas"} and isinstance(o["ideas"],list) and o["status"] in ("not_validated","research"),"Option chart status")
    if o["status"]=="not_validated":
        ck(not o["ideas"],"No independently validated options");return
    ck(0<len(o["ideas"])<=1000,"Option chart count")
    rows={i["ticker"] for i in feed["items"]};ids=set()
    for x in o["ideas"]:
        ck(isinstance(x,dict) and set(x)=={"id","ticker","strategy","expiry","quote_asof","history","projection","plan"},"Option chart schema")
        ck(isinstance(x["id"],str) and re.fullmatch(r"[A-Za-z0-9._-]{1,80}",x["id"]) and x["id"] not in ids and x["ticker"] in rows,"Option chart identity")
        ids.add(x["id"])
        ck(isinstance(x["strategy"],str) and 1<=len(x["strategy"])<=80 and day(x["quote_asof"])==feed["asof"] and day(x["expiry"])>feed["asof"],"Option chart dates")
        hist=x["history"];ck(isinstance(hist,list) and 2<=len(hist)<=61,"Option history")
        last=""
        for q in hist:
            ck(isinstance(q,list) and len(q)==2 and last<day(q[0])<=feed["asof"],"Option history dates")
            number(q[1],-1e9,1e9);last=q[0]
        ck(last==feed["asof"],"Option history stale")
        proj=x["projection"];ck(isinstance(proj,dict) and bool(proj) and set(proj)<={"5","20","60"},"Option projection")
        for p in proj.values():
            ck(set(p)=={"date","low","mid","high"} and feed["asof"]<day(p["date"])<=x["expiry"],"Option projection date")
            for k in ("low","mid","high"):number(p[k],-1e9,1e9)
            ck(p["low"]<=p["mid"]<=p["high"],"Option projection order")
        plan=x["plan"];ck(set(plan)=={"entry","stop","target","entry_date","exit_date"} and feed["asof"]<day(plan["entry_date"])<=day(plan["exit_date"])<=x["expiry"],"Option plan dates")
        for k in ("entry","stop","target"):number(plan[k],-1e9,1e9)
        ck(plan["stop"]<plan["entry"]<plan["target"],"Option plan levels")

def validate_charts(c,feed):
    ck(isinstance(c,dict) and set(c)=={"method","source","reference_asof","reference_counts","stocks","options"},"Chart schema")
    ck(c["method"]=="empirical-classes-v1" and c["source"] in ("model-input","refetched-signal-match") and day(c["reference_asof"])<=feed["asof"],"Chart provenance")
    check(c["source"]!="model-input" or c["reference_asof"]==feed["asof"])
    counts=c["reference_counts"]
    ck(set(counts)=={"5","20","60"},"Chart reference horizons")
    for x in counts.values():
        ck(set(x)==DIRECTIONS and all(type(n) is int and 100<=n<=1000000 for n in x.values()),"Chart reference counts")
    paper=set(feed.get("paper",{}).get("ranked",[])[:5])
    rows={i["ticker"]:i for i in feed["items"] if i["status"]=="Modellidee" or i["ticker"] in paper}
    ck(isinstance(c["stocks"],dict) and set(c["stocks"])==set(rows),"Chart coverage")
    for t,x in c["stocks"].items():
        if x is None:continue
        ck(isinstance(x,dict) and set(x)=={"history","projection"},"Chart row")
        hist=x["history"];ck(isinstance(hist,list) and len(hist)==61,"Chart history length")
        last=""
        for point in hist:
            ck(isinstance(point,list) and len(point)==2 and last<day(point[0])<=feed["asof"],"Chart history dates")
            number(point[1],1e-12,1e12);last=point[0]
        ck(last==feed["asof"],"Chart history stale")
        if t in paper:check(hist[-1][1]>=feed["risk_policy"]["details"][t]["best"]["entry"]-1e-6)
        proj=x["projection"];ck(set(proj)=={"5","20","60"},"Chart projection horizons")
        for h,p in proj.items():
            ck(set(p)=={"date","low","mid","high"} and day(p["date"])==rows[t]["forecast"][h]["ziel"],"Chart projection date")
            for k in ("low","mid","high"):number(p[k],1e-12,1e12)
            ck(p["low"]<=p["mid"]<=p["high"],"Chart projection order")
    # Dedicated option-value data only; all option charts remain research.
    validate_option_charts(c["options"],feed)
    return c

def validate_risk63(risk,feed):
    def require(ok,message):check(ok)
    def number(x,minimum=-math.inf,maximum=math.inf):
        check(type(x) in (float,int) and math.isfinite(x) and minimum<=x<=maximum);return x
    require(isinstance(risk,dict) and set(risk)=={'method','status','min_crv','cost','legacy_blocked','details'},'Risk policy schema')
    require(risk['method']=='risk63-v1' and risk['status']=='research_only' and risk['min_crv']==2. and risk['cost']==.003,'Risk policy version')
    require(feed['qualified']==0 and not feed['selected'] and all(i['handel'] is None for i in feed['items']),'Research cannot release trades')
    require(all((d.get('trade') or {}).get('handel') is None for d in feed.get('missing_details',{}).values()),'Research cannot release partial trades')
    require(type(risk['legacy_blocked']) is int and 0<=risk['legacy_blocked']<=len(feed['items']),'Risk legacy count')
    rows={i['ticker'] for i in feed['items']};details=risk['details']
    require(isinstance(details,dict) and rows<=set(details)<=rows|set(feed['missing']),'Risk ticker coverage')
    for t,d in details.items():
        require(isinstance(d,dict) and set(d)=={'state','plans','best','hedge'} and d['state'] in ('no_setup','no_geometry','data_unavailable','research_only'),'Risk detail')
        n=d['plans'];b=d['best'];h=d['hedge']
        require(type(n) is int and 0<=n<=12 and (n>0)==(d['state']=='research_only') and (b is not None)==(n>0),'Risk plan count')
        if b is not None:
            require(set(b)=={'entry','stop','target','crv','win','fill','ev','gain','loss','gap_risk','weight','calibration_n','entry_participant','stop_participant','target_participant','beta'},'Risk plan schema')
            e,s,g=(number(b[k],1e-12,1e12) for k in ('entry','stop','target'))
            require(5<=e and s<e<g,'Risk plan levels')
            ratio=((g-e)/e-.003)/((e-s)/e+.003)
            require(ratio>=2-1e-9 and abs(number(b['crv'],2-1e-9)-ratio)<=1e-7*ratio,'Risk ratio')
            require(type(b['calibration_n']) is int and 0<=b['calibration_n']<=1000000,'Risk calibration samples')
            require((b['win'] is None)==(b['calibration_n']<100) and (b['ev'] is None)==(b['win'] is None),'Risk calibration support')
            if b['win'] is not None:number(b['win'],0,1);number(b['ev'])
            number(b['fill'],0,1);number(b['gain'],0);number(b['loss'],0);number(b['beta'])
            gap=number(b['gap_risk'],(e-s)/e+.003-1e-9);w=number(b['weight'],0,.05)
            require(w*gap<=.0025+1e-10,'Risk sizing budget')
            require(b['entry_participant'] in ('pullback','close') and b['stop_participant'] in ('signal_low','volume_support','atr') and b['target_participant'] in ('resistance','excursion'),'Risk participant')
        if h is not None:
            require(set(h)=={'status','benchmark','notional_ratio','tail_unhedged','tail_hedged','mean_unhedged','mean_hedged','blocks'} and h['status']=='research_only' and h['benchmark'] in (None,'SPY','QQQ','IWM') and h['blocks']==12,'Hedge research schema')
            q=number(h['notional_ratio'],0,.75);require((q==0)==(h['benchmark'] is None),'Hedge notional')
            for k in ('tail_unhedged','tail_hedged','mean_unhedged','mean_hedged'):number(h[k])
    return risk

def validate(a):
    full=a.get("schema")=="macrowatch-modell61-v2"
    optional={k for k in ("missing_details","release_policy","partial_method","charts","risk_policy","paper") if k in a}
    check(set(a)==(FIELDS|{"universe","missing"}|optional if full else FIELDS) and (full or a.get("schema")=="macrowatch-modell61-v1") and a["status"] in (("live","partial","blocked") if full else ("archive","live","blocked")))
    check(a["source"]==("Trend 5.4 · Prognose Meta 4.4 · Handel Risiko 6.3" if "risk_policy" in a else "Trend 5.4 · Prognose Meta 4.4 · Handel 6.1") and re.fullmatch(r"[a-f0-9]{64}",a["manifest_sha256"]))
    check(day(a["attempt_date"])>=day(a["asof"]));timestamp(a["checked_at"])
    if a["status"] in ("live","partial"):
        check(a["attempt_date"]==a["asof"] and day(a["next_session"])>a["asof"])
        check(timestamp(a["generated_at"])<timestamp(a["entry_deadline"]))
    else:
        if a["generated_at"] is not None:timestamp(a["generated_at"])
        if a["entry_deadline"] is not None:timestamp(a["entry_deadline"])
        if a["next_session"] is not None:day(a["next_session"])
    check(isinstance(a["items"],list))
    if full:
        u=a["universe"];missing=a["missing"]
        check(set(u)=={"total","evaluated","unavailable","markets"} and set(u["markets"]) in (PRIMARY,EXPANDED))
        check(type(a["checked"]) is int and 2500<=a["checked"]<=10000 and a["checked"]==u["total"]==u["evaluated"]+u["unavailable"] and len(a["items"])==u["evaluated"])
        check(isinstance(missing,list) and len(missing)==len(set(missing))==u["unavailable"])
        for t in missing:ticker(t)
        if "release_policy" in a:check(a["release_policy"]=="individual-v1")
        extended="partial_method" in a
        if extended:check(a["partial_method"]=="independent-v1" and "missing_details" in a and a.get("release_policy")=="individual-v1")
        if "missing_details" in a:
            details=a["missing_details"];check(isinstance(details,dict) and set(details)==set(missing))
            for t,d in details.items():
                check(set(d)==({"reason","sessions","trend"}|({"warnings","forecast","forecast_method","trade"} if extended else set())) and d["reason"] in MISSING_REASONS)
                n=d["sessions"];tr=d["trend"]
                check(n is None or type(n) is int and 1<=n<=3000)
                check(tr is None or tr in DIRECTIONS and n is not None and n>=21)
                check(d["reason"]!="short_price_history" or n is not None and n<333)
                if extended:
                    w=d["warnings"];check(isinstance(w,list) and len(w)==len(set(w)) and w and w[0]==d["reason"] and set(w)<=MISSING_REASONS)
                    f=d["forecast"];p=d["trade"];method=d["forecast_method"];check((f is None and method is None) or (f is not None and method in ("meta44-partial","price21-v1") and (method!="meta44-partial" or n is not None and n>=333)))
                    if f is not None:
                        check(n is not None and n>=21 and tr in DIRECTIONS);validate_forecast(f,a["asof"])
                    if p is not None:
                        check(n is not None and n>=127 and set(p)=={"status","grund","handel"} and p["status"] in ("Modellidee","Abwarten"))
                        if p["status"]=="Modellidee":
                            check(p["grund"] is None and f is not None and tr in DIRECTIONS);validate_trade(p["handel"],a["asof"])
                        else:check(p["handel"] is None and p["grund"] in REASONS)

        bounds={"Nasdaq":(2500,8500,"Nasdaq Trader Symbol Directory"),"S&P 500":(495,510,"SPY equity holdings (index proxy)"),"Russell 2000":(1700,2200,"IWM equity holdings (index proxy)"),"NYSE":(1000,4000,"Nasdaq Trader Other Listed Directory"),"NYSE American":(100,1000,"Nasdaq Trader Other Listed Directory")}
        for k,m in u["markets"].items():
            lo,hi,source=bounds[k]
            check(set(m)=={"source","asof","members","evaluated"} and m["source"]==source and day(m["asof"]) and type(m["members"]) is int and lo<=m["members"]<=hi and type(m["evaluated"]) is int and 0<=m["evaluated"]<=min(m["members"],u["evaluated"]))
        covered=all(m["evaluated"]>=.8*m["members"] for m in u["markets"].values())
        check(a["status"]=="blocked" or (a["status"]=="live")==covered)
    else:
        check(a["checked"]==70 and len(a["items"])==70)
    rows={}
    for i in a["items"]:
        check(set(i)==ROW);t=ticker(i["ticker"]);check(t not in rows and i["trend"] in DIRECTIONS and i["status"] in ("Modellidee","Abwarten"))
        validate_forecast(i["forecast"],a["asof"])
        if i["status"]=="Modellidee":
            check(i["grund"] is None and isinstance(i["handel"],dict))
            validate_trade(i["handel"],a["asof"])
        else:check(i["handel"] is None and i["grund"] in REASONS)
        rows[t]=i
    if full:check(len({normal(t) for t in [*a["missing"],*rows]})==a["checked"])
    count=sum(i["status"]=="Modellidee" for i in rows.values())
    check(count==a["qualified"])
    for field,n,status in (("selected",count,"Modellidee"),("observation",len(rows)-count,"Abwarten")):
        x=a[field];check(isinstance(x,list) and len(x)==len(set(x))==min(5,n) and all(ticker(t) in rows and rows[t]["status"]==status for t in x))
    if "risk_policy" in a:validate_risk63(a["risk_policy"],a)
    if "paper" in a:
        p=a["paper"]
        check("risk_policy" in a and "charts" in a and isinstance(p,dict) and set(p)=={"method","status","regular_session","ranked"})
        check(p["method"]=="paper67-v1" and p["status"]=="research_only" and type(p["regular_session"]) is bool)
        ranks=p["ranked"]
        check(isinstance(ranks,list) and all(ticker(t) in rows for t in ranks) and len(ranks)==len(set(ranks)))
        check(p["regular_session"] or not ranks)
        for t in ranks:
            i=rows[t];b=a["risk_policy"]["details"][t]["best"];f=i["forecast"]
            check(b is not None and b["calibration_n"]>=100 and b["win"]>=.40 and b["crv"]>=2)
            check(b["ev"]>.002 and b["fill"]>=.25 and b["weight"]>0 and i["trend"]!="ab")
            check(all(v["richtung"]!="ab" for v in f.values()) and f["5"]["p"]["auf"]>f["5"]["p"]["ab"])
    if "charts" in a:validate_charts(a["charts"],a)
    return a
PACK_SCHEMA="macrowatch-modell61-gzip-v1"
MAX_JSON=12_000_000
MAX_PACK=3_000_000
def decode(raw):
    """Support plain legacy snapshots and losslessly compressed full-market files."""
    check(len(raw.encode("utf-8"))<=MAX_JSON)
    a=json.loads(raw)
    if a.get("schema")==PACK_SCHEMA:
        check(set(a)=={"schema","encoding","payload"} and a["encoding"]=="gzip+base64" and isinstance(a["payload"],str) and len(a["payload"])<=MAX_PACK)
        compressed=base64.b64decode(a["payload"],validate=True)
        with gzip.GzipFile(fileobj=io.BytesIO(compressed),mode="rb") as f:
            flat=f.read(MAX_JSON+1)
        check(len(flat)<=MAX_JSON)
        a=json.loads(flat.decode("utf-8"))
    return validate(a)

def compact(a):
    flat=json.dumps(validate(a),ensure_ascii=False,allow_nan=False,separators=(",",":")).encode("utf-8")
    check(len(flat)<=MAX_JSON)
    payload=base64.b64encode(gzip.compress(flat,compresslevel=9,mtime=0)).decode("ascii")
    check(len(payload)<=MAX_PACK)
    raw=json.dumps({"schema":PACK_SCHEMA,"encoding":"gzip+base64","payload":payload},separators=(",",":"))+"\n"
    check(decode(raw)==a)
    return raw

def forward(a,b):
    # A same-session first live result is immutable; only a later attempt can
    # mark an old snapshot blocked. Same-day archive may be upgraded to live.
    if a["schema"]=="macrowatch-modell61-v1" and (a["status"]=="live" or b["schema"]=="macrowatch-modell61-v2"):return False
    if a["asof"]<b["asof"] or a["attempt_date"]<b["attempt_date"]:return False
    if "risk_policy" in b and "risk_policy" not in a:return False
    if "paper" in b and "paper" not in a:return False
    if a["asof"]==b["asof"] and b["status"]=="live" and b["schema"]==a["schema"]:
        if a["status"]=="live" or a["attempt_date"]<=b["asof"]:return False
    if a["asof"]==b["asof"] and a["attempt_date"]==b["attempt_date"]:
        if b.get("release_policy")=="individual-v1" and a.get("release_policy")!="individual-v1":return False
        if b.get("partial_method")=="independent-v1" and a.get("partial_method")!="independent-v1":return False
        if "charts" in b and "charts" not in a:return False
        if a["status"]==b["status"] and timestamp(a["checked_at"])<=timestamp(b["checked_at"]):return False
    return True
def main():
    parser=argparse.ArgumentParser(description=__doc__)
    parser.add_argument("incoming",type=Path);parser.add_argument("target",type=Path)
    g=parser.add_mutually_exclusive_group();g.add_argument("--pack",action="store_true");g.add_argument("--unpack",action="store_true")
    args=parser.parse_args();incoming,target=args.incoming,args.target
    raw=incoming.read_text(encoding="utf-8");a=decode(raw)
    if args.pack:
        target.write_text(compact(a),encoding="utf-8")
        print("Packed complete public model snapshot:",a["checked"],"tickers, bytes:",target.stat().st_size)
        return
    if args.unpack:
        target.write_text(json.dumps(a,ensure_ascii=False,allow_nan=False,separators=(",",":"))+"\n",encoding="utf-8")
        return
    if target.exists():
        b=decode(target.read_text(encoding="utf-8"))
        if not forward(a,b):
            print("Already published or no forward update; no change.")
            return
    target.write_text(raw,encoding="utf-8")
    print("Validated public model date:",a["asof"],"status:",a["status"])
if __name__=="__main__":main()
