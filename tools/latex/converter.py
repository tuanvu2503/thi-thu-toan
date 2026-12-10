"""Local-only converter for trusted teacher-owned ex_test sources. Python 3.10+."""
import argparse, hashlib, json, os, re, shutil, subprocess, tempfile, zipfile
from pathlib import Path
from collections import Counter

DEFAULT = r'''\usepackage{amsmath,amssymb,graphicx,xcolor,tikz,pgfplots,tkz-tab,tkz-euclide,tikz-3dplot,tabularray}
\usetikzlibrary{calc,angles,quotes,arrows.meta,intersections,patterns,positioning,decorations.pathmorphing,decorations.markings,shapes.geometric,3d}
\pgfplotsset{compat=1.18}
'''
class ConvertError(Exception): pass

def normalize_tex_newlines(s):
    """Normalize source line endings before parsing or writing TeX on any OS."""
    return s.replace("\r\n", "\n").replace("\r", "\n")

def uncomment(s):
    s=normalize_tex_newlines(s)
    return re.sub(r'(?<!\\)(?:\\\\)*%[^\n]*(?:\n|$)', lambda m: m.group().split('%')[0], s)

def group(s, i, opening='{', closing='}'):
    while i < len(s) and s[i].isspace(): i += 1
    if i >= len(s) or s[i] != opening: raise ConvertError(f'Thiếu nhóm {opening} tại: {s[i:i+60]}')
    start=i+1; depth=1; i+=1
    while i<len(s):
        if s[i]=='\\' and i+1<len(s) and s[i+1] in '{}[]%': i+=2; continue
        if s[i]==opening: depth+=1
        elif s[i]==closing:
            depth-=1
            if depth==0: return s[start:i],i+1
        i+=1
    raise ConvertError('Nhóm LaTeX chưa đóng.')

def optional(s,i):
    while i<len(s) and s[i].isspace(): i+=1
    return group(s,i,'[',']')[1] if i<len(s) and s[i]=='[' else i

def within(root, path):
    p=(root/path).resolve()
    if not p.is_relative_to(root.resolve()): raise ConvertError('Đường dẫn nằm ngoài thư mục nguồn.')
    return p

def unpack(src, root):
    if src.suffix.lower()=='.tex': return src.resolve(),src.resolve().parent
    if src.suffix.lower()!='.zip': raise ConvertError('Chỉ nhận .tex hoặc .zip.')
    with zipfile.ZipFile(src) as z:
        infos=z.infolist()
        if len(infos)>1500 or sum(x.file_size for x in infos)>100*1024**2: raise ConvertError('ZIP vượt giới hạn 100 MB/1500 file.')
        for x in infos:
            p=within(root, x.filename)
            if x.is_dir(): p.mkdir(parents=True,exist_ok=True); continue
            p.parent.mkdir(parents=True,exist_ok=True); p.write_bytes(z.read(x))
    mains=list(root.rglob('main.tex'))
    if not mains: mains=[p for p in root.rglob('*.tex') if p.name not in ('tikz-preamble.tex','preamble.tex')]
    if len(mains)!=1: raise ConvertError('ZIP cần đúng một main.tex (hoặc đúng một file đề .tex).')
    return mains[0],mains[0].parent

def read_source(p,root,seen=()):
    if p in seen or len(seen)>15: raise ConvertError('Lỗi lặp hoặc quá sâu trong \\input.')
    s=uncomment(p.read_text(encoding='utf-8-sig'))
    def repl(m):
        name=m.group(1); name=name if Path(name).suffix else name+'.tex'
        return read_source(within(root,name),root,seen+(p,))
    return re.sub(r'\\(?:input|include)\s*\{([^{}]+)\}', repl,s)

def top_commands(s):
    # Only at brace depth zero; skip TikZ contents and math environments' nested groups.
    i=0; depth=0; tikz=0
    while i<len(s):
        if s[i]=='\\':
            m=re.match(r'\\([A-Za-z@]+|.)',s[i:])
            if not m: break
            name=m.group(1); end=i+len(m.group())
            if name in ('begin','end'):
                em=re.match(r'\s*\{tikzpicture\}',s[end:])
                if em: tikz+=1 if name=='begin' else -1; i=end+len(em.group()); continue
            if not depth and not tikz: yield name,i,end
            i=end; continue
        if s[i]=='{': depth+=1
        if s[i]=='}': depth-=1
        i+=1

def lift_immini_choices(b):
    """Only move a complete choice from the text side of a top-level immini."""
    edits=[]; lifted=[]
    for name,a,e in top_commands(b):
        if name!='immini': continue
        first_start=optional(b,e); left,first_end=group(b,first_start)
        right,end=group(b,first_end)
        cmds=[(n,i,j) for n,i,j in top_commands(left) if n in ('choice','choiceTF','shortans')]
        if not cmds: continue
        if len(cmds)!=1: raise ConvertError('Nhiều khối đáp án trong immini.')
        n,i,j=cmds[0]; k=optional(left,j)
        for _ in range(1 if n=='shortans' else 4): _,k=group(left,k)
        if left[k:].strip(): raise ConvertError('Còn văn bản sau đáp án trong immini; cần kiểm tra bố cục.')
        # Preserve original optional arguments, stem and illustration. UI renders choices underneath.
        prefix=b[a:first_start]
        edits.append((a,end,prefix+'{'+left[:i].rstrip()+'}{'+right+'}'))
        lifted.append(left[i:k])
    if len(lifted)>1: raise ConvertError('Nhiều immini chứa đáp án.')
    for a,e,rep in reversed(edits): b=b[:a]+rep+b[e:]
    if lifted:
        sols=[a for n,a,e in top_commands(b) if n=='loigiai']
        at=sols[0] if sols else len(b)
        b=b[:at]+'\n'+lifted[0]+'\n'+b[at:]
    return b

def parse(s):
    body=s.split(r'\begin{document}',1)[-1].split(r'\end{document}',1)[0]
    matches=list(re.finditer(r'\\begin\{ex\}(.*?)\\end\{ex\}',body,re.S))
    if not matches: raise ConvertError('Không tìm thấy môi trường ex.')
    if len(matches)!=len(re.findall(r'\\begin\{ex\}',body)): raise ConvertError('Môi trường ex chưa đóng hoặc lồng nhau.')
    result=[]
    for n,m in enumerate(matches,1):
        try:
            b=m.group(1).strip(); b=b[optional(b,0):]; b=lift_immini_choices(b); cmds=list(top_commands(b));
            relevant=[(name,a,e) for name,a,e in cmds if name.startswith('choice') or name in ('shortans','loigiai')]
            if any(name not in ('choice','choiceTF','shortans','loigiai') for name,a,e in relevant): raise ConvertError('Biến thể choice chưa được hỗ trợ.')
            parts=[x for x in relevant if x[0]!='loigiai']; sols=[x for x in relevant if x[0]=='loigiai']
            if len(parts)>1 or len(sols)>1: raise ConvertError('Nhiều khối đáp án/lời giải.')
            q={'id':str(n),'kind':'essay','stem':b[:min([x[1] for x in relevant],default=len(b))].strip(),'options':[],'answer':None,'solution':''}
            if sols:
                q['solution'],end=group(b,sols[0][2]);
                if b[end:].strip(): raise ConvertError('Nội dung thừa sau loigiai.')
            if parts:
                name,a,e=parts[0]; e=optional(b,e); q['kind']={'choice':'mc','choiceTF':'tf','shortans':'short'}[name]
                if name=='shortans':
                    ans,e=group(b,e); q['answer']=ans.strip().strip('$').strip()
                    if not q['answer']: raise ConvertError('Đáp án ngắn rỗng.')
                else:
                    marks=[]
                    for j in range(4):
                        opt,e=group(b,e); match=re.match(r'\s*\\True\b\s*',opt); marks.append(bool(match)); q['options'].append(opt[match.end():] if match else opt)
                    if name=='choice' and sum(marks)!=1: raise ConvertError('choice phải có đúng một \\True.')
                    q['answer']=marks.index(True) if name=='choice' else marks
                if b[e:(sols[0][1] if sols else len(b))].strip(): raise ConvertError('Nội dung thừa sau đáp án.')
            if not q['stem']: raise ConvertError('Câu hỏi rỗng.')
            if re.search(r'\\(?:True|shortans|loigiai|choice\w*)\b',q['stem']+' '.join(q['options'])): raise ConvertError('Còn macro đáp án chưa tách.')
            result.append(q)
        except ConvertError as e: raise ConvertError(f'Câu {n}: {e}') from e
    return result

# Keep the list counter across math, illustrations and immini splits.  Run before
# nodes() splits the LaTeX fragment into text/image/row nodes.
_ITEMCHOICE_TOKENS = re.compile(
    r'(?P<protected>\$\$.*?\$\$|(?<!\\)\$(?:\\.|[^$])*?\$|'
    r'\\\[.*?\\\]|\\\(.*?\\\)|'
    r'\\begin\{(?P<opaque>tikzpicture|tblr|tabular|align\*?|equation\*?)\}.*?\\end\{(?P=opaque)\})|'
    r'(?P<env>\\(?P<action>begin|end)\s*\{(?P<list>itemchoice|itemize|enumerate)\})|'
    r'(?P<item>\\item(?:ch)?\b)|(?P<escaped>\\\\)', re.S)

def label_itemchoice(s):
    """Preserve ex_test's alphabetic item labels in schema-1 text nodes."""
    stack=[]; parts=[]; pos=0
    while (m:=_ITEMCHOICE_TOKENS.search(s,pos)):
        parts.append(s[pos:m.start()]); pos=m.end(); token=m.group()
        if m.group('env'):
            env=m.group('list'); action=m.group('action')
            if action=='begin':
                stack.append([env,0])
                if env=='itemchoice':
                    # Ignore optional layout parameters, just as text() did.
                    pos=optional(s,pos); token='\n'
            elif stack and stack[-1][0]==env:
                stack.pop()
                if env=='itemchoice': token='\n'
        elif m.group('item') and stack and stack[-1][0]=='itemchoice':
            stack[-1][1]+=1; n=stack[-1][1]; label=''
            while n:
                n,r=divmod(n-1,26); label=chr(97+r)+label
            token='\n'+label+') '
            # Avoid doubling the source whitespace after \itemch.
            while pos<len(s) and s[pos] in ' \t\r\n': pos+=1
        parts.append(token)
    parts.append(s[pos:]); return ''.join(parts)

# Preserve math while recognizing explicit column breaks in rendered text.
_MATH_PARTS = re.compile(r'(\$\$.*?\$\$|(?<!\\)\$(?:\\.|[^$])*?\$|\\\[.*?\\\]|\\\(.*?\\\)|\\begin\{align\*?\}.*?\\end\{align\*?\})', re.S)

def multicols_nodes(nodes, count):
    """Two columns with explicit breaks or two visual blocks (with captions).
    Other layouts fall back to reading order, never discard question content.
    Keep the existing row/left/right schema so Drive and editors still work.
    """
    groups=[[]]
    for n in nodes:
        if n['type']!='text': groups[-1].append(n); continue
        pieces=['']
        for i,part in enumerate(_MATH_PARTS.split(n['text'])):
            bits=[part] if i%2 else re.split(r'\\columnbreak\b(?:\s*\[[^\]]*\])?',part)
            pieces[-1]+=bits[0]; pieces.extend(bits[1:])
        for j,piece in enumerate(pieces):
            if j: groups.append([])
            if piece.strip(): groups[-1].append({'type':'text','text':piece})
    if count==2 and len(groups)==2 and all(groups):
        return [{'type':'row','layout':'multicols','left':groups[0],'right':groups[1]}]
    if count==2 and len(groups)==1:
        g=groups[0]; visual=[i for i,n in enumerate(g) if n['type'] in ('image','row')]
        if len(visual)==2:
            cut=visual[1]
            return [{'type':'row','layout':'multicols','left':g[:cut],'right':g[cut:]}]
    return [n for g in groups for n in g]

class Renderer:
    def __init__(self,root,out,engine,preamble,image_profile=None,image_report=None):
        self.root=root; self.out=out; self.engine=engine; self.preamble=preamble; self.assets=out/'assets'; self.assets.mkdir(); self.warnings=[]; self.cache={}; self.image_profile=image_profile; self.image_report=image_report; self.image_cache={}
    def finish_image(self,path,pdf=None):
        if self.image_profile is not None:
            from optimizer import optimize_asset
            path,info=optimize_asset(path,self.image_profile,pdf)
            if self.image_report is not None: self.image_report.append(info)
        return "assets/"+path.name
    def run(self,args,cwd):
        try:
            p=subprocess.run(args,cwd=cwd,capture_output=True,timeout=90,encoding='utf-8',errors='replace')
        except (OSError,subprocess.TimeoutExpired) as e: raise ConvertError(f'Không chạy được {args[0]}: {e}') from e
        if p.returncode:
            output=p.stdout+'\n'+p.stderr
            # TeX often emits thousands of lines while loading packages. Show
            # the actual error first, even when font/cleanup output follows it.
            lines=output.splitlines()
            errors=[i for i,line in enumerate(lines) if line.startswith('!')]
            if errors:
                i=errors[0]; detail='\n'.join(lines[i:i+14])
                output=detail+'\n\n--- Cuối nhật ký ---\n'+output[-2600:]
            else: output=output[-2600:]
            raise ConvertError(f'{args[0]} lỗi:\n'+output)
    def tikz(self,code):
        # Use LF internally; Windows text-mode writes must not turn CRLF into CRCRLF.
        code=normalize_tex_newlines(code)
        preamble=normalize_tex_newlines(self.preamble)
        key=hashlib.sha256((self.engine+preamble+code).encode()).hexdigest()[:20]
        if key in self.cache: return self.cache[key]
        with tempfile.TemporaryDirectory(prefix='ch1-tikz-') as td:
            work=Path(td); tex=work/'figure.tex'
            font=r'\usepackage[T5]{fontenc}\usepackage[utf8]{inputenc}' if self.engine=='pdflatex' else r'\usepackage{fontspec}\setmainfont{Latin Modern Roman}'
            tex.write_bytes(('\\documentclass[border=4pt]{standalone}\n'+font+'\n'+preamble+'\n\\begin{document}\n'+code+'\n\\end{document}\n').encode('utf-8'))
            # Trusted source only. Source-relative .sty/graphics are available via TEXINPUTS.
            if not shutil.which(self.engine): raise ConvertError('Không tìm thấy '+self.engine+' trong PATH của TeX Live.')
            self.run([self.engine,'-no-shell-escape','-interaction=nonstopmode','-halt-on-error','-output-directory='+str(work),str(tex)],self.root)
            pdf=work/'figure.pdf'; svg=self.assets/(key+'.svg'); png=self.assets/(key+'.png')
            errors=[]
            commands=[['dvisvgm','--pdf','--no-fonts','--output='+str(svg),str(pdf)],['pdftocairo','-svg',str(pdf),str(svg)]]
            # Prefer the tested Poppler route for mixed bitmap/vector tables.
            if r'\includegraphics' in code: commands.reverse()
            for cmd in commands:
                if not shutil.which(cmd[0]): continue
                try:
                    self.run(cmd,work)
                except ConvertError as e: errors.append(str(e)); svg.unlink(missing_ok=True); continue
                if svg.is_file() and svg.stat().st_size: self.cache[key]=self.finish_image(svg,pdf); return self.cache[key]
            if shutil.which('pdftoppm'):
                self.run(['pdftoppm','-singlefile','-r','600','-png',str(pdf),str(png.with_suffix(''))],work)
                self.cache[key]=self.finish_image(png); return self.cache[key]
            raise ConvertError('Cần dvisvgm (PDF support/Ghostscript), pdftocairo hoặc pdftoppm. '+' '.join(errors))
    def image_path(self,name):
        candidates=[name] if Path(name).suffix else [name+x for x in ('.png','.jpg','.jpeg','.pdf')]
        for folder in ('','images','figures','hinh'):
            for x in candidates:
                p=within(self.root,Path(folder)/x)
                if p.is_file(): return p
        raise ConvertError('Không tìm thấy hình: '+name+' (chọn ảnh riêng trong cổng đăng đề hoặc dùng ZIP đúng đường dẫn).')
    def image(self,name):
        p=self.image_path(name)
        ext=p.suffix.lower(); data=p.read_bytes(); key=hashlib.sha256(data).hexdigest()[:20]
        if (key,ext) in self.image_cache: return self.image_cache[key,ext]
        if ext in ('.png','.jpg','.jpeg','.webp'):
            out=self.assets/(key+ext); out.write_bytes(data); self.image_cache[key,ext]=self.finish_image(out); return self.image_cache[key,ext]
        if ext=='.pdf' and shutil.which('pdftocairo'):
            out=self.assets/(key+'.svg'); self.run(['pdftocairo','-svg','-f','1','-l','1',str(p),str(out)],self.root); self.image_cache[key,ext]=self.finish_image(out,p); return self.image_cache[key,ext]
        raise ConvertError('Ảnh chỉ hỗ trợ PNG/JPG/WebP; PDF cần pdftocairo: '+name)
    def nodes(self,s):
        s=label_itemchoice(s)
        s=re.sub(r'\{\\centering\s*(?=\\begin\{(?:tblr|tabular)\})','',s)
        s=re.sub(r'(\\end\{(?:tblr|tabular)\})\s*\\par\s*\}',r'\1',s)
        nodes=[]; pos=0; pattern=r'\\begin\s*\{multicols\*?\}|\\begin\{(?:tikzpicture|tblr|tabular)\}|\\includegraphics\*?\b|\\immini\b'
        for_loop=0
        while (m:=re.search(pattern,s[pos:])):
            a=pos+m.start(); e=pos+m.end(); self.text(nodes,s[pos:a]); token=m.group()
            if re.fullmatch(r'\\begin\s*\{multicols\*?\}',token):
                count,e=group(s,e)
                if not re.fullmatch(r'\s*\d+\s*',count): raise ConvertError('Số cột multicols phải là số nguyên.')
                # Optional multicols heading is real content, not spacing.
                heading=''; start=e
                while start<len(s) and s[start].isspace(): start+=1
                if start<len(s) and s[start]=='[':
                    heading,start=group(s,start,'[',']')
                    start=optional(s,start) # optional minimum-space argument
                depth=1
                for marker in re.finditer(r'\\(begin|end)\s*\{multicols\*?\}',s[start:]):
                    depth+=1 if marker.group(1)=='begin' else -1
                    if depth==0:
                        end=start+marker.start(); pos=start+marker.end(); break
                else: raise ConvertError('Thiếu \\end{multicols}.')
                if heading: nodes.extend(self.nodes(heading))
                nodes.extend(multicols_nodes(self.nodes(s[start:end]),int(count)))
            elif token.startswith(r'\begin'):
                env=token.split('{')[1][:-1]; closing=r'\end{'+env+'}'
                end=s.find(closing,e)
                if end<0: raise ConvertError('Thiếu '+closing+'.')
                pos=end+len(closing); code=s[a:pos]
                if env!='tikzpicture':
                    code=r'\begin{minipage}{16cm}\centering '+code+r'\end{minipage}'
                nodes.append({'type':'image','src':self.tikz(code),'alt':'Hình vẽ TikZ' if env=='tikzpicture' else 'Bảng LaTeX / bố cục hình'})
            elif token.startswith(r'\includegraphics'):
                name,pos=group(s,optional(s,e)); name=name.strip(); nodes.append({'type':'image','src':self.image(name),'alt':'Hình minh họa'})
            else:
                first,e=group(s,optional(s,e)); second,pos=group(s,e); nodes.append({'type':'row','left':self.nodes(first),'right':self.nodes(second)})
        self.text(nodes,s[pos:]); return nodes
    def text(self,nodes,s):
        # Keep math and alignment syntax intact; translate common ex_test math macros.
        def math_macros(x):
            pattern=r'\\(?:heva|hoac)\b'
            pos=0
            while (m:=re.search(pattern,x[pos:])):
                a=pos+m.start(); e=pos+m.end(); body,end=group(x,e)
                body=math_macros(body)
                delimiter=r'\{' if m.group().endswith('heva') else '['
                rep=r'\left'+delimiter+r'\begin{aligned}'+body+r'\end{aligned}\right.'
                x=x[:a]+rep+x[end:]; pos=a+len(rep)
            return x
        chunks=re.split(r'(\$\$.*?\$\$|(?<!\\)\$(?:\\.|[^$])*?\$|\\\[.*?\\\]|\\\(.*?\\\)|\\begin\{align\*?\}.*?\\end\{align\*?\})',s,flags=re.S)
        for i,t in enumerate(chunks):
            if i%2: chunks[i]=math_macros(t); continue
            t=re.sub(r'\\(?:begin|end)\{(?:center|flushleft|flushright|enumerate|itemize|itemchoice)\}(?:\[[^\]]*\])?', '\n',t)
            t=re.sub(r'\\item(?:ch)?\b','\n• ',t)
            t=re.sub(r'\\(?:vspace|hspace)\*?\s*\{[^{}]*\}', ' ',t)
            t=re.sub(r'\\(?:noindent|centering|hfill|smallskip|medskip|bigskip|par)\b',' ',t)
            t=re.sub(r'\\(?:textbf|textit|emph)\{([^{}]*)\}',r'\1',t)
            t=re.sub(r'\\\\(?:\[[^\]]*\])?', '\n',t)
            t=t.replace(r'\lq\lq','“').replace(r'\rq\rq','”').replace(r'\&','&').replace(r'\%','%')
            chunks[i]=t
        s=''.join(chunks).strip()
        if s: nodes.append({'type':'text','text':s})

def convert(src,out,title,minutes=45,engine='pdflatex',public_answers=False,preamble_path=None,image_profile=None,image_report=None):
    src=Path(src).resolve(); out=Path(out).resolve()
    if out.exists(): raise ConvertError('Thư mục kết quả đã tồn tại: '+str(out))
    if minutes is not None and (type(minutes) is not int or not 1<=minutes<=300): raise ConvertError('Thời gian phải từ 1 đến 300 phút.')
    with tempfile.TemporaryDirectory(prefix='ch1-input-') as tmp:
        main,root=unpack(src,Path(tmp)); source=read_source(main,root); questions=parse(source)
        pre=DEFAULT
        # Explicit extra preamble for custom TikZ packages/macros. A full document's arbitrary preamble is not auto-executed.
        extra=Path(preamble_path) if preamble_path else root/'tikz-preamble.tex'
        extra_text=extra.read_text(encoding='utf-8-sig') if extra.is_file() else ''
        # Only allow explicitly supported packages from the teacher's source;
        # do not execute the original document's arbitrary preamble.
        def declares_fontawesome(text):
            return any('fontawesome5' in [name.strip() for name in m.group(1).split(',')]
                       for m in re.finditer(r'\\(?:usepackage|RequirePackage)\s*(?:\[[^\]]*\]\s*)?\{([^{}]+)\}',text))
        if declares_fontawesome(source.split(r'\begin{document}',1)[0]) and not declares_fontawesome(uncomment(extra_text)):
            pre+='\n'+r'\usepackage{fontawesome5}'
        if extra_text: pre+='\n'+extra_text
        out.mkdir(parents=True)
        try:
            r=Renderer(root,out,engine,pre,image_profile,image_report); rendered=[]
            for q in questions:
                for fragment in [q['stem'],*q['options']]+([q['solution']] if public_answers else []):
                    for m in re.finditer(r'\\includegraphics\*?\b',fragment):
                        name,_=group(fragment,optional(fragment,m.end())); name=name.strip()
                        try: r.image_path(name)
                        except ConvertError as e: raise ConvertError('Câu '+q['id']+': '+str(e)) from e
            for q in questions:
                try:
                    x={k:q[k] for k in ('id','kind')}; x['stem']=r.nodes(q['stem']); x['options']=[r.nodes(o) for o in q['options']]
                    if public_answers: x.update(answer=q['answer'],solution=r.nodes(q['solution']))
                    rendered.append(x)
                except ConvertError as e: raise ConvertError('Câu '+q['id']+': '+str(e)) from e
            doc={'schema':1,'title':title,'minutes':minutes,'timed':minutes is not None,'publicAnswers':public_answers,'questions':rendered}
            (out/'exam.json').write_text(json.dumps(doc,ensure_ascii=False,indent=2),encoding='utf-8')
            return dict(Counter(q['kind'] for q in questions)), len(list(r.assets.iterdir()))
        except Exception:
            shutil.rmtree(out); raise

def publish(preview,site,slug):
    if not re.fullmatch(r'[a-z0-9][a-z0-9-]{0,59}',slug): raise ConvertError('Mã đề chỉ gồm a-z, 0-9 và dấu gạch ngang.')
    exams=site/'exams'; exams.mkdir(parents=True,exist_ok=True); target=exams/slug
    if target.exists(): raise ConvertError('Mã đề đã có; chọn mã mới để không ghi đè.')
    doc=json.loads((preview/'exam.json').read_text(encoding='utf-8')); catalog=site/'catalog.json'; entries=json.loads(catalog.read_text(encoding='utf-8')) if catalog.exists() else []
    shutil.copytree(preview,target)
    entries.append({'id':slug,'title':doc['title'],'minutes':doc['minutes'],'timed':doc.get('timed',doc['minutes'] is not None),'count':len(doc['questions']),'publicAnswers':doc['publicAnswers']})
    try:
        temp=catalog.with_suffix('.tmp'); temp.write_text(json.dumps(entries,ensure_ascii=False,indent=2),encoding='utf-8'); temp.replace(catalog)
    except Exception: shutil.rmtree(target); raise
    return target

if __name__=='__main__':
    p=argparse.ArgumentParser(); p.add_argument('source'); p.add_argument('--out',required=True); p.add_argument('--title',required=True); p.add_argument('--minutes',type=int,default=45); p.add_argument('--untimed',action='store_true'); p.add_argument('--engine',choices=['pdflatex','xelatex'],default='pdflatex'); p.add_argument('--preamble'); p.add_argument('--public-answers',action='store_true'); args=p.parse_args()
    try: print(convert(args.source,args.out,args.title,None if args.untimed else args.minutes,args.engine,args.public_answers,args.preamble))
    except (ConvertError,OSError,zipfile.BadZipFile) as e: p.exit(1,str(e)+'\n')
