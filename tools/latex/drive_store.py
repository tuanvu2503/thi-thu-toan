"""Private Drive storage. Teacher OAuth stays outside repository. No image recompression."""
import hashlib, json, os, re, uuid
from pathlib import Path
from io import BytesIO
from urllib.request import Request, urlopen
from urllib.error import HTTPError
from converter import ConvertError, within
from scoring import scoring_info

HOME=Path(os.environ.get('LOCALAPPDATA',str(Path.home()/'.config')))/'Toan2503'
SCOPE=['https://www.googleapis.com/auth/drive.file']
MIME={'svg':'image/svg+xml','png':'image/png','jpg':'image/jpeg','jpeg':'image/jpeg','webp':'image/webp'}

def encode(doc): return json.dumps(doc,ensure_ascii=False,separators=(',',':')).encode('utf-8')

def refs(doc):
    found=set()
    def walk(x):
        if isinstance(x,dict):
            if x.get('type')=='image':
                p=x.get('src','')
                if not re.fullmatch(r'assets/[a-f0-9]+\.(svg|png|jpe?g|webp)',p): raise ConvertError('Đường dẫn ảnh không hợp lệ.')
                found.add(p)
            for v in x.values(): walk(v)
        elif isinstance(x,list):
            for v in x: walk(v)
    walk(doc); return found

def split_exam(doc):
    questions=[{k:v for k,v in q.items() if k not in ('answer','solution')} for q in doc['questions']]
    public={**doc,'questions':questions,'publicAnswers':False}
    compact={k:doc[k] for k in ('schema','title','timed','minutes','scoring','publicAnswers') if k in doc}
    compact['questions']=[{'id':q['id'],'kind':q['kind'],'answer':q['answer'],'stem':[],**({'options':[[],[],[],[]]} if q['kind'] in ('mc','tf') else {})} for q in doc['questions']]
    return public,compact

def drive_service(interactive=False):
    try:
        from google.oauth2.credentials import Credentials
        from google.auth.transport.requests import Request as GoogleRequest
        from google_auth_oauthlib.flow import InstalledAppFlow
        from googleapiclient.discovery import build
    except ImportError as e: raise ConvertError('Chạy CAI-GOOGLE-DRIVE.bat trước.') from e
    HOME.mkdir(parents=True,exist_ok=True); token=HOME/'drive-token.json'; creds=None
    if token.exists(): creds=Credentials.from_authorized_user_file(str(token),SCOPE)
    if creds and not creds.valid and creds.refresh_token:
        try: creds.refresh(GoogleRequest())
        except Exception:
            if not interactive: raise ConvertError('Phiên Drive hết hạn. Chạy KET-NOI-GOOGLE-DRIVE.bat lại.')
            creds=None
    if not creds or not creds.valid:
        if not interactive: raise ConvertError('Chưa kết nối Drive. Chạy KET-NOI-GOOGLE-DRIVE.bat.')
        p=HOME/'oauth-client.json'
        if not p.exists(): raise ConvertError('Đặt OAuth Desktop client JSON vào '+str(p))
        creds=InstalledAppFlow.from_client_secrets_file(str(p),SCOPE).run_local_server(port=0,access_type='offline',prompt='consent')
    token.write_text(creds.to_json(),encoding='utf-8')
    return build('drive','v3',credentials=creds,cache_discovery=False)

def root_id(service,create=False):
    p=HOME/'drive-folder.json'
    if p.exists():
        rid=json.loads(p.read_text())['id']; f=service.files().get(fileId=rid,fields='id,name,trashed,mimeType').execute()
        if f.get('trashed') or f.get('mimeType')!='application/vnd.google-apps.folder': raise ConvertError('Thư mục Drive không còn hợp lệ.')
        return rid
    if not create: raise ConvertError('Chưa tạo thư mục Drive. Chạy KET-NOI-GOOGLE-DRIVE.bat.')
    rid=service.files().create(body={'name':'TOAN2503','mimeType':'application/vnd.google-apps.folder'},fields='id').execute()['id']
    p.write_text(json.dumps({'id':rid}),encoding='utf-8'); return rid

def folder(service,parent,name):
    # Only names controlled by the program; reused for retries.
    if not re.fullmatch(r'[a-zA-Z0-9_-]{1,100}',name): raise ConvertError('Tên thư mục không hợp lệ.')
    result=service.files().list(q=f"'{parent}' in parents and name = '{name}' and trashed = false and mimeType = 'application/vnd.google-apps.folder'",fields='files(id),nextPageToken',pageSize=100).execute()['files']
    if len(result)>1: raise ConvertError('Trùng thư mục Drive: '+name)
    return result[0]['id'] if result else service.files().create(body={'name':name,'parents':[parent],'mimeType':'application/vnd.google-apps.folder'},fields='id').execute()['id']

def put(service,parent,name,raw,mime):
    from googleapiclient.http import MediaIoBaseUpload
    # Immutable content-addressed names; retry only reuses identical bytes.
    digest=hashlib.sha256(raw).hexdigest()
    name=digest+'-'+name
    if not re.fullmatch(r'[a-zA-Z0-9_.-]{1,180}',name): raise ConvertError('Tên file Drive không hợp lệ.')
    files=service.files().list(q=f"'{parent}' in parents and name = '{name}' and trashed = false",fields='files(id,md5Checksum,size)',pageSize=100).execute()['files']
    if files:
        if len(files)!=1 or files[0].get('md5Checksum')!=hashlib.md5(raw).hexdigest(): raise ConvertError('File Drive khác nội dung hoặc bị trùng: '+name)
        return files[0]['id']
    upload=MediaIoBaseUpload(BytesIO(raw),mimetype=mime,chunksize=4*1024*1024,resumable=True)
    req=service.files().create(body={'name':name,'parents':[parent]},media_body=upload,fields='id,md5Checksum')
    response=None
    while response is None: _,response=req.next_chunk(num_retries=3)
    if response.get('md5Checksum')!=hashlib.md5(raw).hexdigest(): raise ConvertError('Kiểm tra toàn vẹn file Drive thất bại.')
    return response['id']

def rpc(config,token,name,data):
    if not isinstance(token,str) or len(token)>16000 or not re.fullmatch(r'[A-Za-z0-9_.-]+',token): raise ConvertError('Phiên giáo viên không hợp lệ.')
    req=Request(config['url']+'/rest/v1/rpc/'+name,data=encode(data),headers={'apikey':config['key'],'Authorization':'Bearer '+token,'Content-Type':'application/json'},method='POST')
    try:
        with urlopen(req,timeout=60) as r: return json.load(r)
    except HTTPError as e:
        try: msg=json.loads(e.read(16000)).get('message','')
        except Exception: msg=''
        raise ConvertError('Supabase HTTP '+str(e.code)+': '+msg) from None

def publish(preview,slug,scoring,ack,config,token,source_archive=None):
    if rpc(config,token,'ch1_learn_teacher',{}) is not True: raise ConvertError('Chỉ giáo viên được đăng đề.')
    doc=json.loads((preview/'exam.json').read_text(encoding='utf-8'))
    doc['scoring'],info=scoring_info(doc['questions'],scoring)
    if not info['isTen'] and ack is not True: raise ConvertError('Cần xác nhận tổng điểm khác 10.')
    if not doc.get('publicAnswers') or not 1<=len(doc['questions'])<=300 or info['total']<=0 or any(q['kind'] not in ('mc','tf','short') or 'answer' not in q for q in doc['questions']): raise ConvertError('Cần đề tự chấm có đủ đáp án, từ 1 đến 300 câu.')
    public,compact=split_exam(doc); public_refs=refs(public); all_refs=refs(doc)
    service=drive_service(); root=root_id(service); bank=folder(service,root,'NGAN-HANG-DE'); parent=folder(service,bank,slug)
    manifest={'questions':put(service,parent,'questions.json',encode(public),'application/json'),'review':put(service,parent,'review.json',encode(doc),'application/json'),'assets':{}}
    for path in sorted(all_refs):
        raw=within(preview,path).read_bytes(); manifest['assets'][path]={'id':put(service,parent,Path(path).name,raw,MIME[path.rsplit('.',1)[1]]),'public':path in public_refs}
    if source_archive is not None and source_archive.is_file(): put(service,parent,'source.zip',source_archive.read_bytes(),'application/zip')
    # Catalog commit occurs only after all uploads complete. Reader access must be
    # checked during deployment using a teacher and student test account.
    return rpc(config,token,'ch1_drive_publish',{'p_import_key':slug,'p_exam':compact,'p_manifest':manifest})

def publish_pdf(raw,title,cls,week,config,token,import_key):
    if rpc(config,token,'ch1_learn_teacher',{}) is not True: raise ConvertError('Chỉ giáo viên được đăng tài liệu.')
    if not raw.startswith(b'%PDF-') or not 0<len(raw)<=30*1024**2: raise ConvertError('Chỉ nhận PDF tối đa 30 MiB mỗi lần.')
    service=drive_service(); parent=folder(service,root_id(service),'LY-THUYET'); fid=put(service,parent,'document.pdf',raw,'application/pdf')
    return rpc(config,token,'ch1_drive_theory_publish',{'p_import_key':import_key,'p_class':cls,'p_week':week,'p_title':title,'p_file':fid})

if __name__=='__main__':
    try:
        s=drive_service(interactive=True); rid=root_id(s,create=True)
        print('Google Drive connected. Private folder: https://drive.google.com/drive/folders/'+rid)
        print('Share this folder with the dedicated Worker service account as Viewer only.')
    except Exception as e:
        print('ERROR:',e); raise SystemExit(1)
