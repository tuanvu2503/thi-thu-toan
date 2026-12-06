import hashlib, json, random, sys, tempfile, unittest, shutil, io
from pathlib import Path
from unittest.mock import patch
ROOT=Path(__file__).resolve().parents[1];sys.path.insert(0,str(ROOT/'tools/latex'))
import drive_store as D
from converter import convert
from scoring import DEFAULT_SCORING
class DriveTests(unittest.TestCase):
    def test_large_raw_and_private_refs(self):
        with tempfile.TemporaryDirectory() as d:
            p=Path(d);(p/'assets').mkdir();raw=b'\x89PNG\r\n\x1a\n'+b'x'*7_000_000
            (p/'assets/abc.png').write_bytes(raw);(p/'assets/def.svg').write_bytes(b'<svg/>')
            exam={'schema':1,'title':'de34','minutes':None,'timed':False,'publicAnswers':True,'questions':[{'id':'q1','kind':'short','stem':[{'type':'image','src':'assets/abc.png'}],'options':[],'answer':'2','solution':[{'type':'image','src':'assets/def.svg'}]}]}
            (p/'exam.json').write_text(json.dumps(exam));uploaded={};calls=[]
            def put(service,parent,name,raw,mime):
                uploaded[name]=raw;return hashlib.sha256(raw).hexdigest()[:32]
            def rpc(cfg,token,name,data):
                if name=='ch1_learn_teacher':return True
                calls.append(data);return 'exam-id'
            with patch.object(D,'drive_service',return_value=object()),patch.object(D,'root_id',return_value='folder'),patch.object(D,'folder',return_value='folder'),patch.object(D,'put',side_effect=put),patch.object(D,'rpc',side_effect=rpc):
                self.assertEqual(D.publish(p,'de34-a',DEFAULT_SCORING,True,{},'token'),'exam-id')
                self.assertEqual(D.publish(p,'de34-a',DEFAULT_SCORING,True,{},'token'),'exam-id')
            self.assertEqual(uploaded['abc.png'],raw)
            self.assertNotIn('answer',json.loads(uploaded['questions.json'])['questions'][0]);self.assertNotIn('solution',json.loads(uploaded['questions.json'])['questions'][0]);self.assertEqual(json.loads(uploaded['review.json'])['questions'][0]['answer'],'2')
            self.assertEqual(calls[0],calls[1]);self.assertEqual(calls[0]['p_exam']['questions'][0]['stem'],[]);self.assertTrue(calls[0]['p_manifest']['assets']['assets/abc.png']['public']);self.assertFalse(calls[0]['p_manifest']['assets']['assets/def.svg']['public']);self.assertLess(len(json.dumps(calls[0])),2000)
    def test_unauthorized_no_drive_call(self):
        with patch.object(D,'rpc',return_value=False),patch.object(D,'drive_service') as s:
            with self.assertRaises(Exception):D.publish(Path('.'),'a',DEFAULT_SCORING,True,{},'token')
            s.assert_not_called()
    @unittest.skipUnless(shutil.which('pdflatex') and shutil.which('pdftocairo'),'TeX Live needed')
    def test_real_uncompressed_mixed_table(self):
        try:from PIL import Image
        except ImportError:self.skipTest('Pillow only needed for synthetic test')
        with tempfile.TemporaryDirectory() as d:
            p=Path(d);im=Image.frombytes('RGB',(1600,1600),random.Random(34).randbytes(1600*1600*3));im.save(p/'big.png');raw=(p/'big.png').read_bytes()
            (p/'main.tex').write_text(r'\begin{ex}A \includegraphics{big.png} \begin{tblr}{cc}\includegraphics[width=4cm]{big.png}&\begin{tikzpicture}\draw (0,0)--(2,2) node[right]{$A$};\end{tikzpicture}\end{tblr}\shortans{1}\end{ex}',encoding='utf-8')
            convert(p/'main.tex',p/'out','Test',None,public_answers=True,image_profile=None)
            files=list((p/'out/assets').iterdir());self.assertTrue(any(f.suffix=='.png' and f.read_bytes()==raw for f in files));svg=next(f for f in files if f.suffix=='.svg');self.assertGreater(svg.stat().st_size,3_000_000);print('v1.8 original PNG',len(raw),'mixed SVG',svg.stat().st_size)
