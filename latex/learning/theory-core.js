(function(g){'use strict';
const BUCKET='math-studio-theory-v160',MAX_BYTES=30*1024*1024,PREFIX='ch1_theory_v160_',UUID=/^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i,DRIVE=/^[A-Za-z0-9_-]{10,150}$/;
// Reserved destination for future LaTeX theory source uploads; no write credentials in browser.
const LATEX_SOURCE_FOLDER_ID='1QhY1aOxxpCd_EK78Aqy9HIm5n21w5vuC';
function latexSourceFolderUrl(){return 'https://drive.google.com/drive/folders/'+LATEX_SOURCE_FOLDER_ID}
function driveId(value){let u;try{u=new URL(String(value).trim())}catch{return null}if(u.protocol!=='https:'||u.hostname!=='drive.google.com'||u.port||u.username||u.password)return null;const m=u.pathname.match(/^\/file\/d\/([A-Za-z0-9_-]+)(?:\/(?:view|preview|edit))?\/?$/);const id=m?.[1]||(/^\/(?:open|uc)\/?$/.test(u.pathname)?u.searchParams.get('id'):null);return id&&DRIVE.test(id)?id:null}
function driveUrl(id,preview=true){if(!DRIVE.test(id||''))throw Error('Mã Google Drive không hợp lệ');return `https://drive.google.com/file/d/${id}/${preview?'preview':'view'}`}
function path(lesson,version){if(!UUID.test(lesson)||!UUID.test(version))throw Error('Mã bài không hợp lệ');return `${lesson}/${version}.pdf`}
function filterLessons(rows,{grade='',chapter='',search='',className=''}={}){const norm=s=>String(s??'').toLocaleLowerCase('vi').normalize('NFD').replace(/[\u0300-\u036f]/g,'').replace(/đ/g,'d');const q=norm(search.trim());return rows.filter(x=>(!grade||String(x.grade)===String(grade))&&(!chapter||x.chapter===chapter)&&(!className||x.classes.includes(className))&&(!q||norm([x.title,x.chapter,x.topic,x.description].join(' ')).includes(q)))}
function pickVersion(lesson,versions,id,owner){const target=owner&&id?id:lesson.published_version;return versions.find(v=>v.id===target&&v.lesson_id===lesson.id)||null}
function topics(text){return [...new Set(String(text||'').split(/[;\n]/).map(s=>s.trim()).filter(s=>s&&s.length<=160))]}
async function checkPDF(file,maxBytes=MAX_BYTES){if(!file||!Number.isFinite(file.size)||file.size<5)throw Error('Hãy chọn tệp PDF.');if(file.size>maxBytes)throw Error('PDF vượt giới hạn đọc của trình duyệt. Hãy chia nhỏ tài liệu.');const header=new Uint8Array(await file.slice(0,1024).arrayBuffer());if(!new TextDecoder().decode(header).includes('%PDF-'))throw Error('Tệp không có chữ ký PDF hợp lệ.');return true}
function nextRevision(vs){return Math.max(0,...vs.map(v=>v.revision))+1}
const api={BUCKET,MAX_BYTES,PREFIX,UUID,LATEX_SOURCE_FOLDER_ID,latexSourceFolderUrl,driveId,driveUrl,path,filterLessons,pickVersion,topics,checkPDF,nextRevision};if(typeof module!=='undefined'&&module.exports)module.exports=api;else g.TheoryCore=api;
})(globalThis);
