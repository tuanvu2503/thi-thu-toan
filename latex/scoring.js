/* Points in units of 1/10000 to avoid floating-point rounding in totals. */
(function(root){
'use strict';
const DEFAULT={mc:.25,tf:[.1,.25,.5,1],short:.5};
const units=x=>Math.round(x*10000);
const points=x=>x/10000;
function normalize(raw){
 if(!raw)return {mc:DEFAULT.mc,tf:DEFAULT.tf.slice(),short:DEFAULT.short};
 const valid=x=>typeof x==='number'&&Number.isFinite(x)&&x>=0&&x<=1000&&Math.abs(x*10000-units(x))<1e-7;
 if(!valid(raw.mc)||!valid(raw.short)||!Array.isArray(raw.tf)||raw.tf.length!==4||!raw.tf.every(valid)||raw.tf.some((v,i)=>i&&v<raw.tf[i-1]))throw Error('Cấu hình điểm của đề không hợp lệ.');
 return raw;
}
function numeric(x){let s=String(x??'').trim().replace(/\s/g,'').replace(/\{,\}/g,',').replace(',','.').replace(/^\$|\$$/g,'');let f=s.match(/^\\(?:d?frac|tfrac)\{([+-]?\d+(?:\.\d+)?)\}\{([+-]?\d+(?:\.\d+)?)\}$/)||s.match(/^([+-]?\d+(?:\.\d+)?)\/([+-]?\d+(?:\.\d+)?)$/);if(f&&Number(f[2])!==0)return Number(f[1])/Number(f[2]);return /^[+-]?(?:\d+(?:\.\d*)?|\.\d+)$/.test(s)?Number(s):null}
function max(q,r){return units(q.kind==='mc'?r.mc:q.kind==='tf'?r.tf[3]:q.kind==='short'?r.short:0)}
function score(q,a,r){let got=0;
 if(q.kind==='mc'&&Number.isInteger(a)&&a===q.answer)got=units(r.mc);
 if(q.kind==='tf'){let n=0;for(let i=0;i<4;i++)if(typeof a?.[i]==='boolean'&&a[i]===q.answer?.[i])n++;got=n?units(r.tf[n-1]):0}
 if(q.kind==='short'){const x=numeric(a),y=numeric(q.answer);const ok=x!==null&&y!==null?Math.abs(x-y)<1e-8:String(a??'').trim()!==''&&String(a).trim()===String(q.answer??'').trim();if(ok)got=units(r.short)}
 return [got,max(q,r)];
}
function groups(questions){return ['mc','tf','short','essay'].map(kind=>({kind,items:questions.map((q,i)=>({q,i})).filter(x=>x.q.kind===kind)})).filter(g=>g.items.length);}
const api={normalize,score,max,points,groups};if(typeof module==='object'&&module.exports)module.exports=api;else root.CH1Scoring=api;
})(typeof globalThis!=='undefined'?globalThis:this);
