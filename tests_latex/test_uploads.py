import base64, sys, tempfile, unittest
from pathlib import Path
ROOT=Path(__file__).resolve().parents[1];sys.path.insert(0,str(ROOT/'tools/latex'))
from uploads import prepare_upload
from converter import ConvertError,convert

def b64(data): return base64.b64encode(data).decode()
# 1x1 real PNG, solely for tests.
PNG='iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAACklEQVR4nGNgAAAAAgABSK+kcQAAAABJRU5ErkJggg=='
TEX=r'\begin{ex}A \includegraphics{hinh/plot} \choice{\True A}{B}{C}{D}\loigiai{\includegraphics{solution.png}}\end{ex}'
class UploadTests(unittest.TestCase):
 def request(self,tex=TEX,files=('plot.png','solution.png'),**kw):
  return dict(filename='de.tex',data=b64(tex.encode()),imageFiles=[dict(name=n,data=PNG) for n in files],**kw)
 def test_mapping_and_unused(self):
  with tempfile.TemporaryDirectory() as d:
   root=Path(d);src,count,unused=prepare_upload(self.request(files=('PLOT.PNG','solution.png','extra.png')),root)
   self.assertEqual(count,2);self.assertEqual(unused,['extra.png']);self.assertTrue((root/'hinh/plot.png').exists());self.assertTrue((root/'solution.png').exists())
   counts,images=convert(src,root/'out','Test',None,public_answers=True);self.assertEqual(counts,{'mc':1});self.assertGreater(images,0)
 def test_missing(self):
  with tempfile.TemporaryDirectory() as d,self.assertRaisesRegex(ConvertError,'hinh/plot'):
   prepare_upload(self.request(files=()),Path(d))
 def test_duplicate(self):
  with tempfile.TemporaryDirectory() as d,self.assertRaisesRegex(ConvertError,'trùng tên'):
   prepare_upload(self.request(files=('plot.png','PLOT.PNG')),Path(d))
 def test_traversal(self):
  with tempfile.TemporaryDirectory() as d,self.assertRaisesRegex(ConvertError,'Đường dẫn ảnh'):
   prepare_upload(self.request(tex=TEX.replace('hinh/plot','../plot')),Path(d))
 def test_no_images(self):
  with tempfile.TemporaryDirectory() as d:
   src,count,unused=prepare_upload(self.request(tex=r'\begin{ex}A\shortans{12}\end{ex}',files=()),Path(d));self.assertEqual(count,0);self.assertTrue(src.is_file())
 def test_zip(self):
  with tempfile.TemporaryDirectory() as d:
   src,count,unused=prepare_upload(dict(filename='de.zip',data=b64(b'zip'),imageFiles=[]),Path(d));self.assertEqual(src.suffix,'.zip')
 def test_subfile(self):
  with tempfile.TemporaryDirectory() as d,self.assertRaisesRegex(ConvertError,'file LaTeX phụ'):
   prepare_upload(self.request(tex=r'\input{other}',files=()),Path(d))
if __name__=='__main__':unittest.main()
