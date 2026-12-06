"""Local browser interface. No network service outside 127.0.0.1, no cloud secrets."""
import sys, base64, json, mimetypes, re, secrets, unicodedata, shutil, tempfile, threading, webbrowser
from http.server import BaseHTTPRequestHandler, HTTPServer
from pathlib import Path
from urllib.parse import urlsplit, unquote
from converter import convert, publish, ConvertError, within
from scoring import DEFAULT_SCORING, scoring_info
from uploads import prepare_upload

ROOT=Path(__file__).resolve().parents[2]; SITE=ROOT/'latex'; TOKEN=secrets.token_urlsafe(32)
PAGE=Path(__file__).with_name('admin.html'); TMP=tempfile.TemporaryDirectory(prefix='ch1-admin-'); WORK=Path(TMP.name); PREVIEW=WORK/'preview'; HOST='127.0.0.1'; PORT=8765

def exam_slug(title, site):
    stem=unicodedata.normalize('NFKD',title.lower().replace('đ','d')).encode('ascii','ignore').decode()
    stem=re.sub(r'[^a-z0-9]+','-',stem).strip('-')[:40].rstrip('-') or 'de-thi'
    while True:
        slug=stem+'-'+secrets.token_hex(5)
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
                    if len(raw)>3000000: raise ConvertError('Ảnh quá lớn: '+name)
                    assets[name]=base64.b64encode(raw).decode('ascii')
            for x in v.values(): collect(x)
        elif isinstance(v,list):
            for x in v: collect(x)
    collect(doc)
    if len(json.dumps(assets).encode())>11900000: raise ConvertError('Tổng ảnh quá lớn cho bản 1.7 (khoảng 9 MB ảnh gốc).')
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
            if route=='/api/convert':
                title=str(obj.get('title','')).strip()
                if not title or len(title)>160: raise ConvertError('Nhập tên đề (tối đa 160 ký tự).')
                slug=exam_slug(title,SITE); minutes=exam_minutes(obj)
                engine=obj.get('engine','pdflatex')
                if engine not in ('pdflatex','xelatex'): raise ConvertError('Engine không hợp lệ.')
                self.server.preview_slug=None; shutil.rmtree(PREVIEW,ignore_errors=True)
                # Separate images are matched to the source paths in an isolated input directory.
                with tempfile.TemporaryDirectory(dir=WORK,prefix='upload-') as d:
                    source,matched,unused=prepare_upload(obj,Path(d))
                    view=PREVIEW/'latex'; view.mkdir(parents=True)
                    for f in ('index.html','style.css','scoring.js','runtime.js','app.js'): shutil.copy2(SITE/f,view/f)
                    out=view/'exams'/slug; counts,images=convert(source,out,title,minutes,engine,True)
                entry={'id':slug,'title':title,'minutes':minutes,'timed':minutes is not None,'count':sum(counts.values()),'publicAnswers':True}
                (view/'catalog.json').write_text(json.dumps([entry],ensure_ascii=False),encoding='utf-8')
                self.server.preview_slug=slug
                doc=json.loads((out/'exam.json').read_text(encoding='utf-8'))
                short_warnings=[]
                for i,q in enumerate((q for q in doc['questions'] if q['kind']=='short'),1):
                    ans=re.sub(r'\s+','',str(q['answer'])).replace('{,}',',')
                    ans=re.sub(r'\\(?:d?frac|tfrac)\{([^{}]+)\}\{([^{}]+)\}',r'\1/\2',ans)
                    if len(ans)>4: short_warnings.append(i)
                return self.respond({'counts':counts,'images':images,'slug':slug,'minutes':minutes,'timed':minutes is not None,'shortWarnings':short_warnings,'matchedImages':matched,'unusedImages':unused,'scoring':DEFAULT_SCORING,'url':f'/preview/latex/index.html?exam={slug}'})
            if route=='/api/scoring':
                slug=getattr(self.server,'preview_slug',None)
                if not slug or obj.get('slug')!=slug: raise ConvertError('Cần chuyển đổi đề trước.')
                p=PREVIEW/'latex'/'exams'/slug/'exam.json'
                doc=json.loads(p.read_text(encoding='utf-8'))
                doc['scoring'], info=scoring_info(doc['questions'],obj.get('scoring'))
                p.write_text(json.dumps(doc,ensure_ascii=False,indent=2),encoding='utf-8')
                return self.respond(info)
            if route=='/api/cloud-bundle':
                slug=getattr(self.server,'preview_slug',None)
                if not slug or obj.get('slug')!=slug: raise ConvertError('Cần biên dịch lại đề.')
                return self.respond(cloud_bundle(PREVIEW/'latex'/'exams'/slug,slug,obj.get('scoring'),obj.get('ackNonTen')))
            if route=='/api/publish':
                slug=getattr(self.server,'preview_slug',None)
                if not slug or obj.get('slug')!=slug: raise ConvertError('Cần chuyển đổi và xem trước lại.')
                if obj.get('confirmed') is not True: raise ConvertError('Cần xác nhận công khai đề.')
                with tempfile.TemporaryDirectory(dir=WORK) as d:
                    out=Path(d)/'exam'; out.mkdir(); (out/'assets').mkdir()
                    preview=PREVIEW/'latex'/'exams'/slug; doc=json.loads((preview/'exam.json').read_text(encoding='utf-8'))
                    doc['scoring'], info=scoring_info(doc['questions'],obj.get('scoring'))
                    if not info['isTen'] and obj.get('ackNonTen') is not True:
                        raise ConvertError(f"Tổng điểm là {info['total']:g}, khác 10. Cần xác nhận trước khi đăng.")
                    doc['publicAnswers']=obj.get('answers') is True
                    if not doc['publicAnswers']:
                        for q in doc['questions']: q.pop('answer',None); q.pop('solution',None)
                    def paths(v):
                        if isinstance(v,dict):
                            if v.get('type')=='image': yield v['src']
                            for x in v.values(): yield from paths(x)
                        elif isinstance(v,list):
                            for x in v: yield from paths(x)
                    for asset in set(paths(doc)): shutil.copy2(within(preview,asset),within(out,asset))
                    (out/'exam.json').write_text(json.dumps(doc,ensure_ascii=False,indent=2),encoding='utf-8')
                    publish(out,SITE,slug)
                return self.respond({'message':'Đã thêm đề vào mã nguồn trên máy. Chưa đưa lên GitHub.','path':f'latex/exams/{slug}/','catalog':'latex/catalog.json','total':info['total']})
            raise ConvertError('Đường dẫn không hợp lệ.')
        except (Exception,) as e: return self.respond({'error':str(e)},400)

if __name__=='__main__':
    try:
        server=HTTPServer((HOST,PORT),Handler); url=f'http://{HOST}:{PORT}/'; print('Toán 2503 Local LaTeX · '+url+'\nCtrl+C để thoát. Không đóng cửa sổ này trong khi biên dịch.'); 
        if '--no-browser' not in sys.argv: threading.Timer(.5,lambda:webbrowser.open(url)).start()
        server.serve_forever()
    except KeyboardInterrupt: pass
    finally: TMP.cleanup()
