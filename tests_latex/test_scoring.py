import sys, unittest
from pathlib import Path
ROOT=Path(__file__).resolve().parents[1];sys.path.insert(0,str(ROOT/'tools/latex'))
from scoring import DEFAULT_SCORING, scoring_info, validate_scoring
from converter import ConvertError

class ScoringTests(unittest.TestCase):
    def test_standard(self):
        qs=[{'kind':k} for k,n in [('mc',12),('tf',4),('short',6)] for _ in range(n)]
        _,info=scoring_info(qs,DEFAULT_SCORING)
        self.assertEqual(info,{'parts':{'mc':3.0,'tf':4.0,'short':3.0},'total':10.0,'isTen':True})
    def test_custom_and_essay(self):
        qs=[{'kind':k} for k in ['mc','tf','short','essay']]
        _,info=scoring_info(qs,{'mc':.4,'tf':[.2,.4,.6,1.2],'short':.75})
        self.assertEqual(info['total'],2.35);self.assertFalse(info['isTen'])
    def test_invalid(self):
        for bad in [-1,True,'nan','inf','',.00001]:
            with self.subTest(bad=bad),self.assertRaises(ConvertError):validate_scoring({**DEFAULT_SCORING,'mc':bad})
        with self.assertRaises(ConvertError):validate_scoring({**DEFAULT_SCORING,'tf':[.5,.2,.5,1]})
if __name__=='__main__':unittest.main()
