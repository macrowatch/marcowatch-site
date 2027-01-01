import importlib.util
from pathlib import Path
from datetime import datetime,timezone
import unittest
spec=importlib.util.spec_from_file_location('r',Path(__file__).with_name('refresh-rate-banks.py'))
r=importlib.util.module_from_spec(spec);spec.loader.exec_module(r)
now=datetime(2027,1,1,tzinfo=timezone.utc)
def cells(items):return '<tr>'+''.join('<td>'+str(s)+'</td>' for s in items)+'</tr>'
class Test(unittest.TestCase):
 def test_td(self):
  html='Interest Rate Outlook<table><caption>Forecast by TD Economics, December 2026.</caption><tr><th rowspan="2">Interest Rates</th><th colspan="4">2026</th><th colspan="4">2027</th><th colspan="4">2028</th></tr>'+cells(['Q1','Q2','Q3','Q4F']+['Q1F','Q2F','Q3F','Q4F']*2)+cells(['Fed Funds Target Rate',3.75,3.75,4,4.25]+[4.75]*4+[4.25,4,3.75,3.5])+'</table>'
  d,v=r.parse_td(html,now);self.assertEqual(d,'2026-12');self.assertEqual(v['USA']['2027-Q1'],4.75)
 def test_ing(self):
  html='Policy rates Last updated: 10 December<table>'+cells(['G10 (%, eop)','4Q26F','1Q27F','2Q27F','3Q27F','4Q27F'])+''.join(cells([n]+[v]*5) for n,v in [('US (upper bound)',4.5),('Eurozone (deposit rate)',2.75),('Japan (upper bound)',1.75),('UK',4.25)])+'</table>'
  d,v=r.parse_ing(html,now);self.assertEqual(d,'2026-12-10');self.assertEqual(v['EUR']['2027-Q1'],2.75)
 def test_revision(self):
  s={'date':'2026-12','rates':{'USA':{'2027-Q1':4.75},'EUR':{'2027-Q1':2.75}}}
  r.apply(s,'2026-12',{'USA':{'2027-Q1':4.5}},'https://example.com',now)
  self.assertEqual(s['revisions'][0]['changes']['USA']['2027-Q1']['old'],4.75)
  self.assertEqual(s['rates']['EUR']['2027-Q1'],2.75)
if __name__=='__main__':unittest.main()
