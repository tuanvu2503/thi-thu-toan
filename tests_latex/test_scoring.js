const assert=require('node:assert/strict'), s=require('../latex/scoring.js');
const rules=s.normalize({mc:.4,tf:[.2,.4,.6,1.2],short:.75});
const tf={kind:'tf',answer:[true,false,true,false]};
for(let n=0;n<=4;n++){let a=tf.answer.map((v,i)=>i<n?v:!v);assert.deepEqual(s.score(tf,a,rules),[[0,2000,4000,6000,12000][n],12000]);}
assert.deepEqual(s.score(tf,[true,null,null,null],rules),[2000,12000]);
assert.deepEqual(s.score({kind:'mc',answer:0},0,rules),[4000,4000]);
assert.deepEqual(s.score({kind:'mc',answer:0},undefined,rules),[0,4000]);
assert.deepEqual(s.score({kind:'short',answer:'0,5'},'1/2',rules),[7500,7500]);
assert.deepEqual(s.score({kind:'short',answer:'0'},'',rules),[0,7500]);
assert.deepEqual(s.score({kind:'essay'},'test',rules),[0,0]);
assert.equal(s.max(tf,s.normalize()),10000);
assert.deepEqual(s.groups([{kind:'tf'},{kind:'mc'},{kind:'tf'}]).map(g=>[g.kind,g.items.map(x=>x.i)]),[['mc',[1]],['tf',[0,2]]]);
assert.throws(()=>s.normalize({mc:-1,tf:[.1,.25,.5,1],short:.5}));
console.log('Scoring JS: all assertions passed');
