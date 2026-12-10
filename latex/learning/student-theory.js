/* Shared theory library navigation. RLS remains authoritative. */
(function(){'use strict';
const grades=['10','11','12'], prefix='ch1_theory_v160_';
const collator=new Intl.Collator('vi',{numeric:true,sensitivity:'base'});
const el=(tag,cls,text)=>{const n=document.createElement(tag);if(cls)n.className=cls;if(text!==undefined)n.textContent=text;return n};
const append=(p,...children)=>{p.append(...children);return p};
const chapterLabel=c=>/^chương(?:\s|$)/i.test(c)?c:'Chương '+c;
function chapterSort(a,b){return collator.compare(a.replace(/^chương\s*/i,''),b.replace(/^chương\s*/i,''))||collator.compare(a,b)}
function gradeFor(className){return String(className||'').match(/^\s*(?:(?:toán|lớp)\s*)?(10|11|12)(?!\d)/i)?.[1]||'12'}
async function pages(L,make){const result=[];for(let start=0;;start+=200){const rows=await L.ok(make().range(start,start+199));if(!Array.isArray(rows))throw Error('Dữ liệu thư viện không hợp lệ.');result.push(...rows);if(rows.length<200)return result}}
function mount(host,member,L,teacher=false,onImport){
 if(!member||member.is_assistant||Boolean(member.is_teacher)!==teacher)return null;
 const key=(teacher?'ms-teacher-theory-filter:':'ms-student-theory-filter:')+member.id;let saved={};try{saved=JSON.parse(sessionStorage.getItem(key)||'{}')||{}}catch{}
 let grade=grades.includes(saved.grade)?saved.grade:gradeFor(member.class_name), chapter=typeof saved.chapter==='string'?saved.chapter:'', lessons=[],done=new Set(),versions=new Map(),loaded=false,pending=null,lastLoad=0;
 const wrap=el('section','card st-library'),heading=el('h2','','Thư viện bài lý thuyết'),hint=el('p','muted st-hint',teacher?'Chọn khối lớp và chương, rồi nhấn vào bài để quản lý. Hiển thị cả bản nháp và bài đã ẩn.':'Chọn khối lớp và chương để xem các bài đã được công bố cho lớp của em.');
 const controls=el('div','st-controls'),gradeLabel=el('div','st-label','Khối lớp'),gradeGroup=el('div','st-grades');gradeGroup.setAttribute('role','group');gradeGroup.setAttribute('aria-label','Chọn khối lớp');
 const chapterLabelEl=el('label','st-label','Chương'),chapterSelect=el('select','st-chapter');chapterSelect.setAttribute('aria-label','Chọn chương');chapterLabelEl.append(chapterSelect);
 const summary=el('p','muted st-summary');summary.setAttribute('role','status');const list=el('div','st-list');
 const gradeButtons=grades.map(g=>{const b=el('button','secondary','Toán '+g);b.type='button';b.onclick=()=>{if(g===grade)return;grade=g;chapter='';draw()};gradeGroup.append(b);return b});
 controls.append(append(el('div','st-grade-field'),gradeLabel,gradeGroup),chapterLabelEl);
 let create=null,search=null,classFilter=null;
 if(teacher){
  const toolbar=el('div','st-teacher-actions');create=el('a','button','+ Tạo bài lý thuyết');create.href='theory.html?create=1';
  const upload=el('button','secondary','Nhập LaTeX vào kho');upload.type='button';upload.onclick=()=>onImport?.();upload.disabled=typeof onImport!=='function';
  const settings=el('a','button secondary','Danh mục chuyên đề');settings.href='theory.html?settings=1';
  const folder=el('a','button secondary','Thư mục LaTeX');folder.href='https://drive.google.com/drive/folders/1QhY1aOxxpCd_EK78Aqy9HIm5n21w5vuC';folder.target='_blank';folder.rel='noopener noreferrer';
  const reload=el('button','secondary','Làm mới');reload.type='button';reload.onclick=()=>refresh(true);
  toolbar.append(create,upload,settings,folder,reload);wrap.append(heading,hint,toolbar,controls);
  const more=el('div','st-controls st-teacher-filters'),sl=el('label','st-label','Tìm bài hoặc chuyên đề'),cl=el('label','st-label','Lớp được truy cập');
  search=el('input','st-chapter');search.type='search';search.placeholder='Nhập tên bài…';search.oninput=draw;sl.append(search);
  classFilter=el('select','st-chapter');classFilter.onchange=draw;cl.append(classFilter);more.append(sl,cl);wrap.append(more,summary,list);
 }else wrap.append(heading,hint,controls,summary,list);
 host.replaceChildren(wrap);
 function persist(){try{sessionStorage.setItem(key,JSON.stringify({grade,chapter}))}catch{}}
 function draw(){
  gradeButtons.forEach((b,i)=>b.setAttribute('aria-pressed',String(grades[i]===grade)));
  if(create)create.href='theory.html?'+new URLSearchParams({create:'1',grade,...(chapter?{chapter}:{})});
  if(!loaded){chapterSelect.disabled=true;chapterSelect.replaceChildren(el('option','','Đang tải…'));return}
  const selected=lessons.filter(l=>String(l.grade)===grade), chapters=[...new Set(selected.map(l=>l.chapter))].sort(chapterSort);
  if(!chapters.includes(chapter))chapter=chapters[0]||'';
  chapterSelect.replaceChildren();chapterSelect.disabled=!chapters.length;
  if(!chapters.length){const o=el('option','','Chưa có chương');o.value='';chapterSelect.append(o)}
  for(const c of chapters){const o=el('option','',chapterLabel(c));o.value=c;chapterSelect.append(o)}chapterSelect.value=chapter;
  if(create)create.href='theory.html?'+new URLSearchParams({create:'1',grade,...(chapter?{chapter}:{})});
  const term=(search?.value||'').trim().toLocaleLowerCase('vi');
  const visible=selected.filter(l=>l.chapter===chapter&&(!term||[l.title,l.topic].some(x=>String(x||'').toLocaleLowerCase('vi').includes(term)))&&(!classFilter?.value||l.classes?.includes(classFilter.value))).sort((a,b)=>collator.compare(a.title,b.title)||collator.compare(a.id,b.id));
  summary.textContent=chapter?`Toán ${grade} · ${chapterLabel(chapter)} · ${visible.length} bài`:`Toán ${grade}`;list.replaceChildren();
  if(!visible.length)list.append(el('p','st-empty muted',teacher?'Chưa có bài lý thuyết phù hợp. Có thể tạo bài mới cho khối này.':'Chưa có bài lý thuyết được công bố cho lớp của em ở khối này.'));
  for(const l of visible){const learned=done.has(l.published_version),a=el('a','st-lesson');a.href='theory.html?'+new URLSearchParams({lesson:l.id});
   const text=append(el('div','st-lesson-text'),el('strong','st-title',l.title));if(l.topic)text.append(el('small','muted',l.topic));
   let state;
   if(teacher){const v=versions.get(l.published_version),published=l.visible&&!!l.published_version;
    text.append(el('small','muted','Lớp: '+((l.classes||[]).join(', ')||'Chưa giao')));
    const statusText=published?'Đang công bố':l.published_version?'Đang ẩn':'Bản nháp';
    state=el('span',published?'st-state st-learned':'st-state',statusText+(v?' · '+String(v.format).toUpperCase()+' v'+v.revision:''));
    a.setAttribute('aria-label','Quản lý '+l.title);
   }else state=el('span',learned?'st-state st-learned':'st-state',learned?'Đã học':'Chưa học');const arrow=el('span','st-arrow','›');arrow.setAttribute('aria-hidden','true');a.append(text,state,arrow);list.append(a)}
  persist();
 }
 chapterSelect.onchange=()=>{chapter=chapterSelect.value;draw()};
 async function refresh(force=false){
  if(pending)return pending;if(!force&&loaded&&Date.now()-lastLoad<15000)return;
  if(!loaded){summary.textContent='Đang tải thư viện…';list.replaceChildren()}
  pending=Promise.resolve().then(async()=>{try{const db=L.client();const [ls,pr]=await Promise.all([
   pages(L,()=>{const q=db.from(prefix+'lessons').select('id,title,grade,chapter,topic,classes,visible,published_version');return (teacher?q:q.eq('visible',true).contains('classes',[member.class_name])).order('id')}),
   teacher?pages(L,()=>db.from(prefix+'versions').select('id,format,revision').order('id')):pages(L,()=>db.from(prefix+'progress').select('version_id').eq('student_id',member.id).order('version_id'))]);
   if(!wrap.isConnected)return;
   lessons=ls.filter(l=>grades.includes(String(l.grade))&&Array.isArray(l.classes)&&typeof l.chapter==='string'&&typeof l.title==='string'&&(teacher||(l.visible===true&&l.published_version&&l.classes.includes(member.class_name))));
   if(teacher){versions=new Map(pr.map(v=>[v.id,v]));const before=classFilter.value;classFilter.replaceChildren();for(const c of ['',...new Set(lessons.flatMap(l=>l.classes))].sort(collator.compare)){const o=el('option','',c||'Tất cả các lớp');o.value=c;classFilter.append(o)}classFilter.value=[...classFilter.options].some(o=>o.value===before)?before:'';}else done=new Set(pr.map(p=>p.version_id));loaded=true;lastLoad=Date.now();draw();
  }catch(err){if(!wrap.isConnected)return;summary.textContent='Không tải được thư viện. Vui lòng thử lại.';if(!loaded){chapterSelect.disabled=true;chapterSelect.replaceChildren(el('option','','Chưa tải được'));list.replaceChildren()}const b=el('button','secondary st-retry','Thử lại');b.type='button';b.onclick=()=>{b.remove();refresh(true)};list.querySelector('.st-retry')?.remove();list.append(b);console.warn('Student theory library:',err)}finally{pending=null}});return pending;
 }
 draw();return {refresh};
}
window.ToanStudentTheory=Object.freeze({mount:(host,member,L)=>mount(host,member,L),mountTeacher:(host,member,L,onImport)=>mount(host,member,L,true,onImport)});
})();
