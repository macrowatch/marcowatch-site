import importlib.util
import pathlib
import unittest
spec=importlib.util.spec_from_file_location('fed',pathlib.Path(__file__).with_name('refresh-fed-decisions.py'))
m=importlib.util.module_from_spec(spec);spec.loader.exec_module(m)

class TestFed(unittest.TestCase):
    def test_action(self):
        for verb,expected in [('raise','hike'),('lower','cut'),('maintain','hold')]:
            self.assertEqual(m.decision_action(f'<p>The Committee decided to {verb} the target range for the federal funds rate.</p>'),expected)
        self.assertIsNone(m.decision_action('<p>The Committee will monitor data.</p>'))
    def test_statement_links_only(self):
        xml='<rss><channel><item><title>Federal Reserve issues FOMC statement</title><link>https://www.federalreserve.gov/newsevents/pressreleases/monetary20270127a.htm</link></item><item><title>FOMC meeting minutes</title><link>https://www.federalreserve.gov/newsevents/pressreleases/monetary20270128a.htm</link></item></channel></rss>'
        self.assertEqual(list(m.statements(xml)),['2027-01-27'])

if __name__=='__main__': unittest.main()
