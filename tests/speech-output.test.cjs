'use strict';
const test=require('node:test');const assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const {runSpeech,speakableText,languageOf,nextRate,parseSpeechCommand}=require('../src/core/speech-output.cjs');
const {parseIntent}=require('../src/core/intent.cjs');
const {interpretRequest}=require('../src/core/request-routing.cjs');
const {validateAction,validateActionResult}=require('../src/core/action-registry.cjs');

const VOICES=[{name:'Microsoft Zira - English (United States)',lang:'en-US',default:true},{name:'Microsoft David - English (United States)',lang:'en-US'},{name:'Microsoft Stefanos - Greek (Greece)',lang:'el-GR'}];
function engine({voices=VOICES,start=true}={}){const said=[];let speaking=false;return {said,voices:async()=>voices,speak:async a=>{said.push(a);speaking=start;return {started:start};},stop:async()=>{const was=speaking;speaking=false;return was;}};}
function store(initial={}){const settings={speechRate:1,speechVoice:'',readAloud:false,...initial};return {settings,save:async patch=>Object.assign(settings,patch)};}

test('English and Greek speech requests',()=>{
  const cases=[['Read that aloud',{op:'read'}],['Read the answer out loud.',{op:'read'}],['Διάβασέ το δυνατά',{op:'read'}],['Stop talking',{op:'stop'}],['Σταμάτα να μιλάς',{op:'stop'}],
    ['Speak slower',{op:'rate',change:'slower'}],['Talk a bit faster',{op:'rate',change:'faster'}],['Μίλα πιο αργά',{op:'rate',change:'slower'}],['Set speaking speed to 1.5',{op:'rate',value:1.5}],
    ['Use a female voice',{op:'voice',gender:'female'}],['Βάλε ανδρική φωνή',{op:'voice',gender:'male'}],['Change your voice',{op:'voice',next:true}],['Use the voice David',{op:'voice',name:'david'}],
    ['List voices',{op:'voices'}],['Always read answers aloud',{op:'auto',enabled:true}],['Stop reading answers aloud',{op:'auto',enabled:false}]];
  for(const [text,want] of cases){const got=parseIntent(text);assert.deepEqual(got,{type:'speak',...want},text);validateAction(got);}
  for(const [text,type] of [['Cancel that','cancel'],['Never mind','cancel'],['Wait, stop','cancel'],['Wait. Stop.','cancel'],['Hold on! Cancel that.','cancel'],['Άκυρο','cancel'],['Ξέχνα το','cancel'],['Start listening','listen'],['Άκουσέ με','listen'],['Stop listening','mic-off'],['Stop the timer','timer-cancel']])
    assert.equal(parseIntent(text).type,type,text);
  assert.equal(parseSpeechCommand('Use Chrome'),null);assert.equal(parseSpeechCommand('Read report.pdf'),null);
});

test('reading picks a voice in the answer’s language and only claims success once speech starts',async()=>{
  const e=engine(),s=store();
  let r=await runSpeech({type:'speak',op:'read'},{engine:e,...s,lastAnswer:'**Done.** See [the guide](https://example.com).\n- one\n- two'});
  assert.match(r.message,/Reading the last answer aloud with Zira/);assert.equal(r.evidence.method,'speech-started');validateActionResult('speak',r,{type:'speak',op:'read'});
  assert.equal(e.said[0].text,'Done. See the guide.\none.\ntwo.');
  await runSpeech({type:'speak',op:'read'},{engine:e,...s,lastAnswer:'Καλημέρα, ο καιρός είναι καλός.'});assert.equal(e.said[1].voice,'Microsoft Stefanos - Greek (Greece)');
  await assert.rejects(runSpeech({type:'speak',op:'read'},{engine:engine({voices:VOICES.slice(0,2)}),...s,lastAnswer:'Καλημέρα σας'}),/No Greek voice is installed/);
  await assert.rejects(runSpeech({type:'speak',op:'read'},{engine:engine({start:false}),...s,lastAnswer:'Hello'}),/didn’t start speaking/);
  await assert.rejects(runSpeech({type:'speak',op:'read'},{engine:e,...s,lastAnswer:''}),/no answer to read/);
  await assert.rejects(runSpeech({type:'speak',op:'read'},{engine:engine({voices:[]}),...s,lastAnswer:'Hi'}),/No speech voices/);
  r=await runSpeech({type:'speak',op:'stop'},{engine:e,...s});assert.equal(r.message,'Stopped reading.');
  r=await runSpeech({type:'speak',op:'stop'},{engine:e,...s});assert.match(r.message,/wasn’t reading/);
});

test('speed, voice and read-aloud settings are saved and bounded',async()=>{
  const e=engine(),s=store();
  let r=await runSpeech({type:'speak',op:'rate',change:'faster'},{engine:e,...s});assert.equal(s.settings.speechRate,1.25);assert.match(r.message,/1.25× \(faster\)/);
  await runSpeech({type:'speak',op:'rate',value:2},{engine:e,...s});r=await runSpeech({type:'speak',op:'rate',change:'faster'},{engine:e,...s});assert.match(r.message,/already at the fastest/);
  assert.equal(nextRate(0.5,'slower'),0.5);assert.equal(nextRate(undefined,'slower'),0.75);
  r=await runSpeech({type:'speak',op:'voice',gender:'male'},{engine:e,...s,lastAnswer:'Hi'});assert.equal(s.settings.speechVoice,'Microsoft David - English (United States)');assert.match(r.message,/Voice changed to David/);
  assert.doesNotMatch(e.said.at(-1).text,/Talby/,'the sample never says the wake word');
  r=await runSpeech({type:'speak',op:'voice',next:true},{engine:e,...s,lastAnswer:'Hi'});assert.equal(s.settings.speechVoice,'Microsoft Zira - English (United States)');
  await assert.rejects(runSpeech({type:'speak',op:'voice',name:'Klingon'},{engine:e,...s}),/no voice called/);
  r=await runSpeech({type:'speak',op:'voices'},{engine:e,...s});assert.match(r.message,/English voices: Zira \(in use\), David\.\nGreek voices: Stefanos\./);
  r=await runSpeech({type:'speak',op:'auto',enabled:true},{engine:e,...s});assert.equal(s.settings.readAloud,true);validateActionResult('speak',r,{type:'speak',op:'auto',enabled:true});
  assert.throws(()=>validateAction({type:'speak',op:'rate',value:5}));assert.throws(()=>validateAction({type:'speak',op:'voice'}));
});

test('speakable text and language detection',()=>{
  assert.equal(languageOf('Γεια σου κόσμε'),'el');assert.equal(languageOf('Hello world'),'en');
  assert.match(speakableText('```js\nx=1\n```\nDone'),/code omitted/);
  const long=speakableText('Sentence one. '.repeat(600));assert.ok(long.length<4100);assert.match(long,/The rest is on screen\.$/);
});

test('the window speech engine reports start only when speech begins, and splits long text',async()=>{
  const spoken=[];let cancelled=0;
  const synth={speaking:false,pending:false,getVoices:()=>[{name:'Zira',lang:'en-US',default:true}],addEventListener(){},removeEventListener(){},cancel(){cancelled++;this.speaking=false;},
    speak(u){spoken.push(u);if(spoken.length===1)setTimeout(()=>{this.speaking=true;u.onstart?.();},5);}};
  const window={speechSynthesis:synth};
  vm.runInNewContext(fs.readFileSync(path.join(__dirname,'..','src','ui','speech-out.js'),'utf8'),{window,SpeechSynthesisUtterance:function(t){this.text=t;},setTimeout,Promise});
  const r=await window.talbySpeech.speak({text:('This is a sentence that goes on. ').repeat(20),voice:'Zira',rate:3});
  assert.deepEqual(JSON.parse(JSON.stringify(r)),{started:true});assert.ok(spoken.length>1,'split into parts');assert.ok(spoken.every(u=>u.text.length<=260));assert.equal(spoken[0].rate,2,'rate is clamped');assert.equal(spoken[0].voice.name,'Zira');
  assert.equal(window.talbySpeech.stop(),true);assert.ok(cancelled>=2);
  assert.deepEqual(JSON.parse(JSON.stringify(await window.talbySpeech.voices())),[{name:'Zira',lang:'en-US',default:true}]);
});

test('"No, I meant…" corrects the previous request',()=>{
  const ask=(text,prev)=>interpretRequest(text,{messages:[{role:'user',text:prev},{role:'assistant',text:'Done'}]});
  assert.deepEqual(ask('Actually, make it 10 minutes','Set a timer for 5 minutes'),{type:'timer',seconds:600});
  assert.deepEqual(ask('No, I meant Excel','Minimize Chrome'),{type:'window',op:'minimize',app:'excel'});
  assert.deepEqual(ask('No, I meant 70','Set volume to 50'),{type:'system',control:'volume-set',level:70});
  assert.equal(ask('Όχι, εννοούσα Θεσσαλονίκη','Καιρός στην Αθήνα').place,'Θεσσαλονίκη');
  assert.deepEqual(ask('No, open Notepad','Open Spotify'),{type:'app',target:'notepad'});
  assert.equal(ask('I meant the other one','Open Spotify').type,'clarify');
  assert.equal(ask('No, thanks','What is the weather in Athens?').type,'ai','a polite no is not a correction');
  assert.equal(interpretRequest('No, I meant Excel').type!=='window',true,'with nothing to correct it is an ordinary request');
});

test('spoken form turns symbols and list items into words a voice reads well (CAT-A335)',()=>{
  const {speakableText:f}=require('../src/core/speech-output.cjs');
  assert.equal(f('It is 25°C and 3.5% cheaper, about €12.50, e.g. vs. last year'),'It is 25 degrees Celsius and 3.5 percent cheaper, about 12.50 euros, for example, versus last year');
  assert.equal(f('Open C:\\Users\\me\\a.txt'),'Open a file path');
  assert.equal(f('- one\n- two\n## Title'),'one.\ntwo.\nTitle.');
  assert.equal(f('Γεια σου 25°C'),'Γεια σου 25°C');
});

test('a spoken reply to a spoken request is the short version, and "read it all" asks for the rest (CAT-A340)',()=>{
  const {briefSpeech,parseSpeechCommand}=require('../src/core/speech-output.cjs');
  assert.deepEqual(briefSpeech('Opened Chrome.'),{text:'Opened Chrome.',cut:false});
  const long='The Roman Empire was one of the largest empires in history. It lasted for centuries and shaped law, language and architecture across Europe. Its capital moved several times over the years, and the western half fell in 476 AD. The eastern half continued as the Byzantine Empire until 1453, when Constantinople fell to the Ottomans. Many historians debate exactly when it ended.';
  const b=briefSpeech(long);assert.equal(b.cut,true);assert.ok(b.text.length<360);assert.match(b.text,/^The Roman Empire was one of the largest empires in history\./);assert.match(b.text,/read it all/);
  for(const t of ['read it all','read the rest','keep reading','read more'])assert.deepEqual(parseSpeechCommand(t),{type:'speak',op:'read'},t);
});
test('titles and times are said as words, without a stop in the middle of a name (CAT-A366)',()=>{
  const say=text=>speakableText(text);
  assert.equal(say('I opened YouTube and searched for MrBeast.'),'I opened YouTube and searched for Mister Beast.');
  assert.equal(say('Mr. Smith met Dr. Jones at 3 p.m. on Friday.'),'Mister Smith met Doctor Jones at 3 PM on Friday.');
  assert.equal(say('It ends at 10 a.m. The next one is at 4 p.m.'),'It ends at 10 AM. The next one is at 4 PM.');
  assert.equal(say('Room No. 5.'),'Room number 5.');
  assert.equal(say('No. That is wrong. The Dr is in. Use MsBuild.'),'No. That is wrong. The Dr is in. Use MsBuild.');
});
test('a sum is answered with the number, as a person would say it; the screen keeps the whole line',()=>{
  const said=t=>require('../src/core/speech-output.cjs').briefSpeech(t).text;
  assert.equal(said('15% of 200 is 30.'),'It’s 30.');assert.equal(said('√81 = 9'),'It’s 9.');assert.equal(said('100/7 ≈ 14.2857142857'),'It’s about 14.286.');assert.equal(said('84 split 3 ways is 28 each.'),'It’s 28 each.');
  assert.equal(said('5 miles = 8.0467 km'),'It’s about 8.05 kilometers.');assert.equal(said('5% of 1,000,000 is 50,000.'),'It’s 50,000.');
  // More than one number matters here, and a sentence stays a sentence.
  assert.match(said('A 15% tip on 42 is 6.30, so 48.30 in total.'),/48\.30 in total/);assert.equal(said('In 2024 the answer is 5.'),'In 2024 the answer is 5.');
});
