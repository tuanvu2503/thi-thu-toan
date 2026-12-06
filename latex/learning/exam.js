'use strict';
const root=document.getElementById('app');
const el=(tag,cls,text)=>{const n=document.createElement(tag);if(cls)n.className=cls;if(text!==undefined)n.textContent=text;return n};
const add=(p,...children)=>{p.append(...children);return p};
const button=(txt,fn,cls='')=>{const b=el('button',cls,txt);b.type='button';b.onclick=fn;return b};
const safeId=s=>/^[a-z0-9][a-z0-9-]{0,59}$/.test(s);
const kindNames={mc:'Phần I · Nhiều lựa chọn',tf:'Phần II · Đúng / Sai',short:'Phần III · Trả lời ngắn',essay:'Tự luận · Không tự chấm'};
let assetMap={},assetUrls={},driveMode=false;
async function loadAssets(){if(!task.bank_id||driveMode)return;assetMap=await CH1Learn.ok(CH1Learn.client().rpc('ch1_bank_task_assets',{p_task:id}));for(const [path,b64] of Object.entries(assetMap||{})){if(assetUrls[path])continue;const ext=path.split('.').pop();const mime={svg:'image/svg+xml',png:'image/png',jpg:'image/jpeg',jpeg:'image/jpeg',webp:'image/webp'}[ext];if(!mime||!/^assets\/[a-f0-9]+\.(svg|png|jpe?g|webp)$/.test(path))continue;const bytes=Uint8Array.from(atob(b64),c=>c.charCodeAt(0));assetUrls[path]=URL.createObjectURL(new Blob([bytes],{type:mime}));}}
let exam,base,id,state,rules,ticker,nav=[],progress,progressLabel,clock,result,questionsArea,member,task,serverAttempt=null,saving=false,syncError="";
function error(e){root.replaceChildren(el('h1','', 'Không thể mở đề'),el('p','error',String(e)),button('Về hồ sơ học tập',()=>location.href='index.html?view=profile','secondary'))}
async function get(url){const r=await fetch(url,{cache:'no-store'});if(!r.ok)throw Error('Không tải được '+url);return r.json()}
function typeset(node){const run=()=>{const mj=window.MathJax;if(mj?.startup?.promise)mj.startup.promise.then(()=>mj.typesetPromise([node])).then(()=>CH1Runtime.markMathOverflow(node)).catch(console.warn);else mj?.typesetPromise?.([node]).then(()=>CH1Runtime.markMathOverflow(node)).catch(console.warn)};if(document.readyState==='complete'||window.MathJax?.startup)run();else window.addEventListener('load',run,{once:true})}
function content(nodes){const wrap=el('div','content');for(const n of nodes||[]){if(n.type==='text')wrap.append(document.createTextNode(n.text));else if(n.type==='image'&&/^assets\/[a-f0-9]+\.(svg|png|jpe?g|webp)$/.test(n.src)){const img=el('img');if(!driveMode)img.src=task?.bank_id?(assetUrls[n.src]||''):base+n.src;img.alt=n.alt||'Hình vẽ';img.loading='lazy';img.onerror=()=>img.replaceWith(el('p','error','Không tải được hình vẽ.'));wrap.append(img);if(driveMode)ToanDrive.image(img,'task',id,n.src)}else if(n.type==='row'){wrap.append(add(el('div','immini'),content(n.left),content(n.right)))}}return wrap}
function fresh(){return CH1Runtime.fresh(exam)}
function key(){return 'ch1-learning-v15:'+member.id+':'+id}
function save(){try{localStorage.setItem(key(),JSON.stringify(state))}catch(e){console.warn(e)}}
function answered(q){const a=state.answers[q.id];if(q.kind==='tf')return Array.isArray(a)&&a.length===4&&a.every(v=>typeof v==='boolean');return a!==undefined&&a!==null&&String(a).trim()!==''}
function update(){let n=0;exam.questions.forEach((q,i)=>{const ok=answered(q);nav[i]?.classList.toggle('done',ok);if(state.submitted&&serverAttempt&&nav[i]){const status=CH1Runtime.reviewStatus(q,state.answers[q.id],true);nav[i].classList.add('review-nav-'+status);nav[i].setAttribute('aria-label',nav[i].getAttribute('aria-label')+' — '+CH1Runtime.statusText[status]);}if(ok)n++});progress.style.width=(n/exam.questions.length*100)+'%';progressLabel.textContent=`Đã trả lời ${n}/${exam.questions.length} câu`}
function setAnswer(q,v){if(state.submitted)return;if(CH1Runtime.expired(exam,state)){finish(true);return;}state.answers[q.id]=v;save();update()}
const fmt=x=>CH1Scoring.points(x).toLocaleString('vi-VN',{minimumFractionDigits:0,maximumFractionDigits:4});
function score(q){return serverAttempt?[Math.round(Number(q.got)*10000),Math.round(Number(q.max)*10000)]:[0,CH1Scoring.max(q,rules)]}
function renderTF(q,i,a){
  const table=el('table','tf-table');table.setAttribute('aria-label','Các phát biểu đúng hoặc sai');
  const head=el('thead');const header=el('tr');
  ['Phát biểu','Đúng','Sai'].forEach((name,j)=>{const th=el('th',j?'tf-col':'',name);th.scope='col';header.append(th)});head.append(header);table.append(head);
  const body=el('tbody');
  q.options.forEach((o,j)=>{const tr=el('tr');const letter=String.fromCharCode(97+j)+')';const statement=el('th','tf-statement');statement.scope='row';statement.append(add(el('div','tf-statement-inner'),el('strong','tf-letter',letter),content(o)));tr.append(statement);
  [true,false].forEach(v=>{const td=el('td','tf-select');const label=el('label','tf-hit');const input=el('input');input.type='radio';input.name=`q${i}-${j}`;input.setAttribute('aria-label',`Ý ${letter} ${v?'Đúng':'Sai'}`);input.checked=a?.[j]===v;input.disabled=state.submitted;input.onchange=()=>{const next=Array.from({length:4},(_,k)=>state.answers[q.id]?.[k]??null);next[j]=v;setAnswer(q,next)};label.append(input);td.append(label);tr.append(td)});body.append(tr)});table.append(body);return table;
}
function renderShort(q,i,a){
 const group=el('div','short-answer');group.setAttribute('role','group');group.setAttribute('aria-label','Đáp án trả lời ngắn, tối đa bốn ký tự');
 const grid=el('div','short-cells');const inputs=[];const values=CH1Runtime.cells(a);
 const commit=()=>{const text=inputs.map(input=>input.value).join('');setAnswer(q,text)};
 const focus=j=>{if(j>=0&&j<4){inputs[j].focus();inputs[j].select()}};
 function distribute(start,text){const chars=CH1Runtime.chars(text);if(!chars.length)return;for(let j=start;j<Math.min(4,start+chars.length);j++)inputs[j].value=chars[j-start];commit();const next=start+chars.length;if(next>=4){inputs[3].focus();inputs[3].setSelectionRange(inputs[3].value.length,inputs[3].value.length)}else focus(next)}
 for(let j=0;j<4;j++){
  const input=el('input','short-cell');input.type='text';input.placeholder=' ';input.autocomplete='off';input.autocapitalize='off';input.spellcheck=false;input.setAttribute('aria-label',`Ký tự ${j+1} của đáp án`);input.value=values[j];input.disabled=state.submitted;
  input.addEventListener('focus',()=>input.select());
  input.addEventListener('input',e=>{if(e.isComposing)return;const text=input.value;input.value='';if(text.trim())distribute(j,text);else commit()});
  input.addEventListener('compositionend',()=>{if(input.value){const text=input.value;input.value='';distribute(j,text)}});
  input.addEventListener('paste',e=>{e.preventDefault();const text=e.clipboardData.getData('text');const chars=CH1Runtime.chars(text);if(chars.length){if(j===0||chars.length>=4){inputs.forEach(x=>x.value='');distribute(0,text)}else distribute(j,text)}});
  input.addEventListener('keydown',e=>{if(e.key==='ArrowLeft'&&j>0){e.preventDefault();focus(j-1)}else if(e.key==='ArrowRight'&&j<3){e.preventDefault();focus(j+1)}else if(e.key==='Backspace'){e.preventDefault();if(input.value){input.value='';commit()}else if(j>0){inputs[j-1].value='';commit();focus(j-1)}}else if(e.key==='Delete'){e.preventDefault();input.value='';commit()}});
  inputs.push(input);grid.append(input);
 }
 group.append(el('strong','short-label','Đáp án:'),grid);if(Array.from(String(a??'')).length>4)group.append(el('small','short-legacy','Bài làm cũ có hơn 4 ký tự; giữ nguyên đáp án đã lưu nếu không chỉnh sửa.'));return group;
}
function renderQuestion(q,i,number){const card=el('article','question');card.id='q-'+i;card.append(add(el('div','qhead'),el('strong','',`Câu ${number}`),el('span','tag',kindNames[q.kind])),content(q.stem));const a=state.answers[q.id],opts=el('div','options');if(q.kind==='mc'){q.options.forEach((o,j)=>{const input=el('input');input.type='radio';input.name='q'+i;input.checked=a===j;input.disabled=state.submitted;input.onchange=()=>setAnswer(q,j);opts.append(add(el('label','option'),input,el('strong','',String.fromCharCode(65+j)+'.'),content(o)))})}else if(q.kind==='tf'){opts.append(renderTF(q,i,a))}else if(q.kind==='short'){opts.append(renderShort(q,i,a))}else{const input=el('textarea');input.placeholder='Nhập bài làm tự luận (không tự chấm)';input.value=a??'';input.disabled=state.submitted;input.oninput=()=>setAnswer(q,input.value);opts.append(input)}card.append(opts);if(state.submitted&&serverAttempt){const [got,max]=score(q);const feedback=el('div','feedback');const status=CH1Runtime.reviewStatus(q,a,true);feedback.append(el('strong','review-points',q.kind==='essay'?'Tự đối chiếu lời giải':`${fmt(got)}/${fmt(max)} điểm`));feedback.append(el('p','muted',q.topic||'Chưa phân loại'));if(q.kind==='tf'&&Number.isInteger(q.correctItems))feedback.append(el('p','',`Đúng ${q.correctItems}/4 ý`));if(q.solution?.length)feedback.append(el('h3','review-solution-title','Lời giải chi tiết'),content(q.solution));CH1Runtime.reviewQuestion(card,q,a,feedback,status);card.append(feedback)}return card}
function acceptResult(a){
 if(!a||!Array.isArray(a.review)||a.points==null||a.max_points==null||!Number.isFinite(Number(a.points))||!Number.isFinite(Number(a.max_points)))throw Error('Không nhận được kết quả từ máy chủ.');
 serverAttempt=a;state.answers=a.answers||{};state.submitted=true;
 const originals=new Map(exam.questions.map(q=>[q.id,q]));
 exam={...exam,questions:driveMode?a.review.map(q=>({...originals.get(q.id),...q})):a.review,publicAnswers:true};
 try{localStorage.removeItem(key())}catch{}
}
async function loadReview(a){
 if(driveMode){try{const doc=await ToanDrive.doc('task',id,'review');const by=new Map(doc.questions.map(q=>[q.id,q]));const questions=a.review.map(q=>{const original=by.get(q.id);if(!original||original.kind!==q.kind)throw Error('Phiên bản lời giải không khớp.');return {...original,...q}});exam={...exam,questions};}catch(e){syncError='Đã lưu điểm. Không tải được lời giải Drive; tải lại trang để thử lại.';}}
 try{await loadAssets()}catch(e){syncError='Đã nộp bài; chưa tải được hình lời giải. Tải lại trang để thử lại.'}
}
const scoreText=x=>Number(x).toLocaleString('vi-VN',{maximumFractionDigits:4});
function showScoreDialog(a){
 const dialog=el('dialog','score-popup');dialog.setAttribute('aria-labelledby','score-popup-title');
 const title=el('h2','','Đã nộp bài thành công');title.id='score-popup-title';
 const points=add(el('div','score-popup-points'),el('strong','',scoreText(a.points)),el('span','',' / '+scoreText(a.max_points)+' điểm'));
 const good=a.review.filter(q=>q.correct===true).length;const wrong=a.review.filter(q=>q.correct===false).length;
 const stats=add(el('div','score-popup-stats'),add(el('div'),el('strong','',String(good)),el('small','','Câu đúng hoàn toàn')),add(el('div'),el('strong','',String(wrong)),el('small','','Câu chưa đúng hoàn toàn')));
 const parts=el('div','score-popup-parts');for(const [kind,label] of [['mc','Phần I'],['tf','Phần II'],['short','Phần III']]){const rows=a.review.filter(q=>q.kind===kind);if(!rows.length)continue;const sum=k=>rows.reduce((n,q)=>n+Math.round(Number(q[k])*10000),0)/10000;parts.append(add(el('div'),el('span','',label),el('strong','',scoreText(sum('got'))+' / '+scoreText(sum('max'))+' điểm')))}
 const close=button('Xem đáp án và lời giải',()=>dialog.close());close.autofocus=true;
 const home=button('Về hồ sơ học tập',()=>location.href='index.html?view=profile','secondary');
 dialog.append(title,el('p','muted',state.autoSubmitted?'Hết giờ — bài đã được tự động nộp.':'Điểm đã được lưu vào hồ sơ học tập.'),points,stats,parts,add(el('div','score-popup-actions'),close,home));
 dialog.addEventListener('close',()=>{dialog.remove();root.querySelector('.result')?.scrollIntoView({block:'start'});});document.body.append(dialog);dialog.showModal();
}
async function send(){
 if(saving||serverAttempt)return;saving=true;syncError='';renderExam();
 try{acceptResult(await CH1Learn.submit(id,state.answers));}catch(e){syncError=e.message||String(e);save();saving=false;renderExam();return;}
 // Score is confirmed and persisted before waiting for Drive review or images.
 saving=false;syncError='Đang tải lời giải…';renderExam();showScoreDialog(serverAttempt);
 syncError='';await loadReview(serverAttempt);renderExam();
}
function finish(force=false){if(state.submitted)return;force=force||CH1Runtime.expired(exam,state);if(!force&&!confirm('Nộp bài? Mỗi bài tập chỉ lưu một lượt nộp.'))return;state.submitted=true;state.autoSubmitted=force;save();clearInterval(ticker);send()}
function tick(){if(!CH1Runtime.timed(exam)||state.submitted||!clock)return;const seconds=CH1Runtime.remaining(state);clock.textContent=CH1Runtime.clockText(seconds);clock.classList.toggle('urgent',seconds<=300);if(CH1Runtime.expired(exam,state))finish(true)}
function renderExam(){clearInterval(ticker);root.replaceChildren();const heading=add(el('div'),el('div','eyebrow','Bài tập tuần'),el('h1','',exam.title),el('p','muted','Điểm được chấm và lưu trên Supabase · Bài luyện tập, không phải thi bảo mật'));clock=null;root.append(add(el('div','examtop'),heading));if(CH1Runtime.timed(exam)&&!state.submitted){clock=el('span','timer');const timerBar=add(el('div','timer-bar'),el('span','','Thời gian còn lại'),clock);timerBar.setAttribute('role','timer');timerBar.setAttribute('aria-live','off');root.append(timerBar)}if(state.submitted){const box=el('div','result');if(serverAttempt){box.append(el('h2','',`Kết quả: ${Number(serverAttempt.points).toLocaleString('vi-VN')} / ${Number(serverAttempt.max_points).toLocaleString('vi-VN')} điểm`),el('p','muted',`${state.autoSubmitted?'Hết giờ — đã tự nộp bài. ':''}Đã lưu kết quả vào hồ sơ học tập. ${serverAttempt.review.filter(q=>q.correct===false).length} câu chưa đúng hoàn toàn. ${syncError}`),button('Về hồ sơ học tập',()=>location.href='index.html?view=profile','secondary'))}else{box.append(el('h2','',saving?'Đang chấm và lưu bài…':'Bài đã khóa, chưa lưu được kết quả'),el('p','muted',syncError||'Không đóng trang khi đang gửi bài.'));if(!saving)box.append(button('Thử gửi lại',send))}root.append(box)}questionsArea=el('div');nav=[];const navSections=el('div','navsections');for(const {kind,items} of CH1Scoring.groups(exam.questions)){const partMax=items.reduce((sum,{q})=>sum+CH1Scoring.max(q,rules),0);questionsArea.append(el('h2','section-title',`${kindNames[kind]} · ${items.length} câu${kind==='essay'?'':` · ${fmt(partMax)} điểm`}`));const grid=el('div','navgrid');items.forEach(({q,i},j)=>{questionsArea.append(renderQuestion(q,i,j+1));const b=button(String(j+1),()=>document.getElementById('q-'+i).scrollIntoView({behavior:'smooth',block:'start'}));b.setAttribute('aria-label',`${kindNames[kind]}, câu ${j+1}`);nav[i]=b;grid.append(b)});navSections.append(add(el('div','navsection'),el('div','navtitle',kindNames[kind].split(' · ')[0]),grid))}progress=el('div');progressLabel=el('p','muted');const sidebar=add(el('aside','sidebar'),el('strong','','Tiến độ làm bài'),progressLabel,add(el('div','progress'),progress),navSections);if(!state.submitted)sidebar.append(button('Nộp bài',()=>finish()));else if(serverAttempt)sidebar.append(add(el('div','review-legend'),el('span','review-chip review-chip-correct','✓ Đúng'),el('span','review-chip review-chip-incorrect','✕ Chưa đúng')));root.append(el('p','math-scroll-note','Công thức dài: cuộn ngang ngay trên công thức để xem phần còn lại.'),add(el('div','layout'),questionsArea,sidebar));update();typeset(root);tick();if(!state.submitted&&CH1Runtime.timed(exam))ticker=setInterval(tick,250)}
(async()=>{try{member=await CH1Learn.profile();if(!member||member.is_teacher)throw Error('Cần đăng nhập bằng tài khoản học sinh đã được cấp quyền.');id=new URLSearchParams(location.search).get('task');task=await CH1Learn.task(id);if(!safeId(task.exam_slug))throw Error('Mã đề không hợp lệ.');base='../exams/'+task.exam_slug+'/';exam=task.exam;driveMode=!!(task.bank_id&&await CH1Learn.ok(CH1Learn.client().rpc('ch1_drive_task_mode',{p_task:id})));if(driveMode){const d=await ToanDrive.doc('task',id,'questions');if(!Array.isArray(d.questions)||d.questions.length!==exam.questions.length||d.questions.some((q,i)=>q.id!==exam.questions[i].id||q.kind!==exam.questions[i].kind||'answer' in q||'solution' in q))throw Error('Phiên bản đề Drive không khớp.');exam={...exam,questions:d.questions};}if(exam.schema!==1||!Array.isArray(exam.questions)||!exam.questions.length)throw Error('Định dạng bài tập không hợp lệ.');rules=CH1Scoring.normalize(exam.scoring);const prior=await CH1Learn.attempt(id,member.id);if(prior){state=fresh();acceptResult(prior);await loadReview(prior);renderExam();if(/^#q-\d+$/.test(location.hash))document.querySelector(location.hash)?.scrollIntoView();return}await loadAssets();try{state=JSON.parse(localStorage.getItem(key()))}catch{}state=CH1Runtime.restore(exam,state);save();if(state.submitted){send()}else renderExam()}catch(e){error(e)}})();

document.addEventListener('visibilitychange',()=>{if(!document.hidden&&exam&&state)tick()});window.addEventListener('pageshow',()=>{if(exam&&state)tick()});
