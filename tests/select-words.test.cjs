'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const {spanOf,selectWords}=require('../src/core/select-words.cjs'),{interpretRequest}=require('../src/core/request-routing.cjs'),{validateAction}=require('../src/core/action-registry.cjs');
const row=(text,y,x=0)=>({words:text.split(' ').map((t,i)=>({text:t,x:x+i*60,y,width:50,height:12}))});
const lines=[row('Heading',0),row('The umbrella is red. It stands',60),row('by the door. Nobody uses it.',76),row('Another total part',140)];

test('the everyday ways to say it, and what stays as it was',()=>{
  const ask=t=>interpretRequest(t),is=(t,want)=>{const got=ask(t);assert.deepEqual(got,validateAction(got));assert.deepEqual(got,{type:'click',...want},t);};
  is('Select this paragraph.',{name:'the pointer',at:'pointer',how:'select',unit:'paragraph'});
  is('select from budget to net total',{name:'budget',how:'select',until:'net total'});
  is('select everything from here to deadline',{name:'the pointer',at:'pointer',how:'select',until:'deadline'});
  is('select from budget to here',{name:'budget',at:'pointer',how:'select',until:'the pointer'});
  is('select the words net total',{name:'net total',how:'select'});
  assert.equal(ask('select this word').how,'double');
  assert.equal(ask('select all').type,'keys');
  assert.notEqual(ask('select Greece from the country dropdown').how,'select');
  assert.throws(()=>validateAction({type:'click',name:'x',unit:'line'}));
  assert.throws(()=>validateAction({type:'click',name:'the pointer',at:'pointer',how:'select'}));
});

test('selecting and what to do with it, in one sentence',()=>{
  const steps=t=>{const r=interpretRequest(t);return r.type==='plan'?r.steps.map(s=>s.combo||s.unit||s.name+'>'+s.until):r.type;};
  assert.deepEqual(steps('Select this paragraph and copy it'),['paragraph','ctrl+c']);
  assert.deepEqual(steps('select this sentence and make it bold'),['sentence','ctrl+b']);
  assert.deepEqual(steps('make this line italic'),['line','ctrl+i']);
  assert.deepEqual(steps('copy from budget to net total'),['budget>net total','ctrl+c']);
  assert.ok(!JSON.stringify(interpretRequest('copy from downloads to documents')).includes('select'));
});
test('editing by voice: said plainly, and never mistaken for a setting',()=>{
  const e=t=>{const r=interpretRequest(t);return r.type==='click'&&r.edit?[r.edit,r.unit||r.name,r.put].filter(Boolean).join('|'):r.type;};
  assert.equal(e('Change Tuesday to Wednesday.'),'replace|Tuesday|Wednesday');
  assert.equal(e('change budget to forecast'),'replace|budget|forecast');
  assert.equal(e('change the word budget to forecast'),'replace|budget|forecast');
  assert.equal(e('replace this word with happy'),'replace|word|happy');
  assert.equal(e('delete this sentence'),'delete|sentence');
  assert.equal(e('change 3 pm to 4 pm'),'replace|3 pm|4 pm');
  assert.equal(e('change the volume to 50'),'system');
  for(const t of ['change brightness to 40','change theme to dark','change language to english','change it to forecast','change my name to Mike','change the timer to ten minutes','delete this file'])assert.ok(!/replace|delete/.test(e(t)),t+' '+e(t));
});
test('an edit waits for the app to confirm the exact words, and keeps their capital and punctuation',async()=>{
  const {dressed}=require('../src/core/select-words.cjs');
  assert.equal(dressed('wednesday','Tuesday,'),'Wednesday,');assert.equal(dressed('happy','sad'),'happy');assert.equal(dressed('Stop now.','Go on.'),'Stop now.');assert.equal(dressed('new','OLD'),'NEW');
  const run=async(answer,intent={name:'red',how:'select',edit:'replace',put:'blue'})=>{const did=[],d=deps('',{type:async t=>did.push(t),erase:async n=>did.push(n)});d.bridge.selectBetween=async()=>answer;let r;try{r=await selectWords(intent,d);}catch(e){r=e;}return [did,r.message];};
  const ok={selected:'red.',editable:true,before:' ',after:' '};
  assert.deepEqual((await run(ok))[0],['blue.']);
  assert.deepEqual((await run(ok,{name:'red',how:'select',edit:'delete'}))[0],[{back:1,forward:1}]);
  assert.deepEqual((await run({...ok,after:'.'},{name:'red',how:'select',edit:'delete'}))[0],[{back:1,forward:1}],'no space is left before a full stop');
  assert.deepEqual((await run({...ok,before:'\r'},{name:'red',how:'select',edit:'delete'}))[0],[{back:0,forward:2}]);
  assert.deepEqual((await run({...ok,before:''  ,after:''},{name:'red',how:'select',edit:'delete'}))[0],[{back:0,forward:1}]);
  for(const bad of [{...ok,editable:null},{...ok,editable:false},{...ok,selected:'red. It'},{...ok,selected:null},{...ok,before:'a'}]){const [did,why]=await run(bad);assert.deepEqual(did,[]);assert.match(why,/nothing (?:was )?changed|changed nothing/);}
  const [did,why]=await run(ok,{name:'it',how:'select',edit:'delete'});assert.deepEqual(did,[]);assert.match(why,/changed nothing|don’t see/);
});
test('a document that only mentions Talby can be read; Talby itself and private windows can’t',()=>{
  const {blocked}=require('../src/core/screen-memory.cjs');
  assert.equal(blocked({app:'notepad',title:'talby-notes.txt - Notepad'}),false);
  for(const w of [{app:'Talby',title:'Chat'},{app:'x',title:'Talby'},{app:'chrome',title:'Bitwarden and Talby'},{app:'chrome',title:'Sign in - Talby'}])assert.equal(blocked(w),true,w.title);
});
test('fix this sentence: the AI writes, and only over the very text that is still selected',async()=>{
  const e=t=>{const r=interpretRequest(t);return r.edit?r.edit+'|'+r.unit+'|'+r.put:r.type;};
  assert.equal(e('Fix this sentence.'),'rewrite|sentence|Fix this sentence');
  assert.equal(e('fix the spelling in this paragraph'),'rewrite|paragraph|fix the spelling in this paragraph');
  assert.equal(e('make this paragraph shorter'),'rewrite|paragraph|make this paragraph shorter');
  assert.equal(e('make this sentence bold'),'plan');
  assert.deepEqual(interpretRequest('read this sentence out loud').steps.map(s=>s.unit||s.op),['sentence','selection']);
  const run=async(rewrite,selected='The umbrella is red.')=>{const typed=[],d=deps('',{type:async t=>typed.push(t),rewrite});d.bridge.selectBetween=async()=>({selected,editable:true,before:'',after:' '});let r;try{r=await selectWords({at:'pointer',name:'the pointer',how:'select',unit:'sentence',edit:'rewrite',put:'fix this'},d);}catch(x){r=x;}return [typed,r.message];};
  assert.deepEqual((await run(async()=>'The umbrella is bright red.'))[0],['The umbrella is bright red.']);
  assert.deepEqual((await run(async()=>'It is red.','The umbre1la is red.'))[0],['It is red.'],'one misread letter is not another sentence');
  for(const [answer,why] of [[null,/left your text/],['',/nothing was changed/],['The umbrella is red.',/already reads/]]){const [typed,said]=await run(async()=>answer);assert.deepEqual(typed,[]);assert.match(said,why);}
  assert.deepEqual((await run(async()=>'x','Something else entirely.'))[0],[]);
});
test('small ways to scroll and find',()=>{
  const one=t=>interpretRequest(t);
  assert.deepEqual(one('scroll a little'),{type:'keys',scroll:'down',repeat:1});assert.equal(one('scroll up fast').repeat,10);
  assert.equal(one('go back to the top').combo,'ctrl+home');assert.equal(one('reject cookies').name,'reject all');
  assert.deepEqual(one('find the word budget on this page').steps.map(s=>s.combo||s.text),['ctrl+f','budget','enter']);
});
test('every one on the screen, beside a word, and capitals (CAT-A664)',async()=>{
  const r=t=>{const {type,name,...x}=interpretRequest(t);return type==='click'?[x.edit,x.unit||name,x.put,x.side,x.every].filter(v=>v!==undefined).join('|'):type;};
  assert.equal(r('Change every budget to forecast.'),'replace|budget|forecast|true');
  assert.equal(r('change budget to forecast everywhere'),'replace|budget|forecast|true');
  assert.equal(r('add a comma after budget'),'insert|budget|a comma|after');
  assert.equal(r('insert the word very before happy'),'insert|happy|very|before');
  assert.equal(r('put the cursor after budget'),'caret|budget|after');
  assert.equal(r('capitalize this word'),'form|word|title');assert.equal(r('put this word in quotes'),'form|word|quotes');
  for(const t of ['add a meeting after lunch','add milk to my shopping list','change all alarms to 7','put the kettle on after dinner','remind me to call Ana after work','play jazz after this song'])assert.ok(!/insert|replace|form/.test(r(t)),t+' '+r(t));
  const {beside,formed}=require('../src/core/select-words.cjs');
  assert.equal(beside('door.','old','before'),'old door.');assert.equal(beside('door.','today','after'),'door today.');assert.equal(beside('shoes','a comma','after'),'shoes,');
  assert.equal(formed('new york','title'),'New York');assert.equal(formed('word,','quotes'),'"word",');assert.equal(formed('It is red.','quotes'),'"It is red."');assert.equal(formed('red.','brackets'),'(red).');
  {const typed=[],d=deps('',{type:async t=>typed.push(t)});d.bridge.selectBetween=async()=>({selected:'red',editable:true,before:' ',after:','});const said=await selectWords({name:'red',how:'select',edit:'insert',put:'a comma',side:'after'},d);assert.deepEqual(typed,[]);assert.match(said.message,/already/);}
  const every={name:'red',how:'select',edit:'replace',put:'blue',every:true},two=[row('red one',0),row('two red',60)];
  const run=async answers=>{const typed=[],ys=[],d=deps('',{type:async t=>typed.push(t),read:async()=>({width:400,height:200,lines:two})});d.bridge.selectBetween=async p=>{ys.push(p.y);return answers.shift();};let out;try{out=await selectWords(every,d);}catch(e){out=e;}return {typed,ys,out};};
  const ok={selected:'red',editable:true,before:' ',after:' '},all=await run([ok,ok]);
  assert.deepEqual(all.typed,['blue','blue']);assert.ok(all.ys[0]>all.ys[1],'from the bottom up');assert.equal(all.out.edits,2);assert.match(all.out.message,/2 times/);
  assert.match((await run([ok,{...ok,selected:'rod'}])).out.message,/once .*except 1/);
  const none=await run([{...ok,editable:false}]);assert.deepEqual(none.typed,[]);assert.match(none.out.message,/nothing was changed/);
});
test('named words are taken from the app’s own text when it shares it, and from the picture when it doesn’t (CAT-A607)',async()=>{
  const run=async(answers,intent={name:'red',how:'select',edit:'replace',put:'blue'})=>{const typed=[],asked=[];let looked=0;const d=deps('red',{type:async t=>typed.push(t)}),read=d.read;d.read=async w=>{looked++;return read(w);};
    d.bridge.selectBetween=async()=>({selected:'red',editable:true,before:' ',after:' '});d.bridge.selectText=async q=>{asked.push(q.nth);return answers.shift();};let out;try{out=await selectWords(intent,d);}catch(e){out=e;}return {typed,asked,looked,said:out.message};};
  const hit={state:'selected',count:1,selected:'red',editable:true,before:' ',after:'.'};
  let r=await run([hit]);assert.deepEqual([r.typed,r.looked],[['blue'],0]);
  for(const no of [{state:'absent'},{state:'unsupported'},{...hit,editable:false}]){r=await run([no]);assert.deepEqual([r.typed,r.looked],[['blue'],1],no.state);}
  r=await run([{state:'several',count:3}]);assert.deepEqual([r.typed,r.looked],[[],0]);assert.match(r.said,/appears 3 times/);
  r=await run([{state:'several',count:2},{...hit},{...hit}],{name:'red',how:'select',edit:'replace',put:'blue',every:true});assert.deepEqual([r.typed,r.asked],[['blue','blue'],[undefined,1,0]]);assert.match(r.said,/2 times/);
  r=await run([{...hit,selected:'red is here'}]);assert.deepEqual(r.typed,[]);
});
test('both ends are found in reading order',()=>{
  const on=(intent,p={x:70,y:65})=>spanOf(lines,intent,p);
  const s=on({unit:'sentence',at:'pointer'});assert.equal(s.text,'The umbrella is red.');assert.equal(s.last.x,180);
  const p=on({unit:'paragraph',at:'pointer'});assert.deepEqual([p.first.y,p.last.y,p.last.x],[60,76,300]);
  const r=on({name:'red',until:'nobody'});assert.deepEqual([r.first.x,r.last.y],[180,76]);
  assert.equal(on({name:'nobody',until:'umbrella'}).order,true);
  assert.equal(on({name:'red',until:'giraffe'}).missing,'giraffe');
  assert.equal(on({name:'the pointer',at:'pointer',until:'door'}).first.x,60);
  assert.equal(on({unit:'line',at:'pointer'},{x:400,y:300}).missing,'pointer');
});

const deps=(selected,extra={})=>{const calls=[];return {calls,bridge:{foregroundWindow:async()=>({handle:'A1',pid:5,app:'notepad',title:'x',bounds:{x:100,y:100,width:800,height:400}}),selectBetween:async spot=>{calls.push(spot);return {selected};}},
  read:async()=>({width:400,height:200,lines}),point:{x:240,y:230},blocked:()=>false,talbyPid:9,label:()=>'Notepad',...extra};};
test('it presses the right spots and only calls it checked when the app agrees',async()=>{
  const d=deps('The umbrella is red.'),r=await selectWords({at:'pointer',name:'the pointer',how:'select',unit:'sentence'},d);
  assert.deepEqual(d.calls[0],{x:98,y:232,toX:558,toY:232,handle:'A1'});
  assert.equal(r.evidence.state,'verified');assert.match(r.message,/^Selected the sentence: “The umbrella is red\.”/);
  assert.equal((await selectWords({name:'red',until:'nobody'},deps('something else'))).evidence.state,'handoff');
  assert.equal((await selectWords({name:'red',until:'nobody'},deps(null))).evidence.state,'handoff');
  await assert.rejects(selectWords({name:'red'},deps('')),/didn’t select/);
});
test('private windows, a mouse elsewhere and missing words press nothing',async()=>{
  for(const [extra,intent,why] of [[{blocked:()=>true},{name:'red'},/private/],[{point:{x:5,y:5}},{at:'pointer',name:'the pointer',unit:'line'},/isn’t over/],[{},{name:'giraffe'},/don’t see “giraffe”/],[{talbyPid:5},{name:'red'},/Click into the text/]]){
    const d=deps('x',extra);await assert.rejects(selectWords(intent,d),e=>why.test(e.message)&&e.notStarted);assert.equal(d.calls.length,0);}
});
