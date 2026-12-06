import sys, tempfile, unittest, json
from pathlib import Path
ROOT=Path(__file__).resolve().parents[1];sys.path.insert(0,str(ROOT/'tools/latex'))
from admin import exam_minutes,exam_slug
from converter import ConvertError,convert,publish
class TimingTests(unittest.TestCase):
    def test_minutes(self):
        self.assertIsNone(exam_minutes({'timed':False,'minutes':90}));self.assertEqual(exam_minutes({'timed':True}),90)
        for bad in (0,301,90.5,True,None,'90'):
            with self.subTest(bad=bad),self.assertRaises(ConvertError):exam_minutes({'timed':True,'minutes':bad})
    def test_slug_and_publish(self):
        with tempfile.TemporaryDirectory() as d:
            root=Path(d);site=root/'site';slug=exam_slug('Đề thi số 34',site);self.assertRegex(slug,r'^de-thi-so-34-[a-f0-9]{10}$');self.assertNotEqual(slug,exam_slug('Đề thi số 34',site))
            src=ROOT/'tests_latex/fixtures/plain.tex';out=root/'untimed';convert(src,out,'Không giờ',None);doc=json.loads((out/'exam.json').read_text());self.assertIsNone(doc['minutes']);self.assertFalse(doc['timed']);publish(out,site,slug);entry=json.loads((site/'catalog.json').read_text())[0];self.assertFalse(entry['timed']);self.assertIsNone(entry['minutes'])
            out=root/'timed';convert(src,out,'Có giờ',90);doc=json.loads((out/'exam.json').read_text());self.assertEqual(doc['minutes'],90);self.assertTrue(doc['timed'])
if __name__=='__main__':unittest.main()
