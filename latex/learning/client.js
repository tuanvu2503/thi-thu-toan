'use strict';
(function(){
const cfg=window.CH1_LEARNING_CONFIG||{};
let db;
// Abort only the actual HTTP request, not an outstanding auth state operation.
async function boundedFetch(input,init={}){const c=new AbortController(),outer=init.signal;const abort=()=>c.abort();if(outer?.aborted)c.abort();else outer?.addEventListener('abort',abort,{once:true});const timer=setTimeout(()=>c.abort(),12000);try{return await fetch(input,{...init,signal:c.signal})}catch(e){if(c.signal.aborted&&!outer?.aborted)throw Error('Kết nối Supabase quá lâu. Kiểm tra mạng và thử lại.');throw e}finally{clearTimeout(timer);outer?.removeEventListener('abort',abort)}}
function client(){if(!db){if(!/^https:\/\/[a-z0-9-]+\.supabase\.co\/?$/.test(cfg.url||'')||!cfg.publishableKey)throw Error('Chưa cấu hình Supabase Learning. Xem HUONG-DAN-LEARNING-v1.5.md.');if(!window.supabase)throw Error('Không tải được thư viện đăng nhập. Kiểm tra Internet.');db=window.supabase.createClient(cfg.url,cfg.publishableKey,{auth:{storageKey:'ch1-learning-auth-v15'},global:{fetch:boundedFetch}})}return db}
async function ok(p){const {data,error}=await p;if(error)throw Error(error.message);return data}
async function profile(){const {data:{session}}=await client().auth.getSession();if(!session)return null;const {data:{user},error}=await client().auth.getUser();if(error||!user)throw Error('Phiên đăng nhập hết hạn. Vui lòng đăng nhập lại.');const member=await ok(client().from('ch1_learn_members').select('*').eq('id',user.id).maybeSingle());if(!member)throw Error('Tài khoản chưa được giáo viên cấp quyền Learning.');return member}
const idValid=s=>/^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i.test(s||'');
async function task(id){if(!idValid(id))throw Error('Mã bài không hợp lệ.');return ok(client().from('ch1_learn_tasks').select('*').eq('id',id).single())}
async function attempt(id,uid,teacher=false){return ok((teacher?client().from('ch1_learn_attempts').select('*'):client().rpc('ch1_my_attempts')).eq('task_id',id).eq('student_id',uid).maybeSingle())}
async function submit(id,answers){const data=await ok(client().rpc('ch1_learn_submit',{p_task:id,p_answers:answers}));return Array.isArray(data)?data[0]:data}
window.CH1Learn={client,ok,profile,task,attempt,submit,idValid};
})();
