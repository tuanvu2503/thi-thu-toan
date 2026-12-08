const assert=require('node:assert/strict');
const {sanitize,empty,hit,boxBounds,MAX_PAGES,MAX_POINTS}=require('../latex/learning/exam-tools.js');
const s={color:'#234b9b',width:3,points:[[.1,.1,.5],[.9,.9,.7]]};
assert.deepEqual(sanitize(null),empty());
const input={version:1,pages:[{strokes:[s,{color:'url(test)',width:3,points:[[.1,.1,.5]]},{color:'#234b9b',width:3,points:[[2,-1,3],[null,1,1]]}]}],page:5,paper:'lined',penOnly:true,color:'#234b9b',width:5};
const data=sanitize(input);assert.equal(data.page,0);assert.equal(data.pages[0].strokes.length,2);assert.deepEqual(data.pages[0].strokes[1].points,[[1,0,1]]);assert.equal(data.penOnly,true);assert.equal(data.paper,'lined');assert.equal(data.width,5);
assert.equal(sanitize({...input,pages:Array(MAX_PAGES+10).fill({strokes:[]})}).pages.length,MAX_PAGES);
assert.equal(sanitize({...input,pages:[{strokes:[{...s,points:Array(MAX_POINTS+1).fill([0,0,.5])}]}]}).pages[0].strokes.length,0);
assert.equal(hit(s,400,500,800,1000,12),true);assert.equal(hit(s,400,100,800,1000,12),false);assert.deepEqual(boxBounds(700,900,400,650,800,600),{x:400,y:0,w:400,h:600});
console.log('PASS scratchpad: validates stored strokes, bounds, limits, eraser hit testing, window clamping');

const {calculatorSource}=require('../latex/learning/exam-tools.js');
const origin='https://school.example';
assert.equal(calculatorSource({enabled:false,url:'https://calc.example/'},origin),null);
for(const url of ['','javascript:alert(1)','http://calc.example/','https://school.example/calc/','https://user:pass@calc.example/','/calc/'])assert.equal(calculatorSource({enabled:true,url},origin),null);
assert.equal(calculatorSource({enabled:true,url:'https://calc.example/'},origin),'https://calc.example/');
assert.equal(calculatorSource({enabled:true,url:'https://calc.example/'},null),null);
console.log('PASS calculator configuration: disabled by default, HTTPS and separate origin only');
