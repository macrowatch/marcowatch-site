"""Conservative direct source refresh of published policy-rate forecasts (end-of-period)."""
import importlib.util
from pathlib import Path
from datetime import datetime, timezone
import json,re,sys
spec=importlib.util.spec_from_file_location('inflation_refresh',Path(__file__).with_name('refresh-inflation.py'))
module=importlib.util.module_from_spec(spec);spec.loader.exec_module(module)
Tables=module.Tables
URLS={'td':'https://economics.td.com/us-forecast-tables','ing':'https://think.ing.com/forecasts/'}
def rate(s):
    v=module.numeric(s)
    if not -5<=v<=50: raise ValueError('Policy rate out of range')
    return v
def parse_td(html, now):
    found=[]
    for context,rows in Tables(html).tables:
        v=next((r for r in rows if r and r[0].lower()=='fed funds target rate'),None)
        if not v: continue
        header=next((r for r in rows if len(r) in (len(v),len(v)-1) and sum(bool(re.fullmatch(r'Q[1-4]F?',h)) for h in r)>=8),None)
        groups=next((r for r in rows if len(r)==len(v) and sum(bool(re.fullmatch(r'20\d{2}',g)) for g in r)>=8),None)
        if not header or not groups: continue
        if len(header)==len(v)-1: header=['']+header
        dates=re.findall(r'Forecast by TD Economics,\s*([A-Za-z]+)\s+(20\d{2})',context,re.I)
        if not dates: continue
        month,year=dates[-1]
        date=f'{year}-{module.MONTHS[month.lower()]:02d}'
        out={}
        for i,k in enumerate(header):
            if re.fullmatch(r'Q[1-4]F',k) and re.fullmatch(r'20\d{2}',groups[i]):
                out[groups[i]+'-'+k[:2]]=rate(v[i])
        if len(out)>=4:found.append((date,{'USA':out}))
    if len(found)!=1: raise ValueError('TD interest outlook ambiguous/missing')
    return found[0]
def parse_ing(html,now):
    names={'US (upper bound)':'USA','Eurozone (deposit rate)':'EUR','Japan (upper bound)':'JPN','UK':'GBR'}
    found=[]
    for context,rows in Tables(html).tables:
        h=next((r for r in rows if r and r[0].lower().replace(' ','')=='g10(%,eop)'),None)
        if not h:continue
        dates=list(re.finditer(r'Policy rates\s*Last updated:\s*(\d{1,2})\s+([A-Za-z]+)(?:\s+(20\d{2}))?',context,re.I))
        if not dates:continue
        day,month,year=dates[-1].groups()
        m=module.MONTHS[month.lower()];y=int(year) if year else now.year-(m>now.month)
        date=datetime(y,m,int(day),tzinfo=timezone.utc).date().isoformat()
        out={}
        for r in rows:
            if not r or r[0] not in names or len(r)!=len(h):continue
            val={}
            for i,k in enumerate(h):
                a=re.fullmatch(r'([1-4])Q(\d{2})F',k)
                if a:val[f'20{a[2]}-Q{a[1]}']=rate(r[i])
            if len(val)>=4:out[names[r[0]]]=val
        if len(out)==4:found.append((date,out))
    if len(found)!=1:raise ValueError('ING policy table ambiguous/missing')
    return found[0]
def apply(source,date,rates,url,now):
    if date>now.date().isoformat()[:len(date)]:raise ValueError('Future forecast date')
    old=source['date']
    if date[:7]<old[:7] or (len(date)==len(old)==10 and date<old):raise ValueError('Source predates stored table')
    changes={}
    for c,values in rates.items():
        prev=source['rates'].get(c,{})
        for q,value in values.items():
            if q in prev and prev[q]!=value:changes.setdefault(c,{})[q]={'old':prev[q],'new':value}
    if changes:source.setdefault('revisions',[]).append({'date':date,'url':url,'recordedAt':now.isoformat(),'changes':changes})
    # Retain publicly documented, older periods, while clearly dating each current source row.
    for c,values in rates.items():
        # Replace that country's published horizon rather than carrying omitted new quarters forward.
        source['rates'][c]=values
    source['date']=date;source['url']=url
    if source.get('directCheck')!='ok' or source.get('checkedAt','')[:10]!=now.date().isoformat() or changes:source['checkedAt']=now.isoformat()
    source['directCheck']='ok';source.pop('directError',None)
def main():
    path=Path('policy-rate-forecasts.json');data=json.loads(path.read_text());now=datetime.now(timezone.utc)
    for source in data['sources']:
        k=source['id']
        if k not in URLS:continue
        try:
            date,rates={'td':parse_td,'ing':parse_ing}[k](module.fetch(URLS[k]),now)
            apply(source,date,rates,URLS[k],now)
            print(k,'verified',date,len(rates),'central banks')
        except Exception as e:
            source['directCheck']='failed';source['directError']=str(e)[:160]
            print('::warning::'+k+' '+str(e),file=sys.stderr)
    path.write_text(json.dumps(data,ensure_ascii=False,indent=2)+'\n')
if __name__=='__main__':main()
