"""Math Studio theory pilot. Only run trusted teacher-owned TeX locally."""
import argparse, base64, json, re, shutil, tempfile, uuid, hashlib
from pathlib import Path
from converter import Renderer, DEFAULT, group, optional, ConvertError, unpack, within, normalize_tex_newlines
import zipfile
FOLDER='1QhY1aOxxpCd_EK78Aqy9HIm5n21w5vuC'
LIMIT=12*1024*1024
BLOCKS={'dinhnghia':'Định nghĩa','dinhly':'Định lý','vidu':'Ví dụ','ghinho':'Ghi nhớ','nhanxet':'Nhận xét','tinhchat':'Tính chất','hequa':'Hệ quả','proof':'Chứng minh','loigiai':'Lời giải','itemize':'','enumerate':'','center':''}
BLOCKS.update({'dn':'Định nghĩa','dl':'Định lý','tc':'Tính chất','chuy':'Chú ý','vd':'Ví dụ','bt':'Bài tập'})
ALIASES={'dn':'dinhnghia','dl':'dinhly','tc':'tinhchat','chuy':'chuy','vd':'vidu','bt':'bt'}
PREAMBLE=r'''\usepackage{mathrsfs}
\usetikzlibrary{shapes.misc}
\providecolor{mauchinh}{HTML}{176F75}
\providecolor{mauphu}{HTML}{E1F1F0}
\providecolor{mauchu}{HTML}{173D44}
'''
MATH_ENVS={'align','align*','equation','equation*','gather','gather*','multline','multline*'}
FIGURES={'tikzpicture','tabular','tblr'}
# Preserve escaped percent signs and line boundaries.
def uncomment(s):
    s=normalize_tex_newlines(s)
    return re.sub(r'(?<!\\)(?:\\\\)*%[^\n]*',lambda m:m.group().split('%')[0],s)

def end_env(s,start,name):
    depth=1
    for m in re.finditer(r'\\(begin|end)\s*\{'+re.escape(name)+r'\}',s[start:]):
        depth+=1 if m[1]=='begin' else -1
        if depth==0:return start+m.start(),start+m.end()
    raise ConvertError('Thiếu \\end{'+name+'}')

def math_macros(s):
    pos=0
    while (m:=re.search(r'\\(heva|hoac)\b',s[pos:])):
        a=pos+m.start(); b=pos+m.end(); v,end=group(s,b)
        rep=r'\left'+(r'\{' if m[1]=='heva' else '[')+r'\begin{aligned}'+math_macros(v)+r'\end{aligned}\right.'
        s=s[:a]+rep+s[end:];pos=a+len(rep)
    return s

class Parser:
    def __init__(self,renderer):self.r=renderer
    def parse(self,s,depth=0,list_mode=False):
        if depth>12:raise ConvertError('Cấu trúc quá sâu')
        out=[]; buf=[]; i=0; items=[]; started=False
        def flush():
            t=''.join(buf);buf.clear()
            if t.strip():out.append({'type':'text','text':t})
        def block(node_type,**kw):
            flush();out.append({'type':node_type,**kw})
        def picture(path,alt):
            raw=(self.r.out/path).read_bytes()
            ext=Path(path).suffix.lower()[1:];mime={'svg':'image/svg+xml','png':'image/png','jpg':'image/jpeg','jpeg':'image/jpeg','webp':'image/webp'}[ext]
            if len(raw)>4*1024*1024:raise ConvertError('Hình vượt 4 MiB, cần tối ưu trước')
            block('image',mime=mime,data=base64.b64encode(raw).decode('ascii'),alt=alt)
        while i<len(s):
            # Math delimiters must match, including escaped dollar signs.
            if s[i]=='$' or s.startswith((r'\(',r'\['),i):
                opening='$$' if s.startswith('$$',i) else s[i:i+2] if s[i]=='\\' else '$'
                closing={r'\(':r'\)',r'\[':r'\]'}.get(opening,opening)
                start=i+len(opening); j=start
                while j<len(s) and not s.startswith(closing,j):
                    j+=2 if s[j]=='\\' and j+1<len(s) and s[j+1] in '$\\' else 1
                if j>=len(s):raise ConvertError('Công thức chưa đóng: '+s[i:i+80])
                buf.append(opening+math_macros(s[start:j])+closing);i=j+len(closing);continue
            if s[i]=='\\':
                m=re.match(r'\\([A-Za-z@]+|.)',s[i:]);name=m[1]; j=i+len(m[0]);
                if name in ('section','subsection','subsubsection','chapter','title'):
                    if s[j:j+1]=='*':j+=1
                    j=optional(s,j); title,i=group(s,j);block('heading',level=2 if name in ('chapter','section','title') else 3,text=title);continue
                if name=='begin':
                    env,j=group(s,j);a,b=end_env(s,j,env)
                    if env in MATH_ENVS:
                        buf.append(r'\['+r'\begin{aligned}'+math_macros(s[j:a])+r'\end{aligned}'+r'\]');i=b;continue
                    if env in ('itemize','enumerate','enumEX'):
                        cols=1;start=optional(s,j)
                        if env=='enumEX':
                            val,start=group(s,start)
                            if not val.strip().isdigit() or not 1<=int(val)<=6:raise ConvertError('enumEX cần số cột từ 1 đến 6')
                            cols=int(val)
                        block('list',ordered=env!='itemize',columns=cols,items=self.parse(s[start:a],depth+1,True));i=b;continue
                    if env in FIGURES:
                        code=s[i:b]
                        if env!='tikzpicture':code=r'\begin{minipage}{16cm}\centering '+code+r'\end{minipage}'
                        picture(self.r.tikz(code),'Hình TikZ' if env=='tikzpicture' else 'Bảng LaTeX');i=b;continue
                    if env not in BLOCKS:raise ConvertError('Chưa hỗ trợ môi trường '+env)
                    start=j; label=BLOCKS[env]
                    if env not in ('center','itemize','enumerate'):
                        k=optional(s,j)
                        if s[j:].lstrip().startswith('['):label+=' — '+s[j:k].strip()[1:-1];start=k
                    if env=='center':flush();out.extend(self.parse(s[start:a],depth+1))
                    else:block('block',kind=ALIASES.get(env,env),label=label,children=self.parse(s[start:a],depth+1))
                    i=b;continue
                if name=='loigiai':
                    v,i=group(s,j);block('block',kind='loigiai',label='Lời giải',children=self.parse(v,depth+1));continue
                if name=='includegraphics':
                    if s[j:j+1]=='*':j+=1
                    v,i=group(s,optional(s,j));picture(self.r.image(v.strip()),'Hình minh họa');continue
                if name=='immini':
                    v,j=group(s,optional(s,j));w,i=group(s,j);block('columns',left=self.parse(v,depth+1),right=self.parse(w,depth+1));continue
                if name in ('textbf','textit','emph','underline'):
                    v,i=group(s,j);# Retain text; inline typography is secondary in the pilot.
                    if re.search(r'\\(begin|includegraphics|section)',v):raise ConvertError('Định dạng lồng không hỗ trợ')
                    block('emphasis',style={'textbf':'bold','textit':'italic','emph':'italic','underline':'underline'}[name],text=math_macros(v));continue
                if name=='item':
                    if not list_mode:raise ConvertError('\\item nằm ngoài danh sách')
                    flush()
                    if started:items.append(out)
                    elif out:raise ConvertError('Nội dung trước item đầu tiên')
                    out=[];started=True;i=optional(s,j)
                    if s[j:].lstrip().startswith('['):raise ConvertError('Chưa hỗ trợ nhãn item tùy chỉnh')
                    continue
                if name in ('par','smallskip','medskip','bigskip','\\'):buf.append('\n\n');i=optional(s,j);continue
                if name in ('noindent','centering','hfill','maketitle'):i=j;continue
                if name in ('vspace','hspace'):
                    if s[j:j+1]=='*':j+=1
                    _,i=group(s,j);buf.append(' ');continue
                if name in ('%','&','#','_','{','}',' '):buf.append(name);i=j;continue
                if name=='$':buf.append(r'\$');i=j;continue
                raise ConvertError('Chưa hỗ trợ lệnh ngoài công thức: \\'+name+' (hãy điều chỉnh mẫu hoặc dùng PDF)')
            buf.append(s[i]);i+=1
        flush()
        if list_mode:
            if not started:raise ConvertError('Danh sách không có item')
            items.append(out);return items
        return out

def expand(s, root, seen=()):
    if len(seen)>15:raise ConvertError('File phụ lồng quá sâu')
    def replace(m):
        name=m[1];name=name if Path(name).suffix else name+'.tex'
        p=within(root,name)
        if p in seen:raise ConvertError('File phụ bị lặp')
        return expand(uncomment(p.read_text(encoding='utf-8-sig')),root,seen+(p,))
    return re.sub(r'\\(?:input|include)\s*\{([^{}]+)\}',replace,s)

def compile_file(source,out,engine='pdflatex'):
    source=Path(source).resolve();out=Path(out).resolve()
    if source.suffix.lower() not in ('.tex','.zip') or source.stat().st_size>30*1024*1024:raise ConvertError('Chọn file .tex UTF-8 hoặc ZIP tối đa 30 MiB')
    if out.exists():raise ConvertError('Thư mục kết quả đã tồn tại')
    with tempfile.TemporaryDirectory() as td:
        tmp=Path(td);main,root=unpack(source,tmp/'input')
        raw=main.read_bytes();s=uncomment(raw.decode('utf-8-sig'))
        if len(raw)>1024*1024:raise ConvertError('File TeX chính vượt 1 MiB')
        if r'\begin{document}' in s:
            if r'\end{document}' not in s:raise ConvertError('Thiếu end document')
            s=s.split(r'\begin{document}',1)[1].split(r'\end{document}',1)[0]
        elif r'\documentclass' in s:raise ConvertError('Thiếu begin document')
        s=expand(s,root,(main,))
        if len(s)>1024*1024:raise ConvertError('Nội dung TeX sau khi ghép quá lớn')
        extra=root/'tikz-preamble.tex';pre=DEFAULT+PREAMBLE+('\n'+extra.read_text(encoding='utf-8-sig') if extra.is_file() else '')
        r=Renderer(root,tmp,engine,pre)
        nodes=Parser(r).parse(s)
        if not nodes:raise ConvertError('Bài không có nội dung')
        doc={'schema':'math-studio-theory/1','source_sha256':hashlib.sha256(raw).hexdigest(),'nodes':nodes}
        data=json.dumps(doc,ensure_ascii=False,separators=(',',':')).encode('utf-8')
        if len(data)>LIMIT:raise ConvertError('Bài vượt 12 MiB, hãy chia nhỏ')
        out.mkdir(parents=True,exist_ok=False);(out/'source.tex').write_bytes(raw);(out/'lesson.json').write_bytes(data)
        # Preserve all original project inputs, not only the expanded web result.
        if source.suffix.lower()=='.zip':shutil.copy2(source,out/'source.zip')
    return doc

def upload(out):
    from drive_store import drive_service,put
    svc=drive_service();f=svc.files().get(fileId=FOLDER,fields='id,name,trashed,mimeType,capabilities(canAddChildren)',supportsAllDrives=True).execute()
    if f.get('trashed') or f.get('mimeType')!='application/vnd.google-apps.folder' or not f.get('capabilities',{}).get('canAddChildren'):raise ConvertError('Không có quyền ghi đúng thư mục Drive. Không tải sang thư mục khác.')
    # Content-addressed filenames and checksum verification in existing helper.
    links=[]
    for name,mime in [('source.tex','application/x-tex'),('lesson.json','application/json')]+([('source.zip','application/zip')] if (out/'source.zip').exists() else []):
        fid=put(svc,FOLDER,name,(out/name).read_bytes(),mime)
        meta=svc.files().get(fileId=fid,fields='parents,trashed').execute()
        if meta.get('trashed') or FOLDER not in meta.get('parents',[]):raise ConvertError('File không nằm đúng thư mục đích')
        links.append('https://drive.google.com/file/d/'+fid+'/view')
    (out/'LINK-DRIVE.txt').write_text('Nguon LaTeX: '+links[0]+'\nBai hoc JSON: '+links[1]+'\n'+('Goi nguon: '+links[2]+'\n' if len(links)>2 else ''),encoding='utf-8')
    return links

def gui():
    import tkinter as tk
    from tkinter import filedialog,messagebox
    root=tk.Tk();root.withdraw()
    p=filedialog.askopenfilename(title='Chọn LaTeX lý thuyết tin cậy',filetypes=[('LaTeX','*.tex')]);
    if not p:return
    out=Path(p).parent/('MathStudio-Theory-'+uuid.uuid4().hex[:10])
    try:
        compile_file(p,out)
        if messagebox.askyesno('Đã biên dịch','Đã tạo source.tex và lesson.json. Tải lên đúng thư mục Drive đã chỉ định bằng OAuth hiện có?'):
            try:upload(out);messagebox.showinfo('Đã tải','Mở LINK-DRIVE.txt để lấy hai liên kết.');
            except Exception as ex:messagebox.showwarning('Drive chưa tải được','Không đổi thư mục đích. Hãy tự tải hai file vào thư mục Drive đã chỉ định.\n'+str(ex)[:700])
        import os
        os.startfile(out) if os.name=='nt' else print(out)
    except Exception as ex:messagebox.showerror('Không biên dịch được',str(ex)[:4000]);raise
if __name__=='__main__':
    ap=argparse.ArgumentParser();ap.add_argument('source',nargs='?');ap.add_argument('--out');ap.add_argument('--engine',choices=['pdflatex','xelatex','lualatex'],default='pdflatex');ap.add_argument('--upload',action='store_true');args=ap.parse_args()
    if not args.source:gui()
    else:
        out=Path(args.out) if args.out else Path(args.source).parent/('MathStudio-Theory-'+uuid.uuid4().hex[:10]);compile_file(args.source,out,args.engine);print(out)
        if args.upload:print('\n'.join(upload(out)))
