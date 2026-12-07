/* Display-only compatibility for older schema-1 exam nodes. Never edit saved answers. */
(function(root){
'use strict';
const math=/(\$\$[\s\S]*?\$\$|(?<!\\)\$(?:\\.|[^$])*?\$|\\\[[\s\S]*?\\\]|\\\([\s\S]*?\\\)|\\begin\{align\*?\}[\s\S]*?\\end\{align\*?\})/g;
const markers=/(\\begin\s*\{multicols\*?\}\s*\{\s*\d+\s*\}|\\end\s*\{multicols\*?\}|\\columnbreak\b(?:\s*\[[^\]]*\])?)/g;
function arrange(nodes,count){
 const groups=[[]];for(const n of nodes){if(n.type==='__columnbreak')groups.push([]);else groups.at(-1).push(n);}
 if(count===2&&groups.length===2&&groups.every(g=>g.length))return [{type:'row',layout:'multicols',left:groups[0],right:groups[1]}];
 if(count===2&&groups.length===1){const g=groups[0],visual=g.map((n,i)=>['image','row'].includes(n.type)?i:-1).filter(i=>i>=0);if(visual.length===2)return [{type:'row',layout:'multicols',left:g.slice(0,visual[1]),right:g.slice(visual[1])}];}
 return groups.flat();
}
function normalize(nodes){
 const stack=[{count:0,nodes:[]}],current=()=>stack.at(-1).nodes;
 function text(t){if(!t)return;const a=current(),prev=a.at(-1);if(prev?.type==='text')a[a.length-1]={...prev,text:prev.text+t};else a.push({type:'text',text:t});}
 function close(){const frame=stack.pop();current().push(...arrange(frame.nodes,frame.count));}
 for(const n of nodes||[]){
  if(n.type!=='text'){current().push(n);continue;}
  const value=n.text||'';
  if(!/\\(?:begin\s*\{multicols|end\s*\{multicols|columnbreak\b|[vh]space\b)/.test(value)){current().push(n);continue;}
  value.split(math).forEach((part,i)=>{
   if(i%2){text(part);return;}
   part=part.replace(/\\(?:vspace|hspace)\*?\s*\{[^{}]*\}/g,' ');
   for(const chunk of part.split(markers)){
    if(!chunk)continue;
    const begin=chunk.match(/^\\begin\s*\{multicols\*?\}\s*\{\s*(\d+)\s*\}$/);
    if(begin){stack.push({count:Number(begin[1]),nodes:[]});continue;}
    if(/^\\end\s*\{multicols\*?\}$/.test(chunk)){if(stack.length>1)close();continue;}
    if(/^\\columnbreak\b/.test(chunk)){if(stack.length>1)current().push({type:'__columnbreak'});else text('\n');continue;}
    text(chunk);
   }
  });
 }
 while(stack.length>1)close();
 return stack[0].nodes.filter(n=>n.type!=='text'||n.text.trim());
}
const api={normalize};if(typeof module==='object'&&module.exports)module.exports=api;else root.CH1Layout=api;
})(typeof globalThis!=='undefined'?globalThis:this);
