'use strict';
const root=document.getElementById('app'), L=CH1Learn, M=CH1LearningModel;
const el=(t,c,s)=>{const x=document.createElement(t);if(c)x.className=c;if(s!==undefined)x.textContent=s;return x};
const add=(p,...c)=>{p.append(...c);return p};
const btn=(t,f,c='')=>{const b=el('button',c,t);b.type='button';b.onclick=f;return b};
const link=(t,url)=>{const a=el('a','button',t);a.href=url;return a};
const fmt=x=>x==null?'—':Number(x).toLocaleString('vi-VN',{maximumFractionDigits:2});
const day=s=>s?String(s).slice(0,10).split('-').reverse().join('/'):'—';
const dateTime=s=>new Date(s).toLocaleString('vi-VN',{timeZone:'Asia/Ho_Chi_Minh'});
let member,week=M.monday(),tasks=[],theory=[],attempts=[],members=[];
let teacherTab='roster', teacherShell=null, studentTab=typeof location!=='undefined'&&new URLSearchParams(location.search).get('view')==='profile'?'profile':'';
let bankRefresh=null, bankSelected=null, activateWork=null, refreshDeletedTask=null;
let lastBankFocus=0;
// Only windows explicitly opened by this authenticated teacher page can ask for a token.
const LOCAL_UPLOAD_ORIGIN='http://127.0.0.1:8765';
let uploadWindow=null,signingOut=false;
function openUpload(mode,bank){
 if(!member?.is_teacher||signingOut)return;
 if(uploadWindow&&!uploadWindow.closed){if(!bank){uploadWindow.focus();return;}if(!confirm('Đóng cổng đăng đề hiện tại để mở đề đã chọn?'))return;uploadWindow.close();}
 uploadWindow=window.open(LOCAL_UPLOAD_ORIGIN+'/'+(bank?'?'+new URLSearchParams({mode,bank}):''),'_blank');
 if(!uploadWindow)error(Error('Trình duyệt chặn cửa sổ đăng đề. Hãy cho phép mở cửa sổ bật lên.'));
}
window.addEventListener('message',async e=>{
 if(e.origin!==LOCAL_UPLOAD_ORIGIN||!uploadWindow||e.source!==uploadWindow||!member?.is_teacher||signingOut)return;
 const d=e.data;if(!d||d.type!=='toan2503-auth-request'||typeof d.nonce!=='string'||!/^[-a-f0-9]{36}$/.test(d.nonce))return;
 const target=e.source;const reply={type:'toan2503-auth-response',nonce:d.nonce};
 try{
  const profile=await L.profile();
  if(!profile?.is_teacher||profile.id!==member.id||signingOut)throw Error('Phiên giáo viên đã hết hạn.');
  const {data:{session},error:authError}=await L.client().auth.getSession();
  if(authError||!session?.access_token||session.user?.id!==profile.id||signingOut||target!==uploadWindow)throw Error('Phiên giáo viên đã hết hạn.');
  reply.token=session.access_token;
 }catch(e){reply.error='Phiên giáo viên không còn hợp lệ. Hãy đăng nhập lại trên website rồi mở cổng từ đó.';}
 if(signingOut||target!==uploadWindow){delete reply.token;reply.error='Phiên giáo viên đã đóng.';}
 target.postMessage(reply,LOCAL_UPLOAD_ORIGIN);
});
window.addEventListener('focus',()=>{if(member?.is_teacher&&teacherTab==='work'&&bankRefresh&&!deletingTask&&(uploadWindow||Date.now()-lastBankFocus>60000)){lastBankFocus=Date.now();bankRefresh(true)}else if(member&&!member.is_teacher)refreshStudentOnFocus()});
function makeTeacherShell(){
 const shell=el('div','teacher-shell studio-shell'), top=el('div','studio-top'), tabs=el('div','teacher-tabs workspace-tiles studio-nav'), theoryPanel=el('section','teacher-panel'), workPanel=el('section','teacher-panel'),bankPanel=el('section','teacher-panel');
 tabs.setAttribute('role','tablist');tabs.setAttribute('aria-label','Quản lý học tập');
 const rosterPanel=el('section','teacher-panel');
 const entries=[['roster','Lớp học',rosterPanel],['theory','Lý thuyết',theoryPanel],['work','Bài tập về nhà',workPanel],['bank','Kho đề',bankPanel]];
 const buttons=entries.map(([key,title,panel])=>{const b=btn(title,()=>activate(key),'teacher-tab');b.id='teacher-tab-'+key;b.setAttribute('role','tab');b.setAttribute('aria-controls','teacher-panel-'+key);panel.id='teacher-panel-'+key;panel.setAttribute('role','tabpanel');panel.setAttribute('aria-labelledby',b.id);tabs.append(b);return b});
 function activate(key){if(teacherTab==='roster'&&key!=='roster'&&rosterPanel.studioCanLeave&&!rosterPanel.studioCanLeave())return;teacherTab=key;const wn=top.querySelector('.learning-week');if(wn)wn.hidden=key!=='theory'&&key!=='work';entries.forEach(([k,_,panel],i)=>{const active=k===key;panel.hidden=!active;buttons[i].setAttribute('aria-selected',String(active));buttons[i].tabIndex=0});if(key==='work'){activateWork?.();if(bankRefresh&&Date.now()-lastBankFocus>1000){lastBankFocus=Date.now();bankRefresh(true)}}if(key==='bank')ToanBank.mount(bankPanel,makeUploadCard,typeset,openUpload);if(key==='theory'||key==='work')typeset();if(key==='roster'&&!rosterPanel.hasChildNodes())ToanClassroom.mount(rosterPanel,()=>members,async()=>{await load();render()});}
 tabs.addEventListener('keydown',e=>{let i=entries.findIndex(([k])=>k===teacherTab);if(e.key==='ArrowLeft')i=(i+entries.length-1)%entries.length;else if(e.key==='ArrowRight')i=(i+1)%entries.length;else if(e.key==='Home')i=0;else if(e.key==='End')i=entries.length-1;else return;e.preventDefault();activate(entries[i][0]);buttons[i].focus()});
 const workContent=el('div');workPanel.append(workContent);const sidebar=add(el('aside','studio-sidebar'),add(el('div','studio-logo'),el('span','studio-mark','∑'),add(el('div'),el('strong','','Math Studio'),el('small','muted','Không gian giáo viên'))),el('p','studio-kicker','QUẢN LÝ GIẢNG DẠY'),tabs);const main=add(el('div','studio-main'),top,rosterPanel,theoryPanel,workPanel,bankPanel);shell.append(sidebar,main);
 return {shell,top,rosterPanel,theoryPanel,workContent,activate};
}
function makeUploadCard(){
 const card=add(el('section','card teacher-upload'),el('h2','','1. Đăng đề thi từ LaTeX'),el('p','muted','Chọn TeX và PNG, biên dịch chất lượng cao, đăng trực tiếp lên Google Drive riêng tư.'));
 const status=el('p','muted','Cài lối mở Windows một lần bằng CAI-MO-DANG-DE-TU-WEB.bat.');
 const open=btn('Mở công cụ đăng đề',openUpload);
 const start=btn('Khởi động công cụ Windows',()=>{status.textContent='Cho phép Windows mở công cụ. Khi cửa sổ Python đã chạy, quay lại đây và bấm Mở công cụ đăng đề.';location.href='toan2503://open'},'secondary');
 card.append(add(el('div','teacher-actions'),open,start),status,el('p','muted','Nếu Python chưa chạy, khởi động công cụ Windows hoặc chạy MO-CONG-DANG-DE.bat trước. Sau đó mở cổng từ trang này để dùng phiên giáo viên hiện tại. Đăng xong, quay lại làm mới kho đề.'));return card;
}
function error(e){const msg=el('p','error',e?.message||String(e));root.prepend(msg)}
async function signout(){if(member?.is_teacher&&teacherTab==='roster'&&teacherShell?.rosterPanel.studioCanLeave&&!teacherShell.rosterPanel.studioCanLeave())return;signingOut=true;try{if(uploadWindow&&!uploadWindow.closed)uploadWindow.close();uploadWindow=null;await L.ok(L.client().auth.signOut());location.reload()}catch(e){signingOut=false;error(e)}}
let mathReady;
function typeset(){
 if(!mathReady){mathReady=new Promise((resolve,reject)=>{
  if(window.MathJax?.startup?.promise){resolve(window.MathJax.startup.promise);return}
  const script=el('script');script.src='https://cdn.jsdelivr.net/npm/mathjax@3.2.2/es5/tex-chtml.js';script.async=true;script.onload=()=>resolve(window.MathJax?.startup?.promise);script.onerror=()=>reject(Error('Không tải được MathJax.'));document.head.append(script);
 }).catch(e=>{console.warn(e);mathReady=null;return null})}
 mathReady.then(()=>window.MathJax?.typesetPromise?.([root])).catch(console.warn);
}
function field(label,type='text',value=''){const i=el(type==='textarea'?'textarea':'input');if(type!=='textarea')i.type=type;i.value=value;i.required=true;return [add(el('label'),el('span','',label),i),i]}
function select(label,values){const s=el('select');for(const [v,t] of values){const o=el('option','',t);o.value=v;s.append(o)}return [add(el('label'),el('span','',label),s),s]}
function login(message=''){
 let form=root.querySelector('#initial-login'),card,email,pw,submit,status;
 if(form){card=form.parentElement;email=form.querySelector('input[type=text]');pw=form.querySelector('input[type=password]');submit=form.querySelector('button[type=submit]');status=form.querySelector('[role=status]');}
 else{root.replaceChildren();card=el('section','card learning-login');form=el('form','learning-form');const [le,e]=field('ID hoặc email đăng nhập');email=e;email.autocomplete='username';const [lp,p]=field('Mật khẩu','password');pw=p;pw.autocomplete='current-password';submit=el('button','','Đăng nhập');submit.type='submit';status=el('p','muted');status.setAttribute('role','status');form.append(le,lp,submit,status);card.append(el('h1','','Đăng nhập'),el('p','muted','Học sinh nhập ID do giáo viên cấp. Giáo viên dùng email hiện tại.'),form);root.append(card)}
 form.dataset.ready='1';submit.disabled=false;status.textContent=message;status.className=message?'error':'muted';
 form.onsubmit=async e=>{e.preventDefault();if(submit.disabled)return;submit.disabled=true;status.className='muted';status.textContent='Đang đăng nhập…';try{await L.ok(L.client().auth.signInWithPassword({email:await ToanIdentity.emailFor(email.value),password:pw.value}));pw.value='';await init()}catch(e){status.textContent=e.message;status.className='error'}finally{submit.disabled=false}};
 card.querySelector('.clear-login-session')?.remove();if(message)card.append(btn('Xóa phiên đăng nhập',signout,'secondary clear-login-session'));
}
async function pages(make){const all=[];for(let offset=0;;offset+=500){const rows=await L.ok(make().range(offset,offset+499));all.push(...rows);if(rows.length<500)return all;}}
async function load(){
 const db=L.client(),teacher=member.is_teacher;
 const started=performance.now();
 const taskQuery=pages(()=>{let q=db.from('ch1_learn_tasks').select('id,class_name,week_start,due_on,title,bank_id,show_review').order('week_start',{ascending:false}).order('id');return teacher?q.eq('week_start',week):q.eq('class_name',member.class_name)});
 const attemptQuery=teacher?taskQuery.then(async ts=>{
  const batches=[];for(let i=0;i<ts.length;i+=30)batches.push(ts.slice(i,i+30).map(t=>t.id));
  const out=[];for(let i=0;i<batches.length;i+=4){const results=await Promise.all(batches.slice(i,i+4).map(ids=>pages(()=>db.from('ch1_learn_attempts').select('task_id,student_id,review,points,max_points,submitted_at').in('task_id',ids).order('task_id').order('student_id'))));out.push(...results.flat())}return out;
 }):pages(()=>db.rpc('ch1_my_attempts').select('task_id,student_id,review,points,max_points,submitted_at').eq('student_id',member.id).order('submitted_at',{ascending:false}).order('task_id'));
 const data=await Promise.all([taskQuery,pages(()=>db.from('ch1_learn_theory').select('*').eq('week_start',week).order('created_at').order('id')),attemptQuery,teacher?pages(()=>db.from('ch1_learn_members').select('*').order('display_name').order('id')):Promise.resolve([])]);
 [tasks,theory,attempts,members]=data;
 console.info('[Toan2503] dashboard data ms',Math.round(performance.now()-started));
}
let changingWeek=false,deletingTask=false;
async function refreshStudentOnFocus(){
 if(changingWeek||signingOut||!member||member.is_teacher)return;
 changingWeek=true;
 const before=JSON.stringify([tasks,theory,attempts]);
 try{await load();if(!signingOut&&before!==JSON.stringify([tasks,theory,attempts]))render()}catch(e){console.warn('Không làm mới được hồ sơ học tập',e)}finally{changingWeek=false}
}
async function removeAssignedTask(t,control,status){
 if(!member?.is_teacher||deletingTask||changingWeek||signingOut)return;
 if(!confirm(`Xóa bài tập “${t.title}” của lớp ${t.class_name}, tuần ${day(t.week_start)}?\n\nTất cả bài nộp, điểm và thống kê liên quan sẽ bị xóa vĩnh viễn. Đề gốc trong ngân hàng và Google Drive vẫn được giữ lại.`))return;
 deletingTask=true;control.disabled=true;status.className='muted';status.textContent='Đang xóa bài tập…';
 const started=performance.now();
 try{await L.ok(L.client().rpc('ch1_learn_delete_task',{p_task:t.id}));console.info('[Toan2503] delete RPC ms',Math.round(performance.now()-started));}
 catch(e){status.className='error';status.textContent='Không xóa được bài tập: '+e.message;control.disabled=false;deletingTask=false;return}
 tasks=tasks.filter(x=>x.id!==t.id);attempts=attempts.filter(x=>x.task_id!==t.id);
 // Invalidate the hidden roster detail; reopening fetches current results.
 if(teacherShell&&teacherTab!=='roster')teacherShell.rosterPanel.replaceChildren();
 try{if(refreshDeletedTask)refreshDeletedTask(t.id);else render();status.textContent='Đã xóa bài tập và điểm liên quan.';status.className='muted'}catch(e){render();error(Error('Đã xóa bài tập. Hãy tải lại trang nếu thống kê chưa cập nhật. '+e.message))}finally{deletingTask=false}
}
async function setWeek(value){if(value===week||changingWeek||deletingTask)return;changingWeek=true;const previous=week;week=value;try{await load();render()}catch(e){week=previous;error(e)}finally{changingWeek=false}}
function heading(){const h=add(el('div'),el('div','eyebrow',member.is_teacher?'Quản lý học tập':'Hồ sơ học tập cá nhân'),el('h1','',`Xin chào, ${member.is_teacher?member.display_name:'học sinh ' + member.display_name}`),el('p','muted',member.is_teacher?'Giao bài theo lớp, theo tuần và chuyên đề.':`Lớp ${member.class_name}`));return add(el('div','learning-top'),h,btn('Đăng xuất',signout,'secondary'))}
function weekNav(){const input=el('input');input.type='date';input.value=week;input.setAttribute('aria-label','Chọn ngày trong tuần');input.onchange=()=>{if(input.value){setWeek(M.monday(new Date(input.value+'T12:00:00+07:00')))}};return add(el('div','learning-week'),btn('‹ Tuần trước',()=>{setWeek(M.plus(week,-7))},'secondary'),input,btn('Tuần sau ›',()=>{setWeek(M.plus(week,7))},'secondary'),btn('Tuần này',()=>{setWeek(M.monday())},'secondary'),el('small','',`${day(week)} – ${day(M.plus(week,6))}`))}
function section(title){return add(el('section','learning-section'),el('h2','',title))}
function metric(title,value,sub){return add(el('div','metric'),el('small','',title),el('strong','',value),el('small','',sub||''))}
function taskRow(t,a){const desc=add(el('div'),el('strong','',t.title),el('p','muted',`Hạn dự kiến: ${day(t.due_on)}${a?' · '+fmt(a.points)+'/'+fmt(a.max_points)+' điểm':''}`));return add(el('div','learning-row'),desc,link(a?(t.show_review?'Xem bài làm':'Xem điểm'):'Làm bài','exam.html?task='+encodeURIComponent(t.id)))}
function chart(s){return ToanProfiles.lineChart(s.sorted.filter(a=>M.grade(a)!==null).slice(-12).map(a=>({...a,ch1_learn_tasks:{title:tasks.find(t=>t.id===a.task_id)?.title||'Bài tập'}})))}
function theoryBody(t){const wrap=el('div','learning-theory',t.body);if(t.drive_file){const b=btn('Tải tài liệu PDF',async()=>{b.disabled=true;try{await ToanDrive.pdf(t.id)}catch(e){error(e)}finally{b.disabled=false}},'secondary');wrap.append(b)}return wrap}
function student(){const theoryPanel=el('section','teacher-panel'),workPanel=el('section','teacher-panel'),profilePanel=el('section','teacher-panel');const tabs=el('div','teacher-tabs workspace-tiles');const entries=[['theory','Lý thuyết trọng tâm',theoryPanel],['work','Bài tập về nhà',workPanel],['profile','Hồ sơ học tập cá nhân',profilePanel]];const activate=key=>{studentTab=key;entries.forEach(([k,_,p],i)=>{p.hidden=k!==key;tabs.children[i].setAttribute('aria-pressed',String(k===key))});const wn=root.querySelector('.learning-week');if(wn)wn.hidden=key!=='theory'&&key!=='work';if(key==='profile'&&!profilePanel.dataset.loaded){profilePanel.dataset.loaded='1';buildProfile();ToanProfiles.student(profilePanel,member,attempts,tasks)}};for(const [key,title] of entries)tabs.append(btn(title,()=>activate(key),'teacher-tab'));root.append(tabs,theoryPanel,workPanel,profilePanel);const stats=M.stats(attempts),current=tasks.filter(t=>t.week_start===week),byId=new Map(attempts.map(a=>[a.task_id,a])),done=current.filter(t=>byId.has(t.id)).length;workPanel.append(add(el('div','learning-grid'),metric('Bài tập trong tuần',`${done}/${current.length}`,'Đã nộp / được giao'),metric('Điểm trung bình',stats.average===null?'—':fmt(stats.average)+'/10','Quy đổi để so sánh'),metric('Điểm gần nhất',stats.latest===null?'—':fmt(stats.latest)+'/10',stats.change===null?'Chưa đủ dữ liệu so sánh':`${stats.change>=0?'+':''}${fmt(stats.change)} so với bài trước`)));
const th=section('Lý thuyết trọng tâm');const ths=theory.filter(t=>t.week_start===week);if(!ths.length)th.append(el('p','card muted','Chưa có lý thuyết cho tuần này.'));for(const t of ths)th.append(add(el('article','card'),el('h3','',t.title),theoryBody(t)));theoryPanel.append(th);
const work=section('Bài tập cần làm trong tuần');const wc=el('div','card');if(!current.length)wc.append(el('p','muted','Chưa có bài tập cho tuần này.'));for(const t of current)wc.append(taskRow(t,byId.get(t.id)));work.append(wc);workPanel.append(work);
function buildProfile(){const history=section('Kết quả và tiến bộ');const ch=add(el('div','card'),el('h3','','Điểm 12 bài gần nhất (thang 10)'));if(stats.scores.length)ch.append(chart(stats));else ch.append(el('p','muted','Chưa có bài làm.'));history.append(ch);const h=el('div','card');h.style.marginTop='12px';for(const a of stats.sorted.slice().reverse()){const t=tasks.find(t=>t.id===a.task_id);h.append(add(el('div','learning-row'),add(el('div'),el('strong','',t?.title||'Bài tập đã nộp'),el('p','muted',`${dateTime(a.submitted_at)} · ${fmt(a.points)}/${fmt(a.max_points)} điểm · ${t?.show_review? a.review.filter(q=>q.correct===false).length+' câu chưa đúng hoàn toàn':'Chưa công bố đáp án'}`)),t?link('Xem lại','exam.html?task='+t.id):el('small','','Bài không còn trong lớp')))}if(!attempts.length)h.append(el('p','muted','Lịch sử điểm sẽ xuất hiện sau khi nộp bài.'));history.append(h);profilePanel.append(history);
const cols=el('div','learning-cols'),weak=add(el('section','card'),el('h2','','Chuyên đề cần củng cố')),tips=add(el('section','card'),el('h2','','Gợi ý cải thiện'),el('p','muted','Chỉ phân tích các bài giáo viên đã công bố đáp án; không gửi dữ liệu học sinh đến AI.'));const list=el('div','topic-list');for(const r of stats.topics){const bar=el('span');bar.style.width=(r.wrong/r.total*100)+'%';list.append(add(el('div'),el('strong','',r.topic),el('small','',` · ${r.wrong}/${r.total} câu chưa đúng hoàn toàn`),add(el('div','topic-bar'),bar)))}if(!stats.topics.length)list.append(el('p','muted','Chưa có dữ liệu chuyên đề.'));weak.append(list);for(const text of M.tips(stats))tips.append(el('p','learning-note',text));cols.append(weak,tips);profilePanel.append(cols);
const mistakes=section('Sổ tay câu sai');const wrong=el('div','card');let count=0;for(const a of stats.sorted.slice().reverse()){const t=tasks.find(t=>t.id===a.task_id);const nums={mc:0,tf:0,short:0};(a.review||[]).forEach((q,i)=>{nums[q.kind]=(nums[q.kind]||0)+1;if(q.correct!==false||!t)return;count++;const part={mc:'I',tf:'II',short:'III'}[q.kind];wrong.append(add(el('div','learning-row'),add(el('div'),el('strong','',`${t.title} · Phần ${part}, câu ${nums[q.kind]}`),el('p','muted',`${q.topic} · ${fmt(q.got)}/${fmt(q.max)} điểm`)),link('Ôn lại','exam.html?task='+t.id+'#q-'+i)))})}if(!count)wrong.append(el('p','muted',attempts.some(a=>!tasks.find(t=>t.id===a.task_id)?.show_review)?'Một số bài chưa công bố đáp án. Chưa thể thống kê đầy đủ.':'Chưa có câu sai cần ôn lại.'));mistakes.append(wrong);profilePanel.append(mistakes)}activate(studentTab)}
function teacher(){const {theoryPanel,workContent}=teacherShell;theoryPanel.replaceChildren();workContent.replaceChildren();const classes=[...new Set(members.filter(m=>!m.is_teacher).map(m=>m.class_name))].sort();const classOpts=classes.map(c=>[c,c]);const theoryCard=add(el('section','card'),el('h2','','Đăng lý thuyết trọng tâm'));const tf=el('form','learning-form');const [lc,cls]=select('Lớp',classOpts),[lt,title]=field('Tiêu đề'),[lb,body]=field('Nội dung (hỗ trợ công thức LaTeX / MathJax)','textarea');const tb=el('button','','Đăng lý thuyết');tb.type='submit';const ts=el('p','muted');tf.append(lc,lt,lb,tb,ts);theoryCard.append(tf);tb.disabled=!classes.length;tf.onsubmit=async e=>{e.preventDefault();tb.disabled=true;try{await L.ok(L.client().from('ch1_learn_theory').insert({class_name:cls.value,week_start:week,title:title.value.trim(),body:body.value.trim()}));await load();render()}catch(e){ts.textContent=e.message;ts.className='error';tb.disabled=false}};
const taskCard=add(el('section','card'),el('h2','','Giao bài tập về nhà'),el('p','muted','Chọn đề trong kho riêng. Đề GitHub cũ đã công khai đáp án nên không thể ẩn đáp án thật sự.'));const af=el('form','learning-form');const [al,ac]=select('Lớp',classOpts),[ll,sl]=select('Đề đã đăng',[['','Đang tải kho đề…']]),[at,an]=field('Tên bài tập'),[dl,due]=field('Hạn hoàn thành (dự kiến)','date',M.plus(week,6));const tagBox=el('div','topic-inputs'),as=el('p','muted'),ab=el('button','','Giao bài cho lớp');ab.type='submit';ab.disabled=true;const timed=el('input');timed.type='checkbox';const [minuteLabel,minutes]=field('Thời gian làm bài (phút)','number','90');minutes.min=1;minutes.max=300;minutes.disabled=true;minuteLabel.hidden=true;timed.onchange=()=>{minuteLabel.hidden=!timed.checked;minutes.disabled=!timed.checked};const reveal=el('input');reveal.type='checkbox';const timedLabel=add(el('label','homework-check'),timed,el('span','','Có đếm thời gian'));const revealLabel=add(el('label','homework-check'),reveal,el('span','','Hiện đáp án chi tiết sau khi nộp'));af.append(al,ll,at,dl,timedLabel,minuteLabel,revealLabel,tagBox,ab,as);taskCard.append(af);theoryCard.append(btn('Mở công cụ đăng PDF lên Drive',openUpload,'secondary'));theoryPanel.append(theoryCard);workContent.append(taskCard);let doc=null,docKey=null,topicInputs=[],assigning=false;const getJSON=async path=>{const u=new URL(path,location.href);u.searchParams.set('_v',Date.now().toString());const r=await fetch(u.href,{cache:'no-store'});if(!r.ok)throw Error('Không đọc được '+path+' (HTTP '+r.status+'). Kiểm tra GitHub Pages.');return r.json()};const safe=CH1Catalog.safe;
const notice=el('div','learning-note');notice.setAttribute('role','status');
let knownBank=null,refreshing=false;
const refreshCatalog=async(quiet=false)=>{if(refreshing||assigning||!af.isConnected)return;refreshing=true;const prior=bankSelected||sl.value;bankSelected=null;refreshButton.disabled=true;ab.disabled=true;try{
 const [bank,legacy]=await Promise.all([pages(()=>L.client().rpc('ch1_bank_list').order('created_at',{ascending:false}).order('id')),getJSON('../catalog.json').then(CH1Catalog.normalize).catch(err=>{console.warn(err);return []})]);if(!af.isConnected)return;
 sl.replaceChildren();const first=el('option','','Chọn đề');first.value='';sl.append(first);
 for(const t of bank||[]){const o=el('option','',`${t.title} · ${t.question_count} câu · ${dateTime(t.created_at)} · ${t.id.slice(0,8)}`);o.value='bank:'+t.id;sl.append(o)}
 for(const t of legacy){const o=el('option','',t.title+' — đề GitHub cũ'+(t.publicAnswers?'':' (chưa công khai đáp án)'));o.value=t.id;o.disabled=!t.publicAnswers;sl.append(o)}
 notice.textContent=`Ngân hàng: ${bank?.length||0} đề · GitHub cũ: ${legacy.length} đề. Tên trùng nhau được phân biệt bằng mã và thời gian đăng.`;
 const fresh=(bank||[]).find(t=>knownBank&&!knownBank.has(t.id));knownBank=new Set((bank||[]).map(t=>t.id));
 sl.value=Array.from(sl.options).some(o=>o.value===prior&&!o.disabled)?prior:(!prior&&fresh?'bank:'+fresh.id:'');
 if(quiet&&doc&&docKey===sl.value){ab.disabled=!classes.length;}else await sl.onchange();as.textContent=sl.value?as.textContent:'Chọn đề để giao bài.';as.className='muted';
 }catch(e){notice.textContent='Không đọc được ngân hàng Supabase: '+e.message+'. Kiểm tra đã chạy upgrade-v1.8.sql.';as.className='error';ab.disabled=true;}finally{refreshButton.disabled=false;refreshing=false;if(bankSelected&&af.isConnected)queueMicrotask(()=>refreshCatalog())}};
const refreshButton=btn('Làm mới kho đề',()=>refreshCatalog(),'secondary');af.insertBefore(refreshButton,at);af.insertBefore(notice,at);bankRefresh=refreshCatalog;
const bankId=v=>v.startsWith('bank:')&&L.idValid(v.slice(5))?v.slice(5):null;
sl.onchange=async()=>{doc=null;docKey=null;topicInputs=[];ab.disabled=true;tagBox.replaceChildren();const slug=sl.value,bid=bankId(slug);if(!bid&&!safe(slug))return;try{const d=bid?(await L.ok(L.client().rpc('ch1_drive_bank_mode',{p_bank:bid}))?await ToanDrive.doc('bank',bid,'review'):await L.ok(L.client().rpc('ch1_bank_get',{p_bank:bid}))):await getJSON('../exams/'+slug+'/exam.json');if(sl.value!==slug)return;if(!d.publicAnswers||!d.questions?.length||d.questions.some(q=>!['mc','tf','short'].includes(q.kind)||q.answer===undefined))throw Error('Chỉ nhận đề có đủ đáp án tự chấm, không có tự luận.');CH1Scoring.normalize(d.scoring);doc=d;docKey=slug;an.value=d.title;reveal.disabled=!bid;reveal.checked=!bid;const savedTopics=bid?await L.ok(L.client().rpc('ch1_bank_topics',{p_bank:bid})):{};if(sl.value!==slug)return;tagBox.append(el('strong','','Gắn chuyên đề từng câu (không bắt buộc)'));const nums={mc:0,tf:0,short:0};for(const q of d.questions){const part={mc:'I',tf:'II',short:'III'}[q.kind];const [lab,input]=field(`Phần ${part} · Câu ${++nums[q.kind]}`);input.required=false;input.maxLength=120;input.placeholder='Ví dụ: Xác suất có điều kiện';input.value=savedTopics[q.id]||'';const snippet=(q.stem||[]).filter(x=>x.type==='text').map(x=>x.text).join(' ').slice(0,150);lab.insertBefore(el('small','',snippet),input);topicInputs.push([q.id,input]);tagBox.append(lab)}as.textContent=`${d.questions.length} câu. Gắn tên chuyên đề thống nhất để phân tích đúng.`;ab.disabled=!classes.length}catch(e){as.textContent=e.message}};
af.onsubmit=async e=>{e.preventDefault();const bid=bankId(sl.value);if(assigning||!doc||docKey!==sl.value||(!bid&&!safe(sl.value)))return;assigning=true;ab.disabled=true;try{const topics=Object.fromEntries(topicInputs.map(([id,input])=>[id,input.value.trim()]));const common={p_class:ac.value,p_week:week,p_due:due.value,p_title:an.value.trim(),p_topics:topics};await L.ok(bid?L.client().rpc('ch1_homework_assign',{...common,p_bank:bid,p_minutes:timed.checked?Number(minutes.value):null,p_show:reveal.checked}):L.client().rpc('ch1_learn_create_task',{...common,p_slug:sl.value,p_exam:{...doc,timed:timed.checked,minutes:timed.checked?Number(minutes.value):null}}));await load();render()}catch(e){as.textContent=e.message;as.className='error';ab.disabled=false}finally{assigning=false}};
const theoryExisting=section('Lý thuyết đã đăng trong tuần'),tc=el('div','card');for(const t of theory.filter(x=>x.week_start===week))tc.append(add(el('div','learning-row'),add(el('div'),el('strong','',t.title),el('p','muted',t.class_name),theoryBody(t))));if(!tc.children.length)tc.append(el('p','muted','Chưa đăng lý thuyết trong tuần.'));theoryExisting.append(tc);theoryPanel.append(theoryExisting);
const existing=section('Bài tập về nhà đã giao trong tuần'),ec=el('div','card'),deleteStatus=el('p','muted');deleteStatus.setAttribute('role','status');existing.append(ec,deleteStatus);workContent.append(existing);
const results=section('Kết quả học sinh'),c=el('div','card');results.append(c);workContent.append(results);
function renderAssignments(){
 ec.replaceChildren();c.replaceChildren();
 const totals=new Map(),submitted=new Map(),taskById=new Map(tasks.map(t=>[t.id,t])),memberById=new Map(members.map(m=>[m.id,m]));
 for(const m of members)if(!m.is_teacher)totals.set(m.class_name,(totals.get(m.class_name)||0)+1);
 for(const a of attempts)submitted.set(a.task_id,(submitted.get(a.task_id)||0)+1);
 for(const t of tasks.filter(x=>x.week_start===week)){
  const remove=btn('Xóa',()=>removeAssignedTask(t,remove,deleteStatus),'secondary danger-text');remove.setAttribute('aria-label',`Xóa bài tập ${t.title} · ${t.class_name} · ${t.id}`);
  const detail=el('details','attempt-detail');detail.append(add(el('summary'),el('strong','',t.title),el('span','muted',`${t.class_name} · ${submitted.get(t.id)||0}/${totals.get(t.class_name)||0} đã nộp · Hạn ${day(t.due_on)}`)));const show=el('input');show.type='checkbox';show.checked=t.show_review;show.disabled=!t.bank_id;const status=el('p','muted',!t.bank_id?'Đề GitHub cũ đã công khai đáp án.':'');show.onchange=async()=>{show.disabled=true;try{await L.ok(L.client().rpc('ch1_homework_review',{p_task:t.id,p_show:show.checked}));t.show_review=show.checked;status.textContent='Đã lưu quyền xem đáp án.'}catch(e){show.checked=t.show_review;status.textContent=e.message}finally{show.disabled=false}};const rows=el('div');for(const a of attempts.filter(x=>x.task_id===t.id)){const m=memberById.get(a.student_id);rows.append(add(el('div','learning-row'),el('span','',`${m?.display_name||'Học sinh'} · ${fmt(a.points)}/${fmt(a.max_points)} điểm`),link('Xem bài làm','exam.html?task='+t.id+'&student='+a.student_id)))}detail.append(add(el('label','homework-check'),show,el('span','','Hiện đáp án chi tiết')),status,rows,remove);ec.append(detail);
 }
 if(!ec.children.length)ec.append(el('p','muted','Chưa giao bài tập trong tuần.'));
 const table=el('table','learning-table'),tr=el('tr');for(const t of ['Học sinh','Lớp','Bài tập','Điểm','Câu chưa đúng'])tr.append(el('th','',t));table.append(add(el('thead'),tr));const tbody=el('tbody');
 for(const a of attempts){const t=taskById.get(a.task_id);if(!t||t.week_start!==week)continue;const m=memberById.get(a.student_id),row=el('tr');for(const v of [m?.display_name||'Học sinh',m?.class_name||t.class_name,t.title,`${fmt(a.points)}/${fmt(a.max_points)}`,String((a.review||[]).filter(q=>q.correct===false).length)])row.append(el('td','',v));tbody.append(row)}
 table.append(tbody);c.append(add(el('div','learning-table-wrap'),table));if(!tbody.children.length)c.append(el('p','muted','Chưa có bài nộp trong tuần.'));
}
renderAssignments();
const insight=section('Tiến bộ theo từng học sinh'),ic=el('div','card'),[ml,ms]=select('Học sinh',members.filter(x=>!x.is_teacher).map(x=>[x.id,x.display_name+' · '+x.class_name])),out=el('div');
let insightRequest=0,insightRows=null,insightStudent=null,workStarted=false;const removedIds=new Set();
function showInsight(rows){const s=M.stats(rows);out.replaceChildren(el('p','muted',`${s.scores.length} bài · TB ${fmt(s.average)}/10 · ${s.wrong} câu chưa đúng hoàn toàn`));for(const tip of M.tips(s))out.append(el('p','learning-note',tip));if(s.scores.length)out.append(chart(s))}
const refresh=async()=>{const request=++insightRequest;insightRows=null;out.replaceChildren(el('p','muted','Đang tải lịch sử học sinh…'));try{if(!ms.value){out.replaceChildren(el('p','muted','Chưa có học sinh.'));return}const studentId=ms.value;const rows=await pages(()=>L.client().from('ch1_learn_attempts').select('task_id,student_id,review,points,max_points,submitted_at').eq('student_id',studentId).order('submitted_at',{ascending:false}).order('task_id'));if(request!==insightRequest||!out.isConnected)return;insightStudent=studentId;insightRows=rows.filter(a=>!removedIds.has(a.task_id));showInsight(insightRows)}catch(e){if(request===insightRequest)out.replaceChildren(el('p','error',e.message))}};
ms.onchange=refresh;ic.append(add(el('div','learning-form'),ml),out);insight.append(ic);workContent.append(insight);
activateWork=()=>{if(workStarted||!af.isConnected)return;workStarted=true;lastBankFocus=Date.now();refreshCatalog();refresh()};
refreshDeletedTask=id=>{removedIds.add(id);renderAssignments();if(insightRows&&insightStudent===ms.value){insightRows=insightRows.filter(a=>a.task_id!==id);showInsight(insightRows)}};
}
function render(){activateWork=null;refreshDeletedTask=null;bankRefresh=null;if(member.is_teacher){if(!teacherShell||!root.contains(teacherShell.shell)){teacherShell=makeTeacherShell();root.replaceChildren(teacherShell.shell)}teacherShell.top.replaceChildren(heading(),weekNav());teacher();teacherShell.rosterPanel.replaceChildren();teacherShell.activate(teacherTab)}else{teacherShell=null;root.replaceChildren(heading(),weekNav());student()}if(!member.is_teacher||teacherTab!=='roster')typeset()}
async function init(){try{const started=performance.now();member=await L.profile();console.info('[Toan2503] authentication ms',Math.round(performance.now()-started));if(!member){login();return}await load();render()}catch(e){login(e.message)}}
console.info('[Toan2503] startup scripts ready ms',Math.round(performance.now()));
init();
