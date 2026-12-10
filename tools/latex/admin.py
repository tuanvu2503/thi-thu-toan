"""Local browser interface. No network service outside 127.0.0.1, no cloud secrets."""
import uuid, zipfile, sys, base64, json, mimetypes, re, secrets, unicodedata, shutil, tempfile, threading, webbrowser
from http.server import BaseHTTPRequestHandler, HTTPServer
from pathlib import Path
from urllib.parse import urlsplit, unquote
from converter import convert, publish, ConvertError, within
from scoring import DEFAULT_SCORING, scoring_info
from uploads import prepare_upload
from optimizer import PROFILES

ROOT=Path(__file__).resolve().parents[2]; SITE=ROOT/'latex'; TOKEN=secrets.token_urlsafe(32)
PAGE=Path(__file__).with_name('admin.html'); TMP=tempfile.TemporaryDirectory(prefix='ch1-admin-'); WORK=Path(TMP.name); PREVIEW=WORK/'preview'; HOST='127.0.0.1'; PORT=8765

def exam_slug(title, site):
    stem=unicodedata.normalize('NFKD',title.lower().replace('đ','d')).encode('ascii','ignore').decode()
    stem=re.sub(r'[^a-z0-9]+','-',stem).strip('-')[:40].rstrip('-') or 'de-thi'
    while True:
        slug=stem[:20]+'-'+uuid.uuid4().hex
        if not (site/'exams'/slug).exists(): return slug

def cloud_config():
    text=(SITE/'learning'/'config.js').read_text(encoding='utf-8')
    u=re.search(r"\burl\s*:\s*['\"](https://[a-z0-9-]+\.supabase\.co)/?['\"]",text)
    k=re.search(r"\bpublishableKey\s*:\s*['\"](sb_publishable_[A-Za-z0-9_-]+)['\"]",text)
    if not u or not k: raise ConvertError('Chưa cấu hình Project URL và publishable key trong latex/learning/config.js.')
    return {'url':u.group(1),'key':k.group(1)}

def cloud_bundle(preview,slug,scoring,ack):
    doc=json.loads((preview/'exam.json').read_text(encoding='utf-8'))
    doc['scoring'],info=scoring_info(doc['questions'],scoring)
    if not info['isTen'] and ack is not True: raise ConvertError('Cần xác nhận tổng điểm khác 10.')
    if not doc.get('publicAnswers') or any(q['kind'] not in ('mc','tf','short') or 'answer' not in q for q in doc['questions']): raise ConvertError('Kho Learning chỉ nhận đề có đáp án tự chấm, không có tự luận.')
    if len(doc['questions'])>300 or info['total']<=0: raise ConvertError('Đề cần từ 1 đến 300 câu và tổng điểm lớn hơn 0.')
    assets={}
    def collect(v):
        if isinstance(v,dict):
            if v.get('type')=='image':
                name=v['src']
                if not re.fullmatch(r'assets/[a-f0-9]+\.(svg|png|jpe?g|webp)',name): raise ConvertError('Tên hình không hợp lệ.')
                if name not in assets:
                    raw=within(preview,name).read_bytes()
                    if len(raw)>3000000: raise ConvertError('Ảnh vẫn vượt 3 MB: '+name+'. Chọn mức Tiết kiệm dung lượng và biên dịch lại; nếu vẫn lỗi, giảm ảnh gốc hoặc kiểm tra Pillow và pdftoppm.')
                    assets[name]=base64.b64encode(raw).decode('ascii')
            for x in v.values(): collect(x)
        elif isinstance(v,list):
            for x in v: collect(x)
    collect(doc)
    if len(json.dumps(assets).encode())>11900000: raise ConvertError('Tổng ảnh vẫn vượt khoảng 9 MB. Chọn mức Tiết kiệm dung lượng và biên dịch lại hoặc chia đề.')
    if len(json.dumps(doc,ensure_ascii=False).encode())>2900000: raise ConvertError('Nội dung đề quá lớn.')
    return {'p_import_key':slug,'p_exam':doc,'p_assets':assets}

def exam_minutes(obj):
    timed=obj.get('timed', False)
    if type(timed) is not bool: raise ConvertError('Chế độ thời gian không hợp lệ.')
    if not timed: return None
    minutes=obj.get('minutes',90)
    if type(minutes) is not int or not 1<=minutes<=300: raise ConvertError('Thời gian phải từ 1 đến 300 phút.')
    return minutes


class Handler(BaseHTTPRequestHandler):
    def respond(self,data,status=200,typ='application/json; charset=utf-8'):
        if isinstance(data,dict): data=json.dumps(data,ensure_ascii=False).encode()
        if isinstance(data,str): data=data.encode()
        self.send_response(status); self.send_header('Content-Type',typ); self.send_header('Content-Length',str(len(data))); self.send_header('Cache-Control','no-store'); self.send_header('X-Content-Type-Options','nosniff'); self.send_header('Content-Security-Policy',"frame-ancestors 'self' https://tuanvu2503.github.io"); self.end_headers(); self.wfile.write(data)
    def valid_host(self): return self.headers.get('Host')==f'{HOST}:{self.server.server_port}'
    def do_GET(self):
        if not self.valid_host(): return self.respond({'error':'Host không hợp lệ'},403)
        path=unquote(urlsplit(self.path).path)
        if path=='/': return self.respond(PAGE.read_text(encoding='utf-8').replace('__TOKEN__',TOKEN),typ='text/html; charset=utf-8')
        if path=='/theory-preview': return self.respond(Path(__file__).with_name('theory-preview.html').read_text(encoding='utf-8'),typ='text/html; charset=utf-8')
        if path in ('/theory-assets/theory-latex.js','/theory-assets/theory.css'):
            p=SITE/'learning'/path.rsplit('/',1)[-1]
            return self.respond(p.read_bytes(),typ=mimetypes.guess_type(p.name)[0]) if p.is_file() else self.respond({'error':'Chưa cập nhật file web LaTeX'},404)
        m=re.fullmatch(r'/theory-result/([a-f0-9-]{36})/(source\.tex|lesson\.json|source\.zip)',path)
        if m and getattr(self.server,'theory_preview_id',None)==m[1]:
            p=WORK/'theory'/m[1]/m[2]
            if p.is_file():return self.respond(p.read_bytes(),typ='application/json' if m[2]=='lesson.json' else 'application/octet-stream')
        if path=='/api/cloud-config':
            try: return self.respond(cloud_config())
            except (OSError,ConvertError) as e: return self.respond({'error':str(e)},400)
        if path=='/api/status': return self.respond({'app':'toan2503-local-latex','engines':{x:bool(shutil.which(x)) for x in ('pdflatex','xelatex','dvisvgm','pdftocairo','pdftoppm')}})
        if path=='/api/local-catalog':
            try:
                items=json.loads((SITE/'catalog.json').read_text(encoding='utf-8'))
                return self.respond({'items':[{'id':x['id'],'title':x['title'],'publicAnswers':x.get('publicAnswers') is True} for x in items]})
            except (OSError,ValueError,KeyError,TypeError): return self.respond({'items':[]})
        if path.startswith('/preview/'):
            try:
                rel=path[len('/preview/'):]
                if rel.startswith('icons/'): p=within(ROOT/'icons',rel[6:])
                else: p=within(PREVIEW,rel or 'latex/index.html')
                if p.is_file(): return self.respond(p.read_bytes(),typ=mimetypes.guess_type(p.name)[0] or 'application/octet-stream')
            except ConvertError: pass
        self.respond({'error':'Không tìm thấy'},404)
    def do_POST(self):
        if not self.valid_host() or self.headers.get('Origin')!=f'http://{HOST}:{self.server.server_port}' or self.headers.get('X-CH1-Token')!=TOKEN:
            return self.respond({'error':'Yêu cầu không hợp lệ.'},403)
        try:
            n=int(self.headers.get('Content-Length','0'))
            if not 0<n<=45*1024**2: raise ConvertError('Tệp quá lớn (tối đa khoảng 30 MB trước mã hóa).')
            obj=json.loads(self.rfile.read(n)); route=urlsplit(self.path).path
            if route=='/api/theory-convert':
                from theory_compile import compile_file
                engine=obj.get('engine','pdflatex')
                if engine not in ('pdflatex','xelatex'):raise ConvertError('Engine không hợp lệ')
                self.server.theory_preview_id=None
                shutil.rmtree(WORK/'theory',ignore_errors=True)
                ident=str(uuid.uuid4());out=WORK/'theory'/ident
                with tempfile.TemporaryDirectory(dir=WORK,prefix='theory-input-') as d:
                    source,matched,unused=prepare_upload(obj,Path(d),theory=True)
                    doc=compile_file(source,out,engine)
                    if source.suffix.lower()=='.tex' and matched:
                        with zipfile.ZipFile(out/'source.zip','w',zipfile.ZIP_DEFLATED) as z:
                            for f in Path(d).rglob('*'):
                                if f.is_file():z.write(f,f.relative_to(d))
                self.server.theory_preview_id=ident
                def count(nodes):
                    return sum((1 if n['type']=='image' else 0)+count(n.get('children',[]))+count(n.get('left',[]))+count(n.get('right',[]))+sum(count(item) for item in n.get('items',[])) for n in nodes)
                return self.respond({'id':ident,'images':count(doc['nodes']),'bytes':(out/'lesson.json').stat().st_size,'unusedImages':unused,'archive':(out/'source.zip').is_file()})
            if route=='/api/theory-upload':
                from theory_compile import upload
                from drive_store import rpc
                ident=getattr(self.server,'theory_preview_id',None)
                if not ident or obj.get('id')!=ident:raise ConvertError('Cần biên dịch lại bài lý thuyết')
                config=cloud_config();token=obj.get('accessToken')
                if rpc(config,token,'ch1_learn_teacher',{}) is not True:raise ConvertError('Chỉ giáo viên được đăng')
                lesson=obj.get('lesson') or None
                if lesson:
                    try:lesson=str(uuid.UUID(lesson))
                    except (ValueError,TypeError,AttributeError):raise ConvertError('ID bài không hợp lệ')
                note=str(obj.get('note','')).strip()
                if len(note)>500:raise ConvertError('Ghi chú tối đa 500 ký tự')
                links=upload(WORK/'theory'/ident)
                result={'links':links}
                if lesson:
                    ids=[v.split('/')[5] for v in links[:2]]
                    try:
                        vid=rpc(config,token,'ch1_theory_v160_add_latex',{'p_lesson':lesson,'p_version':ident,'p_drive_id':ids[1],'p_source_id':ids[0],'p_note':note})
                        if vid!=ident:raise ConvertError('ID phiên bản trả về không khớp')
                        result['version']=vid
                    except Exception as err:
                        result['draftError']=str(err)[:1200]
                return self.respond(result)
            if route=='/api/convert':
                title=str(obj.get('title','')).strip()
                if not title or len(title)>160: raise ConvertError('Nhập tên đề (tối đa 160 ký tự).')
                slug=exam_slug(title,SITE); minutes=None # Kho đề chỉ lưu dữ liệu; đặt giờ lúc giao bài.
                engine=obj.get('engine','pdflatex')
                if engine not in ('pdflatex','xelatex'): raise ConvertError('Engine không hợp lệ.')
                profile=None # Preserve original image bytes and vector output.
                image_report=[]
                self.server.preview_slug=None; shutil.rmtree(PREVIEW,ignore_errors=True)
                # Separate images are matched to the source paths in an isolated input directory.
                with tempfile.TemporaryDirectory(dir=WORK,prefix='upload-') as d:
                    source,matched,unused=prepare_upload(obj,Path(d))
                    view=PREVIEW/'latex'; view.mkdir(parents=True)
                    for f in ('index.html','style.css','scoring.js','runtime.js','multicols.js','app.js'): shutil.copy2(SITE/f,view/f)
                    out=view/'exams'/slug; counts,images=convert(source,out,title,minutes,engine,True,image_profile=None,image_report=None)
                    # Keep original input files for later editing, outside public preview.
                    with zipfile.ZipFile(WORK/'source.zip','w',compression=zipfile.ZIP_DEFLATED) as z:
                        for f in Path(d).rglob('*'):
                            if f.is_file(): z.write(f, f.relative_to(d))
                    image_report=[{'name':f.name,'before':f.stat().st_size,'after':f.stat().st_size} for f in (out/'assets').iterdir() if f.is_file()]
                entry={'id':slug,'title':title,'minutes':minutes,'timed':minutes is not None,'count':sum(counts.values()),'publicAnswers':True}
                (view/'catalog.json').write_text(json.dumps([entry],ensure_ascii=False),encoding='utf-8')
                self.server.preview_slug=slug
                doc=json.loads((out/'exam.json').read_text(encoding='utf-8'))
                short_warnings=[]
                for i,q in enumerate((q for q in doc['questions'] if q['kind']=='short'),1):
                    ans=re.sub(r'\s+','',str(q['answer'])).replace('{,}',',')
                    ans=re.sub(r'\\(?:d?frac|tfrac)\{([^{}]+)\}\{([^{}]+)\}',r'\1/\2',ans)
                    if len(ans)>4: short_warnings.append(i)
                return self.respond({'counts':counts,'images':images,'slug':slug,'minutes':minutes,'timed':minutes is not None,'shortWarnings':short_warnings,'matchedImages':matched,'unusedImages':unused,'imageReport':image_report,'scoring':DEFAULT_SCORING,'url':f'/preview/latex/index.html?exam={slug}'})
            if route=='/api/scoring':
                slug=getattr(self.server,'preview_slug',None)
                if not slug or obj.get('slug')!=slug: raise ConvertError('Cần chuyển đổi đề trước.')
                p=PREVIEW/'latex'/'exams'/slug/'exam.json'
                doc=json.loads(p.read_text(encoding='utf-8'))
                doc['scoring'], info=scoring_info(doc['questions'],obj.get('scoring'))
                p.write_text(json.dumps(doc,ensure_ascii=False,indent=2),encoding='utf-8')
                return self.respond(info)
            if route=='/api/bank-read':
                from bank_editor import get_bank
                _,_,doc=get_bank(cloud_config(),obj.get('accessToken'),obj.get('bank'))
                return self.respond({'doc':doc})
            if route=='/api/bank-edit':
                from bank_editor import edit_bank
                bid=edit_bank(cloud_config(),obj.get('accessToken'),obj.get('bank'),obj.get('edits'),obj.get('title'))
                return self.respond({'id':bid})
            if route=='/api/drive-publish':
                from drive_store import publish as drive_publish
                slug=getattr(self.server,'preview_slug',None)
                if not slug or obj.get('slug')!=slug: raise ConvertError('Cần biên dịch lại đề.')
                mode=obj.get('mode','new'); old=obj.get('bank'); config=cloud_config(); token=obj.get('accessToken')
                if mode not in ('new','replace','supplement'): raise ConvertError('Chế độ không hợp lệ.')
                if mode!='new':
                    from bank_editor import get_bank, same_questions
                    _,_,old_doc=get_bank(config,token,old)
                    if mode=='supplement':
                        new_doc=json.loads((PREVIEW/'latex'/'exams'/slug/'exam.json').read_text(encoding='utf-8'))
                        new_doc['scoring'],_=scoring_info(new_doc['questions'],obj.get('scoring'))
                        if not same_questions(old_doc,new_doc): raise ConvertError('Nội dung/đáp án/cách chấm thay đổi. Hãy giữ nguyên đề gốc khi bổ sung lời giải, hoặc chọn thay phiên bản.')
                        if any(a.get('solution') and not b.get('solution') for a,b in zip(old_doc['questions'],new_doc['questions'])): raise ConvertError('File mới làm mất lời giải đã có; hãy bổ sung đầy đủ vào file TeX.')
                        if not any(q.get('solution') for q in new_doc['questions']): raise ConvertError('File mới chưa có lời giải.')
                bid=drive_publish(PREVIEW/'latex'/'exams'/slug,slug,obj.get('scoring'),obj.get('ackNonTen'),cloud_config(),obj.get('accessToken'),WORK/'source.zip')
                if mode!='new':
                    from drive_store import rpc
                    if mode=='supplement':
                        rpc(config,token,'ch1_bank_supplement',{'p_old':old,'p_new':bid});bid=old
                    else: rpc(config,token,'ch1_bank_archive',{'p_bank':old})
                return self.respond({'id':bid})
            if route=='/api/drive-pdf':
                from drive_store import publish_pdf
                fid=publish_pdf(base64.b64decode(obj['data'],validate=True),obj['title'],obj['className'],obj['week'],cloud_config(),obj.get('accessToken'),obj['importKey'])
                return self.respond({'id':fid})
            raise ConvertError('Đường dẫn không hợp lệ.')
        except (Exception,) as e: return self.respond({'error':str(e)},400)

if __name__=='__main__':
    try:
        server=HTTPServer((HOST,PORT),Handler); url=f'http://{HOST}:{PORT}/'; print('Toán 2503 Local LaTeX · '+url+'\nCtrl+C để thoát. Không đóng cửa sổ này trong khi biên dịch.'); 
        if '--no-browser' not in sys.argv: threading.Timer(.5,lambda:webbrowser.open(url)).start()
        server.serve_forever()
    except KeyboardInterrupt: pass
    finally: TMP.cleanup()
