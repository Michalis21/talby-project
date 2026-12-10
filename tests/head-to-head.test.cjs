'use strict';
// Gaps found by the Round 3 head-to-head task set (docs/release/COMPETITIVE_BENCHMARK.md):
// everyday requests competitors advertise that Talby sent to the AI or refused.
const test=require('node:test'),assert=require('node:assert/strict');
const {previewRoute}=require('../src/core/request-routing.cjs');
const {quickAnswer}=require('../src/core/quick-answers.cjs');
const {runSpeech,parseSpeechCommand}=require('../src/core/speech-output.cjs');
const route=t=>previewRoute(t,{messages:[],now:200000});

test('spoken "percent" is answered instantly like "%"',()=>{
  assert.equal(quickAnswer('What is 15 percent of 240').result,'15% of 240 is 36.');
  assert.equal(quickAnswer('what is 20 per cent of 80').result,'20% of 80 is 16.');
  assert.equal(route('What is 15 percent of 240').type,'calculation');
});
test('Wi-Fi and Bluetooth connection requests open the right page',()=>{
  assert.deepEqual(route('Connect to wifi'),{route:'local',type:'system',control:'wifi-settings'});
  assert.equal(route('Connect my laptop to a new wifi network').control,'wifi-settings');
  assert.equal(route('Pair with bluetooth headphones').control,'bluetooth-settings');
  assert.equal(route('Show available wifi networks').control,'wifi-settings');
});
test('Do not disturb with on/off and text size open Windows Settings',()=>{
  for(const t of ['Do not disturb on','Turn do not disturb off','Mute all notifications','Focus mode on'])assert.equal(route(t).page,'notifications',t);
  for(const t of ['Make the text bigger','Increase the font size','Bigger text','Make the text on my screen easier to read'])assert.equal(route(t).page,'text-size',t);
});
test('closing every window asks for something narrower instead of guessing',()=>{
  for(const t of ['Close all windows','Close everything','Quit all apps'])assert.equal(route(t).route,'clarification',t);
  assert.equal(route('Minimize all windows').type,'show-desktop');
  assert.equal(route('Close Chrome').route,'local');
});
test('"read the selected text" reads the selection, not the last answer',async()=>{
  for(const t of ['Read my selected text aloud','Read the highlighted paragraph','Read my selection','read what I highlighted'])assert.deepEqual(parseSpeechCommand(t),{type:'speak',op:'selection'},t);
  assert.equal(parseSpeechCommand('Read that aloud').op,'read');
  const spoken=[];const engine={voices:async()=>[{name:'Microsoft Aria',lang:'en-US'}],speak:async o=>{spoken.push(o.text);return {started:true};}};
  const r=await runSpeech({type:'speak',op:'selection'},{engine,lastAnswer:'old answer',readSelection:async()=>'The quick brown fox.'});
  assert.deepEqual(spoken,['The quick brown fox.']);assert.match(r.message,/your selection \(4 words\)/);
  await assert.rejects(runSpeech({type:'speak',op:'selection'},{engine,readSelection:async()=>''}),/Nothing is selected/);
  await assert.rejects(runSpeech({type:'speak',op:'selection'},{engine}),/64-bit Windows/);
});
test('"copy that" puts the last answer on the clipboard and can be undone',async()=>{
  const {runClipboardAction}=require('../src/core/clipboard-tools.cjs');
  for(const t of ['Copy that','Copy your answer','Copy the last answer to the clipboard'])assert.deepEqual(route(t),{route:'local',type:'clipboard',op:'copy-answer'},t);
  assert.equal(route('Copy the file report.pdf to Documents').type,'files');
  let board='before';const clipboard={readText:async()=>board,writeText:async t=>{board=t;}},state={};
  const r=await runClipboardAction({type:'clipboard',op:'copy-answer'},{clipboard,state,lastAnswer:'Paris is the capital of France.'});
  assert.equal(board,'Paris is the capital of France.');assert.match(r.message,/6 words/);assert.equal(state.undo,'before');
  const again=await runClipboardAction({type:'clipboard',op:'copy-answer'},{clipboard,state,lastAnswer:'Paris is the capital of France.'});assert.equal(again.evidence.state,'unchanged');
  await assert.rejects(runClipboardAction({type:'clipboard',op:'copy-answer'},{clipboard,state,lastAnswer:''}),/no answer to copy/);
});
test('a list request always comes back as a list, even from a small model',()=>{
  const {ensureBullets,clipboardPrompt}=require('../src/core/clipboard-tools.cjs');
  assert.equal(ensureBullets('- Team notes. Anna will send the slides by Friday. Ben books the room.'),'- Team notes.\n- Anna will send the slides by Friday.\n- Ben books the room.');
  assert.equal(ensureBullets('- One\n- Two'),'- One\n- Two');
  assert.equal(ensureBullets('Just one point'),'Just one point');
  assert.equal(clipboardPrompt({task:'bullets'},'Hello there. Bye.').listShape,'bullets');
});
test('analyze a table with exact figures, and one brief from several files',()=>{
  const d=require('../src/core/document-ask.cjs'),{parseIntent}=require('../src/core/intent.cjs');
  assert.deepEqual(parseIntent('Analyze sales.csv and identify important patterns.'),{type:'document-ask',op:'analyze',name:'sales.csv'});
  assert.deepEqual(parseIntent('Create one brief from meeting.txt and budget.txt.'),{type:'document-ask',op:'brief',name:'meeting.txt',others:['budget.txt']});
  assert.equal(parseIntent('Combine a.txt, b.pdf and c.docx into one brief').others.length,2);
  assert.throws(()=>d.validateDocumentAsk({type:'document-ask',op:'brief',name:'a.txt',others:['a.txt']}));
  assert.throws(()=>d.validateDocumentAsk({type:'document-ask',op:'analyze',name:'notes.txt'}));
  const p=d.analyzePrompt({name:'sales.csv',text:'Month,Sales,Returns\nJanuary,1200,30\nFebruary,950,25\nMarch,1810,40\nApril,1020,95\n'});
  assert.match(p.note,/Sales: total 4,980, average 1,245, highest 1,810 \(March\), lowest 950 \(February\)/);assert.match(p.note,/Returns: .*highest 95 \(April\)/);
  assert.equal(d.analyzePrompt({name:'x.csv',text:'a,b\nx,y'}).type,'clarify');
  const b=d.briefPrompt([{name:'m.txt',text:'Anna finishes the page.'},{name:'b.txt',text:'Hosting costs 600.'}]);
  assert.match(b.text,/File "m\.txt"/);assert.match(b.text,/File "b\.txt"/);
});
test('a project review reads documents, adds only real action items, and asks for a Word report',()=>{
  const {parseIntent}=require('../src/core/intent.cjs'),r=require('../src/core/project-review.cjs');
  assert.deepEqual(parseIntent('Review these project documents, update the project task list, and prepare a status report.'),{type:'project-review'});
  assert.deepEqual(parseIntent('Review the documents in Website, update my task list and write a status report'),{type:'project-review',folder:'Website'});
  assert.deepEqual(r.actionItems('Anna will finish the landing page by Friday. Ben is fixing the login bug.\n- [ ] Book the venue\n- [x] Send invoice\nTODO: renew the domain\nWill this work?'),['Anna will finish the landing page by Friday','Book the venue','renew the domain']);
  const plan=r.reviewPlan([{name:'meeting.txt',text:'Anna will finish the landing page by Friday.'},{name:'notes.md',text:'- [ ] Book the venue'}],{existing:['book the venue'],folder:'Website'});
  assert.deepEqual(plan.tasks,[{title:'Anna will finish the landing page by Friday',from:'meeting.txt'}]);
  assert.equal(plan.intent.deliver.format,'docx');assert.equal(plan.intent.deliver.folder,'Website');assert.match(plan.intent.text,/## " headings/);
  assert.throws(()=>r.validateProjectReview({type:'project-review',folder:'x',extra:1}));
});
test('calendar questions with a day are answered from the calendar at once instead of waiting for AI',()=>{
  const {parseIntent}=require('../src/core/intent.cjs');
  for(const s of ['What is on my calendar today','What meetings do I have tomorrow?','Do I have any meetings today','What is my schedule like this week'])assert.equal(parseIntent(s).type,'calendar',s);
  assert.equal(parseIntent('What is a calendar').type,'ai');
});
