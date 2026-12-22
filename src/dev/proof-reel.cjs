'use strict';
// Proof reel (TALBY_SMOKE_PROOF_REEL=1, Windows only, isolated profile).
// Records the real desktop while Windows' own voices speak requests into the virtual
// microphone (audio/virtual_mic.py), then checks each result separately from Talby's reply:
// a running process, a window state, a saved timer. A miss is written down as a miss.
// scripts/proof-reel.cjs turns the output into a captioned video, a table and one phone-ready page.
const fs=require('node:fs');
const path=require('node:path');
const {spawn,spawnSync}=require('node:child_process');
const {fixMisheard:asRequest}=require('../core/misheard.cjs');
const {ownName}=require('../core/own-name.cjs');
const {VOICES}=require('../core/natural-voice.cjs');
const {until,synthesize,installedVoices,replyAfter,words,quietEnd}=require('./voice-smoke.cjs');

const wait=ms=>new Promise(resolve=>setTimeout(resolve,ms));
const powershell=script=>String(spawnSync('powershell.exe',['-NoProfile','-NonInteractive','-Command',script],{encoding:'utf8',windowsHide:true,timeout:20000}).stdout||'').trim();
const notepad=()=>powershell("@(Get-Process notepad -ErrorAction SilentlyContinue).Count");
const notepadTitle=()=>powershell("(Get-Process notepad -ErrorAction SilentlyContinue|Where-Object{$_.MainWindowHandle -ne 0}|Select-Object -First 1).MainWindowTitle");
const notepadZoomed=()=>powershell("Add-Type -Namespace T -Name W -MemberDefinition '[System.Runtime.InteropServices.DllImport(\"user32.dll\")]public static extern bool IsZoomed(System.IntPtr h);';$p=Get-Process notepad -ErrorAction SilentlyContinue|Where-Object{$_.MainWindowHandle -ne 0}|Select-Object -First 1;if($p){[T.W]::IsZoomed($p.MainWindowHandle)}");
const browser=()=>powershell("(Get-Process msedge,chrome,firefox -ErrorAction SilentlyContinue|Where-Object{$_.MainWindowTitle}|Select-Object -First 1).MainWindowTitle");
const timers=ctx=>ctx.db.timers.filter(t=>!t.fired);

// proof: what was looked at, in plain words. check: that look, never Talby's own claim, except
// where the reply is the whole result (a sum, the time).
const STEPS=[
  {say:'Set a timer for five minutes.',proof:'A 5-minute timer is saved',check:ctx=>timers(ctx).some(t=>t.seconds===300)},
  {say:'What is eighteen percent of two hundred and forty?',proof:'The answer says 43.2',check:(ctx,reply)=>/\b43[.,]2\b/.test(reply)},
  {say:'Open Notepad.',proof:'Windows lists Notepad as running',before:()=>notepad()==='0',check:()=>Number(notepad())>0},
  {say:'Type hello from Talby.',proof:'Notepad’s title shows new unsaved text',before:()=>!notepadTitle().startsWith('*'),check:()=>notepadTitle().startsWith('*')},
  {say:'Maximize Notepad.',proof:'Windows reports the window as maximized',before:()=>notepadZoomed()==='False',check:()=>notepadZoomed()==='True'},
  {say:'Set a timer for ten minutes, no, make it fifteen.',proof:'Only a 15-minute timer is added',check:ctx=>timers(ctx).some(t=>t.seconds===900)&&!timers(ctx).some(t=>t.seconds===600)},
  {say:'Remind me to call the dentist tomorrow at nine.',proof:'The reminder is saved for 9:00 tomorrow',check:ctx=>timers(ctx).some(t=>{const due=new Date(t.due),next=new Date(Date.now()+86400000);return /dentist/i.test(t.label||'')&&due.getHours()===9&&due.getMinutes()===0&&(due.getDate()===next.getDate()||new Date().getHours()<6);})},
  {say:'Set a timer for twenty minutes. No, never mind.',proof:'No timer is added',quiet:true,check:ctx=>!timers(ctx).some(t=>t.seconds===1200)},
  {say:'Set a timer for forty minutes.',proof:'A 40-minute timer is saved',check:ctx=>timers(ctx).some(t=>t.seconds===2400)},
  {say:'No, make it thirty.',follows:true,proof:'The 40-minute timer became a 30-minute one',check:ctx=>timers(ctx).some(t=>t.seconds===1800)&&!timers(ctx).some(t=>t.seconds===2400)},
  {say:'No, never mind.',follows:true,proof:'That timer is gone again',before:ctx=>timers(ctx).some(t=>t.seconds===1800),check:ctx=>!timers(ctx).some(t=>[1800,2400].includes(t.seconds))},
  // As most people say it. The built-in voice reads the written name letter by letter: "M R Beast".
  {say:"Search YouTube and open MrBeast's show.",spoken:"Search YouTube and open Mister Beast's show.",proof:'The browser window shows YouTube, for the right show',before:()=>!/youtube/i.test(browser()),check:async(ctx,reply,record)=>{let title='';const seen=await until(()=>/youtube/i.test(title=browser()),20000,400);record.windowTitle=title;return seen&&/mr\.? ?beast['’]?s? show/i.test(asRequest(record.heard));}},
  // The everyday case: the browser is already open.
  {say:'Search YouTube for lofi music.',proof:'The browser window shows the lofi results',before:()=>!/lo-?fi/i.test(browser()),check:async(ctx,reply,record)=>{let title='';const seen=await until(()=>/lo-?fi/i.test(title=browser()),20000,400);record.windowTitle=title;return seen;}},
  {say:'Set the timer to eight minutes, mate.',proof:'An 8-minute timer is saved',check:ctx=>timers(ctx).some(t=>t.seconds===480)},
  // Online: asked for in the pause after the last word (CAT-A322).
  {say:'What is the weather in Athens?',proof:'The answer is today’s live weather for Athens',check:(ctx,reply)=>/Athens/.test(reply)&&/Open-Meteo/.test(reply)&&/°C/.test(reply)},
  {say:'What time is it?',proof:'The answer matches the PC clock',check:(ctx,reply)=>{const m=/\b(\d{1,2})[:.](\d{2})\b/.exec(reply);if(!m)return false;const now=new Date(),said=Number(m[1])%12*60+Number(m[2]),real=now.getHours()%12*60+now.getMinutes();return Math.min((real-said+720)%720,(said-real+720)%720)<=1;}},
  // Talby's own voice (CAT-A361): fetched, chosen, then heard. What it says is mixed into the video.
  {say:'Use a natural voice.',proof:'The voice is downloaded, checked and chosen',before:ctx=>!ctx.db.settings.speechVoice,check:async ctx=>{const done=await until(()=>ctx.db.settings.speechVoice===VOICES[0].name,240000,200);if(done)await until(()=>ctx.naturalVoice().last,15000);await wait(2500);return done;}},
  {say:'Read answers out loud.',proof:'The setting is saved',before:ctx=>!ctx.db.settings.readAloud,check:ctx=>ctx.db.settings.readAloud===true},
  {say:'What is fifteen percent of two hundred?',proof:'Talby’s own voice says the answer, 30',check:async(ctx,reply,record)=>{const spoke=await until(()=>ctx.naturalVoice().last?.at>record.askedAt,10000);if(!spoke)return false;const {at,ms,text,voice}=ctx.naturalVoice().last;record.voiceMs=at-record.askedAt;record.voiceMadeMs=ms;record.voiceSaid=text;await wait(2500);return voice===VOICES[0].name&&/\b30\b/.test(text);}},
  {say:'Set a timer for twelve minutes.',proof:'Talby’s own voice confirms the saved timer',check:async(ctx,reply,record)=>{const spoke=await until(()=>ctx.naturalVoice().last?.at>record.askedAt,10000);if(!spoke)return false;const {at,ms,text}=ctx.naturalVoice().last;record.voiceMs=at-record.askedAt;record.voiceMadeMs=ms;record.voiceSaid=text;await wait(2500);return timers(ctx).some(t=>t.seconds===720)&&/12|twelve/i.test(text);}},
];

// Keeps what Talby's own voice says, at the moment it is heard: the test machine has no speaker to record.
function listenIn(voice,out,since,said){
  const play=voice.play;let id=null,next=0;
  voice.play=async packet=>{
    if(packet.pcm){const now=Date.now();if(packet.id!==id){id=packet.id;next=0;}const at=Math.max(now,next),pcm=Buffer.from(packet.pcm,'base64'),head=Buffer.alloc(44),file=`voice-${said.length+1}.wav`;
      head.write('RIFF',0,'latin1');head.writeUInt32LE(36+pcm.length,4);head.write('WAVEfmt ',8,'latin1');head.writeUInt32LE(16,16);head.writeUInt16LE(1,20);head.writeUInt16LE(1,22);head.writeUInt32LE(packet.rate,24);head.writeUInt32LE(packet.rate*2,28);head.writeUInt16LE(2,32);head.writeUInt16LE(16,34);head.write('data',36,'latin1');head.writeUInt32LE(pcm.length,40);
      next=at+pcm.length/2/packet.rate*1000+(packet.gap||0)*1000;said.push({at:at-since,file});try{fs.writeFileSync(path.join(out,file),Buffer.concat([head,pcm]));}catch{}}
    return play(packet);};
}
function recorder(ffmpeg,file){
  const child=spawn(ffmpeg,['-y','-f','gdigrab','-framerate','15','-draw_mouse','0','-i','desktop','-c:v','libx264','-preset','ultrafast','-crf','20','-pix_fmt','yuv420p','-vf','crop=trunc(iw/2)*2:trunc(ih/2)*2',file],{stdio:['pipe','ignore','pipe'],windowsHide:true});
  let log='',startedAt=0,ended=false;child.on('error',error=>{log+=error.message;ended=true;});child.on('exit',()=>{ended=true;});
  child.stderr.on('data',chunk=>{log=(log+chunk).slice(-4000);if(!startedAt&&/Press \[q\]|frame=/.test(log))startedAt=Date.now();});
  return {ready:async()=>{await until(()=>startedAt||ended,20000);return ended?0:startedAt;},stop:async()=>{try{child.stdin.write('q');}catch{}if(!await until(()=>ended,30000))child.kill();},log:()=>log};
}

async function run(ctx){
  const {assert,report,app,db,mic,voice}=ctx,micDir=process.env.TALBY_VIRTUAL_MIC,out=process.env.TALBY_REEL_DIR,ffmpeg=process.env.TALBY_REEL_FFMPEG;
  if(process.platform!=='win32'||!micDir||!out||!ffmpeg){assert('The proof reel has Windows, a virtual microphone, an output folder and a recorder',false);return;}
  fs.mkdirSync(micDir,{recursive:true});fs.mkdirSync(out,{recursive:true});db.settings.followUpEnabled=false;
  const events=[],shown=[];voice.on('update',event=>{events.push({...event,at:Date.now()});
    // What the pill says while the person is still talking: for a quick answer, that is already the answer.
    // Looked at with every sound level too, because an online answer arrives between two words.
    setImmediate(()=>{const chip=ctx.liveChip();if(['answer','weather'].includes(chip?.icon)&&shown.at(-1)?.label!==chip.label)shown.push({label:chip.label,at:Date.now()});});});
  ctx.audioStart();
  const ready=await until(()=>voice.ready&&mic.state==='ready',20*60000,200);
  assert(`The speech engine is ready (${mic.state})`,ready);if(!ready)return;
  const available=installedVoices(),voices=[available.find(n=>/Zira/i.test(n)),available.find(n=>/David/i.test(n))].filter(Boolean);
  if(!voices.length)voices.push(...available.slice(0,1));
  const clips=STEPS.map((step,i)=>({text:step.spoken||step.say,voice:voices[i%voices.length],file:path.join(out,`clip-${i+1}.wav`)}));synthesize(clips);

  // The test machine's own console is not part of Talby.
  powershell('(New-Object -ComObject Shell.Application).MinimizeAll()');await wait(1200);
  const video=recorder(ffmpeg,path.join(out,'desktop.mp4')),startedAt=await video.ready();
  assert('The desktop recording started'+(startedAt?'':' · '+video.log().slice(-300)),!!startedAt);
  const steps=[],said=[];if(ctx.naturalVoice?.())listenIn(ctx.naturalVoice(),out,startedAt,said);
  for(const [i,step] of STEPS.entries()){
    const record={said:step.say,voice:clips[i].voice,proof:step.proof,heard:null,reply:'',passed:false};steps.push(record);
    try{
      const clean=step.before?step.before(ctx):true;
      if(!await until(()=>!ctx.busy()&&ctx.phase()==='wake',30000))throw new Error('Talby was still busy');
      ctx.activate(true);
      if(!await until(()=>ctx.phase()==='capturing',20000))throw new Error('The microphone did not open');
      await wait(600);
      const chat=ctx.currentChat(),chatId=chat.id,sequence=chat.sequence||0,from=events.length,name=String(i+1).padStart(3,'0');
      fs.copyFileSync(clips[i].file,path.join(micDir,name+'.tmp'));fs.renameSync(path.join(micDir,name+'.tmp'),path.join(micDir,name+'.wav'));
      const verdict=()=>events.slice(from).find(e=>['transcript','review','empty','capture-error','error'].includes(e.type));
      await until(verdict,60000);const result=verdict();
      // A quick answer can come before the clip's own silence is over.
      await until(()=>(fs.statSync(path.join(micDir,name+'.played'),{throwIfNoEntry:false})?.size||0)>0,5000);
      const played=JSON.parse(fs.readFileSync(path.join(micDir,name+'.played'),'utf8'));
      // From here on, the end is the last sound of the last word.
      record.quietEndMs=quietEnd(clips[i].file);played.endedAt-=record.quietEndMs;record.askedAt=played.endedAt;
      record.speechStart=played.startedAt-startedAt;record.speechEnd=played.endedAt-startedAt;
      record.heard=result?.text?ownName(result.text):null;if(result)record.wordsMs=result.at-played.endedAt;
      // Where the time went: live words while speaking (negative means before the last word), the pause that ends a request, the decode.
      const heardAt=type=>events.slice(from).find(e=>e.type===type)?.at,live=heardAt('partial'),ended=heardAt('processing');
      if(live)record.liveWordsMs=live-played.endedAt;if(ended){record.endpointMs=ended-played.endedAt;if(result)record.decodeMs=result.at-ended;}
      const early=ctx.snapshot?.().voice?.early;if(early&&result&&early.id===result.id){record.startedEarlyMs=early.at-played.endedAt;record.earlyTrace=early.trace;}
      if(result?.timing)record.listening=result.timing; // ready early or not, times the recording was heard
      record.exact=!!result&&words(ownName(result.text))===words(step.say);
      if(result?.type!=='transcript')throw new Error('Talby did not take the words as a request ('+(result?.type||'nothing heard')+')');
      if(step.quiet){await wait(2500);record.answerMs=null;record.answerAt=Date.now()-startedAt;record.reply='(left alone)';record.passed=!!step.check(ctx,'')&&!!record.heard;record.endAt=record.answerAt;continue;}
      const answer=()=>replyAfter(ctx.currentChat(),chatId,sequence);
      if(!await until(()=>!ctx.busy()&&answer(),45000))throw new Error('No answer arrived');
      const reply=String(answer().text||''),seen=shown.find(s=>s.at>played.startedAt&&(s.label===reply||/°C/.test(s.label)&&reply.includes(s.label.split(', ').at(-1))));if(seen)record.answerSeenMs=seen.at-played.endedAt;
      record.answerMs=Date.now()-played.endedAt;record.answerAt=Date.now()-startedAt;record.reply=String(answer().text||'').slice(0,220);
      await wait(700);
      record.passed=!!await step.check(ctx,record.reply,record)&&!!clean;if(!clean)record.error='The starting state was not clean, so this proves nothing';
    }catch(error){record.error=String(error.message||error).slice(0,200);}
    record.endAt=Date.now()-startedAt;
    await wait(2600);
  }
  ctx.main.show();await wait(3000);
  await video.stop();
  fs.writeFileSync(path.join(out,'reel.json'),JSON.stringify({version:app.getVersion(),commit:process.env.TALBY_REEL_COMMIT||'',recordedAt:new Date(startedAt||Date.now()).toISOString(),steps,voice:said},null,2));
  report.observations.push({feature:'proof-reel',steps});
  for(const s of steps)assert(`Spoken “${s.said}”: ${s.proof} (heard “${s.heard}”${s.error?', '+s.error:''}; reply “${s.reply.slice(0,80)}”)`,s.passed);
}
module.exports={run,STEPS};
