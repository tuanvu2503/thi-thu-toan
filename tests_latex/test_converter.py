import json, sys, tempfile, unittest, zipfile, shutil
from pathlib import Path
ROOT=Path(__file__).resolve().parents[1]; sys.path.insert(0,str(ROOT/'tools/latex'))
from converter import convert,parse,uncomment,ConvertError,publish

class ConverterTests(unittest.TestCase):
    def test_repository_source(self):
        from collections import Counter
        qs=parse(uncomment((ROOT/'tests_latex/fixtures/plain.tex').read_text(encoding='utf-8')))
        self.assertEqual(dict(Counter(q['kind'] for q in qs)),{'mc':1,'tf':1,'short':1,'essay':1})
    def test_nested_braces_and_markers(self):
        qs=parse(r'\begin{ex}Tính $\frac{1}{2}$.\choice{$0$}{\True $\frac{1}{2}$}{$1$}{$2$}\loigiai{Đúng.}\end{ex}')
        self.assertEqual(qs[0]['answer'],1)
        self.assertNotIn(r'\True',qs[0]['options'][1])
    def test_reject_missing_answer(self):
        with self.assertRaises(ConvertError): parse(r'\begin{ex}X\choice{A}{B}{C}{D}\end{ex}')
    def test_no_public_answers(self):
        with tempfile.TemporaryDirectory() as d:
            out=Path(d)/'exam'; convert(ROOT/'tests_latex/fixtures/plain.tex',out,'Test')
            doc=json.loads((out/'exam.json').read_text()); self.assertFalse(doc['publicAnswers']); self.assertTrue(all('answer' not in q and 'solution' not in q for q in doc['questions']))
            publish(out,Path(d)/'site','test'); self.assertTrue((Path(d)/'site/catalog.json').exists())
    def test_zip_traversal(self):
        with tempfile.TemporaryDirectory() as d:
            p=Path(d)/'bad.zip'
            with zipfile.ZipFile(p,'w') as z:z.writestr('../outside.tex','bad')
            with self.assertRaises(ConvertError): convert(p,Path(d)/'out','Test')
    @unittest.skipUnless(shutil.which('pdflatex') and any(shutil.which(x) for x in ('dvisvgm','pdftocairo','pdftoppm')),'Requires TeX Live and a converter')
    def test_tikz_and_png(self):
        with tempfile.TemporaryDirectory() as d:
            out=Path(d)/'exam'; counts,assets=convert(ROOT/'tests_latex/fixtures/main.tex',out,'Test',public_answers=True)
            self.assertEqual(counts,{'mc':1,'tf':1,'short':1}); self.assertEqual(assets,3)
            self.assertEqual(len(list((out/'assets').glob('*.png')))+len(list((out/'assets').glob('*.svg'))),3)
if __name__=='__main__': unittest.main()
