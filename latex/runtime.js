/* Shared attempt and four-cell answer helpers. */
(function(root){
'use strict';
const timed=exam=>exam.timed!==false&&Number.isFinite(exam.minutes)&&exam.minutes>0;
const fresh=(exam,now=Date.now())=>({answers:{},end:timed(exam)?now+exam.minutes*60000:null,submitted:false});
function restore(exam,s,now=Date.now()){
 if(!s||typeof s.answers!=='object'||!s.answers||Array.isArray(s.answers))return fresh(exam,now);
 if(!timed(exam))s.end=null;
 else if(!Number.isFinite(s.end))s.end=now+exam.minutes*60000;
 if(!s.submitted&&expired(exam,s,now)){s.submitted=true;s.autoSubmitted=true;}
 return s;
}
const expired=(exam,s,now=Date.now())=>timed(exam)&&Number.isFinite(s.end)&&now>=s.end;
const remaining=(s,now=Date.now())=>Math.max(0,Math.ceil((s.end-now)/1000));
const clockText=seconds=>`${String(Math.floor(seconds/60)).padStart(2,'0')}:${String(seconds%60).padStart(2,'0')}`;
function chars(v){return Array.from(String(v??'').replace(/\s/g,'').replace(/\{,\}/g,',').replace(/[−–]/g,'-')).slice(0,4)}
const cells=v=>Array.from({length:4},(_,i)=>chars(v)[i]||'');
const api={timed,fresh,restore,expired,remaining,clockText,chars,cells};if(typeof module==='object'&&module.exports)module.exports=api;else root.CH1Runtime=api;
})(typeof globalThis!=='undefined'?globalThis:this);
