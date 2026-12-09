/* Math Studio v1.15.15: independent local scratchpad and isolated external calculator. */
(function(global){'use strict';
const CALC_URL='https://tikz-physics.github.io/casio-fx580vnx/';
// Use an independently hosted, authorized emulator only. Never run third-party
// scripts/ROM under the learning website's own origin.
function calculatorSource(config,origin){
 if(config?.enabled!==true||typeof config.url!=='string'||!origin)return null;
 try{const u=new URL(config.url),parent=new URL(origin);const loopback=x=>x.hostname==='127.0.0.1'&&x.protocol==='http:';const privateTest=config.localPreview===true&&loopback(u)&&loopback(parent);if((u.protocol!=='https:'&&!privateTest)||u.origin===parent.origin||u.username||u.password|| (config.localPreview===true&&!privateTest))return null;return u.href}catch{return null}
}
const MAX_PAGES=24,MAX_POINTS=80000,MAX_HISTORY=35;
const clamp=(v,a,b)=>Math.max(a,Math.min(Math.max(a,b),v));
const blank=()=>({strokes:[]});
const empty=(penDefault=false)=>({version:1,pages:[blank()],page:0,paper:'grid',color:'#234b9b',width:3,penOnly:!!penDefault,inputModeVersion:3,fastTouch:false});
const colors=['#192d3c','#234b9b','#b92e38','#17815e'];
function sanitize(value,penDefault=false){const d=empty(penDefault);if(!value||value.version!==1||!Array.isArray(value.pages))return d;let count=0;d.pages=value.pages.slice(0,MAX_PAGES).map(p=>{const strokes=[];for(const s of (Array.isArray(p?.strokes)?p.strokes:[])){if(!s||!Array.isArray(s.points)||!s.points.length||!colors.includes(s.color)||!Number.isFinite(s.width)||s.width<1||s.width>10||s.points.length+count>MAX_POINTS)continue;const points=s.points.filter(p=>Array.isArray(p)&&p.length===3&&p.every(Number.isFinite)).map(p=>[clamp(p[0],0,1),clamp(p[1],0,1),clamp(p[2],0,1)]);if(points.length){strokes.push({color:s.color,width:s.width,points,...(['ball','freehand','inknote'].includes(s.ink)?{ink:s.ink}:{})});count+=points.length}}return {strokes}});if(!d.pages.length)d.pages=[blank()];d.page=clamp(Number.isInteger(value.page)?value.page:0,0,d.pages.length-1);if(['grid','plain','lined'].includes(value.paper))d.paper=value.paper;if(colors.includes(value.color))d.color=value.color;if([2,3,5,8].includes(value.width))d.width=value.width;d.penOnly=value.inputModeVersion===3?value.penOnly===true:!!penDefault||(value.inputModeVersion===2&&value.penOnly===true);d.fastTouch=value.fastTouch===true;if(d.fastTouch)d.penOnly=false;return d}
function hit(stroke,x,y,w,h,r){const p=stroke.points;for(let i=0;i<p.length;i++){const a=p[Math.max(0,i-1)],b=p[i],ax=a[0]*w,ay=a[1]*h,dx=b[0]*w-ax,dy=b[1]*h-ay,t=dx||dy?clamp(((x-ax)*dx+(y-ay)*dy)/(dx*dx+dy*dy),0,1):0;if(Math.hypot(x-ax-t*dx,y-ay-t*dy)<=r+stroke.width*w/800)return true}return false}
function boxBounds(x,y,w,h,vw,vh){return {x:clamp(x,0,vw-w),y:clamp(y,0,vh-h),w:Math.min(w,vw),h:Math.min(h,vh)}}
function clampView(z,x,y,w,h,bw,bh){z=clamp(z,.75,3);const mx=Math.max(0,(w*z-bw)/2),my=Math.max(0,(h*z-bh)/2);return {z,x:clamp(x,-mx,mx),y:clamp(y,-my,my)}}
function zoomAt(v,z,ax,ay,bx,by,w,h,bw,bh){z=clamp(z,.75,3);const f=z/v.z;return clampView(z,bx-(ax-v.x)*f,by-(ay-v.y)*f,w,h,bw,bh)}
const api={sanitize,empty,hit,boxBounds,calculatorSource,clampView,zoomAt,MAX_PAGES,MAX_POINTS};
if(typeof module==='object'&&module.exports){module.exports=api;return;}
const el=(tag,cls,text)=>{const n=document.createElement(tag);if(cls)n.className=cls;if(text!==undefined)n.textContent=text;return n};
const btn=(text,fn,label=text)=>{const b=el('button','ms-tool-button',text);b.type='button';b.setAttribute('aria-label',label);b.title=label;b.addEventListener('click',fn);return b};
const append=(n,...items)=>{n.append(...items);return n};
const choose=(label,items,value,fn)=>{const s=el('select','ms-tool-select');s.setAttribute('aria-label',label);for(const [v,t] of items){const o=el('option','',t);o.value=v;s.append(o)}s.value=String(value);s.onchange=()=>fn(s.value);return s};
let instance=null;
function create({memberId,taskId,root,getClock=()=>null}){
 const key='ch1-scratch-v1:'+memberId+':'+taskId;const penDefault=!!(global.navigator?.maxTouchPoints>0||window.matchMedia?.('(any-pointer: coarse)').matches);let model=empty(penDefault),storageError='',initialError='';try{const raw=localStorage.getItem(key);if(raw)model=sanitize(JSON.parse(raw),penDefault);}catch(e){initialError='Không đọc được nháp cũ trên thiết bị.';storageError=initialError;}
 let active=true,z=60,calc=null,scratch=null,floatRect=null,mode='float',share=48,tool='pen',current=null,pointCount=model.pages.reduce((n,p)=>n+p.strokes.reduce((m,s)=>m+s.points.length,0),0);const histories=new WeakMap();let saveStatus,pageStatus,undoBtn,redoBtn,addBtn,backBtn,nextBtn,canvas,ctx,board,liveCanvas,liveCtx,paperStack,observer,penBtn,eraseBtn,palm,splitButton,fullButton,floatButton,ratio;let width=0,height=0,dpr=1,saveTimer=null,dirty=false,fitPending=false;let lastPenAt=-Infinity,front=null,previewBounds=null;let inputStats=null,fastToggle;const inputCounts={pen:0,touch:0,accepted:0,blocked:0,last:"—"};function rejectInput(reason){inputCounts.blocked++;inputCounts.last=reason;}
 let predictedCanvas,predictedCtx,predictionToggle,predictionEnabled=true,predictionTimer=null,predictionBounds=null;
 let idleSave=null;
 let view={z:1,x:0,y:0},zoomLabel,viewTouches=new Map(),viewGesture=null,viewDirty=false,gestureLock=false,settingsPanel,settingsBtn,controlsTimer=null;
 function viewSize(){return {bw:Math.max(1,board.clientWidth-16),bh:Math.max(1,board.clientHeight-16)}}
 function applyView(){if(!paperStack)return;const {bw,bh}=viewSize();view=clampView(view.z,view.x,view.y,width,height,bw,bh);paperStack.style.transform=`translate(${view.x}px,${view.y}px) scale(${view.z})`;if(zoomLabel)zoomLabel.textContent=Math.round(view.z*100)+'%';board.classList.toggle('ms-paper-nav',gestureLock)}
 function setZoom(z,ax=0,ay=0,bx=ax,by=ay,base=view){const {bw,bh}=viewSize();view=zoomAt(base,z,ax,ay,bx,by,width,height,bw,bh);applyView()}
 function zoomButton(f){end();resetGesture();setZoom(view.z*f);fit()}
 function resetZoom(){end();resetGesture();view={z:1,x:0,y:0};applyView();fit()}
 function resetGesture(){viewTouches.clear();viewGesture=null;viewDirty=false;gestureLock=false;board?.classList.remove('ms-paper-nav')}
 function centerPoint(e){const r=board.getBoundingClientRect();return {x:e.clientX-r.left-r.width/2,y:e.clientY-r.top-r.height/2}}
 function gestureBase(){const a=[...viewTouches.values()];if(!a.length){viewGesture=null;return}const p=a[0],q=a[1];viewGesture={v:{...view},x:q?(p.x+q.x)/2:p.x,y:q?(p.y+q.y)/2:p.y,d:q?Math.max(1,Math.hypot(q.x-p.x,q.y-p.y)):0}}
 // A single ambiguous contact can write immediately. A second eligible contact
 // converts that provisional action into navigation, without saving either finger.
 function largeContact(e){return (e.width>=30&&e.height>=20)||Math.max(e.width||0,e.height||0)>=48}
 // Contact-size filtering is for ink, not for navigation. A broad finger can
 // look like a palm. If a broad contact joins an ambiguous ink stroke, wait
 // for that contact to move before converting the stroke into a gesture.
 function beginNavigation(){if(current?.type==='touch')discardTouch(true);clearPrediction();gestureLock=true;gestureBase();applyView();if(dirty)queueSave()}
 function routeTouch(e,fn,canCapture=true){
  const id=e.pointerId,t=e.type;
  e.preventDefault();
  if(t==='pointerdown'){
   if(current&&(current.type==='pen'||current.explicit||current.type==='mouse'))return;
   if(viewTouches.has(id))return;
   if(viewTouches.size>=2){if(!gestureLock&&!current&&!model.penOnly&&!largeContact(e)){const broad=[...viewTouches].find(([,p])=>p.big);if(broad)viewTouches.delete(broad[0]);else return;}else return;}
   const p=centerPoint(e);viewTouches.set(id,{...p,ox:p.x,oy:p.y,big:largeContact(e)});
   if(canCapture)try{(e.currentTarget||canvas).setPointerCapture(id)}catch{}
   if(viewTouches.size===2){
    const contacts=[...viewTouches.values()];for(const p of contacts){p.ox=p.x;p.oy=p.y}gestureBase();
    if(!contacts.some(p=>p.big)&&(model.penOnly||!current||current.erase||!model.fastTouch)){beginNavigation();return}
    // A resting palm must not cancel a real capacitive stylus stroke.
    if(!gestureLock&&!current&&!model.penOnly&&!largeContact(e))fn(e);
    return;
   }
   gestureBase();if(!gestureLock&&!model.penOnly&&!largeContact(e))fn(e);return;
  }
  if(!viewTouches.has(id))return;
  if(t==='pointermove'){
   const p=viewTouches.get(id);Object.assign(p,centerPoint(e));
   if(!gestureLock&&viewTouches.size===2){
    const contacts=[...viewTouches.entries()], broad=contacts.filter(([,p])=>p.big);
    // In compatibility mode, a resting second contact must not erase a writing stroke.
    const candidates=model.penOnly||!current?contacts:broad.length?broad:contacts.filter(([id])=>id!==current.id);
    if(candidates.some(([,p])=>Math.hypot(p.x-p.ox,p.y-p.oy)>=6)){
     // Keep the initial anchor so the first movement is not lost.
     const g=viewGesture;beginNavigation();if(g)viewGesture=g;
    }
   }
   if(gestureLock){const [p,q]=viewTouches.values(),g=viewGesture;if(q&&g?.d){const x=(p.x+q.x)/2,y=(p.y+q.y)/2,d=Math.max(1,Math.hypot(q.x-p.x,q.y-p.y));setZoom(g.v.z*d/g.d,g.x,g.y,x,y,g.v);viewDirty=true}return;}
   fn(e);return;
  }
  if(!gestureLock)fn(e);
  viewTouches.delete(id);gestureBase();
  if(!viewTouches.size){const refit=viewDirty||fitPending;gestureLock=false;viewDirty=false;applyView();if(refit)fit()}
 }
 function routePointer(e,fn,type){const event=e.type?e:{...e,type};
  if(event.pointerType==='touch'){if(nativeTouchRoute()){event.preventDefault();return}routeTouch(event,fn);return}
  if(event.pointerType==='pen'&&type==='pointerdown'){
   if(current?.explicit&&current.direct)return; // Native stylus already owns this contact.
   if(current?.type==='touch')discardTouch(true);
   else if(current?.type==='pen')end(undefined,true); // Recover a missed up/cancel.
   if(viewTouches.size||gestureLock){fitPending=fitPending||viewDirty;resetGesture();}
  }else if(gestureLock||current?.explicit&&current.direct&&event.pointerType==='pen')return;
  fn(event)
 }
 function scheduleControls(){if(controlsTimer!==null)return;controlsTimer=setTimeout(()=>{controlsTimer=null;if(!current&&active)updateControls()},80)}

 const directTouchAvailable=typeof global.TouchEvent!=='undefined'||'ontouchstart' in window;
 const directMode=()=>model.fastTouch&&directTouchAvailable;
 // iPad/Safari exposes native touch events in strict pen mode too. Use a
 // single source for fingers; pen Pointer Events retain the existing ink path.
 const nativeTouchRoute=()=>directMode()||(model.penOnly&&'ontouchstart' in window);
 const inkItems=new WeakMap();
 const inkReady=()=>typeof global.ToanInkNote?.drawLiveStroke==='function'&&typeof global.ToanInkNote?.drawStroke==='function';
 const overlayInk=s=>s.ink==='freehand'||s.ink==='inknote';
 const viewport=()=>({w:document.documentElement.clientWidth,h:window.innerHeight});
 function bring(p){if(!p||front===p)return;front=p;p.style.zIndex=String(++z);if(z>800){z=60;if(calc)calc.style.zIndex='60';if(scratch)scratch.style.zIndex='61';p.style.zIndex=String(++z+2);z+=2}}
 function info(text){const msg=(text||storageError||'Nháp chỉ lưu trên thiết bị này.')+' · '+(inkReady()?'InkNote':'InkNote chưa tải · bút chuẩn dự phòng')+(model.fastTouch?' · Bút tương thích':'')+' · v1.15.15';if(saveStatus&&saveStatus.textContent!==msg)saveStatus.textContent=msg}
 function cancelSave(){if(saveTimer!==null){clearTimeout(saveTimer);saveTimer=null}if(idleSave!==null){global.cancelIdleCallback?.(idleSave);idleSave=null}}
 function persist(){cancelSave();try{localStorage.setItem(key,JSON.stringify(model));dirty=false;storageError='';info();return true}catch(e){storageError='Không lưu được nháp (bộ nhớ đầy hoặc bị chặn). Nháp hiện chỉ còn trong trang này.';info();return false}}
 // Never serialize the notebook while the pencil is moving or immediately on lift.
 function queueSave(){dirty=true;cancelSave();saveTimer=setTimeout(()=>{saveTimer=null;if(current||!dirty||!active)return;const save=()=>{idleSave=null;if(!current&&dirty&&active)persist()};if(typeof global.requestIdleCallback==='function'&&typeof global.cancelIdleCallback==='function')idleSave=global.requestIdleCallback(save,{timeout:1500});else save()},1000)}
 function historyFor(p){if(!histories.has(p))histories.set(p,{undo:[],redo:[]});return histories.get(p)}
 const page=()=>model.pages[model.page];
 function recalc(){pointCount=model.pages.reduce((n,p)=>n+p.strokes.reduce((m,s)=>m+s.points.length,0),0)}
 function remember(previous=page().strokes.slice()){const h=historyFor(page());h.undo.push(previous);if(h.undo.length>MAX_HISTORY)h.undo.shift();h.redo=[]}
 function rememberInk(stroke){remember({append:stroke})}
 function updateControls(){if(!scratch)return;pageStatus.textContent=`Trang ${model.page+1}/${model.pages.length}`;backBtn.disabled=model.page===0;nextBtn.disabled=model.page===model.pages.length-1;addBtn.disabled=model.pages.length>=MAX_PAGES;const h=historyFor(page());undoBtn.disabled=!h.undo.length;redoBtn.disabled=!h.redo.length;penBtn.setAttribute('aria-pressed',String(tool==='pen'));eraseBtn.setAttribute('aria-pressed',String(tool==='erase'));palm.checked=model.penOnly;if(fastToggle)fastToggle.checked=model.fastTouch;info();}
 function background(){ctx.fillStyle='#fffefa';ctx.fillRect(0,0,width,height);if(model.paper==='plain')return;const step=width/24;ctx.strokeStyle='#dbe7ea';ctx.lineWidth=.65;ctx.beginPath();for(let y=step;y<height;y+=step){ctx.moveTo(0,y);ctx.lineTo(width,y)}if(model.paper==='grid')for(let x=step;x<width;x+=step){ctx.moveTo(x,0);ctx.lineTo(x,height)}ctx.stroke();}
 function segment(s,a,b){const scale=width/800;ctx.strokeStyle=s.color;ctx.fillStyle=s.color;ctx.lineCap='round';ctx.lineJoin='round';const force=(a[2]+b[2])/2;ctx.lineWidth=s.ink==='ball'?Math.max(1.5,s.width*Math.max(.65,scale)):Math.max(1.15,s.width*Math.max(.55,scale)*(.8+force*.65));const x=a[0]*width,y=a[1]*height,X=b[0]*width,Y=b[1]*height;if(a===b||Math.hypot(X-x,Y-y)<.08){ctx.beginPath();ctx.arc(x,y,ctx.lineWidth/2,0,Math.PI*2);ctx.fill()}else{ctx.beginPath();ctx.moveTo(x,y);ctx.lineTo(X,Y);ctx.stroke()}}
 function ballPath(s,points,target=ctx){if(!points.length)return;if(points.length===1){const p=points[0];target.fillStyle=s.color;target.beginPath();target.arc(p[0]*width,p[1]*height,Math.max(1.5,s.width*Math.max(.65,width/800))/2,0,Math.PI*2);target.fill();return}target.strokeStyle=s.color;target.lineCap='round';target.lineJoin='round';target.lineWidth=Math.max(1.5,s.width*Math.max(.65,width/800));target.beginPath();target.moveTo(points[0][0]*width,points[0][1]*height);for(let i=1;i<points.length;i++)target.lineTo(points[i][0]*width,points[i][1]*height);target.stroke()}
 // Render each committed stroke on the base canvas. Only the current stroke is
 // redrawn on a transparent overlay, at most once per display frame.
 function inkNoteItem(s){
  let cached=inkItems.get(s);
  if(!cached||cached.w!==width||cached.h!==height||cached.n>s.points.length){cached={w:width,h:height,n:0,item:{type:'stroke',tool:'pen',style:'ball',color:s.color,size:Math.max(1.5,s.width*Math.max(.65,width/800)),pts:[]}};inkItems.set(s,cached)}
  for(let i=cached.n;i<s.points.length;i++){const p=s.points[i];cached.item.pts.push(p[0]*width,p[1]*height,1)}
  cached.n=s.points.length;return cached.item
 }
 function paintInkNote(s,target,live){
  if(!inkReady()){ballPath(s,s.points,target);return}
  try{const item=inkNoteItem(s);if(live)global.ToanInkNote.drawLiveStroke(target,item);else global.ToanInkNote.drawStroke(target,item)}catch(e){ballPath(s,s.points,target)}
 }
 function renderInk(s,target=ctx,last=true){
  if(s.ink==='inknote'){paintInkNote(s,target,false);return}
  if(s.ink!=='freehand'||typeof global.ToanPerfectFreehand!=='function'){if(s.ink==='ball'||s.ink==='freehand')ballPath(s,s.points,target);else for(let i=0;i<s.points.length;i++)segment(s,s.points[Math.max(0,i-1)],s.points[i]);return}
  const pts=s.points.map(p=>[p[0]*width,p[1]*height,.5]),size=Math.max(1.5,s.width*Math.max(.65,width/800));
  if(pts.length===1){target.fillStyle=s.color;target.beginPath();target.arc(pts[0][0],pts[0][1],size/2,0,Math.PI*2);target.fill();return}
  let outline;try{outline=global.ToanPerfectFreehand(pts,{size,thinning:0,smoothing:.55,streamline:.08,simulatePressure:false,last,start:{cap:true,taper:0},end:{cap:true,taper:0}})}catch(e){outline=[]}
  if(!outline||outline.length<3){target.strokeStyle=s.color;target.lineWidth=size;target.lineCap='round';target.lineJoin='round';target.beginPath();target.moveTo(...pts[0].slice(0,2));for(const pt of pts.slice(1))target.lineTo(pt[0],pt[1]);target.stroke();return}
  target.fillStyle=s.color;target.beginPath();target.moveTo(outline[0][0],outline[0][1]);for(let i=0;i<outline.length;i++){const a=outline[i],b=outline[(i+1)%outline.length];target.quadraticCurveTo(a[0],a[1],(a[0]+b[0])/2,(a[1]+b[1])/2)}target.closePath();target.fill()
 }
 // Fast preview: paint only the new samples in the input handler. No rAF,
 // outline recomputation, or whole-canvas clear until the stroke is finished.
 function fastPath(s,points,target){
  if(points.length<3){ballPath(s,points,target);return}
  target.strokeStyle=s.color;target.lineWidth=Math.max(1.5,s.width*Math.max(.65,width/800));target.lineCap='round';target.lineJoin='round';target.beginPath();target.moveTo(points[0][0]*width,points[0][1]*height);
  for(let i=1;i<points.length-1;i++){const a=points[i],b=points[i+1];target.quadraticCurveTo(a[0]*width,a[1]*height,(a[0]+b[0])*width/2,(a[1]+b[1])*height/2)}
  const last=points.at(-1);target.lineTo(last[0]*width,last[1]*height);target.stroke();
 }
 function preview(s,points){
  if(!liveCtx||!points.length)return;const pad=Math.max(4,s.width+3);
  for(const p of points){const x=p[0]*width,y=p[1]*height;const b=previewBounds;previewBounds=b?[Math.min(b[0],x-pad),Math.min(b[1],y-pad),Math.max(b[2],x+pad),Math.max(b[3],y+pad)]:[x-pad,y-pad,x+pad,y+pad]}
  if(s.points.length===1||model.fastTouch||s.points.length>48){fastPath(s,points,liveCtx);return}
  if(s.ink==='inknote'&&inkReady()){
   const b=previewBounds;liveCtx.clearRect(b[0],b[1],b[2]-b[0],b[3]-b[1]);paintInkNote(s,liveCtx,true)
  }else ballPath(s,points,liveCtx)
 }
 // Native browser predictions are transient, short, bounded and never stored.
 function clearPrediction(){if(predictionTimer!==null){clearTimeout(predictionTimer);predictionTimer=null}if(predictionBounds&&predictedCtx){const b=predictionBounds;predictedCtx.clearRect(b[0],b[1],b[2]-b[0],b[3]-b[1])}predictionBounds=null}
 function predict(ev,s){
  if(!predictionEnabled||!predictedCtx||!current||current.type!=='pen'||current.direct||current.erase||ev.type!=='pointermove'||s.points.length<3||typeof ev.getPredictedEvents!=='function')return;
  const pts=s.points,a=pts.at(-2),b=pts.at(-1),c=pts.at(-3),dx=(b[0]-a[0])*width,dy=(b[1]-a[1])*height,ux=(a[0]-c[0])*width,uy=(a[1]-c[1])*height,dist=Math.hypot(dx,dy),prior=Math.hypot(ux,uy);
  if(dist*view.z<1||prior*view.z<.5||(dx*ux+dy*uy)/(dist*prior)<.75)return;
  let events;try{events=ev.getPredictedEvents()}catch{return}if(!events?.length||!Number.isFinite(ev.timeStamp))return;
  const line=[b],limit=12/view.z;let length=0,last=b;
  for(const e of events){const dt=e.timeStamp-ev.timeStamp;if(!Number.isFinite(dt)||dt<=0||dt>16||!Number.isFinite(e.clientX)||!Number.isFinite(e.clientY))continue;if(e.pointerId!==undefined&&e.pointerId!==current.id)continue;const p=point(e),vx=(p[0]-last[0])*width,vy=(p[1]-last[1])*height,d=Math.hypot(vx,vy);if(d<.08)continue;if((vx*dx+vy*dy)/(d*dist)<.75)break;const remain=limit-length;if(remain<=0)break;if(d>remain){line.push([last[0]+(p[0]-last[0])*remain/d,last[1]+(p[1]-last[1])*remain/d,.5]);break}line.push(p);length+=d;last=p}
  if(line.length<2)return;const pad=Math.max(4,s.width+3),xs=line.map(p=>p[0]*width),ys=line.map(p=>p[1]*height);predictionBounds=[Math.min(...xs)-pad,Math.min(...ys)-pad,Math.max(...xs)+pad,Math.max(...ys)+pad];ballPath(s,line,predictedCtx);predictionTimer=setTimeout(clearPrediction,36);
 }
 function commitInk(s){if(s.ink==='inknote'&&s.points.length===1){ballPath(s,s.points);clearLive();return}if(s.ink==='inknote'&&!model.fastTouch&&inkReady()&&s.points.length<=48&&previewBounds){const b=previewBounds,x=Math.max(0,Math.floor(b[0]*dpr)),y=Math.max(0,Math.floor(b[1]*dpr)),r=Math.min(liveCanvas.width,Math.ceil(b[2]*dpr)),t=Math.min(liveCanvas.height,Math.ceil(b[3]*dpr));if(r>x&&t>y){ctx.drawImage(liveCanvas,x,y,r-x,t-y,x/dpr,y/dpr,(r-x)/dpr,(t-y)/dpr);clearLive();return}}clearLive();if(s.ink==='inknote')paintInkNote(s,ctx,true);else renderInk(s,ctx,true)}
 function clearLive(full=false){clearPrediction();if(liveCtx){const b=previewBounds;if(full)liveCtx.clearRect(0,0,width,height);else if(b)liveCtx.clearRect(b[0],b[1],b[2]-b[0],b[3]-b[1])}previewBounds=null}
 function draw(){if(!ctx||!width||!height)return;ctx.setTransform(dpr,0,0,dpr,0,0);background();for(const s of page().strokes){if(s===current?.stroke&&overlayInk(s))continue;renderInk(s)}clearLive(true);if(current?.stroke&&overlayInk(current.stroke))preview(current.stroke,current.stroke.points)}
 function nowMs(){return global.performance?.now?.()??Date.now()}
 function showInputStats(){const counts=' · thử bắt đầu: bút '+inputCounts.pen+' / cảm ứng '+inputCounts.touch+' · nhận '+inputCounts.accepted+' · từ chối '+inputCounts.blocked+' ('+inputCounts.last+')';if(!inputStats){info('Chưa có nét để đo'+counts);return}const t=inputStats;info('Đo nét cuối: '+t.type+' · sự kiện '+(t.dispatch===null?'không đo được':Math.round(t.dispatch)+' ms')+' · vẽ điểm đầu '+t.draw.toFixed(1)+' ms · điểm di chuyển đầu '+(t.firstMove===null?'—':Math.round(t.firstMove)+' ms')+counts+' (không gồm độ trễ phần cứng/màn hình)')}
 function fit(){if(!canvas||scratch.hidden)return;if(current||viewTouches.size){fitPending=true;return;}fitPending=false;const {bw,bh}=viewSize();if(bw<10||bh<10)return;const w=Math.floor(Math.min(bw,bh*.8)),h=Math.floor(w*1.25),r=Math.max(1,Math.min(4,Math.min(3,window.devicePixelRatio||1)*Math.max(1,view.z),Math.sqrt(4000000/(w*h))));if(width===w&&height===h&&dpr===r){applyView();return}width=w;height=h;dpr=r;for(const c of [canvas,liveCanvas]){c.style.width=w+'px';c.style.height=h+'px';c.width=Math.round(w*r);c.height=Math.round(h*r)}liveCtx.setTransform(r,0,0,r,0,0);if(predictedCanvas){clearPrediction();const pr=Math.min(r,2,Math.sqrt(1000000/(w*h)));predictedCanvas.style.width=w+'px';predictedCanvas.style.height=h+'px';predictedCanvas.width=Math.round(w*pr);predictedCanvas.height=Math.round(h*pr);predictedCtx?.setTransform(pr,0,0,pr,0,0)}applyView();draw()}
 function point(ev,r=current?.rect||canvas.getBoundingClientRect()){return [Math.round(clamp((ev.clientX-r.left)/r.width,0,1)*10000)/10000,Math.round(clamp((ev.clientY-r.top)/r.height,0,1)*10000)/10000,.5]}
 function erase(p){const a=page().strokes;const found=a.filter(s=>!hit(s,p[0]*width,p[1]*height,width,height,11/view.z));if(found.length!==a.length){if(!current.changed){remember();current.changed=true}page().strokes=found;draw()}}
 function move(ev){if(!current||ev.pointerId!==current.id)return;clearPrediction();ev.preventDefault();if(current.type==='pen')lastPenAt=Date.now();if(ev.type!=='pointerup'&&inputStats&&inputStats.firstMove===null)inputStats.firstMove=nowMs()-current.started;let events=[];try{events=ev.getCoalescedEvents?.()||[]}catch{}const samples=[...events,ev];const s=current.stroke,batch=s?[s.points.at(-1)]:[];for(const e of samples){if(!Number.isFinite(e.clientX)||!Number.isFinite(e.clientY))continue;const p=point(e);if(current.erase){erase(p);continue}if(pointCount>=MAX_POINTS){info('Đã đạt giới hạn nét viết. Xóa bớt trang hoặc nét để viết tiếp.');break}const a=s.points.at(-1);if(p[0]===a[0]&&p[1]===a[1])continue;s.points.push(p);pointCount++;batch.push(p)}if(batch.length>1){if(overlayInk(s))preview(s,batch);else ballPath(s,batch);if(s&&overlayInk(s))predict(ev,s)}}
 function end(ev,deferFit=false){if(!current||(ev&&ev.pointerId!==current.id))return;clearPrediction();if(ev?.type==='pointercancel'&&current.type==='touch'&&(current.stroke||current.eraseSnapshot)){discardTouch();if(dirty)queueSave();if(fitPending)fit();updateControls();return}if(ev?.type==='pointerup')move(ev);const done=current;if(done.type==='pen')lastPenAt=Date.now();current=null;if(!done.direct&&canvas.hasPointerCapture?.(done.id))canvas.releasePointerCapture(done.id);if(done.stroke){if(overlayInk(done.stroke))commitInk(done.stroke);rememberInk(done.stroke);queueSave()}else if(done.changed){recalc();queueSave()}else if(dirty)queueSave();if(fitPending&&!deferFit)fit();scheduleControls()}
 function discardTouch(keepCapture=false){const done=current;if(!done)return;current=null;if(!keepCapture&&!done.direct&&canvas.hasPointerCapture?.(done.id))canvas.releasePointerCapture(done.id);if(done.stroke){page().strokes.pop();pointCount-=done.stroke.points.length;if(overlayInk(done.stroke))clearLive();else draw()}else if(done.changed&&done.eraseSnapshot){const h=historyFor(page());page().strokes=done.eraseSnapshot.strokes;h.undo=done.eraseSnapshot.undo;h.redo=done.eraseSnapshot.redo;recalc();draw()}else if(done.changed){recalc();queueSave()}if(dirty)queueSave();scheduleControls()}
 function start(ev){const began=nowMs();if(ev.pointerType==='pen'||ev.explicit)inputCounts.pen++;else if(ev.pointerType==='touch')inputCounts.touch++;if(!active||gestureLock||!Number.isFinite(ev.clientX)||!Number.isFinite(ev.clientY)){rejectInput('cử chỉ hoặc tọa độ');return;}if((ev.pointerType==='pen'||ev.explicit)&&viewTouches.size){if(current?.type==='touch'&&!current.explicit)discardTouch();resetGesture();}if(ev.pointerType==='mouse'&&ev.button!==0)return;ev.preventDefault();if(directMode()&&ev.pointerType==='touch'&&!ev.direct)return;const now=Date.now();if(ev.pointerType==='pen')lastPenAt=now;if(model.penOnly&&ev.pointerType!=='pen'&&!ev.explicit){rejectInput('chống tì tay');return;}if(ev.pointerType==='touch'&&((!model.fastTouch&&now-lastPenAt<750)||(ev.width>=30&&ev.height>=20)||(model.fastTouch&&Math.max(ev.width||0,ev.height||0)>=48))&&!ev.explicit){rejectInput('lọc tiếp xúc');return;}if(current){if((ev.pointerType==='pen'||ev.explicit)&&current.type==='touch'&&!current.explicit)discardTouch();else{rejectInput('nét trước chưa kết thúc');return}}if(tool==='pen'&&pointCount>=MAX_POINTS){info('Đã đạt giới hạn nét viết. Xóa bớt nét hoặc trang.');return}cancelSave();const rect=canvas.getBoundingClientRect();if(!rect.width||!rect.height){if(dirty)queueSave();return}current={id:ev.pointerId,type:ev.pointerType,direct:!!ev.direct,explicit:!!ev.explicit,rect,erase:tool==='erase',changed:false,started:began};inputCounts.accepted++;const p=point(ev,rect);if(current.erase){if(ev.pointerType==='touch'&&!ev.explicit){const h=historyFor(page());current.eraseSnapshot={strokes:page().strokes,undo:h.undo.slice(),redo:h.redo.slice()}}if(!ev.direct)try{canvas.setPointerCapture(ev.pointerId)}catch{}erase(p);return}const s={color:model.color,width:model.width,ink:inkReady()?'inknote':'ball',points:[p]};page().strokes.push(s);current.stroke=s;pointCount++;if(overlayInk(s)){const x=p[0]*width,y=p[1]*height,pad=Math.max(4,s.width+3);previewBounds=[x-pad,y-pad,x+pad,y+pad];liveCtx.fillStyle=s.color;liveCtx.beginPath();liveCtx.arc(x,y,Math.max(1.5,s.width*Math.max(.65,width/800))/2,0,Math.PI*2);liveCtx.fill()}else segment(s,p,p);if(!ev.direct)try{canvas.setPointerCapture(ev.pointerId)}catch{}const delay=began-ev.timeStamp;inputStats={type:ev.pointerType+(ev.direct?' / Touch Events':' / Pointer Events'),dispatch:Number.isFinite(delay)&&delay>=0&&delay<60000?delay:null,draw:nowMs()-began,firstMove:null}}
 // Optional compatibility route for capacitive styluses reported as touch.
 // Use one native touch identifier; never wait for pressure or a long press.
 // Contact size is a heuristic, not a reliable way to identify a palm.
 function directEvent(ev,t,type){return {pointerId:'touch:'+t.identifier,pointerType:'touch',direct:true,type,timeStamp:ev.timeStamp,button:0,clientX:t.clientX,clientY:t.clientY,width:2*(t.radiusX||0),height:2*(t.radiusY||0),pressure:.5,preventDefault:()=>{if(ev.cancelable)ev.preventDefault()}}}
 function touchInput(ev,allowInk=true){
  if(ev.cancelable)ev.preventDefault();
  if(!nativeTouchRoute())return;
  const changed=Array.from(ev.changedTouches||[]),type={touchstart:'pointerdown',touchmove:'pointermove',touchend:'pointerup',touchcancel:'pointercancel'}[ev.type];
  if(!type)return;
  // Touch Events and Pointer Events must not both handle the same touch.
  // A native stylus classification, when available, is never a gesture finger.
  // Reconcile a missed touchend using the browser's authoritative active list.
  if(type==='pointerdown'&&ev.touches){const ids=new Set(Array.from(ev.touches,t=>'touch:'+t.identifier));
   if(current?.direct&&!ids.has(current.id))end(undefined,true);
   let removed=false;for(const id of viewTouches.keys())if(!ids.has(id)){viewTouches.delete(id);removed=true;}
   if(removed){if(!viewTouches.size){fitPending=fitPending||viewDirty;resetGesture();}else gestureBase();}
  }
  // A stylus classified by Safari always wins over fingers, including after zoom.
  // If Pointer Events already started the pen, do not start its mirrored Touch Event.
  if(type==='pointerdown'&&allowInk){const stylus=changed.find(t=>t.touchType==='stylus');if(stylus){
   if(current?.type==='pen'&&!current.direct)return;
   if(current?.type==='touch'&&!current.explicit)discardTouch(true);
   else if(current?.explicit)end(undefined,true);
   fitPending=fitPending||viewDirty;resetGesture();const e=directEvent(ev,stylus,type);e.pointerType='pen';e.width=1;e.height=1;e.explicit=true;start(e);return;
  }}
  for(const t of changed){const e=directEvent(ev,t,type);const fn=type==='pointerdown'?(allowInk?start:()=>{}):type==='pointermove'?move:end;
   if(current?.direct&&current.explicit&&current.id===e.pointerId){e.pointerType='pen';e.explicit=true;fn(e);continue}
   if(t.touchType==='stylus')continue;
   routeTouch(e,fn,false);
  }
 }
 function changePage(n){end();resetGesture();model.page=clamp(n,0,model.pages.length-1);draw();persist();updateControls()}
 function undoRedo(redo){end();const h=historyFor(page()),from=redo?h.redo:h.undo,to=redo?h.undo:h.redo;if(!from.length)return;const next=from.at(-1);if(next.append){const stroke=next.append;if(redo){if(pointCount+stroke.points.length>MAX_POINTS){info('Không thể làm lại vì đã đạt giới hạn bộ nhớ nháp.');return}page().strokes.push(stroke);pointCount+=stroke.points.length}else{if(page().strokes.at(-1)!==stroke)return;page().strokes.pop();pointCount-=stroke.points.length}from.pop();to.push(next);draw();persist();updateControls();return}const nextCount=next.reduce((n,s)=>n+s.points.length,0),oldCount=page().strokes.reduce((n,s)=>n+s.points.length,0);if(pointCount-oldCount+nextCount>MAX_POINTS){info('Không thể hoàn tác vì đã đạt giới hạn bộ nhớ nháp.');return}to.push(page().strokes.slice());page().strokes=from.pop();recalc();draw();persist();updateControls()}
 function place(p,x,y,w,h){const v=viewport(),r=boxBounds(x,y,w,h,v.w,v.h);Object.assign(p.style,{left:r.x+'px',top:r.y+'px',width:r.w+'px',height:r.h+'px'});return r}
 function constrain(p){if(!p||p.hidden||(p===scratch&&mode!=='float'))return;const r=p.getBoundingClientRect();if(p===calc&&p.classList.contains('ms-calc-compact')){const n=calcSize(r.width,viewport());place(p,r.x,r.y,n.w,n.h)}else place(p,r.x,r.y,r.width,r.height)}
 function floatControls(p,handle){handle.tabIndex=0;handle.setAttribute('aria-label','Kéo để di chuyển cửa sổ; dùng phím mũi tên khi tập trung vào thanh kéo');const grip=el('div','ms-resize','◢');grip.tabIndex=0;grip.setAttribute('role','button');grip.setAttribute('aria-label','Đổi kích thước cửa sổ, phím mũi tên');p.append(grip);function drag(target,resize){let gesture=null;target.addEventListener('pointerdown',ev=>{if(gesture||ev.button!==0||(p===scratch&&mode!=='float'))return;ev.preventDefault();bring(p);const r=p.getBoundingClientRect();gesture={id:ev.pointerId,x:ev.clientX,y:ev.clientY,r};try{target.setPointerCapture(ev.pointerId)}catch{}p.classList.add('ms-moving')});target.addEventListener('pointermove',ev=>{if(!gesture||gesture.id!==ev.pointerId)return;const {r,x,y}=gesture,dx=ev.clientX-x,dy=ev.clientY-y,v=viewport();if(resize){if(p===calc&&p.classList.contains('ms-calc-compact')){const n=calcSize(r.width+(Math.abs(dx)>=Math.abs(dy)?dx:dy*407/697),v);place(p,r.x,r.y,n.w,n.h)}else place(p,r.x,r.y,clamp(r.width+dx,Math.min(275,v.w),v.w-r.x),clamp(r.height+dy,Math.min(285,v.h),v.h-r.y))}else place(p,r.x+dx,r.y+dy,r.width,r.height)});const stop=ev=>{if(!gesture||(ev&&ev.pointerId!==gesture.id))return;gesture=null;p.classList.remove('ms-moving');fit()};target.addEventListener('pointerup',stop);target.addEventListener('pointercancel',stop);target.addEventListener('lostpointercapture',stop);target.addEventListener('keydown',ev=>{if((p===scratch&&mode!=='float')||!['ArrowUp','ArrowDown','ArrowLeft','ArrowRight'].includes(ev.key))return;ev.preventDefault();const r=p.getBoundingClientRect(),dx=ev.key==='ArrowLeft'?-16:ev.key==='ArrowRight'?16:0,dy=ev.key==='ArrowUp'?-16:ev.key==='ArrowDown'?16:0,v=viewport();if(resize){if(p===calc&&p.classList.contains('ms-calc-compact')){const n=calcSize(r.width+(dx||dy*407/697),v);place(p,r.x,r.y,n.w,n.h)}else place(p,r.x,r.y,clamp(r.width+dx,Math.min(275,v.w),v.w-r.x),clamp(r.height+dy,Math.min(285,v.h),v.h-r.y));}else place(p,r.x+dx,r.y+dy,r.width,r.height);fit()})}drag(handle,false);drag(grip,true);return target=>drag(target,false)}
 function updateClock(value){for(const p of [calc,scratch]){const n=p?.querySelector('.ms-tool-clock');if(n){n.hidden=value==null;n.textContent=value||''}}}
 function shell(title,close){const p=el('section','ms-window');p.setAttribute('role','region');p.setAttribute('aria-label',title);const head=el('div','ms-window-head'),handle=el('div','ms-drag','⠿  '+title),actions=el('div','ms-head-actions');const timer=el('span','ms-tool-clock',getClock()||'');timer.hidden=!getClock();timer.setAttribute('aria-label','Thời gian còn lại');head.append(handle,timer,actions,btn('×',close,'Ẩn '+title));p.append(head);p.addEventListener('pointerdown',()=>bring(p));document.body.append(p);const bindMove=floatControls(p,handle);return {p,actions,bindMove}}
 function showCalc(){
  if(!active)return;
  if(!calc){
   const s=shell('Casio fx-580VN X',()=>{calc.hidden=true});calc=s.p;calc.classList.add('ms-calc');
   const v=viewport(),w=Math.min(365,v.w-12,(v.h-52)*407/697),h=Math.min(v.h-12,w*697/407+40);place(calc,v.w-w-8,8,w,h);
   s.actions.append(btn('−',()=>resizeCalc(.87),'Thu nhỏ máy tính'),btn('+',()=>resizeCalc(1.15),'Phóng to máy tính'));
   const base=calculatorSource(global.ToanCalculatorConfig,global.location?.origin);const candidate=base?(()=>{const u=new URL(base);u.searchParams.set('embed','1');return u.href})():null;
   const frame=el('iframe','ms-calc-frame');frame.setAttribute('sandbox','allow-scripts allow-same-origin');frame.referrerPolicy='no-referrer';frame.setAttribute('allow',"camera 'none'; microphone 'none'; geolocation 'none'; clipboard-read 'none'; clipboard-write 'none'");
   const frameBox=el('div','ms-calc-frame-box');frameBox.append(frame);const zones=['top','left','right'].map(side=>{const zone=el('div','ms-calc-body-drag ms-calc-body-drag-'+side);zone.title='Giữ và kéo thân máy để di chuyển';zone.hidden=true;s.bindMove(zone);if(side!=='top'){zone.tabIndex=-1;zone.setAttribute('aria-hidden','true')}frameBox.append(zone);return zone});
   const retry=btn('B',()=>{if(candidate)setSource(candidate)},'Chuyển sang máy tính phương án B');
   function setSource(url){const isB=!!candidate&&url===candidate;calc.classList.toggle('ms-calc-compact',isB);zones.forEach(zone=>zone.hidden=!isB);frame.title=isB?'Giả lập fx-580VN X – phương án B':'Giả lập Casio fx-580VN X từ Tikz-Physics';retry.hidden=!candidate||isB;if(frame.src!==url)frame.src=url;}
   if(candidate)s.actions.append(retry);
   calc.insertBefore(frameBox,calc.querySelector('.ms-resize'));setSource(candidate||CALC_URL);
  }
  calc.hidden=false;constrain(calc);bring(calc)
 }
 function calcSize(w,v){const max=Math.max(1,Math.min(v.w-4,(v.h-4)*407/697));w=clamp(w,Math.min(205,max),max);return {w,h:w*697/407}}
 function resizeCalc(f){const r=calc.getBoundingClientRect(),v=viewport();if(calc.classList.contains('ms-calc-compact')){const n=calcSize(r.width*f,v);place(calc,r.x,r.y,n.w,n.h)}else place(calc,r.x,r.y,clamp(r.width*f,Math.min(205,v.w),v.w),clamp(r.height*f,Math.min(285,v.h),v.h));bring(calc)}
 function setSplit(on){const was=document.body.classList.contains('ms-split');if(was===on)return;const scroll=was?root.scrollTop:window.scrollY;const anchor=scroll>10?Array.from(root.querySelectorAll('.question')).find(q=>q.getBoundingClientRect().bottom>40):null;const offset=anchor?.getBoundingClientRect().top||0;document.body.classList.toggle('ms-split',on);requestAnimationFrame(()=>{if(!active)return;if(anchor){const delta=anchor.getBoundingClientRect().top-offset;if(on)root.scrollTop+=delta;else window.scrollBy(0,delta)}else if(on)root.scrollTop=0;else window.scrollTo(0,0)})}
 function applyMode(next){end();resetGesture();if(!scratch)return;setSettings(false);const old=mode;if(old==='float'&&next!=='float')floatRect=scratch.getBoundingClientRect();mode=next;setSplit(mode==='split'&&!scratch.hidden);scratch.classList.toggle('ms-scratch-split',mode==='split');scratch.classList.toggle('ms-scratch-full',mode==='full');ratio.hidden=mode!=='split';if(mode==='float'&&old!=='float'){const v=viewport(),r=floatRect;place(scratch,r?.x??Math.max(6,v.w-Math.min(530,v.w-12)-8),r?.y??12,r?.width??Math.min(530,v.w-12),r?.height??Math.min(730,v.h-24))}for(const [b,m] of [[splitButton,'split'],[floatButton,'float'],[fullButton,'full']])b.setAttribute('aria-pressed',String(mode===m));document.documentElement.style.setProperty('--ms-scratch-share',share+'%');bring(scratch);requestAnimationFrame(()=>{fit();global.CH1Runtime?.markMathOverflow?.(root)})}
 function setSettings(open){if(!settingsPanel)return;settingsPanel.hidden=!open;settingsBtn.setAttribute('aria-expanded',String(open));fit()}
 function hideScratch(){end();resetGesture();setSettings(false);persist();scratch.hidden=true;document.body.classList.remove('ms-ink-open');setSplit(false);requestAnimationFrame(()=>global.CH1Runtime?.markMathOverflow?.(root))}
 function showScratch(next){if(!active)return;if(!scratch){const s=shell('Giấy nháp',hideScratch);scratch=s.p;scratch.classList.add('ms-scratch');const v=viewport();place(scratch,Math.max(6,v.w-Math.min(530,v.w-12)-8),12,Math.min(530,v.w-12),Math.min(730,v.h-24));const tools=el('div','ms-scratch-tools'),modes=el('div','ms-scratch-modes');settingsPanel=el('div','ms-scratch-settings');settingsPanel.hidden=true;settingsPanel.id='ms-scratch-settings';settingsBtn=btn('⋯',()=>{end();resetGesture();setSettings(settingsPanel.hidden)},'Tùy chọn giấy nháp');settingsBtn.setAttribute('aria-expanded','false');settingsBtn.setAttribute('aria-controls','ms-scratch-settings');s.actions.append(settingsBtn);splitButton=btn('Chia đôi',()=>applyMode('split'));floatButton=btn('Thả nổi',()=>applyMode('float'));fullButton=btn('Toàn màn',()=>applyMode('full'),'Nháp toàn màn hình');modes.append(splitButton,floatButton,fullButton,btn('Casio',showCalc,'Mở máy tính Casio'));ratio=el('label','ms-share','Độ rộng nháp ');const slider=el('input');slider.type='range';slider.min=35;slider.max=65;slider.value=share;slider.setAttribute('aria-label','Tỉ lệ màn hình giấy nháp');slider.oninput=()=>{share=Number(slider.value);document.documentElement.style.setProperty('--ms-scratch-share',share+'%');fit()};ratio.append(slider);modes.append(ratio);penBtn=btn('Bút',()=>{end();resetGesture();applyView();tool='pen';updateControls()});eraseBtn=btn('Tẩy',()=>{end();resetGesture();applyView();tool='erase';updateControls()},'Tẩy cả nét');const color=choose('Màu bút',colors.map((c,i)=>[c,['Đen','Xanh dương','Đỏ','Xanh lá'][i]]),model.color,v=>{end();model.color=v;tool='pen';persist();updateControls()});const thick=choose('Độ dày nét',[[2,'Mảnh'],[3,'Vừa'],[5,'Đậm'],[8,'Rất đậm']],model.width,v=>{end();model.width=Number(v);persist()});undoBtn=btn('↶',()=>undoRedo(false),'Hoàn tác');redoBtn=btn('↷',()=>undoRedo(true),'Làm lại');const paper=choose('Loại giấy',[['grid','Ô vuông'],['lined','Kẻ ngang'],['plain','Giấy trắng']],model.paper,v=>{end();model.paper=v;draw();persist()});palm=el('input');palm.type='checkbox';palm.title='Chống tì tay: chỉ nhận đầu bút được trình duyệt nhận diện là pen. Bỏ chọn để viết bằng ngón tay hoặc chuột; chống tì tay sẽ kém chính xác hơn.';palm.onchange=()=>{end();resetGesture();model.penOnly=palm.checked;if(model.penOnly)model.fastTouch=false;persist();updateControls()};const palmLabel=append(el('label','ms-pen-only'),palm,el('span','','Chống tì tay'));fastToggle=el('input');fastToggle.type='checkbox';fastToggle.title='Bút bên thứ ba: nhận cảm ứng trực tiếp nếu trình duyệt hỗ trợ; lọc vùng tiếp xúc lớn, không thể chống tì tay tuyệt đối.';fastToggle.onchange=()=>{end();resetGesture();model.fastTouch=fastToggle.checked;if(model.fastTouch)model.penOnly=false;persist();updateControls()};const fastLabel=append(el('label','ms-pen-only ms-fast-touch'),fastToggle,el('span','','Bút bên thứ ba'));tools.append(penBtn,eraseBtn,color,undoBtn,redoBtn);const zoomBar=el('div','ms-paper-zoom');zoomLabel=btn('100%',resetZoom,'Đặt lại zoom trang nháp');zoomLabel.classList.add('ms-zoom-label');tools.append(zoomLabel);predictionToggle=el('input');predictionToggle.type='checkbox';predictionToggle.checked=predictionEnabled;predictionToggle.title='Nét dự đoán tạm thời cho bút pen nếu trình duyệt hỗ trợ, không lưu vào giấy.';predictionToggle.onchange=()=>{predictionEnabled=predictionToggle.checked;clearPrediction()};const predictionLabel=append(el('label','ms-pen-only'),predictionToggle,el('span','','Dự đoán nét'));zoomBar.append(btn('−',()=>zoomButton(1/1.25),'Thu nhỏ trang nháp'),btn('+',()=>zoomButton(1.25),'Phóng to trang nháp'),btn('Vừa trang',resetZoom,'Vừa trang'),predictionLabel);const prefs=el('div','ms-scratch-preferences');prefs.append(thick,paper,palmLabel,fastLabel);settingsPanel.append(modes,prefs,zoomBar);board=el('div','ms-paper-board');canvas=el('canvas','ms-paper');canvas.setAttribute('aria-label','Vùng viết nháp bằng bút cảm ứng, ngón tay hoặc chuột');ctx=canvas.getContext('2d');paperStack=el('div','ms-paper-stack');liveCanvas=el('canvas','ms-ink-live');liveCanvas.setAttribute('aria-hidden','true');liveCtx=liveCanvas.getContext('2d');predictedCanvas=el('canvas','ms-ink-predicted');predictedCanvas.setAttribute('aria-hidden','true');predictedCtx=predictedCanvas.getContext('2d');paperStack.append(canvas,liveCanvas,predictedCanvas);board.append(paperStack);for(const event of ['touchstart','touchmove','touchend','touchcancel']){canvas.addEventListener(event,e=>{e.stopPropagation?.();touchInput(e)},{passive:false});board.addEventListener(event,e=>{if(e.target!==canvas)touchInput(e,false)},{passive:false})};for(const [event,fn] of [['pointerdown',start],['pointermove',move],['pointerup',end],['pointercancel',end],['lostpointercapture',end]]){canvas.addEventListener(event,e=>{e.stopPropagation?.();routePointer(e,fn,event)},{passive:false});board.addEventListener(event,e=>{if(e.target!==canvas)routePointer(e,()=>{},event)},{passive:false})}board.addEventListener('wheel',e=>{if(!e.ctrlKey&&!e.metaKey)return;e.preventDefault();if(gestureLock)return;end();resetGesture();const p=centerPoint(e);setZoom(view.z*Math.exp(-e.deltaY*.003),p.x,p.y);fit()},{passive:false});for(const event of ['gesturestart','gesturechange','gestureend'])board.addEventListener(event,e=>{if(e.cancelable)e.preventDefault()},{passive:false});board.addEventListener('contextmenu',ev=>ev.preventDefault());board.addEventListener('selectstart',ev=>ev.preventDefault());const pages=el('div','ms-pages');backBtn=btn('‹',()=>changePage(model.page-1),'Trang trước');nextBtn=btn('›',()=>changePage(model.page+1),'Trang sau');addBtn=btn('+ Trang',()=>{end();if(model.pages.length>=MAX_PAGES)return;model.pages.push(blank());changePage(model.pages.length-1)},'Thêm trang nháp');pageStatus=el('span','ms-page-label');const clear=btn('Xóa trang',()=>{end();if(page().strokes.length){remember();page().strokes=[];recalc();draw();persist();updateControls()}},'Xóa nét viết trên trang hiện tại');clear.classList.add('ms-clear-page');pages.append(backBtn,pageStatus,nextBtn,addBtn);const more=el('div','ms-scratch-preferences');more.append(clear,btn('Đo bút',showInputStats,'Đo độ trễ nhận nét'));settingsPanel.append(more);saveStatus=el('div','ms-save-status');saveStatus.setAttribute('role','status');for(const n of [tools,settingsPanel,board,pages,saveStatus])scratch.insertBefore(n,scratch.querySelector('.ms-resize'));observer=new ResizeObserver(fit);observer.observe(board);updateControls();if(initialError)info(initialError)}scratch.hidden=false;document.body.classList.add('ms-ink-open');applyMode(next||mode);fit()}
 function blockSelection(ev){if(!scratch||scratch.hidden)return;const t=ev.target;if(t?.closest?.('input,textarea,select,[contenteditable]:not([contenteditable="false"])'))return;ev.preventDefault()}
 document.addEventListener?.('selectstart',blockSelection,true);document.addEventListener?.('contextmenu',blockSelection,true);
 function onInkReady(){if(scratch&&!current){draw();info()}}
 window.addEventListener('ms-ink-ready',onInkReady);
 function onResize(){constrain(calc);constrain(scratch);fit();global.CH1Runtime?.markMathOverflow?.(root)}
 function onLeave(){if(current)end();clearPrediction();resetGesture();if(scratch)persist()}
 function onVisibility(){if(document.visibilityState==='hidden')onLeave()}
 window.addEventListener('resize',onResize);window.visualViewport?.addEventListener('resize',onResize);window.addEventListener('pagehide',onLeave);document.addEventListener?.('visibilitychange',onVisibility);
 return {showCalc,showScratch,updateClock,dispose(){active=false;onLeave();if(controlsTimer!==null)clearTimeout(controlsTimer);observer?.disconnect();window.removeEventListener('ms-ink-ready',onInkReady);window.removeEventListener('resize',onResize);window.visualViewport?.removeEventListener('resize',onResize);window.removeEventListener('pagehide',onLeave);document.removeEventListener?.('visibilitychange',onVisibility);document.removeEventListener?.('selectstart',blockSelection,true);document.removeEventListener?.('contextmenu',blockSelection,true);document.body.classList.remove('ms-ink-open');cancelSave();calc?.remove();scratch?.remove();document.body.classList.remove('ms-split');document.documentElement.style.removeProperty('--ms-scratch-share')}}
}
function mount(options){if(instance)instance.dispose();instance=create(options);return instance}
global.ToanExamTools={mount};
})(globalThis);
