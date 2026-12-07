"""Teacher-authorized, immutable Drive exam revisions. Never overwrite a question file."""
import copy, json, re, uuid
from drive_store import rpc, drive_service, root_id, folder, put, encode, refs, split_exam, MIME
from converter import ConvertError
from scoring import scoring_info

def get_bank(config, token, bid):
    if not isinstance(bid,str) or not re.fullmatch(r'[0-9a-fA-F-]{36}',bid): raise ConvertError('Mã đề không hợp lệ.')
    manifest=rpc(config,token,'ch1_bank_manifest',{'p_bank':bid})
    service=drive_service()
    raw=service.files().get_media(fileId=manifest['review']).execute()
    doc=json.loads(raw)
    return service,manifest,doc

def same_questions(old,new):
    # Content-addressed image paths and all question blocks/answer fields must match.
    return old.get('scoring')==new.get('scoring') and [{k:v for k,v in q.items() if k!='solution'} for q in old['questions']]==[{k:v for k,v in q.items() if k!='solution'} for q in new['questions']]

def apply_edits(old, edits, title):
    if not isinstance(title,str) or not 1<=len(title.strip())<=160: raise ConvertError('Tên đề không hợp lệ.')
    doc=copy.deepcopy(old); doc.update(title=title.strip(),timed=False,minutes=None)
    if not isinstance(edits,list) or len(edits)!=len(doc['questions']): raise ConvertError('Số câu không khớp.')
    for q,change in zip(doc['questions'],edits):
        if q['id']!=change.get('id'): raise ConvertError('Mã câu không khớp.')
        # Only edit existing text nodes; preserve all original image/row blocks and order.
        def texts(nodes):
            for n in nodes:
                if n['type']=='text': yield n
                elif n['type']=='row': yield from texts(n['left']);yield from texts(n['right'])
        targets=list(texts(q['stem']))
        for o in q.get('options',[]): targets.extend(texts(o))
        targets.extend(texts(q.get('solution',[])))
        values=change.get('texts')
        if not isinstance(values,list) or len(values)!=len(targets) or any(not isinstance(x,str) or len(x)>50000 for x in values): raise ConvertError('Nội dung sửa không hợp lệ.')
        for n,v in zip(targets,values): n['text']=v
        a=change.get('answer'); k=q['kind']
        if k=='mc' and (type(a) is not int or a not in range(4)): raise ConvertError('Chọn đáp án A/B/C/D.')
        if k=='tf' and (not isinstance(a,list) or len(a)!=4 or any(type(x) is not bool for x in a)): raise ConvertError('Cần 4 đáp án đúng/sai.')
        if k=='short' and (not isinstance(a,str) or not 1<=len(a.strip())<=100): raise ConvertError('Nhập đáp án ngắn.')
        q['answer']=a
        extra=change.get('extra','')
        if not isinstance(extra,str) or len(extra)>50000: raise ConvertError('Lời giải quá dài.')
        if extra.strip(): q.setdefault('solution',[]).append({'type':'text','text':extra})
    return doc

def edit_bank(config,token,bid,edits,title):
    service,old_manifest,old=get_bank(config,token,bid)
    doc=apply_edits(old,edits,title)
    doc['scoring'],_=scoring_info(doc['questions'],doc['scoring'])
    public,compact=split_exam(doc); public_refs=refs(public); all_refs=refs(doc)
    slug='rev-'+uuid.uuid4().hex
    parent=folder(service,folder(service,root_id(service),'NGAN-HANG-DE'),slug)
    manifest={'questions':put(service,parent,'questions.json',encode(public),'application/json'),'review':put(service,parent,'review.json',encode(doc),'application/json'),'assets':{}}
    for path in all_refs:
        asset=old_manifest['assets'].get(path)
        if not asset: raise ConvertError('Thiếu ảnh gốc: '+path)
        manifest['assets'][path]={'id':asset['id'],'public':path in public_refs}
    new=rpc(config,token,'ch1_drive_publish',{'p_import_key':slug,'p_exam':compact,'p_manifest':manifest})
    # Only after new publication succeeded, hide old from future selections.
    rpc(config,token,'ch1_bank_archive',{'p_bank':bid})
    return new
