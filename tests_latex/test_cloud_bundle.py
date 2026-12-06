import base64,json,sys,tempfile,unittest,shutil
from pathlib import Path
from unittest.mock import patch
ROOT=Path(__file__).resolve().parents[1];sys.path.insert(0,str(ROOT/'tools/latex'))
import admin
from converter import convert,ConvertError
from scoring import DEFAULT_SCORING
class CloudTests(unittest.TestCase):
    def test_config(self):
        with tempfile.TemporaryDirectory() as d:
            root=Path(d);(root/'learning').mkdir(); p=root/'learning/config.js'
            with patch.object(admin,'SITE',root):
                p.write_text('window.CH1_LEARNING_CONFIG={url:"https://example.supabase.co",publishableKey:"sb_publishable_test"};');self.assertEqual(admin.cloud_config()['url'],'https://example.supabase.co')
                p.write_text('window.CH1_LEARNING_CONFIG={url:"https://example.supabase.co/rest/v1",publishableKey:"sb_secret_test"};');self.assertRaises(ConvertError,admin.cloud_config)
    def test_cloud_bundle(self):
        with tempfile.TemporaryDirectory() as d:
            root=Path(d);p=root/'exam';p.mkdir();(p/'assets').mkdir(); (p/'assets/abc.png').write_bytes(b'example-image')
            doc={'schema':1,'title':'de34','timed':False,'minutes':None,'publicAnswers':True,'questions':[{'id':'q1','kind':'short','stem':[{'type':'image','src':'assets/abc.png'}],'options':[],'answer':'1','solution':[]}]};(p/'exam.json').write_text(json.dumps(doc))
            a=admin.exam_slug('de34',root);b=admin.exam_slug('de34',root);self.assertNotEqual(a,b)
            first=admin.cloud_bundle(p,a,DEFAULT_SCORING,True);second=admin.cloud_bundle(p,b,DEFAULT_SCORING,True);self.assertEqual(first['p_exam'],second['p_exam']);self.assertNotEqual(first['p_import_key'],second['p_import_key']);self.assertEqual(base64.b64decode(first['p_assets']['assets/abc.png']),b'example-image');self.assertEqual(first,admin.cloud_bundle(p,a,DEFAULT_SCORING,True));self.assertRaises(ConvertError,admin.cloud_bundle,p,a,DEFAULT_SCORING,False)
    @unittest.skipUnless(shutil.which('pdflatex') and shutil.which('pdftocairo'),'needs TeX Live')
    def test_real_figures(self):
        with tempfile.TemporaryDirectory() as d:
            p=Path(d)/'exam';convert(ROOT/'tests_latex/fixtures/main.tex',p,'de34',None,public_answers=True);b=admin.cloud_bundle(p,'de34-test',DEFAULT_SCORING,True);self.assertEqual(len(b['p_assets']),3);self.assertEqual(len(b['p_exam']['questions']),3)
