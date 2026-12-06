'use strict';
(function(root,factory){const api=factory();if(typeof module==='object'&&module.exports)module.exports=api;else root.CH1Catalog=api})(typeof globalThis!=='undefined'?globalThis:this,function(){
 const safe=id=>typeof id==='string'&&/^[a-z0-9][a-z0-9-]{0,59}$/.test(id);
 function normalize(items){
  if(!Array.isArray(items))throw Error('catalog.json không đúng định dạng danh sách.');
  const seen=new Set(),result=[];
  for(const x of items){if(!x||!safe(x.id)||seen.has(x.id))continue;seen.add(x.id);result.push({id:x.id,title:typeof x.title==='string'&&x.title.trim()?x.title:x.id,publicAnswers:x.publicAnswers===true});}
  return result;
 }
 function compare(remote,local){const ids=new Set(remote.map(x=>x.id));return {eligible:remote.filter(x=>x.publicAnswers),withoutAnswers:remote.filter(x=>!x.publicAnswers),pending:local.filter(x=>!ids.has(x.id))};}
 return {safe,normalize,compare};
});
