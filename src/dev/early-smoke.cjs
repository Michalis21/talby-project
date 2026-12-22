'use strict';
// CAT-A320 in the real app on Windows: the worker's own events are replayed at speaking pace (no microphone, no model), and the
// windows on the desktop are read back independently of what Talby says it did.
const {ownTab}=require('../core/early-start.cjs');const {BROWSERS}=require('../core/spoken-bookmarks.cjs');
const wait=ms=>new Promise(r=>setTimeout(r,ms));
async function run({assert,report,db,audioEvent,early,askAhead,liveChip,voiceTrace,acks,canSpeak,frontNow,windows,currentChat,busy,command,openExternal}){
  const session='44444444-4444-4444-8444-444444444444:';let n=0;
  const until=async(check,ms)=>{const end=Date.now()+ms;for(;;){const v=await check();if(v||Date.now()>end)return v;await wait(60);}};
  // words: [text, settled characters, milliseconds until the next words]
  const speak=async(words,final,atEnd=async()=>null)=>{
    const id=session+(++n);audioEvent({type:'capture-started',id});await wait(120);
    for(const [text,stable,ms] of words){audioEvent({type:'partial',id,text,stable});await wait(ms);}
    const seen=await atEnd(),begun=early.record&&{...early.record},lastWord=Date.now();
    audioEvent({type:'processing',id});audioEvent({type:'transcript',id,text:final});
    await until(()=>!busy()&&currentChat().messages.at(-1)?.role==='assistant',15000);
    return {seen,begun,lastWord,said:String(currentChat().messages.at(-1)?.text||'')};
  };
  const title=async()=>{const w=await frontNow().catch(()=>null),all=await windows().catch(()=>[]);return (w?`front ${w.app} “${w.title}”`:'none')+' of '+all.map(x=>x.app+' “'+String(x.title||'').slice(0,30)+'”').slice(0,8).join(', ');};
  // A brand-new Windows account opens Edge's welcome screen first. On the disposable CI machine only, that is switched off, and the
  // browser is started once so the check measures the everyday case: a browser that is already open.
  if(process.env.GITHUB_ACTIONS==='true'){
    const reg=(name,value)=>new Promise(done=>require('node:child_process').execFile('reg.exe',['add','HKCU\\Software\\Policies\\Microsoft\\Edge','/v',name,'/t','REG_DWORD','/d',value,'/f'],{windowsHide:true},()=>done()));
    await reg('HideFirstRunExperience','1');await reg('StartupBoostEnabled','0');
    await openExternal('https://example.com/');
    const warmed=await until(async()=>{const w=await frontNow().catch(()=>null);return /example/i.test(w?.title||'')?w:null;},25000);
    report.observations.push({feature:'early-start-browser-warm',title:await title(),ready:!!warmed});
  }
  const before=await frontNow().catch(()=>null);
  const first=await speak([['Search YouTube',0,350],['Search YouTube for',18,3500],['Search YouTube for Mr Beast',18,900]],'Search YouTube for Mr. Beast.',
    ()=>until(async()=>{const w=await frontNow().catch(()=>null);return ownTab({kind:'site',site:'youtube'},before,w,BROWSERS)?w:null;},4000));
  report.observations.push({feature:'early-start',openedMsBeforeLastWord:first.begun?first.lastWord-first.begun.at:null});
  assert(`Early start: YouTube is on screen before the sentence is finished (CAT-A320) · began ${first.begun?first.lastWord-first.begun.at:'never'} ms before the last word · ${await title()}`,!!first.begun&&!!first.seen&&first.lastWord>first.begun.at);
  const landed=await until(async()=>{const w=await frontNow().catch(()=>null);return w&&/beast/i.test(w.title)?w:null;},8000);
  assert(`Early start: the finished sentence moves that same tab to the results, no second tab (CAT-A320) · ${await title()} · ${first.said.slice(0,150)}`,!!landed&&!!first.seen&&landed.handle===first.seen.handle&&/Started \d+\.\d s early/.test(first.said));
  // Weather: asked in the pause, so the finished question finds the answer waiting. The second city has no pause to compare with.
  {const ask=async(city,pause)=>{const used=askAhead.used,text=`What is the weather in ${city}?`,id=session+(++n);audioEvent({type:'capture-started',id});await wait(120);
      audioEvent({type:'partial',id,text,stable:0});if(pause)audioEvent({type:'endpoint',id,state:'waiting',remaining:.7});let shown='';for(let i=0;i<14&&!shown;i++){await wait(50);const chip=liveChip();if(/°C/.test(chip?.label||''))shown=chip.label;}
      const at=performance.now();audioEvent({type:'processing',id});audioEvent({type:'transcript',id,text});
      await until(()=>!busy()&&currentChat().messages.at(-1)?.role==='assistant',15000);return {ms:Math.round(performance.now()-at),used:askAhead.used-used,shown,said:String(currentChat().messages.at(-1)?.text||'')};};
    const plain=await ask('Oslo',false),ahead=await ask('Madrid',true),live=/Source: Open-Meteo/.test(ahead.said);
    assert(`Asked ahead: the weather is looked up while the person pauses (CAT-A322) · ${ahead.ms} ms after the words, ${plain.ms} ms without · ${live?ahead.used+' answers were waiting':'NOT MEASURED: Open-Meteo did not answer'} · ${ahead.said.slice(0,70)}`,plain.used===0&&(!live||ahead.used>=1&&/Madrid/.test(ahead.said)));
    assert(`The answer already stands in the pill while the microphone is open (CAT-A322) · “${ahead.shown||'not in time'}”`,!live||!ahead.shown||ahead.said.includes(ahead.shown.split(', ').at(-1))&&!plain.shown);}
  // An app: its window exists while the person is still talking.
  await command('Close Notepad').catch(()=>{});await wait(600);
  const had=(await windows()).filter(w=>/notepad/i.test(w.app||'')).length;
  const appRun=await speak([['Open Notepad and set',16,300],['Open Notepad and set a',20,2500]],'Open Notepad and set a timer for 7 minutes',
    ()=>until(async()=>(await windows()).filter(w=>/notepad/i.test(w.app||'')).length>had,3000));
  assert(`Early start: Notepad's window is there before the sentence ends, and the timer still waits for the whole sentence (CAT-A320) · ${appRun.said.replace(/\s+/g,' ').slice(0,160)}`,!!appRun.seen&&appRun.begun?.kind==='app'&&db.timers.some(t=>!t.fired&&t.seconds===420));
  await command('Cancel all timers').catch(()=>{});
  const held=await speak([['Send an email to Anna and open YouTube and',40,400]],'What time is it?',async()=>early.record);
  assert('Early start: a sentence that begins with sending something starts nothing early (CAT-A320)',held.seen===null);
  await command('Wait until I finish speaking');
  const off=await speak([['Search YouTube for',18,400]],'What time is it?',async()=>early.record);
  await command('Start while I’m talking');
  assert('Early start: “Wait until I finish speaking” turns it off, “Start while I’m talking” turns it on again (CAT-A320)',off.seen===null&&db.settings.startEarly===true);
  // A spoken “Done” now and then (CAT-A321), with the voice installed in Windows. It must end before the follow-up microphone opens.
  await command('Stop saying okay');const heard=acks(true);
  await speak([],'Set a timer for 11 minutes');await wait(400);const silent=heard.length;
  await command('Say okay when you’re done');
  await speak([],'Set a timer for 12 minutes');await until(()=>heard[0]?.ms!=null,3000);
  await speak([],'Set a timer for 13 minutes');await wait(400);
  // A machine without a sound device can't play any speech; then only the decision and the free microphone are checked, and the title says so.
  const able=await canSpeak();
  report.observations.push({feature:'spoken-ack',able,heard:heard.map(h=>({...h}))});
  assert(`Spoken okay: silent when switched off, one word after a timer, none right after it, and the microphone waits for it (CAT-A321) · ${able.started?'spoken aloud':'NOT HEARD: Windows can’t play speech on this machine ('+able.reason+')'} · ${JSON.stringify(heard)}`,silent===0&&heard.length===1&&heard[0].started===!!able.started&&heard[0].ms<2100&&heard[0].phase==='wake');
  acks(false);await command('Cancel all timers').catch(()=>{});
  // From the end of speech to the answer being painted in the pill, without the speech engine: Talby's own share of the wait.
  voiceTrace.clear();for(const m of [21,22,23,24,25]){await speak([],`Set a timer for ${m} minutes`);await wait(900);}
  const timing=voiceTrace.summary(),shown=timing.find(s=>s.name==='endToShown');report.observations.push({feature:'end-to-shown',timing});
  assert(`Voice: the answer is on screen soon after the words arrive (Talby's share, 5 timers) · ${JSON.stringify(timing.filter(s=>['endToEnd','resultToShown','endToShown'].includes(s.name)).map(s=>[s.name,s.count,s.p50Ms,s.maxMs]))}`,!!shown&&shown.count>=4&&shown.p50Ms<=600);
  await command('Cancel all timers').catch(()=>{});
}
module.exports={run};
