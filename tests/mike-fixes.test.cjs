'use strict';
// Regression tests for the twelve problems Mike found in his conversations (r5.2).
const test=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path');
const {parseIntent}=require('../src/core/intent.cjs');
const {siteSearchURL}=require('../src/core/site-search.cjs');
const {buildDeliverable,documentHTML}=require('../src/core/deliverables.cjs');
const {playerFollowup}=require('../src/core/player-followup.cjs');
const {resolveSplit,restoreQuestion}=require('../src/core/interaction.cjs');
const {interpretRequest}=require('../src/core/request-routing.cjs');
const main=fs.readFileSync(path.join(__dirname,'..','src','main.cjs'),'utf8');

test('1. site searches open the site’s own results page (English and Greek)',()=>{
  assert.deepEqual(parseIntent('search in youtube mrbeast'),{type:'search',query:'mrbeast',site:'youtube'});
  assert.equal(siteSearchURL('youtube','mrbeast'),'https://www.youtube.com/results?search_query=mrbeast');
  assert.equal(parseIntent('search Google for Electron printToPDF').site,'google');
  assert.equal(parseIntent('search mrbeast on YouTube').query,'mrbeast');
  const el=parseIntent('ψάξε στο youtube mrbeast');assert.equal(el.type,'search');assert.equal(el.site,'youtube');assert.equal(el.query,'mrbeast');
});
test('2. “pause the music” pauses the active media session without asking which player',()=>{
  for(const t of ['pause the music','Pause the song','stop the music','παύσε τη μουσική','σταμάτα τη μουσική'])assert.deepEqual(parseIntent(t),{type:'media',key:'pause'},t);
  assert.notEqual(parseIntent('stop')?.type,'media');
});
test('3. “create a pdf explaining …” is written by AI and saved as a matching PDF',()=>{
  const d=parseIntent('create a pdf explaining the french revolution');assert.equal(d.type,'deliverable');assert.equal(d.format,'pdf');assert.equal(d.topic,'the french revolution');
  const el=parseIntent('φτιάξε ένα pdf που εξηγεί τη γαλλική επανάσταση');assert.equal(el.type,'deliverable');assert.equal(el.format,'pdf');
  const html=documentHTML('# The French Revolution\n\nIt began in 1789.',{title:'The French Revolution'});
  assert.match(html,/<title>The French Revolution<\/title>/);assert.match(html,/1789/);assert.match(html,/Content-Security-Policy/);
  assert.match(main,/htmlToPdf/);assert.match(main,/needs AI, and none is available right now/);
});
test('4. “Read a file” opens a document picker and a cancel explains itself',()=>{
  assert.equal(parseIntent('Read a file').type,'file');assert.equal(parseIntent('Διάβασε ένα αρχείο').type,'file');
  assert.match(main,/extensions:\['txt','md','csv','tsv','json','pdf','docx','xlsx'\]/);assert.doesNotMatch(main,/No file was chosen\.'/);
});
test('5. “Show shared Chrome tabs” goes to the Chrome feature or says to connect Chrome',()=>{
  for(const t of ['Show shared Chrome tabs','list chrome tabs','which tabs are shared','δείξε τις καρτέλες του chrome'])assert.equal(parseIntent(t).type,'browser-tabs',t);
  assert.match(fs.readFileSync(path.join(__dirname,'..','src','core','browser-actions.cjs'),'utf8'),/Chrome isn’t connected to Talby yet/);
});
test('6. a player answer reuses the song named earlier, with no second question',()=>{
  const ask=interpretRequest('play this specific song');assert.equal(ask.clarification.kind,'player');
  const messages=[{role:'user',text:'I love Passing Fruit by Drake'},{role:'user',text:'play this specific song'}];
  assert.deepEqual(playerFollowup(ask.clarification.slots.request,'Spotify',messages),{type:'spotify-find',query:'Passing Fruit by Drake',play:true});
  assert.deepEqual(playerFollowup(ask.clarification.slots.request,'YouTube',messages),{type:'search',site:'youtube',query:'Passing Fruit by Drake'});
  assert.deepEqual(playerFollowup('play music','Spotify',messages),{type:'spotify-media',action:'play'});
  const el=interpretRequest('παίξε αυτό το τραγούδι');assert.equal(el.clarification.kind,'player');
  assert.equal(playerFollowup(el.clarification.slots.request,'Spotify',messages).query,'Passing Fruit by Drake');
  assert.equal(restoreQuestion({id:'q',conversationId:'c',scope:'chat',taskId:'t',kind:'player',question:'Which player?',slots:{request:'play this specific song'},answered:false,createdAt:Date.now()},'c')?.slots?.request,'play this specific song');
});
test('7. a rambling Spotify request plays the named song',()=>{
  assert.deepEqual(parseIntent('play Spotify and more specifically play Spotify, Passing Fruit by Drake'),{type:'spotify-find',query:'Passing Fruit by Drake',play:true});
});
test('8. “search in Spotify X” plays the top match',()=>{
  assert.deepEqual(parseIntent('search in Spotify Hotline Bling'),{type:'spotify-find',query:'Hotline Bling',play:true});
  const el=parseIntent('ψάξε στο Spotify Hotline Bling');assert.equal(el.type,'spotify-find');assert.equal(el.play,true);
});
test('9. a split refusal names the app and offers another window, which then completes the split',()=>{
  const t=Date.now()+60000;
  const w=[{index:1,id:'a',app:'Spotify',title:'Spotify',mode:'manage',expiresAt:t},{index:2,id:'b',app:'Notepad',title:'Untitled - Notepad',mode:'manage',expiresAt:t}];
  const r=resolveSplit({slots:{requested:{left:'spotify',right:'word'}}},'continue',w);
  assert.match(r.question,/“word”/);assert.match(r.question,/choose another window: 2\. Untitled - Notepad/);
  assert.deepEqual(resolveSplit({slots:r.slots},'notepad',w).intent,{type:'desktop-split',left:1,right:2});
});
test('10. “Read that” reads the last answer aloud (English and Greek)',()=>{
  for(const t of ['Read that','read it again','Διάβασέ μου το','Διάβασε αυτό'])assert.deepEqual(parseIntent(t),{type:'speak',op:'read'},t);
  assert.notDeepEqual(parseIntent('Read that file'),{type:'speak',op:'read'});
});
test('11. “Do I have Notepad?” checks the installed apps (English and Greek)',()=>{
  assert.deepEqual(parseIntent('Do I have Notepad?'),{type:'app-search',query:'Notepad'});
  assert.deepEqual(parseIntent('Do I have Photoshop on my computer?'),{type:'app-search',query:'Photoshop'});
  assert.deepEqual(parseIntent('Έχω το Photoshop;'),{type:'app-search',query:'Photoshop'});
  for(const t of ['do i have any meetings today','Do I have time for lunch?','do i have homework'])assert.notEqual(parseIntent(t).type,'app-search',t);
});
test('12. schedules accept a 24-hour time followed by a colon (English and Greek)',()=>{
  assert.deepEqual(parseIntent('Every day at 18:07: give me my briefing'),{type:'schedule',op:'add',text:'give me my briefing',rule:{freq:'daily',time:'18:07'}});
  assert.equal(parseIntent('Κάθε μέρα στις 18:07: δώσε μου την ενημέρωση').rule.time,'18:07');
  assert.equal(parseIntent('Every day at 6 pm: give me my briefing').rule.time,'18:00');
});
test('"Do I have Notepad?" finds Store (AppX) apps and never says a built-in app is simply missing',async()=>{
  const {runAppSearch}=require('../src/core/installed-apps.cjs'),path=require('node:path'),{makeTempDir,removeTempDir}=require('../scripts/safe-temp.cjs'),fs=require('node:fs');
  const temp=makeTempDir('appx');try{
    fs.writeFileSync(path.join(temp,'Zoom.lnk'),'');
    let r=await runAppSearch({type:'app-search',query:'Notepad'},{dirs:[temp],startApps:async()=>['Notepad','Paint','Zoom']});
    assert.equal(r.message,'Yes, Notepad is installed.');
    r=await runAppSearch({type:'app-search',query:'Notepad'},{dirs:[temp],startApps:async()=>{throw new Error('powershell unavailable');}});
    assert.match(r.message,/normally comes with Windows/);assert.doesNotMatch(r.message,/doesn’t look installed/);
    r=await runAppSearch({type:'app-search',query:'Photoshop'},{dirs:[temp],startApps:async()=>['Paint']});
    assert.match(r.message,/couldn’t find “Photoshop”/);assert.doesNotMatch(r.message,/Store apps don’t appear/);
  }finally{removeTempDir(temp);}
});
test('4b. a PDF request with no AI ready names the document, not the generic on-device AI hint',()=>{
  const main=require('node:fs').readFileSync(require('node:path').join(__dirname,'..','src','main.cjs'),'utf8');
  assert.match(main,/intent\.deliver&&!useFree&&answerChoice\.model!=='cloud'&&localEngine\(\)\?\.installed\(\)!==true/);
  assert.match(main,/reason:'deliverable-needs-ai'/);
  // With free AI connected, a request kept on this PC for privacy says why instead of a setup hint.
  assert.match(main,/reason:'free-ai-private-'\+freeCheck\.reason/);
  assert.match(main,/localAvailable:localEngine\(\)\?\.installed\(\)===true/);
});
test('"Do I have Notepad?" confirms built-in Windows apps from disk or the Store package when no Start entry lists them',async()=>{
  const {runAppSearch,BUILT_IN_SOURCES}=require('../src/core/installed-apps.cjs'),path=require('node:path'),fs=require('node:fs'),{makeTempDir,removeTempDir}=require('../scripts/safe-temp.cjs');
  assert.equal(BUILT_IN_SOURCES.notepad.appx,'Microsoft.WindowsNotepad');assert.ok(BUILT_IN_SOURCES.notepad.exe.includes('System32\\notepad.exe'));
  const temp=makeTempDir('builtin');try{fs.writeFileSync(path.join(temp,'Zoom.lnk'),'');
    const seen=[];
    let r=await runAppSearch({type:'app-search',query:'Notepad'},{dirs:[temp],startApps:async()=>['Zoom'],builtIn:async source=>{seen.push(source.appx);return true;}});
    assert.equal(r.message,'Yes, Notepad is installed. It comes with Windows.');assert.equal(r.evidence.method,'built-in-check');
    const {validateActionResult}=require('../src/core/action-registry.cjs');assert.doesNotThrow(()=>validateActionResult('app-search',r));assert.deepEqual(seen,['Microsoft.WindowsNotepad']);
    r=await runAppSearch({type:'app-search',query:'notepad'},{dirs:[temp],builtIn:async()=>false});assert.match(r.message,/normally comes with Windows/);
    r=await runAppSearch({type:'app-search',query:'Photoshop'},{dirs:[temp],builtIn:async()=>{throw new Error('must not be asked');}});assert.match(r.message,/couldn’t find “Photoshop”/);
  }finally{removeTempDir(temp);}
});
test('leading fillers ("Ok,", "Okay so", "Um", "Εντάξει,") never turn a command into an AI question',()=>{
  const {interpretRequest}=require('../src/core/request-routing.cjs');
  const want=[{type:'app',target:'spotify'},{type:'spotify-find',query:"Marvin's Room by Drake",play:true}];
  for(const t of ["Ok, open Spotify and play Marvin's Room by Drake","Okay so open Spotify and play Marvin's Room by Drake","Okay, so open Spotify and play Marvin's Room by Drake","Hey Talby, ok, open Spotify and play Marvin's Room by Drake","Um, open Spotify and play Marvin's Room by Drake","Alright, open Spotify and play Marvin's Room by Drake"])
    assert.deepEqual(interpretRequest(t),{type:'plan',steps:want},t);
  for(const t of ["Εντάξει, άνοιξε το Spotify και παίξε Marvin's Room","Οκ, άνοιξε το Spotify και παίξε Marvin's Room","Λοιπόν, άνοιξε το Spotify και παίξε Marvin's Room"])
    assert.deepEqual(interpretRequest(t),{type:'plan',steps:[want[0],{...want[1],query:"Marvin's Room"}]},t);
  assert.deepEqual(interpretRequest('Λοιπόν, βάλε χρονόμετρο για 5 λεπτά'),{type:'timer',seconds:300});
  assert.equal(interpretRequest('ok').type,'ai');
  assert.equal(interpretRequest('right click the file').how,'right','"right" without a comma stays part of the request (it is a right-click, not a filler)');
});
test('every evidence pair an action may return passes the global method check (no "could not verify the action result")',()=>{
  const reg=require('node:fs').readFileSync(require('node:path').join(__dirname,'..','src','core','action-registry.cjs'),'utf8');
  const allowed=new Set([...reg.match(/method:choice\(\[([^\]]*)\]/)[1].matchAll(/'([^']+)'/g)].map(m=>m[1]));
  const block=reg.slice(reg.indexOf('const requiredEvidence'));
  const methods=new Set([...block.slice(0,block.indexOf('};')).matchAll(/\['[a-z]+','([a-z0-9-]+)'\]/g)].map(m=>m[1]));
  assert.ok(methods.size>10);for(const m of methods)assert.ok(allowed.has(m),m);
  const {validateActionResult}=require('../src/core/action-registry.cjs');
  assert.doesNotThrow(()=>validateActionResult('spotify-find',{kind:'app',committed:true,message:'Spotify has several exact matches. Choose the recording you want in Spotify Desktop.',evidence:{state:'partial',method:'spotify-search-results'}},{type:'spotify-find',query:"Marvin's Room",play:true}));
});
test('Spotify matches titles regardless of apostrophes, punctuation, accents and case, in English and Greek',()=>{
  const {trackMatches,normalizeTrackText}=require('../src/core/spotify-media.cjs');
  assert.equal(normalizeTrackText("Marvin’s Room"),'marvins room');assert.equal(normalizeTrackText('Καλημέρα, Κόσμε!'),'καλημερα κοσμε');
  assert.ok(trackMatches("Marvin's Room by Drake",'Marvins Room',['Drake']));
  assert.ok(trackMatches("marvin's room",'Marvins Room',['Drake']));
  assert.ok(trackMatches("Marvin's Room του Drake",'Marvins Room',['Drake']));
  assert.ok(trackMatches('Passionfruit by Drake','Passionfruit',['Drake','Other']));
  assert.ok(trackMatches('Θάλασσα του Αντώνη Ρέμου','ΘΑΛΑΣΣΑ',['Αντώνης Ρέμος'])===false,'different artist form is not guessed');
  assert.ok(!trackMatches("Marvin's Room by Adele",'Marvins Room',['Drake']),'artist must be on the row');
  assert.ok(!trackMatches('Marvin','Marvins Room',['Drake']));
  // The PowerShell twin uses the same character classes.
  const ps=require('node:fs').readFileSync(require('node:path').join(__dirname,'..','src','core','spotify-selection.ps1'),'utf8');
  for(const part of ["'\\p{Mn}', ''","'[\\u0027\\u2018\\u2019\\u02BC\\u0060\\u00B4\\u0022\\u201C\\u201D]', ''","'[^\\p{L}\\p{N}]+', ' '",'"$normTitle by "','"$normTitle του "','ArtistMatches $rest $artists'])assert.ok(ps.includes(part),part);
  assert.doesNotMatch(ps,/\$query -eq "\$title by/);
});
