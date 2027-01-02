import importlib.util
import json
import tempfile
import unittest
from datetime import date, datetime, timedelta, timezone
from pathlib import Path
spec=importlib.util.spec_from_file_location('discount',Path(__file__).with_name('refresh-fed-discount.py'))
m=importlib.util.module_from_spec(spec);spec.loader.exec_module(m)

class Tests(unittest.TestCase):
    def fixture(self):
        rows=['observation_date,'+','.join(m.SERIES)]
        day=m.START
        while day<=date(2026,12,30):
            rows.append(f'{day},13053,0,12')
            day+=timedelta(days=7)
        return '\n'.join(rows)
    def test_units_history(self):
        pts=m.parse_csv(self.fixture(),date(2027,1,2))
        self.assertEqual(len(pts),1252)
        self.assertEqual(pts[-1],['2026-12-30',13053,0,12])
    def test_missing_not_zero(self):
        with self.assertRaises(ValueError):
            m.parse_csv(self.fixture().replace('2026-12-30,13053,0,12','2026-12-30,13053,,12'),date(2027,1,2))
    def test_release_grace(self):
        self.assertEqual(m.expected_date(datetime(2026,12,31,20,tzinfo=timezone.utc)),'2026-12-23')
        self.assertEqual(m.expected_date(datetime(2027,1,2,2,tzinfo=timezone.utc)),'2026-12-30')
    def test_failure_retains_history(self):
        with tempfile.TemporaryDirectory() as td:
            p=Path(td)/'data.json';now=datetime(2027,1,2,14,tzinfo=timezone.utc)
            good=m.update(p,now,fetch=self.fixture)
            bad=m.update(p,now,fetch=lambda:'bad')
            self.assertEqual(good['status'],'ok')
            self.assertEqual(bad['status'],'failed')
            self.assertEqual(bad['points'],good['points'])
    def test_stale_status(self):
        with tempfile.TemporaryDirectory() as td:
            p=Path(td)/'data.json';now=datetime(2027,1,9,14,tzinfo=timezone.utc)
            self.assertEqual(m.update(p,now,fetch=self.fixture)['status'],'stale')
if __name__=='__main__': unittest.main()
