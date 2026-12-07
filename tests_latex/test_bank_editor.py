import copy, sys, unittest
from pathlib import Path
sys.path.insert(0,str(Path(__file__).resolve().parents[1]/'tools/latex'))
from bank_editor import apply_edits,same_questions
class Revision(unittest.TestCase):
 def setUp(self):
  self.doc={'title':'Đề','scoring':{'mc':.25},'questions':[{'id':'q1','kind':'mc','stem':[{'type':'text','text':'Câu?'},{'type':'image','src':'assets/abc.png'}],'options':[[{'type':'text','text':v}] for v in 'ABCD'],'answer':0,'solution':[]}]}
 def test_editor_preserves_images_and_original(self):
  a=apply_edits(self.doc,[{'id':'q1','texts':['Mới','A','B','C','D'],'answer':1,'extra':'Giải'}],'Đề mới')
  self.assertEqual(a['questions'][0]['stem'][1],self.doc['questions'][0]['stem'][1]);self.assertEqual(a['questions'][0]['answer'],1);self.assertEqual(self.doc['questions'][0]['answer'],0);self.assertFalse(same_questions(self.doc,a))
 def test_supplement_only(self):
  a=copy.deepcopy(self.doc);a['questions'][0]['solution']=[{'type':'text','text':'Giải'}];self.assertTrue(same_questions(self.doc,a));a['questions'][0]['answer']=2;self.assertFalse(same_questions(self.doc,a))
 def test_invalid_answer(self):
  with self.assertRaises(Exception):apply_edits(self.doc,[{'id':'q1','texts':['Mới','A','B','C','D'],'answer':True}],'Đề mới')
if __name__=='__main__':unittest.main()
