/* v1.15.2: draft replication and approximate foreground time, separate from grading. */
(function(g){'use strict';
function create({key,task,db,read,status}){
 let timer=null,busy=false,again=false,conflict=false,rev=null,dirty=false,started=false,last=null,elapsed=0,device=null,storedSeconds=0,localOK=true;
 const timeKey=key+':time-v152';
 try{const t=JSON.parse(localStorage.getItem(timeKey));if(t&&typeof t.device==='string'&&Number.isFinite(t.ms)){device=t.device;elapsed=Math.max(0,t.ms);storedSeconds=Number(t.synced)||0}}catch{}
 if(!device)device=crypto.randomUUID();
 const rpc=(n,p)=>g.CH1Learn.ok(db.rpc(n,p));
 function storeTime(){try{localStorage.setItem(timeKey,JSON.stringify({device,ms:elapsed,synced:storedSeconds}))}catch{localOK=false}}
 function persist(){const s=read();if(!s)return;try{localStorage.setItem(key,JSON.stringify({...s,draftRev:rev,draftDirty:dirty}));localOK=true}catch{localOK=false;status('Không lưu được trên thiết bị. Không đóng trang.')}}
 function measure(){if(last!==null){elapsed+=Math.max(0,Math.min(15000,performance.now()-last));last=performance.now();storeTime()}}
 function schedule(delay=1800){clearTimeout(timer);timer=setTimeout(()=>{flush()},delay)}
 async function flush(){if(busy){again=true;return}busy=true;try{
  measure();const seconds=Math.floor(elapsed/1000);
  if(seconds>storedSeconds){await rpc('ch1_time_save_v152',{p_task:task,p_device:device,p_seconds:seconds});storedSeconds=seconds;storeTime()}
  const s=read();if(dirty&&s&&!s.submitted&&!conflict){const snapshot=JSON.stringify({answers:s.answers,end:s.end,submitted:false});const r=await rpc('ch1_draft_save_v152',{p_task:task,p_snapshot:JSON.parse(snapshot),p_revision:rev});if(r?.status==='ok'){rev=r.revision;const now=read();dirty=!!now&&!now.submitted&&JSON.stringify({answers:now.answers,end:now.end,submitted:false})!==snapshot;if(now&&!now.submitted)persist();if(dirty)again=true}else if(r?.status==='conflict'||r?.status==='submitted'){conflict=true;status('Có bản làm trên thiết bị khác hoặc bài đã nộp. Giữ bản này trên thiết bị; chưa đồng bộ.')}else throw Error('Không xác nhận được bản nháp')}
  if(!conflict&&read()&&!read().submitted)status(dirty?'Đang đồng bộ…':'Đã lưu bản nháp trên máy chủ.');
 }catch(e){if(read()&&!read().submitted)status(localOK?'Đã lưu trên thiết bị; chưa đồng bộ. Sẽ thử lại khi có mạng.':'Chưa lưu được bài. Không đóng trang.');}finally{busy=false;if(again){again=false;schedule(100)}}}
 async function restore(local){rev=Number.isSafeInteger(local?.draftRev)?local.draftRev:null;dirty=!!local&&(local.draftDirty!==false);try{const cloud=await rpc('ch1_draft_get_v152',{p_task:task});if(cloud?.snapshot){if(!local||(!dirty&&!local.submitted)){rev=cloud.revision;dirty=false;local=cloud.snapshot}else if(rev!==cloud.revision&&!local.submitted){const a=JSON.stringify(local.answers),b=JSON.stringify(cloud.snapshot.answers);if(a===b&&local.end===cloud.snapshot.end){rev=cloud.revision;dirty=false}else{conflict=true;status('Có bản nháp khác trên máy chủ. Giữ bản trên thiết bị này, không ghi đè.')}}}else if(rev!==null){rev=null;dirty=!!local}}catch{status('Chưa tải được bản nháp máy chủ; dùng bản trên thiết bị nếu có.')}return local}
 function start(){if(started)return;started=true;if(!document.hidden)last=performance.now();flush();setInterval(()=>{if(!started||read()?.submitted)return;measure();flush()},10000);document.addEventListener('visibilitychange',()=>{if(!started)return;if(document.hidden){measure();last=null;persist();flush()}else{last=performance.now();flush()}});window.addEventListener('pagehide',()=>{if(started){measure();last=null;persist();flush()}});window.addEventListener('pageshow',()=>{if(started&&!document.hidden)last=performance.now()});window.addEventListener('online',()=>flush())}
 function changed(){dirty=true;persist();if(!conflict)status(localOK?'Đã lưu trên thiết bị; đang chờ đồng bộ…':'Chưa lưu được trên thiết bị.');schedule()}
 function stop(){measure();last=null;started=false;flush()}
 return {restore,start,changed,stop,flush,conflict:()=>conflict,persist};
}
g.ToanStability={create};
})(globalThis);
