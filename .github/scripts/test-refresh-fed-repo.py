import importlib.util
import pathlib
import tempfile
import unittest
from datetime import date, datetime, timezone, timedelta
spec=importlib.util.spec_from_file_location('repo',pathlib.Path(__file__).with_name('refresh-fed-repo.py'))
m=importlib.util.module_from_spec(spec);spec.loader.exec_module(m)

class TestRepo(unittest.TestCase):
    def test_exact_total_and_missing(self):
        csv='observation_date,RPONTTLD\n2026-12-29,0.000\n2026-12-30,.\n2026-12-31,20.500\n'
        self.assertEqual(m.parse_csv(csv,date(2027,1,2)),[['2026-12-29',0],['2026-12-31',20.5]])
        with self.assertRaises(ValueError):
            m.parse_csv('DATE,RPONTTLD\n2027-01-03,1\n',date(2027,1,2))
    def test_expected_holiday_weekend(self):
        self.assertEqual(m.expected_date(datetime(2027,1,2,18,tzinfo=timezone.utc)),'2026-12-31')
        self.assertEqual(m.expected_date(datetime(2027,1,4,22,tzinfo=timezone.utc)),'2026-12-31')
        self.assertEqual(m.expected_date(datetime(2027,1,5,0,tzinfo=timezone.utc)),'2027-01-04')
    def test_failure_retains_history(self):
        with tempfile.TemporaryDirectory() as td:
            f=pathlib.Path(td)/'fed-repo.json'
            f.write_text('{"points":[["2026-12-31",20.5]],"lastSuccessAt":"2026-12-31T19:00:00Z"}')
            result=m.update(f,datetime(2027,1,2,18,tzinfo=timezone.utc),lambda:'unexpected')
            self.assertEqual(result['points'],[['2026-12-31',20.5]])
            self.assertEqual(result['status'],'failed')
    def test_full_snapshot(self):
        days=[date(2000,1,3)+timedelta(days=i) for i in range(1200)]
        csv='DATE,RPONTTLD\n'+'\n'.join(f'{day},0' for day in days)+'\n2026-12-31,20.5\n'
        with tempfile.TemporaryDirectory() as td:
            f=pathlib.Path(td)/'fed-repo.json'
            result=m.update(f,datetime(2027,1,2,18,tzinfo=timezone.utc),lambda:csv)
            self.assertEqual(result['status'],'ok')
            self.assertEqual(result['points'][-1],['2026-12-31',20.5])
if __name__=='__main__':unittest.main()
