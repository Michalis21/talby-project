'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const {parseIntent}=require('../src/core/intent.cjs');
const {validateAction,actionReview,validateActionResult}=require('../src/core/action-registry.cjs');
const {prepareTarget}=require('../src/core/action-target.cjs');
const {planTabs,runTabTools}=require('../src/core/tab-tools.cjs');
const {ChromeWorkspace}=require('../src/core/chrome-workspace.cjs');

const TABS=[
  {id:'t1',title:'Inbox - Gmail',url:'https://mail.google.com/mail/u/0/#inbox'},
  {id:'t2',title:'Lofi beats - YouTube',url:'https://www.youtube.com/watch?v=1'},
  {id:'t3',title:'Cats - YouTube',url:'https://www.youtube.com/watch?v=2'},
  {id:'t4',title:'Inbox - Gmail',url:'https://mail.google.com/mail/u/0/#sent'},
  {id:'t5',title:'laptops - Google Search',url:'https://www.google.com/search?q=laptops'}
];

test('people tidy, close and switch tabs in their own words',()=>{
  assert.deepEqual(parseIntent('Close the tabs I no longer need.'),{type:'browser-manage',op:'tidy'});
  assert.deepEqual(parseIntent('Close duplicate tabs'),{type:'browser-manage',op:'duplicates'});
  assert.deepEqual(parseIntent('Close the YouTube tabs'),{type:'browser-manage',op:'close',match:'youtube'});
  assert.deepEqual(parseIntent('Close all other tabs'),{type:'browser-manage',op:'others'});
  assert.deepEqual(parseIntent('Switch to the Gmail tab'),{type:'browser-manage',op:'switch',match:'gmail'});
  assert.deepEqual(parseIntent('Κλείσε τις διπλές καρτέλες'),{type:'browser-manage',op:'duplicates'});
  assert.equal(parseIntent('Close Chrome').type,'window');
  assert.throws(()=>validateAction({type:'browser-manage',op:'close'}));
  assert.throws(()=>validateAction({type:'browser-manage',op:'duplicates',match:'x'}));
  assert.match(actionReview({type:'browser-manage',op:'close',match:'youtube'}).reversibility,/Ctrl\+Shift\+T/);
});

test('the right tabs are chosen, the tab in use is kept, and one tab always stays',()=>{
  assert.deepEqual(planTabs({type:'browser-manage',op:'duplicates'},TABS,'t4').tabs.map(t=>t.id),['t1']);
  assert.deepEqual(planTabs({type:'browser-manage',op:'tidy'},TABS,'t1').tabs.map(t=>t.id),['t4','t5']);
  assert.deepEqual(planTabs({type:'browser-manage',op:'close',match:'youtube'},TABS,'t1').tabs.map(t=>t.id),['t2','t3']);
  assert.deepEqual(planTabs({type:'browser-manage',op:'others'},TABS,'t2').tabs.map(t=>t.id),['t1','t3','t4','t5']);
  assert.deepEqual(planTabs({type:'browser-manage',op:'switch',match:'cats'},TABS,'t1').tabs.map(t=>t.id),['t3']);
  assert.match(planTabs({type:'browser-manage',op:'switch',match:'youtube'},TABS,'t1').error,/2 tabs match/);
  assert.match(planTabs({type:'browser-manage',op:'close',match:'youtube'},TABS.slice(1,3),'t2').error,/keeps at least one open/);
  assert.match(planTabs({type:'browser-manage',op:'duplicates'},TABS.slice(0,3),'t1').error,/No duplicate tabs/);
});

function fakeBridge(tabs,selected='t1'){
  const closed=[];
  return {closed,snapshot:()=>({workspace:true,shared:tabs,selected}),grant:id=>tabs.find(t=>t.id===id),workspaceTabs:pins=>pins.map(p=>{if(!tabs.some(t=>t.id===p.id&&t.url===p.url))throw new Error('A tab changed');return p.id;}),
    closeTabs:async pins=>{closed.push(...pins.map(p=>p.id));return {closed:pins.length,left:tabs.length-pins.length};},focusTab:async pin=>({focused:pin.id})};
}

test('the review names the exact tabs, and the result reports what Chrome read back',async()=>{
  const b=fakeBridge(TABS);
  const prepared=await prepareTarget({type:'browser-manage',op:'close',match:'youtube'},{browser:b});
  assert.equal(prepared.target.label,'Close 2 tabs: Lofi beats - YouTube · Cats - YouTube');
  const r=await runTabTools(prepared.action,{browser:b,resource:prepared});
  assert.deepEqual(b.closed,['t2','t3']);
  assert.match(r.message,/^Closed 2 tabs: Lofi beats - YouTube · Cats - YouTube\. 3 tabs are still open\. Press Ctrl\+Shift\+T/);
  validateActionResult(prepared.action.type,r,prepared.action);
  await assert.rejects(prepareTarget({type:'browser-manage',op:'duplicates'},{browser:{snapshot:()=>({workspace:false,shared:[]})}}),/Talby Chrome/);
});

test('Talby Chrome closes the pinned tabs, refuses a changed tab and never the last one',async()=>{
  const ws=new ChromeWorkspace({});ws.active=true;ws.context='ctx';
  let open=['a','b','c'];const sent=[];
  ws.pipe={closed:false,async send(method,params){sent.push(method);if(method==='Target.getTargets')return {targetInfos:open.map(id=>({type:'page',browserContextId:'ctx',targetId:id,url:'https://example.test/'+id,title:id}))};if(method==='Target.closeTarget'){open=open.filter(id=>id!==params.targetId);return {success:true};}return {};}};
  ws.refresh=async()=>{};
  assert.deepEqual(await ws.manageTabs('close',['b'],undefined),{closed:1,left:2});
  await assert.rejects(ws.manageTabs('close',['zz']),/changed/);
  await assert.rejects(ws.manageTabs('close',['a','c']),/at least one tab/);
  assert.deepEqual(await ws.manageTabs('focus',['a']),{focused:true});
  assert.ok(sent.includes('Target.activateTarget'));
});
