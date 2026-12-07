const assert=require('node:assert/strict'),{normalize}=require('../latex/multicols.js');
const t=text=>({type:'text',text}),a={type:'image',src:'assets/a.svg'},b={type:'image',src:'assets/b.svg'};
const old=[t('Đề bài\\vspace{-10pt}\n\\begin{multicols}{2}'),a,t('Bảng 1'),b,t('Bảng 2\n\\end{multicols}\n\\vspace{-10pt}\nXét đúng sai')];
const snapshot=JSON.stringify(old),out=normalize(old);assert.equal(JSON.stringify(old),snapshot);assert.equal(out[1].layout,'multicols');assert.deepEqual(out[1].left,[a,t('Bảng 1')]);assert.equal(out[1].right[0],b);assert.equal(out[1].right[1].text.trim(),'Bảng 2');assert.match(out[2].text,/Xét đúng sai/);assert.ok(!JSON.stringify(out).includes('vspace'));
const math=t('$x\\hspace{2pt}+1$');assert.deepEqual(normalize([math]),[math]);
const explicit=normalize([t('\\begin{multicols}{2}A\\columnbreak B\\end{multicols}')]);assert.equal(explicit[0].left[0].text,'A');assert.equal(explicit[0].right[0].text,' B');
const already={type:'row',left:[t('A')],right:[t('B')]};assert.deepEqual(normalize([already]),[already]);assert.deepEqual(normalize(out),out);
assert.equal(normalize([t('\\begin{multicols}{3}A\\columnbreak B\\columnbreak C\\end{multicols}')]).map(n=>n.text.trim()).join(' '),'A B C');
console.log('multicols tests passed');
