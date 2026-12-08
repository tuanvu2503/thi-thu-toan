'use strict';
(function(){
 async function file(kind,id,path){
  const base=window.TOAN2503_DRIVE_WORKER||'';if(!/^https:\/\/[a-z0-9.-]+\.workers\.dev\/?$/i.test(base))throw Error('Chưa cấu hình địa chỉ Worker trong drive-config.js.');
  const {data:{session},error}=await CH1Learn.client().auth.getSession();if(error||!session)throw Error('Cần đăng nhập lại.');
  const u=new URL('/file',base);u.search=new URLSearchParams({kind,id,path});
  const r=await fetch(u,{headers:{Authorization:'Bearer '+session.access_token},cache:'no-store',signal:/^assets\//.test(path)&&typeof AbortSignal!=='undefined'&&AbortSignal.timeout?AbortSignal.timeout(30000):undefined});if(!r.ok)throw Error('Không tải được tài liệu Drive (HTTP '+r.status+').');return r;
 }
 const doc=async(kind,id,path)=>(await file(kind,id,path)).json();
 const urls=new Map();let active=0;const queue=[];
 function run(){while(active<4&&queue.length){active++;const job=queue.shift();job().finally(()=>{active--;run()})}}
 function blob(kind,id,path){const key=[kind,id,path].join(':');if(!urls.has(key)){const p=new Promise((resolve,reject)=>{queue.push(async()=>{try{resolve(URL.createObjectURL(await (await file(kind,id,path)).blob()))}catch(e){reject(e)}});run()});urls.set(key,p);p.catch(()=>urls.delete(key))}return urls.get(key)}
 function image(img,kind,id,path){const start=()=>blob(kind,id,path).then(url=>{img.src=url}).catch(()=>{img.alt='Không tải được hình. Tải lại trang để thử lại.';img.classList.add('error')});if('IntersectionObserver' in window){const ob=new IntersectionObserver(es=>{if(es.some(e=>e.isIntersecting)){ob.disconnect();start()}},{rootMargin:'400px'});ob.observe(img)}else start()}
 async function pdf(id){const url=await blob('theory',id,'pdf');const a=document.createElement('a');a.href=url;a.download='tai-lieu.pdf';a.click()}
 window.addEventListener('pagehide',event=>{if(event.persisted)return;for(const p of urls.values())p.then(u=>URL.revokeObjectURL(u)).catch(()=>{});urls.clear()});
 window.ToanDrive={file,doc,blob,image,pdf};
})();
