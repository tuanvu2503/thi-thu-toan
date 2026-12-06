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
// Mark only genuinely wide equations, for a local scrolling cue and keyboard access.
let mathRoot=null,mathFrame=0,mathWatching=false;
function refreshMathOverflow(){
 if(!mathRoot?.isConnected)return;
 const formulas=Array.from(mathRoot.querySelectorAll('.content mjx-container[jax="CHTML"]'));
 // Measure the rendered math box, not scrollWidth of its outer container:
 // glyph overhangs and fractional pixels can otherwise create false scrollbars.
 const flags=formulas.map(m=>{
  const inner=m.querySelector('mjx-math');
  if(!inner||m.clientWidth<=0)return false;
  const css=root.getComputedStyle(m);
  const available=m.clientWidth-parseFloat(css.paddingLeft||0)-parseFloat(css.paddingRight||0);
  const width=inner.getBoundingClientRect().width;
  return width>available+2;
 });
 formulas.forEach((m,i)=>{
  m.classList.toggle('math-scrollable',flags[i]);
  if(flags[i]){m.setAttribute('tabindex','0');m.setAttribute('title','Công thức dài — cuộn ngang để xem hết');}
  else{m.removeAttribute('tabindex');m.removeAttribute('title');}
 });
 mathRoot.querySelectorAll('.math-scroll-note').forEach(note=>note.classList.toggle('has-overflow',flags.some(Boolean)));
}
function scheduleMathOverflow(){if(mathFrame)return;mathFrame=root.requestAnimationFrame(()=>{mathFrame=0;refreshMathOverflow()})}
function markMathOverflow(node){
 if(!node?.querySelectorAll)return;
 mathRoot=node;
 scheduleMathOverflow();
 if(!mathWatching){mathWatching=true;root.addEventListener('resize',scheduleMathOverflow,{passive:true});root.document?.fonts?.addEventListener?.('loadingdone',scheduleMathOverflow);}
 root.document?.fonts?.ready?.then(scheduleMathOverflow);
}
// Review colors describe correctness, not the literal True/False choice.
function hasAnswer(q){return q.kind==='mc'?Number.isInteger(q.answer)&&q.answer>=0&&q.answer<(q.options?.length||4):q.kind==='tf'?Array.isArray(q.answer)&&q.answer.length===4&&q.answer.every(x=>typeof x==='boolean'):q.kind==='short'?q.answer!=null&&String(q.answer).trim()!=='':false;}
function reviewStatus(q,a,server=false){
 if(!['mc','tf','short'].includes(q.kind))return 'ungraded';
 if(server)return q.correct===true?'correct':q.correct===false?'incorrect':'ungraded';
 if(!hasAnswer(q))return 'ungraded';
 // Use positive default weights for correctness even on a zero-point question.
 const [got,max]=root.CH1Scoring.score(q,a,root.CH1Scoring.normalize());
 return got===max?'correct':'incorrect';
}
const statusText={correct:'Đúng hoàn toàn',incorrect:'Chưa đúng hoàn toàn',ungraded:'Chưa có kết quả chấm'};
function answerText(kind,a){if(kind==='mc')return Number.isInteger(a)&&a>=0&&a<26?String.fromCharCode(65+a):'Chưa trả lời';if(kind==='tf')return typeof a==='boolean'?(a?'Đúng':'Sai'):'Chưa trả lời';return a==null||String(a).trim()===''?'Chưa trả lời':String(a).replace(/\{,\}/g,',');}
function reviewQuestion(card,q,a,feedback,status){
 const doc=card.ownerDocument;
 const make=(tag,cls,txt)=>{const n=doc.createElement(tag);if(cls)n.className=cls;if(txt!==undefined)n.textContent=txt;return n};
 const known=hasAnswer(q);card.classList.add('review-'+status);feedback.classList.add('review-'+status);
 const heading=make('div','review-heading');heading.append(make('strong','review-status',(status==='correct'?'✓ ':status==='incorrect'?'✕ ':'')+statusText[status]));
 feedback.prepend(heading);
 function mark(node,kind,desc){node.classList.add('review-choice-'+kind);node.title=desc;const input=node.querySelector('input');if(input)input.setAttribute('aria-label',(input.getAttribute('aria-label')||'Phương án')+' — '+desc);}
 if(known&&q.kind==='mc')card.querySelectorAll('.option').forEach((o,i)=>{
  if(i===q.answer){mark(o,'correct','Đáp án đúng'+(a===i?' · Đã chọn':''));o.append(make('span','review-choice-label','✓ Đáp án đúng'));}
  else if(i===a){mark(o,'incorrect','Đã chọn · Sai');o.append(make('span','review-choice-label','✕ Đã chọn sai'));}
 });
 if(known&&q.kind==='tf')card.querySelectorAll('.tf-table tbody tr').forEach((row,j)=>{
  row.querySelectorAll('.tf-select').forEach((cell,i)=>{const v=i===0;
   if(v===q.answer[j]){mark(cell,'correct','Ý '+ 'abcd'[j] +': đáp án đúng'+(a?.[j]===v?' · Đã chọn':''));cell.append(make('span','review-cell-mark','✓'));}
   else if(a?.[j]===v){mark(cell,'incorrect','Ý '+ 'abcd'[j] +': đã chọn sai');cell.append(make('span','review-cell-mark','✕'));}
  });
 });
 if(q.kind==='short'&&status!=='ungraded'&&a!=null&&String(a).trim()!==''){
  const group=card.querySelector('.short-answer');if(group)group.classList.add('review-short-'+status);
 }
 if(!['mc','tf','short'].includes(q.kind))return;
 const summary=make('div','review-answers');
 const row=(label)=>{const r=make('div','review-answer-row');r.append(make('span','review-answer-label',label));summary.append(r);return r};
 const chip=(txt,kind)=>make('span','review-chip review-chip-'+kind,txt);
 const actual=row('Bạn trả lời:');
 if(q.kind==='tf')for(let j=0;j<4;j++){const v=a?.[j];actual.append(chip('abcd'[j]+') '+answerText('tf',v),typeof v!=='boolean'?'neutral':!known?'neutral':v===q.answer[j]?'correct':'incorrect'));}
 else{const txt=answerText(q.kind,a);actual.append(chip(txt,txt==='Chưa trả lời'||status==='ungraded'?'neutral':status));}
 const expected=row('Đáp án đúng:');
 if(!known)expected.append(chip('Chưa tải được đáp án','neutral'));
 else if(q.kind==='tf')q.answer.forEach((v,j)=>expected.append(chip('abcd'[j]+') '+answerText('tf',v),'correct')));
 else expected.append(chip(answerText(q.kind,q.answer),'correct'));
 heading.after(summary);
}
const api={timed,fresh,restore,expired,remaining,clockText,chars,cells,markMathOverflow,hasAnswer,reviewStatus,reviewQuestion,statusText};if(typeof module==='object'&&module.exports)module.exports=api;else root.CH1Runtime=api;
})(typeof globalThis!=='undefined'?globalThis:this);
