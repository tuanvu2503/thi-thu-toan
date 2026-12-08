const assert=require('node:assert/strict');
const {paths,create}=require('../latex/learning/exam-images.js');
(async()=>{
const a='assets/aa.png',b='assets/bb.svg',c='assets/cc.png';const image=src=>({type:'image',src});const qs=[{stem:[image(a),{type:'row',left:[image(b)],right:[image(a),image('../secret')]}],options:[[image(b)]],solution:[image(c)]}];
assert.deepEqual(paths(qs),[a,b]);assert.deepEqual(paths(qs,true),[a,b,c]);let fail=true;const calls=[],decoded=[],progress=[];const loader=create(async path=>{calls.push(path);if(path===b&&fail)throw Error('offline');return 'url:'+path},async url=>decoded.push(url));assert.deepEqual(await loader.all([a,b,a],x=>progress.push(x)),[b]);assert.equal(progress.at(-1).success,1);assert.equal(await loader.get(a),'url:'+a);assert.equal(calls.filter(x=>x===a).length,1);fail=false;assert.deepEqual(await loader.all([b]),[]);assert.equal(calls.filter(x=>x===b).length,2);assert.equal(decoded.length,2);assert.ok(!calls.includes(c));console.log('PASS prefetch: nested columns, unique question images, no solution access, cache, retry and progress');
})().catch(e=>{console.error(e);process.exitCode=1});
