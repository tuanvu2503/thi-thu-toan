"""Optimize generated assets, never the teacher's original uploads.
Keep normal SVGs vector; reduce embedded bitmap data before raster fallback.
"""
import base64, io, re, shutil, subprocess, tempfile
from pathlib import Path
from converter import ConvertError

PROFILES = {'sharp': (2400, 1200000), 'balanced': (1800, 600000), 'compact': (1200, 300000)}
LIMIT = 3000000
TOTAL_LIMIT = 11900000

def _pillow():
    try:
        from PIL import Image, ImageOps
        return Image, ImageOps
    except ImportError as exc:
        raise ConvertError('Cần Pillow để tối ưu ảnh lớn. Chạy CAI-TOI-UU-ANH.bat một lần, rồi biên dịch lại.') from exc

def raster(raw, profile, embedded=False):
    """Return bytes and matching extension. Keep original if no smaller candidate."""
    Image, ImageOps = _pillow()
    edge,target=PROFILES[profile]
    try:
        with Image.open(io.BytesIO(raw)) as source:
            fmt=source.format
            if getattr(source,'n_frames',1)!=1: raise ConvertError('Ảnh động/nhiều trang không được hỗ trợ khi tối ưu.')
            if source.width*source.height>50000000: raise ConvertError('Ảnh vượt 50 triệu pixel. Hãy giảm kích thước ảnh gốc.')
            im=ImageOps.exif_transpose(source).convert('RGBA' if 'A' in source.getbands() or 'transparency' in source.info else 'RGB')
        suffix={'PNG':'.png','JPEG':'.jpg','WEBP':'.webp'}.get(fmt)
        if not suffix: raise ConvertError('Định dạng ảnh không được hỗ trợ khi tối ưu.')
        best=(raw,suffix)
        for size in (edge, max(1000,int(edge*.8)), max(1000,int(edge*.65))):
            resized=im.copy(); resized.thumbnail((size,size),Image.Resampling.LANCZOS)
            candidates=[]
            def encode(format,ext,**kwargs):
                buf=io.BytesIO(); resized.save(buf,format=format,**kwargs); candidates.append((buf.getvalue(),ext))
            encode('PNG','.png',optimize=True)
            if not embedded and Image.registered_extensions().get('.webp')=='WEBP':
                encode('WEBP','.webp',lossless=True,method=4)
            # Keep line art/alpha lossless whenever it fits. Never flatten transparency.
            lossless=min(candidates,key=lambda v:len(v[0]))
            if len(lossless[0])<=target and len(lossless[0])<len(best[0]): return lossless
            if len(lossless[0])<len(best[0]): best=lossless
            if resized.mode=='RGB':
                for q in (88,78):
                    candidates=[]; encode('JPEG','.jpg',quality=q,subsampling=0,optimize=False)
                    if not embedded and Image.registered_extensions().get('.webp')=='WEBP': encode('WEBP','.webp',quality=q,method=4)
                    small=min(candidates,key=lambda v:len(v[0]))
                    if len(small[0])<len(best[0]): best=small
                    if len(best[0])<=target: return best
        return best
    except ConvertError: raise
    except Exception as exc: raise ConvertError('Không tối ưu được ảnh: '+str(exc)) from exc

# Cairo/dvisvgm output uses image tags with explicit dimensions. Preserve SVG markup
# verbatim except for embedded bitmap data; no XML rewriting or coordinate changes.
IMAGE_TAG=re.compile(rb'<(?:[\w.-]+:)?image\b[^>]*>',re.I|re.S)
DATA=re.compile(rb'(?P<prefix>\b(?:xlink:)?href\s*=\s*["\'])data:image/(?P<fmt>png|jpeg|jpg|webp);base64,(?P<data>[A-Za-z0-9+/=\s]+)(?P<end>["\'])',re.I)

def embedded_svg(raw, profile):
    def tag(m):
        text=m.group()
        if not re.search(rb'\bwidth\s*=',text) or not re.search(rb'\bheight\s*=',text): return text
        def data(n):
            try:
                old=base64.b64decode(re.sub(rb'\s+',b'',n['data']),validate=True)
                if len(old)<=120000: return n.group()
                new,ext=raster(old,profile,embedded=True)
                mime={'.png':b'png','.jpg':b'jpeg','.webp':b'webp'}[ext]
                result=n['prefix']+b'data:image/'+mime+b';base64,'+base64.b64encode(new)+n['end']
                return result if len(result)<len(n.group()) else n.group()
            except (ValueError,ConvertError): return n.group()
        return DATA.sub(data,text)
    return IMAGE_TAG.sub(tag,raw)

def optimize_asset(path, profile, pdf=None):
    """Return final path and a size report. Keep small figures unchanged."""
    path=Path(path); raw=path.read_bytes(); before=len(raw); ext=path.suffix.lower(); result=raw; newext=ext
    edge,target=PROFILES[profile]
    if before>target:
        if ext=='.svg':
            result=embedded_svg(raw,profile)
            # If SVG is still over the preferred threshold, preserve vector unless
            # the hard per-file limit would block publishing (or compact chosen).
            if len(result)>LIMIT or (profile=='compact' and len(result)>target):
                if pdf and shutil.which('pdftoppm'):
                    with tempfile.TemporaryDirectory() as d:
                        dest=Path(d)/'figure'
                        try:
                            p=subprocess.run(['pdftoppm','-f','1','-l','1','-singlefile','-scale-to',str(edge),'-png',str(pdf),str(dest)],capture_output=True,timeout=90)
                            if p.returncode==0 and dest.with_suffix('.png').is_file():
                                candidate=dest.with_suffix('.png').read_bytes(); candidate_ext='.png'
                                if len(candidate)>target:
                                    try: candidate,candidate_ext=raster(candidate,profile)
                                    except ConvertError: pass
                                if len(candidate)<len(result): result,newext=candidate,candidate_ext
                        except (OSError,subprocess.TimeoutExpired): pass
        else:
            result,newext=raster(raw,profile)
    if len(result)>=before: result,newext=raw,ext
    final=path.with_suffix(newext)
    if result!=raw:
        final.write_bytes(result)
        if final!=path: path.unlink()
    return final, {'name':'assets/'+final.name,'before':before,'after':len(result),'rasterized':ext=='.svg' and newext!='.svg'}
