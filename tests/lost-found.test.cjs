'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const path=require('node:path'),os=require('node:os'),fs=require('node:fs');
const {parseLostFound,parsePick,windowFor,readRecent,lostFound}=require('../src/core/lost-found.cjs');
const {parseIntent}=require('../src/core/intent.cjs');
const now=new Date('2026-12-09T15:00').getTime(),MIN=60000,H=60*MIN;

test('everyday lost-and-found questions route to the local timeline, not the AI',()=>{
  const cases={'What did I open an hour ago?':['an hour ago','open'],'What was the file I closed an hour ago?':['an hour ago','file'],'Which document did I have open this morning?':['this morning','file'],'What was I working on yesterday?':['yesterday','any'],'What file was I working on':['recently','file'],'Which files did I edit yesterday?':['yesterday','file'],'Lost and found':['today','any']};
  for(const [q,[when,what]] of Object.entries(cases))assert.deepEqual(parseIntent(q),{type:'help',topic:'lost-found',when,what},q);
  assert.equal(parseLostFound('Open Notepad'),null);assert.equal(parseIntent('Show files I edited yesterday').op,'recent');
});
test('time words become honest windows',()=>{
  const w=windowFor('an hour ago',now);assert.equal(w.from,now-2*H);assert.equal(w.to,now-20*MIN);
  assert.equal(windowFor('yesterday',now).to,new Date('2026-12-09T00:00').getTime());
  assert.equal(windowFor('2 hours ago',now).from,now-3*H);
});
test('picks after a list: “Open the second one”, “Open 3”, “Open it again”',()=>{
  assert.equal(parsePick('Open the second one'),2);assert.equal(parsePick('open 3'),3);assert.equal(parsePick('Open it again'),1);assert.equal(parsePick('Open Notepad'),null);assert.equal(parsePick('Open the first result'),null);
});
test('reads Windows’ Recent shortcuts: documents only, newest first, programs and folders left out',async()=>{
  const dir=fs.mkdtempSync(path.join(os.tmpdir(),'recent-'));
  const put=(n,t)=>{const f=path.join(dir,n);fs.writeFileSync(f,'');fs.utimesSync(f,t/1000,t/1000);};
  put('Budget 2027.xlsx.lnk',now-70*MIN);put('Slides.pptx.lnk',now-30*MIN);put('Downloads.lnk',now-40*MIN);put('setup.exe.lnk',now-50*MIN);
  const list=await readRecent({dir});assert.deepEqual(list.map(x=>x.name),['Slides.pptx','Budget 2027.xlsx']);
  assert.deepEqual(await readRecent({dir:path.join(dir,'missing')}),[]);
});
test('the answer lists real files and the person’s own requests in the window, with clock times, and admits an empty window',()=>{
  const recent=[{name:'Slides.pptx',time:now-10*MIN},{name:'Budget 2027.xlsx',time:now-70*MIN},{name:'Old.docx',time:now-6*H}];
  const chats=[{messages:[{role:'user',text:'Open Spotify',time:now-80*MIN},{role:'assistant',kind:'command',text:'Opened Spotify.',time:now-80*MIN+300},{role:'user',text:'What is a turtle?',time:now-75*MIN},{role:'assistant',kind:'ai-local',text:'…',time:now-75*MIN+900}]}];
  const r=lostFound({chats,recent,now,when:'an hour ago',what:'any'});
  assert.match(r.message,/1\. Budget 2027\.xlsx · 13:50/);assert.match(r.message,/Open Spotify · 13:40/);assert.doesNotMatch(r.message,/turtle|Slides|Old\.docx/);assert.equal(r.items.length,1);
  const files=lostFound({chats,recent,now,when:'an hour ago',what:'file'});assert.doesNotMatch(files.message,/Spotify/);
  const empty=lostFound({chats:[],recent,now,when:'this evening',what:'file'});assert.match(empty.message,/^Nothing I can see this evening\. The closest earlier files:/);
  const none=lostFound({chats:[],recent:[],now,when:'yesterday',platform:'win32'});assert.equal(none.items.length,0);assert.match(none.message,/^Nothing I can see yesterday/);
});
test('“Which apps did I open this morning?” and “Explain this error message” stay on the PC',()=>{
  assert.deepEqual(parseIntent('Which apps did I open this morning?'),{type:'help',topic:'lost-found',when:'this morning',what:'open'});
  assert.deepEqual(parseIntent('Explain this error message'),{type:'help',topic:'point',ask:'explain'});
});
