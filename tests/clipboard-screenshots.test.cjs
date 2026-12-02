'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs'),fsp=require('node:fs/promises'),os=require('node:os'),path=require('node:path');
const {parseIntent,validatePlanStep}=require('../src/core/intent.cjs');
const {interpretRequest}=require('../src/core/request-routing.cjs');
const {runClipboardAction,transformText,clipboardPrompt,unwrapAnswer,parseCopiedTextRequest}=require('../src/core/clipboard-tools.cjs');
const {takeScreenshot,saveScreenshot,screenshotName,handleOf,windowThumbSize}=require('../src/core/screenshots.cjs');
const {validateActionResult,actionReview}=require('../src/core/action-registry.cjs');

// A clipboard that behaves like the system one: it holds text, or an image, or nothing.
function fakeClipboard(text='',{image=null,dropWrites=false}={}){
  const board={text,writes:0,readText(){return board.text;},writeText(v){board.writes++;if(!dropWrites)board.text=v;},
    readImage(){return {isEmpty:()=>!image,getSize:()=>image||{width:0,height:0}};}};
  return board;
}

test('English and Greek clipboard requests',()=>{
  const cases=[
    ["What's currently copied?",{type:'clipboard',op:'read'}],['Τι έχω αντιγράψει;',{type:'clipboard',op:'read'}],
    ['Save this copied text to my notes.',{type:'clipboard',op:'note'}],['Make a note from what I copied',{type:'clipboard',op:'note'}],
    ['Αποθήκευσε το αντιγραμμένο κείμενο σε σημείωση',{type:'clipboard',op:'note'}],
    ['Convert the copied text to uppercase.',{type:'clipboard',op:'transform',transform:'upper'}],['Κάνε το αντιγραμμένο κείμενο κεφαλαία',{type:'clipboard',op:'transform',transform:'upper'}],
    ['Remove the formatting from the copied text',{type:'clipboard',op:'transform',transform:'plain'}],['Sort the copied text',{type:'clipboard',op:'transform',transform:'sort'}],
    ['How many words are in the copied text?',{type:'clipboard',op:'transform',transform:'count'}],['Undo the clipboard change',{type:'clipboard',op:'undo'}],
    ['Translate the copied text into English.',{type:'clipboard-ask',task:'translate',language:'english'}],
    ['Μετάφρασε το κείμενο που αντέγραψα στα αγγλικά',{type:'clipboard-ask',task:'translate',language:'english'}],
    ['Summarize what I just copied.',{type:'clipboard-ask',task:'summarize'}],['Συνόψισε το αντιγραμμένο κείμενο',{type:'clipboard-ask',task:'summarize'}],
  ];
  for(const [text,want] of cases)assert.deepEqual(parseIntent(text),want,text);
  // Ordinary notes and questions keep their meaning.
  assert.deepEqual(parseIntent('Save a note: buy milk'),{type:'note',text:'buy milk'});
  assert.equal(parseIntent('What is a clipboard?').type,'ai');
  assert.equal(parseIntent('uppercase').type,'ai');
  assert.equal(parseIntent('Translate hello into Greek').type,'ai');
});

test('text changes',()=>{
  assert.equal(transformText('upper','γεια σου, world'),'ΓΕΙΑ ΣΟΥ, WORLD');
  assert.equal(transformText('title','the quick brown fox'),'The Quick Brown Fox');
  assert.equal(transformText('sentence','HELLO THERE. HOW ARE YOU?'),'Hello there. How are you?');
  assert.equal(transformText('tidy','  a   b \n\n\n\n c  '),'a b\n\nc');
  assert.equal(transformText('single-line','one\r\ntwo\n three'),'one two three');
  assert.equal(transformText('sort','pear\napple\nBanana\n\nitem 10\nitem 2'),'apple\nBanana\nitem 2\nitem 10\npear');
  assert.equal(transformText('dedupe','a\nb\na\n b\nc'),'a\nb\nc');
});

test('a change is read back, reported, and can be undone',async()=>{
  const board=fakeClipboard('hello world'),state={};
  const r=await runClipboardAction({type:'clipboard',op:'transform',transform:'upper'},{clipboard:board,state});
  assert.equal(board.text,'HELLO WORLD');assert.equal(r.evidence.state,'verified');assert.match(r.message,/upper case/);
  validateActionResult('clipboard',r,{type:'clipboard',op:'transform',transform:'upper'});
  const u=await runClipboardAction({type:'clipboard',op:'undo'},{clipboard:board,state});
  assert.equal(board.text,'hello world');assert.equal(u.evidence.state,'verified');
  await assert.rejects(runClipboardAction({type:'clipboard',op:'undo'},{clipboard:board,state}),/no clipboard change/);
});

test('a change that does not stick is reported as a failure, not success',async()=>{
  const board=fakeClipboard('abc',{dropWrites:true});
  await assert.rejects(runClipboardAction({type:'clipboard',op:'transform',transform:'upper'},{clipboard:board,state:{}}),e=>/did not keep/.test(e.message)&&e.mayHaveRun);
});

test('text already in the requested form is left alone',async()=>{
  const board=fakeClipboard('ABC');
  const r=await runClipboardAction({type:'clipboard',op:'transform',transform:'upper'},{clipboard:board,state:{}});
  assert.equal(r.evidence.state,'unchanged');assert.equal(board.writes,0);
  validateActionResult('clipboard',r,{type:'clipboard',op:'transform',transform:'upper'});
});

test('reading and counting never change the clipboard',async()=>{
  const board=fakeClipboard('one two three\nfour');
  let r=await runClipboardAction({type:'clipboard',op:'read'},{clipboard:board});
  assert.match(r.message,/4 words/);assert.match(r.message,/one two three/);
  r=await runClipboardAction({type:'clipboard',op:'transform',transform:'count'},{clipboard:board});
  assert.match(r.message,/4 words, 18 characters and 2 lines/);assert.equal(board.writes,0);
  const long=fakeClipboard('x'.repeat(5000));
  r=await runClipboardAction({type:'clipboard',op:'read'},{clipboard:long});
  assert.match(r.message,/Showing 2,000 of 5,000 characters/);
});

test('an empty clipboard or a copied image is explained',async()=>{
  await assert.rejects(runClipboardAction({type:'clipboard',op:'transform',transform:'upper'},{clipboard:fakeClipboard('')}),e=>/Nothing is copied/.test(e.message)&&e.notStarted);
  const r=await runClipboardAction({type:'clipboard',op:'read'},{clipboard:fakeClipboard('',{image:{width:800,height:600}})});
  assert.match(r.message,/image is copied \(800 × 600\)/);
});

test('saving copied text uses the normal note save',async()=>{
  const saved=[];
  const r=await runClipboardAction({type:'clipboard',op:'note'},{clipboard:fakeClipboard('remember this'),saveNote:async text=>{saved.push(text);return {message:'Your note was saved and verified.',kind:'note'};}});
  assert.deepEqual(saved,['remember this']);validateActionResult('clipboard',r,{type:'clipboard',op:'note'});
});

test('translate and summarize send the copied text, read only at that moment, as a question',()=>{
  let reads=0;
  const r=interpretRequest('Translate the copied text into Greek',{readClipboard:()=>{reads++;return 'Good morning';}});
  assert.equal(reads,1);assert.equal(r.type,'ai');assert.equal(r.fromClipboard,true);
  assert.match(r.text,/into Greek/);assert.match(r.text,/Good morning/);
  // Copied text that looks like a sum is still the text to translate, not a calculation.
  const sum=interpretRequest('Summarize what I copied',{readClipboard:()=>'2+2'});
  assert.equal(sum.type,'ai');assert.match(sum.text,/2\+2/);
  assert.equal(interpretRequest('Summarize what I copied',{readClipboard:()=>''}).type,'clarify');
  assert.equal(interpretRequest('Summarize what I copied',{readClipboard:()=>'x'.repeat(12001)}).type,'clarify');
  assert.equal(interpretRequest('Summarize what I copied').type,'clarify');
  // Nothing reads the clipboard for an ordinary request.
  interpretRequest('Set a timer for 5 minutes',{readClipboard:()=>{reads++;return '';}});assert.equal(reads,1);
  assert.match(clipboardPrompt({task:'translate'},'hola').text,/English/);
});

test('clipboard plans from a model are checked',()=>{
  assert.deepEqual(validatePlanStep({type:'clipboard',op:'transform',transform:'lower'}),{type:'clipboard',op:'transform',transform:'lower'});
  for(const bad of [{type:'clipboard',op:'transform'},{type:'clipboard',op:'transform',transform:'eval'},{type:'clipboard',op:'read',text:'x'},{type:'clipboard',op:'history'},{type:'clipboard-ask',task:'translate'}])
    assert.throws(()=>validatePlanStep(bad),JSON.stringify(bad));
  assert.match(actionReview({type:'clipboard',op:'transform',transform:'upper'}).reversibility,/Undo/);
});

test('clipboard results without a read-back are rejected',()=>{
  assert.throws(()=>validateActionResult('clipboard',{message:'ok',kind:'clipboard'},{type:'clipboard',op:'transform',transform:'upper'}));
  assert.throws(()=>validateActionResult('clipboard',{message:'ok',kind:'clipboard',evidence:{state:'handoff',method:'clipboard-read-back'}},{type:'clipboard',op:'read'}));
});

// ---- Screenshots ----
const PNG=Buffer.concat([Buffer.from([0x89,0x50,0x4e,0x47,0x0d,0x0a,0x1a,0x0a]),Buffer.alloc(64,7)]);
const image=(w=1920,h=1080,empty=false)=>({isEmpty:()=>empty,toPNG:()=>PNG,getSize:()=>({width:w,height:h})});
const fakeScreen={getCursorScreenPoint:()=>({x:10,y:10}),getDisplayNearestPoint:()=>({id:2,size:{width:1280,height:720},scaleFactor:1.5})};
const tmp=()=>fs.mkdtempSync(path.join(os.tmpdir(),'talby-shot-'));

test('English and Greek screenshot requests',()=>{
  const cases=[['Take a screenshot.',{type:'screenshot',target:'screen'}],['Screenshot',{type:'screenshot',target:'screen'}],['Capture my screen',{type:'screenshot',target:'screen'}],
    ['Τράβα ένα screenshot',{type:'screenshot',target:'screen'}],['Βγάλε στιγμιότυπο οθόνης',{type:'screenshot',target:'screen'}],
    ['Capture only Chrome.',{type:'screenshot',target:'window',app:'chrome'}],['Screenshot the Spotify window',{type:'screenshot',target:'window',app:'spotify'}],
    ['Τράβα screenshot το Chrome',{type:'screenshot',target:'window',app:'chrome'}]];
  for(const [text,want] of cases)assert.deepEqual(parseIntent(text),want,text);
  assert.notEqual(parseIntent('Capture this idea in a note').type,'screenshot');
  assert.throws(()=>validatePlanStep({type:'screenshot',target:'window'}));
  assert.throws(()=>validatePlanStep({type:'screenshot',target:'screen',app:'x'}));
});

test('the whole-screen capture uses the display under the pointer at full resolution',async()=>{
  const dir=tmp();let asked;let hidden=0,restored=0;
  const capturer={getSources:async opts=>{asked=opts;return [{id:'screen:1:0',display_id:'1',thumbnail:image(10,10)},{id:'screen:2:0',display_id:'2',thumbnail:image(1920,1080)}];}};
  const r=await takeScreenshot({type:'screenshot',target:'screen'},{capturer,screen:fakeScreen,dir,now:new Date(2026,10,28,9,5,7),hideTalby:async()=>{hidden++;return async()=>{restored++;};}});
  assert.deepEqual(asked,{types:['screen'],thumbnailSize:{width:1920,height:1080}});
  assert.equal(hidden,1);assert.equal(restored,1);
  assert.match(r.message,/1920 × 1080/);assert.equal(r.evidence.state,'verified');
  const files=fs.readdirSync(dir);assert.deepEqual(files,['Talby screenshot 2026-11-28 09.05.07.png']);
  assert.ok(fs.readFileSync(path.join(dir,files[0])).equals(PNG));
  validateActionResult('screenshot',r,{type:'screenshot',target:'screen'});
});

test('a new screenshot never replaces an existing file',async()=>{
  const dir=tmp(),now=new Date(2026,10,28,9,5,7);
  fs.writeFileSync(path.join(dir,screenshotName(now)+'.png'),'keep me');
  const saved=await saveScreenshot(PNG,{dir,now});
  assert.equal(fs.readFileSync(path.join(dir,screenshotName(now)+'.png'),'utf8'),'keep me');
  assert.match(path.basename(saved.file),/\(2\)\.png$/);
});

test('a bad capture or a failed read-back is not reported as saved',async()=>{
  await assert.rejects(saveScreenshot(Buffer.from('not a png'),{dir:tmp()}),/could not be captured/);
  const dir=tmp();
  const lying={...fsp,readFile:async()=>Buffer.from('different')};
  await assert.rejects(saveScreenshot(PNG,{dir,fs:lying}),e=>/could not be verified/.test(e.message)&&e.mayHaveRun);
  const capturer={getSources:async()=>[{id:'screen:2:0',display_id:'2',thumbnail:image(0,0,true)}]};
  await assert.rejects(takeScreenshot({type:'screenshot',target:'screen'},{capturer,screen:fakeScreen,dir:tmp()}),/empty picture/);
});

test('Talby comes back even when the capture fails',async()=>{
  let restored=0;
  const capturer={getSources:async()=>{throw new Error('capture failed');}};
  await assert.rejects(takeScreenshot({type:'screenshot',target:'screen'},{capturer,screen:fakeScreen,dir:tmp(),hideTalby:async()=>async()=>{restored++;}}),/capture failed/);
  assert.equal(restored,1);
});

test('one app window is matched by its window handle',async()=>{
  assert.equal(handleOf('window:2752514:0'),'2A0002');
  const dir=tmp();
  const capturer={getSources:async()=>[{id:'window:1:0',name:'Spotify Premium',thumbnail:image(5,5)},{id:'window:2752514:0',name:'Inbox - Google Chrome',thumbnail:image(1400,900)}]};
  const r=await takeScreenshot({type:'screenshot',target:'window',app:'chrome'},{capturer,screen:fakeScreen,dir,windowsFor:async()=>[{handle:'2A0002',label:'Chrome'}]});
  assert.match(r.message,/screenshot of Chrome \(1400 × 900\)/);assert.match(fs.readdirSync(dir)[0],/ Chrome\.png$/);
  await assert.rejects(takeScreenshot({type:'screenshot',target:'window',app:'notepad'},{capturer,screen:fakeScreen,dir,windowsFor:async()=>[]}),/notepad isn’t open/);
});

test('a window is captured at its own size, never scaled up past it or past the biggest screen',async()=>{
  const screens={getAllDisplays:()=>[{size:{width:1024,height:768},scaleFactor:1},{size:{width:1280,height:720},scaleFactor:1.5}]};
  assert.deepEqual(windowThumbSize(null,screens),{width:1920,height:1080});
  assert.deepEqual(windowThumbSize([{width:800,height:600}],screens),{width:800,height:600});
  assert.deepEqual(windowThumbSize([{width:5000,height:600}],screens),{width:1920,height:600});
  assert.deepEqual(windowThumbSize([{width:0,height:0}],{}),{width:3840,height:2160});
  // Windows hands back an upscaled thumbnail: Talby shrinks it to the window's real size.
  let asked,resized;const dir=tmp();
  const big={isEmpty:()=>false,toPNG:()=>PNG,getSize:()=>({width:3194,height:2160}),resize:o=>{resized=o;return image(o.width,o.height);}};
  const capturer={getSources:async o=>{asked=o;return [{id:'window:2752514:0',name:'Untitled - Notepad',thumbnail:big}];}};
  const r=await takeScreenshot({type:'screenshot',target:'window',app:'notepad'},{capturer,screen:screens,dir,windowsFor:async()=>[{handle:'2A0002',label:'Notepad',width:739,height:500}]});
  assert.deepEqual(asked.thumbnailSize,{width:739,height:500});
  assert.deepEqual(resized,{width:739,height:500,quality:'best'});
  assert.match(r.message,/Notepad \(739 × 500\)/);
});

test('rewriting what was copied sends the copied text to the person’s AI with a clear instruction',()=>{
  const cases=[['Fix the grammar in what I copied',{task:'grammar'},/spelling, grammar and punctuation/],['Proofread the copied text',{task:'grammar'},/spelling/],
    ['Make what I copied more professional',{task:'rewrite',style:'professional'},/professional/],['Make the copied text shorter',{task:'rewrite',style:'shorter'},/shorter/],
    ['Simplify what I copied',{task:'rewrite',style:'simpler'},/simple words/],['Make what I copied friendlier',{task:'rewrite',style:'friendly'},/friendly/],
    ['Expand what I copied',{task:'rewrite',style:'longer'},/without inventing/],['Turn what I copied into bullet points',{task:'bullets'},/bulleted list/],
    ['Find all the tasks in what I copied',{task:'actions'},/task or action item/],['Give me a title for what I copied',{task:'title'},/title/]];
  for(const [text,want,prompt] of cases){
    assert.deepEqual(parseIntent(text),{type:'clipboard-ask',...want},text);
    const p=clipboardPrompt(want,'we has a meeting tomorow, Anna will send the slides by friday');
    assert.equal(p.type,'ai');assert.equal(p.fromClipboard,true);assert.match(p.text,prompt,text);assert.match(p.text,/"""\nwe has a meeting tomorow/);assert.match(p.text,/Reply with the result only/);
  }
  assert.equal(parseIntent('Make the copied text uppercase').type,'clipboard');
  assert.equal(clipboardPrompt({task:'grammar'},'  ').type,'clarify');
});
test('answers about copied text lose a quote or code-fence wrapper the model echoed, and nothing else',()=>{
  assert.equal(unwrapAnswer('"""We have a meeting tomorrow."""'),'We have a meeting tomorrow.');
  assert.equal(unwrapAnswer('"""\nWe have a meeting.\n"""'),'We have a meeting.');
  assert.equal(unwrapAnswer('```text\n- one\n- two\n```'),'- one\n- two');
  for(const kept of ['Say """hi""" now','""""""','"""a""" and """b"""','- one\n- two'])assert.equal(unwrapAnswer(kept),kept);
});
test('any text request about what was copied reaches the AI with the copied text, and actions stay actions',()=>{
  const {interpretRequest}=require('../src/core/request-routing.cjs');const copied='Team sync. Anna ships the beta on Friday. We decided to drop the dark theme.';
  for(const text of ['Expand what I copied into a detailed explanation.','Explain what I copied in simple words.','Summarize what I copied in five sentences.','List every task and its assigned owner in what I copied.','Summarize the transcript I copied and extract the decisions.','What are the main risks in the text I copied?']){
    const intent=interpretRequest(text,{messages:[],readClipboard:()=>copied});
    assert.equal(intent.type,'ai',text);assert.equal(intent.fromClipboard,true,text);assert.ok(intent.text.endsWith('"""\n'+copied+'\n"""'),text);assert.ok(!/what i copied/i.test(intent.text),text);
  }
  for(const text of ['Open the link I copied','Paste what I copied into Notepad','Save what I copied to my notes','Search the web for what I copied','How are you?'])assert.equal(parseCopiedTextRequest(text),null,text);
  assert.equal(interpretRequest('Explain what I copied in simple words.',{messages:[],readClipboard:()=>''}).type,'clarify');
});
