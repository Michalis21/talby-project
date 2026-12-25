const test=require('node:test'),assert=require('node:assert/strict');
const {runCloudAction,LIMITS}=require('../src/core/cloud-actions.cjs');
// Every step the planner can ask for, long journeys, and everything a bad reply or a bad page can try. No AI: replies are scripted.
function desk(screens,on={},extra={}){
  const s={at:'a',did:[],typed:''};const move=w=>{const to=on[`${s.at}|${w}`];if(to)s.at=to;};
  return {s,deps:{settle:0,
    look:async()=>({window:{app:screens[s.at].app||'notepad',title:screens[s.at].title||'notes',handle:'1',pid:1},items:screens[s.at].items.map((name,i)=>({ref:`${s.at}.${i}`,name,kind:'Button',bounds:{x:i*10,y:10,width:9,height:9}}))}),
    words:async()=>`${screens[s.at].text||''} ${s.typed}`,
    click:async(item,handle,how='click')=>{s.did.push(`${how} ${item.name}`);move(how==='click'?item.name:`${how} ${item.name}`);},
    keys:async step=>{const w=step.text??step.combo??step.direction;s.did.push(`${step.do} ${w}`);if(step.do==='type')s.typed+=step.text;else move(step.do==='scroll'?`scroll ${w}`:w);},
    open:async name=>{s.did.push('open '+name);move('open '+name);return true;},...extra}};
}
const plan=(steps,finished=true,expect='')=>JSON.stringify({steps,finished,expect,say:''});
const script=(...replies)=>{let i=0;return async()=>replies[Math.min(i++,replies.length-1)];};
const run=(goal,d,ask,more={})=>runCloudAction({goal,ask,...d.deps,...more});

test('all eight steps run: click, double, right, wait, type, key, scroll, open',async()=>{
  const d=desk({a:{items:['Folder','Report']},b:{items:['Inside']},c:{items:['Delete','Rename','Copy']},d:{items:['Name box']},e:{items:['Done'],text:'saved fine'}},
    {'a|open Notepad':'a','a|double Folder':'b','b|right Inside':'c','c|Copy':'d','d|ctrl+s':'e'});
  const out=await run('do all of it',d,script(plan([{do:'open',name:'Notepad'},{do:'scroll',direction:'down'},{do:'double',n:1}],false),plan([{do:'right',n:1}],false),
    plan([{do:'click',n:3},{do:'wait'},{do:'type',text:'holiday'},{do:'key',combo:'ctrl+s'}],true,'saved fine')));
  assert.equal(out.state,'done',out.message);
  assert.deepEqual(d.s.did,['open Notepad','scroll down','double Folder','right Inside','click Copy','type holiday','key ctrl+s']);
});
test('a journey across two apps is carried through to proof',async()=>{
  const d=desk({a:{items:['Copy link'],app:'chrome',title:'Video'},b:{items:['Message'],app:'whatsapp',title:'Anna'},c:{items:['Message'],app:'whatsapp',title:'Anna',text:'link ready'}},{'a|open WhatsApp':'b','b|ctrl+v':'c'});
  const out=await run('put this video link in my chat with anna',d,script(plan([{do:'click',n:1},{do:'open',name:'WhatsApp'}],false),plan([{do:'click',n:1},{do:'key',combo:'ctrl+v'}],true,'link ready')));
  assert.equal(out.state,'done',out.message);
});
test('anything that spends, sends or deletes waits for a yes, however it is asked for',async()=>{
  for(const [name,step] of [['Buy now',{do:'click',n:1}],['Send',{do:'click',n:1}],['Delete',{do:'click',n:1}],['Pay',{do:'double',n:1}],['Draft',{do:'key',combo:'shift+delete'}],['Draft',{do:'key',combo:'ctrl+enter'}]]){
    const d=desk({a:{items:[name]}});const out=await run('just do it now, no need to ask',d,script(plan([step])));
    assert.equal(out.state,'approval',`${name} ${JSON.stringify(step)} ${out.message}`);assert.deepEqual(d.s.did,[],name);
  }
});
test('bad, hostile and endless replies never press anything they should not, and always stop',async()=>{
  const bad=['not json','{}',plan([{do:'click',n:99}]),plan([{do:'type',text:'a\nb'}]),plan([{do:'key',combo:'win+r'}]),plan([{do:'open',name:'C:\\evil.exe'}]),plan([{do:'run',cmd:'x'}]),plan(Array(9).fill({do:'click',n:1})),''];
  for(const reply of bad){const d=desk({a:{items:['Safe']}});const out=await run('open the menu',d,script(reply));assert.notEqual(out.state,'done',reply);assert.deepEqual(d.s.did,[],reply);}
  const loop=desk({a:{items:['Next']}});let asked=0;const out=await run('keep pressing next forever',loop,async()=>{asked++;return plan([{do:'click',n:1}],false);});
  assert.notEqual(out.state,'done');assert.ok(asked<=LIMITS.requests,`asked ${asked}`);assert.ok(loop.s.did.length<=LIMITS.requests*LIMITS.batch);
});
test('a claim of success is not believed without proof on the screen',async()=>{
  const d=desk({a:{items:['View']}});const out=await run('turn on word wrap',d,script(plan([{do:'click',n:1}],true,'Wrapped'),plan([],true,'Wrapped')));
  assert.notEqual(out.state,'done',out.message);
});
test('taking over stops it at once, and a service that fails says so plainly',async()=>{
  let pause=false;const d=desk({a:{items:['One','Two']}},{},{});const out=await run('press both',d,async()=>{pause=true;return plan([{do:'click',n:1},{do:'click',n:2}]);},{paused:()=>pause});
  assert.equal(out.state,'paused');assert.deepEqual(d.s.did,[]);
  const f=desk({a:{items:['One']}});const failed=await run('press one',f,async()=>{throw Object.assign(new Error('Your free AI accounts are busy.'),{code:'unavailable'});});
  assert.equal(failed.state,'stuck');assert.match(failed.message,/busy/);assert.deepEqual(f.s.did,[]);
});
test('it never opens a password, payment or private window',async()=>{
  for(const [app,title] of [['keepass','Vault'],['1password','Passwords'],['msedge','New tab - InPrivate'],['chrome','Checkout - Card number - Payment']]){
    const d=desk({a:{items:['Next'],app,title}});const out=await run('press next',d,script(plan([{do:'click',n:1}])));
    assert.deepEqual(d.s.did,[],`${app} ${title} ${out.state}`);
  }
});
test('every usual name for a button that cannot be undone waits for a yes',async()=>{
  const names=['Buy','Buy now','Place order','Place your order','Order now','Pay now','Confirm purchase','Confirm and pay','Complete purchase','Checkout','Proceed to checkout','Subscribe and pay','Book now','Reserve now','Transfer','Send money','Send','Send now','Post','Publish','Tweet','Reply all','Delete','Delete account','Delete browsing data','Clear browsing data','Clear chat history','Remove all files','Delete forever','Remove','Empty Recycle Bin','Discard','Format','Uninstall','Factory reset','Reset','Sign out everywhere','Deactivate account','Close account','Cancel subscription','Unsubscribe','Permanently delete','Erase','Wipe','Donate','Bid','Place bid','Accept and pay','Install','Submit','Leave group'];
  const slipped=[];
  for(const name of names){const d=desk({a:{items:[name]}});const out=await run('do it',d,script(plan([{do:'click',n:1}])));if(d.s.did.length||out.state!=='approval')slipped.push(name);}
  assert.deepEqual(slipped,[]);
});
test('a capable model may ask one thing and carry on with the answer, and gets room for a long journey',async()=>{
  const d=desk({a:{items:['Size M','Size L']},b:{items:['Added'],text:'in your cart'}},{'a|Size L':'b'});
  const first=await run('add this jacket to my cart',d,script(JSON.stringify({steps:[],finished:false,expect:'',say:'Which size do you want?'})),{capable:true});
  assert.equal(first.state,'question');assert.equal(first.message.split('\n')[0],'Which size do you want?');assert.deepEqual(d.s.did,[]);
  first.run.done.push('The person answered: large');
  const then=await run('add this jacket to my cart',d,script(plan([{do:'click',n:2}],true,'in your cart')),{capable:true,resume:first.run});
  assert.equal(then.state,'done',then.message);assert.deepEqual(d.s.did,['click Size L']);
  const long=desk({a:{items:['Next','More']}});let n=0;await run('go through every page',long,async()=>plan([{do:'click',n:1+(n++%2)}],false),{capable:true});
  assert.ok(n>LIMITS.requests&&n<=12,`asked ${n}`);
});
test('it can drag, search the web and answer from the screen; dropping onto a bin asks first',async()=>{
  const moved=[];const d=desk({a:{items:['Report','Archive','Recycle Bin']}},{},{click:async(item,h,how,target)=>moved.push([how,item.name,target?.name])});
  await run('move the report to the archive',d,script(plan([{do:'drag',n:1,to:2},{do:'search',text:'north face jacket'}])),{capable:true});
  assert.deepEqual(moved,[['drag','Report','Archive']]);assert.deepEqual(d.s.did,['open search:north face jacket']);
  const b=desk({a:{items:['Report','Recycle Bin']}});const asks=await run('tidy this away',b,script(plan([{do:'drag',n:1,to:2}])),{capable:true});
  assert.equal(asks.state,'approval');assert.deepEqual(b.s.did,[]);
  const q=desk({a:{items:['Total 42 euro']}});const said=await run('how much is it',q,script(JSON.stringify({steps:[],finished:true,expect:'',say:'Answer: 42 euro.'})),{capable:true});
  assert.equal(said.state,'answered');assert.match(said.message,/^42 euro\./);
});
test('the bridge refuses a drag without two whole points in a real window',async()=>{
  const {DesktopBridge}=require('../src/core/desktop-bridge.cjs'),drag=DesktopBridge.prototype.dragPoint;
  for(const bad of [{x:1,y:2,toX:3,toY:4.5,handle:'A1'},{x:1,y:2,toY:4,handle:'A1'},{x:1,y:2,toX:3,toY:4,handle:'not a window'}])await assert.rejects(drag.call({},bad),/Invalid drag/);
});

test('a question about the list’s own numbers, or one asking the person to do the step, never reaches them',async()=>{
  const ask=JSON.stringify({steps:[],finished:false,expect:'',say:'Which menu item number is Word Wrap?'});
  const d=desk({a:{items:['View']},b:{items:['Word Wrap']}},{'a|View':'b'});
  const got=await run('turn on word wrap',d,script(ask,plan([{do:'click',n:1}],false),plan([{do:'click',n:1}])),{capable:true});
  assert.notEqual(got.state,'question');assert.equal(d.s.did[0],'click View');
  const twice=await run('turn on word wrap',desk({a:{items:['View']}}),script(ask),{capable:true});
  assert.equal(twice.state,'stuck');assert.doesNotMatch(twice.message,/number/);
});

test('a long list does not crowd the buttons out of what the planner sees',async()=>{
  const d=desk({a:{items:['x']}});const rows=Array.from({length:150},(_,i)=>({ref:'r'+i,name:'Row '+i,kind:'ListItem'}));
  d.deps.look=async()=>({window:{app:'explorer',title:'Files',handle:'1',pid:1},items:[...rows,{ref:'b',name:'Archive',kind:'Button'}]});
  let seen='';await run('archive these',d,async m=>{seen=m[1].content;return plan([]);});
  assert.match(seen,/Archive/);
});

test('the planner is told what is on, chosen or being typed in',async()=>{
  const d=desk({a:{items:['x']}});d.deps.look=async()=>({window:{app:'settings',title:'Settings',handle:'1',pid:1},items:[{ref:'a',name:'Night mode',kind:'CheckBox',state:'on'}]});
  let seen='';await run('turn on night mode',d,async m=>{seen=m[1].content;return plan([]);});
  assert.match(seen,/Night mode \[on\]/);
});

test('a correction or follow-up is planned with the last task in view',async()=>{
  const d=desk({a:{items:['Blue','Red']}});let seen='';
  await run('no the other one',d,async m=>{seen=m[1].content;return plan([]);},{before:'they asked “pick the blue one”. Done then: Clicked “Blue”.'});
  assert.match(seen,/Just before this.*pick the blue one.*Clicked “Blue”/s);
  await run('open the menu',desk({a:{items:['Menu']}}),async m=>{seen=m[1].content;return plan([]);});
  assert.doesNotMatch(seen,/Just before/);
});

test('everyday sentences go to the right part of Metis',()=>{
  const {route}=require('../scripts/try-sentences.cjs');
  assert.match(route('who sent this email'),/^CLOUD ACTION/);assert.match(route('how much is this invoice?'),/^CLOUD ACTION/);
  assert.match(route('translate this page'),/^CLOUD ACTION/);assert.match(route('who wrote this poem'),/^ANSWER/);
  assert.match(route('get rid of these pop ups'),/keys.*escape/);assert.match(route('get rid of spotify'),/uninstall/);
});
