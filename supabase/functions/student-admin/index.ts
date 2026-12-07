// Deploy as student-admin. All privileged actions require a verified teacher JWT.
import { createClient } from 'npm:@supabase/supabase-js@2';
const origin='https://tuanvu2503.github.io';
const cors={'Access-Control-Allow-Origin':origin,'Access-Control-Allow-Headers':'authorization, apikey, content-type, x-client-info','Access-Control-Allow-Methods':'POST, OPTIONS','Vary':'Origin','Cache-Control':'no-store'};
const clean=(s:unknown)=>String(s??'').normalize('NFC').trim().replace(/\s+/gu,' ');
async function alias(s:string){const h=await crypto.subtle.digest('SHA-256',new TextEncoder().encode(clean(s).toLocaleLowerCase('vi-VN')));return 'hs-'+Array.from(new Uint8Array(h),v=>v.toString(16).padStart(2,'0')).join('').slice(0,48)+'@toan2503.invalid'}
const reply=(status:number,body:unknown)=>new Response(JSON.stringify(body),{status,headers:{...cors,'Content-Type':'application/json; charset=utf-8'}});
Deno.serve(async req=>{
 if(req.headers.get('Origin')&&req.headers.get('Origin')!==origin)return reply(403,{error:'Nguồn truy cập không hợp lệ.'});
 if(req.method==='OPTIONS')return new Response(null,{status:204,headers:cors});
 if(req.method!=='POST')return reply(405,{error:'Method not allowed'});
 try{
 const url=Deno.env.get('SUPABASE_URL')!;
 const secret=Deno.env.get('TOAN_ADMIN_KEY')||JSON.parse(Deno.env.get('SUPABASE_SECRET_KEYS')||'{}').default||Deno.env.get('SUPABASE_SERVICE_ROLE_KEY');
 if(!url||!secret)return reply(503,{error:'Chưa cấu hình khóa quản trị trên Edge Function.'});
 const db=createClient(url,secret,{auth:{autoRefreshToken:false,persistSession:false}});
 const token=req.headers.get('Authorization')?.match(/^Bearer (\S+)$/i)?.[1];
 if(!token)return reply(401,{error:'Cần đăng nhập.'});
 const {data:auth,error:ae}=await db.auth.getUser(token);
 if(ae||!auth.user)return reply(401,{error:'Phiên đăng nhập không hợp lệ.'});
 const {data:actor,error:pe}=await db.from('ch1_learn_members').select('is_teacher,is_assistant').eq('id',auth.user.id).maybeSingle();
 if(pe||!actor?.is_teacher||actor.is_assistant!==false)return reply(403,{error:'Chỉ giáo viên được quản lý tài khoản.'});
 const raw=await req.text();if(raw.length>20000)return reply(413,{error:'Dữ liệu quá dài.'});
 const b=JSON.parse(raw);
 const validId=(s:string)=>s.length>=1&&s.length<=120&&!s.includes('@')&&!/[\u0000-\u001f]/.test(s);
 const scope=async (value:unknown):Promise<string[]|null>=>{
  if(!Array.isArray(value)||value.length>100||value.some(x=>typeof x!=='string'||!x.trim()||x.length>80))return null;
  const classes=[...new Set(value.map(x=>String(x)))];
  for(const c of classes){const [a,m]=await Promise.all([db.from('ch1_classrooms').select('name').eq('name',c).limit(1),db.from('ch1_learn_members').select('id').eq('class_name',c).eq('is_teacher',false).limit(1)]);if(a.error||m.error||(!a.data?.length&&!m.data?.length))return null;}
  return classes;
 };
 if(b.action==='create_assistant'){
  const name=clean(b.name),id=clean(b.login_id)||name,pw=typeof b.password==='string'?b.password:'';
  const classes=await scope(b.classes);
  if(!validId(name)||!validId(id)||pw.length<8||pw.length>72||classes===null)return reply(400,{error:'Kiểm tra tên, ID, mật khẩu (8–72 ký tự) và lớp được cấp quyền.'});
  const {data:u,error:e}=await db.auth.admin.createUser({email:await alias(id),password:pw,email_confirm:true});
  if(e||!u.user)return reply(409,{error:'Không tạo được tài khoản. ID có thể đã tồn tại.'});
  const {error:me}=await db.from('ch1_learn_members').insert({id:u.user.id,display_name:name,class_name:'__assistant__',is_teacher:true,is_assistant:true,assistant_classes:classes,login_id:id});
  if(me){const {error:rollback}=await db.auth.admin.deleteUser(u.user.id);return reply(500,{error:rollback?'Lỗi hoàn tác tài khoản; kiểm tra Auth.':'Không tạo được hồ sơ giáo viên; đã hoàn tác.'});}
  return reply(200,{ok:true,id:u.user.id,login_id:id});
 }
 if(b.action==='create'){
  const name=clean(b.name),cls=clean(b.class_name),id=clean(b.login_id)||name,pw=typeof b.password==='string'?b.password:'';
  if(!validId(name)||!validId(id)||!cls||cls.length>80||pw.length<8||pw.length>72)return reply(400,{error:'Kiểm tra họ tên, ID, lớp và mật khẩu 8–72 ký tự.'});
  const {data:u,error:e}=await db.auth.admin.createUser({email:await alias(id),password:pw,email_confirm:true});
  if(e||!u.user)return reply(409,{error:'Không tạo được tài khoản. ID có thể đã tồn tại hoặc mật khẩu không đạt yêu cầu. Hãy kiểm tra trước khi thử lại.'});
  const {error:me}=await db.from('ch1_learn_members').insert({id:u.user.id,display_name:name,class_name:cls,is_teacher:false,login_id:id});
  if(me){const {error:rollback}=await db.auth.admin.deleteUser(u.user.id);return reply(500,{error:rollback?'Lỗi tạo hồ sơ và hoàn tác. Kiểm tra Auth trước khi thử lại.':'Không tạo được hồ sơ; tài khoản vừa tạo đã được hoàn tác.'});}
  return reply(200,{ok:true,id:u.user.id,login_id:id});
 }
 if(!['delete','rename','password','assistant_scope','assistant_delete','assistant_password','assistant_rename'].includes(b.action)||!/^[-a-f0-9]{36}$/i.test(b.id||''))return reply(400,{error:'Yêu cầu không hợp lệ.'});
 const {data:m,error:me}=await db.from('ch1_learn_members').select('id,is_teacher,is_assistant,display_name,login_id').eq('id',b.id).maybeSingle();
 const assistantAction=String(b.action).startsWith('assistant_');
 if(me||!m||m.id===auth.user.id||(assistantAction?(!m.is_teacher||m.is_assistant!==true):m.is_teacher))return reply(403,{error:'Không có quyền thao tác trên tài khoản này.'});
 if(b.action==='assistant_scope'){
  const classes=await scope(b.classes);if(classes===null)return reply(400,{error:'Danh sách lớp không hợp lệ.'});
  const {error:e}=await db.from('ch1_learn_members').update({assistant_classes:classes}).eq('id',m.id).eq('is_assistant',true);
  return e?reply(400,{error:'Không lưu được quyền lớp.'}):reply(200,{ok:true});
 }
 if(b.action==='delete'||b.action==='assistant_delete'){
  if(b.confirm!==m.display_name)return reply(400,{error:'Xác nhận tên học sinh không khớp.'});
  const {error:e}=await db.auth.admin.deleteUser(m.id);return e?reply(409,{error:'Không xóa được tài khoản. Kiểm tra dữ liệu liên quan.'}):reply(200,{ok:true});
 }
 if(b.action==='password'||b.action==='assistant_password'){
  if(typeof b.password!=='string'||b.password.length<8||b.password.length>72)return reply(400,{error:'Mật khẩu cần 8–72 ký tự.'});
  const {error:e}=await db.auth.admin.updateUserById(m.id,{password:b.password});return e?reply(400,{error:'Không đổi được mật khẩu.'}):reply(200,{ok:true});
 }
 const id=clean(b.login_id);if(!validId(id))return reply(400,{error:'ID không hợp lệ.'});
 const {data:old,error:oe}=await db.auth.admin.getUserById(m.id);if(oe||!old.user?.email)return reply(400,{error:'Không đọc được tài khoản cũ.'});
 const {error:e}=await db.auth.admin.updateUserById(m.id,{email:await alias(id),email_confirm:true});if(e)return reply(409,{error:'ID có thể đã tồn tại.'});
 const {error:ue}=await db.from('ch1_learn_members').update({login_id:id}).eq('id',m.id).eq('is_teacher',assistantAction).eq('is_assistant',assistantAction);
 if(ue){const {error:re}=await db.auth.admin.updateUserById(m.id,{email:old.user.email,email_confirm:true});return reply(500,{error:re?'Lỗi đồng bộ ID; kiểm tra Auth trước khi thử lại.':'Không lưu được ID mới; đã hoàn tác.'});}
 return reply(200,{ok:true});
 }catch{return reply(500,{error:'Không xử lý được yêu cầu quản lý tài khoản.'});}
});
