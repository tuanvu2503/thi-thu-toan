import sys,tempfile,unittest
from pathlib import Path
sys.path.insert(0,str(Path(__file__).resolve().parents[1]/'tools/latex'))
from converter import Renderer,ConvertError
from drive_store import refs
class MulticolsTests(unittest.TestCase):
    def setUp(self):
        tmp=tempfile.TemporaryDirectory();self.addCleanup(tmp.cleanup)
        root=Path(tmp.name);out=root/'out';out.mkdir()
        self.r=Renderer(root,out,'pdflatex','')
        self.r.tikz=lambda code:'assets/'+('a' if 'FIRST' in code else 'b')+'.svg'
    def test_two_tables_and_captions(self):
        nodes=self.r.nodes(r'Before\vspace{-10pt}\begin{center}\begin{multicols}{2}\begin{tblr}{c}FIRST\end{tblr}\\[0.3em] Bảng 1\\\begin{tblr}{c}SECOND\end{tblr}\\ Bảng 2\end{multicols}\end{center}\vspace{-10pt} After')
        self.assertEqual(len(nodes),3);row=nodes[1]
        self.assertEqual(row['layout'],'multicols');self.assertEqual(row['left'][1]['text'],'Bảng 1');self.assertEqual(row['right'][1]['text'],'Bảng 2')
        self.assertEqual(refs(nodes),{'assets/a.svg','assets/b.svg'})
        self.assertNotIn('vspace',str(nodes));self.assertNotIn('begin{multicols}',str(nodes))
    def test_explicit_break_math_protected(self):
        nodes=self.r.nodes(r'\begin{multicols*}{2} $x\hspace{2pt}+1$\columnbreak $y=2$\end{multicols*}')
        self.assertEqual(nodes[0]['left'][0]['text'],r'$x\hspace{2pt}+1$')
        self.assertEqual(nodes[0]['right'][0]['text'],r' $y=2$')
    def test_other_layout_falls_back_without_losing_text(self):
        nodes=self.r.nodes(r'\begin{multicols}{3} A\columnbreak B\columnbreak C\end{multicols}')
        self.assertEqual(' '.join(n['text'].strip() for n in nodes),'A B C')
    def test_missing_close(self):
        with self.assertRaises(ConvertError):self.r.nodes(r'\begin{multicols}{2} A')
    def test_existing_immini_unchanged(self):
        self.assertEqual(self.r.nodes(r'\immini{A}{B}'),[{'type':'row','left':[{'type':'text','text':'A'}],'right':[{'type':'text','text':'B'}]}])
if __name__=='__main__':unittest.main()
