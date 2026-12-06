import json, re, sys, tempfile, unittest
from pathlib import Path
ROOT=Path(__file__).resolve().parents[1]
sys.path.insert(0,str(ROOT/'tools/latex'))
from converter import Renderer, convert, label_itemchoice

class ItemchoiceTests(unittest.TestCase):
    def setUp(self):
        self.tmp=tempfile.TemporaryDirectory(); self.addCleanup(self.tmp.cleanup)
        self.root=Path(self.tmp.name); self.out=self.root/'out'; self.out.mkdir()
        self.r=Renderer(self.root,self.out,'pdflatex','')
        self.r.tikz=lambda code: 'assets/0123456789abcdef.svg'
        self.r.image=lambda name: 'assets/0123456789abcdef.png'
    def text(self,nodes):
        return '\n'.join(n['text'] for n in nodes if n['type']=='text')
    def labels(self,nodes):
        return re.findall(r'(?m)^\s*([a-z]+)\)(?=\s|$)',self.text(nodes))
    def test_four_items_with_math_and_figures(self):
        src=r'''\begin{itemchoice}
        \itemch Ta có $x=2$.\begin{tikzpicture}\node {A};\end{tikzpicture}
        \itemch $\frac{1}{2}$ \includegraphics{a.png}
        \itemch \immini{Ta có $x^2$.}{\includegraphics{b.png}}
        \itemch $$x=4$$
        \end{itemchoice}'''
        nodes=self.r.nodes(src)
        self.assertEqual(self.labels(nodes),list('abcd'))
        self.assertEqual([n['type'] for n in nodes].count('image'),2)
        self.assertEqual([n['type'] for n in nodes].count('row'),1)
        self.assertIn(r'$\frac{1}{2}$',self.text(nodes))
    def test_reset_and_nested_normal_list(self):
        src=r'''\begin{itemchoice}\itemch Một
        \begin{itemize}\item Gạch đầu dòng\end{itemize}
        \itemch Hai\end{itemchoice}
        \begin{itemchoice}\itemch Khối mới\item Bốn\end{itemchoice}'''
        nodes=self.r.nodes(src)
        self.assertEqual(self.labels(nodes),list('abab'))
        self.assertRegex(self.text(nodes),r'•\s+Gạch đầu dòng')
    def test_protected_math_and_tikz(self):
        math=r'$\text{\itemch}$'; tikz=r'\begin{tikzpicture}\node {\itemch};\end{tikzpicture}'
        s=r'\begin{itemchoice}\itemch '+math+tikz+r'\itemch Sau\end{itemchoice}'
        result=label_itemchoice(s)
        self.assertIn(math,result); self.assertIn(tikz,result)
        self.assertRegex(result,r'\nb\) Sau')
    def test_plain_lists_unchanged(self):
        s=r'\begin{itemize}\item Một\item Hai\end{itemize}'
        self.assertEqual(label_itemchoice(s),s)
        self.assertEqual(self.text(self.r.nodes(s)).count('•'),2)
    def test_conversion_schema(self):
        tex=self.root/'sample.tex'; tex.write_text(r'''\begin{ex}Test\choiceTF{\True A}{B}{\True C}{D}\loigiai{\begin{itemchoice}\itemch Một\itemch Hai\itemch Ba\itemch Bốn\end{itemchoice}}\end{ex}''',encoding='utf-8')
        dest=self.root/'exam'; convert(tex,dest,'Test',public_answers=True)
        d=json.loads((dest/'exam.json').read_text()); q=d['questions'][0]
        self.assertEqual(d['schema'],1); self.assertEqual(q['answer'],[True,False,True,False])
        self.assertEqual(self.labels(q['solution']),list('abcd'))
        self.assertEqual({n['type'] for n in q['solution']},{'text'})

if __name__=='__main__': unittest.main()
