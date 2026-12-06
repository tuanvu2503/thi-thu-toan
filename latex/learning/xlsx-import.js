// Small, local-only reader for ordinary .xlsx files. No macros, formulas or external requests.
(function(root){'use strict';
async function unzip(buffer){
 const u=new Uint8Array(buffer),v=new DataView(buffer);if(u.length>10*1024*1024)throw Error('File Excel tối đa 10 MB.');
 let e=-1;for(let i=u.length-22;i>=Math.max(0,u.length-65557);i--){if(v.getUint32(i,true)===0x06054b50&&i+22+v.getUint16(i+20,true)===u.length){e=i;break}}
 if(e<0||v.getUint16(e+4,true)||v.getUint16(e+6,true))throw Error('File không phải XLSX chuẩn.');
 const count=v.getUint16(e+10,true);let p=v.getUint32(e+16,true),total=0;const files=new Map(),dec=new TextDecoder();
 if(count>500)throw Error('File Excel có quá nhiều thành phần.');
 for(let i=0;i<count;i++){
  if(p+46>e||v.getUint32(p,true)!==0x02014b50)throw Error('Tệp XLSX bị lỗi.');
  const method=v.getUint16(p+10,true),flags=v.getUint16(p+8,true),compressed=v.getUint32(p+20,true),size=v.getUint32(p+24,true),n=v.getUint16(p+28,true),extra=v.getUint16(p+30,true),comment=v.getUint16(p+32,true),off=v.getUint32(p+42,true);
  if(p+46+n+extra+comment>e)throw Error('Tệp XLSX bị lỗi.');
  const name=dec.decode(u.slice(p+46,p+46+n));p+=46+n+extra+comment;
  if(!/^xl\/(workbook\.xml|_rels\/workbook\.xml\.rels|sharedStrings\.xml|worksheets\/[^/]+\.xml)$/.test(name))continue;
  total+=size;if(size>12*1024*1024||total>24*1024*1024||flags&1||off+30>e||v.getUint32(off,true)!==0x04034b50)throw Error('File Excel quá lớn hoặc được mã hóa.');
  const start=off+30+v.getUint16(off+26,true)+v.getUint16(off+28,true);if(start+compressed>e)throw Error('Tệp XLSX bị lỗi.');
  const data=u.slice(start,start+compressed);let bytes;
  if(method===0)bytes=data;else if(method===8){const r=new Blob([data]).stream().pipeThrough(new DecompressionStream('deflate-raw')).getReader();let parts=[],len=0;try{while(true){const {done,value}=await r.read();if(done)break;len+=value.length;if(len>size||len>12*1024*1024)throw Error('Dữ liệu nén vượt giới hạn.');parts.push(value)}}finally{await r.cancel().catch(()=>{})}bytes=new Uint8Array(len);let o=0;for(const part of parts){bytes.set(part,o);o+=part.length}}else throw Error('Kiểu nén XLSX không hỗ trợ.');
  if(bytes.length!==size)throw Error('Tệp XLSX bị lỗi.');files.set(name,dec.decode(bytes));
 }return files;
}
function xml(text){if(!text||/<!DOCTYPE|<!ENTITY/i.test(text))throw Error('Thiếu dữ liệu Excel hoặc XML không hợp lệ.');const d=new DOMParser().parseFromString(text,'application/xml');if(d.getElementsByTagName('parsererror').length)throw Error('XML Excel không hợp lệ.');return d}
const nodes=(d,n)=>Array.from(d.getElementsByTagNameNS('*',n));
async function read(buffer){const files=await unzip(buffer),book=xml(files.get('xl/workbook.xml')),rels=xml(files.get('xl/_rels/workbook.xml.rels')),sheet=nodes(book,'sheet')[0];if(!sheet)throw Error('Excel không có trang tính.');const id=sheet.getAttributeNS('http://schemas.openxmlformats.org/officeDocument/2006/relationships','id')||sheet.getAttribute('r:id');const target=nodes(rels,'Relationship').find(x=>x.getAttribute('Id')===id)?.getAttribute('Target');if(!target)throw Error('Không tìm thấy trang tính đầu tiên.');const path=target.startsWith('/')?target.slice(1):'xl/'+target;if(!/^xl\/worksheets\/[^/]+\.xml$/.test(path))throw Error('Trang tính không hỗ trợ.');const strings=files.has('xl/sharedStrings.xml')?nodes(xml(files.get('xl/sharedStrings.xml')),'si').map(n=>nodes(n,'t').map(t=>t.textContent).join('')):[];
 const rows=nodes(xml(files.get(path)),'row').map(row=>{const values=[];for(const c of nodes(row,'c')){const col=c.getAttribute('r')?.match(/^([A-Z]+)\d+$/)?.[1];if(!col)continue;let i=0;for(const ch of col)i=i*26+ch.charCodeAt(0)-64;if(i>20)continue;const type=c.getAttribute('t'),v=nodes(c,'v')[0]?.textContent??'';if(nodes(c,'f').length)throw Error('Không dùng công thức trong file nhập tài khoản.');values[i-1]=type==='s'?(strings[Number(v)]??''):type==='inlineStr'?nodes(c,'t').map(t=>t.textContent).join(''):v;}return {line:row.getAttribute('r'),values}}).filter(r=>r.values.some(v=>String(v??'').trim()));
 if(!rows.length)throw Error('Excel không có dữ liệu.');if(rows.length>1001)throw Error('Tối đa 1.000 học sinh mỗi file.');
 const header=rows.shift().values.map(v=>String(v??'').normalize('NFC').trim().toLowerCase());const find=(...names)=>header.findIndex(v=>names.includes(v));const n=find('họ tên','họ và tên','name'),c=find('lớp','class'),p=find('mật khẩu','password','pass'),i=find('id','id đăng nhập');if([n,c,p].some(x=>x<0))throw Error('Dòng đầu phải có cột Họ tên, Lớp, Mật khẩu. Cột ID không bắt buộc.');
 return rows.map(r=>({line:r.line,name:String(r.values[n]??''),class_name:String(r.values[c]??''),password:String(r.values[p]??''),login_id:i<0?'':String(r.values[i]??'')}));
}
root.ToanExcel={read};
})(globalThis);
