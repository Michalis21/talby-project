'use strict';
// Voice corrections of what Talby just typed: parsing, planning, and the safety order in the helper.
const test=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path');
const {parseCorrection,planCorrection,describeCorrection,lastSentence,lastWord}=require('../src/core/dictation-corrections.cjs');

test('correction phrases are recognised, ordinary dictation is not',()=>{
  assert.deepEqual(parseCorrection('Scratch that.'),{op:'scratch'});
  assert.deepEqual(parseCorrection('delete that'),{op:'scratch'});
  assert.deepEqual(parseCorrection('Delete the last sentence.'),{op:'delete',unit:'sentence'});
  assert.deepEqual(parseCorrection('remove the last word'),{op:'delete',unit:'word'});
  assert.deepEqual(parseCorrection('Replace the last sentence with I will be there at five.'),{op:'replace',unit:'sentence',text:'I will be there at five.'});
  assert.deepEqual(parseCorrection('change the last word to “Thursday”'),{op:'replace',unit:'word',text:'Thursday'});
  for(const text of ['I need to delete that file today.','Replace the battery.','The last sentence was long.','replace the last word with','',null,'x'.repeat(700)])assert.equal(parseCorrection(text),null,String(text).slice(0,30));
});

test('edits select back exactly the typed characters and keep spacing and punctuation',()=>{
  const typed='Hi Anna. I will be late to the meeting.';
  assert.deepEqual(planCorrection(typed,{op:'replace',unit:'sentence',text:'I will be there at five'}),{remove:'I will be late to the meeting.',insert:'I will be there at five.',after:'Hi Anna. I will be there at five.',words:1,old:'I will be late to the meeting.',text:'I will be there at five.',sentenceStart:true});
  assert.deepEqual(planCorrection(typed,{op:'replace',unit:'word',text:'call.'}),{remove:'meeting.',insert:'call.',after:'Hi Anna. I will be late to the call.',words:1,old:'meeting',text:'call',sentenceStart:false});
  assert.deepEqual(planCorrection(typed,{op:'delete',unit:'sentence'}),{remove:' I will be late to the meeting.',insert:'',after:'Hi Anna.',words:1});
  assert.deepEqual(planCorrection(typed,{op:'delete',unit:'word'}),{remove:' meeting.',insert:'.',after:'Hi Anna. I will be late to the.',words:1});
  assert.deepEqual(planCorrection(typed,{op:'scratch'}),{remove:typed,insert:'',after:'',words:9});
  assert.equal(planCorrection('Call me back',{op:'replace',unit:'sentence',text:'text me later'}).insert,'Text me later');
  assert.deepEqual(lastSentence('First line\nSecond one'),[11,21]);
  assert.deepEqual(lastWord('Wait (really)!'),[6,12]);
  assert.match(planCorrection('',{op:'scratch'}).error,/Dictate something first/);
  assert.match(planCorrection('...',{op:'delete',unit:'word'}).error,/no word/);
  assert.match(describeCorrection({op:'replace',unit:'word'},{target:{app:'notepad'}}),/^Replaced the last word in Notepad\.$/);
  assert.match(describeCorrection({op:'scratch'},{target:{app:'WINWORD'},words:3}),/^Removed what Talby just typed in Microsoft Word \(3 words\)\.$/);
});

test('corrections only touch text Talby typed in the same window, and check it first',()=>{
  const main=fs.readFileSync(path.join(__dirname,'../src/main.cjs'),'utf8');
  const fix=main.slice(main.indexOf('async function deliverCorrection'),main.indexOf('async function saveWritingStyle'));
  assert.match(main,/typed\.target\.handle===target\.handle&&typed\.target\.pid===target\.pid&&Date\.now\(\)-typed\.at<CORRECTION_AGE_MS/);
  // Select, read back, compare, and only then type or delete; a mismatch collapses the selection.
  const order=['keys(\'select-back\')','copySelection(target)','selected!==plan.remove','keys(\'collapse\')','action:\'type\'','keys(\'delete\')'].map(s=>fix.indexOf(s));
  assert.ok(order.every(i=>i>0),JSON.stringify(order));assert.deepEqual([...order].sort((a,b)=>a-b),order);
  const host=fs.readFileSync(path.join(__dirname,'../desktop/native-host/TalbySystemHost.cs'),'utf8');
  const keys=host.slice(host.indexOf('static object EditKeys'),host.indexOf('// ---- Windows of running apps'));
  assert.match(keys,/fg!=hwnd\|\|\(int\)now!=pid/);assert.match(keys,/FocusedIsPassword\(\)==true/);assert.match(keys,/Blocked\.Contains\(app\)/);
  assert.match(keys,/Int\(request,"count",1,4000\)/);assert.ok(keys.indexOf('FocusedIsPassword')<keys.indexOf('SideEffectStarted=true'));
});
