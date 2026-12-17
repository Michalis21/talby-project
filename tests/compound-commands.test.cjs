'use strict';
// Multi-step jobs across apps (goal scorecard S7): one sentence, several apps, done in order.
const test=require('node:test'),assert=require('node:assert/strict');
const {interpretRequest}=require('../src/core/request-routing.cjs');
const {parseTypeCommand,validateKeyStep,MAX_TYPE}=require('../src/core/key-press.cjs');
const {parseScreenshotCommand,validateScreenshotStep}=require('../src/core/screenshots.cjs');
const {validateAction,actionReview}=require('../src/core/action-registry.cjs');
const steps=text=>{const r=interpretRequest(text);return r.type==='plan'?r.steps:[r];};

test('"Open Notepad and type …" opens the app, then types the words into it',()=>{
  assert.deepEqual(steps('Open Notepad and type hello world'),[{type:'app',target:'notepad'},{type:'keys',text:'hello world',repeat:1}]);
  // The typed text keeps its own "and"; a final key press stays a key press.
  assert.deepEqual(steps('Open Notepad and type salt and pepper'),[{type:'app',target:'notepad'},{type:'keys',text:'salt and pepper',repeat:1}]);
  assert.deepEqual(steps('Open Notepad, type "Shopping list" and press enter').map(s=>s.text||s.combo||s.target),['notepad','Shopping list','enter']);
  assert.deepEqual(steps('Open Calculator and type 12+7')[1],{type:'keys',text:'12+7',repeat:1});
});

test('typing keeps the person’s capitals and leaves look-alike sentences alone',()=>{
  assert.deepEqual(parseTypeCommand('Type Dear Anna,'),{type:'keys',text:'Dear Anna,',repeat:1});
  for(const text of ['What type of file is this','Type a message to Anna','type','What’s my blood type'])assert.notEqual(interpretRequest(text).type==='keys'&&interpretRequest(text).text,text.slice(5));
  assert.equal(parseTypeCommand('What type of file is this'),null);
  assert.equal(parseTypeCommand('Type a letter to my landlord'),null);
  assert.throws(()=>validateKeyStep({type:'keys',text:'x'.repeat(MAX_TYPE+1),repeat:1}));
  // The action contract accepts typed text, so the Windows run doesn't stop on "Unexpected action field".
  assert.doesNotThrow(()=>validateAction({type:'keys',text:'hello world',repeat:1}));
});

test('commas split steps only before a command, and app lists stay app lists',()=>{
  assert.deepEqual(steps('Mute notifications, open Word and set a timer for 25 minutes').map(s=>s.type),['system','app','timer']);
  assert.deepEqual(steps('Open Spotify, then play some jazz and set the volume to 30').map(s=>s.type),['app','spotify-find','system']);
  assert.equal(steps('Open Spotify, then play some jazz')[1].query,'jazz');
  assert.deepEqual(steps('Open Spotify and play some music').map(s=>s.type),['app','spotify-media']);
  for(const text of ['Open Discord and Spotify','Open Word, Excel and PowerPoint'])assert.ok(steps(text).every(s=>['app','start-app'].includes(s.type)),text);
});

test('a screenshot can be saved to a named folder; "and save it" adds no second step',()=>{
  assert.deepEqual(interpretRequest('Take a screenshot and save it to my desktop'),{type:'screenshot',target:'screen',folder:'desktop'});
  assert.deepEqual(interpretRequest('Take a screenshot, save it on the desktop'),{type:'screenshot',target:'screen',folder:'desktop'});
  assert.deepEqual(interpretRequest('Take a screenshot and save it'),{type:'screenshot',target:'screen'});
  assert.deepEqual(interpretRequest('Screenshot Chrome and put it in my documents folder'),{type:'screenshot',target:'window',app:'chrome',folder:'documents'});
  assert.deepEqual(parseScreenshotCommand('capture the screen to downloads'),{type:'screenshot',target:'screen',folder:'downloads'});
  assert.deepEqual(steps('Take a screenshot and save it to my desktop, then open Paint').map(s=>s.type),['screenshot','app']);
  // "Open Notepad and save it" is still Ctrl+S in Notepad.
  assert.deepEqual(steps('Open Notepad and save it')[1],{type:'keys',combo:'ctrl+s',repeat:1});
  assert.throws(()=>validateScreenshotStep({type:'screenshot',target:'screen',folder:'windows'}),/Desktop, Documents/);
  assert.doesNotThrow(()=>validateAction({type:'screenshot',target:'screen',folder:'desktop'}));
  assert.match(actionReview({type:'screenshot',target:'screen',folder:'desktop'}).data,/your Desktop/);
});

test('"Copy the text from this page into a new Word document" saves the page word for word',async()=>{
  for(const text of ['Copy the text from this page into a new Word document','Save this page as a Word document','Export this page to Word','Make a Word document from this page'])
    assert.deepEqual(interpretRequest(text),{type:'browser-capture',mode:'docx'},text);
  assert.deepEqual(interpretRequest('Put tab 2 into a Word doc'),{type:'browser-capture',tab:2,mode:'docx'});
  // Writing about a topic is still the AI-written document, and copying a file is still a file copy.
  assert.equal(interpretRequest('Make a Word document about dogs').type,'deliverable');
  assert.equal(interpretRequest('Copy report.txt to my desktop').type,'files');
  assert.doesNotThrow(()=>validateAction({type:'browser-capture',mode:'docx'}));
  assert.match(actionReview({type:'browser-capture',mode:'docx'}).data,/word for word/);

  const {captureBrowserPage}=require('../src/core/browser-source.cjs');
  const page={title:'How turtles sleep',url:'https://news.example.test/turtles',text:'Turtles sleep at night.\n\nSome sleep underwater.\nThey surface to breathe.',elements:[]};
  const grant={id:'t1',url:page.url,mode:'read',clientId:'c1'};let saved;
  const browser={grant:()=>grant,select(){},read:async()=>page};
  const result=await captureBrowserPage({type:'browser-capture',mode:'docx'},{browser,resource:{browser:{...grant}},saveDoc:async(markdown,{title})=>{saved={markdown,title};return {message:'Saved as Documents › Talby documents › How turtles sleep.docx.'};}});
  assert.equal(saved.title,'How turtles sleep');
  assert.equal(saved.markdown,'# How turtles sleep\n\nSource: https://news.example.test/turtles\n\nTurtles sleep at night.\n\nSome sleep underwater.\n\nThey surface to breathe.');
  assert.deepEqual(result.evidence,{state:'verified',method:'file-read-back'});
  assert.match(result.message,/Copied 3 paragraphs from “How turtles sleep”, word for word\./);
  await assert.rejects(captureBrowserPage({type:'browser-capture',mode:'docx'},{browser:{...browser,read:async()=>({...page,text:'  '})},resource:{browser:{...grant}},saveDoc:async()=>({message:''})}),e=>e.notStarted===true);
});
