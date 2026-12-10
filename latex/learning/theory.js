(function(){'use strict';
const C=TheoryCore,L=CH1Learn,root=document.getElementById('app'),params=new URLSearchParams(location.search),T=C.PREFIX;
const e=(tag,text,cls)=>{const n=document.createElement(tag);if(text!==undefined)n.textContent=text;if(cls)n.className=cls;return n};
const add=(p,...children)=>{p.append(...children);return p};
const row=(...children)=>add(e('div',undefined,'th-row'),...children);
const card=(...children)=>add(e('section',undefined,'card'),...children);
const button=(text,fn,cls='secondary')=>{const b=e('button',text,cls);b.type='button';b.onclick=fn;return b};
const a=(text,href,external=false)=>{const l=e('a',text,'button secondary');l.href=href;if(external){l.target='_blank';l.rel='noopener noreferrer'}return l};
const status=()=>{const n=e('p','','th-status');n.setAttribute('role','status');return n};
function report(n,message,bad=false){n.textContent=message;n.classList.toggle('th-error',bad)}
const field=(label,type='text',value='',max=200)=>{const i=e(type==='textarea'?'textarea':'input');if(type!=='textarea')i.type=type;i.value=value;i.maxLength=max;return [add(e('label',undefined,'th-field'),e('span',label),i),i]};
function select(label,options,value=''){const s=e('select');for(const [v,name] of options){const o=e('option',name);o.value=v;s.append(o)}s.value=String(value);return [add(e('label',undefined,'th-field'),e('span',label),s),s]}
const url=(id,version)=>'theory.html?'+new URLSearchParams({lesson:id,...(version?{version}: {})});
let member,owner=false,db,lessons=[],versions=[],progress=new Set(),classes=[],settings='',disposed=false,tools,activeReader=null,blobUrl=null;
let theoryUploadWindow=null;
const LOCAL_THEORY_ORIGIN='http://127.0.0.1:8765';
function openTheoryUpload(l){if(!owner)return;const next=LOCAL_THEORY_ORIGIN+'/?'+new URLSearchParams({mode:'theory',lesson:l.id});if(theoryUploadWindow&&!theoryUploadWindow.closed){if(!confirm('Mở lại cổng LaTeX cho bài này? Bản biên dịch chưa tải có thể mất.'))return;theoryUploadWindow.close()}theoryUploadWindow=window.open(next,'_blank');if(!theoryUploadWindow)alert('Hãy cho phép cửa sổ bật lên.');}
window.addEventListener('message',async ev=>{if(ev.origin!==LOCAL_THEORY_ORIGIN||ev.source!==theoryUploadWindow||!owner||disposed||ev.data?.type!=='toan2503-auth-request'||!/^[-a-f0-9]{36}$/.test(ev.data.nonce||''))return;const target=ev.source,reply={type:'toan2503-auth-response',nonce:ev.data.nonce};try{const p=await L.profile(),{data:{session},error}=await L.client().auth.getSession();if(error||!p?.is_teacher||p.is_assistant||p.id!==member.id||session?.user?.id!==p.id||!session.access_token||target!==theoryUploadWindow||disposed)throw Error('Phiên hết hạn');reply.token=session.access_token}catch(err){reply.error='Hãy đăng nhập lại bằng tài khoản giáo viên.'}if(target===theoryUploadWindow&&!disposed)target.postMessage(reply,LOCAL_THEORY_ORIGIN)});
const defaultTopics='Toán 10 – Hàm số; Hệ thức lượng; Vectơ; Tổ hợp; Xác suất.\nToán 11 – Lượng giác; Dãy số; Giới hạn; Đạo hàm; Hình học không gian.\nToán 12 – Ứng dụng đạo hàm; Vectơ và hệ tọa độ trong không gian; Mẫu số liệu ghép nhóm; Nguyên hàm và tích phân; Phương pháp tọa độ trong không gian; Xác suất có điều kiện.';
function date(s){return new Date(s).toLocaleString('vi-VN',{timeZone:'Asia/Ho_Chi_Minh'})}
async function pages(make){const out=[];for(let from=0;;from+=200){const d=await L.ok(make().range(from,from+199));out.push(...d);if(d.length<200)return out}}
const rpc=(name,args)=>L.ok(db.rpc(T+name,args));
async function refresh(){const [ls,vs,pr]=await Promise.all([pages(()=>db.from(T+'lessons').select('*').order('grade').order('chapter').order('id')),pages(()=>db.from(T+'versions').select('*').order('lesson_id').order('revision')),owner?Promise.resolve([]):pages(()=>db.from(T+'progress').select('version_id').order('version_id'))]);lessons=ls;versions=vs;progress=new Set(pr.map(x=>x.version_id))}
function labelFor(l){const v=versions.find(v=>v.id===l.published_version);return !l.visible?(v?'Đang ẩn':'Bản nháp'):v?`${v.format.toUpperCase()} · v${v.revision}`:'Chưa công bố'}
function shell(title,subtitle){root.replaceChildren(add(e('div',undefined,'th-section'),e('h1',title),e('p',subtitle,'th-note')))}
function fatal(err){if(disposed)return;root.replaceChildren(card(e('h1','Không mở được thư viện'),e('p',err.message||String(err),'th-error'),e('p','Kiểm tra đăng nhập, kết nối mạng và đã chạy upgrade-v1.17.0.sql. Bài tập hiện tại không bị ảnh hưởng.','th-note'),row(a('Về không gian học tập','index.html?view=theory'),button('Tải lại',()=>location.reload()))))}
async function action(b,n,fn){if(b.disabled)return;b.disabled=true;report(n,'Đang xử lý…');try{await fn()}catch(err){report(n,err.message||String(err),true)}finally{if(b.isConnected&&!b.dataset.finished)b.disabled=false}}
function topicDatalist(){const list=e('datalist');list.id='th-topics';for(const value of C.topics(settings)){const o=e('option');o.value=value;list.append(o)}return list}
function settingsPanel(){const n=status(),[lab,ta]=field('Mỗi chuyên đề cách nhau bằng dấu chấm phẩy hoặc xuống dòng','textarea',settings,20000);const b=button('Lưu danh mục mặc định',()=>action(b,n,async()=>{await L.ok(db.from(T+'settings').upsert({owner_id:member.id,topics:ta.value},{onConflict:'owner_id'}));settings=ta.value;report(n,'Đã lưu cho tài khoản giáo viên. Dùng cho bài lý thuyết mới.')}),'');const d=e('details');d.append(e('summary','Danh mục chuyên đề mặc định'),lab,row(b,button('Khôi phục gốc',()=>{ta.value=defaultTopics;report(n,'Nhấn Lưu để áp dụng.')})),n);return card(d)}
function library(){shell('Thư viện bài lý thuyết',owner?'Quản lý nội dung, lớp học và phiên bản. Mỗi bài chỉ công bố một phiên bản.':`Lớp ${member.class_name} · Các bài được giáo viên công bố.`);const nav=row(a('← Về Learning','index.html?view=theory'));if(owner)nav.append(button('+ Tạo bài lý thuyết',()=>editLesson(null),''),a('Thư mục nguồn LaTeX',C.latexSourceFolderUrl(),true));root.append(card(nav));if(owner)root.append(settingsPanel());const [gl,grade]=select('Khối lớp',[['','Tất cả'],['10','Toán 10'],['11','Toán 11'],['12','Toán 12']]);const [cl,chapter]=select('Chương',[['','Tất cả chương']]);const [sl,search]=field('Tìm bài hoặc chuyên đề','search');const grid=add(e('div',undefined,'th-grid'),gl,cl,sl);let cf=null;if(owner){const [label,s]=select('Lớp',[['','Tất cả'],...classes.map(x=>[x,x])]);cf=s;grid.append(label)}const list=e('div'),n=e('p','','th-note');root.append(card(grid,n,list));function updateChapters(){const before=chapter.value;chapter.replaceChildren();for(const x of ['',...new Set(lessons.filter(l=>!grade.value||String(l.grade)===grade.value).map(l=>l.chapter))]){const o=e('option',x||'Tất cả chương');o.value=x;chapter.append(o)}if([...chapter.options].some(o=>o.value===before))chapter.value=before}
function draw(){const visible=C.filterLessons(lessons,{grade:grade.value,chapter:chapter.value,search:search.value,className:cf?.value||''});n.textContent=`${visible.length}/${lessons.length} bài`;list.replaceChildren();for(const l of visible){const d=add(e('div'),e('h3',l.title),e('p',`Toán ${l.grade} · ${l.chapter}${l.topic?' · '+l.topic:''}`,'th-note'),e('span',owner?labelFor(l):progress.has(l.published_version)?'Đã học phiên bản này':'Chưa đánh dấu đã học','th-pill'));if(owner)d.append(e('p',l.classes.join(', '),'th-note'));list.append(add(e('div',undefined,'th-list-item'),d,a(owner?'Quản lý':'Mở bài',url(l.id))))}if(!visible.length)list.append(e('p','Chưa có bài lý thuyết phù hợp.','th-note'))}grade.onchange=()=>{updateChapters();draw()};chapter.onchange=draw;search.oninput=draw;if(cf)cf.onchange=draw;updateChapters();draw()}
function editLesson(l){shell(l?'Sửa thông tin bài':'Tạo bài lý thuyết',l?'Thay đổi thông tin và lớp sẽ áp dụng ngay cho bài đang công bố.':'Tạo bản nháp trước, sau đó thêm PDF hoặc LaTeX và công bố.');const [tl,title]=field('Tiêu đề','text',l?.title||'',200);title.required=true;const [gl,grade]=select('Khối lớp',[['10','Toán 10'],['11','Toán 11'],['12','Toán 12']],l?.grade||12);const [cl,chapter]=field('Chương','text',l?.chapter||'',160);chapter.required=true;const [pl,topic]=field('Chuyên đề','text',l?.topic||'',160);topic.setAttribute('list','th-topics');const [dl,desc]=field('Mô tả (không bắt buộc)','textarea',l?.description||'',3000);const boxes=add(e('div',undefined,'th-classes'));const checks=[];for(const name of [...new Set([...classes,...(l?.classes||[])])]){const i=e('input');i.type='checkbox';i.value=name;i.checked=l?.classes.includes(name)||false;i.disabled=!classes.includes(name);checks.push(i);boxes.append(add(e('label'),i,e('span',name+(i.disabled?' (không còn học sinh)':''))))}const n=status(),form=e('form',undefined,'th-form'),save=e('button',l?'Lưu thông tin':'Tạo bài nháp');save.type='submit';form.append(tl,add(e('div',undefined,'th-grid'),gl,cl,pl),topicDatalist(),dl,add(e('fieldset'),e('legend','Lớp được truy cập'),boxes),row(save,a('Hủy',l?url(l.id):'theory.html')),n);form.onsubmit=ev=>{ev.preventDefault();action(save,n,async()=>{const cs=checks.filter(x=>x.checked&&!x.disabled).map(x=>x.value);if(!cs.length)throw Error('Chọn ít nhất một lớp có học sinh.');const id=await rpc('save_lesson',{p_id:l?.id||null,p_title:title.value.trim(),p_grade:Number(grade.value),p_chapter:chapter.value.trim(),p_topic:topic.value.trim(),p_description:desc.value.trim(),p_classes:cs});location.href=url(id)})};root.append(card(form))}
function versionForm(l){
 const form=e('form',undefined,'th-form'),[kl,kind]=select('Định dạng',[['pdf','PDF'],['latex','LaTeX Web'],['manim','Manim Slides (chưa hỗ trợ)']],'pdf'),[ul,drive]=field('Liên kết file PDF Google Drive','url','',2000),[sl,source]=field('Liên kết file nguồn .tex trên Drive','url','',2000),[nl,note]=field('Ghi chú phiên bản','text','',500),n=status(),save=e('button','Lưu phiên bản nháp');
 const local=button('Mở cổng đăng LaTeX (máy giáo viên)',()=>openTheoryUpload(l)),info=e('p','','th-note'),folder=a('Mở Google Drive','https://drive.google.com/drive/my-drive',true);
 drive.required=true;save.type='submit';
 function update(){const tex=kind.value==='latex',pending=kind.value==='manim';local.hidden=!tex;sl.hidden=!tex;source.required=tex;ul.hidden=pending;drive.required=!pending;save.disabled=pending;ul.firstChild.textContent=tex?'Liên kết bài học lesson.json trên Drive':'Liên kết file PDF Google Drive';folder.hidden=pending;folder.href=tex?C.latexSourceFolderUrl():'https://drive.google.com/drive/my-drive';folder.textContent=tex?'Mở thư mục nguồn LaTeX':'Mở Google Drive';info.textContent=pending?'Manim Slides sẽ được triển khai ở bản sau.':tex?'Chạy MO-CONG-DANG-DE.bat trên máy giáo viên, rồi mở cổng đăng LaTeX để biên dịch và lưu phiên bản nháp. Nếu cần, có thể dán hai liên kết Drive thủ công bên dưới.':'Tải PDF vào thư mục TOAN2503 trên Drive đã chia sẻ riêng tư với Worker. Không bật “Bất kỳ ai có đường liên kết”.'}
 kind.onchange=()=>{drive.value='';source.value='';update()};form.append(kl,info,local,folder,sl,ul,nl,save,n);update();
 form.onsubmit=ev=>{ev.preventDefault();action(save,n,async()=>{const format=kind.value,driveId=C.driveId(drive.value);if(!driveId)throw Error('Dùng đường dẫn file hợp lệ từ drive.google.com.');const vid=crypto.randomUUID();if(format==='latex'){const src=C.driveId(source.value);if(!src||src===driveId)throw Error('Cần hai liên kết khác nhau: source.tex và lesson.json.');await rpc('add_latex',{p_lesson:l.id,p_version:vid,p_drive_id:driveId,p_source_id:src,p_note:note.value.trim()})}else if(format==='pdf'){await rpc('add_pdf',{p_lesson:l.id,p_version:vid,p_drive_id:driveId,p_note:note.value.trim()})}else throw Error('Định dạng chưa hỗ trợ.');location.href=url(l.id,vid)})};
 return card(e('h2','Thêm phiên bản'),e('p','Bản đang công bố không thay đổi cho đến khi thầy xem trước và công bố bản mới.','th-note'),form)
}
async function driveBlob(v){if(!window.ToanDrive)throw Error('Chưa tải được cấu hình đọc Drive.');const r=await ToanDrive.file('theory',v.id,'pdf');const b=await r.blob();await C.checkPDF(b,30*1024*1024);return b.type==='application/pdf'?b:new Blob([b],{type:'application/pdf'})}
function manage(l){shell(l.title,`Toán ${l.grade} · ${l.chapter} · ${labelFor(l)}`);const n=status(),hide=button('Ẩn bài',()=>action(hide,n,async()=>{if(!confirm('Ẩn bài khỏi thư viện học sinh? Lịch sử vẫn được giữ.')){report(n,'Đã hủy.');return}await rpc('hide',{p_lesson:l.id});location.reload()}));const controls=row(a('← Thư viện','theory.html'),button('Sửa thông tin',()=>editLesson(l)),...(l.visible&&l.published_version?[a('Đọc bài đang công bố',url(l.id,l.published_version)),hide]:[]));root.append(card(controls,e('p',`Lớp: ${l.classes.join(', ')}`,'th-note'),e('p',l.description,'th-note'),n));const list=e('div',undefined,'th-version-list');const vs=versions.filter(v=>v.lesson_id===l.id).sort((a,b)=>b.revision-a.revision);for(const v of vs){const active=v.id===l.published_version;const d=add(e('div'),e('strong',`v${v.revision} · ${v.format.toUpperCase()}${active?(l.visible?' · Đang công bố':' · Đang ẩn'):''}`),e('p',`${date(v.created_at)} · ${v.source_kind==='storage_pdf'?'PDF thử nghiệm cũ · cần chạy SQL nâng cấp':v.drive_private?'Google Drive riêng tư':'Google Drive (liên kết cũ)'}`,'th-note'),e('p',v.note,'th-note'));const buttons=row(a('Xem trước / Công bố',url(l.id,v.id)));if(v.source_kind==='latex_drive'&&v.source_drive_id)buttons.append(a('Nguồn .tex',C.driveUrl(v.source_drive_id,false),true));list.append(add(e('div',undefined,'th-list-item'),d,buttons))}if(!vs.length)list.append(e('p','Chưa có phiên bản.','th-note'));root.append(card(e('h2','Lịch sử phiên bản'),list),versionForm(l))}
async function pdfReader(host,v,onReady=()=>{}){const n=status();host.append(n);report(n,'Đang tải tài liệu…');const blob=await (driveBlob(v));if(disposed)return;blobUrl=URL.createObjectURL(blob);const native=a('Mở PDF bằng trình đọc hệ thống',blobUrl,true);const download=a('Tải PDF',blobUrl);download.download='bai-ly-thuyet.pdf';host.append(row(native,download));try{const pdfjs=await import('./vendor/pdfjs-6.5.438/legacy/build/pdf.mjs');if(disposed)return;const base=new URL('./vendor/pdfjs-6.5.438/',location.href);pdfjs.GlobalWorkerOptions.workerSrc=new URL('legacy/build/pdf.worker.mjs',base).href;const task=pdfjs.getDocument({data:new Uint8Array(await blob.arrayBuffer()),cMapUrl:new URL('cmaps/',base).href,cMapPacked:true,standardFontDataUrl:new URL('standard_fonts/',base).href,wasmUrl:new URL('wasm/',base).href,iccUrl:new URL('iccs/',base).href,isEvalSupported:false,disableWorkerRendering:true});activeReader=task;const doc=await task.promise;if(disposed)return;await continuousPDF(host,n,doc,`ms-theory-page:${member.id}:${v.id}`);onReady()}catch(err){report(n,'PDF.js chưa tải được hoặc không tương thích. Dùng nút Mở PDF hoặc Tải PDF. '+err.message,true)}}
// Continuous PDF reader: independent page slots, one render at a time, bounded canvas cache.
async function continuousPDF(host,n,doc,key){
  const first=await doc.getPage(1);
  if(disposed)return;
  const initial=first.getViewport({scale:1});
  const viewer=e('div',undefined,'th-viewer'),bar=e('div',undefined,'th-pdf-bar'),scroll=e('div',undefined,'th-pdf-scroll'),stack=e('div',undefined,'th-pdf-stack');
  scroll.tabIndex=0;scroll.setAttribute('aria-label','Tài liệu PDF, cuộn dọc để đọc');
  scroll.append(stack);viewer.append(bar,scroll);host.append(viewer);
  const slots=[],total=doc.numPages,MAX_CACHED=6,MAX_PIXELS=3000000;
  let scale=1,fit=true,width=0,current=1,stopped=false,frame=0,saveTimer=0,resizeTimer=0,worker=null,renderTask=null,epoch=0,desired=[],saved='';
  const pn=e('input');pn.type='number';pn.min='1';pn.max=String(total);pn.setAttribute('aria-label','Số trang PDF');
  const previous=button('‹',()=>go(current-1)),next=button('›',()=>go(current+1)),minus=button('−',()=>zoom(1/1.2)),plus=button('+',()=>zoom(1.2)),fitButton=button('Vừa trang',()=>relayout(true,scale));
  const zoomText=e('span','100%');bar.append(previous,pn,e('span',`/ ${total}`),next,minus,zoomText,plus,fitButton);pn.onchange=()=>go(Number(pn.value));
  const frag=document.createDocumentFragment();
  for(let i=1;i<=total;i++){
    const node=e('div',undefined,'th-pdf-page'),msg=e('span',`Trang ${i}`,'th-pdf-placeholder');
    node.setAttribute('aria-label',`Trang ${i}`);node.append(msg);frag.append(node);
    slots.push({i,node,msg,w:initial.width,h:initial.height,canvas:null,failed:false});
  }
  stack.append(frag);
  const clamp=(x,a,b)=>Math.max(a,Math.min(b,x));
  function top(s){return stack.offsetTop+s.node.offsetTop}
  function indexAt(y){let lo=0,hi=slots.length-1;while(lo<hi){const m=Math.ceil((lo+hi)/2);if(top(slots[m])<=y)lo=m;else hi=m-1}return lo}
  function anchor(){const s=slots[indexAt(scroll.scrollTop+1)];return {i:s.i,f:clamp((scroll.scrollTop-top(s))/Math.max(1,s.node.offsetHeight),0,1)}}
  function restore(a){const s=slots[clamp(a.i,1,total)-1];scroll.scrollTop=top(s)+a.f*s.node.offsetHeight}
  function size(s){s.node.style.width=Math.max(1,Math.round(s.w*scale))+'px';s.node.style.height=Math.max(1,Math.round(s.h*scale))+'px'}
  function clear(s){if(s.canvas){s.canvas.remove();s.canvas.width=s.canvas.height=0;s.canvas=null}s.msg.hidden=false}
  function invalidate(){epoch++;renderTask?.cancel();for(const s of slots){clear(s);s.failed=false;s.msg.textContent=`Trang ${s.i}`}}
  function save(){clearTimeout(saveTimer);if(stopped)return;const a=anchor(),val=JSON.stringify(a);if(val===saved)return;try{localStorage.setItem(key,String(a.i));localStorage.setItem(key+':scroll',val);saved=val}catch{}}
  function schedule(){if(stopped||frame)return;frame=requestAnimationFrame(()=>{frame=0;update()})}
  function update(){
    if(stopped)return;
    const y=scroll.scrollTop,h=scroll.clientHeight||1,start=indexAt(y),end=indexAt(y+h),center=indexAt(y+h*.4);
    current=y>0&&scroll.scrollHeight-y-h<=2?total:center+1;if(document.activeElement!==pn)pn.value=String(current);previous.disabled=current===1;next.disabled=current===total;
    const visible=[];for(let i=start;i<=end;i++)visible.push(slots[i]);
    visible.sort((a,b)=>Math.abs(a.i-current)-Math.abs(b.i-current));
    const nextSlots=[...visible,...[slots[end+1],slots[start-1]].filter(Boolean)].slice(0,MAX_CACHED);
    desired=nextSlots;
    const set=new Set(desired);for(const s of slots)if(s.canvas&&!set.has(s))clear(s);
    if(worker&&!set.has(worker))renderTask?.cancel();
    if(!worker)void pump();
    const message=`Trang ${current}/${total} · PDF.js · Cuộn liên tục`;if(n.textContent!==message)report(n,message);
    clearTimeout(saveTimer);saveTimer=setTimeout(save,300);
  }
  async function pump(){
    if(stopped||worker)return;
    const s=desired.find(x=>!x.canvas&&!x.failed);if(!s)return;
    worker=s;const token=epoch;let canvas=null,p=null,committed=false;
    try{
      p=await doc.getPage(s.i);if(stopped||token!==epoch||!desired.includes(s))return;
      const raw=p.getViewport({scale:1});
      if(s.w!==raw.width||s.h!==raw.height){const a=anchor();s.w=raw.width;s.h=raw.height;size(s);restore(a)}
      const viewport=p.getViewport({scale});
      const ratio=Math.min(window.devicePixelRatio||1,2,Math.sqrt(MAX_PIXELS/(viewport.width*viewport.height)),4096/viewport.width,4096/viewport.height);
      canvas=e('canvas');canvas.setAttribute('aria-label',`Trang ${s.i}`);canvas.width=Math.max(1,Math.floor(viewport.width*ratio));canvas.height=Math.max(1,Math.floor(viewport.height*ratio));
      const context=canvas.getContext('2d');if(!context)throw Error('Không tạo được Canvas');
      renderTask=p.render({canvas,canvasContext:context,viewport,transform:ratio!==1?[ratio,0,0,ratio,0,0]:null,annotationMode:0});
      await renderTask.promise;
      if(stopped||token!==epoch||!desired.includes(s))return;
      s.canvas=canvas;s.node.append(canvas);s.msg.hidden=true;committed=true;
    }catch(err){if(!stopped&&token===epoch&&err?.name!=='RenderingCancelledException'){s.failed=true;s.msg.textContent=`Không hiển thị được trang ${s.i}. Nhấn để thử lại.`;console.warn('PDF page render',err)}}
    finally{if(canvas&&!committed){canvas.width=canvas.height=0}renderTask=null;worker=null;try{p?.cleanup?.()}catch{}if(!stopped)schedule()}
  }
  function relayout(useFit,newScale,initialAnchor){
    if(stopped)return;
    const a=initialAnchor||anchor(),old=scale;fit=useFit;width=scroll.clientWidth;
    scale=fit?clamp((width-18)/initial.width,.2,3):clamp(newScale,.2,3);
    if(old!==scale||initialAnchor){invalidate();for(const s of slots)size(s);restore(a)}
    zoomText.textContent=Math.round(scale*100)+'%';schedule();
  }
  function go(value){if(!Number.isFinite(value))return;const i=clamp(Math.round(value),1,total);restore({i,f:0});pn.value=String(i);schedule()}
  function zoom(f){relayout(false,scale*f)}
  function onScroll(){schedule()}
  scroll.addEventListener('scroll',onScroll,{passive:true});
  stack.addEventListener('click',ev=>{const s=slots.find(s=>s.node.contains(ev.target));if(s?.failed){s.failed=false;s.msg.textContent=`Trang ${s.i}`;schedule()}});
  let start={i:1,f:0};try{const old=Number.parseInt(localStorage.getItem(key),10);if(Number.isFinite(old))start.i=clamp(old,1,total);const stored=JSON.parse(localStorage.getItem(key+':scroll')||'null');if(stored&&Number.isInteger(stored.i)&&stored.i>=1&&stored.i<=total&&Number.isFinite(stored.f))start={i:stored.i,f:clamp(stored.f,0,1)}}catch{}
  const ob=new ResizeObserver(()=>{if(stopped)return;if(fit&&Math.abs(scroll.clientWidth-width)>1){clearTimeout(resizeTimer);resizeTimer=setTimeout(()=>relayout(true,scale),120)}else schedule()});ob.observe(scroll);
  function close(ev){if(ev.persisted){save();return}save();stopped=true;epoch++;ob.disconnect();scroll.removeEventListener('scroll',onScroll);cancelAnimationFrame(frame);clearTimeout(resizeTimer);clearTimeout(saveTimer);renderTask?.cancel();for(const s of slots)clear(s);window.removeEventListener('pagehide',close)}
  window.addEventListener('pagehide',close);
  relayout(true,1,start);
}

function openTools(l){if(!window.ToanExamTools)return;tools=ToanExamTools.mount({memberId:member.id,taskId:'theory:'+l.id,root});const dock=row(button('Casio',()=>tools.showCalc()),button('Giấy nháp',()=>tools.showScratch('split')));dock.classList.add('ms-tool-dock');document.body.append(dock);window.addEventListener('pagehide',ev=>{if(!ev.persisted){tools?.dispose();dock.remove()}})}
async function read(l,v){shell(l.title,`Toán ${l.grade} · ${l.chapter} · ${v.format.toUpperCase()} v${v.revision}${owner?' · Xem trước':''}`);const n=status();let publishButton=null;const nav=row(a(owner?'← Quản lý bài':'← Thư viện',owner?url(l.id):'theory.html'));if(owner){const published=l.visible&&l.published_version===v.id;const b=button(published?'Đang công bố':'Công bố phiên bản này',()=>action(b,n,async()=>{if(!confirm('Công bố phiên bản này? Học sinh chỉ thấy bản này; đường dẫn và lịch sử giữ nguyên.')){report(n,'Đã hủy.');return}await rpc('publish',{p_lesson:l.id,p_version:v.id,p_expected:l.published_version||null});location.href=url(l.id)}),'');b.disabled=published||v.source_kind==='storage_pdf'||v.drive_private;publishButton=published?null:b;nav.append(b)}else{const done=progress.has(v.id);const b=button(done?'Đã đánh dấu đã học':'Đánh dấu đã học',()=>action(b,n,async()=>{await rpc('complete',{p_version:v.id});progress.add(v.id);b.dataset.finished='1';b.textContent='Đã đánh dấu đã học';report(n,'Đã lưu tiến độ cho phiên bản này.')}),'');if(done)b.disabled=true;nav.append(b)}root.append(card(nav,n,e('p',l.description,'th-note')));const host=card();root.append(host);openTools(l);if(v.source_kind==='storage_pdf'){host.append(e('p','PDF thử nghiệm cũ. Cần chạy SQL nâng cấp trước khi sử dụng.','th-error'));return}if(v.source_kind==='latex_drive'){const msg=status();host.append(msg);report(msg,'Đang tải bài LaTeX…');try{const d=await TheoryLatex.load(v);if(disposed)return;const view=TheoryLatex.render(host,d);window.addEventListener('pagehide',ev=>{if(!ev.persisted)view.dispose()});await TheoryLatex.typeset(view.article);report(msg,'LaTeX Web · Math Studio');if(publishButton)publishButton.disabled=false}catch(err){report(msg,err.message||String(err),true);host.append(button('Thử tải lại',()=>location.reload()))}return}if(v.format!=='pdf'){host.append(e('p','Định dạng này chưa có trình đọc trong v1.17.1.','th-error'));return}if(v.source_kind==='drive_pdf'&&!v.drive_private){const frame=e('iframe');frame.className='th-pdf-frame';frame.title='Trình xem PDF Google Drive';frame.referrerPolicy='no-referrer';frame.src=C.driveUrl(v.drive_id);frame.setAttribute('allowfullscreen','');host.append(e('p','Tài liệu được phục vụ theo quyền chia sẻ Google Drive. Nếu không hiện, mở bằng liên kết dưới đây.','th-note'),a('Mở trên Google Drive',C.driveUrl(v.drive_id,false),true),frame)}else{try{await pdfReader(host,v,()=>{if(publishButton)publishButton.disabled=false})}catch(err){host.append(e('p',err.message,'th-error'),button('Thử tải lại',()=>location.reload()))}}}
window.addEventListener('pagehide',ev=>{if(ev.persisted)return;disposed=true;activeReader?.destroy?.().catch?.(()=>{});if(blobUrl)URL.revokeObjectURL(blobUrl)});
async function init(){try{member=await L.profile();if(!member){root.replaceChildren(card(e('h1','Cần đăng nhập'),a('Đăng nhập','index.html?view=theory')));return}if(member.is_assistant){root.replaceChildren(card(e('h1','Tài khoản trợ giảng không có quyền thư viện'),a('Quay lại','index.html')));return}owner=member.is_teacher&&!member.is_assistant;db=L.client();await refresh();if(owner){const [ms,s]=await Promise.all([pages(()=>db.from('ch1_learn_members').select('class_name,is_teacher,id').eq('is_teacher',false).order('id')),L.ok(db.from(T+'settings').select('topics').eq('owner_id',member.id).maybeSingle())]);classes=[...new Set(ms.map(x=>x.class_name))].sort();settings=s?.topics??defaultTopics}const id=params.get('lesson');if(!id){library();return}const lesson=lessons.find(x=>x.id===id);if(!C.UUID.test(id)||!lesson)throw Error('Bài không tồn tại hoặc bạn không có quyền truy cập.');const version=params.get('version');if(owner&&!version){manage(lesson);return}const v=C.pickVersion(lesson,versions,version,owner);if(!v||(!owner&&!lesson.visible))throw Error('Bài chưa được công bố hoặc phiên bản không hợp lệ.');await read(lesson,v)}catch(err){fatal(err)}}
window.addEventListener('pageshow',ev=>{if(ev.persisted)location.reload()});
init();
})();
