import importlib.util
from pathlib import Path
from datetime import datetime, timezone
import unittest
spec=importlib.util.spec_from_file_location("refresh",Path(__file__).with_name("refresh-inflation.py"))
r=importlib.util.module_from_spec(spec);spec.loader.exec_module(r)
now=datetime(2027,1,1,tzinfo=timezone.utc)
def cells(items):return '<tr>'+''.join('<td>'+str(s)+'</td>' for s in items)+'</tr>'
class Test(unittest.TestCase):
 def test_td(self):
  html='Forecast by TD Economics, December 2026.<table><tr><th>Economic Indicators</th><th colspan="4">2027</th><th colspan="4">2028</th><th colspan="4">2029</th></tr>'+cells(['','Q1F','Q2F','Q3F','Q4F']*1+['Q1F','Q2F','Q3F','Q4F']*2)+cells(['Cons. Price Index (y/y)']+[2.1]*12)+'</table>'
  date,q,a=r.parse_td(html,now);self.assertEqual(date,'2026-12');self.assertEqual(q['2028-Q4'],2.1)
  with self.assertRaises(ValueError):r.parse_td(html.replace('Cons. Price Index','Core CPI'),now)
 def test_td_caption_rowspan(self):
  html='<h3>U.S. Economic Outlook</h3><table><caption>F: Forecast by TD Economics, December 2026.</caption><tr><th rowspan="2">Economic Indicators</th><th colspan="4">2026</th><th colspan="4">2027</th><th colspan="4">2028</th><th colspan="3">Annual Average</th><th colspan="3">4th Qtr/4th Qtr</th></tr>'+cells(['Q1','Q2','Q3','Q4F']+['Q1F','Q2F','Q3F','Q4F']*2+['26F','27F','28F']*2)+cells(['Cons. Price Index (y/y)',2.7,3.8,3.5,3.5,2.7,1.7,1.7,1.6,2.,2.1,2.1,2.2,3.4,1.9,2.1,3.5,1.6,2.2])+'</table>'
  date,q,a=r.parse_td(html,now);self.assertEqual(date,'2026-12');self.assertEqual(q['2027-Q1'],2.7);self.assertEqual(q['2027-Q4'],1.6);self.assertNotIn('2026-Q3',q);self.assertEqual(len(q),9);self.assertEqual(a['2027'],1.9);self.assertEqual(a['2028'],2.1)
 def test_ing(self):
  html='Inflation (CPI) Last updated: 10 December<table>'+cells(['YoY% (avg)','1Q27F','2Q27F','3Q27F','4Q27F','2027F'])+cells(['US',3.1,2.2,2.2,1.9,2.4])+'</table>'
  date,q,a=r.parse_ing(html,now);self.assertEqual(date,'2026-12-10');self.assertEqual(len(q),4);self.assertEqual(q['2027-Q4'],1.9);self.assertEqual(a['2027'],2.4)
  with self.assertRaises(ValueError):r.parse_ing(html.replace('Inflation (CPI)','GDP'),now)
 def test_append(self):
  source={'releases':[{'date':'2026-12','quarters':{'2027-Q1':3.1}}]}
  r.apply(source,'2026-12-10',{'2027-Q1':3.1},'https://example.com',now);self.assertEqual(len(source['releases']),1)
  r.apply(source,'2026-12-10',{'2027-Q1':3.3},'https://example.com',now);self.assertEqual(len(source['releases']),2)
  self.assertEqual(source['releases'][0]['quarters']['2027-Q1'],3.1)
  r.apply(source,'2026-12-10',{'2027-Q1':3.3},'https://example.com',now);self.assertEqual(len(source['releases']),2)
 def test_annual_revision(self):
  source={'releases':[{'date':'2026-12','quarters':{'2027-Q1':3.1}}]}
  for value in (2.1,2.1,2.3):
   r.apply(source,'2026-12-10',{'2027-Q1':3.1},'https://example.com',now,{'2027':value})
  self.assertEqual([x['value'] for x in source['observations']],[2.1,2.3])
  self.assertEqual(len(source['releases']),1)
if __name__=='__main__':unittest.main()
