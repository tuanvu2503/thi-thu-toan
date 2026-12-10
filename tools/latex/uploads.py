"""Prepare a trusted teacher's separate TeX and raster image uploads."""
import base64
import binascii
import re
from pathlib import Path, PurePosixPath
from converter import ConvertError, group, optional, parse, uncomment, within

LIMIT = 30 * 1024**2
EXTS = {'.png', '.jpg', '.jpeg'}

def decode(data):
    try:
        if not isinstance(data, str): raise ValueError()
        return base64.b64decode(data, validate=True)
    except (ValueError, binascii.Error) as e:
        raise ConvertError('Dữ liệu tệp tải lên không hợp lệ.') from e

def filename(name):
    if not isinstance(name, str) or not name or len(name)>240 or re.search(r'[\\/:*?"<>|\x00-\x1f]',name) or name in ('.','..') or name.endswith((' ','.')):
        raise ConvertError('Tên tệp không hợp lệ: '+str(name))
    if re.fullmatch(r'(?:con|prn|aux|nul|com[1-9]|lpt[1-9])',name.split('.')[0],re.I):
        raise ConvertError('Tên tệp không hợp lệ trên Windows: '+name)
    return name

def prepare_upload(obj, root, theory=False):
    """Return (main source, count of images matched, names of unused images)."""
    root=Path(root)
    name=filename(obj.get('filename'))
    ext=Path(name).suffix.lower()
    if ext not in ('.tex','.zip'): raise ConvertError('Chỉ hỗ trợ .tex/.zip.')
    data=decode(obj.get('data')); total=len(data)
    images=obj.get('imageFiles',[])
    if not isinstance(images,list) or len(images)>500: raise ConvertError('Chỉ chọn tối đa 500 ảnh.')
    if ext=='.zip' and images: raise ConvertError('Khi dùng ZIP, hãy để ảnh trong ZIP; không chọn thêm ảnh riêng.')
    if not data or total>LIMIT: raise ConvertError('Tổng dung lượng nguồn và ảnh tối đa 30 MB.')
    root.mkdir(parents=True,exist_ok=True)
    source=root/('source'+ext); source.write_bytes(data)
    if ext=='.zip': return source,0,[]
    available={}
    for item in images:
        if not isinstance(item,dict): raise ConvertError('Dữ liệu ảnh không hợp lệ.')
        n=filename(item.get('name')); suffix=Path(n).suffix.lower()
        if suffix not in EXTS: raise ConvertError('Chỉ nhận ảnh PNG/JPG/JPEG: '+n)
        if n.casefold() in available: raise ConvertError('Có ảnh trùng tên: '+n+'. Hãy chọn đúng một ảnh cho mỗi tên hoặc dùng ZIP giữ cấu trúc thư mục.')
        raw=decode(item.get('data')); total+=len(raw)
        if total>LIMIT: raise ConvertError('Tổng dung lượng nguồn và ảnh tối đa 30 MB.')
        if (suffix=='.png' and not raw.startswith(b'\x89PNG\r\n\x1a\n')) or (suffix!='.png' and not raw.startswith(b'\xff\xd8\xff')):
            raise ConvertError('Nội dung không đúng định dạng ảnh: '+n)
        available[n.casefold()]=(n,raw)
    try: text=uncomment(data.decode('utf-8-sig'))
    except UnicodeDecodeError as e: raise ConvertError('Hãy lưu tệp .tex với mã hóa UTF-8.') from e
    if re.search(r'\\(?:input|include)\s*\{',text):
        raise ConvertError('Đề có file LaTeX phụ (\\input/\\include). Hãy dùng ZIP chứa đầy đủ file phụ và ảnh.')
    questions=([{"id":"Lý thuyết","stem":text,"options":[],"solution":""}] if theory else parse(text))
    used=set(); missing=[]; destinations={}
    for q in questions:
        for fragment in [q['stem'],*q['options'],q['solution']]:
            for m in re.finditer(r'\\includegraphics\*?\b',fragment):
                ref,_=group(fragment,optional(fragment,m.end())); ref=ref.strip()
                rel=PurePosixPath(ref)
                if rel.is_absolute() or not rel.parts or '..' in rel.parts:
                    raise ConvertError('Đường dẫn ảnh không hợp lệ: '+ref)
                for part in rel.parts: filename(part)
                suffix=rel.suffix
                if suffix and suffix.lower() not in EXTS:
                    missing.append(f'Câu {q["id"]}: {ref} (định dạng khác PNG/JPG, hãy dùng ZIP)'); continue
                choices=[k for k in available if k==rel.name.casefold()] if suffix else [k for k in available if Path(k).stem==rel.name.casefold()]
                if len(choices)>1: raise ConvertError('Có nhiều ảnh khớp với '+ref+'. Hãy chỉ chọn một ảnh hoặc ghi rõ phần mở rộng trong LaTeX.')
                if not choices:
                    missing.append(f'Câu {q["id"]}: {ref}'+(' (PNG/JPG)' if not suffix else '')); continue
                k=choices[0]; n,raw=available[k]; used.add(k)
                dest=str(rel) if suffix else str(rel)+Path(n).suffix.lower()
                target=within(root,dest)
                if dest.casefold() in destinations and destinations[dest.casefold()]!=k:
                    raise ConvertError('Hai ảnh cùng đường dẫn: '+dest)
                destinations[dest.casefold()]=k
                target.parent.mkdir(parents=True,exist_ok=True); target.write_bytes(raw)
    if missing: raise ConvertError('Thiếu ảnh. Chọn thêm các ảnh sau ở mục 2 (hoặc dùng ZIP):\n'+'\n'.join(dict.fromkeys(missing)))
    return source,len(used),[n for k,(n,_) in available.items() if k not in used]
