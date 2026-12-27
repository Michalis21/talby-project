'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const ca=require('../src/core/cloud-actions.cjs');
test('a whole multi-screen task is planned once and pressed by name (CAT-A664)',async()=>{
  const screens=[['File'],['Save as','Delete'],['PDF'],['Done']];let at=0,asked=0;
  const pressed=[],look=async()=>({window:{handle:1,app:'editor',title:'Editor '+at},items:screens[at].map((name,i)=>({ref:'r'+at+i,name,kind:'Button'}))});
  const out=await ca.runCloudAction({goal:'export this as a PDF',look,words:async()=>'',click:async item=>{pressed.push(item.name);at++;},keys:async()=>{},open:async()=>true,settleMs:1,
    ask:async()=>{asked++;return JSON.stringify({steps:[{do:'click',n:1},{do:'click',name:'Save as'},{do:'click',name:'PDF'}],finished:true,expect:'Done',say:''});}});
  assert.deepEqual(pressed,['File','Save as','PDF']);assert.equal(asked,1);assert.equal(out.state,'done');
});
test('a named step still waits for a yes when it can’t be undone (CAT-A664)',async()=>{
  let at=0;const out=await ca.runCloudAction({goal:'remove the old draft',look:async()=>({window:{handle:1,app:'editor',title:'T'+at},items:[{ref:'a'+at,name:at?'Delete':'Draft',kind:'Button'}]}),words:async()=>'',click:async()=>{at++;},keys:async()=>{},open:async()=>true,settleMs:1,
    ask:async()=>JSON.stringify({steps:[{do:'click',n:1},{do:'click',name:'Delete'}],finished:true,expect:'',say:''})});
  assert.equal(out.state,'approval');assert.equal(at,1);
});
test('a taught task runs once for every copied line (CAT-A668)',()=>{
  const moves=require('../src/core/learned-moves.cjs');
  const list=moves.learn([],{goal:'open the file of Maria',result:{state:'done',expect:'Maria',run:{app:'crm',moves:[{do:'click',name:'Search',kind:'Edit'},{do:'type',text:'Maria'}],requests:1}}});
  assert.equal(moves.wantsCopied('Now do that for everything I copied'),true);assert.equal(moves.wantsCopied('do that again'),false);
  const names=Array.from({length:20},(_,i)=>'Name '+i).join('\n')+'\n';
  const steps=moves.again(list,'do the same for every line I copied',Date.now(),names);
  assert.equal(steps?.length,20);assert.equal(steps[3].goal,'open the file of Name 3');
  assert.equal(moves.again(list,'do the same for Ana and Bo').length,2);
});
test('a stuck task is rescued once, by the strongest model, before giving up (CAT-A669)',async()=>{
  let asked=0,at=0;const deep=[];
  const out=await ca.runCloudAction({goal:'turn the page to print view',capable:true,deeper:true,look:async()=>({window:{handle:1,app:'editor',title:'T'+at},items:[{ref:'a',name:'Layout',kind:'Button'}]}),words:async()=>'',click:async()=>{at++;},keys:async()=>{},open:async()=>true,settle:1,
    ask:async messages=>{deep.push(messages.deep===true);asked++;return JSON.stringify(asked===3?{steps:[{do:'click',n:1}],finished:true,expect:'',say:''}:{steps:[],finished:false,expect:'',say:'No button for that.'});}});
  assert.equal(at,1,out.message);assert.deepEqual(deep,[false,false,true]);
});
test('the first plan that can be carried out wins the race (CAT-A671)',async()=>{
  const {createAccounts}=require('../src/core/own-accounts.cjs');
  let calls=0;const fetcher=async url=>/models$/.test(url)?{ok:true}:{ok:true,json:async()=>({choices:[{message:{content:++calls===1?'sorry, I cannot':'{"steps":[]}'}}]})};
  const accounts=createAccounts({store:{read:async()=>'',write:async()=>{}},fetcher,hedgeMs:5});await accounts.connect('groq','gsk_'+'a'.repeat(48));
  const messages=[{role:'user',content:'x'}];messages.usable=text=>text.startsWith('{');
  assert.equal(await accounts.act(messages),'{"steps":[]}');
  calls=0;messages.usable=()=>false;assert.equal(await accounts.act(messages),'sorry, I cannot');
});
test('a menu that opens once is mapped whole, and the way there is told (CAT-A672)',async()=>{
  const map=require('../src/core/app-map.cjs');let at=0;
  const screens=[[{name:'Menu',kind:'Button'}],[{name:'Zoom in',kind:'MenuItem'},{name:'Print',kind:'MenuItem'},{name:'me@x.com',kind:'Button'}]];
  const out=await ca.runCloudAction({goal:'open the menu',look:async()=>({window:{handle:1,app:'browser',title:'T'+at},items:screens[Math.min(at,1)].map((x,i)=>({...x,ref:'r'+at+i}))}),words:async()=>'',click:async()=>{at++;},keys:async()=>{},open:async()=>true,settle:1,
    ask:async()=>JSON.stringify(at?{steps:[],finished:true,expect:'',say:''}:{steps:[{do:'click',n:1}],finished:false,expect:'',say:''})});
  const list=map.inside([],'browser',out.run.inside);
  assert.deepEqual(list.map(e=>e.to).sort(),['Print','Zoom in']);
  assert.ok(map.hints(list,'browser','make the zoom bigger').some(l=>/“Zoom in” is inside “Menu”/.test(l)));
});
test('menu names reach the shared library only when they are app words (CAT-A673)',()=>{
  const shared=require('../src/core/shared-moves.cjs');
  const edge=to=>shared.place({app:'mail',from:'More',to,fromKind:'Button',toKind:'MenuItem',seen:true},{own:['mike']});
  for(const ok of ['Zoom in','Print…','Mark as read','New window','Show hidden files'])assert.ok(edge(ok),ok);
  for(const mine of ['Maria Jones','Budget 2026 final','report.docx','john@x.com','Acme invoices','Mum','Holiday in Crete','mike','Sign out Maria'])assert.equal(edge(mine),null,mine);
  assert.deepEqual(Object.keys(edge('Zoom in')).sort(),['app','from','fromKind','map','to','toKind','v']);
});
test('three PCs count even when each worded the task differently (CAT-A675)',()=>{
  const shared=require('../src/core/shared-moves.cjs');
  const recipe=goal=>({v:1,app:'reader',goal,expect:'night mode',moves:[{do:'click',name:'View',kind:'Button'},{do:'click',name:'Night mode',kind:'MenuItem'}]});
  const sent=['turn on night mode','make the screen darker','set night mode'].map((goal,i)=>shared.seal(recipe(goal),'device-number-'+i+'-xxxxxxxx'));
  assert.equal(new Set(sent.map(p=>p.tag)).size,1);assert.deepEqual(shared.openAll(sent.slice(0,2)),[]);
  assert.deepEqual(shared.openAll(sent).map(r=>r.goal).sort(),['make the screen darker','set night mode','turn on night mode']);
  const own=['turn on zorblat mode','turn on quux mode'].map((goal,i)=>shared.seal(recipe(goal),'device-other-'+i+'-xxxxxxxx'));assert.notEqual(own[0]?.tag,own[1]?.tag);
});
test('the step the person shows when Talby is stuck is learned (CAT-A677)',async()=>{
  let title='A';const look=async()=>({window:{handle:1,app:'editor',title},items:[{ref:'a',name:title==='A'?'Layout':'Print view',kind:'Button'}]});
  const replies=[{steps:[{do:'click',n:1}],finished:false,expect:'',say:''},{steps:[],finished:false,expect:'',say:'I cannot find it.'},{steps:[],finished:true,expect:'Print view',say:''}];
  const out=await ca.runCloudAction({goal:'switch this to print view',look,words:async()=>'',click:async()=>{},keys:async()=>{},open:async()=>true,settle:1,
    ask:async()=>JSON.stringify(replies.shift()||replies[0]),handover:async()=>{title='B';return {watched:Promise.resolve([{name:'Views',kind:'Button',app:'editor',at:1}])};}});
  assert.equal(out.state,'done',out.message);assert.deepEqual(out.run.moves.map(m=>m.name),['Layout','Views']);assert.equal(out.run.taught,true);
  const learned=require('../src/core/learned-moves.cjs').learn([],{goal:'switch this to print view',result:out});assert.equal(learned.length,1);
});
test('what worked before is shown to the planner, without personal words (CAT-A678)',()=>{
  const moves=require('../src/core/learned-moves.cjs'),entry=(goal,name)=>({key:goal+'|reader',expect:'Night mode',runs:1,moves:[{do:'click',name:'View',kind:'Button'},{do:'click',name,kind:'MenuItem'}]});
  const list=[entry('turn on night mode','Night mode'),entry('show the zorblat ledger','Zoom in'),entry('make the screen darker','Maria Jones')];
  assert.deepEqual(moves.examples(list,'switch on the dark night look','reader'),['“turn on night mode” worked here before with: click “View”, click “Night mode”.']);
  assert.deepEqual(moves.examples(list,'turn on night mode','mail'),[]);
});
test('telling instead of doing, and a private window to hide the past, are caught (CAT-A679)',async()=>{
  const run=async(goal,replies)=>{const keys=[],clicks=[];const out=await ca.runCloudAction({goal,capable:true,settle:1,words:async()=>'',open:async()=>true,
    look:async()=>({window:{handle:1,app:'editor',title:'T'},items:[{ref:'a',name:'Undo',kind:'Button'}]}),click:async i=>clicks.push(i.name),keys:async k=>keys.push(k.combo),
    ask:async()=>JSON.stringify(replies.shift()||{steps:[],finished:false,expect:'',say:'No.'})});return {keys,clicks,out};};
  const a=await run('wait no no i did not mean that',[{steps:[],finished:true,expect:'',say:'Answer: you changed it.'},{steps:[{do:'click',n:1}],finished:true,expect:'',say:''}]);
  assert.deepEqual(a.clicks,['Undo']);
  const b=await run('i don’t want anyone to see that i looked this up',[{steps:[{do:'key',combo:'ctrl+shift+n'}],finished:true,expect:'',say:''}]);
  assert.deepEqual(b.keys,[]);
});
test('requests that point at the screen are work in the window (CAT-A680)',()=>{
  const {route}=require('../scripts/try-sentences.cjs');
  for(const s of ['download the invoice from this page','type 250 in the selected cell','schedule this post for tomorrow morning'])assert.match(route(s),/CLOUD ACTION/,s);
  for(const s of ['open notepad','type hello','clear my browsing history'])assert.doesNotMatch(route(s),/CLOUD ACTION/,s);
});
test('a full free account is tried again, not written off (CAT-A681)',async()=>{
  const r=require('../src/core/ai-router.cjs').createRouter();let n=0;
  const source={id:'a',tier:0,selfPaced:true,usable:()=>true,act:async()=>{if(!n++)throw new Error('full');return '{"steps":[]}';}};
  await assert.rejects(r.act([source],[],{}));assert.equal((await r.act([source],[],{})).source,'a');
});
