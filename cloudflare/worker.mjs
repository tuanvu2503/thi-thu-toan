// Private read-only Drive proxy. Deploy as a Cloudflare Worker, not a Pages asset.
// Secret: DRIVE_READER_JSON (dedicated service account key; share TOAN2503 as Viewer).
// Vars: SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY, WEB_ORIGIN.
let cachedToken=null, pending=null;
const enc=new TextEncoder();
function b64(bytes){return btoa(String.fromCharCode(...new Uint8Array(bytes))).replace(/\+/g,'-').replace(/\//g,'_').replace(/=+$/,'')}
function json64(x){return b64(enc.encode(JSON.stringify(x)))}
async function readerToken(env){
 if(cachedToken&&cachedToken.exp>Date.now()+60000)return cachedToken.token;
 if(pending)return pending;
 pending=(async()=>{
  const c=JSON.parse(env.DRIVE_READER_JSON), now=Math.floor(Date.now()/1000);
  const raw=Uint8Array.from(atob(c.private_key.replace(/-----[^-]+-----|\s/g,'')),x=>x.charCodeAt(0));
  const key=await crypto.subtle.importKey('pkcs8',raw,{name:'RSASSA-PKCS1-v1_5',hash:'SHA-256'},false,['sign']);
  const jwt=json64({alg:'RS256',typ:'JWT'})+'.'+json64({iss:c.client_email,scope:'https://www.googleapis.com/auth/drive.readonly',aud:'https://oauth2.googleapis.com/token',iat:now,exp:now+3600});
  const sig=b64(await crypto.subtle.sign('RSASSA-PKCS1-v1_5',key,enc.encode(jwt)));
  const r=await fetch('https://oauth2.googleapis.com/token',{method:'POST',body:new URLSearchParams({grant_type:'urn:ietf:params:oauth:grant-type:jwt-bearer',assertion:jwt+'.'+sig})});
  const x=await r.json();if(!r.ok||!x.access_token)throw Error('Drive reader authentication failed');
  cachedToken={token:x.access_token,exp:Date.now()+Number(x.expires_in||3600)*1000};return cachedToken.token;
 })();try{return await pending}finally{pending=null}
}
export async function handle(request,env,{fetcher=fetch,tokenProvider=readerToken}={}){
 const origin=request.headers.get('Origin');const allowed=env.WEB_ORIGIN||'https://tuanvu2503.github.io';
 const headers={'Access-Control-Allow-Origin':allowed,'Access-Control-Allow-Headers':'Authorization','Access-Control-Allow-Methods':'GET, OPTIONS','Vary':'Origin','Cache-Control':'private, no-store','X-Content-Type-Options':'nosniff','Content-Security-Policy':"sandbox; default-src 'none'"};
 const fail=(status,message)=>new Response(message,{status,headers:{...headers,'Content-Type':'text/plain; charset=utf-8'}});
 if(origin&&origin!==allowed)return fail(403,'Origin denied');
 if(request.method==='OPTIONS')return new Response(null,{status:204,headers});
 if(request.method!=='GET')return fail(405,'Method denied');
 const auth=request.headers.get('Authorization')||'';if(!/^Bearer [A-Za-z0-9_.-]+$/.test(auth)||auth.length>16000)return fail(401,'Login required');
 const u=new URL(request.url),kind=u.searchParams.get('kind'),id=u.searchParams.get('id'),path=u.searchParams.get('path');
 if(u.pathname!=='/file'||!['bank','task','theory'].includes(kind)||!/^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i.test(id||'')||!(/^(questions|review|pdf)$/.test(path||'')||/^assets\/[a-f0-9]+\.(svg|png|jpe?g|webp)$/.test(path||'')))return fail(400,'Invalid resource');
 try{
  if(!/^https:\/\/[a-z0-9-]+\.supabase\.co\/?$/.test(env.SUPABASE_URL||''))return fail(503,'Backend not configured');
  const ar=await fetcher(env.SUPABASE_URL.replace(/\/$/,'')+'/rest/v1/rpc/ch1_drive_resolve',{method:'POST',headers:{Authorization:auth,apikey:env.SUPABASE_PUBLISHABLE_KEY,'Content-Type':'application/json'},body:JSON.stringify({p_kind:kind,p_id:id,p_path:path})});
  if(!ar.ok)return fail(ar.status===401?401:403,'Access denied');
  const f=await ar.json();if(!/^[A-Za-z0-9_-]{8,200}$/.test(f?.id||'')||!['application/json','application/pdf','image/svg+xml','image/png','image/jpeg','image/webp'].includes(f.mime))return fail(403,'Invalid resource');
  const token=await tokenProvider(env);
  const dr=await fetcher('https://www.googleapis.com/drive/v3/files/'+encodeURIComponent(f.id)+'?alt=media',{headers:{Authorization:'Bearer '+token}});
  if(!dr.ok)return fail(dr.status===429?429:502,'Drive unavailable: '+dr.status);
  return new Response(dr.body,{status:200,headers:{...headers,'Content-Type':f.mime}});
 }catch{return fail(502,'Storage temporarily unavailable')}
}
export default {fetch(request,env){return handle(request,env)}};
