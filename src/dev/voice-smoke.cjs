'use strict';
// Voice suite for the native smoke (TALBY_SMOKE_VOICE_SUITE=1, Windows only).
// The real app downloads the shipped speech model on a fresh profile, starts the real
// speech worker, and hears English requests through a virtual microphone
// (audio/virtual_mic.py, TALBY_VIRTUAL_MIC): Windows' own voices speak each request into
// a WAV file that the worker receives in real time, as a microphone would deliver it.
// Everything after the sound card is the product path: speech gate, endpointing,
// on-device Whisper, the voice inbox, routing and the action itself.
const fs=require('node:fs');
const path=require('node:path');
const {spawnSync}=require('node:child_process');

const wait=ms=>new Promise(resolve=>setTimeout(resolve,ms));
async function until(check,ms,step=50){const end=Date.now()+ms;while(Date.now()<end){try{if(await check())return true;}catch{}await wait(step);}return false;}
const NUMBERS={one:1,two:2,three:3,four:4,five:5,six:6,seven:7,eight:8,nine:9,ten:10};
// Compare words, not punctuation, case or how a number is written.
const words=text=>String(text||'').toLowerCase().replace(/[’']/g,'').replace(/[^a-z0-9 ]+/g,' ').split(/\s+/).filter(Boolean).map(w=>NUMBERS[w]??w).join(' ');
const percentile=(values,p)=>{if(!values.length)return null;const sorted=[...values].sort((a,b)=>a-b);return sorted[Math.min(sorted.length-1,Math.ceil(p/100*sorted.length)-1)];};

// One PowerShell run renders every clip with the installed Windows voices (16 kHz mono PCM16).
function synthesize(clips){
  const script="Add-Type -AssemblyName System.Speech;$list=$env:TALBY_CLIPS|ConvertFrom-Json;$s=New-Object System.Speech.Synthesis.SpeechSynthesizer;"+
    "$names=@($s.GetInstalledVoices()|Where-Object{$_.Enabled}|ForEach-Object{$_.VoiceInfo.Name});"+
    "$fmt=New-Object System.Speech.AudioFormat.SpeechAudioFormatInfo(16000,[System.Speech.AudioFormat.AudioBitsPerSample]::Sixteen,[System.Speech.AudioFormat.AudioChannel]::Mono);"+
    "foreach($c in $list){if($names -contains $c.voice){$s.SelectVoice($c.voice)};$s.SetOutputToWaveFile($c.file,$fmt);$s.Speak($c.text);$s.SetOutputToNull()};"+
    "[Console]::Out.Write(($names -join '|'))";
  const run=spawnSync('powershell.exe',['-NoProfile','-NonInteractive','-Command',script],{env:{...process.env,TALBY_CLIPS:JSON.stringify(clips)},encoding:'utf8',windowsHide:true,timeout:180000});
  if(run.status!==0)throw new Error('Windows speech synthesis failed: '+String(run.stderr||run.error||'').slice(0,300));
  return run.stdout.trim().split('|').filter(Boolean);
}
// How much silence a spoken clip ends with, in milliseconds. Windows' voices add well over half a second of it, and
// counting from the end of the file would make every answer look that much quicker than a person experiences it.
function quietEnd(file){
  const wav=fs.readFileSync(file);let at=12,rate=16000;
  while(at+8<=wav.length&&wav.toString('latin1',at,at+4)!=='data'){if(wav.toString('latin1',at,at+4)==='fmt ')rate=wav.readUInt32LE(at+12);at+=8+wav.readUInt32LE(at+4)+(wav.readUInt32LE(at+4)&1);}
  if(at+8>wav.length)return 0;
  const from=at+8,count=Math.floor((Math.min(wav.length,from+wav.readUInt32LE(at+4))-from)/2),size=Math.round(rate/100);let peak=0;const loud=[];
  for(let i=0;i+size<=count;i+=size){let sum=0;for(let k=0;k<size;k++){const v=wav.readInt16LE(from+2*(i+k));sum+=v*v;}const level=Math.sqrt(sum/size);loud.push(level);peak=Math.max(peak,level);}
  if(!peak)return 0;
  const last=loud.findLastIndex(level=>level>peak*0.02);
  return Math.round((count-(last+1)*size)/rate*1000);
}
function installedVoices(){
  const run=spawnSync('powershell.exe',['-NoProfile','-NonInteractive','-Command',"Add-Type -AssemblyName System.Speech;$s=New-Object System.Speech.Synthesis.SpeechSynthesizer;[Console]::Out.Write((@($s.GetInstalledVoices()|Where-Object{$_.Enabled}|ForEach-Object{$_.VoiceInfo.Name})-join '|'))"],{encoding:'utf8',windowsHide:true,timeout:60000});
  return String(run.stdout||'').trim().split('|').filter(Boolean);
}

function replyAfter(chat, chatId, sequence) {
  if (chat.id !== chatId) return undefined;
  return chat.messages.find(message => message.sequence > sequence &&
    message.role === 'assistant' && !/timer is complete/i.test(String(message.text)));
}

async function run(ctx){
  const {assert,report,app,db,mic,voice,standardSpeech}=ctx;
  const micDir=process.env.TALBY_VIRTUAL_MIC;
  if(process.platform!=='win32'||!micDir){assert('Voice suite runs on Windows with the virtual microphone (TALBY_VIRTUAL_MIC)',false);return;}
  fs.mkdirSync(micDir,{recursive:true});
  // Kept after the run (TALBY_TEST_WORK) so the workflow can time decode options on the same clips.
  const staging=process.env.TALBY_TEST_WORK?path.join(process.env.TALBY_TEST_WORK,'voice-clips'):fs.mkdtempSync(path.join(app.getPath('temp'),'talby-voice-clips-'));fs.mkdirSync(staging,{recursive:true});
  const observation={feature:'voice-pipeline',voices:[],download:{},utterances:[]};report.observations.push(observation);
  const events=[];voice.on('update',event=>events.push({...event,at:Date.now()}));
  // Spoken requests below are judged one at a time; the automatic follow-up window is a separate, verified feature.
  db.settings.followUpEnabled=false;

  // 1. First voice use on a fresh profile: the pinned model downloads with plain progress.
  //    Turning voice off part-way stops the download; turning it on again continues from there.
  const progress=[];const original=standardSpeech.onProgress;standardSpeech.onProgress=value=>{progress.push({...value,at:Date.now()});original(value);};
  const begun=Date.now();
  assert('A fresh profile has no speech model before voice is turned on',!standardSpeech.ready());
  ctx.audioStart();
  const reached=await until(()=>progress.at(-1)?.percent>=15,10*60000,200);
  const message=mic.message;
  assert('Turning voice on downloads the speech model with plain progress (“Downloading the speech model: X of Y MB (Z%)”)',reached&&/^Downloading the speech model: \d+ of \d+ MB \(\d+%\)\. You can keep using Talby by typing\.$/.test(message));
  const stoppedAt=progress.at(-1)?.received||0;
  ctx.audioStop(true);
  const stopped=await until(()=>!standardSpeech.status().installing,10000);
  const modelDir=standardSpeech.destination;
  const partial=fs.existsSync(modelDir)?fs.readdirSync(modelDir).filter(name=>name.endsWith('.talby-download.part')).reduce((sum,name)=>sum+fs.statSync(path.join(modelDir,name)).size,0):0;
  assert('Turning voice off stops the model download and keeps what was already downloaded',stopped&&partial>0&&db.settings.voiceEnabled===false);
  const resumeIndex=progress.length;ctx.audioStart();
  await until(()=>progress.length>resumeIndex,5*60000,100);
  const firstAfter=progress[resumeIndex]?.received||0;
  assert(`Turning voice on again continues the download where it stopped (${Math.round(stoppedAt/1e6)} MB kept, resumed at ${Math.round(firstAfter/1e6)} MB)`,firstAfter>=Math.min(stoppedAt,partial)*0.9&&firstAfter>0);
  const ready=await until(()=>voice.ready&&mic.state==='ready',20*60000,200);
  observation.download={megabytes:Math.round(standardSpeech.downloadBytes/1e6),stoppedAtMB:Math.round(stoppedAt/1e6),resumedAtMB:Math.round(firstAfter/1e6),readyAfterS:Math.round((Date.now()-begun)/1000)};
  assert('The speech model is verified and the voice engine reports ready'+(ready?'':` · not ready: mic ${mic.state} “${String(mic.message||'').slice(0,120)}”, model ${standardSpeech.ready()}, running ${!!voice.running}, mic open ${!!voice.microphoneReady}, model loaded ${!!voice.modelReady}, last events ${events.slice(-6).map(e=>e.type+(e.state?':'+e.state:'')).join(' ')}, last error “${String(events.filter(e=>e.type==='error').at(-1)?.message||'none').slice(0,160)}”, worker said “${String(voice.stderrTail||'').replace(/\s+/g,' ').slice(-400)}”`),ready&&standardSpeech.ready());
  standardSpeech.onProgress=original;
  if(!ready)return;

  // 2. Render the spoken requests with two different Windows voices.
  const available=installedVoices();
  const pick=[available.find(n=>/David/i.test(n)),available.find(n=>/Zira/i.test(n))].filter(Boolean);
  const voices=pick.length?pick:available.slice(0,2);observation.voices=voices;
  const lines={
    timer2:'Set a timer for two minutes.',listen:'Start listening.',time:'What time is it?',keep:'Keep listening for my next instruction.',
    timer3:'Set a timer for three minutes.',stop:'Wait, stop.',cancel:'Cancel that.',slower:'Speak slower.',faster:'Speak faster.',help:'What can you do?',wake:'Hey Talby, what time is it?'
  };
  const clips=[];for(const [key,text] of Object.entries(lines))voices.forEach((name,i)=>clips.push({key,text,voice:name,file:path.join(staging,`${key}-${i}.wav`)}));
  synthesize(clips);
  fs.writeFileSync(path.join(staging,'clips.json'),JSON.stringify(clips.map(c=>({file:path.basename(c.file),text:c.text}))));
  assert(`Windows rendered the spoken requests with ${voices.length} voice(s): ${voices.join(', ')}`,voices.length>0&&clips.every(c=>fs.existsSync(c.file)&&fs.statSync(c.file).size>8000));
  let sequence=0;
  // Speak one clip into the virtual microphone and wait for the worker's verdict on it.
  async function hear(key,voiceIndex=0,{open=true,answer=true,idle=answer}={}){
    const clip=clips.find(c=>c.key===key&&c.file.endsWith(`-${Math.min(voiceIndex,voices.length-1)}.wav`));
    const record={said:clip.text,voice:clip.voice};observation.utterances.push(record);
    await until(()=>(!idle||!ctx.busy())&&['wake','capturing'].includes(ctx.phase()),30000);
    if(open&&ctx.phase()==='wake')ctx.activate(true);
    if(!await until(()=>ctx.phase()==='capturing',20000)){record.error='microphone did not open';return record;}
    const {id:chatId, sequence:startSeq=0}=ctx.currentChat(),from=events.length;
    const name=String(++sequence).padStart(3,'0'),temp=path.join(micDir,name+'.tmp');
    fs.copyFileSync(clip.file,temp);fs.renameSync(temp,path.join(micDir,name+'.wav'));
    const verdict=()=>events.slice(from).find(e=>['transcript','review','empty','capture-error','error'].includes(e.type));
    await until(verdict,60000);
    const result=verdict(),played=path.join(micDir,name+'.played');
    // A quick answer can come before the clip's own silence is over.
    if(result)await until(()=>(fs.statSync(played,{throwIfNoEntry:false})?.size||0)>0,5000);
    let spokenEnd=null;try{spokenEnd=JSON.parse(fs.readFileSync(played,'utf8')).endedAt-quietEnd(clip.file);fs.rmSync(played);}catch{}
    record.heard=result?.text||null;record.outcome=result?.type||'timeout';
    if(result&&spokenEnd)record.speechEndToWordsMs=result.at-spokenEnd;
    // Split: end of speech to the end-of-speech decision, then the decode itself.
    const processing=events.slice(from).find(e=>e.type==='processing');
    if(processing&&spokenEnd){record.endpointMs=processing.at-spokenEnd;record.audioSeconds=processing.audio_seconds;if(result)record.decodeMs=result.at-processing.at;}
    record.matched=!!result&&result.type==='transcript'&&words(result.text)===words(clip.text);
    if(answer&&result?.type==='transcript'){
      const answerAfterSpeech=()=>replyAfter(ctx.currentChat(),chatId,startSeq);
      const answered=await until(()=>!ctx.busy()&&answerAfterSpeech(),30000);
      if(!answered){record.error='No new answer in the original conversation';return record;}
      record.reply=String(answerAfterSpeech().text||'').slice(0,160);
      if(spokenEnd)record.speechEndToAnswerMs=Date.now()-spokenEnd;
    }
    return record;
  }

  // 3. Push-to-talk: the shortcut opens the microphone, the request runs.
  let r=await hear('timer2',0);
  assert(`Push-to-talk: “${lines.timer2}” is heard (“${r.heard}”) and creates a 2-minute timer`,r.matched&&ctx.snapshot().timers.some(t=>t.seconds===120));
  {const rp=await voice.replay().catch(()=>null);
    assert(`“Play back what you heard” has the last spoken request in memory (${rp?rp.seconds.toFixed(1)+' s, '+Math.round(rp.snrDb)+' dB over the room':'none'}) (B6)`,!!rp&&rp.seconds>=0.5&&rp.seconds<=30&&Number.isFinite(rp.snrDb));}
  // Clear it now: slow CPU decoding can take two minutes to reach step 5, and the finished-timer
  // notice would replace that step's reply and close the reopened microphone.
  await ctx.command('Cancel all timers');
  r=await hear('help',1);
  assert(`A second voice: “${lines.help}” is heard (“${r.heard}”) and answered`,r.matched&&/can|help|try/i.test(r.reply||''));
  // 4. CAT-A003: typing “Start listening” opens the microphone; the next words are the request.
  await ctx.command('Start listening');
  r=await hear('time',1,{open:false});
  assert(`“Start listening” opens the microphone and “${lines.time}” (heard “${r.heard}”) gets the time`,r.matched&&/\b\d{1,2}[:.]\d{2}\b/.test(r.reply||''));
  // 5. CAT-A016: saying “Keep listening for my next instruction” reopens the microphone by itself.
  // It answers by opening the microphone, not with a chat reply, so don't wait for one: waiting
  // would let the reopened microphone time out before the next request is spoken.
  r=await hear('keep',0,{answer:false});
  const reopened=r.matched&&await until(()=>ctx.phase()==='capturing',5000);
  const phaseAfter=ctx.phase();
  const next=reopened?await hear('timer3',0,{open:false}):{};
  assert(`“Keep listening for my next instruction” (heard “${r.heard}”) reopens the microphone (phase ${phaseAfter}) and the next request runs (heard “${next.heard}”, ${next.outcome})`,reopened&&next.matched&&ctx.snapshot().timers.some(t=>t.seconds===180));
  // 6. CAT-A017 and CAT-A005: speaking over a running request stops it.
  for(const [key,id,index] of [['stop','CAT-A017',0],['cancel','CAT-A005',1]]){
    const before=ctx.personalMemory.snapshot;let release;
    ctx.personalMemory.snapshot=()=>new Promise(resolve=>release=resolve);
    const pending=ctx.command('Set a timer for 99 seconds').then(()=>false,error=>error.message==='Task cancelled.');
    await until(()=>ctx.busy(),5000);
    r=await hear(key,index,{answer:false});
    // The held lookup finishes now; a cancelled request must not go on to act.
    ctx.personalMemory.snapshot=before;release?.(null);
    const cancelled=await Promise.race([pending,wait(3000).then(()=>'timeout')]);
    await until(()=>!ctx.busy(),3000);
    assert(`Saying “${lines[key]}” (heard “${r.heard}”, ${r.outcome}) while a request runs stops it and nothing is created (${id}; cancelled: ${cancelled})`,r.matched&&cancelled===true&&!ctx.snapshot().timers.some(t=>t.seconds===99)&&!ctx.busy());
  }
  // 7. Spoken settings change and read back from the saved profile.
  r=await hear('slower',1);const slower=db.settings.speechRate;
  const r2=await hear('faster',0);
  assert(`“${lines.slower}” and “${lines.faster}” (heard “${r.heard}”, “${r2.heard}”) change the reading speed to 0.75× and back to 1×`,r.matched&&r2.matched&&slower===0.75&&db.settings.speechRate===1);

  // 7b. CAT-A001: with “Hey Talby” turned on, saying it with a request, no shortcut, runs the request.
  //     Kept out of the word-for-word statistics below because the wake phrase is trimmed from the words.
  {
    const keep=observation.utterances.length;
    db.settings.wakeWordEnabled=true;ctx.audioStop();ctx.audioStart();
    const armed=await until(()=>voice.ready&&mic.state==='ready'&&ctx.phase()==='wake'&&!ctx.busy(),120000,200);
    const clip=clips.find(c=>c.key==='wake'),startSeq=ctx.currentChat().sequence||0,startChat=ctx.currentChat().id,from=events.length;
    const name=String(++sequence).padStart(3,'0'),temp=path.join(micDir,name+'.tmp');
    if(armed){fs.copyFileSync(clip.file,temp);fs.renameSync(temp,path.join(micDir,name+'.wav'));}
    const heard=()=>events.slice(from).find(e=>e.type==='transcript');
    // Read the reply by content, not position: a timer from an earlier step can ring in between.
    // Messages are found by sequence, not array length: a chat keeps only its last 300 messages.
    const answer=()=>replyAfter(ctx.currentChat(),startChat,startSeq);
    await until(()=>heard()&&answer()&&!ctx.busy(),90000,200);
    const reply=String(answer()?.text||'');
    assert(`“Hey Talby” turned on: saying “${lines.wake}” with no shortcut wakes Talby and the request runs (heard “${heard()?.text||'nothing'}”, reply “${reply.slice(0,40)}”${reply?'':`; chat ${ctx.currentChat().id===startChat?'same':'changed'}, phase ${ctx.phase()}, busy ${ctx.busy()}, queued ${ctx.snapshot().voice?.queue?.length??'?'}, notice “${ctx.snapshot().voice?.notice||''}”, new: ${ctx.currentChat().messages.filter(m=>m.sequence>startSeq).map(m=>m.role[0]+':'+String(m.text).slice(0,30)).join(' | ')||'none'}`}) (CAT-A001)`,armed&&!!heard()&&/\b\d{1,2}[:.]\d{2}\b/.test(reply));
    observation.utterances.length=keep;
    db.settings.wakeWordEnabled=false;
  }

  // 8. Every spoken request was understood exactly, and the timings are recorded (VOICE-016).
  const all=observation.utterances,heard=all.filter(u=>u.matched).length;
  const words_=all.map(u=>u.speechEndToWordsMs).filter(Number.isFinite),answers=all.map(u=>u.speechEndToAnswerMs).filter(Number.isFinite);
  const split=key=>all.map(u=>u[key]).filter(Number.isFinite);
  observation.timing={endpoint:{p50:percentile(split('endpointMs'),50),p95:percentile(split('endpointMs'),95)},decode:{p50:percentile(split('decodeMs'),50),p95:percentile(split('decodeMs'),95)},speechEndToWords:{p50:percentile(words_,50),p95:percentile(words_,95),runs:words_.length},speechEndToAnswer:{p50:percentile(answers,50),p95:percentile(answers,95),runs:answers.length},inference:mic.inference||null};
  assert(`English requests in ${voices.length} Windows voice(s) were understood word for word: ${heard} of ${all.length} (end of speech to words p50 ${observation.timing.speechEndToWords.p50} ms, p95 ${observation.timing.speechEndToWords.p95} ms; end-of-speech wait p50 ${observation.timing.endpoint.p50} ms; decode p50 ${observation.timing.decode.p50} ms)`,all.length>0&&heard===all.length);
  if(!process.env.TALBY_TEST_WORK)fs.rmSync(staging,{recursive:true,force:true});
}
module.exports={run,words,percentile,replyAfter,until,synthesize,installedVoices,quietEnd};
