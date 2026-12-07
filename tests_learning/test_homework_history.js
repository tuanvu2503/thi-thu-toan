const assert=require('node:assert/strict');const M=require('../latex/learning/model.js');
const tasks=Object.freeze([{id:'old',title:'Nguyên hàm',class_name:'12A1',week_start:'2026-11-30'},{id:'current',title:'Xác suất',class_name:'12A1',week_start:'2026-12-07'},{id:'other',title:'Hình học',class_name:'12A2',week_start:'2026-11-30'}].map(Object.freeze));
const opts={week:'2026-12-07',isDone:t=>t.id==='old'};const ids=arg=>M.homeworkFilter(tasks,{...opts,...arg}).map(x=>x.id);
assert.deepEqual(ids({}),['old','current','other']);assert.deepEqual(ids({mode:'week'}),['current']);assert.deepEqual(ids({mode:'pending'}),['current','other']);assert.deepEqual(ids({mode:'done'}),['old']);assert.deepEqual(ids({className:'12A1',query:'NGUYÊN'}),['old']);assert.deepEqual(ids({className:'12A1',mode:'done',week:'2026-12-14'}),['old']);assert.equal(tasks.length,3);
console.log('PASS homework history: all weeks, selected week, pending, done, class, search, immutable source');
