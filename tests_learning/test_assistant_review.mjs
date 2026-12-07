import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
const read=p=>fs.readFileSync(new URL('../'+p,import.meta.url),'utf8');
const source=read('latex/learning/exam.js');
const split=source.lastIndexOf('(async()=>{try{member=');
assert.ok(split>0);
const tid='12345678-1234-1234-1234-123456789abc', sid='12345678-1234-1234-1234-123456789abd';
const q={id:'q1',kind:'short',stem:[{type:'text',text:'1+1'}]};
const detail={student_name:'Test student',task:{id:tid,exam_slug:'test',bank_id:tid,show_review:false,exam:{schema:1,title:'Test',questions:[{id:'q1',kind:'short'}]}},attempt:{task_id:tid,student_id:sid,answers:{q1:'1'},review:[{id:'q1',kind:'short',answer:'2',got:0,max:.5,correct:false}],points:0,max_points:.5}};
async function run({deny=false,drive=true,student=false}={}){
 const calls=[],rendered=[],errors=[];const ctx=vm.createContext({URLSearchParams,console,document:{getElementById:()=>({}),addEventListener(){}},window:{addEventListener(){}},location:{search:`?task=${tid}&student=${sid}`,hash:''},localStorage:{getItem(){throw Error('review must not read drafts')},setItem(){throw Error('review must not write drafts')},removeItem(){}},CH1Runtime:{fresh:()=>({answers:{},submitted:false})},CH1Scoring:{normalize:()=>({})},CH1Learn:{idValid:x=>!!x,profile:async()=>({id:sid,is_teacher:!student,is_assistant:!student}),ok:async x=>x,task:async()=>{if(!student)throw Error('raw task request');return detail.task},attempt:async()=>{if(!student)throw Error('raw attempt request');return {...detail.attempt,review:[],answers:{}}},submit:()=>{throw Error('review must never submit')},client:()=>({from(){throw Error('raw table access')},rpc(name,args){calls.push([name,args]);if(name==='ch1_assistant_attempt_detail'){if(deny)throw Error('Không có quyền');return detail}if(name==='ch1_drive_task_mode')return drive;if(name==='ch1_bank_task_assets')return {};throw Error(name)}})},ToanDrive:{doc:async(kind,id,path)=>{calls.push([path,id]);return {questions:[path==='questions'?q:{...q,solution:[{type:'text',text:'2'}]}]}}},capture:obj=>rendered.push(obj),captureError:msg=>errors.push(msg)});
 const override="\nrenderExam=()=>capture({teacherView,showReview,studentName,state,exam,serverAttempt});error=e=>captureError(e.message);\n";
 vm.runInContext(source.slice(0,split)+override+"globalThis.done="+source.slice(split),ctx);await ctx.done;return {calls,rendered,errors};
}
const ok=await run();assert.deepEqual(ok.errors,[]);assert.equal(ok.rendered.length,1);const view=ok.rendered[0];assert.equal(view.teacherView,true);assert.equal(view.showReview,true);assert.equal(view.state.submitted,true);assert.equal(view.state.answers.q1,'1');assert.equal(view.exam.questions[0].answer,'2');assert.equal(view.exam.questions[0].solution[0].text,'2');assert.equal(view.serverAttempt.points,0);assert.deepEqual(ok.calls.map(c=>c[0]),['ch1_assistant_attempt_detail','ch1_drive_task_mode','questions','review']);
const denied=await run({deny:true});assert.equal(denied.rendered.length,0);assert.equal(denied.errors[0],'Không có quyền');assert.deepEqual(denied.calls.map(c=>c[0]),['ch1_assistant_attempt_detail']);
const legacy=await run({drive:false});assert.equal(legacy.rendered[0].state.submitted,true);assert.ok(legacy.calls.some(c=>c[0]==='ch1_bank_task_assets'));
const pupil=await run({student:true});assert.equal(pupil.rendered[0].showReview,false);assert.equal(pupil.calls.length,0);
const teacher=read('latex/learning/teachers.js'),portal=read('latex/learning/portal.js');assert.ok(teacher.includes('Xin chào Thầy/Cô')&&portal.includes('Xin chào Thầy/Cô'));assert.ok(!/giáo viên (phụ|chính)/i.test(teacher));assert.ok(teacher.includes('attemptLink(a.task_id,s.id')&&teacher.includes('attemptLink(item.id,a.student_id)'));
console.log('PASS assistant review: scoped RPC, read-only, Drive/legacy, denied access, hidden student review, neutral labels and both navigation paths');
