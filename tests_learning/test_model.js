const assert=require('node:assert/strict'), M=require('../latex/learning/model.js');
assert.equal(M.monday(new Date('2026-12-06T17:10:00Z')),'2026-12-07');
assert.equal(M.monday(new Date('2026-12-06T16:59:00Z')),'2026-11-30');
assert.equal(M.plus('2026-12-28',7),'2027-01-04');
const data=M.stats([{submitted_at:'2026-12-03',points:8,max_points:10,review:[{topic:'Xác suất',correct:false},{topic:'Hàm số',correct:true}]},{submitted_at:'2026-12-01',points:3,max_points:5,review:[{topic:'Xác suất',correct:false},{topic:'Hàm số',correct:true}]}]);
assert.deepEqual(data.scores,[6,8]);assert.equal(data.average,7);assert.equal(data.change,2);assert.equal(data.wrong,2);assert.equal(data.topics[0].topic,'Xác suất');assert.equal(data.topics[0].wrong,2);assert.ok(M.tips(data)[0].includes('Mẫu còn ít'));assert.equal(M.stats([]).average,null);assert.equal(M.grade({points:0,max_points:0}),null);
console.log('Learning model: all assertions passed');
