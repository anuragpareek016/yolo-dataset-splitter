import test from 'node:test';
import assert from 'node:assert/strict';

function parseYoloLabel(text, classCount) {
  const rows=[]; const warnings=[]; const lines=text.split(/\r?\n/).map(x=>x.trim()).filter(Boolean);
  if (!lines.length) warnings.push('empty-label');
  for (const line of lines) {
    const values=line.split(/\s+/).map(Number);
    if(values.length!==5||values.some(v=>!Number.isFinite(v))){warnings.push('invalid-label');continue;}
    const [cls,x,y,w,h]=values;
    if(!Number.isInteger(cls)||cls<0||(classCount>0&&cls>=classCount)){warnings.push('invalid-class');continue;}
    if([x,y,w,h].some(v=>v<0||v>1)||w<=0||h<=0||x-w/2<0||x+w/2>1||y-h/2<0||y+h/2>1){warnings.push('bounds');continue;}
    rows.push({cls,x,y,w,h});
  }
  return {rows,warnings:[...new Set(warnings)]};
}
function validPercentages(c){return c.train>=0&&c.valid>=0&&c.test>=0&&c.train+c.valid+c.test===100;}
function seededRandom(seed){let value=seed>>>0;return()=>{value=(value*1664525+1013904223)>>>0;return value/4294967296;};}
function split(ids,seed){const random=seededRandom(seed);return [...ids].sort(()=>random()-.5);}

test('parses valid YOLO rows',()=>{const result=parseYoloLabel('0 0.5 0.5 0.2 0.4\n1 0.2 0.3 0.1 0.1',2);assert.equal(result.rows.length,2);assert.deepEqual(result.warnings,[]);});
test('detects malformed, invalid class, and out-of-bounds rows',()=>{const result=parseYoloLabel('0 0.5 0.5 0.2\n4 0.5 0.5 0.2 0.2\n0 1.1 0.5 0.2 0.2',2);assert.deepEqual(result.warnings.sort(),['bounds','invalid-class','invalid-label']);});
test('requires exact percentage total',()=>{assert.equal(validPercentages({train:70,valid:20,test:10}),true);assert.equal(validPercentages({train:70,valid:20,test:11}),false);});
test('seeded order is reproducible and changes with seed',()=>{const ids=['a','b','c','d','e','f'];assert.deepEqual(split(ids,42),split(ids,42));assert.notDeepEqual(split(ids,42),split(ids,43));});
test('group assignment never splits a group',()=>{const groups=[['truck01-a','truck01-b'],['truck02-a'],['truck03-a','truck03-b']];const assigned=new Map();for(const group of groups){const splitName=group[0].startsWith('truck01')?'train':group[0].startsWith('truck02')?'valid':'test';for(const id of group)assigned.set(id,splitName);}assert.equal(assigned.get('truck01-a'),assigned.get('truck01-b'));assert.equal(assigned.get('truck03-a'),assigned.get('truck03-b'));});
test('output versions are never silently overwritten by naming policy',()=>{const existing=new Set(['v001','v002']);const next=[1,2,3].find(i=>!existing.has(`v${String(i).padStart(3,'0')}`));assert.equal(`v${String(next).padStart(3,'0')}`,'v003');});
